import crypto from 'node:crypto';
import { resolveUserRole } from './auth.js';
import { hydrateChatMetaList, saveChatReplyMeta } from './chatExtras.js';
import {
  attachProfileExtras,
  getUser,
  isSupabaseEnabled,
  readLocalDb,
  supabaseFetch,
  writeLocalDb,
} from './db.js';

export function computeLevelInfo(xpRaw = 0) {
  const xp = Math.max(0, Number(xpRaw) || 0);
  // Smooth progressive curve: L1=0, L2=100, L3=250, L4=450, L5=700, ...
  let level = 1;
  let floorXp = 0;
  while (true) {
    const nextNeed = level * 100 + (level - 1) * 50;
    if (xp >= floorXp + nextNeed) {
      floorXp += nextNeed;
      level += 1;
    } else {
      break;
    }
  }
  const rankTitles = [
    'Apprentice Drafter',
    'Sketch Rookie',
    'Beam Builder',
    'Circuit Tinkerer',
    'Blueprint Ace',
    'Tower Architect',
    'Master Engineer',
    'Grand Blueprint',
  ];
  const rankTitle = rankTitles[Math.min(rankTitles.length - 1, Math.floor((level - 1) / 2))];
  return { level, rankTitle, xp };
}

const ONLINE_WINDOW_MS = 90 * 1000; // Active within last 90 seconds = Online
const DB_PRESENCE_THROTTLE_MS = 60 * 1000;
const DECK_PRESENCE_WINDOW_MS = 35 * 1000; // Active in shared deck within last 35s
const presenceMemory = new Map(); // userId -> timestampMs
const lastDbPersist = new Map(); // userId -> timestampMs
const deckPresenceMap = new Map(); // messageId -> Map<userId, timestampMs>

export async function updateSharedDeckPresence(messageId, userId, active = true) {
  if (!messageId || !userId) return [];
  let bucket = deckPresenceMap.get(messageId);
  if (!bucket) {
    bucket = new Map();
    deckPresenceMap.set(messageId, bucket);
  }
  const now = Date.now();
  if (active) {
    bucket.set(userId, now);
  } else {
    bucket.delete(userId);
  }
  // Prune stale entries
  for (const [uid, ts] of bucket.entries()) {
    if (now - ts > DECK_PRESENCE_WINDOW_MS) bucket.delete(uid);
  }
  const activeIds = Array.from(bucket.keys());
  if (!activeIds.length) return [];
  const userMap = await getUsersByIds(activeIds);
  return activeIds.map((uid) => toPublicProfile(userMap.get(uid))).filter(Boolean);
}

function getActiveDeckUserIds(messageId) {
  const bucket = deckPresenceMap.get(messageId);
  if (!bucket) return [];
  const now = Date.now();
  const ids = [];
  for (const [uid, ts] of bucket.entries()) {
    if (now - ts <= DECK_PRESENCE_WINDOW_MS) ids.push(uid);
    else bucket.delete(uid);
  }
  return ids;
}

export function touchUserPresence(userId) {
  if (!userId) return;
  const now = Date.now();
  presenceMemory.set(userId, now);

  const prevPersist = lastDbPersist.get(userId) || 0;
  if (now - prevPersist < DB_PRESENCE_THROTTLE_MS) return;
  lastDbPersist.set(userId, now);

  const iso = new Date(now).toISOString();
  if (isSupabaseEnabled()) {
    void supabaseFetch('users', {
      method: 'PATCH',
      query: `id=eq.${encodeURIComponent(userId)}`,
      body: { last_active_at: iso },
    }).catch(() => {
      // ignore if last_active_at column hasn't been migrated in Supabase yet
    });
  } else {
    try {
      const db = readLocalDb();
      const u = db.users.find((x) => x.id === userId);
      if (u) {
        u.last_active_at = iso;
        writeLocalDb(db);
      }
    } catch {
      // ignore
    }
  }
}

