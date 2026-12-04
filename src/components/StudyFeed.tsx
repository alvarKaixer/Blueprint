import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Film,
  Globe,
  Heart,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Type,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  compressImageToDataUrl,
  formatRelativeTime,
  readFileAsDataUrl,
  renderTextWithLinks,
} from '../lib/mediaHelpers';
import type { FeedPost, PublicProfile, User, UserStory } from '../types';
import { DevBadge, RoleCheckmark, UserAvatar } from './UserAvatar';

const STORY_GRADIENTS = [
  { id: 'blueprint', label: 'Blueprint', css: 'from-[#0066CC] via-[#1D4ED8] to-[#0F172A]' },
  { id: 'sunset', label: 'Sunset', css: 'from-[#F97316] via-[#EC4899] to-[#7C3AED]' },
  { id: 'emerald', label: 'Matcha', css: 'from-[#059669] via-[#0D9488] to-[#0F172A]' },
  { id: 'violet', label: 'Midnight', css: 'from-[#4F46E5] via-[#7C3AED] to-[#1E1B4B]' },
  { id: 'gold', label: 'Golden', css: 'from-[#D97706] via-[#EA580C] to-[#7C2D12]' },
];

const STUDY_TAGS = [
  'Studying',
  'Coffee Break',
  'Exam Grind',
  'Notes Drop',
  'Small Win',
  'Campus Life',
];

function getGradientCss(id?: string): string {
  return STORY_GRADIENTS.find((g) => g.id === id)?.css || STORY_GRADIENTS[0].css;
}

/* ============================================================================
 * REUSABLE 24-HOUR STORIES BAR + CREATE STORY MODAL + FULLSCREEN VIEWER
 * Renders on BOTH the Home page and the Profile page!
 * ============================================================================ */

interface StoriesStripProps {
  user: User;
  stories: UserStory[];
  onStoryCreated: (story: UserStory) => void;
  onOpenProfile?: (userId: string) => void;
  onlyMine?: boolean;
  title?: string;
}

