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
  attachProfileExtras,
  createUser,
  createAccount,
  getUser,
  getUserByUsername,
  updateUserNickname,
  updateUserAvatar,
  updateUserProfile,
  updateUserPassword,
  updateUserRole,
  deleteUserAccount,
  createMaterialWithTopics,
  getUserMaterialsAndTopics,
  getTopic,
  updateTopicStatus,
  deleteMaterial,
  deleteTopic,
  deleteAllUserMaterials,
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
import {
  addCircleMember,
  awardUserXp,
  createCircle,
  createCircleBattle,
  getCircleBattle,
  getCircleMessages,
  getGlobalMessages,
  getLeaderboard,
  getMySchoolLeaderboard,
  getSchoolsLeaderboard,
  getSchoolMembers,
  getUserCircles,
  getUserFriendships,
  getUserProfileCard,
  postCircleMessage,
  postGlobalMessage,
  respondFriendRequest,
  searchUsers,
  sendFriendRequest,
  submitBattleScore,
  touchUserPresence,
  updateSharedDeckPresence,
} from './socialDb.js';
import {
  addPostComment,
  createFeedPost,
  createStory,
  deleteFeedPost,
  getActiveStories,
  getFeedPosts,
  togglePostLike,
} from './feedDb.js';
import { getDmConversations, getDmMessages, sendDmMessage } from './dmDb.js';
import {
  deleteCommunityDeck,
  getCommunityDeckById,
  getCommunityDecks,
  incrementCommunityDeckImport,
  publishCommunityDeck,
  toggleCommunityDeckStar,
} from './communityDecksDb.js';
import { broadcastDevAnnouncement, getActiveAnnouncement } from './announcementDb.js';
import {
  dmChannelKey,
  editChatMessage,
  getChannelTypers,
  setChannelTyping,
  toggleChatReaction,
  unsendChatMessage,
} from './chatExtras.js';
import {
  buildFlashcardsPrompt,
  buildSummaryPrompt,
  extractPdfText,
  extractPptxText,
  isValidFlashcardsResult,
  isValidSummaryResult,
  parseQuizletPairs,
  prepareHighYieldContext,
} from './studyTools.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3001);

const app = express();
app.use(cors());
app.use(express.json({ limit: '16mb' }));

// In-memory upload handler for photos, PDFs & PowerPoints (never stored permanently as raw files)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB max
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

app.post('/api/presence/ping', (req, res) => {
  const userId = resolveAuthUserId(req);
  if (!userId) return res.status(401).json({ error: 'Not signed in' });
  touchUserPresence(userId);
  res.json({ ok: true, last_active_at: new Date().toISOString() });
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
    const {
      username,
      password,
      nickname,
      age,
      educationLevel,
      yearOrGrade,
      course,
      isTeacher,
      institution,
    } = req.body || {};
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
      age,
      educationLevel,
      yearOrGrade,
      course,
      isTeacher,
      institution,
    });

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

app.patch('/api/auth/profile', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const current = await getUser(userId);
    if (!current) return res.status(404).json({ error: 'Account not found.' });

    const { nickname, username, bio, bannerUrl } = req.body || {};
    const updates = {};

    if (nickname !== undefined) {
      const cleanNick = String(nickname).trim();
      if (!cleanNick) return res.status(400).json({ error: 'Display name cannot be empty.' });
      updates.nickname = cleanNick;
    }

    if (username !== undefined) {
      const uCheck = validateUsername(username);
      if (!uCheck.ok) return res.status(400).json({ error: uCheck.error });
      if (uCheck.username !== String(current.username || '').toLowerCase()) {
        const existing = await getUserByUsername(uCheck.username);
        if (existing && existing.id !== userId) {
          return res.status(409).json({
            error: `Handle @${uCheck.username} is already taken. Try a different username!`,
          });
        }
      }
      updates.username = uCheck.username;
    }

    if (bio !== undefined) {
      updates.bio = String(bio || '').trim().slice(0, 240);
    }

    if (bannerUrl !== undefined) {
      const rawBanner = String(bannerUrl || '').trim();
      const isPreset = rawBanner === '' || /^gradient:[a-z]+$/.test(rawBanner);
      const isImg = /^data:image\/(png|jpeg|jpg|webp);base64,[a-zA-Z0-9+/=]+$/.test(rawBanner) && rawBanner.length <= 1500000;
      if (!isPreset && !isImg) {
        return res.status(400).json({ error: 'Please pick a preset banner or a smaller banner photo.' });
      }
      updates.bannerUrl = rawBanner;
    }

    const updated = await updateUserProfile(userId, updates);
    const safeUser = sanitizeUser(updated);
    const token = signSessionToken(safeUser);
    res.json({ user: safeUser, token });
  } catch (err) {
    console.error('[api] /auth/profile error:', err.message);
    res.status(500).json({ error: 'Could not update your profile right now.' });
  }
});

