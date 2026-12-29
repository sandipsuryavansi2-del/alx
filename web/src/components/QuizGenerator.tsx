import React, { useEffect, useState } from 'react';
import type { Quiz } from '../utils/quiz';

interface QuizGeneratorProps {
  spec: Quiz;
}

type Mode = 'practice' | 'study' | 'exam';

const fmtTime = (s: number) => {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}:${sec.toString().padStart(2, '0')}`;
};

const PracticeMode: React.FC<{ spec: Quiz }> = ({ spec }) => {
  const [idx, setIdx] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const q = spec.questions[idx];
  if (!q) return null;
  const isLast = idx >= spec.questions.length - 1;
  const select = (opt: string) => {
    if (checked) return;
    setSelected(opt);
    setChecked(true);
  };
  const next = () => {
    if (isLast) return;
    setIdx(idx + 1);
    setSelected(null);
    setChecked(false);
  };
  return (
    <div className="space-y-3">
      <div className="text-xs text-slate-500">
        Question {idx + 1} / {spec.questions.length}
      </div>
      <div className="font-medium">{q.question}</div>
      <div className="space-y-1.5">
        {Object.entries(q.options).map(([k, v]) => (
          <button
            key={k}
            type="button"
            onClick={() => select(k)}
            disabled={checked}
            className={`w-full text-left px-3 py-2 rounded-xl border text-sm ${
              checked
                ? k === q.correct
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 opacity-60'
                : 'border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            {k}. {v}
          </button>
        ))}
      </div>
      {checked && (
        <div className={`rounded-xl p-3 text-sm ${selected === q.correct ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/10 text-red-700 dark:text-red-300'}`}>
          <div className="font-bold">{selected === q.correct ? '✅ CORRECT' : '❌ WRONG'}</div>
          <div className="mt-1">
            Correct answer: <b>{q.correct}</b>
          </div>
          <div className="mt-1 whitespace-pre-wrap">{q.solution}</div>
          {q.shortcut && <div className="mt-1 whitespace-pre-wrap text-cyan-600 dark:text-cyan-300">Shortcut: {q.shortcut}</div>}
        </div>
      )}
      {!isLast && (
        <button
          type="button"
          onClick={next}
          className="px-3 py-2 rounded-xl text-sm font-semibold border border-fuchsia-500/40 text-fuchsia-600 dark:text-fuchsia-300"
        >
          Next Question
        </button>
      )}
    </div>
  );
};

