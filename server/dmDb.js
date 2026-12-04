import crypto from 'node:crypto';
import { hydrateChatMetaList, saveChatReplyMeta } from './chatExtras.js';
import {
  getUser,
  isSupabaseEnabled,
  readLocalDb,
  supabaseFetch,
  writeLocalDb,
} from './db.js';
import { toPublicProfile } from './socialDb.js';

function ensureLocalDms(db) {
  if (!Array.isArray(db.direct_messages)) db.direct_messages = [];
  return db;
}

async function getUsersMap(ids) {
  const unique = Array.from(new Set((ids || []).filter(Boolean)));
  if (!unique.length) return new Map();
  if (isSupabaseEnabled()) {
    try {
      const inList = unique.map((id) => `"${id}"`).join(',');
      const rows =
        (await supabaseFetch('users', { query: `id=in.(${encodeURIComponent(inList)})` })) || [];
      return new Map(rows.map((u) => [u.id, u]));
    } catch {
      // fall through
    }
  }
  const db = readLocalDb();
  const set = new Set(unique);
  return new Map((db.users || []).filter((u) => set.has(u.id)).map((u) => [u.id, u]));
}

const FALLBACK_USER = (uid) => ({
  id: uid,
  nickname: 'Student',
  avatar_url: '',
  role: 'user',
  xp: 0,
  battles_won: 0,
  level: 1,
  rankTitle: 'Apprentice Drafter',
});

export async function getDmConversations(userId) {
  let rows = [];
  let usedLocal = false;

  if (isSupabaseEnabled()) {
    try {
      const filter = `or=(sender_id.eq.${encodeURIComponent(userId)},recipient_id.eq.${encodeURIComponent(userId)})`;
      rows =
        (await supabaseFetch('direct_messages', {
          query: `${filter}&order=created_at.desc&limit=300`,
        })) || [];
    } catch {
      usedLocal = true;
    }
  } else {
    usedLocal = true;
  }

  if (usedLocal) {
    const db = ensureLocalDms(readLocalDb());
    rows = db.direct_messages
      .filter((m) => m.sender_id === userId || m.recipient_id === userId)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }

  const byPartner = new Map();
  for (const m of rows) {
    const partnerId = m.sender_id === userId ? m.recipient_id : m.sender_id;
    if (!partnerId || partnerId === userId) continue;
    const existing = byPartner.get(partnerId);
    if (!existing) {
      byPartner.set(partnerId, {
        partnerId,
        lastMessage: m.content || (m.attachment ? `Sent ${m.attachment.name || 'an attachment'}` : ''),
        lastSenderId: m.sender_id,
        lastAt: m.created_at,
        messageCount: 1,
      });
    } else {
      existing.messageCount += 1;
    }
  }

  const partnerIds = Array.from(byPartner.keys());
  const userMap = await getUsersMap(partnerIds);

  return partnerIds
    .map((pid) => {
      const item = byPartner.get(pid);
      return {
        partner: toPublicProfile(userMap.get(pid)) || FALLBACK_USER(pid),
        lastMessage: item.lastMessage,
        lastSenderId: item.lastSenderId,
        lastAt: item.lastAt,
        messageCount: item.messageCount,
      };
    })
    .sort((a, b) => new Date(b.lastAt) - new Date(a.lastAt));
}

export async function getDmMessages(userId, partnerId, limit = 80) {
  let rows = [];
  let usedLocal = false;

  if (isSupabaseEnabled()) {
    try {
      const u = encodeURIComponent(userId);
      const p = encodeURIComponent(partnerId);
      const filter = `or=(and(sender_id.eq.${u},recipient_id.eq.${p}),and(sender_id.eq.${p},recipient_id.eq.${u}))`;
      rows =
        (await supabaseFetch('direct_messages', {
          query: `${filter}&order=created_at.desc&limit=${limit}`,
        })) || [];
      rows.reverse();
    } catch {
      usedLocal = true;
    }
  } else {
    usedLocal = true;
  }

  if (usedLocal) {
    const db = ensureLocalDms(readLocalDb());
    rows = db.direct_messages
      .filter(
        (m) =>
          (m.sender_id === userId && m.recipient_id === partnerId) ||
          (m.sender_id === partnerId && m.recipient_id === userId)
      )
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
      .slice(-limit);
  }

  const userMap = await getUsersMap([userId, partnerId]);
  const partner = toPublicProfile(userMap.get(partnerId)) || FALLBACK_USER(partnerId);
  const messages = hydrateChatMetaList(
    rows.map((m) => ({
      ...m,
      sender: toPublicProfile(userMap.get(m.sender_id)) || FALLBACK_USER(m.sender_id),
    }))
  );

  return { partner, messages };
}

export async function sendDmMessage(
  senderId,
  recipientId,
  content = '',
  attachment = null,
  replyTo = null
) {
  if (!recipientId || senderId === recipientId) {
    throw new Error('Pick another student to message.');
  }
  const clean = String(content || '').trim().slice(0, 1000);
  const safeAttachment =
    attachment && typeof attachment === 'object'
      ? {
          kind: ['image', 'file', 'deck'].includes(attachment.kind) ? attachment.kind : 'file',
          name: String(attachment.name || 'Attachment').slice(0, 120),
          mimeType: String(attachment.mimeType || '').slice(0, 120),
          size: Number(attachment.size) || 0,
          dataUrl: typeof attachment.dataUrl === 'string' ? attachment.dataUrl : undefined,
          deck: attachment.deck || undefined,
        }
      : null;

  if (!clean && !safeAttachment) {
    throw new Error('Write a message or attach a file first.');
  }

  let row = null;
  if (isSupabaseEnabled()) {
    try {
      const body = { sender_id: senderId, recipient_id: recipientId, content: clean };
      if (safeAttachment) body.attachment = safeAttachment;
      const rows = await supabaseFetch('direct_messages', {
        method: 'POST',
        body,
        prefer: 'return=representation',
      });
      row = rows?.[0];
    } catch {
      row = null;
    }
  }

  if (!row) {
    const db = ensureLocalDms(readLocalDb());
    row = {
      id: crypto.randomUUID(),
      sender_id: senderId,
      recipient_id: recipientId,
      content: clean,
      attachment: safeAttachment,
      created_at: new Date().toISOString(),
    };
    db.direct_messages.push(row);
    writeLocalDb(db);
  }

  const savedReply = replyTo ? saveChatReplyMeta(row.id, replyTo) : null;
  const sender = toPublicProfile(await getUser(senderId)) || FALLBACK_USER(senderId);
  return { ...row, sender, replyTo: savedReply, reactions: {} };
}
