import React, { useState } from 'react';
import { Clapperboard, Code2, Palette, ScanFace, Sparkles, TreePine } from 'lucide-react';
import { useAruu } from '../context/AruuContext';
import { AiAnimationView } from './AiAnimationView';
import { SakuraTreeView } from './SakuraTreeView';
import { ArCameraFxView } from './ArCameraFxView';
import { SketchStudioView } from './SketchStudioView';

type FxTab = 'ai' | 'tree' | 'ar' | 'sketch';

const FX_TABS: Array<{
  id: FxTab;
  label: string;
  sub: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'ai',
    label: 'AI Animation',
    sub: 'Chat → live code → animation',
    icon: <Code2 className="w-4 h-4" />,
  },
  {
    id: 'tree',
    label: 'Particle Tree',
    sub: 'Glowing sakura WebGL tree',
    icon: <TreePine className="w-4 h-4" />,
  },
  {
    id: 'ar',
    label: 'AR Skull & Hand',
    sub: 'Neon X-ray camera',
    icon: <ScanFace className="w-4 h-4" />,
  },
  {
    id: 'sketch',
    label: 'Anime & Sketch',
    sub: 'Photo → anime, sketch & drawing video',
    icon: <Palette className="w-4 h-4" />,
  },
];

export const VisualFxView: React.FC = () => {
  const { theme } = useAruu();
  const [tab, setTab] = useState<FxTab>('ai');

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold inline-flex items-center gap-2">
              <Clapperboard className="w-5 h-5 text-fuchsia-500" />
              Visual FX Studio
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              AI Animation (bolo kuch bhi → live code + live animation), Sakura Particle Tree, AR
              Skull & Hand aur Anime &amp; Sketch studio — sab app ke andar, offline.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg text-[10px] font-mono border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 inline-flex items-center gap-1.5">
            <Sparkles className="w-3 h-3" /> ON-DEVICE FX
          </span>
        </div>

        <div className="grid grid-cols-2 xl:grid-cols-4 gap-2">
          {FX_TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-left transition-colors ${
                  active
                    ? 'text-white border-transparent shadow-md'
                    : 'border-slate-200 dark:border-white/10 bg-white/60 dark:bg-white/[0.02] hover:border-fuchsia-500/40'
                }`}
                style={
                  active
                    ? {
                        background: `linear-gradient(135deg, ${theme.primaryColor}, ${theme.secondaryColor})`,
                      }
                    : undefined
                }
              >
                <span
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                    active ? 'bg-white/15' : 'bg-fuchsia-500/10 text-fuchsia-500'
                  }`}
                >
                  {t.icon}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-bold truncate">{t.label}</span>
                  <span className={`block text-[10px] truncate ${active ? 'text-white/80' : 'text-slate-500'}`}>
                    {t.sub}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {tab === 'ai' && <AiAnimationView />}
      {tab === 'tree' && <SakuraTreeView />}
      {tab === 'ar' && <ArCameraFxView />}
      {tab === 'sketch' && <SketchStudioView />}
    </div>
  );
};
