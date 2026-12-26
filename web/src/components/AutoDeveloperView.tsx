import React, { useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Bot,
  Bug,
  Code2,
  Download,
  Eye,
  FolderPlus,
  Globe,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  Play,
  RefreshCw,
  Send,
  Smartphone,
  Columns2,
  Square,
  Trash2,
  Upload,
  Volume2,
  Wand2,
} from 'lucide-react';
import { useAruu } from '../context/AruuContext';
import type { AiProviderConfig, AutoDevProject, ProjectFile } from '../types/aruu';
import { triggerDownload } from '../utils/audioWav';

import { decryptApiKey } from '../utils/crypto';
import {
  getEnabledSkillExcerpts,
  getEnabledSkillsText,
} from '../utils/skillsStore';

interface ConsoleEntry {
  level: 'log' | 'warn' | 'error';
  message: string;
  time: string;
}

const PREVIEW_RULES_TEXT =
  'The preview runs inside a sandboxed iframe with an opaque origin: never depend on localStorage/sessionStorage/cookies (use in-memory JS variables for High Score or wrap storage access in try/catch); do not use alert/confirm/prompt or external CDNs/fonts/images; include a responsive viewport meta tag. For games: always add visible on-screen touch controls (pointer/touch events) in addition to keyboard Arrow/WASD controls, show live Score/High Score/Restart, set touch-action:none on the canvas, and keep the canvas fitting a phone screen.';

