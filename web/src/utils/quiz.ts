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
  note?: string;
  questions: QuizQuestion[];
}

export const QUIZ_GENERATOR_INSTRUCTION = `You are an Advanced AI Quiz Master. Return ONLY one valid JSON object (no markdown, no code fences, no extra text) in this exact schema:
{"exam":"...","subject":"...","topic":"...","count":N,"difficulty":"Easy|Medium|Hard|Exam Level","note":"optional short note","questions":[{"number":1,"question":"...","options":{"A":"...","B":"...","C":"...","D":"..."},"correct":"A","solution":"...","shortcut":"..."}]}
Rules:
- Support all Indian competitive exams (SSC, Railway, Police, Banking, UPSC, CTET, etc.) and all subjects.
- Understand Hindi, English, Hinglish and Marathi commands (e.g., "SSC GD Maths ke 20 questions banao").
- Use earlier conversation messages only as context for follow-ups like "next batch", "aur questions do", "same type" or "isme se aur banao". If the latest user message introduces a new question/topic, follow the latest message.
- If the user provides/pastes a specific question (text, photo or PDF): first include that ORIGINAL question solved with 4 options A-D and correct answer, then generate 7 NEW similar-type questions (same concept, pattern and difficulty). Total 8 unless the user asks for a specific count.
- If the user gives a topic/exam request: generate the requested number of questions. If no count is given, generate 10. Never generate more than 12 questions in one response. If the user asks for more than 12, generate the best 12 now and put a short note in "note" like "Batch 1 — aur questions ke liye 'next batch' likho".
- Every question MUST have exactly 4 options A, B, C, D and exactly one correct option in "correct" ("A", "B", "C" or "D"). Double-check every answer key carefully before replying.
- solution: concise, accurate step-by-step solution (2-5 lines) in the user's language (for Maths: given, formula, calculation, final answer).
- shortcut: one-line fast trick/shortcut for Maths and Reasoning (empty string if not applicable).
- Never claim these are actual previous-year questions. Avoid duplicate questions.
- Use valid JSON only: escape newlines as \\n and quotes as \\", no trailing commas.`;

export function looksLikeQuizRequest(text: string): boolean {
  const t = (text || '').trim();
  if (!t) return false;

  // Explicit quiz / study commands (English + Hinglish + Hindi).
  if (/\b(quiz|mcq|mock\s*test|question\s*paper|study\s*mode|qezi)\b/i.test(t)) return true;
  if (
    /\b(questions?|qs)\b.{0,35}\b(banao|bana\s*do|bana|generate|create|do|chahiye|ready)\b/i.test(t)
  ) {
    return true;
  }
  if (
    /\b(similar|same[-\s]?type|isi\s*type|is\s*type|es\s*type|ise\s*type|aise\s*type|ese\s*type)\b.{0,40}\b(questions?|sawal|sawaal|prashn)\b/i.test(
      t
    )
  ) {
    return true;
  }
  if (
    /\b(questions?|sawal|sawaal)\b.{0,40}\b(similar|same[-\s]?type|isi\s*type|is\s*type|es\s*type|aise\s*type|ese\s*type)\b/i.test(
      t
    )
  ) {
    return true;
  }
  if (/(प्रश्न|सवाल|प्रश्नपत्र).{0,35}(बनाओ|बनाएं|बनाओ|चाहिए|दो|जनरेट|तैयार)/i.test(t)) return true;
  if (/(इसी|इस|ऐसे|एसे)\s*(प्रकार|तरह).{0,35}(प्रश्न|सवाल)/i.test(t)) return true;

  // Pasted question paper / MCQ list (e.g. "Q1. ...", "12। ... (a) ... (b) ...").
  if (/(^|\n)\s*Q\.?\s*\d+\s*[\.\):।]/i.test(t)) return true;

  const optA = /(^|[\s;|।])\(?[aA][\)\.]\s+\S/.test(t);
  const optB = /(^|[\s;|।])\(?[bB][\)\.]\s+\S/.test(t);
  const optD = /(^|[\s;|।])\(?[dD][\)\.]\s+\S/.test(t);
  const optC = /(^|[\s;|।])(?:\(?[cC][\)\.]|©)\s+\S/.test(t);
  const hasOptions = optA && optB && optC && optD;
  const hasQuestionCue =
    /[?？]/.test(t) ||
    /\b(kya|kaise|kitna|kitne|batao|solve|hal)\b/i.test(t) ||
    /(क्या|कैसे|कितना|कितने|हल|बताओ)/.test(t);
  const numbered = /(^|\n)\s*(?:Q\.?\s*)?\d{1,3}\s*[\.\):\|।]\s+.{6,}/.test(t);
  if (hasOptions && hasQuestionCue && (numbered || t.length > 35)) return true;

  return false;
}

