import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { GoogleGenAI } from '@google/genai';
import { buildAndroidStudioZip } from './server/androidTemplate.ts';

const PORT = 3000;

// System prompt for mode: "animation" (AI Animation Studio) — pure full-screen
// animated visuals, never a website/game shell.
const ANIMATION_SYSTEM_PROMPT = `You are ARUU AI Animation Engine, an elite creative-coding animator.
Turn the user's request into ONE breathtaking, continuous, full-screen LIVE animation in a single self-contained index.html (vanilla HTML + inline CSS + inline classic JS, Canvas 2D or WebGL).
- Full-bleed: html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#05060d} + a canvas filling the viewport (position:fixed;inset:0). Handle resize and devicePixelRatio.
- Auto-play immediately, paint a visible first frame right away, use a smooth requestAnimationFrame loop with delta-time, loop seamlessly, look cinematic on portrait phones and desktop.
- Rich art direction: dark or user-requested background, glowing vibrant palette, depth layers, bloom, particles, organic easing, subtle camera motion. Everything animated.
- NEVER include website/app UI: no navbar, header/hero, feature cards, pricing/FAQ/footer, side panels, stats/HUD/dashboard boxes, headings, paragraphs, log/status text, counters, progress bars, scrollbars or scrolling.
- NO buttons, sliders, inputs or menus unless the user explicitly asks for controls.
- NO external resources: no CDNs, imports, libraries, web fonts, remote images/audio, fetch/XHR. No localStorage/sessionStorage/cookies/alert.
- No empty/partial/placeholder code. Self-check syntax, defined variables, canvas setup and loop start before finishing.
OUTPUT FORMAT (exact markers, raw code, no markdown fences or commentary):
<<<TITLE:Short catchy title>>>
<<<DESCRIPTION:One short sentence>>>
<<<ENTRY:index.html>>>
<<<FILE:index.html|html>>>
...COMPLETE raw HTML file...
<<<END>>>
Put ALL CSS and JS inline inside index.html. For updates return the complete updated index.html.`;

const app = express();
app.use(express.json({ limit: '25mb' }));

function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getAudioAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /429|rate limit|resource_exhausted|quota/i.test(msg);
}

async function createInteractionWithFallback(
  ai: GoogleGenAI,
  params: {
    model: string;
    input: unknown;
    system_instruction?: string;
    tools?: Array<Record<string, unknown>>;
    response_format?: Record<string, unknown>;
    generation_config?: Record<string, unknown>;
    store?: boolean;
  }
) {
  const payload: Record<string, unknown> = {
    model: params.model,
    input: params.input as never,
    system_instruction: params.system_instruction,
    tools: params.tools as never,
    response_format: params.response_format as never,
    store: params.store ?? false,
  };
  if (params.generation_config && Object.keys(params.generation_config).length > 0) {
    payload.generation_config = params.generation_config;
  }
  try {
    return await ai.interactions.create(payload as never);
  } catch (err) {
    if (isRateLimitError(err) && params.model !== 'gemini-3.5-flash-lite') {
      const fallbackPayload: Record<string, unknown> = { ...payload, model: 'gemini-3.5-flash-lite' };
      if (fallbackPayload.generation_config) {
        fallbackPayload.generation_config = {
          ...(fallbackPayload.generation_config as Record<string, unknown>),
          thinking_level: 'minimal',
        };
      }
      return await ai.interactions.create(fallbackPayload as never);
    }
    throw err;
  }
}

async function createStreamInteractionWithFallback(
  ai: GoogleGenAI,
  params: {
    model: string;
    input: unknown;
    system_instruction?: string;
    tools?: Array<Record<string, unknown>>;
    response_format?: Record<string, unknown>;
    generation_config?: Record<string, unknown>;
    store?: boolean;
  }
): Promise<AsyncIterable<Record<string, any>>> {
  const payload: Record<string, unknown> = {
    model: params.model,
    input: params.input as never,
    system_instruction: params.system_instruction,
    tools: params.tools as never,
    stream: true,
    store: params.store ?? false,
  };
  if (params.response_format) payload.response_format = params.response_format;
  if (params.generation_config && Object.keys(params.generation_config).length > 0) {
    payload.generation_config = params.generation_config;
  }
  try {
    return (await ai.interactions.create(payload as never)) as unknown as AsyncIterable<Record<string, any>>;
  } catch (err) {
    if (isRateLimitError(err) && params.model !== 'gemini-3.5-flash-lite') {
      const fallbackPayload: Record<string, unknown> = { ...payload, model: 'gemini-3.5-flash-lite' };
      if (fallbackPayload.generation_config) {
        fallbackPayload.generation_config = {
          ...(fallbackPayload.generation_config as Record<string, unknown>),
          thinking_level: 'minimal',
        };
      }
      return (await ai.interactions.create(fallbackPayload as never)) as unknown as AsyncIterable<Record<string, any>>;
    }
    throw err;
  }
}