function normalizeProjectFiles(raw: unknown): ProjectFile[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ProjectFile[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as { path?: unknown; language?: unknown; content?: unknown };
    const path = typeof rec.path === 'string' ? rec.path.trim().replace(/^\.?\//, '') : '';
    if (!path || seen.has(path)) continue;
    const content = typeof rec.content === 'string' ? rec.content : '';
    const ext = path.split('.').pop() || 'txt';
    const language =
      typeof rec.language === 'string' && rec.language.trim() ? rec.language.trim() : ext;
    seen.add(path);
    out.push({ path, language, content });
  }
  return out;
}

/**
 * Incoming AI fixes/updates win for the paths they include, while files the AI
 * did not return stay intact — so a partial response can never wipe working code.
 */
function mergeProjectFiles(existing: ProjectFile[], incoming: ProjectFile[]): ProjectFile[] {
  const map = new Map<string, ProjectFile>();
  for (const f of existing) map.set(f.path, f);
  for (const f of incoming) map.set(f.path, f);
  return Array.from(map.values());
}

function resolveEntryFile(
  preferred: string | undefined,
  files: ProjectFile[],
  fallback = 'index.html'
): string {
  const wanted = (preferred || '').trim();
  if (wanted) {
    const direct = files.find(
      (f) => f.path === wanted || f.path.endsWith('/' + wanted) || wanted.endsWith('/' + f.path)
    );
    if (direct) return direct.path;
  }
  return (
    files.find((f) => f.path.endsWith('index.html'))?.path ||
    files.find((f) => f.path.endsWith('.html'))?.path ||
    files[0]?.path ||
    fallback
  );
}

export interface BundledPreviewOptions {
  /**
   * Inject an animation watchdog: counts rAF frames, mutations and CSS animations,
   * samples canvas pixels (2D canvases only, never touches context types), captures
   * runtime errors and counts visible UI chrome, posting stats to the parent as
   * `{ source: 'aruu-anim-preview', token, type: 'stats', ... }` every ~650ms.
   */
  animationWatch?: boolean;
  watchToken?: string;
}

function buildAnimationWatchScript(token: string): string {
  return `<script>
(function(){
  var TOKEN = ${JSON.stringify(token)};
  var errors = [];
  var rafCount = 0;
  var mutations = 0;
  var paintBest = 0;
  var sigLast = [];
  var samples = 0;
  var startedAt = performance.now();
  var ctxTypes = typeof WeakMap === 'function' ? new WeakMap() : null;

  function pushError(msg) {
    try {
      var text = String(msg == null ? 'Unknown error' : msg).slice(0, 280);
      if (!text) return;
      if (errors.indexOf(text) === -1) errors.push(text);
      if (errors.length > 10) errors.shift();
    } catch(e){}
  }
  function post(type, extra) {
    try {
      var msg = { source: 'aruu-anim-preview', token: TOKEN, type: type };
      if (extra) { for (var k in extra) msg[k] = extra[k]; }
      parent.postMessage(msg, '*');
    } catch(e){}
  }

  // Track which context type each canvas requests so the watchdog never accidentally
  // locks a canvas into 2d before the animation initializes WebGL.
  try {
    var origGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type) {
      try { if (ctxTypes) ctxTypes.set(this, type); } catch(e){}
      return origGetContext.apply(this, arguments);
    };
    window.__aruuOrigGetContext = origGetContext;
  } catch(e){}

  try {
    var origErr = console.error;
    console.error = function(){
      try { pushError(Array.prototype.slice.call(arguments).map(function(a){ return String(a); }).join(' ')); } catch(e){}
      return origErr.apply(console, arguments);
    };
  } catch(e){}

  window.addEventListener('error', function(e){
    try {
      var target = e && e.target;
      if (target && target !== window && (target.src || target.href)) {
        pushError('Resource failed: ' + (target.src || target.href));
        return;
      }
      var m = (e && e.message) || 'Script error';
      if (e && e.lineno) m += ' (line ' + e.lineno + ')';
      pushError(m);
    } catch(err){}
  }, true);
  window.addEventListener('unhandledrejection', function(e){
    try {
      var r = e && e.reason;
      pushError('Promise: ' + (r && r.message ? r.message : String(r)));
    } catch(err){}
  });

  var origRaf = window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : null;
  if (origRaf) {
    window.requestAnimationFrame = function(cb) {
      return origRaf(function(ts) {
        rafCount++;
        try { return cb(ts); } catch(err) {
          pushError(err && err.message ? err.message : String(err));
          throw err;
        }
      });
    };
  }
  try {
    if (window.MutationObserver && document.documentElement) {
      new MutationObserver(function(list){ mutations += list.length; })
        .observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true });
    }
  } catch(e){}

  function visible(el) {
    try {
      if (!el || !el.getBoundingClientRect) return false;
      var r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      var cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
      if (!cs) return true;
      return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0.02;
    } catch(e){ return false; }
  }

  var probeCanvas = null;
  function probe() {
    var out = { canvases: 0, glCanvases: 0, otherCanvases: 0, painted: 0, sig: [] };
    try {
      var list = document.querySelectorAll('canvas');
      out.canvases = list.length;
      var best = 0;
      var bestSig = [];
      var origGet = window.__aruuOrigGetContext;
      for (var i = 0; i < list.length && i < 4; i++) {
        var cv = list[i];
        if (!cv.width || !cv.height || !visible(cv)) continue;
        var type = ctxTypes ? ctxTypes.get(cv) : null;
        if (type && type !== '2d') { out.glCanvases++; continue; }
        if (!type) { out.otherCanvases++; continue; }
        try {
          if (!probeCanvas) probeCanvas = document.createElement('canvas');
          var SW = 16, SH = 16;
          probeCanvas.width = SW; probeCanvas.height = SH;
          var pctx = probeCanvas.getContext('2d', { willReadFrequently: true });
          if (!pctx) continue;
          pctx.clearRect(0, 0, SW, SH);
          pctx.drawImage(cv, 0, 0, SW, SH);
          var data = pctx.getImageData(0, 0, SW, SH).data;
          var lit = 0, sum = 0, sum2 = 0, n = SW * SH;
          var sig = [];
          for (var p = 0; p < n; p++) {
            var o = p * 4;
            var a = data[o + 3] / 255;
            var lum = (data[o] * 0.299 + data[o + 1] * 0.587 + data[o + 2] * 0.114) * a;
            sum += lum; sum2 += lum * lum;
            if (lum > 8) lit++;
            sig.push(Math.round(lum / 8));
          }
          var mean = sum / n;
          var vr = Math.max(0, sum2 / n - mean * mean);
          var score = Math.min(1, (lit / n) * 0.5 + Math.min(1, mean / 40) * 0.3 + Math.min(1, Math.sqrt(vr) / 50) * 0.2);
          if (score > best) { best = score; bestSig = sig; }
        } catch(e){}
      }
      out.painted = best;
      out.sig = bestSig;
    } catch(e){}
    return out;
  }

  function countUi() {
    var ui = { buttons: 0, chrome: 0, headings: 0, statsLike: 0, cssAnims: 0, svgs: 0 };
    try {
      var btns = document.querySelectorAll('button, [role="button"], input[type="button"], input[type="submit"]');
      for (var i = 0; i < btns.length; i++) if (visible(btns[i])) ui.buttons++;
      var bars = document.querySelectorAll('nav, header, footer, aside, [role="navigation"], [role="banner"], [role="contentinfo"]');
      for (var j = 0; j < bars.length; j++) if (visible(bars[j])) ui.chrome++;
      var hs = document.querySelectorAll('h1, h2, h3');
      for (var k = 0; k < hs.length; k++) {
        if (visible(hs[k]) && String(hs[k].textContent || '').trim().length > 0) ui.headings++;
      }
      var statRe = /(stage|seed|nodes?|petals?|particles?|fps|frames?|score|level|progress|speed|count|hud|status|replant|bloom)/i;
      var texts = document.querySelectorAll('div, span, p, label, li, strong, b, small, em, td, section, article');
      for (var s = 0; s < texts.length && s < 400; s++) {
        var el = texts[s];
        if (!visible(el)) continue;
        var txt = '';
        for (var c = el.firstChild; c; c = c.nextSibling) {
          if (c.nodeType === 3) txt += c.nodeValue || '';
          else if (c.nodeType === 1 && c.tagName && /^(B|STRONG|EM|SMALL|SPAN|I)$/.test(c.tagName)) txt += c.textContent || '';
        }
        txt = txt.replace(/\\s+/g, ' ').trim();
        if (!txt || txt.length > 42) continue;
        if (statRe.test(txt)) ui.statsLike++;
      }
      if (document.getAnimations) {
        var anims = document.getAnimations();
        for (var m = 0; m < anims.length; m++) if (anims[m].playState === 'running') ui.cssAnims++;
      }
      ui.svgs = document.querySelectorAll('svg').length;
    } catch(e){}
    return ui;
  }

  function tick() {
    try {
      var pr = probe();
      if (pr.painted > paintBest) paintBest = pr.painted;
      sigLast = pr.sig;
      samples++;
      var ui = countUi();
      post('stats', {
        raf: rafCount,
        mutations: mutations,
        samples: samples,
        paint: pr.painted,
        paintBest: paintBest,
        sig: sigLast,
        canvases: pr.canvases,
        glCanvases: pr.glCanvases,
        otherCanvases: pr.otherCanvases,
        buttons: ui.buttons,
        chrome: ui.chrome,
        headings: ui.headings,
        statsLike: ui.statsLike,
        cssAnims: ui.cssAnims,
        svgs: ui.svgs,
        errors: errors.slice(-6),
        elapsed: Math.round(performance.now() - startedAt)
      });
    } catch(e){}
  }
  setTimeout(tick, 420);
  setInterval(tick, 650);
})();
</script>`;
}

export function buildBundledSrcDoc(
  files: ProjectFile[],
  entryFile: string,
  previewOptions?: BundledPreviewOptions
): string {
  const htmlFile =
    files.find((f) => f.path === entryFile) ||
    files.find((f) => f.path.endsWith('.html')) ||
    files[0];

  if (!htmlFile) {
    return '<html><body style="background:#080811;color:#fff;font-family:sans-serif;padding:24px;">No previewable HTML file in project.</body></html>';
  }

  let html = htmlFile.content;

  // Inline local CSS files safely (using callback replacer so $ patterns in CSS do not corrupt output)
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
        const headClose = html.match(/<\/head>/i);
        html = headClose
          ? html.replace(/<\/head>/i, () => `${styleTag}\n</head>`)
          : `${styleTag}\n${html}`;
      }
    }
  }

  // Inline local JS files safely and inject any unreferenced scripts before </body>
  const escapeInlineScript = (code: string) => code.replace(/<\/script/gi, '<\\/script');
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
        html = html.replace(scriptRegex, () => `<script>\n${escapeInlineScript(file.content)}\n</script>`);
      } else if (!html.includes(file.content)) {
        const scriptTag = `<script>\n${escapeInlineScript(file.content)}\n</script>`;
        html = /<\/body>/i.test(html)
          ? html.replace(/<\/body>/i, () => `${scriptTag}\n</body>`)
          : `${html}\n${scriptTag}`;
      }
    }
  }

  const bridgeScript = `<script>
(function(){
  function emit(level, args){
    try {
      var msg = Array.prototype.slice.call(args).map(function(a){
        if (typeof a === 'object' && a !== null) {
          try { return JSON.stringify(a); } catch (e) { return String(a); }
        }
        return String(a);
      }).join(' ');
      parent.postMessage({ source: 'aruu-preview', level: level, message: msg }, '*');
    } catch(e){}
  }
  var origLog = console.log, origWarn = console.warn, origErr = console.error;
  console.log = function(){ emit('log', arguments); origLog.apply(console, arguments); };
  console.warn = function(){ emit('warn', arguments); origWarn.apply(console, arguments); };
  console.error = function(){ emit('error', arguments); origErr.apply(console, arguments); };

  // Sandbox compatibility: srcdoc previews have an opaque origin, so real
  // localStorage / sessionStorage / cookies throw SecurityError. Generated games
  // often read a High Score at boot, so provide an in-memory fallback instead of
  // letting the whole script die.
  function makeMemoryStorage(){
    var data = {};
    var api = {
      getItem: function(k){ k = String(k); return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
      setItem: function(k, v){ data[String(k)] = String(v); },
      removeItem: function(k){ delete data[String(k)]; },
      clear: function(){ data = {}; },
      key: function(i){ var keys = Object.keys(data); return i >= 0 && i < keys.length ? keys[i] : null; }
    };
    try { Object.defineProperty(api, 'length', { get: function(){ return Object.keys(data).length; } }); } catch(e){}
    if (typeof Proxy === 'function') {
      try {
        return new Proxy(api, {
          get: function(t, prop){
            if (prop in t) return t[prop];
            if (typeof prop === 'string' && Object.prototype.hasOwnProperty.call(data, prop)) return data[prop];
            return undefined;
          },
          set: function(t, prop, value){
            if (typeof prop === 'string' && !(prop in t)) { data[prop] = String(value); return true; }
            return true;
          },
          deleteProperty: function(t, prop){
            if (typeof prop === 'string') { delete data[prop]; return true; }
            return true;
          },
          has: function(t, prop){ return (prop in t) || (typeof prop === 'string' && Object.prototype.hasOwnProperty.call(data, prop)); },
          ownKeys: function(){ return Object.keys(data); },
          getOwnPropertyDescriptor: function(t, prop){
            if (typeof prop === 'string' && Object.prototype.hasOwnProperty.call(data, prop)) {
              return { configurable: true, enumerable: true, writable: true, value: data[prop] };
            }
            return Object.getOwnPropertyDescriptor(t, prop);
          }
        });
      } catch(e){}
    }
    return api;
  }
  function installStorageShim(prop){
    var needsShim = false;
    try {
      var s = window[prop];
      if (!s || typeof s.getItem !== 'function') needsShim = true;
      else { var probe = '__aruu_probe__' + Date.now(); s.setItem(probe, '1'); s.removeItem(probe); }
    } catch(e){ needsShim = true; }
    if (!needsShim) return;
    var shim = makeMemoryStorage();
    try { Object.defineProperty(window, prop, { configurable: true, get: function(){ return shim; } }); }
    catch(e1){ try { window[prop] = shim; } catch(e2){} }
  }
  installStorageShim('localStorage');
  installStorageShim('sessionStorage');
  try {
    var probeCookie = document.cookie;
    if (typeof probeCookie !== 'string') throw new Error('cookie blocked');
  } catch(e){
    var cookieJar = '';
    try {
      Object.defineProperty(document, 'cookie', {
        configurable: true,
        get: function(){ return cookieJar; },
        set: function(value){
          var parts = String(value).split(';');
          var name = parts[0] ? parts[0].split('=')[0].trim() : '';
          if (!name) return;
          var kept = cookieJar ? cookieJar.split('; ').filter(function(c){ return c.split('=')[0].trim() !== name; }) : [];
          if (/expires=Thu, 01 Jan 1970/i.test(String(value)) || /max-age=0/i.test(String(value))) {
            cookieJar = kept.join('; ');
            return;
          }
          kept.push(parts[0].trim());
          cookieJar = kept.join('; ');
        }
      });
    } catch(e2){}
  }

  function showToast(text){
    try {
      var host = document.body || document.documentElement;
      if (!host) return;
      var el = document.createElement('div');
      el.textContent = text;
      el.style.cssText = 'position:fixed;left:50%;bottom:14px;transform:translateX(-50%);max-width:88%;padding:8px 14px;border-radius:10px;background:rgba(15,16,32,0.92);color:#fff;font:600 12px/1.35 system-ui,sans-serif;z-index:2147483647;box-shadow:0 6px 22px rgba(0,0,0,0.35);text-align:center;pointer-events:none;';
      host.appendChild(el);
      setTimeout(function(){ try { el.remove(); } catch(e){} }, 2600);
    } catch(e){}
  }
  try {
    window.alert = function(msg){ var t = msg == null ? '' : String(msg); emit('warn', ['[alert] ' + t]); showToast(t); };
    window.confirm = function(msg){ emit('log', ['[confirm] ' + (msg == null ? '' : msg) + ' -> true']); return true; };
    window.prompt = function(msg){ emit('log', ['[prompt] ' + (msg == null ? '' : msg) + ' -> null']); return null; };
  } catch(e){}

  // Ensure a mobile viewport even if the generated HTML forgot it, otherwise the
  // preview renders as a zoomed-out desktop page and games look tiny/broken.
  try {
    if (!document.querySelector('meta[name="viewport"]')) {
      var vp = document.createElement('meta');
      vp.setAttribute('name', 'viewport');
      vp.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no');
      (document.head || document.documentElement).appendChild(vp);
    }
  } catch(e){}

  window.addEventListener('error', function(e){
    try {
      var target = e && e.target;
      if (target && target !== window && (target.src || target.href)) {
        emit('error', ['Failed to load resource: ' + (target.src || target.href)]);
        return;
      }
      var msg = (e && e.message) || 'Script error';
      if (e && e.lineno) msg += ' (Line ' + e.lineno + (e.colno ? ':' + e.colno : '') + ')';
      if (e && e.error && e.error.stack) {
        var firstLine = String(e.error.stack).split('\\n')[0];
        if (firstLine && msg.indexOf(firstLine) === -1) msg += ' :: ' + firstLine;
      }
      emit('error', [msg]);
    } catch(err){}
  }, true);
  window.addEventListener('unhandledrejection', function(e){
    var reason = e && e.reason;
    emit('error', ['Unhandled Promise: ' + (reason && reason.message ? reason.message : String(reason))]);
  });
  window.addEventListener('pointerdown', function(){ try { window.focus(); } catch(e){} }, true);
  window.addEventListener('keydown', function(e){
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === ' ') {
      e.preventDefault();
    }
  }, { passive: false });
  window.addEventListener('load', function(){ try { window.focus(); } catch(e){} });

  // Preview-only CSS: stop swipes/drags on the game canvas from scrolling the
  // host page (which cancels pointer events), and keep buttons touch-friendly.
  try {
    var style = document.createElement('style');
    style.id = 'aruu-preview-runtime-style';
    style.textContent = 'html,body{overscroll-behavior:contain;-webkit-tap-highlight-color:transparent;}html{-webkit-text-size-adjust:100%;}canvas{touch-action:none;-webkit-user-select:none;user-select:none;}button{touch-action:manipulation;-webkit-user-select:none;user-select:none;}';
    (document.head || document.documentElement).appendChild(style);
  } catch(e){}
})();
</script>`;

  // Insert the bridge first, right after <head ...> (case-insensitive, attributes allowed)
  // so it runs before any generated script. Without a head/html tag keep DOCTYPE first
  // to avoid accidental quirks mode.
  const injected =
    bridgeScript +
    (previewOptions?.animationWatch
      ? buildAnimationWatchScript(previewOptions.watchToken || 'watch')
      : '');
  const headMatch = html.match(/<head[^>]*>/i);
  if (headMatch && headMatch.index !== undefined) {
    const insertAt = headMatch.index + headMatch[0].length;
    return `${html.slice(0, insertAt)}${injected}${html.slice(insertAt)}`;
  }
  const htmlMatch = html.match(/<html[^>]*>/i);
  if (htmlMatch && htmlMatch.index !== undefined) {
    const insertAt = htmlMatch.index + htmlMatch[0].length;
    return `${html.slice(0, insertAt)}${injected}${html.slice(insertAt)}`;
  }
  const doctypeMatch = html.match(/^\s*<!doctype[^>]*>/i);
  if (doctypeMatch && doctypeMatch.index !== undefined) {
    const insertAt = doctypeMatch.index + doctypeMatch[0].length;
    return `${html.slice(0, insertAt)}${injected}${html.slice(insertAt)}`;
  }
  return `${injected}${html}`;
}

