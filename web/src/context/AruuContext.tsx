import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  AiProviderConfig,
  AutoDevProject,
  ChatSession,
  FeatureModule,
  IdentitySettings,
  MainTab,
  OrbSettings,
  PetMood,
  PetSettings,
  ThemePreset,
  ThemePresetId,
  ThemeSettings,
  VoiceAudioItem,
} from '../types/aruu';
import { resolveAppLogoUrl } from '../utils/appLogos';
import { seedBuiltinSkills } from '../utils/skillsStore';

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'neon-pink-red',
    name: 'Neon Pink & Red',
    primaryColor: '#ec4899',
    secondaryColor: '#ef4444',
    accentColor: '#3b82f6',
    userBubbleColor: '#db2777',
    aiBubbleDark: '#131320',
    aiBubbleLight: '#ffffff',
    bgDark: '#07070d',
    bgLight: '#f8fafc',
  },
  {
    id: 'cyber-purple-blue',
    name: 'Cyber Purple & Blue',
    primaryColor: '#8b5cf6',
    secondaryColor: '#3b82f6',
    accentColor: '#06b6d4',
    userBubbleColor: '#7c3aed',
    aiBubbleDark: '#111322',
    aiBubbleLight: '#ffffff',
    bgDark: '#060812',
    bgLight: '#f5f7ff',
  },
  {
    id: 'crimson-core',
    name: 'Crimson Core',
    primaryColor: '#ef4444',
    secondaryColor: '#f97316',
    accentColor: '#ec4899',
    userBubbleColor: '#dc2626',
    aiBubbleDark: '#181014',
    aiBubbleLight: '#ffffff',
    bgDark: '#0c0608',
    bgLight: '#fff8f8',
  },
  {
    id: 'golden-solar',
    name: 'Golden Solar',
    primaryColor: '#f59e0b',
    secondaryColor: '#ef4444',
    accentColor: '#eab308',
    userBubbleColor: '#d97706',
    aiBubbleDark: '#17130d',
    aiBubbleLight: '#ffffff',
    bgDark: '#0b0906',
    bgLight: '#fffdf7',
  },
  {
    id: 'rainbow-rgb',
    name: 'Rainbow RGB Flux',
    primaryColor: '#ec4899',
    secondaryColor: '#8b5cf6',
    accentColor: '#06b6d4',
    userBubbleColor: '#6366f1',
    aiBubbleDark: '#11111d',
    aiBubbleLight: '#ffffff',
    bgDark: '#05050b',
    bgLight: '#f8fafc',
  },
  {
    id: 'emerald-pulse',
    name: 'Emerald Pulse',
    primaryColor: '#10b981',
    secondaryColor: '#06b6d4',
    accentColor: '#3b82f6',
    userBubbleColor: '#059669',
    aiBubbleDark: '#0d1716',
    aiBubbleLight: '#ffffff',
    bgDark: '#050c0b',
    bgLight: '#f4fbf9',
  },
  {
    id: 'obsidian-slate',
    name: 'Obsidian Minimal',
    primaryColor: '#64748b',
    secondaryColor: '#334155',
    accentColor: '#3b82f6',
    userBubbleColor: '#2563eb',
    aiBubbleDark: '#12151c',
    aiBubbleLight: '#ffffff',
    bgDark: '#090b10',
    bgLight: '#f8fafc',
  },
  {
    id: 'holo-hologram',
    name: 'Holo Hologram',
    primaryColor: '#22d3ee',
    secondaryColor: '#e879f9',
    accentColor: '#a3e635',
    userBubbleColor: '#0891b2',
    aiBubbleDark: '#0b1220',
    aiBubbleLight: '#ffffff',
    bgDark: '#04070d',
    bgLight: '#f2fdff',
  },
];