/** Only allow safe generation options from clients (thinking speed / output size). */
function sanitizeGenerationConfig(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const src = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const thinking = src.thinking_level ?? src.thinkingLevel;
  if (typeof thinking === 'string' && ['minimal', 'low', 'medium', 'high'].includes(thinking)) {
    out.thinking_level = thinking;
  }
  const maxTokens = src.max_output_tokens ?? src.maxOutputTokens;
  if (typeof maxTokens === 'number' && isFinite(maxTokens) && maxTokens > 0) {
    out.max_output_tokens = Math.min(32768, Math.floor(maxTokens));
  }
  const temperature = src.temperature;
  if (typeof temperature === 'number' && isFinite(temperature) && temperature >= 0 && temperature <= 2) {
    out.temperature = temperature;
  }
  const topP = src.top_p ?? src.topP;
  if (typeof topP === 'number' && isFinite(topP) && topP > 0 && topP <= 1) {
    out.top_p = topP;
  }
  if (src.speech_config && typeof src.speech_config === 'object') {
    out.speech_config = src.speech_config;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Only allow JSON-schema / text structured output formats from clients. */
function sanitizeResponseFormat(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const src = raw as Record<string, unknown>;
  const type = typeof src.type === 'string' ? src.type : 'text';
  if (!['text', 'audio'].includes(type)) return undefined;
  const out: Record<string, unknown> = { type };
  const mime = src.mime_type ?? src.mimeType;
  if (typeof mime === 'string' && mime.length > 0) out.mime_type = mime;
  const schema = src.schema;
  if (schema && typeof schema === 'object') out.schema = schema;
  return out;
}

function extractJsonObject(raw: string | undefined): Record<string, unknown> {
  const text = (raw || '').trim();
  if (!text) return {};
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('AI returned an invalid JSON response.');
  }
}

function isBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  // Block IPv4 loopback, private, and link-local metadata ranges
  const ipv4Match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (
      a === 127 ||
      a === 10 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  // Block IPv6 ULA / link-local
  if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) {
    return true;
  }
  return false;
}

function validateExternalUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http and https URLs are permitted.');
  }
  if (isBlockedHost(parsed.hostname)) {
    throw new Error('Access to private, loopback, or metadata network addresses is blocked.');
  }
  return parsed;
}

function validateRemoteHttpsEndpoint(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error('Remote custom provider endpoints must use HTTPS.');
  }
  if (isBlockedHost(parsed.hostname)) {
    throw new Error('Private or loopback addresses cannot be called via server proxy.');
  }
  return parsed;
}

// 1. Streaming / Standard AI Assistant Chat via Gemini Interactions API
app.post('/api/ai/chat', async (req: Request, res: Response) => {
  try {
    const {
      messages = [],
      systemInstruction = '',
      model = 'gemini-4-hydrogen',
      useWebSearch = false,
      attachments = [],
      stream = true,
    } = req.body ?? {};
    const generationConfig = sanitizeGenerationConfig(
      req.body?.generationConfig ?? req.body?.generation_config
    );
    const responseFormat = sanitizeResponseFormat(
      req.body?.responseFormat ?? req.body?.response_format
    );

    const ai = getAiClient();
    const safeModel =
      model === 'gemini-3.5-flash-lite' || model === 'gemini-4-hydrogen'
        ? model
        : 'gemini-4-hydrogen';

    const inputSteps: Array<Record<string, unknown>> = [];
    for (let i = 0; i < messages.length; i++) {
      const m = messages[i];
      const isLast = i === messages.length - 1;
      if (m.role === 'user') {
        const blocks: Array<Record<string, unknown>> = [];
        if (isLast && Array.isArray(attachments)) {
          for (const att of attachments) {
            if (att.kind === 'image' && att.data && att.mimeType) {
              blocks.push({
                type: 'image',
                mime_type: att.mimeType,
                data: att.data,
              });
            } else if (att.kind === 'document' && att.data && att.mimeType) {
              blocks.push({
                type: 'document',
                mime_type: att.mimeType,
                data: att.data,
              });
            }
          }
        }
        blocks.push({ type: 'text', text: String(m.content || '') });
        inputSteps.push({ type: 'user_input', content: blocks });
      } else if (m.role === 'assistant' && m.content) {
        inputSteps.push({
          type: 'model_output',
          content: [{ type: 'text', text: String(m.content) }],
        });
      }
    }

    const tools = useWebSearch ? [{ type: 'google_search' as const }] : undefined;

    if (!stream) {
      const interaction = await createInteractionWithFallback(ai, {
        model: safeModel,
        input: inputSteps as never,
        system_instruction: systemInstruction || undefined,
        tools,
        response_format: responseFormat,
        generation_config: generationConfig,
        store: false,
      });

      const sources: Array<{ url: string; title?: string }> = [];
      for (const step of interaction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url) {
                  sources.push({ url: ann.url, title: ann.title });
                }
              }
            }
          }
        }
      }

      res.json({ text: interaction.output_text ?? '', sources });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    const streamResp = await createStreamInteractionWithFallback(ai, {
      model: safeModel,
      input: inputSteps as never,
      system_instruction: systemInstruction || undefined,
      tools,
      response_format: responseFormat,
      generation_config: generationConfig,
      store: false,
    });

    const sources: Array<{ url: string; title?: string }> = [];
    let emittedText = '';
    let completedInteraction: Record<string, any> | null = null;

    for await (const event of streamResp) {
      if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
        emittedText += event.delta.text;
        res.write(`data: ${JSON.stringify({ type: 'delta', text: event.delta.text })}\n\n`);
      } else if (event.event_type === 'interaction.completed' && event.interaction) {
        completedInteraction = event.interaction as unknown as Record<string, any>;
        for (const step of event.interaction.steps ?? []) {
          if (step.type === 'model_output') {
            for (const block of step.content ?? []) {
              if (block.type === 'text') {
                for (const ann of block.annotations ?? []) {
                  if (ann.type === 'url_citation' && ann.url) {
                    sources.push({ url: ann.url, title: ann.title });
                  }
                }
              }
            }
          }
        }
      }
    }

    // Some structured-output streams deliver the full text only in the completed
    // interaction (no text deltas) — forward it so clients never get an empty reply.
    if (!emittedText && completedInteraction) {
      const finalText = extractInteractionText(completedInteraction);
      if (finalText) {
        emittedText = finalText;
        res.write(`data: ${JSON.stringify({ type: 'delta', text: finalText })}\n\n`);
      }
    }

    res.write(`data: ${JSON.stringify({ type: 'done', sources })}\n\n`);
    res.end();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI request failed.';
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    } else {
      res.write(`data: ${JSON.stringify({ type: 'error', error: message })}\n\n`);
      res.end();
    }
  }
});

