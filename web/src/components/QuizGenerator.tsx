import React, { useEffect, useId, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Maximize2,
  Minimize2,
  RotateCcw,
  Target,
  X,
  XCircle,
} from 'lucide-react';
import type { Quiz, QuizQuestion } from '../utils/quiz';

interface QuizGeneratorProps {
  spec: Quiz;
}

type Mode = 'study' | 'practice' | 'exam' | 'answers';
type OptionState = 'idle' | 'selected' | 'correct' | 'wrong' | 'dimmed';

const LETTERS = ['A', 'B', 'C', 'D'] as const;

const optionEntries = (q: QuizQuestion): Array<[string, string]> =>
  LETTERS.map((letter) => [letter, q.options[letter]] as [string, string]).filter(
    ([, text]) => typeof text === 'string' && text.length > 0
  );

const fmtTime = (s: number) => {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}:${sec.toString().padStart(2, '0')}`;
};

const OptionButton: React.FC<{
  label: string;
  text: string;
  state?: OptionState;
  disabled?: boolean;
  onClick?: () => void;
}> = ({ label, text, state = 'idle', disabled, onClick }) => {
  const tone =
    state === 'correct'
      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
      : state === 'wrong'
        ? 'border-red-500 bg-red-500/10 text-red-800 dark:text-red-200'
        : state === 'selected'
          ? 'border-fuchsia-500 bg-fuchsia-500/10 text-fuchsia-800 dark:text-fuchsia-200'
          : state === 'dimmed'
            ? 'border-slate-200 dark:border-white/10 opacity-60'
            : 'border-slate-200 dark:border-white/10 bg-white/50 dark:bg-white/[0.02] hover:border-fuchsia-400 hover:bg-fuchsia-500/[0.06]';
  const dot =
    state === 'correct'
      ? 'border-emerald-500 bg-emerald-500 text-white'
      : state === 'wrong'
        ? 'border-red-500 bg-red-500 text-white'
        : state === 'selected'
          ? 'border-fuchsia-500 text-fuchsia-500'
          : 'border-slate-400 dark:border-slate-500';

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`w-full min-h-[44px] text-left px-3 py-2.5 rounded-xl border text-[13px] sm:text-sm leading-relaxed flex items-start gap-2.5 transition-colors ${tone} ${
        disabled ? 'cursor-default' : 'cursor-pointer active:scale-[0.995]'
      }`}
    >
      <span
        className={`mt-0.5 w-[18px] h-[18px] rounded-full border-2 flex items-center justify-center shrink-0 ${dot}`}
      >
        {state === 'correct' && <Check className="w-3 h-3" strokeWidth={3} />}
        {state === 'wrong' && <X className="w-3 h-3" strokeWidth={3} />}
        {state === 'selected' && <span className="w-2 h-2 rounded-full bg-fuchsia-500" />}
      </span>
      <span className="font-bold shrink-0 w-4">{label}.</span>
      <span className="flex-1 min-w-0 whitespace-pre-wrap break-words">{text}</span>
    </button>
  );
};

const Feedback: React.FC<{ q: QuizQuestion; picked?: string; reveal?: boolean }> = ({
  q,
  picked,
  reveal = false,
}) => {
  const hasKey = Boolean(q.correct);
  if (!hasKey) {
    return (
      <div className="rounded-xl p-2.5 text-[12px] sm:text-[13px] leading-relaxed bg-amber-500/10 text-amber-800 dark:text-amber-200">
        <div className="font-bold">📝 Answer lock ho gaya</div>
        <div className="mt-0.5">
          Is question ki answer key nahi mili. AI se dobara quiz generate karo ya &quot;answer key ke
          saath do&quot;.
        </div>
        {q.solution && <div className="mt-1 whitespace-pre-wrap">{q.solution}</div>}
      </div>
    );
  }

  if (reveal || !picked) {
    return (
      <div className="rounded-xl p-2.5 text-[12px] sm:text-[13px] leading-relaxed bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 space-y-1">
        <div className="font-bold text-emerald-700 dark:text-emerald-300">
          ✅ Correct answer: ({q.correct}) {q.options[q.correct]}
        </div>
        {q.solution && (
          <div className="whitespace-pre-wrap">
            <span className="font-semibold">Solution: </span>
            {q.solution}
          </div>
        )}
        {q.shortcut && (
          <div className="whitespace-pre-wrap text-cyan-700 dark:text-cyan-300">
            <span className="font-semibold">Shortcut: </span>
            {q.shortcut}
          </div>
        )}
      </div>
    );
  }

  const ok = picked === q.correct;
  return (
    <div
      className={`rounded-xl p-2.5 text-[12px] sm:text-[13px] leading-relaxed ${
        ok
          ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
          : 'bg-red-500/10 text-red-800 dark:text-red-200'
      }`}
    >
      <div className="font-bold flex items-center gap-1.5">
        {ok ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
        {ok ? 'CORRECT' : 'WRONG'}
      </div>
      {!ok && (
        <div className="mt-1">
          Aapka answer: <b>{picked}</b> · Sahi answer: <b>{q.correct}</b> ({q.options[q.correct]})
        </div>
      )}
      {q.solution && <div className="mt-1 whitespace-pre-wrap">{q.solution}</div>}
      {q.shortcut && (
        <div className="mt-1 whitespace-pre-wrap text-cyan-700 dark:text-cyan-300">
          Shortcut: {q.shortcut}
        </div>
      )}
    </div>
  );
};

const QuestionTitle: React.FC<{ number: number; text: string; action?: React.ReactNode }> = ({
  number,
  text,
  action,
}) => (
  <div className="flex items-start gap-2">
    <span className="shrink-0 w-6 h-6 mt-0.5 rounded-lg bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 text-[11px] font-bold flex items-center justify-center">
      {number}
    </span>
    <div className="flex-1 min-w-0 text-[14px] sm:text-[15px] font-semibold leading-relaxed whitespace-pre-wrap break-words">
      {text}
    </div>
    {action}
  </div>
);

const optionStateAfterAnswer = (q: QuizQuestion, label: string, picked: string): OptionState => {
  if (q.correct) {
    if (label === q.correct) return 'correct';
    if (label === picked) return 'wrong';
    return 'dimmed';
  }
  return label === picked ? 'selected' : 'dimmed';
};

const StudyMode: React.FC<{ spec: Quiz }> = ({ spec }) => {
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const total = spec.questions.length;
  const gradable = spec.questions.filter((q) => Boolean(q.correct));
  const answered = spec.questions.filter((q) => Boolean(answers[q.number])).length;
  const correct = gradable.filter((q) => answers[q.number] === q.correct).length;
  const wrong = gradable.filter(
    (q) => Boolean(answers[q.number]) && answers[q.number] !== q.correct
  ).length;
  const pct = total > 0 ? Math.round((answered / total) * 100) : 0;

  return (
    <div className="space-y-2.5">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
          <span className="truncate">Option par click karo — answer turant check hoga.</span>
          <span className="shrink-0 font-semibold text-slate-700 dark:text-slate-200">
            Answered {answered}/{total}
            {gradable.length > 0 ? ` · ✅ ${correct}` : ''}
            {wrong > 0 ? ` · ❌ ${wrong}` : ''}
          </span>
        </div>
        <div className="h-1.5 rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 via-pink-500 to-emerald-500 transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {spec.questions.map((q) => {
        const picked = answers[q.number];
        const locked = Boolean(picked);
        return (
          <div
            key={q.number}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-white/[0.02] p-2.5 sm:p-3 space-y-2.5"
          >
            <QuestionTitle
              number={q.number}
              text={q.question}
              action={
                locked ? (
                  <button
                    type="button"
                    onClick={() =>
                      setAnswers((prev) => {
                        const next = { ...prev };
                        delete next[q.number];
                        return next;
                      })
                    }
                    title="Dobara try karo"
                    aria-label={`Question ${q.number} dobara try karo`}
                    className="shrink-0 p-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-slate-500 hover:text-fuchsia-600 hover:border-fuchsia-400"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                ) : undefined
              }
            />

            <div className="space-y-1.5">
              {optionEntries(q).map(([k, v]) => (
                <OptionButton
                  key={k}
                  label={k}
                  text={v}
                  disabled={Boolean(picked)}
                  state={picked ? optionStateAfterAnswer(q, k, picked) : 'idle'}
                  onClick={() => setAnswers((prev) => ({ ...prev, [q.number]: k }))}
                />
              ))}
            </div>

            {picked && <Feedback q={q} picked={picked} />}
          </div>
        );
      })}
    </div>
  );
};

const PracticeMode: React.FC<{ spec: Quiz }> = ({ spec }) => {
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [finished, setFinished] = useState(false);
  const total = spec.questions.length;
  const q = spec.questions[Math.min(idx, Math.max(0, total - 1))];
  if (!q) return null;

  const picked = answers[q.number];
  const gradable = spec.questions.filter((x) => Boolean(x.correct));
  const correct = gradable.filter((x) => answers[x.number] === x.correct).length;

  if (finished) {
    return (
      <div className="rounded-xl border border-fuchsia-500/30 bg-white/70 dark:bg-white/[0.03] p-4 text-center space-y-3">
        <div className="text-lg font-bold">🎉 Practice Complete</div>
        <div className="text-sm text-slate-600 dark:text-slate-300">
          Score: <b>{correct}</b> / {total}
          {gradable.length === total ? ` (${Math.round((correct / total) * 100)}%)` : ''}
        </div>
        <button
          type="button"
          onClick={() => {
            setIdx(0);
            setAnswers({});
            setFinished(false);
          }}
          className="min-h-[44px] px-4 rounded-xl text-sm font-semibold border border-fuchsia-500/40 text-fuchsia-600 dark:text-fuchsia-300 inline-flex items-center gap-1.5"
        >
          <RotateCcw className="w-4 h-4" /> Restart Practice
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
        <span>
          Question {idx + 1} / {total}
        </span>
        <span>Ek-ek karke practice · ✅ {correct}</span>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-white/[0.02] p-3 space-y-2.5">
        <QuestionTitle number={q.number} text={q.question} />
        <div className="space-y-1.5">
          {optionEntries(q).map(([k, v]) => (
            <OptionButton
              key={k}
              label={k}
              text={v}
              disabled={Boolean(picked)}
              state={picked ? optionStateAfterAnswer(q, k, picked) : 'idle'}
              onClick={() => setAnswers((prev) => ({ ...prev, [q.number]: k }))}
            />
          ))}
        </div>
        {picked && <Feedback q={q} picked={picked} />}
      </div>

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setIdx((i) => Math.max(0, i - 1))}
          disabled={idx === 0}
          className="min-h-[44px] px-3 rounded-xl text-xs font-semibold border border-slate-200 dark:border-white/10 inline-flex items-center gap-1 disabled:opacity-40"
        >
          <ChevronLeft className="w-4 h-4" /> Previous
        </button>
        {idx < total - 1 ? (
          <button
            type="button"
            onClick={() => setIdx((i) => i + 1)}
            disabled={!picked}
            className="min-h-[44px] px-4 rounded-xl text-xs font-semibold border border-fuchsia-500/40 text-fuchsia-600 dark:text-fuchsia-300 inline-flex items-center gap-1 disabled:opacity-40"
          >
            Next <ChevronRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setFinished(true)}
            disabled={!picked}
            className="min-h-[44px] px-4 rounded-xl text-xs font-semibold border border-emerald-500/40 text-emerald-600 dark:text-emerald-300 inline-flex items-center gap-1 disabled:opacity-40"
          >
            See Result <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};

const ExamResult: React.FC<{
  spec: Quiz;
  answers: Record<number, string>;
  timeLeft: number;
  totalTime: number;
  onRestart: () => void;
}> = ({ spec, answers, timeLeft, totalTime, onRestart }) => {
  const total = spec.questions.length;
  const attemptedQs = spec.questions.filter((q) => Boolean(answers[q.number]));
  const gradable = spec.questions.filter((q) => Boolean(q.correct));
  const correctQs = gradable.filter((q) => answers[q.number] === q.correct);
  const wrongQs = attemptedQs.filter((q) => q.correct && answers[q.number] !== q.correct);
  const attempted = attemptedQs.length;
  const correct = correctQs.length;
  const wrong = wrongQs.length;
  const unattempted = total - attempted;
  const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
  const acc = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
  const timeTaken = Math.max(0, totalTime - timeLeft);
  const grade =
    pct >= 80
      ? '🏆 Excellent!'
      : pct >= 60
        ? '👍 Good job!'
        : pct >= 40
          ? '📈 Keep practicing!'
          : '📚 Practice aur zaroori hai';

  const stats: Array<[string, string]> = [
    ['Total Questions', String(total)],
    ['Attempted', String(attempted)],
    ['Correct', String(correct)],
    ['Wrong', String(wrong)],
    ['Unattempted', String(unattempted)],
    ['Total Marks', `${correct}/${total}`],
    ['Percentage', `${pct}%`],
    ['Accuracy', `${acc}%`],
    ['Time Taken', fmtTime(timeTaken)],
  ];

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-fuchsia-500/30 bg-white/70 dark:bg-white/[0.03] p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="text-base sm:text-lg font-bold">📊 Result Dashboard</div>
          <span className="text-xs font-semibold text-fuchsia-600 dark:text-fuchsia-300">{grade}</span>
        </div>
        <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 to-emerald-500"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {stats.map(([label, value]) => (
            <div
              key={label}
              className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] px-2 py-1.5"
            >
              <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">{label}</div>
              <div className="text-sm font-bold">{value}</div>
            </div>
          ))}
        </div>
        <div className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300">
          <span className="font-semibold">Weak areas:</span>{' '}
          {wrongQs.length === 0 ? 'Koi wrong nahi 🎉' : wrongQs.map((q) => `Q${q.number}`).join(', ')}
        </div>
        <button
          type="button"
          onClick={onRestart}
          className="min-h-[44px] px-4 rounded-xl text-xs font-semibold border border-fuchsia-500/40 text-fuchsia-600 dark:text-fuchsia-300 inline-flex items-center gap-1.5"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Restart Exam
        </button>
      </div>

      <div className="space-y-1.5">
        <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
          Review Answers (question par tap karke solution dekho)
        </div>
        {spec.questions.map((q) => {
          const picked = answers[q.number];
          const hasKey = Boolean(q.correct);
          const ok = hasKey && picked === q.correct;
          return (
            <details
              key={q.number}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-white/[0.02] p-2.5"
            >
              <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden flex items-start gap-2 text-[13px] font-medium">
                <span className="shrink-0">{!picked ? '⏭️' : !hasKey ? '📝' : ok ? '✅' : '❌'}</span>
                <span className="min-w-0 flex-1 leading-relaxed">
                  Q{q.number}. {q.question}
                </span>
              </summary>
              <div className="mt-2 space-y-1.5">
                <div className="space-y-1.5">
                  {optionEntries(q).map(([k, v]) => (
                    <OptionButton
                      key={k}
                      label={k}
                      text={v}
                      disabled
                      state={
                        hasKey
                          ? k === q.correct
                            ? 'correct'
                            : picked === k
                              ? 'wrong'
                              : 'dimmed'
                          : picked === k
                            ? 'selected'
                            : 'idle'
                      }
                    />
                  ))}
                </div>
                {picked && hasKey && (
                  <div
                    className={`text-[11px] font-semibold ${
                      ok ? 'text-emerald-600 dark:text-emerald-300' : 'text-red-600 dark:text-red-300'
                    }`}
                  >
                    Aapka answer: {picked} · Correct: {q.correct}
                  </div>
                )}
                <Feedback q={q} picked={picked} reveal />
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
};

const ExamMode: React.FC<{ spec: Quiz }> = ({ spec }) => {
  const totalTime = Math.max(180, spec.questions.length * 45);
  const idPrefix = useId().replace(/:/g, '');
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [marked, setMarked] = useState<Record<number, boolean>>({});
  const [timeLeft, setTimeLeft] = useState(totalTime);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (submitted) return;
    const timer = window.setInterval(() => setTimeLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [submitted]);

  useEffect(() => {
    if (!submitted && timeLeft <= 0) setSubmitted(true);
  }, [submitted, timeLeft]);

  if (submitted) {
    return (
      <ExamResult
        spec={spec}
        answers={answers}
        timeLeft={timeLeft}
        totalTime={totalTime}
        onRestart={() => {
          setAnswers({});
          setMarked({});
          setTimeLeft(totalTime);
          setSubmitted(false);
        }}
      />
    );
  }

  const markedCount = Object.values(marked).filter(Boolean).length;
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
        <span className="inline-flex items-center gap-1 font-bold text-amber-700 dark:text-amber-300">
          <Clock className="w-4 h-4" /> {fmtTime(timeLeft)}
        </span>
        <span className="text-slate-600 dark:text-slate-300">
          Answered {Object.keys(answers).length}/{spec.questions.length} · Marked {markedCount}
        </span>
      </div>

      <div className="text-[11px] text-slate-500 dark:text-slate-400">
        Exam Mode: saare questions ek saath — option select karo, answer change kar sakte ho, last me
        Submit Test dabao.
      </div>

      <div className="flex flex-wrap gap-1">
        {spec.questions.map((q, i) => (
          <button
            key={q.number}
            type="button"
            onClick={() =>
              document
                .getElementById(`${idPrefix}-q-${i}`)
                ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
            aria-label={`Go to question ${i + 1}`}
            className={`w-8 h-8 rounded-lg text-[11px] font-semibold border ${
              answers[q.number]
                ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : marked[q.number]
                  ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'border-slate-200 dark:border-white/10'
            }`}
          >
            {i + 1}
          </button>
        ))}
      </div>

      {spec.questions.map((q, i) => (
        <div
          key={q.number}
          id={`${idPrefix}-q-${i}`}
          className="rounded-xl border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-white/[0.02] p-2.5 sm:p-3 space-y-2.5"
        >
          <QuestionTitle
            number={q.number}
            text={q.question}
            action={
              <button
                type="button"
                onClick={() => setMarked((prev) => ({ ...prev, [q.number]: !prev[q.number] }))}
                className={`shrink-0 px-2 py-1 rounded-lg text-[10px] font-semibold border ${
                  marked[q.number]
                    ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'border-slate-200 dark:border-white/10 text-slate-500'
                }`}
              >
                🔖 {marked[q.number] ? 'Marked' : 'Mark'}
              </button>
            }
          />
          <div className="space-y-1.5">
            {optionEntries(q).map(([k, v]) => (
              <OptionButton
                key={k}
                label={k}
                text={v}
                state={answers[q.number] === k ? 'selected' : 'idle'}
                onClick={() => setAnswers((prev) => ({ ...prev, [q.number]: k }))}
              />
            ))}
          </div>
        </div>
      ))}

      <button
        type="button"
        onClick={() => setSubmitted(true)}
        className="w-full min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-fuchsia-600 to-cyan-500 active:opacity-90"
      >
        Submit Test
      </button>
    </div>
  );
};

const AllQuestions: React.FC<{ spec: Quiz }> = ({ spec }) => (
  <div className="space-y-2.5">
    <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
      Answer key + full solutions. Clickable practice ke liye Study tab use karo.
    </div>
    {spec.questions.map((q) => {
      const hasKey = Boolean(q.correct);
      return (
        <div
          key={q.number}
          className="rounded-xl border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-white/[0.02] p-2.5 sm:p-3 space-y-2"
        >
          <QuestionTitle number={q.number} text={q.question} />
          <div className="space-y-1.5">
            {optionEntries(q).map(([k, v]) => (
              <OptionButton
                key={k}
                label={k}
                text={v}
                disabled
                state={hasKey ? (k === q.correct ? 'correct' : 'dimmed') : 'idle'}
              />
            ))}
          </div>
          <Feedback q={q} reveal />
        </div>
      );
    })}
  </div>
);

export const QuizGenerator: React.FC<QuizGeneratorProps> = ({ spec }) => {
  const [mode, setMode] = useState<Mode>('study');
  const [expanded, setExpanded] = useState(false);
  // Regenerating a quiz in the same chat bubble must reset answers/scores.
  const specKey = `${spec.questions.length}-${spec.questions[0]?.question.slice(0, 40) ?? ''}-${
    spec.questions[spec.questions.length - 1]?.question.slice(0, 40) ?? ''
  }`;

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  const tabs: Array<{ id: Mode; label: string; icon: React.ReactNode }> = [
    { id: 'study', label: 'Study', icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: 'practice', label: 'Practice', icon: <Target className="w-3.5 h-3.5" /> },
    { id: 'exam', label: 'Exam', icon: <Clock className="w-3.5 h-3.5" /> },
    { id: 'answers', label: 'Answers', icon: <Eye className="w-3.5 h-3.5" /> },
  ];

  return (
    <div
      className={
        expanded
          ? 'fixed inset-0 z-[80] overflow-y-auto overscroll-contain bg-white dark:bg-[#080811] p-3 sm:p-6'
          : 'rounded-2xl border border-fuchsia-500/30 bg-fuchsia-500/[0.04] p-2.5 sm:p-3'
      }
    >
      <div className={expanded ? 'max-w-3xl mx-auto space-y-3' : 'space-y-2.5'}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[13px] sm:text-sm font-bold flex items-center gap-1.5 min-w-0">
              <span className="shrink-0">🧠</span>
              <span className="shrink-0">Smart Quiz</span>
              <span className="font-normal text-slate-500 dark:text-slate-400 truncate">
                · {spec.exam}
                {spec.subject ? ` · ${spec.subject}` : ''}
              </span>
            </div>
            <div className="mt-0.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 break-words">
              {spec.questions.length} questions · {spec.difficulty}
              {spec.topic ? ` · ${spec.topic}` : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? 'Close focus/reading mode' : 'Open focus/reading mode'}
            title={expanded ? 'Close reading mode' : 'Focus/reading mode: poori screen par quiz padho'}
            className="shrink-0 min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-fuchsia-400 inline-flex items-center gap-1"
          >
            {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span>{expanded ? 'Close' : 'Focus'}</span>
          </button>
        </div>

        {spec.note && (
          <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] text-cyan-700 dark:text-cyan-300">
            {spec.note}
          </div>
        )}

        <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 dark:bg-white/5 p-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              aria-pressed={mode === tab.id}
              className={`min-h-[36px] px-1 rounded-lg text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
                mode === tab.id
                  ? 'bg-white dark:bg-white/15 text-fuchsia-600 dark:text-fuchsia-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {mode === 'study' && <StudyMode key={specKey} spec={spec} />}
        {mode === 'practice' && <PracticeMode key={specKey} spec={spec} />}
        {mode === 'exam' && <ExamMode key={specKey} spec={spec} />}
        {mode === 'answers' && <AllQuestions key={specKey} spec={spec} />}
      </div>
    </div>
  );
};
