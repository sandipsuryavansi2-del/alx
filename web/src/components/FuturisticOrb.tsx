import React, { useId } from 'react';
import { useAruuCore } from '../context/AruuContext';

export interface OrbMeta {
  id: number;
  name: string;
  palette: string;
  animStyle: string;
  c1: string;
  c2: string;
  c3: string;
  rgb?: boolean;
  holo?: boolean;
}

export const ORB_CATALOG: OrbMeta[] = [
  { id: 1, name: 'Neon Nova', palette: 'Pink / Red', animStyle: '3D Dual Gyro + HUD', c1: '#ec4899', c2: '#ef4444', c3: '#3b82f6' },
  { id: 2, name: 'Crimson Reactor', palette: 'Red / Amber', animStyle: 'Turbine Shockwave', c1: '#ef4444', c2: '#f97316', c3: '#ec4899' },
  { id: 3, name: 'Cyber Prism', palette: 'Purple / Blue', animStyle: 'Holo Hex Lattice', c1: '#8b5cf6', c2: '#3b82f6', c3: '#06b6d4' },
  { id: 4, name: 'Quantum Halo', palette: 'Blue / Cyan', animStyle: 'Tri-Axis Electron', c1: '#3b82f6', c2: '#06b6d4', c3: '#8b5cf6' },
  { id: 5, name: 'Solar Crown', palette: 'Golden / Fire', animStyle: '12-Ray Corona Flare', c1: '#f59e0b', c2: '#eab308', c3: '#ef4444' },
  { id: 6, name: 'Rainbow Helix', palette: 'Rainbow RGB', animStyle: '3D RGB Spectrum Loop', c1: '#ec4899', c2: '#3b82f6', c3: '#10b981', rgb: true },
  { id: 7, name: 'RGB Singularity', palette: 'Full Spectrum', animStyle: 'Accretion Vortex', c1: '#ef4444', c2: '#8b5cf6', c3: '#06b6d4', rgb: true },
  { id: 8, name: 'Plasma Vortex', palette: 'Magenta / Violet', animStyle: 'Conical Radar Sweep', c1: '#d946ef', c2: '#ec4899', c3: '#6366f1' },
  { id: 9, name: 'Aurora Pulse', palette: 'Teal / Blue', animStyle: 'Harmonic Lissajous', c1: '#14b8a6', c2: '#3b82f6', c3: '#ec4899' },
  { id: 10, name: 'Holo Sentinel', palette: 'Rose / Ice', animStyle: 'Octagon Shield Core', c1: '#f43f5e', c2: '#60a5fa', c3: '#a855f7' },
  { id: 11, name: 'Holo Prism', palette: 'Iridescent Cyan / Magenta', animStyle: 'Prismatic Facet Ring', c1: '#22d3ee', c2: '#e879f9', c3: '#a3e635', holo: true },
  { id: 12, name: 'Nebula Glass', palette: 'Violet / Teal', animStyle: 'Glass Nebula Bloom', c1: '#8b5cf6', c2: '#14b8a6', c3: '#f472b6', holo: true },
  { id: 13, name: 'Chrome Iris', palette: 'Silver / Rainbow', animStyle: 'Chrome Iris Aperture', c1: '#e2e8f0', c2: '#38bdf8', c3: '#f472b6', holo: true },
  { id: 14, name: 'Aurora Shard', palette: 'Aurora Green / Violet', animStyle: 'Crystal Shard Halo', c1: '#34d399', c2: '#818cf8', c3: '#f0abfc', holo: true },
];

interface FuturisticOrbProps {
  orbId?: number;
  size?: number;
  interactive?: boolean;
  onClick?: () => void;
}

const HUD_TICKS = Array.from({ length: 24 }, (_, i) => i * 15);
const SOLAR_RAYS = Array.from({ length: 12 }, (_, i) => i * 30);

