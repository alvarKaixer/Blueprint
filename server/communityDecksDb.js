import crypto from 'node:crypto';
import {
  getUser,
  isSupabaseEnabled,
  readLocalDb,
  supabaseFetch,
  writeLocalDb,
} from './db.js';
import { toPublicProfile } from './socialDb.js';

function ensureLocalCommunity(db) {
  if (!Array.isArray(db.community_decks)) db.community_decks = [];
  if (!Array.isArray(db.community_deck_stars)) db.community_deck_stars = [];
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

const FALLBACK_AUTHOR = (uid) => ({
  id: uid,
  nickname: 'Student',
  avatar_url: '',
  role: 'user',
  xp: 0,
  battles_won: 0,
  level: 1,
  rankTitle: 'Apprentice Drafter',
});

export async function getCommunityDecks(
  currentUserId,
  { scope = 'all', q = '', sort = 'stars', isDev = false } = {}
) {
  const viewer = currentUserId ? await getUser(currentUserId) : null;
  const viewerSchool = String(viewer?.institution || '').trim().toLowerCase();

  let decks = [];
  let stars = [];
  let usedLocal = false;

  if (isSupabaseEnabled()) {
    try {
      decks =
        (await supabaseFetch('community_decks', {
          query: 'order=created_at.desc&limit=100',
        })) || [];
      if (decks.length) {
        const inList = decks.map((d) => `"${d.id}"`).join(',');
        stars =
          (await supabaseFetch('community_deck_stars', {
            query: `deck_id=in.(${encodeURIComponent(inList)})`,
          })) || [];
      }
    } catch {
      usedLocal = true;
    }
  } else {
    usedLocal = true;
  }

  if (usedLocal) {
    const db = ensureLocalCommunity(readLocalDb());
    decks = [...db.community_decks];
    stars = [...db.community_deck_stars];
  }

  const cleanQ = String(q || '').trim().toLowerCase();
  const userMap = await getUsersMap(decks.map((d) => d.user_id));

  let hydrated = decks
    .filter((d) => {
      const vis = d.visibility === 'university' ? 'university' : 'public';
      const deckSchool = String(d.institution || '').trim().toLowerCase();
      if (scope === 'university') {
        if (!viewerSchool) return false;
        return deckSchool === viewerSchool;
      }
      // scope === 'all': public decks + university decks matching viewer's school (or own/Dev)
      if (vis === 'public') return true;
      if (isDev || d.user_id === currentUserId) return true;
      return Boolean(viewerSchool && deckSchool === viewerSchool);
    })
    .map((d) => {
      const dStars = stars.filter((s) => s.deck_id === d.id);
      const author = toPublicProfile(userMap.get(d.user_id)) || FALLBACK_AUTHOR(d.user_id);
      return {
        ...d,
        visibility: d.visibility === 'university' ? 'university' : 'public',
        topics: Array.isArray(d.topics) ? d.topics : [],
        imports_count: Number(d.imports_count || 0),
        starsCount: dStars.length,
        starredByMe: dStars.some((s) => s.user_id === currentUserId),
        author,
      };
    });

  if (cleanQ) {
    hydrated = hydrated.filter((d) => {
      const hay = `${d.title} ${d.description} ${d.subject_tag} ${d.institution} ${d.author.nickname} ${d.author.username || ''}`.toLowerCase();
      return hay.includes(cleanQ);
    });
  }

  if (sort === 'newest') {
    hydrated.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  } else {
    hydrated.sort(
      (a, b) =>
        b.starsCount - a.starsCount ||
        b.imports_count - a.imports_count ||
        new Date(b.created_at) - new Date(a.created_at)
    );
  }

  return {
    decks: hydrated,
    institution: viewer?.institution || '',
  };
}

export async function publishCommunityDeck(
  userId,
  { title, description = '', subjectTag = '', visibility = 'public', topics = [] }
) {
  const cleanTitle = String(title || '').trim().slice(0, 100);
  const cleanDesc = String(description || '').trim().slice(0, 300);
  const cleanTag = String(subjectTag || '').trim().slice(0, 40);
  const cleanVis = visibility === 'university' ? 'university' : 'public';

  if (!cleanTitle) throw new Error('Give your shared deck a title.');
  if (!Array.isArray(topics) || topics.length === 0) {
    throw new Error('Pick a deck with at least one topic to share.');
  }

  const authorRow = await getUser(userId);
  const institution = String(authorRow?.institution || '').trim();
  if (cleanVis === 'university' && !institution) {
    throw new Error('No school is linked to your profile yet—share to Public instead!');
  }

  const safeTopics = topics.slice(0, 40).map((t) => ({
    title: String(t.title || 'Topic').slice(0, 140),
    summary: String(t.summary || '').slice(0, 1500),
    key_terms: Array.isArray(t.key_terms) ? t.key_terms.slice(0, 12).map(String) : [],
    source_excerpt: String(t.source_excerpt || '').slice(0, 800),
  }));

  let row = null;
  if (isSupabaseEnabled()) {
    try {
      const rows = await supabaseFetch('community_decks', {
        method: 'POST',
        body: {
          user_id: userId,
          title: cleanTitle,
          description: cleanDesc,
          subject_tag: cleanTag,
          visibility: cleanVis,
          institution,
          topics: safeTopics,
          imports_count: 0,
        },
        prefer: 'return=representation',
      });
      row = rows?.[0];
    } catch {
      row = null;
    }
  }

  if (!row) {
    const db = ensureLocalCommunity(readLocalDb());
    row = {
      id: crypto.randomUUID(),
      user_id: userId,
      title: cleanTitle,
      description: cleanDesc,
      subject_tag: cleanTag,
      visibility: cleanVis,
      institution,
      topics: safeTopics,
      imports_count: 0,
      created_at: new Date().toISOString(),
    };
    db.community_decks.unshift(row);
    writeLocalDb(db);
  }

  return {
    ...row,
    starsCount: 0,
    starredByMe: false,
    author: toPublicProfile(authorRow) || FALLBACK_AUTHOR(userId),
  };
}

export async function toggleCommunityDeckStar(deckId, userId) {
  if (isSupabaseEnabled()) {
    try {
      const existing =
        (await supabaseFetch('community_deck_stars', {
          query: `deck_id=eq.${encodeURIComponent(deckId)}&user_id=eq.${encodeURIComponent(userId)}&limit=1`,
        })) || [];
      if (existing.length > 0) {
        await supabaseFetch('community_deck_stars', {
          method: 'DELETE',
          query: `deck_id=eq.${encodeURIComponent(deckId)}&user_id=eq.${encodeURIComponent(userId)}`,
        });
        return { starred: false };
      }
      await supabaseFetch('community_deck_stars', {
        method: 'POST',
        body: { deck_id: deckId, user_id: userId },
      });
      return { starred: true };
    } catch {
      // fallback to local
    }
  }

  const db = ensureLocalCommunity(readLocalDb());
  const idx = db.community_deck_stars.findIndex(
    (s) => s.deck_id === deckId && s.user_id === userId
  );
  if (idx >= 0) {
    db.community_deck_stars.splice(idx, 1);
    writeLocalDb(db);
    return { starred: false };
  }
  db.community_deck_stars.push({
    deck_id: deckId,
    user_id: userId,
    created_at: new Date().toISOString(),
  });
  writeLocalDb(db);
  return { starred: true };
}

export async function getCommunityDeckById(deckId) {
  if (isSupabaseEnabled()) {
    try {
      const rows = await supabaseFetch('community_decks', {
        query: `id=eq.${encodeURIComponent(deckId)}&limit=1`,
      });
      if (rows?.[0]) return rows[0];
    } catch {
      // fall through
    }
  }
  const db = ensureLocalCommunity(readLocalDb());
  return db.community_decks.find((d) => d.id === deckId) || null;
}

export async function incrementCommunityDeckImport(deckId) {
  const deck = await getCommunityDeckById(deckId);
  if (!deck) return;
  const nextCount = Number(deck.imports_count || 0) + 1;
  if (isSupabaseEnabled()) {
    try {
      await supabaseFetch('community_decks', {
        method: 'PATCH',
        query: `id=eq.${encodeURIComponent(deckId)}`,
        body: { imports_count: nextCount },
      });
      return;
    } catch {
      // fall through
    }
  }
  const db = ensureLocalCommunity(readLocalDb());
  const local = db.community_decks.find((d) => d.id === deckId);
  if (local) {
    local.imports_count = nextCount;
    writeLocalDb(db);
  }
}

export async function deleteCommunityDeck(deckId, userId, isDev = false) {
  if (isSupabaseEnabled()) {
    try {
      const q = isDev
        ? `id=eq.${encodeURIComponent(deckId)}`
        : `id=eq.${encodeURIComponent(deckId)}&user_id=eq.${encodeURIComponent(userId)}`;
      await supabaseFetch('community_decks', { method: 'DELETE', query: q });
      return { ok: true };
    } catch {
      // fall through
    }
  }
  const db = ensureLocalCommunity(readLocalDb());
  db.community_decks = db.community_decks.filter((d) =>
    isDev ? d.id !== deckId : !(d.id === deckId && d.user_id === userId)
  );
  writeLocalDb(db);
  return { ok: true };
}