export function toPublicProfile(rawUser) {
  if (!rawUser) return null;
  const user = attachProfileExtras(rawUser);
  const { level, rankTitle, xp } = computeLevelInfo(user.xp || 0);
  const memMs = presenceMemory.get(user.id) || 0;
  const dbMs = user.last_active_at ? new Date(user.last_active_at).getTime() : 0;
  const bestMs = Math.max(memMs, Number.isFinite(dbMs) ? dbMs : 0);
  const isOnline = bestMs > 0 && Date.now() - bestMs <= ONLINE_WINDOW_MS;
  return {
    id: user.id,
    username: user.username || undefined,
    nickname: user.nickname || user.username || 'Student',
    avatar_url: user.avatar_url || '',
    bio: user.bio || '',
    banner_url: user.banner_url || '',
    role: resolveUserRole(user),
    institution: user.institution || '',
    education_level: user.education_level || '',
    year_or_grade: user.year_or_grade || '',
    course: user.course || '',
    xp,
    battles_won: Number(user.battles_won || 0),
    level,
    rankTitle,
    is_online: isOnline,
    last_active_at: bestMs > 0 ? new Date(bestMs).toISOString() : null,
  };
}

async function getUsersByIds(ids) {
  const unique = Array.from(new Set((ids || []).filter(Boolean)));
  if (!unique.length) return new Map();

  if (isSupabaseEnabled()) {
    const inList = unique.map((id) => `"${id}"`).join(',');
    const rows =
      (await supabaseFetch('users', {
        query: `id=in.(${encodeURIComponent(inList)})`,
      })) || [];
    return new Map(rows.map((u) => [u.id, u]));
  }

  const db = readLocalDb();
  const set = new Set(unique);
  return new Map(db.users.filter((u) => set.has(u.id)).map((u) => [u.id, u]));
}

// ---------- XP & LEVELING ----------

export async function awardUserXp(userId, xpDelta, battlesWonDelta = 0) {
  const user = await getUser(userId);
  if (!user) return null;
  const nextXp = Math.max(0, Number(user.xp || 0) + Math.max(0, Math.round(xpDelta || 0)));
  const nextWins = Math.max(0, Number(user.battles_won || 0) + Math.max(0, Math.round(battlesWonDelta || 0)));

  if (isSupabaseEnabled()) {
    const rows = await supabaseFetch('users', {
      method: 'PATCH',
      query: `id=eq.${encodeURIComponent(userId)}`,
      body: { xp: nextXp, battles_won: nextWins },
      prefer: 'return=representation',
    });
    return rows?.[0] || { ...user, xp: nextXp, battles_won: nextWins };
  }

  const db = readLocalDb();
  const found = db.users.find((u) => u.id === userId);
  if (!found) return null;
  found.xp = nextXp;
  found.battles_won = nextWins;
  writeLocalDb(db);
  return found;
}

// ---------- USER SEARCH & FRIENDS ----------

export async function searchUsers(queryText, excludeUserId) {
  const q = String(queryText || '').trim().replace(/^@+/, '').toLowerCase();
  if (isSupabaseEnabled()) {
    const rows =
      (await supabaseFetch('users', {
        query: q
          ? `or=(username.ilike.*${encodeURIComponent(q)}*,nickname.ilike.*${encodeURIComponent(q)}*,institution.ilike.*${encodeURIComponent(q)}*)&limit=25`
          : `order=xp.desc,created_at.desc&limit=20`,
      })) || [];
    return rows
      .filter((u) => u.id !== excludeUserId)
      .map(toPublicProfile);
  }

  const db = readLocalDb();
  return db.users
    .filter((u) => {
      if (u.id === excludeUserId) return false;
      if (!q) return true;
      return (
        String(u.username || '').toLowerCase().includes(q) ||
        String(u.nickname || '').toLowerCase().includes(q) ||
        String(u.institution || '').toLowerCase().includes(q)
      );
    })
    .slice(0, 25)
    .map(toPublicProfile);
}

