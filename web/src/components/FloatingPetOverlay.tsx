import React, { useId, useRef, useState } from 'react';
import { MessageSquare, Sparkles, X } from 'lucide-react';
import { useAruuCore } from '../context/AruuContext';
import type { AmbientEffectType, PetMood } from '../types/aruu';

export const AMBIENT_EFFECT_CATALOG: Array<{
  id: AmbientEffectType;
  label: string;
  desc: string;
}> = [
  { id: 'snow', label: 'Smooth Snow', desc: 'Soft 3D sway crystals' },
  { id: 'snow-storm', label: 'Snow Storm', desc: 'Fast dense blizzard flakes' },
  { id: 'sakura', label: 'Sakura Petals', desc: 'Floating pink blossoms' },
  { id: 'autumn', label: 'Autumn Leaves', desc: 'Warm falling maple leaves' },
  { id: 'hearts', label: 'Heart Rain', desc: 'Floating rose hearts' },
  { id: 'neon-rain', label: 'Neon Rain', desc: 'Cyberpunk light streaks' },
  { id: 'starlight', label: 'Starlight', desc: 'Twinkling cosmic stars' },
  { id: 'fireflies', label: 'Fireflies', desc: 'Glowing neon fireflies' },
  { id: 'bubbles', label: 'Holo Bubbles', desc: 'Iridescent rising orbs' },
];

export interface PetMeta {
  id: number;
  name: string;
  style: string;
  primary: string;
  accent: string;
  belly: string;
  rgb?: boolean;
}

export const PET_CATALOG: PetMeta[] = [
  { id: 1, name: 'Cyber Fox', style: 'Neon Pink', primary: '#ec4899', accent: '#3b82f6', belly: '#fdf2f8' },
  { id: 2, name: 'Holo Owl', style: 'Electric Blue', primary: '#3b82f6', accent: '#8b5cf6', belly: '#eff6ff' },
  { id: 3, name: 'Crimson Dragon', style: 'Red Flame', primary: '#ef4444', accent: '#f59e0b', belly: '#fef3c7' },
  { id: 4, name: 'Astro Cat', style: 'Violet Glow', primary: '#8b5cf6', accent: '#ec4899', belly: '#f5f3ff' },
  { id: 5, name: 'Prism Butterfly', style: 'RGB Shift', primary: '#06b6d4', accent: '#ec4899', belly: '#ecfeff', rgb: true },
  { id: 6, name: 'Starlight Bunny', style: 'Rose Gold', primary: '#f43f5e', accent: '#fbbf24', belly: '#fff1f2' },
  { id: 7, name: 'Plasma Phoenix', style: 'Solar Flare', primary: '#f97316', accent: '#ef4444', belly: '#fff7ed' },
  { id: 8, name: 'Crystal Penguin', style: 'Ice Cyan', primary: '#0ea5e9', accent: '#a855f7', belly: '#f0f9ff' },
  { id: 9, name: 'Mech Panda', style: 'Emerald Neon', primary: '#10b981', accent: '#3b82f6', belly: '#f8fafc' },
  { id: 10, name: 'Comet Spirit', style: 'Rainbow', primary: '#ec4899', accent: '#10b981', belly: '#ffffff', rgb: true },
];

interface PetSvgProps {
  petId: number;
  size?: number;
  mood?: PetMood;
}

