import type { Quiz } from '../utils/quiz';

export type MainTab = 'assistant' | 'voice' | 'test' | 'features' | 'pdf' | 'settings';

export type FeatureModule =
  | 'autodev'
  | 'voice'
  | 'tinyasr'
  | 'vision'
  | 'links'
  | 'control'
  | 'orbs-pets'
  | 'sketch'
  | 'mcp'
  | 'mindmap'
  | 'fx';

export type ThemePresetId =
  | 'neon-pink-red'
  | 'cyber-purple-blue'
  | 'crimson-core'
  | 'golden-solar'
  | 'rainbow-rgb'
  | 'emerald-pulse'
  | 'obsidian-slate'
  | 'holo-hologram';

export interface ThemePreset {
  id: ThemePresetId;
  name: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  userBubbleColor: string;
  aiBubbleDark: string;
  aiBubbleLight: string;
  bgDark: string;
  bgLight: string;
}

export interface ThemeSettings {
  mode: 'dark' | 'light';
  presetId: ThemePresetId | 'custom';
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  userBubbleColor: string;
  aiBubbleColor: string;
  customBgDark: string;
  customBgLight: string;
  fontFamily: 'Outfit' | 'Plus Jakarta Sans' | 'Manrope' | 'DM Sans' | 'JetBrains Mono';
  fontSize: number; // 13..18
  bubbleRadius: number; // 10..24
  messageSpacing: number; // 10..24
  showTimestamps: boolean;
  animatedBackground: boolean;
  rgbEffects: boolean;
  uiStyle: 'futuristic' | 'simple';
}

export type AppLogoId = 'cyber-a' | 'quantum-orb' | 'cyber-fox' | 'custom';

export interface IdentitySettings {
  appDisplayName: string;
  assistantName: string;
  welcomeMessage: string;
  personality: 'Futuristic & Concise' | 'Friendly Hinglish' | 'Senior Architect' | 'Patient Teacher';
  systemInstruction: string;
  memoryEnabled: boolean;
  customMemoryNotes: string;
  appLogoId?: AppLogoId;
  customLogoDataUrl?: string;
}

export interface OrbSettings {
  selectedOrbId: number; // 1..10
  size: number; // 64..180
  speed: number; // 0.4..2.5
  glowEnabled: boolean;
  rotationEnabled: boolean;
  voiceReactive: boolean;
}

export type PetMood = 'idle' | 'happy' | 'playful';

export type AmbientEffectType =
  | 'snow'
  | 'snow-storm'
  | 'sakura'
  | 'autumn'
  | 'hearts'
  | 'neon-rain'
  | 'starlight'
  | 'fireflies'
  | 'bubbles';

export interface PetSettings {
  enabled: boolean;
  selectedPetId: number; // 1..10
  size: number; // 42..96
  speed: number; // 0.5..2.5
  snowfallEnabled: boolean;
  ambientEffect: AmbientEffectType;
  particlesEnabled: boolean;
  floatingBubbleEnabled: boolean;
  bubbleColor: string;
  bubbleOpacity: number; // 0.4..1
  posX: number; // 4..95 viewport %
  posY: number; // 8..92 viewport %
}

export type ProviderKind = 'gemini' | 'openai' | 'anthropic' | 'custom' | 'local';

export interface AiProviderConfig {
  id: string;
  providerName: string;
  displayName: string;
  kind: ProviderKind;
  baseUrl: string;
  endpoint: string;
  model: string;
  authType: 'bearer' | 'x-api-key' | 'api-key' | 'none';
  format: 'gemini' | 'openai' | 'anthropic' | 'custom';
  customHeaders: string; // JSON string
  customParams: string; // JSON string
  temperature: number;
  maxTokens: number;
  streaming: boolean;
  priority: number;
  enabled: boolean;
  encryptedKey?: string;
  maskedKey?: string;
  status?: 'ready' | 'untested' | 'error';
  lastError?: string;
}

export interface ChatSource {
  url: string;
  title?: string;
}

export interface ChatAttachment {
  name: string;
  mimeType: string;
  kind: 'image' | 'document';
  data: string; // base64
  previewUrl?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  sources?: ChatSource[];
  attachmentNames?: string[];
  providerUsed?: string;
  /** Clickable Study Mode quiz generated for this assistant message (persisted with chat). */
  quiz?: Quiz;
}

export interface ChatSession {
  id: string;
  title: string;
  pinned: boolean;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface ProjectFile {
  path: string;
  language: string;
  content: string;
}

export interface AutoDevProject {
  id: string;
  title: string;
  description: string;
  framework: string;
  entryFile: string;
  files: ProjectFile[];
  updatedAt: number;
}

export interface VoiceAudioItem {
  id: string;
  title: string;
  text: string;
  lang: 'hi-IN' | 'en-IN' | 'en-US';
  voiceName: string;
  createdAt: number;
  wavBase64?: string;
}
