import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Heart,
  Mic,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { Topic } from '../types';
import { speakText, stopSpeaking } from '../lib/voice';
import { MascotCompanion } from './MascotCompanion';

interface DoomscrollFeedProps {
  topics: Topic[];
  onExit: () => void;
  onPracticeTopic: (topic: Topic) => void;
}

interface StudyReel {
  id: string;
  topic: Topic;
  kind: 'hook' | 'terms' | 'recall';
  kicker: string;
  headline: string;
  body: string;
  terms: string[];
  gradient: string;
  narration: string;
}

const REEL_GRADIENTS = [
  'from-[#091A3E] via-[#123372] to-[#0B224F]',
  'from-[#0F172A] via-[#1E3A8A] to-[#0C4A6E]',
  'from-[#17123B] via-[#312E81] to-[#0F275C]',
  'from-[#082F49] via-[#0E7490] to-[#091A3E]',
  'from-[#1E1B4B] via-[#1D4ED8] to-[#091A3E]',
];

function buildReelsFromTopics(topics: Topic[]): StudyReel[] {
  const reels: StudyReel[] = [];
  topics.forEach((topic, idx) => {
    const sentences = String(topic.summary || '')
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const terms = Array.isArray(topic.key_terms) ? topic.key_terms : [];

    // Reel 1: Fast 15-sec Hook & Core Idea
    reels.push({
      id: `${topic.id}-hook`,
      topic,
      kind: 'hook',
      kicker: '60-SEC EXPLAINER',
      headline: topic.title,
      body: sentences.slice(0, 2).join(' ') || topic.summary,
      terms: terms.slice(0, 4),
      gradient: REEL_GRADIENTS[idx % REEL_GRADIENTS.length],
      narration: `Quick breakdown of ${topic.title}. ${sentences.slice(0, 2).join(' ')}`,
    });

    // Reel 2: Key Terms Deep Dive (if topic has key terms)
    if (terms.length >= 2) {
      reels.push({
        id: `${topic.id}-terms`,
        topic,
        kind: 'terms',
        kicker: 'MUST-KNOW KEYWORDS',
        headline: `Lock in these ${terms.length} terms for ${topic.title}`,
        body:
          sentences[2] ||
          topic.source_excerpt?.slice(0, 220) ||
          `Connect ${terms.slice(0, 3).join(', ')} together so you can explain ${topic.title} without peeking.`,
        terms,
        gradient: REEL_GRADIENTS[(idx + 2) % REEL_GRADIENTS.length],
        narration: `Don't skip these keywords for ${topic.title}: ${terms.slice(0, 4).join(', ')}.`,
      });
    }

    // Reel 3: Active Recall Pop-Check
    reels.push({
      id: `${topic.id}-recall`,
      topic,
      kind: 'recall',
      kicker: 'STOP SCROLLING · QUICK CHECK',
      headline: `Can you explain "${topic.title}" in 1 sentence right now?`,
      body: topic.summary,
      terms: terms.slice(0, 3),
      gradient: REEL_GRADIENTS[(idx + 4) % REEL_GRADIENTS.length],
      narration: `Pause! Try explaining ${topic.title} out loud right now before you scroll to the next reel.`,
    });
  });
  return reels;
}

