/**
 * Helpers for AI-generated question diagrams (inline SVG).
 *
 * Reasoning questions (Venn diagram, seating arrangement, blood relation, mirror /
 * water image, paper folding, figure series, dice, counting figures, ...) need a
 * real figure. The AI returns the figure as an inline SVG string in the question's
 * `diagram` / `optionDiagrams` fields; these helpers sanitize it and convert it to
 * a data URL that is rendered through <img> (scripts inside SVG never execute in
 * image context, and the diagram stays 100% offline).
 */

export type DiagramOptionKey = 'A' | 'B' | 'C' | 'D';
export type OptionDiagrams = Partial<Record<DiagramOptionKey, string>>;

const MAX_DIAGRAM_CHARS = 14000;
const OPTION_KEYS: DiagramOptionKey[] = ['A', 'B', 'C', 'D'];

function stripCodeFences(raw: string): string {
  return raw
    .replace(/```(?:svg|xml|html)?/gi, '')
    .replace(/```/g, '')
    .trim();
}

/** Pulls the first complete `<svg>...</svg>` block out of arbitrary text. */
export function extractSvg(raw: string | undefined | null): string {
  if (typeof raw !== 'string') return '';
  const s = stripCodeFences(raw);
  if (!s) return '';
  const startMatch = /<svg\b/i.exec(s);
  if (!startMatch) return '';
  const start = startMatch.index;
  const end = s.toLowerCase().lastIndexOf('</svg>');
  if (end < start) return '';
  return s.slice(start, end + 6).trim();
}

/** Separates an inline `<svg>` from question / option text (if the model put it there). */
export function splitInlineSvg(raw: string | undefined | null): { text: string; svg?: string } {
  const s = typeof raw === 'string' ? raw : '';
  if (!s || !/<svg\b/i.test(s)) return { text: s };
  const m = /<svg\b[\s\S]*?<\/svg>/i.exec(s);
  if (!m) return { text: s };
  const text = (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length))
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { text, svg: m[0] };
}

/**
 * Validates and sanitizes an AI-generated SVG diagram. Returns undefined when the
 * input is not a usable SVG. Strips scripts / event handlers / external links /
 * embedded content while keeping normal shapes and text.
 */
