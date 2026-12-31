import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  FileCheck2,
  GraduationCap,
  History,
  Languages,
  Lightbulb,
  ListChecks,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  Timer,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  GOVT_EXAMS,
  MOCK_LANGUAGES,
  buildFullSpec,
  buildSectionSpec,
  buildTopicSpec,
  formatClock,
  formatDuration,
  formatNegative,
  breakEvenPercent,
  languageLabel,
  marksPerCorrect,
  roundDuration,
  searchExams,
  secondsPerQuestion,
  type CategoryFilter,
  type ExamPattern,
  type MockLanguage,
  type MockSpec,
} from '../utils/mockExams';
import {
  MockGenerationError,
  generateMockPaper,
  retryPaperFromQuestions,
  scoreMockAttempt,
  type MockProgress,
} from '../utils/mockEngine';
import {
  activeAttempts,
  clearTestHistory,
  createAttempt,
  deleteAttempt,
  findCachedPaper,
  getPaper,
  loadPapers,
  saveAttempt,
  saveMockPaper,
  submittedAttempts,
  type MockAttempt,
  type MockPaper,
  type MockQuestion,
} from '../utils/mockStore';
import { MockRunner } from './MockRunner';
import { MockResult } from './MockResult';

type View =
  | { kind: 'home' }
  | { kind: 'exam'; examId: string }
  | {
      kind: 'generating';
      spec: MockSpec;
      existing: MockQuestion[];
      startedAt: number;
      progress: MockProgress | null;
      error: string | null;
      failedSections: Array<{ name: string; missing: number }>;
      runId: number;
    }
  | { kind: 'running'; paper: MockPaper; attempt: MockAttempt }
  | { kind: 'result'; paper: MockPaper | null; attempt: MockAttempt }
  | { kind: 'history' };

const LANG_KEY = 'aruu_mock_lang_v1';

function readSavedLanguage(): MockLanguage {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === 'hindi' || v === 'english' || v === 'hinglish') return v;
  } catch {
    /* ignore */
  }
  return 'hinglish';
}

function saveLanguage(lang: MockLanguage): void {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    /* ignore */
  }
}

