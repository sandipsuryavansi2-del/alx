import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Code2,
  Columns2,
  Download,
  Eye,
  FolderPlus,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  Trash2,
  Wand2,
  Wrench,
} from 'lucide-react';
import { useAruu } from '../context/AruuContext';
import type { AiProviderConfig, AutoDevProject, ProjectFile } from '../types/aruu';
import { buildBundledSrcDoc } from './AutoDeveloperView';
import { triggerDownload } from '../utils/audioWav';
import { decryptApiKey } from '../utils/crypto';

interface LogEntry {
  id: string;
  role: 'user' | 'ai';
  text: string;
  tone?: 'info' | 'ok' | 'error';
}

const PRESET_PROMPTS: Array<{ label: string; prompt: string }> = [
  {
    label: '🌸 Sakura Tree (video jaisa)',
    prompt:
      'Glowing sakura tree growing out of code: seed glow → trunk & branches → dense luminous neon-green canopy → bloom → falling pink petals, orbiting 3D camera, glowing ground ring and moss tufts (like the viral live-code tree video).',
  },
  {
    label: '✨ Anime Aura Girl',
    prompt:
      'Anime style girl silhouette with long flowing hair, glowing aura, floating sakura petals and sparkles, animated with smooth Canvas 2D motion and a cinematic dark background.',
  },
  {
    label: '🌌 3D Neon Galaxy',
    prompt:
      'Neon 3D spiral galaxy with thousands of glowing particles rotating around a bright core, twinkling starfield and colorful nebula glow.',
  },
  {
    label: '🎆 Fireworks Festival',
    prompt:
      'Fireworks festival in a dark night sky: rockets launch, colorful particle fireworks burst and fade, with glowing reflections on water below.',
  },
  {
    label: '🧬 DNA Helix 3D',
    prompt:
      '3D rotating DNA double helix made of glowing cyan and magenta particles with connecting rungs, floating bokeh and depth of field.',
  },
  {
    label: '🪷 Blooming Lotus',
    prompt:
      'Blooming lotus flower with layered pink petals opening slowly, golden pollen particles rising, glowing water ripples and soft light rays.',
  },
  {
    label: '🌃 Cyberpunk Rain City',
    prompt:
      'Cyberpunk neon city skyline with animated rain, glowing windows, flying cars leaving light trails and a retro grid horizon.',
  },
  {
    label: '🦋 Butterfly Garden',
    prompt:
      'Glowing butterflies with animated flapping wings fluttering around each other and scattering luminous dust in a dark magical garden.',
  },
];

function pickEntry(files: ProjectFile[]): string {
  return (
    files.find((f) => f.path === 'index.html')?.path ||
    files.find((f) => /\.html?$/i.test(f.path))?.path ||
    files[0]?.path ||
    'index.html'
  );
}

function normalizeFiles(raw: unknown): ProjectFile[] {
  if (!Array.isArray(raw)) return [];
  const out: ProjectFile[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const path = typeof obj.path === 'string' ? obj.path.trim() : '';
    if (!path || seen.has(path)) continue;
    const content = typeof obj.content === 'string' ? obj.content : '';
    const language =
      typeof obj.language === 'string' && obj.language
        ? obj.language
        : path.split('.').pop() || 'txt';
    seen.add(path);
    out.push({ path, language, content });
  }
  return out;
}

function parseStreamedFiles(raw: string): { title: string; files: ProjectFile[] } {
  const titleMatch = raw.match(/<<<TITLE:([^\n>]+)>>>/);
  const fileHeaderRegex = /<<<FILE:([^|\n>]+)\|?([^>\n]*)>>>/g;
  const matches = Array.from(raw.matchAll(fileHeaderRegex));
  const files: ProjectFile[] = [];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const filePath = m[1].trim();
    const lang = m[2].trim() || filePath.split('.').pop() || 'txt';
    const startIdx = (m.index ?? 0) + m[0].length;
    const endTagIdx = raw.indexOf('<<<END>>>', startIdx);
    const nextIdx =
      i + 1 < matches.length
        ? (matches[i + 1].index ?? raw.length)
        : endTagIdx !== -1
          ? endTagIdx
          : raw.length;
    const content = raw
      .slice(startIdx, nextIdx)
      .replace(/^\r?\n/, '')
      .replace(/^```[a-zA-Z0-9_-]*\r?\n/, '')
      .replace(/\r?\n```$/, '');
    files.push({ path: filePath, language: lang, content });
  }
  return { title: titleMatch?.[1]?.trim() || '', files };
}

function isLimitError(msg: string): boolean {
  return /high demand|rate limit|quota|resource_exhausted|429|try again later|overloaded/i.test(msg);
}

function parseJsonObject(rawText: string): Record<string, unknown> | null {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return null;
  const tryParse = (text: string): Record<string, unknown> | null => {
    try {
      const value = JSON.parse(text) as unknown;
      return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };
  const direct = tryParse(cleaned);
  if (direct) return direct;
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  return tryParse(cleaned.slice(start, end + 1));
}

/** Full standalone HTML (all local CSS/JS inlined, no bridge script) for download. */
function buildStandaloneHtml(files: ProjectFile[], entryFile: string): string {
  const htmlFile =
    files.find((f) => f.path === entryFile) ||
    files.find((f) => f.path.endsWith('.html')) ||
    files[0];
  if (!htmlFile) return '';
  let html = htmlFile.content;
  const escapeInlineScript = (code: string) => code.replace(/<\/script/gi, '<\\/script');

  for (const file of files) {
    if (file.path.endsWith('.css')) {
      const baseName = file.path.split('/').pop() || file.path;
      const escaped = file.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const escapedBase = baseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const linkRegex = new RegExp(
        `<link[^>]+href=["'](?:\\.\\/|[^"']*\\/)?(?:${escaped}|${escapedBase})["'][^>]*>`,
        'gi'
      );
      if (linkRegex.test(html)) {
        html = html.replace(linkRegex, () => `<style>\n${file.content}\n</style>`);
      } else if (!html.includes(file.content)) {
        const styleTag = `<style>\n${file.content}\n</style>`;
        html = /<\/head>/i.test(html)
          ? html.replace(/<\/head>/i, () => `${styleTag}\n</head>`)
          : `${styleTag}\n${html}`;
      }
    }
  }

  for (const file of files) {
    if (file.path.endsWith('.js')) {
      const baseName = file.path.split('/').pop() || file.path;
      const escaped = file.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const escapedBase = baseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const scriptRegex = new RegExp(
        `<script[^>]+src=["'](?:\\.\\/|[^"']*\\/)?(?:${escaped}|${escapedBase})["'][^>]*><\\/script>`,
        'gi'
      );
      if (scriptRegex.test(html)) {
        html = html.replace(
          scriptRegex,
          () => `<script>\n${escapeInlineScript(file.content)}\n</script>`
        );
      } else if (!html.includes(file.content)) {
        const scriptTag = `<script>\n${escapeInlineScript(file.content)}\n</script>`;
        html = /<\/body>/i.test(html)
          ? html.replace(/<\/body>/i, () => `${scriptTag}\n</body>`)
          : `${html}\n${scriptTag}`;
      }
    }
  }
  return html;
}

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 42) || 'animation'
  );
}

