import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { GraduationCap, Loader2, MessageCircle, Search, X } from 'lucide-react';
import { api } from '../lib/api';
import { formatLastOnline } from '../lib/mediaHelpers';
import type { PublicProfile } from '../types';
import { DevBadge, UserAvatar } from './UserAvatar';

interface GlobalUserSearchModalProps {
  onClose: () => void;
  onSelectUser: (userId: string) => void;
  onMessageUser: (userId: string) => void;
}

export const GlobalUserSearchModal: React.FC<GlobalUserSearchModalProps> = ({
  onClose,
  onSelectUser,
  onMessageUser,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PublicProfile[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.searchUsers(query.trim());
        setResults(res.users || []);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-[9998] bg-[#06112B]/80 backdrop-blur-md flex items-start justify-center p-4 sm:pt-16"
      onClick={onClose}
    >
      <div
        className="animate-modal-pop w-full max-w-lg bg-white text-slate-900 rounded-[28px] overflow-hidden shadow-2xl border border-slate-200 flex flex-col max-h-[80vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Header */}
        <div className="p-4 border-b border-slate-100 flex items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search users globally by name, @username, or school..."
              className="w-full rounded-full bg-[#F4F8FF] border border-slate-200 pl-10 pr-4 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#0066CC] focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="p-3 overflow-y-auto space-y-2 flex-1">
          {loading ? (
            <div className="py-10 text-center">
              <Loader2 className="w-5 h-5 animate-spin text-[#0066CC] mx-auto mb-2" />
              <p className="text-xs font-bold text-slate-500">Searching The Blueprint...</p>
            </div>
          ) : results.length === 0 ? (
            <div className="py-10 text-center px-4">
              <p className="text-sm font-bold text-slate-700">No students found</p>
              <p className="text-xs text-slate-500 mt-1">
                Try searching another name or @username.
              </p>
            </div>
          ) : (
            results.map((u) => (
              <div
                key={u.id}
                className="rounded-2xl bg-white hover:bg-[#F6FAFF] border border-slate-200/80 hover:border-sky-300 p-3 flex items-center justify-between gap-3 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSelectUser(u.id);
                  }}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <UserAvatar
                    avatarUrl={u.avatar_url}
                    name={u.nickname}
                    size="md"
                    isOnline={u.is_online}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-extrabold text-[#091A3E] truncate">
                        {u.nickname}
                      </span>
                      <DevBadge role={u.role} />
                      <span className="text-[10px] font-bold text-[#0D2558] bg-sky-100 px-2 py-0.5 rounded-full">
                        Lv.{u.level}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 truncate">
                      <span className={u.is_online ? 'text-emerald-600 font-bold' : ''}>
                        {formatLastOnline(u.is_online, u.last_active_at)}
                      </span>
                      {u.username ? ` · @${u.username}` : ''}
                      {u.institution ? ` · ${u.institution}` : ''}
                    </p>
                    {u.course && (
                      <p className="text-[11px] font-semibold text-[#0066CC] truncate inline-flex items-center gap-1 mt-0.5">
                        <GraduationCap className="w-3 h-3 shrink-0" />
                        {u.course}
                      </p>
                    )}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onMessageUser(u.id);
                  }}
                  title={`Message ${u.nickname}`}
                  className="btn-bouncy rounded-full bg-[#F1F6FF] hover:bg-[#0066CC] text-[#0066CC] hover:text-white border border-blue-200 px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  DM
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
