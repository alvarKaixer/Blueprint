import type {
  AIRouterStatus,
  BlueprintGameDeck,
  BootstrapResponse,
  GapReport,
  Material,
  QuizData,
  Session,
  Topic,
  TranscriptMessage,
  UsageInfo,
  User,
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
  signup(username: string, password: string, nickname?: string) {
    return request<{ user: User; token: string }>('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, nickname }),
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
};