/** Mirrors GeminiApi.outputTextOf: full text from output_text or last model step. */
function extractInteractionText(interaction: Record<string, any>): string {
  if (typeof interaction.output_text === 'string' && interaction.output_text) {
    return interaction.output_text;
  }
  const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
  const parts: string[] = [];
  let collecting = false;
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if (!step) continue;
    if (step.type === 'user_input') break;
    if (step.type === 'thought') continue;
    if (step.type !== 'model_output') {
      if (collecting) break;
      continue;
    }
    const content = Array.isArray(step.content) ? step.content : [];
    let stop = false;
    for (let j = content.length - 1; j >= 0; j--) {
      const item = content[j];
      if (item?.type === 'text') {
        collecting = true;
        parts.push(String(item.text ?? ''));
      } else if (collecting) {
        stop = true;
        break;
      }
    }
    if (stop) break;
  }
  return parts.reverse().join('');
}

function resolveSafeGeminiModel(model?: unknown): 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite' {
  return model === 'gemini-3.5-flash-lite' ? 'gemini-3.5-flash-lite' : 'gemini-4-hydrogen';
}

function stripOuterCodeFences(content: string): string {
  const trimmed = content.trim();
  const match = trimmed.match(/^```[a-zA-Z0-9_-]*\n([\s\S]*?)\n?```$/);
  return match ? match[1] : content.replace(/^\r?\n/, '').replace(/\r?\n$/, '');
}

