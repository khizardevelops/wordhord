<script lang="ts">
  import type { Pos } from '../../../core/domain/VocabCard';
  import type { ReviewGrade } from '../../../core/domain/ReviewGrade';
  import SelectMenu from '../../../ui/components/SelectMenu.svelte';
  import { emptyOverlay, type OverlayActions, type OverlayModel } from './overlay-types';

  let { actions }: { actions: OverlayActions } = $props();

  let model = $state<OverlayModel>(emptyOverlay());
  let root = $state<HTMLDivElement | null>(null);
  let selectedGlosses = $state<string[]>([]);
  let chosenPos = $state<Pos>('other');
  let confirmDelete = $state(false);
  let translationKey = '';

  const POS_OPTIONS: Pos[] = ['noun', 'verb', 'adjective', 'adverb', 'phrase', 'other'];

  export function apply(next: OverlayModel): void {
    const incomingTranslation = next.translation;
    const nextKey = incomingTranslation
      ? `${next.selectionText}|${incomingTranslation.providerName}|${incomingTranslation.senses.length}`
      : '';

    if (incomingTranslation && nextKey !== translationKey) {
      translationKey = nextKey;
      const firstSense = incomingTranslation.senses[0];
      selectedGlosses = firstSense ? [firstSense.glosses[0] ?? ''].filter(Boolean) : [];
      chosenPos = next.defaultPos ?? firstSense?.pos ?? 'other';
    }
    if (next.mode !== 'card') {
      confirmDelete = false;
    }
    model = next;
  }

  export function focusPopover(): void {
    root?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  }

  function toggleGloss(gloss: string): void {
    selectedGlosses = selectedGlosses.includes(gloss)
      ? selectedGlosses.filter((value) => value !== gloss)
      : [...selectedGlosses, gloss];
  }

  function save(): void {
    if (selectedGlosses.length === 0) {
      return;
    }
    const firstSense = model.translation?.senses[0];
    const senseNote =
      firstSense && firstSense.pos !== chosenPos ? undefined : firstSense?.pos;
    actions.save({
      translations: selectedGlosses,
      pos: chosenPos,
      ...(senseNote && firstSense && firstSense.glosses.length > 1 ? { senseNote } : {}),
    });
  }

  function review(grade: ReviewGrade): void {
    actions.review(grade);
  }

  function formatInterval(iso: string): string {
    const deltaMs = new Date(iso).getTime() - Date.now();
    const minutes = Math.round(deltaMs / 60_000);
    if (minutes < 1) return '<1m';
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours}h`;
    return `${Math.round(hours / 24)}d`;
  }

  function trapFocus(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      actions.close();
      return;
    }
    if (event.key !== 'Tab' || !root) {
      return;
    }
    const focusable = [
      ...root.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input, select, [tabindex]:not([tabindex="-1"])',
      ),
    ].filter((element) => element.offsetParent !== null || element === document.activeElement);
    if (focusable.length === 0) {
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = (root.getRootNode() as ShadowRoot).activeElement;
    if (event.shiftKey && (active === first || active === null)) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  $effect(() => {
    if (model.mode === 'hidden') {
      return;
    }
    const handler = (event: KeyboardEvent) => trapFocus(event);
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  });
</script>

{#if model.mode !== 'hidden'}
  <div
    bind:this={root}
    class="wh-root fixed z-[2147483647] max-w-[340px] text-[13px] leading-snug"
    style:left="{model.x}px"
    style:top="{model.y}px"
    style:transform={model.placement === 'above' ? 'translateY(-100%)' : 'none'}
    data-placement={model.placement}
    role="dialog"
    aria-label={model.mode === 'pill' ? 'Translate selection' : 'Wordhord card'}
  >
    {#if model.mode === 'pill'}
      <button
        type="button"
        class="glass-surface glass-focus inline-flex items-center gap-2 px-3 py-1.5 text-[12px] font-medium shadow-lg hover:brightness-[1.03]"
        data-autofocus
        onclick={() => actions.translate()}
      >
        <span aria-hidden="true">✦</span>
        Translate “{model.selectionText.length > 24
          ? `${model.selectionText.slice(0, 24)}…`
          : model.selectionText}”
      </button>
    {:else}
      <div class="glass-surface p-3">
        <div class="mb-2 flex items-start justify-between gap-2">
          <div>
            {#if model.mode === 'card' && model.card}
              <p class="text-[15px] font-semibold">{model.card.card.lemma}</p>
              <p class="glass-mono text-[11px] text-[var(--glass-text-muted)]">
                {model.card.card.pos} · {model.card.card.state}
              </p>
            {:else}
              <p class="text-[15px] font-semibold">{model.selectionText}</p>
              <p class="glass-mono text-[11px] text-[var(--glass-text-muted)]">
                {model.busy ? 'translating…' : 'translation'}
              </p>
            {/if}
          </div>
          <div class="flex items-center gap-1">
            <button
              type="button"
              class="glass-focus rounded-md px-1.5 py-0.5 text-[13px] text-[var(--glass-text-muted)] hover:text-[var(--glass-text)]"
              aria-label="Speak"
              title="Speak"
              onclick={() => actions.speak()}
            >
              <span aria-hidden="true">🔊</span>
            </button>
            <button
              type="button"
              class="glass-focus rounded-md px-1.5 py-0.5 text-[13px] text-[var(--glass-text-muted)] hover:text-[var(--glass-text)]"
              aria-label="Close"
              onclick={() => actions.close()}
            >
              ✕
            </button>
          </div>
        </div>

        {#if model.error}
          <p class="mb-2 rounded-md bg-rose-500/10 px-2 py-1 text-[12px] text-rose-600 dark:text-rose-300">
            {model.error}
          </p>
        {/if}
        {#if model.notice}
          <p class="mb-2 rounded-md bg-emerald-500/10 px-2 py-1 text-[12px] text-emerald-700 dark:text-emerald-300">
            {model.notice}
          </p>
        {/if}

        {#if model.mode === 'translate'}
          {#if model.translation && model.translation.senses.length > 0}
            <span class="mb-1 block text-[11px] font-medium text-[var(--glass-text-muted)]">
              Part of speech
            </span>
            <div class="mb-2">
              <SelectMenu
                value={chosenPos}
                options={POS_OPTIONS.map((option) => ({ value: option, label: option }))}
                ariaLabel="Part of speech"
                menuUp
                onchange={(value) => (chosenPos = value as Pos)}
              />
            </div>

            <ul class="mb-2 max-h-40 space-y-1 overflow-auto">
              {#each model.translation.senses as sense, index (index)}
                <li>
                  <p class="glass-mono mb-0.5 text-[10px] uppercase tracking-wide text-[var(--glass-text-muted)]">
                    {sense.pos}
                  </p>
                  {#each sense.glosses as gloss (gloss)}
                    <label class="flex cursor-pointer items-start gap-2 rounded px-1 py-0.5 hover:bg-black/5 dark:hover:bg-white/5">
                      <input
                        type="checkbox"
                        class="mt-0.5 accent-emerald-500"
                        checked={selectedGlosses.includes(gloss)}
                        onchange={() => toggleGloss(gloss)}
                      />
                      <span>{gloss}</span>
                    </label>
                  {/each}
                </li>
              {/each}
            </ul>

            <button
              type="button"
              class="glass-focus w-full rounded-lg bg-emerald-600 px-2 py-1.5 text-[12px] font-semibold text-white disabled:opacity-50"
              disabled={model.busy || selectedGlosses.length === 0}
              onclick={save}
            >
              Save {selectedGlosses.length > 1 ? `${selectedGlosses.length} translations` : 'card'}
            </button>
          {:else if !model.busy}
            <p class="text-[12px] text-[var(--glass-text-muted)]">
              No provider answered.
            </p>
            {#if model.translation}
              <button
                type="button"
                class="glass-focus mt-2 w-full rounded-lg border border-[var(--glass-border)] px-2 py-1.5 text-[12px]"
                onclick={() => actions.openExternal(model.translation?.externalUrl ?? '')}
              >
                Open in Google Translate
              </button>
            {/if}
          {/if}

          {#if model.translation}
            <p class="glass-mono mt-2 text-[10px] text-[var(--glass-text-muted)]">
              {model.translation.providerName}
            </p>
          {/if}

          {#if model.sentence}
            <p class="mt-2 border-l-2 border-[var(--glass-border)] pl-2 text-[11px] italic text-[var(--glass-text-muted)]">
              {model.sentence}
            </p>
          {/if}
        {:else if model.card}
          <div class="mb-2 space-y-1">
            <p class="text-[13px]">{model.card.card.translations.join('; ')}</p>
            {#if model.card.card.context.sentence}
              <p class="border-l-2 border-[var(--glass-border)] pl-2 text-[11px] italic text-[var(--glass-text-muted)]">
                {model.card.card.context.sentence}
              </p>
            {/if}
            {#if model.card.card.context.sourceUrl}
              <a
                class="glass-focus text-[10px] text-sky-600 underline decoration-dotted dark:text-sky-300"
                href={model.card.card.context.sourceUrl}
                target="_blank"
                rel="noreferrer noopener"
              >
                {model.card.card.context.sourceTitle || 'source'}
              </a>
            {/if}
          </div>

          {#if model.card.card.state !== 'New' && model.card.previews}
            <div class="mb-2 grid grid-cols-3 gap-1">
              {#each ['Again', 'Good', 'Easy'] as grade (grade)}
                <button
                  type="button"
                  class="glass-focus rounded-md border border-[var(--glass-border)] px-1 py-1 text-[11px] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-50"
                  disabled={model.busy}
                  onclick={() => review(grade as ReviewGrade)}
                >
                  <span class="block font-semibold">{grade}</span>
                  <span class="glass-mono block text-[10px] text-[var(--glass-text-muted)]">
                    {formatInterval(
                      model.card?.previews?.[grade as ReviewGrade]?.due ?? new Date().toISOString(),
                    )}
                  </span>
                </button>
              {/each}
            </div>
          {/if}

          {#if confirmDelete}
            <div class="flex gap-1">
              <button
                type="button"
                class="glass-focus flex-1 rounded-md bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
                disabled={model.busy}
                onclick={() => actions.remove()}
              >
                Forget it
              </button>
              <button
                type="button"
                class="glass-focus flex-1 rounded-md border border-[var(--glass-border)] px-2 py-1 text-[11px]"
                onclick={() => (confirmDelete = false)}
              >
                Cancel
              </button>
            </div>
          {:else}
            <button
              type="button"
              class="glass-focus rounded-md px-1 py-0.5 text-[11px] text-[var(--glass-text-muted)] hover:text-rose-600"
              onclick={() => (confirmDelete = true)}
            >
              Forget this word
            </button>
          {/if}
        {/if}
      </div>
    {/if}
  </div>
{/if}
