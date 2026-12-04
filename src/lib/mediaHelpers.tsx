import React from 'react';

/**
 * Compress an uploaded photo via HTML5 Canvas so it uploads fast and looks crisp.
 */
export function compressImageToDataUrl(
  file: File,
  maxDimension = 1200,
  quality = 0.84
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read that image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable.'));
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Read a video or general file (PDF, PPTX, DOCX, etc.) as a Data URL with a size cap.
 */
export function readFileAsDataUrl(file: File, maxBytes = 8 * 1024 * 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size > maxBytes) {
      const mb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
      return reject(new Error(`File is too large. Please keep it under ${mb} MB.`));
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });
}

export function formatFileSize(bytes = 0): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatRelativeTime(iso: string): string {
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatLastOnline(isOnline?: boolean, lastActiveAt?: string | null): string {
  if (isOnline) return 'Online now';
  if (!lastActiveAt) return 'Offline';
  const diff = Math.max(0, Date.now() - new Date(lastActiveAt).getTime());
  const mins = Math.floor(diff / 60000);
  if (mins < 2) return 'Online now';
  if (mins < 60) return `Active ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Active ${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `Last online ${days}d ago`;
  return `Last online ${new Date(lastActiveAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
}

const URL_REGEX = /(https?:\/\/[^\s<>"']+)/gi;

export const BANNER_PRESETS = [
  { id: 'gradient:blueprint', label: 'Blueprint', css: 'from-[#091A3E] via-[#0066CC] to-[#1D4ED8]' },
  { id: 'gradient:sunset', label: 'Sunset', css: 'from-[#F97316] via-[#EC4899] to-[#7C3AED]' },
  { id: 'gradient:emerald', label: 'Matcha', css: 'from-[#064E3B] via-[#059669] to-[#14B8A6]' },
  { id: 'gradient:violet', label: 'Midnight', css: 'from-[#1E1B4B] via-[#4F46E5] to-[#7C3AED]' },
  { id: 'gradient:gold', label: 'Golden', css: 'from-[#78350F] via-[#D97706] to-[#F59E0B]' },
] as const;

export function getBannerGradientCss(bannerUrl?: string): string {
  const match = BANNER_PRESETS.find((b) => b.id === bannerUrl);
  return match ? match.css : BANNER_PRESETS[0].css;
}

/**
 * Render message or post text with clickable auto-detected URLs.
 */
export function renderTextWithLinks(text: string, isDarkBubble = false): React.ReactNode {
  if (!text) return null;
  const parts = text.split(URL_REGEX);
  return parts.map((part, idx) => {
    if (/^https?:\/\//i.test(part)) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className={`underline break-all font-semibold ${
            isDarkBubble
              ? 'text-blue-200 hover:text-white'
              : 'text-[#0066CC] hover:text-[#004A99]'
          }`}
        >
          {part}
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}
