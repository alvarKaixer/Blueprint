import React, { useRef, useState } from 'react';
import { BadgeCheck, Camera, Check, Upload } from 'lucide-react';

export const FEY_AVATAR_SKINS = [
  { id: 'blue-smile', name: 'Classic Blue', url: '/avatars/fey-blue-smile.png' },
  { id: 'pink-wink', name: 'Berry Wink', url: '/avatars/fey-pink-wink.png' },
  { id: 'mint-laugh', name: 'Mint Laugh', url: '/avatars/fey-mint-laugh.png' },
  { id: 'violet-cheer', name: 'Cosmic Cheer', url: '/avatars/fey-violet-cheer.png' },
  { id: 'gold-smile', name: 'Sunbeam Gold', url: '/avatars/fey-gold-smile.png' },
  { id: 'coral-wink', name: 'Sunset Coral', url: '/avatars/fey-coral-wink.png' },
  { id: 'cyan-laugh', name: 'Frost Cyan', url: '/avatars/fey-cyan-laugh.png' },
  { id: 'midnight-cheer', name: 'Midnight Blue', url: '/avatars/fey-midnight-cheer.png' },
] as const;

export function isSpecialRole(role?: string): boolean {
  const r = String(role || '').toLowerCase();
  return r === 'dev' || r === 'vip' || r === 'mod' || r === 'verified';
}

export const RoleCheckmark: React.FC<{ role?: string; className?: string }> = ({
  role,
  className = 'w-3.5 h-3.5',
}) => {
  const r = String(role || '').toLowerCase();
  if (!isSpecialRole(r)) return null;
  const color =
    r === 'vip'
      ? 'text-amber-500'
      : r === 'mod'
      ? 'text-emerald-500'
      : r === 'dev'
      ? 'text-[#0066CC]'
      : 'text-sky-500';
  const title =
    r === 'dev'
      ? 'Verified Developer'
      : r === 'vip'
      ? 'Verified VIP'
      : r === 'mod'
      ? 'Verified Moderator'
      : 'Verified';
  return (
    <span title={title} className="inline-flex items-center shrink-0">
      <BadgeCheck className={`${className} ${color}`} />
    </span>
  );
};

export const DevBadge: React.FC<{ role?: string; darkSurface?: boolean }> = ({
  role,
  darkSurface = false,
}) => {
  const r = String(role || '').toLowerCase();
  if (r === 'dev') {
    return (
      <span
        title="The Blueprint Creator & Developer"
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide shrink-0 ${
          darkSurface
            ? 'bg-sky-400/25 text-sky-100 border border-sky-300/50'
            : 'bg-[#0D2558] text-sky-200 border border-sky-400/40 shadow-xs'
        }`}
      >
        <BadgeCheck className="w-3 h-3 text-sky-300" />
        DEV
      </span>
    );
  }
  if (r === 'vip') {
    return (
      <span
        title="Blueprint VIP Member"
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold tracking-wide shrink-0 ${
          darkSurface
            ? 'bg-amber-400/25 text-amber-200 border border-amber-300/60'
            : 'bg-gradient-to-r from-amber-400 to-yellow-500 text-[#091A3E] border border-amber-300 shadow-xs'
        }`}
      >
        <BadgeCheck className="w-3 h-3" />
        VIP
      </span>
    );
  }
  if (r === 'mod') {
    return (
      <span
        title="Blueprint Moderator"
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide shrink-0 ${
          darkSurface
            ? 'bg-emerald-400/25 text-emerald-100 border border-emerald-300/50'
            : 'bg-emerald-600 text-white border border-emerald-500 shadow-xs'
        }`}
      >
        <BadgeCheck className="w-3 h-3" />
        MOD
      </span>
    );
  }
  if (r === 'verified') {
    return (
      <span
        title="Verified Student"
        className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold tracking-wide shrink-0 ${
          darkSurface
            ? 'bg-blue-400/25 text-blue-100 border border-blue-300/50'
            : 'bg-blue-100 text-[#0066CC] border border-blue-200'
        }`}
      >
        <BadgeCheck className="w-3 h-3" />
      </span>
    );
  }
  return null;
};

interface UserAvatarProps {
  avatarUrl?: string;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean;
  className?: string;
}

const SIZE_CLASSES = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-14 h-14 text-lg',
  xl: 'w-20 h-20 text-2xl',
};

