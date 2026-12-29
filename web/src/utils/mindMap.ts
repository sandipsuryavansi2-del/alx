export interface MindNode {
  label: string;
  children?: MindNode[];
  note?: string;
}

export interface MindMapSpec {
  topic: string;
  root: MindNode;
  accent: string;
}

export const MIND_MAP_INSTRUCTION = `Convert the topic into an interactive mind map. Reply with ONLY valid JSON:
{"topic":"short topic","accent":"#ec4899","root":{"label":"Topic","children":[{"label":"Branch 1","note":"short detail","children":[{"label":"Point"}]},{"label":"Branch 2"}]}}
Make 3-6 main branches, each with 2-4 short child points. No markdown.`;

export function parseMindMap(raw: string): MindMapSpec | null {
  if (!raw) return null;
  try {
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    const obj = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    const rootRaw = obj.root;
    if (!rootRaw || typeof rootRaw !== 'object') return null;
    const walk = (n: Record<string, unknown>, depth = 0): MindNode | null => {
      if (depth > 6) return null;
      const label = String(n.label || n.name || '').trim().slice(0, 80);
      if (!label) return null;
      const kids = Array.isArray(n.children)
        ? n.children
            .filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === 'object')
            .map((c) => walk(c, depth + 1))
            .filter((c): c is MindNode => Boolean(c))
            .slice(0, 8)
        : [];
      return { label, children: kids, note: String(n.note || '').slice(0, 160) || undefined };
    };
    const root = walk(rootRaw as Record<string, unknown>);
    if (!root) return null;
    return {
      topic: String(obj.topic || root.label).slice(0, 80),
      accent: /^#[0-9a-f]{6}$/i.test(String(obj.accent)) ? String(obj.accent) : '#ec4899',
      root,
    };
  } catch {
    return null;
  }
}

export function looksLikeMindMap(text: string): boolean {
  return /\b(mind\s?map|mindmap|concept map|thot ka map|samjho map|vicha map)\b/i.test(text);
}
