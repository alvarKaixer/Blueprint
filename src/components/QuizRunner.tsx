import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, XCircle, ArrowRight, RotateCcw } from 'lucide-react';
import { MascotCompanion } from './MascotCompanion';
import type { QuizData, Session, Topic } from '../types';
import { api } from '../lib/api';

interface QuizRunnerProps {
  topic: Topic;
  session: Session;
  quiz: QuizData;
  onFinished: (payload: { score: number; total: number; status: 'shaky' | 'solid'; topic: Topic; session: Session }) => void;
  onBackToReport: () => void;
  onBackToDeck: () => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export const QuizRunner: React.FC<QuizRunnerProps> = ({
  topic,
  session,
  quiz,
  onFinished,
  onBackToReport,
  onBackToDeck,
}) => {
  const questions = quiz.questions || [];
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ score: number; total: number; status: 'shaky' | 'solid' } | null>(null);

  const currentQ = questions[currentIdx];
  const isAnswered = selectedIdx !== null;
  const isCorrect = isAnswered && selectedIdx === currentQ.correct_index;

  const handleChoose = (optIdx: number) => {
    if (isAnswered) return;
    setSelectedIdx(optIdx);
  };

  const handleNext = async () => {
    if (selectedIdx === null) return;
    const nextAnswers = [...answers, selectedIdx];
    setAnswers(nextAnswers);

    if (currentIdx < questions.length - 1) {
      setCurrentIdx((i) => i + 1);
      setSelectedIdx(null);
      return;
    }

    if (session.id.startsWith('offline-') || !navigator.onLine) {
      const localScore = nextAnswers.reduce((sum, ans, i) => sum + (ans === questions[i].correct_index ? 1 : 0), 0);
      const status: 'shaky' | 'solid' = localScore / Math.max(1, questions.length) >= 0.8 ? 'solid' : 'shaky';
      const updatedTopic: Topic = { ...topic, status };
      const updatedSession: Session = { ...session, quiz_score: localScore };
      setResult({ score: localScore, total: questions.length, status });
      onFinished({ score: localScore, total: questions.length, status, topic: updatedTopic, session: updatedSession });
      return;
    }

    setSubmitting(true);
    try {
      const saved = await api.submitQuiz(session.id, nextAnswers);
      setResult({ score: saved.score, total: saved.total, status: saved.status });
      onFinished(saved);
    } catch {
      const localScore = nextAnswers.reduce((sum, ans, i) => sum + (ans === questions[i].correct_index ? 1 : 0), 0);
      const status: 'shaky' | 'solid' = localScore / questions.length >= 0.8 ? 'solid' : 'shaky';
      setResult({
        score: localScore,
        total: questions.length,
        status,
      });
      onFinished({
        score: localScore,
        total: questions.length,
        status,
        topic: { ...topic, status },
        session: { ...session, quiz_score: localScore },
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    const pct = Math.round((result.score / Math.max(1, result.total)) * 100);
    const isSolid = result.status === 'solid';

    return (
      <div className="min-h-screen bg-blueprint-dark flex flex-col justify-between lg:justify-center">
        <div className="max-w-4xl w-full mx-auto flex-1 lg:flex-initial flex flex-col justify-between lg:grid lg:grid-cols-12 lg:items-center lg:gap-10 lg:px-8 lg:py-12">
          <div className="lg:col-span-5 px-6 pt-14 pb-10 lg:py-10 flex flex-col items-center text-center">
            <MascotCompanion mood={isSolid ? 'celebrating' : 'idle'} size="lg" />
            <p className="mt-5 text-xs font-medium text-blue-200/80 uppercase tracking-wider">Quiz complete</p>
            <h1 className="mt-2 text-5xl font-semibold tracking-[-0.03em] text-white tabular-nums">
              {result.score} / {result.total}
            </h1>
            <p className="mt-1 text-sm font-medium text-blue-100/75">{pct}% accuracy</p>
          </div>

          <div className="lg:col-span-7 sheet-surface sheet-surface-desktop px-6 pt-7 pb-9 lg:p-8 space-y-5">
            <div
              className={`rounded-2xl p-4 ${
                isSolid ? 'bg-emerald-50 text-emerald-950' : 'bg-amber-50 text-amber-950'
              }`}
            >
              <p className="text-sm font-semibold">
                Topic status: {isSolid ? 'Solid' : 'Shaky'}
              </p>
              <p className="mt-1 text-xs leading-relaxed opacity-85">
                {isSolid
                  ? `Nice work—"${topic.title}" is now marked Solid on your desk.`
                  : `You're getting close on "${topic.title}". Teach Fey one more quick round to reach Solid.`}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={onBackToDeck}
                className="flex-1 btn-pill-ink rounded-full py-3.5 px-5 text-sm font-semibold cursor-pointer"
              >
                Back to Topics
              </button>
              <button
                type="button"
                onClick={() => {
                  setCurrentIdx(0);
                  setSelectedIdx(null);
                  setAnswers([]);
                  setResult(null);
                }}
                className="rounded-full bg-[#F1F4F9] hover:bg-slate-200/80 text-slate-800 py-3.5 px-5 text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Retry
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const progressPct = ((currentIdx + (isAnswered ? 1 : 0)) / Math.max(1, questions.length)) * 100;

  return (
    <div className="min-h-screen bg-blueprint-dark flex flex-col">
      {/* Top Bar */}
      <header className="max-w-5xl w-full mx-auto px-5 sm:px-6 lg:px-8 pt-5 pb-4 flex items-center gap-3">
        <button
          type="button"
          onClick={onBackToReport}
          aria-label="Back"
          className="w-9 h-9 rounded-full bg-white/12 hover:bg-white/18 text-white flex items-center justify-center shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="flex-1">
          <div className="flex items-center justify-between text-xs font-medium text-blue-100/80 mb-1.5">
            <span className="truncate max-w-[75%]">{topic.title}</span>
            <span className="tabular-nums">
              {currentIdx + 1} / {questions.length}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full rounded-full bg-white transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </header>

      {/* Two-Column Desktop Split / Vertical Mobile Split */}
      <div className="max-w-5xl w-full mx-auto flex-1 flex flex-col lg:grid lg:grid-cols-12 lg:gap-8 lg:px-8 lg:pb-12 lg:items-start">
        <section className="lg:col-span-5 px-6 lg:px-7 pb-7 lg:py-8 lg:glass-strip lg:rounded-[30px]">
          <p className="text-xs font-medium text-blue-200/75 mb-2">Question {currentIdx + 1}</p>
          <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-white leading-snug">
            {currentQ.question}
          </h2>
        </section>

        <main className="lg:col-span-7 sheet-surface sheet-surface-desktop flex-1 w-full px-6 pt-6 pb-8 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            {currentQ.options.map((opt, idx) => {
              const isSelected = selectedIdx === idx;
              const isRightOption = idx === currentQ.correct_index;

              let rowClass =
                'bg-[#F8FAFC] border border-slate-200/90 hover:border-[#0D2558]/40 text-slate-900';
              let badgeClass = 'bg-white text-slate-700 border border-slate-200';

              if (isAnswered) {
                if (isRightOption) {
                  rowClass = 'bg-emerald-50 border border-emerald-400 text-emerald-950';
                  badgeClass = 'bg-emerald-600 text-white border-emerald-600';
                } else if (isSelected) {
                  rowClass = 'bg-rose-50 border border-rose-300 text-rose-950';
                  badgeClass = 'bg-rose-500 text-white border-rose-500';
                } else {
                  rowClass = 'bg-slate-50 border border-slate-100 text-slate-400 opacity-65';
                }
              }

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={isAnswered}
                  onClick={() => handleChoose(idx)}
                  className={`w-full rounded-2xl p-4 text-left flex items-center gap-3.5 transition-all cursor-pointer disabled:cursor-default ${rowClass}`}
                >
                  <span
                    className={`w-8 h-8 rounded-full font-semibold text-xs flex items-center justify-center shrink-0 ${badgeClass}`}
                  >
                    {OPTION_LETTERS[idx]}
                  </span>
                  <span className="text-[14px] font-medium leading-snug flex-1">{opt}</span>
                  {isAnswered && isRightOption && <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />}
                  {isAnswered && isSelected && !isRightOption && <XCircle className="w-5 h-5 text-rose-500 shrink-0" />}
                </button>
              );
            })}

            {isAnswered && (
              <div
                className={`mt-2 rounded-2xl p-4 flex items-center gap-3 ${
                  isCorrect ? 'bg-emerald-50 text-emerald-950' : 'bg-amber-50 text-amber-950'
                }`}
              >
                <MascotCompanion mood={isCorrect ? 'celebrating' : 'idle'} size="xs" showHalo={false} />
                <div className="flex-1 text-xs">
                  <p className="font-semibold">{isCorrect ? 'Spot on!' : 'Here is why:'}</p>
                  <p className="mt-0.5 text-slate-700 leading-relaxed">{currentQ.explanation}</p>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!isAnswered || submitting}
            onClick={handleNext}
            className="w-full btn-pill-ink rounded-full py-3.5 px-6 text-[15px] font-semibold flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
          >
            {submitting
              ? 'Saving...'
              : currentIdx < questions.length - 1
              ? 'Next'
              : 'See Score'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </main>
      </div>
    </div>
  );
};