export async function getUserFriendships(userId) {
  let rows = [];
  if (isSupabaseEnabled()) {
    rows =
      (await supabaseFetch('friendships', {
        query: `or=(requester_id.eq.${encodeURIComponent(userId)},addressee_id.eq.${encodeURIComponent(userId)})&order=created_at.desc`,
      })) || [];
  } else {
    const db = readLocalDb();
    rows = (db.friendships || []).filter(
      (f) => f.requester_id === userId || f.addressee_id === userId
    );
  }

  const otherIds = rows.map((f) => (f.requester_id === userId ? f.addressee_id : f.requester_id));
  const userMap = await getUsersByIds(otherIds);

  const friends = [];
  const incoming = [];
  const outgoing = [];

  for (const f of rows) {
    const isRequester = f.requester_id === userId;
    const other = userMap.get(isRequester ? f.addressee_id : f.requester_id);
    if (!other) continue;
    const item = {
      id: f.id,
      status: f.status,
      direction: isRequester ? 'outgoing' : 'incoming',
      otherUser: toPublicProfile(other),
      created_at: f.created_at,
    };
    if (f.status === 'accepted') friends.push(item);
    else if (f.status === 'pending') {
      if (isRequester) outgoing.push(item);
      else incoming.push(item);
    }
  }

  return { friends, incoming, outgoing };
}

export async function sendFriendRequest(requesterId, targetUserId) {
  if (!requesterId || !targetUserId || requesterId === targetUserId) {
    throw new Error('Pick another Blueprint user to add as a friend.');
  }

  if (isSupabaseEnabled()) {
    const existing =
      (await supabaseFetch('friendships', {
        query: `or=(and(requester_id.eq.${encodeURIComponent(requesterId)},addressee_id.eq.${encodeURIComponent(targetUserId)}),and(requester_id.eq.${encodeURIComponent(targetUserId)},addressee_id.eq.${encodeURIComponent(requesterId)}))&limit=1`,
      })) || [];

    if (existing.length > 0) {
      const row = existing[0];
      if (row.status === 'accepted') return row;
      // If the other person already requested us, auto-accept!
      if (row.requester_id === targetUserId && row.status === 'pending') {
        const updated = await supabaseFetch('friendships', {
          method: 'PATCH',
          query: `id=eq.${encodeURIComponent(row.id)}`,
          body: { status: 'accepted' },
          prefer: 'return=representation',
        });
        return updated?.[0] || row;
      }
      if (row.status === 'declined') {
        const updated = await supabaseFetch('friendships', {
          method: 'PATCH',
          query: `id=eq.${encodeURIComponent(row.id)}`,
          body: { requester_id: requesterId, addressee_id: targetUserId, status: 'pending' },
          prefer: 'return=representation',
        });
        return updated?.[0] || row;
      }
      return row;
    }

    const created = await supabaseFetch('friendships', {
      method: 'POST',
      body: { requester_id: requesterId, addressee_id: targetUserId, status: 'pending' },
      prefer: 'return=representation',
    });
    return created[0];
  }

  const db = readLocalDb();
  const existing = db.friendships.find(
    (f) =>
      (f.requester_id === requesterId && f.addressee_id === targetUserId) ||
      (f.requester_id === targetUserId && f.addressee_id === requesterId)
  );
  if (existing) {
    if (existing.requester_id === targetUserId && existing.status === 'pending') {
      existing.status = 'accepted';
      writeLocalDb(db);
    } else if (existing.status === 'declined') {
      existing.requester_id = requesterId;
      existing.addressee_id = targetUserId;
      existing.status = 'pending';
      writeLocalDb(db);
    }
    return existing;
  }

  const row = {
    id: crypto.randomUUID(),
    requester_id: requesterId,
    addressee_id: targetUserId,
    status: 'pending',
    created_at: new Date().toISOString(),
  };
  db.friendships.push(row);
  writeLocalDb(db);
  return row;
}

