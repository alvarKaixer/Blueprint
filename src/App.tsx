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
} from 'lucide-react';
import type {
  BlueprintGameDeck,
  FolderColor,
  FolderState,
  GapReport,
  Material,
  QuizData,
  Session,
  SubjectFolder,
  Topic,
  UsageInfo,
  User,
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
import { BlueprintWorld3D } from './components/BlueprintWorld3D';
import { BlueprintGame } from './components/BlueprintGame';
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

type MainTab = 'home' | 'play' | 'subjects' | 'history' | 'settings';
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
  | { kind: 'game'; deck: BlueprintGameDeck; sourceTopics: Topic[]; title: string };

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

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onInstallPrompt);
    };
  }, []);

  const loadWorkspace = useCallback(async (userId: string) => {
    const data = await api.bootstrap(userId);
    setUser(data.user);
    setMaterials(data.materials);
    setTopics(data.topics);
    setSessions(data.sessions);
    setUsage(data.usage);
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
        if (token) {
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
            }
          }
        }

        const storedId = localStorage.getItem(USER_STORAGE_KEY);
        if (storedId) {
          try {
            await loadWorkspace(storedId);
            if (active) setBootLoading(false);
            return;
          } catch (err) {
            if (err instanceof ApiError && err.status === 404) {
              localStorage.removeItem(USER_STORAGE_KEY);
            } else {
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

  const handleSignup = async (username: string, password: string, nickname: string) => {
    setAuthError(null);
    setJoinLoading(true);
    try {
      const { user: created, token } = await api.signup(username, password, nickname);
      setAuthToken(token);
      localStorage.setItem(USER_STORAGE_KEY, created.id);
      await loadWorkspace(created.id);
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
    const confirmed = window.confirm(`Delete "${material.title}" and all its topics?`);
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

  if (screen.kind === 'game') {
    return (
      <div className="min-h-screen bg-blueprint-dark relative overflow-x-hidden">
        <BlueprintWorld3D />
        <BlueprintGame
          deck={screen.deck}
          onExit={() => {
            setScreen({ kind: 'tabs' });
            setActiveTab('play');
          }}
          onImportNew={() => {
            setScreen({ kind: 'tabs' });
            setActiveTab('play');
            openAddNotes(null, true);
          }}
          onReplay={() => {
            void handleStartGame(screen.sourceTopics, screen.title);
          }}
        />
      </div>
    );
  }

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
        className={`btn-bouncy rounded-full px-3.5 lg:px-4 py-2 flex items-center gap-2 text-xs font-semibold cursor-pointer ${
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
        className={`btn-bouncy rounded-full px-3.5 lg:px-4 py-2 flex items-center gap-2 text-xs font-semibold cursor-pointer ${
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
        onClick={() => setActiveTab('settings')}
        aria-label="Settings"
        className={`btn-bouncy rounded-full px-3.5 lg:px-4 py-2 flex items-center gap-2 text-xs font-semibold cursor-pointer ${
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

      {/* Responsive Top Bar */}
      <header className="max-w-6xl w-full mx-auto px-5 sm:px-6 lg:px-8 pt-5 pb-4 flex items-center justify-between gap-4 relative z-20">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-full bg-white/12 flex items-center justify-center overflow-visible">
            <MascotCompanion mood="idle" size="xs" showHalo={false} interactive={true} />
          </div>
          <span className="text-[16px] font-semibold tracking-tight text-white">Blueprint</span>
        </div>

        {/* Desktop Centered Pill Nav */}
        <div className="hidden lg:flex">
          <NavPillDock />
        </div>

        <div className="flex items-center gap-2">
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
        <div className="max-w-6xl w-full mx-auto px-5 sm:px-6 lg:px-8 pb-4">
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

      {/* Main Content: Single-Column Split on Mobile, Two-Column Editorial Split on Desktop */}
      <div className="max-w-6xl w-full mx-auto flex-1 flex flex-col lg:grid lg:grid-cols-12 lg:gap-8 lg:px-8 lg:pt-3 lg:pb-12 lg:items-start relative z-10">
        {/* LEFT COLUMN (Top Hero on Mobile, Sticky Blueprint Column on Desktop) */}
        <section className="lg:col-span-5 lg:sticky lg:top-8 px-6 lg:px-0 pb-6 lg:pb-0">
          {activeTab === 'home' && (
            <TiltCard maxTilt={5} className="relative overflow-hidden lg:glass-strip lg:rounded-[30px] lg:p-7 animate-screen-blur">
              {/* Layered peeking study card edges on right */}
              <div className="absolute right-0 top-2 lg:top-6 flex items-center pointer-events-none select-none">
                <div className="w-4 h-36 rounded-l-2xl bg-[#FDE047] translate-x-1 shadow-lg" />
                <div className="w-4 h-36 rounded-l-2xl bg-[#38BDF8] -ml-1.5 shadow-lg" />
                <div className="w-5 h-36 rounded-l-2xl bg-[#2563EB] -ml-1.5 shadow-lg" />
              </div>

              {/* Hero Greeting & Mastery Metric */}
              <div className="relative z-10 pr-12">
                <p className="text-[14px] font-medium text-blue-100/80">
                  Hey, {user.nickname}! I&apos;m Fey
                </p>

                <div className="mt-1.5 flex items-baseline gap-2.5">
                  <span className="text-[44px] sm:text-[50px] font-semibold tracking-[-0.035em] text-white tabular-nums leading-none">
                    {stats.masteryPct}%
                  </span>
                  <span className="text-lg font-medium text-blue-200/60">mastered</span>
                </div>

                {/* Sleek Side-by-Side Bouncy Pill Buttons */}
                <div className="mt-5 flex flex-wrap items-center gap-2.5">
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
                  <div className="w-12 h-12 rounded-full bg-white/15 border border-white/25 flex items-center justify-center relative z-20 overflow-visible">
                    <MascotCompanion mood="idle" size="xs" showHalo={false} />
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
                <MascotCompanion mood="celebrating" size="md" showHalo={true} />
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
                  <button
                    type="button"
                    onClick={() => void handleStartGame(topics, 'All Blueprint Notes')}
                    className="btn-pill-glass rounded-full px-5 py-2.5 text-[14px] font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Gamepad2 className="w-4 h-4" />
                    Quick Play
                  </button>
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
                <MascotCompanion mood="idle" size="md" />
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

          {activeTab === 'settings' && (
            <div className="lg:glass-strip lg:rounded-[30px] lg:p-7">
              <div className="hidden lg:block mb-5">
                <MascotCompanion mood="idle" size="md" />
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

        {/* RIGHT COLUMN (Lifted Crisp White Paper Sheet) */}
        <main
          key={activeTab}
          className="lg:col-span-7 sheet-surface sheet-surface-desktop flex-1 w-full px-5 sm:px-7 pt-5 pb-28 lg:pb-8 lg:min-h-[620px] animate-screen-blur"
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

          {activeTab === 'home' && (
            <div className="space-y-6">
              {/* 1. Up Next Recommended Card */}
              <section>
                <div className="flex items-center justify-between px-1 mb-2.5">
                  <h2 className="text-[15px] font-semibold text-slate-900">Up Next</h2>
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