const DOT_CLASSES = {
  xs: 'w-2 h-2 right-0 bottom-0 ring-[1.5px]',
  sm: 'w-2.5 h-2.5 right-0 bottom-0 ring-2',
  md: 'w-3 h-3 right-0 bottom-0 ring-2',
  lg: 'w-3.5 h-3.5 right-0.5 bottom-0.5 ring-2',
  xl: 'w-4 h-4 right-1 bottom-1 ring-2',
};

export const UserAvatar: React.FC<UserAvatarProps> = ({
  avatarUrl,
  name = 'S',
  size = 'md',
  isOnline,
  className = '',
}) => {
  const initial = (name || 'S').trim().slice(0, 1).toUpperCase();

  const inner = avatarUrl ? (
    <img
      src={avatarUrl}
      alt={name}
      draggable={false}
      className={`rounded-full object-cover shrink-0 border-2 border-white/80 shadow-xs bg-sky-50 ${SIZE_CLASSES[size]} ${className}`}
    />
  ) : (
    <div
      className={`rounded-full bg-[#0D2558] text-white font-bold flex items-center justify-center shrink-0 border-2 border-white/60 shadow-xs ${SIZE_CLASSES[size]} ${className}`}
    >
      {initial}
    </div>
  );

  if (isOnline === undefined) return inner;

  return (
    <span className="relative inline-flex shrink-0">
      {inner}
      {isOnline && (
        <span
          title="Online now"
          className={`absolute rounded-full bg-emerald-500 ring-white shadow-xs ${DOT_CLASSES[size]}`}
        />
      )}
    </span>
  );
};

/**
 * Resize and center-crop any uploaded photo to a crisp 200x200 JPEG data URL (~15 KB)
 * so it saves cleanly to Supabase without needing a separate storage bucket.
 */
function compressAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const size = 200;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable.'));

        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

interface AvatarPickerSectionProps {
  currentAvatarUrl?: string;
  saving?: boolean;
  onSelectAvatar: (avatarUrl: string) => Promise<void>;
}

export const AvatarPickerSection: React.FC<AvatarPickerSectionProps> = ({
  currentAvatarUrl,
  saving = false,
  onSelectAvatar,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUploadError('Please pick a JPG, PNG, or WebP image.');
      return;
    }
    setUploadError(null);
    try {
      const dataUrl = await compressAvatarFile(file);
      await onSelectAvatar(dataUrl);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not process image.');
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 px-1">
        <div>
          <h3 className="text-[14px] font-semibold text-slate-900">Profile Picture &amp; Fey Skins</h3>
          <p className="text-xs text-slate-500">Pick a Fey face skin or upload your own photo.</p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => fileRef.current?.click()}
          className="btn-bouncy rounded-full bg-[#F1F4F9] hover:bg-sky-100 text-[#0D2558] px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
        >
          <Camera className="w-3.5 h-3.5" />
          Upload Photo
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleFileChange}
          className="hidden"
        />
      </div>

      {uploadError && (
        <p className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
          {uploadError}
        </p>
      )}

      <div className="grid grid-cols-4 gap-2.5 sm:gap-3">
        {FEY_AVATAR_SKINS.map((skin) => {
          const selected = currentAvatarUrl === skin.url;
          return (
            <button
              key={skin.id}
              type="button"
              disabled={saving}
              onClick={() => void onSelectAvatar(skin.url)}
              className={`btn-bouncy relative rounded-2xl p-2 border-2 flex flex-col items-center gap-1.5 cursor-pointer transition-colors ${
                selected
                  ? 'border-[#0D2558] bg-sky-50 shadow-sm'
                  : 'border-slate-200/80 bg-[#F8FAFC] hover:border-sky-300'
              }`}
            >
              <img
                src={skin.url}
                alt={skin.name}
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-full object-cover shadow-xs"
              />
              <span className="text-[10px] font-semibold text-slate-700 truncate w-full text-center">
                {skin.name}
              </span>
              {selected && (
                <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#0D2558] text-white flex items-center justify-center shadow-xs">
                  <Check className="w-3 h-3" />
                </span>
              )}
            </button>
          );
        })}
      </div>

      {currentAvatarUrl && currentAvatarUrl.startsWith('data:image') && (
        <div className="flex items-center justify-between rounded-2xl bg-sky-50/70 border border-sky-200 px-3.5 py-2 text-xs text-[#0D2558]">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Upload className="w-3.5 h-3.5" />
            Using your custom photo
          </span>
          <button
            type="button"
            disabled={saving}
            onClick={() => void onSelectAvatar('')}
            className="font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
          >
            Reset
          </button>
        </div>
      )}
    </div>
  );
};
