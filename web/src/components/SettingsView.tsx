import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Download,
  Edit3,
  Loader2,
  Moon,
  Palette,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import { THEME_PRESETS, useAruu } from '../context/AruuContext';
import type { AiProviderConfig, ProviderKind } from '../types/aruu';
import { decryptApiKey, encryptApiKey, maskApiKey } from '../utils/crypto';
import { triggerDownload } from '../utils/audioWav';
import { APP_LOGO_CATALOG, resolveAppLogoUrl } from '../utils/appLogos';
import { DeviceAccessPanel } from './DeviceAccessPanel';

interface GeminiFreeModelInfo {
  id: string;
  label: string;
  badge: string;
  capability: string;
  chatSelectable?: boolean;
}

const GEMINI_FREE_MODELS: GeminiFreeModelInfo[] = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    badge: 'Chat · Code · Vision · Search',
    capability: 'Smart reasoning, live coding, photo/PDF analysis & web grounding',
    chatSelectable: true,
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    badge: 'Turbo · High Free Quota',
    capability: 'Ultra-fast everyday chat, coding & high-quota backup',
    chatSelectable: true,
  },
  {
    id: 'gemini-embedding-2',
    label: 'Gemini Embedding 2',
    badge: 'Vector Embeddings',
    capability: 'Generates semantic vector embeddings for search & memory',
  },
  {
    id: 'gemini-3.8-flash-lite-tts',
    label: 'Gemini 3.8 Flash Lite TTS',
    badge: 'Neural Speech WAV',
    capability: 'Low-latency natural voice synthesis (playable WAV output)',
  },
  {
    id: 'gemini-3.8-flash-tts',
    label: 'Gemini 3.8 Flash TTS',
    badge: 'Expressive Voice TTS',
    capability: 'Rich voice design & expressive dialogue synthesis (WAV output)',
  },
];

interface CustomApiPreset {
  id: string;
  label: string;
  providerName: string;
  kind: ProviderKind;
  format: 'openai' | 'anthropic' | 'custom';
  authType: 'bearer' | 'x-api-key' | 'api-key' | 'none';
  baseUrl: string;
  endpoint: string;
  model: string;
  customHeaders: string;
  customParams: string;
}

const CUSTOM_API_PRESETS: CustomApiPreset[] = [
  {
    id: 'openrouter',
    label: 'OpenRouter (Free & Pro)',
    providerName: 'OpenRouter',
    kind: 'custom',
    format: 'openai',
    authType: 'bearer',
    baseUrl: 'https://openrouter.ai/api/v1',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    model: 'meta-llama/llama-3.3-70b-instruct:free',
    customHeaders: '{"X-Title":"ARUU AI"}',
    customParams: '{}',
  },
  {
    id: 'groq',
    label: 'Groq (Ultra-Fast)',
    providerName: 'Groq AI',
    kind: 'openai',
    format: 'openai',
    authType: 'bearer',
    baseUrl: 'https://api.groq.com/openai/v1',
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    model: 'llama-3.3-70b-versatile',
    customHeaders: '{}',
    customParams: '{}',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    providerName: 'OpenAI',
    kind: 'openai',
    format: 'openai',
    authType: 'bearer',
    baseUrl: 'https://api.openai.com/v1',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    model: 'gpt-4o-mini',
    customHeaders: '{}',
    customParams: '{}',
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    providerName: 'Anthropic',
    kind: 'anthropic',
    format: 'anthropic',
    authType: 'x-api-key',
    baseUrl: 'https://api.anthropic.com/v1',
    endpoint: 'https://api.anthropic.com/v1/messages',
    model: 'claude-3-5-sonnet-latest',
    customHeaders: '{}',
    customParams: '{}',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    providerName: 'DeepSeek',
    kind: 'openai',
    format: 'openai',
    authType: 'bearer',
    baseUrl: 'https://api.deepseek.com',
    endpoint: 'https://api.deepseek.com/chat/completions',
    model: 'deepseek-chat',
    customHeaders: '{}',
    customParams: '{}',
  },
  {
    id: 'mistral',
    label: 'Mistral AI',
    providerName: 'Mistral',
    kind: 'openai',
    format: 'openai',
    authType: 'bearer',
    baseUrl: 'https://api.mistral.ai/v1',
    endpoint: 'https://api.mistral.ai/v1/chat/completions',
    model: 'mistral-small-latest',
    customHeaders: '{}',
    customParams: '{}',
  },
  {
    id: 'together',
    label: 'Together AI',
    providerName: 'Together AI',
    kind: 'openai',
    format: 'openai',
    authType: 'bearer',
    baseUrl: 'https://api.together.xyz/v1',
    endpoint: 'https://api.together.xyz/v1/chat/completions',
    model: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
    customHeaders: '{}',
    customParams: '{}',
  },
  {
    id: 'perplexity',
    label: 'Perplexity Sonar',
    providerName: 'Perplexity',
    kind: 'openai',
    format: 'openai',
    authType: 'bearer',
    baseUrl: 'https://api.perplexity.ai',
    endpoint: 'https://api.perplexity.ai/chat/completions',
    model: 'sonar',
    customHeaders: '{}',
    customParams: '{}',
  },
  {
    id: 'ollama',
    label: 'Local Ollama',
    providerName: 'Local Ollama',
    kind: 'local',
    format: 'openai',
    authType: 'none',
    baseUrl: 'http://localhost:11434/v1',
    endpoint: 'http://localhost:11434/v1/chat/completions',
    model: 'llama3.2',
    customHeaders: '{}',
    customParams: '{}',
  },
  {
    id: 'blank',
    label: 'Custom REST API',
    providerName: 'My Custom API',
    kind: 'custom',
    format: 'custom',
    authType: 'bearer',
    baseUrl: '',
    endpoint: 'https://',
    model: 'custom-model',
    customHeaders: '{}',
    customParams: '{}',
  },
];

interface GeminiModelTestResult {
  status: 'idle' | 'testing' | 'ok' | 'error';
  latencyMs?: number;
  preview?: string;
  error?: string;
  audioBase64?: string;
}

/** Models that are clearly not chat models (embeddings, speech, images, ...). */
const NON_CHAT_MODEL = /(embed|embedding|whisper|tts|audio|speech|image|dall|moderation|rerank|clip|vision-encoder)/i;

function pickBestModel(models: string[]): string {
  if (models.length === 0) return '';
  const chat = models.filter((m) => !NON_CHAT_MODEL.test(m));
  const pool = chat.length > 0 ? chat : models;
  const preferred = pool.find((m) =>
    /(chat|instruct|flash|pro|gpt|claude|llama|deepseek|qwen|mistral|gemini)/i.test(m)
  );
  return preferred || pool[0];
}

/** Builds a chat endpoint from a base URL so the user only needs to paste the base URL. */
function deriveEndpointFromBase(
  baseUrl: string,
  format: 'openai' | 'anthropic' | 'custom'
): string {
  const base = baseUrl.trim().replace(/\/+$/, '');
  if (!base) return '';
  if (/\/chat\/completions$/i.test(base) || /\/messages$/i.test(base)) return base;
  if (format === 'anthropic' || /anthropic\.com/i.test(base)) {
    return /\/v1$/i.test(base) ? `${base}/messages` : `${base}/v1/messages`;
  }
  if (/\/v1$/i.test(base)) return `${base}/chat/completions`;
  return `${base}/v1/chat/completions`;
}

function hostLabel(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url.replace(/^https?:\/\//i, '').split('/')[0] || 'Custom API';
  }
}

/** Cleans raw HTML error pages (Cloudflare/403) saved by older builds. */
function prettyProviderError(message: string): string {
  const text = String(message || '').trim();
  if (!text) return '';
  if (!/<\/?[a-z][\s\S]*>/i.test(text)) return text;
  try {
    const doc = new DOMParser().parseFromString(text, 'text/html');
    const title = doc.querySelector('title')?.textContent?.trim() || '';
    const bodyText = (doc.body?.textContent || '').replace(/\s+/g, ' ').trim();
    const snippet = (title || bodyText).slice(0, 160);
    return `${snippet || 'Upstream error page received.'} — Check API key, model and endpoint.`;
  } catch {
    return text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
  }
}

interface FreeApiEntry {
  id: string;
  name: string;
  note: string;
  baseUrl: string;
  chatEndpoint: string;
  modelsUrl: string;
  authType: 'bearer' | 'x-api-key' | 'api-key' | 'none';
  format: 'openai' | 'anthropic' | 'custom';
  defaultModel: string;
  keyUrl?: string;
  keyless?: boolean;
}

