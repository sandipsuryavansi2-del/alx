import React, { useState } from 'react';
import { BrainCircuit, Loader2, Sparkles } from 'lucide-react';
import { useAruu } from '../context/AruuContext';
import { MindMapPreview } from './MindMapPreview';
import { looksLikeMindMap, MIND_MAP_INSTRUCTION, parseMindMap, type MindMapSpec } from '../utils/mindMap';

export const MindMapView: React.FC = () => {
  const { theme } = useAruu();
  const [topic, setTopic] = useState('');
  const [map, setMap] = useState<MindMapSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const generate = async () => {
    const q = topic.trim();
    if (!q || busy) return;
    setBusy(true);
    setMsg('Mind map bana raha hoon...');
    try {
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stream: false,
          systemInstruction: MIND_MAP_INSTRUCTION,
          messages: [{ role: 'user', content: q }],
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
      const parsed = parseMindMap(String(data.text || ''));
      if (!parsed) throw new Error('Mind map JSON parse nahi ho paya.');
      setMap(parsed);
      setMsg('Done — drag/zoom karke dekho.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Mind map failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/10 to-cyan-500/5 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <BrainCircuit className="w-5 h-5 text-emerald-500" />
          <h2 className="text-lg font-bold">Mind Map AI</h2>
        </div>
        <p className="text-xs text-slate-500">
          Koi bhi topic likho — AI usse interactive visual mind map me convert karta hai. Har branch
          ko click karke note dekho, zoom karo, fullscreen karo aur download karo.
        </p>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void generate()}
            placeholder="Topic e.g. Python programming, Solar system, Business planning..."
            className="flex-1 px-3.5 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
          />
          <button
            type="button"
            onClick={() => void generate()}
            disabled={busy || !topic.trim()}
            className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-50 inline-flex items-center gap-1.5"
            style={{ backgroundColor: theme.accentColor }}
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            Generate Map
          </button>
        </div>
        {msg && <div className="text-[11px] text-slate-500">{msg}</div>}
      </div>
      {map ? <MindMapPreview spec={map} /> : (
        <div className="py-16 text-center text-xs text-slate-500 rounded-2xl border border-dashed border-emerald-500/25">
          Topic dalo aur Generate Map dabao — yahan interactive mind map banega.
        </div>
      )}
      <div className="text-[11px] text-slate-500">
        Tip: AI Chat me bhi "mind map of X" likh kar yahi map chat ke andar mil sakta hai.
      </div>
    </div>
  );
};
