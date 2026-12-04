import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Loader2, Megaphone, Send, Sparkles, X } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { DevAnnouncement } from '../types';
import { DevBadge, UserAvatar } from './UserAvatar';

const DISPLAY_DURATION_MS = 10000; // Exactly 10 seconds on every user's screen

function playAnnouncementPing() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [659.25, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + idx * 0.09;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.11, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.5);
    });
  } catch {
    // ignore audio restrictions
  }
}

const TONE_STYLES: Record<
  DevAnnouncement['tone'],
  { bg: string; bar: string; badge: string; label: string }
> = {
  blueprint: {
    bg: 'from-[#091A3E] via-[#0D2558] to-[#0066CC] border-sky-300/40',
    bar: 'bg-sky-300',
    badge: 'bg-sky-400/20 text-sky-100',
    label: 'Blueprint Official',
  },
  alert: {
    bg: 'from-[#7F1D1D] via-[#B91C1C] to-[#DC2626] border-rose-300/45',
    bar: 'bg-amber-300',
    badge: 'bg-white/20 text-white',
    label: 'Important Alert',
  },
  celebrate: {
    bg: 'from-[#4C1D95] via-[#6D28D9] to-[#DB2777] border-pink-300/45',
    bar: 'bg-amber-300',
    badge: 'bg-amber-300/25 text-amber-100',
    label: 'Celebration',
  },
};

/* ============================================================================
 * 1. GLOBAL 10-SECOND LIVE ANNOUNCEMENT POP-UP (Polls for ALL logged-in users)
 * ============================================================================ */

interface DevAnnouncementListenerProps {
  active?: boolean;
  forcedAnnouncement?: DevAnnouncement | null;
}

