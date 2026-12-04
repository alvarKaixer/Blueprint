import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  AtSign,
  BookOpen,
  Briefcase,
  Building2,
  Eye,
  EyeOff,
  GraduationCap,
  Lock,
  Search,
  Sparkles,
  User as UserIcon,
  Users,
} from 'lucide-react';
import type { SignupOnboardingData } from '../types';
import { api } from '../lib/api';
import {
  HIGHSCHOOL_STRANDS,
  PH_HIGH_SCHOOLS,
  PH_UNIVERSITIES,
  UNIVERSITY_COURSES,
} from '../lib/phInstitutions';
import { MascotCompanion } from './MascotCompanion';
import { BlueprintWorld3D } from './BlueprintWorld3D';
import { TiltCard } from '../lib/motion';

interface WelcomeModalProps {
  onSignup: (
    username: string,
    password: string,
    nickname: string,
    onboarding: SignupOnboardingData
  ) => Promise<void>;
  onLogin: (username: string, password: string) => Promise<void>;
  loading: boolean;
  error: string | null;
  onClearError?: () => void;
}

type SignupStep = 'age' | 'purpose' | 'branch' | 'course' | 'institution' | 'credentials';

export const WelcomeModal: React.FC<WelcomeModalProps> = ({
  onSignup,
  onLogin,
  loading,
  error,
  onClearError,
}) => {
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [step, setStep] = useState<SignupStep>('age');
  const [showIntro, setShowIntro] = useState(true);
  const [introFading, setIntroFading] = useState(false);

  // Brief dancing Fey intro animation before transitioning to step-by-step Create Account
  useEffect(() => {
    const fadeTimer = window.setTimeout(() => setIntroFading(true), 1750);
    const doneTimer = window.setTimeout(() => setShowIntro(false), 2150);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  // Onboarding answers
  const [ageInput, setAgeInput] = useState('');
  const [purpose, setPurpose] = useState<'university' | 'highschool' | 'work' | 'other' | null>(null);
  const [yearOrGrade, setYearOrGrade] = useState('');
  const [isTeacher, setIsTeacher] = useState<boolean | null>(null);
  const [course, setCourse] = useState('');
  const [schoolSearch, setSchoolSearch] = useState('');
  const [institution, setInstitution] = useState('');
  const [schoolCount, setSchoolCount] = useState<number | null>(null);
  const [loadingCount, setLoadingCount] = useState(false);

  // Account credentials
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const switchMode = (next: 'signup' | 'login') => {
    setMode(next);
    onClearError?.();
  };

  // Fetch live student count whenever a university/high school is chosen
  useEffect(() => {
    if (!institution.trim()) {
      setSchoolCount(null);
      return;
    }
    let active = true;
    setLoadingCount(true);
    api
      .getSchoolMembers(institution)
      .then((res) => {
        if (active) setSchoolCount(res.count || 0);
      })
      .catch(() => {
        if (active) setSchoolCount(0);
      })
      .finally(() => {
        if (active) setLoadingCount(false);
      });
    return () => {
      active = false;
    };
  }, [institution]);

  const schoolList = useMemo(() => {
    const base = purpose === 'highschool' ? PH_HIGH_SCHOOLS : PH_UNIVERSITIES;
    const q = schoolSearch.trim().toLowerCase();
    if (!q) return base.slice(0, 30);
    return base.filter((s) => s.toLowerCase().includes(q)).slice(0, 35);
  }, [purpose, schoolSearch]);

  const handleBackStep = () => {
    onClearError?.();
    if (step === 'purpose') setStep('age');
    else if (step === 'branch') setStep('purpose');
    else if (step === 'course') setStep('branch');
    else if (step === 'institution') setStep('course');
    else if (step === 'credentials') {
      if (purpose === 'university' || purpose === 'highschool') setStep('institution');
      else if (purpose === 'work') setStep('branch');
      else setStep('purpose');
    }
  };

  const handleFinalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = username.trim().replace(/^@+/, '');
    if (mode === 'login') {
      await onLogin(cleanUser, password);
      return;
    }
    const ageNum = Number(ageInput);
    await onSignup(cleanUser, password, nickname.trim() || cleanUser, {
      age: Number.isFinite(ageNum) && ageNum > 0 ? ageNum : null,
      educationLevel: purpose || 'other',
      yearOrGrade,
      course,
      isTeacher: Boolean(isTeacher),
      institution,
    });
  };

  const stepOrder: SignupStep[] =
    purpose === 'university' || purpose === 'highschool'
      ? ['age', 'purpose', 'branch', 'course', 'institution', 'credentials']
      : purpose === 'work'
      ? ['age', 'purpose', 'branch', 'credentials']
      : ['age', 'purpose', 'credentials'];
  const stepIdx = Math.max(0, stepOrder.indexOf(step));

  if (showIntro) {
    return (
      <div
        onClick={() => setShowIntro(false)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') setShowIntro(false);
        }}
        className={`min-h-screen bg-blueprint-dark flex flex-col items-center justify-center p-6 text-center relative overflow-hidden cursor-pointer transition-all duration-400 ${
          introFading ? 'opacity-0 blur-md scale-105' : 'opacity-100 blur-0 scale-100'
        }`}
      >
        <BlueprintWorld3D />
        <div className="relative z-10 flex flex-col items-center animate-screen-blur">
          <MascotCompanion mood="dancing" size="xl" showHalo={true} interactive={false} />
          <h1 className="mt-5 text-4xl sm:text-5xl font-bold tracking-[-0.035em] text-white">
            The Blueprint
          </h1>
          <p className="mt-2 text-sm font-medium text-sky-200/90">
            Hey! I&apos;m Fey — let&apos;s set up your study desk!
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-blueprint-dark overflow-x-hidden flex flex-col justify-between lg:justify-center relative">
      <BlueprintWorld3D />

      <div className="w-full max-w-5xl mx-auto flex-1 lg:flex-initial flex flex-col justify-between lg:grid lg:grid-cols-12 lg:items-center lg:gap-12 lg:px-8 lg:py-10 relative z-10">
        {/* Top / Left Deep Blueprint Hero */}
        <TiltCard
          maxTilt={5}
          className="lg:col-span-5 px-6 lg:px-8 pt-8 pb-6 lg:py-12 relative overflow-hidden rounded-none lg:rounded-[32px] lg:glass-strip animate-screen-blur"
        >
          <div className="relative z-10">
            <div className="flex items-center gap-2.5 mb-5">
              <img
                src="/avatars/fey-blue-smile.png"
                alt="The Blueprint"
                className="w-9 h-9 rounded-full object-cover border border-white/25 shadow-sm"
              />
              <span className="text-sm font-semibold tracking-tight text-blue-100/85">The Blueprint</span>
            </div>

            <div className="mb-4">
              <MascotCompanion mood={loading ? 'thinking' : 'idle'} size="lg" />
            </div>

            <h1 className="text-3xl lg:text-4xl font-semibold tracking-[-0.03em] text-white leading-tight">
              Hey! I&apos;m Fey.
            </h1>
            <p className="mt-2.5 text-sm text-blue-100/80 leading-relaxed max-w-sm">
              Turn your PDFs, PowerPoints, and notes into study guides, flashcards, TikTok-style study reels, and campus battles.
            </p>
          </div>
        </TiltCard>

        {/* Bottom / Right Lifted Crisp White Account Sheet */}
        <div className="lg:col-span-7 sheet-surface sheet-surface-desktop px-6 sm:px-8 pt-6 pb-9 lg:py-8 space-y-4 animate-screen-blur">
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

          {/* ==================== LOG IN MODE ==================== */}
          {mode === 'login' ? (
            <form onSubmit={handleFinalSubmit} className="space-y-4 pt-1">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-[#091A3E]">Welcome back!</h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Log in to pick up your subjects, study reels, and circles.
                </p>
              </div>

              <div>
                <label htmlFor="login-username" className="block text-xs font-bold text-slate-700 mb-1.5">
                  Username
                </label>
                <div className="relative">
                  <AtSign className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. ven_kalbo"
                    autoComplete="username"
                    required
                    autoFocus
                    className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] pl-10 pr-4 py-3 text-sm font-medium text-slate-900 focus:border-[#0D2558] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="login-password" className="block text-xs font-bold text-slate-700 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Your password"
                    autoComplete="current-password"
                    minLength={6}
                    required
                    className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] pl-10 pr-11 py-3 text-sm font-medium text-slate-900 focus:border-[#0D2558] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full btn-pill-ink rounded-full py-3.5 px-6 font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {loading ? 'Logging in...' : 'Log In'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            /* ==================== MULTI-STEP SIGN UP FLOW ==================== */
            <div className="space-y-4">
              {/* Step Progress Bar + Back */}
              <div className="flex items-center justify-between gap-3">
                {step !== 'age' ? (
                  <button
                    type="button"
                    onClick={handleBackStep}
                    className="text-xs font-bold text-slate-600 hover:text-[#0D2558] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back
                  </button>
                ) : (
                  <span className="text-[11px] font-bold uppercase tracking-wider text-sky-700">
                    Quick Setup
                  </span>
                )}
                <div className="flex items-center gap-1.5">
                  {stepOrder.map((s, idx) => (
                    <span
                      key={s}
                      className={`h-1.5 rounded-full transition-all ${
                        idx <= stepIdx ? 'w-5 bg-[#0D2558]' : 'w-2 bg-slate-200'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {/* STEP 1: AGE */}
              {step === 'age' && (
                <div className="space-y-4 animate-screen-blur">
                  <div>
                    <h2 className="text-xl font-bold text-[#091A3E]">How old are you?</h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Helps Fey personalize your study experience.
                    </p>
                  </div>

                  <input
                    type="number"
                    min={10}
                    max={99}
                    value={ageInput}
                    onChange={(e) => setAgeInput(e.target.value)}
                    placeholder="Enter your age"
                    autoFocus
                    className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-4 py-3.5 text-base font-bold text-slate-900 focus:border-[#0D2558] focus:bg-white focus:outline-none"
                  />

                  <button
                    type="button"
                    disabled={!ageInput.trim() || Number(ageInput) < 10}
                    onClick={() => setStep('purpose')}
                    className="w-full btn-pill-ink rounded-full py-3.5 px-6 font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
                  >
                    Continue
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* STEP 2: WHAT BRINGS YOU TO BLUEPRINT */}
              {step === 'purpose' && (
                <div className="space-y-4 animate-screen-blur">
                  <div>
                    <h2 className="text-xl font-bold text-[#091A3E]">What brings you to The Blueprint?</h2>
                    <p className="text-xs text-slate-600 mt-0.5">Pick the one that fits you best.</p>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    {(
                      [
                        { id: 'university', label: 'University', sub: 'College & Post-Grad', icon: GraduationCap },
                        { id: 'highschool', label: 'High School', sub: 'Grades 7 – 12', icon: BookOpen },
                        { id: 'work', label: 'Work', sub: 'Teachers & Pros', icon: Briefcase },
                        { id: 'other', label: 'Other', sub: 'Self-study & curious', icon: Sparkles },
                      ] as const
                    ).map((opt) => {
                      const Icon = opt.icon;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setPurpose(opt.id);
                            setYearOrGrade('');
                            setIsTeacher(null);
                            setCourse('');
                            setInstitution('');
                            if (opt.id === 'other') setStep('credentials');
                            else setStep('branch');
                          }}
                          className="btn-bouncy rounded-2xl border-2 border-slate-200 hover:border-[#0D2558] bg-slate-50 hover:bg-sky-50/70 p-4 text-left space-y-1.5 cursor-pointer"
                        >
                          <Icon className="w-5 h-5 text-[#0D2558]" />
                          <p className="text-sm font-bold text-[#091A3E]">{opt.label}</p>
                          <p className="text-[11px] text-slate-600">{opt.sub}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* STEP 3: CONDITIONAL BRANCH (YEAR / GRADE / TEACHER) */}
              {step === 'branch' && (
                <div className="space-y-4 animate-screen-blur">
                  {purpose === 'work' && (
                    <>
                      <div>
                        <h2 className="text-xl font-bold text-[#091A3E]">Are you a teacher?</h2>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Let us know how you use Blueprint at work.
                        </p>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setIsTeacher(true);
                            setYearOrGrade('Teacher');
                            setStep('credentials');
                          }}
                          className="btn-bouncy rounded-2xl border-2 border-slate-200 hover:border-[#0D2558] bg-slate-50 hover:bg-sky-50 p-5 text-center cursor-pointer"
                        >
                          <p className="text-sm font-bold text-[#091A3E]">Yes, I&apos;m a Teacher</p>
                          <p className="text-[11px] text-slate-600 mt-1">Educator / Professor</p>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsTeacher(false);
                            setYearOrGrade('Professional');
                            setStep('credentials');
                          }}
                          className="btn-bouncy rounded-2xl border-2 border-slate-200 hover:border-[#0D2558] bg-slate-50 hover:bg-sky-50 p-5 text-center cursor-pointer"
                        >
                          <p className="text-sm font-bold text-[#091A3E]">Not a Teacher</p>
                          <p className="text-[11px] text-slate-600 mt-1">Working / Upskilling</p>
                        </button>
                      </div>
                    </>
                  )}

                  {purpose === 'highschool' && (
                    <>
                      <div>
                        <h2 className="text-xl font-bold text-[#091A3E]">What grade are you in?</h2>
                        <p className="text-xs text-slate-600 mt-0.5">Select your current grade level.</p>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        {['Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'].map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => {
                              setYearOrGrade(g);
                              setStep('course');
                            }}
                            className="btn-bouncy rounded-2xl border-2 border-slate-200 hover:border-[#0D2558] bg-slate-50 hover:bg-sky-50 py-3.5 px-3 text-sm font-bold text-[#091A3E] cursor-pointer"
                          >
                            {g}
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  {purpose === 'university' && (
                    <>
                      <div>
                        <h2 className="text-xl font-bold text-[#091A3E]">What year are you in?</h2>
                        <p className="text-xs text-slate-600 mt-0.5">Select your current year level.</p>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        {['1st Year', '2nd Year', '3rd Year', '4th Year', 'Post-Grad', 'Other'].map((yr) => (
                          <button
                            key={yr}
                            type="button"
                            onClick={() => {
                              setYearOrGrade(yr);
                              setStep('course');
                            }}
                            className="btn-bouncy rounded-2xl border-2 border-slate-200 hover:border-[#0D2558] bg-slate-50 hover:bg-sky-50 py-3.5 px-3 text-sm font-bold text-[#091A3E] cursor-pointer"
                          >
                            {yr}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* STEP 4: COURSE / STRAND */}
              {step === 'course' && (
                <div className="space-y-3.5 animate-screen-blur">
                  <div>
                    <h2 className="text-xl font-bold text-[#091A3E]">
                      {purpose === 'highschool' ? 'What strand or track are you in?' : 'What are you studying?'}
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">Pick your course or major.</p>
                  </div>

                  <div className="flex flex-wrap gap-2 max-h-56 overflow-y-auto pr-1">
                    {(purpose === 'highschool' ? HIGHSCHOOL_STRANDS : UNIVERSITY_COURSES).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => {
                          setCourse(c);
                          setStep('institution');
                        }}
                        className={`btn-bouncy rounded-full px-3.5 py-2 text-xs font-bold border cursor-pointer ${
                          course === c
                            ? 'bg-[#0D2558] text-white border-[#0D2558]'
                            : 'bg-slate-50 text-[#091A3E] border-slate-200 hover:border-[#0D2558] hover:bg-sky-50'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* STEP 5: PHILIPPINE UNIVERSITY / HIGH SCHOOL PICKER + LIVE STUDENT COUNT */}
              {step === 'institution' && (
                <div className="space-y-3.5 animate-screen-blur">
                  <div>
                    <h2 className="text-xl font-bold text-[#091A3E]">
                      {purpose === 'highschool'
                        ? 'Which high school do you go to?'
                        : 'Which university do you go to?'}
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Search Philippine institutions to connect with classmates and climb the school leaderboard!
                    </p>
                  </div>

                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={schoolSearch}
                      onChange={(e) => setSchoolSearch(e.target.value)}
                      placeholder={
                        purpose === 'highschool'
                          ? 'Search PH high schools (e.g. PSHS, MaSci, Ateneo...)'
                          : 'Search PH universities (e.g. UP, DLSU, UST, FEU, PUP...)'
                      }
                      className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] pl-10 pr-4 py-2.5 text-sm font-medium text-slate-900 focus:border-[#0D2558] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                    {schoolList.map((s) => {
                      const picked = institution === s;
                      return (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setInstitution(s)}
                          className={`w-full text-left rounded-xl px-3.5 py-2.5 text-xs font-semibold border flex items-center gap-2 cursor-pointer transition-colors ${
                            picked
                              ? 'bg-[#0D2558] text-white border-[#0D2558]'
                              : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-sky-400 hover:bg-sky-50'
                          }`}
                        >
                          <Building2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
                          <span className="truncate">{s}</span>
                        </button>
                      );
                    })}

                    {schoolSearch.trim().length >= 3 && !schoolList.includes(schoolSearch.trim()) && (
                      <button
                        type="button"
                        onClick={() => setInstitution(schoolSearch.trim())}
                        className="w-full text-left rounded-xl px-3.5 py-2.5 text-xs font-bold border border-dashed border-[#0D2558] bg-sky-50 text-[#0D2558] cursor-pointer"
                      >
                        + Use &ldquo;{schoolSearch.trim()}&rdquo;
                      </button>
                    )}
                  </div>

                  {/* Live School Student Count Banner + "Find Your Friends" Button */}
                  {institution && (
                    <div className="rounded-2xl bg-gradient-to-br from-[#0D2558] to-[#173A82] text-white p-4 space-y-3 animate-screen-blur">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-sky-400/20 text-sky-200 flex items-center justify-center shrink-0">
                          <Users className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{institution}</p>
                          <p className="text-[11px] text-sky-200">
                            {loadingCount
                              ? 'Checking classmates on Blueprint...'
                              : schoolCount && schoolCount > 0
                              ? `${schoolCount} ${schoolCount === 1 ? 'student' : 'students'} from this school are already on Blueprint!`
                              : 'Be the first pioneer from this school on Blueprint!'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStep('credentials')}
                        className="btn-pill-paper w-full rounded-full py-2.5 px-5 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        Find Your Friends
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* STEP 6: ACCOUNT CREDENTIALS */}
              {step === 'credentials' && (
                <form onSubmit={handleFinalSubmit} className="space-y-3.5 animate-screen-blur">
                  <div>
                    <h2 className="text-xl font-bold text-[#091A3E]">Create your account</h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {institution
                        ? `Almost there! Finish signing up to see classmates from ${institution}.`
                        : 'Claim your handle so friends can find you on Blueprint.'}
                    </p>
                  </div>

                  <div>
                    <label htmlFor="signup-username" className="block text-xs font-bold text-slate-700 mb-1">
                      Username
                    </label>
                    <div className="relative">
                      <AtSign className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="signup-username"
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="e.g. ven_kalbo"
                        autoComplete="username"
                        maxLength={24}
                        required
                        autoFocus
                        className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] pl-10 pr-4 py-2.5 text-sm font-medium text-slate-900 focus:border-[#0D2558] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="signup-nickname" className="block text-xs font-bold text-slate-700 mb-1">
                      What should Fey call you?
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="signup-nickname"
                        type="text"
                        value={nickname}
                        onChange={(e) => setNickname(e.target.value)}
                        placeholder="Your display name"
                        autoComplete="name"
                        maxLength={32}
                        className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] pl-10 pr-4 py-2.5 text-sm font-medium text-slate-900 focus:border-[#0D2558] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="signup-password" className="block text-xs font-bold text-slate-700 mb-1">
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="signup-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="At least 6 characters"
                        autoComplete="new-password"
                        minLength={6}
                        required
                        className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] pl-10 pr-11 py-2.5 text-sm font-medium text-slate-900 focus:border-[#0D2558] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {error && (
                    <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full btn-pill-ink rounded-full py-3.5 px-6 font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    {loading ? 'Creating your desk...' : 'Create Account'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