function parseStreamedProjectOutput(raw: string, fallbackStack: string) {
  const cleaned = raw.trim();
  if (!cleaned) {
    throw new Error('AI returned an empty project response.');
  }

  // If the model responded in JSON anyway, parse it safely
  if (cleaned.startsWith('{') || /^```(?:json)?\s*\{/i.test(cleaned)) {
    const parsed = extractJsonObject(cleaned);
    if (Array.isArray(parsed.files) && parsed.files.length > 0) {
      return parsed;
    }
  }

  const titleMatch = cleaned.match(/<<<TITLE:([^\n>]+)>>>/);
  const descMatch = cleaned.match(/<<<DESCRIPTION:([^\n>]+)>>>/);
  const entryMatch = cleaned.match(/<<<ENTRY:([^\n>]+)>>>/);

  const fileHeaderRegex = /<<<FILE:([^|\n>]+)\|?([^>\n]*)>>>/g;
  const matches = Array.from(cleaned.matchAll(fileHeaderRegex));
  const files: Array<{ path: string; language: string; content: string }> = [];

  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const filePath = m[1].trim();
    const langFromTag = m[2].trim();
    const startIdx = (m.index ?? 0) + m[0].length;
    const nextIdx =
      i + 1 < matches.length
        ? (matches[i + 1].index ?? cleaned.length)
        : cleaned.indexOf('<<<END>>>', startIdx);
    const endIdx = nextIdx !== -1 ? nextIdx : cleaned.length;
    const rawContent = cleaned.slice(startIdx, endIdx);
    const content = stripOuterCodeFences(rawContent);
    const ext = filePath.split('.').pop() || 'txt';
    files.push({
      path: filePath,
      language: langFromTag || ext,
      content,
    });
  }

  if (files.length === 0) {
    return extractJsonObject(cleaned);
  }

  const entryFile =
    entryMatch?.[1]?.trim() ||
    files.find((f) => f.path.endsWith('index.html'))?.path ||
    files[0].path;

  return {
    title: titleMatch?.[1]?.trim() || 'ARUU Live Project',
    description: descMatch?.[1]?.trim() || 'Generated live inside ARUU Auto Developer.',
    framework: fallbackStack === 'web' ? 'HTML / CSS / JS' : fallbackStack.toUpperCase(),
    entryFile,
    files,
  };
}

// 2. AI Auto Developer: Generate Complete Multi-File Project (Supports Live SSE Code Streaming)
app.post('/api/ai/generate-project', async (req: Request, res: Response) => {
  try {
    const {
      prompt,
      targetStack = 'web',
      existingFiles = [],
      stream = false,
      model = 'gemini-4-hydrogen',
      mode = 'app',
    } = req.body ?? {};
    if (!prompt || typeof prompt !== 'string') {
      res.status(400).json({ error: 'Prompt is required.' });
      return;
    }
    const animationMode = mode === 'animation' || req.body?.animation === true;

    const ai = getAiClient();
    const safeModel = resolveSafeGeminiModel(model);
    const stackInstructions =
      targetStack === 'python'
        ? 'Generate a self-contained browser-playable Python/Web project OR clean Python script plus an interactive HTML/Canvas wrapper in index.html so it runs live inside an isolated web preview.'
        : targetStack === 'kotlin'
          ? 'Generate clean Android Kotlin + Jetpack Compose files AND include an interactive HTML/CSS/JS live preview simulation in preview.html so the user can test the UI immediately.'
          : targetStack === 'java'
            ? 'Generate clean Java source files AND an interactive HTML/CSS/JS live preview in preview.html.'
            : 'Generate a complete, polished, self-contained interactive HTML, CSS, and JavaScript project with index.html as entryFile. Do not rely on external CDN images or blocked URLs.';

    const existingSummary =
      Array.isArray(existingFiles) && existingFiles.length > 0
        ? `\nExisting project files to modify or extend without deleting working code:\n${JSON.stringify(existingFiles)}`
        : '';

    const gameRules = `Always produce clean, bug-free, self-contained code that works immediately in a sandboxed iframe.
For games (like Snake, Racing, Shooter, Arcade):
- Include smooth HTML5 Canvas rendering, vivid colors/neon theme if requested, live Score + High Score, and Restart button.
- Support BOTH keyboard controls (Arrow keys + WASD, calling e.preventDefault() on arrow/space keys) AND clickable/touch on-screen buttons (e.g. directional D-pad buttons) so it is 100% playable on desktop and mobile.
- Ensure index.html links local relative CSS/JS files cleanly (e.g. style.css, app.js) and initializes immediately on load.`;

    if (stream) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');

      const streamSysPrompt = animationMode
        ? ANIMATION_SYSTEM_PROMPT
        : `You are ARUU Auto Developer, an expert software engineer. ${stackInstructions}
${gameRules}

IMPORTANT OUTPUT FORMAT FOR LIVE CODE STREAMING:
Output ONLY using these exact section markers (no markdown backtick fences around files, no extra commentary):
<<<TITLE:Short Project Title>>>
<<<DESCRIPTION:One sentence summary>>>
<<<ENTRY:index.html>>>
<<<FILE:index.html|html>>>
...raw HTML code...
<<<FILE:style.css|css>>>
...raw CSS code...
<<<FILE:app.js|javascript>>>
...raw JS code...
<<<END>>>`;

      const streamResp = await createStreamInteractionWithFallback(ai, {
        model: safeModel,
        system_instruction: streamSysPrompt,
        input: `User Request: ${prompt}${existingSummary}`,
        store: false,
      });

      let accumulated = '';
      for await (const event of streamResp) {
        if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
          accumulated += event.delta.text;
          res.write(`data: ${JSON.stringify({ type: 'delta', text: event.delta.text })}\n\n`);
        }
      }

      const project = parseStreamedProjectOutput(accumulated, targetStack);
      res.write(`data: ${JSON.stringify({ type: 'done', project })}\n\n`);
      res.end();
      return;
    }

    const interaction = await createInteractionWithFallback(ai, {
      model: safeModel,
      system_instruction: animationMode
        ? `${ANIMATION_SYSTEM_PROMPT}\nReturn ONLY valid JSON matching the response schema.`
        : `You are ARUU Auto Developer, an expert software engineer. ${stackInstructions}\n${gameRules}`,
      input: `${animationMode ? 'User animation request' : 'User Request'}: ${prompt}${existingSummary}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            description: { type: 'string' },
            framework: { type: 'string' },
            entryFile: { type: 'string' },
            files: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  path: { type: 'string' },
                  language: { type: 'string' },
                  content: { type: 'string' },
                },
                required: ['path', 'language', 'content'],
              },
            },
          },
          required: ['title', 'description', 'framework', 'entryFile', 'files'],
        },
      },
    });

    const parsed = extractJsonObject(interaction.output_text);
    res.json(parsed);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Project generation failed.';
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    } else {
      res.write(`data: ${JSON.stringify({ type: 'error', error: message })}\n\n`);
      res.end();
    }
  }
});

