import React, { useState } from 'react';
import {
  AudioLines,
  AudioWaveform,
  BrainCircuit,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Code2,
  Globe,
  Heart,
  Image as ImageIcon,
  Move,
  Pencil,
  Plug,
  RotateCcw,
  Smartphone,
  Sparkles,
  Upload,
  Zap,
} from 'lucide-react';
import { useAruu } from '../context/AruuContext';
import type { FeatureModule } from '../types/aruu';
import { AutoDeveloperView } from './AutoDeveloperView';
import { VoiceStudioView } from './VoiceStudioView';
import { TinyAsrStudioView } from './TinyAsrStudioView';
import { FuturisticOrb, ORB_CATALOG } from './FuturisticOrb';
import { AMBIENT_EFFECT_CATALOG, PET_CATALOG, PetSvg } from './FloatingPetOverlay';
import { SafeMarkdown } from './SafeMarkdown';
import { DeviceAccessPanel } from './DeviceAccessPanel';
import { SketchStudioView } from './SketchStudioView';
import { McpSkillsView } from './McpSkillsView';
import { MindMapView } from './MindMapView';
import { VisualFxView } from './VisualFxView';

const FEATURE_TABS: Array<{ id: FeatureModule; label: string; icon: React.ReactNode }> = [
  { id: 'autodev', label: 'Auto Developer', icon: <Code2 className="w-4 h-4" /> },
  { id: 'voice', label: 'Voice Studio', icon: <AudioLines className="w-4 h-4" /> },
  { id: 'tinyasr', label: 'TinyASR Studio', icon: <AudioWaveform className="w-4 h-4" /> },
  { id: 'vision', label: 'Image AI', icon: <ImageIcon className="w-4 h-4" /> },
  { id: 'links', label: 'Link Analyzer', icon: <Globe className="w-4 h-4" /> },
  { id: 'control', label: 'Phone Control', icon: <Smartphone className="w-4 h-4" /> },
  { id: 'orbs-pets', label: 'Orbs & Pets', icon: <Sparkles className="w-4 h-4" /> },
  { id: 'sketch', label: 'Sketch Studio', icon: <Pencil className="w-4 h-4" /> },
  { id: 'mcp', label: 'MCP & Skills', icon: <Plug className="w-4 h-4" /> },
  { id: 'mindmap', label: 'Mind Map AI', icon: <BrainCircuit className="w-4 h-4" /> },
  { id: 'fx', label: 'Visual FX', icon: <Clapperboard className="w-4 h-4" /> },
];