function pickString(obj: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const v = obj[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  }
  return '';
}

function normalizeLabel(raw: string): string {
  const m = raw.trim().match(/^(?:option|opt)?\s*[\(\[]?([A-Da-d])[\)\].:\-]?/i);
  return m ? m[1].toUpperCase() : '';
}

function normalizeOptions(rawOpts: unknown): Record<string, string> | null {
  const result: Record<string, string> = {};

  const addOption = (labelRaw: string, textRaw: string) => {
    const label = normalizeLabel(labelRaw);
    if (!label) return;
    const text = cleanOptionText(textRaw);
    if (text) result[label] = text;
  };

  const valueToText = (value: unknown): string => {
    if (typeof value === 'string') return value;
    if (typeof value === 'number') return String(value);
    if (value && typeof value === 'object') {
      const vo = value as Record<string, unknown>;
      return pickString(vo, ['text', 'value', 'content', 'option', 'answer', 'title']);
    }
    return '';
  };

  if (Array.isArray(rawOpts)) {
    rawOpts.forEach((item, idx) => {
      const fallback = ['A', 'B', 'C', 'D'][idx] || '';
      if (!fallback) return;
      if (typeof item === 'string' || typeof item === 'number') {
        const s = String(item).trim();
        const m = s.match(/^\(?([A-Da-d])[\)\.:]\s*(.+)$/);
        if (m) {
          addOption(m[1], m[2]);
        } else {
          addOption(fallback, s);
        }
        return;
      }
      if (item && typeof item === 'object') {
        const io = item as Record<string, unknown>;
        const label = pickString(io, ['label', 'key', 'id', 'letter', 'option']);
        const text = pickString(io, ['text', 'value', 'content', 'answer', 'title']);
        if (text) {
          addOption(normalizeLabel(label) || fallback, text);
        } else if (label) {
          addOption(fallback, label);
        }
      }
    });
  } else if (rawOpts && typeof rawOpts === 'object') {
    for (const [rawKey, rawValue] of Object.entries(rawOpts as Record<string, unknown>)) {
      const label = normalizeLabel(rawKey);
      if (!label) continue;
      const text = valueToText(rawValue);
      if (text) addOption(label, text);
    }
  }

  for (const key of ['A', 'B', 'C', 'D']) {
    if (!result[key]) return null;
  }
  return result;
}

function normalizeCorrect(rawCorrect: unknown, options: Record<string, string>): string {
  if (rawCorrect === undefined || rawCorrect === null) return '';
  if (typeof rawCorrect === 'number' && Number.isFinite(rawCorrect)) {
    const n = Math.trunc(rawCorrect);
    if (n >= 0 && n <= 3) return ['A', 'B', 'C', 'D'][n];
    if (n >= 1 && n <= 4) return ['A', 'B', 'C', 'D'][n - 1];
    return '';
  }
  const c = String(rawCorrect).trim();
  if (!c) return '';
  const upper = c.toUpperCase();
  if (/^[A-D]$/.test(upper)) return upper;

  const prefixed = upper.match(
    /^(?:OPTION|OPT|ANSWER|ANS|CORRECT(?:\s*OPTION)?)?\s*[:\-\.]?\s*[\(\[]?([A-D])[\)\]]?(?:\b|[\.\):])/
  );
  if (prefixed) return prefixed[1];

  // Some models return the full text of the correct option instead of a letter.
  const bare = c.replace(/^[\(\[]?[A-Da-d][\)\]\.:\-]\s*/, '').trim().toLowerCase();
  for (const key of ['A', 'B', 'C', 'D']) {
    if (options[key].trim().toLowerCase() === bare) return key;
  }
  return '';
}

function extractJsonObject(raw: string): string | null {
  const cleaned = raw
    .replace(/^\uFEFF/, '')
    .replace(/```(?:json)?/gi, '')
    .replace(/```/g, '')
    .trim();
  const start = cleaned.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) return cleaned.slice(start, i + 1);
    }
  }
  const end = cleaned.lastIndexOf('}');
  return end > start ? cleaned.slice(start, end + 1) : null;
}

