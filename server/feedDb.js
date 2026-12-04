import crypto from 'node:crypto';
import {
  getUser,
  isSupabaseEnabled,
  readLocalDb,
  supabaseFetch,
  writeLocalDb,
} from './db.js';
import { getUserFriendships, toPublicProfile } from './socialDb.js';

function ensureLocalFeedTables(db) {
  if (!Array.isArray(db.social_posts)) db.social_posts = [];
  if (!Array.isArray(db.post_likes)) db.post_likes = [];
  if (!Array.isArray(db.post_comments)) db.post_comments = [];
  if (!Array.isArray(db.user_stories)) db.user_stories = [];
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

// ---------- SOCIAL FEED POSTS ----------

export async function getFeedPosts(currentUserId, limit = 40, { isDev = false, onlyUserId = null } = {}) {
  let posts = [];
  let likes = [];
  let comments = [];
  let usedLocal = false;

  if (isSupabaseEnabled()) {
    try {
      const q = onlyUserId
        ? `user_id=eq.${encodeURIComponent(onlyUserId)}&order=created_at.desc&limit=${limit}`
        : `order=created_at.desc&limit=${limit}`;
      posts = (await supabaseFetch('social_posts', { query: q })) || [];
      if (posts.length) {
        const inList = posts.map((p) => `"${p.id}"`).join(',');
        [likes, comments] = await Promise.all([
          supabaseFetch('post_likes', { query: `post_id=in.(${encodeURIComponent(inList)})` }),
          supabaseFetch('post_comments', {
            query: `post_id=in.(${encodeURIComponent(inList)})&order=created_at.asc`,
          }),
        ]);
      }
    } catch {
      usedLocal = true;
    }
  } else {
    usedLocal = true;
  }

  if (usedLocal) {
    const db = ensureLocalFeedTables(readLocalDb());
    let localPosts = [...db.social_posts];
    if (onlyUserId) {
      localPosts = localPosts.filter((p) => p.user_id === onlyUserId);
    }
    posts = localPosts
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, limit);
    const idSet = new Set(posts.map((p) => p.id));
    likes = db.post_likes.filter((l) => idSet.has(l.post_id));
    comments = db.post_comments.filter((c) => idSet.has(c.post_id));
  }

  // Visibility filter: 'friends' posts are visible only to author, accepted friends, or Dev
  let friendIdSet = new Set();
  if (currentUserId && !isDev) {
    try {
      const { friends } = await getUserFriendships(currentUserId);
      friendIdSet = new Set(friends.map((f) => f.otherUser.id));
    } catch {
      friendIdSet = new Set();
    }
  }

  const visiblePosts = posts.filter((p) => {
    const vis = p.visibility === 'friends' ? 'friends' : 'public';
    if (vis === 'public') return true;
    if (isDev) return true;
    if (!currentUserId) return false;
    return p.user_id === currentUserId || friendIdSet.has(p.user_id);
  });

  const userIds = [
    ...visiblePosts.map((p) => p.user_id),
    ...(comments || []).map((c) => c.user_id),
    ...(likes || []).map((l) => l.user_id),
  ];
  const userMap = await getUsersMap(userIds);

  return visiblePosts.map((p) => {
    const pLikes = (likes || []).filter((l) => l.post_id === p.id);
    const likedBy = pLikes
      .map((l) => toPublicProfile(userMap.get(l.user_id)) || FALLBACK_AUTHOR(l.user_id))
      .filter(Boolean);
    const pComments = (comments || [])
      .filter((c) => c.post_id === p.id)
      .map((c) => ({
        ...c,
        author: toPublicProfile(userMap.get(c.user_id)) || FALLBACK_AUTHOR(c.user_id),
      }));
    return {
      ...p,
      study_tag: p.tag || p.study_tag || '',
      visibility: p.visibility === 'friends' ? 'friends' : 'public',
      author: toPublicProfile(userMap.get(p.user_id)) || FALLBACK_AUTHOR(p.user_id),
      likesCount: pLikes.length,
      likedBy,
      likedByMe: pLikes.some((l) => l.user_id === currentUserId),
      comments: pComments,
    };
  });
}

