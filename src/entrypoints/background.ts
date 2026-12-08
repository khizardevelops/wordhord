import { defineBackground } from 'wxt/utils/define-background';
import { extensionApi } from '../shared/browser';
import { AhoCorasick } from '../core/matching/aho-corasick';
import { ScanPageService } from '../core/application/scan-page-service';
import { SaveCardService, TranslateService } from '../core/application/translate-and-save-service';
import { ReviewCardService } from '../core/application/review-card-service';
import { LibraryService } from '../core/application/library-service';
import { TtsService } from '../core/application/tts-service';
import { AnkiSyncService } from '../core/application/anki-sync-service';
import { AnkiSyncEngine, AnkiSyncError } from '../adapters/anki/sync-engine';
import { createLanguageProfile, syncConfigFor } from '../core/domain/LanguageProfile';
import { matcherPatternsForCard } from '../core/domain/identity';
import { normalizeTerm } from '../core/matching/normalize';
import { createDatabase } from '../adapters/persistence/db';
import { DexieVocabRepository } from '../adapters/persistence/dexie-vocab-repository';
import { DexieProfileRepository } from '../adapters/persistence/dexie-profile-repository';
import {
  DuplicateCardError,
  StorageUnavailableError,
} from '../adapters/persistence/errors';
import { ChromeStorageSettingsAdapter } from '../adapters/settings/chrome-storage-settings-adapter';
import { AnkiConnectAdapter } from '../adapters/anki/anki-connect-adapter';
import { ByokOpenAiTranslator } from '../adapters/translation/byok-openai-translator';
import { listProviderModels } from '../adapters/translation/provider-models';
import { ChromeBuiltinTranslator } from '../adapters/translation/chrome-builtin-translator';
import { TranslatorPipeline } from '../adapters/translation/translator-pipeline';
import { SpeechSynthesisTts } from '../adapters/tts/speech-synthesis-tts';
import { ByokOpenAiTts } from '../adapters/tts/byok-openai-tts';
import type { MatcherEnginePort } from '../core/ports/MatcherEnginePort';
import type { TranslatorPort } from '../core/ports/TranslatorPort';
import type { ExportBlob } from '../core/domain/ExportBlob';
import { EXPORT_FORMAT, EXPORT_VERSION } from '../core/domain/ExportBlob';
import { uuidv7 } from '../shared/ids';
import {
  appError,
  err,
  ok,
  toAppError,
  type AppError,
  type Result,
} from '../shared/result';
import type {
  Message,
  ScanStatusResponse,
  SettingsChangedBroadcast,
} from '../shared/protocol';

/** Debounce for automaton rebuilds after a card mutation (context § 4 / budget table). */
const REBUILD_DEBOUNCE_MS = 2_000;

/** Phase 3 § A1.6: poll every 5 minutes while reading, 30 otherwise. */
const ANKI_ALARM_NAME = 'wordhord-anki-poll';
const ANKI_READING_PERIOD_MINUTES = 5;
const ANKI_IDLE_PERIOD_MINUTES = 30;
const READING_WINDOW_MS = 10 * 60_000;

