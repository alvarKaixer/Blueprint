import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Flame,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '../lib/api';

function playCompletionChime() {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 - E5 - G5 - C6 warm bell chord
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + idx * 0.11;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.75);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.8);
    });
  } catch {
    // ignore audio errors
  }
}

type PomodoroMode = 'focus' | 'deep' | 'short' | 'long';

const MODES: Record<
  PomodoroMode,
  { label: string; minutes: number; accent: string; badge: string; isWork: boolean }
> = {
  focus: {
    label: 'Focus 25',
    minutes: 25,
    accent: 'from-[#0066CC] to-[#2563EB]',
    badge: 'THE BLUEPRINT · POMODORO',
    isWork: true,
  },
  deep: {
    label: 'Deep 50',
    minutes: 50,
    accent: 'from-[#0D2558] to-[#0066CC]',
    badge: 'THE BLUEPRINT · DEEP WORK',
    isWork: true,
  },
  short: {
    label: 'Break 5',
    minutes: 5,
    accent: 'from-[#0284C7] to-[#38BDF8]',
    badge: 'THE BLUEPRINT · SHORT BREAK',
    isWork: false,
  },
  long: {
    label: 'Rest 15',
    minutes: 15,
    accent: 'from-[#1D4ED8] to-[#3B82F6]',
    badge: 'THE BLUEPRINT · LONG BREAK',
    isWork: false,
  },
};

/* ---------- Single 3D Split-Flap Card (2 digits: MM or SS) ---------- */
interface FlipCardPairProps {
  value: string; // e.g. "25" or "09"
  label: string;
  zen?: boolean;
}

