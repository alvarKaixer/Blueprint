import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Crown,
  Download,
  FileText,
  Globe,
  GraduationCap,
  MessageCircle,
  Paperclip,
  Plus,
  Search,
  Send,
  Share2,
  Swords,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  ChatAttachment,
  CircleBattleView,
  CircleMessageView,
  CircleSummary,
  DmConversation,
  FriendRequestItem,
  GlobalChatMessage,
  LeaderboardEntry,
  Material,
  PublicProfile,
  ReplyPreview,
  SchoolLeaderboardEntry,
  SharedDeckPayload,
  Topic,
  TypingUser,
  User,
} from '../types';
import { api, ApiError } from '../lib/api';
import {
  compressImageToDataUrl,
  formatFileSize,
  formatLastOnline,
  formatRelativeTime,
  readFileAsDataUrl,
  renderTextWithLinks,
} from '../lib/mediaHelpers';
import {
  ChatComposerBanner,
  ChatMessageActionBar,
  ChatReactionPills,
  ChatReplyQuote,
  TypingIndicator,
} from './ChatMessageActions';
import { CommunityDecksHub } from './CommunityDecksHub';
import { SharedDeckModal } from './SharedDeckModal';
import { DevBadge, UserAvatar } from './UserAvatar';

type SocialSubTab = 'decks' | 'dms' | 'circles' | 'global' | 'friends' | 'leaderboard';

interface SocialHubProps {
  user: User;
  materials: Material[];
  topics: Topic[];
  onJoinBattle: (battle: CircleBattleView) => void;
  onDeckImported: (material: Material, newTopics: Topic[]) => void;
  onOpenProfile?: (userId: string) => void;
  onOpenMessage?: (userId: string) => void;
}