export const AutoDeveloperView: React.FC = () => {
  const {
    identity,
    providers,
    activeProviderId,
    setActiveProviderId,
    projects,
    setProjects,
    activeProjectId,
    setActiveProjectId,
    theme,
    setOrbSpeaking,
    setOrbListening,
  } = useAruu();

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0],
    [projects, activeProjectId]
  );

  const [selectedFilePath, setSelectedFilePath] = useState<string>(
    activeProject?.files[0]?.path || 'index.html'
  );
  const [prompt, setPrompt] = useState('');
  const [targetStack, setTargetStack] = useState<'web' | 'python' | 'kotlin' | 'java'>('web');
  const [modifyExisting, setModifyExisting] = useState(false);
  const [viewMode, setViewMode] = useState<'split' | 'code' | 'preview'>('split');
  const [viewportDevice, setViewportDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isRunning, setIsRunning] = useState(true);
  const [runNonce, setRunNonce] = useState(1);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isFixing, setIsFixing] = useState(false);
  const [zipDragging, setZipDragging] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const [agentGoal, setAgentGoal] = useState('');
  const [agentRunning, setAgentRunning] = useState(false);
  const [agentSteps, setAgentSteps] = useState<
    Array<{ kind: 'info' | 'ok' | 'error'; text: string }>
  >([]);
  const [previewServerUrl, setPreviewServerUrl] = useState('');
  const [agentPromptPreview, setAgentPromptPreview] = useState('');
  const agentAbortRef = useRef(false);
  const logsRef = useRef<ConsoleEntry[]>([]);
  const [streamingFiles, setStreamingFiles] = useState<ProjectFile[]>([]);
  const [streamingRaw, setStreamingRaw] = useState('');
  const [streamingTitle, setStreamingTitle] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [logs, setLogs] = useState<ConsoleEntry[]>([]);
  const [newFileName, setNewFileName] = useState('');
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceReplyOn, setVoiceReplyOn] = useState(true);
  const [devChatOpen, setDevChatOpen] = useState(false);
  const [devChatInput, setDevChatInput] = useState('');
  const [devChatLoading, setDevChatLoading] = useState(false);
  const [devMessages, setDevMessages] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([]);

  const zipInputRef = useRef<HTMLInputElement | null>(null);
  const recRef = useRef<{ stop: () => void } | null>(null);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const buildAbortRef = useRef<AbortController | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);
  // After a Gemini limit/high-demand error, skip it briefly and use backups.
  const geminiCooldownUntilRef = useRef(0);

  const skillsHint = () => {
    const text = getEnabledSkillsText('code', 14000);
    return text ? `\n\nFollow these user-enabled agent skills when relevant:\n${text}` : '';
  };

  const geminiProvider = useMemo(
    () => providers.find((p) => p.kind === 'gemini'),
    [providers]
  );

  useEffect(() => {
    logsRef.current = logs;
  }, [logs]);

  useEffect(() => {
    if (isGenerating && editorRef.current) {
      editorRef.current.scrollTop = editorRef.current.scrollHeight;
    }
  }, [isGenerating, streamingRaw, streamingFiles, selectedFilePath]);

  useEffect(() => {
    if (!isGenerating && activeProject && !activeProject.files.some((f) => f.path === selectedFilePath)) {
      setSelectedFilePath(activeProject.files[0]?.path || '');
    }
  }, [isGenerating, activeProject, selectedFilePath]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.data?.source === 'aruu-preview') {
        const entry: ConsoleEntry = {
          level: event.data.level || 'log',
          message: String(event.data.message || ''),
          time: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        };
        setLogs((prev) => [...prev.slice(-60), entry]);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const displayedFiles = useMemo(() => {
    if (isGenerating && streamingFiles.length > 0) return streamingFiles;
    return activeProject?.files || [];
  }, [isGenerating, streamingFiles, activeProject]);

  const currentFile =
    displayedFiles.find((f) => f.path === selectedFilePath) || displayedFiles[0];

  const srcDoc = useMemo(() => {
    if (!activeProject || !isRunning) return '';
    return buildBundledSrcDoc(activeProject.files, activeProject.entryFile);
  }, [activeProject, isRunning, runNonce]);

  const errorLogs = useMemo(() => logs.filter((l) => l.level === 'error'), [logs]);
  const fallbackCount = useMemo(
    () => providers.filter((p) => p.enabled && p.kind !== 'gemini').length,
    [providers]
  );
  const isLimitError = (msg: string) =>
    /high demand|rate limit|quota|resource_exhausted|429|try again later|overloaded/i.test(msg);

  const handleUpdateFileContent = (content: string) => {
    if (!activeProject || !currentFile) return;
    setProjects((prev) =>
      prev.map((p) =>
        p.id === activeProject.id
          ? {
              ...p,
              updatedAt: Date.now(),
              files: p.files.map((f) =>
                f.path === currentFile.path ? { ...f, content } : f
              ),
            }
          : p
      )
    );
  };

  const handleRun = () => {
    setLogs([]);
    setIsRunning(true);
    setRunNonce((n) => n + 1);
  };

  /** Serves the project on 127.0.0.1 and opens it in Chrome (real localhost). */
  const handleBrowserPreview = () => {
    const nativeBridge = (
      window as unknown as {
        AruuNative?: {
          startPreviewServer?: (filesJson: string, entryFile: string) => string;
          stopPreviewServer?: () => string;
          openExternal?: (url: string) => void;
        };
      }
    ).AruuNative;
    if (!nativeBridge?.startPreviewServer) {
      setStatusMessage('Chrome preview sirf ARUU Android app me available hai.');
      return;
    }
    try {
      if (previewServerUrl) {
        const msg = nativeBridge.stopPreviewServer?.() || 'Preview server stopped';
        setPreviewServerUrl('');
        setStatusMessage(msg);
        return;
      }
      if (!activeProject) {
        setStatusMessage('Pehle koi project banao ya ZIP import karo.');
        return;
      }
      const result =
        nativeBridge.startPreviewServer?.(
          JSON.stringify(activeProject.files),
          activeProject.entryFile
        ) || '';
      const match = result.match(/http:\/\/127\.0\.0\.1:\d+\/?/);
      setPreviewServerUrl(match ? match[0] : '');
      setStatusMessage(result);
      if (match) nativeBridge.openExternal?.(match[0]);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Chrome preview failed');
    }
  };

  useEffect(() => {
    return () => {
      try {
        (
          window as unknown as { AruuNative?: { stopPreviewServer?: () => string } }
        ).AruuNative?.stopPreviewServer?.();
      } catch {
        /* ignore */
      }
    };
  }, []);

  const speakDevStatus = (text: string) => {
    if (!voiceReplyOn || !('speechSynthesis' in window) || !text.trim()) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = /[\u0900-\u097F]/.test(text) ? 'hi-IN' : 'en-IN';
    utter.onstart = () => setOrbSpeaking(true);
    utter.onend = () => setOrbSpeaking(false);
    utter.onerror = () => setOrbSpeaking(false);
    window.speechSynthesis.speak(utter);
  };

  const requestExternalProviderText = async (
    preferred: AiProviderConfig,
    sysPrompt: string,
    userPrompt: string,
    maxTokens = 2048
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

  /** Every enabled non-Gemini provider, active one first, then by priority. */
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

  const parseJsonProjectText = (rawText: string): Record<string, unknown> | null => {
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
  };

  const tryExternalProviderProject = async (
    activePrompt: string,
    existingFiles: ProjectFile[]
  ) => {
    const candidates = fallbackProviderChain();
    if (candidates.length === 0) return null;

    const sysPrompt = `You are ARUU Auto Developer. Return ONLY valid JSON with keys: title, description, framework, entryFile, files (array of {path, language, content}). Build a complete working self-contained ${targetStack} project. ${PREVIEW_RULES_TEXT}${skillsHint()}`;
    const userPrompt =
      existingFiles.length > 0
        ? `Request: ${activePrompt}\nExisting files:\n${JSON.stringify(existingFiles)}`
        : `Request: ${activePrompt}`;

    for (const preferred of candidates) {
      try {
        setStatusMessage(`Trying ${preferred.displayName} (${preferred.model || 'auto'})...`);
        const rawText = await requestExternalProviderText(preferred, sysPrompt, userPrompt, 8192);
        const parsed = parseJsonProjectText(rawText);
        if (!parsed) continue;
        const parsedFiles = normalizeProjectFiles(parsed.files);
        if (parsedFiles.length === 0) continue;
        setActiveProviderId(preferred.id);
        return {
          title: typeof parsed.title === 'string' ? parsed.title : undefined,
          description: typeof parsed.description === 'string' ? parsed.description : undefined,
          framework: typeof parsed.framework === 'string' ? parsed.framework : undefined,
          entryFile: typeof parsed.entryFile === 'string' ? parsed.entryFile : undefined,
          files: parsedFiles,
        };
      } catch {
        // This provider failed: keep the build alive with the next one.
      }
    }
    return null;
  };

  const tryExternalProviderFix = async (
    currentFiles: ProjectFile[],
    errorLines: string[],
    instruction: string
  ) => {
    const candidates = fallbackProviderChain();
    if (candidates.length === 0) return null;

    const sysPrompt = `You are ARUU Auto Debugger. Fix all runtime/console errors and gameplay bugs in the provided project files while preserving working functionality. ${PREVIEW_RULES_TEXT} Return ONLY valid JSON with keys: fixSummary (string) and files (array of {path, language, content} with the COMPLETE updated contents of every file).${skillsHint()}`;
    const userPrompt = `Errors detected:\n${JSON.stringify(errorLines)}\nAdditional instruction: ${instruction}\nCurrent files:\n${JSON.stringify(currentFiles)}`;

    for (const preferred of candidates) {
      try {
        setStatusMessage(`Auto-Fix: trying ${preferred.displayName}...`);
        const rawText = await requestExternalProviderText(preferred, sysPrompt, userPrompt, 8192);
        const parsed = parseJsonProjectText(rawText);
        if (!parsed) continue;
        const parsedFiles = normalizeProjectFiles(parsed.files);
        if (parsedFiles.length === 0) continue;
        setActiveProviderId(preferred.id);
        return {
          fixSummary: typeof parsed.fixSummary === 'string' ? parsed.fixSummary : '',
          files: parsedFiles,
        };
      } catch {
        // Try the next provider.
      }
    }
    return null;
  };

  const parsePartialStreamedFiles = (raw: string): { title: string; files: ProjectFile[] } => {
    const titleMatch = raw.match(/<<<TITLE:([^\n>]+)>>>/);
    const fileHeaderRegex = /<<<FILE:([^|\n>]+)\|?([^>\n]*)>>>/g;
    const matches = Array.from(raw.matchAll(fileHeaderRegex));
    const parsedFiles: ProjectFile[] = [];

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
      parsedFiles.push({ path: filePath, language: lang, content });
    }

    return {
      title: titleMatch?.[1]?.trim() || '',
      files: parsedFiles,
    };
  };

  const handleGenerate = async (promptOverride?: string, forceNew?: boolean) => {
    const activePrompt = (promptOverride ?? prompt).trim();
    if (!activePrompt || isGenerating) return;
    const shouldModify = forceNew ? false : modifyExisting;
    const existingFiles = shouldModify && activeProject ? activeProject.files : [];

    // Ensure the code editor is visible while AI writes the code
    if (viewMode === 'preview') {
      setViewMode('split');
    }
    setIsFullscreen(false);
    setIsGenerating(true);
    setStreamingRaw('');
    setStreamingTitle('');
    setStreamingFiles([
      {
        path: 'live-stream.txt',
        language: 'txt',
        content: `// Connecting to ${geminiProvider?.model || 'gemini-4-hydrogen'}...\n// Preparing files for: "${activePrompt}"\n`,
      },
    ]);
    setSelectedFilePath('live-stream.txt');
    setStatusMessage(
      shouldModify && activeProject
        ? `Live coding updates for "${activeProject.title}"...`
        : `Live coding "${activePrompt}"...`
    );

    const controller = new AbortController();
    buildAbortRef.current = controller;

    try {
      let data: {
        title?: string;
        description?: string;
        framework?: string;
        entryFile?: string;
        files?: ProjectFile[];
        error?: string;
      } | null = null;
      let streamAccumulated = '';

      try {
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
            prompt: `${activePrompt}${skillsHint()}`,
            targetStack,
            existingFiles,
            stream: true,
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
        let lastActivePath = 'live-stream.txt';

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
              project?: typeof data;
              error?: string;
            };
            try {
              payload = JSON.parse(chunk.slice(6));
            } catch {
              continue;
            }
            if (payload.type === 'delta' && payload.text) {
              streamAccumulated += payload.text;
              setStreamingRaw(streamAccumulated);
              const partial = parsePartialStreamedFiles(streamAccumulated);
              if (partial.title) {
                setStreamingTitle(partial.title);
                setStatusMessage(`Live Coding: ${partial.title}...`);
              }
              if (partial.files.length > 0) {
                setStreamingFiles(partial.files);
                const newestPath = partial.files[partial.files.length - 1].path;
                if (newestPath !== lastActivePath) {
                  lastActivePath = newestPath;
                  setSelectedFilePath(newestPath);
                }
              } else {
                setStreamingFiles([
                  {
                    path: 'live-stream.txt',
                    language: 'txt',
                    content: streamAccumulated,
                  },
                ]);
              }
            } else if (payload.type === 'done' && payload.project) {
              data = payload.project;
            } else if (payload.type === 'error') {
              throw new Error(payload.error || 'Project generation failed.');
            }
          }
        }
      } catch (streamErr) {
        if ((streamErr as Error).name === 'AbortError') {
          setStatusMessage('Live coding stopped.');
          return;
        }
        const streamMsg = streamErr instanceof Error ? streamErr.message : String(streamErr);
        if (isLimitError(streamMsg)) {
          geminiCooldownUntilRef.current = Date.now() + 60_000;
        }
        const fallback = await tryExternalProviderProject(activePrompt, existingFiles);
        if (fallback) {
          data = fallback;
        } else {
          throw streamErr;
        }
      }

      // Safety net: never lose a streamed project just because the final `done`
      // event was missing/malformed — recover the complete files from raw markers.
      let resolvedData = data;
      let incomingFiles = normalizeProjectFiles(resolvedData?.files);
      if (
        (!resolvedData ||
          incomingFiles.length === 0 ||
          !incomingFiles.some((f) => f.content.trim().length > 0)) &&
        streamAccumulated.trim()
      ) {
        const partial = parsePartialStreamedFiles(streamAccumulated);
        const recovered = normalizeProjectFiles(partial.files).filter(
          (f) => f.content.trim().length > 0
        );
        if (recovered.length > 0) {
          const entry =
            recovered.find((f) => f.path === resolvedData?.entryFile)?.path ||
            recovered.find((f) => f.path.endsWith('index.html'))?.path ||
            recovered[0].path;
          resolvedData = {
            title: partial.title || resolvedData?.title || 'ARUU Live Project',
            description:
              resolvedData?.description || 'Generated live inside ARUU Auto Developer.',
            framework:
              resolvedData?.framework || (targetStack === 'web' ? 'HTML / CSS / JS' : targetStack.toUpperCase()),
            entryFile: entry,
            files: recovered,
          };
          incomingFiles = recovered;
        }
      }
      if (!resolvedData || incomingFiles.length === 0) {
        const fallback = await tryExternalProviderProject(activePrompt, existingFiles);
        if (fallback) {
          resolvedData = fallback;
          incomingFiles = normalizeProjectFiles(fallback.files);
        }
      }
      if (!resolvedData || incomingFiles.length === 0) {
        throw new Error(
          'Project generation failed. Settings me koi Custom / Free API provider add karke enable karo.'
        );
      }
      const finalData = resolvedData;
      const finalFiles = incomingFiles;

      let entryFilePath = 'index.html';
      if (shouldModify && activeProject) {
        const mergedFiles = mergeProjectFiles(
          normalizeProjectFiles(activeProject.files),
          finalFiles
        );
        entryFilePath = resolveEntryFile(
          finalData.entryFile,
          mergedFiles,
          activeProject.entryFile
        );
        setProjects((prev) =>
          prev.map((p) =>
            p.id === activeProject.id
              ? {
                  ...p,
                  title: finalData.title || p.title,
                  description: finalData.description || p.description,
                  entryFile: entryFilePath,
                  files: mergedFiles,
                  updatedAt: Date.now(),
                }
              : p
          )
        );
        setSelectedFilePath((current) =>
          mergedFiles.some((f) => f.path === current)
            ? current
            : entryFilePath || mergedFiles[0]?.path || 'index.html'
        );
      } else {
        entryFilePath = resolveEntryFile(finalData.entryFile, finalFiles, 'index.html');
        const newProj: AutoDevProject = {
          id: `proj-${Date.now()}`,
          title: finalData.title || 'AI Project',
          description: finalData.description || '',
          framework: finalData.framework || targetStack,
          entryFile: entryFilePath,
          files: finalFiles,
          updatedAt: Date.now(),
        };
        setProjects((prev) => [newProj, ...prev]);
        setActiveProjectId(newProj.id);
        setSelectedFilePath(entryFilePath);
      }

      setPrompt('');
      setLogs([]);
      setIsRunning(true);
      setRunNonce((n) => n + 1);
      const doneMsg = `${finalData.title || 'Project'} built and running in Live Preview!`;
      setStatusMessage(doneMsg);
      setDevMessages((m) => [
        ...m,
        { role: 'user', text: activePrompt },
        { role: 'assistant', text: doneMsg },
      ]);
      speakDevStatus(doneMsg);

      // On phones the stacked code editor + preview is too tall, so jump straight
      // to the running preview and bring it into view.
      if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches) {
        setViewMode('preview');
        window.setTimeout(() => {
          try {
            previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          } catch {
            /* ignore */
          }
        }, 140);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Generation error';
      setStatusMessage(msg);
      setDevMessages((m) => [
        ...m,
        { role: 'assistant', text: `Error: ${msg}` },
      ]);
    } finally {
      setIsGenerating(false);
      setStreamingFiles([]);
      setStreamingRaw('');
      setStreamingTitle('');
      buildAbortRef.current = null;
    }
  };

  const toggleVoiceBuild = () => {
    if (voiceListening) {
      recRef.current?.stop();
      setVoiceListening(false);
      setOrbListening(false);
      return;
    }
    const SpeechRec =
      (window as unknown as {
        SpeechRecognition?: new () => unknown;
        webkitSpeechRecognition?: new () => unknown;
      }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown })
        .webkitSpeechRecognition;

    if (!SpeechRec) {
      setStatusMessage('Voice mic unavailable in this browser. Type your website or game idea above.');
      return;
    }

    const rec = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onstart: () => void;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: (e: { error?: string }) => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    };
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.onstart = () => {
      setVoiceListening(true);
      setOrbListening(true);
      setStatusMessage('Listening... Say e.g. "Snake arcade game with neon theme bna do"');
    };
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript || '';
      if (transcript.trim()) {
        setPrompt(transcript.trim());
        handleGenerate(transcript.trim());
      }
    };
    rec.onerror = (e) => {
      setVoiceListening(false);
      setOrbListening(false);
      setStatusMessage(
        e?.error === 'not-allowed'
          ? 'Microphone permission denied. Please allow mic access or type your prompt.'
          : 'Could not hear clearly. Please try again or type your prompt.'
      );
    };
    rec.onend = () => {
      setVoiceListening(false);
      setOrbListening(false);
    };
    recRef.current = rec;
    rec.start();
  };

  const handleDevAssistantAsk = async (forceBuild = false) => {
    const q = devChatInput.trim();
    if (!q || devChatLoading || isGenerating) return;
    setDevChatInput('');

    const looksLikeBuild =
      forceBuild ||
      /\b(bna|bana|banado|bna do|bana do|kar de|create|build|make|generate|game|website|app|snake|shooter|racing|calculator|portfolio|add|change|update|theme|neon)\b/i.test(
        q
      );

    if (looksLikeBuild) {
      const wantsModify = /\b(update|modify|change|add|fix|is me|isme|current)\b/i.test(q);
      await handleGenerate(q, !wantsModify);
      return;
    }

    setDevMessages((m) => [...m, { role: 'user', text: q }]);
    setDevChatLoading(true);
    try {
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stream: false,
          systemInstruction: `You are ${identity.assistantName}, helping inside ARUU Auto Developer. Current project: ${activeProject?.title}. Files: ${activeProject?.files.map((f) => f.path).join(', ')}. Answer concisely in the user's language (Hindi/Hinglish/English).${skillsHint()}`,
          messages: [{ role: 'user', content: q }],
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Assistant request failed.');
      const reply = data.text || 'Done.';
      setDevMessages((m) => [...m, { role: 'assistant', text: reply }]);
      speakDevStatus(reply);
    } catch (err) {
      setDevMessages((m) => [
        ...m,
        { role: 'assistant', text: err instanceof Error ? err.message : 'Assistant error' },
      ]);
    } finally {
      setDevChatLoading(false);
    }
  };

  const handleAutoFix = async () => {
    if (!activeProject || isFixing || isGenerating) return;
    const currentFiles = normalizeProjectFiles(activeProject.files);
    if (currentFiles.length === 0) {
      setStatusMessage('No project files available to auto-fix.');
      return;
    }
    const errorLines = (errorLogs.length > 0 ? errorLogs : logs.slice(-12)).map(
      (entry) => `[${entry.level}] ${entry.message}`
    );
    setIsFixing(true);
    setStatusMessage('Analyzing errors and applying AI auto-fix...');
    try {
      let data: { fixSummary?: string; files?: ProjectFile[] } | null = null;
      try {
        if (Date.now() < geminiCooldownUntilRef.current && fallbackProviderChain().length > 0) {
          throw new Error('Gemini limit/cooldown active, switching to another provider...');
        }
        const resp = await fetch('/api/ai/fix-project', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            files: currentFiles,
            errors: errorLines,
            instruction: `${prompt.trim()}${skillsHint()}`,
            model: geminiProvider?.model || 'gemini-4-hydrogen',
            targetStack,
          }),
        });
        const raw = await resp.text();
        let parsed: { fixSummary?: string; files?: unknown; error?: string } = {};
        try {
          parsed = raw ? JSON.parse(raw) : {};
        } catch {
          parsed = {};
        }
        if (!resp.ok) {
          throw new Error(parsed.error || `Auto-fix failed (HTTP ${resp.status})`);
        }
        const fixed = normalizeProjectFiles(parsed.files);
        if (fixed.length === 0) {
          throw new Error('AI did not return any fixed files. Please try again.');
        }
        data = {
          fixSummary: typeof parsed.fixSummary === 'string' ? parsed.fixSummary : '',
          files: fixed,
        };
      } catch (nativeErr) {
        const nativeMsg = nativeErr instanceof Error ? nativeErr.message : String(nativeErr);
        if (isLimitError(nativeMsg)) {
          geminiCooldownUntilRef.current = Date.now() + 60_000;
        }
        const fallback = await tryExternalProviderFix(
          currentFiles,
          errorLines,
          prompt.trim()
        ).catch(() => null);
        if (fallback) data = fallback;
        else throw nativeErr;
      }

      if (!data?.files || data.files.length === 0) {
        throw new Error('Auto-fix failed.');
      }

      const incomingFixed = normalizeProjectFiles(data.files);
      const fixedFiles = incomingFixed.filter((f) => {
        if (f.content.trim().length > 0) return true;
        // Never let an empty stub overwrite a file that currently has code.
        const existing = currentFiles.find((c) => c.path === f.path);
        return existing ? existing.content.trim().length === 0 : false;
      });
      if (fixedFiles.length === 0) {
        throw new Error('AI returned empty fix files. Please try again.');
      }
      const mergedFiles = mergeProjectFiles(currentFiles, fixedFiles);
      const entryFile = resolveEntryFile(activeProject.entryFile, mergedFiles, 'index.html');
      const fixSummary = data.fixSummary || 'Bugs fixed and project rerun.';
      setProjects((prev) =>
        prev.map((p) =>
          p.id === activeProject.id
            ? {
                ...p,
                entryFile,
                files: mergedFiles,
                updatedAt: Date.now(),
              }
            : p
        )
      );
      setSelectedFilePath((current) =>
        mergedFiles.some((f) => f.path === current) ? current : entryFile
      );
      setLogs([]);
      setIsRunning(true);
      setRunNonce((n) => n + 1);
      setStatusMessage(fixSummary);
      setDevMessages((m) => [...m, { role: 'assistant', text: `Auto-Fix: ${fixSummary}` }]);
      if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches) {
        window.setTimeout(() => {
          try {
            previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          } catch {
            /* ignore */
          }
        }, 140);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Auto-fix error';
      setStatusMessage(msg);
      setDevMessages((m) => [...m, { role: 'assistant', text: `Auto-Fix error: ${msg}` }]);
    } finally {
      setIsFixing(false);
    }
  };

  const handleRunCodeAgent = async () => {
    const goal = agentGoal.trim();
    if (!goal || agentRunning) return;
    const skillExcerpts = getEnabledSkillExcerpts('code', 24000);
    const skillsText = getEnabledSkillsText('code', 24000);
    const skillBlock = skillsText ? `\n\nFollow these agent skills:\n${skillsText}` : '';
    const agentPrompt = `${goal}${skillBlock}`;
    agentAbortRef.current = false;
    setAgentRunning(true);
    setAgentSteps([]);
    setAgentPromptPreview(agentPrompt);
    const pushStep = (kind: 'info' | 'ok' | 'error', text: string) =>
      setAgentSteps((prev) => [...prev.slice(-60), { kind, text }]);
    const stopped = () => agentAbortRef.current;

    try {
      pushStep('info', `Goal: ${goal}`);
      if (skillExcerpts.length > 0) {
        pushStep(
          'ok',
          `${skillExcerpts.length} skills loaded: ${skillExcerpts.map((s) => s.name).join(', ')}`
        );
      } else {
        pushStep('info', 'Koi enabled skill nahi (MCP & Skills me skill enable karo).');
      }
      let project: {
        title?: string;
        description?: string;
        framework?: string;
        entryFile?: string;
        files?: ProjectFile[];
      } | null = null;

      try {
        const resp = await fetch('/api/ai/generate-project', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: agentPrompt,
            targetStack,
            existingFiles: [],
            stream: false,
            model: geminiProvider?.model || 'gemini-4-hydrogen',
          }),
        });
        const json = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(json.error || `HTTP ${resp.status}`);
        project = json;
      } catch (genErr) {
        const msg = genErr instanceof Error ? genErr.message : 'Generation failed';
        pushStep('error', `Gemini: ${msg}. Backup provider try kar raha hoon...`);
        const fallback = await tryExternalProviderProject(agentPrompt, []);
        if (fallback) project = fallback;
        else throw genErr;
      }

      let files = normalizeProjectFiles(project?.files);
      if (!project || files.length === 0) throw new Error('Agent ko koi project file nahi mili.');
      let entry = resolveEntryFile(project.entryFile, files, 'index.html');
      const projectId = `proj-agent-${Date.now()}`;
      setProjects((prev) => [
        {
          id: projectId,
          title: project.title || 'Code Agent Project',
          description: project.description || goal,
          framework: project.framework || targetStack,
          entryFile: entry,
          files,
          updatedAt: Date.now(),
        },
        ...prev,
      ]);
      setActiveProjectId(projectId);
      setSelectedFilePath(entry);
      setViewMode('preview');
      setIsRunning(true);
      setRunNonce((n) => n + 1);
      pushStep('ok', `Project ready: ${files.length} file(s).`);

      for (let iteration = 1; iteration <= 3; iteration++) {
        if (stopped()) {
          pushStep('info', 'Agent stopped by user.');
          return;
        }
        pushStep('info', `Iteration ${iteration}: preview chala kar console read kar raha hoon...`);
        setLogs([]);
        logsRef.current = [];
        setRunNonce((n) => n + 1);
        await new Promise((resolve) => window.setTimeout(resolve, 3400));
        if (stopped()) {
          pushStep('info', 'Agent stopped by user.');
          return;
        }

        const errors = logsRef.current.filter((l) => l.level === 'error').map((l) => l.message);
        if (errors.length === 0) {
          pushStep('ok', `Iteration ${iteration}: console clean — agent complete.`);
          break;
        }
        pushStep('error', `${errors.length} error(s) mile. AI fix apply kar raha hoon...`);
        let fixSummary = '';
        try {
          const resp = await fetch('/api/ai/fix-project', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              files,
              errors,
              instruction: `Agent goal: ${goal}. Fix the errors and complete any missing gameplay/feature logic.${skillBlock}`,
              model: geminiProvider?.model || 'gemini-4-hydrogen',
              targetStack,
            }),
          });
          const json = await resp.json().catch(() => ({}));
          if (!resp.ok) throw new Error(json.error || `HTTP ${resp.status}`);
          const fixed = normalizeProjectFiles(json.files);
          if (fixed.length === 0) throw new Error('Fix ne koi file nahi di.');
          files = mergeProjectFiles(files, fixed);
          fixSummary = typeof json.fixSummary === 'string' ? json.fixSummary : '';
        } catch (fixErr) {
          const msg = fixErr instanceof Error ? fixErr.message : 'Fix failed';
          pushStep('error', `Fix: ${msg}. Backup provider try kar raha hoon...`);
          const fallback = await tryExternalProviderFix(files, errors, `Agent goal: ${goal}${skillBlock}`);
          if (!fallback) {
            pushStep('error', 'Koi backup provider fix nahi kar paya.');
            break;
          }
          files = mergeProjectFiles(files, fallback.files);
          fixSummary = fallback.fixSummary || 'Backup provider fix applied.';
        }
        entry = resolveEntryFile(entry, files, 'index.html');
        setProjects((prev) =>
          prev.map((p) =>
            p.id === projectId ? { ...p, files, entryFile: entry, updatedAt: Date.now() } : p
          )
        );
        setSelectedFilePath((cur) => (files.some((f) => f.path === cur) ? cur : entry));
        setRunNonce((n) => n + 1);
        pushStep('ok', fixSummary || `Fix applied, ${files.length} file(s) updated.`);
      }
      pushStep('ok', 'Code Agent finished.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Code Agent failed';
      pushStep('error', msg);
      setStatusMessage(msg);
    } finally {
      setAgentRunning(false);
    }
  };

  const handleAddFile = () => {
    const clean = newFileName.trim();
    if (!clean || !activeProject) return;
    if (activeProject.files.some((f) => f.path === clean)) return;
    const ext = clean.split('.').pop() || 'txt';
    setProjects((prev) =>
      prev.map((p) =>
        p.id === activeProject.id
          ? {
              ...p,
              files: [...p.files, { path: clean, language: ext, content: '' }],
            }
          : p
      )
    );
    setSelectedFilePath(clean);
    setNewFileName('');
  };

  const handleDeleteFile = (filePath: string) => {
    if (!activeProject || activeProject.files.length <= 1) return;
    setProjects((prev) =>
      prev.map((p) =>
        p.id === activeProject.id
          ? { ...p, files: p.files.filter((f) => f.path !== filePath) }
          : p
      )
    );
  };

  const handleExportProjectZip = async () => {
    if (!activeProject) return;
    const zip = new JSZip();
    activeProject.files.forEach((f) => zip.file(f.path, f.content));
    const blob = await zip.generateAsync({ type: 'blob' });
    triggerDownload(
      blob,
      `${activeProject.title.replace(/\s+/g, '-').toLowerCase()}.zip`
    );
  };

  const importProjectZip = async (file: File) => {
    try {
      const zip = await JSZip.loadAsync(file);
      const importedFiles: ProjectFile[] = [];
      for (const [name, entry] of Object.entries(zip.files)) {
        if (!entry.dir) {
          const content = await entry.async('string');
          const ext = name.split('.').pop() || 'txt';
          importedFiles.push({ path: name, language: ext, content });
        }
      }
      if (importedFiles.length > 0) {
        const entryFile =
          importedFiles.find((f) => f.path.endsWith('index.html'))?.path ||
          importedFiles[0].path;
        const proj: AutoDevProject = {
          id: `proj-${Date.now()}`,
          title: file.name.replace(/\.zip$/i, ''),
          description: `Imported ZIP project (${importedFiles.length} files)`,
          framework: 'Imported Bundle',
          entryFile,
          files: importedFiles,
          updatedAt: Date.now(),
        };
        setProjects((prev) => [proj, ...prev]);
        setActiveProjectId(proj.id);
        setSelectedFilePath(entryFile);
        setRunNonce((n) => n + 1);
        setStatusMessage(`ZIP imported: ${importedFiles.length} files from ${file.name}`);
      } else {
        setStatusMessage('ZIP khali hai ya usme koi file nahi mili.');
      }
    } catch {
      setStatusMessage('Failed to import ZIP archive.');
    }
  };

  const handleImportZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) await importProjectZip(file);
    e.target.value = '';
  };

  return (
    <div
      className="flex flex-col h-full gap-3"
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer?.items || []).some((it) => it.kind === 'file')) {
          e.preventDefault();
          setZipDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setZipDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setZipDragging(false);
        const file = e.dataTransfer?.files?.[0];
        if (file && /\.zip$/i.test(file.name)) void importProjectZip(file);
        else if (file) setStatusMessage('Sirf .zip project file import ho sakti hai.');
      }}
    >
      {/* AI Prompt & Stack Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              AI Auto Developer & Live Preview Engine
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Generate multi-file apps, edit code, test live in an isolated sandbox, and auto-fix console errors.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Active Project"
              value={activeProject?.id || ''}
              onChange={(e) => setActiveProjectId(e.target.value)}
              className="px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 max-w-[200px] min-w-0 truncate"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id} className="bg-white dark:bg-slate-900">
                  {p.title}
                </option>
              ))}
            </select>
            <input
              ref={zipInputRef}
              type="file"
              accept=".zip"
              onChange={handleImportZip}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => zipInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5"
            >
              <Upload className="w-3.5 h-3.5" />
              Import ZIP
            </button>
            <button
              type="button"
              onClick={() => setDevChatOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                devChatOpen
                  ? 'border-pink-500 bg-pink-500/15 text-pink-500'
                  : 'border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              AI Assistant
            </button>
            <button
              type="button"
              onClick={() => setAgentOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                agentOpen
                  ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500'
                  : 'border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              Code Agent
            </button>
            <button
              type="button"
              onClick={() => setVoiceReplyOn((v) => !v)}
              aria-label="Toggle voice confirmation"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs border ${
                voiceReplyOn
                  ? 'border-blue-500/50 text-blue-500 bg-blue-500/10'
                  : 'border-slate-200 dark:border-white/10 text-slate-400'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleExportProjectZip}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5"
            >
              <Download className="w-3.5 h-3.5" />
              Export ZIP
            </button>
          </div>
        </div>

        <div className="flex flex-col md:flex-row gap-2">
          <select
            aria-label="Target Stack"
            value={targetStack}
            onChange={(e) => setTargetStack(e.target.value as typeof targetStack)}
            className="px-3 py-2.5 rounded-xl text-xs font-medium bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
          >
            <option value="web" className="bg-white dark:bg-slate-900">HTML / CSS / JS</option>
            <option value="python" className="bg-white dark:bg-slate-900">Python + Web Preview</option>
            <option value="kotlin" className="bg-white dark:bg-slate-900">Android Kotlin</option>
            <option value="java" className="bg-white dark:bg-slate-900">Java</option>
          </select>

          <button
            type="button"
            onClick={toggleVoiceBuild}
            aria-label="Speak to build website or game"
            className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 shrink-0 ${
              voiceListening ? 'bg-red-600' : ''
            }`}
            style={!voiceListening ? { backgroundColor: theme.accentColor } : undefined}
          >
            {voiceListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            {voiceListening ? 'Listening...' : 'Speak'}
          </button>

          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleGenerate()}
            placeholder="Bol kar ya likh kar bolo: 'Ek space game bna do' ya 'Modern cafe website bna do'..."
            className="flex-1 px-4 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:border-pink-500"
          />

          <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs border border-slate-200 dark:border-white/10 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={modifyExisting}
              onChange={(e) => setModifyExisting(e.target.checked)}
              className="accent-pink-500"
            />
            Modify Current
          </label>

          {isGenerating ? (
            <button
              type="button"
              onClick={() => buildAbortRef.current?.abort()}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-red-600 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5" />
              Stop Coding
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleGenerate()}
              disabled={!prompt.trim()}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
              style={{
                background: `linear-gradient(135deg, ${theme.primaryColor}, ${theme.secondaryColor})`,
              }}
            >
              <Wand2 className="w-4 h-4" />
              {modifyExisting ? 'Update Project' : 'Build & Run'}
            </button>
          )}
        </div>

        {/* One-Tap Voice/Prompt Examples for Websites & Games */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-slate-500 mr-1">Quick Build:</span>
          {[
            'Create a playable 2D space shooter game with score & particles',
            'Create a modern futuristic portfolio website with animations',
            'Create a snake arcade game with neon theme',
            'Create a sleek scientific calculator web app',
          ].map((ex) => (
            <button
              key={ex}
              type="button"
              disabled={isGenerating}
              onClick={() => handleGenerate(ex, true)}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 hover:border-pink-500/50 text-slate-600 dark:text-slate-300"
            >
              {ex.replace('Create a ', '')}
            </button>
          ))}
        </div>

        {/* Project ZIP import (drag & drop or picker) */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setZipDragging(true);
          }}
          onDragLeave={(e) => {
            e.stopPropagation();
            setZipDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setZipDragging(false);
            const file = e.dataTransfer?.files?.[0];
            if (file && /\.zip$/i.test(file.name)) void importProjectZip(file);
            else if (file) setStatusMessage('Sirf .zip project file import ho sakti hai.');
          }}
          className={`rounded-xl border border-dashed px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2 transition-colors ${
            zipDragging
              ? 'border-pink-500 bg-pink-500/10 text-pink-500'
              : 'border-slate-300 dark:border-white/15 text-slate-500'
          }`}
        >
          <span>
            Apni project ki ZIP yahan drop karo (ya choose karo) — saari files Auto Developer me import ho
            jayengi.
          </span>
          <button
            type="button"
            onClick={() => zipInputRef.current?.click()}
            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 font-medium"
          >
            Choose ZIP
          </button>
        </div>

        {statusMessage && (
          <div className="text-xs text-pink-600 dark:text-pink-300">{statusMessage}</div>
        )}
        <div className="text-[11px] text-slate-500">
          {fallbackCount > 0
            ? `Auto provider fallback ready: ${fallbackCount} backup provider(s) — limit par kaam nahi rukega.`
            : 'Backup ke liye Settings → Free AI APIs Directory se koi free provider save karo (limit par fallback hoga).'}
        </div>

        {/* Inline AI Developer Assistant Chat Panel */}
        {devChatOpen && (
          <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2.5">
            <div className="max-h-40 overflow-y-auto space-y-1.5 text-xs">
              {devMessages.length === 0 ? (
                <div className="text-slate-500">
                  Ask {identity.assistantName} anything about your code, or use Speak above to generate websites & games directly into Live Preview.
                </div>
              ) : (
                devMessages.map((m, idx) => (
                  <div key={idx}>
                    <span className="font-semibold text-pink-500">
                      {m.role === 'user' ? 'You' : identity.assistantName}:{' '}
                    </span>
                    <span className="text-slate-700 dark:text-slate-200">{m.text}</span>
                  </div>
                ))
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={toggleVoiceBuild}
                className={`px-3 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1 ${
                  voiceListening ? 'bg-red-600' : ''
                }`}
                style={!voiceListening ? { backgroundColor: theme.accentColor } : undefined}
              >
                {voiceListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                {voiceListening ? 'Stop' : 'Speak'}
              </button>
              <input
                type="text"
                value={devChatInput}
                onChange={(e) => setDevChatInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleDevAssistantAsk()}
                placeholder={`Ask ${identity.assistantName} or type 'snake arcade game with neon theme'...`}
                className="flex-1 min-w-[180px] px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              />
              <button
                type="button"
                disabled={devChatLoading || isGenerating || !devChatInput.trim()}
                onClick={() => handleDevAssistantAsk(false)}
                className="px-3 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1 disabled:opacity-40"
                style={{ backgroundColor: theme.primaryColor }}
              >
                <Send className="w-3.5 h-3.5" /> Ask
              </button>
              <button
                type="button"
                disabled={devChatLoading || isGenerating || !devChatInput.trim()}
                onClick={() => handleDevAssistantAsk(true)}
                className="px-3 py-2 rounded-xl text-xs font-semibold border border-pink-500/40 text-pink-500 hover:bg-pink-500/10 inline-flex items-center gap-1 disabled:opacity-40"
              >
                <Wand2 className="w-3.5 h-3.5" /> Build in Preview
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-white/5">
          <button
            type="button"
            onClick={() => setViewMode('split')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${
              viewMode === 'split'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            Split
          </button>
          <button
            type="button"
            onClick={() => setViewMode('code')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${
              viewMode === 'code'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            Code
          </button>
          <button
            type="button"
            onClick={() => setViewMode('preview')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${
              viewMode === 'preview'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Preview
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleRun}
            className="px-3 py-1.5 rounded-xl text-xs font-medium bg-emerald-600 text-white inline-flex items-center gap-1"
          >
            <Play className="w-3.5 h-3.5" /> Run
          </button>
          <button
            type="button"
            onClick={() => setIsRunning(false)}
            className="px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 inline-flex items-center gap-1"
          >
            <Square className="w-3.5 h-3.5" /> Stop
          </button>
          <button
            type="button"
            onClick={handleRun}
            className="px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Restart
          </button>
          <button
            type="button"
            onClick={handleBrowserPreview}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border inline-flex items-center gap-1 ${
              previewServerUrl
                ? 'border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-300'
                : 'border-slate-200 dark:border-white/10'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            {previewServerUrl ? 'Stop Server' : 'Open in Chrome'}
          </button>
          <button
            type="button"
            onClick={() => setViewportDevice((d) => (d === 'desktop' ? 'mobile' : 'desktop'))}
            className="px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 inline-flex items-center gap-1"
          >
            {viewportDevice === 'desktop' ? (
              <>
                <Monitor className="w-3.5 h-3.5" /> Desktop
              </>
            ) : (
              <>
                <Smartphone className="w-3.5 h-3.5" /> Mobile
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setIsFullscreen((f) => !f)}
            className="px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 inline-flex items-center gap-1"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" /> Exit Full
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" /> Fullscreen
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleAutoFix}
            disabled={isFixing || isGenerating}
            title="Fix console errors & game bugs with AI and rerun preview"
            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-amber-500/40 inline-flex items-center gap-1 disabled:opacity-50"
          >
            <Bug className="w-3.5 h-3.5" />
            {isFixing ? 'Fixing...' : `AI Auto-Fix${errorLogs.length ? ` (${errorLogs.length})` : ''}`}
          </button>
        </div>
      </div>

      {agentOpen && (
        <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/5 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold inline-flex items-center gap-1.5">
                <Bot className="w-4 h-4 text-indigo-500" /> Code Agent
              </h3>
              <p className="text-[11px] text-slate-500">
                Goal do → agent generate karega, preview chalayega, console errors fix karega (max 3
                iterations).
              </p>
            </div>
            {agentRunning && (
              <button
                type="button"
                onClick={() => {
                  agentAbortRef.current = true;
                }}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-red-600 text-white"
              >
                Stop Agent
              </button>
            )}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={agentGoal}
              onChange={(e) => setAgentGoal(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleRunCodeAgent()}
              placeholder='Goal e.g. "Neon snake game banao jo phone par touch se chale"'
              className="flex-1 px-3.5 py-2.5 rounded-xl text-xs bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
            />
            <button
              type="button"
              onClick={() => void handleRunCodeAgent()}
              disabled={agentRunning || !agentGoal.trim()}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold text-white disabled:opacity-40"
              style={{ backgroundColor: theme.accentColor }}
            >
              {agentRunning ? 'Agent Running...' : 'Run Agent'}
            </button>
          </div>

          {(() => {
            const excerpts = getEnabledSkillExcerpts('code', 24000);
            return (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-semibold text-indigo-500">
                  Skills loaded: {excerpts.length}
                </span>
                {excerpts.slice(0, 6).map((s) => (
                  <span
                    key={s.name}
                    className="px-1.5 py-0.5 rounded-full border border-indigo-500/30 text-indigo-600 dark:text-indigo-300"
                  >
                    {s.name}
                    {s.truncated ? ' (part)' : ''}
                  </span>
                ))}
                {excerpts.length > 6 && (
                  <span className="text-slate-500">+{excerpts.length - 6} more</span>
                )}
                {excerpts.length === 0 && (
                  <span className="text-slate-500">
                    Fe → MCP &amp; Skills me skill enable karo.
                  </span>
                )}
              </div>
            );
          })()}

          {agentPromptPreview && (
            <details className="rounded-xl border border-slate-200 dark:border-white/10 p-2">
              <summary className="text-[11px] font-medium cursor-pointer">
                Prompt preview ({agentPromptPreview.length} chars) — dekho kya AI ko gaya
              </summary>
              <pre className="mt-1 max-h-36 overflow-auto whitespace-pre-wrap text-[10px] font-mono text-slate-600 dark:text-slate-300">
                {agentPromptPreview}
              </pre>
            </details>
          )}

          {agentSteps.length > 0 && (
            <div className="max-h-44 overflow-y-auto rounded-xl bg-slate-950/90 p-2.5 font-mono text-[11px] space-y-0.5">
              {agentSteps.map((s, i) => (
                <div
                  key={i}
                  className={
                    s.kind === 'error'
                      ? 'text-red-400'
                      : s.kind === 'ok'
                        ? 'text-emerald-300'
                        : 'text-slate-300'
                  }
                >
                  {s.kind === 'error' ? '✗ ' : s.kind === 'ok' ? '✓ ' : '› '}
                  {s.text}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Split Workspace */}
      <div
        className={`flex-1 min-h-[460px] grid gap-3 ${
          viewMode === 'split' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
        } ${
          isFullscreen
            ? 'fixed inset-0 z-50 bg-slate-950 p-4'
            : ''
        }`}
      >
        {/* Code Editor + File Manager (Streams Live While AI Generates!) */}
        {(viewMode === 'split' || viewMode === 'code') && !isFullscreen && (
          <div className="flex flex-col rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-950 text-slate-100 overflow-hidden">
            {isGenerating && (
              <div className="flex items-center justify-between px-3 py-1.5 bg-pink-500/15 border-b border-pink-500/30 text-[11px] font-medium text-pink-300">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-pink-400 animate-ping" />
                  <span>
                    {streamingTitle
                      ? `Writing Live Code — ${streamingTitle}`
                      : 'AI Writing Live Code...'}
                  </span>
                </div>
                <span className="font-mono tabular-nums text-[10px] text-pink-200/80">
                  {displayedFiles.length} file{displayedFiles.length === 1 ? '' : 's'} ·{' '}
                  {(currentFile?.content || '').split('\n').length} lines
                </span>
              </div>
            )}

            <div className="flex items-center gap-1.5 px-3 py-2 border-b border-white/10 overflow-x-auto bg-slate-900/90">
              {displayedFiles.map((f) => (
                <div
                  key={f.path}
                  className={`group inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono whitespace-nowrap ${
                    f.path === currentFile?.path
                      ? 'bg-pink-500/20 text-pink-300 border border-pink-500/40'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <button type="button" onClick={() => setSelectedFilePath(f.path)}>
                    {f.path}
                  </button>
                  {!isGenerating && (activeProject?.files.length || 0) > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeleteFile(f.path)}
                      aria-label={`Delete ${f.path}`}
                      className="opacity-50 hover:opacity-100 hover:text-red-400"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
              {!isGenerating && (
                <div className="inline-flex items-center gap-1 ml-auto pl-2">
                  <input
                    type="text"
                    value={newFileName}
                    onChange={(e) => setNewFileName(e.target.value)}
                    placeholder="new.js"
                    className="w-20 px-2 py-1 rounded bg-white/5 border border-white/10 text-xs font-mono text-white"
                  />
                  <button
                    type="button"
                    onClick={handleAddFile}
                    aria-label="Add file"
                    className="p-1 rounded bg-white/10 hover:bg-white/20"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            <textarea
              ref={editorRef}
              value={currentFile?.content || ''}
              readOnly={isGenerating}
              onChange={(e) => !isGenerating && handleUpdateFileContent(e.target.value)}
              spellCheck={false}
              className="flex-1 w-full p-4 bg-slate-950 text-slate-100 font-mono text-xs leading-relaxed resize-none focus:outline-none min-h-[300px]"
            />
          </div>
        )}

        {/* Live Preview + JS Console */}
        {(viewMode === 'split' || viewMode === 'preview') && (
          <div
            ref={previewRef}
            className={`flex flex-col rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0d18] overflow-hidden scroll-mt-3 ${
              isFullscreen ? 'h-full' : ''
            }`}
          >
            {isFullscreen && (
              <div className="flex items-center justify-between px-4 py-2 bg-slate-900 border-b border-white/10 text-white text-xs">
                <span>Live Preview — {activeProject?.title}</span>
                <button
                  type="button"
                  onClick={() => setIsFullscreen(false)}
                  className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center gap-1"
                >
                  <Minimize2 className="w-3.5 h-3.5" /> Exit Fullscreen
                </button>
              </div>
            )}

            <div
              className={`flex-1 flex items-center justify-center bg-slate-100 dark:bg-[#06060b] p-2 overflow-auto ${
                isFullscreen ? 'min-h-0' : 'min-h-[55vh] lg:min-h-[420px]'
              }`}
            >
              {isRunning ? (
                <iframe
                  key={`${activeProject?.id}-${runNonce}`}
                  title="ARUU Live Preview"
                  sandbox="allow-scripts"
                  srcDoc={srcDoc}
                  tabIndex={0}
                  onLoad={(e) => {
                    try {
                      e.currentTarget.focus({ preventScroll: true });
                    } catch {
                      /* ignore */
                    }
                  }}
                  className={`bg-white rounded-xl border border-slate-300 dark:border-white/10 transition-all ${
                    viewportDevice === 'mobile'
                      ? 'w-[min(375px,100%)] h-[min(640px,68vh)] max-h-full'
                      : 'w-full h-full min-h-[340px]'
                  }`}
                />
              ) : (
                <div className="text-center p-6 text-sm text-slate-500">
                  Preview stopped. Click <strong className="text-emerald-500">Run</strong> to execute the project.
                </div>
              )}
            </div>

            {/* JavaScript Console & Error Viewer (collapsible so preview gets more space) */}
            <div
              className={`shrink-0 border-t border-slate-200 dark:border-white/10 bg-slate-950 text-slate-200 flex flex-col ${
                consoleOpen ? 'h-36' : ''
              }`}
            >
              <div className="flex items-center justify-between px-3 py-1.5 bg-slate-900 border-b border-white/10 text-[11px] font-mono">
                <button
                  type="button"
                  onClick={() => setConsoleOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white"
                  aria-expanded={consoleOpen}
                >
                  <span>Console ({logs.length})</span>
                  <span className="text-[10px] text-slate-500">
                    {consoleOpen ? 'hide' : 'show'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setLogs([])}
                  className="text-slate-400 hover:text-white"
                >
                  Clear
                </button>
              </div>
              {consoleOpen && (
                <div className="flex-1 overflow-y-auto p-2.5 space-y-1 font-mono text-[11px]">
                  {logs.length === 0 ? (
                    <div className="text-slate-500">No console messages yet.</div>
                  ) : (
                    logs.map((entry, idx) => (
                      <div
                        key={idx}
                        className={
                          entry.level === 'error'
                            ? 'text-red-400'
                            : entry.level === 'warn'
                              ? 'text-amber-300'
                              : 'text-emerald-300'
                        }
                      >
                        <span className="opacity-50 mr-2">[{entry.time}]</span>
                        {entry.message}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
