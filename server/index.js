/**
 * Blueprint API Server
 *
 * Holds all AI keys safely on the server, runs the Gemini -> OpenRouter router,
 * enforces the per-user daily session cap server-side, and manages materials,
 * topics, Feynman voice/text sessions, gap reports, and quizzes.
 *
 * Note: Per user request, passcode authentication is disabled so students can
 * jump straight in with just a nickname remembered on their device.
 */

import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { streamSpeechToResponse, synthesizeAudio, warmVoice } from './ttsPool.js';

import {
  createUser,
  createAccount,
  getUser,
  getUserByUsername,
  updateUserNickname,
  createMaterialWithTopics,
  getUserMaterialsAndTopics,
  getTopic,
  updateTopicStatus,
  deleteMaterial,
  createSession,
  getSession,
  getUserSessions,
  updateSession,
  deleteSession,
  getDailyUsage,
  incrementDailyUsage,
  getStorageMode,
  seedStarterDeckIfEmpty,
} from './db.js';
import {
  ask,
  askJSON,
  hasLiveProviders,
  isGeminiConfigured,
  getRouterStatus,
  clearProviderCooldown,
} from './aiRouter.js';
import {
  buildFeynmanSystemPrompt,
  buildOrganizePrompt,
  buildOrganizeMediaPrompt,
  buildGapReportPrompt,
  buildQuizPrompt,
  buildBlueprintGamePrompt,
} from './prompts.js';
import {
  demoOrganizeNotes,
  demoFeynmanReply,
  demoGenerateGapReport,
  demoGenerateQuiz,
  demoGenerateBlueprintGame,
} from './demoBrain.js';
import {
  extractBearerToken,
  hashPassword,
  sanitizeUser,
  signSessionToken,
  validatePassword,
  validateUsername,
  verifyPassword,
  verifySessionToken,
} from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3001);

const app = express();
app.use(cors());
app.use(express.json({ limit: '4mb' }));

// In-memory upload handler for photos & PDFs (never stored permanently as raw files)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB max
});

// Helper: clean validation for structured AI JSON outputs (Section 7)
function isValidTopicsPayload(data) {
  return (
    data &&
    Array.isArray(data.topics) &&
    data.topics.length > 0 &&
    data.topics.every(
      (t) => typeof t.title === 'string' && typeof t.summary === 'string' && Array.isArray(t.key_terms)
    )
  );
}

function isValidGapReport(data) {
  return (
    data &&
    Array.isArray(data.explained_well) &&
    Array.isArray(data.gaps) &&
    Array.isArray(data.misconceptions) &&
    (data.suggested_status === 'shaky' || data.suggested_status === 'solid')
  );
}

function isValidQuiz(data) {
  return (
    data &&
    Array.isArray(data.questions) &&
    data.questions.length >= 3 &&
    data.questions.every(
      (q) =>
        typeof q.question === 'string' &&
        Array.isArray(q.options) &&
        q.options.length === 4 &&
        typeof q.correct_index === 'number' &&
        q.correct_index >= 0 &&
        q.correct_index <= 3
    )
  );
}

function isValidGameDeck(data) {
  if (!data || !Array.isArray(data.rounds) || data.rounds.length < 4) return false;
  return data.rounds.every((r) => {
    if (!r || typeof r.type !== 'string') return false;
    if (r.type === 'beam') {
      return (
        typeof r.prompt === 'string' &&
        Array.isArray(r.options) &&
        r.options.length === 4 &&
        typeof r.correctIndex === 'number' &&
        r.correctIndex >= 0 &&
        r.correctIndex <= 3
      );
    }
    if (r.type === 'fault') {
      return typeof r.statement === 'string' && typeof r.isSolid === 'boolean';
    }
    if (r.type === 'wire') {
      return (
        Array.isArray(r.pairs) &&
        r.pairs.length === 3 &&
        r.pairs.every((p) => p && typeof p.term === 'string' && typeof p.match === 'string')
      );
    }
    return false;
  });
}

// ---------- HEALTH & AI ROUTER DIAGNOSTICS ----------

app.get('/api/health', async (_req, res) => {
  const ai = await getRouterStatus();
  res.json({
    ok: true,
    storage: getStorageMode(),
    unlimited: true,
    ai,
  });
});

// ---------- FREE INSTANT-STREAMING NATURAL NEURAL TTS ----------

// GET supports direct <audio src="/api/tts?..."> streaming so Chrome plays on the very first chunk (~130ms!)
app.get('/api/tts', async (req, res) => {
  await streamSpeechToResponse(res, {
    text: req.query.text,
    voice: req.query.voice,
    speed: req.query.speed,
  });
});

