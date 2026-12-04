import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { MascotCompanion } from './MascotCompanion';

interface WelcomeModalProps {
  onJoin: (nickname: string) => Promise<void>;
  loading: boolean;
  error: string | null;
}

export const WelcomeModal: React.FC<WelcomeModalProps> = ({ onJoin, loading, error }) => {
  const [nickname, setNickname] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onJoin(nickname.trim() || 'Student');
  };

  return (
    <div className="min-h-screen bg-blueprint-dark overflow-x-hidden flex flex-col justify-between lg:justify-center">
      <div className="w-full max-w-5xl mx-auto flex-1 lg:flex-initial flex flex-col justify-between lg:grid lg:grid-cols-12 lg:items-center lg:gap-12 lg:px-8 lg:py-12">
        {/* Top / Left Deep Blueprint Hero */}
        <div className="lg:col-span-6 px-6 lg:px-8 pt-12 pb-10 lg:py-12 relative overflow-hidden rounded-none lg:rounded-[32px] lg:glass-strip">
          {/* Layered peeking study card edges on right */}
          <div className="absolute right-0 top-14 lg:top-10 flex items-center pointer-events-none select-none">
            <div className="w-4 h-36 rounded-l-2xl bg-[#FDE047] translate-x-1 shadow-lg" />
            <div className="w-4 h-36 rounded-l-2xl bg-[#38BDF8] -ml-1.5 shadow-lg" />
            <div className="w-5 h-36 rounded-l-2xl bg-[#2563EB] -ml-1.5 shadow-lg" />
          </div>

          <div className="relative z-10 pr-10">
            <div className="flex items-center gap-3 mb-7">
              <div className="w-10 h-10 rounded-full bg-white/12 p-1 flex items-center justify-center">
                <img src="/mascot.png" alt="Fey" className="w-full h-full object-contain" />
              </div>
              <span className="text-sm font-semibold tracking-tight text-blue-100/85">Blueprint</span>
            </div>

            <div className="mb-5">
              <MascotCompanion mood="idle" size="lg" />
            </div>

            <h1 className="text-4xl lg:text-5xl font-semibold tracking-[-0.03em] text-white leading-tight">
              Hey! I&apos;m Fey.
            </h1>
            <p className="mt-3 text-[15px] text-blue-100/80 leading-relaxed max-w-sm">
              Drop in your notes, then teach them out loud to me—we&apos;ll catch your gaps and lock everything in.
            </p>
          </div>
        </div>

        {/* Bottom / Right Lifted Crisp White Sheet */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-6 sheet-surface sheet-surface-desktop px-6 sm:px-8 pt-8 pb-10 lg:py-10 space-y-5"
        >
          <div>
            <h2 className="hidden lg:block text-xl font-semibold tracking-tight text-slate-900 mb-1">
              Open your study desk
            </h2>
            <label htmlFor="nickname-input" className="block text-[13px] font-semibold text-slate-600 mb-2">
              What should I call you?
            </label>
            <input
              id="nickname-input"
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="Your nickname"
              maxLength={32}
              autoFocus
              className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-4 py-3.5 text-base font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#0D2558] focus:bg-white focus:outline-none transition-colors"
            />
          </div>

          {error && (
            <p className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full btn-pill-ink rounded-full py-3.5 px-6 font-semibold text-[15px] flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            {loading ? 'Setting up...' : 'Continue'}
            <ArrowRight className="w-4 h-4" />
          </button>

          <p className="text-center text-xs text-slate-400">
            No password needed — Fey remembers you right on this device.
          </p>
        </form>
      </div>
    </div>
  );
};