app.patch('/api/auth/password', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const current = await getUser(userId);
    if (!current) return res.status(404).json({ error: 'Account not found.' });

    const { currentPassword, newPassword } = req.body || {};
    if (current.password_hash && !verifyPassword(currentPassword, current.password_hash)) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }
    const pCheck = validatePassword(newPassword);
    if (!pCheck.ok) return res.status(400).json({ error: pCheck.error });

    await updateUserPassword(userId, hashPassword(newPassword));
    res.json({ ok: true });
  } catch (err) {
    console.error('[api] /auth/password error:', err.message);
    res.status(500).json({ error: 'Could not update password right now.' });
  }
});

app.delete('/api/auth/account', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const deleted = await deleteUserAccount(userId);
    if (!deleted) return res.status(404).json({ error: 'Account not found.' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[api] DELETE /auth/account error:', err.message);
    res.status(500).json({ error: 'Could not delete your account right now. Please try again.' });
  }
});

app.post('/api/users/join', async (req, res) => {
  try {
    const { nickname, existingUserId } = req.body || {};
    let user = existingUserId ? await getUser(existingUserId) : null;

    if (!user) {
      user = await createUser(nickname || 'Student');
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

app.patch('/api/users/:userId/avatar', async (req, res) => {
  try {
    const raw = String(req.body?.avatarUrl || '').trim();
    const isValidSkin = raw === '' || /^\/avatars\/fey-[a-z-]+\.png$/.test(raw);
    const isValidDataImg = /^data:image\/(png|jpeg|jpg|webp);base64,[a-zA-Z0-9+/=]+$/.test(raw) && raw.length <= 220000;
    if (!isValidSkin && !isValidDataImg) {
      return res.status(400).json({ error: 'Please pick a Fey skin or a smaller profile image.' });
    }
    const user = await updateUserAvatar(req.params.userId, raw);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    console.error('[api] update avatar error:', err.message);
    if (/avatar_url|PGRST204|column/i.test(err.message || '')) {
      return res.status(500).json({
        error: 'Your Supabase database needs the avatar_url column. Run supabase/schema.sql in Supabase SQL Editor!',
      });
    }
    res.status(500).json({ error: 'Could not save profile picture right now.' });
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
      user: sanitizeUser(attachProfileExtras(user)),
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

// Photo, PDF, or PowerPoint (.pptx) upload
app.post('/api/materials/upload', upload.single('file'), async (req, res) => {
  try {
    const { userId, title = '' } = req.body || {};
    const file = req.file;
    if (!userId) return res.status(400).json({ error: 'Missing userId' });
    if (!file) return res.status(400).json({ error: 'Please choose a photo, PDF, or PowerPoint file.' });

    const isPdf = file.mimetype === 'application/pdf' || /\.pdf$/i.test(file.originalname || '');
    const isPptx =
      file.mimetype === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
      /\.pptx$/i.test(file.originalname || '');
    const isImage = ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype);

    if (!isPdf && !isPptx && !isImage) {
      return res.status(400).json({ error: 'Please upload a JPG, PNG, WebP photo, PDF, or PowerPoint (.pptx) file.' });
    }

    const baseTitle = title.trim() || file.originalname.replace(/\.[^.]+$/, '') || 'Uploaded Notes';
    let extractedText = '';

    if (isPdf) {
      try {
        const pdf = await extractPdfText(file.buffer);
        extractedText = pdf.text;
        console.log(`[api] extracted ${extractedText.length} chars from ${pdf.pageCount}-page PDF (${file.originalname})`);
      } catch (err) {
        console.warn('[api] pdf text extract failed, will try vision:', err.message);
      }
    } else if (isPptx) {
      const pptx = extractPptxText(file.buffer);
      extractedText = pptx.text;
      console.log(`[api] extracted ${extractedText.length} chars from ${pptx.slideCount}-slide PPTX (${file.originalname})`);
      if (extractedText.length < 20) {
        return res.status(400).json({ error: 'No readable slide text was found inside that PowerPoint file.' });
      }
    }

    // If we have thorough extracted text (PDF or PPTX), distill long docs cleanly & route through all AI providers
    if (extractedText.length >= 40) {
      let organized;
      let provider = 'demo';
      if (!hasLiveProviders()) {
        organized = demoOrganizeNotes(extractedText, baseTitle);
      } else {
        const distilledText = await prepareHighYieldContext(extractedText, baseTitle, askJSON);
        const result = await askJSON(
          [{ role: 'user', content: buildOrganizePrompt(distilledText, baseTitle) }],
          { maxOutputTokens: 2000, temperature: 0.35 },
          isValidTopicsPayload
        );
        if (result.offline) {
          return res.status(503).json({ error: result.text, offline: true });
        }
        organized = result.data;
        provider = result.provider;
      }

      const finalTitle = title.trim() || organized.material_title || baseTitle;
      const created = await createMaterialWithTopics(userId, finalTitle, extractedText.slice(0, 20000), organized.topics);
      return res.json({ ...created, provider });
    }

    // Otherwise (photo OR scanned image-only PDF), use Gemini multimodal vision
    if (!isGeminiConfigured()) {
      return res.status(400).json({
        error: "Image/scanned PDF scanning isn't available right now—paste your notes as text instead!",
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
    const finalTitle = title.trim() || organized.material_title || baseTitle;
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

app.delete('/api/topics/:topicId', async (req, res) => {
  try {
    await deleteTopic(req.params.topicId);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Could not delete topic.' });
  }
});

app.delete('/api/users/:userId/materials', async (req, res) => {
  try {
    await deleteAllUserMaterials(req.params.userId);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Could not delete all decks and topics.' });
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

async function buildGameDeckForTopics(topics, deckTitle) {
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
  return { deck, provider };
}

app.post('/api/game/generate', async (req, res) => {
  try {
    const { topics, title } = req.body || {};
    if (!Array.isArray(topics) || topics.length === 0) {
      return res.status(400).json({ error: 'Add at least one study topic first!' });
    }

    const deckTitle = String(title || topics[0]?.title || 'Blueprint Tower').trim();
    const { deck, provider } = await buildGameDeckForTopics(topics, deckTitle);
    res.json({ deck, provider });
  } catch (err) {
    console.error('[api] game generate error:', err.message);
    res.status(500).json({ error: 'Could not build the Blueprint game right now.' });
  }
});

// ---------- XP, FRIENDS, GLOBAL CHAT, CIRCLES, DECK SHARING & BATTLES ----------

function resolveAuthUserId(req) {
  const token = extractBearerToken(req);
  const payload = verifySessionToken(token);
  const uid = payload?.uid || req.body?.userId || req.query?.userId || null;
  if (uid) touchUserPresence(uid);
  return uid;
}

app.post('/api/xp/award', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const amount = Math.min(300, Math.max(0, Math.round(Number(req.body?.amount) || 0)));
    const updated = await awardUserXp(userId, amount, 0);
    if (!updated) return res.status(404).json({ error: 'Account not found.' });
    res.json({ user: sanitizeUser(updated), awarded: amount });
  } catch (err) {
    res.status(500).json({ error: 'Could not update XP right now.' });
  }
});

app.get('/api/social/users/search', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const users = await searchUsers(String(req.query.q || ''), userId);
    res.json({ users });
  } catch (err) {
    console.error('[api] user search error:', err.message);
    res.status(500).json({ error: 'Could not search Blueprint users right now.' });
  }
});

app.get('/api/social/friends', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const data = await getUserFriendships(userId);
    res.json(data);
  } catch (err) {
    console.error('[api] friends list error:', err.message);
    res.status(500).json({ error: 'Could not load friends right now. Make sure you ran the latest supabase/schema.sql!' });
  }
});

app.post('/api/social/friends/request', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const { targetUserId } = req.body || {};
    const friendship = await sendFriendRequest(userId, targetUserId);
    res.json({ friendship });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not send friend request.' });
  }
});

app.post('/api/social/friends/respond', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const { friendshipId, action } = req.body || {};
    const updated = await respondFriendRequest(friendshipId, userId, action);
    if (!updated) return res.status(404).json({ error: 'Friend request not found.' });
    res.json({ friendship: updated });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not respond to friend request.' });
  }
});

app.get('/api/social/global-chat', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    const messages = await getGlobalMessages(50);
    const typers = getChannelTypers('global', userId);
    res.json({ messages, typers });
  } catch (err) {
    console.error('[api] global chat error:', err.message);
    res.status(500).json({ error: 'Could not load Global Chat right now.' });
  }
});

app.post('/api/social/global-chat', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in to chat.' });
    const message = await postGlobalMessage(
      userId,
      req.body?.content,
      req.body?.attachment || null,
      req.body?.replyTo || null
    );
    res.status(201).json({ message });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not send message.' });
  }
});

app.get('/api/social/circles', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const circles = await getUserCircles(userId);
    res.json({ circles });
  } catch (err) {
    console.error('[api] circles list error:', err.message);
    res.status(500).json({ error: 'Could not load your circles right now.' });
  }
});