export const StoriesStrip: React.FC<StoriesStripProps> = ({
  user,
  stories,
  onStoryCreated,
  onOpenProfile,
  onlyMine = false,
  title,
}) => {
  const [composerOpen, setComposerOpen] = useState(false);
  const [storyMode, setStoryMode] = useState<'text' | 'image' | 'video'>('image');
  const [storyCaption, setStoryCaption] = useState('');
  const [storyMediaUrl, setStoryMediaUrl] = useState('');
  const [storyGradient, setStoryGradient] = useState('blueprint');
  const [storyBusy, setStoryBusy] = useState(false);
  const [storyError, setStoryError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Fullscreen Story Viewer state
  const [viewerGroupIdx, setViewerGroupIdx] = useState<number | null>(null);
  const [viewerItemIdx, setViewerItemIdx] = useState(0);

  // Group stories by user so each person has one ring (Instagram/FB style)
  const groupedStories = useMemo(() => {
    const filtered = onlyMine ? stories.filter((s) => s.user_id === user.id) : stories;
    const map = new Map<string, { author: UserStory['author']; items: UserStory[] }>();
    for (const s of filtered) {
      const existing = map.get(s.user_id);
      if (existing) {
        existing.items.push(s);
      } else {
        map.set(s.user_id, { author: s.author, items: [s] });
      }
    }
    const groups = Array.from(map.values());
    // Put current user's stories first if present
    groups.sort((a, b) => (a.author.id === user.id ? -1 : b.author.id === user.id ? 1 : 0));
    return groups;
  }, [stories, onlyMine, user.id]);

  const activeGroup = viewerGroupIdx !== null ? groupedStories[viewerGroupIdx] : null;
  const activeStory = activeGroup ? activeGroup.items[viewerItemIdx] : null;

  // Auto-advance photo/text stories every 6 seconds
  useEffect(() => {
    if (!activeStory || activeStory.media_type === 'video') return;
    const timer = window.setTimeout(() => {
      goNextStory();
    }, 6000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewerGroupIdx, viewerItemIdx, activeStory?.id]);

  // Keyboard controls (Escape to close, ArrowLeft/ArrowRight to navigate)
  useEffect(() => {
    if (!activeStory) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setViewerGroupIdx(null);
      else if (e.key === 'ArrowRight') goNextStory();
      else if (e.key === 'ArrowLeft') goPrevStory();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStory?.id, viewerGroupIdx, viewerItemIdx]);

  const goNextStory = () => {
    if (viewerGroupIdx === null || !activeGroup) return;
    if (viewerItemIdx < activeGroup.items.length - 1) {
      setViewerItemIdx((i) => i + 1);
    } else if (viewerGroupIdx < groupedStories.length - 1) {
      setViewerGroupIdx((g) => (g !== null ? g + 1 : null));
      setViewerItemIdx(0);
    } else {
      setViewerGroupIdx(null);
      setViewerItemIdx(0);
    }
  };

  const goPrevStory = () => {
    if (viewerGroupIdx === null) return;
    if (viewerItemIdx > 0) {
      setViewerItemIdx((i) => i - 1);
    } else if (viewerGroupIdx > 0) {
      const prevGroup = groupedStories[viewerGroupIdx - 1];
      setViewerGroupIdx(viewerGroupIdx - 1);
      setViewerItemIdx(Math.max(0, prevGroup.items.length - 1));
    }
  };

  const handleStoryFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStoryError('');
    try {
      if (file.type.startsWith('image/')) {
        const compressed = await compressImageToDataUrl(file, 1080, 0.82);
        setStoryMode('image');
        setStoryMediaUrl(compressed);
      } else if (file.type.startsWith('video/')) {
        const dataUrl = await readFileAsDataUrl(file, 7 * 1024 * 1024);
        setStoryMode('video');
        setStoryMediaUrl(dataUrl);
      } else {
        setStoryError('Please pick a photo or short video for your story.');
      }
    } catch (err) {
      setStoryError(err instanceof Error ? err.message : 'Could not load that file.');
    }
  };

  const handlePublishStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (storyMode === 'text' && !storyCaption.trim()) {
      setStoryError('Write something for your text story!');
      return;
    }
    if (storyMode !== 'text' && !storyMediaUrl) {
      setStoryError('Choose a photo or short video first!');
      return;
    }
    setStoryBusy(true);
    setStoryError('');
    try {
      const res = await api.createStory({
        mediaType: storyMode,
        mediaUrl: storyMode === 'text' ? '' : storyMediaUrl,
        caption: storyCaption.trim(),
        bgGradient: storyGradient,
      });
      onStoryCreated(res.story);
      setComposerOpen(false);
      setStoryCaption('');
      setStoryMediaUrl('');
    } catch (err) {
      setStoryError(err instanceof Error ? err.message : 'Could not publish story.');
    } finally {
      setStoryBusy(false);
    }
  };

  return (
    <>
      <div className="bg-white rounded-[24px] p-4 shadow-[0_6px_24px_rgba(0,102,204,0.06)] border border-[#E5EEFB]">
        {title && (
          <div className="flex items-center justify-between mb-3 px-0.5">
            <h3 className="text-[13px] font-black uppercase tracking-wider text-slate-400">
              {title}
            </h3>
            <span className="text-[11px] font-bold text-[#0066CC]">24h Stories</span>
          </div>
        )}

        <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pb-1">
          {/* Add Story Button */}
          <button
            type="button"
            onClick={() => {
              setStoryError('');
              setComposerOpen(true);
            }}
            className="btn-bouncy shrink-0 flex flex-col items-center gap-1.5 group w-[70px] cursor-pointer"
          >
            <div className="relative w-16 h-16 rounded-full p-[2.5px] bg-gradient-to-tr from-[#0066CC] via-[#38BDF8] to-[#818CF8] shadow-sm group-hover:scale-105 transition-transform">
              <div className="w-full h-full rounded-full bg-white p-[2px] flex items-center justify-center overflow-hidden">
                <UserAvatar avatarUrl={user.avatar_url} name={user.nickname} size="lg" />
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[#0066CC] text-white border-2 border-white flex items-center justify-center shadow">
                <Plus className="w-3.5 h-3.5 stroke-[3]" />
              </span>
            </div>
            <span className="text-[11px] font-bold text-slate-700 truncate w-full text-center">
              Your Story
            </span>
          </button>

          {/* Active Story Rings */}
          {groupedStories.map((group, idx) => {
            const isMine = group.author.id === user.id;
            return (
              <button
                key={group.author.id}
                type="button"
                onClick={() => {
                  setViewerGroupIdx(idx);
                  setViewerItemIdx(0);
                }}
                className="btn-bouncy shrink-0 flex flex-col items-center gap-1.5 group w-[70px] cursor-pointer"
              >
                <div className="relative w-16 h-16 rounded-full p-[2.5px] bg-gradient-to-tr from-[#F97316] via-[#EC4899] to-[#0066CC] shadow-sm group-hover:scale-105 transition-transform">
                  <div className="w-full h-full rounded-full bg-white p-[2px] flex items-center justify-center overflow-hidden">
                    <UserAvatar
                      avatarUrl={group.author.avatar_url}
                      name={group.author.nickname}
                      size="lg"
                    />
                  </div>
                  {group.items.length > 1 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-slate-900 text-white text-[9px] font-black flex items-center justify-center border border-white">
                      {group.items.length}
                    </span>
                  )}
                </div>
                <span className="inline-flex items-center justify-center gap-0.5 max-w-full">
                  <span className="text-[11px] font-bold text-slate-700 truncate">
                    {isMine ? 'My Story' : group.author.nickname}
                  </span>
                  <RoleCheckmark role={group.author.role} className="w-3 h-3" />
                </span>
              </button>
            );
          })}

          {groupedStories.length === 0 && (
            <div className="flex-1 min-w-[180px] rounded-2xl bg-[#F4F8FF] border border-dashed border-blue-200 px-3.5 py-2.5">
              <p className="text-[12px] font-bold text-slate-700">Share your study moment!</p>
              <p className="text-[11px] text-slate-500">
                Post a 24h photo, clip, or status for your friends.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* CREATE STORY MODAL (Portaled to document.body so it sits cleanly above all nav/transforms) */}
      {composerOpen &&
        createPortal(
          <div
            className="animate-backdrop-in fixed inset-0 z-[9999] bg-[#040B1C]/80 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setComposerOpen(false)}
          >
            <div
              className="animate-modal-pop w-full max-w-md bg-white rounded-[28px] p-5 shadow-2xl border border-slate-100 max-h-[92vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-[18px] font-black text-slate-900">Share a Story</h3>
                <p className="text-[12px] text-slate-500">Visible to everyone for 24 hours</p>
              </div>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center hover:bg-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mode tabs */}
            <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-2xl mb-4">
              <button
                type="button"
                onClick={() => {
                  setStoryMode('image');
                  fileInputRef.current?.click();
                }}
                className={`py-2 rounded-xl text-[12px] font-extrabold flex items-center justify-center gap-1.5 transition-all ${
                  storyMode === 'image' ? 'bg-white text-[#0066CC] shadow-sm' : 'text-slate-600'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" /> Photo
              </button>
              <button
                type="button"
                onClick={() => {
                  setStoryMode('video');
                  fileInputRef.current?.click();
                }}
                className={`py-2 rounded-xl text-[12px] font-extrabold flex items-center justify-center gap-1.5 transition-all ${
                  storyMode === 'video' ? 'bg-white text-[#0066CC] shadow-sm' : 'text-slate-600'
                }`}
              >
                <Film className="w-3.5 h-3.5" /> Video
              </button>
              <button
                type="button"
                onClick={() => {
                  setStoryMode('text');
                  setStoryMediaUrl('');
                }}
                className={`py-2 rounded-xl text-[12px] font-extrabold flex items-center justify-center gap-1.5 transition-all ${
                  storyMode === 'text' ? 'bg-white text-[#0066CC] shadow-sm' : 'text-slate-600'
                }`}
              >
                <Type className="w-3.5 h-3.5" /> Text
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/mp4,video/webm,video/quicktime"
              className="hidden"
              onChange={handleStoryFilePick}
            />

            <form onSubmit={handlePublishStory} className="space-y-3.5">
              {/* Live 9:16 Preview Card */}
              <div
                className={`relative w-full aspect-[9/12] max-h-[340px] rounded-[22px] overflow-hidden bg-gradient-to-br ${getGradientCss(
                  storyGradient
                )} flex items-center justify-center p-5 text-white shadow-inner`}
              >
                {storyMode === 'image' && storyMediaUrl ? (
                  <img
                    src={storyMediaUrl}
                    alt="Story preview"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                ) : storyMode === 'video' && storyMediaUrl ? (
                  <video
                    src={storyMediaUrl}
                    controls
                    playsInline
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                ) : storyMode === 'text' ? (
                  <p className="text-center text-[20px] font-black leading-snug drop-shadow-md break-words max-w-full">
                    {storyCaption.trim() || 'Type your study status below...'}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex flex-col items-center gap-2 text-white/90 hover:text-white"
                  >
                    <div className="w-14 h-14 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center">
                      <Plus className="w-7 h-7" />
                    </div>
                    <span className="text-[13px] font-extrabold">Tap to choose a photo or video</span>
                    <span className="text-[11px] text-white/75">Videos up to 7 MB</span>
                  </button>
                )}

                {storyMode !== 'text' && storyCaption.trim() && (
                  <div className="absolute bottom-3 inset-x-3 bg-black/55 backdrop-blur-sm rounded-2xl px-3.5 py-2 text-[13px] font-bold text-white text-center">
                    {storyCaption}
                  </div>
                )}
              </div>

              {storyMode === 'text' && (
                <div className="flex items-center justify-center gap-2">
                  {STORY_GRADIENTS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setStoryGradient(g.id)}
                      className={`w-8 h-8 rounded-full bg-gradient-to-br ${g.css} transition-transform ${
                        storyGradient === g.id ? 'ring-2 ring-offset-2 ring-[#0066CC] scale-110' : ''
                      }`}
                      title={g.label}
                    />
                  ))}
                </div>
              )}

              <input
                type="text"
                value={storyCaption}
                onChange={(e) => setStoryCaption(e.target.value)}
                maxLength={220}
                placeholder={
                  storyMode === 'text'
                    ? "What's your study vibe right now?"
                    : 'Add a caption (optional)...'
                }
                className="w-full rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3 text-[14px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
              />

              {storyError && (
                <p className="text-[12px] font-bold text-rose-600 bg-rose-50 rounded-xl px-3 py-2">
                  {storyError}
                </p>
              )}

              <button
                type="submit"
                disabled={storyBusy}
                className="btn-bouncy w-full py-3.5 rounded-full bg-[#0066CC] text-white text-[14px] font-extrabold shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 disabled:opacity-50 hover:bg-[#0052A3] transition-colors cursor-pointer"
              >
                {storyBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                Share to Story
              </button>
            </form>
          </div>
        </div>,
          document.body
        )}

      {/* FULLSCREEN INSTAGRAM / FACEBOOK-STYLE STORY VIEWER (Portaled to document.body!) */}
      {activeGroup &&
        activeStory &&
        createPortal(
          <div
            className="animate-backdrop-in fixed inset-0 z-[9999] bg-[#050B18]/94 backdrop-blur-xl flex items-center justify-center p-3 sm:p-6"
            onClick={() => setViewerGroupIdx(null)}
          >
            {/* Top-left Brand Pill & Top-right Close on Desktop */}
            <div className="hidden sm:flex items-center gap-2 fixed top-5 left-6 z-30">
              <img
                src="/avatars/fey-blue-smile.png"
                alt="The Blueprint"
                className="w-8 h-8 rounded-full object-cover border border-white/25"
              />
              <span className="text-sm font-bold text-white tracking-tight">The Blueprint Stories</span>
            </div>
            <button
              type="button"
              onClick={() => setViewerGroupIdx(null)}
              aria-label="Close stories"
              className="hidden sm:flex fixed top-5 right-6 z-30 w-10 h-10 rounded-full bg-white/12 hover:bg-white/22 text-white items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Outer Desktop Prev Button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goPrevStory();
              }}
              aria-label="Previous story"
              className="hidden sm:flex w-11 h-11 rounded-full bg-white/12 hover:bg-white/25 text-white items-center justify-center mr-4 transition-colors cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>

            {/* Centered 9:16 Story Stage */}
            <div
              key={activeStory.id}
              className={`animate-modal-pop relative w-full max-w-[430px] h-[88vh] max-h-[780px] rounded-[28px] overflow-hidden bg-gradient-to-br ${getGradientCss(
                activeStory.bg_gradient
              )} shadow-[0_28px_80px_rgba(0,0,0,0.75)] border border-white/15 flex flex-col justify-between`}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Ambient Blurred Backdrop for Photos so object-contain looks edge-to-edge */}
              {activeStory.media_type === 'image' && activeStory.media_url && (
                <img
                  src={activeStory.media_url}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-45"
                />
              )}

              {/* Top Progress Bars + Author Header */}
              <div className="relative z-20 p-4 pb-6 bg-gradient-to-b from-black/75 via-black/35 to-transparent">
                <div className="flex gap-1.5 mb-3">
                  {activeGroup.items.map((item, idx) => (
                    <div key={item.id} className="h-1 flex-1 rounded-full bg-white/30 overflow-hidden">
                      <div
                        className={`h-full bg-white transition-all duration-300 ${
                          idx <= viewerItemIdx ? 'w-full' : 'w-0'
                        }`}
                      />
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenProfile) {
                        setViewerGroupIdx(null);
                        onOpenProfile(activeGroup.author.id);
                      }
                    }}
                    className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-90 cursor-pointer"
                  >
                    <UserAvatar
                      avatarUrl={activeGroup.author.avatar_url}
                      name={activeGroup.author.nickname}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[13px] font-extrabold text-white truncate drop-shadow-xs">
                          {activeGroup.author.nickname}
                        </span>
                        <DevBadge role={activeGroup.author.role} darkSurface />
                        <span className="text-[11px] font-semibold text-white/80">
                          {formatRelativeTime(activeStory.created_at)}
                        </span>
                      </div>
                      {activeGroup.author.institution && (
                        <p className="text-[10px] font-semibold text-white/80 truncate">
                          {activeGroup.author.institution}
                        </p>
                      )}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewerGroupIdx(null)}
                    className="w-8 h-8 rounded-full bg-black/45 text-white flex items-center justify-center hover:bg-black/70 cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Media or Text Body (object-contain so images NEVER get cropped!) */}
              <div className="relative z-10 flex-1 flex items-center justify-center overflow-hidden px-1">
                {activeStory.media_type === 'image' && activeStory.media_url ? (
                  <img
                    src={activeStory.media_url}
                    alt="Story"
                    className="max-w-full max-h-full object-contain rounded-xl shadow-lg"
                  />
                ) : activeStory.media_type === 'video' && activeStory.media_url ? (
                  <video
                    src={activeStory.media_url}
                    autoPlay
                    playsInline
                    controls
                    onEnded={goNextStory}
                    className="w-full h-full object-contain bg-black/80"
                  />
                ) : (
                  <div className="px-7 text-center">
                    <p className="text-[24px] font-black text-white leading-snug drop-shadow-md">
                      {activeStory.caption}
                    </p>
                  </div>
                )}
              </div>

              {/* Mobile Tap Left / Right Navigation inside card */}
              <button
                type="button"
                onClick={goPrevStory}
                aria-label="Previous story"
                className="sm:hidden absolute left-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/40 text-white flex items-center justify-center hover:bg-black/60"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={goNextStory}
                aria-label="Next story"
                className="sm:hidden absolute right-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/40 text-white flex items-center justify-center hover:bg-black/60"
              >
                <ChevronRight className="w-5 h-5" />
              </button>

              {/* Bottom Caption for Photo/Video */}
              {activeStory.media_type !== 'text' && activeStory.caption ? (
                <div className="relative z-20 px-4 py-3.5 bg-gradient-to-t from-black/85 via-black/55 to-transparent">
                  <p className="text-[14px] font-bold text-white text-center drop-shadow">
                    {activeStory.caption}
                  </p>
                </div>
              ) : (
                <div className="h-4" />
              )}
            </div>

            {/* Outer Desktop Next Button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goNextStory();
              }}
              aria-label="Next story"
              className="hidden sm:flex w-11 h-11 rounded-full bg-white/12 hover:bg-white/25 text-white items-center justify-center ml-4 transition-colors cursor-pointer shrink-0"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          </div>,
          document.body
        )}
    </>
  );
};

/* ============================================================================
 * FACEBOOK / INSTAGRAM-STYLE HOME SOCIAL STUDY FEED
 * ============================================================================ */

interface StudyFeedProps {
  user: User;
  stories: UserStory[];
  onStoryCreated: (story: UserStory) => void;
  onOpenProfile?: (userId: string) => void;
}

export const StudyFeed: React.FC<StudyFeedProps> = ({
  user,
  stories,
  onStoryCreated,
  onOpenProfile,
}) => {
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [caption, setCaption] = useState('');
  const [studyTag, setStudyTag] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'friends'>('public');
  const [mediaType, setMediaType] = useState<'none' | 'image' | 'video'>('none');
  const [mediaUrl, setMediaUrl] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState('');

  const viewerIsDev =
    String(user.role || '').toLowerCase() === 'dev' ||
    String(user.username || '').toLowerCase() === 'kaixeralvar';

  const [openComments, setOpenComments] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentSending, setCommentSending] = useState<Record<string, boolean>>({});
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [likesModalUsers, setLikesModalUsers] = useState<PublicProfile[] | null>(null);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const loadPosts = async () => {
    try {
      const res = await api.getFeedPosts();
      setPosts(res.posts);
    } catch {
      // keep existing posts
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPosts();
  }, []);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const compressed = await compressImageToDataUrl(file, 1280, 0.84);
      setMediaType('image');
      setMediaUrl(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load that photo.');
    }
  };

  const handleVideoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const dataUrl = await readFileAsDataUrl(file, 8 * 1024 * 1024);
      setMediaType('video');
      setMediaUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load that video.');
    }
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caption.trim() && mediaType === 'none') return;
    setPosting(true);
    setError('');
    try {
      const res = await api.createFeedPost({
        caption: caption.trim(),
        mediaType,
        mediaUrl,
        studyTag,
        visibility,
      });
      setPosts((prev) => [res.post, ...prev]);
      setCaption('');
      setStudyTag('');
      setMediaType('none');
      setMediaUrl('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish post.');
    } finally {
      setPosting(false);
    }
  };

  const handleToggleLike = async (postId: string) => {
    const meProfile: PublicProfile = {
      id: user.id,
      username: user.username,
      nickname: user.nickname,
      avatar_url: user.avatar_url || '',
      role: user.role,
      institution: user.institution,
      xp: user.xp || 0,
      battles_won: user.battles_won || 0,
      level: 1,
      rankTitle: 'Student',
    };
    // Optimistic update
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        const nextLiked = !p.likedByMe;
        const currentList = p.likedBy || [];
        const nextList = nextLiked
          ? [meProfile, ...currentList.filter((u) => u.id !== user.id)]
          : currentList.filter((u) => u.id !== user.id);
        return {
          ...p,
          likedByMe: nextLiked,
          likesCount: Math.max(0, p.likesCount + (nextLiked ? 1 : -1)),
          likedBy: nextList,
        };
      })
    );
    try {
      await api.togglePostLike(postId);
    } catch {
      void loadPosts();
    }
  };

  const handleAddComment = async (postId: string) => {
    const text = (commentDrafts[postId] || '').trim();
    if (!text) return;
    setCommentSending((prev) => ({ ...prev, [postId]: true }));
    try {
      const res = await api.addPostComment(postId, text);
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, comments: [...p.comments, res.comment] } : p))
      );
      setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
      setOpenComments((prev) => ({ ...prev, [postId]: true }));
    } catch {
      // ignore
    } finally {
      setCommentSending((prev) => ({ ...prev, [postId]: false }));
    }
  };

  const handleDeletePost = async (postId: string) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    try {
      await api.deleteFeedPost(postId);
    } catch {
      void loadPosts();
    }
  };

  return (
    <div className="space-y-4">
      {/* 24-Hour Stories Bar */}
      <StoriesStrip
        user={user}
        stories={stories}
        onStoryCreated={onStoryCreated}
        onOpenProfile={onOpenProfile}
      />

      {/* Post Composer Card */}
      <form
        onSubmit={handleCreatePost}
        className="bg-white rounded-[24px] p-4 shadow-[0_6px_24px_rgba(0,102,204,0.06)] border border-[#E5EEFB] space-y-3"
      >
        <div className="flex items-start gap-3">
          <UserAvatar avatarUrl={user.avatar_url} name={user.nickname} size="md" />
          <textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            rows={2}
            maxLength={1200}
            placeholder={`Share your day or study session, ${user.nickname}...`}
            className="flex-1 resize-none rounded-2xl bg-[#F4F8FF] border border-[#E2ECF9] px-3.5 py-2.5 text-[14px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
          />
        </div>

        {/* Study / Mood Tag Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {STUDY_TAGS.map((tag) => {
            const active = studyTag === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setStudyTag(active ? '' : tag)}
                className={`btn-bouncy shrink-0 px-2.5 py-1 rounded-full text-[11px] font-extrabold cursor-pointer ${
                  active
                    ? 'bg-[#0066CC] text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-blue-50 hover:text-[#0066CC]'
                }`}
              >
                #{tag.replace(/\s+/g, '')}
              </button>
            );
          })}
        </div>

        {/* Media Preview */}
        {mediaType !== 'none' && mediaUrl && (
          <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-200">
            {mediaType === 'image' ? (
              <img src={mediaUrl} alt="Upload preview" className="w-full max-h-80 object-cover" />
            ) : (
              <video src={mediaUrl} controls playsInline className="w-full max-h-80 object-contain" />
            )}
            <button
              type="button"
              onClick={() => {
                setMediaType('none');
                setMediaUrl('');
              }}
              className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-black/65 text-white flex items-center justify-center hover:bg-black"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {error && (
          <p className="text-[12px] font-bold text-rose-600 bg-rose-50 rounded-xl px-3 py-2">
            {error}
          </p>
        )}

        {/* Composer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handlePhotoSelect}
            />
            <input
              ref={videoInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              className="hidden"
              onChange={handleVideoSelect}
            />
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className="btn-bouncy px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 text-[12px] font-extrabold flex items-center gap-1.5 hover:bg-emerald-100 cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5" /> Photo
            </button>
            <button
              type="button"
              onClick={() => videoInputRef.current?.click()}
              className="btn-bouncy px-3 py-1.5 rounded-full bg-violet-50 text-violet-700 text-[12px] font-extrabold flex items-center gap-1.5 hover:bg-violet-100 cursor-pointer"
            >
              <Film className="w-3.5 h-3.5" /> Video
            </button>

            {/* Visibility Switcher: Everyone vs Friends Only */}
            <div className="inline-flex items-center rounded-full bg-slate-100 p-0.5 border border-slate-200/80">
              <button
                type="button"
                onClick={() => setVisibility('public')}
                className={`btn-bouncy px-2.5 py-1 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${
                  visibility === 'public'
                    ? 'bg-white text-[#0D2558] shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <Globe className="w-3 h-3" /> Everyone
              </button>
              <button
                type="button"
                onClick={() => setVisibility('friends')}
                className={`btn-bouncy px-2.5 py-1 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${
                  visibility === 'friends'
                    ? 'bg-[#0066CC] text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <Users className="w-3 h-3" /> Friends
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={posting || (!caption.trim() && mediaType === 'none')}
            className="btn-bouncy px-5 py-2 rounded-full bg-[#0066CC] text-white text-[13px] font-extrabold shadow-md shadow-blue-500/20 flex items-center gap-1.5 disabled:opacity-45 hover:bg-[#0052A3] cursor-pointer"
          >
            {posting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Post
          </button>
        </div>
      </form>

      {/* Feed Stream */}
      {loading ? (
        <div className="bg-white rounded-[24px] p-8 text-center border border-[#E5EEFB]">
          <Loader2 className="w-6 h-6 animate-spin text-[#0066CC] mx-auto mb-2" />
          <p className="text-[13px] font-bold text-slate-500">Loading your campus feed...</p>
        </div>
      ) : posts.length === 0 ? (
        <div className="bg-white rounded-[24px] p-7 text-center border border-[#E5EEFB] shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-[#0066CC] flex items-center justify-center mx-auto mb-3">
            <Sparkles className="w-6 h-6" />
          </div>
          <h3 className="text-[16px] font-black text-slate-900">Your Blueprint Feed is ready!</h3>
          <p className="text-[13px] text-slate-500 mt-1 max-w-xs mx-auto">
            Post a photo of your desk, a quick study clip, or share what you're reviewing today.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => {
            const isMine = post.user_id === user.id;
            const commentsVisible = Boolean(openComments[post.id]);
            return (
              <article
                key={post.id}
                className="animate-screen-blur bg-white rounded-[24px] overflow-hidden shadow-[0_6px_24px_rgba(0,102,204,0.06)] border border-[#E5EEFB]"
              >
                {/* Author Header (Clickable to open User Profile Modal!) */}
                <div className="flex items-center justify-between px-4 pt-4 pb-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenProfile?.(post.author.id)}
                    className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <UserAvatar
                      avatarUrl={post.author.avatar_url}
                      name={post.author.nickname}
                      size="md"
                      isOnline={post.author.is_online}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[14px] font-extrabold text-slate-900 hover:underline truncate">
                          {post.author.nickname}
                        </span>
                        <DevBadge role={post.author.role} />
                        {post.study_tag && (
                          <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#0066CC] text-[10px] font-extrabold">
                            #{post.study_tag.replace(/\s+/g, '')}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-semibold text-slate-400 truncate flex items-center gap-1">
                        <span className="truncate">
                          {post.author.institution ||
                            (post.author.username ? `@${post.author.username}` : 'Student')}
                        </span>
                        <span>· {formatRelativeTime(post.created_at)} ·</span>
                        {post.visibility === 'friends' ? (
                          <span className="inline-flex items-center gap-0.5 text-[#0066CC]">
                            <Users className="w-3 h-3" /> Friends
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5">
                            <Globe className="w-3 h-3" /> Everyone
                          </span>
                        )}
                      </p>
                    </div>
                  </button>

                  {(isMine || viewerIsDev) && (
                    <button
                      type="button"
                      onClick={() => handleDeletePost(post.id)}
                      title={isMine ? 'Delete post' : 'Delete post (Dev)'}
                      className="w-8 h-8 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Caption */}
                {post.caption && (
                  <p className="px-4 pb-3 text-[14px] leading-relaxed text-slate-800 whitespace-pre-wrap break-words">
                    {renderTextWithLinks(post.caption)}
                  </p>
                )}

                {/* Photo / Video */}
                {post.media_type === 'image' && post.media_url && (
                  <button
                    type="button"
                    onClick={() => setLightboxImage(post.media_url)}
                    className="block w-full bg-slate-100 overflow-hidden"
                  >
                    <img
                      src={post.media_url}
                      alt="Study post"
                      className="w-full max-h-[460px] object-cover hover:opacity-95 transition-opacity"
                    />
                  </button>
                )}
                {post.media_type === 'video' && post.media_url && (
                  <div className="w-full bg-black">
                    <video
                      src={post.media_url}
                      controls
                      playsInline
                      className="w-full max-h-[460px] object-contain mx-auto"
                    />
                  </div>
                )}

                {/* Action Bar: Like, Liked By list & Comment */}
                <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-slate-100">
                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleLike(post.id)}
                        className={`btn-bouncy flex items-center gap-1.5 text-[13px] font-extrabold cursor-pointer ${
                          post.likedByMe ? 'text-rose-500' : 'text-slate-500 hover:text-rose-500'
                        }`}
                      >
                        <Heart
                          className={`w-4.5 h-4.5 ${post.likedByMe ? 'fill-rose-500 text-rose-500' : ''}`}
                        />
                        <span>{post.likesCount > 0 ? post.likesCount : 'Like'}</span>
                      </button>
                      {post.likesCount > 0 && (post.likedBy?.length || 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => setLikesModalUsers(post.likedBy || [])}
                          className="text-[11px] font-bold text-slate-400 hover:text-[#0066CC] hover:underline cursor-pointer"
                        >
                          · See who liked
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setOpenComments((prev) => ({ ...prev, [post.id]: !prev[post.id] }))
                      }
                      className="btn-bouncy flex items-center gap-1.5 text-[13px] font-extrabold text-slate-500 hover:text-[#0066CC] cursor-pointer"
                    >
                      <MessageCircle className="w-4.5 h-4.5" />
                      <span>
                        {post.comments.length > 0 ? `${post.comments.length} Comments` : 'Comment'}
                      </span>
                    </button>
                  </div>

                  {/* Overlapping Mini-Avatars of Likers */}
                  {post.likedBy && post.likedBy.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setLikesModalUsers(post.likedBy || [])}
                      title="View everyone who liked this post"
                      className="flex items-center -space-x-1.5 hover:opacity-85 cursor-pointer"
                    >
                      {post.likedBy.slice(0, 3).map((liker) => (
                        <UserAvatar
                          key={liker.id}
                          avatarUrl={liker.avatar_url}
                          name={liker.nickname}
                          size="xs"
                        />
                      ))}
                    </button>
                  )}
                </div>

                {/* Collapsible Comments Section */}
                {commentsVisible && (
                  <div className="px-4 pb-4 pt-2 bg-[#F8FBFF] border-t border-slate-100 space-y-2.5">
                    {post.comments.map((c) => (
                      <div key={c.id} className="flex items-start gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenProfile?.(c.author.id)}
                          className="shrink-0 cursor-pointer hover:opacity-90"
                        >
                          <UserAvatar
                            avatarUrl={c.author.avatar_url}
                            name={c.author.nickname}
                            size="xs"
                          />
                        </button>
                        <div className="flex-1 bg-white rounded-2xl px-3 py-2 border border-slate-100">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenProfile?.(c.author.id)}
                              className="text-[12px] font-extrabold text-slate-900 hover:underline cursor-pointer"
                            >
                              {c.author.nickname}
                            </button>
                            <DevBadge role={c.author.role} />
                            <span className="text-[10px] text-slate-400">
                              {formatRelativeTime(c.created_at)}
                            </span>
                          </div>
                          <p className="text-[13px] text-slate-700 mt-0.5 break-words">
                            {renderTextWithLinks(c.content)}
                          </p>
                        </div>
                      </div>
                    ))}

                    <div className="flex items-center gap-2 pt-1">
                      <UserAvatar avatarUrl={user.avatar_url} name={user.nickname} size="xs" />
                      <input
                        type="text"
                        value={commentDrafts[post.id] || ''}
                        onChange={(e) =>
                          setCommentDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddComment(post.id);
                          }
                        }}
                        placeholder="Write a comment..."
                        className="flex-1 rounded-full bg-white border border-slate-200 px-3.5 py-2 text-[13px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0066CC]"
                      />
                      <button
                        type="button"
                        disabled={commentSending[post.id] || !(commentDrafts[post.id] || '').trim()}
                        onClick={() => handleAddComment(post.id)}
                        className="w-8 h-8 rounded-full bg-[#0066CC] text-white flex items-center justify-center disabled:opacity-40"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* "Liked By" Users Modal (Portaled to document.body) */}
      {likesModalUsers &&
        createPortal(
          <div
            className="animate-backdrop-in fixed inset-0 z-[9999] bg-[#040B1C]/80 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setLikesModalUsers(null)}
          >
            <div
              className="animate-modal-pop w-full max-w-sm bg-white text-slate-900 rounded-[26px] overflow-hidden shadow-2xl border border-slate-200 max-h-[75vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Heart className="w-4 h-4 fill-rose-500 text-rose-500" />
                  <h3 className="text-sm font-black text-[#091A3E]">
                    Liked by ({likesModalUsers.length})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setLikesModalUsers(null)}
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 overflow-y-auto space-y-2">
                {likesModalUsers.map((liker) => (
                  <button
                    key={liker.id}
                    type="button"
                    onClick={() => {
                      setLikesModalUsers(null);
                      onOpenProfile?.(liker.id);
                    }}
                    className="w-full text-left rounded-2xl hover:bg-[#F4F8FF] p-2.5 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <UserAvatar
                      avatarUrl={liker.avatar_url}
                      name={liker.nickname}
                      size="sm"
                      isOnline={liker.is_online}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-extrabold text-[#091A3E] truncate">
                          {liker.nickname}
                        </span>
                        <DevBadge role={liker.role} />
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">
                        {liker.username ? `@${liker.username}` : 'Student'}
                        {liker.institution ? ` · ${liker.institution}` : ''}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Photo Lightbox (Portaled to document.body) */}
      {lightboxImage &&
        createPortal(
          <div
            className="animate-backdrop-in fixed inset-0 z-[9999] bg-[#040B1C]/92 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setLightboxImage(null)}
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              className="btn-bouncy absolute top-5 right-5 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={lightboxImage}
              alt="Full view"
              className="animate-modal-pop max-w-full max-h-[88vh] rounded-2xl object-contain shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            />
          </div>,
          document.body
        )}
    </div>
  );
};