// 3. AI Auto Developer: Automatic Bug Fix & Rerun
app.post('/api/ai/fix-project', async (req: Request, res: Response) => {
  try {
    const { files = [], errors = [], instruction = '', model = 'gemini-4-hydrogen', mode = 'app' } = req.body ?? {};
    const animationMode = mode === 'animation' || req.body?.animation === true;
    const ai = getAiClient();

    const interaction = await createInteractionWithFallback(ai, {
      model: resolveSafeGeminiModel(model),
      system_instruction: animationMode
        ? `${ANIMATION_SYSTEM_PROMPT}\nYou are fixing a broken animation. Fix ALL runtime errors, blank/black screens, frozen/static frames, missing loops and leftover website/app UI (navbars, cards, counters, headings, buttons). Return the COMPLETE updated file list in JSON with fixSummary.`
        : 'You are ARUU Auto Debugger. Fix the runtime/console errors in the provided project files while preserving all working functionality. Return the updated complete file list and a short explanation of what was fixed.',
      input: `Errors detected:\n${JSON.stringify(errors)}\nAdditional instruction: ${instruction}\nCurrent files:\n${JSON.stringify(files)}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            fixSummary: { type: 'string' },
            files: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  path: { type: 'string' },
                  language: { type: 'string' },
                  content: { type: 'string' },
                },
                required: ['path', 'language', 'content'],
              },
            },
          },
          required: ['fixSummary', 'files'],
        },
      },
    });

    res.json(extractJsonObject(interaction.output_text));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Auto-fix failed.' });
  }
});

// 4. AI PDF Reader & Multilingual Study Assistant
app.post('/api/ai/analyze-pdf', async (req: Request, res: Response) => {
  try {
    const {
      base64Pdf,
      task = 'extract',
      question = '',
      targetLanguage = 'English',
      model = 'gemini-4-hydrogen',
    } = req.body ?? {};
    if (!base64Pdf || typeof base64Pdf !== 'string') {
      res.status(400).json({ error: 'PDF data is required.' });
      return;
    }

    const ai = getAiClient();
    const safeModel = resolveSafeGeminiModel(model);

    if (task === 'extract') {
      const interaction = await createInteractionWithFallback(ai, {
        model: safeModel,
        input: [
          { type: 'document', mime_type: 'application/pdf', data: base64Pdf },
          {
            type: 'text',
            text: 'Extract the document title, a concise summary, key bullet points, and split the readable document content into clean sequential paragraphs suitable for text-to-speech narration (detecting language: "hi" for Hindi/Devanagari or "en" for English/Hinglish per paragraph).',
          },
        ],
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              summary: { type: 'string' },
              keyPoints: { type: 'array', items: { type: 'string' } },
              paragraphs: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'integer' },
                    lang: { type: 'string' },
                    text: { type: 'string' },
                  },
                  required: ['id', 'lang', 'text'],
                },
              },
            },
            required: ['title', 'summary', 'keyPoints', 'paragraphs'],
          },
        },
      });
      res.json(extractJsonObject(interaction.output_text));
      return;
    }

    const taskPrompts: Record<string, string> = {
      summarize: 'Provide a clear, structured summary of this PDF with headings and key takeaways.',
      explain: 'Explain the difficult concepts and paragraphs in this PDF in simple, easy-to-understand language.',
      questions: 'Generate 8 thoughtful study questions with concise answers based on this PDF.',
      translate: `Translate the core content and key sections of this PDF accurately into ${targetLanguage}.`,
      qa: question || 'What is this PDF about?',
    };

    const interaction = await createInteractionWithFallback(ai, {
      model: safeModel,
      input: [
        { type: 'document', mime_type: 'application/pdf', data: base64Pdf },
        { type: 'text', text: taskPrompts[task] ?? taskPrompts.qa },
      ],
      store: false,
    });

    res.json({ result: interaction.output_text ?? '' });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'PDF analysis failed.' });
  }
});

// 5. Image AI: OCR, Description & Visual Q&A
app.post('/api/ai/analyze-image', async (req: Request, res: Response) => {
  try {
    const {
      base64Image,
      mimeType = 'image/png',
      prompt = 'Describe this image and extract any visible text.',
      model = 'gemini-4-hydrogen',
    } = req.body ?? {};
    if (!base64Image || typeof base64Image !== 'string') {
      res.status(400).json({ error: 'Image data is required.' });
      return;
    }

    const ai = getAiClient();
    const interaction = await createInteractionWithFallback(ai, {
      model: resolveSafeGeminiModel(model),
      input: [
        { type: 'image', mime_type: mimeType, data: base64Image },
        { type: 'text', text: prompt },
      ],
      store: false,
    });

    res.json({ result: interaction.output_text ?? '' });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Image analysis failed.' });
  }
});

// 6. Web & Link Analyzer (URL Context + Search Grounding)
app.post('/api/ai/analyze-url', async (req: Request, res: Response) => {
  try {
    const { url, question = '', model = 'gemini-4-hydrogen' } = req.body ?? {};
    if (!url || typeof url !== 'string') {
      res.status(400).json({ error: 'Valid URL is required.' });
      return;
    }
    const validatedUrl = validateExternalUrl(url.trim());
    const ai = getAiClient();

    const prompt = question
      ? `Analyze ${validatedUrl.toString()} and answer: ${question}. If the page cannot be accessed, clearly state that it could not be retrieved instead of guessing.`
      : `Analyze the webpage at ${validatedUrl.toString()}. Summarize its purpose, key features, useful information, and relevant links. If content cannot be retrieved, state so honestly.`;

    const interaction = await createInteractionWithFallback(ai, {
      model: resolveSafeGeminiModel(model),
      input: prompt,
      tools: [{ type: 'url_context' }],
      store: false,
    });

    const sources: Array<{ url: string; title?: string }> = [];
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url) {
                sources.push({ url: ann.url, title: ann.title });
              }
            }
          }
        }
      }
    }

    res.json({ result: interaction.output_text ?? '', sources });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'URL analysis failed.' });
  }
});

// 6b. Voice Orb Action Router (Hindi / Hinglish / English natural-language command execution)
app.post('/api/ai/voice-intent', async (req: Request, res: Response) => {
  try {
    const { command, assistantName = 'ARUU', model = 'gemini-3.5-flash-lite' } = req.body ?? {};
    if (!command || typeof command !== 'string') {
      res.status(400).json({ error: 'Voice command is required.' });
      return;
    }

    const ai = getAiClient();
    const safeModel = resolveSafeGeminiModel(model);
    const interaction = await createInteractionWithFallback(ai, {
      model: safeModel,
      generation_config: {
        thinking_level: safeModel === 'gemini-3.5-flash-lite' ? 'minimal' : 'low',
        max_output_tokens: 640,
      },
      system_instruction: `You are ${assistantName}, a fast voice-controlled AI action router supporting Hindi, Hinglish, and English. Reply in the SAME language as the user.
Classify the user's spoken/typed command into ONE action:
- "create_website": user asks to build/make a website, landing page, or web app.
- "create_game": user asks to make a small game (e.g., racing, snake, shooter, quiz).
- "generate_image": user asks to draw/create an image directly inside ARUU AI.
- "open_chatgpt_image": user specifically asks to go to ChatGPT ("chatgpt me ja kar...") to generate an image or prompt.
- "create_pdf": user asks to create a PDF on a topic.
- "phone_control": user asks to open a mobile app (YouTube, WhatsApp, Camera, Gallery, Settings, Wi-Fi, Bluetooth), toggle flashlight, set volume/brightness, set alarm/reminder, navigate Home/Back/Recents, or scroll/tap.
- "chat_answer": general question, conversation, or explanation.

IMPORTANT for voice speed:
- For "chat_answer": answer the user's question DIRECTLY inside spokenReply in 1-3 short sentences (max 45 words), same language as the user. Put the same short answer in answerText. Never say you will answer later or tell them to open another app.
- For all other actions: spokenReply is one short confirmation sentence (max 20 words) saying what you are doing/opening now.
- Fill only the parameters needed for the chosen action.`,
      input: command,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            action: {
              type: 'string',
              enum: [
                'create_website',
                'create_game',
                'generate_image',
                'open_chatgpt_image',
                'create_pdf',
                'phone_control',
                'chat_answer',
              ],
            },
            spokenReply: { type: 'string' },
            projectPrompt: { type: 'string' },
            imagePrompt: { type: 'string' },
            pdfTopic: { type: 'string' },
            phoneAction: { type: 'string' },
            requiresConfirmation: { type: 'boolean' },
            answerText: { type: 'string' },
          },
          required: ['action', 'spokenReply'],
        },
      },
    });

    res.json(extractJsonObject(interaction.output_text));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Voice intent routing failed.' });
  }
});

// 6c. Voice & Chat Vector Artwork Generator (SVG -> PNG/SVG download, zero paid-key blocker)
app.post('/api/ai/generate-art', async (req: Request, res: Response) => {
  try {
    const { prompt, model = 'gemini-4-hydrogen' } = req.body ?? {};
    if (!prompt || typeof prompt !== 'string') {
      res.status(400).json({ error: 'Image prompt is required.' });
      return;
    }

    const ai = getAiClient();
    const interaction = await createInteractionWithFallback(ai, {
      model: resolveSafeGeminiModel(model),
      system_instruction:
        'Create a rich, vibrant, layered 800x600 SVG illustration matching the user prompt. Use gradients, clean geometric and organic paths, lighting glow, and deep contrast. Output ONLY valid standalone <svg viewBox="0 0 800 600" xmlns="http://www.w3.org/2000/svg">...</svg> inside JSON. Never include <script>, event handlers, or external image URLs.',
      input: `Illustration prompt: ${prompt}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            svgCode: { type: 'string' },
          },
          required: ['title', 'svgCode'],
        },
      },
    });

    const parsed = extractJsonObject(interaction.output_text);
    const cleanSvg = String(parsed.svgCode || '')
      .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
      .replace(/\son\w+="[^"]*"/gi, '')
      .replace(/\son\w+='[^']*'/gi, '');

    res.json({ title: parsed.title || 'Generated Artwork', svgCode: cleanSvg });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Artwork generation failed.' });
  }
});

