import React, { useEffect, useRef, useState } from 'react';

export type MascotMood = 'idle' | 'listening' | 'thinking' | 'speaking' | 'celebrating' | 'sleepy';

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
  md: 'w-22 h-22',
  lg: 'w-30 h-30',
  xl: 'w-38 h-38',
};

/**
 * Animated interactive Fey — chibi blue hoodie monkey with:
 * - Live cursor/touch eye tracking (lerped via rAF)
 * - Natural periodic blinking & click-to-wink + bouncy hop
 * - Waving right arm, bobbing left arm, swaying drawstrings & wagging curly tail
 * - Mood-driven expressions (idle, listening, thinking, speaking, celebrating, sleepy)
 */
export const MascotCompanion: React.FC<MascotCompanionProps> = ({
  mood = 'idle',
  size = 'md',
  badge,
  showHalo = true,
  interactive = true,
  className = '',
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const pupilsRef = useRef<SVGGElement | null>(null);
  const [winking, setWinking] = useState(false);
  const [hopping, setHopping] = useState(false);
  const winkTimerRef = useRef<number | null>(null);

  // Smooth pointer/touch eye tracking
  useEffect(() => {
    if (!interactive || typeof window === 'undefined') return;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reduceMotion) return;

    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let rafId = 0;

    const updateTarget = (clientX: number, clientY: number) => {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height * 0.44;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const maxOffset = 3.2;
      const strength = Math.min(1, dist / 220);
      targetX = (dx / dist) * maxOffset * strength;
      targetY = (dy / dist) * maxOffset * strength;
    };

    const onPointerMove = (e: PointerEvent) => {
      updateTarget(e.clientX, e.clientY);
    };

    const onPointerLeave = () => {
      targetX = 0;
      targetY = 0;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave);

    const tick = () => {
      rafId = window.requestAnimationFrame(tick);
      if (document.hidden) return;

      // Override look direction slightly in thinking/sleepy moods
      const moodBiasX = mood === 'thinking' ? 2.4 : 0;
      const moodBiasY = mood === 'thinking' ? -2.2 : mood === 'sleepy' ? 1.5 : 0;
      const goalX = mood === 'thinking' ? moodBiasX : targetX;
      const goalY = mood === 'thinking' ? moodBiasY : targetY + moodBiasY;

      currentX += (goalX - currentX) * 0.14;
      currentY += (goalY - currentY) * 0.14;

      if (pupilsRef.current) {
        pupilsRef.current.setAttribute(
          'transform',
          `translate(${currentX.toFixed(2)}, ${currentY.toFixed(2)})`
        );
      }
    };

    tick();

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerMove);
      document.removeEventListener('mouseleave', onPointerLeave);
    };
  }, [interactive, mood]);

  useEffect(() => {
    return () => {
      if (winkTimerRef.current) window.clearTimeout(winkTimerRef.current);
    };
  }, []);

  const handlePoke = () => {
    if (!interactive) return;
    setWinking(true);
    setHopping(true);
    if (winkTimerRef.current) window.clearTimeout(winkTimerRef.current);
    winkTimerRef.current = window.setTimeout(() => {
      setWinking(false);
      setHopping(false);
    }, 520);
  };

  const haloColor =
    mood === 'listening'
      ? 'from-rose-400/35 via-sky-300/20 to-transparent'
      : mood === 'celebrating'
      ? 'from-emerald-400/35 via-sky-300/25 to-transparent'
      : mood === 'speaking'
      ? 'from-sky-400/40 via-blue-400/25 to-transparent'
      : 'from-sky-400/28 via-blue-400/15 to-transparent';

  const bodyAnimClass = hopping
    ? 'fey-hop'
    : mood === 'celebrating'
    ? 'fey-body-celebrate'
    : mood === 'speaking'
    ? 'fey-body-speak'
    : mood === 'listening'
    ? 'fey-body-listen'
    : mood === 'thinking'
    ? 'fey-body-think'
    : mood === 'sleepy'
    ? 'fey-body-sleep'
    : 'fey-body-idle';

  const rightArmClass =
    mood === 'celebrating'
      ? 'fey-arm-right-cheer'
      : mood === 'speaking'
      ? 'fey-arm-right-talk'
      : mood === 'thinking'
      ? 'fey-arm-right-think'
      : 'fey-arm-right-wave';

  const leftArmClass =
    mood === 'celebrating'
      ? 'fey-arm-left-cheer'
      : mood === 'speaking'
      ? 'fey-arm-left-talk'
      : 'fey-arm-left-idle';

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
        aria-label={interactive ? 'Fey, your study buddy. Tap to say hi.' : 'Fey'}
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

        {/* Animated Rigged SVG Fey */}
        <svg
          ref={svgRef}
          viewBox="0 0 180 180"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`relative z-10 overflow-visible drop-shadow-[0_12px_20px_rgba(4,12,34,0.42)] ${SIZE_MAP[size]} ${bodyAnimClass}`}
        >
          <defs>
            <linearGradient id="feyHoodGrad" x1="40" y1="22" x2="140" y2="150" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#63AAFF" />
              <stop offset="55%" stopColor="#3B82F6" />
              <stop offset="100%" stopColor="#2563EB" />
            </linearGradient>
            <linearGradient id="feyHoodDark" x1="50" y1="95" x2="130" y2="162" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#3275E8" />
              <stop offset="100%" stopColor="#1D4ED8" />
            </linearGradient>
            <linearGradient id="feyCream" x1="65" y1="45" x2="115" y2="108" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFF7EE" />
              <stop offset="100%" stopColor="#FCE4CC" />
            </linearGradient>
          </defs>

          {/* Celebratory sparkles */}
          {mood === 'celebrating' && (
            <g className="fey-sparkles">
              <path d="M24 38 L27 31 L30 38 L37 41 L30 44 L27 51 L24 44 L17 41 Z" fill="#FDE047" />
              <path d="M150 28 L152.5 22 L155 28 L161 30.5 L155 33 L152.5 39 L150 33 L144 30.5 Z" fill="#7DD3FC" />
              <circle cx="158" cy="64" r="3.5" fill="#F472B6" />
            </g>
          )}

          {/* Sleepy Zs */}
          {mood === 'sleepy' && (
            <text
              x="132"
              y="40"
              fill="#BAE6FD"
              fontSize="16"
              fontWeight="800"
              fontFamily="Plus Jakarta Sans, sans-serif"
              className="fey-zzz"
            >
              zZ
            </text>
          )}

          {/* Curly Monkey Tail (wagging from behind) */}
          <g className="fey-tail" style={{ transformOrigin: '122px 136px' }}>
            <path
              d="M122 136 C144 136 158 122 155 105 C153 93 141 90 137 98 C134 104 140 110 145 107"
              stroke="#1E3A8A"
              strokeWidth="12"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M122 136 C144 136 158 122 155 105 C153 93 141 90 137 98 C134 104 140 110 145 107"
              stroke="#4D96FF"
              strokeWidth="7.5"
              strokeLinecap="round"
              fill="none"
            />
          </g>

          {/* Feet peeking below hoodie */}
          <g>
            <ellipse cx="72" cy="158" rx="13" ry="8.5" fill="url(#feyCream)" stroke="#1E3A8A" strokeWidth="3.2" />
            <ellipse cx="108" cy="158" rx="13" ry="8.5" fill="url(#feyCream)" stroke="#1E3A8A" strokeWidth="3.2" />
          </g>

          {/* Hoodie Body / Torso */}
          <path
            d="M57 107 C53 125 54 146 61 153 C72 159 108 159 119 153 C126 146 127 125 123 107 Z"
            fill="url(#feyHoodDark)"
            stroke="#1E3A8A"
            strokeWidth="3.4"
            strokeLinejoin="round"
          />
          {/* Hoodie front kangaroo pocket */}
          <path
            d="M71 131 Q90 128 109 131 L113 147 Q90 152 67 147 Z"
            fill="#2B67D9"
            stroke="#1E3A8A"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          {/* Hoodie neck collar */}
          <path
            d="M65 106 Q90 118 115 106"
            stroke="#1E3A8A"
            strokeWidth="3.2"
            strokeLinecap="round"
            fill="none"
          />

          {/* Swaying Cream Drawstrings */}
          <g className="fey-strings" style={{ transformOrigin: '90px 108px' }}>
            <path d="M81 111 Q78 122 80 132" stroke="#FFF1E2" strokeWidth="3.2" strokeLinecap="round" />
            <circle cx="80" cy="134" r="3.4" fill="#FFF1E2" stroke="#1E3A8A" strokeWidth="1.8" />
            <path d="M99 111 Q102 122 100 132" stroke="#FFF1E2" strokeWidth="3.2" strokeLinecap="round" />
            <circle cx="100" cy="134" r="3.4" fill="#FFF1E2" stroke="#1E3A8A" strokeWidth="1.8" />
          </g>

          {/* Left Arm (viewer's left) */}
          <g className={leftArmClass} style={{ transformOrigin: '60px 115px' }}>
            <path
              d="M59 114 C44 120 40 134 50 140 C57 144 66 138 68 130"
              fill="url(#feyHoodGrad)"
              stroke="#1E3A8A"
              strokeWidth="3.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Cream Paw */}
            <circle cx="52" cy="137" r="7.5" fill="url(#feyCream)" stroke="#1E3A8A" strokeWidth="2.8" />
          </g>

          {/* Right Arm (viewer's right — raised & waving!) */}
          <g className={rightArmClass} style={{ transformOrigin: '120px 113px' }}>
            <path
              d="M120 113 C136 105 147 91 143 79 C140 72 131 73 128 82 C125 89 122 95 117 101"
              fill="url(#feyHoodGrad)"
              stroke="#1E3A8A"
              strokeWidth="3.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Raised Cream Fist/Paw */}
            <circle cx="141" cy="76" r="8.2" fill="url(#feyCream)" stroke="#1E3A8A" strokeWidth="2.8" />
            <path d="M137 76 Q141 79 145 76" stroke="#D4A373" strokeWidth="1.6" strokeLinecap="round" />
          </g>

          {/* Monkey Ears */}
          <g className={mood === 'listening' ? 'fey-ears-perk' : ''}>
            <circle cx="43" cy="68" r="14.5" fill="url(#feyHoodGrad)" stroke="#1E3A8A" strokeWidth="3.4" />
            <circle cx="44" cy="69" r="8.2" fill="url(#feyCream)" />
            <circle cx="137" cy="68" r="14.5" fill="url(#feyHoodGrad)" stroke="#1E3A8A" strokeWidth="3.4" />
            <circle cx="136" cy="69" r="8.2" fill="url(#feyCream)" />
          </g>

          {/* Head / Blue Hood */}
          <ellipse
            cx="90"
            cy="68"
            rx="47"
            ry="44"
            fill="url(#feyHoodGrad)"
            stroke="#1E3A8A"
            strokeWidth="3.6"
          />
          {/* Glossy Hood Top Highlight */}
          <path
            d="M64 35 Q90 25 116 35"
            stroke="#93C5FD"
            strokeWidth="4.2"
            strokeLinecap="round"
            opacity="0.6"
          />
          {/* Cute top hair tuft peeking over forehead */}
          <path
            d="M84 36 C86 27 95 27 97 35 C101 31 106 34 103 40"
            fill="#4D96FF"
            stroke="#1E3A8A"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Heart-shaped Cream Monkey Face */}
          <path
            d="M90 50 C79 39 54 44 53 67 C52 92 69 106 90 106 C111 106 128 92 127 67 C126 44 101 39 90 50 Z"
            fill="url(#feyCream)"
            stroke="#1E3A8A"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />

          {/* Soft Pink Cheeks + // Blush Marks */}
          <ellipse cx="62" cy="82" rx="8.5" ry="5" fill="#FFA6B8" opacity="0.65" />
          <path d="M58 83 L60.5 79.5 M63 83.5 L65.5 80" stroke="#F472B6" strokeWidth="1.5" strokeLinecap="round" opacity="0.8" />
          <ellipse cx="118" cy="82" rx="8.5" ry="5" fill="#FFA6B8" opacity="0.65" />
          <path d="M114.5 83 L117 79.5 M119.5 83.5 L122 80" stroke="#F472B6" strokeWidth="1.5" strokeLinecap="round" opacity="0.8" />

          {/* Eyes Group (periodic blink + live pointer-tracking pupils) */}
          <g className={winking ? '' : 'fey-blink'} style={{ transformOrigin: '90px 71px' }}>
            {/* Left Eye base */}
            {mood === 'sleepy' ? (
              <path
                d="M65 72 Q73 77 81 72"
                stroke="#0D1B3E"
                strokeWidth="3.4"
                strokeLinecap="round"
                fill="none"
              />
            ) : (
              <ellipse cx="73" cy="71" rx="8.8" ry="10.2" fill="#0D1B3E" />
            )}

            {/* Right Eye base (winks on click/tap!) */}
            {winking ? (
              <path
                d="M99 71 Q107 64 115 71"
                stroke="#0D1B3E"
                strokeWidth="3.6"
                strokeLinecap="round"
                fill="none"
              />
            ) : mood === 'sleepy' ? (
              <path
                d="M99 72 Q107 77 115 72"
                stroke="#0D1B3E"
                strokeWidth="3.4"
                strokeLinecap="round"
                fill="none"
              />
            ) : (
              <ellipse cx="107" cy="71" rx="8.8" ry="10.2" fill="#0D1B3E" />
            )}

            {/* Live pointer-tracking specular highlights rendered on top of both eyes */}
            {mood !== 'sleepy' && (
              <g ref={pupilsRef}>
                <circle cx="70.2" cy="67.5" r="3.4" fill="#FFFFFF" />
                <circle cx="76.2" cy="74.8" r="1.6" fill="#FFFFFF" opacity="0.9" />
                {!winking && (
                  <>
                    <circle cx="104.2" cy="67.5" r="3.4" fill="#FFFFFF" />
                    <circle cx="110.2" cy="74.8" r="1.6" fill="#FFFFFF" opacity="0.9" />
                  </>
                )}
              </g>
            )}
          </g>

          {/* Cute tiny nose */}
          <ellipse cx="90" cy="78.5" rx="2.4" ry="1.5" fill="#C68B66" opacity="0.7" />

          {/* Mouth (changes by mood, animates when speaking!) */}
          {mood === 'speaking' ? (
            <g className="fey-mouth-talk" style={{ transformOrigin: '90px 88px' }}>
              <path
                d="M80 85 Q90 83 100 85 C100 96 95 99 90 99 C85 99 80 96 80 85 Z"
                fill="#7F1D1D"
                stroke="#0D1B3E"
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
              <ellipse cx="90" cy="95.5" rx="5.5" ry="3.2" fill="#F472B6" />
            </g>
          ) : mood === 'thinking' ? (
            <path
              d="M84 89 Q90 86 96 89"
              stroke="#0D1B3E"
              strokeWidth="2.8"
              strokeLinecap="round"
              fill="none"
            />
          ) : mood === 'sleepy' ? (
            <circle cx="90" cy="89" r="3.2" fill="#7F1D1D" stroke="#0D1B3E" strokeWidth="2" />
          ) : (
            <g>
              <path
                d="M80 85 Q90 84 100 85 C99 95 94.5 98 90 98 C85.5 98 81 95 80 85 Z"
                fill="#991B1B"
                stroke="#0D1B3E"
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
              <ellipse cx="90" cy="94.5" rx="5.5" ry="3" fill="#F472B6" />
            </g>
          )}
        </svg>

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
