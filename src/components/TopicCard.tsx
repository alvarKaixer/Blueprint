import React, { useState } from 'react';
import { BookOpen, CheckCircle2, AlertCircle, Circle, ChevronDown, Mic, FileText, Folder, Trash2 } from 'lucide-react';
import type { Session, SubjectFolder, Topic, TopicStatus } from '../types';
import { FOLDER_COLOR_META } from '../lib/folders';

interface TopicCardProps {
  topic: Topic;
  latestSession?: Session;
  folders?: SubjectFolder[];
  currentFolderId?: string | null;
  showFolderBadge?: boolean;
  onMoveToFolder?: (topicId: string, folderId: string | null) => void;
  onPractice: (topic: Topic) => void;
  onViewLastReport?: (session: Session, topic: Topic) => void;
  onDelete?: (topic: Topic) => void;
  starting?: boolean;
}

const STATUS_META: Record<
  TopicStatus,
  { label: string; dot: string; badge: string; textClass: string; iconBg: string }
> = {
  solid: {
    label: 'Solid',
    dot: 'bg-emerald-500',
    badge: 'text-emerald-600',
    textClass: 'text-emerald-600',
    iconBg: 'bg-emerald-50 text-emerald-700',
  },
  shaky: {
    label: 'Shaky',
    dot: 'bg-amber-400',
    badge: 'text-amber-600',
    textClass: 'text-amber-600',
    iconBg: 'bg-amber-50 text-amber-700',
  },
  not_started: {
    label: 'New',
    dot: 'bg-sky-500',
    badge: 'text-slate-500',
    textClass: 'text-slate-500',
    iconBg: 'bg-[#EEF2F8] text-[#0D2558]',
  },
};

export const TopicCard: React.FC<TopicCardProps> = ({
  topic,
  latestSession,
  folders,
  currentFolderId = null,
  showFolderBadge = false,
  onMoveToFolder,
  onPractice,
  onViewLastReport,
  onDelete,
  starting,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [showExcerpt, setShowExcerpt] = useState(false);
  const st = STATUS_META[topic.status] || STATUS_META.not_started;

  const activeFolder =
    currentFolderId && folders
      ? folders.find((f) => f.id === currentFolderId) || null
      : null;
  const folderColorMeta = activeFolder
    ? FOLDER_COLOR_META[activeFolder.color] || FOLDER_COLOR_META.blue
    : null;

  const hasQuizScore =
    latestSession?.quiz_score !== null && latestSession?.quiz_score !== undefined;
  const quizTotal = latestSession?.quiz?.questions.length || 5;
  const previewSubtitle =
    topic.key_terms?.slice(0, 3).join(' · ') || topic.summary.slice(0, 64);

  return (
    <div className="rounded-2xl transition-colors hover:bg-[#F7F9FC]">
      {/* Revolut / Apple-inspired clean transaction-style list row */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => setExpanded((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setExpanded((v) => !v);
          }
        }}
        className="w-full px-3 py-3.5 flex items-center gap-3.5 text-left cursor-pointer"
      >
        {/* Circular icon badge + tiny colored status dot pinned bottom-right */}
        <div className="relative shrink-0">
          <div className={`w-11 h-11 rounded-full flex items-center justify-center ${st.iconBg}`}>
            {topic.status === 'solid' ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : topic.status === 'shaky' ? (
              <AlertCircle className="w-5 h-5" />
            ) : (
              <BookOpen className="w-5 h-5" />
            )}
          </div>
          <span
            className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white ${st.dot}`}
          />
        </div>

        {/* Title & clean 1-line subtitle */}
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-semibold text-slate-900 truncate leading-snug">
            {topic.title}
          </h3>
          <p className="text-[13px] text-slate-500 truncate mt-0.5">
            {showFolderBadge && activeFolder && folderColorMeta && (
              <>
                <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                  <span className={`w-1.5 h-1.5 rounded-full ${folderColorMeta.dot}`} />
                  {activeFolder.name}
                </span>
                {' · '}
              </>
            )}
            {previewSubtitle}
          </p>
        </div>

        {/* Right-aligned status / quiz score + quick action */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="text-right">
            <span className={`block text-[14px] font-semibold tabular-nums ${st.textClass}`}>
              {hasQuizScore ? `${latestSession!.quiz_score}/${quizTotal}` : st.label}
            </span>
            {hasQuizScore && (
              <span className="block text-[11px] font-medium text-slate-400">{st.label}</span>
            )}
          </div>

          <button
            type="button"
            disabled={starting}
            onClick={(e) => {
              e.stopPropagation();
              onPractice(topic);
            }}
            aria-label={`Teach Fey ${topic.title}`}
            title="Teach Fey"
            className="w-9 h-9 rounded-full bg-[#0D2558] hover:bg-[#133375] text-white flex items-center justify-center transition-transform active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            <Mic className="w-4 h-4" />
          </button>

          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
              expanded ? 'rotate-180' : ''
            }`}
          />
        </div>
      </div>

      {/* Smooth Expanded Detail Drawer */}
      {expanded && (
        <div className="px-3 pb-4 pt-1 ml-[58px] space-y-3">
          <p className="text-[13.5px] text-slate-600 leading-relaxed">{topic.summary}</p>

          {topic.key_terms?.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {topic.key_terms.map((term, i) => (
                <span
                  key={`${term}-${i}`}
                  className="inline-flex items-center rounded-full bg-[#F1F4F9] px-2.5 py-1 text-xs font-medium text-slate-700"
                >
                  {term}
                </span>
              ))}
            </div>
          )}

          {topic.source_excerpt && (
            <div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowExcerpt((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                {showExcerpt ? 'Hide note snippet' : 'Show note snippet'}
              </button>
              {showExcerpt && (
                <p className="mt-2 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 p-3 text-xs text-slate-600 leading-relaxed">
                  &ldquo;{topic.source_excerpt}&rdquo;
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={starting}
              onClick={() => onPractice(topic)}
              className="btn-pill-ink rounded-full px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5" />
              {starting ? 'Waking Fey...' : topic.status === 'not_started' ? 'Teach Fey' : 'Practice again'}
            </button>

            {latestSession?.report && onViewLastReport && (
              <button
                type="button"
                onClick={() => onViewLastReport(latestSession, topic)}
                className="rounded-full bg-[#F1F4F9] hover:bg-slate-200/80 px-4 py-2 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Circle className={`w-2 h-2 fill-current ${st.textClass}`} />
                Last report
              </button>
            )}

            {onMoveToFolder && folders && (
              <label className="inline-flex items-center gap-1.5 rounded-full bg-[#F1F4F9] hover:bg-slate-200/80 pl-3 pr-2.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">
                <Folder className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <select
                  aria-label="Move topic to subject folder"
                  value={currentFolderId || ''}
                  onChange={(e) => onMoveToFolder(topic.id, e.target.value || null)}
                  onClick={(e) => e.stopPropagation()}
                  className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none cursor-pointer pr-1"
                >
                  <option value="">No folder</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {onDelete && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(topic);
                }}
                className="rounded-full bg-rose-50 hover:bg-rose-100 px-3.5 py-2 text-xs font-semibold text-rose-600 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