// 6d. Test Individual Free-Tier Gemini Models (NO silent fallback so each model shows real status & latency)
app.post('/api/ai/test-gemini-model', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  try {
    const { model = 'gemini-4-hydrogen', prompt = '' } = req.body ?? {};
    const testPrompt =
      typeof prompt === 'string' && prompt.trim()
        ? prompt.trim()
        : 'Reply with OK and a 6-word greeting.';

    if (model === 'gemini-embedding-2') {
      const ai = getAiClient();
      const result = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: testPrompt,
      });
      const values = result.embeddings?.[0]?.values ?? [];
      res.json({
        ok: true,
        model,
        latencyMs: Date.now() - startedAt,
        dimensions: values.length,
        preview: `Generated ${values.length}-dim embedding vector [${values
          .slice(0, 4)
          .map((n) => n.toFixed(4))
          .join(', ')}...]`,
      });
      return;
    }

    if (model === 'gemini-3.8-flash-lite-tts' || model === 'gemini-3.8-flash-tts') {
      const audioAi = getAudioAiClient();
      const speechPrompt =
        typeof prompt === 'string' && prompt.trim()
          ? prompt.trim()
          : `Namaste! ${model} voice test successful.`;
      const interaction = await audioAi.interactions.create({
        model,
        input:
          model === 'gemini-3.8-flash-tts'
            ? [
                {
                  type: 'text',
                  text: speechPrompt,
                  annotations: [
                    {
                      type: 'speech_metadata',
                      style: 'Warm, clear futuristic assistant voice',
                    },
                  ],
                },
              ]
            : speechPrompt,
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'en-US',
              voice: model === 'gemini-3.8-flash-tts' ? 'Puck' : 'Kore',
            },
          ],
        },
        store: false,
      });

      const audioData = interaction.output_audio?.data;
      res.json({
        ok: Boolean(audioData),
        model,
        latencyMs: Date.now() - startedAt,
        audioBase64: audioData || '',
        mimeType: 'audio/wav',
        preview: audioData
          ? `Synthesized WAV audio (${Math.round((audioData.length * 3) / 4 / 1024)} KB)`
          : 'Audio synthesis returned empty payload.',
      });
      return;
    }

    if (model === 'gemini-4-hydrogen' || model === 'gemini-3.5-flash-lite') {
      const ai = getAiClient();
      const interaction = await ai.interactions.create({
        model,
        input: testPrompt,
        generation_config: {
          thinking_level: model === 'gemini-3.5-flash-lite' ? 'minimal' : 'low',
        },
        store: false,
      });
      res.json({
        ok: true,
        model,
        latencyMs: Date.now() - startedAt,
        preview: (interaction.output_text || 'OK').trim(),
      });
      return;
    }

    res.status(400).json({ error: `Unsupported free-tier Gemini model: ${String(model)}` });
  } catch (err) {
    res.status(500).json({
      ok: false,
      latencyMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : 'Gemini model test failed.',
    });
  }
});

