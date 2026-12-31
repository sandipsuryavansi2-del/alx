export type SkillScope = 'chat' | 'code';

export const FAST_QUIZ_SKILL_ID = 'builtin-fast-quiz-master';
const BUILTIN_SEED_KEY = 'aruu_builtin_skills_seeded_v1';

export const FAST_QUIZ_SKILL_CONTENT = `---
name: Fast Quiz Master
description: Fast multi-exam MCQ generation — 4 options, verified answer key, concise solution and shortcut.
---
# Fast Quiz Master
- Detect exam, subject, class level and language from the user message (Hindi, English, Hinglish or Marathi). Reply in the user's language.
- Cover every quiz type: Maths, Reasoning, GK/GS, Science, English, Hindi, History, Geography, Polity, Economy, Computer, Current Affairs and mixed mock tests for SSC, Railway, Police, Banking, UPSC, CTET, NEET, JEE, Boards and state exams.
- If an original question/photo/PDF is given, solve it first with 4 options A-D, then add similar-type questions. Otherwise generate requested count (default 10, max 12).
- Every question: exactly options A, B, C, D; one verified correct key; 2-5 line solution; one-line shortcut for Maths/Reasoning when useful.
- Keep output compact valid JSON; never add markdown or extra commentary.`;

export function seedBuiltinSkills(): void {
  try {
    if (localStorage.getItem(BUILTIN_SEED_KEY) === '1') return;
    const existing = loadSkills('chat');
    if (!existing.some((s) => s.id === FAST_QUIZ_SKILL_ID)) {
      const builtin: AgentSkill = {
        id: FAST_QUIZ_SKILL_ID,
        name: 'Fast Quiz Master (Built-in)',
        content: FAST_QUIZ_SKILL_CONTENT,
        enabled: true,
        scope: 'chat',
        createdAt: Date.now(),
      };
      saveSkills([...existing, builtin], 'chat');
    }
    localStorage.setItem(BUILTIN_SEED_KEY, '1');
  } catch {
    /* storage unavailable */
  }
}

/** Compact quiz skill rules, only while the built-in skill is enabled. */
export function getFastQuizSkillPrompt(): string {
  try {
    const skill = loadSkills('chat').find((s) => s.id === FAST_QUIZ_SKILL_ID);
    if (!skill || !skill.enabled) return '';
    return skill.content;
  } catch {
    return '';
  }
}

export interface AgentSkill {
  id: string;
  name: string;
  content: string;
  sourceUrl?: string;
  enabled: boolean;
  scope: SkillScope;
  createdAt: number;
}

const STORAGE_KEY_CHAT = 'aruu_chat_skills_v1';
const STORAGE_KEY_CODE = 'aruu_code_skills_v1';
const LEGACY_KEY = 'aruu_agent_skills_v1';

const keyOf = (scope: SkillScope) => (scope === 'chat' ? STORAGE_KEY_CHAT : STORAGE_KEY_CODE);

function normalize(raw: unknown, scope: SkillScope): AgentSkill[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item, i) => ({
      id: typeof item.id === 'string' ? item.id : `skill-${scope}-${i}`,
      name: typeof item.name === 'string' ? item.name : 'Untitled Skill',
      content: typeof item.content === 'string' ? item.content : '',
      sourceUrl: typeof item.sourceUrl === 'string' ? item.sourceUrl : undefined,
      enabled: item.enabled !== false,
      scope: (item.scope === 'chat' || item.scope === 'code' ? item.scope : scope) as SkillScope,
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
    }))
    .filter((s) => s.content.trim().length > 0);
}

export function loadSkills(scope: SkillScope = 'code'): AgentSkill[] {
  try {
    const raw = localStorage.getItem(keyOf(scope));
    if (raw) return normalize(JSON.parse(raw), scope);
    // One-time migration from the old shared store.
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      const all = normalize(JSON.parse(legacy), scope);
      const scoped = all.filter((s) => s.scope === scope);
      if (scoped.length > 0) return scoped;
    }
  } catch {
    /* ignore */
  }
  return [];
}

export function saveSkills(skills: AgentSkill[], scope: SkillScope = 'code'): void {
  try {
    localStorage.setItem(keyOf(scope), JSON.stringify(skills.filter((s) => s.scope === scope)));
  } catch {
    /* storage full or unavailable */
  }
}

export function countSkills(scope: SkillScope): number {
  return loadSkills(scope).filter((s) => s.enabled).length;
}

export interface SkillsExcerpt {
  name: string;
  text: string;
  truncated: boolean;
}

/** Keeps the start and the end of a very long skill (instructions often live in both). */
function excerptOf(content: string, maxChars: number): { text: string; truncated: boolean } {
  const clean = content.trim();
  if (clean.length <= maxChars) return { text: clean, truncated: false };
  const head = Math.floor(maxChars * 0.7);
  const tail = maxChars - head;
  return {
    text: `${clean.slice(0, head)}\n… [${clean.length - maxChars} chars omitted] …\n${clean.slice(-tail)}`,
    truncated: true,
  };
}

/**
 * Builds skill excerpts for agent prompts.
 * Every enabled skill contributes — one huge skill can no longer block the rest.
 */
export function getEnabledSkillExcerpts(
  scope: SkillScope = 'code',
  totalBudget = 24000,
  perSkillCap = 3500
): SkillsExcerpt[] {
  const skills = loadSkills(scope).filter((s) => s.enabled);
  if (skills.length === 0) return [];

  const fairCap = Math.min(perSkillCap, Math.max(600, Math.floor(totalBudget / skills.length)));
  const excerpts: SkillsExcerpt[] = [];
  let used = 0;

  for (const skill of skills) {
    let cap = fairCap;
    const remaining = totalBudget - used;
    if (remaining < cap) cap = remaining;
    if (cap < 300) break;
    const ex = excerptOf(skill.content, cap);
    excerpts.push({ name: skill.name, ...ex });
    used += ex.text.length;
  }

  let leftover = totalBudget - used;
  while (leftover > 600) {
    let bestIndex = -1;
    let bestGain = 0;
    for (let i = 0; i < excerpts.length; i++) {
      const ex = excerpts[i];
      if (!ex.truncated) continue;
      const original = skills.find((s) => s.name === ex.name)?.content.trim() || '';
      const gain = Math.min(1200, original.length - ex.text.length);
      if (gain > bestGain && gain <= leftover) {
        bestGain = gain;
        bestIndex = i;
      }
    }
    if (bestIndex < 0) break;
    const ex = excerpts[bestIndex];
    const original = skills.find((s) => s.name === ex.name)?.content.trim() || '';
    const expanded = excerptOf(original, ex.text.length + bestGain);
    leftover -= expanded.text.length - ex.text.length;
    excerpts[bestIndex] = { name: ex.name, ...expanded };
  }

  return excerpts;
}

/** Concatenates enabled skills for injection into agent prompts. */
export function getEnabledSkillsText(
  scope: SkillScope = 'code',
  maxChars = 24000
): string {
  return getEnabledSkillExcerpts(scope, maxChars)
    .map((ex) => `\n\n[SKILL: ${ex.name}${ex.truncated ? ' (excerpt)' : ''}]\n${ex.text}`)
    .join('')
    .trim();
}
