import React, { useState } from 'react';
import { AudioLines, AudioWaveform } from 'lucide-react';
import { useAruuCore } from '../context/AruuContext';
import { VoiceAssistantEngine } from './VoiceAssistantEngine';
import { TinyAsrStudioView } from './TinyAsrStudioView';

type VoiceTab = 'assistant' | 'tinyasr';

export const SpecialVoiceView: React.FC = () => {
  const { identity } = useAruuCore();
  const [tab, setTab] = useState<VoiceTab>('assistant');

  return (
    <div className="h-full w-full max-w-full overflow-y-auto overflow-x-hidden p-4 md:p-8">
      <div className="max-w-4xl mx-auto space-y-5 pb-8 min-w-0">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white">
            {identity.assistantName} Special Voice Assistant
          </h1>
          <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400">
            Speak in Hindi, Hinglish, or English to build websites and games, create images or PDFs, open ChatGPT, or
            control mobile actions — ya TinyASR Studio me on-device speech-to-text aur audio download use karo.
          </p>
        </div>

        <div className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-1">
          <button
            type="button"
            onClick={() => setTab('assistant')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
              tab === 'assistant'
                ? 'bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            <AudioLines className="w-3.5 h-3.5" /> Voice Assistant
          </button>
          <button
            type="button"
            onClick={() => setTab('tinyasr')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
              tab === 'tinyasr'
                ? 'bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            <AudioWaveform className="w-3.5 h-3.5" /> TinyASR Studio
          </button>
        </div>

        {tab === 'assistant' ? <VoiceAssistantEngine /> : <TinyAsrStudioView />}
      </div>
    </div>
  );
};
