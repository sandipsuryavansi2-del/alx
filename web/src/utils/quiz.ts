export interface QuizOption {
  label: string;
  text: string;
}

export interface QuizQuestion {
  number: number;
  question: string;
  options: Record<string, string>;
  correct: string;
  solution: string;
  shortcut?: string;
}

export interface Quiz {
  exam: string;
  subject: string;
  topic: string;
  count: number;
  difficulty: string;
  questions: QuizQuestion[];
}

export const QUIZ_GENERATOR_INSTRUCTION = `You are an Advanced AI Quiz Master. Convert the user's request into a JSON object with the following schema:
{"exam":"...","subject":"...","topic":"...","count":N,"difficulty":"Easy|Medium|Hard|Very Hard|Exam Level","questions":[{"number":1,"question":"...","options":{"A":"...","B":"...","C":"...","D":"..."},"correct":"A","solution":"...","shortcut":"..."}]}
Rules:
- Support all Indian competitive exams (SSC, Railway, Police, Banking, UPSC, CTET, etc.) and all subjects.
- Understand Hindi, English, Hinglish commands (e.g., "SSC GD Maths ke 20 questions banao").
- Each question: number, question text, 4 options A-D, exactly one correct.
- solution: full step-by-step solution (for Maths: given, what to calculate, formula, steps, final answer).
- shortcut: fast trick for Maths and Reasoning (formula, method, when applicable).
- No markdown, only JSON.`;

export function looksLikeQuizRequest(text: string): boolean {
  return /\b(quiz|questions? banao|banao do|test banao|mock test|qezi)\b/i.test(text);
}

export function parseQuiz(raw: string): Quiz | null {
  if (!raw) return null;
  try {
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    const obj = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    if (!Array.isArray(obj.questions) || obj.questions.length === 0) return null;
    const questions: QuizQuestion[] = [];
    for (const q of obj.questions) {
      if (!q || typeof q !== 'object') continue;
      const optsRaw = (q as Record<string, unknown>).options;
      if (!optsRaw || typeof optsRaw !== 'object') continue;
      const options: Record<string, string> = {};
      let ok = true;
      for (const key of ['A', 'B', 'C', 'D']) {
        const v = (optsRaw as Record<string, unknown>)[key];
        if (typeof v !== 'string' || !v) { ok = false; break; }
        options[key] = v;
      }
      if (!ok) continue;
      const correct = (q as Record<string, unknown>).correct;
      if (typeof correct !== 'string' || !(correct in options)) continue;
      const question = String((q as Record<string, unknown>).question || '').trim();
      if (!question) continue;
      questions.push({
        number: Number((q as Record<string, unknown>).number) || 0,
        question,
        options,
        correct,
        solution: String((q as Record<string, unknown>).solution || '').trim(),
        shortcut: typeof (q as Record<string, unknown>).shortcut === 'string' ? String((q as Record<string, unknown>).shortcut).trim() : undefined,
      });
    }
    if (questions.length === 0) return null;
    return {
      exam: String(obj.exam || 'Competitive Exam'),
      subject: String(obj.subject || 'General'),
      topic: String(obj.topic || ''),
      count: Number(obj.count) || questions.length,
      difficulty: String(obj.difficulty || 'Medium'),
      questions,
    };
  } catch {
    return null;
  }
}