app.post('/api/social/circles', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const { name, memberIds } = req.body || {};
    const circle = await createCircle(userId, name, Array.isArray(memberIds) ? memberIds : []);
    res.status(201).json({ circle });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not create circle.' });
  }
});

app.post('/api/social/circles/:circleId/members', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const { memberId } = req.body || {};
    if (!memberId) return res.status(400).json({ error: 'Select a friend to add.' });
    await addCircleMember(req.params.circleId, memberId);
    const circles = await getUserCircles(userId);
    res.json({ ok: true, circles });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not add member.' });
  }
});

app.get('/api/social/circles/:circleId/messages', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const messages = await getCircleMessages(req.params.circleId, 60);
    const typers = getChannelTypers(`circle:${req.params.circleId}`, userId);
    res.json({ messages, typers });
  } catch (err) {
    res.status(500).json({ error: 'Could not load circle chat right now.' });
  }
});

app.post('/api/social/circles/:circleId/messages', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const content = String(req.body?.content || '').trim();
    const attachment = req.body?.attachment || null;
    if (!content && !attachment) return res.status(400).json({ error: 'Message cannot be empty.' });
    const safePayload =
      attachment && typeof attachment === 'object'
        ? {
            attachment: {
              kind: ['image', 'file'].includes(attachment.kind) ? attachment.kind : 'file',
              name: String(attachment.name || 'Attachment').slice(0, 120),
              mimeType: String(attachment.mimeType || '').slice(0, 120),
              size: Number(attachment.size) || 0,
              dataUrl: typeof attachment.dataUrl === 'string' ? attachment.dataUrl : '',
            },
          }
        : null;
    const message = await postCircleMessage(req.params.circleId, userId, {
      kind: 'text',
      content,
      payload: safePayload,
      replyTo: req.body?.replyTo || null,
    });
    res.status(201).json({ message });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not send message.' });
  }
});