function fmtDate(ts?: number): string {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (Math.abs(n - Math.round(n)) < 0.005) return String(Math.round(n));
  return n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

const CATEGORY_FILTERS: CategoryFilter[] = [
  'All',
  'SSC',
  'Railway',
  'Banking',
  'UPSC',
  'Maharashtra',
  'Other',
];

// ─────────────────────────── Generating view ───────────────────────────

const GeneratingView: React.FC<{
  spec: MockSpec;
  progress: MockProgress | null;
  startedAt: number;
  error: string | null;
  failedSections: Array<{ name: string; missing: number }>;
  partialCount: number;
  onRetry: () => void;
  onCancel: () => void;
}> = ({ spec, progress, startedAt, error, failedSections, partialCount, onRetry, onCancel }) => {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const tick = () => setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  const total = progress?.total || spec.totalQuestions;
  const ready = Math.min(total, progress?.ready || 0);
  const remaining = Math.max(0, total - ready);
  const pct = total > 0 ? Math.round((ready / total) * 100) : 0;

  const sections =
    progress?.sections ||
    spec.sections.map((s) => ({
      name: s.name,
      count: s.count,
      ready: 0,
      status: 'pending' as const,
    }));

  return (
    <div className="h-full overflow-y-auto px-3 py-4 sm:px-5 bg-slate-50 dark:bg-[#07070f]">
      <div className="max-w-xl mx-auto space-y-4 pb-8">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200"
        >
          <ArrowLeft className="w-4 h-4" /> Cancel
        </button>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-4 sm:p-5 space-y-4 shadow-sm">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 shrink-0 rounded-2xl bg-gradient-to-br from-fuchsia-600 to-pink-600 text-white flex items-center justify-center shadow-md">
              {error ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <Sparkles className="w-5 h-5" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-tight">
                {error ? 'Questions adhure reh gaye' : 'Mock Test ban raha hai...'}
              </div>
              <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 break-words">
                {spec.title} · {languageLabel(spec.language)}
              </div>
            </div>
            <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/5 text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
              <Timer className="w-3.5 h-3.5" /> {elapsed}s
            </span>
          </div>

          {!error && (
            <>
              <div className="space-y-2">
                <div className="flex items-end justify-between gap-2">
                  <div className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                    {ready} / {total} questions ready
                  </div>
                  <div className="text-xs font-semibold text-fuchsia-700 dark:text-fuchsia-300 tabular-nums">
                    {remaining} baki
                  </div>
                </div>
                <div className="h-3 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-fuchsia-600 to-pink-500 transition-all duration-500"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Fast model (Flash Lite) · sections parallel me ban rahe hain</span>
                  <span className="font-bold tabular-nums">{pct}%</span>
                </div>
              </div>

              <div className="space-y-2">
                {sections.map((sec) => {
                  const done = sec.status === 'done';
                  const generating = sec.status === 'generating';
                  return (
                    <div
                      key={sec.name}
                      className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-white/10 px-3 py-2"
                    >
                      <span className="shrink-0">
                        {done ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                        ) : generating ? (
                          <Loader2 className="w-4 h-4 text-fuchsia-500 animate-spin" />
                        ) : sec.status === 'failed' ? (
                          <AlertTriangle className="w-4 h-4 text-rose-500" />
                        ) : (
                          <span className="block w-4 h-4 rounded-full border-2 border-slate-300 dark:border-white/20" />
                        )}
                      </span>
                      <span className="flex-1 min-w-0 text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                        {sec.name}
                      </span>
                      <span
                        className={`shrink-0 text-[11px] font-bold tabular-nums ${
                          done
                            ? 'text-emerald-600 dark:text-emerald-300'
                            : generating
                              ? 'text-fuchsia-600 dark:text-fuchsia-300'
                              : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {sec.ready}/{sec.count}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Full mock me 80–150 questions hote hain, is liye 20–60 second lag sakte hain. Tab band na
                karein — cancel karne par bhi adhure questions save nahi honge.
              </div>
            </>
          )}

          {error && (
            <>
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-800 dark:text-rose-200 leading-relaxed break-words">
                {error}
              </div>
              {failedSections.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {failedSections.map((f) => (
                    <span
                      key={f.name}
                      className="px-2 py-1 rounded-lg bg-rose-500/10 border border-rose-500/25 text-[11px] font-semibold text-rose-700 dark:text-rose-300"
                    >
                      {f.name}: {f.missing} baki
                    </span>
                  ))}
                </div>
              )}
              {partialCount > 0 && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {partialCount} questions ban chuke hain — retry karne par wahi reuse honge, dobara nahi banenge.
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white text-sm font-bold"
                >
                  <RefreshCw className="w-4 h-4" /> Retry
                </button>
                <button
                  type="button"
                  onClick={onCancel}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-sm font-semibold text-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Tip: Internet connection aur Settings → Gemini API key check karo, phir Retry dabao.
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

// ─────────────────────────── Exam detail view ───────────────────────────

export const ExamDetailView: React.FC<{
  exam: ExamPattern;
  onBack: () => void;
  onStart: (spec: MockSpec, opts?: { fresh?: boolean }) => void;
  onStartCached: (paper: MockPaper) => void;
  onResume: (attempt: MockAttempt) => void;
  onViewResult: (attempt: MockAttempt) => void;
}> = ({ exam, onBack, onStart, onStartCached, onResume, onViewResult }) => {
  const [language, setLanguage] = useState<MockLanguage>(() => readSavedLanguage());
  const [sectionId, setSectionId] = useState<string>(() => exam.sections[0]?.id || '');
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [topicCount, setTopicCount] = useState<number>(10);

  const fullSpec = useMemo(() => buildFullSpec(exam, language), [exam, language]);
  const cachedFull = useMemo(() => findCachedPaper(fullSpec.cacheKey), [fullSpec]);

  // Every saved paper of this exam (Full / Section / Topic, any language) — shown
  // in the exam's own section so tests stay reachable after generation/restart.
  const savedPapers = useMemo(
    () =>
      loadPapers()
        .filter((p) => p.spec?.examId === exam.id && p.questions.length > 0)
        .sort((a, b) => b.createdAt - a.createdAt),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [exam.id, cachedFull?.id]
  );
  const savedActive = useMemo(() => activeAttempts(), [exam.id, cachedFull?.id]);
  const savedSubmitted = useMemo(() => submittedAttempts(), [exam.id, cachedFull?.id]);

  const activeSection = exam.sections.find((s) => s.id === sectionId) || exam.sections[0];
  const pace = secondsPerQuestion(exam);
  const mpc = marksPerCorrect(exam);
  const negativeText = formatNegative(exam);
  const breakEven = breakEvenPercent(mpc, exam.negativePerWrong);

  const sectionSpecs = useMemo(
    () =>
      exam.sections.map((sec) => ({
        def: sec,
        spec: buildSectionSpec(exam, sec.id, sec.count, language),
      })),
    [exam, language]
  );

  const chooseLanguage = (lang: MockLanguage) => {
    setLanguage(lang);
    saveLanguage(lang);
  };

  const chooseSection = (id: string) => {
    setSectionId(id);
    setSelectedTopics([]);
  };

  const toggleTopic = (topic: string) => {
    setSelectedTopics((prev) =>
      prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic]
    );
  };

  const topicSpec = useMemo(() => {
    if (!activeSection || selectedTopics.length === 0) return null;
    return buildTopicSpec(exam, activeSection.id, selectedTopics, topicCount, language);
  }, [exam, activeSection, selectedTopics, topicCount, language]);
  const cachedTopic = useMemo(
    () => (topicSpec ? findCachedPaper(topicSpec.cacheKey) : undefined),
    [topicSpec]
  );

  const topicDuration = roundDuration(topicCount * pace);
  const topicMarks = topicCount * mpc;

  return (
    <div className="h-full overflow-y-auto px-3 py-4 sm:px-5 bg-slate-50 dark:bg-[#07070f]">
      <div className="max-w-4xl mx-auto space-y-4 pb-10">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
        >
          <ArrowLeft className="w-4 h-4" /> All Exams
        </button>

        {/* Header card */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-4 sm:p-5 space-y-3 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2 py-0.5 rounded-lg bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300 text-[10px] font-bold uppercase tracking-wide">
                  {CATEGORY_LABELS[exam.category]}
                </span>
                {exam.approx && (
                  <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                    Approx pattern — notification verify karein
                  </span>
                )}
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-1 leading-tight">
                {exam.name}
              </h1>
              <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {exam.stageName}
              </div>
            </div>
            {exam.officialUrl && (
              <a
                href={exam.officialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-fuchsia-400/60"
              >
                Official site <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>

          {/* Stat grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02] p-2.5">
              <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                Questions
              </div>
              <div className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                {exam.questions}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02] p-2.5">
              <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                Time
              </div>
              <div className="text-lg font-extrabold text-slate-900 dark:text-white">
                {formatDuration(exam.durationMin * 60)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02] p-2.5">
              <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                Total Marks
              </div>
              <div className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                {exam.totalMarks}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02] p-2.5">
              <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                Negative Marking
              </div>
              <div
                className={`text-sm sm:text-base font-extrabold leading-tight mt-0.5 ${
                  exam.negativePerWrong > 0
                    ? 'text-rose-600 dark:text-rose-300'
                    : 'text-emerald-600 dark:text-emerald-300'
                }`}
              >
                {negativeText}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span>+{fmtNum(mpc)} marks per sahi</span>
            <span>~{Math.round(pace)} sec per question</span>
            {exam.negativePerWrong > 0 ? (
              <span>Guess break-even: &gt;{Math.round(breakEven)}% sure</span>
            ) : (
              <span>Koi negative marking nahi — blank na chhodo</span>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02] p-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <span className="font-bold text-slate-800 dark:text-slate-100">Pattern note: </span>
            {exam.notes}
          </div>

          {/* Section summary */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Section-wise pattern
            </div>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {exam.sections.map((sec) => (
                <div
                  key={sec.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-white/10 px-3 py-2 text-xs"
                >
                  <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {sec.name}
                  </span>
                  <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {sec.count} Q
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Language selector */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Languages className="w-4 h-4 text-fuchsia-600 dark:text-fuchsia-300" /> Question Language
          </div>
          <div className="flex flex-wrap gap-2">
            {MOCK_LANGUAGES.map((lang) => (
              <button
                key={lang.id}
                type="button"
                onClick={() => chooseLanguage(lang.id)}
                className={`px-3 py-2 rounded-xl border text-xs font-bold ${
                  language === lang.id
                    ? 'border-fuchsia-500 bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300'
                    : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                }`}
              >
                {lang.label}
              </button>
            ))}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Questions, options aur solutions isi language me generate honge. Badalne par naya paper banega.
          </div>
        </div>

        {/* Full mock */}
        <div className="rounded-2xl border border-fuchsia-500/30 bg-gradient-to-br from-fuchsia-500/10 via-white to-pink-500/10 dark:via-white/[0.02] p-4 sm:p-5 space-y-3 shadow-sm">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 shrink-0 rounded-2xl bg-gradient-to-br from-fuchsia-600 to-pink-600 text-white flex items-center justify-center shadow-md">
              <Trophy className="w-5 h-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-base font-extrabold text-slate-900 dark:text-white">
                Full Mock Test — {exam.questions} Questions
              </div>
              <div className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Exact exam pattern: {exam.sections.length} sections · {formatDuration(exam.durationMin * 60)} ·{' '}
                {exam.totalMarks} marks · {negativeText}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {cachedFull ? (
              <>
                <button
                  type="button"
                  onClick={() => onStartCached(cachedFull)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 hover:from-fuchsia-500 hover:to-pink-500 text-white text-sm font-bold shadow-sm"
                >
                  <Play className="w-4 h-4" /> Saved Full Mock kholo ({cachedFull.questions.length} Q · instant)
                </button>
                <button
                  type="button"
                  onClick={() => onStart(fullSpec, { fresh: true })}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-fuchsia-500/50 text-fuchsia-700 dark:text-fuchsia-300 text-sm font-bold"
                >
                  <RefreshCw className="w-4 h-4" /> Fresh Full Mock banao
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onStart(fullSpec)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 hover:from-fuchsia-500 hover:to-pink-500 text-white text-sm font-bold shadow-sm"
              >
                <Play className="w-4 h-4" /> Full Mock generate karo ({exam.questions} Q · {formatDuration(exam.durationMin * 60)})
              </button>
            )}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Paper ek baar ban jaye to save rehta hai — dobara kholte hi turant milta hai; "Fresh" se naye
            questions milenge (purane tests ka koi question repeat nahi hoga).
          </div>
        </div>

        {/* Saved tests of this exam */}
        {savedPapers.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <FileCheck2 className="w-4 h-4 text-emerald-600 dark:text-emerald-300" /> Saved Tests —{' '}
                {exam.shortName} ({savedPapers.length})
              </div>
              <span className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400">
                Resume / result / dobara attempt
              </span>
            </div>
            <div className="grid gap-2">
              {savedPapers.map((paper) => {
                const paperActive = savedActive
                  .filter((a) => a.paperId === paper.id)
                  .sort((a, b) => b.startedAt - a.startedAt)[0];
                const paperResult = savedSubmitted
                  .filter((a) => a.paperId === paper.id)
                  .sort(
                    (a, b) => (b.submittedAt || b.startedAt) - (a.submittedAt || a.startedAt)
                  )[0];
                const modeText =
                  paper.spec.mode === 'full'
                    ? 'Full Mock'
                    : paper.spec.mode === 'section'
                      ? 'Section Test'
                      : 'Topic Test';
                return (
                  <div
                    key={paper.id}
                    className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {paper.spec.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {modeText} · {languageLabel(paper.spec.language)} · {paper.questions.length} Q ·{' '}
                          {fmtDate(paper.createdAt)}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        {paperActive ? (
                          <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                            Chalu
                          </span>
                        ) : paperResult?.summary ? (
                          <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold tabular-nums">
                            {fmtNum(paperResult.summary.score)}/{fmtNum(paperResult.summary.maxMarks)}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-lg bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300 text-[10px] font-bold">
                            Saved
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {paperActive ? (
                        <button
                          type="button"
                          onClick={() => onResume(paperActive)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
                        >
                          <Play className="w-3.5 h-3.5" /> Resume Test
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onStartCached(paper)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold"
                        >
                          <Play className="w-3.5 h-3.5" />{' '}
                          {paperResult ? 'Dobara attempt karo' : 'Test start karo'}
                        </button>
                      )}
                      {paperResult && (
                        <button
                          type="button"
                          onClick={() => onViewResult(paperResult)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 text-xs font-bold hover:border-fuchsia-400/60"
                        >
                          <Trophy className="w-3.5 h-3.5" /> Result dekho
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Is exam ke generated papers yahan save rehte hain. Naya test (Fresh / Section / Topic)
              generate karne par purane tests ka koi question repeat nahi hoga.
            </div>
          </div>
        )}

        {/* Section-wise tests */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <FileCheck2 className="w-4 h-4 text-fuchsia-600 dark:text-fuchsia-300" /> Section-wise Tests
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {sectionSpecs.map(({ def, spec }) => {
              if (!spec) return null;
              const cached = findCachedPaper(spec.cacheKey);
              const secTime = roundDuration(def.count * pace);
              return (
                <div
                  key={def.id}
                  className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-3.5 space-y-2.5 flex flex-col"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {def.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {def.count} Q · {formatDuration(secTime)} · {fmtNum(def.count * mpc)} marks
                      </div>
                    </div>
                    {cached && (
                      <span className="shrink-0 px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                        Saved
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    {def.topics.slice(0, 4).join(' · ')}
                    {def.topics.length > 4 ? ` · +${def.topics.length - 4} more` : ''}
                  </div>
                  <div className="mt-auto grid gap-1.5">
                    <button
                      type="button"
                      onClick={() => onStart(spec)}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {cached ? 'Saved Section Test kholo (instant)' : 'Section Test start karo'}
                    </button>
                    {cached && (
                      <button
                        type="button"
                        onClick={() => onStart(spec, { fresh: true })}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-fuchsia-500/50 text-fuchsia-700 dark:text-fuchsia-300 text-xs font-bold"
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> Fresh Section Test banao
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Topic-wise builder */}
        {activeSection && (
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Target className="w-4 h-4 text-fuchsia-600 dark:text-fuchsia-300" /> Topic-wise Test banao
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                1. Section chuno
              </div>
              <div className="flex flex-wrap gap-1.5">
                {exam.sections.map((sec) => (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => chooseSection(sec.id)}
                    className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold ${
                      activeSection.id === sec.id
                        ? 'border-fuchsia-500 bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300'
                        : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {sec.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                2. Topics chuno (ek ya zyada) — {selectedTopics.length} selected
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeSection.topics.map((topic) => {
                  const active = selectedTopics.includes(topic);
                  return (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => toggleTopic(topic)}
                      className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-medium ${
                        active
                          ? 'border-fuchsia-500 bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300'
                          : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:border-fuchsia-400/50'
                      }`}
                    >
                      {topic}
                    </button>
                  );
                })}
              </div>
              {selectedTopics.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedTopics([])}
                  className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 underline"
                >
                  Selection clear karo
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  3. Questions
                </div>
                <div className="flex gap-1.5">
                  {[10, 20, 25].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setTopicCount(n)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-bold tabular-nums ${
                        topicCount === n
                          ? 'border-fuchsia-500 bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300'
                          : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {n} Q
                    </button>
                  ))}
                </div>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 pb-1.5">
                {topicSpec ? (
                  <>
                    Time ~{formatDuration(topicDuration)} · {fmtNum(topicMarks)} marks · {negativeText} ·
                    avg {Math.round(pace)}s/Q
                  </>
                ) : (
                  'Pehle topic chuno'
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!topicSpec}
                onClick={() => topicSpec && onStart(topicSpec)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Sparkles className="w-4 h-4" />{' '}
                {cachedTopic
                  ? `Saved Topic Test kholo (${cachedTopic.questions.length} Q · instant)`
                  : `Topic Test generate karo (${topicCount} Q)`}
              </button>
              {cachedTopic && topicSpec && (
                <button
                  type="button"
                  onClick={() => onStart(topicSpec, { fresh: true })}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-fuchsia-500/50 text-fuchsia-700 dark:text-fuchsia-300 text-sm font-bold"
                >
                  <RefreshCw className="w-4 h-4" /> Fresh Topic Test banao ({topicCount} Q)
                </button>
              )}
            </div>
          </div>
        )}

        <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed px-1">
          Mock questions AI-generated practice ke liye hain. Exam patterns Government Exams Guide (2026)
          par based hain — form bharne se pehle official notification zaroor verify karein.
        </div>
      </div>
    </div>
  );
};

// ───────────────────────────── Home view ─────────────────────────────

const HomeView: React.FC<{
  query: string;
  setQuery: (q: string) => void;
  category: CategoryFilter;
  setCategory: (c: CategoryFilter) => void;
  active: MockAttempt[];
  history: MockAttempt[];
  paperMap: Map<string, MockPaper>;
  notice: string | null;
  onOpenExam: (examId: string) => void;
  onResume: (attempt: MockAttempt) => void;
  onDiscard: (attempt: MockAttempt) => void;
  onViewResult: (attempt: MockAttempt) => void;
  onOpenHistory: () => void;
}> = ({
  query,
  setQuery,
  category,
  setCategory,
  active,
  history,
  paperMap,
  notice,
  onOpenExam,
  onResume,
  onDiscard,
  onViewResult,
  onOpenHistory,
}) => {
  const exams = useMemo(() => searchExams(query, category), [query, category]);
  const recentHistory = history.slice(0, 6);
  const savedCountByExam = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of paperMap.values()) {
      if (p.questions.length > 0 && p.spec?.examId) {
        counts.set(p.spec.examId, (counts.get(p.spec.examId) || 0) + 1);
      }
    }
    return counts;
  }, [paperMap]);

  return (
    <div className="h-full overflow-y-auto px-3 py-4 sm:px-5 bg-slate-50 dark:bg-[#07070f]">
      <div className="max-w-5xl mx-auto space-y-4 pb-10">
        {/* Header */}
        <div className="flex items-start gap-3">
          <span className="w-11 h-11 sm:w-12 sm:h-12 shrink-0 rounded-2xl bg-gradient-to-br from-fuchsia-600 to-pink-600 text-white flex items-center justify-center shadow-md">
            <GraduationCap className="w-6 h-6" />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white leading-tight">
              Free Test
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Government exam mock tests — exam search karo, full pattern mock do, timer ke saath, aur
              submit ke baad poora analysis lo.
            </p>
          </div>
        </div>

        {notice && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-200">
            {notice}
          </div>
        )}

        {/* Resume cards */}
        {active.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Clock className="w-4 h-4 text-amber-600 dark:text-amber-300" /> Chalu Test — Resume karo
            </div>
            <div className="grid gap-2.5">
              {active.map((attempt) => {
                const paper = paperMap.get(attempt.paperId);
                const total = paper?.questions.length || 0;
                const answered = Object.keys(attempt.answers || {}).length;
                const leftSec = Math.max(0, Math.floor((attempt.endsAt - Date.now()) / 1000));
                return (
                  <div
                    key={attempt.id}
                    className="rounded-2xl border border-amber-500/35 bg-amber-500/[0.07] p-3.5 flex flex-wrap items-center gap-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {paper?.spec.title || attempt.title}
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                        {total > 0 ? `Answered ${answered}/${total}` : 'Paper missing'} ·{' '}
                        {leftSec > 0
                          ? `Time left ~${formatClock(leftSec)}`
                          : 'Time up — kholte hi auto-submit ho jayega'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onResume(attempt)}
                        disabled={!paper}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold disabled:opacity-40"
                      >
                        <Play className="w-3.5 h-3.5" /> Resume Test
                      </button>
                      <button
                        type="button"
                        onClick={() => onDiscard(attempt)}
                        aria-label="Discard test"
                        title="Discard test"
                        className="p-2 rounded-xl border border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Search */}
        <div className="space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Exam search karo — jaise SSC GD, Railway, Bank PO, Police, UPSC..."
              aria-label="Search exam"
              className="w-full pl-9 pr-9 py-3 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.04] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-fuchsia-500/40"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {CATEGORY_FILTERS.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`shrink-0 px-3 py-1.5 rounded-xl border text-[11px] font-bold ${
                  category === cat
                    ? 'border-fuchsia-500 bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300'
                    : 'border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] text-slate-600 dark:text-slate-300'
                }`}
              >
                {cat === 'All' ? 'All Exams' : cat === 'Maharashtra' ? 'Maharashtra / Police' : cat}
              </button>
            ))}
          </div>
        </div>

        {/* Exam cards */}
        {exams.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-6 text-center space-y-1.5">
            <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
              Koi exam nahi mila
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Dusra naam try karo — jaise "SSC GD", "CGL", "RRB NTPC", "IBPS", "UPSC", "MPSC", "Police",
              "CTET".
            </div>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {exams.map((exam) => (
              <button
                key={exam.id}
                type="button"
                onClick={() => onOpenExam(exam.id)}
                className="text-left rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-4 space-y-2.5 hover:border-fuchsia-500/50 hover:shadow-md transition-all group"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-white/10 text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide">
                        {exam.category === 'Maharashtra' ? 'Maharashtra' : exam.category}
                      </span>
                      {exam.approx && (
                        <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                          Approx
                        </span>
                      )}
                      {(savedCountByExam.get(exam.id) || 0) > 0 && (
                        <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                          {savedCountByExam.get(exam.id)} saved
                        </span>
                      )}
                    </div>
                    <div className="text-base font-extrabold text-slate-900 dark:text-white mt-1 leading-tight">
                      {exam.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {exam.stageName}
                    </div>
                  </div>
                  <span className="shrink-0 w-8 h-8 rounded-xl bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-300 flex items-center justify-center group-hover:bg-fuchsia-600 group-hover:text-white transition-colors">
                    <ChevronRight className="w-4 h-4" />
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                  <span className="px-2 py-1 rounded-lg bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300 tabular-nums">
                    {exam.questions} Q
                  </span>
                  <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-200 tabular-nums">
                    {formatDuration(exam.durationMin * 60)}
                  </span>
                  <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-200 tabular-nums">
                    {exam.totalMarks} marks
                  </span>
                  <span
                    className={`px-2 py-1 rounded-lg ${
                      exam.negativePerWrong > 0
                        ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                        : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {formatNegative(exam)}
                  </span>
                </div>

                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {exam.sections.map((s) => s.name).join(' · ')}
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Recent results */}
        {recentHistory.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <History className="w-4 h-4 text-fuchsia-600 dark:text-fuchsia-300" /> Recent Results
              </div>
              <button
                type="button"
                onClick={onOpenHistory}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 text-[11px] font-bold text-fuchsia-700 dark:text-fuchsia-300 hover:border-fuchsia-400/60"
              >
                Full History ({history.length}) <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid gap-2">
              {recentHistory.map((attempt) => {
                const s = attempt.summary;
                const paperThere = paperMap.has(attempt.paperId);
                return (
                  <button
                    key={attempt.id}
                    type="button"
                    onClick={() => onViewResult(attempt)}
                    className="text-left rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-3.5 hover:border-fuchsia-500/50 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                          {paperThere
                            ? paperMap.get(attempt.paperId)?.spec.title
                            : attempt.title}
                        </div>
                        <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {fmtDate(attempt.submittedAt)} · {languageLabel(attempt.language)}
                          {attempt.autoSubmitted ? ' · auto-submit' : ''}
                        </div>
                      </div>
                      {s ? (
                        <div className="text-right shrink-0">
                          <div
                            className={`text-sm sm:text-base font-extrabold tabular-nums ${
                              s.percentage >= 60
                                ? 'text-emerald-600 dark:text-emerald-300'
                                : s.percentage >= 35
                                  ? 'text-amber-600 dark:text-amber-300'
                                  : 'text-rose-600 dark:text-rose-300'
                            }`}
                          >
                            {fmtNum(s.score)}/{fmtNum(s.maxMarks)}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                            ✅ {s.correct} · ❌ {s.wrong} · ⬜ {s.skipped}
                          </div>
                        </div>
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Info strip */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-4 grid gap-2.5 sm:grid-cols-3 text-[11px] text-slate-600 dark:text-slate-300">
          <div className="flex items-start gap-2">
            <ListChecks className="w-4 h-4 shrink-0 text-fuchsia-600 dark:text-fuchsia-300 mt-0.5" />
            <span>
              <span className="font-bold">Full + Section + Topic</span> tests — har exam ke exact pattern
              par (SSC GD 80 Q · 60 min · −0.25, SSC CGL 100 Q, RRB NTPC 100–120 Q, UPSC 100 Q, CTET 150 Q...).
            </span>
          </div>
          <div className="flex items-start gap-2">
            <Timer className="w-4 h-4 shrink-0 text-fuchsia-600 dark:text-fuchsia-300 mt-0.5" />
            <span>
              <span className="font-bold">Real exam jaisa timer</span> — section tabs, question palette,
              mark for review, auto-submit, resume support.
            </span>
          </div>
          <div className="flex items-start gap-2">
            <Lightbulb className="w-4 h-4 shrink-0 text-fuchsia-600 dark:text-fuchsia-300 mt-0.5" />
            <span>
              <span className="font-bold">Complete analysis</span> — negative marking ke saath score,
              section-wise report, galat questions ka solution + shortcut, weak topics.
            </span>
          </div>
        </div>

        <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed px-1">
          Exam patterns Government Exams Guide (2026) se liye gaye hain; kuch patterns me 'Approx' tag
          hai jahan guide me detail kam thi. Official notification se pattern verify karein. Mock
          questions AI-generated practice ke liye hain.
        </div>
      </div>
    </div>
  );
};

// ───────────────────────────── History view ─────────────────────────────

const HistoryView: React.FC<{
  history: MockAttempt[];
  paperMap: Map<string, MockPaper>;
  onBack: () => void;
  onViewResult: (attempt: MockAttempt) => void;
  onDelete: (attempt: MockAttempt) => void;
  onClear: () => void;
}> = ({ history, paperMap, onBack, onViewResult, onDelete, onClear }) => {
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <div className="h-full overflow-y-auto px-3 py-4 sm:px-5 bg-slate-50 dark:bg-[#07070f]">
      <div className="max-w-3xl mx-auto space-y-4 pb-10">
        <div className="flex items-start gap-2">
          <button
            type="button"
            onClick={onBack}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <ArrowLeft className="w-4 h-4" /> Free Test
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-tight">
              Attempt History
            </h2>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {history.length} submitted {history.length === 1 ? 'attempt' : 'attempts'} — result kholo ya
              delete karo
            </div>
          </div>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-rose-500/40 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-500/10"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear All
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-6 text-center space-y-1.5">
            <div className="text-sm font-bold text-slate-800 dark:text-slate-100">Abhi koi attempt nahi</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Koi mock test submit karne ke baad uska result yahan dikhega.
            </div>
          </div>
        ) : (
          <div className="grid gap-2">
            {history.map((attempt) => {
              const paper = paperMap.get(attempt.paperId);
              const s = attempt.summary;
              const answerCount = Object.keys(attempt.answers || {}).length;
              return (
                <div
                  key={attempt.id}
                  className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-3.5 flex items-center gap-2.5"
                >
                  <button
                    type="button"
                    onClick={() => onViewResult(attempt)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                      {paper?.spec.title || attempt.title}
                    </div>
                    <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap gap-x-2">
                      <span>{fmtDate(attempt.submittedAt)}</span>
                      <span>· {languageLabel(attempt.language)}</span>
                      {attempt.autoSubmitted && <span>· auto-submit</span>}
                      {!paper && <span>· paper removed (summary only)</span>}
                    </div>
                  </button>
                  {s ? (
                    <div className="text-right shrink-0">
                      <div
                        className={`text-sm sm:text-base font-extrabold tabular-nums ${
                          s.percentage >= 60
                            ? 'text-emerald-600 dark:text-emerald-300'
                            : s.percentage >= 35
                              ? 'text-amber-600 dark:text-amber-300'
                              : 'text-rose-600 dark:text-rose-300'
                        }`}
                      >
                        {fmtNum(s.score)}/{fmtNum(s.maxMarks)}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                        ✅ {s.correct} · ❌ {s.wrong} · ⬜ {s.skipped}
                      </div>
                    </div>
                  ) : (
                    <span className="shrink-0 text-[10px] text-slate-500 dark:text-slate-400">
                      {answerCount} answered
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onDelete(attempt)}
                    aria-label="Delete attempt"
                    title="Attempt delete karo"
                    className="shrink-0 p-2 rounded-xl border border-slate-200 dark:border-white/10 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {confirmClear && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e0e1a] p-4 space-y-3 shadow-2xl">
            <div className="text-sm font-bold text-slate-900 dark:text-white">
              Poori history clear karni hai?
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Saare {history.length} submitted results delete ho jayenge. Chalu (in-progress) tests safe
              rahenge.
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-sm font-semibold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmClear(false);
                  onClear();
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold"
              >
                Clear History
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ───────────────────────────── Main component ─────────────────────────────

export const MockTestView: React.FC = () => {
  const [view, setView] = useState<View>({ kind: 'home' });
  const [refreshKey, setRefreshKey] = useState(0);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('All');
  const [discardTarget, setDiscardTarget] = useState<MockAttempt | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const bump = () => setRefreshKey((k) => k + 1);

  useEffect(() => {
    if (notice) setNotice(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.kind]);

  const active = useMemo(
    () => activeAttempts(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [refreshKey, view.kind]
  );
  const history = useMemo(
    () => submittedAttempts(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [refreshKey, view.kind]
  );
  const paperMap = useMemo(
    () => new Map(loadPapers().map((p) => [p.id, p] as const)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [refreshKey, view.kind]
  );

  const startAttemptFromPaper = (paper: MockPaper) => {
    const attempt = createAttempt(paper);
    saveAttempt(attempt);
    bump();
    setView({ kind: 'running', paper, attempt });
  };

  const startSpec = (spec: MockSpec, opts?: { fresh?: boolean }) => {
    if (!opts?.fresh) {
      const cached = findCachedPaper(spec.cacheKey);
      if (cached) {
        startAttemptFromPaper(cached);
        return;
      }
    }
    setView({
      kind: 'generating',
      spec,
      existing: [],
      startedAt: Date.now(),
      progress: null,
      error: null,
      failedSections: [],
      runId: Date.now(),
    });
  };

  // Generation effect: runs while view.kind === 'generating' (each retry = new runId).
  const genRunId = view.kind === 'generating' ? view.runId : 0;
  useEffect(() => {
    if (view.kind !== 'generating') return;
    const current = view;
    const controller = new AbortController();
    let activeRun = true;

    (async () => {
      try {
        const paper = await generateMockPaper(current.spec, {
          signal: controller.signal,
          existing: current.existing,
          onProgress: (p) => {
            if (!activeRun) return;
            setView((v) =>
              v.kind === 'generating' && v.runId === current.runId
                ? { ...v, progress: p, error: null }
                : v
            );
          },
        });
        if (!activeRun) return;
        saveMockPaper(paper);
        const attempt = createAttempt(paper);
        saveAttempt(attempt);
        bump();
        setView({ kind: 'running', paper, attempt });
      } catch (err) {
        if (!activeRun) return;
        if (err instanceof Error && err.name === 'AbortError') return;
        const partial = err instanceof MockGenerationError ? err.partial : [];
        const failed =
          err instanceof MockGenerationError
            ? err.failedSections
            : [{ name: 'Paper', missing: current.spec.totalQuestions }];
        const message =
          err instanceof Error ? err.message : 'Questions generate nahi ho paaye — dobara try karo.';
        setView((v) =>
          v.kind === 'generating' && v.runId === current.runId
            ? { ...v, error: message, failedSections: failed, existing: partial }
            : v
        );
      }
    })();

    return () => {
      activeRun = false;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [genRunId]);

  const handleRunnerSave = (updated: MockAttempt) => {
    saveAttempt(updated);
  };

  const handleRunnerSubmit = (finalAttempt: MockAttempt) => {
    if (view.kind !== 'running') return;
    const paper = view.paper;
    const result = scoreMockAttempt(paper, finalAttempt);
    const submitted: MockAttempt = { ...finalAttempt, summary: result.summary };
    saveAttempt(submitted);
    bump();
    setView({ kind: 'result', paper, attempt: submitted });
  };

  const resumeAttempt = (attempt: MockAttempt) => {
    const paper = getPaper(attempt.paperId);
    if (!paper) {
      setNotice('Is test ka paper storage me nahi mila — kripya naya mock start karo.');
      return;
    }
    setView({ kind: 'running', paper, attempt });
  };

  const viewResult = (attempt: MockAttempt) => {
    const paper = getPaper(attempt.paperId) || null;
    setView({ kind: 'result', paper, attempt });
  };

  // ── Render per view ──
  if (view.kind === 'generating') {
    return (
      <GeneratingView
        spec={view.spec}
        progress={view.progress}
        startedAt={view.startedAt}
        error={view.error}
        failedSections={view.failedSections}
        partialCount={view.existing.length}
        onRetry={() =>
          setView((v) =>
            v.kind === 'generating'
              ? {
                  ...v,
                  runId: Date.now(),
                  startedAt: Date.now(),
                  progress: null,
                  error: null,
                  failedSections: [],
                }
              : v
          )
        }
        onCancel={() => {
          if (view.spec.examId) setView({ kind: 'exam', examId: view.spec.examId });
          else setView({ kind: 'home' });
        }}
      />
    );
  }

  if (view.kind === 'running') {
    return (
      <MockRunner
        key={view.attempt.id}
        paper={view.paper}
        attempt={view.attempt}
        onSave={handleRunnerSave}
        onSubmit={handleRunnerSubmit}
        onExit={() => {
          bump();
          setView({ kind: 'home' });
        }}
      />
    );
  }

  if (view.kind === 'result') {
    const paper = view.paper;
    return (
      <MockResult
        paper={paper}
        attempt={view.attempt}
        onHome={() => {
          bump();
          setView({ kind: 'home' });
        }}
        onRetrySame={() => {
          if (paper) startAttemptFromPaper(paper);
          else setView({ kind: 'home' });
        }}
        onRetryQuestions={(questions, label) => {
          if (!paper || questions.length === 0) return;
          const retryPaper = retryPaperFromQuestions(paper, questions, label);
          saveMockPaper(retryPaper);
          startAttemptFromPaper(retryPaper);
        }}
        onNewFresh={
          paper && paper.cacheKey
            ? () => {
                startSpec({ ...paper.spec }, { fresh: true });
              }
            : undefined
        }
      />
    );
  }

  if (view.kind === 'history') {
    return (
      <HistoryView
        history={history}
        paperMap={paperMap}
        onBack={() => setView({ kind: 'home' })}
        onViewResult={viewResult}
        onDelete={(attempt) => {
          deleteAttempt(attempt.id);
          bump();
        }}
        onClear={() => {
          clearTestHistory();
          bump();
        }}
      />
    );
  }

  if (view.kind === 'exam') {
    const exam = GOVT_EXAMS.find((e) => e.id === view.examId);
    if (!exam) {
      return (
        <HomeView
          query={query}
          setQuery={setQuery}
          category={category}
          setCategory={setCategory}
          active={active}
          history={history}
          paperMap={paperMap}
          notice={notice}
          onOpenExam={(examId) => setView({ kind: 'exam', examId })}
          onResume={resumeAttempt}
          onDiscard={setDiscardTarget}
          onViewResult={viewResult}
          onOpenHistory={() => setView({ kind: 'history' })}
        />
      );
    }
    return (
      <ExamDetailView
        key={exam.id}
        exam={exam}
        onBack={() => setView({ kind: 'home' })}
        onStart={startSpec}
        onStartCached={startAttemptFromPaper}
        onResume={resumeAttempt}
        onViewResult={viewResult}
      />
    );
  }

  return (
    <>
      <HomeView
        query={query}
        setQuery={setQuery}
        category={category}
        setCategory={setCategory}
        active={active}
        history={history}
        paperMap={paperMap}
        notice={notice}
        onOpenExam={(examId) => setView({ kind: 'exam', examId })}
        onResume={resumeAttempt}
        onDiscard={setDiscardTarget}
        onViewResult={viewResult}
        onOpenHistory={() => setView({ kind: 'history' })}
      />
      {discardTarget && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e0e1a] p-4 space-y-3 shadow-2xl">
            <div className="text-sm font-bold text-slate-900 dark:text-white">
              Test discard karna hai?
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              "{discardTarget.title}" ka progress delete ho jayega.
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDiscardTarget(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-sm font-semibold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteAttempt(discardTarget.id);
                  setDiscardTarget(null);
                  bump();
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold"
              >
                Discard
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
