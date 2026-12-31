import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Lightbulb,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Target,
  Trophy,
  XCircle,
} from 'lucide-react';
import type { MockAttempt, MockPaper, MockQuestion } from '../utils/mockStore';
import {
  scoreMockAttempt,
  skippedQuestionsOf,
  wrongQuestionsOf,
  type MockQuestionResult,
} from '../utils/mockEngine';
import { formatClock, formatMarks, languageLabel } from '../utils/mockExams';
import { MissingDiagramNotice, QuestionDiagram } from './QuestionDiagram';

interface MockResultProps {
  paper: MockPaper | null;
  attempt: MockAttempt;
  onRetrySame: () => void;
  onRetryQuestions: (questions: MockQuestion[], label: string) => void;
  onNewFresh?: () => void;
  onHome: () => void;
}

type ReviewFilter = 'all' | 'wrong' | 'correct' | 'skipped' | 'marked';

function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (Math.abs(n - Math.round(n)) < 0.005) return String(Math.round(n));
  return n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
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

const ReviewCard: React.FC<{
  q: MockQuestionResult;
  defaultOpen: boolean;
}> = ({ q, defaultOpen }) => {
  const [open, setOpen] = useState(defaultOpen);
  const statusLabel = q.isSkipped ? 'Skipped' : q.isCorrect ? 'Correct' : 'Wrong';
  const statusTone = q.isSkipped
    ? 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300'
    : q.isCorrect
      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
      : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30';

  return (
    <div
      className={`rounded-2xl border p-3.5 sm:p-4 space-y-3 bg-white dark:bg-white/[0.03] ${
        q.isCorrect
          ? 'border-emerald-500/25'
          : q.isSkipped
            ? 'border-slate-200 dark:border-white/10'
            : 'border-rose-500/30'
      }`}
    >
      <div className="flex items-center gap-2 flex-wrap">
        <span className="px-2 py-0.5 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-[11px] font-bold tabular-nums">
          Q {q.number}
        </span>
        <span
          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase tracking-wide ${statusTone}`}
        >
          {statusLabel}
        </span>
        {q.marked && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-violet-500/15 text-violet-700 dark:text-violet-300 text-[10px] font-bold">
            <Bookmark className="w-3 h-3" /> Marked
          </span>
        )}
        <span className="text-[10px] text-slate-500 dark:text-slate-400">{q.section}</span>
        {q.topic && (
          <span className="text-[10px] text-slate-500 dark:text-slate-400">· {q.topic}</span>
        )}
      </div>

      <p className="text-sm leading-relaxed whitespace-pre-wrap text-slate-900 dark:text-slate-100">
        {q.question}
      </p>

      <QuestionDiagram svg={q.diagram} alt={`Question ${q.number} diagram`} />
      <MissingDiagramNotice
        question={q.question}
        topic={q.topic}
        hasDiagram={Boolean(
          q.diagram || (q.optionDiagrams && Object.keys(q.optionDiagrams).length > 0)
        )}
      />

      <div className="grid gap-1.5">
        {(['A', 'B', 'C', 'D'] as const).map((label) => {
          const text = q.options?.[label];
          if (!text) return null;
          const isCorrectOpt = q.correct === label;
          const isUserWrong = q.userAnswer === label && !q.isCorrect;
          const tone = isCorrectOpt
            ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
            : isUserWrong
              ? 'border-rose-500/60 bg-rose-500/10 text-rose-800 dark:text-rose-200'
              : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300';
          return (
            <div
              key={label}
              className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs sm:text-[13px] ${tone}`}
            >
              <span
                className={`w-6 h-6 shrink-0 rounded-full border flex items-center justify-center text-[11px] font-bold ${
                  isCorrectOpt
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : isUserWrong
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'border-slate-300 dark:border-white/20'
                }`}
              >
                {label}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block whitespace-pre-wrap leading-relaxed">{text}</span>
                <QuestionDiagram
                  svg={q.optionDiagrams?.[label]}
                  alt={`Option ${label} diagram`}
                  compact
                />
              </span>
              {isCorrectOpt && (
                <span className="shrink-0 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-0.5">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Sahi
                </span>
              )}
              {isUserWrong && (
                <span className="shrink-0 text-[10px] font-bold text-rose-700 dark:text-rose-300 inline-flex items-center gap-0.5">
                  <XCircle className="w-3.5 h-3.5" /> Aapka
                </span>
              )}
            </div>
          );
        })}
      </div>

      {q.isSkipped && (
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          Aapne yeh question attempt nahi kiya. Sahi answer: Option {q.correct}
        </div>
      )}

      <div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-fuchsia-700 dark:text-fuchsia-300"
        >
          {open ? 'Solution chhupao' : 'Solution dekho'}
          {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {open && (
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02] p-3 space-y-2 text-xs sm:text-[13px] leading-relaxed">
          <div>
            <span className="font-bold text-slate-800 dark:text-slate-100">Solution: </span>
            <span className="whitespace-pre-wrap text-slate-700 dark:text-slate-200">
              {q.solution}
            </span>
          </div>
          {q.shortcut && (
            <div className="flex items-start gap-1.5 text-amber-800 dark:text-amber-200">
              <Lightbulb className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                <span className="font-bold">Shortcut / Trick: </span>
                <span className="whitespace-pre-wrap">{q.shortcut}</span>
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const MockResult: React.FC<MockResultProps> = ({
  paper,
  attempt,
  onRetrySame,
  onRetryQuestions,
  onNewFresh,
  onHome,
}) => {
  const result = useMemo(
    () => (paper ? scoreMockAttempt(paper, attempt) : null),
    [paper, attempt]
  );
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [visibleCount, setVisibleCount] = useState(15);

  const summary = result?.summary || attempt.summary;
  const auto = Boolean(attempt.autoSubmitted);
  const timeTaken = attempt.timeTakenSec;

  const wrongQuestions = useMemo(
    () => (paper ? wrongQuestionsOf(paper, attempt) : []),
    [paper, attempt]
  );
  const skippedQuestions = useMemo(
    () => (paper ? skippedQuestionsOf(paper, attempt) : []),
    [paper, attempt]
  );

  const header = (
    <div className="flex items-start gap-2">
      <button
        type="button"
        onClick={onHome}
        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
      >
        <ArrowLeft className="w-4 h-4" /> Free Test
      </button>
      <div className="min-w-0 flex-1">
        <h2 className="text-base sm:text-lg font-extrabold leading-tight text-slate-900 dark:text-white">
          {paper?.spec.title || attempt.title}
        </h2>
        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-2 gap-y-0.5 mt-0.5">
          <span>Test Result &amp; Analysis</span>
          {attempt.submittedAt && <span>· {fmtDate(attempt.submittedAt)}</span>}
          <span>· {languageLabel(attempt.language)}</span>
          {paper?.spec.approx && <span>· Approx pattern — notification verify karein</span>}
        </div>
      </div>
    </div>
  );

  if (!summary) {
    return (
      <div className="h-full overflow-y-auto p-4 bg-slate-50 dark:bg-[#07070f]">
        <div className="max-w-4xl mx-auto space-y-4">{header}
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm">
            Result summary available nahi hai. Kripya test dobara attempt karo.
          </div>
        </div>
      </div>
    );
  }

  if (!paper || !result) {
    return (
      <div className="h-full overflow-y-auto p-4 bg-slate-50 dark:bg-[#07070f]">
        <div className="max-w-4xl mx-auto space-y-4 pb-8">
          {header}
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-4 space-y-3">
            <div className="text-sm font-bold">Score: <span className="text-fuchsia-700 dark:text-fuchsia-300">{fmtNum(summary.score)} / {fmtNum(summary.maxMarks)}</span></div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="rounded-xl bg-emerald-500/10 p-2"><div className="text-lg font-extrabold text-emerald-600">{summary.correct}</div><div className="text-[10px] text-slate-500">Correct</div></div>
              <div className="rounded-xl bg-rose-500/10 p-2"><div className="text-lg font-extrabold text-rose-600">{summary.wrong}</div><div className="text-[10px] text-slate-500">Wrong</div></div>
              <div className="rounded-xl bg-slate-500/10 p-2"><div className="text-lg font-extrabold text-slate-600 dark:text-slate-300">{summary.skipped}</div><div className="text-[10px] text-slate-500">Skipped</div></div>
              <div className="rounded-xl bg-fuchsia-500/10 p-2"><div className="text-lg font-extrabold text-fuchsia-600">{fmtNum(summary.accuracy)}%</div><div className="text-[10px] text-slate-500">Accuracy</div></div>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Question-wise review available nahi hai (paper storage se remove ho gaya tha). Baaki mock tests fresh start kar sakte ho.
            </div>
            <button
              type="button"
              onClick={onHome}
              className="px-4 py-2.5 rounded-xl bg-fuchsia-600 text-white text-sm font-bold"
            >
              Back to Free Test
            </button>
          </div>
        </div>
      </div>
    );
  }

  const sections = result.sections;
  const weakTopics = [...result.topics]
    .filter((t) => t.wrong > 0)
    .sort((a, b) => b.wrong - a.wrong || b.total - a.total)
    .slice(0, 8);

  const reviewList = result.questions.filter((q) => {
    if (filter === 'wrong') return !q.isSkipped && !q.isCorrect;
    if (filter === 'correct') return q.isCorrect;
    if (filter === 'skipped') return q.isSkipped;
    if (filter === 'marked') return q.marked;
    return true;
  });

  const filters: Array<{ id: ReviewFilter; label: string; count: number; tone: string }> = [
    { id: 'all', label: 'All', count: result.questions.length, tone: 'border-slate-300 dark:border-white/15' },
    { id: 'wrong', label: 'Wrong', count: summary.wrong, tone: 'border-rose-500/50 text-rose-700 dark:text-rose-300' },
    { id: 'correct', label: 'Correct', count: summary.correct, tone: 'border-emerald-500/50 text-emerald-700 dark:text-emerald-300' },
    { id: 'skipped', label: 'Skipped', count: summary.skipped, tone: 'border-slate-400/50 text-slate-600 dark:text-slate-300' },
    { id: 'marked', label: 'Marked', count: attempt.marked?.length || 0, tone: 'border-violet-500/50 text-violet-700 dark:text-violet-300' },
  ];

  const selectedFilterLabel = filters.find((f) => f.id === filter)?.label || 'All';
  const visibleQuestions = reviewList.slice(0, visibleCount);

  return (
    <div className="h-full overflow-y-auto p-3 sm:p-5 bg-slate-50 dark:bg-[#07070f]">
      <div className="max-w-4xl mx-auto space-y-4 pb-10">
        {header}

        {auto && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-800 dark:text-amber-200">
            ⏰ Time khatam hote hi test auto-submit ho gaya.
          </div>
        )}

        {/* Score hero */}
        <div className="rounded-2xl border border-fuchsia-500/25 bg-gradient-to-br from-fuchsia-500/10 via-white to-pink-500/10 dark:via-white/[0.02] p-4 sm:p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-fuchsia-600 to-pink-600 text-white flex items-center justify-center shadow-md">
                <Trophy className="w-6 h-6" />
              </span>
              <div>
                <div className="text-[11px] uppercase tracking-wide font-bold text-slate-500 dark:text-slate-400">
                  Final Score
                </div>
                <div className="text-3xl sm:text-4xl font-extrabold leading-none text-slate-900 dark:text-white tabular-nums">
                  {fmtNum(summary.score)}
                  <span className="text-base sm:text-lg font-bold text-slate-500 dark:text-slate-400">
                    {' '}/ {fmtNum(summary.maxMarks)}
                  </span>
                </div>
              </div>
            </div>
            <div className="text-right">
              <div
                className={`text-2xl font-extrabold tabular-nums ${
                  summary.percentage >= 60
                    ? 'text-emerald-600 dark:text-emerald-300'
                    : summary.percentage >= 35
                      ? 'text-amber-600 dark:text-amber-300'
                      : 'text-rose-600 dark:text-rose-300'
                }`}
              >
                {fmtNum(summary.percentage)}%
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">of max marks</div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-center">
              <div className="text-xl font-extrabold text-emerald-600 dark:text-emerald-300 tabular-nums">
                {summary.correct}
              </div>
              <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Correct</div>
            </div>
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-center">
              <div className="text-xl font-extrabold text-rose-600 dark:text-rose-300 tabular-nums">
                {summary.wrong}
              </div>
              <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Wrong</div>
            </div>
            <div className="rounded-xl border border-slate-300/60 dark:border-white/10 bg-slate-500/5 p-2.5 text-center">
              <div className="text-xl font-extrabold text-slate-600 dark:text-slate-300 tabular-nums">
                {summary.skipped}
              </div>
              <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Skipped</div>
            </div>
            <div className="rounded-xl border border-fuchsia-500/30 bg-fuchsia-500/10 p-2.5 text-center">
              <div className="text-xl font-extrabold text-fuchsia-700 dark:text-fuchsia-300 tabular-nums">
                {fmtNum(summary.accuracy)}%
              </div>
              <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Accuracy</div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-[11px]">
            <span className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-white/5 border border-slate-200 dark:border-white/10 inline-flex items-center gap-1 text-slate-700 dark:text-slate-200">
              <Target className="w-3.5 h-3.5" /> Attempted {summary.correct + summary.wrong} / {summary.total}
            </span>
            {timeTaken != null && (
              <span className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-white/5 border border-slate-200 dark:border-white/10 inline-flex items-center gap-1 text-slate-700 dark:text-slate-200">
                <Clock className="w-3.5 h-3.5" /> Time {formatClock(timeTaken)} · avg {result.avgSecPerQuestion}s/Q
              </span>
            )}
            {paper.spec.negativePerWrong > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-rose-500/10 border border-rose-500/25 inline-flex items-center gap-1 text-rose-700 dark:text-rose-300">
                Negative marking: −{formatMarks(summary.penaltyMarks)} ({summary.wrong} galat × −{formatMarks(paper.spec.negativePerWrong)})
              </span>
            )}
            {paper.spec.negativePerWrong <= 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                No negative marking
              </span>
            )}
            {paper.spec.negativePerWrong > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-white/5 border border-slate-200 dark:border-white/10 inline-flex items-center gap-1 text-slate-700 dark:text-slate-200">
                Guess break-even: &gt;{Math.round(result.breakEvenPct)}% sure
              </span>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap gap-2">
          {wrongQuestions.length > 0 && (
            <button
              type="button"
              onClick={() => onRetryQuestions(wrongQuestions, 'Retry Wrong Questions')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-bold shadow-sm"
            >
              <RotateCcw className="w-4 h-4" /> Retry Wrong Questions ({wrongQuestions.length})
            </button>
          )}
          {skippedQuestions.length > 0 && (
            <button
              type="button"
              onClick={() => onRetryQuestions(skippedQuestions, 'Practice Skipped Questions')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-200 text-xs sm:text-sm font-bold"
            >
              <RefreshCw className="w-4 h-4" /> Practice Skipped ({skippedQuestions.length})
            </button>
          )}
          <button
            type="button"
            onClick={onRetrySame}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <RotateCcw className="w-4 h-4" /> Retry Same Mock
          </button>
          {onNewFresh && (
            <button
              type="button"
              onClick={onNewFresh}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white text-xs sm:text-sm font-bold shadow-sm"
            >
              <Sparkles className="w-4 h-4" /> New Fresh Mock
            </button>
          )}
        </div>

        {/* Insights */}
        {result.insights.length > 0 && (
          <div className="rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Lightbulb className="w-4 h-4 text-amber-600 dark:text-amber-300" /> Smart Analysis
            </div>
            <ul className="space-y-1.5">
              {result.insights.map((line, i) => (
                <li key={i} className="flex items-start gap-2 text-xs sm:text-[13px] text-slate-700 dark:text-slate-200">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Section-wise */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <BarChart3 className="w-4 h-4 text-fuchsia-600 dark:text-fuchsia-300" /> Section-wise Performance
          </div>
          <div className="space-y-3">
            {sections.map((s) => {
              const pct = s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0;
              const barTone =
                pct >= 60 ? 'bg-emerald-500' : pct >= 35 ? 'bg-amber-500' : 'bg-rose-500';
              return (
                <div key={s.name} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {s.name}
                    </span>
                    <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      <span className="text-emerald-600 dark:text-emerald-300 font-bold">✅ {s.correct}</span>{' '}
                      <span className="text-rose-600 dark:text-rose-300 font-bold">❌ {s.wrong}</span>{' '}
                      <span>⬜ {s.skipped}</span> · {fmtNum(s.score)}/{fmtNum(s.maxMarks)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${barTone} transition-all`}
                      style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          {weakTopics.length > 0 && (
            <div className="pt-1 space-y-1.5">
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                Weak topics — inhe revise karo
              </div>
              <div className="flex flex-wrap gap-1.5">
                {weakTopics.map((t) => (
                  <span
                    key={t.topic}
                    className="px-2 py-1 rounded-lg bg-rose-500/10 border border-rose-500/25 text-[11px] font-medium text-rose-700 dark:text-rose-300"
                  >
                    {t.topic} · {t.wrong} galat
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Review */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              Question Review
            </h3>
            <div className="flex gap-1.5 overflow-x-auto max-w-full pb-1">
              {filters.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setFilter(f.id);
                    setVisibleCount(15);
                  }}
                  className={`shrink-0 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold tabular-nums ${
                    filter === f.id
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                      : `bg-white dark:bg-white/[0.03] ${f.tone}`
                  }`}
                >
                  {f.label} ({f.count})
                </button>
              ))}
            </div>
          </div>

          {reviewList.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-5 text-center text-xs text-slate-500 dark:text-slate-400">
              {selectedFilterLabel} filter me koi question nahi hai.
            </div>
          ) : (
            <>
              <div className="space-y-3">
                {visibleQuestions.map((q) => (
                  <ReviewCard
                    key={`${filter}-${q.number}`}
                    q={q}
                    defaultOpen={filter === 'wrong' || filter === 'skipped' || (!q.isCorrect && filter === 'all')}
                  />
                ))}
              </div>
              {reviewList.length > visibleCount && (
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + 20)}
                  className="w-full py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
                >
                  Aur questions dikhao ({reviewList.length - visibleCount} baki)
                </button>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={onHome}
            className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200"
          >
            ← Back to Free Test
          </button>
        </div>
      </div>
    </div>
  );
};
