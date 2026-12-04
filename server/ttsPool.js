/**
 * Hybrid Language-Aware Neural TTS Pool for Blueprint
 *
 * - Pure English -> Local Kokoro-82M (`af_bella`, Apache 2.0, cute & energetic ElevenLabs-grade voice)
 * - Tagalog / Taglish -> Native Filipino Neural voice (`fil-PH-BlessicaNeural`) so Tagalog
 *   and Taglish come out fluent and natural instead of American-accented!
 * - In-memory LRU cache stores `{ buffer, mimeType }` for 0ms instant replays & previews.
 */

import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const IS_VERCEL = Boolean(process.env.VERCEL);
const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const DTYPE = 'q4';
const ENGLISH_VOICE = 'af_bella';
const CLOUD_ENGLISH_VOICE = 'en-US-AvaNeural';
const TAGALOG_VOICE = 'fil-PH-BlessicaNeural';
const KOKORO_SPEED = 1.05;
const MAX_CACHE = 60;

// In-memory LRU cache: cacheKey -> { buffer: Buffer, mimeType: string }
const audioCache = new Map();

let kokoroPromise = null;
let kokoroWarmed = false;
let kokoroChain = Promise.resolve();

// Fast detector for Tagalog / Taglish replies
const STRONG_TAGALOG_RE =
  /\b(bakit|paano|pano|kasi|naman|talaga|yung|yong|teka|gago|gaga|puta|putang|tangina|grabe|besh|beshy|sige|hindi|pero|dapat|pala|tapos|meron|wala|dito|diyan|dyan|doon|parang|ikaw|tayo|natin|namin|kayo|siya|niya|sila|nila|mga|nga|ba|lang|uy|hoy|eh|noh|dib[a]|di\s+ba|pwede|puwede|sabihin|explain\s+mo|gets\s+mo|gets\s+ko|alam\s+mo|alam\s+ko|ang\s+[a-z]+)\b/i;

export function isTagalogOrTaglish(text) {
  return STRONG_TAGALOG_RE.test(String(text || ''));
}

export function sanitizeVoice() {
  return ENGLISH_VOICE;
}

function float32ToWavBuffer(samples, sampleRate = 24000) {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buf = Buffer.allocUnsafe(44 + dataBytes);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, offset);
    offset += 2;
  }
  return buf;
}

async function loadKokoro() {
  if (IS_VERCEL) {
    throw new Error('Kokoro local ONNX disabled on serverless runtime');
  }
  if (!kokoroPromise) {
    kokoroPromise = import('kokoro-js')
      .then(({ KokoroTTS }) =>
        KokoroTTS.from_pretrained(MODEL_ID, {
          dtype: DTYPE,
          device: 'cpu',
        })
      )
      .catch((err) => {
        kokoroPromise = null;
        throw err;
      });
  }
  return kokoroPromise;
}

async function synthesizeKokoro(cleanText, timeoutMs = 15000) {
  const tts = await loadKokoro();

  let release;
  const prev = kokoroChain.catch(() => {});
  kokoroChain = new Promise((r) => {
    release = r;
  });

  await prev;
  try {
    const audio = await Promise.race([
      tts.generate(cleanText, { voice: ENGLISH_VOICE, speed: KOKORO_SPEED }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`Kokoro timeout after ${timeoutMs}ms`)), timeoutMs)
      ),
    ]);
    kokoroWarmed = true;
    const buffer = audio?.audio
      ? float32ToWavBuffer(audio.audio, audio.sampling_rate || 24000)
      : Buffer.from(audio.toWav());
    return { buffer, mimeType: 'audio/wav', engine: 'kokoro-af_bella' };
  } finally {
    release();
  }
}

async function synthesizeEdgeVoice(cleanText, voiceName, timeoutMs = 6000) {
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
  if (IS_VERCEL || kokoroWarmed) return;
  try {
    const start = performance.now();
    await synthesizeKokoro('Hi!', 15000);
    console.log(`[tts-pool] Kokoro-82M (${ENGLISH_VOICE}) + Taglish (${TAGALOG_VOICE}) ready in ${Math.round(performance.now() - start)}ms`);
  } catch (err) {
    console.warn('[tts-pool] Kokoro warmup failed:', err.message);
  }
}

/**
 * Automatically chooses native Filipino neural voice for Tagalog/Taglish,
 * or local Kokoro-82M (`af_bella`) / cloud neural English (`en-US-AvaNeural`) for English.
 */
export async function synthesizeAudio({ text, timeoutMs = 12000 }) {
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
      console.warn('[tts-pool] Taglish voice failed, falling back:', err.message);
      result = IS_VERCEL
        ? await synthesizeEdgeVoice(cleanText, CLOUD_ENGLISH_VOICE, Math.min(timeoutMs, 6500))
        : await synthesizeKokoro(cleanText, timeoutMs);
    }
  } else if (IS_VERCEL) {
    result = await synthesizeEdgeVoice(cleanText, CLOUD_ENGLISH_VOICE, Math.min(timeoutMs, 6500));
  } else {
    result = await synthesizeKokoro(cleanText, timeoutMs);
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
    const result = await synthesizeAudio({ text, timeoutMs: 15000 });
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
