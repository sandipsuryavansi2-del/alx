import React from 'react';
import { Sparkles, X } from 'lucide-react';
import { useAruuCore } from '../context/AruuContext';
import { VoiceAssistantEngine } from './VoiceAssistantEngine';

interface VoiceOrbModalProps {
  open: boolean;
  onClose: () => void;
}

export const VoiceOrbModal: React.FC<VoiceOrbModalProps> = ({ open, onClose }) => {
  const { identity } = useAruuCore();

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
      <div className="w-full max-w-2xl rounded-3xl border border-white/15 bg-white dark:bg-[#0c0c18] text-slate-900 dark:text-white shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-pink-500" />
            <span className="font-bold text-sm">
              {identity.assistantName} Voice Orb Assistant
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Voice Orb"
            className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto">
          <VoiceAssistantEngine compact onNavigateDone={onClose} />
        </div>
      </div>
    </div>
  );
};