export const DoomscrollFeed: React.FC<DoomscrollFeedProps> = ({
  topics,
  onExit,
  onPracticeTopic,
}) => {
  const reels = useMemo(() => buildReelsFromTopics(topics), [topics]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [voiceOn, setVoiceOn] = useState(false);
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({});
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [wordHighlight, setWordHighlight] = useState(0);

  const activeReel = reels[activeIdx];

  // Kinetic subtitle word highlight ticker (TikTok-style pacing!)
  useEffect(() => {
    setWordHighlight(0);
    if (!activeReel) return;
    const words = activeReel.body.split(/\s+/);
    const interval = window.setInterval(() => {
      setWordHighlight((w) => (w + 1) % Math.max(1, words.length));
    }, 260);
    return () => window.clearInterval(interval);
  }, [activeIdx, activeReel]);

  // Optional live Fey voice narration on active reel
  useEffect(() => {
    if (!voiceOn || !activeReel) {
      stopSpeaking();
      return;
    }
    void speakText(activeReel.narration, {
      speechRate: 1.05,
      recognitionLang: 'en-US',
      autoReadAloud: true,
    });
    return () => {
      stopSpeaking();
    };
  }, [voiceOn, activeReel]);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  // Track active reel on scroll
  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    const h = el.clientHeight || 1;
    const idx = Math.round(el.scrollTop / h);
    if (idx !== activeIdx && idx >= 0 && idx < reels.length) {
      setActiveIdx(idx);
    }
  };

  const scrollToIdx = (nextIdx: number) => {
    const el = containerRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(reels.length - 1, nextIdx));
    el.scrollTo({ top: clamped * el.clientHeight, behavior: 'smooth' });
    setActiveIdx(clamped);
  };

  // Keyboard Up/Down navigation for desktop
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        scrollToIdx(activeIdx + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        scrollToIdx(activeIdx - 1);
      } else if (e.key === 'Escape') {
        onExit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIdx, reels.length, onExit]);

  if (reels.length === 0) {
    return (
      <div className="min-h-screen bg-blueprint-dark flex flex-col items-center justify-center p-6 text-center">
        <MascotCompanion mood="idle" size="lg" />
        <h2 className="text-xl font-bold text-white mt-4">No Study Reels Yet</h2>
        <p className="text-sm text-blue-100/80 mt-1 max-w-xs">
          Add notes, a PDF, or a PowerPoint first and Blueprint will turn them into scrollable study reels!
        </p>
        <button
          type="button"
          onClick={onExit}
          className="mt-5 btn-pill-paper rounded-full px-6 py-2.5 text-sm font-bold cursor-pointer"
        >
          Back to The Blueprint
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-[#050E24] text-white flex flex-col items-center justify-center">
      {/* Top Overlay Header */}
      <div className="fixed top-4 inset-x-0 z-30 max-w-md mx-auto px-4 flex items-center justify-between pointer-events-none">
        <button
          type="button"
          onClick={() => {
            stopSpeaking();
            onExit();
          }}
          className="pointer-events-auto btn-pill-glass px-3.5 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Exit
        </button>

        <div className="glass-strip px-3 py-1.5 rounded-full text-[11px] font-bold text-sky-200 inline-flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
          Study Reels · {activeIdx + 1}/{reels.length}
        </div>
      </div>

      {/* Desktop Side Up/Down Controls */}
      <div className="hidden md:flex flex-col gap-2 fixed right-8 top-1/2 -translate-y-1/2 z-30">
        <button
          type="button"
          disabled={activeIdx === 0}
          onClick={() => scrollToIdx(activeIdx - 1)}
          aria-label="Previous reel"
          className="btn-pill-glass w-11 h-11 rounded-full flex items-center justify-center disabled:opacity-30 cursor-pointer"
        >
          <ChevronUp className="w-5 h-5" />
        </button>
        <button
          type="button"
          disabled={activeIdx >= reels.length - 1}
          onClick={() => scrollToIdx(activeIdx + 1)}
          aria-label="Next reel"
          className="btn-pill-glass w-11 h-11 rounded-full flex items-center justify-center disabled:opacity-30 cursor-pointer"
        >
          <ChevronDown className="w-5 h-5" />
        </button>
      </div>

      {/* Vertical Scroll-Snap Reels Viewport */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="w-full max-w-md h-full md:h-[90vh] md:rounded-[34px] overflow-y-scroll snap-y snap-mandatory shadow-2xl border-0 md:border md:border-white/15"
        style={{ scrollbarWidth: 'none' }}
      >
        {reels.map((reel, idx) => {
          const isActive = idx === activeIdx;
          const isLiked = Boolean(likedIds[reel.id]);
          const isRevealed = Boolean(revealedIds[reel.id]);
          const words = reel.body.split(/\s+/);

          return (
            <section
              key={reel.id}
              className={`relative h-full w-full snap-start bg-gradient-to-br ${reel.gradient} flex flex-col justify-between p-6 pt-18 pb-8 overflow-hidden`}
            >
              {/* Subtle Blueprint Grid Overlay */}
              <div
                aria-hidden="true"
                className="absolute inset-0 opacity-20 pointer-events-none"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(255,255,255,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.12) 1px, transparent 1px)',
                  backgroundSize: '36px 36px',
                }}
              />

              {/* Top Reel Progress Bar */}
              <div className="relative z-10 w-full h-1 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-sky-300 transition-all duration-300"
                  style={{ width: `${Math.round(((idx + 1) / reels.length) * 100)}%` }}
                />
              </div>

              {/* Center Educational Reel Stage */}
              <div className="relative z-10 flex-1 flex flex-col justify-center pr-12 space-y-4">
                <span className="self-start inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[10px] font-bold uppercase tracking-widest text-sky-200">
                  {reel.kicker}
                </span>

                <h2 className="text-2xl sm:text-3xl font-bold text-white leading-tight tracking-tight">
                  {reel.headline}
                </h2>

                {reel.kind === 'recall' && !isRevealed ? (
                  <div className="space-y-3">
                    <p className="text-sm text-blue-100/80">
                      Say your answer out loud first—then tap below to check your notes!
                    </p>
                    <button
                      type="button"
                      onClick={() => setRevealedIds((p) => ({ ...p, [reel.id]: true }))}
                      className="btn-pill-paper rounded-full px-5 py-2.5 text-xs font-bold cursor-pointer"
                    >
                      Reveal Answer
                    </button>
                  </div>
                ) : (
                  <p className="text-base sm:text-lg font-semibold leading-relaxed text-blue-50">
                    {words.map((word, wIdx) => (
                      <span
                        key={wIdx}
                        className={
                          isActive && wIdx === wordHighlight
                            ? 'bg-sky-300 text-[#091A3E] px-1 rounded-md transition-colors'
                            : 'transition-colors'
                        }
                      >
                        {word}{' '}
                      </span>
                    ))}
                  </p>
                )}

                {reel.terms.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {reel.terms.map((term) => (
                      <span
                        key={term}
                        className="rounded-full bg-white/12 border border-white/20 px-3 py-1 text-xs font-semibold text-sky-100"
                      >
                        #{term}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Bottom Fey Narrator Bar */}
              <div className="relative z-10 flex items-end justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <MascotCompanion
                    mood={isActive && voiceOn ? 'speaking' : 'dancing'}
                    size="sm"
                    showHalo={false}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">@fey_studyreels</p>
                    <p className="text-[11px] text-blue-200/80 truncate">
                      {idx < reels.length - 1 ? 'Swipe up for next note ↑' : 'End of deck · Swipe up to review'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Right-Side TikTok Action Rail */}
              <div className="absolute right-3.5 bottom-24 z-20 flex flex-col items-center gap-4">
                <button
                  type="button"
                  onClick={() => setLikedIds((p) => ({ ...p, [reel.id]: !p[reel.id] }))}
                  className="flex flex-col items-center gap-1 cursor-pointer"
                >
                  <span
                    className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md border transition-transform active:scale-90 ${
                      isLiked
                        ? 'bg-rose-500 border-rose-400 text-white'
                        : 'bg-white/15 border-white/20 text-white'
                    }`}
                  >
                    <Heart className={`w-5 h-5 ${isLiked ? 'fill-white' : ''}`} />
                  </span>
                  <span className="text-[10px] font-bold text-blue-100">{isLiked ? 'Saved' : 'Like'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setVoiceOn((v) => !v)}
                  className="flex flex-col items-center gap-1 cursor-pointer"
                >
                  <span
                    className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md border transition-transform active:scale-90 ${
                      voiceOn
                        ? 'bg-sky-400 border-sky-200 text-[#091A3E]'
                        : 'bg-white/15 border-white/20 text-white'
                    }`}
                  >
                    {voiceOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
                  </span>
                  <span className="text-[10px] font-bold text-blue-100">{voiceOn ? 'Voice On' : 'Muted'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    stopSpeaking();
                    onPracticeTopic(reel.topic);
                  }}
                  className="flex flex-col items-center gap-1 cursor-pointer"
                >
                  <span className="w-11 h-11 rounded-full bg-white text-[#091A3E] flex items-center justify-center shadow-lg transition-transform active:scale-90">
                    <Mic className="w-5 h-5" />
                  </span>
                  <span className="text-[10px] font-bold text-blue-100">Teach</span>
                </button>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