export async function createFeedPost(
  userId,
  { caption = '', mediaType = 'none', mediaUrl = '', tag = '', studyTag = '', visibility = 'public' }
) {
  const cleanCaption = String(caption || '').trim().slice(0, 1200);
  const cleanType = ['image', 'video'].includes(mediaType) ? mediaType : 'none';
  const cleanUrl = cleanType === 'none' ? '' : String(mediaUrl || '').trim();
  const cleanTag = String(studyTag || tag || '').trim().slice(0, 32);
  const cleanVisibility = visibility === 'friends' ? 'friends' : 'public';

  if (!cleanCaption && !cleanUrl) {
    throw new Error('Write something or attach a photo/video to post!');
  }

  let row = null;
  if (isSupabaseEnabled()) {
    try {
      const rows = await supabaseFetch('social_posts', {
        method: 'POST',
        body: {
          user_id: userId,
          caption: cleanCaption,
          media_type: cleanType,
          media_url: cleanUrl,
          tag: cleanTag,
          visibility: cleanVisibility,
        },
        prefer: 'return=representation',
      });
      row = rows?.[0];
    } catch {
      // Retry without visibility column if Supabase hasn't been migrated yet
      try {
        const rows = await supabaseFetch('social_posts', {
          method: 'POST',
          body: {
            user_id: userId,
            caption: cleanCaption,
            media_type: cleanType,
            media_url: cleanUrl,
            tag: cleanTag,
          },
          prefer: 'return=representation',
        });
        row = rows?.[0] ? { ...rows[0], visibility: cleanVisibility } : null;
      } catch {
        row = null;
      }
    }
  }

  if (!row) {
    const db = ensureLocalFeedTables(readLocalDb());
    row = {
      id: crypto.randomUUID(),
      user_id: userId,
      caption: cleanCaption,
      media_type: cleanType,
      media_url: cleanUrl,
      tag: cleanTag,
      visibility: cleanVisibility,
      created_at: new Date().toISOString(),
    };
    db.social_posts.unshift(row);
    if (db.social_posts.length > 80) db.social_posts = db.social_posts.slice(0, 80);
    writeLocalDb(db);
  }

  const author = toPublicProfile(await getUser(userId)) || FALLBACK_AUTHOR(userId);
  return {
    ...row,
    study_tag: row.tag || cleanTag,
    visibility: row.visibility === 'friends' ? 'friends' : cleanVisibility,
    author,
    likesCount: 0,
    likedByMe: false,
    comments: [],
  };
}

export async function togglePostLike(postId, userId) {
  if (isSupabaseEnabled()) {
    try {
      const existing =
        (await supabaseFetch('post_likes', {
          query: `post_id=eq.${encodeURIComponent(postId)}&user_id=eq.${encodeURIComponent(userId)}&limit=1`,
        })) || [];
      if (existing.length > 0) {
        await supabaseFetch('post_likes', {
          method: 'DELETE',
          query: `post_id=eq.${encodeURIComponent(postId)}&user_id=eq.${encodeURIComponent(userId)}`,
        });
        return { liked: false };
      }
      await supabaseFetch('post_likes', {
        method: 'POST',
        body: { post_id: postId, user_id: userId },
      });
      return { liked: true };
    } catch {
      // fallback to local
    }
  }

  const db = ensureLocalFeedTables(readLocalDb());
  const idx = db.post_likes.findIndex((l) => l.post_id === postId && l.user_id === userId);
  if (idx >= 0) {
    db.post_likes.splice(idx, 1);
    writeLocalDb(db);
    return { liked: false };
  }
  db.post_likes.push({ post_id: postId, user_id: userId, created_at: new Date().toISOString() });
  writeLocalDb(db);
  return { liked: true };
}