function tryParseQuizJson(raw: string): Quiz | null {
  const jsonText = extractJsonObject(raw);
  if (!jsonText) return null;

  let parsed: unknown = null;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    try {
      // Common LLM mistake: trailing comma before } or ]
      parsed = JSON.parse(jsonText.replace(/,\s*([}\]])/g, '$1'));
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const root = parsed as Record<string, unknown>;
  const rawQuestions = root.questions ?? root.items ?? root.mcqs ?? root.data;
  if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) return null;

  const questions: QuizQuestion[] = [];
  for (const item of rawQuestions) {
    if (!item || typeof item !== 'object') continue;
    const qo = item as Record<string, unknown>;
    const question = pickString(qo, [
      'question',
      'questionText',
      'question_text',
      'text',
      'statement',
      'prompt',
      'q',
    ]);
    if (!question) continue;

    const options = normalizeOptions(
      qo.options ?? qo.choices ?? qo.option ?? qo.alternatives ?? qo.answers
    );
    if (!options) continue;

    const correct = normalizeCorrect(
      qo.correct ??
        qo.correctAnswer ??
        qo.correct_answer ??
        qo.correctOption ??
        qo.correct_option ??
        qo.answer ??
        qo.ans,
      options
    );
    const solution = pickString(qo, [
      'solution',
      'explanation',
      'answerExplanation',
      'answer_explanation',
      'detailedSolution',
      'detailed_solution',
      'reason',
      'description',
    ]);
    const shortcut =
      pickString(qo, ['shortcut', 'short_trick', 'shortTrick', 'trick', 'tip']) || undefined;

    questions.push({
      number: questions.length + 1,
      question,
      options,
      correct,
      solution,
      shortcut,
    });
  }

  if (questions.length === 0) return null;
  return {
    exam: pickString(root, ['exam', 'examName', 'exam_name']) || 'Competitive Exam',
    subject: pickString(root, ['subject', 'subjectName']) || 'General',
    topic: pickString(root, ['topic', 'chapter', 'title']) || '',
    count: questions.length,
    difficulty: pickString(root, ['difficulty', 'level']) || 'Medium',
    note: pickString(root, ['note', 'batchNote', 'message']) || undefined,
    questions,
  };
}

function cleanOptionText(s: string): string {
  return s
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^[\s;|।,]+/g, '')
    .replace(/[\s;|।,]+$/g, '')
    .trim();
}

function parseAnswerKey(keyArea: string): Record<number, string> {
  const answerKey: Record<number, string> = {};
  const pairRe = /(\d{1,3})\s*(?:[\.\-\)\:=]|->|=>|\s)\s*\(?([a-dA-D])\)?(?=[\s,;|/]|$)/g;
  let pm: RegExpExecArray | null;
  while ((pm = pairRe.exec(keyArea))) {
    answerKey[Number(pm[1])] = pm[2].toUpperCase();
  }
  return answerKey;
}

function extractInlineAnswer(meta: string, options: Record<string, string>): string {
  const m = meta.match(
    /(?:answer|ans|correct(?:\s*(?:answer|option))?|सही\s*उत्तर|सही\s*विकल्प|उत्तर)\s*(?:is|hai|है)?\s*[:=\-]?\s*(?:option|विकल्प)?\s*[\(\[]?([a-dA-D])[\)\]]?(?![a-zA-Z])/i
  );
  if (m) {
    const letter = m[1].toUpperCase();
    if (letter in options) return letter;
  }

  // "Answer: 25 kg" style: match the answer value against one of the four options.
  const vm = meta.match(
    /(?:answer|ans|correct(?:\s*(?:answer|option))?|सही\s*उत्तर|सही\s*विकल्प|उत्तर)\s*(?:is|hai|है)?\s*[:=\-]\s*([^\n]{1,80})/i
  );
  if (vm) {
    const val = vm[1]
      .replace(/^[\(\[]?[a-dA-D][\)\]]?[\.\):\-]?\s*/, '')
      .replace(/\s+/g, ' ')
      .replace(/[।\.]+$/g, '')
      .trim()
      .toLowerCase();
    if (val) {
      for (const key of ['A', 'B', 'C', 'D']) {
        if (options[key].trim().toLowerCase() === val) return key;
      }
    }
  }
  return '';
}

/**
 * Fallback parser for plain-text MCQs (when the model ignores the JSON instruction).
 * Supports formats like:
 *   1. Question text (a) opt (b) opt (c) opt (d) opt
 *   12। Question ... (a) 40 (b) 50 © 80 (d) 125 ।
 *   Q5. Question ... \n (A) ... \n (B) ... \n (C) ... \n (D) ...
 * If an answer key/answer line is present it is picked up; otherwise `correct` stays ''.
 */