export const FuturisticOrb: React.FC<FuturisticOrbProps> = ({
  orbId,
  size,
  interactive = false,
  onClick,
}) => {
  const { orb, orbThinking, orbSpeaking, orbListening } = useAruuCore();
  const rawUid = useId().replace(/:/g, '');
  const id = orbId ?? orb.selectedOrbId;
  const px = size ?? orb.size;
  const meta = ORB_CATALOG.find((o) => o.id === id) || ORB_CATALOG[0];

  // Small selector/preview orbs stay static (no continuous SVG animations or blur layers)
  // so screens with 10-orb pickers stay smooth on low-end phones.
  const isMini = px <= 44;
  const isReactive = !isMini && orb.voiceReactive && (orbThinking || orbSpeaking || orbListening);
  const speedSec = Math.max(1.4, 8.5 / Math.max(0.3, orb.speed)) * (isReactive ? 0.45 : 1);
  const pulseSec = isReactive ? 0.8 : 2.4;
  const gradId = `orb-core-${id}-${rawUid}`;
  const rimGradId = `orb-rim-${id}-${rawUid}`;
  const sweepGradId = `orb-sweep-${id}-${rawUid}`;

  const isButton = Boolean(interactive || onClick);
  const sharedClassName = `relative inline-flex items-center justify-center rounded-full ${
    isMini ? 'aruu-orb-mini' : ''
  } ${
    isButton
      ? 'cursor-pointer hover:scale-105 active:scale-95 transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-500'
      : ''
  } ${meta.rgb && !isMini ? 'animate-aruu-rgb' : ''}`;

  const sharedStyle: React.CSSProperties = {
    width: px,
    height: px,
    ['--orb-speed' as string]: `${speedSec}s`,
    ['--orb-pulse-speed' as string]: `${pulseSec}s`,
  };

  const rotateClass = orb.rotationEnabled && !isMini ? 'animate-aruu-spin origin-center' : '';
  const reverseClass = orb.rotationEnabled && !isMini ? 'animate-aruu-spin-reverse origin-center' : '';
  const gyroXClass = orb.rotationEnabled && !isMini ? 'animate-aruu-gyro-x origin-center' : '';
  const gyroYClass = orb.rotationEnabled && !isMini ? 'animate-aruu-gyro-y origin-center' : '';

  const innerContent = (
    <>
      {orb.glowEnabled && !isMini && (
        <span
          className={`absolute -inset-1.5 rounded-full blur-xl opacity-65 pointer-events-none ${
            isReactive ? 'animate-aruu-pulse' : 'animate-aruu-holo'
          }`}
          style={{
            background: `radial-gradient(circle, ${meta.c1}aa 0%, ${meta.c2}66 45%, ${meta.c3}33 68%, transparent 78%)`,
          }}
        />
      )}

      <svg
        viewBox="0 0 120 120"
        className="relative w-full h-full overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={gradId} cx="35%" cy="30%" r="72%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.98" />
            <stop offset="28%" stopColor={meta.c1} />
            <stop offset="68%" stopColor={meta.c2} />
            <stop offset="100%" stopColor={meta.c3} />
          </radialGradient>
          <linearGradient id={rimGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={meta.c1} />
            <stop offset="50%" stopColor={meta.c3} />
            <stop offset="100%" stopColor={meta.c2} />
          </linearGradient>
          <linearGradient id={sweepGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={meta.c1} stopOpacity="0.55" />
            <stop offset="100%" stopColor={meta.c3} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Expanding Holographic Shockwave Ripple */}
        {!isMini && (orb.glowEnabled || isReactive) && (
          <circle
            cx="60"
            cy="60"
            r="46"
            fill="none"
            stroke={`url(#${rimGradId})`}
            strokeWidth={isReactive ? '1.8' : '1.1'}
            className="animate-aruu-shockwave origin-center"
          />
        )}

        {/* Outer Precision HUD Reticle & Telemetry Brackets */}
        <g className={rotateClass}>
          {px >= 40 &&
            HUD_TICKS.map((deg, idx) => (
              <line
                key={deg}
                x1="60"
                y1={idx % 3 === 0 ? '2.5' : '4.5'}
                x2="60"
                y2="7.2"
                stroke={idx % 2 === 0 ? meta.c1 : meta.c3}
                strokeWidth={idx % 3 === 0 ? '1.6' : '0.9'}
                strokeOpacity={idx % 3 === 0 ? '0.9' : '0.45'}
                transform={`rotate(${deg} 60 60)`}
              />
            ))}
          <circle
            cx="60"
            cy="60"
            r="53"
            fill="none"
            stroke={`url(#${rimGradId})`}
            strokeWidth={id === 2 || id === 8 ? '2.4' : '1.6'}
            strokeDasharray={
              id === 3 || id === 7
                ? '12 6 3 6'
                : id === 4
                  ? '28 8 4 8'
                  : id === 5
                    ? '6 5'
                    : '42 10 8 10'
            }
            strokeOpacity="0.92"
          />
          <circle cx="60" cy="7" r="3.2" fill="#ffffff" stroke={meta.c3} strokeWidth="1.5" />
          {(id === 4 || id === 6 || id === 9 || id === 10) && (
            <circle cx="60" cy="113" r="2.8" fill={meta.c1} />
          )}
        </g>

        {/* 3D Gyroscopic Perspective Rings (True Futuristic Depth) */}
        {(id === 1 || id === 4 || id === 6 || id === 9) && (
          <>
            <g className={gyroXClass} style={{ transformOrigin: '60px 60px' }}>
              <circle
                cx="60"
                cy="60"
                r="47"
                fill="none"
                stroke={meta.c3}
                strokeWidth="2.1"
                strokeDasharray="34 14 8 14"
                strokeOpacity="0.88"
              />
              <circle cx="107" cy="60" r="3" fill="#ffffff" />
            </g>
            <g className={gyroYClass} style={{ transformOrigin: '60px 60px' }}>
              <circle
                cx="60"
                cy="60"
                r="44"
                fill="none"
                stroke={meta.c1}
                strokeWidth="1.8"
                strokeDasharray="24 12"
                strokeOpacity="0.82"
              />
              <circle cx="60" cy="16" r="2.6" fill={meta.c2} />
            </g>
          </>
        )}

        {/* Orb-Specific Secondary Counter-Rotating Geometry */}
        <g className={reverseClass}>
          {id === 2 && (
            /* Crimson Reactor Turbine Blades */
            <>
              {[0, 60, 120, 180, 240, 300].map((deg) => (
                <path
                  key={deg}
                  d="M60 15 Q70 28 60 35"
                  fill="none"
                  stroke={meta.c2}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeOpacity="0.85"
                  transform={`rotate(${deg} 60 60)`}
                />
              ))}
              <circle cx="60" cy="60" r="42" fill="none" stroke={meta.c1} strokeWidth="1.4" strokeDasharray="4 6" />
            </>
          )}

          {(id === 3 || id === 7) && (
            /* Cyber Prism & Singularity Hex Shield */
            <>
              <polygon
                points="60,13 101,36.5 101,83.5 60,107 19,83.5 19,36.5"
                fill="none"
                stroke={meta.c3}
                strokeWidth="1.8"
                strokeOpacity="0.85"
              />
              <polygon
                points="60,20 94,40 94,80 60,100 26,80 26,40"
                fill="none"
                stroke={meta.c1}
                strokeWidth="1.1"
                strokeDasharray="6 4"
                strokeOpacity="0.7"
              />
            </>
          )}

          {id === 5 && (
            /* Solar Crown 12-Ray Corona */
            <>
              {SOLAR_RAYS.map((deg) => (
                <polygon
                  key={deg}
                  points="57.5,18 60,9 62.5,18"
                  fill={meta.c2}
                  fillOpacity="0.9"
                  transform={`rotate(${deg} 60 60)`}
                />
              ))}
              <circle cx="60" cy="60" r="41" fill="none" stroke={meta.c3} strokeWidth="1.5" strokeDasharray="10 6" />
            </>
          )}

          {id === 8 && (
            /* Plasma Vortex Radar Sweep + Spiral Arcs */
            <>
              <path
                d="M60 60 L60 13 A47 47 0 0 1 104 42 Z"
                fill={`url(#${sweepGradId})`}
              />
              <path
                d="M22 60 A38 38 0 0 1 92 38"
                fill="none"
                stroke={meta.c3}
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d="M98 60 A38 38 0 0 1 28 82"
                fill="none"
                stroke={meta.c1}
                strokeWidth="2"
                strokeLinecap="round"
              />
            </>
          )}

          {id === 10 && (
            /* Holo Sentinel Octagonal Tactical Shield */
            <>
              <polygon
                points="60,14 92,28 106,60 92,92 60,106 28,92 14,60 28,28"
                fill="none"
                stroke={meta.c2}
                strokeWidth="1.7"
                strokeOpacity="0.88"
              />
              <circle cx="92" cy="28" r="2.5" fill="#ffffff" />
              <circle cx="28" cy="92" r="2.5" fill="#ffffff" />
            </>
          )}

          {(id === 6 || id === 9) && (
            <ellipse
              cx="60"
              cy="60"
              rx="46"
              ry="20"
              fill="none"
              stroke={meta.c1}
              strokeWidth="1.6"
              strokeDasharray="16 8"
              strokeOpacity="0.82"
            />
          )}

          {meta.holo && (
            /* Holographic Prismatic Facet Halo (new holo orbs) */
            <>
              <circle
                cx="60"
                cy="60"
                r="49"
                fill="none"
                stroke={meta.c1}
                strokeWidth="2.4"
                strokeDasharray="3 7"
                strokeOpacity="0.9"
              />
              <circle
                cx="60"
                cy="60"
                r="43"
                fill="none"
                stroke={meta.c3}
                strokeWidth="1.2"
                strokeDasharray="18 4 2 4"
                strokeOpacity="0.75"
              />
              <polygon
                points="60,16 98,38 98,82 60,104 22,82 22,38"
                fill="none"
                stroke={meta.c2}
                strokeWidth="1.1"
                strokeOpacity="0.6"
              />
              {[0, 45, 90, 135].map((deg) => (
                <ellipse
                  key={deg}
                  cx="60"
                  cy="60"
                  rx="46"
                  ry="16"
                  fill="none"
                  stroke={deg % 90 === 0 ? meta.c1 : meta.c3}
                  strokeWidth="0.9"
                  strokeOpacity="0.5"
                  transform={`rotate(${deg} 60 60)`}
                />
              ))}
            </>
          )}
        </g>

        {/* Core Sphere with Glass Specular Reflection & Inner Holo Emblem */}
        <g className={!isMini && (orb.voiceReactive || isReactive) ? 'animate-aruu-pulse origin-center' : ''}>
          {/* Inner Aura Ring */}
          <circle
            cx="60"
            cy="60"
            r="32"
            fill="none"
            stroke={`url(#${rimGradId})`}
            strokeWidth="1.5"
            strokeOpacity="0.7"
          />

          {/* Core Plasma Sphere */}
          <circle cx="60" cy="60" r="28" fill={`url(#${gradId})`} />

          {/* Dark Singularity Iris for Orb 7 */}
          {id === 7 && (
            <circle
              cx="60"
              cy="60"
              r="14"
              fill="#070711"
              stroke="#ffffff"
              strokeOpacity="0.85"
              strokeWidth="1.8"
            />
          )}

          {/* Inner Geometric Holo Symbol */}
          {id === 3 || id === 7 ? (
            <polygon
              points="60,37 80,60 60,83 40,60"
              fill="none"
              stroke="#ffffff"
              strokeOpacity="0.88"
              strokeWidth="1.8"
            />
          ) : id === 5 || id === 10 ? (
            <polygon
              points="60,35 81,71 39,71"
              fill="none"
              stroke="#ffffff"
              strokeOpacity="0.84"
              strokeWidth="1.8"
            />
          ) : (
            <circle
              cx="60"
              cy="60"
              r="16"
              fill="none"
              stroke="#ffffff"
              strokeOpacity="0.65"
              strokeWidth="1.5"
              strokeDasharray={id === 4 || id === 8 ? '5 4' : undefined}
            />
          )}

          {/* Glass Sphere Crescent Highlight */}
          <path
            d="M42 46 A22 22 0 0 1 69 37"
            fill="none"
            stroke="#ffffff"
            strokeOpacity="0.75"
            strokeWidth="2.4"
            strokeLinecap="round"
          />

          {/* Live Voice / Thinking Equalizer Spectrum */}
          {isReactive ? (
            <g fill="#ffffff" fillOpacity="0.96">
              <rect x="44" y="53" width="3.5" height="14" rx="1.75" />
              <rect x="51" y="45" width="3.5" height="30" rx="1.75" />
              <rect x="58.25" y="41" width="3.5" height="38" rx="1.75" />
              <rect x="65.5" y="47" width="3.5" height="26" rx="1.75" />
              <rect x="72.5" y="54" width="3.5" height="12" rx="1.75" />
            </g>
          ) : (
            <circle cx="60" cy="60" r="4.2" fill="#ffffff" fillOpacity="0.92" />
          )}
        </g>
      </svg>
    </>
  );

  if (isButton) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={`${meta.name} orb (${meta.animStyle})`}
        className={sharedClassName}
        style={sharedStyle}
      >
        {innerContent}
      </button>
    );
  }

  return (
    <span className={sharedClassName} style={sharedStyle} aria-hidden="true">
      {innerContent}
    </span>
  );
};
