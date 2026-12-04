import React from 'react';
import { ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react';
import { MascotCompanion } from './MascotCompanion';
import type { GapReport, Session, Topic } from '../types';

interface GapReportViewProps {
  topic: Topic;
  session: Session;
  report: GapReport;
  hasQuiz: boolean;
  onStartQuiz: () => void;
  onPracticeAgain: () => void;
  onBack: () => void;
}

export const GapReportView: React.FC<GapReportViewProps> = ({
  topic,
  session,
  report,
  hasQuiz,
  onStartQuiz,
  onPracticeAgain,
  onBack,
}) => {
  const isSolid = report.suggested_status === 'solid';

  return (
    <div className="min-h-screen bg-blueprint-dark flex flex-col">
      {/* Top Bar */}
      <header className="max-w-5xl w-full mx-auto px-5 sm:px-6 lg:px-8 pt-5 pb-4 flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="w-9 h-9 rounded-full bg-white/12 hover:bg-white/18 text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <span className="text-xs font-medium text-blue-200/80">Session Report</span>
        <div className="w-9" />
      </header>

      {/* Two-Column Desktop Split / Vertical Mobile Split */}
      <div className="max-w-5xl w-full mx-auto flex-1 flex flex-col lg:grid lg:grid-cols-12 lg:gap-8 lg:px-8 lg:pb-12 lg:items-start">
        <section className="lg:col-span-5 lg:sticky lg:top-8 px-6 lg:px-7 pb-7 lg:py-8 lg:glass-strip lg:rounded-[30px]">
          <div className="flex lg:flex-col items-center lg:items-start gap-4">
            <div className="shrink-0">
              <MascotCompanion mood={isSolid ? 'celebrating' : 'idle'} size="md" />
            </div>
            <div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold ${
                  isSolid ? 'bg-emerald-400/20 text-emerald-200' : 'bg-amber-400/20 text-amber-200'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${isSolid ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                {isSolid ? 'Solid understanding' : 'Shaky — almost there'}
              </span>
              <h1 className="mt-2.5 text-2xl lg:text-3xl font-semibold tracking-[-0.025em] text-white leading-tight">
                {isSolid ? 'You taught Fey like a pro' : "Here's what to lock in"}
              </h1>
              <p className="mt-1.5 text-xs lg:text-sm text-blue-100/75">{topic.title}</p>
            </div>
          </div>
        </section>

        <main className="lg:col-span-7 sheet-surface sheet-surface-desktop flex-1 w-full px-6 pt-6 pb-8 flex flex-col justify-between gap-6">
          <div className="space-y-6">
            <section className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <h2 className="text-sm font-semibold text-slate-900">Explained well</h2>
              </div>
              <ul className="space-y-2">
                {(report.explained_well || []).map((item, idx) => (
                  <li key={idx} className="rounded-2xl bg-[#F4F8F6] px-4 py-3 text-[13.5px] text-slate-700 leading-relaxed">
                    {item}
                  </li>
                ))}
              </ul>
            </section>

            <section className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                <h2 className="text-sm font-semibold text-slate-900">Gaps to fill</h2>
              </div>
              {report.gaps?.length ? (
                <ul className="space-y-2">
                  {report.gaps.map((item, idx) => (
                    <li key={idx} className="rounded-2xl bg-[#FFFBF2] px-4 py-3 text-[13.5px] text-slate-700 leading-relaxed">
                      {item}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-2xl bg-[#F8FAFC] px-4 py-3 text-[13.5px] text-slate-600">
                  No major gaps spotted—you covered the main ideas.
                </p>
              )}
            </section>

            <section className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                <h2 className="text-sm font-semibold text-slate-900">Quick fixes</h2>
              </div>
              {report.misconceptions?.length ? (
                <ul className="space-y-2">
                  {report.misconceptions.map((item, idx) => (
                    <li key={idx} className="rounded-2xl bg-rose-50/70 px-4 py-3 text-[13.5px] text-slate-700 leading-relaxed">
                      {item}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-2xl bg-[#F4F8F6] px-4 py-3 text-[13.5px] text-emerald-800 font-medium">
                  Zero mix-ups detected.
                </p>
              )}
            </section>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            {hasQuiz && (
              <button
                type="button"
                onClick={onStartQuiz}
                className="flex-1 btn-pill-ink rounded-full py-3.5 px-5 text-[14px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                {session.quiz_score !== null ? 'Retake 5-Question Quiz' : 'Start 5-Question Quiz'}
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onPracticeAgain}
              className="rounded-full bg-[#F1F4F9] hover:bg-slate-200/80 text-slate-800 py-3.5 px-5 text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Practice again
            </button>
          </div>
        </main>
      </div>
    </div>
  );
};
