import { parseQuiz, type QuizQuestion } from './quiz';
import type {
  AttemptSummary,
  MockAttempt,
  MockPaper,
  MockQuestion,
  MockSeenQuestion,
} from './mockStore';
import {
  loadPapers,
  loadSeenQuestions,
  newMockId,
  normalizeQuestionKey,
  recordSeenQuestions,
} from './mockStore';
import type { MockSectionPlan, MockSpec } from './mockExams';
import { formatMarks, languagePrompt } from './mockExams';

// ───────────────────────── Batch schema + prompt ─────────────────────────

export const MOCK_BATCH_SIZE = 10;
export const MOCK_MAX_CONCURRENCY = 3;
const MOCK_MAX_OUTPUT_TOKENS = 8192;
const MOCK_REQUEST_TIMEOUT_MS = 125000;

export const MOCK_BATCH_SCHEMA = {
  type: 'object',
  properties: {
    exam: { type: 'string' },
    subject: { type: 'string' },
    topic: { type: 'string' },
    count: { type: 'integer' },
    difficulty: { type: 'string' },
    note: { type: 'string' },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          number: { type: 'integer' },
          question: { type: 'string' },
          options: {
            type: 'object',
            properties: {
              A: { type: 'string' },
              B: { type: 'string' },
              C: { type: 'string' },
              D: { type: 'string' },
            },
            required: ['A', 'B', 'C', 'D'],
          },
          correct: { type: 'string', enum: ['A', 'B', 'C', 'D'] },
          solution: { type: 'string' },
          shortcut: { type: 'string' },
          topic: { type: 'string' },
        },
        required: ['number', 'question', 'options', 'correct', 'solution', 'shortcut', 'topic'],
      },
    },
  },
  required: ['exam', 'subject', 'topic', 'count', 'difficulty', 'questions'],
};

export const MOCK_GENERATOR_INSTRUCTION = `You are an expert Indian government competitive exam paper setter. Return ONLY one valid JSON object matching the provided schema (no markdown, no extra text).
Rules:
- Create EXACTLY the requested number of fresh, exam-level MCQs for the given exam, stage, section and topic list.
- Follow the official exam difficulty: include easy, medium and hard questions. Never repeat or paraphrase any question — especially questions listed under "Already created questions" (from this test or earlier tests of any exam).
- Write ALL text (question, options, solution, shortcut) strictly in the requested language.
- Every question MUST have exactly 4 options A, B, C, D and exactly ONE correct option; "correct" must be the letter "A", "B", "C" or "D". Verify calculations and facts before writing.
- "solution" must be a clear 2-5 line explanation. "shortcut" must be a one-line exam trick / memory tip (empty string "" if none).
- "topic" must be one of the allowed topics given in the user message.
- Never claim a question is an official previous-year question. No markdown, no commentary.`;

export function buildBatchPrompt(
  spec: MockSpec,
  section: MockSectionPlan,
  startNumber: number,
  need: number,
  recentTexts: string[]
): string {
  const topicsLine = section.topics.join(', ');
  const avoid =
    recentTexts.length > 0
      ? `\nAlready created questions in this test and earlier tests (DO NOT repeat or paraphrase these):\n${recentTexts
          .map((t, i) => `${i + 1}. ${t.replace(/\s+/g, ' ').slice(0, 150)}`)
          .join('\n')}`
      : '';
  return `Create EXACTLY ${need} fresh multiple-choice questions for the mock test below.
Exam: ${spec.examName} — ${spec.stageName}
Section: ${section.name} (${section.subject})
Question numbers: ${startNumber} to ${startNumber + need - 1}
Difficulty: official ${spec.examName} exam level (mix of easy, medium and hard).
Topics to cover (distribute across them; each question's "topic" must be one of these): ${topicsLine}
Language: ${languagePrompt(spec.language)}
Requirements:
- Exactly ${need} questions, no duplicates, no filler.
- Each question has 4 options A, B, C, D with only ONE unambiguous correct option.
- "solution": 2-5 line clear explanation; "shortcut": one-line trick/tip or "".
- Do not label anything as a previous-year question.
- Return ONLY valid JSON matching the schema.${avoid}`;
}

// ───────────────────────────── Helpers ─────────────────────────────