app.post('/api/social/circles/:circleId/share-deck', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const { materialId } = req.body || {};
    const { materials, topics } = await getUserMaterialsAndTopics(userId);
    const mat = materials.find((m) => m.id === materialId);
    if (!mat) return res.status(404).json({ error: 'Deck not found in your library.' });
    const deckTopics = topics
      .filter((t) => t.material_id === mat.id)
      .map((t) => ({
        title: t.title,
        summary: t.summary,
        key_terms: t.key_terms || [],
        source_excerpt: t.source_excerpt || '',
      }));
    if (!deckTopics.length) return res.status(400).json({ error: 'This deck has no topics to share.' });

    const message = await postCircleMessage(req.params.circleId, userId, {
      kind: 'deck',
      content: `Shared study deck: "${mat.title}" (${deckTopics.length} topics)`,
      payload: { materialId: mat.id, title: mat.title, topics: deckTopics },
    });
    res.status(201).json({ message });
  } catch (err) {
    res.status(500).json({ error: 'Could not share deck right now.' });
  }
});

app.post('/api/social/shared-decks/:messageId/presence', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const active = req.body?.active !== false;
    const activeStudiers = await updateSharedDeckPresence(req.params.messageId, userId, active);
    res.json({ activeStudiers });
  } catch (err) {
    res.status(500).json({ error: 'Could not update deck presence right now.' });
  }
});

app.post('/api/social/shared-decks/import', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const { title, topics } = req.body || {};
    if (!Array.isArray(topics) || topics.length === 0) {
      return res.status(400).json({ error: 'Shared deck has no topics.' });
    }
    const cleanTitle = String(title || 'Shared Blueprint Deck').trim().slice(0, 80);
    const rawText = topics.map((t) => `${t.title}\n${t.summary}`).join('\n\n');
    const created = await createMaterialWithTopics(userId, cleanTitle, rawText, topics);
    res.status(201).json(created);
  } catch (err) {
    console.error('[api] import shared deck error:', err.message);
    res.status(500).json({ error: 'Could not import shared deck right now.' });
  }
});

app.post('/api/social/circles/:circleId/battles', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const { title, mode, topics } = req.body || {};
    if (!Array.isArray(topics) || topics.length === 0) {
      return res.status(400).json({ error: 'Pick a deck with at least one topic for the battle!' });
    }
    const deckTitle = String(title || topics[0]?.title || 'Circle Battle').trim();
    const { deck } = await buildGameDeckForTopics(topics, deckTitle);
    const battle = await createCircleBattle(req.params.circleId, userId, {
      title: deckTitle,
      mode: mode === '1v1' ? '1v1' : 'group',
      deck,
    });
    res.status(201).json({ battle });
  } catch (err) {
    console.error('[api] create circle battle error:', err.message);
    res.status(500).json({ error: 'Could not start circle battle right now.' });
  }
});

