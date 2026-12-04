import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Clock,
  Download,
  Globe,
  GraduationCap,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { formatRelativeTime } from '../lib/mediaHelpers';
import type { CommunityDeck, Material, Topic, User } from '../types';
import { SharedDeckModal } from './SharedDeckModal';
import { DevBadge, UserAvatar } from './UserAvatar';

interface CommunityDecksHubProps {
  user: User;
  materials: Material[];
  topics: Topic[];
  onDeckImported: (material: Material, newTopics: Topic[]) => void;
  onOpenProfile?: (userId: string) => void;
}

export const CommunityDecksHub: React.FC<CommunityDecksHubProps> = ({
  user,
  materials,
  topics,
  onDeckImported,
  onOpenProfile,
}) => {
  const [scope, setScope] = useState<'all' | 'university'>('all');
  const [sort, setSort] = useState<'stars' | 'newest'>('stars');
  const [query, setQuery] = useState('');
  const [decks, setDecks] = useState<CommunityDeck[]>([]);
  const [mySchool, setMySchool] = useState<string>(user.institution || '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Publish modal state
  const [showPublish, setShowPublish] = useState(false);
  const [selectedMaterialId, setSelectedMaterialId] = useState<string>(materials[0]?.id || '');
  const [pubTitle, setPubTitle] = useState('');
  const [pubDesc, setPubDesc] = useState('');
  const [pubTag, setPubTag] = useState('');
  const [pubVis, setPubVis] = useState<'public' | 'university'>('public');
  const [publishing, setPublishing] = useState(false);

  // Study viewer & import state
  const [viewingDeck, setViewingDeck] = useState<CommunityDeck | null>(null);
  const [importingId, setImportingId] = useState<string | null>(null);

  const viewerIsDev =
    String(user.role || '').toLowerCase() === 'dev' ||
    String(user.username || '').toLowerCase() === 'kaixeralvar';

  const showNotice = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  const loadDecks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getCommunityDecks({ scope, q: query.trim(), sort });
      setDecks(res.decks || []);
      if (res.institution) setMySchool(res.institution);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load shared decks.');
    } finally {
      setLoading(false);
    }
  }, [scope, query, sort]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadDecks(), 160);
    return () => window.clearTimeout(t);
  }, [loadDecks]);

  const handleToggleStar = async (deckId: string) => {
    setDecks((prev) =>
      prev.map((d) =>
        d.id === deckId
          ? {
              ...d,
              starredByMe: !d.starredByMe,
              starsCount: Math.max(0, d.starsCount + (d.starredByMe ? -1 : 1)),
            }
          : d
      )
    );
    try {
      await api.toggleCommunityDeckStar(deckId);
    } catch {
      void loadDecks();
    }
  };

  const handleImport = async (deck: CommunityDeck) => {
    setImportingId(deck.id);
    try {
      const { material, topics: newTopics } = await api.importCommunityDeck(deck.id);
      onDeckImported(material, newTopics);
      setDecks((prev) =>
        prev.map((d) => (d.id === deck.id ? { ...d, imports_count: d.imports_count + 1 } : d))
      );
      showNotice(`Saved "${material.title}" to your Subjects!`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save deck.');
    } finally {
      setImportingId(null);
    }
  };

  const handleDelete = async (deckId: string) => {
    setDecks((prev) => prev.filter((d) => d.id !== deckId));
    try {
      await api.deleteCommunityDeck(deckId);
      showNotice('Removed shared deck.');
    } catch {
      void loadDecks();
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    const matId = selectedMaterialId || materials[0]?.id;
    if (!matId) {
      setError('Add a deck to your library first before publishing!');
      return;
    }
    setPublishing(true);
    setError(null);
    try {
      const { deck } = await api.publishCommunityDeck({
        materialId: matId,
        title: pubTitle.trim() || undefined,
        description: pubDesc.trim(),
        subjectTag: pubTag.trim(),
        visibility: pubVis,
      });
      setDecks((prev) => [deck, ...prev]);
      setShowPublish(false);
      setPubTitle('');
      setPubDesc('');
      setPubTag('');
      showNotice(
        pubVis === 'university'
          ? `Published to ${mySchool || 'your university'}!`
          : 'Published to Public Library!'
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not publish deck.');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header + Publish CTA */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div>
          <h2 className="text-base font-bold text-[#091A3E]">Community Decks &amp; Notes</h2>
          <p className="text-xs font-medium text-slate-600">
            Explore public &amp; campus decks, give them a ⭐ star, and save them to your library!
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!selectedMaterialId && materials[0]) setSelectedMaterialId(materials[0].id);
            setError(null);
            setShowPublish(true);
          }}
          className="btn-pill-ink rounded-full px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Share a Deck
        </button>
      </div>

      {toast && (
        <div className="animate-screen-blur rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-bold text-emerald-800 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
          {toast}
        </div>
      )}

      {error && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs font-bold text-rose-700 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Scope, Sort & Search Bar */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex bg-slate-100 border border-slate-200 p-1 rounded-full">
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`btn-bouncy rounded-full px-3.5 py-1 text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                scope === 'all' ? 'bg-[#0D2558] text-white shadow-xs' : 'text-slate-700'
              }`}
            >
              <Globe className="w-3.5 h-3.5" /> Public
            </button>
            <button
              type="button"
              onClick={() => setScope('university')}
              className={`btn-bouncy rounded-full px-3.5 py-1 text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                scope === 'university' ? 'bg-[#0066CC] text-white shadow-xs' : 'text-slate-700'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5" /> My School
            </button>
          </div>

          <div className="inline-flex bg-slate-100 border border-slate-200 p-1 rounded-full">
            <button
              type="button"
              onClick={() => setSort('stars')}
              className={`btn-bouncy rounded-full px-3 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                sort === 'stars' ? 'bg-amber-400 text-[#091A3E] shadow-xs' : 'text-slate-600'
              }`}
            >
              <Star className="w-3 h-3" /> Top Starred
            </button>
            <button
              type="button"
              onClick={() => setSort('newest')}
              className={`btn-bouncy rounded-full px-3 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                sort === 'newest' ? 'bg-white text-[#091A3E] shadow-xs' : 'text-slate-600'
              }`}
            >
              <Clock className="w-3 h-3" /> Newest
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              scope === 'university' && mySchool
                ? `Search decks from ${mySchool}...`
                : 'Search shared decks by subject, title, school, or author...'
            }
            className="w-full rounded-full border border-slate-200 bg-[#F8FAFC] pl-10 pr-4 py-2.5 text-sm text-slate-900 focus:border-[#0066CC] focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {/* Decks Grid */}
      {loading ? (
        <div className="py-10 text-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#0066CC] mx-auto mb-2" />
          <p className="text-xs font-bold text-slate-500">Loading shared decks...</p>
        </div>
      ) : decks.length === 0 ? (
        <div className="rounded-[24px] bg-slate-50 border border-slate-200 p-7 text-center">
          <BookOpen className="w-8 h-8 text-[#0066CC] mx-auto mb-2" />
          <h3 className="text-sm font-bold text-[#091A3E]">
            {scope === 'university'
              ? mySchool
                ? `No decks shared to ${mySchool} yet`
                : 'No school linked to your profile yet'
              : 'No community decks yet'}
          </h3>
          <p className="text-xs text-slate-600 mt-1 max-w-xs mx-auto leading-relaxed">
            Be the first to share your study deck so classmates and students everywhere can study and star your notes!
          </p>
          <button
            type="button"
            onClick={() => setShowPublish(true)}
            className="mt-4 btn-pill-ink rounded-full px-5 py-2 text-xs font-bold cursor-pointer"
          >
            Share Your First Deck
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {decks.map((d) => {
            const isMine = d.user_id === user.id;
            return (
              <div
                key={d.id}
                className="animate-screen-blur rounded-[24px] bg-white border border-slate-200/90 hover:border-sky-300 p-4 shadow-2xs flex flex-col justify-between gap-3 transition-colors"
              >
                <div className="space-y-2">
                  {/* Author + Visibility Row */}
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenProfile?.(d.author.id)}
                      className="flex items-center gap-2 min-w-0 text-left hover:opacity-85 cursor-pointer"
                    >
                      <UserAvatar
                        avatarUrl={d.author.avatar_url}
                        name={d.author.nickname}
                        size="sm"
                        isOnline={d.author.is_online}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 flex-wrap">
                          <span className="text-xs font-extrabold text-[#091A3E] truncate">
                            {d.author.nickname}
                          </span>
                          <DevBadge role={d.author.role} />
                        </div>
                        <p className="text-[10px] font-semibold text-slate-400 truncate">
                          {d.institution || (d.author.username ? `@${d.author.username}` : 'Student')}{' '}
                          · {formatRelativeTime(d.created_at)}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                          d.visibility === 'university'
                            ? 'bg-blue-50 text-[#0066CC] border border-blue-200'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {d.visibility === 'university' ? (
                          <>
                            <GraduationCap className="w-3 h-3" /> Campus
                          </>
                        ) : (
                          <>
                            <Globe className="w-3 h-3" /> Public
                          </>
                        )}
                      </span>
                      {(isMine || viewerIsDev) && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(d.id)}
                          title="Delete shared deck"
                          className="w-6 h-6 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Title & Description */}
                  <div>
                    <h3 className="text-sm font-black text-[#091A3E] leading-snug">{d.title}</h3>
                    {d.description && (
                      <p className="text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                        {d.description}
                      </p>
                    )}
                  </div>

                  {/* Tags & Meta */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-sky-50 border border-sky-200 text-[#0D2558] px-2.5 py-0.5 text-[10px] font-extrabold">
                      {d.topics.length} {d.topics.length === 1 ? 'topic' : 'topics'}
                    </span>
                    {d.subject_tag && (
                      <span className="rounded-full bg-violet-50 border border-violet-200 text-violet-700 px-2.5 py-0.5 text-[10px] font-extrabold">
                        #{d.subject_tag.replace(/^#+/, '')}
                      </span>
                    )}
                    {d.imports_count > 0 && (
                      <span className="text-[10px] font-bold text-slate-400">
                        · {d.imports_count} saved
                      </span>
                    )}
                  </div>
                </div>

                {/* Actions: Star, Open & Study, Save Copy */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => void handleToggleStar(d.id)}
                    className={`btn-bouncy inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-extrabold border cursor-pointer ${
                      d.starredByMe
                        ? 'bg-amber-50 border-amber-300 text-amber-600'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-amber-300 hover:text-amber-600'
                    }`}
                  >
                    <Star className={`w-3.5 h-3.5 ${d.starredByMe ? 'fill-amber-400 text-amber-500' : ''}`} />
                    <span>{d.starsCount}</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setViewingDeck(d)}
                      className="btn-pill-ink rounded-full px-3.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      Study
                    </button>
                    <button
                      type="button"
                      disabled={importingId === d.id}
                      onClick={() => void handleImport(d)}
                      className="btn-bouncy rounded-full bg-slate-100 hover:bg-sky-100 text-[#0D2558] px-3 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {importingId === d.id ? '...' : 'Save'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* PUBLISH DECK MODAL */}
      {showPublish &&
        createPortal(
          <div
            className="animate-backdrop-in fixed inset-0 z-[9999] bg-[#06112B]/80 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setShowPublish(false)}
          >
            <div
              className="animate-modal-pop w-full max-w-md bg-white text-slate-900 rounded-[28px] p-5 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-black text-[#091A3E]">Share a Study Deck</h3>
                  <p className="text-xs text-slate-500">
                    Let others study, star, and save your notes!
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPublish(false)}
                  className="btn-bouncy w-9 h-9 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {materials.length === 0 ? (
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-5 text-center space-y-2">
                  <p className="text-sm font-bold text-[#091A3E]">No decks in your library yet</p>
                  <p className="text-xs text-slate-500">
                    Upload a PDF, PowerPoint, or notes first—then you can publish it here for everyone or your campus!
                  </p>
                </div>
              ) : (
                <form onSubmit={handlePublish} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-bold text-[#091A3E] mb-1">
                      Choose Deck to Share
                    </label>
                    <select
                      value={selectedMaterialId}
                      onChange={(e) => {
                        setSelectedMaterialId(e.target.value);
                        const mat = materials.find((m) => m.id === e.target.value);
                        if (mat && !pubTitle) setPubTitle(mat.title);
                      }}
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-[#0066CC] focus:bg-white focus:outline-none"
                    >
                      {materials.map((m) => {
                        const count = topics.filter((t) => t.material_id === m.id).length;
                        return (
                          <option key={m.id} value={m.id}>
                            {m.title} ({count} topics)
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#091A3E] mb-1">
                      Public Title
                    </label>
                    <input
                      type="text"
                      value={pubTitle}
                      onChange={(e) => setPubTitle(e.target.value)}
                      maxLength={100}
                      placeholder={
                        materials.find((m) => m.id === selectedMaterialId)?.title ||
                        'e.g. Organic Chemistry Midterm Reviewer'
                      }
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0066CC] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#091A3E] mb-1">
                      Short Description (optional)
                    </label>
                    <textarea
                      value={pubDesc}
                      onChange={(e) => setPubDesc(e.target.value)}
                      rows={2}
                      maxLength={300}
                      placeholder="What does this deck cover? Any exam tips?"
                      className="w-full resize-none rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-[#0066CC] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#091A3E] mb-1">
                      Subject / Course Tag
                    </label>
                    <input
                      type="text"
                      value={pubTag}
                      onChange={(e) => setPubTag(e.target.value)}
                      maxLength={40}
                      placeholder="e.g. Biology, CS101, Calculus, Law"
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0066CC] focus:bg-white focus:outline-none"
                    />
                  </div>

                  {/* Visibility Selector */}
                  <div>
                    <label className="block text-xs font-bold text-[#091A3E] mb-1.5">
                      Who can see this deck?
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setPubVis('public')}
                        className={`btn-bouncy rounded-2xl p-3 border text-left cursor-pointer ${
                          pubVis === 'public'
                            ? 'bg-blue-50 border-[#0066CC] text-[#091A3E]'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-black">
                          <Globe className="w-4 h-4 text-[#0066CC]" /> Everyone
                        </div>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          Visible in Public Library
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPubVis('university')}
                        disabled={!mySchool}
                        className={`btn-bouncy rounded-2xl p-3 border text-left cursor-pointer disabled:opacity-45 ${
                          pubVis === 'university'
                            ? 'bg-blue-50 border-[#0066CC] text-[#091A3E]'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-black">
                          <GraduationCap className="w-4 h-4 text-[#0066CC]" /> My University
                        </div>
                        <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                          {mySchool || 'No school set'}
                        </p>
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={publishing}
                    className="btn-pill-ink w-full rounded-full py-3 text-sm font-extrabold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    {publishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    {publishing ? 'Publishing...' : 'Publish Deck'}
                  </button>
                </form>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* LIVE SHARED DECK STUDY VIEWER */}
      {viewingDeck && (
        <SharedDeckModal
          messageId={`community:${viewingDeck.id}`}
          deck={{ title: viewingDeck.title, topics: viewingDeck.topics }}
          sharedBy={viewingDeck.author}
          importing={importingId === viewingDeck.id}
          onImport={() => void handleImport(viewingDeck)}
          onOpenProfile={onOpenProfile}
          onClose={() => setViewingDeck(null)}
        />
      )}
    </div>
  );
};