function makeAbortError(): Error {
  const err = new Error('Aborted');
  err.name = 'AbortError';
  return err;
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(makeAbortError());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, Math.max(0, ms));
    const onAbort = () => {
      clearTimeout(timer);
      reject(makeAbortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  signal: AbortSignal | undefined,
  timeoutMs: number
): Promise<Response> {
  if (signal?.aborted) throw makeAbortError();
  const ctrl = new AbortController();
  let timedOut = false;
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } catch (err) {
    if (signal?.aborted) throw makeAbortError();
    if (timedOut) throw new Error('Request timeout ho gaya');
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

function resolveTopic(raw: string | undefined, allowed: string[], fallback: string): string {
  const t = (raw || '').trim();
  if (!t) return fallback;
  const lower = t.toLowerCase();
  const exact = allowed.find((a) => a.toLowerCase() === lower);
  if (exact) return exact;
  const partial = allowed.find(
    (a) => lower.includes(a.toLowerCase()) || a.toLowerCase().includes(lower)
  );
  if (partial) return partial;
  return t.length <= 60 ? t : fallback;
}

function normalizeQuestion(
  q: QuizQuestion,
  section: MockSectionPlan,
  fallbackTopic: string
): MockQuestion | null {
  if (!q || !q.question || !q.options) return null;
  const options: Record<string, string> = {};
  for (const key of ['A', 'B', 'C', 'D']) {
    const val = (q.options[key] || '').trim();
    if (!val) return null;
    options[key] = val;
  }
  const correct = (q.correct || '').trim().toUpperCase();
  if (!['A', 'B', 'C', 'D'].includes(correct)) return null;
  return {
    number: 0,
    question: q.question.trim(),
    options,
    correct,
    solution: (q.solution || '').trim() || 'Solution upalabdh nahi hai.',
    shortcut: q.shortcut?.trim() || undefined,
    topic: resolveTopic(q.topic, section.topics, fallbackTopic),
    section: section.name,
  };
}

function parseBatchQuestions(raw: string, need: number, section: MockSectionPlan): MockQuestion[] {
  const parsed = parseQuiz(raw);
  if (!parsed) return [];
  const out: MockQuestion[] = [];
  const topics = section.topics.length > 0 ? section.topics : [section.name];
  for (let i = 0; i < parsed.questions.length && out.length < need; i++) {
    const q = parsed.questions[i];
    const fallback = topics[i % topics.length];
    const norm = normalizeQuestion(q, section, fallback);
    if (norm) out.push(norm);
  }
  return out;
}

function countRawBatchProgress(raw: string, need: number): number {
  if (!raw) return 0;
  // "shortcut" is the last required field per question, so its count approximates
  // how many questions the model has finished writing in the streamed JSON.
  const sc = raw.match(/"shortcut"\s*:/g);
  if (sc) return Math.min(need, sc.length);
  const qm = raw.match(/"question"\s*:/g);
  return Math.min(need, Math.max(0, (qm ? qm.length : 0) - 1));
}

// ─────────────────────────── Generation ───────────────────────────

export type MockSectionStatus = 'pending' | 'generating' | 'done' | 'failed';

export interface MockSectionProgress {
  name: string;
  count: number;
  ready: number;
  status: MockSectionStatus;
}

export interface MockProgress {
  total: number;
  ready: number;
  sections: MockSectionProgress[];
}

export interface GenerateMockOptions {
  signal?: AbortSignal;
  existing?: MockQuestion[];
  /** Extra question texts that must never appear in the generated paper. */
  avoidQuestions?: string[];
  onProgress?: (progress: MockProgress) => void;
}

export class MockGenerationError extends Error {
  partial: MockQuestion[];
  failedSections: Array<{ name: string; missing: number }>;

  constructor(
    message: string,
    partial: MockQuestion[],
    failedSections: Array<{ name: string; missing: number }>
  ) {
    super(message);
    this.name = 'MockGenerationError';
    this.partial = partial;
    this.failedSections = failedSections;
  }
}

interface RawBatchBaseOptions {
  systemInstruction: string;
  prompt: string;
  signal?: AbortSignal;
  onRaw?: (raw: string) => void;
  lastErrorRef: { message: string };
}

interface RawBatchOptions extends RawBatchBaseOptions {
  streamMode: boolean;
  useSchema: boolean;
}

async function requestBatchRaw(opts: RawBatchOptions): Promise<string> {
  const body: Record<string, unknown> = {
    model: 'gemini-3.5-flash-lite',
    fast: true,
    stream: opts.streamMode,
    systemInstruction: opts.systemInstruction,
    generationConfig: { thinking_level: 'minimal', max_output_tokens: MOCK_MAX_OUTPUT_TOKENS },
    messages: [{ role: 'user', content: opts.prompt }],
  };
  if (opts.useSchema) {
    body.responseFormat = {
      type: 'text',
      mime_type: 'application/json',
      schema: MOCK_BATCH_SCHEMA,
    };
  }

  let resp: Response;
  try {
    resp = await fetchWithTimeout(
      '/api/ai/chat',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      opts.signal,
      MOCK_REQUEST_TIMEOUT_MS
    );
  } catch (err) {
    if (isAbortError(err) || opts.signal?.aborted) throw makeAbortError();
    opts.lastErrorRef.message = err instanceof Error ? err.message : 'Network error';
    return '';
  }

  if (!resp.ok) {
    let msg = `HTTP ${resp.status}`;
    try {
      const text = await resp.text();
      try {
        const parsed = JSON.parse(text) as { error?: string; message?: string };
        msg = String(parsed.error || parsed.message || msg);
      } catch {
        if (text.trim()) msg = text.trim().slice(0, 260);
      }
    } catch {
      /* ignore */
    }
    opts.lastErrorRef.message = msg;
    return '';
  }

  const contentType = (resp.headers.get('content-type') || '').toLowerCase();
  if (!opts.streamMode || !contentType.includes('text/event-stream') || !resp.body) {
    try {
      const data = (await resp.json()) as { text?: string };
      const out = String(data?.text || '');
      if (out) opts.onRaw?.(out);
      return out;
    } catch {
      return '';
    }
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let raw = '';
  let streamError = '';

  const handleLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    try {
      const ev = JSON.parse(payload) as { type?: string; text?: string; error?: string };
      if (ev.type === 'delta' && typeof ev.text === 'string' && ev.text) {
        raw += ev.text;
        opts.onRaw?.(raw);
      } else if (ev.type === 'error') {
        streamError = String(ev.error || 'Stream failed');
      }
    } catch {
      /* ignore malformed SSE line */
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl = buffer.indexOf('\n');
      while (nl >= 0) {
        handleLine(buffer.slice(0, nl));
        buffer = buffer.slice(nl + 1);
        nl = buffer.indexOf('\n');
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) handleLine(buffer);
  } catch (err) {
    if (opts.signal?.aborted) throw makeAbortError();
    opts.lastErrorRef.message = err instanceof Error ? err.message : 'Stream error';
  }

  if (!raw.trim() && streamError) opts.lastErrorRef.message = streamError;
  return raw;
}

async function requestBatchWithFallback(opts: RawBatchBaseOptions): Promise<string> {
  // 1. Streaming + strict JSON schema (fast, live progress).
  let raw = await requestBatchRaw({ ...opts, streamMode: true, useSchema: true });
  if (raw.trim() || opts.signal?.aborted) return raw;
  // 2. Non-streaming + schema (structured output without deltas).
  raw = await requestBatchRaw({ ...opts, streamMode: false, useSchema: true });
  if (raw.trim() || opts.signal?.aborted) return raw;
  // 3. Non-streaming without response_format (provider rejects schema).
  raw = await requestBatchRaw({ ...opts, streamMode: false, useSchema: false });
  return raw;
}

export async function generateMockPaper(
  spec: MockSpec,
  opts: GenerateMockOptions = {}
): Promise<MockPaper> {
  const { signal, onProgress, existing = [], avoidQuestions = [] } = opts;
  if (signal?.aborted) throw makeAbortError();

  const total = spec.sections.reduce((sum, s) => sum + s.count, 0);

  // No-repeat ledger: every question from earlier tests (all exams) plus legacy saved
  // papers (generated before the ledger existed) must be avoided in this new paper.
  const legacyPapers = loadPapers();
  const mergedSeen = new Map<string, MockSeenQuestion>();
  for (const e of loadSeenQuestions()) mergedSeen.set(e.k, e);
  for (const p of legacyPapers) {
    for (const q of p.questions || []) {
      const text = (q?.question || '').trim();
      const k = normalizeQuestionKey(text);
      if (!k || mergedSeen.has(k)) continue;
      mergedSeen.set(k, {
        k,
        t: text.replace(/\s+/g, ' ').slice(0, 180),
        e: p.spec?.examId || 'unknown',
        s: q.section,
        ts: p.createdAt || 0,
      });
    }
  }
  const extraAvoidTexts: string[] = [];
  for (const raw of avoidQuestions) {
    const text = (raw || '').trim();
    const k = normalizeQuestionKey(text);
    if (!k || mergedSeen.has(k)) continue;
    mergedSeen.set(k, { k, t: text.replace(/\s+/g, ' ').slice(0, 180), e: 'other', ts: 0 });
    extraAvoidTexts.push(text);
  }
  const sortedSeen = [...mergedSeen.values()].sort((a, b) => b.ts - a.ts);
  const pickAvoidForSection = (sectionName: string): string[] => {
    const sameSection: string[] = [];
    const sameExam: string[] = [];
    const otherExam: string[] = [];
    for (const e of sortedSeen) {
      if (e.e === spec.examId) {
        if (e.s === sectionName) {
          if (sameSection.length < 18) sameSection.push(e.t);
        } else if (sameExam.length < 8) {
          sameExam.push(e.t);
        }
      } else if (otherExam.length < 6) {
        otherExam.push(e.t);
      }
      if (sameSection.length >= 18 && sameExam.length >= 8 && otherExam.length >= 6) break;
    }
    return [...extraAvoidTexts, ...sameSection, ...sameExam, ...otherExam];
  };

  interface SectionState {
    sec: MockSectionPlan;
    items: MockQuestion[];
    status: MockSectionStatus;
  }

  const sectionStates: SectionState[] = spec.sections.map((sec) => {
    const seed = existing
      .filter(
        (q) =>
          q &&
          q.section === sec.name &&
          q.question &&
          q.correct &&
          ['A', 'B', 'C', 'D'].includes(q.correct)
      )
      .slice(0, sec.count)
      .map((q) => ({ ...q }));
    return {
      sec,
      items: seed,
      status: (seed.length >= sec.count ? 'done' : 'pending') as MockSectionStatus,
    };
  });

  // Local dedupe guard: rejects duplicates within this paper AND any question from
  // earlier tests (ledger + saved papers). Rejected items trigger shortfall retries.
  const seen = new Set<string>(mergedSeen.keys());
  sectionStates.forEach((st) => st.items.forEach((q) => seen.add(normalizeQuestionKey(q.question))));
  const previewBySection = new Map<string, number>();

  const emitProgress = () => {
    let ready = 0;
    const sections: MockSectionProgress[] = sectionStates.map((st) => {
      const preview = previewBySection.get(st.sec.name) || 0;
      const shown = Math.min(st.sec.count, st.items.length + preview);
      ready += shown;
      return { name: st.sec.name, count: st.sec.count, ready: shown, status: st.status };
    });
    onProgress?.({ total, ready: Math.min(total, ready), sections });
  };

  emitProgress();

  const lastErrorRef = { message: '' };
  const failedSections: Array<{ name: string; missing: number }> = [];

  const runSection = async (st: SectionState) => {
    const { sec, items } = st;
    if (items.length >= sec.count) {
      st.status = 'done';
      return;
    }
    st.status = 'generating';
    emitProgress();

    // Extra requests give room for retries when the model returns questions that
    // were already used in earlier tests (rejected locally and re-requested).
    const maxRequests = Math.ceil(sec.count / MOCK_BATCH_SIZE) + 6;
    let requests = 0;
    let zeroStreak = 0;
    const systemInstruction = `${MOCK_GENERATOR_INSTRUCTION}\n\nEXAM: ${spec.examName} — ${spec.stageName}\nSECTION: ${sec.name} (${sec.subject})\nLANGUAGE: ${languagePrompt(spec.language)}`;
    const baseAvoid = pickAvoidForSection(sec.name);

    while (items.length < sec.count) {
      if (signal?.aborted) throw makeAbortError();
      if (requests >= maxRequests) break;
      requests++;

      const need = Math.min(MOCK_BATCH_SIZE, sec.count - items.length);
      const startNumber = items.length + 1;
      const recentTexts: string[] = [];
      const recentKeys = new Set<string>();
      for (const t of [...items.slice(-18).map((q) => q.question), ...baseAvoid]) {
        const k = normalizeQuestionKey(t);
        if (!k || recentKeys.has(k)) continue;
        recentKeys.add(k);
        recentTexts.push(t);
        if (recentTexts.length >= 40) break;
      }
      const prompt = buildBatchPrompt(spec, sec, startNumber, need, recentTexts);

      const raw = await requestBatchWithFallback({
        systemInstruction,
        prompt,
        signal,
        onRaw: (r) => {
          const c = Math.min(need, countRawBatchProgress(r, need));
          previewBySection.set(sec.name, c);
          emitProgress();
        },
        lastErrorRef,
      });
      previewBySection.set(sec.name, 0);
      if (signal?.aborted) throw makeAbortError();

      if (!raw.trim()) {
        zeroStreak++;
        emitProgress();
        await sleep(300 * zeroStreak, signal);
        continue;
      }

      const parsed = parseBatchQuestions(raw, need, sec);
      let added = 0;
      for (const q of parsed) {
        if (items.length >= sec.count) break;
        const key = normalizeQuestionKey(q.question);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        items.push(q);
        added++;
      }
      if (added > 0) {
        zeroStreak = 0;
      } else {
        zeroStreak++;
        await sleep(250 * zeroStreak, signal);
      }
      emitProgress();
    }

    if (items.length >= sec.count) {
      st.status = 'done';
    } else {
      st.status = 'failed';
      failedSections.push({ name: sec.name, missing: sec.count - items.length });
    }
    emitProgress();
  };

  // Sections run in parallel (limit 3); batches inside a section are sequential
  // so each batch can avoid repeating the section's earlier questions.
  let cursor = 0;
  const workerCount = Math.min(MOCK_MAX_CONCURRENCY, sectionStates.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= sectionStates.length) return;
      await runSection(sectionStates[idx]);
    }
  });
  const settled = await Promise.allSettled(workers);
  const rejected = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (rejected) throw rejected.reason;

  const partial = sectionStates.flatMap((st) => st.items);

  if (failedSections.length > 0) {
    const detail = failedSections.map((f) => `${f.name} (${f.missing} baki)`).join(', ');
    const reason = lastErrorRef.message ? ` — ${lastErrorRef.message}` : '';
    throw new MockGenerationError(
      `Kuch sections adhure reh gaye: ${detail}${reason}`,
      partial,
      failedSections
    );
  }

  // Assign final numbers in section order.
  const questions: MockQuestion[] = [];
  for (const st of sectionStates) {
    for (const q of st.items.slice(0, st.sec.count)) {
      questions.push({ ...q, number: questions.length + 1 });
    }
  }
  if (questions.length < total) {
    throw new MockGenerationError(
      'Kuch questions duplicate ya invalid nikle — dobara try karo.',
      questions,
      [{ name: 'Paper', missing: total - questions.length }]
    );
  }

  // Remember every question in this paper so future tests (any exam / mode) never
  // repeat them. Also backfill older saved papers into the ledger.
  recordSeenQuestions(spec.examId, questions);
  for (const p of legacyPapers) {
    if (p.questions?.length) {
      recordSeenQuestions(p.spec?.examId || 'unknown', p.questions);
    }
  }

  return {
    id: newMockId('paper'),
    createdAt: Date.now(),
    cacheKey: spec.cacheKey,
    spec,
    sections: spec.sections.map((s) => s.name),
    questions,
  };
}

