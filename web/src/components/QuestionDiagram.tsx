import React, { useMemo } from 'react';
import { diagramToDataUrl, needsAnyDiagram, sanitizeDiagram } from '../utils/diagram';

/**
 * Renders an AI-generated inline SVG diagram through an <img> data URL.
 * Scripts never run in SVG image context and the diagram works fully offline.
 * The white card behind the diagram keeps dark strokes readable in dark mode too.
 */
export const QuestionDiagram: React.FC<{
  svg?: string;
  alt?: string;
  compact?: boolean;
}> = ({ svg, alt, compact }) => {
  const safe = useMemo(() => sanitizeDiagram(svg), [svg]);
  const src = useMemo(() => (safe ? diagramToDataUrl(safe) : ''), [safe]);
  if (!safe || !src) return null;
  return (
    <span
      className={`flex justify-center rounded-xl border border-slate-200 dark:border-white/10 bg-white p-2 sm:p-3 overflow-hidden ${
        compact ? 'mt-1.5' : 'mt-3'
      }`}
    >
      <img
        src={src}
        alt={alt || 'Question diagram'}
        className={`${compact ? 'max-h-36' : 'max-h-72'} max-w-full h-auto w-auto object-contain`}
        loading="lazy"
        draggable={false}
      />
    </span>
  );
};

/**
 * Shown for old saved papers (generated before diagram support) where a
 * figure-based question has no diagram stored. New fresh tests always include it.
 */
export const MissingDiagramNotice: React.FC<{
  question: string;
  topic?: string;
  hasDiagram: boolean;
}> = ({ question, topic, hasDiagram }) => {
  if (hasDiagram || !needsAnyDiagram(question, topic)) return null;
  return (
    <div className="mt-3 rounded-xl border border-amber-400/50 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-800 dark:text-amber-200">
      Is purane saved question ka diagram available nahi hai. Naya Fresh test generate karo — diagram
      ke saath aayega.
    </div>
  );
};
