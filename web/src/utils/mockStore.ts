import type { MockLanguage, MockMode, MockSpec } from './mockExams';
import type { QuizQuestion } from './quiz';

export interface MockQuestion extends QuizQuestion {
  section: string;
  topic: string;
}

export interface MockPaper {
  id: string;
  createdAt: number;
  cacheKey: string;
  spec: MockSpec;
  /** Ordered section names (used for section tabs and analysis). */
  sections: string[];
  questions: MockQuestion[];
}

export interface AttemptSummary {
  score: number;
  maxMarks: number;
  correct: number;
  wrong: number;
  skipped: number;
  total: number;
  accuracy: number;
  percentage: number;
  penaltyMarks: number;
}

export interface MockAttempt {
  id: string;
  paperId: string;
  examId: string;
  examName: string;
  title: string;
  mode: MockMode;
  language: MockLanguage;
  startedAt: number;
  endsAt: number;
  durationSec: number;
  status: 'in_progress' | 'submitted';
  answers: Record<number, string>;
  marked: number[];
  visited: number[];
  currentIndex: number;
  submittedAt?: number;
  timeTakenSec?: number;
  autoSubmitted?: boolean;
  summary?: AttemptSummary;
}

const PAPERS_KEY = 'aruu_mock_papers_v1';
const ATTEMPTS_KEY = 'aruu_mock_attempts_v1';
const MAX_PAPERS = 10;
const MAX_ATTEMPTS = 40;

function hasStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined';
  } catch {
    return false;
  }
}

function safeGet<T>(key: string, fallback: T): T {
  if (!hasStorage()) return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return (parsed ?? fallback) as T;
  } catch {
    return fallback;
  }
}

function safeSet(key: string, value: unknown): boolean {
  if (!hasStorage()) return false;
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function newMockId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

// ───────────────────────────── Papers ─────────────────────────────

export function loadPapers(): MockPaper[] {
  const list = safeGet<MockPaper[]>(PAPERS_KEY, []);
  return Array.isArray(list) ? list.filter((p) => p && p.id && Array.isArray(p.questions)) : [];
}

export function getPaper(id: string): MockPaper | undefined {
  return loadPapers().find((p) => p.id === id);
}

export function findCachedPaper(cacheKey: string): MockPaper | undefined {
  if (!cacheKey) return undefined;
  return loadPapers()
    .filter((p) => p.cacheKey === cacheKey && p.questions.length > 0)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
}

function referencedPaperIds(attempts: MockAttempt[]): Set<string> {
  return new Set(attempts.map((a) => a.paperId));
}

export function saveMockPaper(paper: MockPaper): boolean {
  const attempts = loadAttempts();
  const referenced = referencedPaperIds(attempts);
  let papers = [paper, ...loadPapers().filter((p) => p.id !== paper.id)];

  // Keep the newest papers; never drop a paper that an attempt needs for review.
  const kept: MockPaper[] = [];
  let unreferencedCount = 0;
  for (const p of papers) {
    if (p.id === paper.id) {
      kept.push(p);
      continue;
    }
    if (referenced.has(p.id)) {
      kept.push(p);
    } else if (unreferencedCount < MAX_PAPERS) {
      kept.push(p);
      unreferencedCount++;
    }
  }
  papers = kept;

  if (safeSet(PAPERS_KEY, papers)) return true;

  // Storage full: drop oldest unreferenced papers, then oldest referenced ones.
  const slim = [...papers];
  while (slim.length > 1) {
    let idx = -1;
    for (let i = slim.length - 1; i >= 0; i--) {
      if (slim[i].id !== paper.id && !referenced.has(slim[i].id)) {
        idx = i;
        break;
      }
    }
    if (idx < 0) {
      for (let i = slim.length - 1; i >= 0; i--) {
        if (slim[i].id !== paper.id) {
          idx = i;
          break;
        }
      }
    }
    if (idx < 0) break;
    slim.splice(idx, 1);
    if (safeSet(PAPERS_KEY, slim)) return true;
  }
  return safeSet(PAPERS_KEY, [paper]);
}

// ──────────────────────────── Attempts ────────────────────────────

export function loadAttempts(): MockAttempt[] {
  const list = safeGet<MockAttempt[]>(ATTEMPTS_KEY, []);
  return Array.isArray(list)
    ? list.filter((a) => a && a.id && a.paperId && typeof a.startedAt === 'number')
    : [];
}

export function getAttempt(id: string): MockAttempt | undefined {
  return loadAttempts().find((a) => a.id === id);
}

export function saveAttempt(attempt: MockAttempt): boolean {
  let attempts = [attempt, ...loadAttempts().filter((a) => a.id !== attempt.id)];

  // Prune: keep in-progress attempts; cap submitted attempts by newest.
  const inProgress = attempts.filter((a) => a.status === 'in_progress');
  const submitted = attempts
    .filter((a) => a.status === 'submitted')
    .sort((a, b) => (b.submittedAt || b.startedAt) - (a.submittedAt || a.startedAt))
    .slice(0, MAX_ATTEMPTS);
  attempts = [...inProgress, ...submitted];

  if (safeSet(ATTEMPTS_KEY, attempts)) return true;

  // Quota exceeded: keep newest 15 submitted + all in-progress.
  attempts = [...inProgress, ...submitted.slice(0, 15)];
  if (safeSet(ATTEMPTS_KEY, attempts)) return true;
  attempts = [...inProgress, ...submitted.slice(0, 5)];
  return safeSet(ATTEMPTS_KEY, attempts);
}

export function deleteAttempt(id: string): void {
  const attempts = loadAttempts().filter((a) => a.id !== id);
  safeSet(ATTEMPTS_KEY, attempts);
}

export function activeAttempts(): MockAttempt[] {
  return loadAttempts()
    .filter((a) => a.status === 'in_progress')
    .sort((a, b) => b.startedAt - a.startedAt);
}

export function submittedAttempts(): MockAttempt[] {
  return loadAttempts()
    .filter((a) => a.status === 'submitted')
    .sort((a, b) => (b.submittedAt || b.startedAt) - (a.submittedAt || a.startedAt));
}

export function clearTestHistory(): void {
  // Remove submitted attempts only; in-progress tests stay resumable.
  const keep = loadAttempts().filter((a) => a.status === 'in_progress');
  safeSet(ATTEMPTS_KEY, keep);
}

/** Creates a fresh in-progress attempt for a paper. */
export function createAttempt(paper: MockPaper): MockAttempt {
  const now = Date.now();
  const durationSec = Math.max(60, Math.round(paper.spec.durationSec));
  return {
    id: newMockId('attempt'),
    paperId: paper.id,
    examId: paper.spec.examId,
    examName: paper.spec.examName,
    title: paper.spec.title,
    mode: paper.spec.mode,
    language: paper.spec.language,
    startedAt: now,
    endsAt: now + durationSec * 1000,
    durationSec,
    status: 'in_progress',
    answers: {},
    marked: [],
    visited: [],
    currentIndex: 0,
  };
}