const StudyMode: React.FC<{ spec: Quiz }> = ({ spec }) => {
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const answered = spec.questions.filter((q) => answers[q.number]).length;
  const correct = spec.questions.filter((q) => answers[q.number] === q.correct).length;
  return (
    <div className="space-y-3">
      <div className="text-xs text-slate-500">
        Study Mode: option par click karke answer lock karo — turant sahi/galat + solution milega. Answered: {answered}/{spec.questions.length} · Correct: {correct}
      </div>
      {spec.questions.map((q) => {
        const picked = answers[q.number];
        return (
          <div key={q.number} className="rounded-xl border border-slate-200 dark:border-white/10 p-3 space-y-2">
            <div className="font-medium">{q.number}. {q.question}</div>
            <div className="space-y-1.5">
              {Object.entries(q.options).map(([k, v]) => {
                const locked = Boolean(picked);
                const isPicked = picked === k;
                const isCorrect = k === q.correct;
                let cls = 'border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5';
                if (locked) {
                  if (isCorrect) cls = 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
                  else if (isPicked) cls = 'border-red-500 bg-red-500/15 text-red-700 dark:text-red-300';
                  else cls = 'border-slate-200 dark:border-white/10 opacity-60';
                }
                return (
                  <button
                    key={k}
                    type="button"
                    disabled={locked}
                    onClick={() => setAnswers((prev) => ({ ...prev, [q.number]: k }))}
                    className={`w-full text-left px-3 py-2 rounded-xl border text-sm inline-flex items-center gap-2 ${cls}`}
                  >
                    <span className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${isPicked ? 'border-fuchsia-500' : 'border-slate-400'}`}>
                      {isPicked && <span className="w-2 h-2 rounded-full bg-fuchsia-500" />}
                    </span>
                    <span>{k}. {v}</span>
                  </button>
                );
              })}
            </div>
            {picked && (
              <div className={`rounded-xl p-3 text-xs ${picked === q.correct ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/10 text-red-700 dark:text-red-300'}`}>
                <div className="font-bold">{picked === q.correct ? '✅ CORRECT' : '❌ WRONG'}</div>
                <div className="mt-1">Correct answer: <b>{q.correct}</b></div>
                <div className="mt-1 whitespace-pre-wrap">{q.solution}</div>
                {q.shortcut && <div className="mt-1 whitespace-pre-wrap text-cyan-600 dark:text-cyan-300">Shortcut: {q.shortcut}</div>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

const ExamMode: React.FC<{ spec: Quiz }> = ({ spec }) => {
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [timeLeft, setTimeLeft] = useState(300);
  const [submitted, setSubmitted] = useState(false);
  const total = spec.questions.length;
  useEffect(() => {
    if (submitted || timeLeft <= 0) return;
    const t = window.setInterval(() => setTimeLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(t);
  }, [submitted, timeLeft]);
  if (submitted) return null;
  return (
    <div className="space-y-4">
      <div className="text-xs text-slate-500">Time left: {fmtTime(timeLeft)}</div>
      {spec.questions.map((q) => (
        <div key={q.number} className="rounded-xl border border-slate-200 dark:border-white/10 p-3 space-y-2">
          <div className="font-medium">{q.question}</div>
          <div className="space-y-1">
            {Object.entries(q.options).map(([k, v]) => (
              <button
                key={k}
                type="button"
                onClick={() => setAnswers((prev) => ({ ...prev, [q.number]: k }))}
                className={`w-full text-left px-2 py-1.5 rounded-lg border text-xs ${
                  answers[q.number] === k
                    ? 'border-fuchsia-500 bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300'
                    : 'border-slate-200 dark:border-white/10'
                }`}
              >
                {k}. {v}
              </button>
            ))}
          </div>
        </div>
      ))}
      <button
        type="button"
        onClick={() => setSubmitted(true)}
        className="px-4 py-2 rounded-xl text-sm font-semibold text-white"
        style={{ backgroundColor: 'var(--fuchsia-500, #d946ef)' }}
      >
        Submit Test
      </button>
    </div>
  );
};

const ExamResult: React.FC<{ spec: Quiz; answers: Record<number, string>; timeLeft: number }> = ({ spec, answers, timeLeft }) => {
  const total = spec.questions.length;
  const attempted = spec.questions.filter((q) => Boolean(answers[q.number])).length;
  const correct = spec.questions.filter((q) => answers[q.number] === q.correct).length;
  const wrong = attempted - correct;
  const unattempted = total - attempted;
  const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
  const acc = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
  const timeTaken = Math.max(0, 300 - timeLeft);
  const weak = spec.questions.filter((q) => answers[q.number] && answers[q.number] !== q.correct);
  const strong = spec.questions.filter((q) => answers[q.number] === q.correct);
  return (
    <div className="space-y-3">
      <div className="text-lg font-bold">Result</div>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <div>Total Questions: {total}</div>
        <div>Attempted: {attempted}</div>
        <div>Correct: {correct}</div>
        <div>Wrong: {wrong}</div>
        <div>Unattempted: {unattempted}</div>
        <div>Total Marks: {correct}/{total}</div>
        <div>Percentage: {pct}%</div>
        <div>Accuracy: {acc}%</div>
        <div>Time Taken: {fmtTime(timeTaken)}</div>
      </div>
      <div>
        <div className="font-semibold">Weak areas:</div>
        {weak.length === 0 ? <div>None</div> : <div>{weak.map((q) => `#${q.number} ${q.question.slice(0, 40)}`).join(', ')}</div>}
      </div>
      <div>
        <div className="font-semibold">Strong areas:</div>
        {strong.length === 0 ? <div>None</div> : <div>{strong.map((q) => `#${q.number}`).join(', ')}</div>}
      </div>
      <div className="text-xs text-slate-500">Performance tip: revise the weak areas.</div>
    </div>
  );
};

const AllQuestions: React.FC<{ spec: Quiz }> = ({ spec }) => {
  return (
    <div className="space-y-4">
      {spec.questions.map((q) => (
        <div key={q.number} className="rounded-xl border border-slate-200 dark:border-white/10 p-3 space-y-2">
          <div className="font-medium">{q.question}</div>
          <div className="space-y-1">
            {Object.entries(q.options).map(([k, v]) => (
              <div key={k} className={`text-xs px-2 py-1 rounded ${k === q.correct ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-slate-100 dark:bg-white/5'}`}>
                {k}. {v}
                {k === q.correct ? ' ✅' : ''}
              </div>
            ))}
          </div>
          <div className="text-xs whitespace-pre-wrap">{q.solution}</div>
          {q.shortcut && <div className="text-xs text-cyan-600 dark:text-cyan-300 whitespace-pre-wrap">Shortcut: {q.shortcut}</div>}
        </div>
      ))}
    </div>
  );
};

export const QuizGenerator: React.FC<QuizGeneratorProps> = ({ spec }) => {
  const [mode, setMode] = useState<Mode>('study');
  const [showAnswers, setShowAnswers] = useState(false);
  return (
    <div className="space-y-3 p-3 rounded-2xl border border-fuchsia-500/30 bg-fuchsia-500/5">
      <div className="text-sm font-bold">
        🧠 Smart Quiz: {spec.exam} — {spec.subject} {spec.topic} ({spec.count} questions, {spec.difficulty})
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setMode('practice')}
          className={`px-2 py-1 rounded-lg text-xs font-semibold border ${mode === 'practice' ? 'border-fuchsia-500 bg-fuchsia-500/15' : 'border-slate-200 dark:border-white/10'}`}
        >
          Practice Mode
        </button>
        <button
          type="button"
          onClick={() => setMode('study')}
          className={`px-2 py-1 rounded-lg text-xs font-semibold border ${mode === 'study' ? 'border-emerald-500 bg-emerald-500/15' : 'border-slate-200 dark:border-white/10'}`}
        >
          Study Mode
        </button>
        <button
          type="button"
          onClick={() => setMode('exam')}
          className={`px-2 py-1 rounded-lg text-xs font-semibold border ${mode === 'exam' ? 'border-fuchsia-500 bg-fuchsia-500/15' : 'border-slate-200 dark:border-white/10'}`}
        >
          Exam Mode
        </button>
        <button
          type="button"
          onClick={() => setShowAnswers((v) => !v)}
          className="px-2 py-1 rounded-lg text-xs font-semibold border border-slate-200 dark:border-white/10"
        >
          {showAnswers ? 'Hide Answers' : 'Show Answers'}
        </button>
      </div>
      {showAnswers ? (
        <AllQuestions spec={spec} />
      ) : mode === 'practice' ? (
        <PracticeMode spec={spec} />
      ) : mode === 'study' ? (
        <StudyMode spec={spec} />
      ) : (
        <ExamMode spec={spec} />
      )}
    </div>
  );
};