app.get('/api/social/battles/:battleId', async (req, res) => {
  try {
    const battle = await getCircleBattle(req.params.battleId);
    if (!battle) return res.status(404).json({ error: 'Battle not found.' });
    res.json({ battle });
  } catch (err) {
    res.status(500).json({ error: 'Could not load battle right now.' });
  }
});

app.post('/api/social/battles/:battleId/submit', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const { score, accuracy, bestCombo } = req.body || {};
    const result = await submitBattleScore(req.params.battleId, userId, {
      score,
      accuracy,
      bestCombo,
    });
    res.json({
      battle: result.battle,
      xpEarned: result.xpEarned,
      user: sanitizeUser(result.user),
    });
  } catch (err) {
    console.error('[api] submit battle score error:', err.message);
    res.status(500).json({ error: 'Could not submit battle score right now.' });
  }
});

function isDevAccount(user) {
  return Boolean(
    user &&
      (String(user.role || '').toLowerCase() === 'dev' ||
        String(user.username || '').toLowerCase() === 'kaixeralvar')
  );
}

app.get('/api/social/leaderboard', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const rawScope = String(req.query.scope || 'friends');
    if (rawScope === 'my_school') {
      const data = await getMySchoolLeaderboard(userId);
      return res.json({ scope: 'my_school', institution: data.institution, entries: data.entries });
    }
    const scope = rawScope === 'global' ? 'global' : 'friends';
    const entries = await getLeaderboard(userId, scope);
    res.json({ scope, entries });
  } catch (err) {
    console.error('[api] leaderboard error:', err.message);
    res.status(500).json({ error: 'Could not load leaderboard right now.' });
  }
});

app.get('/api/social/users/:targetUserId/profile', async (req, res) => {
  try {
    const viewerId = resolveAuthUserId(req);
    const viewer = viewerId ? await getUser(viewerId) : null;
    const card = await getUserProfileCard(req.params.targetUserId, viewerId);
    if (!card) return res.status(404).json({ error: 'User not found.' });
    const posts = await getFeedPosts(viewerId, 12, {
      isDev: isDevAccount(viewer),
      onlyUserId: req.params.targetUserId,
    });
    res.json({ ...card, posts });
  } catch (err) {
    console.error('[api] user profile error:', err.message);
    res.status(500).json({ error: 'Could not load user profile right now.' });
  }
});

// ---------- DEV POWERS (ROLE ASSIGNMENT, XP GRANTS) ----------

app.patch('/api/dev/users/:targetUserId/role', async (req, res) => {
  try {
    const actorId = resolveAuthUserId(req);
    if (!actorId) return res.status(401).json({ error: 'Please log in first.' });
    const actor = await getUser(actorId);
    if (!isDevAccount(actor)) {
      return res.status(403).json({ error: 'Dev permissions required.' });
    }
    const nextRole = String(req.body?.role || 'user').toLowerCase();
    const updated = await updateUserRole(req.params.targetUserId, nextRole);
    if (!updated) return res.status(404).json({ error: 'User not found.' });
    res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    console.error('[api] dev set role error:', err.message);
    res.status(500).json({ error: 'Could not update user role right now.' });
  }
});

app.post('/api/dev/users/:targetUserId/xp', async (req, res) => {
  try {
    const actorId = resolveAuthUserId(req);
    if (!actorId) return res.status(401).json({ error: 'Please log in first.' });
    const actor = await getUser(actorId);
    if (!isDevAccount(actor)) {
      return res.status(403).json({ error: 'Dev permissions required.' });
    }
    const amount = Math.max(10, Math.min(10000, Math.round(Number(req.body?.amount) || 100)));
    const updated = await awardUserXp(req.params.targetUserId, amount, 0);
    if (!updated) return res.status(404).json({ error: 'User not found.' });
    res.json({ user: sanitizeUser(updated), awarded: amount });
  } catch (err) {
    console.error('[api] dev grant xp error:', err.message);
    res.status(500).json({ error: 'Could not grant XP right now.' });
  }
});

// ---------- DEV GLOBAL BROADCAST ANNOUNCEMENTS ----------

app.get('/api/announcements/active', async (_req, res) => {
  try {
    const announcement = await getActiveAnnouncement();
    res.json({ announcement });
  } catch {
    res.json({ announcement: null });
  }
});

app.post('/api/dev/announcements', async (req, res) => {
  try {
    const actorId = resolveAuthUserId(req);
    if (!actorId) return res.status(401).json({ error: 'Please log in first.' });
    const actor = await getUser(actorId);
    if (!isDevAccount(actor)) {
      return res.status(403).json({ error: 'Only DEV accounts can broadcast global announcements.' });
    }
    const { title, message, tone } = req.body || {};
    const announcement = await broadcastDevAnnouncement(actorId, { title, message, tone });
    res.status(201).json({ announcement });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not send announcement.' });
  }
});