const ANIMATION_STORAGE_KEY = 'aruu_ai_animation_v1';

interface SavedAnimation {
  files: ProjectFile[];
  title: string;
  log: LogEntry[];
  activeFilePath: string;
}

function loadSavedAnimation(): SavedAnimation | null {
  try {
    const raw = localStorage.getItem(ANIMATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedAnimation>;
    const files = normalizeFiles(parsed.files).filter((f) => f.content.trim().length > 0);
    if (files.length === 0) return null;
    const log = Array.isArray(parsed.log)
      ? (parsed.log as LogEntry[]).filter((e) => e && typeof e.text === 'string').slice(-14)
      : [];
    return {
      files,
      title: typeof parsed.title === 'string' ? parsed.title : '',
      log,
      activeFilePath:
        typeof parsed.activeFilePath === 'string' ? parsed.activeFilePath : pickEntry(files),
    };
  } catch {
    return null;
  }
}

const ANIMATION_RULES = `RULES (must follow):
- Pure visual animation only: ONE self-contained index.html with all CSS + JS inline. Canvas 2D (preferred) or WebGL. NO external libraries, CDNs, fonts, images, videos or network requests — it runs 100% offline in a sandboxed iframe.
- Full-bleed stage: html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#05060d} and a canvas filling the whole viewport. Responsive resize + devicePixelRatio aware; looks cinematic on a portrait phone AND desktop.
- Auto-plays on load, paints a visible first frame immediately, smooth requestAnimationFrame loop with delta-time, loops seamlessly, phone-friendly performance.
- NO website/app UI: no navbar, hero, cards, pricing/FAQ, headings, paragraphs, stats/HUD panels, stage/node/petal counters, logs or scrollbars. NO buttons/sliders/menus unless the user explicitly asks for controls.
- No localStorage/sessionStorage/cookies/alert/confirm/prompt. No placeholders or partial code.
- Output ONLY the required markers (<<<TITLE:...>>>, <<<DESCRIPTION:...>>>, <<<ENTRY:index.html>>>, <<<FILE:index.html|html>>> ... <<<END>>>) with raw code, no markdown fences.`;

interface AnimDiag {
  errors: string[];
  raf: number;
  lastRaf: number;
  rafStall: number;
  mutations: number;
  samples: number;
  paintBest: number;
  lastSig: number[] | null;
  staticTicks: number;
  canvases: number;
  glCanvases: number;
  otherCanvases: number;
  buttons: number;
  chrome: number;
  headings: number;
  statsLike: number;
  cssAnims: number;
  svgs: number;
  elapsed: number;
}

function createDiag(): AnimDiag {
  return {
    errors: [],
    raf: 0,
    lastRaf: -1,
    rafStall: 0,
    mutations: 0,
    samples: 0,
    paintBest: 0,
    lastSig: null,
    staticTicks: 0,
    canvases: 0,
    glCanvases: 0,
    otherCanvases: 0,
    buttons: 0,
    chrome: 0,
    headings: 0,
    statsLike: 0,
    cssAnims: 0,
    svgs: 0,
    elapsed: 0,
  };
}

function userAskedForUi(prompt: string): boolean {
  return /button|btn\b|control|click|tap\b|slider|menu|panel|hud|play\s*\/?\s*pause|pause button|toggle/i.test(
    prompt || ''
  );
}

function collectDiagIssues(d: AnimDiag, askedForUi: boolean): string[] {
  const issues: string[] = [];
  if (d.errors.length > 0) {
    issues.push(`Runtime errors: ${d.errors.slice(0, 3).join(' | ')}`);
  }
  if (d.samples >= 3) {
    const has2d = d.canvases - d.glCanvases - d.otherCanvases > 0;
    const domOrCss = d.mutations >= 4 || d.cssAnims > 0;
    if (has2d) {
      if (d.paintBest < 0.015 && !domOrCss) {
        issues.push('Preview canvas is blank/black — no visible artwork is being painted.');
      } else if (d.paintBest >= 0.015 && d.samples >= 4 && d.staticTicks >= 4 && !domOrCss) {
        issues.push('Animation preview looks frozen/static — canvas frames are not changing over time.');
      }
    } else if (d.glCanvases > 0) {
      if (d.samples >= 4 && d.rafStall >= 4 && !domOrCss) {
        issues.push('Animation loop is not running — requestAnimationFrame stalled on the WebGL canvas.');
      }
    } else if (d.canvases === 0 && d.samples >= 4 && !domOrCss) {
      issues.push('Preview has no running animation — no canvas, DOM motion or CSS animation detected.');
    }
  }
  if (!askedForUi) {
    const hasChrome = d.chrome > 0 || d.buttons >= 2 || d.headings > 0;
    const statsUi = d.statsLike >= 2 || (d.statsLike >= 1 && (d.chrome > 0 || d.buttons > 0 || d.headings > 0));
    if (hasChrome || statsUi) {
      const parts: string[] = [];
      if (d.chrome > 0) parts.push(`${d.chrome} nav/header/footer element(s)`);
      if (d.buttons >= 2 || (d.buttons > 0 && (d.chrome > 0 || d.statsLike > 0))) {
        parts.push(`${d.buttons} visible button(s)`);
      }
      if (d.headings > 0) parts.push(`${d.headings} heading(s)`);
      if (statsUi) parts.push(`${d.statsLike} HUD/stats/status text panel(s)`);
      issues.push(
        `Leftover website/app UI (${parts.join(', ')}) — a pure animation must be full-screen with no UI chrome, headings, counters or buttons.`
      );
    }
  }
  return issues;
}

export const AiAnimationView: React.FC = () => {
  const {
    theme,
    providers,
    activeProviderId,
    setActiveProviderId,
    setProjects,
    setActiveProjectId,
    setActiveTab,
    setActiveFeature,
  } = useAruu();

  const watchSeqRef = useRef(2);
  const watchTokenRef = useRef('anim-init');
  const diagRef = useRef<AnimDiag>(createDiag());
  const isGeneratingRef = useRef(false);
  const autoFixingRef = useRef(false);
  const autoFixAttemptsRef = useRef(0);
  const filesRef = useRef<ProjectFile[]>([]);
  const lastRequestRef = useRef('');
  const verifyTimerRef = useRef<number | null>(null);
  const autoFixRef = useRef<(token: string, manual: boolean) => Promise<void>>(async () => {});

  const [initialSaved] = useState<SavedAnimation | null>(() => loadSavedAnimation());
  const [input, setInput] = useState('');
  const [log, setLog] = useState<LogEntry[]>(() => initialSaved?.log || []);
  const [files, setFiles] = useState<ProjectFile[]>(() => initialSaved?.files || []);
  const [title, setTitle] = useState(() => initialSaved?.title || '');
  const [activeFilePath, setActiveFilePath] = useState(
    () => initialSaved?.activeFilePath || 'index.html'
  );
  const [previewDoc, setPreviewDoc] = useState(() => {
    if (!initialSaved || initialSaved.files.length === 0) return '';
    const token = `anim-${Date.now()}-init`;
    watchTokenRef.current = token;
    return buildBundledSrcDoc(initialSaved.files, pickEntry(initialSaved.files), {
      animationWatch: true,
      watchToken: token,
    });
  });
  filesRef.current = files;
  const [previewNonce, setPreviewNonce] = useState(1);
  const [isGenerating, setIsGenerating] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [viewMode, setViewMode] = useState<'split' | 'preview' | 'code'>('split');
  const [fullPreview, setFullPreview] = useState(false);
  const [copied, setCopied] = useState(false);
  const [diagIssues, setDiagIssues] = useState<string[]>([]);
  const [autoFixing, setAutoFixing] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const geminiCooldownUntilRef = useRef(0);
  const codeRef = useRef<HTMLPreElement | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const geminiProvider = useMemo(() => providers.find((p) => p.kind === 'gemini'), [providers]);
  const activeFile = useMemo(
    () => files.find((f) => f.path === activeFilePath) || files[0],
    [files, activeFilePath]
  );

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (verifyTimerRef.current !== null) {
        window.clearTimeout(verifyTimerRef.current);
        verifyTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    isGeneratingRef.current = isGenerating;
  }, [isGenerating]);

  // Preview watchdog diagnostics (only accepted while idle for the current preview token).
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const data = ev.data as Record<string, unknown> | null;
      if (!data || data.source !== 'aruu-anim-preview' || data.type !== 'stats') return;
      if (data.token !== watchTokenRef.current) return;
      if (isGeneratingRef.current || autoFixingRef.current) return;
      const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
      const diag = diagRef.current;
      const raf = num(data.raf);
      const mutations = num(data.mutations);
      const sig = Array.isArray(data.sig) ? (data.sig as unknown[]).map((v) => num(v)) : [];
      const prevSig = diag.lastSig;
      diag.raf = raf;
      diag.mutations = mutations;
      diag.samples += 1;
      diag.elapsed = num(data.elapsed);
      diag.paintBest = Math.max(diag.paintBest, num(data.paintBest), num(data.paint));
      diag.canvases = num(data.canvases);
      diag.glCanvases = num(data.glCanvases);
      diag.otherCanvases = num(data.otherCanvases);
      diag.buttons = num(data.buttons);
      diag.chrome = num(data.chrome);
      diag.headings = num(data.headings);
      diag.statsLike = num(data.statsLike);
      diag.cssAnims = num(data.cssAnims);
      diag.svgs = num(data.svgs);
      if (Array.isArray(data.errors)) {
        for (const e of data.errors as unknown[]) {
          const s = String(e == null ? '' : e).trim();
          if (s && !diag.errors.includes(s)) diag.errors.push(s);
        }
        if (diag.errors.length > 10) diag.errors = diag.errors.slice(-10);
      }
      if (sig.length > 0 && prevSig && prevSig.length === sig.length) {
        let maxDiff = 0;
        for (let i = 0; i < sig.length; i++) {
          const diff = Math.abs(sig[i] - prevSig[i]);
          if (diff > maxDiff) maxDiff = diff;
        }
        if (maxDiff === 0) diag.staticTicks += 1;
        else diag.staticTicks = 0;
      } else {
        diag.staticTicks = 0;
      }
      diag.lastSig = sig.length > 0 ? sig.slice() : prevSig;
      if (diag.samples >= 2) {
        if (raf <= diag.lastRaf && mutations < 4 && diag.cssAnims === 0) diag.rafStall += 1;
        else diag.rafStall = 0;
      }
      diag.lastRaf = raf;
      const issues = collectDiagIssues(diag, userAskedForUi(lastRequestRef.current));
      setDiagIssues((prev) =>
        prev.length === issues.length && prev.every((v, i) => v === issues[i]) ? prev : issues
      );
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Keep the last generated animation + chat across tab/app switches.
  useEffect(() => {
    if (isGenerating) return;
    try {
      if (files.length === 0) {
        localStorage.removeItem(ANIMATION_STORAGE_KEY);
      } else {
        const payload: SavedAnimation = {
          files,
          title,
          log: log.slice(-14),
          activeFilePath,
        };
        localStorage.setItem(ANIMATION_STORAGE_KEY, JSON.stringify(payload));
      }
    } catch {
      /* storage quota / unavailable: ignore */
    }
  }, [files, title, log, activeFilePath, isGenerating]);

  // While code streams, keep the newest streamed lines visible (like the video).
  useEffect(() => {
    if (!isGenerating || !codeRef.current) return;
    codeRef.current.scrollTop = codeRef.current.scrollHeight;
  }, [files, activeFilePath, isGenerating]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ block: 'end' });
  }, [log]);

  const pushLog = useCallback((role: LogEntry['role'], text: string, tone?: LogEntry['tone']) => {
    setLog((prev) => {
      const next = [...prev, { id: `l-${Date.now()}-${prev.length}`, role, text, tone }];
      return next.length > 30 ? next.slice(next.length - 30) : next;
    });
  }, []);

  const updateLogById = useCallback((id: string, text: string, tone?: LogEntry['tone']) => {
    setLog((prev) => prev.map((e) => (e.id === id ? { ...e, text, tone } : e)));
  }, []);

  const requestExternalProviderText = async (
    preferred: AiProviderConfig,
    sysPrompt: string,
    userPrompt: string,
    maxTokens = 8192
  ): Promise<string> => {
    if (preferred.kind === 'local') {
      const r = await fetch(preferred.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: preferred.model,
          messages: [
            { role: 'system', content: sysPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: preferred.temperature,
        }),
      });
      if (!r.ok) return '';
      const d = await r.json();
      return d.choices?.[0]?.message?.content || d.message?.content || '';
    }
    const apiKey = preferred.encryptedKey ? await decryptApiKey(preferred.encryptedKey) : '';
    let parsedHeaders: Record<string, string> = {};
    try {
      parsedHeaders = JSON.parse(preferred.customHeaders || '{}');
    } catch {
      parsedHeaders = {};
    }
    let parsedParams: Record<string, unknown> = {};
    try {
      parsedParams = JSON.parse(preferred.customParams || '{}');
    } catch {
      parsedParams = {};
    }
    const r = await fetch('/api/providers/proxy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpoint: preferred.endpoint,
        format: preferred.format,
        apiKey,
        authType: preferred.authType,
        customHeaders: parsedHeaders,
        customParams: parsedParams,
        model: preferred.model,
        systemInstruction: sysPrompt,
        messages: [{ role: 'user', content: userPrompt }],
        temperature: preferred.temperature,
        maxTokens: Math.max(maxTokens, preferred.maxTokens || maxTokens),
      }),
    });
    if (!r.ok) return '';
    const d = await r.json();
    return d.text || '';
  };

  const fallbackProviderChain = (): AiProviderConfig[] => {
    const seen = new Set<string>();
    const chain: AiProviderConfig[] = [];
    const sorted = [...providers]
      .filter((p) => p.enabled && p.kind !== 'gemini')
      .sort((a, b) => {
        const aActive = a.id === activeProviderId ? 0 : 1;
        const bActive = b.id === activeProviderId ? 0 : 1;
        if (aActive !== bActive) return aActive - bActive;
        return (a.priority || 99) - (b.priority || 99);
      });
    for (const p of sorted) {
      if (!seen.has(p.id)) {
        seen.add(p.id);
        chain.push(p);
      }
    }
    return chain;
  };

  const tryExternalAnimation = async (
    userPrompt: string,
    existingFiles: ProjectFile[]
  ): Promise<{ title: string; files: ProjectFile[] } | null> => {
    const candidates = fallbackProviderChain();
    if (candidates.length === 0) return null;
    const sysPrompt = `You are ARUU AI Animation Engine. Build or update a single self-contained live animation as index.html. ${ANIMATION_RULES} Return ONLY valid JSON with keys: title, description, framework, entryFile, files (array of {path, language, content}).`;
    const userMsg =
      existingFiles.length > 0
        ? `Request: ${userPrompt}\nExisting animation files (update them, return complete index.html):\n${JSON.stringify(existingFiles)}`
        : `Request: ${userPrompt}`;
    for (const preferred of candidates) {
      try {
        setStatusMessage(`Trying ${preferred.displayName} (${preferred.model || 'auto'})...`);
        const raw = await requestExternalProviderText(preferred, sysPrompt, userMsg, 8192);
        const parsed = parseJsonObject(raw);
        if (!parsed) continue;
        const parsedFiles = normalizeFiles(parsed.files).filter((f) => f.content.trim().length > 0);
        if (parsedFiles.length === 0) continue;
        setActiveProviderId(preferred.id);
        return {
          title: typeof parsed.title === 'string' ? parsed.title : 'AI Animation',
          files: parsedFiles,
        };
      } catch {
        // Next provider.
      }
    }
    return null;
  };

  const makePreviewDoc = useCallback((list: ProjectFile[]): string => {
    const entry = pickEntry(list);
    const seq = watchSeqRef.current++;
    const token = `anim-${Date.now()}-${seq}`;
    watchTokenRef.current = token;
    diagRef.current = createDiag();
    setDiagIssues([]);
    return buildBundledSrcDoc(list, entry, { animationWatch: true, watchToken: token });
  }, []);

  const clearVerifyTimer = useCallback(() => {
    if (verifyTimerRef.current !== null) {
      window.clearTimeout(verifyTimerRef.current);
      verifyTimerRef.current = null;
    }
  }, []);

  const applyFixedFiles = useCallback(
    (incoming: ProjectFile[]): boolean => {
      const valid = incoming.filter((f) => f.content.trim().length > 0);
      if (valid.length === 0) return false;
      let next = valid;
      // A pure animation lives in index.html; if a fix returned only helper files, merge them in.
      if (!valid.some((f) => /\.html?$/i.test(f.path))) {
        const merged = [...filesRef.current];
        for (const f of valid) {
          const i = merged.findIndex((m) => m.path === f.path);
          if (i >= 0) merged[i] = f;
          else merged.push(f);
        }
        next = merged;
      }
      const entry = pickEntry(next);
      const doc = makePreviewDoc(next);
      filesRef.current = next;
      setFiles(next);
      setActiveFilePath(entry);
      setPreviewDoc(doc);
      setPreviewNonce((n) => n + 1);
      return true;
    },
    [makePreviewDoc]
  );

  const scheduleVerify = (token: string, delay = 3900) => {
    clearVerifyTimer();
    verifyTimerRef.current = window.setTimeout(() => {
      verifyTimerRef.current = null;
      if (!token || watchTokenRef.current !== token) return;
      if (isGeneratingRef.current || autoFixingRef.current) return;
      void autoFixRef.current(token, false);
    }, delay);
  };

  const autoFixAnimation = async (token: string, manual: boolean) => {
    if (autoFixingRef.current || isGeneratingRef.current) return;
    if (!token || watchTokenRef.current !== token) return;
    const currentFiles = filesRef.current.filter((f) => f.content.trim().length > 0);
    if (currentFiles.length === 0) return;
    const askedUi = userAskedForUi(lastRequestRef.current);
    const issues = collectDiagIssues(diagRef.current, askedUi);
    if (!manual && issues.length === 0) return;
    if (!manual && autoFixAttemptsRef.current >= 2) return;
    if (manual) autoFixAttemptsRef.current = 0;

    autoFixingRef.current = true;
    setAutoFixing(true);
    clearVerifyTimer();
    const fixId = `l-${Date.now()}-fix`;
    setLog((prev) => [
      ...prev,
      {
        id: fixId,
        role: 'ai',
        text: manual
          ? '🔧 Auto-Fix chal raha hai — animation ko verify + polish kiya ja raha hai...'
          : '🔧 Preview check me problem mili — animation auto-fix ho rahi hai...',
        tone: 'info',
      },
    ]);
    setStatusMessage('🔧 Auto-fix chal raha hai...');

    const problemText =
      issues.length > 0
        ? issues.join('\n')
        : 'No hard failure detected, but polish and verify: pure full-screen auto-playing animation with zero website UI.';
    const instruction = [
      'Fix and polish this animation so it is a pure, full-screen, auto-playing visual with NO website/app UI.',
      lastRequestRef.current ? `Original user request: ${lastRequestRef.current}` : '',
      askedUi
        ? 'The user explicitly asked for controls, so only the minimal requested controls may stay.'
        : 'Remove ALL buttons, controls, headings, counters, stats/HUD panels, cards, navbars and text overlays.',
      'Keep all CSS and JS inline in index.html; make sure it runs offline, paints visible artwork immediately and the animation loop runs smoothly.',
    ]
      .filter(Boolean)
      .join(' ');

    try {
      let fixedFiles: ProjectFile[] = [];
      let summary = '';
      try {
        const resp = await fetch('/api/ai/fix-project', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            files: currentFiles,
            errors: issues.length > 0 ? issues : ['Manual Auto-Fix requested: verify and polish the animation.'],
            instruction,
            model: geminiProvider?.model || 'gemini-4-hydrogen',
            targetStack: 'web',
            mode: 'animation',
          }),
        });
        const raw = await resp.text();
        let parsed: { fixSummary?: string; files?: unknown; error?: string } = {};
        try {
          parsed = raw ? JSON.parse(raw) : {};
        } catch {
          parsed = {};
        }
        if (!resp.ok) throw new Error(parsed.error || `Auto-fix failed (HTTP ${resp.status})`);
        fixedFiles = normalizeFiles(parsed.files).filter((f) => f.content.trim().length > 0);
        summary = typeof parsed.fixSummary === 'string' ? parsed.fixSummary : '';
        if (fixedFiles.length === 0) throw new Error('AI did not return any fixed files.');
      } catch (nativeErr) {
        if ((nativeErr as Error).name === 'AbortError') throw nativeErr;
        const nativeMsg = nativeErr instanceof Error ? nativeErr.message : String(nativeErr);
        if (isLimitError(nativeMsg)) geminiCooldownUntilRef.current = Date.now() + 60_000;
        let fixedByFallback = false;
        for (const preferred of fallbackProviderChain()) {
          try {
            setStatusMessage(`🔧 Auto-fix (${preferred.displayName})...`);
            const sysPrompt = `You are ARUU AI Animation Debugger. Fix the provided live-code animation so it runs as a pure, full-screen, auto-playing visual with no website/app UI and no runtime errors. ${ANIMATION_RULES} Return ONLY valid JSON with keys fixSummary (string) and files (array of {path, language, content}) containing the COMPLETE updated files.`;
            const userMsg = `Problems:\n${problemText}\nInstruction: ${instruction}\nCurrent files:\n${JSON.stringify(currentFiles)}`;
            const raw = await requestExternalProviderText(preferred, sysPrompt, userMsg, 8192);
            const parsed = parseJsonObject(raw);
            const out = normalizeFiles(parsed?.files).filter((f) => f.content.trim().length > 0);
            if (out.length === 0) continue;
            fixedFiles = out;
            summary = typeof parsed?.fixSummary === 'string' ? parsed.fixSummary : '';
            setActiveProviderId(preferred.id);
            fixedByFallback = true;
            break;
          } catch {
            /* next provider */
          }
        }
        if (!fixedByFallback) throw nativeErr;
      }

      // The user may have started a new generation / reset while the fix was in flight.
      if (watchTokenRef.current !== token || isGeneratingRef.current) {
        setStatusMessage('Auto-fix skipped (naya generation chal raha hai)');
        return;
      }
      if (!applyFixedFiles(fixedFiles)) throw new Error('Auto-fix returned empty files.');
      autoFixAttemptsRef.current += 1;
      updateLogById(fixId, `🔧 Auto-fix apply ho gaya${summary ? `: ${summary}` : ''}`, 'ok');
      setStatusMessage('Auto-fix applied — preview dobara check ho raha hai...');
      pushLog('ai', '🔧 Auto-fix ne animation repair/polish kar di — preview verify ho raha hai.');
      if (autoFixAttemptsRef.current < 2) {
        scheduleVerify(watchTokenRef.current, 4200);
      } else {
        setStatusMessage('Auto-fix applied');
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : String(err);
      if (watchTokenRef.current === token) {
        updateLogById(fixId, `Auto-fix fail hua: ${msg}`, 'error');
        setStatusMessage('Auto-fix fail hua');
      }
    } finally {
      autoFixingRef.current = false;
      setAutoFixing(false);
    }
  };
  autoFixRef.current = autoFixAnimation;

  const finishFiles = useCallback(
    (incoming: ProjectFile[], incomingTitle: string, opts?: { verify?: boolean }) => {
      const valid = incoming.filter((f) => f.content.trim().length > 0);
      if (valid.length === 0) return false;
      const entry = pickEntry(valid);
      const doc = makePreviewDoc(valid);
      filesRef.current = valid;
      setFiles(valid);
      setActiveFilePath(entry);
      setTitle(incomingTitle || 'AI Animation');
      setPreviewDoc(doc);
      setPreviewNonce((n) => n + 1);
      if (opts?.verify) {
        autoFixAttemptsRef.current = 0;
        const token = watchTokenRef.current;
        clearVerifyTimer();
        verifyTimerRef.current = window.setTimeout(() => {
          verifyTimerRef.current = null;
          if (watchTokenRef.current !== token) return;
          if (isGeneratingRef.current || autoFixingRef.current) return;
          void autoFixRef.current(token, false);
        }, 3900);
      }
      return true;
    },
    [makePreviewDoc, clearVerifyTimer]
  );

  const runGeneration = async (rawPrompt: string) => {
    const userPrompt = rawPrompt.trim();
    if (!userPrompt || isGenerating) return;
    if (abortRef.current) {
      try {
        abortRef.current.abort();
      } catch {
        /* ignore */
      }
    }

    const existing = files.filter((f) => f.content.trim().length > 0);
    const isFollowUp = existing.length > 0;
    const hadPrevious = existing.length > 0;
    const previousTitle = title;
    const previousActiveFile = activeFilePath;
    clearVerifyTimer();
    autoFixAttemptsRef.current = 0;
    lastRequestRef.current = userPrompt;
    watchTokenRef.current = '';
    isGeneratingRef.current = true;
    setInput('');
    pushLog('user', userPrompt);
    const statusId = `l-${Date.now()}-status`;
    setLog((prev) => [
      ...prev,
      {
        id: statusId,
        role: 'ai',
        text: isFollowUp ? 'Existing animation update kar raha hoon...' : 'Animation code likhna shuru...',
        tone: 'info',
      },
    ]);
    setStatusMessage('AI animation code stream kar raha hai...');
    setIsGenerating(true);
    setFiles([]);
    setPreviewDoc('');
    setTitle('');
    setViewMode('split');

    const controller = new AbortController();
    abortRef.current = controller;

    const restorePrevious = (statusText: string, tone: LogEntry['tone'] = 'error'): boolean => {
      if (!hadPrevious) return false;
      const entry = existing.some((f) => f.path === previousActiveFile)
        ? previousActiveFile
        : pickEntry(existing);
      const doc = makePreviewDoc(existing);
      filesRef.current = existing;
      setFiles(existing);
      setActiveFilePath(entry);
      setTitle(previousTitle || 'AI Animation');
      setPreviewDoc(doc);
      setPreviewNonce((n) => n + 1);
      updateLogById(statusId, statusText, tone);
      setStatusMessage('Previous animation restored');
      return true;
    };

    let accumulated = '';
    let streamTitle = '';
    const finalHolder: { project: { title?: string; files?: ProjectFile[] } | null } = {
      project: null,
    };
    let latestPartial: ProjectFile[] = [];
    let previewTimer: number | null = null;
    let pendingPreview: ProjectFile[] | null = null;
    let lastPreviewAt = 0;

    const applyPreviewNow = () => {
      previewTimer = null;
      if (!pendingPreview || pendingPreview.length === 0) return;
      const html = makePreviewDoc(pendingPreview);
      if (html) setPreviewDoc(html);
      lastPreviewAt = performance.now();
    };
    const schedulePreview = (partialFiles: ProjectFile[]) => {
      pendingPreview = partialFiles;
      const wait = Math.max(0, 900 - (performance.now() - lastPreviewAt));
      if (wait <= 0) {
        if (previewTimer !== null) {
          window.clearTimeout(previewTimer);
          previewTimer = null;
        }
        applyPreviewNow();
      } else if (previewTimer === null) {
        previewTimer = window.setTimeout(applyPreviewNow, wait);
      }
    };

    const buildFullPrompt = (): string => {
      const head = `Create or update a jaw-dropping, loopable LIVE CODE ANIMATION.
USER REQUEST: ${userPrompt}`;
      const follow = isFollowUp
        ? `\nThis is an UPDATE to the existing animation. Keep everything that already works and apply the requested change; return the COMPLETE updated index.html.`
        : '';
      return `${head}${follow}\n\n${ANIMATION_RULES}`;
    };

    const runStreamingGemini = async () => {
      const geminiEnabled = providers.some((p) => p.kind === 'gemini' && p.enabled);
      const coolingDown = Date.now() < geminiCooldownUntilRef.current;
      const hasBackup = fallbackProviderChain().length > 0;
      if (!geminiEnabled || (coolingDown && hasBackup)) {
        throw new Error(
          coolingDown
            ? 'Gemini limit/cooldown active, switching to another provider...'
            : 'Gemini provider is disabled.'
        );
      }
      const resp = await fetch('/api/ai/generate-project', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          prompt: buildFullPrompt(),
          targetStack: 'web',
          existingFiles: isFollowUp ? existing : [],
          stream: true,
          mode: 'animation',
          model: geminiProvider?.model || 'gemini-4-hydrogen',
        }),
      });
      if (!resp.ok || !resp.body) {
        const errJson = await resp.json().catch(() => ({}));
        throw new Error(errJson.error || `HTTP ${resp.status}`);
      }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() || '';
        for (const chunk of chunks) {
          if (!chunk.startsWith('data: ')) continue;
          let payload: {
            type?: string;
            text?: string;
            project?: { title?: string; files?: ProjectFile[] };
            error?: string;
          };
          try {
            payload = JSON.parse(chunk.slice(6));
          } catch {
            continue;
          }
          if (payload.type === 'delta' && payload.text) {
            accumulated += payload.text;
            const partial = parseStreamedFiles(accumulated);
            if (partial.title) {
              streamTitle = partial.title;
              setTitle(partial.title);
            }
            if (partial.files.length > 0) {
              latestPartial = partial.files;
              setFiles(partial.files);
              const newest = partial.files[partial.files.length - 1];
              if (newest?.path) setActiveFilePath(newest.path);
              schedulePreview(partial.files);
            }
          } else if (payload.type === 'done' && payload.project) {
            finalHolder.project = payload.project;
          } else if (payload.type === 'error') {
            throw new Error(payload.error || 'Animation generation failed.');
          }
        }
      }
    };

    try {
      let failureMsg = '';
      try {
        await runStreamingGemini();
      } catch (streamErr) {
        if ((streamErr as Error).name === 'AbortError') {
          if (latestPartial.length > 0) {
            finishFiles(latestPartial, streamTitle || 'AI Animation');
            updateLogById(statusId, 'Generation stop ho gayi — partial code rakha hai.', 'info');
          } else if (!restorePrevious('Generation stop ho gayi — previous animation wapas aa gayi.', 'info')) {
            updateLogById(statusId, 'Generation stop ho gayi.', 'info');
          }
          setStatusMessage('Stopped');
          return;
        }
        failureMsg = streamErr instanceof Error ? streamErr.message : String(streamErr);
        if (isLimitError(failureMsg)) {
          geminiCooldownUntilRef.current = Date.now() + 60_000;
        }
        updateLogById(statusId, 'Gemini fail hua — doosra provider try kar raha hoon...', 'info');
        const fallback = await tryExternalAnimation(userPrompt, existing);
        if (fallback) {
          const ok = finishFiles(fallback.files, fallback.title, { verify: true });
          if (ok) {
            updateLogById(statusId, `✅ ${fallback.title || 'Animation'} ready (${fallback.files.length} file).`, 'ok');
            setStatusMessage('Live preview ready');
            pushLog('ai', 'Live code + preview upar update ho gaye. Koi aur change chahiye toh bas bolo!');
            return;
          }
        }
      }

      // Prefer final structured project, fallback to marker parsing of the raw stream.
      let resolvedFiles = normalizeFiles(finalHolder.project?.files).filter(
        (f) => f.content.trim().length > 0
      );
      let resolvedTitle = finalHolder.project?.title || streamTitle;
      if (resolvedFiles.length === 0 && accumulated.trim()) {
        const partial = parseStreamedFiles(accumulated);
        resolvedFiles = partial.files.filter((f) => f.content.trim().length > 0);
        if (partial.title) resolvedTitle = partial.title;
      }
      if (resolvedFiles.length === 0 && latestPartial.length > 0) {
        resolvedFiles = latestPartial.filter((f) => f.content.trim().length > 0);
      }
      if (resolvedFiles.length === 0) {
        // Last chance: enabled external providers.
        const fallback = await tryExternalAnimation(userPrompt, existing);
        if (fallback) {
          const ok = finishFiles(fallback.files, fallback.title, { verify: true });
          if (ok) {
            updateLogById(statusId, `✅ ${fallback.title || 'Animation'} ready.`, 'ok');
            setStatusMessage('Live preview ready');
            return;
          }
        }
        const noResultMsg =
          failureMsg ||
          'Animation generate nahi hui. Settings me AI provider/key check karo aur dobara try karo.';
        if (restorePrevious(`❌ ${noResultMsg} — previous animation restore kar di.`, 'error')) {
          return;
        }
        throw new Error(noResultMsg);
      }

      const ok = finishFiles(resolvedFiles, resolvedTitle || 'AI Animation', { verify: true });
      if (!ok) {
        if (restorePrevious('❌ Koi valid code file generate nahi hui — previous animation restore kar di.', 'error')) {
          return;
        }
        throw new Error('Koi valid code file generate nahi hui. Dobara try karo.');
      }
      updateLogById(statusId, `✅ ${resolvedTitle || 'AI Animation'} ready — live preview chal raha hai.`, 'ok');
      setStatusMessage('Live preview ready — auto-check chal raha hai...');
      pushLog(
        'ai',
        'Aur kuch change karna ho (colors, speed, petals, camera...) toh seedha likho — main live code update kar dunga.'
      );
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        updateLogById(statusId, 'Generation stop ho gayi.', 'info');
        setStatusMessage('Stopped');
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        if (!restorePrevious(`❌ ${msg} — previous animation restore kar di.`, 'error')) {
          updateLogById(statusId, `❌ ${msg}`, 'error');
          setStatusMessage('Error');
        }
      }
    } finally {
      if (previewTimer !== null) {
        window.clearTimeout(previewTimer);
        previewTimer = null;
      }
      if (abortRef.current === controller) abortRef.current = null;
      isGeneratingRef.current = false;
      setIsGenerating(false);
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleNew = () => {
    abortRef.current?.abort();
    clearVerifyTimer();
    watchTokenRef.current = '';
    diagRef.current = createDiag();
    autoFixAttemptsRef.current = 0;
    lastRequestRef.current = '';
    filesRef.current = [];
    setDiagIssues([]);
    setFiles([]);
    setPreviewDoc('');
    setTitle('');
    setLog([]);
    setInput('');
    setStatusMessage('');
    setActiveFilePath('index.html');
    setTimeout(() => inputRef.current?.focus(), 30);
  };

  const handleCopyCode = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };

  const handleDownloadHtml = () => {
    if (files.length === 0) return;
    const html = buildStandaloneHtml(files, pickEntry(files));
    if (!html) return;
    triggerDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), `${slugify(title || 'ai-animation')}.html`);
  };

  const handleOpenInAutoDev = () => {
    if (files.length === 0) return;
    const entry = pickEntry(files);
    const proj: AutoDevProject = {
      id: `proj-${Date.now()}`,
      title: title || 'AI Animation',
      description: 'Live-code animation generated in ARUU AI Animation Studio',
      framework: 'HTML / CSS / JS · AI Animation',
      entryFile: entry,
      files,
      updatedAt: Date.now(),
    };
    setProjects((prev) => [proj, ...prev]);
    setActiveProjectId(proj.id);
    setActiveFeature('autodev');
    setActiveTab('features');
  };

  const replayPreview = () => setPreviewNonce((n) => n + 1);

  const previewPane = (
    <div className="relative w-full h-full bg-black overflow-hidden">
      {previewDoc ? (
        <iframe
          key={previewNonce}
          title="AI live animation preview"
          sandbox="allow-scripts"
          srcDoc={previewDoc}
          className="w-full h-full border-0 bg-black"
        />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-5 py-6 gap-2.5 bg-[radial-gradient(ellipse_at_center,#1a1030_0%,#05050c_72%)]">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center text-white shadow-lg"
            style={{
              background: `linear-gradient(135deg, ${theme.primaryColor}, ${theme.secondaryColor})`,
            }}
          >
            {isGenerating ? (
              <Loader2 className="w-7 h-7 animate-spin" />
            ) : (
              <Wand2 className="w-7 h-7" />
            )}
          </div>
          <div className="text-sm font-bold text-white">
            {isGenerating ? 'AI animation bana raha hai...' : 'Kuch bhi bolo — live animation ban jayegi'}
          </div>
          <div className="text-[11px] text-white/60 max-w-xs leading-relaxed">
            {isGenerating
              ? 'Code neeche live stream ho raha hai aur preview turant update hoga.'
              : 'AI code likhega (live dikhega) aur wahi code se animation chalegi — sakura tree, anime aura, galaxy, fireworks...'}
          </div>
          {!isGenerating && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1 text-[10px] text-white/55">
              <span className="px-2 py-0.5 rounded-full border border-white/15">Live code</span>
              <span className="px-2 py-0.5 rounded-full border border-white/15">Live preview</span>
              <span className="px-2 py-0.5 rounded-full border border-white/15">100% offline HTML/CSS/JS</span>
            </div>
          )}
        </div>
      )}
      {isGenerating && previewDoc && (
        <div className="absolute top-2 left-2 inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-black/70 backdrop-blur text-[10px] font-mono text-emerald-300 border border-emerald-400/30">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          LIVE
        </div>
      )}
      {!isGenerating && !autoFixing && previewDoc && diagIssues.length > 0 && (
        <div
          className="absolute top-2 right-2 max-w-[70%] inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-amber-950/80 backdrop-blur text-[10px] font-semibold text-amber-200 border border-amber-400/40"
          title={diagIssues.join('\n')}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
          <span className="truncate">Preview issue — Auto-Fix try karo</span>
        </div>
      )}
      {autoFixing && (
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/80 backdrop-blur text-[10px] font-semibold text-amber-200 border border-amber-400/40 whitespace-nowrap">
          <Wrench className="w-3 h-3 animate-spin" />
          Auto-fix chal raha hai — animation repair ho rahi hai...
        </div>
      )}
    </div>
  );

  const codePane = (
    <div className="flex flex-col h-full min-h-0 bg-[#07070f]">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-white/10 bg-white/[0.03] shrink-0">
        <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto no-scrollbar">
          {files.length > 0 ? (
            files.map((f) => {
              const active = f.path === activeFile?.path;
              return (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => setActiveFilePath(f.path)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-mono whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-fuchsia-500/20 text-fuchsia-200 border border-fuchsia-400/30'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f.path}
                </button>
              );
            })
          ) : (
            <span className="text-[10px] font-mono text-slate-500">live-code.html</span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleCopyCode}
            disabled={!activeFile}
            className="px-2 py-1 rounded-md text-[10px] font-semibold text-slate-300 border border-white/10 hover:bg-white/10 disabled:opacity-40 inline-flex items-center gap-1"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Code2 className="w-3 h-3" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button
            type="button"
            onClick={handleDownloadHtml}
            disabled={files.length === 0}
            className="px-2 py-1 rounded-md text-[10px] font-semibold text-slate-300 border border-white/10 hover:bg-white/10 disabled:opacity-40 inline-flex items-center gap-1"
          >
            <Download className="w-3 h-3" />
            HTML
          </button>
        </div>
      </div>
      <pre
        ref={codeRef}
        className="flex-1 min-h-0 overflow-auto p-3 text-[11px] leading-[1.55] font-mono text-slate-200 whitespace-pre selection:bg-fuchsia-500/40"
      >
        {activeFile && activeFile.content.trim().length > 0 ? (
          activeFile.content
        ) : (
          <span className="text-slate-500">
            {isGenerating
              ? '// AI code stream kar raha hai...\n'
              : '<!-- Live code yahan stream hoga -->\n<!-- Upar prompt likho ya preset chip tap karo -->\n<!-- AI wahi code likhega jo turant animation bana ke chalayega -->'}
            {isGenerating && (
              <span className="inline-block w-2 h-3.5 align-middle bg-fuchsia-400 animate-pulse ml-0.5" />
            )}
          </span>
        )}
        {isGenerating && activeFile && activeFile.content.trim().length > 0 && (
          <span className="inline-block w-2 h-3.5 align-middle bg-fuchsia-400 animate-pulse" />
        )}
      </pre>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Chat / prompt card */}
      <div className="rounded-2xl border border-fuchsia-500/25 bg-gradient-to-br from-fuchsia-500/[0.07] via-transparent to-cyan-500/[0.06] p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-fuchsia-500/15 text-fuchsia-500 flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-bold leading-tight">AI Animation Chat</div>
              <div className="text-[11px] text-slate-500 truncate">
                Jo bolo wahi animation — live code + live preview, offline HTML/CSS/JS
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isGenerating ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-mono border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-300">
                <Loader2 className="w-3 h-3 animate-spin" /> CODING
              </span>
            ) : files.length > 0 ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-mono border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300">
                <Play className="w-3 h-3" /> LIVE
              </span>
            ) : null}
            {(files.length > 0 || log.length > 0) && (
              <button
                type="button"
                onClick={handleNew}
                className="px-2.5 py-1 rounded-lg text-[10px] font-semibold border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-white/10 inline-flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" /> New
              </button>
            )}
          </div>
        </div>

        {log.length > 0 && (
          <div className="max-h-32 overflow-y-auto rounded-xl border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-black/25 p-2 space-y-1.5">
            {log.map((entry) => (
              <div
                key={entry.id}
                className={`flex ${entry.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[88%] px-2.5 py-1.5 rounded-xl text-[11px] leading-relaxed break-words ${
                    entry.role === 'user'
                      ? 'text-white rounded-br-sm'
                      : entry.tone === 'error'
                        ? 'bg-red-500/10 text-red-600 dark:text-red-300 border border-red-500/25 rounded-bl-sm'
                        : entry.tone === 'ok'
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 rounded-bl-sm'
                          : 'bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300 border border-slate-200/70 dark:border-white/10 rounded-bl-sm'
                  }`}
                  style={
                    entry.role === 'user'
                      ? { background: `linear-gradient(135deg, ${theme.primaryColor}, ${theme.secondaryColor})` }
                      : undefined
                  }
                >
                  {entry.text}
                </div>
              </div>
            ))}
            <div ref={logEndRef} />
          </div>
        )}

        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void runGeneration(input);
              }
            }}
            rows={2}
            placeholder={
              files.length > 0
                ? 'Change bolo… e.g. "petals ko pink karo aur camera tez ghumao"'
                : 'Koi bhi animation bolo… e.g. "Glowing sakura tree growing with falling petals"'
            }
            className="flex-1 min-w-0 resize-none px-3 py-2.5 rounded-xl bg-white dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-fuchsia-500"
          />
          {isGenerating ? (
            <button
              type="button"
              onClick={handleStop}
              className="h-[52px] px-3.5 rounded-xl text-xs font-bold text-white bg-red-500 hover:bg-red-600 inline-flex items-center gap-1.5 shrink-0"
              aria-label="Stop generation"
            >
              <Square className="w-4 h-4" /> Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void runGeneration(input)}
              disabled={!input.trim()}
              className="h-[52px] px-4 rounded-xl text-xs font-bold text-white inline-flex items-center gap-1.5 shrink-0 disabled:opacity-45 shadow-md"
              style={{
                background: `linear-gradient(135deg, ${theme.primaryColor}, ${theme.secondaryColor})`,
              }}
              aria-label="Generate animation"
            >
              <Send className="w-4 h-4" /> Banao
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-0.5 px-0.5">
          {PRESET_PROMPTS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              disabled={isGenerating}
              onClick={() => void runGeneration(preset.prompt)}
              className="px-2.5 py-1.5 rounded-xl text-[11px] font-medium whitespace-nowrap border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-white/[0.03] text-slate-700 dark:text-slate-300 hover:border-fuchsia-500/50 disabled:opacity-45 inline-flex items-center gap-1 shrink-0"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Live preview + live code studio */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
            <span className="text-xs font-bold truncate">{title || 'AI Animation Studio'}</span>
            {statusMessage && (
              <span className="text-[10px] text-slate-500 truncate hidden sm:inline">{statusMessage}</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-white/10 p-0.5 bg-white/70 dark:bg-white/[0.03]">
              {(
                [
                  { id: 'split', label: 'Split', icon: <Columns2 className="w-3 h-3" /> },
                  { id: 'preview', label: 'Preview', icon: <Eye className="w-3 h-3" /> },
                  { id: 'code', label: 'Code', icon: <Code2 className="w-3 h-3" /> },
                ] as const
              ).map((mode) => {
                const active = viewMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setViewMode(mode.id)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-semibold inline-flex items-center gap-1 transition-colors ${
                      active
                        ? 'text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                    }`}
                    style={
                      active
                        ? {
                            background: `linear-gradient(135deg, ${theme.primaryColor}, ${theme.secondaryColor})`,
                          }
                        : undefined
                    }
                  >
                    {mode.icon}
                    {mode.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => void autoFixAnimation(watchTokenRef.current, true)}
              disabled={isGenerating || autoFixing || files.length === 0}
              className="px-2 py-1.5 rounded-xl text-[10px] font-semibold border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 disabled:opacity-40 inline-flex items-center gap-1"
              aria-label="Auto-fix animation"
              title="Preview check karke AI se animation repair/polish karo"
            >
              <Wrench className={`w-3 h-3 ${autoFixing ? 'animate-spin' : ''}`} />
              {autoFixing ? 'Fixing...' : 'Auto-Fix'}
            </button>
            <button
              type="button"
              onClick={replayPreview}
              disabled={!previewDoc}
              className="px-2 py-1.5 rounded-xl text-[10px] font-semibold border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-40 inline-flex items-center gap-1"
              aria-label="Replay animation"
            >
              <RefreshCw className="w-3 h-3" /> Replay
            </button>
            <button
              type="button"
              onClick={() => setFullPreview(true)}
              disabled={!previewDoc}
              className="px-2 py-1.5 rounded-xl text-[10px] font-semibold border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-40 inline-flex items-center gap-1"
              aria-label="Fullscreen preview"
            >
              <Maximize2 className="w-3 h-3" /> Full
            </button>
            <button
              type="button"
              onClick={handleOpenInAutoDev}
              disabled={files.length === 0}
              className="px-2 py-1.5 rounded-xl text-[10px] font-semibold border border-cyan-500/35 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 disabled:opacity-40 inline-flex items-center gap-1"
              aria-label="Save project to Auto Developer"
            >
              <FolderPlus className="w-3 h-3" /> Save
            </button>
          </div>
        </div>

        {viewMode === 'split' && (
          <div className="grid grid-cols-1">
            <div
              className="relative w-full border-b border-white/10 bg-black"
              style={{ height: 'clamp(230px, 42vh, 430px)' }}
            >
              {previewPane}
            </div>
            <div style={{ height: 'clamp(250px, 40vh, 440px)' }}>{codePane}</div>
          </div>
        )}
        {viewMode === 'preview' && (
          <div className="relative w-full bg-black" style={{ height: 'clamp(340px, 62vh, 680px)' }}>
            {previewPane}
          </div>
        )}
        {viewMode === 'code' && (
          <div style={{ height: 'clamp(340px, 58vh, 620px)' }}>{codePane}</div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500 px-1">
        <span className="inline-flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-fuchsia-500" />
          Prompt do → AI live code likhega → wahi code turant animation ban ke chalegi
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Code2 className="w-3.5 h-3.5" /> Code copy / HTML download / Auto Developer me save
        </span>
      </div>

      {/* Fullscreen live preview */}
      {fullPreview && (
        <div className="fixed inset-0 z-[70] bg-black flex flex-col">
          <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#080812] border-b border-white/10 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${isGenerating ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400'}`}
              />
              <span className="text-xs font-bold text-white truncate">{title || 'AI Animation'}</span>
              {isGenerating && (
                <span className="text-[10px] font-mono text-amber-300">coding live...</span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={replayPreview}
                className="px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-white border border-white/15 hover:bg-white/10 inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Replay
              </button>
              <button
                type="button"
                onClick={() => setFullPreview(false)}
                className="px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-white border border-white/15 hover:bg-white/10 inline-flex items-center gap-1"
              >
                <Minimize2 className="w-3.5 h-3.5" /> Exit
              </button>
            </div>
          </div>
          <div className="flex-1 min-h-0">{previewPane}</div>
        </div>
      )}
    </div>
  );
};
