import type {
  AIRouterStatus,
  BlueprintGameDeck,
  BootstrapResponse,
  ChatAttachment,
  CircleBattleView,
  CircleMessageView,
  CircleSummary,
  CommunityDeck,
  DevAnnouncement,
  DirectMessage,
  DmConversation,
  FeedComment,
  FeedPost,
  FriendRequestItem,
  GapReport,
  GlobalChatMessage,
  LeaderboardEntry,
  Material,
  PublicProfile,
  QuizData,
  ReplyPreview,
  SchoolLeaderboardEntry,
  Session,
  SharedDeckPayload,
  SignupOnboardingData,
  StudyFlashcardDeck,
  StudySummarySheet,
  StudyToolOutput,
  StudyToolSource,
  Topic,
  TranscriptMessage,
  TypingUser,
  UsageInfo,
  User,
  UserProfileCardData,
  UserStory,
} from '../types';

export class ApiError extends Error {
  status: number;
  offline?: boolean;
  quotaExceeded?: boolean;
  geminiOnly?: boolean;

  constructor(message: string, status = 500, extra: Partial<ApiError> = {}) {
    super(message);
    this.status = status;
    Object.assign(this, extra);
  }
}

const AUTH_TOKEN_KEY = 'blueprint_auth_token_v1';

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null) {
  try {
    if (token) localStorage.setItem(AUTH_TOKEN_KEY, token);
    else localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new ApiError(
      "You're offline right now! Reconnect to the internet so Blueprint can talk to your study brain.",
      0,
      { offline: true }
    );
  }

  const token = getAuthToken();
  const headers = new Headers(init?.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let res: Response;
  try {
    res = await fetch(url, { ...init, headers });
  } catch {
    throw new ApiError(
      "Can't reach the Blueprint server right now. Check your connection and try again!",
      0,
      { offline: true }
    );
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data.error || 'Something went wrong. Please try again.', res.status, {
      offline: data.offline,
      quotaExceeded: data.quotaExceeded,
      geminiOnly: data.geminiOnly,
    });
  }
  return data as T;
}