app.get('/api/social/schools', async (_req, res) => {
  try {
    const schools = await getSchoolsLeaderboard();
    res.json({ schools });
  } catch (err) {
    console.error('[api] schools leaderboard error:', err.message);
    res.status(500).json({ error: 'Could not load schools leaderboard right now.' });
  }
});

app.get('/api/social/schools/members', async (req, res) => {
  try {
    const institution = String(req.query.institution || '').trim();
    const excludeUserId = resolveAuthUserId(req);
    const data = await getSchoolMembers(institution, excludeUserId);
    res.json(data);
  } catch (err) {
    console.error('[api] school members error:', err.message);
    res.status(500).json({ error: 'Could not load students from that school right now.' });
  }
});

// ---------- SOCIAL FEED (POSTS, LIKES, COMMENTS) & 24-HOUR STORIES ----------

app.get('/api/feed/posts', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    const viewer = userId ? await getUser(userId) : null;
    const posts = await getFeedPosts(userId, 40, { isDev: isDevAccount(viewer) });
    res.json({ posts });
  } catch (err) {
    console.error('[api] GET /feed/posts error:', err.message);
    res.status(500).json({ error: 'Could not load the study feed right now.' });
  }
});

app.post('/api/feed/posts', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in to post.' });
    const { caption, mediaType, mediaUrl, studyTag, visibility } = req.body || {};
    const post = await createFeedPost(userId, {
      caption,
      mediaType,
      mediaUrl,
      studyTag,
      visibility,
    });
    res.status(201).json({ post });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not publish your post.' });
  }
});

app.post('/api/feed/posts/:postId/like', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const result = await togglePostLike(req.params.postId, userId);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not update like.' });
  }
});

app.post('/api/feed/posts/:postId/comments', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in to comment.' });
    const comment = await addPostComment(req.params.postId, userId, req.body?.content);
    res.status(201).json({ comment });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not post comment.' });
  }
});

app.delete('/api/feed/posts/:postId', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const actor = await getUser(userId);
    await deleteFeedPost(req.params.postId, userId, isDevAccount(actor));
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not delete post.' });
  }
});

app.get('/api/feed/stories', async (_req, res) => {
  try {
    const stories = await getActiveStories();
    res.json({ stories });
  } catch (err) {
    console.error('[api] GET /feed/stories error:', err.message);
    res.status(500).json({ error: 'Could not load stories right now.' });
  }
});

app.post('/api/feed/stories', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in to share a story.' });
    const { mediaType, mediaUrl, caption, bgGradient } = req.body || {};
    const story = await createStory(userId, { mediaType, mediaUrl, caption, bgGradient });
    res.status(201).json({ story });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not publish your story.' });
  }
});

// ---------- PRIVATE DIRECT MESSAGES (1-ON-1 DMs) ----------

app.get('/api/social/dms', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const conversations = await getDmConversations(userId);
    res.json({ conversations });
  } catch (err) {
    console.error('[api] GET /social/dms error:', err.message);
    res.status(500).json({ error: 'Could not load your messages right now.' });
  }
});

app.get('/api/social/dms/:partnerId', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const data = await getDmMessages(userId, req.params.partnerId, 80);
    const typers = getChannelTypers(dmChannelKey(userId, req.params.partnerId), userId);
    res.json({ ...data, typers });
  } catch (err) {
    console.error('[api] GET /social/dms/:partnerId error:', err.message);
    res.status(500).json({ error: 'Could not load conversation right now.' });
  }
});

app.post('/api/social/dms/:partnerId', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const message = await sendDmMessage(
      userId,
      req.params.partnerId,
      req.body?.content || '',
      req.body?.attachment || null,
      req.body?.replyTo || null
    );
    res.status(201).json({ message });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not send private message.' });
  }
});

// ---------- UNIVERSAL CHAT ACTIONS (EDIT, UNSEND, REACT FOR GLOBAL, CIRCLE & DM) ----------

app.patch('/api/social/messages/:scope/:messageId', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const actor = await getUser(userId);
    const result = await editChatMessage(
      req.params.scope,
      req.params.messageId,
      userId,
      req.body?.content || '',
      isDevAccount(actor)
    );
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not edit message.' });
  }
});

app.delete('/api/social/messages/:scope/:messageId', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const actor = await getUser(userId);
    const result = await unsendChatMessage(
      req.params.scope,
      req.params.messageId,
      userId,
      isDevAccount(actor)
    );
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not unsend message.' });
  }
});

