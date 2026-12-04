/**
 * Lightweight Language-Aware Neural TTS Pool for The Blueprint
 *
 * - English -> Cloud Neural English (`en-US-AvaNeural`, warm & natural)
 * - Tagalog / Taglish -> Native Filipino Neural voice (`fil-PH-BlessicaNeural`)
 * - In-memory LRU cache stores `{ buffer, mimeType }` for 0ms instant replays & previews.
 * - Zero heavy ONNX/HuggingFace runtime required!
 */

import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const CLOUD_ENGLISH_VOICE = 'en-US-AvaNeural';
const TAGALOG_VOICE = 'fil-PH-BlessicaNeural';
const MAX_CACHE = 60;

// In-memory LRU cache: cacheKey -> { buffer: Buffer, mimeType: string }
const audioCache = new Map();

// Fast detector for Tagalog / Taglish replies
const STRONG_TAGALOG_RE =
  /\b(bakit|paano|pano|kasi|naman|talaga|yung|yong|teka|gago|gaga|puta|putang|tangina|grabe|besh|beshy|sige|hindi|pero|dapat|pala|tapos|meron|wala|dito|diyan|dyan|doon|parang|ikaw|tayo|natin|namin|kayo|siya|niya|sila|nila|mga|nga|ba|lang|uy|hoy|eh|noh|dib[a]|di\s+ba|pwede|puwede|sabihin|explain\s+mo|gets\s+mo|gets\s+ko|alam\s+mo|alam\s+ko|ang\s+[a-z]+)\b/i;

export function isTagalogOrTaglish(text) {
  return STRONG_TAGALOG_RE.test(String(text || ''));
}

export function sanitizeVoice() {
  return CLOUD_ENGLISH_VOICE;
}

async function synthesizeEdgeVoice(cleanText, voiceName, timeoutMs = 6500) {
  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const buffer = await new Promise((resolve, reject) => {
      let settled = false;
      const chunks = [];
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error(`Edge TTS timeout after ${timeoutMs}ms`));
        }
      }, timeoutMs);

      const { audioStream } = tts.toStream(cleanText);
      audioStream.on('data', (c) => {
        if (!settled) chunks.push(c);
      });
      audioStream.on('end', () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          const out = Buffer.concat(chunks);
          if (!out.length) reject(new Error('Empty neural audio'));
          else resolve(out);
        }
      });
      audioStream.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      });
    });
    return { buffer, mimeType: 'audio/mpeg', engine: voiceName };
  } finally {
    try {
      tts.close();
    } catch {
      // ignore
    }
  }
}

export async function warmVoice() {
  // Cloud neural voices require zero local model warmup!
}

export async function synthesizeAudio({ text, timeoutMs = 8000 }) {
  const cleanText = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
  if (!cleanText) return null;

  const useTagalog = isTagalogOrTaglish(cleanText);
  const cacheKey = `${useTagalog ? 'tl' : 'en'}|${cleanText}`;

  if (audioCache.has(cacheKey)) {
    return audioCache.get(cacheKey);
  }

  let result;
  if (useTagalog) {
    try {
      result = await synthesizeEdgeVoice(cleanText, TAGALOG_VOICE, Math.min(timeoutMs, 6500));
    } catch (err) {
      console.warn('[tts-pool] Taglish voice failed, falling back to English:', err.message);
      result = await synthesizeEdgeVoice(cleanText, CLOUD_ENGLISH_VOICE, Math.min(timeoutMs, 6500));
    }
  } else {
    result = await synthesizeEdgeVoice(cleanText, CLOUD_ENGLISH_VOICE, Math.min(timeoutMs, 6500));
  }

  if (audioCache.size >= MAX_CACHE) {
    const oldest = audioCache.keys().next().value;
    audioCache.delete(oldest);
  }
  audioCache.set(cacheKey, result);
  return result;
}

export async function streamSpeechToResponse(res, { text }) {
  try {
    const result = await synthesizeAudio({ text, timeoutMs: 8000 });
    if (!result) {
      return res.status(400).json({ error: 'Missing text to speak' });
    }
    res.setHeader('Content-Type', result.mimeType);
    res.setHeader('Content-Length', String(result.buffer.length));
    res.setHeader('Cache-Control', 'no-store');
    return res.send(result.buffer);
  } catch (err) {
    console.warn('[tts-pool] synthesis error:', err.message);
    return res.status(503).json({ error: 'Neural voice temporarily unavailable' });
  }
}
