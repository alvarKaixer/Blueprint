import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BadgeCheck,
  Check,
  Clock,
  Crown,
  Globe,
  GraduationCap,
  Heart,
  Loader2,
  MessageCircle,
  Shield,
  Sparkles,
  Swords,
  UserCheck,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { formatLastOnline, formatRelativeTime, getBannerGradientCss } from '../lib/mediaHelpers';
import type { User, UserProfileCardData } from '../types';
import { DevBadge, UserAvatar } from './UserAvatar';

interface UserProfileModalProps {
  targetUserId: string;
  currentUser: User;
  onClose: () => void;
  onUpdated?: () => void;
  onOpenMessage?: (userId: string) => void;
}

const ASSIGNABLE_ROLES: {
  id: 'user' | 'vip' | 'mod' | 'verified' | 'dev';
  label: string;
  desc: string;
}[] = [
  { id: 'user', label: 'Student', desc: 'Standard member' },
  { id: 'vip', label: 'VIP', desc: 'Gold crown badge' },
  { id: 'verified', label: 'Verified', desc: 'Blue check' },
  { id: 'mod', label: 'MOD', desc: 'Moderator badge' },
  { id: 'dev', label: 'DEV', desc: 'Full Dev powers' },
];

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  targetUserId,
  currentUser,
  onClose,
  onUpdated,
  onOpenMessage,
}) => {
  const [data, setData] = useState<UserProfileCardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [devToast, setDevToast] = useState<string | null>(null);

  const viewerIsDev =
    String(currentUser.role || '').toLowerCase() === 'dev' ||
    String(currentUser.username || '').toLowerCase() === 'kaixeralvar';

  const loadProfile = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getUserProfile(targetUserId);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load this profile.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetUserId]);

  const showToast = (msg: string) => {
    setDevToast(msg);
    window.setTimeout(() => setDevToast(null), 2600);
  };

  const handleAddFriend = async () => {
    if (!data || actionBusy) return;
    setActionBusy(true);
    try {
      await api.sendFriendRequest(data.profile.id);
      await loadProfile();
      onUpdated?.();
      showToast(`Friend request sent to ${data.profile.nickname}!`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send friend request.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleAcceptFriend = async () => {
    if (!data?.friendshipId || actionBusy) return;
    setActionBusy(true);
    try {
      await api.respondFriendRequest(data.friendshipId, 'accept');
      await loadProfile();
      onUpdated?.();
      showToast(`You and ${data.profile.nickname} are now friends!`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not accept friend request.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleSetRole = async (role: 'user' | 'vip' | 'mod' | 'verified' | 'dev') => {
    if (!data || actionBusy) return;
    setActionBusy(true);
    try {
      await api.devSetUserRole(data.profile.id, role);
      await loadProfile();
      onUpdated?.();
      showToast(`Assigned ${role.toUpperCase()} role to ${data.profile.nickname}!`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update role.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleGrantXp = async (amount: number) => {
    if (!data || actionBusy) return;
    setActionBusy(true);
    try {
      await api.devGrantUserXp(data.profile.id, amount);
      await loadProfile();
      onUpdated?.();
      showToast(`Granted +${amount} XP to ${data.profile.nickname}!`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not grant XP.');
    } finally {
      setActionBusy(false);
    }
  };

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-[9998] bg-[#071535]/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="animate-modal-pop relative w-full max-w-lg bg-white text-slate-900 rounded-[28px] overflow-hidden shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Floating Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3.5 right-3.5 z-30 w-9 h-9 rounded-full bg-black/35 hover:bg-black/55 text-white flex items-center justify-center transition-colors cursor-pointer backdrop-blur-xs"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Scrollable Modal Content (Cover + Overlapping Avatar inside same flow so zero clipping!) */}
        <div className="overflow-y-auto">
          {/* Blueprint / Custom Profile Banner Header */}
          <div
            className={`relative h-28 sm:h-32 overflow-hidden bg-gradient-to-r ${getBannerGradientCss(
              data?.profile.banner_url
            )}`}
          >
            {data?.profile.banner_url && data.profile.banner_url.startsWith('data:image/') ? (
              <img
                src={data.profile.banner_url}
                alt="Profile banner"
                className="w-full h-full object-cover"
              />
            ) : (
              <div
                className="pointer-events-none absolute inset-0 opacity-20"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(255,255,255,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.28) 1px, transparent 1px)',
                  backgroundSize: '20px 20px',
                }}
              />
            )}
          </div>

          <div className="px-5 pb-6 space-y-4">
          {loading ? (
            <div className="py-12 text-center">
              <Loader2 className="w-6 h-6 animate-spin text-[#0066CC] mx-auto mb-2" />
              <p className="text-xs font-bold text-slate-500">Loading profile...</p>
            </div>
          ) : error || !data ? (
            <div className="py-8 text-center space-y-2">
              <p className="text-sm font-bold text-rose-600">{error || 'Profile not found.'}</p>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700"
              >
                Close
              </button>
            </div>
          ) : (
            <>
              {/* Avatar + Primary Action Row */}
              <div className="flex items-end justify-between gap-3 -mt-10 relative z-10">
                <div className="rounded-full p-1 bg-white shadow-lg">
                  <UserAvatar
                    avatarUrl={data.profile.avatar_url}
                    name={data.profile.nickname}
                    size="xl"
                    isOnline={data.profile.is_online}
                  />
                </div>

                {/* Add Friend + Direct Message Buttons */}
                <div className="pb-1 flex items-center gap-2 flex-wrap justify-end">
                  {data.friendshipStatus !== 'self' && onOpenMessage && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenMessage(data.profile.id);
                      }}
                      className="btn-bouncy inline-flex items-center gap-1.5 rounded-full bg-[#F1F6FF] hover:bg-[#0066CC] text-[#0066CC] hover:text-white border border-blue-200 px-4 py-2 text-xs font-extrabold transition-colors cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Message
                    </button>
                  )}
                  {data.friendshipStatus === 'self' ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 text-slate-600 px-4 py-2 text-xs font-extrabold">
                      That&apos;s You
                    </span>
                  ) : data.friendshipStatus === 'friends' ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 px-4 py-2 text-xs font-extrabold">
                      <UserCheck className="w-3.5 h-3.5" />
                      Friends
                    </span>
                  ) : data.friendshipStatus === 'outgoing' ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 border border-blue-200 text-[#0066CC] px-4 py-2 text-xs font-extrabold">
                      <Clock className="w-3.5 h-3.5" />
                      Requested
                    </span>
                  ) : data.friendshipStatus === 'incoming' ? (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleAcceptFriend()}
                      className="btn-bouncy inline-flex items-center gap-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-extrabold shadow-md cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Accept Friend
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleAddFriend()}
                      className="btn-pill-ink inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Add Friend
                    </button>
                  )}
                </div>
              </div>

              {/* Identity */}
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-xl font-black text-[#091A3E]">{data.profile.nickname}</h2>
                  <DevBadge role={data.profile.role} />
                  <span className="text-[11px] font-extrabold text-[#0066CC] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">
                    Lv.{data.profile.level}
                  </span>
                </div>
                {data.profile.username && (
                  <p className="text-xs font-semibold text-slate-500 mt-0.5">
                    @{data.profile.username} · {data.profile.rankTitle}
                  </p>
                )}

                {/* Live Online / Last Online Status */}
                <div className="mt-1.5 flex items-center gap-1.5">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      data.profile.is_online ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'
                    }`}
                  />
                  <span
                    className={`text-xs font-bold ${
                      data.profile.is_online ? 'text-emerald-600' : 'text-slate-500'
                    }`}
                  >
                    {formatLastOnline(data.profile.is_online, data.profile.last_active_at)}
                  </span>
                </div>

                {/* User Bio */}
                {data.profile.bio && (
                  <p className="mt-2.5 text-[13px] text-slate-700 leading-relaxed whitespace-pre-wrap break-words bg-[#F8FBFF] border border-slate-100 rounded-2xl px-3.5 py-2.5">
                    {data.profile.bio}
                  </p>
                )}

                {(data.profile.institution || data.profile.course || data.profile.year_or_grade) && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {data.profile.institution && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#F4F8FF] border border-blue-100 px-2.5 py-1 text-[11px] font-bold text-[#0D2558]">
                        <GraduationCap className="w-3.5 h-3.5 text-[#0066CC]" />
                        {data.profile.institution}
                      </span>
                    )}
                    {data.profile.course && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
                        {data.profile.course}
                      </span>
                    )}
                    {data.profile.year_or_grade && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
                        {data.profile.year_or_grade}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Quick Stats */}
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200/80 p-3 text-center">
                  <p className="text-[10px] font-bold uppercase text-slate-400">XP</p>
                  <p className="text-lg font-black text-[#0D2558] mt-0.5 tabular-nums">
                    {data.profile.xp}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200/80 p-3 text-center">
                  <p className="text-[10px] font-bold uppercase text-slate-400">Battle Wins</p>
                  <p className="text-lg font-black text-amber-600 mt-0.5 tabular-nums inline-flex items-center justify-center gap-1">
                    <Swords className="w-3.5 h-3.5" />
                    {data.profile.battles_won}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200/80 p-3 text-center">
                  <p className="text-[10px] font-bold uppercase text-slate-400">Posts</p>
                  <p className="text-lg font-black text-[#0066CC] mt-0.5 tabular-nums">
                    {data.posts.length}
                  </p>
                </div>
              </div>

              {devToast && (
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                  {devToast}
                </div>
              )}

              {/* DEV POWERS PANEL (Visible ONLY to @kaixeralvar / role === 'dev') */}
              {viewerIsDev && (
                <div className="rounded-2xl bg-gradient-to-br from-[#091A3E] to-[#102A63] text-white p-4 space-y-3 border border-sky-400/30 shadow-md">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black uppercase tracking-wider text-sky-300 inline-flex items-center gap-1.5">
                      <BadgeCheck className="w-4 h-4 text-sky-300" />
                      Dev Powers Panel
                    </span>
                    <span className="text-[10px] font-bold text-blue-200/80">
                      Current: {(data.profile.role || 'user').toUpperCase()}
                    </span>
                  </div>

                  {/* Role Assignment */}
                  <div>
                    <p className="text-[11px] font-bold text-blue-100/80 mb-1.5">
                      Assign User Role:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {ASSIGNABLE_ROLES.map((r) => {
                        const active =
                          (data.profile.role || 'user').toLowerCase() === r.id;
                        return (
                          <button
                            key={r.id}
                            type="button"
                            disabled={actionBusy}
                            onClick={() => void handleSetRole(r.id)}
                            className={`btn-bouncy rounded-full px-3 py-1.5 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                              active
                                ? r.id === 'vip'
                                  ? 'bg-amber-400 text-[#091A3E] shadow'
                                  : 'bg-sky-400 text-[#091A3E] shadow'
                                : 'bg-white/10 hover:bg-white/20 text-white border border-white/15'
                            }`}
                          >
                            {r.id === 'vip' && <Crown className="w-3 h-3" />}
                            {r.id === 'mod' && <Shield className="w-3 h-3" />}
                            {r.id === 'dev' && <BadgeCheck className="w-3 h-3" />}
                            {r.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Grant Bonus XP */}
                  <div>
                    <p className="text-[11px] font-bold text-blue-100/80 mb-1.5">
                      Grant Bonus XP:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {[100, 500, 1000].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleGrantXp(amt)}
                          className="btn-bouncy rounded-full bg-white/10 hover:bg-emerald-400/25 border border-white/15 hover:border-emerald-300/50 px-3 py-1 text-[11px] font-extrabold text-emerald-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Zap className="w-3 h-3" />+{amt} XP
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Recent Posts */}
              <div className="space-y-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 px-0.5">
                  Recent Posts
                </h3>
                {data.posts.length === 0 ? (
                  <p className="text-xs text-slate-500 bg-slate-50 rounded-2xl p-4 text-center border border-slate-100">
                    No visible posts yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {data.posts.slice(0, 5).map((p) => (
                      <div
                        key={p.id}
                        className="rounded-2xl bg-[#F8FBFF] border border-slate-200/80 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-400">
                          <span className="inline-flex items-center gap-1">
                            {p.visibility === 'friends' ? (
                              <>
                                <Users className="w-3 h-3 text-[#0066CC]" /> Friends Only
                              </>
                            ) : (
                              <>
                                <Globe className="w-3 h-3" /> Everyone
                              </>
                            )}
                          </span>
                          <span>{formatRelativeTime(p.created_at)}</span>
                        </div>
                        {p.caption && (
                          <p className="text-xs text-slate-800 whitespace-pre-wrap break-words">
                            {p.caption}
                          </p>
                        )}
                        {p.media_type === 'image' && p.media_url && (
                          <img
                            src={p.media_url}
                            alt="Post"
                            className="w-full max-h-48 object-cover rounded-xl"
                          />
                        )}
                        {p.media_type === 'video' && p.media_url && (
                          <video
                            src={p.media_url}
                            controls
                            playsInline
                            className="w-full max-h-48 rounded-xl bg-black"
                          />
                        )}
                        <div className="flex items-center gap-3 text-[11px] font-bold text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Heart className="w-3 h-3 text-rose-500" /> {p.likesCount}
                          </span>
                          <span>{p.comments.length} comments</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