export const SocialHub: React.FC<SocialHubProps> = ({
  user,
  materials,
  topics,
  onJoinBattle,
  onDeckImported,
  onOpenProfile,
  onOpenMessage,
}) => {
  const [subTab, setSubTab] = useState<SocialSubTab>('circles');
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Friends state
  const [friends, setFriends] = useState<FriendRequestItem[]>([]);
  const [incoming, setIncoming] = useState<FriendRequestItem[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequestItem[]>([]);
  const [dmConversations, setDmConversations] = useState<DmConversation[]>([]);
  const [loadingDms, setLoadingDms] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PublicProfile[]>([]);
  const [searching, setSearching] = useState(false);

  // Global Chat state
  const [globalMessages, setGlobalMessages] = useState<GlobalChatMessage[]>([]);
  const [globalInput, setGlobalInput] = useState('');
  const [globalAttachment, setGlobalAttachment] = useState<ChatAttachment | null>(null);
  const [globalReply, setGlobalReply] = useState<ReplyPreview | null>(null);
  const [globalEditing, setGlobalEditing] = useState<{ id: string; content: string } | null>(null);
  const [globalTypers, setGlobalTypers] = useState<TypingUser[]>([]);
  const lastGlobalTypingRef = useRef(0);
  const [showGlobalDeckPicker, setShowGlobalDeckPicker] = useState(false);
  const [sendingGlobal, setSendingGlobal] = useState(false);
  const globalEndRef = useRef<HTMLDivElement | null>(null);
  const globalFileInputRef = useRef<HTMLInputElement | null>(null);

  // Circles state
  const [circles, setCircles] = useState<CircleSummary[]>([]);
  const [activeCircleId, setActiveCircleId] = useState<string | null>(null);
  const [circleMessages, setCircleMessages] = useState<CircleMessageView[]>([]);
  const [circleInput, setCircleInput] = useState('');
  const [circleAttachment, setCircleAttachment] = useState<ChatAttachment | null>(null);
  const [circleReply, setCircleReply] = useState<ReplyPreview | null>(null);
  const [circleEditing, setCircleEditing] = useState<{ id: string; content: string } | null>(null);
  const [circleTypers, setCircleTypers] = useState<TypingUser[]>([]);
  const lastCircleTypingRef = useRef(0);
  const [openSharedDeck, setOpenSharedDeck] = useState<{
    messageId: string;
    deck: SharedDeckPayload;
    sharedBy: PublicProfile;
    studiers?: PublicProfile[];
  } | null>(null);
  const [sendingCircle, setSendingCircle] = useState(false);
  const viewerIsDev =
    String(user.role || '').toLowerCase() === 'dev' ||
    String(user.username || '').toLowerCase() === 'kaixeralvar';
  const circleFileInputRef = useRef<HTMLInputElement | null>(null);
  const [chatLightboxUrl, setChatLightboxUrl] = useState<string | null>(null);
  const [showCreateCircle, setShowCreateCircle] = useState(false);
  const [newCircleName, setNewCircleName] = useState('');
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);
  const [showAddMember, setShowAddMember] = useState(false);
  const [showShareDeck, setShowShareDeck] = useState(false);
  const [showBattleSetup, setShowBattleSetup] = useState(false);
  const [battleMode, setBattleMode] = useState<'1v1' | 'group'>('group');
  const [battleMaterialId, setBattleMaterialId] = useState<string>('');
  const [startingBattle, setStartingBattle] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const circleEndRef = useRef<HTMLDivElement | null>(null);

  // Leaderboard state
  const [lbScope, setLbScope] = useState<'my_school' | 'friends' | 'global' | 'schools'>(
    user.institution ? 'my_school' : 'friends'
  );
  const [mySchoolName, setMySchoolName] = useState<string>(user.institution || '');
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [schoolsLb, setSchoolsLb] = useState<SchoolLeaderboardEntry[]>([]);
  const [expandedSchool, setExpandedSchool] = useState<string | null>(null);
  const [loadingLb, setLoadingLb] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  }, []);

  const friendIdSet = useMemo(
    () => new Set(friends.map((f) => f.otherUser.id)),
    [friends]
  );
  const pendingOutSet = useMemo(
    () => new Set(outgoing.map((f) => f.otherUser.id)),
    [outgoing]
  );
  const activeCircle = useMemo(
    () => circles.find((c) => c.id === activeCircleId) || null,
    [circles, activeCircleId]
  );

  const loadFriends = useCallback(async () => {
    try {
      const data = await api.getFriends();
      setFriends(data.friends || []);
      setIncoming(data.incoming || []);
      setOutgoing(data.outgoing || []);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load friends.');
    }
  }, []);

  const loadCircles = useCallback(async () => {
    try {
      const data = await api.getCircles();
      setCircles(data.circles || []);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load circles.');
    }
  }, []);

  const loadGlobalChat = useCallback(async () => {
    try {
      const data = await api.getGlobalChat();
      setGlobalMessages(data.messages || []);
      setGlobalTypers(data.typers || []);
    } catch {
      // silent poll failure
    }
  }, []);

  const loadCircleMessages = useCallback(async (circleId: string) => {
    try {
      const data = await api.getCircleMessages(circleId);
      setCircleMessages(data.messages || []);
      setCircleTypers(data.typers || []);
    } catch {
      // silent poll failure
    }
  }, []);

  const loadLeaderboard = useCallback(async (scope: 'my_school' | 'friends' | 'global' | 'schools') => {
    setLoadingLb(true);
    try {
      if (scope === 'schools') {
        const data = await api.getSchoolsLeaderboard();
        setSchoolsLb(data.schools || []);
      } else {
        const data = await api.getLeaderboard(scope);
        setLeaderboard(data.entries || []);
        if (scope === 'my_school' && data.institution !== undefined) {
          setMySchoolName(data.institution || user.institution || '');
        }
      }
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load leaderboard.');
    } finally {
      setLoadingLb(false);
    }
  }, [user.institution]);

  // Initial load
  useEffect(() => {
    void loadFriends();
    void loadCircles();
  }, [loadFriends, loadCircles]);

  const loadDms = useCallback(async () => {
    setLoadingDms(true);
    try {
      const data = await api.getDmConversations();
      setDmConversations(data.conversations || []);
    } catch {
      // ignore
    } finally {
      setLoadingDms(false);
    }
  }, []);

  // Sub-tab specific loading & lightweight live polling (every 4s)
  useEffect(() => {
    if (subTab === 'dms') {
      void loadDms();
      const id = window.setInterval(() => void loadDms(), 5000);
      return () => window.clearInterval(id);
    }
    if (subTab === 'global') {
      void loadGlobalChat();
      const id = window.setInterval(() => void loadGlobalChat(), 2200);
      return () => {
        window.clearInterval(id);
        void api.setTyping('global', '', false).catch(() => {});
      };
    }
    if (subTab === 'circles' && activeCircleId) {
      void loadCircleMessages(activeCircleId);
      const id = window.setInterval(() => void loadCircleMessages(activeCircleId), 2200);
      return () => {
        window.clearInterval(id);
        void api.setTyping('circle', activeCircleId, false).catch(() => {});
      };
    }
    if (subTab === 'leaderboard') {
      void loadLeaderboard(lbScope);
    }
    if (subTab === 'friends') {
      void loadFriends();
      void (async () => {
        try {
          const res = await api.searchUsers(searchQuery);
          setSearchResults(res.users || []);
        } catch {
          // ignore
        }
      })();
    }
  }, [subTab, activeCircleId, lbScope, loadDms, loadGlobalChat, loadCircleMessages, loadLeaderboard, loadFriends, searchQuery]);

  const handleSearchUsers = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearching(true);
    try {
      const res = await api.searchUsers(searchQuery);
      setSearchResults(res.users || []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleAddFriend = async (targetUserId: string, label: string) => {
    try {
      await api.sendFriendRequest(targetUserId);
      await loadFriends();
      showToast(`Friend request sent to ${label}!`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send request.');
    }
  };

  const handleRespondRequest = async (friendshipId: string, action: 'accept' | 'decline') => {
    try {
      await api.respondFriendRequest(friendshipId, action);
      await loadFriends();
      showToast(action === 'accept' ? 'Friend added!' : 'Request declined.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update request.');
    }
  };

  const handlePickChatFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'global' | 'circle'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      if (file.type.startsWith('image/')) {
        const dataUrl = await compressImageToDataUrl(file, 1080, 0.82);
        const att: ChatAttachment = {
          kind: 'image',
          name: file.name,
          mimeType: 'image/jpeg',
          size: Math.round((dataUrl.length * 3) / 4),
          dataUrl,
        };
        if (target === 'global') setGlobalAttachment(att);
        else setCircleAttachment(att);
      } else {
        const dataUrl = await readFileAsDataUrl(file, 5 * 1024 * 1024);
        const att: ChatAttachment = {
          kind: 'file',
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          dataUrl,
        };
        if (target === 'global') setGlobalAttachment(att);
        else setCircleAttachment(att);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not attach that file.');
    }
  };

  const handleSendGlobal = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = globalInput.trim();
    if (globalEditing) {
      if (!text || sendingGlobal) return;
      setSendingGlobal(true);
      try {
        const res = await api.editChatMessage('global', globalEditing.id, text);
        setGlobalMessages((prev) =>
          prev.map((m) =>
            m.id === globalEditing.id ? { ...m, content: res.content, editedAt: res.editedAt } : m
          )
        );
        setGlobalEditing(null);
        setGlobalInput('');
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Could not edit message.');
      } finally {
        setSendingGlobal(false);
      }
      return;
    }
    if ((!text && !globalAttachment) || sendingGlobal) return;
    setSendingGlobal(true);
    try {
      const { message } = await api.postGlobalMessage(text, globalAttachment, globalReply);
      setGlobalMessages((prev) => [...prev, message]);
      setGlobalInput('');
      setGlobalAttachment(null);
      setGlobalReply(null);
      void api.setTyping('global', '', false).catch(() => {});
      window.setTimeout(() => globalEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send message.');
    } finally {
      setSendingGlobal(false);
    }
  };

  const handleUnsendGlobal = async (msgId: string) => {
    setGlobalMessages((prev) => prev.filter((m) => m.id !== msgId));
    try {
      await api.unsendChatMessage('global', msgId);
    } catch {
      void loadGlobalChat();
    }
  };

  const handleReactGlobal = async (msgId: string, emoji: string) => {
    try {
      const { reactions } = await api.toggleChatReaction(msgId, emoji);
      setGlobalMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, reactions } : m)));
    } catch {
      // ignore
    }
  };

  const handleShareDeckToGlobal = async (materialId: string) => {
    const mat = materials.find((m) => m.id === materialId);
    if (!mat) return;
    const deckTopics = topics
      .filter((t) => t.material_id === mat.id)
      .map((t) => ({
        title: t.title,
        summary: t.summary,
        key_terms: t.key_terms || [],
        source_excerpt: t.source_excerpt || '',
      }));
    if (!deckTopics.length) {
      setError('That deck has no topics to share.');
      return;
    }
    setSendingGlobal(true);
    try {
      const { message } = await api.postGlobalMessage(`Shared deck: "${mat.title}"`, {
        kind: 'deck',
        name: mat.title,
        deck: { materialId: mat.id, title: mat.title, topics: deckTopics },
      });
      setGlobalMessages((prev) => [...prev, message]);
      setShowGlobalDeckPicker(false);
      showToast('Deck shared to Global Chat!');
      window.setTimeout(() => globalEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not share deck.');
    } finally {
      setSendingGlobal(false);
    }
  };

  const handleCreateCircle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCircleName.trim()) return;
    try {
      const { circle } = await api.createCircle(newCircleName.trim(), selectedFriendIds);
      setCircles((prev) => [circle, ...prev]);
      setNewCircleName('');
      setSelectedFriendIds([]);
      setShowCreateCircle(false);
      setActiveCircleId(circle.id);
      showToast(`Circle "${circle.name}" created!`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create circle.');
    }
  };

  const handleSendCircleMsg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCircleId || sendingCircle) return;
    const text = circleInput.trim();
    if (circleEditing) {
      if (!text) return;
      setSendingCircle(true);
      try {
        const res = await api.editChatMessage('circle', circleEditing.id, text);
        setCircleMessages((prev) =>
          prev.map((m) =>
            m.id === circleEditing.id ? { ...m, content: res.content, editedAt: res.editedAt } : m
          )
        );
        setCircleEditing(null);
        setCircleInput('');
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Could not edit message.');
      } finally {
        setSendingCircle(false);
      }
      return;
    }
    if (!text && !circleAttachment) return;
    setSendingCircle(true);
    try {
      const { message } = await api.postCircleMessage(
        activeCircleId,
        text,
        circleAttachment,
        circleReply
      );
      setCircleMessages((prev) => [...prev, message]);
      setCircleInput('');
      setCircleAttachment(null);
      setCircleReply(null);
      void api.setTyping('circle', activeCircleId, false).catch(() => {});
      window.setTimeout(() => circleEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send message.');
    } finally {
      setSendingCircle(false);
    }
  };

  const handleUnsendCircle = async (msgId: string) => {
    setCircleMessages((prev) => prev.filter((m) => m.id !== msgId));
    try {
      await api.unsendChatMessage('circle', msgId);
    } catch {
      if (activeCircleId) void loadCircleMessages(activeCircleId);
    }
  };

  const handleReactCircle = async (msgId: string, emoji: string) => {
    try {
      const { reactions } = await api.toggleChatReaction(msgId, emoji);
      setCircleMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, reactions } : m)));
    } catch {
      // ignore
    }
  };

  const handleShareDeck = async (materialId: string) => {
    if (!activeCircleId) return;
    try {
      const { message } = await api.shareDeckToCircle(activeCircleId, materialId);
      setCircleMessages((prev) => [...prev, message]);
      setShowShareDeck(false);
      showToast('Deck shared to circle!');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not share deck.');
    }
  };

  const handleImportSharedDeck = async (msgId: string, payload: SharedDeckPayload) => {
    setImportingId(msgId);
    try {
      const { material, topics: newTopics } = await api.importSharedDeck(payload);
      onDeckImported(material, newTopics);
      showToast(`Imported "${material.title}" to your desk!`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not import deck.');
    } finally {
      setImportingId(null);
    }
  };

  const handleStartCircleBattle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCircleId || startingBattle) return;
    const chosenMat = materials.find((m) => m.id === battleMaterialId) || materials[0];
    const deckTopics = chosenMat
      ? topics.filter((t) => t.material_id === chosenMat.id)
      : topics;
    if (!deckTopics.length) {
      setError('Add at least one study deck first before starting a battle!');
      return;
    }

    setStartingBattle(true);
    try {
      const { battle } = await api.startCircleBattle(activeCircleId, {
        title: chosenMat?.title || 'Blueprint Battle',
        mode: battleMode,
        topics: deckTopics.map((t) => ({
          title: t.title,
          summary: t.summary,
          key_terms: t.key_terms || [],
        })),
      });
      setShowBattleSetup(false);
      await loadCircleMessages(activeCircleId);
      showToast('Battle posted to the circle!');
      onJoinBattle(battle);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not start battle.');
    } finally {
      setStartingBattle(false);
    }
  };

  const handleInviteFriendToCircle = async (friendId: string, name: string) => {
    if (!activeCircleId) return;
    try {
      const { circles: updated } = await api.addCircleMember(activeCircleId, friendId);
      setCircles(updated);
      setShowAddMember(false);
      showToast(`Added ${name} to the circle!`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add friend.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-tab Pill Switcher — 3x2 grid on mobile so every label is 100% readable, 6-col row on desktop */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 p-1.5 rounded-2xl bg-slate-100 border border-slate-300/80">
        {(
          [
            { id: 'decks', label: 'Decks', icon: BookOpen },
            { id: 'dms', label: 'DMs', icon: MessageCircle },
            { id: 'circles', label: 'Circles', icon: Users },
            { id: 'global', label: 'Global', icon: Globe },
            { id: 'friends', label: 'Friends', icon: UserPlus, badge: incoming.length },
            { id: 'leaderboard', label: 'Ranks', icon: Trophy },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`btn-bouncy relative rounded-xl py-2 sm:py-2.5 px-1 sm:px-2 text-[10px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 cursor-pointer ${
                active
                  ? 'bg-[#0D2558] text-white shadow-sm'
                  : 'text-slate-800 hover:bg-white hover:text-[#091A3E]'
              }`}
            >
              <Icon className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="whitespace-nowrap leading-none">{tab.label}</span>
              {'badge' in tab && tab.badge > 0 && (
                <span className="absolute top-1 right-1 sm:static w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] sm:text-[10px] font-bold flex items-center justify-center">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Notices */}
      {toast && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 flex items-center gap-2 animate-screen-blur">
          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
          {toast}
        </div>
      )}
      {error && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ==================== COMMUNITY DECKS (PUBLIC & UNIVERSITY LIBRARY) ==================== */}
      {subTab === 'decks' && (
        <CommunityDecksHub
          user={user}
          materials={materials}
          topics={topics}
          onDeckImported={onDeckImported}
          onOpenProfile={onOpenProfile}
        />
      )}

      {/* ==================== 0. DIRECT MESSAGES (1-ON-1 PRIVATE CHATS) ==================== */}
      {subTab === 'dms' && (
        <div className="space-y-4">
          <div className="px-1">
            <h2 className="text-base font-bold text-[#091A3E]">Private Messages</h2>
            <p className="text-xs font-medium text-slate-600">
              Your 1-on-1 DMs—tap any user anywhere in The Blueprint to message them directly!
            </p>
          </div>

          {loadingDms && dmConversations.length === 0 ? (
            <p className="text-xs font-medium text-slate-500 text-center py-8">Loading messages...</p>
          ) : dmConversations.length === 0 ? (
            <div className="rounded-[24px] bg-slate-50 border border-slate-200 p-7 text-center">
              <MessageCircle className="w-8 h-8 text-[#0066CC] mx-auto mb-2" />
              <h3 className="text-sm font-bold text-[#091A3E]">No private messages yet</h3>
              <p className="text-xs font-medium text-slate-600 mt-1 max-w-xs mx-auto leading-relaxed">
                Tap any student&apos;s profile or search users globally to start a private conversation!
              </p>
              {friends.length > 0 && (
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {friends.slice(0, 4).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => onOpenMessage?.(f.otherUser.id)}
                      className="btn-pill-ink rounded-full px-3.5 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Message {f.otherUser.nickname}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {dmConversations.map((c) => (
                <button
                  key={c.partner.id}
                  type="button"
                  onClick={() => onOpenMessage?.(c.partner.id)}
                  className="btn-bouncy w-full text-left rounded-2xl bg-white hover:bg-[#F4F8FF] border border-slate-200 hover:border-sky-300 p-3.5 flex items-center justify-between gap-3 cursor-pointer shadow-2xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar
                      avatarUrl={c.partner.avatar_url}
                      name={c.partner.nickname}
                      size="md"
                      isOnline={c.partner.is_online}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-extrabold text-[#091A3E] truncate">
                          {c.partner.nickname}
                        </span>
                        <DevBadge role={c.partner.role} />
                        <span
                          className={`text-[10px] font-bold ${
                            c.partner.is_online ? 'text-emerald-600' : 'text-slate-400'
                          }`}
                        >
                          · {formatLastOnline(c.partner.is_online, c.partner.last_active_at)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 truncate mt-0.5">
                        {c.lastSenderId === user.id ? 'You: ' : ''}
                        {c.lastMessage}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold text-slate-400 shrink-0">
                    {formatRelativeTime(c.lastAt)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== 1. CIRCLES (GC + DECK SHARING + BATTLES) ==================== */}
      {subTab === 'circles' && !activeCircle && (
        <div className="space-y-4">
          <div className="flex items-center justify-between px-1">
            <div>
              <h2 className="text-base font-bold text-[#091A3E]">Your Study Circles</h2>
              <p className="text-xs font-medium text-slate-600">Group chats for deck sharing, 1v1 duels &amp; group battles.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateCircle((s) => !s)}
              className="btn-pill-ink rounded-full px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Circle
            </button>
          </div>

          {showCreateCircle && (
            <form
              onSubmit={handleCreateCircle}
              className="rounded-2xl bg-[#F5F7FB] border border-slate-200 p-4 space-y-3 animate-screen-blur"
            >
              <input
                type="text"
                value={newCircleName}
                onChange={(e) => setNewCircleName(e.target.value)}
                placeholder="Circle name (e.g. Bio Midterm Squad)"
                maxLength={48}
                required
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-[#0D2558] focus:outline-none"
              />
              {friends.length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold text-slate-500 mb-1.5">Add friends:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {friends.map((f) => {
                      const picked = selectedFriendIds.includes(f.otherUser.id);
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() =>
                            setSelectedFriendIds((prev) =>
                              picked
                                ? prev.filter((id) => id !== f.otherUser.id)
                                : [...prev, f.otherUser.id]
                            )
                          }
                          className={`rounded-full px-3 py-1 text-xs font-semibold border cursor-pointer transition-colors ${
                            picked
                              ? 'bg-[#0D2558] text-white border-[#0D2558]'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-sky-300'
                          }`}
                        >
                          {picked ? '✓ ' : '+ '}
                          {f.otherUser.nickname}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateCircle(false)}
                  className="rounded-full px-3.5 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-pill-ink rounded-full px-4 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  Create Circle
                </button>
              </div>
            </form>
          )}

          {circles.length === 0 ? (
            <div className="rounded-[24px] bg-slate-50 border border-slate-200 p-7 text-center">
              <Users className="w-8 h-8 text-[#0D2558] mx-auto mb-2" />
              <h3 className="text-sm font-bold text-[#091A3E]">No circles yet</h3>
              <p className="text-xs font-medium text-slate-600 mt-1 max-w-xs mx-auto leading-relaxed">
                Create a study circle with your friends to chat, share personal decks, and launch 1v1 or group Blueprint Battles!
              </p>
              <button
                type="button"
                onClick={() => setShowCreateCircle(true)}
                className="mt-4 btn-pill-ink rounded-full px-5 py-2.5 text-xs font-semibold cursor-pointer"
              >
                Create Your First Circle
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {circles.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveCircleId(c.id)}
                  className="btn-bouncy w-full text-left rounded-2xl bg-[#F8FAFC] hover:bg-sky-50/70 border border-slate-200/80 hover:border-sky-300 p-4 flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 truncate">{c.name}</h3>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      {c.members.length} {c.members.length === 1 ? 'member' : 'members'} ·{' '}
                      {c.members.map((m) => m.nickname).slice(0, 3).join(', ')}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-[#0D2558] text-white px-3 py-1.5 text-[11px] font-semibold">
                    Open GC
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ACTIVE CIRCLE GROUP CHAT VIEW */}
      {subTab === 'circles' && activeCircle && (
        <div className="flex flex-col space-y-3">
          {/* Circle Chat Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setActiveCircleId(null);
                  setShowAddMember(false);
                  setShowShareDeck(false);
                  setShowBattleSetup(false);
                }}
                className="w-8 h-8 rounded-full bg-[#F1F4F9] hover:bg-slate-200 flex items-center justify-center text-slate-700 cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 truncate">{activeCircle.name}</h2>
                <p className="text-[11px] text-slate-500 truncate">
                  {activeCircle.members.map((m) => m.nickname).join(', ')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setShowBattleSetup((s) => !s);
                  setShowShareDeck(false);
                  setShowAddMember(false);
                  if (!battleMaterialId && materials[0]) setBattleMaterialId(materials[0].id);
                }}
                className="btn-bouncy rounded-full bg-amber-100 hover:bg-amber-200/80 text-amber-900 px-3 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Swords className="w-3.5 h-3.5" />
                Battle
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowShareDeck((s) => !s);
                  setShowBattleSetup(false);
                  setShowAddMember(false);
                }}
                className="btn-bouncy rounded-full bg-sky-100 hover:bg-sky-200/80 text-[#0D2558] px-3 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share Deck
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddMember((s) => !s);
                  setShowShareDeck(false);
                  setShowBattleSetup(false);
                }}
                className="btn-bouncy rounded-full bg-[#F1F4F9] hover:bg-slate-200 text-slate-700 px-2.5 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Add Member Popover */}
          {showAddMember && (
            <div className="rounded-2xl bg-[#F5F7FB] border border-slate-200 p-3 space-y-2 animate-screen-blur">
              <p className="text-xs font-semibold text-slate-700">Invite a friend to {activeCircle.name}:</p>
              {friends.filter((f) => !activeCircle.members.some((m) => m.id === f.otherUser.id)).length === 0 ? (
                <p className="text-xs text-slate-500">All your friends are already in this circle! Find more in Friends or Global Chat.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {friends
                    .filter((f) => !activeCircle.members.some((m) => m.id === f.otherUser.id))
                    .map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => void handleInviteFriendToCircle(f.otherUser.id, f.otherUser.nickname)}
                        className="btn-bouncy rounded-full bg-white border border-slate-200 hover:border-[#0D2558] px-3 py-1 text-xs font-semibold text-slate-800 cursor-pointer"
                      >
                        + {f.otherUser.nickname}
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* Share Personal Deck Popover */}
          {showShareDeck && (
            <div className="rounded-2xl bg-sky-50/70 border border-sky-200 p-3.5 space-y-2 animate-screen-blur">
              <p className="text-xs font-bold text-[#0D2558]">Share one of your decks so friends can study it:</p>
              {materials.length === 0 ? (
                <p className="text-xs text-slate-500">Add notes first so you have a deck to share!</p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {materials.map((m) => {
                    const count = topics.filter((t) => t.material_id === m.id).length;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => void handleShareDeck(m.id)}
                        className="w-full text-left rounded-xl bg-white hover:bg-sky-100/60 border border-sky-200/70 px-3 py-2 flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 cursor-pointer"
                      >
                        <span className="truncate">{m.title}</span>
                        <span className="text-[11px] text-sky-700 shrink-0">{count} topics · Share</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Start 1v1 / Group Battle Popover */}
          {showBattleSetup && (
            <form
              onSubmit={handleStartCircleBattle}
              className="rounded-2xl bg-amber-50/80 border border-amber-200 p-3.5 space-y-3 animate-screen-blur"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-amber-950">Launch a Blueprint Battle in this Circle!</p>
                <div className="flex gap-1">
                  {(['1v1', 'group'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setBattleMode(m)}
                      className={`rounded-full px-3 py-1 text-[11px] font-bold cursor-pointer ${
                        battleMode === m
                          ? 'bg-[#0D2558] text-white'
                          : 'bg-white text-slate-600 border border-amber-200'
                      }`}
                    >
                      {m === '1v1' ? '1v1 Duel' : 'Group Battle'}
                    </button>
                  ))}
                </div>
              </div>

              <select
                value={battleMaterialId}
                onChange={(e) => setBattleMaterialId(e.target.value)}
                className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none"
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    Deck: {m.title}
                  </option>
                ))}
              </select>

              <button
                type="submit"
                disabled={startingBattle || materials.length === 0}
                className="btn-pill-ink w-full rounded-full py-2.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Swords className="w-3.5 h-3.5" />
                {startingBattle ? 'Generating Battle...' : `Launch ${battleMode === '1v1' ? '1v1 Duel' : 'Group Battle'}`}
              </button>
            </form>
          )}

          {/* Circle Messages Stream */}
          <div className="h-[340px] overflow-y-auto space-y-3 pr-1">
            {circleMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 text-xs px-4">
                <p>No messages yet! Say hi, share a personal deck, or launch a 1v1 / Group Battle.</p>
              </div>
            ) : (
              circleMessages.map((msg) => {
                const isMe = msg.user_id === user.id;

                // Shared Deck Card (Open & Study right inside GC + live "Studying now" presence!)
                if (msg.kind === 'deck' && msg.payload && 'topics' in msg.payload) {
                  const deckPayload = msg.payload as SharedDeckPayload;
                  const activeStudiers = msg.activeStudiers || [];
                  return (
                    <div
                      key={msg.id}
                      className="rounded-2xl bg-sky-50 border border-sky-200 p-3.5 space-y-2.5 shadow-2xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#0D2558] inline-flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5 text-sky-600" />
                          {msg.author.nickname} shared a deck
                        </span>
                        <span className="text-[10px] font-semibold bg-white text-sky-800 px-2 py-0.5 rounded-full border border-sky-200">
                          {deckPayload.topics.length} topics
                        </span>
                      </div>
                      <p className="text-sm font-bold text-slate-900">{deckPayload.title}</p>

                      {/* Live "Studying now" Presence Strip */}
                      {activeStudiers.length > 0 && (
                        <div className="flex items-center gap-2 rounded-xl bg-white/90 border border-emerald-200/80 px-2.5 py-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                          <div className="flex items-center -space-x-1.5 shrink-0">
                            {activeStudiers.slice(0, 4).map((s) => (
                              <UserAvatar
                                key={s.id}
                                avatarUrl={s.avatar_url}
                                name={s.nickname}
                                size="xs"
                              />
                            ))}
                          </div>
                          <span className="text-[11px] font-bold text-emerald-700 truncate">
                            Using now:{' '}
                            {activeStudiers
                              .slice(0, 3)
                              .map((s) => s.nickname)
                              .join(', ')}
                            {activeStudiers.length > 3 ? ` +${activeStudiers.length - 3}` : ''}
                          </span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setOpenSharedDeck({
                              messageId: msg.id,
                              deck: deckPayload,
                              sharedBy: msg.author,
                              studiers: activeStudiers,
                            })
                          }
                          className="btn-pill-ink rounded-full px-4 py-1.5 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          Open &amp; Study
                        </button>
                        <button
                          type="button"
                          disabled={importingId === msg.id}
                          onClick={() => void handleImportSharedDeck(msg.id, deckPayload)}
                          className="btn-bouncy rounded-full bg-white hover:bg-sky-100 border border-sky-200 text-[#0D2558] px-3.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {importingId === msg.id ? 'Importing...' : 'Save Copy'}
                        </button>
                      </div>
                    </div>
                  );
                }

                // Battle Challenge Card
                if (msg.kind === 'battle' && msg.battle) {
                  const b = msg.battle;
                  const myEntry = b.entries.find((e) => e.user_id === user.id);
                  return (
                    <div
                      key={msg.id}
                      className="rounded-2xl bg-gradient-to-br from-[#0D2558] to-[#173A82] text-white p-4 space-y-2.5 shadow-md"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-200 text-[10px] font-bold uppercase tracking-wider">
                          <Swords className="w-3 h-3" />
                          {b.mode === '1v1' ? '1v1 Duel' : 'Group Battle'}
                        </span>
                        <span className="text-[11px] text-blue-200">
                          by {msg.author.nickname}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-white">{b.title}</h4>

                      {b.entries.length > 0 && (
                        <div className="space-y-1 bg-white/10 rounded-xl p-2.5">
                          {b.entries.slice(0, 4).map((entry, idx) => (
                            <div
                              key={entry.user_id}
                              className="flex items-center justify-between text-xs"
                            >
                              <span className="flex items-center gap-1.5 font-semibold text-blue-50">
                                {idx === 0 && <Crown className="w-3.5 h-3.5 text-amber-300" />}
                                #{idx + 1} {entry.player.nickname}
                              </span>
                              <span className="font-bold text-sky-200">
                                {entry.score} pts · {entry.accuracy}%
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => onJoinBattle(b)}
                        className="btn-pill-paper w-full rounded-full py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Swords className="w-3.5 h-3.5" />
                        {myEntry ? 'Play Again to Beat Score' : 'Join Battle Now'}
                      </button>
                    </div>
                  );
                }

                // Regular Text + Optional Attachment Bubble (Profile picture + Reply/Edit/Unsend/React!)
                const msgAtt =
                  msg.payload && 'attachment' in msg.payload ? msg.payload.attachment : null;
                const canModify = isMe || viewerIsDev;
                return (
                  <div key={msg.id} className={`group flex items-end gap-2 ${isMe ? 'justify-end' : 'justify-start'}`}>
                    {!isMe && (
                      <button
                        type="button"
                        onClick={() => onOpenProfile?.(msg.author.id)}
                        className="shrink-0 cursor-pointer hover:opacity-90"
                      >
                        <UserAvatar
                          avatarUrl={msg.author.avatar_url}
                          name={msg.author.nickname}
                          size="sm"
                          isOnline={msg.author.is_online}
                        />
                      </button>
                    )}
                    <div className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} max-w-[78%]`}>
                      <div className="flex items-center gap-1.5 mb-0.5 px-1 flex-wrap">
                        <button
                          type="button"
                          onClick={() => onOpenProfile?.(msg.author.id)}
                          className="text-xs font-bold text-[#091A3E] hover:underline cursor-pointer"
                        >
                          {msg.author.nickname}
                        </button>
                        <DevBadge role={msg.author.role} />
                        <span className="text-[10px] font-bold text-[#0D2558] bg-sky-100 border border-sky-200 px-1.5 py-0.2 rounded-full">
                          Lv.{msg.author.level}
                        </span>
                        <ChatMessageActionBar
                          isMe={isMe}
                          canModify={canModify}
                          canEdit={canModify && Boolean(msg.content)}
                          onReply={() => {
                            setCircleEditing(null);
                            setCircleReply({
                              id: msg.id,
                              authorName: msg.author.nickname,
                              snippet: msg.content || msgAtt?.name || 'Attachment',
                            });
                          }}
                          onEdit={() => {
                            setCircleReply(null);
                            setCircleEditing({ id: msg.id, content: msg.content });
                            setCircleInput(msg.content);
                          }}
                          onUnsend={() => void handleUnsendCircle(msg.id)}
                          onReact={(emoji) => void handleReactCircle(msg.id, emoji)}
                        />
                      </div>
                      <div
                        className={`rounded-2xl px-3.5 py-2 text-sm font-medium leading-snug space-y-2 ${
                          isMe
                            ? 'bg-[#0D2558] text-white rounded-br-sm'
                            : 'bg-slate-100 text-slate-900 border border-slate-200/80 rounded-bl-sm'
                        }`}
                      >
                        <ChatReplyQuote replyTo={msg.replyTo} isDarkBubble={isMe} />
                        {msgAtt?.kind === 'image' && msgAtt.dataUrl && (
                          <button
                            type="button"
                            onClick={() => setChatLightboxUrl(msgAtt.dataUrl || null)}
                            className="block rounded-xl overflow-hidden max-w-[240px]"
                          >
                            <img
                              src={msgAtt.dataUrl}
                              alt={msgAtt.name}
                              className="w-full max-h-56 object-cover rounded-xl"
                            />
                          </button>
                        )}
                        {msgAtt?.kind === 'file' && msgAtt.dataUrl && (
                          <a
                            href={msgAtt.dataUrl}
                            download={msgAtt.name}
                            className={`flex items-center gap-2 rounded-xl px-3 py-2 border transition-colors ${
                              isMe
                                ? 'bg-white/15 border-white/20 text-white hover:bg-white/20'
                                : 'bg-white border-slate-200 text-slate-800 hover:bg-blue-50'
                            }`}
                          >
                            <FileText className="w-4 h-4 shrink-0" />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold truncate">{msgAtt.name}</p>
                              <p className={`text-[10px] ${isMe ? 'text-blue-200' : 'text-slate-500'}`}>
                                {formatFileSize(msgAtt.size)} · Tap to download
                              </p>
                            </div>
                            <Download className="w-3.5 h-3.5 shrink-0" />
                          </a>
                        )}
                        {msg.content && (
                          <p className="whitespace-pre-wrap break-words">
                            {renderTextWithLinks(msg.content, isMe)}
                            {msg.editedAt && (
                              <span className={`ml-1.5 text-[10px] ${isMe ? 'text-blue-200/80' : 'text-slate-400'}`}>
                                (edited)
                              </span>
                            )}
                          </p>
                        )}
                      </div>
                      <ChatReactionPills
                        reactions={msg.reactions}
                        currentUserId={user.id}
                        isMe={isMe}
                        onToggle={(emoji) => void handleReactCircle(msg.id, emoji)}
                      />
                    </div>
                    {isMe && <UserAvatar avatarUrl={user.avatar_url || msg.author.avatar_url} name={user.nickname} size="sm" />}
                  </div>
                );
              })
            )}
            <TypingIndicator typers={circleTypers} />
            <div ref={circleEndRef} />
          </div>

          {circleEditing && (
            <ChatComposerBanner
              mode="edit"
              label="Editing message"
              snippet={circleEditing.content}
              onCancel={() => {
                setCircleEditing(null);
                setCircleInput('');
              }}
            />
          )}
          {!circleEditing && circleReply && (
            <ChatComposerBanner
              mode="reply"
              label={`Replying to ${circleReply.authorName}`}
              snippet={circleReply.snippet}
              onCancel={() => setCircleReply(null)}
            />
          )}

          {/* Pending Circle Attachment Preview */}
          {circleAttachment && (
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-blue-50 border border-blue-200 px-3 py-2">
              <div className="flex items-center gap-2 min-w-0">
                {circleAttachment.kind === 'image' && circleAttachment.dataUrl ? (
                  <img
                    src={circleAttachment.dataUrl}
                    alt="Preview"
                    className="w-9 h-9 rounded-lg object-cover shrink-0"
                  />
                ) : (
                  <FileText className="w-5 h-5 text-[#0066CC] shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-800 truncate">{circleAttachment.name}</p>
                  <p className="text-[10px] text-slate-500">{formatFileSize(circleAttachment.size)}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCircleAttachment(null)}
                className="w-7 h-7 rounded-full bg-white text-slate-500 hover:text-rose-600 flex items-center justify-center shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Circle Message Input */}
          <form onSubmit={handleSendCircleMsg} className="flex items-center gap-2 pt-1">
            <input
              ref={circleFileInputRef}
              type="file"
              accept="image/*,.pdf,.pptx,.docx,.txt,.csv,.zip"
              className="hidden"
              onChange={(e) => void handlePickChatFile(e, 'circle')}
            />
            <button
              type="button"
              onClick={() => circleFileInputRef.current?.click()}
              title="Attach photo or file"
              className="w-10 h-10 rounded-full bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-[#0066CC] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <Paperclip className="w-4 h-4" />
            </button>
            <input
              type="text"
              value={circleInput}
              onChange={(e) => {
                const v = e.target.value;
                setCircleInput(v);
                if (!activeCircleId) return;
                if (!v.trim()) {
                  void api.setTyping('circle', activeCircleId, false).catch(() => {});
                  return;
                }
                const now = Date.now();
                if (now - lastCircleTypingRef.current > 1800) {
                  lastCircleTypingRef.current = now;
                  void api.setTyping('circle', activeCircleId, true).catch(() => {});
                }
              }}
              placeholder={`Message, paste link, or share a file...`}
              maxLength={500}
              className="flex-1 rounded-full border border-slate-200 bg-[#F8FAFC] px-4 py-2.5 text-sm text-slate-900 focus:border-[#0D2558] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={(!circleInput.trim() && !circleAttachment) || sendingCircle}
              className="btn-pill-ink w-10 h-10 rounded-full flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* ==================== 2. GLOBAL CHAT ==================== */}
      {subTab === 'global' && (
        <div className="flex flex-col space-y-3">
          <div className="px-1">
            <h2 className="text-base font-bold text-[#091A3E]">Global Study Lounge</h2>
            <p className="text-xs font-medium text-slate-600">
              Chat with Blueprint students everywhere and tap <span className="font-bold text-[#0D2558]">+ Add</span> to make new study friends!
            </p>
          </div>

          <div className="h-[360px] overflow-y-auto space-y-3 pr-1 bg-slate-50/70 rounded-2xl p-3 border border-slate-200/80">
            {globalMessages.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs font-medium text-slate-600">
                Be the first to say hi in Global Chat!
              </div>
            ) : (
              globalMessages.map((msg) => {
                const isMe = msg.user_id === user.id;
                const canModify = isMe || viewerIsDev;
                const isFriend = friendIdSet.has(msg.user_id);
                const isPending = pendingOutSet.has(msg.user_id);
                return (
                  <div key={msg.id} className={`group flex items-end gap-2 ${isMe ? 'justify-end' : 'justify-start'}`}>
                    {!isMe && (
                      <button
                        type="button"
                        onClick={() => onOpenProfile?.(msg.author.id)}
                        className="shrink-0 cursor-pointer hover:opacity-90"
                      >
                        <UserAvatar
                          avatarUrl={msg.author.avatar_url}
                          name={msg.author.nickname}
                          size="sm"
                          isOnline={msg.author.is_online}
                        />
                      </button>
                    )}
                    <div className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} max-w-[80%]`}>
                      <div className="flex items-center gap-1.5 mb-0.5 px-1 flex-wrap">
                        <button
                          type="button"
                          onClick={() => onOpenProfile?.(msg.author.id)}
                          className="text-xs font-bold text-[#091A3E] hover:underline cursor-pointer"
                        >
                          {msg.author.nickname}
                        </button>
                        <DevBadge role={msg.author.role} />
                        {msg.author.username && (
                          <span className="text-[11px] font-medium text-slate-600">@{msg.author.username}</span>
                        )}
                        <span className="text-[10px] font-bold text-[#0D2558] bg-sky-100 border border-sky-200 px-1.5 rounded-full">
                          Lv.{msg.author.level}
                        </span>
                        {!isMe && !isFriend && !isPending && (
                          <button
                            type="button"
                            onClick={() => void handleAddFriend(msg.user_id, msg.author.nickname)}
                            className="text-[10px] font-bold text-white bg-[#0D2558] hover:bg-[#173A82] px-2 py-0.5 rounded-full cursor-pointer"
                          >
                            + Add
                          </button>
                        )}
                        {!isMe && isPending && (
                          <span className="text-[10px] font-semibold text-slate-600">Requested</span>
                        )}
                        <ChatMessageActionBar
                          isMe={isMe}
                          canModify={canModify}
                          canEdit={canModify && Boolean(msg.content)}
                          onReply={() => {
                            setGlobalEditing(null);
                            setGlobalReply({
                              id: msg.id,
                              authorName: msg.author.nickname,
                              snippet: msg.content || msg.attachment?.name || 'Attachment',
                            });
                          }}
                          onEdit={() => {
                            setGlobalReply(null);
                            setGlobalEditing({ id: msg.id, content: msg.content });
                            setGlobalInput(msg.content);
                          }}
                          onUnsend={() => void handleUnsendGlobal(msg.id)}
                          onReact={(emoji) => void handleReactGlobal(msg.id, emoji)}
                        />
                      </div>
                      <div
                        className={`rounded-2xl px-3.5 py-2 text-sm font-medium leading-snug space-y-2 ${
                          isMe
                            ? 'bg-[#0D2558] text-white rounded-br-sm'
                            : 'bg-white text-slate-900 border border-slate-200 rounded-bl-sm shadow-2xs'
                        }`}
                      >
                        <ChatReplyQuote replyTo={msg.replyTo} isDarkBubble={isMe} />
                        {msg.attachment?.kind === 'image' && msg.attachment.dataUrl && (
                          <button
                            type="button"
                            onClick={() => setChatLightboxUrl(msg.attachment?.dataUrl || null)}
                            className="block rounded-xl overflow-hidden max-w-[240px]"
                          >
                            <img
                              src={msg.attachment.dataUrl}
                              alt={msg.attachment.name}
                              className="w-full max-h-56 object-cover rounded-xl"
                            />
                          </button>
                        )}
                        {msg.attachment?.kind === 'file' && msg.attachment.dataUrl && (
                          <a
                            href={msg.attachment.dataUrl}
                            download={msg.attachment.name}
                            className={`flex items-center gap-2 rounded-xl px-3 py-2 border transition-colors ${
                              isMe
                                ? 'bg-white/15 border-white/20 text-white hover:bg-white/20'
                                : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-blue-50'
                            }`}
                          >
                            <FileText className="w-4 h-4 shrink-0" />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold truncate">{msg.attachment.name}</p>
                              <p className={`text-[10px] ${isMe ? 'text-blue-200' : 'text-slate-500'}`}>
                                {formatFileSize(msg.attachment.size)} · Tap to download
                              </p>
                            </div>
                            <Download className="w-3.5 h-3.5 shrink-0" />
                          </a>
                        )}
                        {msg.attachment?.kind === 'deck' && msg.attachment.deck && (
                          <div
                            className={`rounded-xl p-2.5 space-y-1.5 border ${
                              isMe
                                ? 'bg-white/15 border-white/25 text-white'
                                : 'bg-sky-50 border-sky-200 text-slate-900'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 text-[11px] font-bold">
                              <BookOpen className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{msg.attachment.deck.title}</span>
                              <span className="text-[10px] opacity-80">
                                ({msg.attachment.deck.topics.length} topics)
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={importingId === msg.id}
                              onClick={() =>
                                msg.attachment?.deck &&
                                void handleImportSharedDeck(msg.id, msg.attachment.deck)
                              }
                              className="rounded-full bg-[#0066CC] hover:bg-[#0052A3] text-white px-3 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Download className="w-3 h-3" />
                              {importingId === msg.id ? 'Importing...' : 'Import Deck'}
                            </button>
                          </div>
                        )}
                        {msg.content && (
                          <p className="whitespace-pre-wrap break-words">
                            {renderTextWithLinks(msg.content, isMe)}
                            {msg.editedAt && (
                              <span className={`ml-1.5 text-[10px] ${isMe ? 'text-blue-200/80' : 'text-slate-400'}`}>
                                (edited)
                              </span>
                            )}
                          </p>
                        )}
                      </div>
                      <ChatReactionPills
                        reactions={msg.reactions}
                        currentUserId={user.id}
                        isMe={isMe}
                        onToggle={(emoji) => void handleReactGlobal(msg.id, emoji)}
                      />
                    </div>
                    {isMe && <UserAvatar avatarUrl={user.avatar_url || msg.author.avatar_url} name={user.nickname} size="sm" />}
                  </div>
                );
              })
            )}
            <TypingIndicator typers={globalTypers} />
            <div ref={globalEndRef} />
          </div>

          {globalEditing && (
            <ChatComposerBanner
              mode="edit"
              label="Editing message"
              snippet={globalEditing.content}
              onCancel={() => {
                setGlobalEditing(null);
                setGlobalInput('');
              }}
            />
          )}
          {!globalEditing && globalReply && (
            <ChatComposerBanner
              mode="reply"
              label={`Replying to ${globalReply.authorName}`}
              snippet={globalReply.snippet}
              onCancel={() => setGlobalReply(null)}
            />
          )}

          {/* Global Share Deck Picker */}
          {showGlobalDeckPicker && (
            <div className="rounded-2xl bg-sky-50 border border-sky-200 p-3 space-y-2 animate-screen-blur">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-[#0D2558]">Share one of your study decks:</p>
                <button
                  type="button"
                  onClick={() => setShowGlobalDeckPicker(false)}
                  className="text-slate-500 hover:text-slate-800"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {materials.length === 0 ? (
                <p className="text-xs text-slate-500">Add a study deck first so you can share it!</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {materials.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => void handleShareDeckToGlobal(m.id)}
                      className="rounded-full bg-white border border-sky-200 hover:border-[#0066CC] px-3 py-1 text-xs font-bold text-[#0D2558] cursor-pointer"
                    >
                      {m.title}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Pending Global Attachment Preview */}
          {globalAttachment && (
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-blue-50 border border-blue-200 px-3 py-2">
              <div className="flex items-center gap-2 min-w-0">
                {globalAttachment.kind === 'image' && globalAttachment.dataUrl ? (
                  <img
                    src={globalAttachment.dataUrl}
                    alt="Preview"
                    className="w-9 h-9 rounded-lg object-cover shrink-0"
                  />
                ) : (
                  <FileText className="w-5 h-5 text-[#0066CC] shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-800 truncate">{globalAttachment.name}</p>
                  <p className="text-[10px] text-slate-500">{formatFileSize(globalAttachment.size)}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGlobalAttachment(null)}
                className="w-7 h-7 rounded-full bg-white text-slate-500 hover:text-rose-600 flex items-center justify-center shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <form onSubmit={handleSendGlobal} className="flex items-center gap-1.5 pt-1">
            <input
              ref={globalFileInputRef}
              type="file"
              accept="image/*,.pdf,.pptx,.docx,.txt,.csv,.zip"
              className="hidden"
              onChange={(e) => void handlePickChatFile(e, 'global')}
            />
            <button
              type="button"
              onClick={() => globalFileInputRef.current?.click()}
              title="Attach photo or file"
              className="w-9 h-9 rounded-full bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-[#0066CC] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <Paperclip className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowGlobalDeckPicker((s) => !s)}
              title="Share a study deck"
              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                showGlobalDeckPicker
                  ? 'bg-[#0066CC] text-white'
                  : 'bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-[#0066CC]'
              }`}
            >
              <BookOpen className="w-4 h-4" />
            </button>
            <input
              type="text"
              value={globalInput}
              onChange={(e) => {
                const v = e.target.value;
                setGlobalInput(v);
                if (!v.trim()) {
                  void api.setTyping('global', '', false).catch(() => {});
                  return;
                }
                const now = Date.now();
                if (now - lastGlobalTypingRef.current > 1800) {
                  lastGlobalTypingRef.current = now;
                  void api.setTyping('global', '', true).catch(() => {});
                }
              }}
              placeholder="Say hi, drop a link, photo, file, or deck..."
              maxLength={500}
              className="flex-1 rounded-full border border-slate-200 bg-[#F8FAFC] px-4 py-2.5 text-sm text-slate-900 focus:border-[#0D2558] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={(!globalInput.trim() && !globalAttachment) || sendingGlobal}
              className="btn-pill-ink w-10 h-10 rounded-full flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* ==================== 3. FRIENDS & SEARCH ==================== */}
      {subTab === 'friends' && (
        <div className="space-y-5">
          {/* Search Users */}
          <form onSubmit={handleSearchUsers} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by @username or name..."
                className="w-full rounded-full border border-slate-200 bg-[#F8FAFC] pl-10 pr-4 py-2.5 text-sm text-slate-900 focus:border-[#0D2558] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="btn-pill-ink rounded-full px-4 py-2.5 text-xs font-semibold cursor-pointer"
            >
              {searching ? '...' : 'Search'}
            </button>
          </form>

          {/* Incoming Friend Requests */}
          {incoming.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-rose-500 px-1">
                Friend Requests ({incoming.length})
              </h3>
              {incoming.map((req) => (
                <div
                  key={req.id}
                  className="rounded-2xl bg-sky-50/70 border border-sky-200 p-3 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProfile?.(req.otherUser.id)}
                    className="min-w-0 text-left hover:opacity-85 cursor-pointer"
                  >
                    <p className="text-sm font-bold text-slate-900 hover:underline truncate">
                      {req.otherUser.nickname}
                    </p>
                    <p className="text-xs text-slate-500">
                      {req.otherUser.username ? `@${req.otherUser.username} · ` : ''}Lv.{req.otherUser.level}
                    </p>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleRespondRequest(req.id, 'accept')}
                      className="btn-pill-ink rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRespondRequest(req.id, 'decline')}
                      className="rounded-full bg-white border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                    >
                      Ignore
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Search Results / Discover People */}
          {searchResults.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 px-1">
                {searchQuery.trim() ? 'Search Results' : 'Discover Blueprint Students'}
              </h3>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {searchResults.map((p) => {
                  const isFriend = friendIdSet.has(p.id);
                  const isPending = pendingOutSet.has(p.id);
                  return (
                    <div
                      key={p.id}
                      className="rounded-2xl bg-white border border-slate-200 p-3 flex items-center justify-between gap-3 shadow-2xs"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenProfile?.(p.id)}
                        className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-85 cursor-pointer"
                      >
                        <UserAvatar avatarUrl={p.avatar_url} name={p.nickname} size="md" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-bold text-[#091A3E] hover:underline truncate">
                              {p.nickname}
                            </span>
                            <DevBadge role={p.role} />
                            <span className="text-[10px] font-bold text-[#0D2558] bg-sky-100 border border-sky-200 px-2 py-0.5 rounded-full">
                              Lv.{p.level}
                            </span>
                          </div>
                          <p className="text-xs font-medium text-slate-600 truncate">
                            {p.username ? `@${p.username} · ` : ''}{p.rankTitle}
                          </p>
                        </div>
                      </button>
                      {isFriend ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 bg-emerald-50 px-3 py-1.5 rounded-full shrink-0">
                          <UserCheck className="w-3.5 h-3.5" />
                          Friends
                        </span>
                      ) : isPending ? (
                        <span className="text-xs font-semibold text-slate-400 bg-slate-100 px-3 py-1.5 rounded-full shrink-0">
                          Pending
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleAddFriend(p.id, p.nickname)}
                          className="btn-pill-ink rounded-full px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          Add
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Accepted Friends List */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 px-1">
              Your Friends ({friends.length})
            </h3>
            {friends.length === 0 ? (
              <p className="text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-2xl p-4 text-center">
                No friends added yet—search by @username above or meet students in Global Chat!
              </p>
            ) : (
              <div className="space-y-2">
                {friends.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onOpenProfile?.(f.otherUser.id)}
                    className="w-full text-left rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 hover:border-sky-300 p-3 flex items-center justify-between gap-3 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar
                        avatarUrl={f.otherUser.avatar_url}
                        name={f.otherUser.nickname}
                        size="md"
                        isOnline={f.otherUser.is_online}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-bold text-[#091A3E] truncate">{f.otherUser.nickname}</p>
                          <DevBadge role={f.otherUser.role} />
                        </div>
                        <p className="text-xs font-medium text-slate-600">
                          <span className={f.otherUser.is_online ? 'text-emerald-600 font-bold' : ''}>
                            {formatLastOnline(f.otherUser.is_online, f.otherUser.last_active_at)}
                          </span>
                          {' · '}Lv.{f.otherUser.level} · {f.otherUser.xp} XP
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full shrink-0">
                      {f.otherUser.battles_won} wins
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== 4. COMPETITIVE LEADERBOARD ==================== */}
      {subTab === 'leaderboard' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div>
              <h2 className="text-base font-bold text-[#091A3E]">Architect Leaderboard</h2>
              <p className="text-xs font-medium text-slate-600">
                {lbScope === 'my_school'
                  ? mySchoolName
                    ? `Top students at ${mySchoolName}`
                    : 'Rankings inside your own school'
                  : 'Earn XP from Blueprint Towers, Focus Clock & Circle Battles!'}
              </p>
            </div>
            <div className="flex flex-wrap gap-1 bg-slate-100 border border-slate-200 p-1 rounded-full">
              {(
                [
                  { id: 'my_school', label: 'My School' },
                  { id: 'friends', label: 'Friends' },
                  { id: 'global', label: 'Global' },
                  { id: 'schools', label: 'Schools' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setLbScope(s.id)}
                  className={`btn-bouncy rounded-full px-3 py-1 text-xs font-bold cursor-pointer ${
                    lbScope === s.id
                      ? 'bg-[#0D2558] text-white'
                      : 'text-slate-700 hover:text-[#091A3E]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {lbScope === 'my_school' && !loadingLb && !mySchoolName && (
            <div className="rounded-2xl bg-blue-50/70 border border-blue-200 p-6 text-center">
              <GraduationCap className="w-8 h-8 text-[#0D2558] mx-auto mb-2" />
              <p className="text-sm font-bold text-[#091A3E]">No school linked to your profile yet</p>
              <p className="text-xs text-slate-600 mt-1">
                Students who select their school during sign-up automatically get their own campus leaderboard!
              </p>
            </div>
          )}

          {loadingLb ? (
            <p className="text-xs font-medium text-slate-600 text-center py-8">Loading rankings...</p>
          ) : lbScope === 'schools' ? (
            schoolsLb.length === 0 ? (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-6 text-center">
                <GraduationCap className="w-8 h-8 text-[#0D2558] mx-auto mb-2" />
                <p className="text-sm font-bold text-[#091A3E]">No schools ranked yet</p>
                <p className="text-xs text-slate-600 mt-1">
                  Students who pick their Philippine university or high school during sign-up appear on the Campus Leaderboard!
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {schoolsLb.map((school) => {
                  const isOpen = expandedSchool === school.institution;
                  const medal =
                    school.rank === 1
                      ? 'bg-amber-400 text-amber-950'
                      : school.rank === 2
                      ? 'bg-slate-300 text-slate-900'
                      : school.rank === 3
                      ? 'bg-orange-300 text-orange-950'
                      : 'bg-slate-200 text-slate-800';
                  return (
                    <div
                      key={school.institution}
                      className="rounded-2xl bg-white border border-slate-200 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSchool(isOpen ? null : school.institution)
                        }
                        className="w-full p-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-xl font-bold text-xs flex items-center justify-center shrink-0 ${medal}`}
                          >
                            {school.rank === 1 ? <Crown className="w-3.5 h-3.5" /> : `#${school.rank}`}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#091A3E] truncate">
                              {school.institution}
                            </p>
                            <p className="text-xs font-medium text-slate-600">
                              {school.totalXp} combined XP · Tap to view students
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-bold text-[#0D2558] tabular-nums">
                            {school.userCount}
                          </p>
                          <p className="text-[10px] font-bold text-slate-600 uppercase">
                            {school.userCount === 1 ? 'User' : 'Users'}
                          </p>
                        </div>
                      </button>

                      {isOpen && (
                        <div className="border-t border-slate-100 bg-slate-50/70 p-3 space-y-2">
                          {school.members.map((m) => {
                            const isSelf = m.id === user.id;
                            const isFriend = friendIdSet.has(m.id);
                            const isPending = pendingOutSet.has(m.id);
                            return (
                              <div
                                key={m.id}
                                className="flex items-center justify-between gap-2 bg-white rounded-xl border border-slate-200 px-3 py-2"
                              >
                                <button
                                  type="button"
                                  onClick={() => onOpenProfile?.(m.id)}
                                  className="flex items-center gap-2 min-w-0 text-left hover:opacity-85 cursor-pointer"
                                >
                                  <UserAvatar avatarUrl={m.avatar_url} name={m.nickname} size="sm" />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-xs font-bold text-[#091A3E] hover:underline truncate">
                                        {m.nickname}
                                        {isSelf ? ' (You)' : ''}
                                      </span>
                                      <DevBadge role={m.role} />
                                    </div>
                                    <p className="text-[11px] text-slate-600 truncate">
                                      {m.username ? `@${m.username}` : ''}
                                      {m.course ? ` · ${m.course}` : ''}
                                      {m.year_or_grade ? ` · ${m.year_or_grade}` : ''}
                                    </p>
                                  </div>
                                </button>
                                {!isSelf && !isFriend && !isPending && (
                                  <button
                                    type="button"
                                    onClick={() => void handleAddFriend(m.id, m.nickname)}
                                    className="btn-pill-ink rounded-full px-3 py-1 text-[11px] font-bold shrink-0 cursor-pointer"
                                  >
                                    + Add
                                  </button>
                                )}
                                {!isSelf && isFriend && (
                                  <span className="text-[11px] font-semibold text-emerald-700 shrink-0">
                                    Friends
                                  </span>
                                )}
                                {!isSelf && isPending && (
                                  <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                                    Pending
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <div className="space-y-2">
              {leaderboard.map((entry) => {
                const medal =
                  entry.rank === 1
                    ? 'bg-amber-400 text-amber-950'
                    : entry.rank === 2
                    ? 'bg-slate-300 text-slate-900'
                    : entry.rank === 3
                    ? 'bg-orange-300 text-orange-950'
                    : 'bg-slate-200 text-slate-800';
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => onOpenProfile?.(entry.id)}
                    className={`w-full text-left rounded-2xl p-3.5 border flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      entry.isCurrentUser
                        ? 'bg-sky-50 border-sky-400 shadow-xs'
                        : 'bg-white border-slate-200 hover:border-sky-300 hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-xl font-bold text-xs flex items-center justify-center shrink-0 ${medal}`}
                      >
                        {entry.rank === 1 ? <Crown className="w-3.5 h-3.5" /> : `#${entry.rank}`}
                      </span>
                      <UserAvatar
                        avatarUrl={entry.avatar_url}
                        name={entry.nickname}
                        size="md"
                        isOnline={entry.is_online}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-bold text-[#091A3E] truncate">
                            {entry.nickname}
                            {entry.isCurrentUser ? ' (You)' : ''}
                          </span>
                          <DevBadge role={entry.role} />
                          <span className="text-[10px] font-bold text-white bg-[#0D2558] px-2 py-0.5 rounded-full shrink-0">
                            Lv.{entry.level}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-slate-600 truncate">
                          {entry.username ? `@${entry.username} · ` : ''}
                          {entry.rankTitle} · {entry.battles_won} battle wins
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold text-[#0D2558] tabular-nums">{entry.xp}</p>
                      <p className="text-[10px] font-bold text-slate-600 uppercase">XP</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Live Shared Circle Deck Viewer Modal (Shows who is studying it right now!) */}
      {openSharedDeck && (
        <SharedDeckModal
          messageId={openSharedDeck.messageId}
          deck={openSharedDeck.deck}
          sharedBy={openSharedDeck.sharedBy}
          initialStudiers={openSharedDeck.studiers}
          importing={importingId === openSharedDeck.messageId}
          onImport={() => void handleImportSharedDeck(openSharedDeck.messageId, openSharedDeck.deck)}
          onOpenProfile={onOpenProfile}
          onClose={() => {
            setOpenSharedDeck(null);
            if (activeCircleId) void loadCircleMessages(activeCircleId);
          }}
        />
      )}

      {/* Shared Chat Photo Lightbox (Works for Circle Chat & Global Chat) */}
      {chatLightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setChatLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setChatLightboxUrl(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={chatLightboxUrl}
            alt="Shared photo"
            className="max-w-full max-h-[86vh] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};
