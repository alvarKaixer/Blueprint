export type TopicStatus = 'not_started' | 'shaky' | 'solid';

export interface User {
  id: string;
  username?: string;
  nickname: string;
  bio?: string;
  created_at: string;
}

export interface Material {
  id: string;
  user_id: string;
  title: string;
  raw_text: string;
  created_at: string;
}

export interface Topic {
  id: string;
  material_id: string;
  title: string;
  summary: string;
  key_terms: string[];
  source_excerpt?: string;
  status: TopicStatus;
  created_at?: string;
}

export interface TranscriptMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp?: string;
}

export interface GapReport {
  explained_well: string[];
  gaps: string[];
  misconceptions: string[];
  suggested_status: 'shaky' | 'solid';
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correct_index: number;
  explanation: string;
}

export interface QuizData {
  questions: QuizQuestion[];
}

export interface Session {
  id: string;
  user_id: string;
  topic_id: string;
  transcript: TranscriptMessage[];
  report: GapReport | null;
  quiz: QuizData | null;
  quiz_score: number | null;
  created_at: string;
}

export interface UsageInfo {
  sessionsToday: number;
  unlimited?: boolean;
}

export interface ProviderStatus {
  name: string;
  configured: boolean;
  model: string;
  blocked_until: string | null;
  active_cooldown: boolean;
  supports_media: boolean;
}

export interface AIRouterStatus {
  mode: 'live' | 'demo';
  providers: ProviderStatus[];
}

export interface VoiceSettings {
  recognitionLang: string;
  speechRate: number;
  autoReadAloud: boolean;
}

export interface BootstrapResponse {
  user: User;
  materials: Material[];
  topics: Topic[];
  sessions: Session[];
  usage: UsageInfo;
  ai: AIRouterStatus;
}

export type FolderColor = 'blue' | 'yellow' | 'emerald' | 'rose' | 'violet' | 'cyan';

export interface SubjectFolder {
  id: string;
  name: string;
  color: FolderColor;
  created_at: string;
}

export interface FolderState {
  folders: SubjectFolder[];
  topicFolders: Record<string, string>;
  seeded?: boolean;
}

export interface BeamRound {
  type: 'beam';
  id: string;
  topicTitle: string;
  prompt: string;
  clue: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface FaultRound {
  type: 'fault';
  id: string;
  topicTitle: string;
  statement: string;
  isSolid: boolean;
  explanation: string;
}

export interface WireRound {
  type: 'wire';
  id: string;
  topicTitle: string;
  prompt: string;
  pairs: { term: string; match: string }[];
}

export type GameRound = BeamRound | FaultRound | WireRound;

export interface BlueprintGameDeck {
  title: string;
  rounds: GameRound[];
}