export function parseQuizFromText(raw: string): Quiz | null {
  if (!raw) return null;
  let text = raw
    .replace(/\r\n/g, '\n')
    .replace(/\*\*/g, '')
    .replace(/__/g, '')
    .replace(/[ \t]+\n/g, '\n');

  // Global answer key at the end: "Answer Key: 1. (b) 2. (c)" or "1-b, 2-c".
  const keyHeaderRe =
    /(?:^|\n)[ \t]*(?:answer\s*key|answer\s*key\s*(?:&|and)?\s*solutions?|answers|उत्तर\s*कुंजी|उत्तरमाला|सही\s*उत्तर)\b[^\n:]*[:\-]?[ \t]*/i;
  const keyMatch = text.match(keyHeaderRe);
  let answerKey: Record<number, string> = {};
  let body = text;
  if (keyMatch && keyMatch.index !== undefined) {
    answerKey = parseAnswerKey(text.slice(keyMatch.index + keyMatch[0].length));
    body = text.slice(0, keyMatch.index);
  }

  const qStartRe =
    /(?:^|\n)[ \t]*(?:Q\.?[ \t]*)?(\d{1,3})[ \t]*(?:(?:[\.\)\:\|]|[-–—])[ \t]+|।\s*)/g;
  const starts: Array<{ num: number; index: number; contentStart: number }> = [];
  let sm: RegExpExecArray | null;
  while ((sm = qStartRe.exec(body))) {
    starts.push({ num: Number(sm[1]), index: sm.index, contentStart: qStartRe.lastIndex });
  }
  if (starts.length === 0) return null;

  const optMarkerRe =
    /(?:^|[\s;|।,])\(([a-dA-D])\)[ \t]*|(?:^|[\s;|।,])©[ \t]*|(?:^|[\s;|।,])([a-dA-D])[\)\.][ \t]+/g;
  const metaRe =
    /(?:^|[\s\n])\(?(?:answer|ans|correct(?:\s*(?:answer|option))?|solution|explanation|shortcut|short\s*trick|trick|उत्तर|सही\s*उत्तर|सही\s*विकल्प|हल|व्याख्या|शॉर्टकट)\)?\s*[:=\-]/i;
  const order = ['A', 'B', 'C', 'D'];

  const questions: QuizQuestion[] = [];
  for (let i = 0; i < starts.length; i++) {
    const blockEnd = i + 1 < starts.length ? starts[i + 1].index : body.length;
    const block = body.slice(starts[i].contentStart, blockEnd).trim();
    if (!block) continue;

    const found: Record<string, { start: number; end: number }> = {};
    let expected = 0;
    optMarkerRe.lastIndex = 0;
    let om: RegExpExecArray | null;
    while ((om = optMarkerRe.exec(block))) {
      const rawLabel = om[1] || om[2] || (om[0].includes('©') ? 'C' : '');
      const label = rawLabel.toUpperCase();
      if (label !== order[expected]) continue;
      found[label] = { start: om.index, end: om.index + om[0].length };
      expected++;
      if (expected === order.length) break;
    }
    if (expected < order.length) continue;

    const mA = found.A;
    const mB = found.B;
    const mC = found.C;
    const mD = found.D;
    if (!mA || !mB || !mC || !mD) continue;

    const qText = cleanOptionText(block.slice(0, mA.start));
    if (!qText) continue;

    let optionDAndMeta = block.slice(mD.end);
    const metaMatch = metaRe.exec(optionDAndMeta);
    let meta = '';
    if (metaMatch && metaMatch.index >= 0) {
      meta = optionDAndMeta.slice(metaMatch.index);
      optionDAndMeta = optionDAndMeta.slice(0, metaMatch.index);
    }

    const options: Record<string, string> = {
      A: cleanOptionText(block.slice(mA.end, mB.start)),
      B: cleanOptionText(block.slice(mB.end, mC.start)),
      C: cleanOptionText(block.slice(mC.end, mD.start)),
      D: cleanOptionText(optionDAndMeta),
    };
    if (!options.A || !options.B || !options.C || !options.D) continue;

    let correct = '';
    if (meta) correct = extractInlineAnswer(meta, options);
    if (!correct && answerKey[starts[i].num]) correct = answerKey[starts[i].num];
    if (correct && !(correct in options)) correct = '';

    let solution = '';
    let shortcut: string | undefined;
    if (meta) {
      const solM = meta.match(
        /(?:solution|explanation|हल|व्याख्या)\s*[:=\-]?\s*([\s\S]*?)(?=(?:\b(?:shortcut|short\s*trick|trick)\b|शॉर्टकट)\s*[:=\-]|$)/i
      );
      if (solM) solution = solM[1].trim();
      const scM = meta.match(
        /(?:shortcut|short\s*trick|trick|शॉर्टकट)\s*[:=\-]?\s*([\s\S]*)$/i
      );
      if (scM) shortcut = scM[1].trim();
    }

    questions.push({
      number: questions.length + 1,
      question: qText,
      options,
      correct,
      solution,
      shortcut,
    });
  }

  if (questions.length === 0) return null;
  return {
    exam: 'Study Mode',
    subject: 'Mixed',
    topic: 'Practice Questions',
    count: questions.length,
    difficulty: 'Exam Level',
    questions,
  };
}

export function parseQuiz(raw: string): Quiz | null {
  if (!raw) return null;
  return tryParseQuizJson(raw) ?? parseQuizFromText(raw);
}