export const FeaturesHubView: React.FC = () => {
  const {
    activeFeature,
    setActiveFeature,
    orb,
    setOrb,
    pet,
    setPet,
    providers,
    theme,
    petMood,
    petReaction,
    patPet,
    playWithPet,
    resetPetPosition,
  } = useAruu();

  const geminiModel = providers.find((p) => p.kind === 'gemini')?.model || 'gemini-4-hydrogen';

  const petSliderRef = React.useRef<HTMLDivElement | null>(null);

  const selectPetAndSlide = (nextId: number) => {
    const clamped = Math.max(1, Math.min(PET_CATALOG.length, nextId));
    setPet((p) => ({ ...p, selectedPetId: clamped, enabled: true }));
    const el = petSliderRef.current?.querySelector(`[data-pet-slide="${clamped}"]`);
    if (el instanceof HTMLElement) {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  };

  // Image AI state
  const [imgPreview, setImgPreview] = useState<string | null>(null);
  const [imgBase64, setImgBase64] = useState<string>('');
  const [imgMime, setImgMime] = useState<string>('image/png');
  const [imgPrompt, setImgPrompt] = useState('Extract all visible text (OCR) and describe this image in detail.');
  const [imgResult, setImgResult] = useState('');
  const [imgLoading, setImgLoading] = useState(false);

  // Link Analyzer state
  const [urlInput, setUrlInput] = useState('');
  const [urlQuestion, setUrlQuestion] = useState('');
  const [urlResult, setUrlResult] = useState('');
  const [urlSources, setUrlSources] = useState<Array<{ url: string; title?: string }>>([]);
  const [urlLoading, setUrlLoading] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  // No-Root Phone Control Simulator state
  const [phoneCmd, setPhoneCmd] = useState('');
  const [flashlightOn, setFlashlightOn] = useState(false);
  const [mediaVolume, setMediaVolume] = useState(65);
  const [brightness, setBrightness] = useState(80);
  const [controlLogs, setControlLogs] = useState<string[]>([
    'No-Root Android Control ready. Try: "Open YouTube", "Turn on flashlight", "Set volume to 80%", "Navigate Home".',
  ]);
  const [pendingSensitiveConfirm, setPendingSensitiveConfirm] = useState<string | null>(null);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setImgPreview(dataUrl);
      setImgBase64(dataUrl.split(',')[1] || '');
      setImgMime(file.type || 'image/png');
    };
    reader.readAsDataURL(file);
  };

  const runImageAnalysis = async (customTaskPrompt?: string) => {
    if (!imgBase64 || imgLoading) return;
    setImgLoading(true);
    setImgResult('');
    try {
      const resp = await fetch('/api/ai/analyze-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          base64Image: imgBase64,
          mimeType: imgMime,
          prompt: customTaskPrompt || imgPrompt,
          model: geminiModel,
        }),
      });
      const data = await resp.json();
      setImgResult(data.result || data.error || 'No analysis returned.');
    } catch (err) {
      setImgResult(err instanceof Error ? err.message : 'Image analysis failed.');
    } finally {
      setImgLoading(false);
    }
  };

  const runLinkAnalysis = async () => {
    if (!urlInput.trim() || urlLoading) return;
    setUrlLoading(true);
    setUrlError(null);
    setUrlResult('');
    setUrlSources([]);
    try {
      const resp = await fetch('/api/ai/analyze-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: urlInput.trim(),
          question: urlQuestion.trim(),
          model: geminiModel,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to analyze URL');
      setUrlResult(data.result || '');
      setUrlSources(data.sources || []);
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : 'URL analysis error');
    } finally {
      setUrlLoading(false);
    }
  };

  const executePhoneCommand = (rawCmd: string) => {
    const cmd = rawCmd.trim();
    if (!cmd) return;
    const lower = cmd.toLowerCase();

    if (lower.includes('call') || lower.includes('send message') || lower.includes('delete')) {
      setPendingSensitiveConfirm(cmd);
      return;
    }

    // Android app hook: when running inside the ARUU AI Android wrapper, let the
    // native bridge perform real device actions (torch, volume, brightness, apps).
    const nativeBridge = (
      window as unknown as { AruuNative?: { phoneAction?: (c: string) => string } }
    ).AruuNative;
    let nativeLog = '';
    if (nativeBridge?.phoneAction) {
      try {
        nativeLog = nativeBridge.phoneAction(cmd) || '';
      } catch {
        nativeLog = '';
      }
    }

    if (lower.includes('flashlight on') || lower.includes('turn on flashlight')) {
      setFlashlightOn(true);
      setControlLogs((p) => [`[CameraManager.setTorchMode] Flashlight turned ON`, ...p]);
    } else if (lower.includes('flashlight off') || lower.includes('turn off flashlight')) {
      setFlashlightOn(false);
      setControlLogs((p) => [`[CameraManager.setTorchMode] Flashlight turned OFF`, ...p]);
    } else if (lower.includes('volume')) {
      const num = parseInt(lower.match(/\d+/)?.[0] || '70', 10);
      const clamped = Math.max(0, Math.min(100, num));
      setMediaVolume(clamped);
      setControlLogs((p) => [`[AudioManager.setStreamVolume] Media volume -> ${clamped}%`, ...p]);
    } else if (lower.includes('brightness')) {
      const num = parseInt(lower.match(/\d+/)?.[0] || '80', 10);
      const clamped = Math.max(10, Math.min(100, num));
      setBrightness(clamped);
      setControlLogs((p) => [`[Settings.System] Screen brightness -> ${clamped}%`, ...p]);
    } else if (lower.includes('youtube')) {
      setControlLogs((p) => [`[PackageManager] Launching YouTube (com.google.android.youtube)`, ...p]);
    } else if (lower.includes('whatsapp')) {
      setControlLogs((p) => [`[PackageManager] Launching WhatsApp (com.whatsapp)`, ...p]);
    } else if (lower.includes('settings') || lower.includes('wi-fi') || lower.includes('bluetooth')) {
      setControlLogs((p) => [`[Intent] Opening Android Settings screen via official Intent`, ...p]);
    } else if (lower.includes('home') || lower.includes('back') || lower.includes('recent') || lower.includes('scroll')) {
      setControlLogs((p) => [`[AruuAccessibilityService] Performed global action: "${cmd}"`, ...p]);
    } else {
      setControlLogs((p) => [`[Intent / Accessibility] Dispatched user command: "${cmd}"`, ...p]);
    }
    if (nativeLog) {
      setControlLogs((p) => [`[Android] ${nativeLog}`, ...p]);
    }
    setPhoneCmd('');
  };

  return (
    <div className="h-full w-full max-w-full overflow-y-auto overflow-x-hidden p-4 md:p-6 space-y-5">
      {/* Sub-Navigation Pills (Interactive Filter Tabs) */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
        {FEATURE_TABS.map((t) => {
          const active = activeFeature === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveFeature(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors border ${
                active
                  ? 'text-white border-transparent'
                  : 'bg-white/80 dark:bg-white/[0.03] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-pink-500/40'
              }`}
              style={
                active
                  ? {
                      background: `linear-gradient(135deg, ${theme.primaryColor}, ${theme.secondaryColor})`,
                    }
                  : undefined
              }
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {activeFeature === 'autodev' && <AutoDeveloperView />}
      {activeFeature === 'voice' && <VoiceStudioView />}
      {activeFeature === 'tinyasr' && <TinyAsrStudioView />}
      {activeFeature === 'sketch' && <SketchStudioView />}
      {activeFeature === 'mcp' && <McpSkillsView />}
      {activeFeature === 'mindmap' && <MindMapView />}
      {activeFeature === 'fx' && <VisualFxView />}

      {activeFeature === 'vision' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-5 space-y-4">
            <h2 className="text-lg font-bold">Image AI & OCR Scanner</h2>
            <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 dark:border-white/15 rounded-2xl p-6 cursor-pointer hover:border-pink-500/60 transition-colors">
              <Upload className="w-7 h-7 text-pink-500 mb-2" />
              <span className="text-sm font-medium">Upload Image or Document Photo</span>
              <span className="text-xs text-slate-500 mt-1">PNG, JPG, WebP supported</span>
              <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
            </label>

            {imgPreview && (
              <img
                src={imgPreview}
                alt="Uploaded for AI analysis"
                className="w-full max-h-64 object-contain rounded-xl bg-slate-950/60 border border-white/10"
              />
            )}

            <input
              type="text"
              value={imgPrompt}
              onChange={(e) => setImgPrompt(e.target.value)}
              placeholder="Ask anything about the image..."
              className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!imgBase64 || imgLoading}
                onClick={() => runImageAnalysis()}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white disabled:opacity-40"
                style={{ backgroundColor: theme.primaryColor }}
              >
                {imgLoading ? 'Analyzing...' : 'Analyze Image'}
              </button>
              <button
                type="button"
                disabled={!imgBase64 || imgLoading}
                onClick={() => runImageAnalysis('Extract all text (OCR) accurately from this image.')}
                className="px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10"
              >
                Extract OCR Text
              </button>
              <button
                type="button"
                disabled={!imgBase64 || imgLoading}
                onClick={() => runImageAnalysis('Summarize this document image into clean bullet points.')}
                className="px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10"
              >
                Summarize Document
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-5">
            <h3 className="text-sm font-bold mb-3">AI Vision Output</h3>
            {imgResult ? (
              <SafeMarkdown text={imgResult} />
            ) : (
              <p className="text-xs text-slate-500">
                Upload an image and click Analyze Image to extract text, describe objects, or ask questions.
              </p>
            )}
          </div>
        </div>
      )}

      {activeFeature === 'links' && (
        <div className="max-w-4xl rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-5 space-y-4">
          <div>
            <h2 className="text-lg font-bold">Web & Link Analyzer</h2>
            <p className="text-xs text-slate-500">
              Paste a public HTTPS URL to summarize webpages, extract key details, and ask questions.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://example.com/article"
              className="flex-1 px-4 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
            />
            <button
              type="button"
              onClick={runLinkAnalysis}
              disabled={!urlInput.trim() || urlLoading}
              className="px-5 py-2.5 rounded-xl text-xs font-semibold text-white disabled:opacity-40"
              style={{ backgroundColor: theme.accentColor }}
            >
              {urlLoading ? 'Fetching...' : 'Analyze Link'}
            </button>
          </div>
          <input
            type="text"
            value={urlQuestion}
            onChange={(e) => setUrlQuestion(e.target.value)}
            placeholder="Optional question about this webpage..."
            className="w-full px-4 py-2 rounded-xl text-xs bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
          />
          {urlError && (
            <div className="p-3 rounded-xl bg-red-500/10 text-red-500 text-xs">{urlError}</div>
          )}
          {urlResult && (
            <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-3">
              <SafeMarkdown text={urlResult} />
              {urlSources.length > 0 && (
                <div className="text-xs space-y-1 pt-2">
                  <div className="font-semibold text-slate-500">Referenced Links</div>
                  {urlSources.map((s, idx) => (
                    <a
                      key={idx}
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-blue-500 hover:underline truncate"
                    >
                      {s.title || s.url}
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeFeature === 'control' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-5 space-y-4">
            <div>
              <h2 className="text-lg font-bold">Android Phone Control (No Root Required)</h2>
              <p className="text-xs text-slate-500">
                Uses official Android AccessibilityService, CameraManager, AudioManager, and PackageManager APIs (included in the downloadable Android Studio project). Test command routing below:
              </p>
            </div>

            <DeviceAccessPanel compact />

            <div className="flex gap-2">
              <input
                type="text"
                value={phoneCmd}
                onChange={(e) => setPhoneCmd(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && executePhoneCommand(phoneCmd)}
                placeholder='e.g. "Turn on flashlight", "Open YouTube", "Set volume to 80%"'
                className="flex-1 px-3.5 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              />
              <button
                type="button"
                onClick={() => executePhoneCommand(phoneCmd)}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-white"
                style={{ backgroundColor: theme.primaryColor }}
              >
                Run
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {[
                'Open YouTube',
                'Open ChatGPT',
                'YouTube search: lofi music',
                'Set alarm 7:30',
                flashlightOn ? 'Turn off flashlight' : 'Turn on flashlight',
                'Navigate Home',
              ].map((quick) => (
                <button
                  key={quick}
                  type="button"
                  onClick={() => executePhoneCommand(quick)}
                  className="px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 hover:border-pink-500/50 text-left"
                >
                  {quick}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-3 pt-2 text-xs">
              <div className="p-3 rounded-xl bg-slate-100 dark:bg-white/5">
                <div className="text-slate-500">Flashlight</div>
                <div className="font-bold mt-0.5">{flashlightOn ? 'ON' : 'OFF'}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-100 dark:bg-white/5">
                <div className="text-slate-500">Media Volume</div>
                <div className="font-bold mt-0.5 tabular-nums">{mediaVolume}%</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-100 dark:bg-white/5">
                <div className="text-slate-500">Brightness</div>
                <div className="font-bold mt-0.5 tabular-nums">{brightness}%</div>
              </div>
            </div>

            {pendingSensitiveConfirm && (
              <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs space-y-2">
                <div className="font-semibold">
                  Confirmation Required: "{pendingSensitiveConfirm}"
                </div>
                <p className="text-slate-600 dark:text-slate-300">
                  Sensitive actions (calls, messages, deletions) always require explicit user confirmation.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setControlLogs((p) => [`[Confirmed Action] ${pendingSensitiveConfirm}`, ...p]);
                      setPendingSensitiveConfirm(null);
                      setPhoneCmd('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-medium"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingSensitiveConfirm(null)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/15"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-950 text-slate-100 p-5 flex flex-col">
            <h3 className="text-sm font-bold mb-3">Action Dispatch Log</h3>
            <div className="space-y-1.5 font-mono text-xs overflow-y-auto max-h-72">
              {controlLogs.map((l, i) => (
                <div key={i} className="text-emerald-300">
                  {l}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeFeature === 'orbs-pets' && (
        <div className="space-y-6">
          {/* 10 Futuristic Orbs */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">10 Futuristic AI Orbs</h2>
                <p className="text-xs text-slate-500">
                  Select an orb design and tune size, animation speed, glow, rotation, and voice reactivity.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 text-xs">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={orb.glowEnabled}
                    onChange={(e) => setOrb((o) => ({ ...o, glowEnabled: e.target.checked }))}
                    className="accent-pink-500"
                  />
                  Glow
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={orb.rotationEnabled}
                    onChange={(e) => setOrb((o) => ({ ...o, rotationEnabled: e.target.checked }))}
                    className="accent-pink-500"
                  />
                  Rotate
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={orb.voiceReactive}
                    onChange={(e) => setOrb((o) => ({ ...o, voiceReactive: e.target.checked }))}
                    className="accent-pink-500"
                  />
                  Voice Reactive
                </label>
              </div>
            </div>

            <div className="aruu-orb-gallery grid grid-cols-2 sm:grid-cols-5 gap-3">
              {ORB_CATALOG.map((item) => {
                const selected = orb.selectedOrbId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setOrb((o) => ({ ...o, selectedOrbId: item.id }))}
                    className={`p-3 rounded-2xl border flex flex-col items-center gap-2 transition-colors ${
                      selected
                        ? 'border-pink-500 bg-pink-500/10'
                        : 'border-slate-200 dark:border-white/10 hover:border-pink-500/40'
                    }`}
                  >
                    <FuturisticOrb orbId={item.id} size={74} />
                    <div className="text-xs font-semibold text-center">{item.name}</div>
                    <div className="text-[11px] text-slate-500">{item.palette}</div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span>Orb Size</span>
                  <span className="font-mono tabular-nums">{orb.size}px</span>
                </div>
                <input
                  type="range"
                  min="64"
                  max="170"
                  value={orb.size}
                  onChange={(e) => setOrb((o) => ({ ...o, size: Number(e.target.value) }))}
                  className="w-full accent-pink-500"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span>Animation Speed</span>
                  <span className="font-mono tabular-nums">{orb.speed.toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  min="0.4"
                  max="2.5"
                  step="0.1"
                  value={orb.speed}
                  onChange={(e) => setOrb((o) => ({ ...o, speed: Number(e.target.value) }))}
                  className="w-full accent-blue-500"
                />
              </div>
            </div>
          </div>

          {/* 10 Floating Pets + Smooth Slider & Free Placement */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">10 Floating Animated Pets</h2>
                <p className="text-xs text-slate-500">
                  Slide through 10 companions below, then drag the floating pet anywhere on your screen to keep it wherever you like.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 text-xs">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={pet.enabled}
                    onChange={(e) => setPet((p) => ({ ...p, enabled: e.target.checked }))}
                    className="accent-pink-500"
                  />
                  Show Pet
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={pet.snowfallEnabled}
                    onChange={(e) => setPet((p) => ({ ...p, snowfallEnabled: e.target.checked }))}
                    className="accent-pink-500"
                  />
                  Screen Animation ({AMBIENT_EFFECT_CATALOG.find((a) => a.id === (pet.ambientEffect || 'snow'))?.label})
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={pet.particlesEnabled}
                    onChange={(e) => setPet((p) => ({ ...p, particlesEnabled: e.target.checked }))}
                    className="accent-pink-500"
                  />
                  Aura Glow
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={pet.floatingBubbleEnabled}
                    onChange={(e) => setPet((p) => ({ ...p, floatingBubbleEnabled: e.target.checked }))}
                    className="accent-pink-500"
                  />
                  Floating AI Bubble
                </label>
              </div>
            </div>

            {/* 6 Smooth Ambient Screen Animation Selector */}
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] p-3">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Ambient Screen Animation Style (Smooth Snow & Effects)
                </span>
                <button
                  type="button"
                  onClick={() => setPet((p) => ({ ...p, snowfallEnabled: !p.snowfallEnabled }))}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                    pet.snowfallEnabled
                      ? 'bg-pink-500 text-white'
                      : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {pet.snowfallEnabled ? 'Effect Active' : 'Enable Effect'}
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {AMBIENT_EFFECT_CATALOG.map((eff) => {
                  const selected = (pet.ambientEffect || 'snow') === eff.id && pet.snowfallEnabled;
                  return (
                    <button
                      key={eff.id}
                      type="button"
                      onClick={() =>
                        setPet((p) => ({ ...p, ambientEffect: eff.id, snowfallEnabled: true }))
                      }
                      className={`p-2 rounded-xl border text-left transition-colors ${
                        selected
                          ? 'border-pink-500 bg-pink-500/15'
                          : 'border-slate-200 dark:border-white/10 hover:border-pink-500/40'
                      }`}
                    >
                      <div className="text-xs font-semibold truncate">{eff.label}</div>
                      <div className="text-[10px] text-slate-500 truncate">{eff.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Companion Stage + Free Screen Placement Controls */}
            {(() => {
              const activePet = PET_CATALOG.find((p) => p.id === pet.selectedPetId) || PET_CATALOG[0];
              return (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-black/25 p-4">
                  <div className="lg:col-span-4 flex flex-col items-center justify-center text-center gap-2 py-2">
                    {petReaction && (
                      <div className="text-xs font-medium px-3 py-1 rounded-xl bg-slate-900 text-white border border-pink-500/40 shadow">
                        {petReaction}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={patPet}
                      onDoubleClick={playWithPet}
                      title="Tap to bounce · Double-tap for Spin Dance"
                      className="relative p-4 rounded-full cursor-pointer hover:scale-105 transition-transform focus-visible:ring-2 focus-visible:ring-pink-500"
                    >
                      <span
                        className="absolute inset-1 rounded-full blur-xl opacity-35 pointer-events-none"
                        style={{
                          background: `radial-gradient(circle, ${activePet.primary}, ${activePet.accent}, transparent 70%)`,
                        }}
                      />
                      <span className="relative block">
                        <PetSvg petId={activePet.id} size={108} mood={petMood} />
                      </span>
                    </button>
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {activePet.name}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {activePet.style} · Screen Spot {Math.round(pet.posX ?? 16)}%, {Math.round(pet.posY ?? 82)}%
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-8 space-y-4">
                    {/* Slide Selector Bar */}
                    <div>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          Slide Between Pets ({pet.selectedPetId} / {PET_CATALOG.length})
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              selectPetAndSlide(
                                pet.selectedPetId <= 1 ? PET_CATALOG.length : pet.selectedPetId - 1
                              )
                            }
                            aria-label="Previous pet"
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 hover:border-pink-500/50"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              selectPetAndSlide(
                                pet.selectedPetId >= PET_CATALOG.length ? 1 : pet.selectedPetId + 1
                              )
                            }
                            aria-label="Next pet"
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 hover:border-pink-500/50"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <input
                        type="range"
                        min="1"
                        max={PET_CATALOG.length}
                        step="1"
                        value={pet.selectedPetId}
                        onChange={(e) => selectPetAndSlide(Number(e.target.value))}
                        aria-label="Slide to choose pet"
                        className="w-full accent-pink-500 cursor-pointer"
                      />
                    </div>

                    {/* Floating Placement Quick Spots */}
                    <div>
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5 flex items-center gap-1.5">
                        <Move className="w-3.5 h-3.5 text-blue-500" />
                        <span>Floating Screen Spot (or drag the pet directly anywhere)</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {[
                          { label: 'Top Left', x: 14, y: 18 },
                          { label: 'Top Right', x: 88, y: 18 },
                          { label: 'Center', x: 50, y: 50 },
                          { label: 'Bottom Left', x: 16, y: 82 },
                          { label: 'Bottom Right', x: 86, y: 80 },
                        ].map((spot) => (
                          <button
                            key={spot.label}
                            type="button"
                            onClick={() =>
                              setPet((p) => ({ ...p, enabled: true, posX: spot.x, posY: spot.y }))
                            }
                            className="px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 hover:border-blue-500/60 transition-colors"
                          >
                            {spot.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={patPet}
                        className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-pink-500/15 text-pink-600 dark:text-pink-300 hover:bg-pink-500/25 inline-flex items-center gap-1.5"
                      >
                        <Heart className="w-3.5 h-3.5" />
                        Happy Bounce
                      </button>
                      <button
                        type="button"
                        onClick={playWithPet}
                        className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-blue-500/15 text-blue-600 dark:text-blue-300 hover:bg-blue-500/25 inline-flex items-center gap-1.5"
                      >
                        <Zap className="w-3.5 h-3.5" />
                        Play Dance
                      </button>
                      <button
                        type="button"
                        onClick={resetPetPosition}
                        className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-white/10 hover:border-pink-500/40 inline-flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reset Spot
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Smooth Horizontal Pet Carousel */}
            <div
              ref={petSliderRef}
              className="flex items-center gap-3 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-2"
            >
              {PET_CATALOG.map((item) => {
                const selected = pet.selectedPetId === item.id;
                return (
                  <button
                    key={item.id}
                    data-pet-slide={item.id}
                    type="button"
                    onClick={() => selectPetAndSlide(item.id)}
                    className={`shrink-0 snap-center w-32 p-3 rounded-2xl border flex flex-col items-center gap-2 transition-colors ${
                      selected
                        ? 'border-pink-500 bg-pink-500/10'
                        : 'border-slate-200 dark:border-white/10 hover:border-pink-500/40'
                    }`}
                  >
                    <PetSvg petId={item.id} size={58} />
                    <div className="text-xs font-semibold text-center truncate w-full">{item.name}</div>
                    <div className="text-[11px] text-slate-500 truncate w-full text-center">{item.style}</div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span>Floating Pet Size</span>
                  <span className="font-mono tabular-nums">{pet.size}px</span>
                </div>
                <input
                  type="range"
                  min="42"
                  max="96"
                  value={pet.size}
                  onChange={(e) => setPet((p) => ({ ...p, size: Number(e.target.value) }))}
                  className="w-full accent-pink-500"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span>Float Speed</span>
                  <span className="font-mono tabular-nums">{pet.speed.toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  min="0.5"
                  max="2.5"
                  step="0.1"
                  value={pet.speed}
                  onChange={(e) => setPet((p) => ({ ...p, speed: Number(e.target.value) }))}
                  className="w-full accent-blue-500"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