app.post('/api/tts', async (req, res) => {
  await streamSpeechToResponse(res, {
    text: req.body?.text,
    voice: req.body?.voice,
    speed: req.body?.speed,
  });
});

app.post('/api/tts/warm', (_req, res) => {
  void warmVoice();
  res.json({ ok: true });
});

app.get('/api/ai/status', async (_req, res) => {
  const ai = await getRouterStatus();
  res.json(ai);
});

// Step 2 spec test endpoint: test Gemini, OpenRouter, or simulated fallback
app.post('/api/ai/test', async (req, res) => {
  try {
    const { provider, simulateGeminiFail, clearCooldowns } = req.body || {};
    if (clearCooldowns) {
      await clearProviderCooldown('gemini');
      await clearProviderCooldown('groq');
      await clearProviderCooldown('openrouter');
    }
    if (!hasLiveProviders()) {
      return res.json({
        ok: true,
        mode: 'demo',
        provider: 'demo',
        text: 'Demo Brain is active! Add GEMINI_API_KEY and/or OPENROUTER_API_KEY in .env to test live providers.',
      });
    }
    const result = await ask(
      [{ role: 'user', content: 'Say hello in one short sentence as a curious student.' }],
      {
        maxOutputTokens: 60,
        forceProvider: provider || undefined,
        simulateGeminiFail: Boolean(simulateGeminiFail),
      }
    );
    const status = await getRouterStatus();
    res.json({ ok: !result.offline, ...result, status });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ---------- ACCOUNTS (SIGN UP / LOG IN / SESSION) & BOOTSTRAP ----------

app.post('/api/auth/signup', async (req, res) => {
  try {
    const { username, password, nickname } = req.body || {};
    const uCheck = validateUsername(username);
    if (!uCheck.ok) {
      return res.status(400).json({ error: uCheck.error });
    }
    const pCheck = validatePassword(password);
    if (!pCheck.ok) {
      return res.status(400).json({ error: pCheck.error });
    }

    const existing = await getUserByUsername(uCheck.username);
    if (existing) {
      return res.status(409).json({ error: `Username @${uCheck.username} is already taken. Try another one!` });
    }

    const passwordHash = hashPassword(password);
    const displayName = String(nickname || '').trim() || uCheck.username;
    const user = await createAccount({
      username: uCheck.username,
      passwordHash,
      nickname: displayName,
    });
    await seedStarterDeckIfEmpty(user.id);

    const safeUser = sanitizeUser(user);
    const token = signSessionToken(safeUser);
    res.status(201).json({ user: safeUser, token });
  } catch (err) {
    console.error('[api] /auth/signup error:', err.message);
    if (/username|password_hash|column/i.test(err.message || '')) {
      return res.status(500).json({
        error: 'Database needs the latest account columns. Run supabase/schema.sql in Supabase SQL Editor.',
      });
    }
    res.status(500).json({ error: 'Could not create your account right now. Please try again.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    const uCheck = validateUsername(username);
    if (!uCheck.ok || !password) {
      return res.status(400).json({ error: 'Enter your username and password.' });
    }

    const user = await getUserByUsername(uCheck.username);
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Incorrect username or password.' });
    }

    const safeUser = sanitizeUser(user);
    const token = signSessionToken(safeUser);
    res.json({ user: safeUser, token });
  } catch (err) {
    console.error('[api] /auth/login error:', err.message);
    res.status(500).json({ error: 'Could not log you in right now. Please try again.' });
  }
});

app.get('/api/auth/me', async (req, res) => {
  try {
    const token = extractBearerToken(req);
    const payload = verifySessionToken(token);
    if (!payload) return res.status(401).json({ error: 'Session expired. Please log in again.' });
    const user = await getUser(payload.uid);
    if (!user) return res.status(404).json({ error: 'Account not found.' });
    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    res.status(500).json({ error: 'Could not verify your session.' });
  }
});

app.post('/api/users/join', async (req, res) => {
  try {
    const { nickname, existingUserId } = req.body || {};
    let user = existingUserId ? await getUser(existingUserId) : null;

    if (!user) {
      user = await createUser(nickname || 'Student');
      // Seed one sample biology deck so new users can try Feynman mode immediately
      await seedStarterDeckIfEmpty(user.id);
    } else if (nickname && nickname.trim() && nickname.trim() !== user.nickname) {
      user = await updateUserNickname(user.id, nickname.trim());
    }

    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    console.error('[api] /users/join error:', err.message);
    res.status(500).json({ error: 'Could not start your study profile right now.' });
  }
});

app.patch('/api/users/:userId', async (req, res) => {
  try {
    const user = await updateUserNickname(req.params.userId, req.body?.nickname);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/users/:userId/bootstrap', async (req, res) => {
  try {
    const user = await getUser(req.params.userId);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const [{ materials, topics }, sessions, sessionsToday, ai] = await Promise.all([
      getUserMaterialsAndTopics(user.id),
      getUserSessions(user.id),
      getDailyUsage(user.id),
      getRouterStatus(),
    ]);

    res.json({
      user: sanitizeUser(user),
      materials,
      topics,
      sessions,
      usage: {
        sessionsToday,
        unlimited: true,
      },
      ai,
    });
  } catch (err) {
    console.error('[api] bootstrap error:', err.message);
    res.status(500).json({ error: 'Failed to load your study library.' });
  }
});

// ---------- MATERIALS & AUTO-ORGANIZE ----------

app.post('/api/materials', async (req, res) => {
  try {
    const { userId, title = '', rawText = '' } = req.body || {};
    if (!userId) return res.status(400).json({ error: 'Missing userId' });
    const cleanText = String(rawText).trim();
    if (cleanText.length < 20) {
      return res.status(400).json({ error: 'Please paste at least a couple sentences of notes to organize.' });
    }

    let organized;
    let provider = 'demo';

    if (!hasLiveProviders()) {
      organized = demoOrganizeNotes(cleanText, title);
    } else {
      const result = await askJSON(
        [{ role: 'user', content: buildOrganizePrompt(cleanText, title) }],
        { maxOutputTokens: 1600, temperature: 0.4 },
        isValidTopicsPayload
      );
      if (result.offline) {
        return res.status(503).json({ error: result.text, offline: true });
      }
      organized = result.data;
      provider = result.provider;
    }

    const finalTitle = title.trim() || organized.material_title || 'Organized Study Deck';
    const created = await createMaterialWithTopics(userId, finalTitle, cleanText, organized.topics);

    res.json({ ...created, provider });
  } catch (err) {
    console.error('[api] create material error:', err.message);
    res.status(500).json({ error: 'Could not organize your notes right now. Please try again.' });
  }
});

// Photo or PDF upload (Gemini-only per Spec Section 3 & 5)
app.post('/api/materials/upload', upload.single('file'), async (req, res) => {
  try {
    const { userId, title = '' } = req.body || {};
    const file = req.file;
    if (!userId) return res.status(400).json({ error: 'Missing userId' });
    if (!file) return res.status(400).json({ error: 'Please choose a photo or PDF file.' });

    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.mimetype)) {
      return res.status(400).json({ error: 'Please upload a JPG, PNG, WebP photo, or a PDF document.' });
    }

    if (!isGeminiConfigured()) {
      return res.status(400).json({
        error: "Photo and PDF scanning isn't available right now—paste your notes as text instead!",
        geminiOnly: true,
      });
    }

    const base64 = file.buffer.toString('base64');
    const result = await askJSON(
      [{ role: 'user', content: buildOrganizeMediaPrompt(title) }],
      {
        needsImage: true,
        media: { mimeType: file.mimetype, base64 },
        maxOutputTokens: 2000,
        temperature: 0.3,
      },
      isValidTopicsPayload
    );

    if (result.offline) {
      return res.status(503).json({ error: result.text, offline: true });
    }

    const organized = result.data;
    const finalTitle =
      title.trim() || organized.material_title || file.originalname.replace(/\.[^.]+$/, '') || 'Uploaded Notes';
    const rawText = organized.extracted_text || organized.topics.map((t) => `${t.title}: ${t.summary}`).join('\n\n');

    const created = await createMaterialWithTopics(userId, finalTitle, rawText, organized.topics);
    res.json({ ...created, provider: result.provider });
  } catch (err) {
    console.error('[api] upload material error:', err.message);
    res.status(500).json({ error: 'Could not read that file right now. Try a clearer photo or paste text.' });
  }
});

app.delete('/api/materials/:materialId', async (req, res) => {
  try {
    const userId = req.query.userId || req.body?.userId;
    if (!userId) return res.status(400).json({ error: 'Missing userId' });
    await deleteMaterial(req.params.materialId, String(userId));
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Could not delete material.' });
  }
});

// ---------- FEYNMAN SESSIONS, GAP REPORT & QUIZ ----------

app.post('/api/sessions', async (req, res) => {
  try {
    const { userId, topicId, voice, speed, includeAudio } = req.body || {};
    if (!userId || !topicId) return res.status(400).json({ error: 'Missing userId or topicId' });

    const topic = await getTopic(topicId);
    if (!topic) return res.status(404).json({ error: 'Topic not found' });

    const opening = {
      role: 'assistant',
      content: `Okay bestie, I'm Fey and my brain is literally empty on ${topic.title}—teach me right now before I lose my mind. How does it actually work?`,
      timestamp: new Date().toISOString(),
    };

    const [session, nextUsed, openingAudio] = await Promise.all([
      createSession(userId, topicId, opening),
      incrementDailyUsage(userId),
      includeAudio
        ? synthesizeAudio({ text: opening.content, timeoutMs: 12000 }).catch(() => null)
        : Promise.resolve(null),
    ]);

    res.json({
      session,
      audioBase64: openingAudio ? openingAudio.buffer.toString('base64') : null,
      audioMimeType: openingAudio ? openingAudio.mimeType : null,
      usage: {
        sessionsToday: nextUsed,
        unlimited: true,
      },
    });
  } catch (err) {
    console.error('[api] create session error:', err.message);
    res.status(500).json({ error: 'Could not start Feynman session.' });
  }
});

app.post('/api/sessions/:sessionId/turn', async (req, res) => {
  try {
    const { message, voice, speed, includeAudio } = req.body || {};
    const cleanMsg = String(message || '').trim();
    if (!cleanMsg) return res.status(400).json({ error: 'Please say or type your explanation first.' });

    const session = await getSession(req.params.sessionId);
    if (!session) return res.status(404).json({ error: 'Session not found' });

    const topic = await getTopic(session.topic_id);
    if (!topic) return res.status(404).json({ error: 'Topic not found' });

    const nextTranscript = [
      ...(session.transcript || []),
      { role: 'user', content: cleanMsg, timestamp: new Date().toISOString() },
    ];

    const turnStart = performance.now();
    let replyText;
    let provider = 'demo';
    let offline = false;

    if (!hasLiveProviders()) {
      replyText = demoFeynmanReply(topic, nextTranscript);
    } else {
      // Section 5: Send ONLY active topic notes + full conversation history. Fast mode disables thinking overhead.
      const messages = [
        { role: 'system', content: buildFeynmanSystemPrompt(topic) },
        ...nextTranscript.map((m) => ({ role: m.role, content: m.content })),
      ];
      const aiRes = await ask(messages, { maxOutputTokens: 180, temperature: 0.95, fast: true });
      replyText = aiRes.text;
      provider = aiRes.provider;
      offline = Boolean(aiRes.offline);
    }
    const aiMs = Math.round(performance.now() - turnStart);

    const assistantTurn = {
      role: 'assistant',
      content: replyText,
      timestamp: new Date().toISOString(),
    };

    const finalTranscript = [...nextTranscript, assistantTurn];

    // Synthesize voice IN PARALLEL with saving the session so text + voice arrive TOGETHER (0ms gap!)
    const ttsStart = performance.now();
    const [updatedSession, audioResult] = await Promise.all([
      updateSession(session.id, { transcript: finalTranscript }),
      includeAudio && replyText
        ? synthesizeAudio({ text: replyText, timeoutMs: 12000 }).catch(() => null)
        : Promise.resolve(null),
    ]);
    const ttsMs = Math.round(performance.now() - ttsStart);
    console.log(
      `[feynman] ai: ${aiMs}ms | tts (${audioResult?.engine || 'none'}): ${ttsMs}ms | audio: ${audioResult ? audioResult.buffer.length + 'B' : 'none'}`
    );

    res.json({
      reply: assistantTurn,
      session: updatedSession,
      audioBase64: audioResult ? audioResult.buffer.toString('base64') : null,
      audioMimeType: audioResult ? audioResult.mimeType : null,
      provider,
      offline,
    });
  } catch (err) {
    console.error('[api] feynman turn error:', err.message);
    res.status(500).json({ error: 'Fey had a quick hiccup replying. Try sending that again!' });
  }
});

app.post('/api/sessions/:sessionId/end', async (req, res) => {
  try {
    const session = await getSession(req.params.sessionId);
    if (!session) return res.status(404).json({ error: 'Session not found' });

    const topic = await getTopic(session.topic_id);
    if (!topic) return res.status(404).json({ error: 'Topic not found' });

    const userTurns = (session.transcript || []).filter((m) => m.role === 'user');
    if (userTurns.length === 0) {
      return res.status(400).json({ error: 'Explain at least one part of the topic before ending your session!' });
    }

    let report;
    let quiz;
    let provider = 'demo';

    if (!hasLiveProviders()) {
      report = demoGenerateGapReport(topic, session.transcript);
      quiz = demoGenerateQuiz(topic, report);
    } else {
      const reportRes = await askJSON(
        [{ role: 'user', content: buildGapReportPrompt(topic, session.transcript) }],
        { maxOutputTokens: 900, temperature: 0.35 },
        isValidGapReport
      );
      if (reportRes.offline) {
        return res.status(503).json({ error: reportRes.text, offline: true });
      }
      report = reportRes.data;
      provider = reportRes.provider;

      const quizRes = await askJSON(
        [{ role: 'user', content: buildQuizPrompt(topic, report) }],
        { maxOutputTokens: 1500, temperature: 0.45 },
        isValidQuiz
      );
      if (quizRes.offline) {
        // Fallback quiz if quota ran out right between report and quiz
        quiz = demoGenerateQuiz(topic, report);
      } else {
        quiz = quizRes.data;
      }
    }

    // Ensure quiz always has up to 5 clean questions
    quiz = { questions: (quiz.questions || []).slice(0, 5) };

    const updatedTopic = await updateTopicStatus(topic.id, report.suggested_status || 'shaky');
    const updatedSession = await updateSession(session.id, { report, quiz });

    res.json({
      session: updatedSession,
      topic: updatedTopic,
      report,
      quiz,
      provider,
    });
  } catch (err) {
    console.error('[api] end session error:', err.message);
    res.status(500).json({ error: 'Could not build your gap report right now. Please try again.' });
  }
});

app.post('/api/sessions/:sessionId/quiz', async (req, res) => {
  try {
    const { answers } = req.body || {};
    const session = await getSession(req.params.sessionId);
    if (!session) return res.status(404).json({ error: 'Session not found' });

    const questions = session.quiz?.questions || [];
    if (!questions.length || !Array.isArray(answers)) {
      return res.status(400).json({ error: 'Quiz data missing' });
    }

    let correctCount = 0;
    questions.forEach((q, idx) => {
      if (answers[idx] === q.correct_index) correctCount += 1;
    });

    const total = questions.length;
    const ratio = total > 0 ? correctCount / total : 0;
    // Quiz score refines topic mastery status: >= 80% -> Solid, otherwise Shaky
    const nextStatus = ratio >= 0.8 ? 'solid' : 'shaky';

    const updatedTopic = await updateTopicStatus(session.topic_id, nextStatus);
    const updatedSession = await updateSession(session.id, { quiz_score: correctCount });

    res.json({
      score: correctCount,
      total,
      status: nextStatus,
      topic: updatedTopic,
      session: updatedSession,
    });
  } catch (err) {
    console.error('[api] submit quiz error:', err.message);
    res.status(500).json({ error: 'Could not save quiz score.' });
  }
});

app.delete('/api/sessions/:sessionId', async (req, res) => {
  try {
    const userId = req.query.userId || req.body?.userId;
    if (!userId) return res.status(400).json({ error: 'Missing userId' });
    await deleteSession(req.params.sessionId, String(userId));
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Could not delete session.' });
  }
});

// ---------- BLUEPRINT TOWER INTERACTIVE GAME GENERATOR ----------

app.post('/api/game/generate', async (req, res) => {
  try {
    const { topics, title } = req.body || {};
    if (!Array.isArray(topics) || topics.length === 0) {
      return res.status(400).json({ error: 'Add at least one study topic first!' });
    }

    const deckTitle = String(title || topics[0]?.title || 'Blueprint Tower').trim();
    let deck = null;
    let provider = 'demo';

    if (hasLiveProviders()) {
      try {
        const aiRes = await askJSON(
          [{ role: 'user', content: buildBlueprintGamePrompt(topics, deckTitle) }],
          { temperature: 0.45, maxTokens: 1600 },
          isValidGameDeck
        );
        deck = aiRes.data;
        provider = aiRes.provider;
      } catch (err) {
        console.warn('[api] game generation fallback:', err.message);
      }
    }

    if (!deck) {
      deck = demoGenerateBlueprintGame(topics, deckTitle);
      provider = 'demo';
    }

    res.json({ deck, provider });
  } catch (err) {
    console.error('[api] game generate error:', err.message);
    res.status(500).json({ error: 'Could not build the Blueprint game right now.' });
  }
});

// Serve built PWA frontend in production mode (non-Vercel standalone server)
const distDir = path.resolve(__dirname, '../dist');
if (!process.env.VERCEL && fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`[blueprint-api] running on http://localhost:${PORT} (storage: ${getStorageMode()}, ai: ${hasLiveProviders() ? 'live' : 'demo'})`);
    // Pre-warm local Kokoro-82M (af_bella) on startup!
    void warmVoice();
  });
}

export default app;
