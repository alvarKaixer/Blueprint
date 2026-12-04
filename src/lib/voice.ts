/**
 * Blueprint Signature Voice & Web Speech Engine
 *
 * Uses one dedicated soft, warm, relaxing female Neural voice (en-US-MichelleNeural)
 * bundled inline with Feynman replies so text + voice start together with 0ms gap.
 * Falls back cleanly to a female browser voice only if completely offline.
 */

import type { VoiceSettings } from '../types';

export const BLUEPRINT_VOICE_ID = 'af_bella';
export const BLUEPRINT_VOICE_SAMPLE =
  "Ooh hey! I'm Fey! Explain your notes to me and let's figure it out together!";

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  recognitionLang: 'en-US',
  speechRate: 1.0,
  autoReadAloud: true,
};

export const RECOGNITION_LANGUAGES = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'en-PH', label: 'English (Philippines)' },
  { code: 'fil-PH', label: 'Filipino / Tagalog' },
  { code: 'es-ES', label: 'Spanish (Spain)' },
  { code: 'es-MX', label: 'Spanish (Mexico)' },
  { code: 'fr-FR', label: 'French' },
  { code: 'de-DE', label: 'German' },
  { code: 'id-ID', label: 'Indonesian' },
  { code: 'ja-JP', label: 'Japanese' },
];

export const SPEECH_SPEEDS = [0.75, 1.0, 1.25, 1.5];

const STORAGE_KEY = 'blueprint_voice_settings_v5';

export function loadVoiceSettings(): VoiceSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_VOICE_SETTINGS;
    return { ...DEFAULT_VOICE_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_VOICE_SETTINGS;
  }
}

export function saveVoiceSettings(settings: VoiceSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota issues
  }
}

type SpeechRecognitionCtor = new () => {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

interface SpeechRecognitionResultEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      0: { transcript: string };
    };
  };
}

export function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported(): boolean {
  return Boolean(getSpeechRecognitionCtor());
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

let activeAudio: HTMLAudioElement | null = null;
let playbackNonce = 0;

export function warmNaturalVoice() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  fetch('/api/tts/warm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ voice: BLUEPRINT_VOICE_ID }),
  }).catch(() => {});
}

export function stopSpeaking() {
  playbackNonce += 1;
  if (activeAudio) {
    activeAudio.onplay = null;
    activeAudio.onended = null;
    activeAudio.onerror = null;
    activeAudio.pause();
    activeAudio.removeAttribute('src');
    activeAudio.load();
    activeAudio = null;
  }
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.cancel();
  }
}

function speakWithBrowser(
  text: string,
  settings: VoiceSettings,
  callbacks?: { onStart?: () => void; onEnd?: () => void }
) {
  if (!isSpeechSynthesisSupported() || !text.trim()) {
    callbacks?.onEnd?.();
    return;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = settings.speechRate || 1.0;
  utterance.lang = settings.recognitionLang || 'en-US';

  const voices = window.speechSynthesis.getVoices();
  const preferredFemale =
    voices.find((v) => /Zira|Samantha|Aria|Jenny|Michelle|Google US English|Female/i.test(v.name)) ||
    voices.find((v) => v.lang.startsWith('en'));
  if (preferredFemale) utterance.voice = preferredFemale;

  utterance.onstart = () => callbacks?.onStart?.();
  utterance.onend = () => callbacks?.onEnd?.();
  utterance.onerror = () => callbacks?.onEnd?.();

  window.speechSynthesis.speak(utterance);
}

/**
 * Play an already-synthesized base64 MP3 instantaneously (<5ms) — synchronized
 * with the exact frame the assistant text appears!
 */
export async function playBase64Audio(
  base64: string,
  fallbackText: string,
  settings: VoiceSettings,
  callbacks?: { onStart?: () => void; onEnd?: () => void },
  mimeType = 'audio/wav'
) {
  stopSpeaking();
  const myNonce = playbackNonce;

  const audio = new Audio(`data:${mimeType};base64,${base64}`);
  audio.playbackRate = settings.speechRate || 1.0;
  activeAudio = audio;

  audio.onplay = () => {
    if (myNonce !== playbackNonce) return;
    callbacks?.onStart?.();
  };
  audio.onended = () => {
    if (myNonce !== playbackNonce) return;
    if (activeAudio === audio) activeAudio = null;
    callbacks?.onEnd?.();
  };
  audio.onerror = () => {
    if (myNonce !== playbackNonce) return;
    if (activeAudio === audio) activeAudio = null;
    speakWithBrowser(fallbackText, settings, callbacks);
  };

  try {
    await audio.play();
  } catch (err) {
    if (myNonce !== playbackNonce) return;
    if ((err as Error)?.name === 'AbortError') return;
    if (activeAudio === audio) activeAudio = null;
    speakWithBrowser(fallbackText, settings, callbacks);
  }
}

export async function speakText(
  text: string,
  settings: VoiceSettings,
  callbacks?: { onStart?: () => void; onEnd?: () => void }
) {
  const clean = text.trim();
  if (!clean) {
    callbacks?.onEnd?.();
    return;
  }

  stopSpeaking();
  const myNonce = playbackNonce;

  if (typeof navigator === 'undefined' || navigator.onLine) {
    const params = new URLSearchParams({
      text: clean.slice(0, 1200),
      voice: BLUEPRINT_VOICE_ID,
    });
    const audio = new Audio(`/api/tts?${params.toString()}`);
    audio.preload = 'auto';
    audio.playbackRate = settings.speechRate || 1.0;
    activeAudio = audio;

    audio.onplay = () => {
      if (myNonce !== playbackNonce) return;
      callbacks?.onStart?.();
    };
    audio.onended = () => {
      if (myNonce !== playbackNonce) return;
      if (activeAudio === audio) activeAudio = null;
      callbacks?.onEnd?.();
    };
    audio.onerror = () => {
      if (myNonce !== playbackNonce) return;
      if (activeAudio === audio) activeAudio = null;
      speakWithBrowser(clean, settings, callbacks);
    };

    try {
      await audio.play();
      return;
    } catch (err) {
      if (myNonce !== playbackNonce) return;
      if ((err as Error)?.name === 'AbortError') return;
      if (activeAudio === audio) activeAudio = null;
      speakWithBrowser(clean, settings, callbacks);
      return;
    }
  }

  speakWithBrowser(clean, settings, callbacks);
}