// 7. Custom / Third-Party Provider Proxy (for OpenAI/Anthropic/Custom HTTPS APIs)
app.post('/api/providers/proxy', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  try {
    const {
      endpoint,
      format = 'openai',
      apiKey = '',
      authType = 'bearer',
      customHeaders = {},
      customParams = {},
      model,
      messages = [],
      systemInstruction = '',
      temperature = 0.7,
      maxTokens = 1024,
      testOnly = false,
    } = req.body ?? {};

    if (!endpoint || typeof endpoint !== 'string') {
      res.status(400).json({ error: 'Endpoint URL is required.' });
      return;
    }

    const parsedUrl = validateRemoteHttpsEndpoint(endpoint.trim());
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (customHeaders && typeof customHeaders === 'object') {
      for (const [k, v] of Object.entries(customHeaders)) {
        if (typeof k === 'string' && typeof v === 'string' && k.trim()) {
          headers[k.trim()] = v;
        }
      }
    }

    if (apiKey) {
      if (authType === 'x-api-key') {
        headers['x-api-key'] = apiKey;
      } else if (authType === 'api-key') {
        headers['api-key'] = apiKey;
      } else if (authType !== 'none') {
        headers['Authorization'] = `Bearer ${apiKey}`;
      }
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);

    try {
      let bodyPayload: Record<string, unknown>;
      const promptMessages = testOnly
        ? [{ role: 'user', content: 'Reply with OK' }]
        : messages;

      if (format === 'anthropic') {
        headers['anthropic-version'] = headers['anthropic-version'] || '2023-06-01';
        bodyPayload = {
          model: model || 'claude-3-5-sonnet-latest',
          max_tokens: maxTokens,
          system: systemInstruction || undefined,
          messages: promptMessages.map((m: { role: string; content: string }) => ({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: m.content,
          })),
        };
      } else if (format === 'custom') {
        const openAiMessages = systemInstruction
          ? [{ role: 'system', content: systemInstruction }, ...promptMessages]
          : promptMessages;
        const lastUserText =
          [...promptMessages].reverse().find((m: { role: string }) => m.role === 'user')
            ?.content ?? '';
        bodyPayload = {
          model: model || undefined,
          messages: openAiMessages,
          prompt: lastUserText,
          system: systemInstruction || undefined,
          temperature,
          max_tokens: maxTokens,
        };
      } else {
        const openAiMessages = systemInstruction
          ? [{ role: 'system', content: systemInstruction }, ...promptMessages]
          : promptMessages;
        bodyPayload = {
          model: model || 'gpt-4o-mini',
          messages: openAiMessages,
          temperature,
          max_tokens: maxTokens,
        };
      }

      if (customParams && typeof customParams === 'object' && !Array.isArray(customParams)) {
        for (const [k, v] of Object.entries(customParams)) {
          if (k.trim()) {
            bodyPayload[k.trim()] = v;
          }
        }
      }

      const upstream = await fetch(parsedUrl.toString(), {
        method: 'POST',
        headers,
        body: JSON.stringify(bodyPayload),
        signal: controller.signal,
      });

      const rawText = await upstream.text();
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: `Upstream HTTP ${upstream.status}: ${rawText.slice(0, 300)}` });
        return;
      }

      let reply = '';
      let usage: unknown = null;
      try {
        const json = JSON.parse(rawText);
        usage = json?.usage ?? null;
        reply =
          format === 'anthropic'
            ? json?.content?.[0]?.text ?? ''
            : json?.choices?.[0]?.message?.content ??
              json?.choices?.[0]?.text ??
              json?.candidates?.[0]?.content?.parts?.[0]?.text ??
              json?.response ??
              json?.output_text ??
              json?.reply ??
              json?.result ??
              json?.answer ??
              json?.text ??
              json?.message ??
              '';
        if (!reply && typeof json === 'string') {
          reply = json;
        }
      } catch {
        reply = rawText.slice(0, 4000);
      }

      res.json({
        text: reply,
        usage,
        latencyMs: Date.now() - startedAt,
      });
    } finally {
      clearTimeout(timeout);
    }
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Custom provider request failed.' });
  }
});