export const DevAnnouncementListener: React.FC<DevAnnouncementListenerProps> = ({
  active = true,
  forcedAnnouncement = null,
}) => {
  const [visible, setVisible] = useState<DevAnnouncement | null>(null);
  const [remainingMs, setRemainingMs] = useState(DISPLAY_DURATION_MS);
  const seenIdsRef = useRef<Set<string>>(new Set());

  const showAnnouncement = (ann: DevAnnouncement) => {
    if (!ann || seenIdsRef.current.has(ann.id)) return;
    seenIdsRef.current.add(ann.id);
    setVisible(ann);
    setRemainingMs(DISPLAY_DURATION_MS);
    playAnnouncementPing();
  };

  // Show immediately when Dev broadcasts from this client
  useEffect(() => {
    if (forcedAnnouncement) {
      showAnnouncement(forcedAnnouncement);
    }
  }, [forcedAnnouncement]);

  // Poll every 4 seconds for new Dev broadcasts
  useEffect(() => {
    if (!active) return;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      api
        .getActiveAnnouncement()
        .then((res) => {
          if (res.announcement) showAnnouncement(res.announcement);
        })
        .catch(() => {});
    };
    check();
    const id = window.setInterval(check, 4000);
    return () => window.clearInterval(id);
  }, [active]);

  // Smooth 10-second countdown timer
  useEffect(() => {
    if (!visible) return;
    const start = Date.now();
    const tick = window.setInterval(() => {
      const left = Math.max(0, DISPLAY_DURATION_MS - (Date.now() - start));
      setRemainingMs(left);
      if (left <= 0) {
        window.clearInterval(tick);
        setVisible(null);
      }
    }, 80);
    return () => window.clearInterval(tick);
  }, [visible]);

  if (!visible) return null;

  const toneStyle = TONE_STYLES[visible.tone] || TONE_STYLES.blueprint;
  const pct = Math.max(0, Math.min(100, (remainingMs / DISPLAY_DURATION_MS) * 100));
  const secsLeft = Math.ceil(remainingMs / 1000);

  return createPortal(
    <div className="fixed top-4 inset-x-0 z-[10000] px-4 flex justify-center pointer-events-none">
      <div
        className={`animate-modal-pop pointer-events-auto relative w-full max-w-xl rounded-[26px] overflow-hidden bg-gradient-to-r ${toneStyle.bg} text-white border shadow-[0_24px_64px_rgba(4,12,34,0.6)]`}
      >
        <div className="p-4 sm:p-5 flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center shrink-0">
            {visible.tone === 'alert' ? (
              <AlertTriangle className="w-5 h-5 text-amber-300" />
            ) : visible.tone === 'celebrate' ? (
              <Sparkles className="w-5 h-5 text-amber-300" />
            ) : (
              <Megaphone className="w-5 h-5 text-sky-200" />
            )}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${toneStyle.badge}`}>
                Live Broadcast · {secsLeft}s
              </span>
              <div className="flex items-center gap-1.5">
                <UserAvatar
                  avatarUrl={visible.author.avatar_url}
                  name={visible.author.nickname}
                  size="xs"
                />
                <span className="text-xs font-bold text-white/90">{visible.author.nickname}</span>
                <DevBadge role="dev" darkSurface />
              </div>
            </div>

            <h3 className="text-base sm:text-lg font-black text-white mt-1 leading-snug">
              {visible.title}
            </h3>
            <p className="text-xs sm:text-sm text-white/90 mt-0.5 leading-relaxed whitespace-pre-wrap break-words">
              {visible.message}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setVisible(null)}
            aria-label="Dismiss announcement"
            className="btn-bouncy w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 10-second Shrinking Countdown Bar */}
        <div className="h-1.5 w-full bg-black/25">
          <div
            className={`h-full ${toneStyle.bar} transition-[width] duration-75 ease-linear`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </div>,
    document.body
  );
};

/* ============================================================================
 * 2. DEV BROADCAST COMPOSER MODAL (DEV-ONLY)
 * ============================================================================ */

interface DevAnnounceModalProps {
  onClose: () => void;
  onBroadcasted: (ann: DevAnnouncement) => void;
}

export const DevAnnounceModal: React.FC<DevAnnounceModalProps> = ({ onClose, onBroadcasted }) => {
  const [title, setTitle] = useState('Announcement from The Blueprint');
  const [message, setMessage] = useState('');
  const [tone, setTone] = useState<'blueprint' | 'alert' | 'celebrate'>('blueprint');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const { announcement } = await api.broadcastAnnouncement({
        title: title.trim() || 'Announcement',
        message: message.trim(),
        tone,
      });
      onBroadcasted(announcement);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send announcement.');
    } finally {
      setSending(false);
    }
  };

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-[9999] bg-[#06112B]/80 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="animate-modal-pop w-full max-w-md bg-white text-slate-900 rounded-[28px] p-5 shadow-2xl border border-slate-200 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#0D2558] text-sky-300 flex items-center justify-center">
              <Megaphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-[#091A3E]">Global Dev Announcement</h3>
              <p className="text-xs text-slate-500">
                Pops up on every active user&apos;s screen for 10 seconds
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-bouncy w-8 h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-[#091A3E] mb-1">Banner Style</label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'blueprint', label: 'Official' },
                  { id: 'alert', label: 'Alert' },
                  { id: 'celebrate', label: 'Celebrate' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTone(t.id)}
                  className={`btn-bouncy rounded-xl py-2 text-xs font-extrabold border cursor-pointer ${
                    tone === t.id
                      ? 'bg-[#0D2558] text-white border-[#0D2558]'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#091A3E] mb-1">Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={80}
              placeholder="Announcement title..."
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-[#0066CC] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#091A3E] mb-1">Message</label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={3}
              maxLength={400}
              required
              autoFocus
              placeholder="Type your global broadcast message..."
              className="w-full resize-none rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0066CC] focus:bg-white focus:outline-none"
            />
          </div>

          {error && (
            <p className="text-xs font-bold text-rose-600 bg-rose-50 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={!message.trim() || sending}
            className="btn-pill-ink w-full rounded-full py-3 text-sm font-extrabold inline-flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {sending ? 'Broadcasting...' : 'Broadcast to Everyone (10s)'}
          </button>
        </form>
      </div>
    </div>,
    document.body
  );
};