const DEFAULT_THEME: ThemeSettings = {
  mode: 'dark',
  presetId: 'neon-pink-red',
  primaryColor: '#ec4899',
  secondaryColor: '#ef4444',
  accentColor: '#3b82f6',
  userBubbleColor: '#db2777',
  aiBubbleColor: '#131320',
  customBgDark: '#07070d',
  customBgLight: '#f8fafc',
  fontFamily: 'Plus Jakarta Sans',
  fontSize: 15,
  bubbleRadius: 18,
  messageSpacing: 16,
  showTimestamps: true,
  animatedBackground: true,
  rgbEffects: true,
  uiStyle: 'futuristic',
};

const DEFAULT_IDENTITY: IdentitySettings = {
  appDisplayName: 'ARUU AI',
  assistantName: 'ARUU',
  welcomeMessage: 'Namaste! Ask me anything in English, Hindi, or Hinglish—or jump into Auto Developer, Voice Studio, or PDF Maker.',
  personality: 'Futuristic & Concise',
  systemInstruction:
    'You are a hyper-capable, helpful futuristic personal AI assistant. Support English, Hindi, and Roman Hindi (Hinglish) naturally.',
  memoryEnabled: true,
  customMemoryNotes: '',
  appLogoId: 'cyber-a',
};

const DEFAULT_ORB: OrbSettings = {
  selectedOrbId: 1,
  size: 112,
  speed: 1,
  glowEnabled: true,
  rotationEnabled: true,
  voiceReactive: true,
};

const DEFAULT_PET: PetSettings = {
  enabled: true,
  selectedPetId: 1,
  size: 64,
  speed: 1,
  snowfallEnabled: false,
  ambientEffect: 'snow',
  particlesEnabled: true,
  floatingBubbleEnabled: true,
  bubbleColor: '#ec4899',
  bubbleOpacity: 0.92,
  posX: 16,
  posY: 82,
};

const DEFAULT_PROVIDERS: AiProviderConfig[] = [
  {
    id: 'builtin-gemini',
    providerName: 'Google Gemini',
    displayName: 'Google Gemini (Built-in Server)',
    kind: 'gemini',
    baseUrl: '/api/ai',
    endpoint: '/api/ai/chat',
    model: 'gemini-4-hydrogen',
    authType: 'none',
    format: 'gemini',
    customHeaders: '{}',
    customParams: '{}',
    temperature: 0.7,
    maxTokens: 4096,
    streaming: true,
    priority: 1,
    enabled: true,
    maskedKey: 'Server Managed',
    status: 'ready',
  },
  {
    id: 'local-ollama',
    providerName: 'Local AI',
    displayName: 'Local AI (Ollama / LM Studio)',
    kind: 'local',
    baseUrl: 'http://localhost:11434/v1',
    endpoint: 'http://localhost:11434/v1/chat/completions',
    model: 'llama3.2',
    authType: 'none',
    format: 'openai',
    customHeaders: '{}',
    customParams: '{}',
    temperature: 0.7,
    maxTokens: 2048,
    streaming: false,
    priority: 2,
    enabled: true,
    maskedKey: 'Local Runtime',
    status: 'untested',
  },
];

