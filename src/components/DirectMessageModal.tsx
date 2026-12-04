import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Download,
  FileText,
  Loader2,
  Paperclip,
  Send,
  X,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import {
  compressImageToDataUrl,
  formatFileSize,
  formatLastOnline,
  formatRelativeTime,
  readFileAsDataUrl,
  renderTextWithLinks,
} from '../lib/mediaHelpers';
import type {
  ChatAttachment,
  DirectMessage,
  Material,
  PublicProfile,
  ReplyPreview,
  SharedDeckPayload,
  Topic,
  TypingUser,
  User,
} from '../types';
import {
  ChatComposerBanner,
  ChatMessageActionBar,
  ChatReactionPills,
  ChatReplyQuote,
  TypingIndicator,
} from './ChatMessageActions';
import { DevBadge, UserAvatar } from './UserAvatar';

interface DirectMessageModalProps {
  partnerId: string;
  currentUser: User;
  materials: Material[];
  topics: Topic[];
  onClose: () => void;
  onOpenProfile?: (userId: string) => void;
  onDeckImported?: (material: Material, newTopics: Topic[]) => void;
}

export const DirectMessageModal: React.FC<DirectMessageModalProps> = ({
  partnerId,
  currentUser,
  materials,
  topics,
  onClose,
  onOpenProfile,
  onDeckImported,
}) => {
  const [partner, setPartner] = useState<PublicProfile | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState('');
  const [attachment, setAttachment] = useState<ChatAttachment | null>(null);
  const [showDeckPicker, setShowDeckPicker] = useState(false);
  const [sending, setSending] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<ReplyPreview | null>(null);
  const [editingMsg, setEditingMsg] = useState<{ id: string; content: string } | null>(null);
  const [typers, setTypers] = useState<TypingUser[]>([]);
  const lastTypingPingRef = useRef(0);

  const viewerIsDev =
    String(currentUser.role || '').toLowerCase() === 'dev' ||
    String(currentUser.username || '').toLowerCase() === 'kaixeralvar';

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const loadMessages = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await api.getDmMessages(partnerId);
        setPartner(res.partner);
        setMessages(res.messages || []);
        setTypers(res.typers || []);
      } catch (err) {
        if (!silent) {
          setError(err instanceof ApiError ? err.message : 'Could not load messages.');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [partnerId]
  );

  useEffect(() => {
    void loadMessages(false);
    const timer = window.setInterval(() => void loadMessages(true), 2200);
    return () => {
      window.clearInterval(timer);
      void api.setTyping('dm', partnerId, false).catch(() => {});
    };
  }, [loadMessages, partnerId]);

  useEffect(() => {
    if (!loading) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, loading]);

  const handlePickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      if (file.type.startsWith('image/')) {
        const dataUrl = await compressImageToDataUrl(file, 1080, 0.82);
        setAttachment({
          kind: 'image',
          name: file.name,
          mimeType: 'image/jpeg',
          size: Math.round((dataUrl.length * 3) / 4),
          dataUrl,
        });
      } else {
        const dataUrl = await readFileAsDataUrl(file, 5 * 1024 * 1024);
        setAttachment({
          kind: 'file',
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          dataUrl,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not attach that file.');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (editingMsg) {
      if (!text || sending) return;
      setSending(true);
      setError(null);
      try {
        const res = await api.editChatMessage('dm', editingMsg.id, text);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === editingMsg.id ? { ...m, content: res.content, editedAt: res.editedAt } : m
          )
        );
        setEditingMsg(null);
        setInput('');
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Could not edit message.');
      } finally {
        setSending(false);
      }
      return;
    }
    if ((!text && !attachment) || sending) return;
    setSending(true);
    setError(null);
    try {
      const { message } = await api.sendDmMessage(partnerId, text, attachment, replyingTo);
      setMessages((prev) => [...prev, message]);
      setInput('');
      setAttachment(null);
      setReplyingTo(null);
      void api.setTyping('dm', partnerId, false).catch(() => {});
      window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  const handleUnsend = async (msgId: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== msgId));
    try {
      await api.unsendChatMessage('dm', msgId);
    } catch {
      void loadMessages(true);
    }
  };

  const handleReact = async (msgId: string, emoji: string) => {
    try {
      const { reactions } = await api.toggleChatReaction(msgId, emoji);
      setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, reactions } : m)));
    } catch {
      // ignore
    }
  };

  const handleShareDeck = async (materialId: string) => {
    const mat = materials.find((m) => m.id === materialId);
    if (!mat) return;
    const deckTopics = topics
      .filter((t) => t.material_id === mat.id)
      .map((t) => ({
        title: t.title,
        summary: t.summary,
        key_terms: t.key_terms || [],
        source_excerpt: t.source_excerpt || '',
      }));
    if (!deckTopics.length) {
      setError('That deck has no topics to share.');
      return;
    }
    setSending(true);
    try {
      const { message } = await api.sendDmMessage(partnerId, `Shared deck: "${mat.title}"`, {
        kind: 'deck',
        name: mat.title,
        deck: { materialId: mat.id, title: mat.title, topics: deckTopics },
      });
      setMessages((prev) => [...prev, message]);
      setShowDeckPicker(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not share deck.');
    } finally {
      setSending(false);
    }
  };

  const handleImportDeck = async (msgId: string, deck: SharedDeckPayload) => {
    setImportingId(msgId);
    try {
      const { material, topics: newTopics } = await api.importSharedDeck(deck);
      onDeckImported?.(material, newTopics);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not import deck.');
    } finally {
      setImportingId(null);
    }
  };

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-[9999] bg-[#06112B]/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="animate-modal-pop w-full max-w-lg h-[84vh] max-h-[680px] bg-white text-slate-900 rounded-[28px] overflow-hidden shadow-2xl border border-slate-200 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* DM Header */}
        <div className="px-4 py-3.5 bg-gradient-to-r from-[#091A3E] via-[#0D2558] to-[#0066CC] text-white flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (partner && onOpenProfile) {
                onClose();
                onOpenProfile(partner.id);
              }
            }}
            className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-90 cursor-pointer"
          >
            <UserAvatar
              avatarUrl={partner?.avatar_url}
              name={partner?.nickname || 'Student'}
              size="md"
              isOnline={partner?.is_online}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-black truncate">
                  {partner?.nickname || 'Loading...'}
                </span>
                <DevBadge role={partner?.role} darkSurface />
              </div>
              <p className="text-[11px] text-blue-200/90 truncate flex items-center gap-1.5">
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    partner?.is_online ? 'bg-emerald-400' : 'bg-slate-400'
                  }`}
                />
                <span>{formatLastOnline(partner?.is_online, partner?.last_active_at)}</span>
                {partner?.username && <span className="opacity-75">· @{partner.username}</span>}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Messages Stream */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F6F9FF]">
          {loading ? (
            <div className="h-full flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-[#0066CC]" />
            </div>
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6">
              <UserAvatar
                avatarUrl={partner?.avatar_url}
                name={partner?.nickname || 'Student'}
                size="lg"
              />
              <p className="text-sm font-black text-[#091A3E] mt-3">
                Say hi to {partner?.nickname || 'your study buddy'}!
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Your private messages, photos, files, links, and study decks stay just between the two of you.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isMe = msg.sender_id === currentUser.id;
              const canModify = isMe || viewerIsDev;
              return (
                <div
                  key={msg.id}
                  className={`group flex items-end gap-2 ${isMe ? 'justify-end' : 'justify-start'}`}
                >
                  {!isMe && (
                    <UserAvatar
                      avatarUrl={msg.sender.avatar_url}
                      name={msg.sender.nickname}
                      size="xs"
                    />
                  )}
                  <div className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} max-w-[78%]`}>
                    <div className="mb-1">
                      <ChatMessageActionBar
                        isMe={isMe}
                        canModify={canModify}
                        canEdit={canModify && Boolean(msg.content)}
                        onReply={() => {
                          setEditingMsg(null);
                          setReplyingTo({
                            id: msg.id,
                            authorName: msg.sender.nickname,
                            snippet: msg.content || msg.attachment?.name || 'Attachment',
                          });
                        }}
                        onEdit={() => {
                          setReplyingTo(null);
                          setEditingMsg({ id: msg.id, content: msg.content });
                          setInput(msg.content);
                        }}
                        onUnsend={() => void handleUnsend(msg.id)}
                        onReact={(emoji) => void handleReact(msg.id, emoji)}
                      />
                    </div>
                    <div
                      className={`rounded-2xl px-3.5 py-2 text-sm font-medium leading-snug space-y-2 ${
                        isMe
                          ? 'bg-[#0D2558] text-white rounded-br-sm'
                          : 'bg-white text-slate-900 border border-slate-200 rounded-bl-sm shadow-2xs'
                      }`}
                    >
                      <ChatReplyQuote replyTo={msg.replyTo} isDarkBubble={isMe} />
                      {msg.attachment?.kind === 'image' && msg.attachment.dataUrl && (
                        <button
                          type="button"
                          onClick={() => setLightboxUrl(msg.attachment?.dataUrl || null)}
                          className="block rounded-xl overflow-hidden max-w-[230px]"
                        >
                          <img
                            src={msg.attachment.dataUrl}
                            alt={msg.attachment.name}
                            className="w-full max-h-56 object-cover rounded-xl"
                          />
                        </button>
                      )}
                      {msg.attachment?.kind === 'file' && msg.attachment.dataUrl && (
                        <a
                          href={msg.attachment.dataUrl}
                          download={msg.attachment.name}
                          className={`flex items-center gap-2 rounded-xl px-3 py-2 border transition-colors ${
                            isMe
                              ? 'bg-white/15 border-white/20 text-white hover:bg-white/20'
                              : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-blue-50'
                          }`}
                        >
                          <FileText className="w-4 h-4 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold truncate">{msg.attachment.name}</p>
                            <p className={`text-[10px] ${isMe ? 'text-blue-200' : 'text-slate-500'}`}>
                              {formatFileSize(msg.attachment.size)} · Download
                            </p>
                          </div>
                          <Download className="w-3.5 h-3.5 shrink-0" />
                        </a>
                      )}
                      {msg.attachment?.kind === 'deck' && msg.attachment.deck && (
                        <div
                          className={`rounded-xl p-2.5 space-y-1.5 border ${
                            isMe
                              ? 'bg-white/15 border-white/25 text-white'
                              : 'bg-sky-50 border-sky-200 text-slate-900'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 text-[11px] font-bold">
                            <BookOpen className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{msg.attachment.deck.title}</span>
                          </div>
                          <button
                            type="button"
                            disabled={importingId === msg.id}
                            onClick={() =>
                              msg.attachment?.deck &&
                              void handleImportDeck(msg.id, msg.attachment.deck)
                            }
                            className="rounded-full bg-[#0066CC] hover:bg-[#0052A3] text-white px-3 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Download className="w-3 h-3" />
                            {importingId === msg.id ? 'Importing...' : 'Import Deck'}
                          </button>
                        </div>
                      )}
                      {msg.content && (
                        <p className="whitespace-pre-wrap break-words">
                          {renderTextWithLinks(msg.content, isMe)}
                        </p>
                      )}
                    </div>
                    <ChatReactionPills
                      reactions={msg.reactions}
                      currentUserId={currentUser.id}
                      isMe={isMe}
                      onToggle={(emoji) => void handleReact(msg.id, emoji)}
                    />
                    <span className="text-[10px] text-slate-400 mt-0.5 px-1">
                      {formatRelativeTime(msg.created_at)}
                      {msg.editedAt ? ' · edited' : ''}
                    </span>
                  </div>
                  {isMe && (
                    <UserAvatar
                      avatarUrl={currentUser.avatar_url}
                      name={currentUser.nickname}
                      size="xs"
                    />
                  )}
                </div>
              );
            })
          )}
          <TypingIndicator typers={typers} />
          <div ref={endRef} />
        </div>

        {/* Footer Composer */}
        <div className="p-3 bg-white border-t border-slate-200 space-y-2 shrink-0">
          {error && (
            <p className="text-xs font-bold text-rose-600 bg-rose-50 rounded-xl px-3 py-1.5">
              {error}
            </p>
          )}

          {editingMsg && (
            <ChatComposerBanner
              mode="edit"
              label="Editing message"
              snippet={editingMsg.content}
              onCancel={() => {
                setEditingMsg(null);
                setInput('');
              }}
            />
          )}

          {!editingMsg && replyingTo && (
            <ChatComposerBanner
              mode="reply"
              label={`Replying to ${replyingTo.authorName}`}
              snippet={replyingTo.snippet}
              onCancel={() => setReplyingTo(null)}
            />
          )}

          {showDeckPicker && (
            <div className="rounded-2xl bg-sky-50 border border-sky-200 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#0D2558]">Share a study deck:</span>
                <button
                  type="button"
                  onClick={() => setShowDeckPicker(false)}
                  className="text-slate-500 hover:text-slate-800"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {materials.length === 0 ? (
                <p className="text-xs text-slate-500">Add a study deck first to share it!</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {materials.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => void handleShareDeck(m.id)}
                      className="rounded-full bg-white border border-sky-200 hover:border-[#0066CC] px-3 py-1 text-xs font-bold text-[#0D2558] cursor-pointer"
                    >
                      {m.title}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {attachment && (
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-blue-50 border border-blue-200 px-3 py-2">
              <div className="flex items-center gap-2 min-w-0">
                {attachment.kind === 'image' && attachment.dataUrl ? (
                  <img
                    src={attachment.dataUrl}
                    alt="Preview"
                    className="w-9 h-9 rounded-lg object-cover shrink-0"
                  />
                ) : (
                  <FileText className="w-5 h-5 text-[#0066CC] shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-800 truncate">{attachment.name}</p>
                  <p className="text-[10px] text-slate-500">{formatFileSize(attachment.size)}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAttachment(null)}
                className="w-7 h-7 rounded-full bg-white text-slate-500 hover:text-rose-600 flex items-center justify-center shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <form onSubmit={handleSend} className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf,.pptx,.docx,.txt,.csv,.zip"
              className="hidden"
              onChange={(e) => void handlePickFile(e)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Attach photo or file"
              className="btn-bouncy w-9 h-9 rounded-full bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-[#0066CC] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Paperclip className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowDeckPicker((s) => !s)}
              title="Share study deck"
              className={`btn-bouncy w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer ${
                showDeckPicker
                  ? 'bg-[#0066CC] text-white'
                  : 'bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-[#0066CC]'
              }`}
            >
              <BookOpen className="w-4 h-4" />
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => {
                const v = e.target.value;
                setInput(v);
                if (!v.trim()) {
                  void api.setTyping('dm', partnerId, false).catch(() => {});
                  return;
                }
                const now = Date.now();
                if (now - lastTypingPingRef.current > 1800) {
                  lastTypingPingRef.current = now;
                  void api.setTyping('dm', partnerId, true).catch(() => {});
                }
              }}
              placeholder={`Message ${partner?.nickname || ''}...`}
              maxLength={1000}
              className="flex-1 rounded-full border border-slate-200 bg-[#F8FAFC] px-4 py-2.5 text-sm text-slate-900 focus:border-[#0D2558] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={(!input.trim() && !attachment) || sending}
              className="btn-pill-ink w-10 h-10 rounded-full flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[10000] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <img
            src={lightboxUrl}
            alt="Attachment"
            className="max-w-full max-h-[86vh] rounded-2xl object-contain"
          />
        </div>
      )}
    </div>,
    document.body
  );
};