export async function respondFriendRequest(friendshipId, userId, action) {
  const nextStatus = action === 'accept' ? 'accepted' : 'declined';
  if (isSupabaseEnabled()) {
    const rows = await supabaseFetch('friendships', {
      method: 'PATCH',
      query: `id=eq.${encodeURIComponent(friendshipId)}&addressee_id=eq.${encodeURIComponent(userId)}`,
      body: { status: nextStatus },
      prefer: 'return=representation',
    });
    return rows?.[0] || null;
  }

  const db = readLocalDb();
  const row = db.friendships.find((f) => f.id === friendshipId && f.addressee_id === userId);
  if (!row) return null;
  row.status = nextStatus;
  writeLocalDb(db);
  return row;
}

// ---------- GLOBAL CHAT ----------

export async function getGlobalMessages(limit = 50) {
  let rows = [];
  if (isSupabaseEnabled()) {
    rows =
      (await supabaseFetch('global_messages', {
        query: `order=created_at.desc&limit=${limit}`,
      })) || [];
    rows.reverse();
  } else {
    const db = readLocalDb();
    rows = (db.global_messages || []).slice(-limit);
  }

  const userMap = await getUsersByIds(rows.map((r) => r.user_id));
  return hydrateChatMetaList(
    rows.map((r) => ({
      ...r,
      author: toPublicProfile(userMap.get(r.user_id)) || {
        id: r.user_id,
        nickname: 'Student',
        xp: 0,
        battles_won: 0,
        level: 1,
        rankTitle: 'Apprentice Drafter',
      },
    }))
  );
}

export async function postGlobalMessage(userId, content, attachment = null, replyTo = null) {
  const clean = String(content || '').trim().slice(0, 500);
  if (!clean && !attachment) throw new Error('Message cannot be empty.');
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

  let row;
  if (isSupabaseEnabled()) {
    try {
      const body = { user_id: userId, content: clean };
      if (safeAttachment) body.attachment = safeAttachment;
      const rows = await supabaseFetch('global_messages', {
        method: 'POST',
        body,
        prefer: 'return=representation',
      });
      row = rows[0];
    } catch (err) {
      if (safeAttachment && /attachment|column|PGRST204/i.test(err.message || '')) {
        // Fallback if Supabase global_messages doesn't have attachment column yet
        const fallbackText = clean || `Shared ${safeAttachment.name}`;
        const rows = await supabaseFetch('global_messages', {
          method: 'POST',
          body: { user_id: userId, content: fallbackText },
          prefer: 'return=representation',
        });
        row = { ...rows[0], attachment: safeAttachment };
      } else {
        throw err;
      }
    }
  } else {
    const db = readLocalDb();
    row = {
      id: crypto.randomUUID(),
      user_id: userId,
      content: clean,
      attachment: safeAttachment,
      created_at: new Date().toISOString(),
    };
    db.global_messages.push(row);
    if (db.global_messages.length > 200) db.global_messages = db.global_messages.slice(-200);
    writeLocalDb(db);
  }

  const savedReply = replyTo ? saveChatReplyMeta(row.id, replyTo) : null;
  const author = toPublicProfile(await getUser(userId));
  return { ...row, author, replyTo: savedReply, reactions: {} };
}

// ---------- CIRCLES (GROUP CHATS) ----------

export async function getUserCircles(userId) {
  let memberRows = [];
  let circles = [];
  let allMembers = [];

  if (isSupabaseEnabled()) {
    memberRows =
      (await supabaseFetch('circle_members', {
        query: `user_id=eq.${encodeURIComponent(userId)}`,
      })) || [];
    const circleIds = memberRows.map((m) => m.circle_id);
    if (!circleIds.length) return [];
    const inList = circleIds.map((id) => `"${id}"`).join(',');
    [circles, allMembers] = await Promise.all([
      supabaseFetch('circles', {
        query: `id=in.(${encodeURIComponent(inList)})&order=created_at.desc`,
      }),
      supabaseFetch('circle_members', {
        query: `circle_id=in.(${encodeURIComponent(inList)})`,
      }),
    ]);
  } else {
    const db = readLocalDb();
    const myCircleIds = new Set(
      (db.circle_members || []).filter((m) => m.user_id === userId).map((m) => m.circle_id)
    );
    circles = (db.circles || []).filter((c) => myCircleIds.has(c.id));
    allMembers = (db.circle_members || []).filter((m) => myCircleIds.has(m.circle_id));
  }

  const userMap = await getUsersByIds((allMembers || []).map((m) => m.user_id));
  return (circles || []).map((c) => ({
    ...c,
    members: (allMembers || [])
      .filter((m) => m.circle_id === c.id)
      .map((m) => toPublicProfile(userMap.get(m.user_id)))
      .filter(Boolean),
  }));
}