const INITIAL_PROJECT: AutoDevProject = {
  id: 'starter-racing-mini',
  title: 'Neon Drift Micro-Racer',
  description: 'Interactive HTML5 Canvas arcade dodge racer generated inside ARUU Auto Developer.',
  framework: 'HTML / CSS / JS',
  entryFile: 'index.html',
  updatedAt: Date.now(),
  files: [
    {
      path: 'index.html',
      language: 'html',
      content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Neon Drift</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <div class="hud">
    <div>SCORE: <span id="score">0</span></div>
    <button id="restartBtn">Restart</button>
  </div>
  <canvas id="game" width="420" height="520"></canvas>
  <p class="hint">Use Left / Right arrows or tap left / right side to steer</p>
  <script src="app.js"></script>
</body>
</html>`,
    },
    {
      path: 'style.css',
      language: 'css',
      content: `body {
  margin: 0;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: #080811;
  color: #f8fafc;
  font-family: system-ui, sans-serif;
}
.hud {
  width: 420px;
  max-width: 92vw;
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
  font-weight: 700;
}
button {
  background: linear-gradient(135deg, #ec4899, #ef4444);
  color: #fff;
  border: none;
  padding: 6px 14px;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 600;
}
canvas {
  border-radius: 14px;
  border: 1px solid rgba(236, 72, 153, 0.45);
  box-shadow: 0 0 32px rgba(236, 72, 153, 0.18);
  max-width: 92vw;
  background: #10101e;
}
.hint {
  font-size: 12px;
  color: #94a3b8;
  margin-top: 10px;
}`,
    },
    {
      path: 'app.js',
      language: 'javascript',
      content: `const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const scoreEl = document.getElementById('score');
const restartBtn = document.getElementById('restartBtn');

let playerX = 190;
let score = 0;
let gameOver = false;
let obstacles = [];
let keys = {};

function reset() {
  playerX = 190;
  score = 0;
  gameOver = false;
  obstacles = [];
  scoreEl.textContent = '0';
  console.log('Neon Drift started!');
}

window.addEventListener('keydown', (e) => { keys[e.key] = true; });
window.addEventListener('keyup', (e) => { keys[e.key] = false; });
canvas.addEventListener('pointerdown', (e) => {
  const rect = canvas.getBoundingClientRect();
  if (e.clientX - rect.left < rect.width / 2) playerX -= 32;
  else playerX += 32;
});
restartBtn.addEventListener('click', reset);

function loop() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Road stripes
  ctx.strokeStyle = 'rgba(148,163,184,0.22)';
  ctx.setLineDash([18, 18]);
  ctx.beginPath();
  ctx.moveTo(canvas.width / 2, 0);
  ctx.lineTo(canvas.width / 2, canvas.height);
  ctx.stroke();
  ctx.setLineDash([]);

  if (!gameOver) {
    if (keys['ArrowLeft'] || keys['a']) playerX -= 5;
    if (keys['ArrowRight'] || keys['d']) playerX += 5;
    playerX = Math.max(16, Math.min(canvas.width - 52, playerX));

    if (Math.random() < 0.04) {
      obstacles.push({ x: 20 + Math.random() * (canvas.width - 70), y: -40, w: 36, h: 48, s: 4 + score * 0.015 });
    }

    obstacles.forEach((o) => {
      o.y += o.s;
      ctx.fillStyle = '#3b82f6';
      ctx.fillRect(o.x, o.y, o.w, o.h);
      if (o.x < playerX + 34 && o.x + o.w > playerX && o.y < 460 + 44 && o.y + o.h > 460) {
        gameOver = true;
      }
    });

    obstacles = obstacles.filter((o) => {
      if (o.y > canvas.height) {
        score += 10;
        scoreEl.textContent = String(score);
        return false;
      }
      return true;
    });
  }

  ctx.fillStyle = '#ec4899';
  ctx.fillRect(playerX, 456, 36, 48);

  if (gameOver) {
    ctx.fillStyle = 'rgba(7,7,13,0.75)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 26px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('CRASHED! Score: ' + score, canvas.width / 2, canvas.height / 2);
  }

  requestAnimationFrame(loop);
}
reset();
loop();`,
    },
  ],
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function readStorageArray<T>(key: string, fallback: T[]): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

/** localStorage throws QuotaExceededError once 5MB fills up — never let that crash the UI. */
function safeSetItem(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

interface AruuCoreValue {
  activeTab: MainTab;
  setActiveTab: (t: MainTab) => void;
  activeFeature: FeatureModule;
  setActiveFeature: (f: FeatureModule) => void;
  theme: ThemeSettings;
  setTheme: React.Dispatch<React.SetStateAction<ThemeSettings>>;
  applyThemePreset: (presetId: ThemePresetId) => void;
  identity: IdentitySettings;
  setIdentity: React.Dispatch<React.SetStateAction<IdentitySettings>>;
  orb: OrbSettings;
  setOrb: React.Dispatch<React.SetStateAction<OrbSettings>>;
  pet: PetSettings;
  setPet: React.Dispatch<React.SetStateAction<PetSettings>>;
  providers: AiProviderConfig[];
  setProviders: React.Dispatch<React.SetStateAction<AiProviderConfig[]>>;
  activeProviderId: string;
  setActiveProviderId: (id: string) => void;
  /** Study Mode: every AI Chat message becomes a clickable quiz (toggle in Settings). */
  studyMode: boolean;
  setStudyMode: React.Dispatch<React.SetStateAction<boolean>>;
  audioHistory: VoiceAudioItem[];
  setAudioHistory: React.Dispatch<React.SetStateAction<VoiceAudioItem[]>>;
  orbSpeaking: boolean;
  setOrbSpeaking: (v: boolean) => void;
  orbThinking: boolean;
  setOrbThinking: (v: boolean) => void;
  orbListening: boolean;
  setOrbListening: (v: boolean) => void;
  petMood: PetMood;
  petReaction: string | null;
  patPet: () => void;
  playWithPet: () => void;
  resetPetPosition: () => void;
}

interface ChatSessionsValue {
  sessions: ChatSession[];
  setSessions: React.Dispatch<React.SetStateAction<ChatSession[]>>;
  activeSessionId: string;
  setActiveSessionId: (id: string) => void;
  projects: AutoDevProject[];
  setProjects: React.Dispatch<React.SetStateAction<AutoDevProject[]>>;
  activeProjectId: string;
  setActiveProjectId: (id: string) => void;
}

type AruuContextValue = AruuCoreValue & ChatSessionsValue;

const AruuContext = createContext<AruuCoreValue | null>(null);
const ChatSessionsContext = createContext<ChatSessionsValue | null>(null);

export function AruuProvider({ children }: { children: React.ReactNode }) {
  const [activeTab, setActiveTab] = useState<MainTab>('assistant');
  const [activeFeature, setActiveFeature] = useState<FeatureModule>('autodev');
  const [theme, setTheme] = useState<ThemeSettings>(() =>
    readStorage('aruu_theme_v1', DEFAULT_THEME)
  );
  const [identity, setIdentity] = useState<IdentitySettings>(() =>
    readStorage('aruu_identity_v1', DEFAULT_IDENTITY)
  );
  const [orb, setOrb] = useState<OrbSettings>(() =>
    readStorage('aruu_orb_v1', DEFAULT_ORB)
  );
  const [pet, setPet] = useState<PetSettings>(() =>
    readStorage('aruu_pet_v1', DEFAULT_PET)
  );
  const [providers, setProviders] = useState<AiProviderConfig[]>(() =>
    readStorageArray('aruu_providers_v1', DEFAULT_PROVIDERS)
  );
  const [activeProviderId, setActiveProviderId] = useState<string>(
    () => localStorage.getItem('aruu_active_provider_v1') || 'builtin-gemini'
  );
  const [studyMode, setStudyMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('aruu_study_mode_v1') === '1';
    } catch {
      return false;
    }
  });
  const [sessions, setSessions] = useState<ChatSession[]>(() => {
    const saved = readStorageArray<ChatSession>('aruu_sessions_v1', []);
    if (saved.length > 0) return saved;
    return [
      {
        id: 'chat-welcome',
        title: 'Welcome Workspace',
        pinned: true,
        updatedAt: Date.now(),
        messages: [],
      },
    ];
  });
  const [activeSessionId, setActiveSessionId] = useState<string>(
    () => sessions[0]?.id || 'chat-welcome'
  );
  const [projects, setProjects] = useState<AutoDevProject[]>(() =>
    readStorageArray('aruu_projects_v1', [INITIAL_PROJECT])
  );
  const [activeProjectId, setActiveProjectId] = useState<string>(
    () => projects[0]?.id || INITIAL_PROJECT.id
  );
  const [audioHistory, setAudioHistory] = useState<VoiceAudioItem[]>(() =>
    readStorageArray('aruu_audio_history_v1', [])
  );

  const [orbSpeaking, setOrbSpeaking] = useState(false);
  const [orbThinking, setOrbThinking] = useState(false);
  const [orbListening, setOrbListening] = useState(false);
  const [petMood, setPetMood] = useState<PetMood>('idle');
  const [petReaction, setPetReaction] = useState<string | null>(null);

  const playPetTone = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const now = ctx.currentTime;
      osc.frequency.setValueAtTime(587, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
      setTimeout(() => {
        ctx.close().catch(() => {});
      }, 280);
    } catch {
      // ignore audio restrictions
    }
  }, []);

  const triggerReaction = useCallback((mood: PetMood, message: string, durationMs = 1700) => {
    setPetMood(mood);
    setPetReaction(message);
    window.setTimeout(() => {
      setPetMood((current) => (current === mood ? 'idle' : current));
      setPetReaction((current) => (current === message ? null : current));
    }, durationMs);
  }, []);

  const patPet = useCallback(() => {
    playPetTone();
    const lines = ['Happy! 💖', 'Hehe, nice! ✨', 'Yay! Feeling great!', 'So cozy! 😊'];
    const msg = lines[Math.floor(Math.random() * lines.length)];
    triggerReaction('happy', msg, 1800);
  }, [playPetTone, triggerReaction]);

  const playWithPet = useCallback(() => {
    playPetTone();
    const lines = ['Wheee! 🚀', 'Super Spin! ⚡', 'Let’s build! 🌟', 'Wohoo! 🎉'];
    const msg = lines[Math.floor(Math.random() * lines.length)];
    triggerReaction('playful', msg, 2000);
  }, [playPetTone, triggerReaction]);

  const resetPetPosition = useCallback(() => {
    setPet((p) => ({ ...p, posX: 16, posY: 82 }));
    triggerReaction('happy', 'Position reset!', 1500);
  }, [triggerReaction]);

  const applyThemePreset = useCallback((presetId: ThemePresetId) => {
    const found = THEME_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setTheme((prev) => ({
      ...prev,
      presetId: found.id,
      primaryColor: found.primaryColor,
      secondaryColor: found.secondaryColor,
      accentColor: found.accentColor,
      userBubbleColor: found.userBubbleColor,
      aiBubbleColor: prev.mode === 'dark' ? found.aiBubbleDark : found.aiBubbleLight,
      customBgDark: found.bgDark,
      customBgLight: found.bgLight,
    }));
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme.mode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.style.setProperty('--aruu-primary', theme.primaryColor);
    root.style.setProperty('--aruu-secondary', theme.secondaryColor);
    root.style.setProperty('--aruu-accent', theme.accentColor);
    root.style.setProperty('--aruu-user-bubble', theme.userBubbleColor);
    root.style.setProperty('--aruu-ai-bubble', theme.aiBubbleColor);
    root.style.setProperty('--aruu-font-body', `'${theme.fontFamily}', system-ui, sans-serif`);
    safeSetItem('aruu_theme_v1', JSON.stringify(theme));
  }, [theme]);

  useEffect(() => {
    document.title = `${identity.appDisplayName || 'ARUU AI'} — Personal AI Workspace`;
    const logoUrl = resolveAppLogoUrl(identity);
    let favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!favicon) {
      favicon = document.createElement('link');
      favicon.rel = 'icon';
      document.head.appendChild(favicon);
    }
    favicon.href = logoUrl;
    safeSetItem('aruu_identity_v1', JSON.stringify(identity));
  }, [identity]);

  useEffect(() => {
    safeSetItem('aruu_orb_v1', JSON.stringify(orb));
  }, [orb]);

  useEffect(() => {
    safeSetItem('aruu_pet_v1', JSON.stringify(pet));
  }, [pet]);

  useEffect(() => {
    safeSetItem('aruu_providers_v1', JSON.stringify(providers));
  }, [providers]);

  useEffect(() => {
    safeSetItem('aruu_active_provider_v1', activeProviderId);
  }, [activeProviderId]);

  useEffect(() => {
    safeSetItem('aruu_study_mode_v1', studyMode ? '1' : '0');
  }, [studyMode]);

  useEffect(() => {
    seedBuiltinSkills();
  }, []);

  // Debounced: while an AI answer streams token-by-token, don't stringify/write the whole
  // chat history on every chunk (that caused jank + freezes on large chats).
  useEffect(() => {
    if (!identity.memoryEnabled) return;
    const timer = window.setTimeout(() => {
      if (safeSetItem('aruu_sessions_v1', JSON.stringify(sessions))) return;
      // Storage full — keep a trimmed copy of recent conversations instead of crashing.
      const slim = sessions.slice(0, 40).map((s) => ({
        ...s,
        messages: s.messages.slice(-40).map((m) => {
          const copy = { ...m, content: m.content.slice(0, 12000) };
          delete copy.sources;
          return copy;
        }),
      }));
      safeSetItem('aruu_sessions_v1', JSON.stringify(slim));
    }, 500);
    return () => window.clearTimeout(timer);
  }, [sessions, identity.memoryEnabled]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      safeSetItem('aruu_projects_v1', JSON.stringify(projects));
    }, 500);
    return () => window.clearTimeout(timer);
  }, [projects]);

  // Audio WAV base64 data is huge; try full save, fall back to metadata-only when quota is hit.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const recent = audioHistory.slice(0, 20);
      if (safeSetItem('aruu_audio_history_v1', JSON.stringify(recent))) return;
      const slim = recent.map((item) => ({ ...item, wavBase64: undefined }));
      safeSetItem('aruu_audio_history_v1', JSON.stringify(slim));
    }, 450);
    return () => window.clearTimeout(timer);
  }, [audioHistory]);

  const coreValue = useMemo<AruuCoreValue>(
    () => ({
      activeTab,
      setActiveTab,
      activeFeature,
      setActiveFeature,
      theme,
      setTheme,
      applyThemePreset,
      identity,
      setIdentity,
      orb,
      setOrb,
      pet,
      setPet,
      providers,
      setProviders,
      activeProviderId,
      setActiveProviderId,
      studyMode,
      setStudyMode,
      audioHistory,
      setAudioHistory,
      orbSpeaking,
      setOrbSpeaking,
      orbThinking,
      setOrbThinking,
      orbListening,
      setOrbListening,
      petMood,
      petReaction,
      patPet,
      playWithPet,
      resetPetPosition,
    }),
    [
      activeTab,
      activeFeature,
      theme,
      applyThemePreset,
      identity,
      orb,
      pet,
      providers,
      activeProviderId,
      studyMode,
      audioHistory,
      orbSpeaking,
      orbThinking,
      orbListening,
      petMood,
      petReaction,
      patPet,
      playWithPet,
      resetPetPosition,
    ]
  );

  const chatValue = useMemo<ChatSessionsValue>(
    () => ({
      sessions,
      setSessions,
      activeSessionId,
      setActiveSessionId,
      projects,
      setProjects,
      activeProjectId,
      setActiveProjectId,
    }),
    [sessions, activeSessionId, projects, activeProjectId]
  );

  return (
    <AruuContext.Provider value={coreValue}>
      <ChatSessionsContext.Provider value={chatValue}>
        {children}
      </ChatSessionsContext.Provider>
    </AruuContext.Provider>
  );
}

export function useAruuCore() {
  const ctx = useContext(AruuContext);
  if (!ctx) throw new Error('useAruu must be used inside AruuProvider');
  return ctx;
}

export function useAruu(): AruuContextValue {
  const core = useContext(AruuContext);
  const chat = useContext(ChatSessionsContext);
  if (!core || !chat) throw new Error('useAruu must be used inside AruuProvider');
  return useMemo(() => ({ ...core, ...chat }), [core, chat]);
}
