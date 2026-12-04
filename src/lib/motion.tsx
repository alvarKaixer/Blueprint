import React, { useEffect, useRef, useState } from 'react';

interface RevealProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  variant?: 'up' | 'left' | 'pop';
}

/**
 * Smiley-inspired blur-reveal entrance component.
 * Elements enter smoothly from slight blur + offset to crisp focus via IntersectionObserver.
 */
export const Reveal: React.FC<RevealProps> = ({
  children,
  className = '',
  delay = 0,
  variant = 'up',
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.06, rootMargin: '0px 0px -24px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const variantClass =
    variant === 'left' ? 'rv-left' : variant === 'pop' ? 'rv-pop' : 'rv';

  return (
    <div
      ref={ref}
      className={`${variantClass} ${visible ? 'rv-in' : ''} ${className}`}
      style={delay ? ({ '--d': `${delay}ms` } as React.CSSProperties) : undefined}
    >
      {children}
    </div>
  );
};

interface TiltCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  maxTilt?: number;
  className?: string;
}

/**
 * Theoraux-inspired 3D perspective tilt card with pointer-tracking specular sheen.
 * Automatically stays flat on touch-only devices to keep mobile scrolling silky smooth.
 */
export const TiltCard: React.FC<TiltCardProps> = ({
  children,
  maxTilt = 7,
  className = '',
  onPointerMove,
  onPointerLeave,
  ...rest
}) => {
  const ref = useRef<HTMLDivElement | null>(null);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    onPointerMove?.(e);
    if (e.pointerType === 'touch') return;
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / Math.max(1, rect.width);
    const y = (e.clientY - rect.top) / Math.max(1, rect.height);
    const rx = (0.5 - y) * maxTilt * 2;
    const ry = (x - 0.5) * maxTilt * 2;
    el.classList.add('tilting');
    el.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
    el.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
    el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    onPointerLeave?.(e);
    const el = ref.current;
    if (!el) return;
    el.classList.remove('tilting');
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  };

  return (
    <div
      ref={ref}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`tilt-3d ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};

/**
 * Minimal desktop scroll-progress rail inspired by Smiley.
 */
export const ScrollRail: React.FC = () => {
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      if (scrollable < 120) {
        setVisible(false);
        return;
      }
      setVisible(true);
      setProgress(Math.max(0, Math.min(1, window.scrollY / scrollable)));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    onScroll();
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className="hidden lg:flex fixed right-3 top-1/2 -translate-y-1/2 z-30 flex-col items-center pointer-events-none"
    >
      <div className="w-[3px] h-28 rounded-full bg-white/15 overflow-hidden backdrop-blur-sm">
        <div
          className="w-full rounded-full bg-sky-300 shadow-[0_0_8px_rgba(125,211,252,0.85)] transition-[height] duration-150"
          style={{ height: `${Math.max(12, Math.round(progress * 100))}%` }}
        />
      </div>
    </div>
  );
};

// Lightweight synthesized sound effects for Blueprint Tower game
let sfxCtx: AudioContext | null = null;

function getSfxContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sfxCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    sfxCtx = new AudioCtx();
  }
  if (sfxCtx.state === 'suspended') {
    sfxCtx.resume().catch(() => {});
  }
  return sfxCtx;
}

export function playGameSfx(kind: 'lock' | 'combo' | 'crack' | 'wire' | 'win') {
  try {
    const ctx = getSfxContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const tone = (
      freq: number,
      startOffset: number,
      dur: number,
      type: OscillatorType = 'triangle',
      gainPeak = 0.08
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur + 0.02);
    };

    if (kind === 'lock') {
      tone(523.25, 0, 0.12, 'triangle', 0.07);
      tone(659.25, 0.07, 0.16, 'triangle', 0.08);
    } else if (kind === 'combo') {
      tone(587.33, 0, 0.1, 'triangle', 0.07);
      tone(783.99, 0.06, 0.12, 'triangle', 0.08);
      tone(1046.5, 0.12, 0.2, 'sine', 0.08);
    } else if (kind === 'wire') {
      tone(698.46, 0, 0.09, 'sine', 0.06);
      tone(880, 0.05, 0.11, 'sine', 0.06);
    } else if (kind === 'crack') {
      tone(220, 0, 0.14, 'sawtooth', 0.055);
      tone(164.81, 0.09, 0.2, 'sawtooth', 0.05);
    } else if (kind === 'win') {
      tone(523.25, 0, 0.12, 'triangle', 0.08);
      tone(659.25, 0.09, 0.12, 'triangle', 0.08);
      tone(783.99, 0.18, 0.14, 'triangle', 0.08);
      tone(1046.5, 0.28, 0.32, 'sine', 0.09);
    }
  } catch {
    // Ignore audio errors when muted/blocked
  }
}