export async function createCircle(userId, name, memberIds = []) {
  const cleanName = String(name || '').trim().slice(0, 48) || 'Study Circle';
  const uniqueMembers = Array.from(new Set([userId, ...(memberIds || []).filter(Boolean)]));

  let circle;
  if (isSupabaseEnabled()) {
    const rows = await supabaseFetch('circles', {
      method: 'POST',
      body: { name: cleanName, created_by: userId },
      prefer: 'return=representation',
    });
    circle = rows[0];
    await supabaseFetch('circle_members', {
      method: 'POST',
      body: uniqueMembers.map((uid) => ({ circle_id: circle.id, user_id: uid })),
      prefer: 'resolution=ignore-duplicates',
    });
  } else {
    const db = readLocalDb();
    circle = {
      id: crypto.randomUUID(),
      name: cleanName,
      created_by: userId,
      created_at: new Date().toISOString(),
    };
    db.circles.push(circle);
    for (const uid of uniqueMembers) {
      db.circle_members.push({
        circle_id: circle.id,
        user_id: uid,
        joined_at: new Date().toISOString(),
      });
    }
    writeLocalDb(db);
  }

  const userMap = await getUsersByIds(uniqueMembers);
  return {
    ...circle,
    members: uniqueMembers.map((uid) => toPublicProfile(userMap.get(uid))).filter(Boolean),
  };
}

export async function addCircleMember(circleId, memberId) {
  if (isSupabaseEnabled()) {
    await supabaseFetch('circle_members', {
      method: 'POST',
      body: { circle_id: circleId, user_id: memberId },
      prefer: 'resolution=ignore-duplicates',
    });
    return { ok: true };
  }
  const db = readLocalDb();
  const exists = db.circle_members.some(
    (m) => m.circle_id === circleId && m.user_id === memberId
  );
  if (!exists) {
    db.circle_members.push({
      circle_id: circleId,
      user_id: memberId,
      joined_at: new Date().toISOString(),
    });
    writeLocalDb(db);
  }
  return { ok: true };
}

export async function getCircleMessages(circleId, limit = 60) {
  let rows = [];
  if (isSupabaseEnabled()) {
    rows =
      (await supabaseFetch('circle_messages', {
        query: `circle_id=eq.${encodeURIComponent(circleId)}&order=created_at.desc&limit=${limit}`,
      })) || [];
    rows.reverse();
  } else {
    const db = readLocalDb();
    rows = (db.circle_messages || [])
      .filter((m) => m.circle_id === circleId)
      .slice(-limit);
  }

  // Hydrate embedded battles & live shared-deck studiers if any
  const battleIds = rows
    .filter((r) => r.kind === 'battle' && r.payload?.battleId)
    .map((r) => r.payload.battleId);
  const deckStudierIds = rows
    .filter((r) => r.kind === 'deck')
    .flatMap((r) => getActiveDeckUserIds(r.id));
  const battlesMap = await getBattlesWithEntriesByIds(battleIds);
  const userMap = await getUsersByIds([...rows.map((r) => r.user_id), ...deckStudierIds]);

  return hydrateChatMetaList(
    rows.map((r) => ({
      ...r,
      author: toPublicProfile(userMap.get(r.user_id)) || {
        id: r.user_id,
        nickname: 'Student',
        xp: 0,
        battles_won: 0,
        level: 1,
        rankTitle: 'Apprentice Drafter',
      },
      battle: r.kind === 'battle' && r.payload?.battleId ? battlesMap.get(r.payload.battleId) || null : null,
      activeStudiers:
        r.kind === 'deck'
          ? getActiveDeckUserIds(r.id)
              .map((uid) => toPublicProfile(userMap.get(uid)))
              .filter(Boolean)
          : undefined,
    }))
  );
}

