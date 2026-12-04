import {
  isSupabaseEnabled,
  readLocalDb,
  supabaseFetch,
  writeLocalDb,
} from './db.js';

const ALLOWED_EMOJIS = ['❤️', '😂', '🔥', '👍', '😮', '👏'];
const TYPING_TTL_MS = 4500;
const typingChannels = new Map(); // channelKey -> Map<userId, { id, nickname, avatar_url, ts }>

export function setChannelTyping(channelKey, user, isTyping = true) {
  const key = String(channelKey || '').trim().slice(0, 120);
  if (!key || !user?.id) return [];
  let bucket = typingChannels.get(key);
  if (!bucket) {
    bucket = new Map();
    typingChannels.set(key, bucket);
  }
  if (isTyping) {
    bucket.set(user.id, {
      id: user.id,
      nickname: user.nickname || user.username || 'Student',
      avatar_url: user.avatar_url || '',
      ts: Date.now(),
    });
  } else {
    bucket.delete(user.id);
  }
  return getChannelTypers(key, user.id);
}

export function getChannelTypers(channelKey, excludeUserId = null) {
  const key = String(channelKey || '').trim().slice(0, 120);
  const bucket = typingChannels.get(key);
  if (!bucket) return [];
  const now = Date.now();
  const active = [];
  for (const [uid, info] of bucket.entries()) {
    if (now - info.ts > TYPING_TTL_MS) {
      bucket.delete(uid);
    } else if (uid !== excludeUserId) {
      active.push({ id: info.id, nickname: info.nickname, avatar_url: info.avatar_url });
    }
  }
  return active;
}

export function dmChannelKey(uidA, uidB) {
  return `dm:${[String(uidA || ''), String(uidB || '')].sort().join(':')}`;
}

function ensureChatMeta(db) {
  if (!db.chat_meta || typeof db.chat_meta !== 'object') {
    db.chat_meta = {};
  }
  return db.chat_meta;
}

export function saveChatReplyMeta(messageId, replyTo) {
  if (!messageId || !replyTo || typeof replyTo !== 'object') return null;
  const clean = {
    id: String(replyTo.id || '').slice(0, 80),
    authorName: String(replyTo.authorName || 'Student').slice(0, 60),
    snippet: String(replyTo.snippet || '').slice(0, 140),
  };
  if (!clean.id) return null;
  const db = readLocalDb();
  const meta = ensureChatMeta(db);
  meta[messageId] = { ...(meta[messageId] || {}), replyTo: clean };
  writeLocalDb(db);
  return clean;
}

export function hydrateChatMetaList(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return messages || [];
  const db = readLocalDb();
  const meta = db.chat_meta || {};
  return messages.map((m) => {
    const entry = meta[m.id];
    if (!entry) return m;
    return {
      ...m,
      replyTo: entry.replyTo || null,
      reactions: entry.reactions || {},
      editedAt: entry.editedAt || null,
    };
  });
}

export function toggleChatReaction(messageId, userId, emoji) {
  const cleanEmoji = String(emoji || '').trim();
  if (!ALLOWED_EMOJIS.includes(cleanEmoji)) {
    throw new Error('Unsupported reaction.');
  }
  const db = readLocalDb();
  const meta = ensureChatMeta(db);
  const entry = meta[messageId] || {};
  const reactions = { ...(entry.reactions || {}) };
  const currentUsers = Array.isArray(reactions[cleanEmoji]) ? [...reactions[cleanEmoji]] : [];
  const idx = currentUsers.indexOf(userId);
  if (idx >= 0) {
    currentUsers.splice(idx, 1);
  } else {
    currentUsers.push(userId);
  }
  if (currentUsers.length > 0) {
    reactions[cleanEmoji] = currentUsers;
  } else {
    delete reactions[cleanEmoji];
  }
  meta[messageId] = { ...entry, reactions };
  writeLocalDb(db);
  return reactions;
}

const SCOPE_CONFIG = {
  global: { table: 'global_messages', localKey: 'global_messages', ownerCol: 'user_id' },
  circle: { table: 'circle_messages', localKey: 'circle_messages', ownerCol: 'user_id' },
  dm: { table: 'direct_messages', localKey: 'direct_messages', ownerCol: 'sender_id' },
};

export async function editChatMessage(scope, messageId, userId, newContent, isDev = false) {
  const cfg = SCOPE_CONFIG[scope];
  if (!cfg) throw new Error('Invalid chat scope.');
  const clean = String(newContent || '').trim().slice(0, 1000);
  if (!clean) throw new Error('Message cannot be empty.');

  const editedAt = new Date().toISOString();

  if (isSupabaseEnabled()) {
    try {
      const q = isDev
        ? `id=eq.${encodeURIComponent(messageId)}`
        : `id=eq.${encodeURIComponent(messageId)}&${cfg.ownerCol}=eq.${encodeURIComponent(userId)}`;
      await supabaseFetch(cfg.table, {
        method: 'PATCH',
        query: q,
        body: { content: clean },
      });
    } catch {
      // also update local fallback below
    }
  }

  const db = readLocalDb();
  const list = Array.isArray(db[cfg.localKey]) ? db[cfg.localKey] : [];
  const row = list.find((m) => m.id === messageId);
  if (row) {
    if (!isDev && row[cfg.ownerCol] !== userId) {
      throw new Error('You can only edit your own messages.');
    }
    row.content = clean;
  }
  const meta = ensureChatMeta(db);
  meta[messageId] = { ...(meta[messageId] || {}), editedAt };
  writeLocalDb(db);

  return { ok: true, content: clean, editedAt };
}

export async function unsendChatMessage(scope, messageId, userId, isDev = false) {
  const cfg = SCOPE_CONFIG[scope];
  if (!cfg) throw new Error('Invalid chat scope.');

  if (isSupabaseEnabled()) {
    try {
      const q = isDev
        ? `id=eq.${encodeURIComponent(messageId)}`
        : `id=eq.${encodeURIComponent(messageId)}&${cfg.ownerCol}=eq.${encodeURIComponent(userId)}`;
      await supabaseFetch(cfg.table, {
        method: 'DELETE',
        query: q,
      });
    } catch {
      // also remove from local fallback below
    }
  }

  const db = readLocalDb();
  if (Array.isArray(db[cfg.localKey])) {
    db[cfg.localKey] = db[cfg.localKey].filter((m) =>
      isDev ? m.id !== messageId : !(m.id === messageId && m[cfg.ownerCol] === userId)
    );
  }
  if (db.chat_meta && db.chat_meta[messageId]) {
    delete db.chat_meta[messageId];
  }
  writeLocalDb(db);
  return { ok: true };
}
