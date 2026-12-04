import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Flame,
  Heart,
  Layers,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trophy,
  Upload,
  Volume2,
  VolumeX,
  Wrench,
  XCircle,
  Zap,
} from 'lucide-react';
import type { BlueprintGameDeck, GameRound, WireRound } from '../types';
import { MascotCompanion, type MascotMood } from './MascotCompanion';
import { TiltCard, playGameSfx } from '../lib/motion';

interface BlueprintGameProps {
  deck: BlueprintGameDeck;
  battleLabel?: string;
  onExit: () => void;
  onImportNew: () => void;
  onReplay: () => void;
  onFinish?: (stats: { score: number; accuracy: number; bestCombo: number }) => void;
}

interface FloorBlock {
  roundId: string;
  label: string;
  solid: boolean;
}

const FEY_WIN_QUIPS = [
  'SHEESH!! Solid beam, zero wobble! Stack it higher!',
  'Okay architect!! That floor locked in cleaner than my sleep schedule.',
  'Galing!! Not a single crack on that blueprint!',
  'Certified big-brain load-bearing move. Keep going!',
  'Boom!! That combo is actually illegal, keep stacking!',
];

const FEY_MISS_QUIPS = [
  'OOF—that beam wobbled! Quick patch, you got the next one!',
  'Aray! Minor structural crack, shake it off bestie!',
  'Wait hold on, that wall leaned sideways—read the blueprint note below!',
  'Plot twist! Not that beam—lock in for the next floor!',
];

const WIRE_COLORS = [
  { bg: 'bg-sky-50 border-sky-400 text-sky-900', dot: 'bg-sky-500' },
  { bg: 'bg-emerald-50 border-emerald-400 text-emerald-900', dot: 'bg-emerald-500' },
  { bg: 'bg-violet-50 border-violet-400 text-violet-900', dot: 'bg-violet-500' },
];