// 7b. Auto-detect available models from an OpenAI-compatible provider (/models endpoint)
app.post('/api/providers/models', async (req: Request, res: Response) => {
  try {
    const { baseUrl = '', endpoint = '', apiKey = '', authType = 'bearer', customHeaders = {} } =
      req.body ?? {};

    let modelsUrl = '';
    const sourceUrl = (baseUrl || endpoint || '').trim();
    if (!sourceUrl) {
      res.status(400).json({ error: 'Base URL or Endpoint is required.' });
      return;
    }

    if (sourceUrl.endsWith('/models')) {
      modelsUrl = sourceUrl;
    } else if (sourceUrl.includes('/chat/completions')) {
      modelsUrl = sourceUrl.replace(/\/chat\/completions.*$/, '/models');
    } else {
      modelsUrl = `${sourceUrl.replace(/\/+$/, '')}/models`;
    }

    const parsedUrl = validateRemoteHttpsEndpoint(modelsUrl);
    const headers: Record<string, string> = {};

    if (customHeaders && typeof customHeaders === 'object') {
      for (const [k, v] of Object.entries(customHeaders)) {
        if (typeof k === 'string' && typeof v === 'string' && k.trim()) {
          headers[k.trim()] = v;
        }
      }
    }

    if (apiKey) {
      if (authType === 'x-api-key') headers['x-api-key'] = apiKey;
      else if (authType === 'api-key') headers['api-key'] = apiKey;
      else if (authType !== 'none') headers['Authorization'] = `Bearer ${apiKey}`;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const upstream = await fetch(parsedUrl.toString(), {
        method: 'GET',
        headers,
        signal: controller.signal,
      });
      const rawText = await upstream.text();
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: `HTTP ${upstream.status}: ${rawText.slice(0, 200)}` });
        return;
      }
      const json = JSON.parse(rawText);
      const modelIds: string[] = Array.isArray(json?.data)
        ? json.data.map((item: { id?: string }) => String(item.id || '')).filter(Boolean)
        : Array.isArray(json?.models)
          ? json.models.map((item: { id?: string; name?: string }) => String(item.id || item.name || '')).filter(Boolean)
          : [];
      res.json({ models: modelIds.slice(0, 60) });
    } finally {
      clearTimeout(timeout);
    }
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Model auto-detection failed.' });
  }
});

// 8. Export Complete Web Source Code ZIP ("App ki code ki zip file bna do")
app.get('/api/export-web-zip', async (_req: Request, res: Response) => {
  try {
    const zip = new JSZip();
    const rootDir = process.cwd();
    const ignored = new Set(['node_modules', 'dist', '.git', '.env']);

    function addDir(currentDir: string, zipFolder: JSZip) {
      const entries = fs.readdirSync(currentDir, { withFileTypes: true });
      for (const entry of entries) {
        if (ignored.has(entry.name) || entry.name.startsWith('.env.local')) continue;
        const fullPath = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          addDir(fullPath, zipFolder.folder(entry.name)!);
        } else if (entry.isFile()) {
          zipFolder.file(entry.name, fs.readFileSync(fullPath));
        }
      }
    }

    addDir(rootDir, zip);
    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="ARUU-AI-Web-Source-Code.zip"');
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to build ZIP.' });
  }
});

// 9. Export Complete Android Studio Kotlin Project ZIP (com.aruu.aiide)
app.get('/api/export-android-zip', async (_req: Request, res: Response) => {
  try {
    const buffer = await buildAndroidStudioZip();
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="ARUU-AI-Android-Studio.zip"');
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to build Android ZIP.' });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ARUU AI server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