interface FreeApiTestState {
  key: string;
  models: string[];
  model: string;
  status: 'idle' | 'loading' | 'testing' | 'ok' | 'error';
  message: string;
  latencyMs?: number;
}

/**
 * Curated free-tier AI APIs. Every entry exposes a GET models link so the app can
 * auto-detect models; keys are only needed for chat on most of them.
 */
const FREE_API_CATALOG: FreeApiEntry[] = [
  {
    id: 'pollinations',
    name: 'Pollinations AI',
    note: 'No API key needed · anonymous free tier',
    baseUrl: 'https://text.pollinations.ai',
    chatEndpoint: 'https://text.pollinations.ai/openai',
    modelsUrl: 'https://text.pollinations.ai/models',
    authType: 'none',
    format: 'openai',
    defaultModel: 'openai',
    keyless: true,
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    note: 'Free ":free" models · key required for chat',
    baseUrl: 'https://openrouter.ai/api/v1',
    chatEndpoint: 'https://openrouter.ai/api/v1/chat/completions',
    modelsUrl: 'https://openrouter.ai/api/v1/models',
    authType: 'bearer',
    format: 'openai',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    keyUrl: 'https://openrouter.ai/keys',
  },
  {
    id: 'groq',
    name: 'Groq',
    note: 'Ultra-fast free tier · key required',
    baseUrl: 'https://api.groq.com/openai/v1',
    chatEndpoint: 'https://api.groq.com/openai/v1/chat/completions',
    modelsUrl: 'https://api.groq.com/openai/v1/models',
    authType: 'bearer',
    format: 'openai',
    defaultModel: 'llama-3.3-70b-versatile',
    keyUrl: 'https://console.groq.com/keys',
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    note: 'Free tier · key required',
    baseUrl: 'https://api.mistral.ai/v1',
    chatEndpoint: 'https://api.mistral.ai/v1/chat/completions',
    modelsUrl: 'https://api.mistral.ai/v1/models',
    authType: 'bearer',
    format: 'openai',
    defaultModel: 'mistral-small-latest',
    keyUrl: 'https://console.mistral.ai/api-keys',
  },
  {
    id: 'together',
    name: 'Together AI',
    note: 'Free models · key required',
    baseUrl: 'https://api.together.xyz/v1',
    chatEndpoint: 'https://api.together.xyz/v1/chat/completions',
    modelsUrl: 'https://api.together.xyz/v1/models',
    authType: 'bearer',
    format: 'openai',
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
    keyUrl: 'https://api.together.ai/settings/api-keys',
  },
  {
    id: 'huggingface',
    name: 'Hugging Face',
    note: 'Free inference credits · token required',
    baseUrl: 'https://router.huggingface.co/v1',
    chatEndpoint: 'https://router.huggingface.co/v1/chat/completions',
    modelsUrl: 'https://router.huggingface.co/v1/models',
    authType: 'bearer',
    format: 'openai',
    defaultModel: '',
    keyUrl: 'https://huggingface.co/settings/tokens',
  },
  {
    id: 'cerebras',
    name: 'Cerebras',
    note: 'Fast free tier · key required',
    baseUrl: 'https://api.cerebras.ai/v1',
    chatEndpoint: 'https://api.cerebras.ai/v1/chat/completions',
    modelsUrl: 'https://api.cerebras.ai/v1/models',
    authType: 'bearer',
    format: 'openai',
    defaultModel: 'llama-3.3-70b',
    keyUrl: 'https://cloud.cerebras.ai',
  },
  {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    note: 'Free credits · key required',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    chatEndpoint: 'https://integrate.api.nvidia.com/v1/chat/completions',
    modelsUrl: 'https://integrate.api.nvidia.com/v1/models',
    authType: 'bearer',
    format: 'openai',
    defaultModel: 'meta/llama-3.3-70b-instruct',
    keyUrl: 'https://build.nvidia.com',
  },
  {
    id: 'sambanova',
    name: 'SambaNova',
    note: 'Free tier · key required',
    baseUrl: 'https://api.sambanova.ai/v1',
    chatEndpoint: 'https://api.sambanova.ai/v1/chat/completions',
    modelsUrl: 'https://api.sambanova.ai/v1/models',
    authType: 'bearer',
    format: 'openai',
    defaultModel: 'Meta-Llama-3.3-70B-Instruct',
    keyUrl: 'https://cloud.sambanova.ai/apis',
  },
  {
    id: 'cohere',
    name: 'Cohere',
    note: 'Trial key · free rate limits',
    baseUrl: 'https://api.cohere.ai/compatibility/v1',
    chatEndpoint: 'https://api.cohere.ai/compatibility/v1/chat/completions',
    modelsUrl: 'https://api.cohere.ai/compatibility/v1/models',
    authType: 'bearer',
    format: 'openai',
    defaultModel: 'command-r-plus',
    keyUrl: 'https://dashboard.cohere.com/api-keys',
  },
];

/** Prefers a free model where the provider mixes free and paid models. */
function pickBestModelForEntry(entry: FreeApiEntry, models: string[]): string {
  if (entry.id === 'openrouter') {
    const free = models.filter((m) => /:free$/i.test(m));
    if (free.length > 0) return pickBestModel(free);
  }
  if (entry.defaultModel && models.includes(entry.defaultModel)) return entry.defaultModel;
  return pickBestModel(models);
}

