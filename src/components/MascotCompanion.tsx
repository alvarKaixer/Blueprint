import React, { useEffect, useRef, useState } from 'react';

export type MascotMood =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'celebrating'
  | 'dancing'
  | 'social'
  | 'history'
  | 'settings'
  | 'sleepy';

interface MascotCompanionProps {
  mood?: MascotMood;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  badge?: string;
  showHalo?: boolean;
  interactive?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-11 h-11',
  sm: 'w-16 h-16',
  md: 'w-24 h-24',
  lg: 'w-32 h-32',
  xl: 'w-40 h-40',
};

/**
 * Animated Fey Mascot using the original illustrated chibi blue monkey artwork
 * compiled into crisp transparent looping GIFs (/fey.gif & /fey-cheer.gif),
 * with static /mascot.png fallback for reduced-motion or sleepy states.
 */
export const MascotCompanion: React.FC<MascotCompanionProps> = ({
  mood = 'idle',
  size = 'md',
  badge,
  showHalo = true,
  interactive = true,
  className = '',
}) => {
  const [poked, setPoked] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const pokeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => {
      mq.removeEventListener?.('change', onChange);
      if (pokeTimerRef.current) window.clearTimeout(pokeTimerRef.current);
    };
  }, []);

  const handlePoke = () => {
    if (!interactive) return;
    setPoked(true);
    if (pokeTimerRef.current) window.clearTimeout(pokeTimerRef.current);
    pokeTimerRef.current = window.setTimeout(() => setPoked(false), 1200);
  };

  const haloColor =
    mood === 'listening'
      ? 'from-rose-400/35 via-sky-300/20 to-transparent'
      : mood === 'celebrating' || poked
      ? 'from-emerald-400/35 via-sky-300/25 to-transparent'
      : mood === 'speaking'
      ? 'from-sky-400/40 via-blue-400/25 to-transparent'
      : 'from-sky-400/28 via-blue-400/15 to-transparent';

  const imgSrc =
    reducedMotion || mood === 'sleepy'
      ? '/mascot.png'
      : mood === 'celebrating' || poked
      ? '/fey-cheer.gif'
      : mood === 'dancing'
      ? '/fey-dance.gif'
      : mood === 'social'
      ? '/fey-social.gif'
      : mood === 'history'
      ? '/fey-history.gif'
      : mood === 'settings'
      ? '/fey-settings.gif'
      : '/fey.gif';

  const motionClass = poked
    ? 'fey-hop'
    : mood === 'listening'
    ? 'fey-body-listen'
    : mood === 'thinking'
    ? 'fey-body-think'
    : mood === 'speaking'
    ? 'fey-body-speak'
    : mood === 'sleepy'
    ? 'opacity-85'
    : '';

  return (
    <div className={`relative inline-flex flex-col items-center justify-center select-none ${className}`}>
      <div
        onClick={handlePoke}
        role={interactive ? 'button' : undefined}
        tabIndex={interactive ? 0 : undefined}
        onKeyDown={
          interactive
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handlePoke();
                }
              }
            : undefined
        }
        aria-label={interactive ? 'Fey, your study buddy. Tap to cheer!' : 'Fey'}
        className={`relative flex items-center justify-center ${
          interactive ? 'cursor-pointer active:scale-95 transition-transform duration-150' : ''
        }`}
      >
        {/* Pulse rings while listening or speaking */}
        {(mood === 'listening' || mood === 'speaking') && (
          <>
            <span
              className={`absolute inset-0 rounded-full border ${
                mood === 'listening' ? 'border-rose-400/60' : 'border-sky-300/60'
              } animate-pulse-ring`}
            />
            <span
              className={`absolute inset-0 rounded-full border ${
                mood === 'listening' ? 'border-rose-300/40' : 'border-white/40'
              } animate-pulse-ring`}
              style={{ animationDelay: '0.6s' }}
            />
          </>
        )}

        {/* Ambient glow halo */}
        {showHalo && (
          <div
            className={`absolute -inset-2 rounded-full bg-gradient-to-tr ${haloColor} blur-xl pointer-events-none transition-colors duration-300`}
          />
        )}

        {/* Original Illustrated Fey Animated GIF */}
        <img
          src={imgSrc}
          alt="Fey — Your Study Buddy"
          draggable={false}
          className={`relative z-10 object-contain drop-shadow-[0_12px_20px_rgba(4,12,34,0.42)] ${SIZE_MAP[size]} ${motionClass}`}
        />

        {/* Minimal thinking dots */}
        {mood === 'thinking' && (
          <div className="absolute -top-1 -right-1 z-20 flex items-center gap-1 bg-white px-2 py-1 rounded-full shadow-md border border-slate-200">
            <span className="w-1.5 h-1.5 rounded-full bg-[#0D2558] animate-bounce" style={{ animationDelay: '0ms' }} />
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-bounce" style={{ animationDelay: '140ms' }} />
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-bounce" style={{ animationDelay: '280ms' }} />
          </div>
        )}

        {/* Live soundwave badge */}
        {(mood === 'speaking' || mood === 'listening') && (
          <div
            className={`absolute -bottom-1 z-20 flex items-center gap-[3px] px-2.5 py-1 rounded-full shadow-md ${
              mood === 'listening' ? 'bg-rose-500 text-white' : 'bg-white text-[#091A3E]'
            }`}
          >
            {[0, 120, 240, 100].map((delay, i) => (
              <span
                key={i}
                className={`w-[2.5px] rounded-full animate-wave-bar ${
                  mood === 'listening' ? 'bg-white' : 'bg-[#0D2558]'
                }`}
                style={{ animationDelay: `${delay}ms`, maxHeight: '13px' }}
              />
            ))}
          </div>
        )}
      </div>

      {badge && (
        <span className="mt-2.5 inline-flex items-center rounded-full bg-white/12 border border-white/15 backdrop-blur-md px-3 py-1 text-[11px] font-medium text-blue-100">
          {badge}
        </span>
      )}
    </div>
  );
};
