/**
 * Blueprint Data Persistence Layer (Spec Section 8)
 *
 * Implements the 6 required tables:
 *   users, materials, topics, sessions, usage, provider_state
 *
 * Automatically uses Supabase (free tier) if SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
 * are present in environment variables. Otherwise persists locally in
 * server/data/blueprint.db.json so Blueprint works immediately with zero setup.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'blueprint-data')
  : path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'blueprint.db.json');

const SUPABASE_URL = (process.env.SUPABASE_URL || '')
  .trim()
  .replace(/\/+$/, '')
  .replace(/\/rest\/v1$/i, '');
const SUPABASE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const USE_SUPABASE = Boolean(SUPABASE_URL && SUPABASE_KEY);

// Default local database shape
function createEmptyDb() {
  return {
    users: [],
    materials: [],
    topics: [],
    sessions: [],
    usage: [],
    provider_state: [],
    friendships: [],
    global_messages: [],
    circles: [],
    circle_members: [],
    circle_messages: [],
    circle_battles: [],
    battle_entries: [],
  };
}

export function isSupabaseEnabled() {
  return USE_SUPABASE;
}

export function readLocalDb() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_FILE)) {
      const initial = createEmptyDb();
      fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
      return initial;
    }
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return { ...createEmptyDb(), ...parsed };
  } catch (err) {
    console.error('[db] Failed to read local DB, resetting:', err.message);
    return createEmptyDb();
  }
}

export function writeLocalDb(data) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const serialized = JSON.stringify(data, null, 2);
  try {
    const tmpFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, serialized, 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch {
    // Windows can briefly throw EPERM on rename over an indexed file; fall back to direct write
    fs.writeFileSync(DB_FILE, serialized, 'utf8');
  }
}

// Lightweight Supabase REST helper (no extra SDK bloat)
export async function supabaseFetch(table, { method = 'GET', query = '', body, prefer } = {}) {
  const url = `${SUPABASE_URL}/rest/v1/${table}${query ? `?${query}` : ''}`;
  const headers = {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    'Content-Type': 'application/json',
  };
  if (prefer) headers.Prefer = prefer;

  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase ${method} ${table} failed (${res.status}): ${text}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export function getTodayDateString() {
  return new Date().toISOString().slice(0, 10);
}

export function getStorageMode() {
  return USE_SUPABASE ? 'supabase' : 'local-json';
}

// ---------- USERS ----------

export async function createUser(nickname) {
  const cleanName = String(nickname || 'Student').trim().slice(0, 40) || 'Student';
  if (USE_SUPABASE) {
    const rows = await supabaseFetch('users', {
      method: 'POST',
      body: { nickname: cleanName },
      prefer: 'return=representation',
    });
    return rows[0];
  }
  const db = readLocalDb();
  const user = {
    id: crypto.randomUUID(),
    nickname: cleanName,
    created_at: new Date().toISOString(),
  };
  db.users.push(user);
  writeLocalDb(db);
  return user;
}

export async function getUserByUsername(username) {
  const clean = String(username || '').trim().toLowerCase();
  if (!clean) return null;
  if (USE_SUPABASE) {
    const rows = await supabaseFetch('users', {
      query: `username=eq.${encodeURIComponent(clean)}&limit=1`,
    });
    return rows?.[0] || null;
  }
  const db = readLocalDb();
  return db.users.find((u) => (u.username || '').toLowerCase() === clean) || null;
}

export async function createAccount({
  username,
  passwordHash,
  nickname,
  age = null,
  educationLevel = '',
  yearOrGrade = '',
  course = '',
  isTeacher = false,
  institution = '',
}) {
  const cleanUsername = String(username || '').trim().toLowerCase();
  const cleanName = String(nickname || cleanUsername || 'Student').trim().slice(0, 40) || 'Student';
  const cleanAge = age && Number.isFinite(Number(age)) ? Number(age) : null;
  const cleanEdu = String(educationLevel || '').trim().slice(0, 30);
  const cleanYear = String(yearOrGrade || '').trim().slice(0, 40);
  const cleanCourse = String(course || '').trim().slice(0, 80);
  const cleanInst = String(institution || '').trim().slice(0, 120);

  if (USE_SUPABASE) {
    try {
      const rows = await supabaseFetch('users', {
        method: 'POST',
        body: {
          username: cleanUsername,
          password_hash: passwordHash,
          nickname: cleanName,
          age: cleanAge,
          education_level: cleanEdu,
          year_or_grade: cleanYear,
          course: cleanCourse,
          is_teacher: Boolean(isTeacher),
          institution: cleanInst,
        },
        prefer: 'return=representation',
      });
      return rows[0];
    } catch (err) {
      if (/age|education_level|year_or_grade|course|is_teacher|institution|PGRST204/i.test(err.message || '')) {
        const rows = await supabaseFetch('users', {
          method: 'POST',
          body: {
            username: cleanUsername,
            password_hash: passwordHash,
            nickname: cleanName,
          },
          prefer: 'return=representation',
        });
        return rows[0];
      }
      throw err;
    }
  }
  const db = readLocalDb();
  const user = {
    id: crypto.randomUUID(),
    username: cleanUsername,
    password_hash: passwordHash,
    nickname: cleanName,
    bio: '',
    avatar_url: '',
    age: cleanAge,
    education_level: cleanEdu,
    year_or_grade: cleanYear,
    course: cleanCourse,
    is_teacher: Boolean(isTeacher),
    institution: cleanInst,
    xp: 0,
    battles_won: 0,
    created_at: new Date().toISOString(),
  };
  db.users.push(user);
  writeLocalDb(db);
  return user;
}

export async function getUser(userId) {
  if (!userId) return null;
  if (USE_SUPABASE) {
    const rows = await supabaseFetch('users', {
      query: `id=eq.${encodeURIComponent(userId)}&limit=1`,
    });
    return rows?.[0] || null;
  }
  const db = readLocalDb();
  return db.users.find((u) => u.id === userId) || null;
}

export async function updateUserNickname(userId, nickname) {
  const cleanName = String(nickname || 'Student').trim().slice(0, 40) || 'Student';
  if (USE_SUPABASE) {
    const rows = await supabaseFetch('users', {
      method: 'PATCH',
      query: `id=eq.${encodeURIComponent(userId)}`,
      body: { nickname: cleanName },
      prefer: 'return=representation',
    });
    return rows?.[0] || null;
  }
  const db = readLocalDb();
  const user = db.users.find((u) => u.id === userId);
  if (!user) return null;
  user.nickname = cleanName;
  writeLocalDb(db);
  return user;
}

export async function updateUserAvatar(userId, avatarUrl) {
  const cleanUrl = String(avatarUrl || '').trim();
  if (USE_SUPABASE) {
    const rows = await supabaseFetch('users', {
      method: 'PATCH',
      query: `id=eq.${encodeURIComponent(userId)}`,
      body: { avatar_url: cleanUrl },
      prefer: 'return=representation',
    });
    return rows?.[0] || null;
  }
  const db = readLocalDb();
  const user = db.users.find((u) => u.id === userId);
  if (!user) return null;
  user.avatar_url = cleanUrl;
  writeLocalDb(db);
  return user;
}

function getLocalProfileExtras(userId) {
  try {
    const db = readLocalDb();
    return (db.profile_extras && db.profile_extras[userId]) || {};
  } catch {
    return {};
  }
}

function saveLocalProfileExtras(userId, patch) {
  try {
    const db = readLocalDb();
    if (!db.profile_extras || typeof db.profile_extras !== 'object') db.profile_extras = {};
    db.profile_extras[userId] = { ...(db.profile_extras[userId] || {}), ...patch };
    writeLocalDb(db);
  } catch {
    // ignore
  }
}

export function attachProfileExtras(user) {
  if (!user) return null;
  const extras = getLocalProfileExtras(user.id);
  return {
    ...user,
    bio: user.bio !== undefined && user.bio !== '' ? user.bio : extras.bio || '',
    banner_url:
      user.banner_url !== undefined && user.banner_url !== ''
        ? user.banner_url
        : extras.banner_url || '',
  };
}

export async function updateUserProfile(userId, { nickname, username, bio, bannerUrl }) {
  const updates = {};
  if (nickname !== undefined) {
    updates.nickname = String(nickname || 'Student').trim().slice(0, 40) || 'Student';
  }
  if (username !== undefined) {
    updates.username = String(username || '').trim().toLowerCase();
  }
  if (bio !== undefined) {
    updates.bio = String(bio || '').trim().slice(0, 240);
  }
  if (bannerUrl !== undefined) {
    updates.banner_url = String(bannerUrl || '').trim();
  }

  // Always mirror bio & banner_url to local extras so it works even before Supabase SQL migration
  const extrasPatch = {};
  if (bio !== undefined) extrasPatch.bio = updates.bio;
  if (bannerUrl !== undefined) extrasPatch.banner_url = updates.banner_url;
  if (Object.keys(extrasPatch).length > 0) {
    saveLocalProfileExtras(userId, extrasPatch);
  }

  if (USE_SUPABASE) {
    try {
      const rows = await supabaseFetch('users', {
        method: 'PATCH',
        query: `id=eq.${encodeURIComponent(userId)}`,
        body: updates,
        prefer: 'return=representation',
      });
      return attachProfileExtras(rows?.[0] || null);
    } catch (err) {
      // Fallback if Supabase doesn't have bio/banner_url columns yet
      if (/bio|banner_url|column|PGRST204/i.test(err.message || '')) {
        const coreUpdates = {};
        if (updates.nickname !== undefined) coreUpdates.nickname = updates.nickname;
        if (updates.username !== undefined) coreUpdates.username = updates.username;
        if (Object.keys(coreUpdates).length > 0) {
          const rows = await supabaseFetch('users', {
            method: 'PATCH',
            query: `id=eq.${encodeURIComponent(userId)}`,
            body: coreUpdates,
            prefer: 'return=representation',
          });
          return attachProfileExtras(rows?.[0] || null);
        }
        const current = await getUser(userId);
        return attachProfileExtras(current);
      }
      throw err;
    }
  }
  const db = readLocalDb();
  const user = db.users.find((u) => u.id === userId);
  if (!user) return null;
  Object.assign(user, updates);
  writeLocalDb(db);
  return attachProfileExtras(user);
}

export async function updateUserPassword(userId, passwordHash) {
  if (USE_SUPABASE) {
    const rows = await supabaseFetch('users', {
      method: 'PATCH',
      query: `id=eq.${encodeURIComponent(userId)}`,
      body: { password_hash: passwordHash },
      prefer: 'return=representation',
    });
    return rows?.[0] || null;
  }
  const db = readLocalDb();
  const user = db.users.find((u) => u.id === userId);
  if (!user) return null;
  user.password_hash = passwordHash;
  writeLocalDb(db);
  return user;
}

export async function updateUserRole(userId, role) {
  const allowed = ['user', 'vip', 'mod', 'verified', 'dev'];
  const cleanRole = allowed.includes(String(role || '').toLowerCase())
    ? String(role).toLowerCase()
    : 'user';
  if (USE_SUPABASE) {
    const rows = await supabaseFetch('users', {
      method: 'PATCH',
      query: `id=eq.${encodeURIComponent(userId)}`,
      body: { role: cleanRole },
      prefer: 'return=representation',
    });
    return rows?.[0] || null;
  }
  const db = readLocalDb();
  const user = db.users.find((u) => u.id === userId);
  if (!user) return null;
  user.role = cleanRole;
  writeLocalDb(db);
  return user;
}

export async function deleteUserAccount(userId) {
  if (USE_SUPABASE) {
    await supabaseFetch('users', {
      method: 'DELETE',
      query: `id=eq.${encodeURIComponent(userId)}`,
    });
    return true;
  }
  const db = readLocalDb();
  const exists = db.users.some((u) => u.id === userId);
  if (!exists) return false;
  const userMatIds = new Set(db.materials.filter((m) => m.user_id === userId).map((m) => m.id));
  db.users = db.users.filter((u) => u.id !== userId);
  db.materials = db.materials.filter((m) => m.user_id !== userId);
  db.topics = db.topics.filter((t) => !userMatIds.has(t.material_id));
  db.sessions = db.sessions.filter((s) => s.user_id !== userId);
  db.friendships = (db.friendships || []).filter((f) => f.requester_id !== userId && f.addressee_id !== userId);
  db.global_messages = (db.global_messages || []).filter((m) => m.user_id !== userId);
  db.circle_members = (db.circle_members || []).filter((m) => m.user_id !== userId);
  db.circle_messages = (db.circle_messages || []).filter((m) => m.user_id !== userId);
  db.social_posts = (db.social_posts || []).filter((p) => p.user_id !== userId);
  db.post_likes = (db.post_likes || []).filter((l) => l.user_id !== userId);
  db.post_comments = (db.post_comments || []).filter((c) => c.user_id !== userId);
  db.user_stories = (db.user_stories || []).filter((s) => s.user_id !== userId);
  writeLocalDb(db);
  return true;
}

// ---------- MATERIALS & TOPICS ----------

export async function createMaterialWithTopics(userId, title, rawText, topicsInput) {
  if (USE_SUPABASE) {
    const matRows = await supabaseFetch('materials', {
      method: 'POST',
      body: { user_id: userId, title, raw_text: rawText },
      prefer: 'return=representation',
    });
    const material = matRows[0];
    const topicPayloads = topicsInput.map((t) => ({
      material_id: material.id,
      title: t.title,
      summary: t.summary,
      key_terms: t.key_terms || [],
      source_excerpt: t.source_excerpt || '',
      status: 'not_started',
    }));
    const createdTopics = await supabaseFetch('topics', {
      method: 'POST',
      body: topicPayloads,
      prefer: 'return=representation',
    });
    return { material, topics: createdTopics };
  }

  const db = readLocalDb();
  const now = new Date().toISOString();
  const material = {
    id: crypto.randomUUID(),
    user_id: userId,
    title,
    raw_text: rawText,
    created_at: now,
  };
  db.materials.push(material);

  const topics = topicsInput.map((t) => ({
    id: crypto.randomUUID(),
    material_id: material.id,
    title: t.title,
    summary: t.summary,
    key_terms: Array.isArray(t.key_terms) ? t.key_terms : [],
    source_excerpt: t.source_excerpt || '',
    status: t.status || 'not_started',
    created_at: now,
  }));
  db.topics.push(...topics);
  writeLocalDb(db);
  return { material, topics };
}

export async function getUserMaterialsAndTopics(userId) {
  if (USE_SUPABASE) {
    const materials = await supabaseFetch('materials', {
      query: `user_id=eq.${encodeURIComponent(userId)}&order=created_at.desc`,
    });
    if (!materials.length) return { materials: [], topics: [] };
    const matIds = materials.map((m) => m.id).join(',');
    const topics = await supabaseFetch('topics', {
      query: `material_id=in.(${matIds})&order=created_at.asc`,
    });
    return { materials, topics };
  }

  const db = readLocalDb();
  const materials = db.materials
    .filter((m) => m.user_id === userId)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const matSet = new Set(materials.map((m) => m.id));
  const topics = db.topics.filter((t) => matSet.has(t.material_id));
  return { materials, topics };
}

export async function getTopic(topicId) {
  if (USE_SUPABASE) {
    const rows = await supabaseFetch('topics', {
      query: `id=eq.${encodeURIComponent(topicId)}&limit=1`,
    });
    return rows?.[0] || null;
  }
  const db = readLocalDb();
  return db.topics.find((t) => t.id === topicId) || null;
}

export async function updateTopicStatus(topicId, status) {
  const valid = ['not_started', 'shaky', 'solid'].includes(status) ? status : 'shaky';
  if (USE_SUPABASE) {
    const rows = await supabaseFetch('topics', {
      method: 'PATCH',
      query: `id=eq.${encodeURIComponent(topicId)}`,
      body: { status: valid },
      prefer: 'return=representation',
    });
    return rows?.[0] || null;
  }
  const db = readLocalDb();
  const topic = db.topics.find((t) => t.id === topicId);
  if (!topic) return null;
  topic.status = valid;
  writeLocalDb(db);
  return topic;
}

export async function deleteMaterial(materialId, userId) {
  if (USE_SUPABASE) {
    await supabaseFetch('materials', {
      method: 'DELETE',
      query: `id=eq.${encodeURIComponent(materialId)}&user_id=eq.${encodeURIComponent(userId)}`,
    });
    return true;
  }
  const db = readLocalDb();
  const mat = db.materials.find((m) => m.id === materialId && m.user_id === userId);
  if (!mat) return false;
  const topicIds = new Set(db.topics.filter((t) => t.material_id === materialId).map((t) => t.id));
  db.materials = db.materials.filter((m) => m.id !== materialId);
  db.topics = db.topics.filter((t) => t.material_id !== materialId);
  db.sessions = db.sessions.filter((s) => !topicIds.has(s.topic_id));
  writeLocalDb(db);
  return true;
}

export async function deleteTopic(topicId) {
  if (USE_SUPABASE) {
    await supabaseFetch('topics', {
      method: 'DELETE',
      query: `id=eq.${encodeURIComponent(topicId)}`,
    });
    return true;
  }
  const db = readLocalDb();
  db.topics = db.topics.filter((t) => t.id !== topicId);
  db.sessions = db.sessions.filter((s) => s.topic_id !== topicId);
  writeLocalDb(db);
  return true;
}

export async function deleteAllUserMaterials(userId) {
  if (USE_SUPABASE) {
    await supabaseFetch('materials', {
      method: 'DELETE',
      query: `user_id=eq.${encodeURIComponent(userId)}`,
    });
    return true;
  }
  const db = readLocalDb();
  const matIds = new Set(db.materials.filter((m) => m.user_id === userId).map((m) => m.id));
  const topicIds = new Set(db.topics.filter((t) => matIds.has(t.material_id)).map((t) => t.id));
  db.materials = db.materials.filter((m) => m.user_id !== userId);
  db.topics = db.topics.filter((t) => !matIds.has(t.material_id));
  db.sessions = db.sessions.filter((s) => !topicIds.has(s.topic_id));
  writeLocalDb(db);
  return true;
}

// ---------- SESSIONS ----------

export async function createSession(userId, topicId, initialMessage) {
  const transcript = initialMessage ? [initialMessage] : [];
  if (USE_SUPABASE) {
    const rows = await supabaseFetch('sessions', {
      method: 'POST',
      body: {
        user_id: userId,
        topic_id: topicId,
        transcript,
        report: null,
        quiz: null,
        quiz_score: null,
      },
      prefer: 'return=representation',
    });
    return rows[0];
  }
  const db = readLocalDb();
  const session = {
    id: crypto.randomUUID(),
    user_id: userId,
    topic_id: topicId,
    transcript,
    report: null,
    quiz: null,
    quiz_score: null,
    created_at: new Date().toISOString(),
  };
  db.sessions.push(session);
  writeLocalDb(db);
  return session;
}

export async function getSession(sessionId) {
  if (USE_SUPABASE) {
    const rows = await supabaseFetch('sessions', {
      query: `id=eq.${encodeURIComponent(sessionId)}&limit=1`,
    });
    return rows?.[0] || null;
  }
  const db = readLocalDb();
  return db.sessions.find((s) => s.id === sessionId) || null;
}

export async function getUserSessions(userId) {
  if (USE_SUPABASE) {
    return supabaseFetch('sessions', {
      query: `user_id=eq.${encodeURIComponent(userId)}&order=created_at.desc&limit=50`,
    });
  }
  const db = readLocalDb();
  return db.sessions
    .filter((s) => s.user_id === userId)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

export async function updateSession(sessionId, patch) {
  if (USE_SUPABASE) {
    const rows = await supabaseFetch('sessions', {
      method: 'PATCH',
      query: `id=eq.${encodeURIComponent(sessionId)}`,
      body: patch,
      prefer: 'return=representation',
    });
    return rows?.[0] || null;
  }
  const db = readLocalDb();
  const session = db.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  Object.assign(session, patch);
  writeLocalDb(db);
  return session;
}

export async function deleteSession(sessionId, userId) {
  if (USE_SUPABASE) {
    await supabaseFetch('sessions', {
      method: 'DELETE',
      query: `id=eq.${encodeURIComponent(sessionId)}&user_id=eq.${encodeURIComponent(userId)}`,
    });
    return true;
  }
  const db = readLocalDb();
  const before = db.sessions.length;
  db.sessions = db.sessions.filter((s) => !(s.id === sessionId && s.user_id === userId));
  writeLocalDb(db);
  return db.sessions.length < before;
}

// ---------- USAGE (Per-user daily session cap) ----------

export async function getDailyUsage(userId, date = getTodayDateString()) {
  if (USE_SUPABASE) {
    const rows = await supabaseFetch('usage', {
      query: `user_id=eq.${encodeURIComponent(userId)}&date=eq.${encodeURIComponent(date)}&limit=1`,
    });
    return rows?.[0]?.sessions_count || 0;
  }
  const db = readLocalDb();
  const row = db.usage.find((u) => u.user_id === userId && u.date === date);
  return row ? row.sessions_count : 0;
}

export async function incrementDailyUsage(userId, date = getTodayDateString()) {
  const current = await getDailyUsage(userId, date);
  const nextCount = current + 1;
  if (USE_SUPABASE) {
    await supabaseFetch('usage', {
      method: 'POST',
      query: 'on_conflict=user_id,date',
      body: { user_id: userId, date, sessions_count: nextCount },
      prefer: 'resolution=merge-duplicates',
    });
    return nextCount;
  }
  const db = readLocalDb();
  const existing = db.usage.find((u) => u.user_id === userId && u.date === date);
  if (existing) {
    existing.sessions_count = nextCount;
  } else {
    db.usage.push({ user_id: userId, date, sessions_count: nextCount });
  }
  writeLocalDb(db);
  return nextCount;
}

// ---------- PROVIDER_STATE (Persistent AI Router Cooldowns) ----------

export async function getProviderState(provider) {
  if (USE_SUPABASE) {
    const rows = await supabaseFetch('provider_state', {
      query: `provider=eq.${encodeURIComponent(provider)}&limit=1`,
    });
    return rows?.[0] || null;
  }
  const db = readLocalDb();
  return db.provider_state.find((p) => p.provider === provider) || null;
}

export async function getAllProviderStates() {
  if (USE_SUPABASE) {
    return (await supabaseFetch('provider_state')) || [];
  }
  const db = readLocalDb();
  return db.provider_state;
}

export async function setProviderCooldown(provider, blockedUntilIso) {
  if (USE_SUPABASE) {
    await supabaseFetch('provider_state', {
      method: 'POST',
      query: 'on_conflict=provider',
      body: { provider, blocked_until: blockedUntilIso },
      prefer: 'resolution=merge-duplicates',
    });
    return;
  }
  const db = readLocalDb();
  const existing = db.provider_state.find((p) => p.provider === provider);
  if (existing) {
    existing.blocked_until = blockedUntilIso;
  } else {
    db.provider_state.push({ provider, blocked_until: blockedUntilIso });
  }
  writeLocalDb(db);
}

// ---------- STARTER SAMPLE DECK SEEDER ----------

export async function seedStarterDeckIfEmpty(userId) {
  const { materials } = await getUserMaterialsAndTopics(userId);
  if (materials.length > 0) return;

  const sampleRaw = `Cellular Respiration & Energy Transfer
Cells harvest chemical energy from glucose through three main stages: glycolysis, the citric acid cycle (Krebs cycle), and oxidative phosphorylation.

Glycolysis happens in the cytoplasm and does not require oxygen (anaerobic). It splits one 6-carbon glucose molecule into two 3-carbon pyruvate molecules, yielding a net gain of 2 ATP and 2 NADH.

The Citric Acid Cycle takes place in the mitochondrial matrix. Pyruvate is first converted to Acetyl-CoA, releasing CO2. Each turn of the cycle generates NADH and FADH2 electron carriers, along with 2 ATP per glucose and carbon dioxide waste.

Oxidative Phosphorylation occurs across the inner mitochondrial membrane. NADH and FADH2 drop off high-energy electrons to the Electron Transport Chain, pumping protons (H+) into the intermembrane space to build a proton gradient. Protons flow back through ATP synthase (chemiosmosis), generating about 28-32 ATP, with oxygen acting as the final electron acceptor to form water.`;

  await createMaterialWithTopics(userId, 'Cellular Respiration & ATP', sampleRaw, [
    {
      title: 'Glycolysis: Splitting Glucose',
      summary:
        'Glycolysis takes place in the cytoplasm and works without oxygen. It breaks one 6-carbon glucose molecule into two 3-carbon pyruvate molecules, producing a net gain of 2 ATP and 2 NADH electron carriers.',
      key_terms: ['Cytoplasm', 'Anaerobic', 'Pyruvate', '2 Net ATP', 'NADH'],
      source_excerpt:
        'Glycolysis happens in the cytoplasm and does not require oxygen (anaerobic). It splits one 6-carbon glucose molecule into two 3-carbon pyruvate molecules, yielding a net gain of 2 ATP and 2 NADH.',
      status: 'not_started',
    },
    {
      title: 'The Citric Acid (Krebs) Cycle',
      summary:
        'Inside the mitochondrial matrix, pyruvate becomes Acetyl-CoA and enters a loop of reactions that fully oxidizes carbon into CO2. Its main job is loading up electron carriers NADH and FADH2 for the final energy stage.',
      key_terms: ['Mitochondrial Matrix', 'Acetyl-CoA', 'NADH & FADH2', 'CO2 Release'],
      source_excerpt:
        'The Citric Acid Cycle takes place in the mitochondrial matrix. Pyruvate is first converted to Acetyl-CoA, releasing CO2. Each turn generates NADH and FADH2 electron carriers.',
      status: 'shaky',
    },
    {
      title: 'Electron Transport & ATP Synthase',
      summary:
        'High-energy electrons from NADH and FADH2 power proton pumps along the inner mitochondrial membrane. The resulting proton gradient drives ATP synthase via chemiosmosis to produce 28-32 ATP, while oxygen catches spent electrons to form water.',
      key_terms: ['Electron Transport Chain', 'Proton Gradient', 'Chemiosmosis', 'ATP Synthase', 'Oxygen Acceptor'],
      source_excerpt:
        'Protons flow back through ATP synthase (chemiosmosis), generating about 28-32 ATP, with oxygen acting as the final electron acceptor to form water.',
      status: 'solid',
    },
  ]);
}
