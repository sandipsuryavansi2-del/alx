import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Mic,
  MicOff,
  Pause,
  Play,
  Repeat,
  Share2,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAruu } from '../context/AruuContext';
import { blobToBase64, createWavBlobFromTextCadence, triggerDownload } from '../utils/audioWav';
import { synthesizeSpeech, ttsResultToBlob } from '../utils/ttsAudio';

type VoiceMode = 'friend' | 'teacher' | 'smart';
type VoiceProfileId =
  | 'auto'
  | 'hi-female-soft'
  | 'hi-male-deep'
  | 'en-female-crisp'
  | 'en-male-warm';

const VOICE_PROFILES: Array<{
  id: VoiceProfileId;
  label: string;
  lang: 'hi-IN' | 'en-IN' | 'en-US';
  pitch: number;
  rateOffset: number;
}> = [
  { id: 'auto', label: 'Auto Detect (Hindi + English)', lang: 'en-IN', pitch: 1.0, rateOffset: 0 },
  { id: 'hi-female-soft', label: 'Hindi Female (Priya)', lang: 'hi-IN', pitch: 1.15, rateOffset: 0 },
  { id: 'hi-male-deep', label: 'Hindi Male (Aarav)', lang: 'hi-IN', pitch: 0.85, rateOffset: -0.05 },
  { id: 'en-female-crisp', label: 'English Female (Aria)', lang: 'en-US', pitch: 1.12, rateOffset: 0.04 },
  { id: 'en-male-warm', label: 'English Male (Orion)', lang: 'en-IN', pitch: 0.88, rateOffset: -0.04 },
];