export async function postCircleMessage(
  circleId,
  userId,
  { kind = 'text', content = '', payload = null, replyTo = null }
) {
  const cleanContent = String(content || '').trim().slice(0, 500);
  let row;
  if (isSupabaseEnabled()) {
    const rows = await supabaseFetch('circle_messages', {
      method: 'POST',
      body: { circle_id: circleId, user_id: userId, kind, content: cleanContent, payload },
      prefer: 'return=representation',
    });
    row = rows[0];
  } else {
    const db = readLocalDb();
    row = {
      id: crypto.randomUUID(),
      circle_id: circleId,
      user_id: userId,
      kind,
      content: cleanContent,
      payload,
      created_at: new Date().toISOString(),
    };
    db.circle_messages.push(row);
    writeLocalDb(db);
  }

  const savedReply = replyTo ? saveChatReplyMeta(row.id, replyTo) : null;
  const author = toPublicProfile(await getUser(userId));
  return { ...row, author, replyTo: savedReply, reactions: {} };
}

// ---------- CIRCLE BATTLES (1v1 & GROUP) ----------

async function getBattlesWithEntriesByIds(battleIds) {
  const unique = Array.from(new Set((battleIds || []).filter(Boolean)));
  if (!unique.length) return new Map();

  let battles = [];
  let entries = [];
  if (isSupabaseEnabled()) {
    const inList = unique.map((id) => `"${id}"`).join(',');
    [battles, entries] = await Promise.all([
      supabaseFetch('circle_battles', { query: `id=in.(${encodeURIComponent(inList)})` }),
      supabaseFetch('battle_entries', {
        query: `battle_id=in.(${encodeURIComponent(inList)})&order=score.desc,accuracy.desc`,
      }),
    ]);
  } else {
    const db = readLocalDb();
    const set = new Set(unique);
    battles = (db.circle_battles || []).filter((b) => set.has(b.id));
    entries = (db.battle_entries || [])
      .filter((e) => set.has(e.battle_id))
      .sort((a, b) => b.score - a.score || b.accuracy - a.accuracy);
  }

  const userIds = [
    ...(battles || []).map((b) => b.created_by),
    ...(entries || []).map((e) => e.user_id),
  ];
  const userMap = await getUsersByIds(userIds);

  const map = new Map();
  for (const b of battles || []) {
    const bEntries = (entries || [])
      .filter((e) => e.battle_id === b.id)
      .map((e) => ({
        ...e,
        player: toPublicProfile(userMap.get(e.user_id)) || {
          id: e.user_id,
          nickname: 'Student',
          xp: 0,
          battles_won: 0,
          level: 1,
          rankTitle: 'Apprentice Drafter',
        },
      }));
    map.set(b.id, {
      ...b,
      creator: toPublicProfile(userMap.get(b.created_by)),
      entries: bEntries,
    });
  }
  return map;
}

export async function createCircleBattle(circleId, userId, { title, mode = 'group', deck }) {
  const cleanMode = mode === '1v1' ? '1v1' : 'group';
  const cleanTitle = String(title || deck?.title || 'Blueprint Battle').trim().slice(0, 64);

  let battle;
  if (isSupabaseEnabled()) {
    const rows = await supabaseFetch('circle_battles', {
      method: 'POST',
      body: {
        circle_id: circleId,
        created_by: userId,
        title: cleanTitle,
        mode: cleanMode,
        deck,
        status: 'open',
      },
      prefer: 'return=representation',
    });
    battle = rows[0];
  } else {
    const db = readLocalDb();
    battle = {
      id: crypto.randomUUID(),
      circle_id: circleId,
      created_by: userId,
      title: cleanTitle,
      mode: cleanMode,
      deck,
      status: 'open',
      created_at: new Date().toISOString(),
    };
    db.circle_battles.push(battle);
    writeLocalDb(db);
  }

  // Announce the battle inside the Circle GC
  await postCircleMessage(circleId, userId, {
    kind: 'battle',
    content:
      cleanMode === '1v1'
        ? `Started a 1v1 Blueprint Duel on "${cleanTitle}"!`
        : `Started a Group Blueprint Battle on "${cleanTitle}"!`,
    payload: { battleId: battle.id, title: cleanTitle, mode: cleanMode },
  });

  const hydrated = (await getBattlesWithEntriesByIds([battle.id])).get(battle.id);
  return hydrated || { ...battle, entries: [] };
}

