import React, { useMemo, useState } from 'react';
import { Download, Maximize2, Minimize2, ZoomIn, ZoomOut } from 'lucide-react';
import type { MindMapSpec, MindNode } from '../utils/mindMap';

interface Laid {
  id: string;
  label: string;
  note?: string;
  x: number;
  y: number;
  depth: number;
  color: string;
}

function layout(spec: MindMapSpec): { nodes: Laid[]; links: Array<[string, string]>; w: number; h: number } {
  const nodes: Laid[] = [];
  const links: Array<[string, string]> = [];
  const colors = [spec.accent, '#22d3ee', '#a3e635', '#f59e0b', '#8b5cf6', '#f43f5e'];
  let counter = 0;
  const leaves: string[] = [];

  const walk = (node: MindNode, depth: number, parent?: string): string => {
    const id = `n${counter++}`;
    nodes.push({
      id,
      label: node.label,
      note: node.note,
      x: 0,
      y: 0,
      depth,
      color: colors[depth % colors.length],
    });
    if (parent) links.push([parent, id]);
    const kids = (node.children || []).slice(0, 8);
    if (kids.length === 0) leaves.push(id);
    kids.forEach((k) => walk(k, depth + 1, id));
    return id;
  };

  const rootId = walk(spec.root, 0);
  const levelCount = new Map<number, number>();
  nodes.forEach((n) => levelCount.set(n.depth, (levelCount.get(n.depth) || 0) + 1));
  const rowIndex = new Map<number, number>();
  const xByDepth = new Map<number, number>();
  const gapX = 260;
  const gapY = 96;
  const maxDepth = Math.max(...Array.from(levelCount.keys()), 1);

  nodes.forEach((n) => {
    const idx = rowIndex.get(n.depth) || 0;
    rowIndex.set(n.depth, idx + 1);
    const count = levelCount.get(n.depth) || 1;
    n.x = 90 + (gapX * (maxDepth - n.depth)) / 2 + n.depth * gapX;
    n.y = (idx + 0.5) * ((540 - (idx + 0.5) * gapY) / Math.max(1, count)) + 40;
    xByDepth.set(n.depth, n.x);
  });
  // center root vertically
  const root = nodes.find((n) => n.id === rootId);
  if (root) root.y = 270;
  return { nodes, links, w: 900, h: 560 };
}

export const MindMapPreview: React.FC<{ spec: MindMapSpec }> = ({ spec }) => {
  const [zoom, setZoom] = useState(1);
  const [full, setFull] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const { nodes, links, w, h } = useMemo(() => layout(spec), [spec]);
  const byId = new Map(nodes.map((n) => [n.id, n]));

  const download = () => {
    const lines = nodes.map((n) => `${'  '.repeat(n.depth)}${n.label}${n.note ? ` — ${n.note}` : ''}`);
    const blob = new Blob([`${spec.topic}\n\n${lines.join('\n')}`], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${spec.topic.replace(/\s+/g, '-')}-mindmap.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={`p-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 space-y-2 ${full ? 'fixed inset-4 z-50 overflow-auto bg-slate-950' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold text-emerald-600 dark:text-emerald-300">
          🧠 Mind Map: {spec.topic}
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setZoom((z) => Math.max(0.6, z - 0.15))} className="p-1 rounded border border-slate-200 dark:border-white/10" aria-label="Zoom out"><ZoomOut className="w-3.5 h-3.5" /></button>
          <span className="text-[10px] font-mono w-8 text-center">{Math.round(zoom * 100)}%</span>
          <button type="button" onClick={() => setZoom((z) => Math.min(1.8, z + 0.15))} className="p-1 rounded border border-slate-200 dark:border-white/10" aria-label="Zoom in"><ZoomIn className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={download} className="p-1 rounded border border-slate-200 dark:border-white/10" aria-label="Download"><Download className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={() => setFull((f) => !f)} className="p-1 rounded border border-slate-200 dark:border-white/10" aria-label="Fullscreen">{full ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}</button>
        </div>
      </div>
      <div className="overflow-auto rounded-xl bg-slate-950/60" style={{ maxHeight: full ? 'calc(100vh - 100px)' : 380 }}>
        <svg viewBox={`0 0 ${w} ${h}`} style={{ width: w * zoom, height: h * zoom, minWidth: '100%' }}>
          {links.map(([a, b], i) => {
            const p = byId.get(a);
            const c = byId.get(b);
            if (!p || !c) return null;
            const mx = (p.x + 70 + c.x) / 2;
            return (
              <path
                key={i}
                d={`M ${p.x + 70} ${p.y} C ${mx} ${p.y}, ${mx} ${c.y}, ${c.x} ${c.y}`}
                fill="none"
                stroke={c.color}
                strokeOpacity="0.55"
                strokeWidth="2"
              />
            );
          })}
          {nodes.map((n) => (
            <g
              key={n.id}
              onClick={() => setSelected(n.id)}
              style={{ cursor: 'pointer' }}
              transform={`translate(${n.x}, ${n.y})`}
            >
              <rect
                x="0"
                y={-20}
                width={Math.min(220, Math.max(90, n.label.length * 8 + 20))}
                height="40"
                rx="12"
                fill="#0b1120"
                stroke={n.color}
                strokeWidth={selected === n.id ? 3 : 1.5}
              />
              <text x="10" y="4" fill="#e2e8f0" fontSize="12" fontFamily="system-ui">
                {n.label.length > 26 ? `${n.label.slice(0, 24)}…` : n.label}
              </text>
            </g>
          ))}
        </svg>
      </div>
      {selected && byId.get(selected)?.note && (
        <div className="text-[11px] text-slate-400">Note: {byId.get(selected)?.note}</div>
      )}
    </div>
  );
};
