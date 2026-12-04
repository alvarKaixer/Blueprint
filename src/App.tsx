import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Home,
  Gamepad2,
  Folder,
  FolderPlus,
  ArrowLeft,
  Pencil,
  Clock,
  SlidersHorizontal,
  Plus,
  Search,
  ListFilter,
  Trash2,
  BookOpen,
  WifiOff,
  Download,
  ChevronRight,
  Mic,
  X,
  Upload,
  Layers,
  ShieldAlert,
  Zap,
  UserCircle2,
  LogOut,
  AtSign,
  Check,
  Users,
  Trophy,
  Sparkles,
  FileText,
  Presentation,
  Lock,
  Flame,
  Megaphone,
  Timer,
  UserPlus,
  AlertTriangle,
} from 'lucide-react';
import type {
  BlueprintGameDeck,
  CircleBattleView,
  DevAnnouncement,
  FolderColor,
  FolderState,
  GapReport,
  Material,
  PublicProfile,
  QuizData,
  Session,
  SignupOnboardingData,
  StudyToolOutput,
  StudyToolSource,
  SubjectFolder,
  Topic,
  UsageInfo,
  User,
  UserStory,
  VoiceSettings,
} from './types';
import { api, ApiError, getAuthToken, setAuthToken } from './lib/api';
import {
  FOLDER_COLOR_META,
  FOLDER_COLOR_OPTIONS,
  assignTopicToFolder,
  assignTopicsToFolder,
  createFolder as createFolderInState,
  deleteFolder as deleteFolderInState,
  ensureStarterFolder,
  loadFolderState,
  pruneDeletedTopics,
  renameFolder as renameFolderInState,
  saveFolderState,
} from './lib/folders';
import { loadVoiceSettings, saveVoiceSettings, warmNaturalVoice } from './lib/voice';
import {
  buildLocalBlueprintGame,
  getOfflineBrainPreference,
  isOfflineBrainReady,
} from './lib/offlineBrain';
import { Reveal, ScrollRail, TiltCard } from './lib/motion';
import { BANNER_PRESETS, compressImageToDataUrl, getBannerGradientCss } from './lib/mediaHelpers';
import { getLevelProgress } from './lib/levels';
import { BlueprintWorld3D } from './components/BlueprintWorld3D';
import { BlueprintGame } from './components/BlueprintGame';
import { DevAnnounceModal, DevAnnouncementListener } from './components/DevAnnouncementOverlay';
import { DirectMessageModal } from './components/DirectMessageModal';
import { DoomscrollFeed } from './components/DoomscrollFeed';
import { FlipPomodoro } from './components/FlipPomodoro';
import { GlobalUserSearchModal } from './components/GlobalUserSearchModal';
import { SocialHub } from './components/SocialHub';
import { StoriesStrip, StudyFeed } from './components/StudyFeed';
import { StudyToolsStudio } from './components/StudyToolsStudio';
import { AvatarPickerSection, DevBadge, UserAvatar } from './components/UserAvatar';
import { UserProfileModal } from './components/UserProfileModal';
import { MascotCompanion } from './components/MascotCompanion';
import { WelcomeModal } from './components/WelcomeModal';
import { TopicCard } from './components/TopicCard';
import { AddMaterialModal } from './components/AddMaterialModal';
import { FeynmanStage } from './components/FeynmanStage';
import { GapReportView } from './components/GapReportView';
import { QuizRunner } from './components/QuizRunner';
import { SettingsView } from './components/SettingsView';

const USER_STORAGE_KEY = 'blueprint_user_id_v1';
const OFFLINE_CACHE_KEY = 'blueprint_offline_cache_v1';