export async function getCircleBattle(battleId) {
  return (await getBattlesWithEntriesByIds([battleId])).get(battleId) || null;
}

export async function submitBattleScore(battleId, userId, { score = 0, accuracy = 0, bestCombo = 1 }) {
  const cleanScore = Math.max(0, Math.round(Number(score) || 0));
  const cleanAcc = Math.max(0, Math.min(100, Math.round(Number(accuracy) || 0)));
  const cleanCombo = Math.max(1, Math.round(Number(bestCombo) || 1));

  if (isSupabaseEnabled()) {
    await supabaseFetch('battle_entries', {
      method: 'POST',
      query: 'on_conflict=battle_id,user_id',
      body: {
        battle_id: battleId,
        user_id: userId,
        score: cleanScore,
        accuracy: cleanAcc,
        best_combo: cleanCombo,
        completed_at: new Date().toISOString(),
      },
      prefer: 'resolution=merge-duplicates',
    });
  } else {
    const db = readLocalDb();
    const existing = db.battle_entries.find(
      (e) => e.battle_id === battleId && e.user_id === userId
    );
    if (existing) {
      existing.score = Math.max(existing.score, cleanScore);
      existing.accuracy = Math.max(existing.accuracy, cleanAcc);
      existing.best_combo = Math.max(existing.best_combo, cleanCombo);
      existing.completed_at = new Date().toISOString();
    } else {
      db.battle_entries.push({
        battle_id: battleId,
        user_id: userId,
        score: cleanScore,
        accuracy: cleanAcc,
        best_combo: cleanCombo,
        completed_at: new Date().toISOString(),
      });
    }
    writeLocalDb(db);
  }

  const battle = await getCircleBattle(battleId);
  const isLeader = battle?.entries?.[0]?.user_id === userId && cleanScore > 0;
  const xpEarned = Math.max(40, Math.round(cleanScore / 15) + (isLeader ? 50 : 20));
  const updatedUser = await awardUserXp(userId, xpEarned, isLeader ? 1 : 0);

  return { battle, xpEarned, user: updatedUser };
}

// ---------- LEADERBOARD (FRIENDS & GLOBAL) ----------

export async function getLeaderboard(userId, scope = 'friends') {
  const { friends } = await getUserFriendships(userId);
  const friendIds = new Set(friends.map((f) => f.otherUser.id));

  let users = [];
  if (scope === 'friends') {
    const ids = [userId, ...Array.from(friendIds)];
    const map = await getUsersByIds(ids);
    users = Array.from(map.values());
  } else if (isSupabaseEnabled()) {
    users =
      (await supabaseFetch('users', {
        query: 'order=xp.desc,battles_won.desc,created_at.asc&limit=30',
      })) || [];
  } else {
    const db = readLocalDb();
    users = [...db.users];
  }

  const sorted = users
    .map(toPublicProfile)
    .filter(Boolean)
    .sort((a, b) => b.xp - a.xp || b.battles_won - a.battles_won);

  return sorted.map((profile, idx) => ({
    ...profile,
    rank: idx + 1,
    isCurrentUser: profile.id === userId,
    isFriend: friendIds.has(profile.id),
  }));
}

