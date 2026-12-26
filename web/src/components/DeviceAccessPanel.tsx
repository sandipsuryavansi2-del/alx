import React, { useEffect, useState } from 'react';
import { Camera, RefreshCw, Smartphone } from 'lucide-react';

interface NativeBridge {
  accessibilityStatus?: () => string;
  openAccessibilitySettings?: () => string;
  readScreen?: () => string;
  overlayStatus?: () => string;
  openOverlaySettings?: () => string;
  islandControl?: (command: string, rgb: boolean) => string;
}

const getNative = (): NativeBridge | undefined =>
  (window as unknown as { AruuNative?: NativeBridge }).AruuNative;

/**
 * Screen access (AccessibilityService), RGB Dynamic Island and overlay controls.
 * Shared by Settings and Features → Phone Control.
 */
export const DeviceAccessPanel: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const [screenAccess, setScreenAccess] = useState<'enabled' | 'disabled'>('disabled');
  const [screenText, setScreenText] = useState('');
  const [islandRunning, setIslandRunning] = useState(false);
  const [islandRgb, setIslandRgb] = useState(true);
  const [overlayGranted, setOverlayGranted] = useState(false);
  const [log, setLog] = useState<string[]>([]);

  const addLog = (line: string) => setLog((p) => [line, ...p].slice(0, 8));

  const refresh = () => {
    const n = getNative();
    try {
      setScreenAccess(n?.accessibilityStatus?.() === 'enabled' ? 'enabled' : 'disabled');
      setOverlayGranted(n?.overlayStatus?.() === 'granted');
      setIslandRunning(n?.islandControl?.('status', true) === 'running');
    } catch {
      /* bridge unavailable (web build) */
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const handleEnable = () => {
    const result = String(getNative()?.openAccessibilitySettings?.() || 'Accessibility settings opened');
    addLog(result);
  };

  const handleRead = () => {
    const text = String(getNative()?.readScreen?.() || '');
    setScreenText(text || 'Screen khali hai ya Screen Access off hai.');
    addLog(`Screen read: ${text.length} chars`);
  };

  const handleIsland = (command: string) => {
    const rgb = command !== 'rgb_off';
    const result = String(getNative()?.islandControl?.(command, rgb) || 'Native bridge unavailable');
    addLog(result);
    refresh();
  };

  const handleOverlay = () => {
    addLog(String(getNative()?.openOverlaySettings?.() || 'Overlay settings opened'));
  };

  return (
    <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Smartphone className="w-4 h-4 text-emerald-500" />
          <h3 className="text-sm font-bold">Screen Access &amp; RGB Dynamic Island</h3>
        </div>
        <span
          className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
            screenAccess === 'enabled'
              ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
              : 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
          }`}
        >
          {screenAccess === 'enabled' ? 'Screen Access ON' : 'Screen Access OFF'}
        </span>
      </div>

      <p className="text-[11px] text-slate-500">
        Bina root: screen padhne aur tap/type/navigate karne ke liye Accessibility ON karo. RGB Island
        ke liye Display-over-other-apps permission chahiye.
      </p>

      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={handleEnable}
          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-emerald-500/40 text-emerald-600 dark:text-emerald-300 inline-flex items-center gap-1"
        >
          <Camera className="w-3.5 h-3.5" />
          Enable Screen Access
        </button>
        <button
          type="button"
          onClick={handleRead}
          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-white/10 inline-flex items-center gap-1"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Read Screen
        </button>
        {!overlayGranted && (
          <button
            type="button"
            onClick={handleOverlay}
            className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-amber-500/40 text-amber-600 dark:text-amber-300"
          >
            Allow Overlay
          </button>
        )}
        <button
          type="button"
          onClick={() => handleIsland(islandRunning ? 'stop' : 'start')}
          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-pink-500/40 text-pink-500"
        >
          {islandRunning ? 'Stop RGB Island' : 'Start RGB Island'}
        </button>
        <button
          type="button"
          onClick={() => {
            setIslandRgb((v) => !v);
            handleIsland(islandRgb ? 'rgb_off' : 'rgb_on');
          }}
          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-purple-500/40 text-purple-500"
        >
          {islandRgb ? 'RGB OFF' : 'RGB ON'}
        </button>
      </div>

      {screenText && (
        <pre
          className={`overflow-auto whitespace-pre-wrap text-[11px] p-2 rounded-lg bg-slate-100 dark:bg-black/30 text-slate-700 dark:text-slate-200 ${
            compact ? 'max-h-32' : 'max-h-52'
          }`}
        >
          {screenText}
        </pre>
      )}

      {log.length > 0 && (
        <div className="space-y-0.5 text-[10px] font-mono text-slate-500">
          {log.map((line, i) => (
            <div key={i} className="truncate">
              {line}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