app.post('/api/social/messages/:messageId/react', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const reactions = toggleChatReaction(req.params.messageId, userId, req.body?.emoji);
    res.json({ reactions });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not update reaction.' });
  }
});

app.post('/api/social/typing', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const user = await getUser(userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    const scope = String(req.body?.scope || 'global');
    const targetId = String(req.body?.targetId || '');
    const channelKey =
      scope === 'dm'
        ? dmChannelKey(userId, targetId)
        : scope === 'circle'
        ? `circle:${targetId}`
        : 'global';
    const typers = setChannelTyping(channelKey, user, req.body?.typing !== false);
    res.json({ typers });
  } catch {
    res.status(500).json({ error: 'Could not update typing status.' });
  }
});

// ---------- COMMUNITY DECKS (PUBLIC & UNIVERSITY SHARED NOTES WITH STARS) ----------

app.get('/api/community/decks', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    const viewer = userId ? await getUser(userId) : null;
    const scope = req.query.scope === 'university' ? 'university' : 'all';
    const sort = req.query.sort === 'newest' ? 'newest' : 'stars';
    const q = String(req.query.q || '');
    const data = await getCommunityDecks(userId, {
      scope,
      q,
      sort,
      isDev: isDevAccount(viewer),
    });
    res.json(data);
  } catch (err) {
    console.error('[api] GET /community/decks error:', err.message);
    res.status(500).json({ error: 'Could not load community decks right now.' });
  }
});

app.post('/api/community/decks', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in to share a deck.' });
    const { materialId, title, description, subjectTag, visibility } = req.body || {};
    let topicsToShare = req.body?.topics;
    let finalTitle = title;

    if (materialId) {
      const { materials, topics } = await getUserMaterialsAndTopics(userId);
      const mat = materials.find((m) => m.id === materialId);
      if (!mat) return res.status(404).json({ error: 'Deck not found in your library.' });
      finalTitle = String(title || mat.title).trim();
      topicsToShare = topics
        .filter((t) => t.material_id === mat.id)
        .map((t) => ({
          title: t.title,
          summary: t.summary,
          key_terms: t.key_terms || [],
          source_excerpt: t.source_excerpt || '',
        }));
    }

    const deck = await publishCommunityDeck(userId, {
      title: finalTitle,
      description,
      subjectTag,
      visibility,
      topics: topicsToShare,
    });
    res.status(201).json({ deck });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not publish deck.' });
  }
});

app.post('/api/community/decks/:deckId/star', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const result = await toggleCommunityDeckStar(req.params.deckId, userId);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not update star.' });
  }
});

app.post('/api/community/decks/:deckId/import', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const deck = await getCommunityDeckById(req.params.deckId);
    if (!deck) return res.status(404).json({ error: 'Shared deck not found.' });
    const rawText = (deck.topics || []).map((t) => `${t.title}\n${t.summary}`).join('\n\n');
    const created = await createMaterialWithTopics(userId, deck.title, rawText, deck.topics || []);
    await incrementCommunityDeckImport(deck.id);
    res.status(201).json(created);
  } catch (err) {
    console.error('[api] import community deck error:', err.message);
    res.status(500).json({ error: 'Could not save deck to your library.' });
  }
});

app.delete('/api/community/decks/:deckId', async (req, res) => {
  try {
    const userId = resolveAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Please log in first.' });
    const actor = await getUser(userId);
    await deleteCommunityDeck(req.params.deckId, userId, isDevAccount(actor));
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not delete shared deck.' });
  }
});

// ---------- STUDY TOOLS (PDF, PPTX, NOTES, QUIZLET -> KNOWUNITY SUMMARY / GIZMO FLASHCARDS) ----------