export const api = {
  signup(username: string, password: string, nickname?: string, onboarding?: SignupOnboardingData) {
    return request<{ user: User; token: string }>('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, nickname, ...(onboarding || {}) }),
    });
  },

  login(username: string, password: string) {
    return request<{ user: User; token: string }>('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
  },

  me() {
    return request<{ user: User }>('/api/auth/me');
  },

  join(nickname: string, existingUserId?: string) {
    return request<{ user: User }>('/api/users/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname, existingUserId }),
    });
  },

  updateNickname(userId: string, nickname: string) {
    return request<{ user: User }>(`/api/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname }),
    });
  },

  updateAvatar(userId: string, avatarUrl: string) {
    return request<{ user: User }>(`/api/users/${encodeURIComponent(userId)}/avatar`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ avatarUrl }),
    });
  },

  updateProfile(updates: {
    nickname?: string;
    username?: string;
    bio?: string;
    bannerUrl?: string;
  }) {
    return request<{ user: User; token: string }>('/api/auth/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
  },

  changePassword(currentPassword: string, newPassword: string) {
    return request<{ ok: boolean }>('/api/auth/password', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  },

  runStudyTool(opts: {
    sourceType: StudyToolSource;
    outputMode: StudyToolOutput;
    title?: string;
    text?: string;
    file?: File | null;
  }) {
    if (opts.file) {
      const form = new FormData();
      form.append('sourceType', opts.sourceType);
      form.append('outputMode', opts.outputMode);
      if (opts.title) form.append('title', opts.title);
      form.append('file', opts.file);
      return request<{
        mode: StudyToolOutput;
        summary?: StudySummarySheet;
        flashcards?: StudyFlashcardDeck;
        rawText: string;
        sourceMeta?: string;
      }>('/api/tools/run', { method: 'POST', body: form });
    }
    return request<{
      mode: StudyToolOutput;
      summary?: StudySummarySheet;
      flashcards?: StudyFlashcardDeck;
      rawText: string;
      sourceMeta?: string;
    }>('/api/tools/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceType: opts.sourceType,
        outputMode: opts.outputMode,
        title: opts.title,
        text: opts.text,
      }),
    });
  },

  bootstrap(userId: string) {
    return request<BootstrapResponse>(`/api/users/${encodeURIComponent(userId)}/bootstrap`);
  },

  createTextMaterial(userId: string, title: string, rawText: string) {
    return request<{ material: Material; topics: Topic[]; provider: string }>('/api/materials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, title, rawText }),
    });
  },

  uploadMediaMaterial(userId: string, title: string, file: File) {
    const form = new FormData();
    form.append('userId', userId);
    form.append('title', title);
    form.append('file', file);
    return request<{ material: Material; topics: Topic[]; provider: string }>('/api/materials/upload', {
      method: 'POST',
      body: form,
    });
  },

  deleteMaterial(materialId: string, userId: string) {
    return request<{ ok: boolean }>(
      `/api/materials/${encodeURIComponent(materialId)}?userId=${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    );
  },

  deleteTopic(topicId: string) {
    return request<{ ok: boolean }>(`/api/topics/${encodeURIComponent(topicId)}`, {
      method: 'DELETE',
    });
  },

  deleteAllMaterials(userId: string) {
    return request<{ ok: boolean }>(`/api/users/${encodeURIComponent(userId)}/materials`, {
      method: 'DELETE',
    });
  },

  startSession(
    userId: string,
    topicId: string,
    voiceOpts?: { voice?: string; speed?: number; includeAudio?: boolean }
  ) {
    return request<{
      session: Session;
      audioBase64?: string | null;
      audioMimeType?: string | null;
      usage: UsageInfo;
    }>('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, topicId, ...voiceOpts }),
    });
  },

  sendFeynmanTurn(
    sessionId: string,
    message: string,
    voiceOpts?: { voice?: string; speed?: number; includeAudio?: boolean }
  ) {
    return request<{
      reply: TranscriptMessage;
      session: Session;
      audioBase64?: string | null;
      audioMimeType?: string | null;
      provider: string;
      offline: boolean;
    }>(`/api/sessions/${encodeURIComponent(sessionId)}/turn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, ...voiceOpts }),
    });
  },

  endSession(sessionId: string) {
    return request<{
      session: Session;
      topic: Topic;
      report: GapReport;
      quiz: QuizData;
      provider: string;
    }>(`/api/sessions/${encodeURIComponent(sessionId)}/end`, {
      method: 'POST',
    });
  },

  submitQuiz(sessionId: string, answers: number[]) {
    return request<{
      score: number;
      total: number;
      status: 'shaky' | 'solid';
      topic: Topic;
      session: Session;
    }>(`/api/sessions/${encodeURIComponent(sessionId)}/quiz`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers }),
    });
  },

  deleteSession(sessionId: string, userId: string) {
    return request<{ ok: boolean }>(
      `/api/sessions/${encodeURIComponent(sessionId)}?userId=${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    );
  },

  getAIStatus() {
    return request<AIRouterStatus>('/api/ai/status');
  },

  testAIRouter(opts: { provider?: string; simulateGeminiFail?: boolean; clearCooldowns?: boolean } = {}) {
    return request<{ ok: boolean; provider: string; text: string; mode?: string; status?: AIRouterStatus }>(
      '/api/ai/test',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(opts),
      }
    );
  },

  generateGame(topics: Topic[], title: string) {
    return request<{ deck: BlueprintGameDeck; provider: string }>('/api/game/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topics, title }),
    });
  },

  awardXp(amount: number) {
    return request<{ user: User; awarded: number }>('/api/xp/award', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount }),
    });
  },

  searchUsers(q: string) {
    return request<{ users: PublicProfile[] }>(
      `/api/social/users/search?q=${encodeURIComponent(q)}`
    );
  },

  getFriends() {
    return request<{
      friends: FriendRequestItem[];
      incoming: FriendRequestItem[];
      outgoing: FriendRequestItem[];
    }>('/api/social/friends');
  },

  sendFriendRequest(targetUserId: string) {
    return request<{ friendship: { id: string; status: string } }>('/api/social/friends/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetUserId }),
    });
  },

  respondFriendRequest(friendshipId: string, action: 'accept' | 'decline') {
    return request<{ friendship: { id: string; status: string } }>('/api/social/friends/respond', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ friendshipId, action }),
    });
  },

  getGlobalChat() {
    return request<{ messages: GlobalChatMessage[]; typers?: TypingUser[] }>(
      '/api/social/global-chat'
    );
  },

  postGlobalMessage(
    content: string,
    attachment?: ChatAttachment | null,
    replyTo?: ReplyPreview | null
  ) {
    return request<{ message: GlobalChatMessage }>('/api/social/global-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content,
        attachment: attachment || undefined,
        replyTo: replyTo || undefined,
      }),
    });
  },

  getCircles() {
    return request<{ circles: CircleSummary[] }>('/api/social/circles');
  },

  createCircle(name: string, memberIds: string[]) {
    return request<{ circle: CircleSummary }>('/api/social/circles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, memberIds }),
    });
  },

  addCircleMember(circleId: string, memberId: string) {
    return request<{ ok: boolean; circles: CircleSummary[] }>(
      `/api/social/circles/${encodeURIComponent(circleId)}/members`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId }),
      }
    );
  },

  getCircleMessages(circleId: string) {
    return request<{ messages: CircleMessageView[]; typers?: TypingUser[] }>(
      `/api/social/circles/${encodeURIComponent(circleId)}/messages`
    );
  },

  postCircleMessage(
    circleId: string,
    content: string,
    attachment?: ChatAttachment | null,
    replyTo?: ReplyPreview | null
  ) {
    return request<{ message: CircleMessageView }>(
      `/api/social/circles/${encodeURIComponent(circleId)}/messages`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content,
          attachment: attachment || undefined,
          replyTo: replyTo || undefined,
        }),
      }
    );
  },

  shareDeckToCircle(circleId: string, materialId: string) {
    return request<{ message: CircleMessageView }>(
      `/api/social/circles/${encodeURIComponent(circleId)}/share-deck`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ materialId }),
      }
    );
  },

  importSharedDeck(payload: SharedDeckPayload) {
    return request<{ material: Material; topics: Topic[] }>('/api/social/shared-decks/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: payload.title, topics: payload.topics }),
    });
  },

  updateSharedDeckPresence(messageId: string, active: boolean) {
    return request<{ activeStudiers: PublicProfile[] }>(
      `/api/social/shared-decks/${encodeURIComponent(messageId)}/presence`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active }),
      }
    );
  },

  startCircleBattle(
    circleId: string,
    opts: { title: string; mode: '1v1' | 'group'; topics: { title: string; summary: string; key_terms: string[] }[] }
  ) {
    return request<{ battle: CircleBattleView }>(
      `/api/social/circles/${encodeURIComponent(circleId)}/battles`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(opts),
      }
    );
  },

  submitBattleScore(battleId: string, stats: { score: number; accuracy: number; bestCombo: number }) {
    return request<{ battle: CircleBattleView; xpEarned: number; user: User }>(
      `/api/social/battles/${encodeURIComponent(battleId)}/submit`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(stats),
      }
    );
  },

  getLeaderboard(scope: 'friends' | 'global' | 'my_school' = 'friends') {
    return request<{
      scope: 'friends' | 'global' | 'my_school';
      institution?: string;
      entries: LeaderboardEntry[];
    }>(`/api/social/leaderboard?scope=${scope}`);
  },

  getUserProfile(targetUserId: string) {
    return request<UserProfileCardData>(
      `/api/social/users/${encodeURIComponent(targetUserId)}/profile`
    );
  },

  devSetUserRole(targetUserId: string, role: 'user' | 'vip' | 'mod' | 'verified' | 'dev') {
    return request<{ user: User }>(`/api/dev/users/${encodeURIComponent(targetUserId)}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role }),
    });
  },

  devGrantUserXp(targetUserId: string, amount: number) {
    return request<{ user: User; awarded: number }>(
      `/api/dev/users/${encodeURIComponent(targetUserId)}/xp`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount }),
      }
    );
  },

  getSchoolsLeaderboard() {
    return request<{ schools: SchoolLeaderboardEntry[] }>('/api/social/schools');
  },

  getSchoolMembers(institution: string) {
    return request<{ institution: string; count: number; members: PublicProfile[] }>(
      `/api/social/schools/members?institution=${encodeURIComponent(institution)}`
    );
  },

  deleteAccount() {
    return request<{ ok: boolean }>('/api/auth/account', {
      method: 'DELETE',
    });
  },

  getFeedPosts() {
    return request<{ posts: FeedPost[] }>('/api/feed/posts');
  },

  createFeedPost(data: {
    caption: string;
    mediaType?: 'none' | 'image' | 'video';
    mediaUrl?: string;
    studyTag?: string;
    visibility?: 'public' | 'friends';
  }) {
    return request<{ post: FeedPost }>('/api/feed/posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  },

  togglePostLike(postId: string) {
    return request<{ liked: boolean }>(`/api/feed/posts/${encodeURIComponent(postId)}/like`, {
      method: 'POST',
    });
  },

  addPostComment(postId: string, content: string) {
    return request<{ comment: FeedComment }>(
      `/api/feed/posts/${encodeURIComponent(postId)}/comments`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      }
    );
  },

  deleteFeedPost(postId: string) {
    return request<{ ok: boolean }>(`/api/feed/posts/${encodeURIComponent(postId)}`, {
      method: 'DELETE',
    });
  },

  getStories() {
    return request<{ stories: UserStory[] }>('/api/feed/stories');
  },

  createStory(data: {
    mediaType: 'text' | 'image' | 'video';
    mediaUrl?: string;
    caption?: string;
    bgGradient?: string;
  }) {
    return request<{ story: UserStory }>('/api/feed/stories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  },

  getDmConversations() {
    return request<{ conversations: DmConversation[] }>('/api/social/dms');
  },

  getDmMessages(partnerId: string) {
    return request<{ partner: PublicProfile; messages: DirectMessage[]; typers?: TypingUser[] }>(
      `/api/social/dms/${encodeURIComponent(partnerId)}`
    );
  },

  sendDmMessage(
    partnerId: string,
    content: string,
    attachment?: ChatAttachment | null,
    replyTo?: ReplyPreview | null
  ) {
    return request<{ message: DirectMessage }>(`/api/social/dms/${encodeURIComponent(partnerId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content,
        attachment: attachment || undefined,
        replyTo: replyTo || undefined,
      }),
    });
  },

  editChatMessage(scope: 'global' | 'circle' | 'dm', messageId: string, content: string) {
    return request<{ ok: boolean; content: string; editedAt: string }>(
      `/api/social/messages/${scope}/${encodeURIComponent(messageId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      }
    );
  },

  unsendChatMessage(scope: 'global' | 'circle' | 'dm', messageId: string) {
    return request<{ ok: boolean }>(
      `/api/social/messages/${scope}/${encodeURIComponent(messageId)}`,
      {
        method: 'DELETE',
      }
    );
  },

  toggleChatReaction(messageId: string, emoji: string) {
    return request<{ reactions: Record<string, string[]> }>(
      `/api/social/messages/${encodeURIComponent(messageId)}/react`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emoji }),
      }
    );
  },

  setTyping(scope: 'global' | 'circle' | 'dm', targetId = '', typing = true) {
    return request<{ typers: TypingUser[] }>('/api/social/typing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope, targetId, typing }),
    });
  },

  pingPresence() {
    return request<{ ok: boolean; last_active_at: string }>('/api/presence/ping', {
      method: 'POST',
    });
  },

  getCommunityDecks(opts: { scope?: 'all' | 'university'; q?: string; sort?: 'stars' | 'newest' } = {}) {
    const params = new URLSearchParams();
    if (opts.scope) params.set('scope', opts.scope);
    if (opts.q) params.set('q', opts.q);
    if (opts.sort) params.set('sort', opts.sort);
    return request<{ decks: CommunityDeck[]; institution: string }>(
      `/api/community/decks?${params.toString()}`
    );
  },

  publishCommunityDeck(data: {
    materialId: string;
    title?: string;
    description?: string;
    subjectTag?: string;
    visibility: 'public' | 'university';
  }) {
    return request<{ deck: CommunityDeck }>('/api/community/decks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  },

  toggleCommunityDeckStar(deckId: string) {
    return request<{ starred: boolean }>(
      `/api/community/decks/${encodeURIComponent(deckId)}/star`,
      { method: 'POST' }
    );
  },

  importCommunityDeck(deckId: string) {
    return request<{ material: Material; topics: Topic[] }>(
      `/api/community/decks/${encodeURIComponent(deckId)}/import`,
      { method: 'POST' }
    );
  },

  deleteCommunityDeck(deckId: string) {
    return request<{ ok: boolean }>(`/api/community/decks/${encodeURIComponent(deckId)}`, {
      method: 'DELETE',
    });
  },

  getActiveAnnouncement() {
    return request<{ announcement: DevAnnouncement | null }>('/api/announcements/active');
  },

  broadcastAnnouncement(data: {
    title?: string;
    message: string;
    tone?: 'blueprint' | 'alert' | 'celebrate';
  }) {
    return request<{ announcement: DevAnnouncement }>('/api/dev/announcements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  },
};