export async function addPostComment(postId, userId, content) {
  const clean = String(content || '').trim().slice(0, 400);
  if (!clean) throw new Error('Comment cannot be empty.');

  let row = null;
  if (isSupabaseEnabled()) {
    try {
      const rows = await supabaseFetch('post_comments', {
        method: 'POST',
        body: { post_id: postId, user_id: userId, content: clean },
        prefer: 'return=representation',
      });
      row = rows?.[0];
    } catch {
      row = null;
    }
  }

  if (!row) {
    const db = ensureLocalFeedTables(readLocalDb());
    row = {
      id: crypto.randomUUID(),
      post_id: postId,
      user_id: userId,
      content: clean,
      created_at: new Date().toISOString(),
    };
    db.post_comments.push(row);
    writeLocalDb(db);
  }

  const author = toPublicProfile(await getUser(userId)) || FALLBACK_AUTHOR(userId);
  return { ...row, author };
}

export async function deleteFeedPost(postId, userId, isDev = false) {
  if (isSupabaseEnabled()) {
    try {
      const q = isDev
        ? `id=eq.${encodeURIComponent(postId)}`
        : `id=eq.${encodeURIComponent(postId)}&user_id=eq.${encodeURIComponent(userId)}`;
      await supabaseFetch('social_posts', {
        method: 'DELETE',
        query: q,
      });
      return { ok: true };
    } catch {
      // fall through
    }
  }
  const db = ensureLocalFeedTables(readLocalDb());
  db.social_posts = db.social_posts.filter((p) =>
    isDev ? p.id !== postId : !(p.id === postId && p.user_id === userId)
  );
  writeLocalDb(db);
  return { ok: true };
}

// ---------- 24-HOUR STORIES ----------

export async function getActiveStories() {
  const nowIso = new Date().toISOString();
  let stories = [];
  let usedLocal = false;

  if (isSupabaseEnabled()) {
    try {
      stories =
        (await supabaseFetch('user_stories', {
          query: `expires_at=gt.${encodeURIComponent(nowIso)}&order=created_at.desc&limit=60`,
        })) || [];
    } catch {
      usedLocal = true;
    }
  } else {
    usedLocal = true;
  }

  if (usedLocal) {
    const db = ensureLocalFeedTables(readLocalDb());
    const nowMs = Date.now();
    stories = db.user_stories
      .filter((s) => new Date(s.expires_at).getTime() > nowMs)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }

  const userMap = await getUsersMap(stories.map((s) => s.user_id));
  return stories.map((s) => ({
    ...s,
    bg_gradient: s.bg_theme || s.bg_gradient || 'blueprint',
    author: toPublicProfile(userMap.get(s.user_id)) || FALLBACK_AUTHOR(s.user_id),
  }));
}

export async function createStory(
  userId,
  { caption = '', mediaType = 'text', mediaUrl = '', bgTheme = '', bgGradient = 'blueprint' }
) {
  const cleanCaption = String(caption || '').trim().slice(0, 300);
  const cleanType = ['image', 'video', 'text'].includes(mediaType) ? mediaType : 'text';
  const cleanUrl = cleanType === 'text' ? '' : String(mediaUrl || '').trim();
  const cleanTheme = String(bgGradient || bgTheme || 'blueprint').slice(0, 24);
  if (!cleanCaption && !cleanUrl) {
    throw new Error('Add text, a photo, or a short video for your story!');
  }

  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  let row = null;

  if (isSupabaseEnabled()) {
    try {
      const rows = await supabaseFetch('user_stories', {
        method: 'POST',
        body: {
          user_id: userId,
          caption: cleanCaption,
          media_type: cleanType,
          media_url: cleanUrl,
          bg_theme: cleanTheme,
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
    const db = ensureLocalFeedTables(readLocalDb());
    row = {
      id: crypto.randomUUID(),
      user_id: userId,
      caption: cleanCaption,
      media_type: cleanType,
      media_url: cleanUrl,
      bg_theme: cleanTheme,
      expires_at: expiresAt,
      created_at: new Date().toISOString(),
    };
    db.user_stories.unshift(row);
    writeLocalDb(db);
  }

  const author = toPublicProfile(await getUser(userId)) || FALLBACK_AUTHOR(userId);
  return { ...row, bg_gradient: row.bg_theme || cleanTheme, author };
}