const FlipCardPair: React.FC<FlipCardPairProps> = ({ value, label, zen = false }) => {
  const [current, setCurrent] = useState(value);
  const [previous, setPrevious] = useState(value);
  const [flipKey, setFlipKey] = useState(0);

  useEffect(() => {
    if (value !== current) {
      setPrevious(current);
      setCurrent(value);
      setFlipKey((k) => k + 1);
    }
  }, [value, current]);

  const isFlipping = flipKey > 0 && previous !== current;
  const sizeClass = zen
    ? 'w-[144px] h-[168px] sm:w-[210px] sm:h-[244px] text-[86px] sm:text-[134px]'
    : 'w-[126px] h-[146px] sm:w-[172px] sm:h-[196px] text-[74px] sm:text-[106px]';

  return (
    <div className="flex flex-col items-center gap-2.5">
      <div
        className={`flip-clock-unit relative ${sizeClass} rounded-[22px] sm:rounded-[28px] select-none font-black tracking-tight leading-none`}
        style={{
          fontVariantNumeric: 'tabular-nums',
          boxShadow:
            '0 24px 48px rgba(3, 12, 38, 0.65), 0 0 0 1px rgba(125, 211, 252, 0.22), inset 0 1px 0 rgba(255,255,255,0.2)',
        }}
      >
        {/* Static Top Half (Blueprint Deep Navy Drafting Slate) */}
        <div className="absolute inset-x-0 top-0 h-1/2 overflow-hidden rounded-t-[22px] sm:rounded-t-[28px] bg-gradient-to-b from-[#13357A] via-[#0E2961] to-[#0B204D] border-t border-x border-sky-300/25">
          <div className="w-full h-[200%] flex items-center justify-center text-white drop-shadow-[0_2px_10px_rgba(56,189,248,0.25)]">
            {current}
          </div>
          {/* Subtle top specular glass sheen */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-sky-200/[0.12] via-transparent to-black/20" />
        </div>

        {/* Static Bottom Half */}
        <div className="absolute inset-x-0 bottom-0 h-1/2 overflow-hidden rounded-b-[22px] sm:rounded-b-[28px] bg-gradient-to-b from-[#091A3E] via-[#0B214F] to-[#102B66] border-b border-x border-sky-300/25">
          <div className="w-full h-[200%] -translate-y-1/2 flex items-center justify-center text-[#E0F2FE]">
            {isFlipping ? previous : current}
          </div>
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-black/30" />
        </div>

        {/* Animated Falling Top Flap (PREVIOUS digit) */}
        {isFlipping && (
          <div
            key={`top-${flipKey}`}
            className="flip-flap-top-anim absolute inset-x-0 top-0 h-1/2 overflow-hidden rounded-t-[22px] sm:rounded-t-[28px] bg-gradient-to-b from-[#13357A] via-[#0E2961] to-[#0B204D] border-t border-x border-sky-300/25 z-10"
          >
            <div className="w-full h-[200%] flex items-center justify-center text-white">
              {previous}
            </div>
          </div>
        )}

        {/* Animated Unfolding Bottom Flap (NEW digit) */}
        {isFlipping && (
          <div
            key={`bot-${flipKey}`}
            className="flip-flap-bottom-anim absolute inset-x-0 bottom-0 h-1/2 overflow-hidden rounded-b-[22px] sm:rounded-b-[28px] bg-gradient-to-b from-[#091A3E] via-[#0B214F] to-[#102B66] border-b border-x border-sky-300/25 z-20"
          >
            <div className="w-full h-[200%] -translate-y-1/2 flex items-center justify-center text-[#E0F2FE]">
              {current}
            </div>
          </div>
        )}

        {/* Mechanical Center Split Seam + Blueprint Silver Hinges */}
        <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-[3px] bg-[#040B1C] z-30 shadow-[0_1px_0_rgba(125,211,252,0.18)]" />
        <div className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 w-2 h-5 rounded-sm bg-gradient-to-b from-sky-200 via-sky-400/70 to-[#0D2558] z-40 shadow" />
        <div className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 w-2 h-5 rounded-sm bg-gradient-to-b from-sky-200 via-sky-400/70 to-[#0D2558] z-40 shadow" />
      </div>

      <span className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-sky-200/75">
        {label}
      </span>
    </div>
  );
};

interface FlipPomodoroProps {
  onBack: () => void;
  onXpEarned?: (amount: number) => void;
}

export const FlipPomodoro: React.FC<FlipPomodoroProps> = ({ onBack, onXpEarned }) => {
  const [mode, setMode] = useState<PomodoroMode>('focus');
  const [secondsLeft, setSecondsLeft] = useState(MODES.focus.minutes * 60);
  const [running, setRunning] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [zen, setZen] = useState(false);
  const [focusTask, setFocusTask] = useState('');
  const [completedSessions, setCompletedSessions] = useState(0);
  const [celebrationMsg, setCelebrationMsg] = useState('');

  const modeConfig = MODES[mode];
  const totalSeconds = modeConfig.minutes * 60;
  const progressPct = Math.min(100, Math.max(0, ((totalSeconds - secondsLeft) / totalSeconds) * 100));

  const completedRef = useRef(false);

  const switchMode = (nextMode: PomodoroMode) => {
    setRunning(false);
    setMode(nextMode);
    setSecondsLeft(MODES[nextMode].minutes * 60);
    setCelebrationMsg('');
    completedRef.current = false;
  };

  const resetTimer = () => {
    setRunning(false);
    setSecondsLeft(MODES[mode].minutes * 60);
    setCelebrationMsg('');
    completedRef.current = false;
  };

  useEffect(() => {
    if (!running) return;
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [running]);

  // Handle session completion at 00:00
  useEffect(() => {
    if (secondsLeft === 0 && running && !completedRef.current) {
      completedRef.current = true;
      setRunning(false);
      if (soundOn) {
        playCompletionChime();
      }
      if (modeConfig.isWork) {
        setCompletedSessions((c) => c + 1);
        setCelebrationMsg('Session complete! +30 XP awarded to your Blueprint rank.');
        api
          .awardXp(30)
          .then(() => onXpEarned?.(30))
          .catch(() => {
            // ignore offline XP errors
          });
      } else {
        setCelebrationMsg('Break finished! Ready for your next focus sprint?');
      }
    }
  }, [secondsLeft, running, soundOn, modeConfig.isWork, onXpEarned]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div
      className={`min-h-screen w-full text-white flex flex-col justify-between transition-all relative overflow-hidden bg-blueprint-dark ${
        zen ? 'fixed inset-0 z-50 p-5 sm:p-8' : 'p-4 sm:p-7'
      }`}
    >
      {/* Architectural Blueprint Drafting Grid Overlay */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.14]"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(125,211,252,0.5) 1px, transparent 1px), linear-gradient(to bottom, rgba(125,211,252,0.5) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }}
      />
      <div className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 w-[560px] h-[300px] rounded-full bg-[#0066CC]/30 blur-[120px]" />
      {/* Top Bar */}
      <header className="max-w-3xl w-full mx-auto flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={zen ? () => setZen(false) : onBack}
          className="px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-[13px] font-extrabold flex items-center gap-1.5 backdrop-blur transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          {zen ? 'Exit Zen' : 'Back'}
        </button>

        <div className="flex items-center gap-2">
          <div className="px-3 py-1.5 rounded-full bg-white/10 border border-white/10 text-[12px] font-extrabold flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-amber-400" />
            <span>{completedSessions} done</span>
          </div>
          <button
            type="button"
            onClick={() => setSoundOn((s) => !s)}
            title={soundOn ? 'Mute chime' : 'Unmute chime'}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 flex items-center justify-center transition-colors"
          >
            {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
          </button>
          <button
            type="button"
            onClick={() => setZen((z) => !z)}
            title={zen ? 'Exit fullscreen zen' : 'Zen fullscreen'}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 flex items-center justify-center transition-colors"
          >
            {zen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Flip Clock Stage */}
      <main className="animate-screen-blur relative z-10 max-w-3xl w-full mx-auto flex-1 flex flex-col items-center justify-center py-6 sm:py-8">
        {/* Mode Switcher */}
        <div className="inline-flex flex-wrap items-center justify-center gap-1.5 p-1.5 rounded-full bg-white/[0.06] border border-white/10 backdrop-blur mb-7">
          {(Object.keys(MODES) as PomodoroMode[]).map((key) => {
            const active = mode === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => switchMode(key)}
                className={`btn-bouncy px-4 py-2 rounded-full text-[12px] sm:text-[13px] font-extrabold cursor-pointer ${
                  active
                    ? `bg-gradient-to-r ${MODES[key].accent} text-white shadow-lg`
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {MODES[key].label}
              </button>
            );
          })}
        </div>

        {/* Status Pill */}
        <div className="flex items-center gap-2 mb-5">
          <span
            className={`w-2 h-2 rounded-full ${
              running ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
            }`}
          />
          <span className="text-[11px] font-black uppercase tracking-[0.26em] text-blue-200/80">
            {modeConfig.badge}
          </span>
        </div>

        {/* 3D Split-Flap Clock Display */}
        <div className="flex items-center justify-center gap-3 sm:gap-5 mb-7">
          <FlipCardPair value={mins} label="Minutes" zen={zen} />

          {/* Glowing Colon */}
          <div className="flex flex-col gap-3.5 pb-7">
            <span
              className={`w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full transition-opacity duration-500 ${
                running ? 'bg-blue-400 shadow-[0_0_14px_#60A5FA]' : 'bg-slate-600'
              }`}
            />
            <span
              className={`w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full transition-opacity duration-500 ${
                running ? 'bg-blue-400 shadow-[0_0_14px_#60A5FA]' : 'bg-slate-600'
              }`}
            />
          </div>

          <FlipCardPair value={secs} label="Seconds" zen={zen} />
        </div>

        {/* Thin Sleek Progress Bar */}
        <div className="w-full max-w-md h-1.5 rounded-full bg-white/10 overflow-hidden mb-6">
          <div
            className={`h-full rounded-full bg-gradient-to-r ${modeConfig.accent} transition-all duration-700`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Focus Intention Input */}
        {!zen && (
          <div className="w-full max-w-md mb-6">
            <input
              type="text"
              value={focusTask}
              onChange={(e) => setFocusTask(e.target.value)}
              maxLength={80}
              placeholder="What are you locking in on? (e.g., Anatomy Chapter 4)"
              className="w-full text-center rounded-full bg-white/[0.06] border border-white/10 px-5 py-3 text-[13px] font-semibold text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400/60"
            />
          </div>
        )}

        {/* Controls */}
        <div className="flex items-center justify-center gap-3.5">
          <button
            type="button"
            onClick={resetTimer}
            className="btn-bouncy w-12 h-12 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
            title="Reset timer"
          >
            <RotateCcw className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (secondsLeft === 0) {
                setSecondsLeft(MODES[mode].minutes * 60);
                completedRef.current = false;
              }
              setCelebrationMsg('');
              setRunning((r) => !r);
            }}
            className={`btn-bouncy px-9 py-4 rounded-full bg-gradient-to-r ${modeConfig.accent} text-white text-[15px] font-black shadow-[0_12px_32px_rgba(0,102,204,0.45)] flex items-center gap-2.5 hover:brightness-110 cursor-pointer`}
          >
            {running ? <Pause className="w-5 h-5 fill-white" /> : <Play className="w-5 h-5 fill-white" />}
            {running ? 'Pause' : secondsLeft === totalSeconds ? 'Start Focus' : 'Resume'}
          </button>
        </div>

        {/* Completion Reward Toast */}
        {celebrationMsg && (
          <div className="mt-6 px-4 py-2.5 rounded-2xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 text-[13px] font-extrabold flex items-center gap-2 animate-bounce">
            <Award className="w-4 h-4 text-amber-300 shrink-0" />
            <span>{celebrationMsg}</span>
          </div>
        )}
      </main>

      {/* Bottom Subtle Tip */}
      <footer className="max-w-3xl w-full mx-auto text-center pb-1">
        <p className="text-[11px] font-semibold text-slate-400 flex items-center justify-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-blue-400" />
          Complete a Focus or Deep Study sprint to earn +30 XP automatically.
        </p>
      </footer>
    </div>
  );
};
