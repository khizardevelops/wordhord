import { pickVoice } from '../adapters/tts/speech-synthesis-tts';
import { send } from '../entrypoints/content/messaging';

/**
 * One speech path for every UI surface: the background decides the provider (BYOK audio
 * comes back as base64, the built-in provider is spoken by this page).
 */
export async function speak(text: string, lang: string, voiceUri: string | null): Promise<string> {
  const response = await send('Speak', { text, lang });
  if (!response.ok) {
    throw new Error(response.error.message);
  }
  const { provider, providerName, audioBase64, mimeType } = response.value;
  if (provider === 'byok' && audioBase64) {
    playAudio(audioBase64, mimeType ?? 'audio/mpeg');
    return providerName;
  }
  await speakWithBrowser(text, lang, voiceUri);
  return providerName;
}

let currentAudio: HTMLAudioElement | null = null;

function playAudio(base64: string, mimeType: string): void {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  const url = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
  currentAudio?.pause();
  const audio = new Audio(url);
  currentAudio = audio;
  audio.addEventListener('ended', () => URL.revokeObjectURL(url), { once: true });
  void audio.play();
}

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  const synth = window.speechSynthesis;
  const immediate = synth.getVoices();
  if (immediate.length > 0) {
    return Promise.resolve(immediate);
  }
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      synth.removeEventListener('voiceschanged', onChange);
      resolve(synth.getVoices());
    }, 1_500);
    const onChange = () => {
      window.clearTimeout(timer);
      synth.removeEventListener('voiceschanged', onChange);
      resolve(synth.getVoices());
    };
    synth.addEventListener('voiceschanged', onChange);
  });
}

export async function speakWithBrowser(
  text: string,
  lang: string,
  voiceUri: string | null,
): Promise<void> {
  if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') {
    throw new Error('This page has no speech engine available');
  }
  const voices = await loadVoices();
  const voice = pickVoice(voices, lang, voiceUri);
  if (!voice) {
    throw new Error(`No ${lang} voice is installed`);
  }
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}
