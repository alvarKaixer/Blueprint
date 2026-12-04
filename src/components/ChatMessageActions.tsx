import React, { useState } from 'react';
import { CornerUpLeft, Pencil, SmilePlus, Trash2, X } from 'lucide-react';
import type { ReplyPreview, TypingUser } from '../types';
import { UserAvatar } from './UserAvatar';

export const CHAT_REACT_EMOJIS = ['❤️', '😂', '🔥', '👍', '😮', '👏'] as const;

interface ChatMessageActionBarProps {
  isMe: boolean;
  canModify: boolean; // true if isMe or Dev
  canEdit: boolean; // true if has text content and isMe/Dev
  onReply: () => void;
  onEdit?: () => void;
  onUnsend: () => void;
  onReact: (emoji: string) => void;
}

export const ChatMessageActionBar: React.FC<ChatMessageActionBarProps> = ({
  isMe,
  canModify,
  canEdit,
  onReply,
  onEdit,
  onUnsend,
  onReact,
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);

  return (
    <div
      className={`relative flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity ${
        isMe ? 'justify-end' : 'justify-start'
      }`}
    >
      <button
        type="button"
        onClick={() => setPickerOpen((o) => !o)}
        title="React"
        className="btn-bouncy w-6 h-6 rounded-full bg-white/90 hover:bg-blue-50 border border-slate-200 text-slate-500 hover:text-[#0066CC] flex items-center justify-center cursor-pointer"
      >
        <SmilePlus className="w-3 h-3" />
      </button>

      <button
        type="button"
        onClick={onReply}
        title="Reply"
        className="btn-bouncy w-6 h-6 rounded-full bg-white/90 hover:bg-blue-50 border border-slate-200 text-slate-500 hover:text-[#0066CC] flex items-center justify-center cursor-pointer"
      >
        <CornerUpLeft className="w-3 h-3" />
      </button>

      {canEdit && onEdit && (
        <button
          type="button"
          onClick={onEdit}
          title="Edit message"
          className="btn-bouncy w-6 h-6 rounded-full bg-white/90 hover:bg-blue-50 border border-slate-200 text-slate-500 hover:text-[#0066CC] flex items-center justify-center cursor-pointer"
        >
          <Pencil className="w-3 h-3" />
        </button>
      )}

      {canModify && (
        <button
          type="button"
          onClick={onUnsend}
          title="Unsend message"
          className="btn-bouncy w-6 h-6 rounded-full bg-white/90 hover:bg-rose-50 border border-slate-200 text-slate-500 hover:text-rose-600 flex items-center justify-center cursor-pointer"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      )}

      {pickerOpen && (
        <div
          className={`animate-modal-pop absolute bottom-7 z-30 flex items-center gap-1 rounded-full bg-white border border-slate-200 shadow-lg px-2 py-1 ${
            isMe ? 'right-0' : 'left-0'
          }`}
        >
          {CHAT_REACT_EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => {
                setPickerOpen(false);
                onReact(em);
              }}
              className="btn-bouncy text-sm hover:scale-125 transition-transform px-0.5 cursor-pointer"
            >
              {em}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export const ChatReactionPills: React.FC<{
  reactions?: Record<string, string[]>;
  currentUserId: string;
  isMe: boolean;
  onToggle: (emoji: string) => void;
}> = ({ reactions, currentUserId, isMe, onToggle }) => {
  const entries = Object.entries(reactions || {}).filter(([, users]) => users && users.length > 0);
  if (!entries.length) return null;

  return (
    <div className={`flex flex-wrap gap-1 mt-1 ${isMe ? 'justify-end' : 'justify-start'}`}>
      {entries.map(([emoji, users]) => {
        const reacted = users.includes(currentUserId);
        return (
          <button
            key={emoji}
            type="button"
            onClick={() => onToggle(emoji)}
            className={`btn-bouncy inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold border cursor-pointer ${
              reacted
                ? 'bg-blue-50 border-[#0066CC] text-[#0066CC]'
                : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
            }`}
          >
            <span>{emoji}</span>
            <span>{users.length}</span>
          </button>
        );
      })}
    </div>
  );
};

export const ChatReplyQuote: React.FC<{
  replyTo?: ReplyPreview | null;
  isDarkBubble?: boolean;
}> = ({ replyTo, isDarkBubble = false }) => {
  if (!replyTo) return null;
  return (
    <div
      className={`rounded-xl px-2.5 py-1.5 text-[11px] border-l-2 mb-1 ${
        isDarkBubble
          ? 'bg-white/12 border-sky-300 text-blue-100'
          : 'bg-slate-100/90 border-[#0066CC] text-slate-600'
      }`}
    >
      <p className={`font-extrabold text-[10px] ${isDarkBubble ? 'text-sky-200' : 'text-[#0066CC]'}`}>
        Replying to {replyTo.authorName}
      </p>
      <p className="truncate opacity-90">{replyTo.snippet || 'Attachment'}</p>
    </div>
  );
};

export const ChatComposerBanner: React.FC<{
  mode: 'reply' | 'edit';
  label: string;
  snippet?: string;
  onCancel: () => void;
}> = ({ mode, label, snippet, onCancel }) => (
  <div className="animate-screen-blur flex items-center justify-between gap-2 rounded-2xl bg-[#F1F6FF] border border-blue-200 px-3 py-2">
    <div className="min-w-0">
      <p className="text-[11px] font-extrabold text-[#0066CC] flex items-center gap-1">
        {mode === 'edit' ? <Pencil className="w-3 h-3" /> : <CornerUpLeft className="w-3 h-3" />}
        {label}
      </p>
      {snippet && <p className="text-xs text-slate-600 truncate">{snippet}</p>}
    </div>
    <button
      type="button"
      onClick={onCancel}
      className="w-6 h-6 rounded-full bg-white text-slate-500 hover:text-rose-600 flex items-center justify-center shrink-0 cursor-pointer"
    >
      <X className="w-3.5 h-3.5" />
    </button>
  </div>
);

export const TypingIndicator: React.FC<{ typers: TypingUser[] }> = ({ typers }) => {
  if (!typers || typers.length === 0) return null;
  const label =
    typers.length === 1
      ? `${typers[0].nickname} is typing`
      : typers.length === 2
      ? `${typers[0].nickname} and ${typers[1].nickname} are typing`
      : `${typers[0].nickname} and ${typers.length - 1} others are typing`;

  return (
    <div className="animate-screen-blur flex items-center gap-2 px-1 py-0.5">
      <div className="flex items-center -space-x-1.5 shrink-0">
        {typers.slice(0, 3).map((t) => (
          <UserAvatar key={t.id} avatarUrl={t.avatar_url} name={t.nickname} size="xs" />
        ))}
      </div>
      <div className="inline-flex items-center gap-2 rounded-full bg-white border border-slate-200 px-3 py-1 shadow-2xs">
        <span className="text-[11px] font-bold text-slate-600">{label}</span>
        <span className="inline-flex items-center gap-0.5">
          <span className="w-1.5 h-1.5 rounded-full bg-[#0066CC] animate-bounce [animation-delay:-0.24s]" />
          <span className="w-1.5 h-1.5 rounded-full bg-[#0066CC] animate-bounce [animation-delay:-0.12s]" />
          <span className="w-1.5 h-1.5 rounded-full bg-[#0066CC] animate-bounce" />
        </span>
      </div>
    </div>
  );
};