export function sanitizeDiagram(raw: string | undefined | null): string | undefined {
  let svg = extractSvg(raw);
  if (!svg) return undefined;

  // Comments
  svg = svg.replace(/<!--[\s\S]*?-->/g, '');
  // Dangerous elements with content
  svg = svg.replace(
    /<\s*(script|foreignObject|iframe|object|embed|style|link|meta|image|audio|video|canvas|form|input|button|textarea|select)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
    ''
  );
  // Dangerous elements self-closing / unclosed / animation tags
  svg = svg.replace(
    /<\s*\/?\s*(script|foreignObject|iframe|object|embed|style|link|meta|image|audio|video|canvas|form|input|button|textarea|select|animate|animateMotion|animateTransform|set|handler)\b[^>]*>/gi,
    ''
  );
  // Event handler attributes
  svg = svg.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  // href / xlink:href: keep only internal #fragment references
  svg = svg.replace(
    /\s+(?:[a-z]+:)?href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (m, dq: string | undefined, sq: string | undefined, bare: string | undefined) => {
      const val = String(dq ?? sq ?? bare ?? '').trim();
      return val.startsWith('#') ? m : '';
    }
  );
  // Inline style attributes with external / scriptable CSS are removed
  svg = svg.replace(
    /\s+style\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
    (m, dq: string | undefined, sq: string | undefined) => {
      const css = String(dq ?? sq ?? '');
      if (/url\s*\(|expression\s*\(|@import|behavior\s*:/i.test(css)) return '';
      return m;
    }
  );
  // Script-ish URLs
  svg = svg.replace(/javascript\s*:/gi, '');
  svg = svg.replace(/data\s*:\s*text\/html/gi, '');
  // Links (<a>) are not needed in a diagram
  svg = svg.replace(/<\s*\/?\s*a\b[^>]*>/gi, '');

  if (!/<svg\b/i.test(svg)) return undefined;
  if (svg.length > MAX_DIAGRAM_CHARS) return undefined;

  const rootMatch = /<svg\b([^>]*)>/i.exec(svg);
  if (!rootMatch) return undefined;
  const rootTag = rootMatch[0];
  let attrs = rootMatch[1] || '';

  const viewBoxAttr = /\bviewBox\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
  let viewBox = String(viewBoxAttr?.[1] ?? viewBoxAttr?.[2] ?? '').trim();
  const widthAttr = /\bwidth\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
  const heightAttr = /\bheight\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);

  const parseSize = (val: string | undefined): number => {
    if (!val) return 0;
    const m = /^\s*(\d+(?:\.\d+)?)/.exec(val);
    if (!m) return 0;
    return Math.max(1, Math.min(1200, parseFloat(m[1])));
  };
  let width = parseSize(widthAttr?.[1] ?? widthAttr?.[2]);
  let height = parseSize(heightAttr?.[1] ?? heightAttr?.[2]);

  if (!viewBox) {
    if (!width) width = 320;
    if (!height) height = 220;
    viewBox = `0 0 ${Math.round(width)} ${Math.round(height)}`;
  } else {
    const parts = viewBox.split(/[\s,]+/).map(Number);
    if (
      parts.length !== 4 ||
      parts.some((n) => !Number.isFinite(n)) ||
      parts[2] <= 0 ||
      parts[3] <= 0
    ) {
      viewBox = '0 0 320 220';
      width = width || 320;
      height = height || 220;
    } else {
      if (!width) width = parts[2];
      if (!height) height = parts[3];
    }
  }

  const additions: string[] = [];
  if (!/\bxmlns\s*=/i.test(attrs)) {
    additions.push(`xmlns='http://www.w3.org/2000/svg'`);
  }
  if (!viewBoxAttr) {
    additions.push(`viewBox='${viewBox}'`);
  } else if (String(viewBoxAttr[1] ?? viewBoxAttr[2] ?? '').trim() !== viewBox) {
    // Invalid viewBox was replaced with the safe default.
    attrs = attrs.replace(viewBoxAttr[0], `viewBox='${viewBox}'`);
  }
  if (!widthAttr) {
    additions.push(`width='${Math.round(width)}'`);
  }
  if (!heightAttr) {
    additions.push(`height='${Math.round(height)}'`);
  }
  if (additions.length > 0 || attrs !== rootMatch[1]) {
    const newRoot = `<svg${attrs}${additions.length > 0 ? ' ' + additions.join(' ') : ''}>`;
    svg = svg.replace(rootTag, () => newRoot);
  }

  return svg;
}

/** Sanitizes an option -> SVG map, dropping empty / invalid entries. */
export function sanitizeOptionDiagrams(
  raw: Partial<Record<string, string>> | undefined | null
): OptionDiagrams | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: OptionDiagrams = {};
  for (const key of OPTION_KEYS) {
    const safe = sanitizeDiagram(raw[key]);
    if (safe) out[key] = safe;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Converts a sanitized SVG to an `<img>` data URL (safe, offline, no scripts). */
export function diagramToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// ─────────────────────── Diagram requirement detection ───────────────────────

const VENN_RE = /venn|वेन/i;
const REFLECTION_RE = /\b(?:mirror\s*(?:image|reflection)|water\s*image)\b|प्रतिबिंब/i;
const FIGURE_TOPIC_RE = /non[-\s]?verbal/i;
const MAIN_FIGURE_RE =
  /\b(?:figure|figures|diagram|diagrams|graph|bar\s*graph|pie\s*chart|paper\s*fold\w*|fold(?:ed|ing)|figure\s*series|counting\s*figure[s]?|embedded\s*figure|hidden\s*figure|missing\s*figure|next\s*figure|which\s*figure)\b/i;
const MAIN_FIGURE_HI_RE = /आकृति|चित्र|आरेख|वेन|कागज\s*मोड़|कागज़\s*मोड़|पेपर\s*फोल्ड/;

/** True when the question itself clearly needs a main diagram (e.g. Venn diagram / figure). */
export function needsMainDiagram(text: string, topic?: string): boolean {
  const t = text || '';
  const top = topic || '';
  if (VENN_RE.test(t) || VENN_RE.test(top)) return true;
  if (MAIN_FIGURE_RE.test(t) || MAIN_FIGURE_HI_RE.test(t)) return true;
  return false;
}

/** True when the question needs a diagram either as the main figure or in the options. */
export function needsAnyDiagram(text: string, topic?: string): boolean {
  return (
    needsMainDiagram(text, topic) ||
    REFLECTION_RE.test(text || '') ||
    FIGURE_TOPIC_RE.test(topic || '')
  );
}
