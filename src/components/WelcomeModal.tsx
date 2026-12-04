import React, { useState } from 'react';
import { ArrowRight, AtSign, Eye, EyeOff, Lock, User as UserIcon } from 'lucide-react';
import { MascotCompanion } from './MascotCompanion';
import { BlueprintWorld3D } from './BlueprintWorld3D';
import { TiltCard } from '../lib/motion';

interface WelcomeModalProps {
  onSignup: (username: string, password: string, nickname: string) => Promise<void>;
  onLogin: (username: string, password: string) => Promise<void>;
  loading: boolean;
  error: string | null;
  onClearError?: () => void;
}

export const WelcomeModal: React.FC<WelcomeModalProps> = ({
  onSignup,
  onLogin,
  loading,
  error,
  onClearError,
}) => {
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const switchMode = (next: 'signup' | 'login') => {
    setMode(next);
    onClearError?.();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = username.trim().replace(/^@+/, '');
    if (mode === 'signup') {
      await onSignup(cleanUser, password, nickname.trim() || cleanUser);
    } else {
      await onLogin(cleanUser, password);
    }
  };

  return (
    <div className="min-h-screen bg-blueprint-dark overflow-x-hidden flex flex-col justify-between lg:justify-center relative">
      <BlueprintWorld3D />

      <div className="w-full max-w-5xl mx-auto flex-1 lg:flex-initial flex flex-col justify-between lg:grid lg:grid-cols-12 lg:items-center lg:gap-12 lg:px-8 lg:py-12 relative z-10">
        {/* Top / Left Deep Blueprint Hero */}
        <TiltCard
          maxTilt={5}
          className="lg:col-span-6 px-6 lg:px-8 pt-10 pb-8 lg:py-12 relative overflow-hidden rounded-none lg:rounded-[32px] lg:glass-strip animate-screen-blur"
        >
          {/* Layered peeking study card edges on right */}
          <div className="absolute right-0 top-12 lg:top-10 flex items-center pointer-events-none select-none">
            <div className="w-4 h-36 rounded-l-2xl bg-[#FDE047] translate-x-1 shadow-lg" />
            <div className="w-4 h-36 rounded-l-2xl bg-[#38BDF8] -ml-1.5 shadow-lg" />
            <div className="w-5 h-36 rounded-l-2xl bg-[#2563EB] -ml-1.5 shadow-lg" />
          </div>

          <div className="relative z-10 pr-10">
            <div className="flex items-center gap-2.5 mb-6">
              <div className="w-10 h-10 rounded-full bg-white/12 flex items-center justify-center overflow-visible">
                <MascotCompanion mood="idle" size="xs" showHalo={false} interactive={false} />
              </div>
              <span className="text-sm font-semibold tracking-tight text-blue-100/85">Blueprint</span>
            </div>

            <div className="mb-4">
              <MascotCompanion mood={loading ? 'thinking' : 'idle'} size="lg" />
            </div>

            <h1 className="text-4xl lg:text-5xl font-semibold tracking-[-0.03em] text-white leading-tight">
              Hey! I&apos;m Fey.
            </h1>
            <p className="mt-3 text-[15px] text-blue-100/80 leading-relaxed max-w-sm">
              Drop in your notes, teach them out loud, or turn any PDF into a Blueprint Tower game. Your study desk syncs across every device.
            </p>
          </div>
        </TiltCard>

        {/* Bottom / Right Lifted Crisp White Account Sheet */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-6 sheet-surface sheet-surface-desktop px-6 sm:px-8 pt-7 pb-10 lg:py-9 space-y-4 animate-screen-blur"
        >
          {/* Segmented Create Account / Log In Switcher */}
          <div className="grid grid-cols-2 p-1 rounded-full bg-[#F1F4F9] border border-slate-200/70">
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className={`btn-bouncy rounded-full py-2.5 text-xs sm:text-sm font-semibold cursor-pointer ${
                mode === 'signup'
                  ? 'bg-[#0D2558] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`btn-bouncy rounded-full py-2.5 text-xs sm:text-sm font-semibold cursor-pointer ${
                mode === 'login'
                  ? 'bg-[#0D2558] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Log In
            </button>
          </div>

          <div className="pt-1">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              {mode === 'signup' ? 'Claim your handle' : 'Welcome back!'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {mode === 'signup'
                ? 'Pick a username so friends can find you as Blueprint grows.'
                : 'Log in to pick up your subjects and Blueprint Towers.'}
            </p>
          </div>

          {/* Username */}
          <div>
            <label htmlFor="username-input" className="block text-[12px] font-semibold text-slate-600 mb-1.5">
              Username
            </label>
            <div className="relative">
              <AtSign className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="username-input"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. kai_studies"
                autoComplete="username"
                maxLength={24}
                required
                autoFocus
                className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] pl-10 pr-4 py-3 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#0D2558] focus:bg-white focus:outline-none transition-colors"
              />
            </div>
          </div>

          {/* Display Name (Sign Up only) */}
          {mode === 'signup' && (
            <div>
              <label htmlFor="nickname-input" className="block text-[12px] font-semibold text-slate-600 mb-1.5">
                What should Fey call you?
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="nickname-input"
                  type="text"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="Your display name (optional)"
                  autoComplete="name"
                  maxLength={32}
                  className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] pl-10 pr-4 py-3 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#0D2558] focus:bg-white focus:outline-none transition-colors"
                />
              </div>
            </div>
          )}

          {/* Password */}
          <div>
            <label htmlFor="password-input" className="block text-[12px] font-semibold text-slate-600 mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="password-input"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                minLength={6}
                required
                className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] pl-10 pr-11 py-3 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#0D2558] focus:bg-white focus:outline-none transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full btn-pill-ink rounded-full py-3.5 px-6 font-semibold text-[15px] flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer mt-2"
          >
            {loading
              ? mode === 'signup'
                ? 'Creating your desk...'
                : 'Logging in...'
              : mode === 'signup'
              ? 'Create Account'
              : 'Log In'}
            <ArrowRight className="w-4 h-4" />
          </button>

          <p className="text-center text-xs text-slate-400 pt-1">
            {mode === 'signup' ? (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-semibold text-[#0D2558] hover:underline cursor-pointer"
                >
                  Log in
                </button>
              </>
            ) : (
              <>
                New to Blueprint?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="font-semibold text-[#0D2558] hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </>
            )}
          </p>
        </form>
      </div>
    </div>
  );
};