export async function getMySchoolLeaderboard(userId) {
  const me = await getUser(userId);
  const institution = String(me?.institution || '').trim();
  if (!institution) {
    return { institution: '', entries: [] };
  }

  const { friends } = await getUserFriendships(userId);
  const friendIds = new Set(friends.map((f) => f.otherUser.id));

  let users = [];
  if (isSupabaseEnabled()) {
    try {
      users =
        (await supabaseFetch('users', {
          query: `institution=eq.${encodeURIComponent(institution)}&order=xp.desc,battles_won.desc,created_at.asc&limit=100`,
        })) || [];
    } catch {
      users = [];
    }
  } else {
    const db = readLocalDb();
    users = (db.users || []).filter(
      (u) => String(u.institution || '').trim().toLowerCase() === institution.toLowerCase()
    );
  }

  const sorted = users
    .map(toPublicProfile)
    .filter(Boolean)
    .sort((a, b) => b.xp - a.xp || b.battles_won - a.battles_won);

  return {
    institution,
    entries: sorted.map((profile, idx) => ({
      ...profile,
      rank: idx + 1,
      isCurrentUser: profile.id === userId,
      isFriend: friendIds.has(profile.id),
    })),
  };
}

export async function getUserProfileCard(targetUserId, viewerUserId) {
  const target = await getUser(targetUserId);
  if (!target) return null;
  const profile = toPublicProfile(target);

  let friendshipStatus = 'none';
  let friendshipId = null;

  if (viewerUserId && viewerUserId === targetUserId) {
    friendshipStatus = 'self';
  } else if (viewerUserId) {
    const { friends, incoming, outgoing } = await getUserFriendships(viewerUserId);
    const fr = friends.find((f) => f.otherUser.id === targetUserId);
    if (fr) {
      friendshipStatus = 'friends';
      friendshipId = fr.id;
    } else {
      const inc = incoming.find((f) => f.otherUser.id === targetUserId);
      if (inc) {
        friendshipStatus = 'incoming';
        friendshipId = inc.id;
      } else {
        const out = outgoing.find((f) => f.otherUser.id === targetUserId);
        if (out) {
          friendshipStatus = 'outgoing';
          friendshipId = out.id;
        }
      }
    }
  }

  return { profile, friendshipStatus, friendshipId };
}

export async function getSchoolsLeaderboard() {
  let users = [];
  if (isSupabaseEnabled()) {
    try {
      users =
        (await supabaseFetch('users', {
          query: 'institution=neq.&order=xp.desc&limit=500',
        })) || [];
    } catch {
      return [];
    }
  } else {
    const db = readLocalDb();
    users = (db.users || []).filter((u) => String(u.institution || '').trim().length > 0);
  }

  const bySchool = new Map();
  for (const u of users) {
    const inst = String(u.institution || '').trim();
    if (!inst) continue;
    const prof = toPublicProfile(u);
    if (!prof) continue;
    const bucket = bySchool.get(inst) || { institution: inst, userCount: 0, totalXp: 0, members: [] };
    bucket.userCount += 1;
    bucket.totalXp += prof.xp;
    bucket.members.push(prof);
    bySchool.set(inst, bucket);
  }

  return Array.from(bySchool.values())
    .sort((a, b) => b.userCount - a.userCount || b.totalXp - a.totalXp)
    .map((entry, idx) => ({
      rank: idx + 1,
      ...entry,
    }));
}

export async function getSchoolMembers(institution, excludeUserId = null) {
  const clean = String(institution || '').trim();
  if (!clean) return { institution: '', count: 0, members: [] };

  let users = [];
  if (isSupabaseEnabled()) {
    try {
      users =
        (await supabaseFetch('users', {
          query: `institution=ilike.${encodeURIComponent(clean)}&order=xp.desc&limit=50`,
        })) || [];
    } catch {
      return { institution: clean, count: 0, members: [] };
    }
  } else {
    const db = readLocalDb();
    users = (db.users || []).filter(
      (u) => String(u.institution || '').trim().toLowerCase() === clean.toLowerCase()
    );
  }

  const members = users
    .filter((u) => !excludeUserId || u.id !== excludeUserId)
    .map(toPublicProfile)
    .filter(Boolean);

  return {
    institution: clean,
    count: users.length,
    members,
  };
}
