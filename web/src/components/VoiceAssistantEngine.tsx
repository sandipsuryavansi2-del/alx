import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Mic,
  MicOff,
  Send,
  Smartphone,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAruu } from '../context/AruuContext';
import type { AutoDevProject } from '../types/aruu';
import { blobToBase64, createWavBlobFromTextCadence, triggerDownload } from '../utils/audioWav';
import { synthesizeSpeech, ttsResultToBlob } from '../utils/ttsAudio';
import { generateStyledPdf } from '../utils/styledPdf';
import { FuturisticOrb, ORB_CATALOG } from './FuturisticOrb';

type VoiceMode = 'friend' | 'teacher' | 'smart' | 'builder';
type VoicePersona = 'auto' | 'hi-female' | 'hi-male' | 'en-female' | 'en-male';

const EXAMPLE_COMMANDS = [
  'Ek website bna do portfolio ke liye',
  'Ek chota racing game bna do',
  'Ek futuristic neon car ki image bna do',
  'ChatGPT me ja kar cyberpunk city ki image bna do',
  'Open YouTube and turn on flashlight',
  'AI ke fayde par ek PDF bna do',
];

interface VoiceAssistantEngineProps {
  compact?: boolean;
  onNavigateDone?: () => void;
}

export const VoiceAssistantEngine: React.FC<VoiceAssistantEngineProps> = ({
  compact = false,
  onNavigateDone,
}) => {
  const {
    identity,
    theme,
    orb,
    setOrb,
    orbListening,
    orbSpeaking,
    orbThinking,
    setOrbListening,
    setOrbSpeaking,
    setOrbThinking,
    setProjects,
    setActiveProjectId,
    setActiveTab,
    setActiveFeature,
    setAudioHistory,
  } = useAruu();

  const [mode, setMode] = useState<VoiceMode>('smart');
  const [voicePersona, setVoicePersona] = useState<VoicePersona>('auto');
  const [continuousMode, setContinuousMode] = useState(true);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [commandInput, setCommandInput] = useState('');
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusLabel, setStatusLabel] = useState(
    `Tap the Orb or Mic and speak in Hindi, Hinglish, or English`
  );
  const [history, setHistory] = useState<Array<{ role: 'You' | string; text: string }>>([]);
  const [generatedArt, setGeneratedArt] = useState<{
    title: string;
    svgUrl: string;
    svgRaw: string;
  } | null>(null);
  const [externalLaunchUrl, setExternalLaunchUrl] = useState<{
    label: string;
    url: string;
  } | null>(null);
  const [phoneResult, setPhoneResult] = useState<{
    action: string;
    confirmNeeded: boolean;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const continuousRef = useRef(true);
  const manualStopRef = useRef(false);
  const speakingRef = useRef(false);
  const busyRef = useRef(false);
  const listeningRef = useRef(false);
  const speakWatchdogRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const clearSpeakWatchdog = () => {
    if (speakWatchdogRef.current !== null) {
      window.clearTimeout(speakWatchdogRef.current);
      speakWatchdogRef.current = null;
    }
  };

  // Leaving the Voice tab must release the mic, timers and any playing reply.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      manualStopRef.current = true;
      if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
      if (speakWatchdogRef.current !== null) window.clearTimeout(speakWatchdogRef.current);
      try {
        recognitionRef.current?.stop();
      } catch {
        /* ignore */
      }
      try {
        window.speechSynthesis?.cancel();
      } catch {
        /* ignore */
      }
      setOrbListening(false);
      setOrbSpeaking(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scheduleListenRestart = (delay = 600) => {
    if (!continuousRef.current || manualStopRef.current) return;
    if (speakingRef.current || busyRef.current) return;
    if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
    restartTimerRef.current = window.setTimeout(() => {
      restartTimerRef.current = null;
      if (
        continuousRef.current &&
        !manualStopRef.current &&
        !speakingRef.current &&
        !busyRef.current
      ) {
        startMic();
      }
    }, delay);
  };

  const setHandsFree = (enabled: boolean) => {
    continuousRef.current = enabled;
    setContinuousMode(enabled);
    if (enabled) {
      manualStopRef.current = false;
      startMic(true);
    } else {
      manualStopRef.current = true;
      if (restartTimerRef.current !== null) {
        window.clearTimeout(restartTimerRef.current);
        restartTimerRef.current = null;
      }
    }
  };

  const finishSpeaking = (restartDelay = 450) => {
    clearSpeakWatchdog();
    speakingRef.current = false;
    if (mountedRef.current) setOrbSpeaking(false);
    scheduleListenRestart(restartDelay);
  };

  const speakReply = (text: string) => {
    if (!autoSpeak || !('speechSynthesis' in window) || !text.trim()) return;
    // Clear any stuck state from previous utterances before speaking.
    clearSpeakWatchdog();
    try {
      window.speechSynthesis.cancel();
    } catch {
      /* ignore */
    }
    speakingRef.current = true;
    setOrbSpeaking(true);
    const spokenText = text.length > 700 ? `${text.slice(0, 690)}...` : text;
    const utter = new SpeechSynthesisUtterance(spokenText);
    const hasDevanagari = /[\u0900-\u097F]/.test(spokenText);

    if (voicePersona === 'hi-female') {
      utter.lang = 'hi-IN';
      utter.pitch = 1.15;
    } else if (voicePersona === 'hi-male') {
      utter.lang = 'hi-IN';
      utter.pitch = 0.85;
    } else if (voicePersona === 'en-female') {
      utter.lang = 'en-US';
      utter.pitch = 1.14;
    } else if (voicePersona === 'en-male') {
      utter.lang = 'en-IN';
      utter.pitch = 0.86;
    } else {
      utter.lang = hasDevanagari ? 'hi-IN' : 'en-IN';
      utter.pitch = 1.0;
    }

    const armWatchdog = () => {
      clearSpeakWatchdog();
      // Real speech duration estimate + buffer. If Android TTS never fires
      // onend (some engines), recover so the mic loop never stays frozen.
      const budget = Math.min(90000, Math.max(9000, spokenText.length * 230 + 6000));
      speakWatchdogRef.current = window.setTimeout(() => {
        speakWatchdogRef.current = null;
        if (!speakingRef.current) return;
        try {
          window.speechSynthesis.cancel();
        } catch {
          /* ignore */
        }
        finishSpeaking(600);
      }, budget);
    };
    utter.onstart = () => {
      speakingRef.current = true;
      setOrbSpeaking(true);
      armWatchdog();
    };
    utter.onend = () => {
      if (!speakingRef.current) return;
      finishSpeaking(450);
    };
    utter.onerror = () => {
      if (!speakingRef.current) return;
      // Android TTS may report an error even when audio played; keep the loop alive.
      finishSpeaking(900);
    };
    armWatchdog();
    // Some WebView engines need a tiny delay after cancel before speak().
    window.setTimeout(() => {
      if (!speakingRef.current) return;
      try {
        window.speechSynthesis.speak(utter);
      } catch {
        if (speakingRef.current) finishSpeaking(900);
      }
    }, 120);
  };

  const saveVoiceAudioClip = async (text: string) => {
    const lang = voicePersona.startsWith('hi') || /[\u0900-\u097F]/.test(text) ? 'hi-IN' : 'en-IN';
    try {
      const result = await synthesizeSpeech(text, lang, 1, 1);
      setAudioHistory((prev) => [
        {
          id: `aud-${Date.now()}`,
          title: text.slice(0, 42),
          text,
          lang,
          voiceName: `${identity.assistantName} Voice AI`,
          createdAt: Date.now(),
          wavBase64: result.base64,
        },
        ...prev,
      ]);
    } catch {
      /* Real TTS unavailable: don't store fake tone audio. */
    }
  };

  const handleDownloadPng = () => {
    if (!generatedArt) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 800;
      canvas.height = 600;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, 800, 600);
      canvas.toBlob((blob) => {
        if (blob) {
          triggerDownload(
            blob,
            `${generatedArt.title.replace(/\s+/g, '-').toLowerCase()}.png`
          );
        }
      }, 'image/png');
    };
    img.src = generatedArt.svgUrl;
  };

  const executeVoiceCommand = async (rawCommand: string) => {
    const cmd = rawCommand.trim();
    if (!cmd || busy) return;

    busyRef.current = true;
    setBusy(true);
    setErrorMsg(null);
    setGeneratedArt(null);
    setExternalLaunchUrl(null);
    setPhoneResult(null);
    setOrbThinking(true);
    setHistory((h) => [...h, { role: 'You', text: cmd }]);
    setStatusLabel(`Processing "${cmd}"...`);

    const intentAbort = new AbortController();
    const intentTimer = window.setTimeout(() => intentAbort.abort(), 25000);
    try {
      const intentResp = await fetch('/api/ai/voice-intent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: intentAbort.signal,
        body: JSON.stringify({
          command: `[Mode: ${mode}] ${cmd}`,
          assistantName: identity.assistantName,
          model: 'gemini-3.5-flash-lite',
          generationConfig: { thinking_level: 'minimal', max_output_tokens: 640 },
        }),
      });
      const intent = await intentResp.json();
      if (!intentResp.ok) throw new Error(intent.error || 'Could not process command');

      const spoken = String(intent.spokenReply || 'Done!').trim();
      const chatAnswer = intent.action === 'chat_answer';
      const displayReply =
        chatAnswer && intent.answerText ? String(intent.answerText).trim() : spoken;
      setHistory((h) => [...h, { role: identity.assistantName, text: displayReply }]);
      speakReply(displayReply);
      // Save a real WAV clip only when live speech is muted (avoids TTS engine contention).
      if (!autoSpeak) void saveVoiceAudioClip(displayReply);

      if (intent.action === 'create_website' || intent.action === 'create_game') {
        setStatusLabel(
          intent.action === 'create_game'
            ? 'Building playable game in Auto Developer...'
            : 'Building live website in Auto Developer...'
        );
        const projResp = await fetch('/api/ai/generate-project', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: intent.projectPrompt || cmd,
            targetStack: 'web',
          }),
        });
        const projData = await projResp.json();
        if (!projResp.ok) throw new Error(projData.error || 'Project generation failed');

        const newProj: AutoDevProject = {
          id: `proj-${Date.now()}`,
          title: projData.title || 'Voice Generated Project',
          description: projData.description || cmd,
          framework: projData.framework || 'HTML / CSS / JS',
          entryFile: projData.entryFile || 'index.html',
          files: projData.files || [],
          updatedAt: Date.now(),
        };
        setProjects((prev) => [newProj, ...prev]);
        setActiveProjectId(newProj.id);
        setActiveFeature('autodev');
        setActiveTab('features');
        onNavigateDone?.();
      } else if (intent.action === 'generate_image') {
        setStatusLabel('Generating artwork...');
        const artResp = await fetch('/api/ai/generate-art', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: intent.imagePrompt || cmd }),
        });
        const artData = await artResp.json();
        if (!artResp.ok) throw new Error(artData.error || 'Art generation failed');
        const blob = new Blob([artData.svgCode], { type: 'image/svg+xml' });
        setGeneratedArt({
          title: artData.title || 'AI Artwork',
          svgUrl: URL.createObjectURL(blob),
          svgRaw: artData.svgCode,
        });
        setStatusLabel('Image created — download PNG or SVG below.');
      } else if (intent.action === 'open_chatgpt_image') {
        const promptQuery = encodeURIComponent(intent.imagePrompt || cmd);
        setExternalLaunchUrl({
          label: 'Open ChatGPT with your image prompt',
          url: `https://chatgpt.com/?q=${promptQuery}`,
        });
        try {
          const native = (
            window as unknown as { AruuNative?: { phoneAction?: (c: string) => string } }
          ).AruuNative;
          native?.phoneAction?.(`ChatGPT image banao ${intent.imagePrompt || cmd}`);
        } catch {
          /* ChatGPT app unavailable; the link below still works */
        }
        setStatusLabel('ChatGPT launch ready + instant preview created below.');
        const artResp = await fetch('/api/ai/generate-art', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: intent.imagePrompt || cmd }),
        });
        if (artResp.ok) {
          const artData = await artResp.json();
          const blob = new Blob([artData.svgCode], { type: 'image/svg+xml' });
          setGeneratedArt({
            title: artData.title || 'Instant Preview',
            svgUrl: URL.createObjectURL(blob),
            svgRaw: artData.svgCode,
          });
        }
      } else if (intent.action === 'create_pdf') {
        setStatusLabel('Formatting styled PDF...');
        const chatResp = await fetch('/api/ai/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            stream: false,
            model: 'gemini-3.5-flash-lite',
            generationConfig: { thinking_level: 'minimal', max_output_tokens: 1600 },
            messages: [
              {
                role: 'user',
                content: `Write clean structured notes with headings and bullet points on: ${
                  intent.pdfTopic || cmd
                }`,
              },
            ],
          }),
        });
        const chatData = await chatResp.json();
        await generateStyledPdf({
          title: `${identity.appDisplayName} - ${intent.pdfTopic || 'Voice PDF'}`,
          subtitle: `Created by ${identity.assistantName} Voice Assistant`,
          content: chatData.text || displayReply,
          primaryHex: theme.primaryColor,
          accentHex: theme.accentColor,
          filename: `voice-pdf-${Date.now()}.pdf`,
        });
        setStatusLabel('Styled PDF generated and downloaded.');
      } else if (intent.action === 'phone_control') {
        const actionDesc = intent.phoneAction || cmd;
        setPhoneResult({
          action: actionDesc,
          confirmNeeded: Boolean(intent.requiresConfirmation),
        });
        const native = (
          window as unknown as {
            AruuNative?: {
              phoneAction?: (c: string) => string;
              copyToClipboard?: (t: string) => void;
              shareText?: (t: string) => void;
            };
          }
        ).AruuNative;

        // "Notes me shayari likho" → generate it, copy it and open the share sheet.
        if (/shayari|shayri|poem|kavita/i.test(cmd) && /note|likh/i.test(cmd)) {
          setStatusLabel('Shayari likh raha hoon...');
          const chatResp = await fetch('/api/ai/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              stream: false,
              model: 'gemini-3.5-flash-lite',
              generationConfig: { thinking_level: 'minimal', max_output_tokens: 320 },
              messages: [
                {
                  role: 'user',
                  content: `Ek sundar, dil chhu leni wali Hindi shayari likho (4-6 lines, sirf shayari, koi extra explanation nahi) is topic par: ${cmd}`,
                },
              ],
            }),
          });
          const chatData = await chatResp.json();
          const shayari = String(chatData.text || '').trim();
          if (shayari) {
            native?.copyToClipboard?.(shayari);
            native?.shareText?.(shayari);
            setStatusLabel(
              'Shayari clipboard me copy ho gayi + share sheet khul gaya (Notes choose karo).'
            );
          } else {
            setStatusLabel('Shayari generate nahi ho payi.');
          }
        } else {
          let nativeResult = '';
          try {
            nativeResult = native?.phoneAction?.(actionDesc) || '';
          } catch {
            nativeResult = '';
          }
          setStatusLabel(nativeResult || `Mobile control ready: ${actionDesc}`);
        }
      } else {
        setStatusLabel('Voice reply complete.');
      }
      setCommandInput('');
    } catch (err) {
      const isTimeout = err instanceof DOMException && err.name === 'AbortError';
      setErrorMsg(
        isTimeout
          ? 'Voice request timed out. Check internet / Gemini API key and try again.'
          : err instanceof Error
            ? err.message
            : 'Voice command failed'
      );
      setStatusLabel('Try speaking or typing again.');
    } finally {
      window.clearTimeout(intentTimer);
      setBusy(false);
      busyRef.current = false;
      setOrbThinking(false);
      scheduleListenRestart(700);
    }
  };

  const startMic = (fromUser = false) => {
    if (fromUser) manualStopRef.current = false;
    if (listeningRef.current || busyRef.current || speakingRef.current) return;
    const SpeechRec =
      (window as unknown as {
        SpeechRecognition?: new () => unknown;
        webkitSpeechRecognition?: new () => unknown;
      }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown })
        .webkitSpeechRecognition;

    if (!SpeechRec) {
      setErrorMsg(
        'Microphone recognition is unavailable in this browser. Type your voice command below.'
      );
      return;
    }

    setErrorMsg(null);
    const rec = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onstart: () => void;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: (e?: { error?: string }) => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    };
    rec.lang = voicePersona.startsWith('hi') ? 'hi-IN' : 'en-IN';
    rec.interimResults = false;
    rec.onstart = () => {
      listeningRef.current = true;
      setListening(true);
      setOrbListening(true);
      setStatusLabel(
        continuousRef.current
          ? 'Listening (hands-free)... bolo, main sun raha hoon'
          : 'Listening... Speak in Hindi, Hinglish, or English'
      );
    };
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript || '';
      if (!transcript.trim()) return;
      if (/^(stop|band karo|ruko|bye|exit|chup ho jao)$/i.test(transcript.trim())) {
        setHandsFree(false);
        setStatusLabel('Hands-free stopped.');
        return;
      }
      setCommandInput(transcript.trim());
      executeVoiceCommand(transcript.trim());
    };
    rec.onerror = (e) => {
      listeningRef.current = false;
      setListening(false);
      setOrbListening(false);
      const code = e?.error || '';
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        manualStopRef.current = true;
        setErrorMsg('Microphone permission denied. Android settings me mic allow karo.');
        return;
      }
      if (code === 'busy') {
        // Recognizer was still busy releasing the mic — retry shortly.
        scheduleListenRestart(900);
        return;
      }
      if (code === 'no-speech' || code === 'aborted') {
        scheduleListenRestart(350);
        return;
      }
      if (code === 'network') {
        setStatusLabel('Speech service se connect nahi ho paya — dobara try karo.');
        scheduleListenRestart(1400);
        return;
      }
      scheduleListenRestart(1100);
    };
    rec.onend = () => {
      listeningRef.current = false;
      setListening(false);
      setOrbListening(false);
      scheduleListenRestart(500);
    };
    recognitionRef.current = rec;
    rec.start();
  };

  const toggleMic = () => {
    if (listening || restartTimerRef.current !== null) {
      manualStopRef.current = true;
      if (restartTimerRef.current !== null) {
        window.clearTimeout(restartTimerRef.current);
        restartTimerRef.current = null;
      }
      recognitionRef.current?.stop();
      listeningRef.current = false;
      setListening(false);
      setOrbListening(false);
    } else {
      startMic(true);
    }
  };

  return (
    <div className={`flex flex-col min-w-0 max-w-full ${compact ? 'gap-4' : 'gap-5 max-w-4xl mx-auto w-full'}`}>
      {/* Modes & Voice Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10">
          {(
            [
              { id: 'smart', label: 'Smart' },
              { id: 'friend', label: 'Friend' },
              { id: 'teacher', label: 'Teacher' },
              { id: 'builder', label: 'Auto Builder' },
            ] as Array<{ id: VoiceMode; label: string }>
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                mode === m.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Voice Persona"
            value={voicePersona}
            onChange={(e) => setVoicePersona(e.target.value as VoicePersona)}
            className="max-w-full px-2.5 py-1.5 rounded-xl text-xs bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
          >
            <option value="auto" className="bg-white dark:bg-slate-900">Auto (Hindi + English)</option>
            <option value="hi-female" className="bg-white dark:bg-slate-900">Hindi Female</option>
            <option value="hi-male" className="bg-white dark:bg-slate-900">Hindi Male</option>
            <option value="en-female" className="bg-white dark:bg-slate-900">English Female</option>
            <option value="en-male" className="bg-white dark:bg-slate-900">English Male</option>
          </select>

          <button
            type="button"
            onClick={() => setAutoSpeak((v) => !v)}
            aria-label="Toggle auto speak"
            className={`px-2.5 py-1.5 rounded-xl text-xs font-medium border inline-flex items-center gap-1 ${
              autoSpeak
                ? 'border-pink-500/50 text-pink-500 bg-pink-500/10'
                : 'border-slate-200 dark:border-white/10 text-slate-500'
            }`}
          >
            {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>Voice</span>
          </button>

          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs border border-slate-200 dark:border-white/10 cursor-pointer">
            <input
              type="checkbox"
              checked={continuousMode}
              onChange={(e) => setHandsFree(e.target.checked)}
              className="accent-pink-500"
            />
            Hands-Free
          </label>
        </div>
      </div>

      {/* Central Special Voice Orb Stage */}
      <div className="relative rounded-3xl border border-slate-200 dark:border-white/10 bg-gradient-to-b from-pink-500/5 via-transparent to-blue-500/5 p-6 flex flex-col items-center text-center">
        <div className="relative flex items-center justify-center">
          {(orbListening || orbSpeaking || orbThinking) && (
            <span
              className="absolute -inset-5 rounded-full border-2 border-pink-500/40 animate-ping pointer-events-none"
              aria-hidden="true"
            />
          )}
          <FuturisticOrb size={compact ? 128 : 156} interactive onClick={toggleMic} />
        </div>

        <p className="mt-4 text-xs md:text-sm font-semibold text-pink-600 dark:text-pink-300">
          {statusLabel}
        </p>

        {/* Quick 10-Orb Selector Strip */}
        <div className="mt-4 flex items-center gap-1.5 overflow-x-auto max-w-full pb-1">
          {ORB_CATALOG.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setOrb((o) => ({ ...o, selectedOrbId: item.id }))}
              title={`${item.name} (${item.animStyle})`}
              className={`shrink-0 p-1.5 rounded-xl border transition-all ${
                orb.selectedOrbId === item.id
                  ? 'border-pink-500 bg-pink-500/15 scale-105'
                  : 'border-transparent opacity-70 hover:opacity-100'
              }`}
            >
              <FuturisticOrb orbId={item.id} size={28} />
            </button>
          ))}
        </div>
      </div>

      {/* Command Input Bar */}
      <div className="flex gap-2 min-w-0 max-w-full">
        <button
          type="button"
          onClick={toggleMic}
          className={`min-h-[46px] px-4 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0 ${
            listening ? 'bg-red-600' : ''
          }`}
          style={!listening ? { backgroundColor: theme.primaryColor } : undefined}
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          {listening ? 'Stop' : 'Speak'}
        </button>

        <input
          type="text"
          value={commandInput}
          onChange={(e) => setCommandInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && executeVoiceCommand(commandInput)}
          placeholder='Bol kar ya likh kar bolo: "Website bna do", "Chota game bna do", "Image bna do"...'
          className="flex-1 min-w-0 w-0 min-h-[46px] px-3 sm:px-4 rounded-xl text-sm bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 focus:outline-none focus:border-pink-500"
        />

        <button
          type="button"
          disabled={busy || !commandInput.trim()}
          onClick={() => executeVoiceCommand(commandInput)}
          className="min-h-[46px] px-3 sm:px-4 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-40 shrink-0"
          style={{ backgroundColor: theme.accentColor }}
        >
          <Send className="w-4 h-4" />
          {busy ? 'Working...' : 'Run'}
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-500/10 text-red-500 text-xs">{errorMsg}</div>
      )}

      {/* Action Outputs */}
      {generatedArt && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 p-4 space-y-3 bg-white/80 dark:bg-black/30">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span>{generatedArt.title}</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleDownloadPng}
                className="px-3 py-1 rounded-lg bg-pink-600 text-white inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> PNG
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerDownload(
                    new Blob([generatedArt.svgRaw], { type: 'image/svg+xml' }),
                    `${generatedArt.title.replace(/\s+/g, '-').toLowerCase()}.svg`
                  )
                }
                className="px-3 py-1 rounded-lg border border-slate-300 dark:border-white/15 inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> SVG
              </button>
            </div>
          </div>
          <img
            src={generatedArt.svgUrl}
            alt={generatedArt.title}
            className="w-full max-h-64 object-contain rounded-xl bg-slate-950"
          />
        </div>
      )}

      {externalLaunchUrl && (
        <div className="p-4 rounded-2xl border border-blue-500/40 bg-blue-500/10 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span>{externalLaunchUrl.label}</span>
          <a
            href={externalLaunchUrl.url}
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2 rounded-xl bg-blue-600 text-white font-semibold inline-flex items-center gap-1.5"
          >
            Open ChatGPT <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      {phoneResult && (
        <div className="p-4 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 font-semibold text-emerald-500">
            <Smartphone className="w-4 h-4" />
            <span>Mobile Action: {phoneResult.action}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setActiveFeature('control');
              setActiveTab('features');
              onNavigateDone?.();
            }}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-medium inline-flex items-center gap-1"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {phoneResult.confirmNeeded ? 'Confirm Action' : 'Open Phone Control'}
          </button>
        </div>
      )}

      {/* Voice History Transcript */}
      {history.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-white/[0.02] p-4 space-y-2 max-h-52 overflow-y-auto">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
            <Sparkles className="w-3.5 h-3.5 text-pink-500" />
            <span>Voice Conversation Log</span>
          </div>
          {history.map((item, i) => (
            <div key={i} className="text-xs flex items-start justify-between gap-2">
              <div>
                <span className="font-semibold text-pink-500">{item.role}: </span>
                <span className="text-slate-700 dark:text-slate-200">{item.text}</span>
              </div>
              {item.role !== 'You' && (
                <button
                  type="button"
                  onClick={() => {
                    void (async () => {
                      try {
                        const lang = /[\u0900-\u097F]/.test(item.text) ? 'hi-IN' : 'en-IN';
                        const result = await synthesizeSpeech(item.text, lang, 1, 1);
                        triggerDownload(ttsResultToBlob(result), `voice-reply-${i}.wav`);
                      } catch {
                        /* TTS unavailable */
                      }
                    })();
                  }}
                  aria-label="Download audio reply"
                  className="shrink-0 text-blue-500 hover:underline inline-flex items-center gap-1"
                >
                  <Download className="w-3 h-3" /> WAV
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* One-Tap Voice Examples */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-medium text-slate-500">Quick Voice Commands:</div>
        <div className="flex flex-wrap gap-1.5">
          {EXAMPLE_COMMANDS.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => {
                setCommandInput(ex);
                executeVoiceCommand(ex);
              }}
              className="px-3 py-1.5 rounded-xl text-[11px] border border-slate-200 dark:border-white/10 hover:border-pink-500/50 text-slate-700 dark:text-slate-300 text-left"
            >
              {ex}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