type MainTab = 'home' | 'play' | 'social' | 'subjects' | 'history' | 'profile' | 'settings';
type ActiveScreen =
  | { kind: 'tabs' }
  | {
      kind: 'feynman';
      topic: Topic;
      session: Session;
      initialAudioBase64?: string | null;
      initialAudioMimeType?: string | null;
    }
  | { kind: 'report'; topic: Topic; session: Session; report: GapReport; quiz: QuizData | null }
  | { kind: 'quiz'; topic: Topic; session: Session; quiz: QuizData }
  | {
      kind: 'game';
      deck: BlueprintGameDeck;
      sourceTopics: Topic[];
      title: string;
      battle?: CircleBattleView;
    }
  | { kind: 'doomscroll'; topics: Topic[] }
  | { kind: 'pomodoro' };

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [usage, setUsage] = useState<UsageInfo>({ sessionsToday: 0, unlimited: true });

  const [bootLoading, setBootLoading] = useState(true);
  const [joinLoading, setJoinLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [selectedMaterialId, setSelectedMaterialId] = useState<string>('all');
  const [showDeckFilter, setShowDeckFilter] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [addModalFolderId, setAddModalFolderId] = useState<string | null>(null);
  const [launchGameAfterAdd, setLaunchGameAfterAdd] = useState(false);
  const [startingTopicId, setStartingTopicId] = useState<string | null>(null);
  const [startingGame, setStartingGame] = useState(false);
  const [screen, setScreen] = useState<ActiveScreen>({ kind: 'tabs' });
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(() => loadVoiceSettings());
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [profileNameInput, setProfileNameInput] = useState('');
  const [profileUsernameInput, setProfileUsernameInput] = useState('');
  const [profileBioInput, setProfileBioInput] = useState('');
  const [profileBannerInput, setProfileBannerInput] = useState('');
  const [savingProfileName, setSavingProfileName] = useState(false);
  const [profileSavedToast, setProfileSavedToast] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSubTab, setProfileSubTab] = useState<'avatar' | 'account' | 'password'>('avatar');
  const [currentPwdInput, setCurrentPwdInput] = useState('');
  const [newPwdInput, setNewPwdInput] = useState('');
  const [confirmPwdInput, setConfirmPwdInput] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [studyToolsModal, setStudyToolsModal] = useState<{
    open: boolean;
    source: StudyToolSource;
    output: StudyToolOutput;
    initialFile?: File | null;
  }>({ open: false, source: 'pdf', output: 'flashcards', initialFile: null });
  const [showDeleteAllModal, setShowDeleteAllModal] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [stories, setStories] = useState<UserStory[]>([]);
  const [showDeleteAccountModal, setShowDeleteAccountModal] = useState(false);
  const [deleteAccountConfirmText, setDeleteAccountConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);
  const [profileModalUserId, setProfileModalUserId] = useState<string | null>(null);
  const [dmPartnerId, setDmPartnerId] = useState<string | null>(null);
  const [showGlobalUserSearch, setShowGlobalUserSearch] = useState(false);
  const [showDevAnnounceModal, setShowDevAnnounceModal] = useState(false);
  const [latestBroadcast, setLatestBroadcast] = useState<DevAnnouncement | null>(null);
  const [postSignupSchool, setPostSignupSchool] = useState<{
    institution: string;
    members: PublicProfile[];
    addedIds: Record<string, boolean>;
  } | null>(null);

  // Subject folders state (persisted locally on-device)
  const [folderState, setFolderState] = useState<FolderState>({
    folders: [],
    topicFolders: {},
    seeded: false,
  });
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [showFolderForm, setShowFolderForm] = useState(false);
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [folderNameInput, setFolderNameInput] = useState('');
  const [folderColorInput, setFolderColorInput] = useState<FolderColor>('blue');

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const onInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onInstallPrompt);

    // Prevent browser from opening dropped PDFs/PPTXs in a new tab anywhere in the app
    const onGlobalDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
      }
    };
    const onGlobalDrop = (e: DragEvent) => {
      if (!e.dataTransfer?.files?.length) return;
      e.preventDefault();
      const dropped = e.dataTransfer.files[0];
      if (!dropped) return;
      const lower = dropped.name.toLowerCase();
      if (lower.endsWith('.pdf') || dropped.type === 'application/pdf') {
        setStudyToolsModal((prev) =>
          prev.open ? prev : { open: true, source: 'pdf', output: 'flashcards', initialFile: dropped }
        );
      } else if (lower.endsWith('.pptx') || dropped.type.includes('presentation')) {
        setStudyToolsModal((prev) =>
          prev.open ? prev : { open: true, source: 'pptx', output: 'flashcards', initialFile: dropped }
        );
      }
    };
    window.addEventListener('dragover', onGlobalDragOver);
    window.addEventListener('drop', onGlobalDrop);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onInstallPrompt);
      window.removeEventListener('dragover', onGlobalDragOver);
      window.removeEventListener('drop', onGlobalDrop);
    };
  }, []);

  // Presence heartbeat: keep online status live while the user has The Blueprint open
  useEffect(() => {
    if (!user?.id) return;
    const ping = () => {
      if (document.visibilityState === 'visible') {
        void api.pingPresence().catch(() => {});
      }
    };
    ping();
    const interval = window.setInterval(ping, 35000);
    document.addEventListener('visibilitychange', ping);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', ping);
    };
  }, [user?.id]);

  const loadWorkspace = useCallback(async (userId: string) => {
    const data = await api.bootstrap(userId);
    setUser(data.user);
    setMaterials(data.materials);
    setTopics(data.topics);
    setSessions(data.sessions);
    setUsage(data.usage);
    api
      .getStories()
      .then((res) => setStories(res.stories || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return;
    try {
      localStorage.setItem(
        OFFLINE_CACHE_KEY,
        JSON.stringify({ user, materials, topics, sessions, usage })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [user, materials, topics, sessions, usage]);

  // Load and auto-seed subject folders when user & topics load
  useEffect(() => {
    if (!user?.id) return;
    const loaded = loadFolderState(user.id);
    const { state: maybeSeeded, changed } = ensureStarterFolder(loaded, topics, materials);
    if (changed) {
      saveFolderState(user.id, maybeSeeded);
    }
    setFolderState(maybeSeeded);
  }, [user?.id, topics.length, materials.length]);

  const updateFolderState = useCallback(
    (updater: (prev: FolderState) => FolderState) => {
      setFolderState((prev) => {
        const next = updater(prev);
        if (user?.id) saveFolderState(user.id, next);
        return next;
      });
    },
    [user?.id]
  );

  const handleCreateFolder = useCallback(
    (name: string, color: FolderColor): SubjectFolder => {
      const current = user?.id ? loadFolderState(user.id) : folderState;
      const base = current.folders.length >= folderState.folders.length ? current : folderState;
      const { state: next, folder } = createFolderInState(base, name, color);
      setFolderState(next);
      if (user?.id) saveFolderState(user.id, next);
      return folder;
    },
    [user?.id, folderState]
  );

  const openNewFolderForm = () => {
    setEditingFolderId(null);
    setFolderNameInput('');
    setFolderColorInput('blue');
    setShowFolderForm(true);
  };

  const openRenameFolderForm = (folder: SubjectFolder) => {
    setEditingFolderId(folder.id);
    setFolderNameInput(folder.name);
    setFolderColorInput(folder.color);
    setShowFolderForm(true);
  };

  const handleSaveFolderForm = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = folderNameInput.trim();
    if (!clean) return;
    if (editingFolderId) {
      updateFolderState((prev) => renameFolderInState(prev, editingFolderId, clean, folderColorInput));
    } else {
      handleCreateFolder(clean, folderColorInput);
    }
    setShowFolderForm(false);
    setEditingFolderId(null);
    setFolderNameInput('');
  };

  const handleDeleteFolder = (folder: SubjectFolder) => {
    const confirmed = window.confirm(
      `Remove subject folder "${folder.name}"? Your topics stay safe in Unfiled.`
    );
    if (!confirmed) return;
    updateFolderState((prev) => deleteFolderInState(prev, folder.id));
    if (activeFolderId === folder.id) {
      setActiveFolderId(null);
    }
  };

  const handleMoveTopicToFolder = useCallback(
    (topicId: string, folderId: string | null) => {
      updateFolderState((prev) => assignTopicToFolder(prev, topicId, folderId));
    },
    [updateFolderState]
  );

  const openFolder = (folderId: string | null) => {
    setActiveFolderId(folderId);
    setSelectedMaterialId('all');
    setSearchQuery('');
    setShowSearch(false);
    setShowFolderForm(false);
    setActiveTab('subjects');
  };

  const openAddNotes = (defaultFolder: string | null = null, autoPlayGame = false) => {
    setAddModalFolderId(defaultFolder && defaultFolder !== 'uncategorized' ? defaultFolder : null);
    setLaunchGameAfterAdd(autoPlayGame);
    setShowAddModal(true);
  };

  const handleStartGame = useCallback(async (targetTopics: Topic[], title: string) => {
    const pool = targetTopics.length > 0 ? targetTopics : topics;
    if (pool.length === 0) {
      openAddNotes(null, true);
      return;
    }
    setBannerError(null);
    setStartingGame(true);

    const { preferOffline } = getOfflineBrainPreference();
    const useLocal = !navigator.onLine || (preferOffline && isOfflineBrainReady());

    if (useLocal) {
      const deck = buildLocalBlueprintGame(pool, title);
      setStartingGame(false);
      setScreen({ kind: 'game', deck, sourceTopics: pool, title });
      return;
    }

    try {
      const { deck } = await api.generateGame(pool, title);
      setScreen({ kind: 'game', deck, sourceTopics: pool, title });
    } catch {
      const deck = buildLocalBlueprintGame(pool, title);
      setScreen({ kind: 'game', deck, sourceTopics: pool, title });
    } finally {
      setStartingGame(false);
    }
  }, [topics]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const token = getAuthToken();
        if (!token) {
          // Clear legacy pre-account local ID so users land on Create Account / Log In
          localStorage.removeItem(USER_STORAGE_KEY);
          if (active) setBootLoading(false);
          return;
        }

        try {
          const { user: verified } = await api.me();
          localStorage.setItem(USER_STORAGE_KEY, verified.id);
          await loadWorkspace(verified.id);
          if (active) setBootLoading(false);
          return;
        } catch (err) {
          if (err instanceof ApiError && (err.status === 401 || err.status === 404)) {
            setAuthToken(null);
            localStorage.removeItem(USER_STORAGE_KEY);
          } else {
            // Offline fallback when a valid token exists on device
            try {
              const rawCache = localStorage.getItem(OFFLINE_CACHE_KEY);
              if (rawCache && active) {
                const cached = JSON.parse(rawCache);
                if (cached?.user) {
                  setUser(cached.user);
                  setMaterials(cached.materials || []);
                  setTopics(cached.topics || []);
                  setSessions(cached.sessions || []);
                  if (cached.usage) setUsage(cached.usage);
                }
              }
            } catch {
              // ignore corrupt cache
            }
          }
        }
      } finally {
        if (active) setBootLoading(false);
      }
    };
    init();
    warmNaturalVoice();
    return () => {
      active = false;
    };
  }, [loadWorkspace]);

  const handleSignup = async (
    username: string,
    password: string,
    nickname: string,
    onboarding: SignupOnboardingData
  ) => {
    setAuthError(null);
    setJoinLoading(true);
    try {
      const { user: created, token } = await api.signup(username, password, nickname, onboarding);
      setAuthToken(token);
      localStorage.setItem(USER_STORAGE_KEY, created.id);
      await loadWorkspace(created.id);
      if (onboarding.institution) {
        try {
          const res = await api.getSchoolMembers(onboarding.institution);
          setPostSignupSchool({
            institution: onboarding.institution,
            members: res.members || [],
            addedIds: {},
          });
        } catch {
          setPostSignupSchool({
            institution: onboarding.institution,
            members: [],
            addedIds: {},
          });
        }
      }
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Could not create your account right now.');
    } finally {
      setJoinLoading(false);
    }
  };

  const handleLogin = async (username: string, password: string) => {
    setAuthError(null);
    setJoinLoading(true);
    try {
      const { user: loggedIn, token } = await api.login(username, password);
      setAuthToken(token);
      localStorage.setItem(USER_STORAGE_KEY, loggedIn.id);
      await loadWorkspace(loggedIn.id);
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Could not log in right now.');
    } finally {
      setJoinLoading(false);
    }
  };

  const handleLogout = () => {
    setAuthToken(null);
    localStorage.removeItem(USER_STORAGE_KEY);
    localStorage.removeItem(OFFLINE_CACHE_KEY);
    setUser(null);
    setMaterials([]);
    setTopics([]);
    setSessions([]);
    setActiveFolderId(null);
    setActiveTab('home');
    setScreen({ kind: 'tabs' });
  };

  const handleUpdateVoiceSettings = (next: VoiceSettings) => {
    setVoiceSettings(next);
    saveVoiceSettings(next);
  };

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  const handleStartPractice = async (topic: Topic) => {
    if (!user) return;
    setBannerError(null);
    setStartingTopicId(topic.id);

    const { preferOffline } = getOfflineBrainPreference();
    const useLocalSession = (preferOffline && isOfflineBrainReady()) || !navigator.onLine;

    if (useLocalSession) {
      if (!isOfflineBrainReady() && !navigator.onLine) {
        setStartingTopicId(null);
        setBannerError(
          "You're offline! Turn on Offline Mode in Settings while on Wi-Fi so Fey can study with you without internet."
        );
        return;
      }

      const localSession: Session = {
        id: `offline-${crypto.randomUUID()}`,
        user_id: user.id,
        topic_id: topic.id,
        transcript: [
          {
            role: 'assistant',
            content: `Okay bestie, I'm Fey and my brain is literally empty on ${topic.title}—teach me right now before I lose my mind. How does it actually work?`,
            timestamp: new Date().toISOString(),
          },
        ],
        report: null,
        quiz: null,
        quiz_score: null,
        created_at: new Date().toISOString(),
      };
      setSessions((prev) => [localSession, ...prev]);
      setStartingTopicId(null);
      setScreen({ kind: 'feynman', topic, session: localSession });
      return;
    }

    try {
      const res = await api.startSession(user.id, topic.id, {
        speed: voiceSettings.speechRate,
        includeAudio: voiceSettings.autoReadAloud,
      });
      setUsage(res.usage);
      setSessions((prev) => [res.session, ...prev]);
      setScreen({
        kind: 'feynman',
        topic,
        session: res.session,
        initialAudioBase64: res.audioBase64,
        initialAudioMimeType: res.audioMimeType,
      });
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Could not wake Fey up right now.');
    } finally {
      setStartingTopicId(null);
    }
  };

  const handleQuickPractice = (candidateTopics?: Topic[]) => {
    const pool = candidateTopics && candidateTopics.length > 0 ? candidateTopics : visibleTopics;
    const nextTopic =
      pool.find((t) => t.status === 'not_started') ||
      pool.find((t) => t.status === 'shaky') ||
      pool[0] ||
      topics[0];
    if (nextTopic) {
      void handleStartPractice(nextTopic);
    } else {
      openAddNotes(activeTab === 'subjects' ? activeFolderId : null);
    }
  };

  const handleDeleteMaterial = async (material: Material) => {
    if (!user) return;
    const confirmed = window.confirm(`Are you sure you want to delete "${material.title}" and all its topics? This cannot be undone.`);
    if (!confirmed) return;
    try {
      if (!material.id.startsWith('offline-')) {
        await api.deleteMaterial(material.id, user.id);
      }
      const removedTopicIds = new Set(topics.filter((t) => t.material_id === material.id).map((t) => t.id));
      setMaterials((prev) => prev.filter((m) => m.id !== material.id));
      setTopics((prev) => prev.filter((t) => t.material_id !== material.id));
      setSessions((prev) => prev.filter((s) => !removedTopicIds.has(s.topic_id)));
      updateFolderState((prev) => pruneDeletedTopics(prev, removedTopicIds));
      if (selectedMaterialId === material.id) setSelectedMaterialId('all');
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Could not delete deck.');
    }
  };

  const handleDeleteTopic = async (topic: Topic) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete "${topic.title}"? This cannot be undone.`
    );
    if (!confirmed) return;
    try {
      if (!topic.id.startsWith('offline-')) {
        await api.deleteTopic(topic.id);
      }
      setTopics((prev) => prev.filter((t) => t.id !== topic.id));
      setSessions((prev) => prev.filter((s) => s.topic_id !== topic.id));
      updateFolderState((prev) => pruneDeletedTopics(prev, new Set([topic.id])));
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Could not delete topic.');
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (!user || deletingAccount) return;
    if (deleteAccountConfirmText.trim().toUpperCase() !== 'DELETE') {
      setDeleteAccountError('Please type DELETE to confirm.');
      return;
    }
    setDeletingAccount(true);
    setDeleteAccountError(null);
    try {
      await api.deleteAccount();
      setAuthToken(null);
      try {
        localStorage.removeItem(USER_STORAGE_KEY);
        localStorage.removeItem(OFFLINE_CACHE_KEY);
      } catch {
        // ignore storage errors
      }
      setShowDeleteAccountModal(false);
      setDeleteAccountConfirmText('');
      setUser(null);
      setMaterials([]);
      setTopics([]);
      setSessions([]);
      setStories([]);
      setScreen({ kind: 'tabs' });
      setActiveTab('home');
    } catch (err) {
      setDeleteAccountError(
        err instanceof ApiError ? err.message : 'Could not delete your account right now.'
      );
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleConfirmDeleteAll = async () => {
    if (!user || deletingAll) return;
    setDeletingAll(true);
    try {
      await api.deleteAllMaterials(user.id);
      setMaterials([]);
      setTopics([]);
      setSessions([]);
      setSelectedMaterialId('all');
      setActiveFolderId(null);
      updateFolderState(() => ({ folders: [], topicFolders: {}, seeded: true }));
      setShowDeleteAllModal(false);
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Could not delete all decks right now.');
    } finally {
      setDeletingAll(false);
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (!user) return;
    try {
      if (!sessionId.startsWith('offline-')) {
        await api.deleteSession(sessionId, user.id);
      }
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Could not delete session.');
    }
  };

  const stats = useMemo(() => {
    const total = topics.length;
    const solid = topics.filter((t) => t.status === 'solid').length;
    const shaky = topics.filter((t) => t.status === 'shaky').length;
    const notStarted = topics.filter((t) => t.status === 'not_started').length;
    const masteryPct = total > 0 ? Math.round(((solid + shaky * 0.4) / total) * 100) : 0;
    return { total, solid, shaky, notStarted, masteryPct };
  }, [topics]);

  const folderById = useMemo(
    () => new Map(folderState.folders.map((f) => [f.id, f])),
    [folderState.folders]
  );

  const folderStats = useMemo(() => {
    const map = new Map<string, { total: number; solid: number; shaky: number; masteryPct: number }>();
    for (const f of folderState.folders) {
      const fTopics = topics.filter((t) => folderState.topicFolders[t.id] === f.id);
      const total = fTopics.length;
      const solid = fTopics.filter((t) => t.status === 'solid').length;
      const shaky = fTopics.filter((t) => t.status === 'shaky').length;
      const masteryPct = total > 0 ? Math.round(((solid + shaky * 0.4) / total) * 100) : 0;
      map.set(f.id, { total, solid, shaky, masteryPct });
    }
    return map;
  }, [folderState.folders, folderState.topicFolders, topics]);

  const uncategorizedTopics = useMemo(
    () =>
      topics.filter((t) => {
        const fId = folderState.topicFolders[t.id];
        return !fId || !folderById.has(fId);
      }),
    [topics, folderState.topicFolders, folderById]
  );

  const activeFolder = useMemo(() => {
    if (!activeFolderId || activeFolderId === 'uncategorized') return null;
    return folderById.get(activeFolderId) || null;
  }, [activeFolderId, folderById]);

  const activeFolderMetrics = useMemo(() => {
    if (activeFolderId === 'uncategorized') {
      const total = uncategorizedTopics.length;
      const solid = uncategorizedTopics.filter((t) => t.status === 'solid').length;
      const shaky = uncategorizedTopics.filter((t) => t.status === 'shaky').length;
      return {
        total,
        solid,
        shaky,
        masteryPct: total > 0 ? Math.round(((solid + shaky * 0.4) / total) * 100) : 0,
      };
    }
    if (activeFolder) {
      return folderStats.get(activeFolder.id) || { total: 0, solid: 0, shaky: 0, masteryPct: 0 };
    }
    return { total: topics.length, solid: stats.solid, shaky: stats.shaky, masteryPct: stats.masteryPct };
  }, [activeFolderId, activeFolder, uncategorizedTopics, folderStats, topics.length, stats]);

  const visibleTopics = useMemo(() => {
    let base = topics;

    if (activeTab === 'subjects') {
      if (activeFolderId === 'uncategorized') {
        base = uncategorizedTopics;
      } else if (activeFolderId) {
        base = topics.filter((t) => folderState.topicFolders[t.id] === activeFolderId);
      } else if (selectedMaterialId !== 'all') {
        base = topics.filter((t) => t.material_id === selectedMaterialId);
      }
    } else if (selectedMaterialId !== 'all') {
      base = topics.filter((t) => t.material_id === selectedMaterialId);
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q) ||
        t.key_terms?.some((k) => k.toLowerCase().includes(q))
    );
  }, [
    topics,
    activeTab,
    activeFolderId,
    uncategorizedTopics,
    folderState.topicFolders,
    selectedMaterialId,
    searchQuery,
  ]);

  const upNextTopic = useMemo(
    () =>
      topics.find((t) => t.status === 'not_started') ||
      topics.find((t) => t.status === 'shaky') ||
      topics[0] ||
      null,
    [topics]
  );

  const activeDeckTitle = useMemo(() => {
    if (selectedMaterialId === 'all') return 'All Topics';
    return materials.find((m) => m.id === selectedMaterialId)?.title || 'All Topics';
  }, [selectedMaterialId, materials]);

  const latestSessionByTopic = useMemo(() => {
    const map = new Map<string, Session>();
    for (const s of sessions) {
      if (!map.has(s.topic_id)) map.set(s.topic_id, s);
    }
    return map;
  }, [sessions]);

  const topicMap = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);

  if (bootLoading) {
    return (
      <div className="min-h-screen bg-blueprint-dark flex flex-col items-center justify-center p-6 text-center">
        <MascotCompanion mood="idle" size="lg" />
        <p className="mt-4 text-sm font-medium text-blue-100/80">Waking Fey...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <WelcomeModal
        onSignup={handleSignup}
        onLogin={handleLogin}
        loading={joinLoading}
        error={authError}
        onClearError={() => setAuthError(null)}
      />
    );
  }

  // Post-Signup "Find Your Friends" screen showing classmates from their university/high school
  if (postSignupSchool) {
    return (
      <div className="min-h-screen bg-blueprint-dark flex items-center justify-center p-4 sm:p-6 relative overflow-hidden">
        <BlueprintWorld3D />
        <div className="w-full max-w-lg bg-white text-slate-900 rounded-[32px] p-6 sm:p-8 shadow-2xl relative z-10 space-y-5 animate-screen-blur">
          <div className="flex items-center gap-3">
            <MascotCompanion mood="celebrating" size="sm" showHalo={false} />
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-sky-700">
                Welcome to The Blueprint!
              </p>
              <h2 className="text-xl font-bold text-[#091A3E]">Find Your Friends</h2>
              <p className="text-xs text-slate-600 mt-0.5">{postSignupSchool.institution}</p>
            </div>
          </div>

          {postSignupSchool.members.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-6 text-center space-y-2">
              <Users className="w-8 h-8 text-[#0D2558] mx-auto" />
              <p className="text-sm font-bold text-[#091A3E]">
                You&apos;re the first pioneer from {postSignupSchool.institution}!
              </p>
              <p className="text-xs text-slate-600">
                Invite your classmates to join Blueprint and put your school at #1 on the Campus Leaderboard!
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              <p className="text-xs font-bold text-slate-600 px-1">
                {postSignupSchool.members.length}{' '}
                {postSignupSchool.members.length === 1 ? 'classmate' : 'classmates'} already studying here:
              </p>
              {postSignupSchool.members.map((m) => {
                const added = Boolean(postSignupSchool.addedIds[m.id]);
                return (
                  <div
                    key={m.id}
                    className="rounded-2xl bg-slate-50 border border-slate-200 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar avatarUrl={m.avatar_url} name={m.nickname} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-bold text-[#091A3E] truncate">{m.nickname}</span>
                          <DevBadge role={m.role} />
                        </div>
                        <p className="text-xs text-slate-600 truncate">
                          {m.username ? `@${m.username}` : ''}
                          {m.course ? ` · ${m.course}` : ''}
                          {m.year_or_grade ? ` · ${m.year_or_grade}` : ''}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={added}
                      onClick={async () => {
                        try {
                          await api.sendFriendRequest(m.id);
                          setPostSignupSchool((prev) =>
                            prev ? { ...prev, addedIds: { ...prev.addedIds, [m.id]: true } } : prev
                          );
                        } catch {
                          // ignore
                        }
                      }}
                      className={`btn-bouncy rounded-full px-3.5 py-1.5 text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 ${
                        added
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-[#0D2558] text-white'
                      }`}
                    >
                      {added ? <Check className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                      {added ? 'Added' : 'Add'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => setPostSignupSchool(null)}
            className="btn-pill-ink w-full rounded-full py-3.5 px-6 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            Next →
          </button>
        </div>
      </div>
    );
  }

  if (screen.kind === 'doomscroll') {
    return (
      <DoomscrollFeed
        topics={screen.topics}
        onExit={() => setScreen({ kind: 'tabs' })}
        onPracticeTopic={(t) => {
          setScreen({ kind: 'tabs' });
          void handleStartPractice(t);
        }}
      />
    );
  }

  if (screen.kind === 'feynman') {
    return (
      <FeynmanStage
        topic={screen.topic}
        session={screen.session}
        initialAudioBase64={screen.initialAudioBase64}
        initialAudioMimeType={screen.initialAudioMimeType}
        voiceSettings={voiceSettings}
        onUpdateVoiceSettings={handleUpdateVoiceSettings}
        onSessionUpdated={(updated) => {
          setScreen((prev) => (prev.kind === 'feynman' ? { ...prev, session: updated } : prev));
          setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        }}
        onCompleted={({ session: doneSession, topic: updatedTopic, report, quiz }) => {
          setTopics((prev) => prev.map((t) => (t.id === updatedTopic.id ? updatedTopic : t)));
          setSessions((prev) => prev.map((s) => (s.id === doneSession.id ? doneSession : s)));
          setScreen({
            kind: 'report',
            topic: updatedTopic,
            session: doneSession,
            report,
            quiz,
          });
        }}
        onExit={() => setScreen({ kind: 'tabs' })}
      />
    );
  }

  if (screen.kind === 'report') {
    return (
      <GapReportView
        topic={screen.topic}
        session={screen.session}
        report={screen.report}
        hasQuiz={Boolean(screen.quiz?.questions?.length)}
        onStartQuiz={() => {
          if (screen.quiz) {
            setScreen({
              kind: 'quiz',
              topic: screen.topic,
              session: screen.session,
              quiz: screen.quiz,
            });
          }
        }}
        onPracticeAgain={() => handleStartPractice(screen.topic)}
        onBack={() => setScreen({ kind: 'tabs' })}
      />
    );
  }

  if (screen.kind === 'quiz') {
    return (
      <QuizRunner
        topic={screen.topic}
        session={screen.session}
        quiz={screen.quiz}
        onFinished={({ topic: updatedTopic, session: updatedSession }) => {
          setTopics((prev) => prev.map((t) => (t.id === updatedTopic.id ? updatedTopic : t)));
          setSessions((prev) => prev.map((s) => (s.id === updatedSession.id ? updatedSession : s)));
        }}
        onBackToReport={() => {
          if (screen.session.report) {
            setScreen({
              kind: 'report',
              topic: screen.topic,
              session: screen.session,
              report: screen.session.report,
              quiz: screen.quiz,
            });
          } else {
            setScreen({ kind: 'tabs' });
          }
        }}
        onBackToDeck={() => setScreen({ kind: 'tabs' })}
      />
    );
  }

  if (screen.kind === 'pomodoro') {
    return (
      <FlipPomodoro
        onBack={() => setScreen({ kind: 'tabs' })}
        onXpEarned={(amount) => {
          setUser((prev) => (prev ? { ...prev, xp: (prev.xp || 0) + amount } : prev));
        }}
      />
    );
  }

  if (screen.kind === 'game') {
    const activeBattle = screen.battle;
    return (
      <div className="min-h-screen bg-blueprint-dark relative overflow-x-hidden">
        <BlueprintWorld3D />
        <BlueprintGame
          deck={screen.deck}
          battleLabel={
            activeBattle
              ? activeBattle.mode === '1v1'
                ? '1v1 Duel'
                : 'Group Battle'
              : undefined
          }
          onFinish={(gameStats) => {
            if (activeBattle) {
              void api
                .submitBattleScore(activeBattle.id, gameStats)
                .then((res) => {
                  if (res.user) setUser(res.user);
                })
                .catch(() => {});
            } else {
              const xpGain = Math.max(30, Math.round(gameStats.score / 15));
              void api
                .awardXp(xpGain)
                .then((res) => {
                  if (res.user) setUser(res.user);
                })
                .catch(() => {});
            }
          }}
          onExit={() => {
            setScreen({ kind: 'tabs' });
            setActiveTab(activeBattle ? 'social' : 'play');
          }}
          onImportNew={() => {
            setScreen({ kind: 'tabs' });
            setActiveTab('play');
            openAddNotes(null, true);
          }}
          onReplay={() => {
            if (activeBattle) {
              setScreen({
                kind: 'game',
                deck: activeBattle.deck,
                sourceTopics: [],
                title: activeBattle.title,
                battle: activeBattle,
              });
            } else {
              void handleStartGame(screen.sourceTopics, screen.title);
            }
          }}
        />
      </div>
    );
  }

  const levelInfo = getLevelProgress(user.xp || 0);

  const NavPillDock = ({ className = '' }: { className?: string }) => (
    <nav
      aria-label="Main navigation"
      className={`bg-[#0B1C40]/95 backdrop-blur-xl rounded-full p-1.5 shadow-[0_14px_34px_rgba(4,12,34,0.45)] border border-white/10 flex items-center gap-1 ${className}`}
    >
      <button
        type="button"
        onClick={() => setActiveTab('home')}
        aria-label="Home"
        className={`btn-bouncy rounded-full px-3.5 lg:px-4 py-2 flex items-center gap-2 text-xs font-semibold cursor-pointer ${
          activeTab === 'home'
            ? 'bg-white text-[#0B1C40] shadow-sm'
            : 'text-blue-200/75 hover:text-white'
        }`}
      >
        <Home className="w-4 h-4" />
        <span className="hidden lg:inline">Home</span>
      </button>

      <button
        type="button"
        onClick={() => setActiveTab('play')}
        aria-label="Play"
        className={`btn-bouncy rounded-full px-3 lg:px-4 py-2 flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${
          activeTab === 'play'
            ? 'bg-white text-[#0B1C40] shadow-sm'
            : 'text-blue-200/75 hover:text-white'
        }`}
      >
        <Gamepad2 className="w-4 h-4" />
        <span className="hidden lg:inline">Play</span>
      </button>

      <button
        type="button"
        onClick={() => setActiveTab('social')}
        aria-label="Social"
        className={`btn-bouncy rounded-full px-3 lg:px-4 py-2 flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${
          activeTab === 'social'
            ? 'bg-white text-[#0B1C40] shadow-sm'
            : 'text-blue-200/75 hover:text-white'
        }`}
      >
        <Users className="w-4 h-4" />
        <span className="hidden lg:inline">Social</span>
      </button>

      <button
        type="button"
        onClick={() => {
          if (activeTab === 'subjects') {
            setActiveFolderId(null);
          } else {
            setActiveTab('subjects');
          }
        }}
        aria-label="Subjects"
        className={`btn-bouncy rounded-full px-3.5 lg:px-4 py-2 flex items-center gap-2 text-xs font-semibold cursor-pointer ${
          activeTab === 'subjects'
            ? 'bg-white text-[#0B1C40] shadow-sm'
            : 'text-blue-200/75 hover:text-white'
        }`}
      >
        <Folder className="w-4 h-4" />
        <span className="hidden lg:inline">Subjects</span>
      </button>

      <button
        type="button"
        onClick={() => setActiveTab('history')}
        aria-label="History"
        className={`btn-bouncy rounded-full px-3 lg:px-4 py-2 flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${
          activeTab === 'history'
            ? 'bg-white text-[#0B1C40] shadow-sm'
            : 'text-blue-200/75 hover:text-white'
        }`}
      >
        <Clock className="w-4 h-4" />
        <span className="hidden lg:inline">History</span>
      </button>

      <button
        type="button"
        onClick={() => {
          setProfileNameInput(user.nickname);
          setProfileUsernameInput(user.username || '');
          setProfileBioInput(user.bio || '');
          setProfileBannerInput(user.banner_url || '');
          setProfileError(null);
          setPasswordMsg(null);
          setActiveTab('profile');
        }}
        aria-label="Profile"
        className={`btn-bouncy rounded-full px-3 lg:px-4 py-2 flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${
          activeTab === 'profile'
            ? 'bg-white text-[#0B1C40] shadow-sm'
            : 'text-blue-200/75 hover:text-white'
        }`}
      >
        <UserCircle2 className="w-4 h-4" />
        <span className="hidden lg:inline">Profile</span>
      </button>

      <button
        type="button"
        onClick={() => setActiveTab('settings')}
        aria-label="Settings"
        className={`btn-bouncy rounded-full px-3 lg:px-4 py-2 flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${
          activeTab === 'settings'
            ? 'bg-white text-[#0B1C40] shadow-sm'
            : 'text-blue-200/75 hover:text-white'
        }`}
      >
        <SlidersHorizontal className="w-4 h-4" />
        <span className="hidden lg:inline">Settings</span>
      </button>
    </nav>
  );

  return (
    <div className="min-h-screen bg-blueprint-dark overflow-x-hidden flex flex-col relative">
      {/* Scroll-driven 3D Blueprint Architectural World */}
      <BlueprintWorld3D />
      <ScrollRail />

      {/* Game Loading Overlay */}
      {startingGame && (
        <div className="fixed inset-0 z-50 bg-[#091A3E]/85 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center animate-screen-blur">
          <MascotCompanion mood="thinking" size="lg" badge="Drafting your Blueprint Tower..." />
          <p className="mt-4 text-base font-semibold text-white">
            Turning your notes into an interactive tower...
          </p>
          <p className="mt-1 text-xs text-blue-200/75">
            Building beams, fault checks, and circuit links
          </p>
        </div>
      )}
      {/* Offline Strip */}
      {!isOnline && (
        <div className="bg-amber-400 text-[#091A3E] px-4 py-2 text-xs font-semibold flex items-center justify-center gap-2 relative z-30">
          <WifiOff className="w-3.5 h-3.5" />
          Offline — saved topics ready on this device.
        </div>
      )}

      {/* Responsive Top Bar — full-width across all pages */}
      <header className="w-full max-w-none mx-auto px-5 sm:px-6 lg:px-8 pt-5 pb-4 flex items-center justify-between gap-4 relative z-20">
        <div className="flex items-center gap-2.5">
          <img
            src="/avatars/fey-blue-smile.png"
            alt="The Blueprint"
            className="w-9 h-9 rounded-full object-cover border border-white/25 shadow-sm"
          />
          <span className="text-[16px] font-semibold tracking-tight text-white">The Blueprint</span>
        </div>

        {/* Desktop Centered Pill Nav */}
        <div className="hidden lg:flex">
          <NavPillDock />
        </div>

        <div className="flex items-center gap-2">
          {(user.role === 'dev' || String(user.username || '').toLowerCase() === 'kaixeralvar') && (
            <button
              type="button"
              onClick={() => setShowDevAnnounceModal(true)}
              title="Broadcast global announcement (Dev)"
              className="btn-bouncy rounded-full px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer bg-amber-400 hover:bg-amber-300 text-[#091A3E] shadow-md"
            >
              <Megaphone className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Announce</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowGlobalUserSearch(true)}
            title="Search users globally"
            aria-label="Search users"
            className="btn-pill-glass rounded-full px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer text-blue-100 hover:text-white"
          >
            <Search className="w-3.5 h-3.5 text-sky-300" />
            <span className="hidden md:inline">Find Users</span>
          </button>
          <button
            type="button"
            onClick={() => setScreen({ kind: 'pomodoro' })}
            title="Flip-Clock Pomodoro Timer"
            className="btn-pill-glass rounded-full px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer text-blue-100 hover:text-white"
          >
            <Timer className="w-3.5 h-3.5 text-sky-300" />
            <span className="hidden sm:inline">Focus Clock</span>
          </button>
          {installPrompt && (
            <button
              type="button"
              onClick={handleInstallPwa}
              aria-label="Install app"
              className="w-9 h-9 rounded-full bg-white/12 hover:bg-white/18 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => openAddNotes(activeTab === 'subjects' ? activeFolderId : null)}
            aria-label="Add notes"
            className="btn-pill-paper rounded-full h-9 px-3 sm:px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span className="hidden sm:inline">Add Notes</span>
          </button>
        </div>
      </header>

      {/* Friendly Notice Banner */}
      {bannerError && (
        <div className="w-full max-w-none mx-auto px-5 sm:px-6 lg:px-8 pb-4">
          <div className="rounded-2xl bg-white text-slate-900 p-3.5 flex items-center gap-3 shadow-lg">
            <MascotCompanion mood="sleepy" size="xs" showHalo={false} />
            <p className="flex-1 text-xs font-medium text-slate-700">{bannerError}</p>
            <button
              type="button"
              onClick={() => setBannerError(null)}
              className="text-xs font-semibold text-[#0D2558] hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Content: Full-Page Edge-to-Edge across all pages */}
      <div className="w-full max-w-none mx-auto flex-1 flex flex-col lg:grid lg:grid-cols-12 lg:gap-6 lg:px-6 xl:px-8 lg:pt-3 lg:pb-12 lg:items-start relative z-10">
        {/* LEFT COLUMN (Top Hero on Mobile, Sticky Blueprint Column on Desktop) */}
        <section className="lg:col-span-4 xl:col-span-3 lg:sticky lg:top-6 px-6 lg:px-0 pb-6 lg:pb-0">
          {activeTab === 'home' && (
            <TiltCard maxTilt={5} className="relative overflow-hidden lg:glass-strip lg:rounded-[30px] lg:p-7 animate-screen-blur">
              {/* Hero Greeting & Mastery Metric with BIG Fey beside the text */}
              <div className="relative z-10">
                <div className="flex items-center justify-between gap-3 sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="text-[15px] sm:text-[16px] font-semibold text-blue-100/95 leading-snug">
                        Hey, {user.nickname}! I&apos;m Fey
                      </p>
                      <DevBadge role={user.role} darkSurface />
                    </div>

                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-[44px] sm:text-[52px] font-semibold tracking-[-0.035em] text-white tabular-nums leading-none">
                        {stats.masteryPct}%
                      </span>
                      <span className="text-base sm:text-lg font-medium text-blue-200/65">mastered</span>
                    </div>
                  </div>

                  {/* Big Animated Original Fey right beside the greeting */}
                  <div className="shrink-0 -mr-1">
                    <MascotCompanion mood="idle" size="xl" showHalo={true} />
                  </div>
                </div>

                {/* Sleek Side-by-Side Bouncy Pill Buttons */}
                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => openAddNotes(null)}
                    className="btn-pill-paper rounded-full px-4 py-2.5 text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                    Add Notes
                  </button>
                  <button
                    type="button"
                    disabled={startingTopicId !== null}
                    onClick={() => handleQuickPractice(topics)}
                    className="btn-pill-glass rounded-full px-4 py-2.5 text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Mic className="w-4 h-4" />
                    {startingTopicId ? 'Waking Fey...' : 'Practice'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('play')}
                    className="btn-pill-glass rounded-full px-4 py-2.5 text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer text-sky-200 border-sky-300/30"
                  >
                    <Gamepad2 className="w-4 h-4" />
                    Play
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setStudyToolsModal({ open: true, source: 'pdf', output: 'flashcards' })
                    }
                    className="btn-pill-glass rounded-full px-4 py-2.5 text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer text-amber-200 border-amber-300/30"
                  >
                    <Sparkles className="w-4 h-4" />
                    Study Tools
                  </button>
                  <button
                    type="button"
                    onClick={() => setScreen({ kind: 'pomodoro' })}
                    className="btn-pill-glass rounded-full px-4 py-2.5 text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer text-emerald-200 border-emerald-300/30"
                  >
                    <Timer className="w-4 h-4" />
                    Focus Clock
                  </button>
                  {topics.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setScreen({ kind: 'doomscroll', topics })}
                      className="btn-pill-glass rounded-full px-4 py-2.5 text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer text-rose-200 border-rose-300/30"
                    >
                      <Flame className="w-4 h-4" />
                      Study Reels
                    </button>
                  )}
                </div>
              </div>

              {/* Frosted Summary Bar */}
              <div className="glass-strip lg:bg-white/[0.06] rounded-[22px] px-4 py-3.5 mt-6 flex items-center justify-between gap-3 relative z-10">
                <div>
                  <p className="text-xs font-medium text-blue-100/70">Study today</p>
                  <p className="text-[22px] font-semibold tracking-tight text-white tabular-nums leading-tight mt-0.5">
                    {usage.sessionsToday} {usage.sessionsToday === 1 ? 'session' : 'sessions'}
                  </p>
                  <p className="text-[11px] text-blue-100/65 mt-0.5">
                    {stats.solid} solid · {stats.shaky} shaky · {stats.notStarted} new
                  </p>
                </div>

                <div className="flex items-center -space-x-2 shrink-0">
                  <div
                    title={`Level ${levelInfo.level}`}
                    className="h-9 px-3 rounded-full bg-sky-300/20 border border-sky-200/40 text-sky-100 text-xs font-bold flex items-center justify-center relative z-20"
                  >
                    Lv.{levelInfo.level}
                  </div>
                  <div
                    title="Subjects"
                    className="w-9 h-9 rounded-full bg-[#FDE047] text-[#091A3E] text-xs font-bold flex items-center justify-center border-2 border-[#0D2558] relative z-10"
                  >
                    {folderState.folders.length}
                  </div>
                  <div
                    title="Topics"
                    className="w-9 h-9 rounded-full bg-white text-[#091A3E] text-xs font-bold flex items-center justify-center border-2 border-[#0D2558]"
                  >
                    {topics.length}
                  </div>
                </div>
              </div>
            </TiltCard>
          )}

          {activeTab === 'play' && (
            <TiltCard maxTilt={5} className="lg:glass-strip lg:rounded-[30px] lg:p-7 animate-screen-blur">
              <div className="flex items-center gap-4 mb-4">
                <MascotCompanion mood="dancing" size="lg" showHalo={true} />
                <div>
                  <p className="text-[12px] font-semibold uppercase tracking-widest text-sky-300">
                    Interactive Mode
                  </p>
                  <h1 className="text-3xl lg:text-4xl font-semibold tracking-[-0.03em] text-white leading-tight">
                    Blueprint Tower
                  </h1>
                </div>
              </div>

              <p className="text-sm text-blue-100/80 leading-relaxed">
                Drop in any PDF, lecture photo, or notes and turn them into a playable 3D-blueprint tower. Stack beams, spot cracked claims, and wire circuits with Fey!
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => openAddNotes(null, true)}
                  className="btn-pill-paper rounded-full px-5 py-2.5 text-[14px] font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  Import PDF &amp; Play
                </button>
                {topics.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleStartGame(topics, 'All Blueprint Notes')}
                      className="btn-pill-glass rounded-full px-5 py-2.5 text-[14px] font-semibold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Gamepad2 className="w-4 h-4" />
                      Quick Play
                    </button>
                    <button
                      type="button"
                      onClick={() => setScreen({ kind: 'doomscroll', topics })}
                      className="btn-pill-glass rounded-full px-5 py-2.5 text-[14px] font-semibold inline-flex items-center gap-2 cursor-pointer text-rose-200 border-rose-300/30"
                    >
                      <Flame className="w-4 h-4" />
                      Study Reels
                    </button>
                  </>
                )}
              </div>

              <div className="hidden lg:grid grid-cols-3 gap-2.5 mt-6 pt-5 border-t border-white/10">
                <div className="rounded-2xl bg-white/8 border border-white/10 p-3 text-center">
                  <Layers className="w-4 h-4 text-sky-300 mx-auto mb-1" />
                  <p className="text-[11px] font-semibold text-white">Beam Stack</p>
                </div>
                <div className="rounded-2xl bg-white/8 border border-white/10 p-3 text-center">
                  <ShieldAlert className="w-4 h-4 text-amber-300 mx-auto mb-1" />
                  <p className="text-[11px] font-semibold text-white">Fault Check</p>
                </div>
                <div className="rounded-2xl bg-white/8 border border-white/10 p-3 text-center">
                  <Zap className="w-4 h-4 text-emerald-300 mx-auto mb-1" />
                  <p className="text-[11px] font-semibold text-white">Wire Match</p>
                </div>
              </div>
            </TiltCard>
          )}

          {activeTab === 'social' && (
            <TiltCard maxTilt={5} className="lg:glass-strip lg:rounded-[30px] lg:p-7 animate-screen-blur">
              <div className="flex items-center gap-4 mb-4">
                <MascotCompanion mood="social" size="lg" showHalo={true} />
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold uppercase tracking-widest text-sky-300">
                    Study Together
                  </p>
                  <h1 className="text-3xl lg:text-4xl font-semibold tracking-[-0.03em] text-white leading-tight">
                    Social Hub
                  </h1>
                </div>
              </div>

              <p className="text-sm text-blue-100/80 leading-relaxed">
                Add friends, build Study Circles, share your personal decks in group chat, and challenge your squad to 1v1 duels or Group Battles!
              </p>

              {/* Level & XP Progress Strip */}
              <div className="mt-5 rounded-2xl bg-white/8 border border-white/12 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white inline-flex items-center gap-1.5">
                    <Trophy className="w-3.5 h-3.5 text-amber-300" />
                    Level {levelInfo.level} · {levelInfo.rankTitle}
                  </span>
                  <span className="font-semibold text-sky-200">{levelInfo.xp} XP</span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-300 to-amber-300 transition-all duration-500"
                    style={{ width: `${Math.max(8, levelInfo.progressPct)}%` }}
                  />
                </div>
                <p className="text-[11px] text-blue-200/75">
                  {levelInfo.currentLevelXp}/{levelInfo.nextLevelXp} XP to Level {levelInfo.level + 1} · {user.battles_won || 0} battle wins
                </p>
              </div>
            </TiltCard>
          )}

          {activeTab === 'subjects' && (
            <div className="lg:glass-strip lg:rounded-[30px] lg:p-7">
              {activeFolderId ? (
                <>
                  <button
                    type="button"
                    onClick={() => openFolder(null)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-100/80 hover:text-white transition-colors cursor-pointer mb-3"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    All Subjects
                  </button>

                  <div className="flex items-center gap-2.5">
                    {activeFolder && (
                      <span
                        className={`w-3 h-3 rounded-full shrink-0 ${
                          (FOLDER_COLOR_META[activeFolder.color] || FOLDER_COLOR_META.blue).dot
                        }`}
                      />
                    )}
                    <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-white truncate">
                      {activeFolder ? activeFolder.name : 'Unfiled'}
                    </h1>
                  </div>

                  <div className="mt-2 flex items-baseline gap-2.5">
                    <span className="text-[36px] sm:text-[42px] font-semibold tracking-[-0.03em] text-white tabular-nums leading-none">
                      {activeFolderMetrics.masteryPct}%
                    </span>
                    <span className="text-sm font-medium text-blue-200/65">
                      mastered · {activeFolderMetrics.total}{' '}
                      {activeFolderMetrics.total === 1 ? 'topic' : 'topics'}
                    </span>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={startingTopicId !== null}
                      onClick={() => handleQuickPractice(visibleTopics)}
                      className="btn-pill-paper rounded-full px-5 py-2.5 text-[14px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Mic className="w-4 h-4" />
                      {startingTopicId ? 'Waking Fey...' : 'Practice'}
                    </button>
                    {visibleTopics.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleStartGame(
                            visibleTopics,
                            activeFolder ? activeFolder.name : 'Unfiled'
                          )
                        }
                        className="btn-pill-glass rounded-full px-5 py-2.5 text-[14px] font-semibold inline-flex items-center gap-1.5 cursor-pointer text-sky-200 border-sky-300/30"
                      >
                        <Gamepad2 className="w-4 h-4" />
                        Play Game
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openAddNotes(activeFolderId)}
                      className="btn-pill-glass rounded-full px-5 py-2.5 text-[14px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4 stroke-[2.5]" />
                      Add Notes
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-[13px] font-medium text-blue-100/75">Library</p>
                  <h1 className="mt-1 text-3xl lg:text-4xl font-semibold tracking-[-0.03em] text-white">
                    Subjects
                  </h1>
                  <p className="mt-1.5 text-sm text-blue-100/75">
                    {folderState.folders.length}{' '}
                    {folderState.folders.length === 1 ? 'subject' : 'subjects'} · {topics.length}{' '}
                    {topics.length === 1 ? 'topic' : 'topics'}
                  </p>

                  <div className="mt-5 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={openNewFolderForm}
                      className="btn-pill-paper rounded-full px-5 py-2.5 text-[14px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <FolderPlus className="w-4 h-4" />
                      New Subject
                    </button>
                    <button
                      type="button"
                      onClick={() => openAddNotes(null)}
                      className="btn-pill-glass rounded-full px-5 py-2.5 text-[14px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4 stroke-[2.5]" />
                      Add Notes
                    </button>
                    {(topics.length > 0 || folderState.folders.length > 0) && (
                      <button
                        type="button"
                        onClick={() => setShowDeleteAllModal(true)}
                        className="btn-pill-glass rounded-full px-4 py-2.5 text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer text-rose-200 border-rose-300/30 hover:bg-rose-500/20"
                      >
                        <Trash2 className="w-4 h-4" />
                        Delete All
                      </button>
                    )}
                  </div>

                  {folderState.folders.length > 0 && (
                    <div className="hidden lg:flex flex-wrap gap-1.5 mt-6 pt-5 border-t border-white/10">
                      {folderState.folders.map((f) => {
                        const meta = FOLDER_COLOR_META[f.color] || FOLDER_COLOR_META.blue;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => openFolder(f.id)}
                            className="rounded-full bg-white/10 hover:bg-white/18 text-white px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <span className={`w-2 h-2 rounded-full ${meta.dot}`} />
                            {f.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {activeTab === 'history' && (
            <div className="lg:glass-strip lg:rounded-[30px] lg:p-7">
              <div className="hidden lg:block mb-5">
                <MascotCompanion mood="history" size="lg" />
              </div>
              <p className="text-[13px] font-medium text-blue-100/75">Practice log</p>
              <h1 className="mt-1 text-3xl lg:text-4xl font-semibold tracking-[-0.03em] text-white">
                History
              </h1>
              <p className="mt-2 text-sm text-blue-100/75 hidden lg:block leading-relaxed">
                Revisit your past sessions with Fey, check gap reports, or jump back into unfinished topics.
              </p>
            </div>
          )}

          {activeTab === 'profile' && (
            <TiltCard maxTilt={5} className="lg:glass-strip lg:rounded-[30px] lg:p-7 animate-screen-blur">
              <div className="flex items-center gap-4">
                <UserAvatar avatarUrl={user.avatar_url} name={user.nickname} size="xl" className="border-white/40 shadow-lg" />
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold uppercase tracking-widest text-sky-300">
                    Level {levelInfo.level} · {levelInfo.rankTitle}
                  </p>
                  <h1 className="mt-0.5 text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-white truncate">
                    {user.nickname}
                  </h1>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {user.username && (
                      <p className="inline-flex items-center gap-1 text-xs font-semibold text-sky-200 bg-white/10 border border-white/15 rounded-full px-2.5 py-0.5">
                        <AtSign className="w-3 h-3" />
                        {user.username}
                      </p>
                    )}
                    <DevBadge role={user.role} darkSurface />
                  </div>
                </div>
              </div>

              <p className="mt-4 text-xs text-blue-100/75 leading-relaxed">
                Member since{' '}
                {new Date(user.created_at).toLocaleDateString(undefined, {
                  month: 'long',
                  year: 'numeric',
                })}
                . Your decks, progress, and Fey sessions sync automatically with your account.
              </p>

              <div className="mt-5">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="btn-pill-glass rounded-full px-5 py-2.5 text-xs font-semibold inline-flex items-center gap-2 text-rose-200 border-rose-300/30 hover:bg-rose-500/20 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  Log Out
                </button>
              </div>
            </TiltCard>
          )}

          {activeTab === 'settings' && (
            <div className="lg:glass-strip lg:rounded-[30px] lg:p-7">
              <div className="hidden lg:block mb-5">
                <MascotCompanion mood="settings" size="lg" />
              </div>
              <p className="text-[13px] font-medium text-blue-100/75">Preferences</p>
              <h1 className="mt-1 text-3xl lg:text-4xl font-semibold tracking-[-0.03em] text-white">
                Settings
              </h1>
              <p className="mt-2 text-sm text-blue-100/75 hidden lg:block leading-relaxed">
                Update what Fey calls you, adjust her speaking speed, or save offline mode to your device.
              </p>
            </div>
          )}
        </section>

        {/* RIGHT COLUMN (Full-Page White Sheet across all pages) */}
        <main
          key={activeTab}
          className="lg:col-span-8 xl:col-span-9 sheet-surface sheet-surface-desktop flex-1 w-full px-5 sm:px-7 pt-5 pb-28 lg:pb-8 lg:min-h-[calc(100vh-110px)] animate-screen-blur"
        >
          {activeTab === 'play' && (
            <div className="space-y-6">
              {/* Featured PDF-to-Game Drop Banner */}
              <Reveal variant="pop">
                <TiltCard
                  maxTilt={5}
                  className="rounded-[26px] bg-gradient-to-br from-[#0D2558] via-[#133375] to-[#091A3E] text-white p-5 sm:p-6 shadow-xl border border-sky-400/20"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-400/20 text-sky-200 text-[11px] font-semibold">
                        <Upload className="w-3 h-3" />
                        PDF · Photo · Notes → Instant Game
                      </span>
                      <h2 className="text-xl font-bold text-white">
                        Turn any study file into a Blueprint Tower
                      </h2>
                      <p className="text-xs text-blue-100/80 leading-relaxed max-w-md">
                        Skip boring flashcards. Import a PDF or snap a page of notes and Fey builds a 6-floor architectural challenge in seconds.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openAddNotes(null, true)}
                      className="btn-pill-paper shrink-0 rounded-full px-5 py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      Import &amp; Play
                    </button>
                  </div>
                </TiltCard>
              </Reveal>

              {/* Play by Subject Folder */}
              <Reveal delay={80}>
                <div className="flex items-center justify-between px-1 mb-3">
                  <h2 className="text-[15px] font-semibold text-slate-900">Play Your Subjects</h2>
                  <span className="text-xs font-medium text-slate-400">
                    {folderState.folders.length} subjects
                  </span>
                </div>

                {folderState.folders.length === 0 && topics.length === 0 ? (
                  <div className="rounded-[24px] bg-[#F5F7FB] border border-slate-200/70 p-6 text-center">
                    <p className="text-sm font-semibold text-slate-900">No study decks yet</p>
                    <p className="text-xs text-slate-500 mt-1">
                      Upload a PDF or paste notes above to build your very first Blueprint Tower!
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {folderState.folders.map((folder) => {
                      const fTopics = topics.filter(
                        (t) => folderState.topicFolders[t.id] === folder.id
                      );
                      const meta = FOLDER_COLOR_META[folder.color] || FOLDER_COLOR_META.blue;
                      return (
                        <TiltCard
                          key={folder.id}
                          maxTilt={6}
                          className="rounded-[22px] bg-[#F8FAFC] border border-slate-200/80 p-4 flex items-center justify-between gap-3 hover:border-sky-300 hover:shadow-md transition-shadow"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${meta.dot}`} />
                              <h3 className="text-sm font-semibold text-slate-900 truncate">
                                {folder.name}
                              </h3>
                            </div>
                            <p className="text-xs text-slate-500 mt-1">
                              {fTopics.length} {fTopics.length === 1 ? 'topic' : 'topics'} ready
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={fTopics.length === 0}
                            onClick={() => void handleStartGame(fTopics, folder.name)}
                            className="btn-pill-ink shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                          >
                            <Gamepad2 className="w-3.5 h-3.5" />
                            Play
                          </button>
                        </TiltCard>
                      );
                    })}

                    <button
                    type="button"
                    onClick={() => setScreen({ kind: 'pomodoro' })}
                    className="btn-pill-glass rounded-full px-4 py-2.5 text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer text-emerald-200 border-emerald-300/30"
                  >
                    <Timer className="w-4 h-4" />
                    Focus Clock
                  </button>
                  {topics.length > 0 && (
                      <TiltCard
                        maxTilt={6}
                        className="rounded-[22px] bg-sky-50/70 border border-sky-200/80 p-4 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-[#0D2558] truncate">
                            All Notes Mix
                          </h3>
                          <p className="text-xs text-sky-700/80 mt-1">
                            {topics.length} topics shuffled
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleStartGame(topics, 'All Notes Mix')}
                          className="btn-pill-ink shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Gamepad2 className="w-3.5 h-3.5" />
                          Play
                        </button>
                      </TiltCard>
                    )}
                  </div>
                )}
              </Reveal>

              {/* How Blueprint Tower Works */}
              <Reveal delay={140}>
                <h2 className="text-[15px] font-semibold text-slate-900 px-1 mb-3">
                  3 Architectural Challenges
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-2xl bg-[#F5F7FB] border border-slate-200/70 p-4">
                    <div className="w-9 h-9 rounded-xl bg-sky-100 text-[#0D2558] flex items-center justify-center mb-2.5">
                      <Layers className="w-4 h-4" />
                    </div>
                    <h3 className="text-xs font-bold text-slate-900">Load-Bearing Beam</h3>
                    <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                      Pick the right beam from your notes to lock a new floor onto the tower.
                    </p>
                  </div>
                  <div className="rounded-2xl bg-[#F5F7FB] border border-slate-200/70 p-4">
                    <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center mb-2.5">
                      <ShieldAlert className="w-4 h-4" />
                    </div>
                    <h3 className="text-xs font-bold text-slate-900">Fault Inspector</h3>
                    <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                      Stress-test claims and stamp them SOLID or CRACKED before the floor shakes.
                    </p>
                  </div>
                  <div className="rounded-2xl bg-[#F5F7FB] border border-slate-200/70 p-4">
                    <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center mb-2.5">
                      <Zap className="w-4 h-4" />
                    </div>
                    <h3 className="text-xs font-bold text-slate-900">Circuit Match</h3>
                    <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                      Wire key terms to their matching concepts to power up the tower grid.
                    </p>
                  </div>
                </div>
              </Reveal>
            </div>
          )}

          {activeTab === 'social' && (
            <SocialHub
              user={user}
              materials={materials}
              topics={topics}
              onJoinBattle={(battle) => {
                setScreen({
                  kind: 'game',
                  deck: battle.deck,
                  sourceTopics: [],
                  title: battle.title,
                  battle,
                });
              }}
              onDeckImported={(material, newTopics) => {
                setMaterials((prev) => [material, ...prev]);
                setTopics((prev) => [...newTopics, ...prev]);
              }}
              onOpenProfile={(uid) => setProfileModalUserId(uid)}
              onOpenMessage={(uid) => setDmPartnerId(uid)}
            />
          )}

          {activeTab === 'home' && (
            <div className="space-y-6">
              {/* 0. Social Study Feed & 24-Hour Stories (Instagram/Facebook style) */}
              <Reveal variant="pop">
                <StudyFeed
                  user={user}
                  stories={stories}
                  onStoryCreated={(story) => setStories((prev) => [story, ...prev])}
                  onOpenProfile={(uid) => setProfileModalUserId(uid)}
                />
              </Reveal>

              {/* 1. Quick Study Tools Launcher (Gizmo + Knowunity inspired, zero clutter) */}
              <Reveal variant="pop">
                <section>
                  <div className="flex items-center justify-between px-1 mb-2.5">
                    <h2 className="text-[15px] font-semibold text-slate-900">Study Tools</h2>
                    <button
                      type="button"
                      onClick={() =>
                        setStudyToolsModal({ open: true, source: 'pdf', output: 'flashcards' })
                      }
                      className="text-xs font-semibold text-[#0D2558] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      All tools
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {[
                      {
                        label: 'PDF Summary',
                        sub: 'Knowunity Guide',
                        icon: BookOpen,
                        tint: 'bg-rose-50 text-rose-600 border-rose-200/70',
                        source: 'pdf' as StudyToolSource,
                        output: 'summary' as StudyToolOutput,
                      },
                      {
                        label: 'PDF → Cards',
                        sub: 'Gizmo Active Recall',
                        icon: FileText,
                        tint: 'bg-sky-50 text-sky-700 border-sky-200/70',
                        source: 'pdf' as StudyToolSource,
                        output: 'flashcards' as StudyToolOutput,
                      },
                      {
                        label: 'PowerPoint',
                        sub: '.pptx to Cards/Guide',
                        icon: Presentation,
                        tint: 'bg-amber-50 text-amber-700 border-amber-200/70',
                        source: 'pptx' as StudyToolSource,
                        output: 'flashcards' as StudyToolOutput,
                      },
                      {
                        label: 'Quizlet / Notes',
                        sub: 'Flashcard Maker',
                        icon: Sparkles,
                        tint: 'bg-violet-50 text-violet-700 border-violet-200/70',
                        source: 'quizlet' as StudyToolSource,
                        output: 'flashcards' as StudyToolOutput,
                      },
                    ].map((tool) => {
                      const Icon = tool.icon;
                      return (
                        <button
                          key={tool.label}
                          type="button"
                          onClick={() =>
                            setStudyToolsModal({ open: true, source: tool.source, output: tool.output })
                          }
                          className="btn-bouncy text-left rounded-2xl bg-[#F8FAFC] hover:bg-white border border-slate-200/80 hover:border-sky-300 p-3 flex items-center gap-2.5 cursor-pointer shadow-2xs"
                        >
                          <span
                            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${tool.tint}`}
                          >
                            <Icon className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#091A3E] truncate">{tool.label}</p>
                            <p className="text-[10px] font-medium text-slate-500 truncate">{tool.sub}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              </Reveal>

              {/* 1. Up Next Recommended Card */}
              <section>
                <div className="flex items-center justify-between px-1 mb-2.5">
                  <h2 className="text-[15px] font-semibold text-slate-900">Up Next</h2>
                  <button
                    type="button"
                    onClick={() => setScreen({ kind: 'pomodoro' })}
                    className="btn-pill-glass rounded-full px-4 py-2.5 text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer text-emerald-200 border-emerald-300/30"
                  >
                    <Timer className="w-4 h-4" />
                    Focus Clock
                  </button>
                  {topics.length > 0 && (
                    <button
                      type="button"
                      onClick={() => openFolder(null)}
                      className="text-xs font-semibold text-[#0D2558] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      All topics
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {upNextTopic ? (
                  (() => {
                    const folderId = folderState.topicFolders[upNextTopic.id];
                    const topicFolder = folderId ? folderById.get(folderId) : null;
                    const folderMeta = topicFolder
                      ? FOLDER_COLOR_META[topicFolder.color] || FOLDER_COLOR_META.blue
                      : null;

                    return (
                      <Reveal variant="pop">
                        <TiltCard
                          maxTilt={4}
                          className="rounded-[24px] bg-[#F5F7FB] border border-slate-200/70 p-4 sm:p-5 flex items-center justify-between gap-4"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              {topicFolder && folderMeta ? (
                                <span
                                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${folderMeta.pillBg} ${folderMeta.pillText}`}
                                >
                                  <span className={`w-1.5 h-1.5 rounded-full ${folderMeta.dot}`} />
                                  {topicFolder.name}
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded-full bg-slate-200/70 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                                  Quick pick
                                </span>
                              )}
                              <span className="text-[11px] font-medium text-slate-400">
                                {upNextTopic.status === 'shaky'
                                  ? 'Needs review'
                                  : upNextTopic.status === 'not_started'
                                  ? 'New topic'
                                  : 'Keep sharp'}
                              </span>
                            </div>
                            <h3 className="text-[16px] font-semibold text-slate-900 truncate">
                              {upNextTopic.title}
                            </h3>
                            <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">
                              {upNextTopic.summary}
                            </p>
                          </div>

                          <button
                            type="button"
                            disabled={startingTopicId === upNextTopic.id}
                            onClick={() => handleStartPractice(upNextTopic)}
                            className="shrink-0 btn-pill-ink rounded-full px-4 py-2.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Mic className="w-3.5 h-3.5" />
                            {startingTopicId === upNextTopic.id ? 'Waking...' : 'Teach Fey'}
                          </button>
                        </TiltCard>
                      </Reveal>
                    );
                  })()
                ) : (
                  <div className="rounded-[24px] bg-[#F5F7FB] border border-slate-200/70 p-6 text-center">
                    <p className="text-sm font-semibold text-slate-900">Ready when you are</p>
                    <p className="text-xs text-slate-500 mt-1">
                      Add your notes and Fey will turn them into topics to teach back.
                    </p>
                    <button
                      type="button"
                      onClick={() => openAddNotes(null)}
                      className="mt-4 btn-pill-ink rounded-full px-5 py-2.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add your first notes
                    </button>
                  </div>
                )}
              </section>

              {/* 2. Subjects Grid */}
              <section>
                <div className="flex items-center justify-between px-1 mb-2.5">
                  <h2 className="text-[15px] font-semibold text-slate-900">Subjects</h2>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (showFolderForm && !editingFolderId) {
                          setShowFolderForm(false);
                        } else {
                          openNewFolderForm();
                        }
                      }}
                      className="rounded-full bg-[#F1F4F9] hover:bg-slate-200/80 px-3 py-1.5 text-xs font-semibold text-[#0D2558] inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      New
                    </button>
                    <button
                      type="button"
                      onClick={() => openFolder(null)}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      See all
                    </button>
                  </div>
                </div>

                {showFolderForm && activeTab === 'home' && (
                  <form
                    onSubmit={handleSaveFolderForm}
                    className="mb-3 rounded-[22px] bg-[#F8FAFC] border border-slate-200 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={folderNameInput}
                        onChange={(e) => setFolderNameInput(e.target.value)}
                        placeholder="Subject name (e.g. Chemistry, History)"
                        autoFocus
                        className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#0D2558] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!folderNameInput.trim()}
                        className="btn-pill-ink rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                      >
                        Create
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowFolderForm(false)}
                        aria-label="Cancel"
                        className="w-8 h-8 rounded-full bg-slate-200/70 text-slate-600 flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      {FOLDER_COLOR_OPTIONS.map((c) => {
                        const meta = FOLDER_COLOR_META[c];
                        return (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setFolderColorInput(c)}
                            aria-label={`Color ${meta.label}`}
                            className={`w-5 h-5 rounded-full ${meta.dot} transition-transform cursor-pointer ${
                              folderColorInput === c
                                ? 'ring-2 ring-offset-2 ring-[#0D2558] scale-110'
                                : 'opacity-70 hover:opacity-100'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </form>
                )}

                <div className="grid grid-cols-2 gap-3">
                  {folderState.folders.map((folder) => {
                    const meta = FOLDER_COLOR_META[folder.color] || FOLDER_COLOR_META.blue;
                    const fStats = folderStats.get(folder.id) || {
                      total: 0,
                      solid: 0,
                      shaky: 0,
                      masteryPct: 0,
                    };
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        onClick={() => openFolder(folder.id)}
                        className="rounded-[22px] bg-[#F7F9FC] hover:bg-[#EEF2F8] border border-slate-200/60 p-4 text-left transition-colors cursor-pointer flex flex-col justify-between"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div
                            className={`w-10 h-10 rounded-full flex items-center justify-center ${meta.iconBg}`}
                          >
                            <Folder className="w-5 h-5" />
                          </div>
                          <span className="text-xs font-semibold text-slate-400 tabular-nums">
                            {fStats.masteryPct}%
                          </span>
                        </div>
                        <div className="mt-3">
                          <h3 className="text-[14px] font-semibold text-slate-900 truncate">
                            {folder.name}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {fStats.total} {fStats.total === 1 ? 'topic' : 'topics'}
                          </p>
                          <div className="mt-2.5 h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${meta.bar} transition-all`}
                              style={{ width: `${fStats.masteryPct}%` }}
                            />
                          </div>
                        </div>
                      </button>
                    );
                  })}

                  {/* Quick All Topics card */}
                  <button
                    type="button"
                    onClick={() => openFolder(null)}
                    className="rounded-[22px] bg-[#F7F9FC] hover:bg-[#EEF2F8] border border-slate-200/60 p-4 text-left transition-colors cursor-pointer flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="w-10 h-10 rounded-full bg-[#0D2558]/8 text-[#0D2558] flex items-center justify-center">
                        <BookOpen className="w-5 h-5" />
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </div>
                    <div className="mt-3">
                      <h3 className="text-[14px] font-semibold text-slate-900">All Topics</h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {topics.length} {topics.length === 1 ? 'topic' : 'topics'} total
                      </p>
                      <div className="mt-2.5 h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#0D2558] transition-all"
                          style={{ width: `${stats.masteryPct}%` }}
                        />
                      </div>
                    </div>
                  </button>
                </div>
              </section>

              {/* 3. Recent Activity */}
              <section>
                <div className="flex items-center justify-between px-1 mb-2">
                  <h2 className="text-[15px] font-semibold text-slate-900">Recent Activity</h2>
                  {sessions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('history')}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      History
                    </button>
                  )}
                </div>

                {sessions.length === 0 ? (
                  <p className="px-1 text-xs text-slate-400">
                    Your completed practice sessions and gap reports will show up here.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {sessions.slice(0, 3).map((s) => {
                      const topic = topicMap.get(s.topic_id);
                      const dateStr = new Date(s.created_at).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                      });
                      const isSolid = s.report?.suggested_status === 'solid';
                      return (
                        <div
                          key={s.id}
                          className="px-1 py-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1 flex items-center gap-2.5">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                isSolid
                                  ? 'bg-emerald-500'
                                  : s.report
                                  ? 'bg-amber-400'
                                  : 'bg-sky-500'
                              }`}
                            />
                            <div className="min-w-0">
                              <p className="text-[14px] font-semibold text-slate-900 truncate">
                                {topic?.title || 'Archived Topic'}
                              </p>
                              <p className="text-xs text-slate-500">
                                {dateStr}
                                {s.quiz_score !== null
                                  ? ` · Quiz ${s.quiz_score}/${s.quiz?.questions.length || 5}`
                                  : ''}
                              </p>
                            </div>
                          </div>

                          {topic && s.report ? (
                            <button
                              type="button"
                              onClick={() =>
                                setScreen({
                                  kind: 'report',
                                  topic,
                                  session: s,
                                  report: s.report!,
                                  quiz: s.quiz,
                                })
                              }
                              className="rounded-full bg-[#F1F4F9] hover:bg-slate-200/80 px-3 py-1.5 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                            >
                              Report
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          ) : topic ? (
                            <button
                              type="button"
                              onClick={() => setScreen({ kind: 'feynman', topic, session: s })}
                              className="btn-pill-ink rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer"
                            >
                              Resume
                            </button>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {activeTab === 'subjects' && (
            <div className="space-y-5">
              {/* Inline Create / Rename Folder Form */}
              {showFolderForm && (
                <form
                  onSubmit={handleSaveFolderForm}
                  className="rounded-[22px] bg-[#F8FAFC] border border-slate-200 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">
                      {editingFolderId ? 'Rename Subject' : 'New Subject Folder'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowFolderForm(false);
                        setEditingFolderId(null);
                      }}
                      className="text-xs text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={folderNameInput}
                      onChange={(e) => setFolderNameInput(e.target.value)}
                      placeholder="e.g. Organic Chemistry, Economics"
                      autoFocus
                      className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#0D2558] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!folderNameInput.trim()}
                      className="btn-pill-ink rounded-full px-4 py-2.5 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      {editingFolderId ? 'Save' : 'Create'}
                    </button>
                  </div>
                  <div className="flex items-center gap-2.5">
                    {FOLDER_COLOR_OPTIONS.map((c) => {
                      const meta = FOLDER_COLOR_META[c];
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setFolderColorInput(c)}
                          aria-label={`Color ${meta.label}`}
                          className={`w-5 h-5 rounded-full ${meta.dot} transition-transform cursor-pointer ${
                            folderColorInput === c
                              ? 'ring-2 ring-offset-2 ring-[#0D2558] scale-110'
                              : 'opacity-70 hover:opacity-100'
                          }`}
                        />
                      );
                    })}
                  </div>
                </form>
              )}

              {/* OVERVIEW MODE: Subject Folders + All Topics */}
              {activeFolderId === null ? (
                <>
                  <div>
                    <div className="flex items-center justify-between px-1 mb-2.5">
                      <h2 className="text-[15px] font-semibold text-slate-900">Your Subjects</h2>
                      <button
                        type="button"
                        onClick={openNewFolderForm}
                        className="rounded-full bg-[#F1F4F9] hover:bg-slate-200/80 px-3 py-1.5 text-xs font-semibold text-[#0D2558] inline-flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        New Subject
                      </button>
                    </div>

                    {folderState.folders.length === 0 && uncategorizedTopics.length === 0 ? (
                      <div className="rounded-[22px] bg-[#F7F9FC] p-5 text-center">
                        <p className="text-sm font-medium text-slate-600">
                          Create a subject folder to keep different classes organized.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {folderState.folders.map((folder) => {
                          const meta = FOLDER_COLOR_META[folder.color] || FOLDER_COLOR_META.blue;
                          const fStats = folderStats.get(folder.id) || {
                            total: 0,
                            solid: 0,
                            shaky: 0,
                            masteryPct: 0,
                          };
                          return (
                            <div
                              key={folder.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => openFolder(folder.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  openFolder(folder.id);
                                }
                              }}
                              className="rounded-[22px] bg-[#F7F9FC] hover:bg-[#EEF2F8] border border-slate-200/60 p-4 transition-colors cursor-pointer"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div
                                  className={`w-10 h-10 rounded-full flex items-center justify-center ${meta.iconBg}`}
                                >
                                  <Folder className="w-5 h-5" />
                                </div>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    aria-label={`Rename ${folder.name}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openRenameFolderForm(folder);
                                    }}
                                    className="w-7 h-7 rounded-full hover:bg-white text-slate-400 hover:text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Delete ${folder.name}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteFolder(folder);
                                    }}
                                    className="w-7 h-7 rounded-full hover:bg-rose-50 text-slate-400 hover:text-rose-600 flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              <div className="mt-3">
                                <div className="flex items-baseline justify-between gap-2">
                                  <h3 className="text-[15px] font-semibold text-slate-900 truncate">
                                    {folder.name}
                                  </h3>
                                  <span className="text-xs font-semibold text-slate-500 tabular-nums shrink-0">
                                    {fStats.masteryPct}%
                                  </span>
                                </div>
                                <p className="text-xs text-slate-500 mt-0.5">
                                  {fStats.total} {fStats.total === 1 ? 'topic' : 'topics'}
                                  {fStats.solid > 0 ? ` · ${fStats.solid} solid` : ''}
                                </p>
                                <div className="mt-2.5 h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${meta.bar} transition-all`}
                                    style={{ width: `${fStats.masteryPct}%` }}
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}

                        {uncategorizedTopics.length > 0 && (
                          <button
                            type="button"
                            onClick={() => openFolder('uncategorized')}
                            className="rounded-[22px] bg-[#F7F9FC] hover:bg-[#EEF2F8] border border-slate-200/60 p-4 text-left transition-colors cursor-pointer flex flex-col justify-between"
                          >
                            <div className="flex items-center justify-between">
                              <div className="w-10 h-10 rounded-full bg-slate-200/80 text-slate-600 flex items-center justify-center">
                                <Folder className="w-5 h-5" />
                              </div>
                              <ChevronRight className="w-4 h-4 text-slate-400" />
                            </div>
                            <div className="mt-3">
                              <h3 className="text-[15px] font-semibold text-slate-900">Unfiled</h3>
                              <p className="text-xs text-slate-500 mt-0.5">
                                {uncategorizedTopics.length}{' '}
                                {uncategorizedTopics.length === 1 ? 'topic' : 'topics'} without a
                                folder
                              </p>
                            </div>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* All Topics & Deck Filter */}
                  <div className="pt-2 border-t border-slate-100 space-y-3">
                    <div className="flex items-center justify-between px-1 pb-1">
                      <button
                        type="button"
                        onClick={() => setShowDeckFilter((v) => !v)}
                        aria-label="Filter decks"
                        className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                          showDeckFilter || selectedMaterialId !== 'all'
                            ? 'bg-[#0D2558] text-white'
                            : 'bg-[#F1F4F9] text-slate-600 hover:bg-slate-200/80'
                        }`}
                      >
                        <ListFilter className="w-4 h-4" />
                      </button>

                      <h2 className="text-[15px] font-semibold text-slate-900 truncate max-w-[60%]">
                        {activeDeckTitle}
                      </h2>

                      <button
                        type="button"
                        onClick={() => {
                          setShowSearch((v) => !v);
                          if (showSearch) setSearchQuery('');
                        }}
                        aria-label="Search topics"
                        className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                          showSearch
                            ? 'bg-[#0D2558] text-white'
                            : 'bg-[#F1F4F9] text-slate-600 hover:bg-slate-200/80'
                        }`}
                      >
                        {showSearch ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
                      </button>
                    </div>

                    {showSearch && (
                      <div className="px-1">
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search topics or key terms..."
                          autoFocus
                          className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0D2558] focus:bg-white focus:outline-none"
                        />
                      </div>
                    )}

                    {(showDeckFilter || selectedMaterialId !== 'all') && materials.length > 0 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto px-1 pb-1">
                        <button
                          type="button"
                          onClick={() => setSelectedMaterialId('all')}
                          className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                            selectedMaterialId === 'all'
                              ? 'bg-[#0D2558] text-white'
                              : 'bg-[#F1F4F9] text-slate-600 hover:bg-slate-200/80'
                          }`}
                        >
                          All ({topics.length})
                        </button>

                        {materials.map((m) => {
                          const count = topics.filter((t) => t.material_id === m.id).length;
                          const active = selectedMaterialId === m.id;
                          return (
                            <div
                              key={m.id}
                              className={`shrink-0 inline-flex items-center rounded-full transition-colors ${
                                active ? 'bg-[#0D2558] text-white' : 'bg-[#F1F4F9] text-slate-700'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => setSelectedMaterialId(m.id)}
                                className="pl-3.5 pr-2 py-1.5 text-xs font-semibold cursor-pointer"
                              >
                                {m.title} ({count})
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteMaterial(m)}
                                aria-label={`Delete ${m.title}`}
                                className={`pr-2.5 pl-0.5 py-1.5 opacity-60 hover:opacity-100 cursor-pointer ${
                                  active
                                    ? 'text-blue-100 hover:text-white'
                                    : 'text-slate-400 hover:text-rose-600'
                                }`}
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {visibleTopics.length === 0 ? (
                      <div className="py-12 text-center flex flex-col items-center">
                        <div className="w-16 h-16 rounded-full bg-[#F1F4F9] flex items-center justify-center mb-3">
                          <BookOpen className="w-7 h-7 text-[#0D2558]" />
                        </div>
                        <h3 className="text-base font-semibold text-slate-900">
                          {searchQuery ? 'No matching topics' : 'No study notes yet'}
                        </h3>
                        <p className="mt-1 text-sm text-slate-500 max-w-xs">
                          {searchQuery
                            ? 'Try a different keyword.'
                            : 'Add your notes and Fey will turn them into topics to practice.'}
                        </p>
                        {!searchQuery && (
                          <button
                            type="button"
                            onClick={() => openAddNotes(null)}
                            className="mt-5 btn-pill-ink rounded-full px-5 py-2.5 text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                            Add Notes
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {visibleTopics.map((topic) => (
                          <TopicCard
                            key={topic.id}
                            topic={topic}
                            latestSession={latestSessionByTopic.get(topic.id)}
                            folders={folderState.folders}
                            currentFolderId={folderState.topicFolders[topic.id] || null}
                            showFolderBadge={true}
                            onMoveToFolder={handleMoveTopicToFolder}
                            onDelete={handleDeleteTopic}
                            starting={startingTopicId === topic.id}
                            onPractice={handleStartPractice}
                            onViewLastReport={(session, t) => {
                              if (session.report) {
                                setScreen({
                                  kind: 'report',
                                  topic: t,
                                  session,
                                  report: session.report,
                                  quiz: session.quiz,
                                });
                              }
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                /* INSIDE SPECIFIC FOLDER MODE */
                <div className="space-y-3">
                  <div className="flex items-center justify-between px-1 pb-1">
                    <button
                      type="button"
                      onClick={() => openFolder(null)}
                      aria-label="Back to subjects"
                      className="w-9 h-9 rounded-full bg-[#F1F4F9] text-slate-700 hover:bg-slate-200/80 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>

                    <div className="flex items-center gap-2 min-w-0">
                      <h2 className="text-[15px] font-semibold text-slate-900 truncate">
                        {activeFolder ? activeFolder.name : 'Unfiled'}
                      </h2>
                      {activeFolder && (
                        <button
                          type="button"
                          aria-label={`Rename ${activeFolder.name}`}
                          onClick={() => openRenameFolderForm(activeFolder)}
                          className="w-6 h-6 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setShowSearch((v) => !v);
                        if (showSearch) setSearchQuery('');
                      }}
                      aria-label="Search folder topics"
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                        showSearch
                          ? 'bg-[#0D2558] text-white'
                          : 'bg-[#F1F4F9] text-slate-600 hover:bg-slate-200/80'
                      }`}
                    >
                      {showSearch ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
                    </button>
                  </div>

                  {showSearch && (
                    <div className="px-1">
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={`Search inside ${activeFolder ? activeFolder.name : 'Unfiled'}...`}
                        autoFocus
                        className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0D2558] focus:bg-white focus:outline-none"
                      />
                    </div>
                  )}

                  {visibleTopics.length === 0 ? (
                    <div className="py-14 text-center flex flex-col items-center">
                      <div className="w-16 h-16 rounded-full bg-[#F1F4F9] flex items-center justify-center mb-3">
                        <Folder className="w-7 h-7 text-[#0D2558]" />
                      </div>
                      <h3 className="text-base font-semibold text-slate-900">
                        {searchQuery
                          ? 'No matching topics'
                          : `No topics in ${activeFolder ? activeFolder.name : 'Unfiled'} yet`}
                      </h3>
                      <p className="mt-1 text-sm text-slate-500 max-w-xs">
                        {searchQuery
                          ? 'Try a different keyword.'
                          : 'Add new notes right here, or move any existing topic into this folder.'}
                      </p>
                      {!searchQuery && activeFolder && (
                        <button
                          type="button"
                          onClick={() => openAddNotes(activeFolder.id)}
                          className="mt-5 btn-pill-ink rounded-full px-5 py-2.5 text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          Add Notes to {activeFolder.name}
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {visibleTopics.map((topic) => (
                        <TopicCard
                          key={topic.id}
                          topic={topic}
                          latestSession={latestSessionByTopic.get(topic.id)}
                          folders={folderState.folders}
                          currentFolderId={folderState.topicFolders[topic.id] || null}
                          showFolderBadge={false}
                          onMoveToFolder={handleMoveTopicToFolder}
                          onDelete={handleDeleteTopic}
                          starting={startingTopicId === topic.id}
                          onPractice={handleStartPractice}
                          onViewLastReport={(session, t) => {
                            if (session.report) {
                              setScreen({
                                kind: 'report',
                                topic: t,
                                session,
                                report: session.report,
                                quiz: session.quiz,
                              });
                            }
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'history' && (
            <div className="space-y-3">
              <div className="px-1 pb-1 flex items-center justify-between">
                <h2 className="text-[15px] font-semibold text-slate-900">Past Sessions</h2>
                <span className="text-xs font-medium text-slate-400">{sessions.length} total</span>
              </div>

              {sessions.length === 0 ? (
                <div className="py-14 text-center flex flex-col items-center">
                  <div className="w-16 h-16 rounded-full bg-[#F1F4F9] flex items-center justify-center mb-3">
                    <Clock className="w-7 h-7 text-[#0D2558]" />
                  </div>
                  <h3 className="text-base font-semibold text-slate-900">No practice sessions yet</h3>
                  <p className="mt-1 text-sm text-slate-500 max-w-xs">
                    Pick any topic on your desk and tap the mic to teach Fey.
                  </p>
                  <button
                    type="button"
                    onClick={() => openFolder(null)}
                    className="mt-5 btn-pill-ink rounded-full px-5 py-2.5 text-sm font-semibold cursor-pointer"
                  >
                    Go to Subjects
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {sessions.map((s) => {
                    const topic = topicMap.get(s.topic_id);
                    const dateStr = new Date(s.created_at).toLocaleString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    });
                    const turns = (s.transcript || []).filter((m) => m.role === 'user').length;
                    const isSolid = s.report?.suggested_status === 'solid';

                    return (
                      <div key={s.id} className="px-2 py-3.5 flex items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                isSolid
                                  ? 'bg-emerald-500'
                                  : s.report
                                  ? 'bg-amber-400'
                                  : 'bg-sky-500'
                              }`}
                            />
                            <h3 className="text-[15px] font-semibold text-slate-900 truncate">
                              {topic?.title || 'Archived Topic'}
                            </h3>
                          </div>
                          <p className="mt-0.5 pl-4 text-xs text-slate-500">
                            {dateStr} · {turns} {turns === 1 ? 'reply' : 'replies'}
                            {s.quiz_score !== null
                              ? ` · Quiz ${s.quiz_score}/${s.quiz?.questions.length || 5}`
                              : ''}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {topic && s.report && (
                            <button
                              type="button"
                              onClick={() =>
                                setScreen({
                                  kind: 'report',
                                  topic,
                                  session: s,
                                  report: s.report!,
                                  quiz: s.quiz,
                                })
                              }
                              className="rounded-full bg-[#F1F4F9] hover:bg-slate-200/80 px-3.5 py-1.5 text-xs font-semibold text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                            >
                              Report
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {topic && !s.report && (
                            <button
                              type="button"
                              onClick={() => setScreen({ kind: 'feynman', topic, session: s })}
                              className="btn-pill-ink rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                            >
                              Resume
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteSession(s.id)}
                            aria-label="Delete session"
                            className="w-8 h-8 rounded-full hover:bg-rose-50 text-slate-400 hover:text-rose-600 flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'profile' && (
            <div className="space-y-6">
              {/* Account Header Card with Live Profile Banner & Bio */}
              <Reveal variant="pop">
                <div className="rounded-[26px] bg-white border border-slate-200/80 overflow-hidden shadow-xs">
                  <div
                    className={`relative h-28 sm:h-36 bg-gradient-to-r ${getBannerGradientCss(
                      user.banner_url
                    )}`}
                  >
                    {user.banner_url && user.banner_url.startsWith('data:image/') ? (
                      <img
                        src={user.banner_url}
                        alt="Your profile banner"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div
                        className="pointer-events-none absolute inset-0 opacity-20"
                        style={{
                          backgroundImage:
                            'linear-gradient(to right, rgba(255,255,255,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.28) 1px, transparent 1px)',
                          backgroundSize: '20px 20px',
                        }}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setProfileNameInput(user.nickname);
                        setProfileUsernameInput(user.username || '');
                        setProfileBioInput(user.bio || '');
                        setProfileBannerInput(user.banner_url || '');
                        setProfileSubTab('account');
                      }}
                      className="btn-bouncy absolute top-3 right-3 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-xs text-white px-3 py-1.5 text-[11px] font-bold cursor-pointer"
                    >
                      Edit Banner &amp; Bio
                    </button>
                  </div>

                  <div className="px-5 pb-5">
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 -mt-9 relative z-10">
                      <div className="flex items-end gap-3.5 min-w-0">
                        <div className="rounded-full p-1 bg-white shadow-md shrink-0">
                          <UserAvatar
                            avatarUrl={user.avatar_url}
                            name={user.nickname}
                            size="lg"
                            isOnline={true}
                          />
                        </div>
                        <div className="min-w-0 pb-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h2 className="text-base font-black text-slate-900 truncate">
                              {user.nickname}
                            </h2>
                            <DevBadge role={user.role} />
                          </div>
                          <p className="text-xs font-medium text-slate-600 truncate">
                            {user.username ? `@${user.username} · ` : ''}Lv.{levelInfo.level} ·{' '}
                            {levelInfo.xp} XP
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="btn-bouncy rounded-full bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-300 px-4 py-2 text-xs font-semibold text-rose-600 inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-end"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Log Out
                      </button>
                    </div>

                    {user.bio && (
                      <p className="mt-3 text-xs sm:text-[13px] text-slate-700 leading-relaxed whitespace-pre-wrap break-words bg-[#F8FBFF] border border-slate-100 rounded-2xl px-3.5 py-2.5">
                        {user.bio}
                      </p>
                    )}
                  </div>
                </div>
              </Reveal>

              {/* Clean Profile Sub-Tabs (Appearance | Bio & Account | Password) */}
              <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-100 border border-slate-200">
                {(
                  [
                    { id: 'avatar', label: 'Picture & Skins' },
                    { id: 'account', label: 'Bio, Banner & Handle' },
                    { id: 'password', label: 'Password' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setProfileSubTab(t.id);
                      setProfileError(null);
                      setPasswordMsg(null);
                    }}
                    className={`btn-bouncy rounded-xl py-2 px-2 text-xs font-bold cursor-pointer ${
                      profileSubTab === t.id
                        ? 'bg-[#0D2558] text-white shadow-sm'
                        : 'text-slate-700 hover:bg-white hover:text-[#091A3E]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {profileSubTab === 'avatar' && (
                <Reveal>
                  <div className="space-y-4">
                    <StoriesStrip
                      user={user}
                      stories={stories}
                      onlyMine={true}
                      title="Your Active Stories"
                      onStoryCreated={(story) => setStories((prev) => [story, ...prev])}
                      onOpenProfile={(uid) => setProfileModalUserId(uid)}
                    />
                    <AvatarPickerSection
                    currentAvatarUrl={user.avatar_url}
                    saving={savingAvatar}
                    onSelectAvatar={async (avatarUrl) => {
                      setSavingAvatar(true);
                      try {
                        const res = await api.updateAvatar(user.id, avatarUrl);
                        setUser(res.user);
                      } catch (err) {
                        setBannerError(
                          err instanceof ApiError
                            ? err.message
                            : 'Could not update profile picture right now.'
                        );
                      } finally {
                        setSavingAvatar(false);
                      }
                    }}
                  />
                  </div>
                </Reveal>
              )}

              {profileSubTab === 'account' && (
                <Reveal>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setProfileError(null);
                      const cleanName = profileNameInput.trim();
                      const cleanUser = profileUsernameInput.trim().replace(/^@+/, '').toLowerCase();
                      if (!cleanName) {
                        setProfileError('Display name cannot be empty.');
                        return;
                      }
                      setSavingProfileName(true);
                      try {
                        const res = await api.updateProfile({
                          nickname: cleanName,
                          username: cleanUser || undefined,
                          bio: profileBioInput.trim(),
                          bannerUrl: profileBannerInput,
                        });
                        setUser(res.user);
                        if (res.token) setAuthToken(res.token);
                        setProfileUsernameInput(res.user.username || '');
                        setProfileSavedToast(true);
                        window.setTimeout(() => setProfileSavedToast(false), 2200);
                      } catch (err) {
                        setProfileError(
                          err instanceof ApiError
                            ? err.message
                            : 'Could not update profile right now.'
                        );
                      } finally {
                        setSavingProfileName(false);
                      }
                    }}
                    className="space-y-4 rounded-2xl bg-[#F8FAFC] border border-slate-200 p-4"
                  >
                    <div>
                      <label className="block text-xs font-bold text-[#091A3E] mb-1.5">
                        Display Name
                      </label>
                      <input
                        type="text"
                        value={profileNameInput}
                        onChange={(e) => setProfileNameInput(e.target.value)}
                        maxLength={32}
                        placeholder="What should Fey call you?"
                        className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-900 focus:border-[#0D2558] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#091A3E] mb-1.5">
                        Username Handle (must be unique)
                      </label>
                      <div className="relative">
                        <AtSign className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={profileUsernameInput}
                          onChange={(e) => setProfileUsernameInput(e.target.value)}
                          maxLength={24}
                          placeholder="your_handle"
                          className="w-full rounded-2xl border border-slate-200 bg-white pl-10 pr-4 py-2.5 text-sm font-medium text-slate-900 focus:border-[#0D2558] focus:outline-none"
                        />
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        3–24 characters, letters, numbers, or underscores only.
                      </p>
                    </div>

                    {/* Bio Input */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-bold text-[#091A3E]">Bio</label>
                        <span className="text-[10px] font-semibold text-slate-400">
                          {profileBioInput.length}/240
                        </span>
                      </div>
                      <textarea
                        value={profileBioInput}
                        onChange={(e) => setProfileBioInput(e.target.value)}
                        maxLength={240}
                        rows={3}
                        placeholder="Tell everyone about your major, study goals, or favorite coffee spot..."
                        className="w-full resize-none rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-900 focus:border-[#0D2558] focus:outline-none"
                      />
                    </div>

                    {/* Profile Banner Picker (Photo Upload OR Preset Gradients) */}
                    <div className="space-y-2.5">
                      <label className="block text-xs font-bold text-[#091A3E]">Profile Banner</label>
                      <div
                        className={`relative h-24 rounded-2xl overflow-hidden border border-slate-200 bg-gradient-to-r ${getBannerGradientCss(
                          profileBannerInput
                        )}`}
                      >
                        {profileBannerInput.startsWith('data:image/') && (
                          <img
                            src={profileBannerInput}
                            alt="Banner preview"
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="btn-bouncy rounded-full bg-white hover:bg-blue-50 border border-slate-200 hover:border-[#0066CC] px-3.5 py-1.5 text-xs font-bold text-[#0D2558] inline-flex items-center gap-1.5 cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          Upload Banner Photo
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file) return;
                              try {
                                const compressed = await compressImageToDataUrl(file, 1200, 0.82);
                                setProfileBannerInput(compressed);
                                setProfileError(null);
                              } catch (err) {
                                setProfileError(
                                  err instanceof Error ? err.message : 'Could not load banner image.'
                                );
                              }
                            }}
                          />
                        </label>
                        {BANNER_PRESETS.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => setProfileBannerInput(b.id)}
                            title={b.label}
                            className={`btn-bouncy w-7 h-7 rounded-full bg-gradient-to-br ${b.css} cursor-pointer ${
                              profileBannerInput === b.id ||
                              (!profileBannerInput && b.id === 'gradient:blueprint')
                                ? 'ring-2 ring-offset-2 ring-[#0066CC]'
                                : ''
                            }`}
                          />
                        ))}
                      </div>
                    </div>

                    {profileError && (
                      <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                        {profileError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={savingProfileName}
                      className="btn-pill-ink rounded-full px-5 py-2.5 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      {profileSavedToast ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Profile Saved!
                        </>
                      ) : savingProfileName ? (
                        'Saving...'
                      ) : (
                        'Save Name & Handle'
                      )}
                    </button>
                  </form>
                </Reveal>
              )}

              {profileSubTab === 'password' && (
                <Reveal>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setPasswordMsg(null);
                      if (newPwdInput.length < 6) {
                        setPasswordMsg({ type: 'err', text: 'New password must be at least 6 characters.' });
                        return;
                      }
                      if (newPwdInput !== confirmPwdInput) {
                        setPasswordMsg({ type: 'err', text: 'New passwords do not match.' });
                        return;
                      }
                      setSavingPassword(true);
                      try {
                        await api.changePassword(currentPwdInput, newPwdInput);
                        setCurrentPwdInput('');
                        setNewPwdInput('');
                        setConfirmPwdInput('');
                        setPasswordMsg({ type: 'ok', text: 'Password updated cleanly!' });
                      } catch (err) {
                        setPasswordMsg({
                          type: 'err',
                          text: err instanceof ApiError ? err.message : 'Could not update password.',
                        });
                      } finally {
                        setSavingPassword(false);
                      }
                    }}
                    className="space-y-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200 p-4"
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-[#091A3E]">
                      <Lock className="w-3.5 h-3.5 text-[#0D2558]" />
                      Change Password
                    </div>
                    <input
                      type="password"
                      value={currentPwdInput}
                      onChange={(e) => setCurrentPwdInput(e.target.value)}
                      placeholder="Current password"
                      required
                      className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-900 focus:border-[#0D2558] focus:outline-none"
                    />
                    <input
                      type="password"
                      value={newPwdInput}
                      onChange={(e) => setNewPwdInput(e.target.value)}
                      placeholder="New password (min 6 characters)"
                      minLength={6}
                      required
                      className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-900 focus:border-[#0D2558] focus:outline-none"
                    />
                    <input
                      type="password"
                      value={confirmPwdInput}
                      onChange={(e) => setConfirmPwdInput(e.target.value)}
                      placeholder="Confirm new password"
                      minLength={6}
                      required
                      className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-900 focus:border-[#0D2558] focus:outline-none"
                    />
                    {passwordMsg && (
                      <p
                        className={`text-xs font-semibold rounded-xl px-3 py-2 border ${
                          passwordMsg.type === 'ok'
                            ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                            : 'text-rose-700 bg-rose-50 border-rose-200'
                        }`}
                      >
                        {passwordMsg.text}
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={savingPassword}
                      className="btn-pill-ink rounded-full px-5 py-2.5 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      {savingPassword ? 'Updating...' : 'Update Password'}
                    </button>
                  </form>
                </Reveal>
              )}

              {/* Study Stats Grid */}
              <Reveal delay={70}>
                <h3 className="text-[14px] font-semibold text-slate-900 px-1 mb-2.5">Your Blueprint Stats</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200/80 p-3.5 text-center">
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">Mastery</p>
                    <p className="text-2xl font-bold text-[#0D2558] mt-1">{stats.masteryPct}%</p>
                  </div>
                  <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200/80 p-3.5 text-center">
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">Subjects</p>
                    <p className="text-2xl font-bold text-slate-900 mt-1">{folderState.folders.length}</p>
                  </div>
                  <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200/80 p-3.5 text-center">
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">Topics</p>
                    <p className="text-2xl font-bold text-slate-900 mt-1">{topics.length}</p>
                  </div>
                  <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200/80 p-3.5 text-center">
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">Sessions</p>
                    <p className="text-2xl font-bold text-emerald-600 mt-1">{sessions.length}</p>
                  </div>
                </div>
              </Reveal>

              {/* Danger Zone: Permanently Delete Account */}
              <Reveal delay={110}>
                <div className="rounded-2xl bg-rose-50/70 border border-rose-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-rose-900 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-rose-600" />
                      Delete Account
                    </h3>
                    <p className="text-xs text-rose-700/85 mt-0.5 leading-relaxed">
                      Permanently delete your Blueprint account, posts, stories, study decks, and progress.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteAccountConfirmText('');
                      setDeleteAccountError(null);
                      setShowDeleteAccountModal(true);
                    }}
                    className="shrink-0 rounded-full px-4 py-2 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Account
                  </button>
                </div>
              </Reveal>
            </div>
          )}

          {activeTab === 'settings' && (
            <SettingsView
              user={user}
              voiceSettings={voiceSettings}
              canInstallPwa={Boolean(installPrompt)}
              onInstallPwa={handleInstallPwa}
              onUpdateVoiceSettings={handleUpdateVoiceSettings}
              onNicknameUpdated={(u) => setUser(u)}
              onLogout={handleLogout}
            />
          )}
        </main>
      </div>

      {/* Mobile Floating Dark Pill Bottom Dock */}
      <div className="lg:hidden fixed bottom-5 inset-x-0 z-40 flex justify-center pointer-events-none px-4">
        <NavPillDock className="pointer-events-auto" />
      </div>

      {/* Global User Profile Pop-up Modal (Tap any user anywhere -> View Profile, Add Friend, Message, Dev Powers) */}
      {profileModalUserId && (
        <UserProfileModal
          targetUserId={profileModalUserId}
          currentUser={user}
          onClose={() => setProfileModalUserId(null)}
          onOpenMessage={(uid) => setDmPartnerId(uid)}
        />
      )}

      {/* Global 1-on-1 Direct Message Modal */}
      {dmPartnerId && (
        <DirectMessageModal
          partnerId={dmPartnerId}
          currentUser={user}
          materials={materials}
          topics={topics}
          onClose={() => setDmPartnerId(null)}
          onOpenProfile={(uid) => setProfileModalUserId(uid)}
          onDeckImported={(material, newTopics) => {
            setMaterials((prev) => [material, ...prev]);
            setTopics((prev) => [...newTopics, ...prev]);
          }}
        />
      )}

      {/* Global 10-Second Dev Announcement Pop-up Listener (Active for ALL logged-in users) */}
      <DevAnnouncementListener active={Boolean(user)} forcedAnnouncement={latestBroadcast} />

      {/* Dev-Only Global Broadcast Composer Modal */}
      {showDevAnnounceModal && (
        <DevAnnounceModal
          onClose={() => setShowDevAnnounceModal(false)}
          onBroadcasted={(ann) => setLatestBroadcast(ann)}
        />
      )}

      {/* Global User Search Modal */}
      {showGlobalUserSearch && (
        <GlobalUserSearchModal
          onClose={() => setShowGlobalUserSearch(false)}
          onSelectUser={(uid) => setProfileModalUserId(uid)}
          onMessageUser={(uid) => setDmPartnerId(uid)}
        />
      )}

      {/* Delete Account Confirmation Modal */}
      {showDeleteAccountModal && (
        <div className="fixed inset-0 z-50 bg-[#091A3E]/85 backdrop-blur-md flex items-center justify-center p-4 animate-screen-blur">
          <div className="w-full max-w-md bg-white text-slate-900 rounded-[28px] p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-[#091A3E]">Delete your account?</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Are you sure you want to permanently delete{' '}
                  <strong>{user.username ? `@${user.username}` : user.nickname}</strong>? All your
                  posts, stories, study decks, friends, and XP will be erased forever. This cannot be
                  undone.
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Type <span className="text-rose-600 font-black">DELETE</span> to confirm:
              </label>
              <input
                type="text"
                value={deleteAccountConfirmText}
                onChange={(e) => setDeleteAccountConfirmText(e.target.value)}
                placeholder="DELETE"
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-900 focus:border-rose-500 focus:bg-white focus:outline-none"
              />
              {deleteAccountError && (
                <p className="text-xs font-semibold text-rose-600">{deleteAccountError}</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setShowDeleteAccountModal(false)}
                className="rounded-full px-4 py-2.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  deletingAccount || deleteAccountConfirmText.trim().toUpperCase() !== 'DELETE'
                }
                onClick={() => void handleConfirmDeleteAccount()}
                className="btn-bouncy rounded-full px-5 py-2.5 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingAccount ? 'Deleting Account...' : 'Permanently Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete All Confirmation Disclaimer Modal */}
      {showDeleteAllModal && (
        <div className="fixed inset-0 z-50 bg-[#091A3E]/80 backdrop-blur-md flex items-center justify-center p-4 animate-screen-blur">
          <div className="w-full max-w-md bg-white text-slate-900 rounded-[28px] p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-[#091A3E]">Delete ALL Subjects &amp; Topics?</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Are you sure you want to permanently delete all <strong>{folderState.folders.length}</strong> subjects and <strong>{topics.length}</strong> topics from your Blueprint library? This action cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingAll}
                onClick={() => setShowDeleteAllModal(false)}
                className="rounded-full px-4 py-2.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingAll}
                onClick={() => void handleConfirmDeleteAll()}
                className="btn-bouncy rounded-full px-5 py-2.5 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingAll ? 'Deleting...' : 'Yes, Delete Everything'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Study Tools Studio Modal (Gizmo + Knowunity inspired) */}
      {studyToolsModal.open && (
        <StudyToolsStudio
          userId={user.id}
          initialSource={studyToolsModal.source}
          initialOutput={studyToolsModal.output}
          initialFile={studyToolsModal.initialFile || null}
          onClose={() => setStudyToolsModal((prev) => ({ ...prev, open: false, initialFile: null }))}
          onSavedToLibrary={(material, newTopics) => {
            setMaterials((prev) => [material, ...prev]);
            setTopics((prev) => [...newTopics, ...prev]);
          }}
        />
      )}

      {/* Add Notes Modal */}
      {showAddModal && (
        <AddMaterialModal
          userId={user.id}
          folders={folderState.folders}
          defaultFolderId={addModalFolderId}
          onCreateFolder={handleCreateFolder}
          onClose={() => {
            setShowAddModal(false);
            setLaunchGameAfterAdd(false);
          }}
          onCreated={(material, newTopics, chosenFolderId) => {
            const shouldPlay = launchGameAfterAdd;
            setLaunchGameAfterAdd(false);
            setMaterials((prev) => [material, ...prev]);
            setTopics((prev) => [...newTopics, ...prev]);
            if (chosenFolderId) {
              updateFolderState((prev) =>
                assignTopicsToFolder(
                  prev,
                  newTopics.map((t) => t.id),
                  chosenFolderId
                )
              );
              setActiveFolderId(chosenFolderId);
              setSelectedMaterialId('all');
            } else {
              setActiveFolderId(null);
              setSelectedMaterialId(material.id);
            }
            if (shouldPlay && newTopics.length > 0) {
              void handleStartGame(newTopics, material.title);
            } else {
              setActiveTab('subjects');
            }
          }}
        />
      )}
    </div>
  );
}
