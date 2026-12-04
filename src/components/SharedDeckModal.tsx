import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  Layers,
  RotateCw,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { PublicProfile, SharedDeckPayload } from '../types';
import { DevBadge, UserAvatar } from './UserAvatar';

interface SharedDeckModalProps {
  messageId: string;
  deck: SharedDeckPayload;
  sharedBy: PublicProfile;
  initialStudiers?: PublicProfile[];
  importing?: boolean;
  onImport: () => void;
  onOpenProfile?: (userId: string) => void;
  onClose: () => void;
}

export const SharedDeckModal: React.FC<SharedDeckModalProps> = ({
  messageId,
  deck,
  sharedBy,
  initialStudiers = [],
  importing = false,
  onImport,
  onOpenProfile,
  onClose,
}) => {
  const [mode, setMode] = useState<'cards' | 'notes'>('cards');
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [studiers, setStudiers] = useState<PublicProfile[]>(initialStudiers);

  // Live deck presence heartbeat while open; immediately leave on unmount/close
  useEffect(() => {
    let mounted = true;
    const ping = () => {
      api
        .updateSharedDeckPresence(messageId, true)
        .then((res) => {
          if (mounted) setStudiers(res.activeStudiers || []);
        })
        .catch(() => {});
    };
    ping();
    const interval = window.setInterval(ping, 10000);
    return () => {
      mounted = false;
      window.clearInterval(interval);
      void api.updateSharedDeckPresence(messageId, false).catch(() => {});
    };
  }, [messageId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (mode === 'cards' && e.key === 'ArrowRight') {
        setCardIdx((i) => Math.min(deck.topics.length - 1, i + 1));
        setFlipped(false);
      } else if (mode === 'cards' && e.key === 'ArrowLeft') {
        setCardIdx((i) => Math.max(0, i - 1));
        setFlipped(false);
      } else if (mode === 'cards' && e.key === ' ') {
        e.preventDefault();
        setFlipped((f) => !f);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, deck.topics.length, onClose]);

  const activeTopic = deck.topics[cardIdx] || deck.topics[0];

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-[9999] bg-[#06112B]/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="animate-modal-pop w-full max-w-2xl max-h-[90vh] bg-white text-slate-900 rounded-[28px] overflow-hidden shadow-2xl border border-slate-200 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#091A3E] via-[#0D2558] to-[#0066CC] text-white flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-sky-200 uppercase tracking-wider">
              <BookOpen className="w-3.5 h-3.5" />
              Shared Circle Deck · {deck.topics.length}{' '}
              {deck.topics.length === 1 ? 'topic' : 'topics'}
            </div>
            <h2 className="text-lg sm:text-xl font-black text-white mt-0.5 truncate">
              {deck.title}
            </h2>
            <p className="text-xs text-blue-200/85 mt-0.5">
              Shared by <span className="font-bold text-white">{sharedBy.nickname}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-bouncy w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live "Studying Now" Presence Strip */}
        <div className="px-5 py-2.5 bg-[#F2F7FF] border-b border-blue-100 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            <span className="text-xs font-extrabold text-[#0D2558] shrink-0 inline-flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-[#0066CC]" />
              Studying now ({studiers.length}):
            </span>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {studiers.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onOpenProfile?.(s.id)}
                  className="btn-bouncy inline-flex items-center gap-1.5 rounded-full bg-white border border-blue-200 pl-1 pr-2.5 py-0.5 text-[11px] font-bold text-[#091A3E] cursor-pointer shrink-0"
                >
                  <UserAvatar avatarUrl={s.avatar_url} name={s.nickname} size="xs" isOnline />
                  <span>{s.nickname}</span>
                  <DevBadge role={s.role} />
                </button>
              ))}
            </div>
          </div>

          {/* Mode Toggle + Import */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex bg-white border border-slate-200 p-0.5 rounded-full">
              <button
                type="button"
                onClick={() => setMode('cards')}
                className={`btn-bouncy rounded-full px-3 py-1 text-[11px] font-extrabold cursor-pointer ${
                  mode === 'cards' ? 'bg-[#0D2558] text-white' : 'text-slate-600'
                }`}
              >
                Flashcards
              </button>
              <button
                type="button"
                onClick={() => setMode('notes')}
                className={`btn-bouncy rounded-full px-3 py-1 text-[11px] font-extrabold cursor-pointer ${
                  mode === 'notes' ? 'bg-[#0D2558] text-white' : 'text-slate-600'
                }`}
              >
                All Notes
              </button>
            </div>
            <button
              type="button"
              disabled={importing}
              onClick={onImport}
              className="btn-pill-ink rounded-full px-3.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              {importing ? 'Saving...' : 'Save Copy'}
            </button>
          </div>
        </div>

        {/* Study Stage */}
        <div className="p-5 overflow-y-auto flex-1 bg-[#F8FBFF]">
          {mode === 'cards' && activeTopic ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#0066CC]" />
                  Card {cardIdx + 1} of {deck.topics.length}
                </span>
                <span className="text-[11px] text-[#0066CC]">Tap card or Space to flip</span>
              </div>

              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className={`btn-bouncy w-full min-h-[260px] rounded-[26px] p-6 sm:p-8 text-left flex flex-col justify-between transition-all shadow-md border cursor-pointer ${
                  flipped
                    ? 'bg-gradient-to-br from-[#091A3E] to-[#13357A] text-white border-sky-400/30'
                    : 'bg-white text-slate-900 border-blue-100 hover:border-sky-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                      flipped ? 'bg-sky-400/20 text-sky-200' : 'bg-blue-50 text-[#0066CC]'
                    }`}
                  >
                    {flipped ? 'Summary & Key Terms' : 'Topic Prompt'}
                  </span>
                  <RotateCw className={`w-4 h-4 ${flipped ? 'text-sky-300' : 'text-slate-400'}`} />
                </div>

                {!flipped ? (
                  <div className="my-6 text-center space-y-2">
                    <h3 className="text-xl sm:text-2xl font-black text-[#091A3E] leading-snug">
                      {activeTopic.title}
                    </h3>
                    <p className="text-xs font-semibold text-slate-500">
                      Try explaining this out loud, then tap to check the notes!
                    </p>
                  </div>
                ) : (
                  <div className="my-4 space-y-3">
                    <p className="text-sm sm:text-base font-medium leading-relaxed text-blue-50">
                      {activeTopic.summary}
                    </p>
                    {activeTopic.key_terms?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {activeTopic.key_terms.map((term) => (
                          <span
                            key={term}
                            className="rounded-full bg-white/15 border border-white/20 px-2.5 py-0.5 text-[11px] font-bold text-sky-100"
                          >
                            #{term}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="text-[11px] font-bold opacity-70 flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  {flipped ? 'Tap to flip back' : 'Tap to reveal answer'}
                </div>
              </button>

              {/* Prev / Next Controls */}
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={cardIdx === 0}
                  onClick={() => {
                    setCardIdx((i) => Math.max(0, i - 1));
                    setFlipped(false);
                  }}
                  className="btn-bouncy rounded-full bg-white border border-slate-200 px-4 py-2 text-xs font-extrabold text-slate-700 inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" /> Previous
                </button>

                <div className="flex items-center gap-1">
                  {deck.topics.slice(0, 10).map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        setCardIdx(i);
                        setFlipped(false);
                      }}
                      className={`h-2 rounded-full transition-all cursor-pointer ${
                        i === cardIdx ? 'w-6 bg-[#0066CC]' : 'w-2 bg-slate-300'
                      }`}
                    />
                  ))}
                </div>

                <button
                  type="button"
                  disabled={cardIdx >= deck.topics.length - 1}
                  onClick={() => {
                    setCardIdx((i) => Math.min(deck.topics.length - 1, i + 1));
                    setFlipped(false);
                  }}
                  className="btn-pill-ink rounded-full px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                >
                  Next <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {deck.topics.map((t, idx) => (
                <div
                  key={`${t.title}-${idx}`}
                  className="rounded-2xl bg-white border border-slate-200 p-4 space-y-2 shadow-2xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-blue-50 text-[#0066CC] text-xs font-black flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <h4 className="text-sm font-black text-[#091A3E]">{t.title}</h4>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">{t.summary}</p>
                  {t.key_terms?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {t.key_terms.map((term) => (
                        <span
                          key={term}
                          className="rounded-full bg-slate-100 text-slate-700 px-2.5 py-0.5 text-[11px] font-bold"
                        >
                          {term}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