export const PetSvg: React.FC<PetSvgProps> = ({
  petId,
  size = 56,
  mood = 'idle',
}) => {
  const meta = PET_CATALOG.find((p) => p.id === petId) || PET_CATALOG[0];
  const uid = useId().replace(/:/g, '');
  const gradId = `pet-body-${petId}-${uid}`;
  const shineId = `pet-shine-${petId}-${uid}`;
  const wingGradId = `pet-wing-${petId}-${uid}`;
  const eyeGradId = `pet-eye-${petId}-${uid}`;
  const shadowId = `pet-shadow-${petId}-${uid}`;

  const motionClass =
    mood === 'playful'
      ? 'animate-aruu-pet-play'
      : mood === 'happy'
        ? 'animate-aruu-pet-happy'
        : 'animate-aruu-pet-breathe';

  const isHappyEyes = mood === 'happy' || mood === 'playful';

  const renderEyes = (lx = 24.5, rx = 39.5, y = 31.5, irisColor = meta.accent) => {
    if (isHappyEyes) {
      return (
        <g stroke="#0f172a" strokeWidth="2.4" strokeLinecap="round" fill="none">
          <path d={`M${lx - 4} ${y + 1.2} Q${lx} ${y - 4.2} ${lx + 4} ${y + 1.2}`} stroke="#ffffff" strokeWidth="3.6" />
          <path d={`M${rx - 4} ${y + 1.2} Q${rx} ${y - 4.2} ${rx + 4} ${y + 1.2}`} stroke="#ffffff" strokeWidth="3.6" />
          <path d={`M${lx - 3.6} ${y + 1.2} Q${lx} ${y - 3.8} ${lx + 3.6} ${y + 1.2}`} />
          <path d={`M${rx - 3.6} ${y + 1.2} Q${rx} ${y - 3.8} ${rx + 3.6} ${y + 1.2}`} />
        </g>
      );
    }
    return (
      <g className="animate-aruu-pet-blink">
        {/* Outer Glossy Eye Rim */}
        <circle cx={lx} cy={y} r="4.4" fill="#090915" />
        <circle cx={rx} cy={y} r="4.4" fill="#090915" />
        {/* Colored Lower Iris Crescent */}
        <circle cx={lx} cy={y + 0.5} r="3.1" fill={irisColor} fillOpacity="0.92" />
        <circle cx={rx} cy={y + 0.5} r="3.1" fill={irisColor} fillOpacity="0.92" />
        {/* Deep Pupil */}
        <circle cx={lx} cy={y - 0.1} r="2.1" fill="#090915" />
        <circle cx={rx} cy={y - 0.1} r="2.1" fill="#090915" />
        {/* Crisp Double Catchlights */}
        <circle cx={lx - 1.35} cy={y - 1.45} r="1.45" fill="#ffffff" />
        <circle cx={rx - 1.35} cy={y - 1.45} r="1.45" fill="#ffffff" />
        <circle cx={lx + 1.35} cy={y + 1.45} r="0.65" fill="#ffffff" fillOpacity="0.88" />
        <circle cx={rx + 1.35} cy={y + 1.45} r="0.65" fill="#ffffff" fillOpacity="0.88" />
      </g>
    );
  };

  const renderMouth = (cx = 32, y = 37.5, strokeColor = '#ffffff') => {
    if (mood === 'happy' || mood === 'playful') {
      return (
        <g>
          <path
            d={`M${cx - 4.2} ${y - 0.6} Q${cx} ${y + 5.2} ${cx + 4.2} ${y - 0.6} Z`}
            fill="#fb7185"
            stroke={strokeColor}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <ellipse cx={cx} cy={y + 1.8} rx="1.9" ry="1.1" fill="#fda4af" />
        </g>
      );
    }
    return (
      <path
        d={`M${cx - 3.3} ${y} Q${cx - 1.4} ${y + 2.3} ${cx} ${y + 0.3} Q${cx + 1.4} ${y + 2.3} ${cx + 3.3} ${y}`}
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    );
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={`${meta.rgb ? 'animate-aruu-rgb' : ''} overflow-visible`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="15%" y1="5%" x2="88%" y2="95%">
          <stop offset="0%" stopColor={meta.primary} />
          <stop offset="55%" stopColor={meta.primary} />
          <stop offset="100%" stopColor={meta.accent} />
        </linearGradient>
        <radialGradient id={shineId} cx="32%" cy="24%" r="65%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.48" />
          <stop offset="45%" stopColor="#ffffff" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.22" />
        </radialGradient>
        <linearGradient id={wingGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={meta.accent} stopOpacity="0.96" />
          <stop offset="100%" stopColor={meta.primary} stopOpacity="0.86" />
        </linearGradient>
        <radialGradient id={eyeGradId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={meta.accent} />
          <stop offset="100%" stopColor={meta.primary} />
        </radialGradient>
        <radialGradient id={shadowId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#020617" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#020617" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Ground Floating Shadow */}
      <ellipse
        cx="32"
        cy="58.5"
        rx="16"
        ry="4.2"
        fill={`url(#${shadowId})`}
        className="animate-aruu-shadow-breathe"
      />

      {/* Ambient Orbiting Sparkles */}
      <g
        className="animate-aruu-spin"
        style={{ transformOrigin: '32px 32px', ['--orb-speed' as string]: '10s' }}
      >
        <path
          d="M32 1.5 L33 4 L35.5 5 L33 6 L32 8.5 L31 6 L28.5 5 L31 4 Z"
          fill={meta.accent}
          fillOpacity="0.92"
        />
        <circle cx="59.5" cy="31" r="1.7" fill={meta.primary} fillOpacity="0.88" />
      </g>

      <g className={motionClass}>
        {/* 1. CYBER FOX */}
        {petId === 1 && (
          <g>
            {/* Fluffy Multi-Tone Animated Tail */}
            <g className="animate-aruu-pet-tail" style={{ transformOrigin: '43px 46px' }}>
              <path
                d="M42 48 Q61 45 58 27 Q53 23 47 32 Q44 39 40 44 Z"
                fill={`url(#${gradId})`}
                stroke="#ffffff"
                strokeOpacity="0.22"
                strokeWidth="0.9"
              />
              <path d="M54 27 Q58.5 25.5 57.5 34 Q53.5 34 52 31 Z" fill="#ffffff" />
            </g>
            {/* Ears + Cyber Ear Cuffs */}
            <path d="M15 27 L13 7 Q13.5 5.5 15.5 7 L28 19 Z" fill={`url(#${gradId})`} />
            <path d="M49 27 L51 7 Q50.5 5.5 48.5 7 L36 19 Z" fill={`url(#${gradId})`} />
            <path d="M17 23 L16 11.5 L25 18.5 Z" fill="#fbcfe8" />
            <path d="M47 23 L48 11.5 L39 18.5 Z" fill="#fbcfe8" />
            <rect x="12.2" y="16.5" width="4.2" height="2" rx="1" fill="#38bdf8" transform="rotate(-14 14 17)" />
            {/* Chibi Body + 3D Specular Shading */}
            <ellipse cx="32" cy="37" rx="18.5" ry="17" fill={`url(#${gradId})`} />
            <ellipse cx="32" cy="37" rx="18.5" ry="17" fill={`url(#${shineId})`} />
            {/* Cheek Tufts & Cream Muzzle */}
            <path
              d="M15.5 37.5 Q24 33.5 32 40.5 Q40 33.5 48.5 37.5 Q47 52.5 32 53.5 Q17 52.5 15.5 37.5 Z"
              fill={meta.belly}
            />
            {/* Forehead Crest Mark */}
            <path d="M29.5 23 L32 27 L34.5 23 Z" fill="#ffffff" fillOpacity="0.45" />
            {/* Rosy Cheeks */}
            <ellipse cx="21" cy="36.5" rx="3" ry="1.6" fill="#fb7185" fillOpacity="0.55" />
            <ellipse cx="43" cy="36.5" rx="3" ry="1.6" fill="#fb7185" fillOpacity="0.55" />
            {renderEyes(24, 40, 30.5, '#38bdf8')}
            {/* Cute Nose & Smile */}
            <ellipse cx="32" cy="35" rx="2.3" ry="1.5" fill="#0f172a" />
            <circle cx="31.3" cy="34.5" r="0.6" fill="#ffffff" fillOpacity="0.8" />
            {renderMouth(32, 38.2, '#1e293b')}
            {/* Collar + Core Gem + Paws */}
            <path d="M22 46.5 Q32 49.5 42 46.5" fill="none" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="32" cy="48.5" r="3" fill="#38bdf8" stroke="#ffffff" strokeWidth="1.2" />
            <ellipse cx="23" cy="52" rx="4" ry="2.6" fill={meta.belly} stroke={meta.primary} strokeWidth="0.9" />
            <ellipse cx="41" cy="52" rx="4" ry="2.6" fill={meta.belly} stroke={meta.primary} strokeWidth="0.9" />
          </g>
        )}

        {/* 2. HOLO OWL */}
        {petId === 2 && (
          <g>
            {/* Feathered Flapping Wings */}
            <g className="animate-aruu-pet-wing" style={{ transformOrigin: '32px 37px' }}>
              <path d="M16 29 Q5 33 7 45 Q12 48 18 42 Z" fill={`url(#${wingGradId})`} />
              <path d="M48 29 Q59 33 57 45 Q52 48 46 42 Z" fill={`url(#${wingGradId})`} />
            </g>
            {/* Brow Feather Tufts */}
            <path d="M18 19 L11 8 Q17 10 25 15 Z" fill={meta.accent} />
            <path d="M46 19 L53 8 Q47 10 39 15 Z" fill={meta.accent} />
            {/* Rounded Body + 3D Shine */}
            <ellipse cx="32" cy="35.5" rx="18" ry="18.5" fill={`url(#${gradId})`} />
            <ellipse cx="32" cy="35.5" rx="18" ry="18.5" fill={`url(#${shineId})`} />
            {/* Cream Belly with Feather Arcs */}
            <ellipse cx="32" cy="44" rx="11.5" ry="9" fill={meta.belly} />
            <path d="M27 42 Q29.5 44 32 42 Q34.5 44 37 42" fill="none" stroke={meta.primary} strokeOpacity="0.45" strokeWidth="1.2" strokeLinecap="round" />
            <path d="M28.5 46 Q30.5 47.8 32 46 Q33.5 47.8 35.5 46" fill="none" stroke={meta.primary} strokeOpacity="0.45" strokeWidth="1.2" strokeLinecap="round" />
            {/* Expressive Owl Facial Discs */}
            <circle cx="24" cy="29.5" r="7.6" fill="#ffffff" stroke={meta.accent} strokeWidth="1.2" />
            <circle cx="40" cy="29.5" r="7.6" fill="#ffffff" stroke={meta.accent} strokeWidth="1.2" />
            {renderEyes(24, 40, 29.5, '#60a5fa')}
            {/* Golden Beak */}
            <polygon points="29,33 35,33 32,38.5" fill="#f59e0b" stroke="#ffffff" strokeOpacity="0.4" strokeWidth="0.6" />
            {/* Cute Talons */}
            <ellipse cx="25" cy="53" rx="3.4" ry="2" fill="#f59e0b" />
            <ellipse cx="39" cy="53" rx="3.4" ry="2" fill="#f59e0b" />
          </g>
        )}

        {/* 3. CRIMSON DRAGON */}
        {petId === 3 && (
          <g>
            {/* Spade Tail */}
            <g className="animate-aruu-pet-tail" style={{ transformOrigin: '44px 45px' }}>
              <path d="M44 46 Q58 46 57 32" fill="none" stroke={meta.primary} strokeWidth="4.5" strokeLinecap="round" />
              <polygon points="57,27 61.5,33 57,36 52.5,33" fill="#fbbf24" />
            </g>
            {/* Bat-Flame Wings */}
            <g className="animate-aruu-pet-wing" style={{ transformOrigin: '32px 34px' }}>
              <path d="M16 33 L3 19 Q5 28 3 34 Q9 34 8 39 L16 39 Z" fill={`url(#${wingGradId})`} />
              <path d="M48 33 L61 19 Q59 28 61 34 Q55 34 56 39 L48 39 Z" fill={`url(#${wingGradId})`} />
            </g>
            {/* Golden Curved Horns */}
            <path d="M21 19 Q14 8 23 10 Q25 13 25 18 Z" fill="#fbbf24" />
            <path d="M43 19 Q50 8 41 10 Q39 13 39 18 Z" fill="#fbbf24" />
            {/* Chibi Dragon Body + 3D Shine */}
            <rect x="14.5" y="17.5" width="35" height="36" rx="17" fill={`url(#${gradId})`} />
            <rect x="14.5" y="17.5" width="35" height="36" rx="17" fill={`url(#${shineId})`} />
            {/* Belly Scales */}
            <ellipse cx="32" cy="43.5" rx="11.2" ry="9" fill={meta.belly} />
            <line x1="24.5" y1="41" x2="39.5" y2="41" stroke={meta.accent} strokeWidth="1.2" strokeOpacity="0.65" />
            <line x1="24" y1="45" x2="40" y2="45" stroke={meta.accent} strokeWidth="1.2" strokeOpacity="0.65" />
            <line x1="26" y1="49" x2="38" y2="49" stroke={meta.accent} strokeWidth="1.2" strokeOpacity="0.65" />
            {renderEyes(24, 40, 28.5, '#fbbf24')}
            <circle cx="29" cy="34" r="1.1" fill="#7f1d1d" />
            <circle cx="35" cy="34" r="1.1" fill="#7f1d1d" />
            {renderMouth(32, 36.5, '#ffffff')}
            {/* Dragon Claws */}
            <ellipse cx="23" cy="52" rx="3.8" ry="2.4" fill={meta.accent} />
            <ellipse cx="41" cy="52" rx="3.8" ry="2.4" fill={meta.accent} />
          </g>
        )}

        {/* 4. ASTRO CAT */}
        {petId === 4 && (
          <g>
            {/* Curled Cosmic Tail */}
            <path
              d="M46 47 Q60 42 56 27"
              fill="none"
              stroke={`url(#${gradId})`}
              strokeWidth="4.6"
              strokeLinecap="round"
              className="animate-aruu-pet-tail"
              style={{ transformOrigin: '46px 47px' }}
            />
            <circle cx="56" cy="27" r="2.5" fill="#f9a8d4" />
            {/* Cat Ears */}
            <polygon points="15.5,24 15.5,7.5 28,17.5" fill={meta.primary} />
            <polygon points="48.5,24 48.5,7.5 36,17.5" fill={meta.primary} />
            <polygon points="18,21 18,12 24.5,17.5" fill="#f9a8d4" />
            <polygon points="46,21 46,12 39.5,17.5" fill="#f9a8d4" />
            {/* Head & Chibi Sphere + 3D Shine */}
            <circle cx="32" cy="35" r="19" fill={`url(#${gradId})`} />
            <circle cx="32" cy="35" r="19" fill={`url(#${shineId})`} />
            {/* Translucent Astro Helmet Visor Rim */}
            <circle cx="32" cy="34.5" r="21.5" fill="none" stroke="#e0e7ff" strokeOpacity="0.55" strokeWidth="1.7" />
            <path d="M16 24 A19 19 0 0 1 30 16" fill="none" stroke="#ffffff" strokeOpacity="0.65" strokeWidth="2" strokeLinecap="round" />
            {/* Belly Patch */}
            <ellipse cx="32" cy="41.5" rx="11.8" ry="8.8" fill={meta.belly} />
            <ellipse cx="21" cy="35" rx="2.7" ry="1.4" fill="#f472b6" fillOpacity="0.6" />
            <ellipse cx="43" cy="35" rx="2.7" ry="1.4" fill="#f472b6" fillOpacity="0.6" />
            {renderEyes(24, 40, 30.5, '#f472b6')}
            <polygon points="30.4,34.5 33.6,34.5 32,36.8" fill="#ec4899" />
            {renderMouth(32, 37.8, '#312e81')}
            {/* Whiskers */}
            <line x1="14" y1="33" x2="20.5" y2="34.2" stroke="#ffffff" strokeWidth="1.2" strokeOpacity="0.8" strokeLinecap="round" />
            <line x1="14.5" y1="36.5" x2="20.5" y2="36.5" stroke="#ffffff" strokeWidth="1.2" strokeOpacity="0.8" strokeLinecap="round" />
            <line x1="50" y1="33" x2="43.5" y2="34.2" stroke="#ffffff" strokeWidth="1.2" strokeOpacity="0.8" strokeLinecap="round" />
            <line x1="49.5" y1="36.5" x2="43.5" y2="36.5" stroke="#ffffff" strokeWidth="1.2" strokeOpacity="0.8" strokeLinecap="round" />
            {/* Cosmic Star Collar */}
            <polygon points="32,46.5 33.4,49.8 37,49.8 34.1,51.8 35.1,55 32,53 28.9,55 29.9,51.8 27,49.8 30.6,49.8" fill="#fbbf24" />
          </g>
        )}

        {/* 5. PRISM BUTTERFLY */}
        {petId === 5 && (
          <g>
            {/* Iridescent Stained-Glass Wings */}
            <g className="animate-aruu-pet-wing" style={{ transformOrigin: '32px 34px' }}>
              <path d="M30 30 Q6 8 4 27 Q6 39 29 36 Z" fill={`url(#${wingGradId})`} stroke="#ffffff" strokeOpacity="0.7" strokeWidth="1.1" />
              <path d="M34 30 Q58 8 60 27 Q58 39 35 36 Z" fill={`url(#${wingGradId})`} stroke="#ffffff" strokeOpacity="0.7" strokeWidth="1.1" />
              <path d="M29 37 Q10 40 13 52 Q23 55 30 43 Z" fill={meta.primary} stroke="#ffffff" strokeOpacity="0.55" strokeWidth="0.9" />
              <path d="M35 37 Q54 40 51 52 Q41 55 34 43 Z" fill={meta.accent} stroke="#ffffff" strokeOpacity="0.55" strokeWidth="0.9" />
              <circle cx="15.5" cy="25.5" r="3.6" fill="#ffffff" fillOpacity="0.55" />
              <circle cx="48.5" cy="25.5" r="3.6" fill="#ffffff" fillOpacity="0.55" />
              <circle cx="19" cy="45" r="2.2" fill="#ffffff" fillOpacity="0.45" />
              <circle cx="45" cy="45" r="2.2" fill="#ffffff" fillOpacity="0.45" />
            </g>
            {/* Glowing Antennae */}
            <path d="M28 21 Q22 10 17.5 12.5" fill="none" stroke={meta.accent} strokeWidth="2" strokeLinecap="round" />
            <path d="M36 21 Q42 10 46.5 12.5" fill="none" stroke={meta.primary} strokeWidth="2" strokeLinecap="round" />
            <circle cx="17.5" cy="12.5" r="2.4" fill="#ffffff" stroke={meta.accent} strokeWidth="1" />
            <circle cx="46.5" cy="12.5" r="2.4" fill="#ffffff" stroke={meta.primary} strokeWidth="1" />
            {/* Chibi Body */}
            <ellipse cx="32" cy="36" rx="11.5" ry="16" fill={`url(#${gradId})`} />
            <ellipse cx="32" cy="36" rx="11.5" ry="16" fill={`url(#${shineId})`} />
            <ellipse cx="26.5" cy="35.5" rx="2" ry="1.1" fill="#f472b6" fillOpacity="0.7" />
            <ellipse cx="37.5" cy="35.5" rx="2" ry="1.1" fill="#f472b6" fillOpacity="0.7" />
            {renderEyes(27.5, 36.5, 30.5, '#06b6d4')}
            {renderMouth(32, 37, '#ffffff')}
          </g>
        )}

        {/* 6. STARLIGHT BUNNY */}
        {petId === 6 && (
          <g>
            {/* Fluffy Tail Puff */}
            <circle cx="49" cy="47.5" r="5.4" fill="#ffffff" stroke="#fecdd3" strokeWidth="1" />
            {/* Soft Gradient Ears */}
            <ellipse cx="22.5" cy="14" rx="5.2" ry="13.5" transform="rotate(-11 22.5 14)" fill={`url(#${gradId})`} />
            <ellipse cx="41.5" cy="14.5" rx="5.2" ry="13.5" transform="rotate(14 41.5 14.5)" fill={`url(#${gradId})`} />
            <ellipse cx="22.5" cy="15" rx="2.6" ry="9" transform="rotate(-11 22.5 15)" fill="#fecdd3" />
            <ellipse cx="41.5" cy="15.5" rx="2.6" ry="9" transform="rotate(14 41.5 15.5)" fill="#fecdd3" />
            {/* Chibi Body + 3D Shine */}
            <ellipse cx="32" cy="38" rx="17.5" ry="16" fill={`url(#${gradId})`} />
            <ellipse cx="32" cy="38" rx="17.5" ry="16" fill={`url(#${shineId})`} />
            <ellipse cx="32" cy="44" rx="11.2" ry="8.5" fill={meta.belly} />
            <ellipse cx="21" cy="38" rx="3" ry="1.7" fill="#fda4af" fillOpacity="0.8" />
            <ellipse cx="43" cy="38" rx="3" ry="1.7" fill="#fda4af" fillOpacity="0.8" />
            {renderEyes(24.5, 39.5, 32.5, '#fbbf24')}
            <ellipse cx="32" cy="36.5" rx="2" ry="1.3" fill="#fb7185" />
            {renderMouth(32, 39, '#be123c')}
            {/* Starlight Bow Tie + Paws */}
            <polygon points="27,46 32,48.5 27,51" fill="#fbbf24" />
            <polygon points="37,46 32,48.5 37,51" fill="#fbbf24" />
            <circle cx="32" cy="48.5" r="2" fill="#ffffff" />
            <ellipse cx="23.5" cy="52.5" rx="3.8" ry="2.4" fill="#ffffff" />
            <ellipse cx="40.5" cy="52.5" rx="3.8" ry="2.4" fill="#ffffff" />
          </g>
        )}

        {/* 7. PLASMA PHOENIX */}
        {petId === 7 && (
          <g>
            {/* Radiant Flame Wings */}
            <g className="animate-aruu-pet-wing" style={{ transformOrigin: '32px 35px' }}>
              <path d="M16 32 Q2 18 5 35 Q10 44 19 41 Z" fill={`url(#${wingGradId})`} />
              <path d="M48 32 Q62 18 59 35 Q54 44 45 41 Z" fill={`url(#${wingGradId})`} />
              <path d="M15 35 Q6 29 8 38" fill="none" stroke="#fde047" strokeWidth="1.5" strokeLinecap="round" />
              <path d="M49 35 Q58 29 56 38" fill="none" stroke="#fde047" strokeWidth="1.5" strokeLinecap="round" />
            </g>
            {/* Triple Crown Crest */}
            <path d="M32 4 Q36 13 34 20 L30 20 Q28 13 32 4 Z" fill="#fde047" />
            <path d="M23 9 Q28 14 28 21 L22 21 Z" fill={meta.accent} />
            <path d="M41 9 Q36 14 36 21 L42 21 Z" fill={meta.accent} />
            {/* Body + 3D Shine */}
            <ellipse cx="32" cy="37" rx="17" ry="17" fill={`url(#${gradId})`} />
            <ellipse cx="32" cy="37" rx="17" ry="17" fill={`url(#${shineId})`} />
            <ellipse cx="32" cy="44" rx="10.5" ry="8" fill={meta.belly} />
            {/* Solar Chest Gem */}
            <polygon points="32,42 35,45.5 32,49 29,45.5" fill="#f59e0b" stroke="#ffffff" strokeWidth="0.9" />
            {renderEyes(24.5, 39.5, 30, '#fde047')}
            <polygon points="29,33.5 35,33.5 32,38.5" fill="#fbbf24" />
            <ellipse cx="25.5" cy="53" rx="3.2" ry="2" fill="#fbbf24" />
            <ellipse cx="38.5" cy="53" rx="3.2" ry="2" fill="#fbbf24" />
          </g>
        )}

        {/* 8. CRYSTAL PENGUIN */}
        {petId === 8 && (
          <g>
            {/* Flippers */}
            <g className="animate-aruu-pet-wing" style={{ transformOrigin: '32px 37px' }}>
              <ellipse cx="12.5" cy="38" rx="5.5" ry="11.5" transform="rotate(18 12.5 38)" fill={meta.primary} />
              <ellipse cx="51.5" cy="38" rx="5.5" ry="11.5" transform="rotate(-18 51.5 38)" fill={meta.primary} />
            </g>
            {/* Plump Ice Body + 3D Shine */}
            <ellipse cx="32" cy="36" rx="18" ry="19" fill={`url(#${gradId})`} />
            <ellipse cx="32" cy="36" rx="18" ry="19" fill={`url(#${shineId})`} />
            <path d="M19.5 35 Q19.5 25.5 26 28 Q32 31.5 38 28 Q44.5 25.5 44.5 35 Q44.5 52.5 32 52.5 Q19.5 52.5 19.5 35 Z" fill={meta.belly} />
            {/* Crystal Forehead Diamond */}
            <polygon points="32,18.5 35.5,23 32,27.5 28.5,23" fill="#67e8f9" stroke="#ffffff" strokeWidth="1" />
            <ellipse cx="21.5" cy="36" rx="2.8" ry="1.5" fill="#f472b6" fillOpacity="0.65" />
            <ellipse cx="42.5" cy="36" rx="2.8" ry="1.5" fill="#f472b6" fillOpacity="0.65" />
            {renderEyes(24.5, 39.5, 31.5, '#38bdf8')}
            <polygon points="29,35.5 35,35.5 32,40" fill="#fb923c" />
            {renderMouth(32, 41, '#0369a1')}
            <ellipse cx="25" cy="53.5" rx="4" ry="2.2" fill="#fb923c" />
            <ellipse cx="39" cy="53.5" rx="4" ry="2.2" fill="#fb923c" />
          </g>
        )}

        {/* 9. MECH PANDA */}
        {petId === 9 && (
          <g>
            {/* Glowing Mech Ear Rings */}
            <circle cx="17" cy="17" r="6.8" fill="#0f172a" stroke={meta.primary} strokeWidth="2" />
            <circle cx="47" cy="17" r="6.8" fill="#0f172a" stroke={meta.primary} strokeWidth="2" />
            <circle cx="17" cy="17" r="2.6" fill={meta.primary} fillOpacity="0.45" />
            <circle cx="47" cy="17" r="2.6" fill={meta.primary} fillOpacity="0.45" />
            {/* Porcelain Panda Sphere */}
            <ellipse cx="32" cy="36" rx="19" ry="18" fill="#f8fafc" stroke={meta.primary} strokeWidth="2.2" />
            <ellipse cx="32" cy="36" rx="19" ry="18" fill={`url(#${shineId})`} />
            {/* Charcoal Eye Patches */}
            <ellipse cx="23.5" cy="31" rx="5.8" ry="6.8" transform="rotate(-14 23.5 31)" fill="#0f172a" />
            <ellipse cx="40.5" cy="31" rx="5.8" ry="6.8" transform="rotate(14 40.5 31)" fill="#0f172a" />
            {renderEyes(23.5, 40.5, 31, '#10b981')}
            <ellipse cx="32" cy="36.2" rx="2.5" ry="1.6" fill="#0f172a" />
            {renderMouth(32, 38.6, '#0f172a')}
            {/* Emerald Power Core Bar + Paws */}
            <rect x="25" y="45" width="14" height="5.2" rx="2.6" fill={`url(#${gradId})`} stroke="#0f172a" strokeWidth="0.9" />
            <circle cx="32" cy="47.6" r="1.4" fill="#ffffff" />
            <ellipse cx="22.5" cy="52" rx="4.2" ry="2.6" fill="#0f172a" />
            <ellipse cx="41.5" cy="52" rx="4.2" ry="2.6" fill="#0f172a" />
          </g>
        )}

        {/* 10. COMET SPIRIT */}
        {petId === 10 && (
          <g>
            {/* Floating Star Halo */}
            <ellipse
              cx="32"
              cy="11.5"
              rx="12.5"
              ry="3.6"
              fill="none"
              stroke="#fde047"
              strokeWidth="2.2"
              className="animate-aruu-pulse"
              style={{ transformOrigin: '32px 11.5px' }}
            />
            {/* Wispy Comet Tail */}
            <g className="animate-aruu-pet-tail" style={{ transformOrigin: '44px 44px' }}>
              <path d="M44 45 Q60 41 58 24 Q52 33 45 36 Z" fill={meta.accent} fillOpacity="0.9" />
              <circle cx="57" cy="21" r="1.6" fill="#fde047" />
            </g>
            {/* Spirit Body + 3D Shine */}
            <path
              d="M32 16 C45.5 16 51.5 27 49.5 40 C47.5 49.5 39 53.5 32 53.5 C25 53.5 16.5 49.5 14.5 40 C12.5 27 18.5 16 32 16 Z"
              fill={`url(#${gradId})`}
            />
            <path
              d="M32 16 C45.5 16 51.5 27 49.5 40 C47.5 49.5 39 53.5 32 53.5 C25 53.5 16.5 49.5 14.5 40 C12.5 27 18.5 16 32 16 Z"
              fill={`url(#${shineId})`}
            />
            <ellipse cx="21.5" cy="36" rx="2.8" ry="1.5" fill="#fbcfe8" fillOpacity="0.85" />
            <ellipse cx="42.5" cy="36" rx="2.8" ry="1.5" fill="#fbcfe8" fillOpacity="0.85" />
            {renderEyes(24.5, 39.5, 31.5, '#fde047')}
            {renderMouth(32, 37.5, '#ffffff')}
            <polygon
              points="32,43 33.2,45.8 36,46.2 33.8,48.1 34.4,51 32,49.4 29.6,51 30.2,48.1 28,46.2 30.8,45.8"
              fill="#ffffff"
              className="animate-aruu-pulse"
              style={{ transformOrigin: '32px 47px' }}
            />
          </g>
        )}
      </g>

      {/* Floating Hearts / Stars when Happy or Playful */}
      {(mood === 'happy' || mood === 'playful') && (
        <g className="animate-aruu-heart-rise">
          <path
            d="M52 14 C52 11.5 48.5 11 48 13.5 C47.5 11 44 11.5 44 14 C44 16.8 48 19.2 48 19.2 C48 19.2 52 16.8 52 14 Z"
            fill="#ec4899"
          />
          <path
            d="M15 9 L16.2 12 L19.2 13.2 L16.2 14.4 L15 17.4 L13.8 14.4 L10.8 13.2 L13.8 12 Z"
            fill="#fbbf24"
          />
        </g>
      )}
    </svg>
  );
};

const AMBIENT_PARTICLES = Array.from({ length: 28 }, (_, i) => ({
  id: i,
  left: `${(i * 13.7 + 3) % 97}%`,
  top: `${(i * 17.3 + 7) % 92}%`,
  duration: `${7.5 + (i % 6) * 1.9}s`,
  rainDuration: `${1.3 + (i % 5) * 0.35}s`,
  twinkleDuration: `${2.2 + (i % 5) * 0.7}s`,
  delay: `-${((i * 1.1) % 8).toFixed(1)}s`,
  size: 8 + (i % 4) * 4,
  sway: `${(i % 2 === 0 ? 1 : -1) * (14 + (i % 4) * 7)}px`,
  isCrystal: i % 2 === 0,
  blur: i % 5 === 0,
}));

export const FloatingPetOverlay: React.FC = () => {
  const {
    pet,
    setPet,
    identity,
    setActiveTab,
    setActiveFeature,
    petMood,
    petReaction,
    patPet,
    playWithPet,
  } = useAruuCore();
  const [bubbleOpen, setBubbleOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
    lastXPercent: number;
    lastYPercent: number;
  } | null>(null);

  const petSpeedSec = Math.max(1.8, 5 / Math.max(0.4, pet.speed));
  const currentPetMeta = PET_CATALOG.find((p) => p.id === pet.selectedPetId) || PET_CATALOG[0];

  const posX = pet.posX ?? 16;
  const posY = pet.posY ?? 82;
  const isCompactScreen = typeof window !== 'undefined' && window.innerWidth < 640;
  const ambientParticles = isCompactScreen ? AMBIENT_PARTICLES.slice(0, 16) : AMBIENT_PARTICLES;

  const clampPercent = (xPx: number, yPx: number) => {
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(320, window.innerHeight);
    return {
      x: Math.max(4, Math.min(95, (xPx / w) * 100)),
      y: Math.max(8, Math.min(92, (yPx / h) * 100)),
      pxX: Math.max(24, Math.min(w - 24, xPx)),
      pxY: Math.max(24, Math.min(h - 24, yPx)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const clamped = clampPercent(e.clientX, e.clientY);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      lastXPercent: posX,
      lastYPercent: posY,
    };
    if (containerRef.current) {
      containerRef.current.style.willChange = 'transform';
    }
    setIsDragging(true);
    void clamped;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = dragStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const dist = Math.hypot(e.clientX - st.startX, e.clientY - st.startY);
    if (dist > 2) {
      st.moved = true;
      const clamped = clampPercent(e.clientX, e.clientY);
      st.lastXPercent = clamped.x;
      st.lastYPercent = clamped.y;
      if (containerRef.current) {
        containerRef.current.style.left = '0px';
        containerRef.current.style.top = '0px';
        containerRef.current.style.transform = `translate3d(${clamped.pxX}px, ${clamped.pxY}px, 0) translate(-50%, -50%)`;
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = dragStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
    const wasMoved = st.moved;
    const clamped = clampPercent(e.clientX, e.clientY);
    dragStateRef.current = null;
    setIsDragging(false);

    if (containerRef.current) {
      containerRef.current.style.willChange = 'auto';
      const nextX = wasMoved ? clamped.x : posX;
      const nextY = wasMoved ? clamped.y : posY;
      containerRef.current.style.left = `${nextX}%`;
      containerRef.current.style.top = `${nextY}%`;
      containerRef.current.style.transform = 'translate(-50%, -50%)';
    }

    if (wasMoved) {
      setPet((p) => ({
        ...p,
        posX: Number(clamped.x.toFixed(1)),
        posY: Number(clamped.y.toFixed(1)),
      }));
    } else {
      patPet();
    }
  };

  return (
    <>
      {/* Smooth Snowfall & Multi-Style Ambient Screen Animations */}
      {pet.snowfallEnabled && (
        <div className="fixed inset-0 pointer-events-none z-20 overflow-hidden" aria-hidden="true">
          {ambientParticles.map((p) => {
            const effect = pet.ambientEffect || 'snow';

            if (effect === 'snow') {
              return p.isCrystal ? (
                <svg
                  key={p.id}
                  viewBox="0 0 24 24"
                  width={p.size + 4}
                  height={p.size + 4}
                  className="absolute -top-6 text-sky-200/85 dark:text-white/85 animate-aruu-snow"
                  style={{
                    left: p.left,
                    animationDuration: p.duration,
                    animationDelay: p.delay,
                    ['--snow-sway' as string]: p.sway,
                  }}
                >
                  <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none">
                    <line x1="12" y1="2" x2="12" y2="22" />
                    <line x1="3.3" y1="7" x2="20.7" y2="17" />
                    <line x1="20.7" y1="7" x2="3.3" y2="17" />
                    <polyline points="9.5,4.5 12,7 14.5,4.5" />
                    <polyline points="9.5,19.5 12,17 14.5,19.5" />
                  </g>
                </svg>
              ) : (
                <span
                  key={p.id}
                  className={`absolute -top-6 rounded-full bg-white/80 dark:bg-sky-100/75 animate-aruu-snow ${
                    p.blur ? 'blur-[1.5px]' : ''
                  }`}
                  style={{
                    left: p.left,
                    width: p.size * 0.55,
                    height: p.size * 0.55,
                    boxShadow: '0 0 10px rgba(255,255,255,0.65)',
                    animationDuration: p.duration,
                    animationDelay: p.delay,
                    ['--snow-sway' as string]: p.sway,
                  }}
                />
              );
            }

            if (effect === 'snow-storm') {
              return (
                <span
                  key={p.id}
                  className="absolute -top-8 rounded-full bg-white/85 dark:bg-sky-100/80 animate-aruu-snowstorm"
                  style={{
                    left: p.left,
                    width: 2,
                    height: p.size + 4,
                    boxShadow: '0 0 6px rgba(255,255,255,0.55)',
                    animationDuration: `${(parseFloat(p.duration) * 0.6).toFixed(1)}s`,
                    animationDelay: p.delay,
                  }}
                />
              );
            }

            if (effect === 'hearts') {
              return (
                <svg
                  key={p.id}
                  viewBox="0 0 24 24"
                  width={p.size}
                  height={p.size}
                  className="absolute -top-6 animate-aruu-heartfall"
                  style={{
                    left: p.left,
                    animationDuration: p.duration,
                    animationDelay: p.delay,
                    ['--snow-sway' as string]: p.sway,
                  }}
                >
                  <path
                    d="M12 21s-7-4.5-9.5-9C.8 8.5 3 4.5 7 4.5c2 0 3.5 1 5 3 1.5-2 3-3 5-3 4 0 6.2 4 4.5 7.5C19 16.5 12 21 12 21z"
                    fill={p.id % 3 === 0 ? '#fb7185' : p.id % 3 === 1 ? '#f472b6' : '#f43f5e'}
                    fillOpacity="0.9"
                  />
                </svg>
              );
            }

            if (effect === 'autumn') {
              return (
                <svg
                  key={p.id}
                  viewBox="0 0 24 24"
                  width={p.size + 4}
                  height={p.size + 4}
                  className="absolute -top-6 animate-aruu-autumn"
                  style={{
                    left: p.left,
                    animationDuration: p.duration,
                    animationDelay: p.delay,
                    ['--snow-sway' as string]: p.sway,
                  }}
                >
                  <path
                    d="M12 3 C15 6 19 8 20 12 C19 16 15 18 12 21 C9 18 5 16 4 12 C5 8 9 6 12 3 Z"
                    fill={p.id % 3 === 0 ? '#f59e0b' : p.id % 3 === 1 ? '#f97316' : '#eab308'}
                    fillOpacity="0.85"
                  />
                  <line x1="12" y1="7" x2="12" y2="20" stroke="#7c2d12" strokeWidth="0.8" />
                </svg>
              );
            }

            if (effect === 'sakura') {
              return (
                <svg
                  key={p.id}
                  viewBox="0 0 24 24"
                  width={p.size + 4}
                  height={p.size + 4}
                  className="absolute -top-6 animate-aruu-sakura"
                  style={{
                    left: p.left,
                    animationDuration: p.duration,
                    animationDelay: p.delay,
                    ['--snow-sway' as string]: p.sway,
                  }}
                >
                  <path
                    d="M12 3 C16 6 19 11 16 17 C14 19 12 20 12 20 C12 20 10 19 8 17 C5 11 8 6 12 3 Z"
                    fill={p.id % 2 === 0 ? '#f472b6' : '#fbcfe8'}
                    fillOpacity="0.85"
                  />
                </svg>
              );
            }

            if (effect === 'neon-rain') {
              return (
                <span
                  key={p.id}
                  className="absolute -top-12 rounded-full animate-aruu-neon-rain"
                  style={{
                    left: p.left,
                    width: 2,
                    height: 22 + (p.id % 4) * 10,
                    background:
                      p.id % 3 === 0
                        ? 'linear-gradient(to bottom, transparent, #ec4899)'
                        : p.id % 3 === 1
                          ? 'linear-gradient(to bottom, transparent, #3b82f6)'
                          : 'linear-gradient(to bottom, transparent, #06b6d4)',
                    boxShadow: '0 0 8px rgba(236,72,153,0.45)',
                    animationDuration: p.rainDuration,
                    animationDelay: p.delay,
                  }}
                />
              );
            }

            if (effect === 'starlight') {
              return (
                <svg
                  key={p.id}
                  viewBox="0 0 24 24"
                  width={p.size + 2}
                  height={p.size + 2}
                  className="absolute animate-aruu-starlight"
                  style={{
                    left: p.left,
                    top: p.top,
                    animationDuration: p.twinkleDuration,
                    animationDelay: p.delay,
                  }}
                >
                  <path
                    d="M12 2 L14.2 9.8 L22 12 L14.2 14.2 L12 22 L9.8 14.2 L2 12 L9.8 9.8 Z"
                    fill={p.id % 3 === 0 ? '#fde047' : p.id % 3 === 1 ? '#f472b6' : '#60a5fa'}
                  />
                </svg>
              );
            }

            if (effect === 'fireflies') {
              return (
                <span
                  key={p.id}
                  className="absolute rounded-full animate-aruu-firefly"
                  style={{
                    left: p.left,
                    top: p.top,
                    width: 5 + (p.id % 4) * 2,
                    height: 5 + (p.id % 4) * 2,
                    backgroundColor: p.id % 2 === 0 ? '#fde047' : '#34d399',
                    boxShadow:
                      p.id % 2 === 0
                        ? '0 0 12px 3px rgba(253,224,71,0.75)'
                        : '0 0 12px 3px rgba(52,211,153,0.75)',
                    animationDuration: p.duration,
                    animationDelay: p.delay,
                    ['--snow-sway' as string]: p.sway,
                  }}
                />
              );
            }

            // 'bubbles'
            return (
              <span
                key={p.id}
                className="absolute rounded-full border animate-aruu-bubble"
                style={{
                  left: p.left,
                  width: p.size + 6,
                  height: p.size + 6,
                  borderColor: p.id % 2 === 0 ? 'rgba(236,72,153,0.55)' : 'rgba(59,130,246,0.55)',
                  background:
                    'radial-gradient(circle at 30% 30%, rgba(255,255,255,0.65), rgba(139,92,246,0.12))',
                  animationDuration: p.duration,
                  animationDelay: p.delay,
                  ['--snow-sway' as string]: p.sway,
                }}
              />
            );
          })}
        </div>
      )}

      {/* Freely Draggable Floating Pet (Zero-Lag GPU Drag Anywhere on Screen) */}
      {pet.enabled && (
        <div
          ref={containerRef}
          className="fixed z-30 pointer-events-none select-none"
          style={{
            left: `${posX}%`,
            top: `${posY}%`,
            transform: 'translate(-50%, -50%)',
            ['--pet-speed' as string]: `${petSpeedSec}s`,
          }}
        >
          {petReaction && !isDragging && (
            <div className="mb-1 text-center">
              <span className="inline-block rounded-xl bg-slate-900/90 text-white text-[11px] font-medium px-2.5 py-0.5 shadow-lg border border-pink-500/40 whitespace-nowrap">
                {petReaction}
              </span>
            </div>
          )}

          <button
            type="button"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onDoubleClick={playWithPet}
            title={`${currentPetMeta.name} — Drag anywhere, tap to pat, double-tap for Spin Dance`}
            aria-label={`Draggable ${currentPetMeta.name} pet. Drag anywhere, tap to pat, or double-tap to dance.`}
            style={{ touchAction: 'none' }}
            className={`pointer-events-auto relative rounded-full p-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-500 ${
              isDragging
                ? 'scale-110 cursor-grabbing transition-none shadow-[0_10px_22px_rgba(0,0,0,0.35)]'
                : 'animate-aruu-float cursor-grab hover:scale-105 transition-transform duration-150 shadow-[0_6px_16px_rgba(0,0,0,0.24)]'
            }`}
          >
            {pet.particlesEnabled && (
              <span
                className="absolute -inset-2.5 rounded-full blur-md opacity-40 pointer-events-none"
                style={{
                  background: `radial-gradient(circle, ${currentPetMeta.primary}, ${currentPetMeta.accent}, transparent 70%)`,
                }}
              />
            )}
            <span className="relative block">
              <PetSvg
                petId={pet.selectedPetId}
                size={pet.size}
                mood={petMood}
              />
            </span>
          </button>
        </div>
      )}

      {/* Floating AI Assistant Quick Bubble */}
      {pet.floatingBubbleEnabled && (
        <div className="fixed bottom-20 right-4 md:bottom-6 md:right-6 z-40">
          {bubbleOpen && (
            <div className="mb-3 w-72 rounded-2xl border border-slate-200 dark:border-white/15 bg-white/95 dark:bg-[#10101c]/95 backdrop-blur-xl p-4 shadow-2xl">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  {identity.assistantName} Quick Bubble
                </span>
                <button
                  type="button"
                  onClick={() => setBubbleOpen(false)}
                  aria-label="Close floating assistant menu"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mb-3">
                Jump directly into AI Chat, Auto Developer, or Orbs & Pets.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('assistant');
                    setBubbleOpen(false);
                  }}
                  className="px-3 py-2 rounded-xl text-xs font-medium text-white flex items-center justify-center gap-1.5"
                  style={{ backgroundColor: pet.bubbleColor }}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  AI Chat
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveFeature('orbs-pets');
                    setActiveTab('features');
                    setBubbleOpen(false);
                  }}
                  className="px-3 py-2 rounded-xl text-xs font-medium bg-slate-100 dark:bg-white/10 text-slate-900 dark:text-white"
                >
                  Orbs & Pets
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => setBubbleOpen((v) => !v)}
            aria-label="Toggle Floating AI Bubble"
            style={{
              backgroundColor: pet.bubbleColor,
              opacity: pet.bubbleOpacity,
            }}
            className="w-12 h-12 rounded-full text-white shadow-lg flex items-center justify-center hover:scale-105 transition-transform focus-visible:ring-2 focus-visible:ring-white"
          >
            <Sparkles className="w-5 h-5" />
          </button>
        </div>
      )}
    </>
  );
};
