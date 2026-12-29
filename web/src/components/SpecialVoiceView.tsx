import React from 'react';
import { useAruuCore } from '../context/AruuContext';
import { VoiceAssistantEngine } from './VoiceAssistantEngine';

export const SpecialVoiceView: React.FC = () => {
  const { identity } = useAruuCore();

  return (
    <div className="h-full w-full max-w-full overflow-y-auto overflow-x-hidden p-4 md:p-8">
      <div className="max-w-4xl mx-auto space-y-5 pb-8 min-w-0">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white">
            {identity.assistantName} Special Voice Assistant
          </h1>
          <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400">
            Speak in Hindi, Hinglish, or English to build websites and games, create images or PDFs, open ChatGPT, or control mobile actions.
          </p>
        </div>

        <VoiceAssistantEngine />
      </div>
    </div>
  );
};