app.post('/api/tools/run', upload.single('file'), async (req, res) => {
  try {
    const sourceType = String(req.body?.sourceType || 'notes').toLowerCase(); // pdf | pptx | notes | quizlet
    const outputMode = String(req.body?.outputMode || 'flashcards').toLowerCase(); // summary | flashcards
    let titleHint = String(req.body?.title || '').trim();
    let fullText = String(req.body?.text || '').trim();
    let mediaPart = null;
    let sourceMeta = '';

    if (sourceType === 'pptx') {
      if (!req.file) {
        return res.status(400).json({ error: 'Please upload a PowerPoint (.pptx) file.' });
      }
      titleHint = titleHint || req.file.originalname.replace(/\.pptx$/i, '');
      const pptx = extractPptxText(req.file.buffer);
      fullText = pptx.text;
      sourceMeta = `${pptx.slideCount} slides`;
      console.log(`[api] tools PPTX extracted ${fullText.length} chars from ${pptx.slideCount} slides`);
      if (!fullText || fullText.length < 20) {
        return res.status(400).json({ error: 'Could not find readable slide text inside that .pptx file.' });
      }
    } else if (sourceType === 'pdf') {
      if (!req.file) {
        return res.status(400).json({ error: 'Please upload a PDF file.' });
      }
      titleHint = titleHint || req.file.originalname.replace(/\.pdf$/i, '');
      try {
        const pdf = await extractPdfText(req.file.buffer);
        fullText = pdf.text;
        sourceMeta = `${pdf.pageCount} pages`;
        console.log(`[api] tools PDF extracted ${fullText.length} chars from ${pdf.pageCount} pages`);
      } catch (err) {
        console.warn('[api] tools PDF extractText warning:', err.message);
      }
      if (!fullText || fullText.length < 40) {
        mediaPart = {
          mimeType: req.file.mimetype || 'application/pdf',
          base64: req.file.buffer.toString('base64'),
        };
        fullText = `Scanned PDF document: ${titleHint}. Read every page carefully from the attached PDF.`;
      }
    } else {
      if (fullText.length < 15) {
        return res.status(400).json({ error: 'Paste at least a couple lines of notes or Quizlet terms!' });
      }
      titleHint = titleHint || (sourceType === 'quizlet' ? 'Quizlet Deck' : 'Study Notes');
      sourceMeta = `${fullText.split(/\s+/).length} words`;
    }

    if (!hasLiveProviders()) {
      return res.status(503).json({
        error: 'Study brain is currently offline. Reconnect or try again in a moment!',
      });
    }

    const studyContext = mediaPart
      ? fullText
      : await prepareHighYieldContext(fullText, titleHint, askJSON);

    if (outputMode === 'summary') {
      const prompt = buildSummaryPrompt(studyContext, titleHint);
      const aiRes = await askJSON(
        [{ role: 'user', content: prompt }],
        {
          temperature: 0.3,
          maxOutputTokens: 2200,
          media: mediaPart || undefined,
          needsImage: Boolean(mediaPart),
        },
        isValidSummaryResult
      );
      if (aiRes.offline || !aiRes.data) {
        return res.status(503).json({
          error:
            aiRes.text ||
            'Blueprint study brain is momentarily busy—please wait a few seconds and try again!',
        });
      }
      return res.json({
        mode: 'summary',
        summary: aiRes.data,
        rawText: fullText.slice(0, 18000),
        sourceMeta,
      });
    }

    // Default: Interactive Gizmo-style Flashcards
    const prompt = buildFlashcardsPrompt(studyContext, titleHint);
    const aiRes = await askJSON(
      [{ role: 'user', content: prompt }],
      {
        temperature: 0.3,
        maxOutputTokens: 2400,
        media: mediaPart || undefined,
        needsImage: Boolean(mediaPart),
      },
      isValidFlashcardsResult
    );

    if (aiRes.offline || !aiRes.data) {
      const qPairs = sourceType === 'quizlet' ? parseQuizletPairs(fullText) : [];
      if (qPairs.length >= 2) {
        const cards = qPairs.slice(0, 20).map((p, idx) => ({
          id: `q${idx + 1}`,
          front: p.term,
          back: p.def,
          answer: p.term,
          cloze: `${p.def} — Term: ____`,
          choices: [
            p.term,
            ...qPairs
              .filter((_, j) => j !== idx)
              .slice(0, 3)
              .map((o) => o.term),
          ],
          simpleExplain: p.def,
          hint: `Starts with "${p.term.slice(0, 2)}..."`,
        }));
        return res.json({
          mode: 'flashcards',
          flashcards: { title: titleHint || 'Quizlet Deck', cards },
          rawText: fullText.slice(0, 18000),
          sourceMeta,
        });
      }
      return res.status(503).json({
        error:
          aiRes.text ||
          'Blueprint study brain is momentarily busy—please wait a few seconds and try again!',
      });
    }

    return res.json({
      mode: 'flashcards',
      flashcards: aiRes.data,
      rawText: fullText.slice(0, 18000),
      sourceMeta,
    });
  } catch (err) {
    console.error('[api] /api/tools/run error:', err.message);
    res.status(400).json({ error: err.message || 'Could not process that study material right now.' });
  }
});

// Clean JSON error handler for Multer upload limits & unexpected errors
app.use((err, _req, res, _next) => {
  if (err && err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        error: 'That file is larger than 50 MB. Try compressing it or splitting it into smaller parts!',
      });
    }
    return res.status(400).json({ error: `Upload error: ${err.message}` });
  }
  console.error('[api] unhandled error:', err?.message || err);
  return res.status(500).json({ error: 'Something went wrong on the server. Please try again.' });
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
