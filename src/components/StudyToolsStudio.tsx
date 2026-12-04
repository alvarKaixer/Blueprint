import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  HelpCircle,
  Layers,
  Lightbulb,
  ListChecks,
  Presentation,
  RotateCw,
  Save,
  Sparkles,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type {
  FlashcardItem,
  Material,
  StudyFlashcardDeck,
  StudySummarySheet,
  StudyToolOutput,
  StudyToolSource,
  Topic,
} from '../types';
import { api, ApiError } from '../lib/api';

interface StudyToolsStudioProps {
  userId: string;
  initialSource?: StudyToolSource;
  initialOutput?: StudyToolOutput;
  initialFile?: File | null;
  onClose: () => void;
  onSavedToLibrary: (material: Material, topics: Topic[]) => void;
}

const SOURCE_OPTIONS: {
  id: StudyToolSource;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'pdf', label: 'PDF', icon: FileText },
  { id: 'pptx', label: 'PowerPoint', icon: Presentation },
  { id: 'notes', label: 'Notes', icon: BookOpen },
  { id: 'quizlet', label: 'Quizlet', icon: ListChecks },
];

type FlashcardMode = 'flip' | 'cloze' | 'quiz';

export const StudyToolsStudio: React.FC<StudyToolsStudioProps> = ({
  userId,
  initialSource = 'pdf',
  initialOutput = 'flashcards',
  initialFile = null,
  onClose,
  onSavedToLibrary,
}) => {
  const [sourceType, setSourceType] = useState<StudyToolSource>(initialSource);
  const [outputMode, setOutputMode] = useState<StudyToolOutput>(initialOutput);
  const [title, setTitle] = useState('');
  const [textInput, setTextInput] = useState('');
  const [file, setFile] = useState<File | null>(initialFile);
  const [isDragging, setIsDragging] = useState(false);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedDone, setSavedDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Generated results
  const [summary, setSummary] = useState<StudySummarySheet | null>(null);
  const [flashcards, setFlashcards] = useState<StudyFlashcardDeck | null>(null);
  const [rawText, setRawText] = useState('');
  const [sourceMeta, setSourceMeta] = useState('');

  // Gizmo-style Active-Recall Player state
  const [playMode, setPlayMode] = useState<FlashcardMode>('flip');
  const [queue, setQueue] = useState<FlashcardItem[]>([]);
  const [flipped, setFlipped] = useState(false);
  const [showEli5, setShowEli5] = useState(false);
  const [masteredIds, setMasteredIds] = useState<Record<string, boolean>>({});
  const [streak, setStreak] = useState(0);

  // Cloze Fill-in-the-Blank state
  const [clozeInput, setClozeInput] = useState('');
  const [clozeResult, setClozeResult] = useState<'idle' | 'correct' | 'revealed'>('idle');

  // Multiple Choice Quiz state
  const [pickedChoice, setPickedChoice] = useState<string | null>(null);

  // Knowunity-style Collapsible Practice Questions
  const [openAnswers, setOpenAnswers] = useState<Record<number, boolean>>({});

  const hasResult = Boolean(summary || flashcards);
  const activeCard = queue[0];
  const totalCards = flashcards?.cards.length || 0;
  const masteredCount = Object.values(masteredIds).filter(Boolean).length;

  const resetCardInteractiveState = useCallback(() => {
    setFlipped(false);
    setShowEli5(false);
    setClozeInput('');
    setClozeResult('idle');
    setPickedChoice(null);
  }, []);

  // Build deterministic shuffled choices per card
  const shuffledChoices = useMemo(() => {
    if (!activeCard) return [];
    const base =
      activeCard.choices && activeCard.choices.length >= 2
        ? [...activeCard.choices]
        : [activeCard.answer || activeCard.back];
    // Ensure target answer is present
    const target = activeCard.answer || activeCard.back;
    if (!base.some((c) => c.toLowerCase() === target.toLowerCase())) {
      base[0] = target;
    }
    let h = activeCard.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 7);
    const out = [...base];
    for (let i = out.length - 1; i > 0; i--) {
      h = (h * 1103515245 + 12345) >>> 0;
      const j = h % (i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }, [activeCard]);

  // Spaced-Repetition Grading handler (Gizmo style)
  const gradeCard = useCallback(
    (grade: 'again' | 'hard' | 'good' | 'easy') => {
      if (!activeCard) return;
      const rest = queue.slice(1);
      if (grade === 'again') {
        setStreak(0);
        const insertAt = Math.min(rest.length, 2);
        rest.splice(insertAt, 0, activeCard);
        setQueue(rest);
      } else if (grade === 'hard') {
        const insertAt = Math.min(rest.length, 3);
        rest.splice(insertAt, 0, activeCard);
        setQueue(rest);
      } else {
        setStreak((s) => s + 1);
        setMasteredIds((prev) => ({ ...prev, [activeCard.id]: true }));
        setQueue(rest);
      }
      resetCardInteractiveState();
    },
    [activeCard, queue, resetCardInteractiveState]
  );

  // Keyboard shortcuts for Flip mode
  useEffect(() => {
    if (!flashcards || !activeCard || playMode !== 'flip') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === '1') {
        gradeCard('again');
      } else if (e.key === '2') {
        gradeCard('hard');
      } else if (e.key === '3') {
        gradeCard('good');
      } else if (e.key === '4') {
        gradeCard('easy');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flashcards, activeCard, playMode, gradeCard]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    setSavedDone(false);
    try {
      const res = await api.runStudyTool({
        sourceType,
        outputMode,
        title: title.trim() || undefined,
        text: sourceType === 'notes' || sourceType === 'quizlet' ? textInput : undefined,
        file: sourceType === 'pdf' || sourceType === 'pptx' ? file : null,
      });
      setRawText(res.rawText || '');
      setSourceMeta(res.sourceMeta || '');

      if (res.mode === 'summary' && res.summary) {
        setSummary(res.summary);
        setFlashcards(null);
        setOpenAnswers({});
      } else if (res.flashcards) {
        setFlashcards(res.flashcards);
        setSummary(null);
        setQueue([...res.flashcards.cards]);
        setMasteredIds({});
        setStreak(0);
        setPlayMode('flip');
        resetCardInteractiveState();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not generate study material right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveToDesk = async () => {
    if (saving || savedDone) return;
    setSaving(true);
    setError(null);
    try {
      const deckTitle = summary?.title || flashcards?.title || title.trim() || 'Study Tool Deck';
      const compiledText = summary
        ? [
            summary.title,
            summary.overview,
            ...summary.sections.map((s) => `${s.heading}\n${s.bullets.join('\n')}`),
          ].join('\n\n')
        : flashcards
        ? flashcards.cards.map((c) => `${c.front}: ${c.back}`).join('\n\n')
        : rawText;

      const { material, topics } = await api.createTextMaterial(userId, deckTitle, compiledText);
      onSavedToLibrary(material, topics);
      setSavedDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save to your study desk.');
    } finally {
      setSaving(false);
    }
  };

  const resetToForm = () => {
    setSummary(null);
    setFlashcards(null);
    setError(null);
    setSavedDone(false);
    setSourceMeta('');
  };

  const handleClozeCheck = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCard) return;
    const expected = (activeCard.answer || activeCard.back).trim().toLowerCase();
    const typed = clozeInput.trim().toLowerCase();
    if (!typed) return;
    const matched =
      typed === expected ||
      (typed.length >= 3 && (expected.includes(typed) || typed.includes(expected)));
    setClozeResult(matched ? 'correct' : 'revealed');
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#091A3E]/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-screen-blur">
      <div className="w-full max-w-2xl bg-white text-slate-900 rounded-t-[32px] sm:rounded-[32px] shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-[#0D2558] text-sky-300 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#091A3E] truncate">Study Tools</h2>
              <p className="text-xs text-slate-600 truncate">
                PDF, PowerPoint, Notes &amp; Quizlet → Deep Guides or Active-Recall Cards
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Study Tools"
            className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {!hasResult ? (
            <form onSubmit={handleGenerate} className="space-y-5">
              {/* Source Pills */}
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  1. Pick your material
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {SOURCE_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = sourceType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setSourceType(opt.id);
                          setFile(null);
                          setError(null);
                        }}
                        className={`btn-bouncy rounded-2xl py-2.5 px-2 border-2 flex items-center justify-center gap-2 text-xs font-bold cursor-pointer ${
                          active
                            ? 'bg-[#0D2558] text-white border-[#0D2558] shadow-sm'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-sky-300'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Output Mode Toggle */}
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  2. Choose study mode
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setOutputMode('flashcards')}
                    className={`btn-bouncy rounded-2xl p-3.5 border-2 text-left flex items-center gap-3 cursor-pointer ${
                      outputMode === 'flashcards'
                        ? 'bg-sky-50 border-[#0D2558] text-[#091A3E]'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-sky-300'
                    }`}
                  >
                    <Layers className="w-5 h-5 text-[#0D2558] shrink-0" />
                    <div>
                      <p className="text-xs font-bold">Active-Recall Cards</p>
                      <p className="text-[11px] text-slate-600">Flip, Cloze &amp; Quick Quiz</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOutputMode('summary')}
                    className={`btn-bouncy rounded-2xl p-3.5 border-2 text-left flex items-center gap-3 cursor-pointer ${
                      outputMode === 'summary'
                        ? 'bg-sky-50 border-[#0D2558] text-[#091A3E]'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-sky-300'
                    }`}
                  >
                    <BookOpen className="w-5 h-5 text-[#0D2558] shrink-0" />
                    <div>
                      <p className="text-xs font-bold">Deep Study Guide</p>
                      <p className="text-[11px] text-slate-600">Notes, Traps &amp; Practice Qs</p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Dynamic Source Input */}
              <div className="space-y-3">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Optional title (e.g. Organic Chemistry Ch. 5)"
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-900 focus:border-[#0D2558] focus:bg-white focus:outline-none"
                />

                {(sourceType === 'pdf' || sourceType === 'pptx') && (
                  <label
                    onDragEnter={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDragging(true);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDragging(true);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDragging(false);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDragging(false);
                      const dropped = e.dataTransfer?.files?.[0];
                      if (!dropped) return;
                      const name = dropped.name.toLowerCase();
                      if (name.endsWith('.pptx') || dropped.type.includes('presentation')) {
                        setSourceType('pptx');
                        setFile(dropped);
                        setError(null);
                      } else if (name.endsWith('.pdf') || dropped.type === 'application/pdf') {
                        setSourceType('pdf');
                        setFile(dropped);
                        setError(null);
                      } else {
                        setError('Please drop a PDF (.pdf) or PowerPoint (.pptx) file.');
                      }
                    }}
                    className={`block rounded-2xl border-2 border-dashed p-6 text-center cursor-pointer transition-all ${
                      isDragging
                        ? 'border-[#0D2558] bg-sky-100/70 scale-[1.01]'
                        : 'border-slate-300 hover:border-[#0D2558] bg-slate-50/70'
                    }`}
                  >
                    <Upload className="w-7 h-7 text-[#0D2558] mx-auto mb-2" />
                    <p className="text-sm font-bold text-[#091A3E]">
                      {isDragging
                        ? 'Drop your file here!'
                        : file
                        ? file.name
                        : sourceType === 'pdf'
                        ? 'Drop or tap to upload your PDF'
                        : 'Drop or tap to upload your PowerPoint (.pptx)'}
                    </p>
                    <p className="text-xs text-slate-600 mt-1">
                      {file ? `${Math.round(file.size / 1024)} KB ready` : 'Drag & drop or click · up to 50 MB'}
                    </p>
                    <input
                      type="file"
                      accept={
                        sourceType === 'pdf'
                          ? '.pdf,application/pdf'
                          : '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation'
                      }
                      onChange={(e) => setFile(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                  </label>
                )}

                {(sourceType === 'notes' || sourceType === 'quizlet') && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {sourceType === 'quizlet'
                        ? 'Paste Quizlet terms (one per line: Term - Definition or Tab-separated)'
                        : 'Paste your lecture notes or textbook content'}
                    </label>
                    <textarea
                      required
                      rows={6}
                      value={textInput}
                      onChange={(e) => setTextInput(e.target.value)}
                      placeholder={
                        sourceType === 'quizlet'
                          ? 'Mitochondria - Produces ATP via cellular respiration\nOsmosis - Passive diffusion of water across a semipermeable membrane'
                          : 'Paste your lecture notes here...'
                      }
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-900 focus:border-[#0D2558] focus:bg-white focus:outline-none resize-none"
                    />
                  </div>
                )}
              </div>

              {error && (
                <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="btn-pill-ink w-full rounded-full py-3.5 px-6 text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                {loading
                  ? 'Reading all pages & building your set...'
                  : outputMode === 'summary'
                  ? 'Build Deep Study Guide'
                  : 'Build Active-Recall Cards'}
              </button>
            </form>
          ) : flashcards ? (
            /* ==================== GIZMO-INSPIRED ACTIVE-RECALL PLAYER ==================== */
            <div className="space-y-4">
              {/* Top Meta & Mode Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-[#091A3E] truncate">{flashcards.title}</h3>
                    {sourceMeta && (
                      <span className="text-[10px] font-bold bg-sky-100 text-[#0D2558] px-2 py-0.5 rounded-full">
                        {sourceMeta} read
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-slate-600 mt-0.5">
                    {masteredCount}/{totalCards} mastered · {queue.length} left · 🔥 {streak} streak
                  </p>
                </div>
                <button
                  type="button"
                  onClick={resetToForm}
                  className="text-xs font-bold text-[#0D2558] hover:underline cursor-pointer"
                >
                  New File
                </button>
              </div>

              {/* Progress Bar */}
              <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${totalCards ? Math.round((masteredCount / totalCards) * 100) : 0}%` }}
                />
              </div>

              {/* Mode Tabs: Flip | Fill Blank | Quick Quiz */}
              <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-100 border border-slate-200">
                {(
                  [
                    { id: 'flip', label: 'Flip & Recall' },
                    { id: 'cloze', label: 'Fill Blank' },
                    { id: 'quiz', label: 'Quick Quiz' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setPlayMode(m.id);
                      resetCardInteractiveState();
                    }}
                    className={`rounded-xl py-2 text-xs font-bold cursor-pointer transition-colors ${
                      playMode === m.id
                        ? 'bg-[#0D2558] text-white shadow-xs'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {!activeCard ? (
                /* Deck Mastered Celebration! */
                <div className="rounded-[28px] bg-emerald-50 border-2 border-emerald-300 p-7 text-center space-y-3">
                  <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                  <h4 className="text-lg font-bold text-[#091A3E]">Deck Mastered!</h4>
                  <p className="text-xs text-slate-700 max-w-sm mx-auto">
                    You reviewed every card in {flashcards.title}. Run another pass or switch to Fill Blank / Quick Quiz!
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setQueue([...flashcards.cards]);
                      setMasteredIds({});
                      resetCardInteractiveState();
                    }}
                    className="btn-pill-ink rounded-full px-5 py-2.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    Study Again
                  </button>
                </div>
              ) : playMode === 'flip' ? (
                /* --- MODE 1: SPACED REPETITION FLIP + ELI5 --- */
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => setFlipped((f) => !f)}
                    className={`btn-bouncy w-full min-h-[210px] rounded-[28px] p-6 text-center flex flex-col items-center justify-center gap-3 border-2 cursor-pointer transition-colors ${
                      flipped
                        ? 'bg-[#0D2558] text-white border-[#0D2558] shadow-xl'
                        : 'bg-slate-50 text-[#091A3E] border-slate-200 hover:border-sky-400 shadow-xs'
                    }`}
                  >
                    <span
                      className={`text-[10px] font-bold uppercase tracking-widest px-2.5 py-1 rounded-full ${
                        flipped ? 'bg-white/15 text-sky-200' : 'bg-sky-100 text-[#0D2558]'
                      }`}
                    >
                      {flipped ? 'Answer' : 'Question · Tap or Space to flip'}
                    </span>
                    <p className="text-base sm:text-lg font-bold leading-snug max-w-md">
                      {flipped ? activeCard.back : activeCard.front}
                    </p>
                    {!flipped && activeCard.hint && (
                      <p className="text-xs text-slate-500">Hint: {activeCard.hint}</p>
                    )}
                  </button>

                  {activeCard.simpleExplain && (
                    <div className="flex flex-col items-center">
                      <button
                        type="button"
                        onClick={() => setShowEli5((s) => !s)}
                        className="text-xs font-bold text-[#0D2558] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                        {showEli5 ? 'Hide simple explanation' : 'Explain simply (ELI5)'}
                      </button>
                      {showEli5 && (
                        <p className="mt-2 w-full rounded-2xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-950 font-medium text-center">
                          {activeCard.simpleExplain}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Spaced Repetition Grading Buttons */}
                  <div className="grid grid-cols-4 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => gradeCard('again')}
                      className="btn-bouncy rounded-2xl bg-rose-50 hover:bg-rose-100 border border-rose-200 py-2.5 px-2 text-center cursor-pointer"
                    >
                      <p className="text-xs font-bold text-rose-700">Again</p>
                      <p className="text-[10px] text-rose-600/80">Soon (1)</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => gradeCard('hard')}
                      className="btn-bouncy rounded-2xl bg-amber-50 hover:bg-amber-100 border border-amber-200 py-2.5 px-2 text-center cursor-pointer"
                    >
                      <p className="text-xs font-bold text-amber-800">Hard</p>
                      <p className="text-[10px] text-amber-700/80">Later (2)</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => gradeCard('good')}
                      className="btn-bouncy rounded-2xl bg-sky-50 hover:bg-sky-100 border border-sky-200 py-2.5 px-2 text-center cursor-pointer"
                    >
                      <p className="text-xs font-bold text-[#0D2558]">Good</p>
                      <p className="text-[10px] text-sky-700">Done (3)</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => gradeCard('easy')}
                      className="btn-bouncy rounded-2xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 py-2.5 px-2 text-center cursor-pointer"
                    >
                      <p className="text-xs font-bold text-emerald-700">Easy</p>
                      <p className="text-[10px] text-emerald-600">Lock (4)</p>
                    </button>
                  </div>
                </div>
              ) : playMode === 'cloze' ? (
                /* --- MODE 2: FILL-IN-THE-BLANK (CLOZE) --- */
                <div className="rounded-[24px] bg-slate-50 border border-slate-200 p-5 space-y-4">
                  <span className="text-[10px] font-bold uppercase tracking-widest bg-sky-100 text-[#0D2558] px-2.5 py-1 rounded-full">
                    Fill in the blank
                  </span>
                  <p className="text-base font-bold text-[#091A3E] leading-relaxed">
                    {activeCard.cloze || activeCard.front}
                  </p>
                  {activeCard.hint && (
                    <p className="text-xs text-slate-500">Hint: {activeCard.hint}</p>
                  )}

                  <form onSubmit={handleClozeCheck} className="flex gap-2">
                    <input
                      type="text"
                      value={clozeInput}
                      onChange={(e) => setClozeInput(e.target.value)}
                      disabled={clozeResult !== 'idle'}
                      placeholder="Type the missing keyword..."
                      autoFocus
                      className="flex-1 rounded-2xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 focus:border-[#0D2558] focus:outline-none"
                    />
                    {clozeResult === 'idle' ? (
                      <button
                        type="submit"
                        className="btn-pill-ink rounded-full px-5 py-2.5 text-xs font-bold cursor-pointer"
                      >
                        Check
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => gradeCard(clozeResult === 'correct' ? 'good' : 'again')}
                        className="btn-pill-ink rounded-full px-5 py-2.5 text-xs font-bold cursor-pointer"
                      >
                        Next →
                      </button>
                    )}
                  </form>

                  {clozeResult === 'idle' && (
                    <button
                      type="button"
                      onClick={() => setClozeResult('revealed')}
                      className="text-xs font-semibold text-slate-600 hover:text-[#0D2558] cursor-pointer"
                    >
                      Show answer
                    </button>
                  )}

                  {clozeResult !== 'idle' && (
                    <div
                      className={`rounded-2xl p-3.5 border text-xs ${
                        clozeResult === 'correct'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                          : 'bg-rose-50 border-rose-200 text-rose-950'
                      }`}
                    >
                      <p className="font-bold">
                        {clozeResult === 'correct'
                          ? 'Nailed it!'
                          : `Answer: ${activeCard.answer || activeCard.back}`}
                      </p>
                      <p className="mt-1 leading-relaxed">{activeCard.back}</p>
                    </div>
                  )}
                </div>
              ) : (
                /* --- MODE 3: MULTIPLE CHOICE QUICK QUIZ --- */
                <div className="rounded-[24px] bg-slate-50 border border-slate-200 p-5 space-y-4">
                  <span className="text-[10px] font-bold uppercase tracking-widest bg-violet-100 text-violet-900 px-2.5 py-1 rounded-full">
                    Quick Recall Quiz
                  </span>
                  <p className="text-base font-bold text-[#091A3E] leading-snug">{activeCard.front}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {shuffledChoices.map((choice, idx) => {
                      const expected = (activeCard.answer || activeCard.back).trim().toLowerCase();
                      const isRight = choice.trim().toLowerCase() === expected;
                      const isPicked = pickedChoice === choice;
                      let style = 'bg-white border-slate-200 text-slate-800 hover:border-[#0D2558]';
                      if (pickedChoice) {
                        if (isRight) style = 'bg-emerald-50 border-emerald-500 text-emerald-950';
                        else if (isPicked) style = 'bg-rose-50 border-rose-400 text-rose-900';
                        else style = 'bg-slate-100 border-slate-200 text-slate-400';
                      }
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={Boolean(pickedChoice)}
                          onClick={() => setPickedChoice(choice)}
                          className={`btn-bouncy text-left p-3.5 rounded-2xl border-2 text-xs font-bold flex items-center justify-between gap-2 cursor-pointer disabled:cursor-default ${style}`}
                        >
                          <span>{choice}</span>
                          {pickedChoice && isRight && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                          {pickedChoice && isPicked && !isRight && <XCircle className="w-4 h-4 text-rose-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                  {pickedChoice && (
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <p className="text-xs text-slate-700 leading-snug">{activeCard.back}</p>
                      <button
                        type="button"
                        onClick={() => {
                          const expected = (activeCard.answer || activeCard.back).trim().toLowerCase();
                          const ok = pickedChoice.trim().toLowerCase() === expected;
                          gradeCard(ok ? 'good' : 'again');
                        }}
                        className="btn-pill-ink rounded-full px-4 py-2 text-xs font-bold shrink-0 cursor-pointer"
                      >
                        Next →
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Card queue nav helper + Save to Desk */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (queue.length > 1) {
                      setQueue([...queue.slice(1), queue[0]]);
                      resetCardInteractiveState();
                    }
                  }}
                  disabled={queue.length <= 1}
                  className="text-xs font-bold text-slate-600 hover:text-[#0D2558] inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Skip to next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={saving || savedDone}
                  onClick={() => void handleSaveToDesk()}
                  className="btn-pill-ink rounded-full px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {savedDone ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                  {savedDone ? 'Saved to Desk' : saving ? 'Saving...' : 'Save to Desk'}
                </button>
              </div>
            </div>
          ) : summary ? (
            /* ==================== KNOWUNITY-INSPIRED DEEP STUDY GUIDE ==================== */
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-100 text-[#0D2558] text-[10px] font-bold uppercase tracking-wider">
                      Deep Study Guide
                    </span>
                    {sourceMeta && (
                      <span className="text-[10px] font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full">
                        {sourceMeta} read
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg font-bold text-[#091A3E] mt-1">{summary.title}</h3>
                </div>
                <button
                  type="button"
                  onClick={resetToForm}
                  className="text-xs font-bold text-[#0D2558] hover:underline cursor-pointer shrink-0"
                >
                  New File
                </button>
              </div>

              {/* TL;DR Overview */}
              <div className="rounded-2xl bg-[#0D2558] text-white p-4 space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-widest text-sky-300">
                  Big Picture Overview
                </p>
                <p className="text-sm text-blue-50 leading-relaxed">{summary.overview}</p>
              </div>

              {/* Numbered Concept Sections */}
              <div className="space-y-3">
                {summary.sections.map((sec, idx) => (
                  <div key={idx} className="rounded-2xl bg-slate-50/80 border border-slate-200 p-4 space-y-2">
                    <h4 className="text-sm font-bold text-[#091A3E] flex items-center gap-2">
                      <span className="w-5 h-5 rounded-md bg-[#0D2558] text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      {sec.heading}
                    </h4>
                    <ul className="list-disc pl-5 space-y-1.5 text-xs text-slate-800 leading-relaxed">
                      {sec.bullets.map((b, bi) => (
                        <li key={bi}>{b}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              {/* Exam Traps & Watch-Outs */}
              {summary.examTraps && summary.examTraps.length > 0 && (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    Exam Traps &amp; Watch-Outs
                  </h4>
                  <ul className="list-disc pl-5 space-y-1 text-xs text-amber-950 font-medium leading-relaxed">
                    {summary.examTraps.map((trap, i) => (
                      <li key={i}>{trap}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Collapsible Self-Check Practice Questions */}
              {summary.practiceQuestions && summary.practiceQuestions.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 px-1 flex items-center gap-1.5">
                    <HelpCircle className="w-3.5 h-3.5 text-[#0D2558]" />
                    Self-Check Practice Questions
                  </h4>
                  <div className="space-y-2">
                    {summary.practiceQuestions.map((pq, i) => {
                      const isOpen = Boolean(openAnswers[i]);
                      return (
                        <div key={i} className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                          <button
                            type="button"
                            onClick={() => setOpenAnswers((prev) => ({ ...prev, [i]: !prev[i] }))}
                            className="w-full text-left px-4 py-3 flex items-center justify-between gap-3 text-xs font-bold text-[#091A3E] hover:bg-slate-50 cursor-pointer"
                          >
                            <span>{pq.question}</span>
                            <ChevronDown
                              className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                                isOpen ? 'rotate-180' : ''
                              }`}
                            />
                          </button>
                          {isOpen && (
                            <div className="px-4 pb-3 pt-1 text-xs text-emerald-950 bg-emerald-50/70 border-t border-emerald-100 leading-relaxed">
                              <span className="font-bold mr-1">Answer:</span>
                              {pq.answer}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Key Terms Glossary */}
              {summary.keyTerms.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 px-1">
                    Key Terms Glossary
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {summary.keyTerms.map((kt, idx) => (
                      <div key={idx} className="rounded-xl bg-sky-50/80 border border-sky-200 p-3">
                        <p className="text-xs font-bold text-[#091A3E]">{kt.term}</p>
                        <p className="text-xs text-slate-700 mt-0.5 leading-snug">{kt.definition}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                <p className="text-xs text-slate-600">Want to teach Fey or play Blueprint Tower on this?</p>
                <button
                  type="button"
                  disabled={saving || savedDone}
                  onClick={() => void handleSaveToDesk()}
                  className="btn-pill-ink rounded-full px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {savedDone ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                  {savedDone ? 'Saved to Desk' : saving ? 'Saving...' : 'Save to Desk'}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