// ───────────────────────── Scoring & analysis ─────────────────────────

export interface MockSectionResult {
  name: string;
  total: number;
  correct: number;
  wrong: number;
  skipped: number;
  score: number;
  maxMarks: number;
}

export interface MockTopicResult {
  topic: string;
  total: number;
  correct: number;
  wrong: number;
  skipped: number;
}

export interface MockQuestionResult extends MockQuestion {
  userAnswer: string | null;
  isCorrect: boolean;
  isSkipped: boolean;
  marked: boolean;
}

export interface MockResult {
  summary: AttemptSummary;
  sections: MockSectionResult[];
  topics: MockTopicResult[];
  insights: string[];
  questions: MockQuestionResult[];
  breakEvenPct: number;
  avgSecPerQuestion: number;
  paceSecPerQuestion: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function scoreMockAttempt(paper: MockPaper, attempt: MockAttempt): MockResult {
  const marksPerCorrect = paper.spec.marksPerCorrect;
  const negativePerWrong = paper.spec.negativePerWrong;
  const breakEvenPct = negativePerWrong > 0 ? (negativePerWrong / (marksPerCorrect + negativePerWrong)) * 100 : 0;

  let correct = 0;
  let wrong = 0;
  let skipped = 0;

  const sectionMap = new Map<string, MockSectionResult>();
  const topicMap = new Map<string, MockTopicResult>();
  const questionResults: MockQuestionResult[] = [];

  for (const q of paper.questions) {
    const userAnswer = attempt.answers[q.number] || null;
    const isSkipped = !userAnswer;
    const isCorrect = !isSkipped && userAnswer === q.correct;

    if (isCorrect) correct++;
    else if (isSkipped) skipped++;
    else wrong++;

    let sec = sectionMap.get(q.section);
    if (!sec) {
      sec = {
        name: q.section,
        total: 0,
        correct: 0,
        wrong: 0,
        skipped: 0,
        score: 0,
        maxMarks: 0,
      };
      sectionMap.set(q.section, sec);
    }
    sec.total++;
    if (isCorrect) sec.correct++;
    else if (isSkipped) sec.skipped++;
    else sec.wrong++;
    sec.maxMarks = round2(sec.maxMarks + marksPerCorrect);

    const topicName = q.topic || q.section;
    let topic = topicMap.get(topicName);
    if (!topic) {
      topic = { topic: topicName, total: 0, correct: 0, wrong: 0, skipped: 0 };
      topicMap.set(topicName, topic);
    }
    topic.total++;
    if (isCorrect) topic.correct++;
    else if (isSkipped) topic.skipped++;
    else topic.wrong++;

    questionResults.push({
      ...q,
      userAnswer,
      isCorrect,
      isSkipped,
      marked: Array.isArray(attempt.marked) && attempt.marked.includes(q.number),
    });
  }

  const orderedSectionNames = paper.sections.filter((name) => sectionMap.has(name));
  sectionMap.forEach((_v, name) => {
    if (!orderedSectionNames.includes(name)) orderedSectionNames.push(name);
  });
  const sections = orderedSectionNames.map((name) => {
    const s = sectionMap.get(name)!;
    s.score = round2(s.correct * marksPerCorrect - s.wrong * negativePerWrong);
    return s;
  });

  const topics = Array.from(topicMap.values());

  const penaltyMarks = round2(wrong * negativePerWrong);
  const score = round2(correct * marksPerCorrect - wrong * negativePerWrong);
  const maxMarks = round2(paper.questions.length * marksPerCorrect);
  const attempted = correct + wrong;
  const accuracy = attempted > 0 ? round2((correct / attempted) * 100) : 0;
  const percentage = maxMarks > 0 ? round2((score / maxMarks) * 100) : 0;

  const summary: AttemptSummary = {
    score,
    maxMarks,
    correct,
    wrong,
    skipped,
    total: paper.questions.length,
    accuracy,
    percentage,
    penaltyMarks,
  };

  const timeTakenSec = attempt.timeTakenSec || 0;
  const avgSecPerQuestion =
    timeTakenSec > 0 && paper.questions.length > 0
      ? Math.round(timeTakenSec / paper.questions.length)
      : 0;
  const paceSecPerQuestion = Math.round(paper.spec.durationSec / Math.max(1, paper.questions.length));

  const insights: string[] = [];
  const totalQ = paper.questions.length;

  if (wrong === 0 && skipped === 0 && totalQ > 0) {
    insights.push(`Shandaar! Saare ${totalQ} questions sahi — 100% accuracy.`);
  } else {
    const withEnough = sections.filter((s) => s.total >= 5);
    const sortedByStrength = [...withEnough].sort(
      (a, b) => a.correct / a.total - b.correct / b.total
    );
    const weakest = sortedByStrength[0];
    const strongest = sortedByStrength[sortedByStrength.length - 1];
    if (weakest && weakest.correct < weakest.total) {
      insights.push(
        `Sabse kamzor section: ${weakest.name} — ${weakest.correct}/${weakest.total} sahi. Is section par extra practice karo.`
      );
    }
    if (strongest && strongest.correct > 0 && strongest.name !== weakest?.name) {
      insights.push(
        `Sabse strong section: ${strongest.name} — ${strongest.correct}/${strongest.total} sahi.`
      );
    }
    const skipThreshold = Math.max(3, Math.ceil(totalQ * 0.1));
    if (skipped >= skipThreshold) {
      insights.push(
        `${skipped} questions chhode — exam me pehle sure questions karo, time bache to in par wapas aao.`
      );
    }
    if (wrong > 0) {
      if (negativePerWrong > 0) {
        insights.push(
          `Negative marking ne ${formatMarks(penaltyMarks)} marks kaate (${wrong} galat). Sirf tab guess karo jab sure chance ${Math.round(breakEvenPct)}% se zyada ho.`
        );
      } else {
        insights.push(
          `${wrong} answers galat hain — solution dhyan se padho. Is exam me negative marking nahi hai, isliye blank chhodne se better hai attempt karna.`
        );
      }
      const weakTopics = [...topics]
        .filter((t) => t.wrong > 0)
        .sort((a, b) => b.wrong - a.wrong || b.total - a.total)
        .slice(0, 3)
        .map((t) => t.topic);
      if (weakTopics.length > 0) {
        insights.push(`Galat answers wale topics: ${weakTopics.join(', ')} — inhe revise karo.`);
      }
    }
    if (score < 0) {
      insights.push(
        'Score negative hai — galat answers se zyada nuksan hua. Negative marking exams me sirf confident answers do.'
      );
    }
    if (avgSecPerQuestion > 0) {
      if (avgSecPerQuestion > paceSecPerQuestion * 1.15 && skipped > 0) {
        insights.push(
          `Average time ${avgSecPerQuestion} sec/question tha (exam pace ~${paceSecPerQuestion} sec) — speed par kaam karo.`
        );
      } else if (avgSecPerQuestion < paceSecPerQuestion * 0.8 && score > 0) {
        insights.push(
          `Achhi speed: ${avgSecPerQuestion} sec/question (exam pace ~${paceSecPerQuestion} sec).`
        );
      }
    }
  }

  return {
    summary,
    sections,
    topics,
    insights,
    questions: questionResults,
    breakEvenPct,
    avgSecPerQuestion,
    paceSecPerQuestion,
  };
}

/** Creates a smaller retry/practice paper from selected questions of a source paper. */
export function retryPaperFromQuestions(
  source: MockPaper,
  picked: MockQuestion[],
  label: string
): MockPaper {
  const ordered = source.questions.filter((q) => picked.some((p) => p.number === q.number));
  const sectionNames: string[] = [];
  source.sections.forEach((name) => {
    if (ordered.some((q) => q.section === name)) sectionNames.push(name);
  });
  ordered.forEach((q) => {
    if (!sectionNames.includes(q.section)) sectionNames.push(q.section);
  });

  const plans: MockSectionPlan[] = sectionNames.map((name) => {
    const qs = ordered.filter((q) => q.section === name);
    const orig = source.spec.sections.find((s) => s.name === name);
    const topics = Array.from(new Set(qs.map((q) => q.topic).filter(Boolean)));
    return {
      name,
      subject: orig?.subject || name,
      count: qs.length,
      topics: topics.length > 0 ? topics : orig?.topics?.slice(0, 3) || [name],
    };
  });

  const total = ordered.length;
  const pace = source.spec.durationSec / Math.max(1, source.questions.length);
  const durationSec = Math.max(60, Math.round((total * pace) / 30) * 30);
  const mpc = source.spec.marksPerCorrect;
  const spec: MockSpec = {
    ...source.spec,
    mode: 'topic',
    title: `${source.spec.examName} · ${label} (${total} Q)`,
    durationSec,
    totalQuestions: total,
    totalMarks: round2(total * mpc),
    sections: plans,
    cacheKey: '',
    approx: source.spec.approx,
  };

  return {
    id: newMockId('paper'),
    createdAt: Date.now(),
    cacheKey: '',
    spec,
    sections: sectionNames,
    questions: ordered.map((q, i) => ({ ...q, number: i + 1 })),
  };
}

export function wrongQuestionsOf(paper: MockPaper, attempt: MockAttempt): MockQuestion[] {
  return paper.questions.filter((q) => {
    const ans = attempt.answers[q.number];
    return Boolean(ans) && ans !== q.correct;
  });
}

export function skippedQuestionsOf(paper: MockPaper, attempt: MockAttempt): MockQuestion[] {
  return paper.questions.filter((q) => !attempt.answers[q.number]);
}
