import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutGrid,
  X,
} from 'lucide-react';
import type { MockAttempt, MockPaper } from '../utils/mockStore';
import { formatClock, formatMarks } from '../utils/mockExams';
import { MissingDiagramNotice, QuestionDiagram } from './QuestionDiagram';

interface MockRunnerProps {
  paper: MockPaper;
  attempt: MockAttempt;
  /** Called whenever answers / marked / visited / position change. */
  onSave: (attempt: MockAttempt) => void;
  /** Called once when the test is submitted (manual or auto at timer end). */
  onSubmit: (attempt: MockAttempt) => void;
  /** Leave the test; attempt stays in-progress so the user can resume. */
  onExit: () => void;
}

const LETTERS = ['A', 'B', 'C', 'D'] as const;

export const MockRunner: React.FC<MockRunnerProps> = ({
  paper,
  attempt,
  onSave,
  onSubmit,
  onExit,
}) => {
  const questions = paper.questions;
  const sections = paper.sections.filter((name) => questions.some((q) => q.section === name));

  const [answers, setAnswers] = useState<Record<number, string>>(() => ({ ...(attempt.answers || {}) }));
  const [marked, setMarked] = useState<number[]>(() => [...(attempt.marked || [])]);
  const [visited, setVisited] = useState<number[]>(() => {
    const seed = Array.isArray(attempt.visited) ? [...attempt.visited] : [];
    const first = questions[0];
    if (first && !seed.includes(first.number)) seed.push(first.number);
    return seed;
  });
  const [currentIndex, setCurrentIndex] = useState<number>(() => {
    const idx = Number.isFinite(attempt.currentIndex) ? attempt.currentIndex : 0;
    return Math.max(0, Math.min(questions.length - 1, idx));
  });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [remaining, setRemaining] = useState<number>(() =>
    Math.max(0, Math.floor((attempt.endsAt - Date.now()) / 1000))
  );

  const current = questions[currentIndex] || questions[0];
  const submittedRef = useRef(false);
  const stateRef = useRef({ answers, marked, visited, currentIndex });
  stateRef.current = { answers, marked, visited, currentIndex };

  const finalize = (auto: boolean) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    const s = stateRef.current;
    const now = Date.now();
    const finalAttempt: MockAttempt = {
      ...attempt,
      answers: s.answers,
      marked: s.marked,
      visited: s.visited,
      currentIndex: s.currentIndex,
      status: 'submitted',
      submittedAt: now,
      timeTakenSec: Math.min(
        attempt.durationSec,
        Math.max(1, Math.round((now - attempt.startedAt) / 1000))
      ),
      autoSubmitted: auto,
    };
    onSubmit(finalAttempt);
  };
  const finalizeRef = useRef(finalize);
  finalizeRef.current = finalize;

  // Persist the latest snapshot synchronously before leaving (avoids losing the last click).
  const handleExit = () => {
    const s = stateRef.current;
    if (!submittedRef.current) {
      onSave({ ...attempt, answers: s.answers, marked: s.marked, visited: s.visited, currentIndex: s.currentIndex });
    }
    onExit();
  };

  // Deadline-based countdown: continues correctly even after reload/reopen.
  useEffect(() => {
    const tick = () => {
      const rem = Math.max(0, Math.floor((attempt.endsAt - Date.now()) / 1000));
      setRemaining(rem);
      if (rem <= 0) finalizeRef.current(true);
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [attempt.endsAt]);

  // Persist every change so closing the app / switching tabs never loses answers.
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  useEffect(() => {
    if (submittedRef.current) return;
    onSaveRef.current({ ...attempt, answers, marked, visited, currentIndex });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, marked, visited, currentIndex]);

  if (!current) {
    return (
      <div className="h-full flex items-center justify-center p-6 text-sm text-slate-500">
        Is mock me koi question nahi hai.
      </div>
    );
  }

  const answeredCount = questions.filter((q) => Boolean(answers[q.number])).length;
  const markedCount = marked.length;
  const isMarked = marked.includes(current.number);
  const isLast = currentIndex >= questions.length - 1;

  const goTo = (index: number) => {
    const clamped = Math.max(0, Math.min(questions.length - 1, index));
    const target = questions[clamped];
    setCurrentIndex(clamped);
    if (target) {
      setVisited((prev) => (prev.includes(target.number) ? prev : [...prev, target.number]));
    }
    setPaletteOpen(false);
  };

  const setAnswer = (label: string) => {
    setAnswers((prev) => ({ ...prev, [current.number]: label }));
  };

  const clearAnswer = () => {
    setAnswers((prev) => {
      if (!(current.number in prev)) return prev;
      const next = { ...prev };
      delete next[current.number];
      return next;
    });
  };

  const toggleMark = () => {
    setMarked((prev) =>
      prev.includes(current.number) ? prev.filter((n) => n !== current.number) : [...prev, current.number]
    );
  };

  const handleNext = () => {
    if (isLast) setConfirmOpen(true);
    else goTo(currentIndex + 1);
  };

  const jumpToSection = (sectionName: string) => {
    const idx = questions.findIndex((q) => q.section === sectionName);
    if (idx >= 0) goTo(idx);
  };

  const sectionStats = sections.map((name) => {
    const qs = questions.filter((q) => q.section === name);
    const done = qs.filter((q) => Boolean(answers[q.number])).length;
    return { name, total: qs.length, done };
  });

  const lowTime = remaining > 0 && remaining <= 300;
  const timeUp = remaining <= 0;
  const skippedCount = questions.length - answeredCount;

  return (
    <div className="h-full min-h-0 flex flex-col bg-slate-50 dark:bg-[#07070f]">
      {/* Header */}
      <div className="shrink-0 border-b border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#090912]/95 px-3 py-2.5 flex items-center gap-2">
        <button
          type="button"
          onClick={handleExit}
          aria-label="Exit test (resume later)"
          title="Exit — test resume kar sakte ho"
          className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 shrink-0"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="text-xs sm:text-sm font-bold truncate text-slate-900 dark:text-white">
            {paper.spec.title}
          </div>
          <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {questions.length} Q · {formatMarks(paper.spec.totalMarks)} marks ·{' '}
            {paper.spec.negativePerWrong > 0
              ? `Negative −${formatMarks(paper.spec.negativePerWrong)}`
              : 'No negative marking'}
          </div>
        </div>
        <div
          className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs sm:text-sm font-bold tabular-nums ${
            timeUp
              ? 'border-rose-500 bg-rose-500/15 text-rose-600 dark:text-rose-300'
              : lowTime
                ? 'border-rose-500/60 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                : 'border-slate-200 dark:border-white/15 bg-slate-100 dark:bg-white/5 text-slate-800 dark:text-slate-100'
          }`}
          aria-label="Time remaining"
        >
          <Clock className={`w-4 h-4 ${lowTime ? 'animate-pulse' : ''}`} />
          {formatClock(remaining)}
        </div>
        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          className="shrink-0 px-2.5 sm:px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
        >
          Submit
        </button>
      </div>

      {/* Section tabs */}
      {sections.length > 1 && (
        <div className="shrink-0 flex gap-1.5 overflow-x-auto px-3 py-2 border-b border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#090912]/80">
          {sectionStats.map((sec) => {
            const active = current.section === sec.name;
            return (
              <button
                key={sec.name}
                type="button"
                onClick={() => jumpToSection(sec.name)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition-colors ${
                  active
                    ? 'border-fuchsia-500 bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300'
                    : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:border-fuchsia-400/50'
                }`}
              >
                <span className="whitespace-nowrap">{sec.name}</span>
                <span className="text-[10px] opacity-70 tabular-nums">
                  {sec.done}/{sec.total}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Question */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 sm:px-5">
        <div className="max-w-3xl mx-auto space-y-3.5 pb-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="px-2.5 py-1 rounded-lg bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300 text-xs font-bold tabular-nums">
                Q {current.number} / {questions.length}
              </span>
              <span className="px-2 py-1 rounded-lg bg-slate-200/70 dark:bg-white/10 text-[11px] text-slate-600 dark:text-slate-300 font-medium">
                {current.section}
              </span>
              {current.topic && (
                <span className="px-2 py-1 rounded-lg bg-slate-200/50 dark:bg-white/5 text-[11px] text-slate-500 dark:text-slate-400">
                  {current.topic}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold">
              <span className="px-2 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                +{formatMarks(paper.spec.marksPerCorrect)}
              </span>
              {paper.spec.negativePerWrong > 0 && (
                <span className="px-2 py-1 rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-300">
                  −{formatMarks(paper.spec.negativePerWrong)}
                </span>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-4 sm:p-5 shadow-sm">
            <p className="text-sm sm:text-[15px] leading-relaxed whitespace-pre-wrap text-slate-900 dark:text-slate-100">
              {current.question}
            </p>
            <QuestionDiagram
              svg={current.diagram}
              alt={`Question ${current.number} diagram`}
            />
            <MissingDiagramNotice
              question={current.question}
              topic={current.topic}
              hasDiagram={Boolean(
                current.diagram || (current.optionDiagrams && Object.keys(current.optionDiagrams).length > 0)
              )}
            />
          </div>

          <div className="grid gap-2.5">
            {LETTERS.map((label) => {
              const text = current.options?.[label];
              if (!text) return null;
              const selected = answers[current.number] === label;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => setAnswer(label)}
                  aria-pressed={selected}
                  className={`w-full text-left flex items-start gap-3 p-3.5 rounded-xl border transition-all ${
                    selected
                      ? 'border-fuchsia-500 bg-fuchsia-500/10 ring-2 ring-fuchsia-500/25'
                      : 'border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] hover:border-fuchsia-400/60'
                  }`}
                >
                  <span
                    className={`w-7 h-7 shrink-0 rounded-full border flex items-center justify-center text-xs font-bold ${
                      selected
                        ? 'bg-fuchsia-600 text-white border-fuchsia-600'
                        : 'border-slate-300 dark:border-white/20 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {label}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm leading-relaxed whitespace-pre-wrap text-slate-800 dark:text-slate-100">
                      {text}
                    </span>
                    <QuestionDiagram
                      svg={current.optionDiagrams?.[label]}
                      alt={`Option ${label} diagram`}
                      compact
                    />
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={clearAnswer}
              disabled={!answers[current.number]}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-600 dark:text-slate-300 disabled:opacity-40 inline-flex items-center gap-1.5"
            >
              <X className="w-3.5 h-3.5" /> Clear Response
            </button>
            <button
              type="button"
              onClick={toggleMark}
              className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
                isMarked
                  ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-300'
                  : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              {isMarked ? 'Marked for Review' : 'Mark for Review'}
            </button>
          </div>
        </div>
      </div>

      {/* Bottom actions */}
      <div className="shrink-0 border-t border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#090912]/95 px-3 py-2.5">
        <div className="max-w-3xl mx-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => goTo(currentIndex - 1)}
            disabled={currentIndex === 0}
            className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 inline-flex items-center gap-1"
          >
            <ChevronLeft className="w-4 h-4" /> Prev
          </button>
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
            aria-label="Open question palette"
          >
            <LayoutGrid className="w-4 h-4" />
            <span className="tabular-nums">
              {answeredCount}/{questions.length}
            </span>
          </button>
          <button
            type="button"
            onClick={handleNext}
            className="flex-1 px-3 py-2.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 hover:from-fuchsia-500 hover:to-pink-500 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5"
          >
            {isLast ? (
              <>
                Submit Test <CheckCircle2 className="w-4 h-4" />
              </>
            ) : (
              <>
                Save &amp; Next <ChevronRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* Palette drawer */}
      {paletteOpen && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
          <button
            type="button"
            aria-label="Close palette"
            onClick={() => setPaletteOpen(false)}
            className="absolute inset-0 bg-slate-950/60 backdrop-blur-[2px]"
          />
          <div className="relative w-full max-w-sm h-full bg-white dark:bg-[#0b0b14] shadow-2xl flex flex-col border-l border-slate-200 dark:border-white/10">
            <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-white/10">
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">Question Palette</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Answered {answeredCount} · Skipped {skippedCount} · Marked {markedCount}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPaletteOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="shrink-0 flex flex-wrap gap-x-3 gap-y-1 px-4 py-2.5 border-b border-slate-200 dark:border-white/10 text-[10px] text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-3 rounded bg-emerald-500" /> Answered
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-3 rounded bg-rose-500/70" /> Not answered
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-3 rounded bg-slate-300 dark:bg-white/20" /> Not visited
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-3 rounded bg-violet-500" /> Marked
              </span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-4">
              {sections.map((name) => (
                <div key={name}>
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
                    {name}
                  </div>
                  <div className="grid grid-cols-5 gap-2">
                    {questions
                      .filter((q) => q.section === name)
                      .map((q) => {
                        const idx = questions.findIndex((x) => x.number === q.number);
                        const ans = answers[q.number];
                        const isMark = marked.includes(q.number);
                        const isVisited = visited.includes(q.number);
                        const isCurrent = q.number === current.number;
                        let tone =
                          'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10';
                        if (ans && isMark) {
                          tone = 'bg-emerald-500 text-white border-violet-500 ring-2 ring-violet-500';
                        } else if (ans) {
                          tone = 'bg-emerald-500 text-white border-emerald-500';
                        } else if (isMark) {
                          tone = 'bg-violet-500 text-white border-violet-500';
                        } else if (isVisited) {
                          tone = 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/40';
                        }
                        return (
                          <button
                            key={q.number}
                            type="button"
                            onClick={() => goTo(idx)}
                            className={`h-9 rounded-lg border text-xs font-bold tabular-nums ${tone} ${
                              isCurrent ? 'outline outline-2 outline-offset-1 outline-fuchsia-500' : ''
                            }`}
                            aria-label={`Go to question ${q.number}`}
                          >
                            {q.number}
                          </button>
                        );
                      })}
                  </div>
                </div>
              ))}
            </div>

            <div className="shrink-0 p-3 border-t border-slate-200 dark:border-white/10">
              <button
                type="button"
                onClick={() => {
                  setPaletteOpen(false);
                  setConfirmOpen(true);
                }}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
              >
                Submit Test
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Submit confirmation */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e0e1a] shadow-2xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5" />
              </span>
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">Submit Test?</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Submit ke baad answers change nahi honge.
                </div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2">
                <div className="text-lg font-extrabold text-emerald-600 dark:text-emerald-300 tabular-nums">
                  {answeredCount}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Answered</div>
              </div>
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-2">
                <div className="text-lg font-extrabold text-rose-600 dark:text-rose-300 tabular-nums">
                  {skippedCount}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Not answered</div>
              </div>
              <div className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-2">
                <div className="text-lg font-extrabold text-violet-600 dark:text-violet-300 tabular-nums">
                  {markedCount}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Marked</div>
              </div>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-sm font-semibold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => finalize(false)}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
              >
                Submit &amp; See Result
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