export const SettingsView: React.FC = () => {
  const {
    identity,
    setIdentity,
    theme,
    setTheme,
    applyThemePreset,
    providers,
    setProviders,
    activeProviderId,
    setActiveProviderId,
    studyMode,
    setStudyMode,
    sessions,
    setSessions,
  } = useAruu();

  // Gemini Multi-Model Free Test Lab State
  const [geminiTestPrompt, setGeminiTestPrompt] = useState('Namaste! Reply briefly that ARUU AI test passed.');
  const [geminiTestResults, setGeminiTestResults] = useState<Record<string, GeminiModelTestResult>>({});
  const [testingAllGemini, setTestingAllGemini] = useState(false);

  // Custom Provider Form + Edit State
  const [editingProviderId, setEditingProviderId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState<ProviderKind>('openai');
  const [newBaseUrl, setNewBaseUrl] = useState('https://api.openai.com/v1');
  const [newEndpoint, setNewEndpoint] = useState('https://api.openai.com/v1/chat/completions');
  const [newModel, setNewModel] = useState('gpt-4o-mini');
  const [newFormat, setNewFormat] = useState<'openai' | 'anthropic' | 'custom'>('openai');
  const [newAuthType, setNewAuthType] = useState<'bearer' | 'x-api-key' | 'api-key' | 'none'>('bearer');
  const [newApiKey, setNewApiKey] = useState('');
  const [newHeaders, setNewHeaders] = useState('{}');
  const [newParams, setNewParams] = useState('{}');
  const [newTemp, setNewTemp] = useState(0.7);
  const [newMaxTokens, setNewMaxTokens] = useState(2048);
  const [newPriority, setNewPriority] = useState(3);
  const [detectedModels, setDetectedModels] = useState<string[]>([]);
  const [detectingModels, setDetectingModels] = useState(false);
  const [testingDraft, setTestingDraft] = useState(false);
  const [providerTestMsg, setProviderTestMsg] = useState<string | null>(null);
  const autoDetectSigRef = useRef('');
  const [freeApiStates, setFreeApiStates] = useState<Record<string, FreeApiTestState>>({});
  const [testingAllFree, setTestingAllFree] = useState(false);

  const patchFreeApi = (id: string, patch: Partial<FreeApiTestState>) => {
    setFreeApiStates((prev) => {
      const cur: FreeApiTestState =
        prev[id] || { key: '', models: [], model: '', status: 'idle', message: '' };
      return { ...prev, [id]: { ...cur, ...patch } };
    });
  };

  const handleFetchFreeApiModels = async (entry: FreeApiEntry): Promise<string[]> => {
    const key = (freeApiStates[entry.id]?.key || '').trim();
    if (!entry.keyless && !key) {
      patchFreeApi(entry.id, {
        status: 'error',
        message: 'API key required. Get a free key from the link, paste it and retry.',
      });
      return [];
    }
    patchFreeApi(entry.id, { status: 'loading', message: 'Fetching models from GET endpoint...' });
    try {
      const resp = await fetch('/api/providers/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: entry.baseUrl,
          endpoint: entry.chatEndpoint,
          apiKey: key,
          authType: entry.authType,
          customHeaders: {},
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
      const models: string[] = Array.isArray(data.models)
        ? data.models.filter((m: unknown): m is string => typeof m === 'string' && m.trim().length > 0)
        : [];
      const current = freeApiStates[entry.id]?.model || entry.defaultModel;
      const best = models.includes(current) ? current : pickBestModelForEntry(entry, models) || current;
      patchFreeApi(entry.id, {
        models,
        model: best,
        status: models.length > 0 ? 'idle' : 'error',
        message:
          models.length > 0
            ? `${models.length} models detected · selected ${best}`
            : 'The API did not list any models.',
      });
      return models;
    } catch (err) {
      patchFreeApi(entry.id, {
        status: 'error',
        message: err instanceof Error ? err.message : 'Model fetch failed',
      });
      return [];
    }
  };

  const handleTestFreeApi = async (entry: FreeApiEntry): Promise<boolean> => {
    const st = freeApiStates[entry.id];
    const key = (st?.key || '').trim();
    if (!entry.keyless && !key) {
      patchFreeApi(entry.id, { status: 'error', message: 'API key required for testing.' });
      return false;
    }
    let model = st?.model || entry.defaultModel;
    if (!model) {
      const models = await handleFetchFreeApiModels(entry);
      model = pickBestModelForEntry(entry, models);
      if (!model) return false;
    }
    patchFreeApi(entry.id, { status: 'testing', message: `Testing ${model}...` });
    try {
      const resp = await fetch('/api/providers/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: entry.chatEndpoint,
          format: entry.format,
          apiKey: key,
          authType: entry.authType,
          customHeaders: {},
          customParams: {},
          model,
          temperature: 0.2,
          maxTokens: 128,
          testOnly: true,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
      patchFreeApi(entry.id, {
        status: 'ok',
        latencyMs: data.latencyMs,
        message: `${data.latencyMs ?? 0}ms · ${String(data.text || 'OK').slice(0, 90)}`,
      });
      return true;
    } catch (err) {
      patchFreeApi(entry.id, {
        status: 'error',
        message: err instanceof Error ? err.message : 'Test failed',
      });
      return false;
    }
  };

  const handleTestAllFreeApis = async () => {
    if (testingAllFree) return;
    setTestingAllFree(true);
    try {
      for (const entry of FREE_API_CATALOG) {
        const key = (freeApiStates[entry.id]?.key || '').trim();
        if (!entry.keyless && !key) continue;
        await handleTestFreeApi(entry);
      }
    } finally {
      setTestingAllFree(false);
    }
  };

  const handleSaveFreeApiProvider = async (entry: FreeApiEntry) => {
    const st = freeApiStates[entry.id];
    const key = (st?.key || '').trim();
    if (!entry.keyless && !key) {
      patchFreeApi(entry.id, { status: 'error', message: 'API key required to save.' });
      return;
    }
    const model = st?.model || entry.defaultModel;
    const encryptedKey = key ? await encryptApiKey(key) : '';
    const item: AiProviderConfig = {
      id: `prov-free-${entry.id}-${Date.now()}`,
      providerName: entry.name,
      displayName: entry.name,
      kind: entry.format === 'anthropic' ? 'anthropic' : 'custom',
      baseUrl: entry.baseUrl,
      endpoint: entry.chatEndpoint,
      model,
      authType: entry.authType,
      format: entry.format,
      customHeaders: '{}',
      customParams: '{}',
      temperature: 0.7,
      maxTokens: 2048,
      streaming: false,
      priority: providers.length + 1,
      enabled: true,
      encryptedKey,
      maskedKey: key ? maskApiKey(key) : 'No Auth',
      status: 'untested',
    };
    setProviders((prev) => [...prev, item]);
    setProviderTestMsg(`${entry.name} saved as provider${model ? ` (${model})` : ''}.`);
  };

  const handleUseFreeApiInBuilder = (entry: FreeApiEntry) => {
    const st = freeApiStates[entry.id];
    setEditingProviderId(null);
    setNewName(entry.name);
    setNewKind('custom');
    setNewFormat(entry.format);
    setNewAuthType(entry.authType);
    setNewBaseUrl(entry.baseUrl);
    setNewEndpoint(entry.chatEndpoint);
    setNewModel(st?.model || entry.defaultModel);
    setNewApiKey(st?.key || '');
    setNewHeaders('{}');
    setNewParams('{}');
    setDetectedModels(st?.models || []);
    setProviderTestMsg(`${entry.name} loaded into the Custom API Builder below.`);
  };

  const handleCopyLink = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setProviderTestMsg(`Copied: ${text}`);
    } catch {
      setProviderTestMsg(`Copy failed. Link: ${text}`);
    }
  };

  const applyCustomPreset = (preset: CustomApiPreset) => {
    setEditingProviderId(null);
    setNewName(preset.providerName);
    setNewKind(preset.kind);
    setNewFormat(preset.format);
    setNewAuthType(preset.authType);
    setNewBaseUrl(preset.baseUrl);
    setNewEndpoint(preset.endpoint);
    setNewModel(preset.model);
    setNewHeaders(preset.customHeaders);
    setNewParams(preset.customParams);
    setDetectedModels([]);
    setProviderTestMsg(`Loaded ${preset.label} preset. Enter your API key (if required) and click Save or Test Draft.`);
  };

  const handleEditProvider = (prov: AiProviderConfig) => {
    setEditingProviderId(prov.id);
    setNewName(prov.displayName);
    setNewKind(prov.kind);
    setNewFormat(prov.format === 'gemini' ? 'custom' : prov.format);
    setNewAuthType(prov.authType);
    setNewBaseUrl(prov.baseUrl);
    setNewEndpoint(prov.endpoint);
    setNewModel(prov.model);
    setNewHeaders(prov.customHeaders || '{}');
    setNewParams(prov.customParams || '{}');
    setNewTemp(prov.temperature ?? 0.7);
    setNewMaxTokens(prov.maxTokens ?? 2048);
    setNewPriority(prov.priority ?? 3);
    setNewApiKey('');
    setDetectedModels([]);
    setProviderTestMsg(`Editing "${prov.displayName}". Leave API Key blank to keep existing saved key.`);
  };

  const handleAddProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    const base = newBaseUrl.trim();
    let endpoint = newEndpoint.trim();
    if (!endpoint || endpoint === 'https://') {
      endpoint = deriveEndpointFromBase(base, newFormat);
    }
    if (!endpoint) {
      setProviderTestMsg('Base URL ya full Endpoint URL dalo.');
      return;
    }
    const name = newName.trim() || hostLabel(base || endpoint);
    const autoModel =
      newModel.trim() ||
      (detectedModels.length > 0 ? pickBestModel(detectedModels) : '') ||
      (newFormat === 'anthropic' ? 'claude-3-5-sonnet-latest' : '');
    const encryptedKey = newApiKey.trim() ? await encryptApiKey(newApiKey) : '';

    if (editingProviderId) {
      setProviders((prev) =>
        prev.map((x) =>
          x.id === editingProviderId
            ? {
                ...x,
                providerName: name,
                displayName: name,
                kind: newKind,
                baseUrl: base,
                endpoint,
                model: autoModel,
                authType: newAuthType,
                format: newFormat,
                customHeaders: newHeaders || '{}',
                customParams: newParams || '{}',
                temperature: newTemp,
                maxTokens: newMaxTokens,
                priority: newPriority,
                encryptedKey: encryptedKey || x.encryptedKey,
                maskedKey: encryptedKey ? maskApiKey(newApiKey) : x.maskedKey,
              }
            : x
        )
      );
      setProviderTestMsg(`Updated custom provider "${name}".`);
      setEditingProviderId(null);
      setNewApiKey('');
      return;
    }

    const item: AiProviderConfig = {
      id: `prov-${Date.now()}`,
      providerName: name,
      displayName: name,
      kind: newKind,
      baseUrl: base,
      endpoint,
      model: autoModel,
      authType: newAuthType,
      format: newFormat,
      customHeaders: newHeaders || '{}',
      customParams: newParams || '{}',
      temperature: newTemp,
      maxTokens: newMaxTokens,
      streaming: false,
      priority: newPriority || providers.length + 1,
      enabled: true,
      encryptedKey,
      maskedKey: newApiKey.trim() ? maskApiKey(newApiKey) : newAuthType === 'none' ? 'No Auth' : 'Not Set',
      status: 'untested',
    };
    setProviders((prev) => [...prev, item]);
    setNewName('');
    setNewApiKey('');
    setProviderTestMsg(
      `Saved "${item.displayName}"${item.model ? ` with auto-selected model "${item.model}"` : ''}.`
    );
  };

  const handleTestSingleGeminiModel = async (modelId: string) => {
    setGeminiTestResults((prev) => ({
      ...prev,
      [modelId]: { status: 'testing' },
    }));
    try {
      const resp = await fetch('/api/ai/test-gemini-model', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: modelId, prompt: geminiTestPrompt }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${resp.status}`);
      }
      setGeminiTestResults((prev) => ({
        ...prev,
        [modelId]: {
          status: 'ok',
          latencyMs: data.latencyMs,
          preview: data.preview,
          audioBase64: data.audioBase64,
        },
      }));
    } catch (err) {
      setGeminiTestResults((prev) => ({
        ...prev,
        [modelId]: {
          status: 'error',
          error: err instanceof Error ? err.message : 'Test failed',
        },
      }));
    }
  };

  const handleTestAllGeminiModels = async () => {
    if (testingAllGemini) return;
    setTestingAllGemini(true);
    try {
      await Promise.all(GEMINI_FREE_MODELS.map((m) => handleTestSingleGeminiModel(m.id)));
    } finally {
      setTestingAllGemini(false);
    }
  };

  const handleDetectModels = async (override?: {
    baseUrl?: string;
    endpoint?: string;
    apiKey?: string;
    authType?: 'bearer' | 'x-api-key' | 'api-key' | 'none';
    headers?: string;
    auto?: boolean;
  }): Promise<string[]> => {
    const baseUrl = (override?.baseUrl ?? newBaseUrl).trim();
    const endpoint = (override?.endpoint ?? newEndpoint).trim();
    if ((!baseUrl && !endpoint) || detectingModels) return [];
    setDetectingModels(true);
    if (!override?.auto) setProviderTestMsg('Detecting models from provider endpoint...');
    try {
      let parsedHeaders: Record<string, string> = {};
      try {
        parsedHeaders = JSON.parse(override?.headers ?? newHeaders ?? '{}');
      } catch {
        parsedHeaders = {};
      }
      const authType = override?.authType ?? newAuthType;
      let effectiveKey = (override?.apiKey ?? newApiKey).trim();
      if (!effectiveKey && editingProviderId) {
        const existing = providers.find((p) => p.id === editingProviderId);
        if (existing?.encryptedKey) effectiveKey = await decryptApiKey(existing.encryptedKey);
      }
      const resp = await fetch('/api/providers/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl,
          endpoint,
          apiKey: effectiveKey,
          authType,
          customHeaders: parsedHeaders,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || 'Failed to detect models');
      const models: string[] = Array.isArray(data.models)
        ? data.models.filter((m: unknown): m is string => typeof m === 'string' && m.trim().length > 0)
        : [];
      setDetectedModels(models);

      // Fill the endpoint automatically from the base URL (nothing extra to type).
      setNewEndpoint((current) => {
        const cur = current.trim();
        if (!cur || cur === 'https://') {
          return deriveEndpointFromBase(baseUrl || endpoint, newFormat);
        }
        return current;
      });

      // Auto-select the best chat model when nothing valid is selected.
      if (models.length > 0) {
        setNewModel((current) => {
          const cur = current.trim();
          if (!cur || !models.includes(cur)) return pickBestModel(models);
          return current;
        });
      }
      setProviderTestMsg(
        models.length > 0
          ? `Detected ${models.length} model(s)${override?.auto ? ' automatically' : ''} and auto-selected the best one.`
          : 'Endpoint reachable but no model list was returned. Type the model name manually.'
      );
      return models;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Model auto-detection failed';
      setProviderTestMsg(override?.auto ? `Auto-detect: ${msg}` : msg);
      return [];
    } finally {
      setDetectingModels(false);
    }
  };

  // Auto-detect models as soon as a base URL (+ key or No Auth) is available, so
  // the user never has to fetch/select a model manually.
  useEffect(() => {
    const base = newBaseUrl.trim();
    if (!/^https?:\/\//i.test(base)) return;
    if (!newApiKey.trim() && newAuthType !== 'none' && !editingProviderId) return;
    const sig = [base, newAuthType, newApiKey.trim().length, newHeaders, editingProviderId || ''].join('|');
    if (autoDetectSigRef.current === sig) return;
    const timer = window.setTimeout(() => {
      autoDetectSigRef.current = sig;
      void handleDetectModels({ auto: true });
    }, 900);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newBaseUrl, newApiKey, newAuthType, newHeaders, editingProviderId]);

  // If the base URL host changes, the old endpoint is stale: re-derive it.
  useEffect(() => {
    const base = newBaseUrl.trim();
    if (!/^https?:\/\//i.test(base)) return;
    setNewEndpoint((current) => {
      const cur = current.trim();
      if (!cur || cur === 'https://') return deriveEndpointFromBase(base, newFormat);
      try {
        const baseHost = new URL(base).host;
        const endpointHost = new URL(cur).host;
        if (baseHost && endpointHost && baseHost !== endpointHost) {
          return deriveEndpointFromBase(base, newFormat);
        }
      } catch {
        /* keep the user's endpoint */
      }
      return current;
    });
  }, [newBaseUrl, newFormat]);

  const handleTestDraftProvider = async () => {
    const draftEndpoint =
      newEndpoint.trim() && newEndpoint.trim() !== 'https://'
        ? newEndpoint.trim()
        : deriveEndpointFromBase(newBaseUrl, newFormat);
    if (!draftEndpoint || testingDraft) return;
    setTestingDraft(true);
    setProviderTestMsg(`Testing draft "${newName || draftEndpoint}"...`);
    try {
      let parsedHeaders: Record<string, string> = {};
      try {
        parsedHeaders = JSON.parse(newHeaders || '{}');
      } catch {
        parsedHeaders = {};
      }
      let parsedParams: Record<string, unknown> = {};
      try {
        parsedParams = JSON.parse(newParams || '{}');
      } catch {
        parsedParams = {};
      }
      let effectiveKey = newApiKey.trim();
      if (!effectiveKey && editingProviderId) {
        const existing = providers.find((p) => p.id === editingProviderId);
        if (existing?.encryptedKey) effectiveKey = await decryptApiKey(existing.encryptedKey);
      }

      if (newKind === 'local') {
        const resp = await fetch(draftEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: newModel || 'llama3.2',
            messages: [{ role: 'user', content: 'Reply with OK' }],
          }),
        });
        if (!resp.ok) throw new Error(`Local HTTP ${resp.status}`);
        setProviderTestMsg(`Draft Local AI reachable (${draftEndpoint}).`);
        return;
      }

      const draftModel =
        newModel.trim() || (detectedModels.length > 0 ? pickBestModel(detectedModels) : '');
      const resp = await fetch('/api/providers/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: draftEndpoint,
          format: newFormat,
          apiKey: effectiveKey,
          authType: newAuthType,
          customHeaders: parsedHeaders,
          customParams: parsedParams,
          model: draftModel,
          temperature: newTemp,
          maxTokens: newMaxTokens,
          testOnly: true,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
      setProviderTestMsg(
        `Draft connected in ${data.latencyMs ?? 0}ms! Reply: "${String(data.text || 'OK').slice(0, 80)}"`
      );
    } catch (err) {
      setProviderTestMsg(`Draft test error: ${err instanceof Error ? err.message : 'Failed'}`);
    } finally {
      setTestingDraft(false);
    }
  };

  const handleAutoConfigureProvider = async (prov: AiProviderConfig) => {
    if (prov.kind === 'gemini' || prov.kind === 'local') return;
    setProviderTestMsg(`Auto-detecting models for ${prov.displayName}...`);
    try {
      const key = prov.encryptedKey ? await decryptApiKey(prov.encryptedKey) : '';
      let parsedHeaders: Record<string, string> = {};
      try {
        parsedHeaders = JSON.parse(prov.customHeaders || '{}');
      } catch {
        parsedHeaders = {};
      }
      const resp = await fetch('/api/providers/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: prov.baseUrl,
          endpoint: prov.endpoint,
          apiKey: key,
          authType: prov.authType,
          customHeaders: parsedHeaders,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || 'Model detection failed');
      const models: string[] = Array.isArray(data.models)
        ? data.models.filter((m: unknown): m is string => typeof m === 'string' && m.trim().length > 0)
        : [];
      if (models.length === 0) throw new Error('This API did not list any models.');
      const best = pickBestModel(models);
      setProviders((prev) =>
        prev.map((x) =>
          x.id === prov.id ? { ...x, model: best, lastError: undefined, status: 'untested' } : x
        )
      );
      setProviderTestMsg(
        `${prov.displayName}: ${models.length} models detected, "${best}" auto-selected. Tap Test to verify.`
      );
    } catch (err) {
      setProviderTestMsg(
        `${prov.displayName}: ${err instanceof Error ? err.message : 'Auto model selection failed'}`
      );
    }
  };

  const handleTestProvider = async (prov: AiProviderConfig) => {
    setProviderTestMsg(`Testing ${prov.displayName} (${prov.model || 'Auto'})...`);
    try {
      if (prov.kind === 'gemini') {
        const resp = await fetch('/api/ai/test-gemini-model', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: prov.model,
            prompt: 'Reply with OK',
          }),
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) throw new Error(data.error || 'Gemini test failed');
        setProviders((p) =>
          p.map((x) => (x.id === prov.id ? { ...x, status: 'ready', lastError: undefined } : x))
        );
        setProviderTestMsg(
          `${prov.displayName} (${prov.model}): Connected in ${data.latencyMs}ms — "${String(data.preview || 'OK').slice(0, 60)}"`
        );
      } else if (prov.kind === 'local') {
        const resp = await fetch(prov.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: prov.model,
            messages: [{ role: 'user', content: 'Reply with OK' }],
          }),
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        setProviders((p) =>
          p.map((x) => (x.id === prov.id ? { ...x, status: 'ready', lastError: undefined } : x))
        );
        setProviderTestMsg(`${prov.displayName}: Local endpoint reachable.`);
      } else {
        const key = prov.encryptedKey ? await decryptApiKey(prov.encryptedKey) : '';
        let parsedHeaders: Record<string, string> = {};
        try {
          parsedHeaders = JSON.parse(prov.customHeaders || '{}');
        } catch {
          parsedHeaders = {};
        }
        let parsedParams: Record<string, unknown> = {};
        try {
          parsedParams = JSON.parse(prov.customParams || '{}');
        } catch {
          parsedParams = {};
        }
        const resp = await fetch('/api/providers/proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            endpoint: prov.endpoint,
            format: prov.format,
            apiKey: key,
            authType: prov.authType,
            customHeaders: parsedHeaders,
            customParams: parsedParams,
            model: prov.model,
            temperature: prov.temperature,
            maxTokens: prov.maxTokens,
            testOnly: true,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error);
        setProviders((p) =>
          p.map((x) => (x.id === prov.id ? { ...x, status: 'ready', lastError: undefined } : x))
        );
        const tokenInfo = data.usage?.total_tokens ? ` · ${data.usage.total_tokens} tokens` : '';
        setProviderTestMsg(
          `${prov.displayName}: Connected in ${data.latencyMs ?? 0}ms${tokenInfo} — "${String(data.text || 'OK').slice(0, 60)}"`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connection failed';
      setProviders((p) =>
        p.map((x) => (x.id === prov.id ? { ...x, status: 'error', lastError: msg } : x))
      );
      setProviderTestMsg(`${prov.displayName}: ${msg}`);
    }
  };


  return (
    <div className="h-full w-full max-w-full overflow-y-auto overflow-x-hidden p-4 md:p-6">
      <div className="max-w-5xl mx-auto space-y-6 pb-12">
        {/* 1. Study Mode + Fast Quiz controls */}
        <section className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/10 via-transparent to-cyan-500/10 p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <BookOpen className="w-5 h-5 text-emerald-500 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-lg font-bold">Study Mode &amp; Fast Quiz</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Yahan se Study Mode ON/OFF karo — AI Chat me alag banner nahi aayega.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={studyMode}
              aria-label="Toggle Study Mode"
              onClick={() => setStudyMode((v) => !v)}
              className={`shrink-0 inline-flex items-center gap-2 pl-2 pr-1 py-1 rounded-full border text-xs font-bold transition-colors ${
                studyMode
                  ? 'border-emerald-500 bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-300 dark:border-white/15 text-slate-500 dark:text-slate-400'
              }`}
            >
              <span>{studyMode ? 'ON' : 'OFF'}</span>
              <span
                className={`relative w-9 h-5 rounded-full transition-colors ${
                  studyMode ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-white/15'
                }`}
              >
                <span
                  className="absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all"
                  style={{ left: studyMode ? '18px' : '2px' }}
                />
              </span>
            </button>
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <b>ON:</b> koi bhi question, topic ya photo/PDF bhejo — usi type ke clickable quiz (options, answer key, solution + shortcut) turant banenge.
            <br />
            <b>OFF:</b> normal AI Chat chalega; phir bhi &quot;quiz banao&quot; ya question paper paste karne par quiz ban jayega.
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
            <span className="px-2 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300">
              ⚡ Fast engine: Flash Lite + minimal thinking
            </span>
            <span className="px-2 py-1 rounded-lg bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300">
              🧠 Built-in skill: Fast Quiz Master
            </span>
            <span className="px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              📊 Live progress: kitne questions ready
            </span>
          </div>
        </section>

        {/* 2. App Name, Logo & AI Assistant Name Customization */}
        <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-5 space-y-4">
          <h2 className="text-lg font-bold">App Logo &amp; AI Assistant Identity</h2>

          {/* App Logo Photo Picker */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Choose App Logo Photo (applied to Sidebar, Header &amp; Browser Tab)
              </div>
              <label className="cursor-pointer px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-white/15 hover:border-pink-500/60 inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5 text-pink-500" />
                <span>Upload Custom Photo</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === 'string') {
                        setIdentity((prev) => ({
                          ...prev,
                          appLogoId: 'custom',
                          customLogoDataUrl: reader.result as string,
                        }));
                      }
                    };
                    reader.readAsDataURL(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {APP_LOGO_CATALOG.map((logo) => {
                const selected = (identity.appLogoId || 'cyber-a') === logo.id;
                return (
                  <button
                    key={logo.id}
                    type="button"
                    onClick={() => setIdentity((prev) => ({ ...prev, appLogoId: logo.id }))}
                    className={`p-3 rounded-2xl border text-left transition-colors flex items-center gap-3 ${
                      selected
                        ? 'border-pink-500 bg-pink-500/10'
                        : 'border-slate-200 dark:border-white/10 hover:border-pink-500/40'
                    }`}
                  >
                    <img
                      src={logo.url}
                      alt={logo.name}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-xl object-cover shrink-0 border border-white/15"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{logo.name}</div>
                      <div className="text-[10px] text-slate-500 truncate">{logo.subtitle}</div>
                    </div>
                  </button>
                );
              })}

              {identity.customLogoDataUrl && (
                <button
                  type="button"
                  onClick={() => setIdentity((prev) => ({ ...prev, appLogoId: 'custom' }))}
                  className={`p-3 rounded-2xl border text-left transition-colors flex items-center gap-3 ${
                    identity.appLogoId === 'custom'
                      ? 'border-pink-500 bg-pink-500/10'
                      : 'border-slate-200 dark:border-white/10 hover:border-pink-500/40'
                  }`}
                >
                  <img
                    src={resolveAppLogoUrl(identity)}
                    alt="Custom App Logo"
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-xl object-cover shrink-0 border border-white/15"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">Custom Photo</div>
                    <div className="text-[10px] text-slate-500 truncate">Uploaded icon</div>
                  </div>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Displayed App Name (Change Anytime)
              </label>
              <input
                type="text"
                value={identity.appDisplayName}
                onChange={(e) => setIdentity((i) => ({ ...i, appDisplayName: e.target.value }))}
                placeholder="ARUU AI"
                className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                AI Assistant Name (Change Anytime)
              </label>
              <input
                type="text"
                value={identity.assistantName}
                onChange={(e) => setIdentity((i) => ({ ...i, assistantName: e.target.value }))}
                placeholder="ARUU"
                className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Assistant Personality
              </label>
              <select
                value={identity.personality}
                onChange={(e) =>
                  setIdentity((i) => ({
                    ...i,
                    personality: e.target.value as typeof identity.personality,
                  }))
                }
                className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              >
                <option value="Futuristic & Concise" className="bg-white dark:bg-slate-900">Futuristic & Concise</option>
                <option value="Friendly Hinglish" className="bg-white dark:bg-slate-900">Friendly Hinglish</option>
                <option value="Senior Architect" className="bg-white dark:bg-slate-900">Senior Architect</option>
                <option value="Patient Teacher" className="bg-white dark:bg-slate-900">Patient Teacher</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Welcome Message
              </label>
              <input
                type="text"
                value={identity.welcomeMessage}
                onChange={(e) => setIdentity((i) => ({ ...i, welcomeMessage: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              Custom System Instructions
            </label>
            <textarea
              rows={2}
              value={identity.systemInstruction}
              onChange={(e) => setIdentity((i) => ({ ...i, systemInstruction: e.target.value }))}
              className="w-full p-3 rounded-xl text-xs bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
            />
          </div>
        </section>

        {/* 3. Customizable Theme Engine + Dark/Light Mode + Font & Chat Appearance */}
        <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Palette className="w-5 h-5 text-pink-500" />
              <h2 className="text-lg font-bold">Theme Engine & Dark/Light Mode</h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setTheme((t) => ({
                    ...t,
                    mode: 'light',
                    aiBubbleColor: '#ffffff',
                  }))
                }
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border ${
                  theme.mode === 'light'
                    ? 'bg-slate-900 text-white border-transparent'
                    : 'border-slate-200 dark:border-white/10'
                }`}
              >
                <Sun className="w-3.5 h-3.5" /> Light Mode
              </button>
              <button
                type="button"
                onClick={() =>
                  setTheme((t) => ({
                    ...t,
                    mode: 'dark',
                    aiBubbleColor: '#131320',
                  }))
                }
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border ${
                  theme.mode === 'dark'
                    ? 'bg-pink-600 text-white border-transparent'
                    : 'border-slate-200 dark:border-white/10'
                }`}
              >
                <Moon className="w-3.5 h-3.5" /> Dark Mode
              </button>
            </div>
          </div>

          {/* Preset Palettes */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            {THEME_PRESETS.map((preset) => {
              const active = theme.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyThemePreset(preset.id)}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    active
                      ? 'border-pink-500 ring-1 ring-pink-500'
                      : 'border-slate-200 dark:border-white/10 hover:border-pink-500/40'
                  }`}
                >
                  <div className="flex items-center gap-1 mb-2">
                    <span className="w-4 h-4 rounded-full" style={{ backgroundColor: preset.primaryColor }} />
                    <span className="w-4 h-4 rounded-full" style={{ backgroundColor: preset.secondaryColor }} />
                    <span className="w-4 h-4 rounded-full" style={{ backgroundColor: preset.accentColor }} />
                  </div>
                  <div className="text-[11px] font-semibold leading-tight">{preset.name}</div>
                </button>
              );
            })}
          </div>

          {/* Custom Color Pickers */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1">
            {[
              { label: 'Primary Color', key: 'primaryColor' as const },
              { label: 'Secondary Color', key: 'secondaryColor' as const },
              { label: 'Accent Color', key: 'accentColor' as const },
              { label: 'User Bubble', key: 'userBubbleColor' as const },
              { label: 'AI Bubble', key: 'aiBubbleColor' as const },
            ].map((item) => (
              <label
                key={item.key}
                className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs cursor-pointer"
              >
                <span>{item.label}</span>
                <input
                  type="color"
                  value={theme[item.key]}
                  onChange={(e) =>
                    setTheme((t) => ({
                      ...t,
                      presetId: 'custom',
                      [item.key]: e.target.value,
                    }))
                  }
                  className="w-7 h-7 rounded cursor-pointer bg-transparent border-0"
                />
              </label>
            ))}
          </div>

          {/* Typography & Chat Appearance */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 pt-2">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Font Family</label>
              <select
                value={theme.fontFamily}
                onChange={(e) =>
                  setTheme((t) => ({
                    ...t,
                    fontFamily: e.target.value as typeof theme.fontFamily,
                  }))
                }
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              >
                <option value="Plus Jakarta Sans" className="bg-white dark:bg-slate-900">Plus Jakarta Sans</option>
                <option value="Outfit" className="bg-white dark:bg-slate-900">Outfit</option>
                <option value="Manrope" className="bg-white dark:bg-slate-900">Manrope</option>
                <option value="DM Sans" className="bg-white dark:bg-slate-900">DM Sans</option>
                <option value="JetBrains Mono" className="bg-white dark:bg-slate-900">JetBrains Mono</option>
              </select>
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-500">Font Size</span>
                <span className="font-mono tabular-nums">{theme.fontSize}px</span>
              </div>
              <input
                type="range"
                min="13"
                max="18"
                value={theme.fontSize}
                onChange={(e) => setTheme((t) => ({ ...t, fontSize: Number(e.target.value) }))}
                className="w-full accent-pink-500"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-500">Bubble Roundness</span>
                <span className="font-mono tabular-nums">{theme.bubbleRadius}px</span>
              </div>
              <input
                type="range"
                min="8"
                max="24"
                value={theme.bubbleRadius}
                onChange={(e) => setTheme((t) => ({ ...t, bubbleRadius: Number(e.target.value) }))}
                className="w-full accent-blue-500"
              />
            </div>
            <div className="flex flex-col justify-center gap-2 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={theme.showTimestamps}
                  onChange={(e) => setTheme((t) => ({ ...t, showTimestamps: e.target.checked }))}
                  className="accent-pink-500"
                />
                Show Timestamps
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={theme.rgbEffects}
                  onChange={(e) => setTheme((t) => ({ ...t, rgbEffects: e.target.checked }))}
                  className="accent-pink-500"
                />
                RGB Neon Glow
              </label>
              <div className="inline-flex items-center gap-1.5 pt-1">
                <span className="text-slate-500 mr-0.5">UI Style</span>
                {(['futuristic', 'simple'] as const).map((styleOpt) => {
                  const selected = (theme.uiStyle || 'futuristic') === styleOpt;
                  return (
                    <button
                      key={styleOpt}
                      type="button"
                      onClick={() => setTheme((t) => ({ ...t, uiStyle: styleOpt }))}
                      className={`px-2 py-1 rounded-lg border text-[11px] font-medium ${
                        selected
                          ? 'border-pink-500 bg-pink-500/15 text-pink-500'
                          : 'border-slate-200 dark:border-white/10'
                      }`}
                    >
                      {styleOpt === 'futuristic' ? 'Futuristic' : 'Simple'}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 4. Multi-Provider AI & Custom API Configuration */}
        <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold">Multi-Provider AI & Custom API Manager</h2>
              <p className="text-xs text-slate-500">
                Built-in Google Gemini + Local AI + OpenAI/Anthropic/Custom REST endpoints with encrypted key storage and automatic priority fallback.
              </p>
            </div>
            <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0" />
          </div>

          {providerTestMsg && (
            <div className="p-3 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-300 text-xs">
              {providerTestMsg}
            </div>
          )}

          {/* Gemini Free Models Multi-Test Lab (All Free-Tier Gemini APIs + Live Benchmarker) */}
          {(() => {
            const gem = providers.find((p) => p.kind === 'gemini');
            if (!gem) return null;
            return (
              <div className="p-4 rounded-2xl border border-purple-500/35 bg-gradient-to-br from-purple-500/10 via-pink-500/5 to-blue-500/10 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-purple-500" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Gemini Free API Models & Live Multi-Test Lab (5 Free Models)
                    </h3>
                  </div>
                  <button
                    type="button"
                    disabled={testingAllGemini}
                    onClick={handleTestAllGeminiModels}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-purple-600 text-white hover:bg-purple-500 disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    {testingAllGemini ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Zap className="w-3.5 h-3.5" />
                    )}
                    {testingAllGemini ? 'Testing All...' : 'Test All 5 Free Models'}
                  </button>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300">
                  All free-tier Gemini models run on your own Gemini API key (set it from the gear icon in the header). Test any model below or switch your active AI Chat / Coding model in 1 tap:
                </p>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={geminiTestPrompt}
                    onChange={(e) => setGeminiTestPrompt(e.target.value)}
                    placeholder="Custom test prompt for Gemini free models..."
                    className="flex-1 px-3 py-2 rounded-xl text-xs bg-white/80 dark:bg-black/30 border border-slate-200 dark:border-white/10"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {GEMINI_FREE_MODELS.map((m) => {
                    const testState = geminiTestResults[m.id];
                    const isSelectedChat = m.chatSelectable && gem.model === m.id;
                    return (
                      <div
                        key={m.id}
                        className={`p-3 rounded-xl border bg-white/75 dark:bg-[#0d0d19]/75 space-y-2 ${
                          isSelectedChat
                            ? 'border-purple-500 ring-1 ring-purple-500/40'
                            : 'border-slate-200 dark:border-white/10'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-bold text-slate-900 dark:text-white">
                                {m.label}
                              </span>
                              <span className="text-[10px] font-mono text-purple-600 dark:text-purple-300">
                                ({m.id})
                              </span>
                            </div>
                            <div className="text-[11px] font-medium text-pink-600 dark:text-pink-300">
                              {m.badge}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {m.capability}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {m.chatSelectable && (
                              <button
                                type="button"
                                onClick={() => {
                                  setProviders((prev) =>
                                    prev.map((x) =>
                                      x.id === gem.id ? { ...x, model: m.id, enabled: true } : x
                                    )
                                  );
                                  setActiveProviderId(gem.id);
                                }}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                                  isSelectedChat
                                    ? 'bg-purple-600 text-white border-transparent'
                                    : 'border-slate-200 dark:border-white/10 hover:border-purple-500/50'
                                }`}
                              >
                                {isSelectedChat ? 'Active' : 'Use Model'}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={testState?.status === 'testing'}
                              onClick={() => handleTestSingleGeminiModel(m.id)}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-300 hover:bg-blue-500/20 inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              {testState?.status === 'testing' ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Play className="w-3 h-3" />
                              )}
                              Test
                            </button>
                          </div>
                        </div>

                        {testState && testState.status !== 'idle' && (
                          <div
                            className={`p-2 rounded-lg text-[11px] space-y-1.5 ${
                              testState.status === 'ok'
                                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25'
                                : testState.status === 'error'
                                  ? 'bg-red-500/10 text-red-600 dark:text-red-300 border border-red-500/25'
                                  : 'bg-slate-500/10 text-slate-500'
                            }`}
                          >
                            {testState.status === 'testing' && <span>Running live API test...</span>}
                            {testState.status === 'ok' && (
                              <>
                                <div className="flex items-center justify-between font-semibold">
                                  <span>Connected (Free Tier OK)</span>
                                  <span className="font-mono tabular-nums">{testState.latencyMs}ms</span>
                                </div>
                                {testState.preview && (
                                  <div className="text-slate-700 dark:text-slate-200 break-words">
                                    {testState.preview}
                                  </div>
                                )}
                                {testState.audioBase64 && (
                                  <audio
                                    controls
                                    src={`data:audio/wav;base64,${testState.audioBase64}`}
                                    className="w-full h-8 mt-1"
                                  />
                                )}
                              </>
                            )}
                            {testState.status === 'error' && (
                              <div className="break-words">{testState.error}</div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          <div className="space-y-2.5">
            {providers.map((prov) => {
              const isDefault = prov.id === activeProviderId;
              return (
                <div
                  key={prov.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0 flex-1 basis-[220px]">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <span>{prov.displayName}</span>
                      {prov.status === 'ready' && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      )}
                      {prov.status === 'error' && (
                        <span className="text-[10px] font-semibold text-red-500">Error</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      Model: {prov.model || 'Auto'} · Format: {prov.format} · Priority #{prov.priority} · Key: {prov.maskedKey || 'None'}
                    </div>
                    {prov.lastError && (
                      <div className="text-[11px] text-red-500">{prettyProviderError(prov.lastError)}</div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <label className="inline-flex items-center gap-1.5 mr-1">
                      <input
                        type="checkbox"
                        checked={prov.enabled}
                        onChange={(e) =>
                          setProviders((prev) =>
                            prev.map((x) =>
                              x.id === prov.id ? { ...x, enabled: e.target.checked } : x
                            )
                          )
                        }
                        className="accent-pink-500"
                      />
                      Enabled
                    </label>
                    <button
                      type="button"
                      onClick={() => setActiveProviderId(prov.id)}
                      className={`px-3 py-1.5 rounded-lg font-medium border ${
                        isDefault
                          ? 'bg-pink-500 text-white border-transparent'
                          : 'border-slate-200 dark:border-white/10'
                      }`}
                    >
                      {isDefault ? 'Default' : 'Set Default'}
                    </button>
                    {prov.kind !== 'gemini' && prov.kind !== 'local' && (
                      <button
                        type="button"
                        onClick={() => handleAutoConfigureProvider(prov)}
                        title="Fetch models from this API and auto-select the best one"
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 hover:border-blue-500/50 text-blue-500"
                      >
                        Auto Model
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleTestProvider(prov)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5"
                    >
                      Test
                    </button>
                    {prov.id !== 'builtin-gemini' && (
                      <button
                        type="button"
                        onClick={() => handleEditProvider(prov)}
                        aria-label={`Edit ${prov.displayName}`}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 hover:border-blue-500/50 text-blue-500"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {prov.id !== 'builtin-gemini' && prov.id !== 'local-ollama' && (
                      <button
                        type="button"
                        onClick={() => {
                          if (editingProviderId === prov.id) setEditingProviderId(null);
                          setProviders((prev) => prev.filter((x) => x.id !== prov.id));
                        }}
                        aria-label="Delete provider"
                        className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Custom API Presets + Add / Edit Custom API Provider Builder */}
          <form onSubmit={handleAddProvider} className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold">
                  {editingProviderId ? 'Edit Custom AI Provider' : 'Custom API Builder & Quick Presets'}
                </h3>
                <p className="text-xs text-slate-500">
                  Pick a 1-tap preset (OpenRouter, Groq, OpenAI, Claude, DeepSeek, Mistral, Together, Perplexity, Ollama) or enter any custom REST endpoint.
                </p>
              </div>
              {editingProviderId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingProviderId(null);
                    setNewName('');
                    setNewApiKey('');
                  }}
                  className="px-2.5 py-1 rounded-lg text-xs border border-slate-200 dark:border-white/10"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            {/* 1-Tap Custom API Presets */}
            <div className="flex flex-wrap gap-1.5">
              {CUSTOM_API_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyCustomPreset(preset)}
                  className="px-2.5 py-1.5 rounded-xl text-[11px] font-medium border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] hover:border-pink-500/60 hover:text-pink-500 transition-colors"
                >
                  + {preset.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Display Name (optional, auto from host)"
                className="px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              />
              <select
                value={newKind}
                onChange={(e) => {
                  const k = e.target.value as ProviderKind;
                  setNewKind(k);
                  if (k === 'anthropic') {
                    setNewFormat('anthropic');
                    setNewAuthType('x-api-key');
                    setNewBaseUrl('https://api.anthropic.com/v1');
                    setNewEndpoint('https://api.anthropic.com/v1/messages');
                    setNewModel('claude-3-5-sonnet-latest');
                  } else if (k === 'local') {
                    setNewFormat('openai');
                    setNewAuthType('none');
                    setNewBaseUrl('http://localhost:11434/v1');
                    setNewEndpoint('http://localhost:11434/v1/chat/completions');
                    setNewModel('llama3.2');
                  } else if (k === 'custom') {
                    setNewFormat('custom');
                    setNewAuthType('bearer');
                  } else {
                    setNewFormat('openai');
                    setNewAuthType('bearer');
                  }
                }}
                className="px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              >
                <option value="openai" className="bg-white dark:bg-slate-900">OpenAI-Compatible</option>
                <option value="anthropic" className="bg-white dark:bg-slate-900">Anthropic-Compatible</option>
                <option value="custom" className="bg-white dark:bg-slate-900">Custom REST API</option>
                <option value="local" className="bg-white dark:bg-slate-900">Local AI (Ollama / LM Studio)</option>
              </select>
              <select
                value={newFormat}
                onChange={(e) => setNewFormat(e.target.value as typeof newFormat)}
                aria-label="Request Format"
                className="px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              >
                <option value="openai" className="bg-white dark:bg-slate-900">Format: OpenAI Chat Completions</option>
                <option value="anthropic" className="bg-white dark:bg-slate-900">Format: Anthropic Messages</option>
                <option value="custom" className="bg-white dark:bg-slate-900">Format: Universal Custom JSON</option>
              </select>

              <input
                type="text"
                value={newBaseUrl}
                onChange={(e) => setNewBaseUrl(e.target.value)}
                placeholder="Base URL (e.g. https://api.groq.com/openai/v1)"
                className="px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              />
              <input
                type="text"
                value={newEndpoint}
                onChange={(e) => setNewEndpoint(e.target.value)}
                placeholder="Full API Endpoint (auto-filled from Base URL)"
                className="sm:col-span-2 px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              />

              <div className="sm:col-span-2 flex gap-2">
                <input
                  type="text"
                  value={newModel}
                  onChange={(e) => setNewModel(e.target.value)}
                  placeholder="Model (auto-selected from API)"
                  list="aruu-detected-models"
                  className="flex-1 px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
                />
                <datalist id="aruu-detected-models">
                  {detectedModels.map((id) => (
                    <option key={id} value={id} />
                  ))}
                </datalist>
                {newKind !== 'local' && (
                  <button
                    type="button"
                    disabled={detectingModels || (!newBaseUrl.trim() && !newEndpoint.trim())}
                    onClick={() => void handleDetectModels()}
                    className="px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 hover:border-blue-500/50 inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${detectingModels ? 'animate-spin' : ''}`} />
                    {detectingModels ? 'Detecting...' : 'Fetch Models'}
                  </button>
                )}
              </div>

              <input
                type="password"
                value={newApiKey}
                onChange={(e) => setNewApiKey(e.target.value)}
                placeholder={editingProviderId ? 'New API Key (optional)' : 'API Key (optional, No Auth ke liye khali)'}
                className="px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              />
            </div>

            <p className="text-[11px] text-slate-500">
              Sirf Base URL (aur zaroorat ho to API Key) dalo — model aur endpoint automatically detect ho
              jate hain. Key nahi hai to Auth type <strong>No Auth</strong> rakho.
            </p>

            {detectedModels.length > 0 && (
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 space-y-1.5">
                <div className="text-[11px] font-medium text-slate-500">
                  Detected Models (click to select):
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                  {detectedModels.map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setNewModel(id)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-mono border ${
                        newModel === id
                          ? 'border-pink-500 bg-pink-500/15 text-pink-500'
                          : 'border-slate-200 dark:border-white/10'
                      }`}
                    >
                      {id}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={newAuthType}
                onChange={(e) => setNewAuthType(e.target.value as typeof newAuthType)}
                className="px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              >
                <option value="bearer" className="bg-white dark:bg-slate-900">Authorization: Bearer</option>
                <option value="x-api-key" className="bg-white dark:bg-slate-900">Header: x-api-key</option>
                <option value="api-key" className="bg-white dark:bg-slate-900">Header: api-key</option>
                <option value="none" className="bg-white dark:bg-slate-900">No Auth</option>
              </select>
              <input
                type="text"
                value={newHeaders}
                onChange={(e) => setNewHeaders(e.target.value)}
                placeholder='Custom Headers JSON e.g. {"X-Title":"ARUU"}'
                className="px-3 py-2 rounded-xl text-xs font-mono bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              />
              <input
                type="text"
                value={newParams}
                onChange={(e) => setNewParams(e.target.value)}
                placeholder='Custom Params JSON e.g. {"top_p":0.9}'
                className="px-3 py-2 rounded-xl text-xs font-mono bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-2.5 rounded-xl border border-slate-200 dark:border-white/10">
                <div className="flex justify-between mb-1">
                  <span className="text-slate-500">Temperature</span>
                  <span className="font-mono tabular-nums">{newTemp.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1.5"
                  step="0.1"
                  value={newTemp}
                  onChange={(e) => setNewTemp(Number(e.target.value))}
                  className="w-full accent-pink-500"
                />
              </div>
              <label className="p-2.5 rounded-xl border border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
                <span className="text-slate-500">Max Tokens</span>
                <input
                  type="number"
                  min="128"
                  max="32768"
                  value={newMaxTokens}
                  onChange={(e) => setNewMaxTokens(Number(e.target.value) || 2048)}
                  className="w-24 px-2 py-1 rounded-lg bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-right font-mono"
                />
              </label>
              <label className="p-2.5 rounded-xl border border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
                <span className="text-slate-500">Fallback Priority</span>
                <input
                  type="number"
                  min="1"
                  max="20"
                  value={newPriority}
                  onChange={(e) => setNewPriority(Number(e.target.value) || 3)}
                  className="w-20 px-2 py-1 rounded-lg bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-right font-mono"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5"
                style={{ backgroundColor: theme.primaryColor }}
              >
                <Plus className="w-4 h-4" />
                {editingProviderId ? 'Update Custom Provider' : 'Save Custom Provider'}
              </button>
              <button
                type="button"
                disabled={testingDraft}
                onClick={handleTestDraftProvider}
                className="px-4 py-2 rounded-xl text-xs font-semibold border border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-300 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {testingDraft ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                Test Draft API
              </button>
            </div>
          </form>
        </section>

        {/* 4b. Free AI APIs Directory & Live Test Lab */}
        <section className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/8 via-transparent to-blue-500/8 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold">Free AI APIs Directory &amp; Live Test Lab</h2>
              <p className="text-xs text-slate-500">
                Popular free-tier APIs ke GET models link, automatic model detection aur 1-tap live
                test. Key ho to paste karo, warna &quot;Get free key&quot; link kholo.
              </p>
            </div>
            <button
              type="button"
              disabled={testingAllFree}
              onClick={() => void handleTestAllFreeApis()}
              className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              {testingAllFree ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Zap className="w-3.5 h-3.5" />
              )}
              {testingAllFree ? 'Testing...' : 'Test All (with keys)'}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {FREE_API_CATALOG.map((entry) => {
              const st = freeApiStates[entry.id];
              const busy = st?.status === 'loading' || st?.status === 'testing';
              return (
                <div
                  key={entry.id}
                  className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white/75 dark:bg-[#0d0d19]/75 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold">{entry.name}</span>
                        {entry.keyless && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 font-semibold">
                            No key
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">{entry.note}</div>
                    </div>
                    {entry.keyUrl && (
                      <a
                        href={entry.keyUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] font-medium text-pink-500 underline shrink-0"
                      >
                        Get free key
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 min-w-0">
                    <code className="flex-1 min-w-0 truncate text-[10px] font-mono px-2 py-1 rounded-lg bg-slate-100 dark:bg-black/30 border border-slate-200 dark:border-white/10">
                      GET {entry.modelsUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyLink(entry.modelsUrl)}
                      className="px-2 py-1 rounded-lg text-[10px] font-medium border border-slate-200 dark:border-white/10"
                    >
                      Copy
                    </button>
                  </div>

                  <div className="flex gap-1.5">
                    <input
                      type="password"
                      value={st?.key || ''}
                      onChange={(e) => patchFreeApi(entry.id, { key: e.target.value })}
                      disabled={entry.keyless}
                      placeholder={entry.keyless ? 'No key needed' : 'Paste API key'}
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-[11px] bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 disabled:opacity-60"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleFetchFreeApiModels(entry)}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-white/10 hover:border-blue-500/50 disabled:opacity-50"
                    >
                      Models
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleTestFreeApi(entry)}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 disabled:opacity-50"
                    >
                      Test
                    </button>
                  </div>

                  {st?.models && st.models.length > 0 && (
                    <select
                      value={st.model}
                      onChange={(e) => patchFreeApi(entry.id, { model: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-mono bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
                    >
                      {st.models.map((id) => (
                        <option key={id} value={id} className="bg-white dark:bg-slate-900">
                          {id}
                        </option>
                      ))}
                    </select>
                  )}

                  {st?.message && (
                    <div
                      className={`text-[11px] break-words ${
                        st.status === 'error'
                          ? 'text-red-500'
                          : st.status === 'ok'
                            ? 'text-emerald-600 dark:text-emerald-300'
                            : 'text-slate-500'
                      }`}
                    >
                      {st.message}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleUseFreeApiInBuilder(entry)}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-medium border border-slate-200 dark:border-white/10"
                    >
                      Use in Builder
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveFreeApiProvider(entry)}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-medium border border-pink-500/40 text-pink-500"
                    >
                      Save as Provider
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <p className="text-[11px] text-slate-500">
            Free quotas provider ke account ke hisaab se change hote hain. Jo provider list me nahi
            hai use neeche Custom API Builder se add karo.
          </p>
        </section>

        {/* 4c. Device Access, Screen Reading & RGB Island */}
        <section className="space-y-3">
          <DeviceAccessPanel />
        </section>

        {/* 5. Memory & Privacy Controls */}
        <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-5 space-y-3">
          <h2 className="text-lg font-bold">Memory & Privacy Controls</h2>
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={identity.memoryEnabled}
              onChange={(e) => setIdentity((i) => ({ ...i, memoryEnabled: e.target.checked }))}
              className="accent-pink-500"
            />
            Save persistent chat history & user memory locally
          </label>
          <textarea
            rows={2}
            value={identity.customMemoryNotes}
            onChange={(e) => setIdentity((i) => ({ ...i, customMemoryNotes: e.target.value }))}
            placeholder="Custom memory preferences (e.g., I prefer Kotlin & Hinglish explanations)..."
            className="w-full p-3 rounded-xl text-xs bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                const blob = new Blob([JSON.stringify(sessions, null, 2)], {
                  type: 'application/json',
                });
                triggerDownload(blob, 'aruu-chat-history.json');
              }}
              className="px-3.5 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10"
            >
              Export All Chats (JSON)
            </button>
            <button
              type="button"
              onClick={() =>
                setSessions([
                  {
                    id: `chat-${Date.now()}`,
                    title: 'New Conversation',
                    pinned: false,
                    updatedAt: Date.now(),
                    messages: [],
                  },
                ])
              }
              className="px-3.5 py-2 rounded-xl text-xs font-medium text-red-500 border border-red-500/30"
            >
              Clear Chat History
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