export default defineBackground(() => {
  const db = createDatabase();
  const cards = new DexieVocabRepository(db);
  const profiles = new DexieProfileRepository(db);
  const settingsPort = new ChromeStorageSettingsAdapter();
  const ankiGateway = new AnkiConnectAdapter();
  const ankiEngine = new AnkiSyncEngine({ cards, anki: ankiGateway });
  const ankiSync = new AnkiSyncService(cards, profiles, ankiGateway, undefined, ankiEngine);

  // The matcher is owned by the background. Scans read `current`; rebuilds construct a
  // brand-new automaton and swap the reference atomically, so a scan never sees a
  // half-built trie.
  const matcher: { current: AhoCorasick } = { current: new AhoCorasick() };
  const matcherView: MatcherEnginePort = {
    setPatterns: (patterns) => matcher.current.setPatterns(patterns),
    findMatches: (text, options) => matcher.current.findMatches(text, options),
  };

  const scanService = new ScanPageService({ matcher: matcherView, cards, profiles });
  const reviewService = new ReviewCardService({ cards, profiles });
  const libraryService = new LibraryService(cards, profiles);
  const saveService = new SaveCardService({ cards, profiles, anki: ankiSync });

  const scanStatuses = new Map<number, ScanStatusResponse>();

  let rebuildTimer: ReturnType<typeof setTimeout> | null = null;
  let rebuildChain: Promise<void> = Promise.resolve();

  async function currentTranslator(): Promise<TranslatorPort> {
    const settings = await settingsPort.get();
    const byokConfig = settings.byok.translation;
    return new TranslatorPipeline({
      byok: byokConfig ? new ByokOpenAiTranslator(byokConfig) : null,
      builtin: settings.builtinTranslatorEnabled ? new ChromeBuiltinTranslator() : null,
    });
  }

  // The audio cache must survive across messages, so rebuild the service only when the
  // TTS configuration actually changes.
  let ttsService: TtsService | null = null;
  let ttsSignature = '';

  async function currentTts(): Promise<TtsService> {
    const settings = await settingsPort.get();
    const signature = JSON.stringify({
      tts: settings.byok.tts,
      builtin: settings.builtinTtsEnabled,
    });
    if (!ttsService || signature !== ttsSignature) {
      ttsService = new TtsService({
        byok: settings.byok.tts ? new ByokOpenAiTts(settings.byok.tts) : null,
        builtin: settings.builtinTtsEnabled ? new SpeechSynthesisTts() : null,
      });
      ttsSignature = signature;
    }
    return ttsService;
  }

  async function collectPatterns(): Promise<string[]> {
    const profile = await profiles.getActiveProfile();
    if (!profile) {
      return [];
    }
    const active = await cards.listCards(profile.id);
    return active.flatMap(matcherPatternsForCard);
  }

  function rebuildNow(): Promise<void> {
    rebuildChain = rebuildChain
      .then(async () => {
        const patterns = await collectPatterns();
        matcher.current = new AhoCorasick(patterns);
      })
      .catch((cause: unknown) => {
        // A rebuild failure must never break scanning: the previous automaton stays live.
        console.warn('[wordhord] matcher rebuild failed', cause);
      });
    return rebuildChain;
  }

  function scheduleRebuild(): void {
    if (rebuildTimer !== null) {
      clearTimeout(rebuildTimer);
    }
    rebuildTimer = setTimeout(() => {
      rebuildTimer = null;
      // A page scanned while the automaton was still empty has no matches yet; tell the
      // content scripts to repaint once the new one is live.
      void rebuildNow().then(() => broadcastSettings());
    }, REBUILD_DEBOUNCE_MS);
  }

  async function broadcastSettings(): Promise<void> {
    let settings;
    try {
      settings = await settingsPort.get();
    } catch {
      return;
    }
    const broadcast: SettingsChangedBroadcast = { type: 'SettingsChanged', settings };
    const tabs = await extensionApi().tabs.query({});
    await Promise.all(
      tabs.map(async (tab) => {
        if (tab.id === undefined) {
          return;
        }
        try {
          await extensionApi().tabs.sendMessage(tab.id, broadcast);
        } catch {
          // No content script in that tab (chrome:// pages, PDF viewer, etc.).
        }
      }),
    );
  }

  async function run<T>(fn: () => Promise<T>): Promise<Result<T, AppError>> {
    try {
      return ok(await fn());
    } catch (cause) {
      if (cause instanceof StorageUnavailableError) {
        return err(
          appError(
            'storage-unavailable',
            'Local storage is unavailable. Close private windows or free up disk space.',
          ),
        );
      }
      if (cause instanceof DuplicateCardError) {
        return err(appError('duplicate-card', 'That word is already saved'));
      }
      if (cause instanceof AnkiSyncError) {
        return err(appError(cause.code, cause.message));
      }
      return err(toAppError(cause));
    }
  }

  function validateBlob(value: unknown): ExportBlob | null {
    if (typeof value !== 'object' || value === null) {
      return null;
    }
    const blob = value as Partial<ExportBlob>;
    if (blob.format !== EXPORT_FORMAT || blob.version !== EXPORT_VERSION) {
      return null;
    }
    if (!Array.isArray(blob.profiles) || !Array.isArray(blob.cards) || !Array.isArray(blob.reviewLogs)) {
      return null;
    }
    return blob as ExportBlob;
  }

  async function refreshAfterMutation(): Promise<void> {
    scheduleRebuild();
    await broadcastSettings();
  }

  // Phase 3 § A1.6: 5-minute polls while a content script has been active recently,
  // 30-minute polls otherwise. Chrome may clamp the period; we never assume it.
  let lastContentActivity = 0;

  function currentPollPeriod(): number {
    return Date.now() - lastContentActivity < READING_WINDOW_MS
      ? ANKI_READING_PERIOD_MINUTES
      : ANKI_IDLE_PERIOD_MINUTES;
  }

  async function ensureAnkiAlarm(): Promise<void> {
    const periodInMinutes = currentPollPeriod();
    const existing = await extensionApi().alarms.get(ANKI_ALARM_NAME);
    if (existing?.periodInMinutes === periodInMinutes) {
      return;
    }
    await extensionApi().alarms.create(ANKI_ALARM_NAME, {
      periodInMinutes,
      delayInMinutes: periodInMinutes,
    });
  }

  async function runAnkiPoll(): Promise<void> {
    try {
      const profile = await profiles.getActiveProfile();
      if (!profile || !syncConfigFor(profile).pull) {
        return;
      }
      const summary = await ankiSync.syncProfile(profile.id);
      if (
        summary.pulled > 0 ||
        summary.pushed > 0 ||
        summary.updated > 0 ||
        summary.orphans > 0 ||
        summary.conflicts > 0
      ) {
        await refreshAfterMutation();
      }
    } catch (cause) {
      // A failed poll must never become an unhandled rejection; the next alarm retries.
      console.warn('[wordhord] anki poll failed', cause);
    } finally {
      await ensureAnkiAlarm();
    }
  }

  async function route(
    message: Message,
    sender: chrome.runtime.MessageSender,
  ): Promise<Result<unknown, AppError>> {
    switch (message.type) {
      case 'ScanText':
        return scanService.scan({ text: message.text, frameUrl: message.frameUrl });

      case 'MatchPhrases':
        return run(async () => {
          const profile = await profiles.getActiveProfile();
          if (!profile) {
            return { match: null };
          }
          const active = await cards.listCards(profile.id);
          const multiWord = new Map<string, { cardId: string; lemma: string }>();
          for (const card of active) {
            for (const form of [card.lemma, ...card.surfaceForms]) {
              const trimmed = form.trim();
              if (!/\s/.test(trimmed)) {
                continue;
              }
              multiWord.set(normalizeTerm(trimmed), { cardId: card.id, lemma: trimmed });
            }
          }
          for (const candidate of message.candidates) {
            const hit = multiWord.get(normalizeTerm(candidate));
            if (hit) {
              return { match: hit };
            }
          }
          return { match: null };
        });

      case 'ResolveHit':
        return reviewService.cardView(message.cardId);

      case 'TranslateSelection': {
        const translator = await currentTranslator();
        return new TranslateService(translator, profiles).execute({
          text: message.text,
          sentence: message.sentence,
          sourceUrl: message.sourceUrl,
          sourceTitle: message.sourceTitle,
        });
      }

      case 'SaveCard': {
        const result = await saveService.execute(message);
        if (result.ok) {
          await refreshAfterMutation();
        }
        return result;
      }

      case 'ReviewCard': {
        const result = await reviewService.review(message.cardId, message.grade);
        if (result.ok) {
          await refreshAfterMutation();
        }
        return result;
      }

      case 'DeleteCard': {
        const result = await reviewService.deleteCard(message.cardId);
        if (result.ok) {
          await refreshAfterMutation();
        }
        return result;
      }

      case 'AnkiStatus':
        return run(async () => {
          const status = await ankiSync.status();
          const profile = await profiles.getActiveProfile();
          if (status.status === 'ok' && profile) {
            await ankiSync.retryPending(profile.id);
            await refreshAfterMutation();
          }
          return status;
        });

      case 'SyncAnki':
        return run(async () => {
          const summary = await ankiSync.syncProfile(message.profileId);
          await refreshAfterMutation();
          return summary;
        });

      case 'GetSettings':
        return run(() => settingsPort.get());

      case 'SetSettings': {
        const result = await run(async () => settingsPort.set(message.patch));
        if (result.ok) {
          await refreshAfterMutation();
        }
        return result;
      }

      case 'GetStats':
        return reviewService.stats();

      case 'GetProfiles':
        return run(() => profiles.listProfiles());

      case 'PutProfile':
        return run(async () => {
          const existing = message.id ? await profiles.getProfile(message.id) : null;
          const profile = createLanguageProfile({
            id: message.id ?? uuidv7(),
            targetLang: message.targetLang,
            nativeLang: message.nativeLang,
            createdAt: existing?.createdAt ?? new Date().toISOString(),
            active: existing?.active ?? false,
            ankiDeck: message.ankiDeck,
            sync: message.sync ?? existing?.sync,
          });
          if (existing?.lastSyncedAt) {
            profile.lastSyncedAt = existing.lastSyncedAt;
          }
          await profiles.putProfile(profile);

          if (message.makeActive || !existing) {
            await profiles.setActiveProfile(profile.id);
            await settingsPort.set({ activeProfileId: profile.id });
            await refreshAfterMutation();
            return { ...profile, active: true };
          }
          await refreshAfterMutation();
          return profile;
        });

      case 'SetActiveProfile':
        return run(async () => {
          const profile = await profiles.setActiveProfile(message.id);
          await settingsPort.set({ activeProfileId: message.id });
          await refreshAfterMutation();
          return profile;
        });

      case 'DeleteProfile':
        return run(async () => {
          await profiles.deleteProfile(message.id);
          const settings = await settingsPort.get();
          if (settings.activeProfileId === message.id) {
            const remaining = await profiles.listProfiles();
            const next = remaining[0] ?? null;
            if (next) {
              await profiles.setActiveProfile(next.id);
            }
            await settingsPort.set({ activeProfileId: next?.id ?? null });
          }
          await refreshAfterMutation();
          return { deleted: true as const };
        });

      case 'CreateAnkiNoteModel':
        return run(async () => {
          await ankiSync.createNoteModel();
          return { created: true as const };
        });

      case 'ExportData':
        return run(async () => {
          const blob = await cards.getAllBlobs();
          const allProfiles = await profiles.listProfiles();
          return { ...blob, profiles: allProfiles };
        });

      case 'ImportData':
        return run(async () => {
          const blob = validateBlob(message.blob);
          if (!blob) {
            throw new Error('That file is not a Wordhord export');
          }
          const summaryResult = await libraryService.importBlob(blob, message.mode ?? 'overwrite');
          if (!summaryResult.ok) {
            return summaryResult;
          }
          const summary = summaryResult.value;
          // Card-only imports (CSV) carry no profiles; never clear the active profile then.
          if (blob.profiles.length > 0) {
            const settings = await settingsPort.get();
            const activeProfileId = blob.profiles.find((profile) => profile.active)?.id ?? null;
            if (activeProfileId !== settings.activeProfileId) {
              await settingsPort.set({ activeProfileId });
            }
          }
          await refreshAfterMutation();
          return summary;
        });

      case 'ListCards':
        return libraryService.listCards(message.profileId);

      case 'UpdateCard': {
        const result = await libraryService.updateCard(message.cardId, message);
        if (result.ok) {
          await refreshAfterMutation();
        }
        return result;
      }

      case 'DeleteCards': {
        const result = await libraryService.deleteCards(message.cardIds);
        if (result.ok) {
          await refreshAfterMutation();
        }
        return result;
      }

      case 'ListReviewLogs':
        return libraryService.listReviewLogs();

      case 'EraseAllData':
        return run(async () => {
          await libraryService.eraseAll();
          await settingsPort.reset();
          await refreshAfterMutation();
          return { erased: true as const };
        });

      case 'Speak':
        return run(async () => {
          const profile = await profiles.getActiveProfile();
          const lang = message.lang || profile?.targetLang || 'en';
          return (await currentTts()).speak(message.text, lang);
        });

      case 'TtsStatus':
        return run(async () => (await currentTts()).status());

      case 'TestByokTranslation':
        return run(async () => {
          const translator = new ByokOpenAiTranslator(message.config);
          try {
            const senses = await translator.translate('hello', 'en', 'es');
            return { ok: true, message: `Connected — got ${senses.length} sense(s)` };
          } catch (cause) {
            const error = cause instanceof Error ? cause.message : 'Connection failed';
            return { ok: false, message: error };
          }
        });

      case 'ListProviderModels':
        return run(async () => ({ models: await listProviderModels(message.config) }));

      case 'ReportScanStatus': {
        lastContentActivity = Date.now();
        const tabId = sender.tab?.id;
        if (tabId !== undefined) {
          scanStatuses.set(tabId, {
            status: message.status,
            matchCount: message.matchCount,
          });
        }
        return ok({ ack: true as const });
      }

      case 'GetScanStatus':
        return ok(
          scanStatuses.get(message.tabId) ?? { status: 'not-scanned' as const, matchCount: 0 },
        );

      /* c8 ignore next 3 -- exhaustive switch guard */
      default:
        return err(appError('invalid-input', 'Unknown message type'));
    }
  }

  extensionApi().runtime.onMessage.addListener(
    (raw: unknown, sender, sendResponse: (response: Result<unknown, AppError>) => void) => {
      if (typeof raw !== 'object' || raw === null || !('type' in raw)) {
        return false;
      }

      void route(raw as Message, sender)
        .then(sendResponse)
        .catch((cause: unknown) => sendResponse(err(toAppError(cause))));

      // Keep the channel open for the async response.
      return true;
    },
  );

  extensionApi().alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ANKI_ALARM_NAME) {
      void runAnkiPoll();
    }
  });

  // Initial automaton build is immediate; later builds are debounced.
  void rebuildNow();
  void ensureAnkiAlarm();
});
