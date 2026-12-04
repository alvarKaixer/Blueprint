import crypto from 'node:crypto';
import {
  getUser,
  isSupabaseEnabled,
  readLocalDb,
  supabaseFetch,
  writeLocalDb,
} from './db.js';
import { toPublicProfile } from './socialDb.js';

let latestMemoryAnnouncement = null;

export async function broadcastDevAnnouncement(
  userId,
  { title = 'Announcement', message = '', tone = 'blueprint' }
) {
  const cleanMsg = String(message || '').trim().slice(0, 400);
  if (!cleanMsg) throw new Error('Write an announcement message first!');
  const cleanTitle = String(title || 'Announcement').trim().slice(0, 80) || 'Announcement';
  const cleanTone = ['blueprint', 'alert', 'celebrate'].includes(tone) ? tone : 'blueprint';

  const now = new Date();
  // Active broadcast window of 25s so every polling client catches it cleanly and displays for 10s
  const expiresAt = new Date(now.getTime() + 25 * 1000).toISOString();
  let row = null;

  if (isSupabaseEnabled()) {
    try {
      const rows = await supabaseFetch('dev_announcements', {
        method: 'POST',
        body: {
          user_id: userId,
          title: cleanTitle,
          message: cleanMsg,
          tone: cleanTone,
          expires_at: expiresAt,
        },
        prefer: 'return=representation',
      });
      row = rows?.[0];
    } catch {
      row = null;
    }
  }

  if (!row) {
    const db = readLocalDb();
    if (!Array.isArray(db.dev_announcements)) db.dev_announcements = [];
    row = {
      id: crypto.randomUUID(),
      user_id: userId,
      title: cleanTitle,
      message: cleanMsg,
      tone: cleanTone,
      expires_at: expiresAt,
      created_at: now.toISOString(),
    };
    db.dev_announcements.unshift(row);
    if (db.dev_announcements.length > 20) db.dev_announcements = db.dev_announcements.slice(0, 20);
    writeLocalDb(db);
  }

  const author = toPublicProfile(await getUser(userId)) || {
    id: userId,
    nickname: 'Developer',
    role: 'dev',
    xp: 0,
    battles_won: 0,
    level: 1,
    rankTitle: 'Grand Blueprint',
  };

  const hydrated = { ...row, author };
  latestMemoryAnnouncement = hydrated;
  return hydrated;
}

export async function getActiveAnnouncement() {
  const nowMs = Date.now();
  if (
    latestMemoryAnnouncement &&
    new Date(latestMemoryAnnouncement.expires_at).getTime() > nowMs
  ) {
    return latestMemoryAnnouncement;
  }

  const nowIso = new Date(nowMs).toISOString();
  let row = null;

  if (isSupabaseEnabled()) {
    try {
      const rows =
        (await supabaseFetch('dev_announcements', {
          query: `expires_at=gt.${encodeURIComponent(nowIso)}&order=created_at.desc&limit=1`,
        })) || [];
      row = rows[0] || null;
    } catch {
      row = null;
    }
  }

  if (!row) {
    const db = readLocalDb();
    const list = Array.isArray(db.dev_announcements) ? db.dev_announcements : [];
    row = list.find((a) => new Date(a.expires_at).getTime() > nowMs) || null;
  }

  if (!row) return null;
  const author = toPublicProfile(await getUser(row.user_id)) || {
    id: row.user_id,
    nickname: 'Developer',
    role: 'dev',
    xp: 0,
    battles_won: 0,
    level: 1,
    rankTitle: 'Grand Blueprint',
  };
  const hydrated = { ...row, author };
  latestMemoryAnnouncement = hydrated;
  return hydrated;
}