export const VoiceStudioView: React.FC = () => {
  const {
    identity,
    theme,
    audioHistory,
    setAudioHistory,
    setOrbListening,
    setOrbSpeaking,
    setOrbThinking,
  } = useAruu();

  const [mode, setMode] = useState<VoiceMode>('friend');
  const [profileId, setProfileId] = useState<VoiceProfileId>('auto');
  const [systemVoices, setSystemVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedSystemVoice, setSelectedSystemVoice] = useState<string>('');
  const [speed, setSpeed] = useState(1.0);
  const [pitch, setPitch] = useState(1.0);
  const [volume, setVolume] = useState(1.0);
  const [muted, setMuted] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [continuous, setContinuous] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);
  const [studioText, setStudioText] = useState(
    'Namaste! Main aapki futuristic AI voice assistant hoon. Ask me anything in Hindi, Hinglish, or English.'
  );
  const [transcriptLog, setTranscriptLog] = useState<Array<{ role: string; text: string }>>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const loadVoices = () => {
      const all = window.speechSynthesis.getVoices();
      setSystemVoices(all);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  const filteredSystemVoices = useMemo(
    () =>
      systemVoices.filter(
        (v) => v.lang.startsWith('hi') || v.lang.startsWith('en')
      ),
    [systemVoices]
  );

  const speakText = (textToSpeak: string, saveToHistory = false) => {
    if (!('speechSynthesis' in window) || !textToSpeak.trim()) return;
    window.speechSynthesis.cancel();

    const profile = VOICE_PROFILES.find((p) => p.id === profileId) || VOICE_PROFILES[0];
    const hasDevanagari = /[\u0900-\u097F]/.test(textToSpeak);
    const targetLang =
      profileId === 'auto' ? (hasDevanagari ? 'hi-IN' : 'en-IN') : profile.lang;

    const utter = new SpeechSynthesisUtterance(textToSpeak);
    utter.lang = targetLang;
    utter.rate = Math.max(0.5, Math.min(2, speed + profile.rateOffset));
    utter.pitch = Math.max(0.5, Math.min(2, pitch * profile.pitch));
    utter.volume = muted ? 0 : volume;

    if (selectedSystemVoice) {
      const match = systemVoices.find((v) => v.name === selectedSystemVoice);
      if (match) utter.voice = match;
    } else {
      const match = systemVoices.find((v) => v.lang.toLowerCase().startsWith(targetLang.slice(0, 2)));
      if (match) utter.voice = match;
    }

    utter.onstart = () => {
      setSpeaking(true);
      setPaused(false);
      setOrbSpeaking(true);
    };
    utter.onend = () => {
      setSpeaking(false);
      setPaused(false);
      setOrbSpeaking(false);
      if (repeat) {
        speakText(textToSpeak, false);
      } else if (continuous) {
        startListening();
      }
    };
    utter.onerror = () => {
      setSpeaking(false);
      setOrbSpeaking(false);
    };

    window.speechSynthesis.speak(utter);

    if (saveToHistory) {
      synthesizeSpeech(textToSpeak, targetLang, speed, pitch)
        .then((result) => {
          setAudioHistory((prev) => [
            {
              id: `aud-${Date.now()}`,
              title: textToSpeak.slice(0, 40),
              text: textToSpeak,
              lang: targetLang,
              voiceName: selectedSystemVoice || profile.label,
              createdAt: Date.now(),
              wavBase64: result.base64,
            },
            ...prev,
          ]);
        })
        .catch(() => {
          /* TTS export unavailable: don't add a fake tone clip */
        });
    }
  };

  const askVoiceAssistant = async (userSpeech: string) => {
    setTranscriptLog((prev) => [...prev, { role: 'You', text: userSpeech }]);
    setOrbThinking(true);
    try {
      const modeInstructions: Record<VoiceMode, string> = {
        friend: 'Speak warmly like a friendly companion in natural conversational Hinglish or English. Keep replies concise for voice.',
        teacher: 'Explain concepts clearly like an encouraging teacher with simple examples. Keep replies concise for voice.',
        smart: 'Act as a sharp daily productivity and phone control assistant. Give direct, actionable spoken answers.',
      };
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stream: false,
          model: 'gemini-3.5-flash-lite',
          generationConfig: { thinking_level: 'minimal', max_output_tokens: 420 },
          systemInstruction: `You are ${identity.assistantName}. ${modeInstructions[mode]} Reply in the user's language. Keep it short and natural for speaking aloud: max 3 sentences (about 45 words), no markdown, no bullet lists.`,
          messages: [{ role: 'user', content: userSpeech }],
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Voice AI request failed.');
      const reply = String(data.text || '').trim() || 'Sorry, I could not process that.';
      setTranscriptLog((prev) => [...prev, { role: identity.assistantName, text: reply }]);
      speakText(reply, true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Voice AI error');
    } finally {
      setOrbThinking(false);
    }
  };

  const startListening = () => {
    setErrorMsg(null);
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setErrorMsg('Browser speech recognition is unavailable here. Use the text box below to talk with Voice Studio.');
      return;
    }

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
    rec.lang = profileId.startsWith('hi') ? 'hi-IN' : 'en-IN';
    rec.interimResults = false;
    rec.onstart = () => {
      setListening(true);
      setOrbListening(true);
    };
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript || '';
      if (transcript.trim()) {
        askVoiceAssistant(transcript.trim());
      }
    };
    rec.onerror = (e) => {
      setListening(false);
      setOrbListening(false);
      const code = e?.error || '';
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        setErrorMsg('Microphone permission denied. Android settings me mic allow karo.');
      } else if (code === 'busy') {
        setErrorMsg('Mic busy hai — ek second baad dobara bolo.');
      } else if (code === 'network') {
        setErrorMsg('Speech service network issue — internet check karke dobara try karo.');
      }
    };
    rec.onend = () => {
      setListening(false);
      setOrbListening(false);
    };
    recognitionRef.current = rec;
    rec.start();
  };

  const handleDownloadWav = async (text: string, label: string) => {
    const lang = profileId.startsWith('hi') || /[\u0900-\u097F]/.test(text) ? 'hi-IN' : 'en-IN';
    try {
      const result = await synthesizeSpeech(text, lang, speed, pitch);
      triggerDownload(
        ttsResultToBlob(result),
        `${label.replace(/\s+/g, '-').toLowerCase() || 'aruu-voice'}.wav`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'WAV export failed');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Voice Assistant & Multi-Voice Controls */}
      <div className="lg:col-span-7 space-y-4">
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                AI Voice Assistant & Audio Studio
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hindi, English & Hinglish multi-voice engine with real-time speech and WAV export.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/5">
              {(['friend', 'teacher', 'smart'] as VoiceMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize ${
                    mode === m
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {m === 'smart' ? 'Smart Assistant' : `${m} Mode`}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Voice Persona (Hindi + English)
              </label>
              <select
                value={profileId}
                onChange={(e) => setProfileId(e.target.value as VoiceProfileId)}
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              >
                {VOICE_PROFILES.map((v) => (
                  <option key={v.id} value={v.id} className="bg-white dark:bg-slate-900">
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                System TTS Engine Voice
              </label>
              <select
                value={selectedSystemVoice}
                onChange={(e) => setSelectedSystemVoice(e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              >
                <option value="" className="bg-white dark:bg-slate-900">
                  Automatic Best Match ({filteredSystemVoices.length} installed)
                </option>
                {filteredSystemVoices.map((v) => (
                  <option key={v.name} value={v.name} className="bg-white dark:bg-slate-900">
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-500">Speed</span>
                <span className="font-mono tabular-nums">{speed.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min="0.5"
                max="2"
                step="0.05"
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="w-full accent-pink-500"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-500">Pitch</span>
                <span className="font-mono tabular-nums">{pitch.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0.6"
                max="1.6"
                step="0.05"
                value={pitch}
                onChange={(e) => setPitch(Number(e.target.value))}
                className="w-full accent-blue-500"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-500">Volume</span>
                <span className="font-mono tabular-nums">{Math.round(volume * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="w-full accent-purple-500"
              />
            </div>
          </div>

          {/* Studio Text-to-Speech Input */}
          <div className="space-y-2">
            <textarea
              rows={3}
              value={studioText}
              onChange={(e) => setStudioText(e.target.value)}
              placeholder="Enter Hindi, English, or Hinglish text to speak or export..."
              className="w-full p-3 rounded-xl text-sm bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 focus:outline-none focus:border-pink-500"
            />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => (listening ? recognitionRef.current?.stop() : startListening())}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 ${
                  listening ? 'bg-red-600' : ''
                }`}
                style={!listening ? { backgroundColor: theme.primaryColor } : undefined}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                {listening ? 'Stop Mic' : 'Talk by Voice'}
              </button>

              <button
                type="button"
                onClick={() => speakText(studioText, true)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5"
                style={{ backgroundColor: theme.accentColor }}
              >
                <Volume2 className="w-4 h-4" />
                Speak & Save
              </button>

              <button
                type="button"
                onClick={() => askVoiceAssistant(studioText)}
                className="px-3.5 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                Ask {identity.assistantName}
              </button>

              {speaking && (
                <button
                  type="button"
                  onClick={() => {
                    if (paused) {
                      window.speechSynthesis.resume();
                      setPaused(false);
                    } else {
                      window.speechSynthesis.pause();
                      setPaused(true);
                    }
                  }}
                  className="px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 inline-flex items-center gap-1"
                >
                  {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                  {paused ? 'Resume' : 'Pause'}
                </button>
              )}

              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label="Toggle Mute"
                className="p-2 rounded-xl border border-slate-200 dark:border-white/10"
              >
                {muted ? <VolumeX className="w-4 h-4 text-red-500" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => setRepeat((r) => !r)}
                aria-label="Toggle Repeat"
                className={`p-2 rounded-xl border ${
                  repeat ? 'border-pink-500 text-pink-500' : 'border-slate-200 dark:border-white/10'
                }`}
              >
                <Repeat className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => handleDownloadWav(studioText, 'aruu-studio')}
                className="px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 inline-flex items-center gap-1.5 ml-auto"
              >
                <Download className="w-3.5 h-3.5" />
                Export WAV
              </button>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-500 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={continuous}
                onChange={(e) => setContinuous(e.target.checked)}
                className="accent-pink-500"
              />
              Continuous Voice Conversation Mode (auto-listen after reply)
            </label>
          </div>

          {errorMsg && (
            <div className="text-xs text-amber-600 dark:text-amber-300 bg-amber-500/10 px-3 py-2 rounded-xl">
              {errorMsg}
            </div>
          )}

          {transcriptLog.length > 0 && (
            <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2 max-h-48 overflow-y-auto">
              <div className="text-xs font-semibold text-slate-500">Voice Conversation History</div>
              {transcriptLog.map((t, i) => (
                <div key={i} className="text-xs">
                  <span className="font-semibold text-pink-500">{t.role}: </span>
                  <span className="text-slate-700 dark:text-slate-300">{t.text}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right: Saved Audio Studio Library */}
      <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-5 flex flex-col">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Saved Audio Clips ({audioHistory.length})
          </h3>
          {audioHistory.length > 0 && (
            <button
              type="button"
              onClick={() => setAudioHistory([])}
              className="text-xs text-red-500 hover:underline"
            >
              Clear All
            </button>
          )}
        </div>

        {audioHistory.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-center text-xs text-slate-500 py-12">
            Speak or save any text in Audio Studio to build your downloadable audio library.
          </div>
        ) : (
          <div className="space-y-2.5 overflow-y-auto max-h-[420px]">
            {audioHistory.map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-1">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {item.voiceName} · {item.lang}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setAudioHistory((prev) => prev.filter((x) => x.id !== item.id))
                    }
                    aria-label="Delete audio clip"
                    className="text-slate-400 hover:text-red-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {item.wavBase64 && (
                  <audio
                    controls
                    src={`data:audio/wav;base64,${item.wavBase64}`}
                    className="w-full h-8"
                  />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => speakText(item.text, false)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-pink-500/15 text-pink-500"
                  >
                    Replay TTS
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadWav(item.text, item.title)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-white/10 inline-flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" /> WAV
                  </button>
                  <button
                    type="button"
                    onClick={() => navigator.share?.({ title: item.title, text: item.text }).catch(() => {})}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-white/10 inline-flex items-center gap-1"
                  >
                    <Share2 className="w-3 h-3" /> Share
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