function seededShuffle<T>(arr: T[], seed: string): T[] {
  const copy = [...arr];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  for (let i = copy.length - 1; i > 0; i--) {
    hash = (hash * 1664525 + 1013904223) >>> 0;
    const j = hash % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const BlueprintGame: React.FC<BlueprintGameProps> = ({
  deck,
  battleLabel,
  onExit,
  onImportNew,
  onReplay,
  onFinish,
}) => {
  const rounds = deck.rounds || [];
  const totalRounds = rounds.length;

  const [roundIdx, setRoundIdx] = useState(0);
  const [hearts, setHearts] = useState(3);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [floors, setFloors] = useState<FloorBlock[]>([]);
  const [towerShake, setTowerShake] = useState(false);
  const [muted, setMuted] = useState(false);

  // Per-round resolution state
  const [resolved, setResolved] = useState<null | { correct: boolean; explanation: string; picked?: number | boolean }>(
    null
  );
  const [feyQuip, setFeyQuip] = useState(
    'Alright architect, let’s turn your notes into a skyscraper. Don’t drop a beam!'
  );
  const [feyMood, setFeyMood] = useState<MascotMood>('idle');

  // Wire round state
  const [selectedTermIdx, setSelectedTermIdx] = useState<number | null>(null);
  const [matchedPairs, setMatchedPairs] = useState<Record<number, number>>({});
  const [wireMistakes, setWireMistakes] = useState(0);
  const [wrongWireFlash, setWrongWireFlash] = useState<number | null>(null);
  const [reportedFinish, setReportedFinish] = useState(false);

  const isFinished = roundIdx >= totalRounds || hearts <= 0;
  const currentRound: GameRound | undefined = !isFinished ? rounds[roundIdx] : undefined;

  useEffect(() => {
    if (isFinished && !reportedFinish) {
      setReportedFinish(true);
      const finalAcc = totalRounds > 0 ? Math.round((correctCount / totalRounds) * 100) : 0;
      onFinish?.({ score, accuracy: finalAcc, bestCombo: Math.max(1, bestCombo) });
    }
  }, [isFinished, reportedFinish, totalRounds, correctCount, score, bestCombo, onFinish]);

  // Shuffled right-hand matches for wire round
  const shuffledMatches = useMemo(() => {
    if (!currentRound || currentRound.type !== 'wire') return [];
    const indexed = currentRound.pairs.map((p, origIdx) => ({ text: p.match, origIdx }));
    return seededShuffle(indexed, `${currentRound.id}-${deck.title}`);
  }, [currentRound, deck.title]);

  const sfx = useCallback(
    (kind: 'lock' | 'combo' | 'crack' | 'wire' | 'win') => {
      if (!muted) playGameSfx(kind);
    },
    [muted]
  );

  const registerOutcome = useCallback(
    (correct: boolean, explanation: string, picked?: number | boolean) => {
      if (!currentRound) return;
      setResolved({ correct, explanation, picked });
      setFloors((prev) => [
        ...prev,
        {
          roundId: currentRound.id,
          label: currentRound.topicTitle.slice(0, 26),
          solid: correct,
        },
      ]);

      if (correct) {
        const nextCombo = combo + 1;
        setCombo(nextCombo);
        setBestCombo((b) => Math.max(b, nextCombo));
        setCorrectCount((c) => c + 1);
        setScore((s) => s + 100 * Math.min(4, nextCombo));
        setFeyMood('celebrating');
        setFeyQuip(FEY_WIN_QUIPS[(roundIdx + nextCombo) % FEY_WIN_QUIPS.length]);
        sfx(nextCombo >= 2 ? 'combo' : 'lock');
      } else {
        setCombo(0);
        setHearts((h) => Math.max(0, h - 1));
        setTowerShake(true);
        window.setTimeout(() => setTowerShake(false), 450);
        setFeyMood('thinking');
        setFeyQuip(FEY_MISS_QUIPS[roundIdx % FEY_MISS_QUIPS.length]);
        sfx('crack');
      }
    },
    [combo, currentRound, roundIdx, sfx]
  );

  const handleBeamPick = useCallback(
    (idx: number) => {
      if (!currentRound || currentRound.type !== 'beam' || resolved) return;
      const isRight = idx === currentRound.correctIndex;
      registerOutcome(isRight, currentRound.explanation, idx);
    },
    [currentRound, registerOutcome, resolved]
  );

  const handleFaultPick = useCallback(
    (claimIsSolid: boolean) => {
      if (!currentRound || currentRound.type !== 'fault' || resolved) return;
      const isRight = claimIsSolid === currentRound.isSolid;
      registerOutcome(isRight, currentRound.explanation, claimIsSolid);
    },
    [currentRound, registerOutcome, resolved]
  );

  const handleWireMatchPick = (rightShuffledIdx: number, origPairIdx: number) => {
    if (!currentRound || currentRound.type !== 'wire' || resolved) return;
    if (selectedTermIdx === null) return;
    if (Object.values(matchedPairs).includes(origPairIdx)) return;

    if (selectedTermIdx === origPairIdx) {
      const next = { ...matchedPairs, [selectedTermIdx]: origPairIdx };
      setMatchedPairs(next);
      setSelectedTermIdx(null);
      sfx('wire');

      if (Object.keys(next).length === currentRound.pairs.length) {
        const cleanRun = wireMistakes <= 1;
        registerOutcome(
          cleanRun,
          cleanRun
            ? 'All 3 blueprint circuits wired cleanly! Power is flowing through the tower.'
            : 'Circuits connected, though a couple wires sparked along the way!'
        );
      }
    } else {
      setWireMistakes((m) => m + 1);
      setWrongWireFlash(rightShuffledIdx);
      sfx('crack');
      window.setTimeout(() => setWrongWireFlash(null), 420);
    }
  };

  const handleNextRound = useCallback(() => {
    const nextIdx = roundIdx + 1;
    setResolved(null);
    setSelectedTermIdx(null);
    setMatchedPairs({});
    setWireMistakes(0);
    setRoundIdx(nextIdx);
    if (nextIdx >= totalRounds || hearts <= 0) {
      setFeyMood(hearts > 0 ? 'celebrating' : 'thinking');
      sfx('win');
    } else {
      setFeyMood('idle');
      setFeyQuip(`Floor ${nextIdx + 1} coming up! Lock this piece into the blueprint.`);
    }
  }, [hearts, roundIdx, sfx, totalRounds]);

  // Desktop keyboard shortcuts (1-4 for beam, S/C or Left/Right for fault, Enter/Space for Next)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isFinished) return;
      if (resolved) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleNextRound();
        }
        return;
      }
      if (!currentRound) return;
      if (currentRound.type === 'beam') {
        const num = Number(e.key);
        if (num >= 1 && num <= 4) {
          e.preventDefault();
          handleBeamPick(num - 1);
        }
      } else if (currentRound.type === 'fault') {
        if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 's') {
          e.preventDefault();
          handleFaultPick(true);
        } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'c') {
          e.preventDefault();
          handleFaultPick(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentRound, handleBeamPick, handleFaultPick, handleNextRound, isFinished, resolved]);

  const accuracy = totalRounds > 0 ? Math.round((correctCount / totalRounds) * 100) : 0;
  const solidFloors = floors.filter((f) => f.solid).length;

  // ---------- FINISHED / TOWER COMPLETE SCREEN ----------
  if (isFinished) {
    const survived = hearts > 0;
    const verdict =
      accuracy >= 85
        ? 'MASTER ARCHITECT!! That tower is earthquake-proof and exam-ready!'
        : accuracy >= 60
        ? 'Solid build!! A tiny wobble on a couple floors, one more run and you’re unstoppable.'
        : 'Okayyy chaotic construction site—run it back and lock those beams in!';

    return (
      <div className="min-h-screen w-full relative z-10 flex flex-col max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-10 animate-screen-blur">
        <div className="flex items-center justify-between mb-5">
          <button
            onClick={onExit}
            className="btn-pill-glass px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <span className="text-xs font-semibold uppercase tracking-widest text-sky-200/80">
            Blueprint Tower Complete
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-6 items-stretch">
          {/* Left: Finished 3D-styled Tower Showcase */}
          <div className="glass-strip rounded-3xl p-6 flex flex-col items-center justify-between text-center">
            <MascotCompanion
              mood={survived ? 'celebrating' : 'thinking'}
              size="lg"
              badge={survived ? `${solidFloors} Solid Floors` : 'Needs Reinforcement'}
            />

            <div className="w-full mt-5 flex flex-col-reverse items-center gap-1.5">
              {floors.map((f, idx) => (
                <div
                  key={`${f.roundId}-${idx}`}
                  className={`w-full max-w-[220px] px-3 py-2 rounded-xl border text-[11px] font-semibold truncate shadow-md ${
                    f.solid
                      ? 'bg-sky-400/20 border-sky-300/60 text-white'
                      : 'bg-rose-500/20 border-rose-400/50 text-rose-100'
                  }`}
                >
                  F{idx + 1} · {f.label}
                </div>
              ))}
              <div className="w-full max-w-[240px] h-2.5 rounded-full bg-sky-300/40 border border-sky-200/50 mt-1" />
            </div>
          </div>

          {/* Right: Summary White Sheet */}
          <div className="bg-white text-slate-900 rounded-[32px] p-6 sm:p-8 shadow-2xl flex flex-col justify-between">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 text-[#0D2558] text-xs font-bold mb-3">
                <Trophy className="w-3.5 h-3.5 text-amber-500" />
                {deck.title}
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 leading-tight">
                {survived ? 'Tower Standing Tall!' : 'Structural Collapse — Try Again!'}
              </h2>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">{verdict}</p>

              <div className="grid grid-cols-3 gap-3 mt-6">
                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 text-center">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase">Score</p>
                  <p className="text-2xl font-bold text-[#0D2558] mt-1">{score}</p>
                </div>
                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 text-center">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase">Accuracy</p>
                  <p className="text-2xl font-bold text-emerald-600 mt-1">{accuracy}%</p>
                </div>
                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 text-center">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase">Best Streak</p>
                  <p className="text-2xl font-bold text-amber-500 mt-1">x{Math.max(1, bestCombo)}</p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 mt-7 pt-5 border-t border-slate-100">
              <button
                onClick={onReplay}
                className="btn-pill-ink flex-1 min-w-[140px] py-3.5 px-5 rounded-full text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Play Again
              </button>
              <button
                onClick={onImportNew}
                className="btn-bouncy flex-1 min-w-[160px] py-3.5 px-5 rounded-full text-sm font-semibold bg-sky-50 text-[#0D2558] border border-sky-200 hover:bg-sky-100 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                Import New PDF
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------- ACTIVE GAMEPLAY SCREEN ----------
  const roundModeLabel =
    currentRound?.type === 'beam'
      ? 'Load-Bearing Beam'
      : currentRound?.type === 'fault'
      ? 'Fault Inspector'
      : 'Circuit Match';

  const RoundIcon =
    currentRound?.type === 'beam' ? Layers : currentRound?.type === 'fault' ? ShieldAlert : Zap;

  return (
    <div className="min-h-screen w-full relative z-10 flex flex-col max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
      {/* Top HUD */}
      <header className="flex items-center justify-between gap-3 mb-4 sm:mb-6">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={onExit}
            className="btn-pill-glass w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
            title="Exit game"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-sky-300/90">
              {battleLabel ? `${battleLabel} · ` : ''}Floor {roundIdx + 1} of {totalRounds}
            </p>
            <h1 className="text-base sm:text-lg font-bold text-white truncate">{deck.title}</h1>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Hearts */}
          <div className="glass-strip px-3 py-1.5 rounded-full flex items-center gap-1">
            {[0, 1, 2].map((i) => (
              <Heart
                key={i}
                className={`w-4 h-4 transition-all duration-300 ${
                  i < hearts ? 'text-rose-400 fill-rose-400 scale-100' : 'text-white/20 scale-75'
                }`}
              />
            ))}
          </div>

          {/* Score & Combo */}
          <div className="glass-strip px-3.5 py-1.5 rounded-full flex items-center gap-2 text-xs font-bold">
            <span className="text-white">{score} pts</span>
            {combo >= 2 && (
              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-400/25 text-amber-200 border border-amber-300/40">
                <Flame className="w-3 h-3" />x{combo}
              </span>
            )}
          </div>

          <button
            onClick={() => setMuted((m) => !m)}
            className="btn-pill-glass w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
            title={muted ? 'Unmute game sounds' : 'Mute game sounds'}
          >
            {muted ? <VolumeX className="w-4 h-4 text-blue-200" /> : <Volume2 className="w-4 h-4 text-sky-200" />}
          </button>
        </div>
      </header>

      {/* Progress Blueprint Bar */}
      <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden mb-5">
        <div
          className="h-full rounded-full bg-gradient-to-r from-sky-300 to-cyan-200 transition-all duration-500 ease-out shadow-[0_0_12px_rgba(125,211,252,0.8)]"
          style={{ width: `${Math.round(((roundIdx + (resolved ? 1 : 0)) / Math.max(1, totalRounds)) * 100)}%` }}
        />
      </div>

      {/* Main Responsive Stage: Tower + Fey on Left/Top, Play Deck on Right/Bottom */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-5 lg:gap-7 items-start">
        {/* Left / Top Architectural Blueprint Stage */}
        <TiltCard
          maxTilt={5}
          className={`glass-strip rounded-[28px] p-4 sm:p-5 flex flex-row lg:flex-col items-center justify-between gap-4 ${
            towerShake ? 'animate-tower-shake' : ''
          }`}
        >
          {/* Fey Foreman */}
          <div className="flex items-center lg:flex-col gap-3 lg:text-center flex-1 lg:w-full">
            <MascotCompanion mood={feyMood} size="md" showHalo={true} />
            <div className="bg-white/10 border border-white/15 rounded-2xl px-3.5 py-2.5 text-xs text-blue-50 leading-relaxed max-w-[260px]">
              {feyQuip}
            </div>
          </div>

          {/* Live Growing 3D-Styled Blueprint Tower */}
          <div className="hidden sm:flex flex-col items-center w-36 lg:w-full pt-2 lg:pt-4 lg:border-t lg:border-white/10">
            <div className="flex items-center justify-between w-full text-[10px] font-semibold uppercase tracking-wider text-sky-200/75 mb-2">
              <span>Tower Blueprint</span>
              <span>{solidFloors}/{totalRounds} F</span>
            </div>

            <div className="w-full min-h-[120px] lg:min-h-[190px] rounded-2xl bg-[#071535]/70 border border-sky-300/20 p-3 flex flex-col-reverse items-center justify-start gap-1.5 relative overflow-hidden">
              {/* Ground datum line */}
              <div className="w-full h-1.5 rounded-full bg-sky-300/40 shrink-0" />

              {floors.length === 0 && (
                <p className="text-[11px] text-blue-200/50 my-auto text-center">
                  Solve Floor 1 to lay the foundation!
                </p>
              )}

              {floors.map((f, idx) => (
                <div
                  key={`${f.roundId}-${idx}`}
                  className={`animate-floor-drop w-full px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center justify-between gap-1.5 shadow-sm ${
                    f.solid
                      ? 'bg-sky-400/20 border-sky-300/60 text-sky-50 shadow-[0_4px_12px_rgba(56,189,248,0.2)]'
                      : 'bg-rose-500/20 border-rose-400/50 text-rose-100'
                  }`}
                >
                  <span className="truncate">
                    F{idx + 1} · {f.label}
                  </span>
                  {f.solid ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                  )}
                </div>
              ))}
            </div>
          </div>
        </TiltCard>

        {/* Right / Bottom Interactive Play Sheet */}
        {currentRound && (
          <div
            key={currentRound.id}
            className="animate-screen-blur bg-white text-slate-900 rounded-[32px] p-5 sm:p-7 shadow-[0_24px_60px_rgba(3,10,30,0.42)] flex flex-col justify-between min-h-[400px]"
          >
            <div>
              {/* Round Header Pill */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0D2558] text-white text-[11px] font-semibold tracking-wide">
                  <RoundIcon className="w-3.5 h-3.5 text-sky-300" />
                  {roundModeLabel}
                </span>
                <span className="text-xs font-medium text-slate-500 bg-slate-100 px-3 py-1 rounded-full truncate max-w-[220px]">
                  {currentRound.topicTitle}
                </span>
              </div>

              {/* ROUND TYPE 1: LOAD-BEARING BEAM */}
              {currentRound.type === 'beam' && (
                <div>
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
                    {currentRound.prompt}
                  </h2>
                  {currentRound.clue && !resolved && (
                    <p className="inline-flex items-center gap-1.5 text-xs text-sky-700 bg-sky-50 border border-sky-200/80 px-3 py-1.5 rounded-xl mt-3">
                      <Wrench className="w-3.5 h-3.5 shrink-0" />
                      Blueprint hint: {currentRound.clue}
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-5">
                    {currentRound.options.map((opt, idx) => {
                      const isCorrect = idx === currentRound.correctIndex;
                      const isPicked = resolved?.picked === idx;
                      let stateStyle =
                        'bg-slate-50 hover:bg-sky-50/80 border-slate-200 hover:border-sky-300 text-slate-800';
                      if (resolved) {
                        if (isCorrect) {
                          stateStyle = 'bg-emerald-50 border-emerald-400 text-emerald-950 ring-2 ring-emerald-200';
                        } else if (isPicked) {
                          stateStyle = 'bg-rose-50 border-rose-400 text-rose-900';
                        } else {
                          stateStyle = 'bg-slate-50/60 border-slate-200/60 text-slate-400 opacity-70';
                        }
                      }

                      return (
                        <button
                          key={idx}
                          disabled={Boolean(resolved)}
                          onClick={() => handleBeamPick(idx)}
                          className={`btn-bouncy text-left p-4 rounded-2xl border-2 flex items-start gap-3 cursor-pointer disabled:cursor-default ${stateStyle}`}
                        >
                          <span className="w-7 h-7 rounded-lg bg-white border border-slate-200 text-xs font-bold text-[#0D2558] flex items-center justify-center shrink-0 shadow-xs">
                            {idx + 1}
                          </span>
                          <span className="text-sm font-medium leading-snug">{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ROUND TYPE 2: FAULT INSPECTOR */}
              {currentRound.type === 'fault' && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Inspect this blueprint claim — will it hold or crack?
                  </p>
                  <div className="rounded-2xl bg-[#091A3E] text-white p-5 sm:p-6 border border-sky-400/30 shadow-inner relative overflow-hidden">
                    <div className="absolute top-2 right-3 text-[10px] font-mono text-sky-300/60">
                      STRESS TEST #{roundIdx + 1}
                    </div>
                    <p className="text-base sm:text-lg font-semibold leading-relaxed pr-6">
                      “{currentRound.statement}”
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3.5 mt-5">
                    <button
                      disabled={Boolean(resolved)}
                      onClick={() => handleFaultPick(true)}
                      className={`btn-bouncy p-5 rounded-2xl border-2 flex flex-col items-center justify-center gap-2 cursor-pointer disabled:cursor-default ${
                        resolved
                          ? currentRound.isSolid
                            ? 'bg-emerald-50 border-emerald-500 text-emerald-900 ring-2 ring-emerald-200'
                            : resolved.picked === true
                            ? 'bg-rose-50 border-rose-400 text-rose-900'
                            : 'bg-slate-50 border-slate-200 text-slate-400 opacity-65'
                          : 'bg-emerald-50/70 hover:bg-emerald-100/80 border-emerald-200 hover:border-emerald-400 text-emerald-900'
                      }`}
                    >
                      <CheckCircle2 className="w-7 h-7 text-emerald-600" />
                      <span className="text-sm sm:text-base font-bold">SOLID</span>
                      <span className="text-[11px] text-emerald-700/80 hidden sm:inline">Press S or ←</span>
                    </button>

                    <button
                      disabled={Boolean(resolved)}
                      onClick={() => handleFaultPick(false)}
                      className={`btn-bouncy p-5 rounded-2xl border-2 flex flex-col items-center justify-center gap-2 cursor-pointer disabled:cursor-default ${
                        resolved
                          ? !currentRound.isSolid
                            ? 'bg-emerald-50 border-emerald-500 text-emerald-900 ring-2 ring-emerald-200'
                            : resolved.picked === false
                            ? 'bg-rose-50 border-rose-400 text-rose-900'
                            : 'bg-slate-50 border-slate-200 text-slate-400 opacity-65'
                          : 'bg-rose-50/70 hover:bg-rose-100/80 border-rose-200 hover:border-rose-400 text-rose-900'
                      }`}
                    >
                      <ShieldAlert className="w-7 h-7 text-rose-600" />
                      <span className="text-sm sm:text-base font-bold">CRACKED</span>
                      <span className="text-[11px] text-rose-700/80 hidden sm:inline">Press C or →</span>
                    </button>
                  </div>
                </div>
              )}

              {/* ROUND TYPE 3: WIRE THE CIRCUITS */}
              {currentRound.type === 'wire' && (
                <WireBoard
                  round={currentRound}
                  shuffledMatches={shuffledMatches}
                  selectedTermIdx={selectedTermIdx}
                  matchedPairs={matchedPairs}
                  wrongWireFlash={wrongWireFlash}
                  disabled={Boolean(resolved)}
                  onSelectTerm={(idx) => setSelectedTermIdx(idx)}
                  onSelectMatch={handleWireMatchPick}
                />
              )}
            </div>

            {/* Resolution Banner & Next Floor Button */}
            {resolved && (
              <div className="mt-6 pt-5 border-t border-slate-100 animate-screen-blur">
                <div
                  className={`rounded-2xl p-4 mb-4 flex items-start gap-3 ${
                    resolved.correct
                      ? 'bg-emerald-50 border border-emerald-200 text-emerald-950'
                      : 'bg-rose-50 border border-rose-200 text-rose-950'
                  }`}
                >
                  {resolved.correct ? (
                    <Sparkles className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div className="text-sm leading-relaxed">
                    <span className="font-bold mr-1.5">
                      {resolved.correct ? 'Floor Locked!' : 'Structural Note:'}
                    </span>
                    {resolved.explanation}
                  </div>
                </div>

                <button
                  onClick={handleNextRound}
                  className="btn-pill-ink w-full py-3.5 px-6 rounded-full text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  {roundIdx + 1 >= totalRounds || hearts <= 0 ? 'Inspect Finished Tower' : 'Next Floor →'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

interface WireBoardProps {
  round: WireRound;
  shuffledMatches: { text: string; origIdx: number }[];
  selectedTermIdx: number | null;
  matchedPairs: Record<number, number>;
  wrongWireFlash: number | null;
  disabled: boolean;
  onSelectTerm: (idx: number) => void;
  onSelectMatch: (rightShuffledIdx: number, origPairIdx: number) => void;
}

const WireBoard: React.FC<WireBoardProps> = ({
  round,
  shuffledMatches,
  selectedTermIdx,
  matchedPairs,
  wrongWireFlash,
  disabled,
  onSelectTerm,
  onSelectMatch,
}) => {
  return (
    <div>
      <h2 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">{round.prompt}</h2>
      <p className="text-xs text-slate-500 mt-1">
        Tap a term on the left, then tap its matching blueprint meaning on the right.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-5">
        {/* Left: Terms */}
        <div className="space-y-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Nodes</p>
          {round.pairs.map((p, idx) => {
            const isMatched = matchedPairs[idx] !== undefined;
            const isSelected = selectedTermIdx === idx;
            const color = WIRE_COLORS[idx % WIRE_COLORS.length];
            return (
              <button
                key={idx}
                disabled={disabled || isMatched}
                onClick={() => onSelectTerm(idx)}
                className={`btn-bouncy w-full text-left px-4 py-3.5 rounded-2xl border-2 flex items-center justify-between gap-2 text-sm font-semibold cursor-pointer disabled:cursor-default ${
                  isMatched
                    ? color.bg
                    : isSelected
                    ? 'bg-[#0D2558] text-white border-[#0D2558] shadow-md'
                    : 'bg-slate-50 border-slate-200 hover:border-sky-300 text-slate-800'
                }`}
              >
                <span className="truncate">{p.term}</span>
                <span
                  className={`w-3 h-3 rounded-full shrink-0 ${
                    isMatched ? color.dot : isSelected ? 'bg-sky-300' : 'bg-slate-300'
                  }`}
                />
              </button>
            );
          })}
        </div>

        {/* Right: Shuffled Matches */}
        <div className="space-y-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Matches</p>
          {shuffledMatches.map((m, sIdx) => {
            const matchedTermIdx = Object.entries(matchedPairs).find(
              ([, val]) => val === m.origIdx
            )?.[0];
            const isMatched = matchedTermIdx !== undefined;
            const color =
              isMatched ? WIRE_COLORS[Number(matchedTermIdx) % WIRE_COLORS.length] : null;
            const isWrong = wrongWireFlash === sIdx;

            return (
              <button
                key={sIdx}
                disabled={disabled || isMatched || selectedTermIdx === null}
                onClick={() => onSelectMatch(sIdx, m.origIdx)}
                className={`btn-bouncy w-full text-left px-4 py-3.5 rounded-2xl border-2 flex items-center gap-2.5 text-sm font-medium cursor-pointer disabled:cursor-default ${
                  isMatched && color
                    ? color.bg
                    : isWrong
                    ? 'bg-rose-50 border-rose-400 text-rose-900 animate-tower-shake'
                    : selectedTermIdx !== null
                    ? 'bg-sky-50/50 border-sky-200 hover:border-sky-400 text-slate-800'
                    : 'bg-slate-50 border-slate-200 text-slate-500'
                }`}
              >
                <span
                  className={`w-3 h-3 rounded-full shrink-0 ${
                    isMatched && color ? color.dot : selectedTermIdx !== null ? 'bg-sky-400' : 'bg-slate-300'
                  }`}
                />
                <span className="leading-snug">{m.text}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
