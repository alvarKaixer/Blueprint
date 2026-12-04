export type TopicStatus = 'not_started' | 'shaky' | 'solid';

export interface User {
  id: string;
  username?: string;
  nickname: string;
  bio?: string;
  avatar_url?: string;
  banner_url?: string;
  role?: 'user' | 'vip' | 'mod' | 'verified' | 'dev';
  age?: number | null;
  education_level?: string;
  year_or_grade?: string;
  course?: string;
  is_teacher?: boolean;
  institution?: string;
  xp?: number;
  battles_won?: number;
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

// ---------- SOCIAL, CIRCLES, BATTLES & LEADERBOARD ----------

export interface PublicProfile {
  id: string;
  username?: string;
  nickname: string;
  avatar_url?: string;
  bio?: string;
  banner_url?: string;
  role?: 'user' | 'vip' | 'mod' | 'verified' | 'dev';
  institution?: string;
  education_level?: string;
  year_or_grade?: string;
  course?: string;
  xp: number;
  battles_won: number;
  level: number;
  rankTitle: string;
  is_online?: boolean;
  last_active_at?: string | null;
}

export interface FriendRequestItem {
  id: string;
  status: 'pending' | 'accepted' | 'declined';
  direction: 'incoming' | 'outgoing';
  otherUser: PublicProfile;
  created_at: string;
}

export interface ChatAttachment {
  kind: 'image' | 'file' | 'deck';
  name: string;
  mimeType?: string;
  size?: number;
  dataUrl?: string;
  deck?: SharedDeckPayload;
}

export interface ReplyPreview {
  id: string;
  authorName: string;
  snippet: string;
}

export interface TypingUser {
  id: string;
  nickname: string;
  avatar_url?: string;
}

export interface GlobalChatMessage {
  id: string;
  user_id: string;
  content: string;
  attachment?: ChatAttachment | null;
  replyTo?: ReplyPreview | null;
  reactions?: Record<string, string[]>;
  editedAt?: string | null;
  created_at: string;
  author: PublicProfile;
}

export interface CircleSummary {
  id: string;
  name: string;
  created_by: string;
  created_at: string;
  members: PublicProfile[];
}

export interface SharedDeckPayload {
  materialId?: string;
  title: string;
  topics: {
    title: string;
    summary: string;
    key_terms: string[];
    source_excerpt?: string;
  }[];
}

export interface BattleEntryView {
  battle_id: string;
  user_id: string;
  score: number;
  accuracy: number;
  best_combo: number;
  completed_at: string;
  player: PublicProfile;
}

export interface CircleBattleView {
  id: string;
  circle_id: string;
  created_by: string;
  title: string;
  mode: '1v1' | 'group';
  deck: BlueprintGameDeck;
  status: 'open' | 'finished';
  created_at: string;
  creator?: PublicProfile;
  entries: BattleEntryView[];
}

export interface CircleMessageView {
  id: string;
  circle_id: string;
  user_id: string;
  kind: 'text' | 'deck' | 'battle';
  content: string;
  payload?:
    | SharedDeckPayload
    | { battleId: string; title: string; mode: '1v1' | 'group' }
    | { attachment: ChatAttachment }
    | null;
  created_at: string;
  author: PublicProfile;
  battle?: CircleBattleView | null;
  activeStudiers?: PublicProfile[];
  replyTo?: ReplyPreview | null;
  reactions?: Record<string, string[]>;
  editedAt?: string | null;
}

export interface FeedComment {
  id: string;
  post_id: string;
  user_id: string;
  content: string;
  created_at: string;
  author: PublicProfile;
}

export interface FeedPost {
  id: string;
  user_id: string;
  caption: string;
  media_type: 'none' | 'image' | 'video';
  media_url: string;
  study_tag: string;
  visibility?: 'public' | 'friends';
  created_at: string;
  author: PublicProfile;
  likesCount: number;
  likedBy?: PublicProfile[];
  likedByMe: boolean;
  comments: FeedComment[];
}

export interface UserProfileCardData {
  profile: PublicProfile;
  friendshipStatus: 'self' | 'friends' | 'outgoing' | 'incoming' | 'none';
  friendshipId: string | null;
  posts: FeedPost[];
}

export interface DirectMessage {
  id: string;
  sender_id: string;
  recipient_id: string;
  content: string;
  attachment?: ChatAttachment | null;
  replyTo?: ReplyPreview | null;
  reactions?: Record<string, string[]>;
  editedAt?: string | null;
  created_at: string;
  sender: PublicProfile;
}

export interface DmConversation {
  partner: PublicProfile;
  lastMessage: string;
  lastSenderId: string;
  lastAt: string;
  messageCount: number;
}

export interface CommunityDeck {
  id: string;
  user_id: string;
  title: string;
  description: string;
  subject_tag: string;
  visibility: 'public' | 'university';
  institution: string;
  topics: SharedDeckPayload['topics'];
  imports_count: number;
  starsCount: number;
  starredByMe: boolean;
  created_at: string;
  author: PublicProfile;
}

export interface DevAnnouncement {
  id: string;
  user_id: string;
  title: string;
  message: string;
  tone: 'blueprint' | 'alert' | 'celebrate';
  expires_at: string;
  created_at: string;
  author: PublicProfile;
}

export interface UserStory {
  id: string;
  user_id: string;
  media_type: 'text' | 'image' | 'video';
  media_url: string;
  caption: string;
  bg_gradient: string;
  created_at: string;
  expires_at: string;
  author: PublicProfile;
}

export interface LeaderboardEntry extends PublicProfile {
  rank: number;
  isCurrentUser: boolean;
  isFriend: boolean;
}

export interface SchoolLeaderboardEntry {
  rank: number;
  institution: string;
  userCount: number;
  totalXp: number;
  members: PublicProfile[];
}

export interface SignupOnboardingData {
  age?: number | null;
  educationLevel?: 'university' | 'highschool' | 'work' | 'other';
  yearOrGrade?: string;
  course?: string;
  isTeacher?: boolean;
  institution?: string;
}

// ---------- STUDY TOOLS (GIZMO / KNOWUNITY INSPIRED) ----------

export type StudyToolSource = 'pdf' | 'pptx' | 'notes' | 'quizlet';
export type StudyToolOutput = 'summary' | 'flashcards';

export interface FlashcardItem {
  id: string;
  front: string;
  back: string;
  answer?: string;
  cloze?: string;
  choices?: string[];
  simpleExplain?: string;
  hint?: string;
}

export interface StudyFlashcardDeck {
  title: string;
  cards: FlashcardItem[];
}

export interface StudySummarySheet {
  title: string;
  overview: string;
  sections: { heading: string; bullets: string[] }[];
  examTraps?: string[];
  practiceQuestions?: { question: string; answer: string }[];
  keyTerms: { term: string; definition: string }[];
}
