import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  BookOpen,
  Camera,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileDown,
  FileText,
  Globe,
  Heart,
  History as HistoryIcon,
  ImagePlus,
  Mic,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { useAruu } from '../context/AruuContext';
import type { ChatAttachment, ChatMessage, ChatSession, ChatSource } from '../types/aruu';
import { decryptApiKey } from '../utils/crypto';
import { getEnabledSkillsText, getFastQuizSkillPrompt } from '../utils/skillsStore';
import { blobToBase64, createWavBlobFromTextCadence, triggerDownload } from '../utils/audioWav';
import { detectSpeechLang, synthesizeSpeech, ttsResultToBlob } from '../utils/ttsAudio';
import { generateStyledPdf } from '../utils/styledPdf';
import { FuturisticOrb, ORB_CATALOG } from './FuturisticOrb';
import { AMBIENT_EFFECT_CATALOG, PET_CATALOG, PetSvg } from './FloatingPetOverlay';
import { SafeMarkdown } from './SafeMarkdown';
import { Model3DPreview } from './Model3DPreview';
import { MindMapPreview } from './MindMapPreview';
import { buildBundledSrcDoc } from './AutoDeveloperView';
import { looksLikeMindMap, MIND_MAP_INSTRUCTION, parseMindMap, type MindMapSpec } from '../utils/mindMap';
import {
  countQuizQuestionsInPartial,
  estimateQuizQuestionCount,
  extractQuizCountField,
  looksLikeQuizRequest,
  parseQuiz,
  QUIZ_GENERATOR_INSTRUCTION,
  QUIZ_JSON_SCHEMA,
  type Quiz,
} from '../utils/quiz';
import { QuizGenerator } from './QuizGenerator';
import type { AutoDevProject, ProjectFile } from '../types/aruu';
import { looksLikeModelRequest, MODEL_SPEC_INSTRUCTION, parseModelSpec, type ModelSpec } from '../utils/model3d';
import { VoiceOrbModal } from './VoiceOrbModal';

type QuizProgressPhase = 'connecting' | 'generating' | 'finalizing' | 'repair' | 'fallback';

interface QuizProgressState {
  msgId: string;
  startedAt: number;
  total: number;
  ready: number;
  phase: QuizProgressPhase;
}

interface QuizProgressUpdate {
  total?: number;
  ready?: number;
  phase?: QuizProgressPhase;
}

const QuizGenerationProgress: React.FC<{
  progress: QuizProgressState;
  assistantName: string;
}> = ({ progress, assistantName }) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 300);
    return () => window.clearInterval(timer);
  }, []);
  const elapsed = Math.max(0, Math.floor((now - progress.startedAt) / 1000));
  const total = Math.max(1, progress.total);
  const ready = Math.max(0, Math.min(progress.ready, total));
  const remaining = Math.max(0, total - ready);
  const pct =
    progress.phase === 'connecting'
      ? 8
      : progress.phase === 'repair'
        ? 70
        : Math.max(8, Math.min(96, Math.round((ready / total) * 100)));
  const label =
    progress.phase === 'connecting'
      ? 'Fast Quiz engine connect ho raha hai...'
      : progress.phase === 'repair'
        ? 'Format sudhar raha hoon — answer key verify ho rahi hai...'
        : progress.phase === 'finalizing'
          ? 'Quiz taiyaar ho raha hai...'
          : ready === 0
            ? 'Question paper ban raha hai...'
            : `Questions ready ho rahe hain... ${remaining > 0 ? `${remaining} baki hain` : 'bas final check'}`;
  return (
    <div className="w-full space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 text-fuchsia-600 dark:text-fuchsia-300">
          <Zap className="w-4 h-4" />
          <span>Fast Quiz</span>
          <span className="font-normal text-slate-500 dark:text-slate-400">· {elapsed}s</span>
        </div>
        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
          {progress.phase === 'repair' ? 'Repairing...' : `${ready}/${total} ready`}
        </span>
      </div>
      <div className="h-2 rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden">
        <div
          className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 via-pink-500 to-cyan-500 transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span>{label}</span>
        <span className="shrink-0 font-medium">
          {progress.phase === 'repair'
            ? 'Almost done'
            : remaining > 0
              ? `${remaining} baki`
              : 'Finishing...'}
        </span>
      </div>
      <div className="text-[10px] text-slate-400">
        {assistantName} · Flash Lite fast mode · live progress
      </div>
    </div>
  );
};

const STARTER_PROMPTS = [
  'Explain quantum computing in simple Hinglish',
  'Create a study plan for Android Kotlin & Jetpack Compose',
  'Summarize latest breakthroughs in fusion energy',
  'Write a motivational morning script in Hindi and English',
];

export const AssistantView: React.FC = () => {
  const {
    identity,
    theme,
    providers,
    setProviders,
    activeProviderId,
    setActiveProviderId,
    studyMode: quizStudyMode,
    sessions,
    setSessions,
    activeSessionId,
    setActiveSessionId,
    orb,
    setOrb,
    pet,
    setPet,
    patPet,
    playWithPet,
    resetPetPosition,
    petReaction,
    setAudioHistory,
    setOrbThinking,
    setOrbSpeaking,
    setActiveTab,
    setActiveFeature,
    projects,
    activeProjectId,
    setActiveProjectId,
    setProjects,
  } = useAruu();

  const [input, setInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [useWebSearch, setUseWebSearch] = useState(false);
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [messageModels, setMessageModels] = useState<Record<string, ModelSpec>>({});
  const [messageMindMaps, setMessageMindMaps] = useState<Record<string, MindMapSpec>>({});
  const [quizProgress, setQuizProgress] = useState<QuizProgressState | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [messageProjects, setMessageProjects] = useState<Record<string, AutoDevProject>>({});
  const [superSearch, setSuperSearch] = useState(false);
  const [skillsPanelOpen, setSkillsPanelOpen] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pdfNoticeId, setPdfNoticeId] = useState<string | null>(null);
  const [audioNoticeId, setAudioNoticeId] = useState<string | null>(null);
  // History drawer band rahe by default (app launch par chat block na ho).
  const [historyOpen, setHistoryOpen] = useState(false);
  const [studioDockOpen, setStudioDockOpen] = useState(false);
  const [geminiSpecialOpen, setGeminiSpecialOpen] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [voiceOrbOpen, setVoiceOrbOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const autoFollowRef = useRef(true);
  const programmaticScrollRef = useRef(false);
  const [showScrollDown, setShowScrollDown] = useState(false);

  const geminiProvider = useMemo(
    () => providers.find((p) => p.kind === 'gemini'),
    [providers]
  );

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || sessions[0],
    [sessions, activeSessionId]
  );

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = [...sessions].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });
    // Hide stale empty chats from the list (keep only one empty active chat).
    const meaningful = list.filter((s) => s.messages.length > 0 || s.id === activeSessionId);
    const visible = meaningful.length > 0 ? meaningful : list.slice(0, 1);
    if (!q) return visible;
    return visible.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [sessions, searchQuery, activeSessionId]);

  const enabledProviders = useMemo(
    () => [...providers].filter((p) => p.enabled).sort((a, b) => a.priority - b.priority),
    [providers]
  );

  const activeProvider =
    enabledProviders.find((p) => p.id === activeProviderId) || enabledProviders[0];

  // ---- Auto-scroll / scroll-to-bottom while answers stream in ----
  const lastMessage = activeSession?.messages[activeSession.messages.length - 1];
  const lastMessageLength = lastMessage?.content.length ?? 0;
  const messageCount = activeSession?.messages.length ?? 0;

  useLayoutEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  useLayoutEffect(() => {
    // Switching chat: jump straight to the latest message and follow new output again.
    autoFollowRef.current = true;
    setShowScrollDown(false);
    const el = messagesContainerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [activeSessionId]);

  useLayoutEffect(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    if (autoFollowRef.current) {
      el.scrollTop = el.scrollHeight;
      setShowScrollDown(false);
    } else {
      const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
      if (distance > 140) setShowScrollDown(true);
    }
  }, [activeSessionId, messageCount, lastMessageLength]);

  const scrollToBottom = (smooth = true) => {
    const el = messagesContainerRef.current;
    if (!el) return;
    autoFollowRef.current = true;
    setShowScrollDown(false);
    if (smooth && typeof el.scrollTo === 'function') {
      programmaticScrollRef.current = true;
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      window.setTimeout(() => {
        programmaticScrollRef.current = false;
      }, 650);
    } else {
      el.scrollTop = el.scrollHeight;
    }
  };

  const handleMessagesScroll = () => {
    const el = messagesContainerRef.current;
    if (!el) return;
    if (programmaticScrollRef.current) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    autoFollowRef.current = distance < 90;
    setShowScrollDown(distance > 140);
  };

  const handleNewChat = () => {
    // Reuse an existing empty chat instead of stacking "New Conversation" rows.
    const existingEmpty = sessions.find((s) => s.messages.length === 0);
    if (existingEmpty) {
      setActiveSessionId(existingEmpty.id);
      setHistoryOpen(false);
      setErrorMsg(null);
      return;
    }
    const id = `chat-${Date.now()}`;
    const newSession: ChatSession = {
      id,
      title: 'New Conversation',
      pinned: false,
      updatedAt: Date.now(),
      messages: [],
    };
    setSessions((prev) => [newSession, ...prev]);
    setActiveSessionId(id);
    setHistoryOpen(false);
    setErrorMsg(null);
  };

  const handleDeleteChat = (id: string) => {
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== id);
      if (remaining.length === 0) {
        const fresh: ChatSession = {
          id: `chat-${Date.now()}`,
          title: 'New Conversation',
          pinned: false,
          updatedAt: Date.now(),
          messages: [],
        };
        setActiveSessionId(fresh.id);
        return [fresh];
      }
      if (activeSessionId === id) {
        setActiveSessionId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleTogglePin = (id: string) => {
    setSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, pinned: !s.pinned } : s))
    );
  };

  const handleExportChat = () => {
    if (!activeSession) return;
    const md = activeSession.messages
      .map((m) => `### ${m.role === 'user' ? 'You' : identity.assistantName}\n${m.content}\n`)
      .join('\n---\n\n');
    const blob = new Blob([`# ${activeSession.title}\n\n${md}`], {
      type: 'text/markdown;charset=utf-8',
    });
    triggerDownload(blob, `${activeSession.title.replace(/\s+/g, '-').toLowerCase()}.md`);
  };

  const handleExportChatPdf = async () => {
    if (!activeSession || activeSession.messages.length === 0) return;
    const compiled = activeSession.messages
      .map(
        (m) =>
          `## ${m.role === 'user' ? 'User' : identity.assistantName}\n${m.content}`
      )
      .join('\n\n');
    await generateStyledPdf({
      title: `${identity.appDisplayName} - ${activeSession.title}`,
      subtitle: `Assistant: ${identity.assistantName}  |  Exported ${new Date().toLocaleDateString()}`,
      content: compiled,
      primaryHex: theme.primaryColor,
      accentHex: theme.accentColor,
      filename: `${activeSession.title.replace(/\s+/g, '-').toLowerCase()}-chat.pdf`,
    });
  };

  const handleExportMessagePdf = async (msg: ChatMessage) => {
    await generateStyledPdf({
      title: `${identity.appDisplayName} - AI Response`,
      subtitle: `By ${identity.assistantName}  |  ${new Date(msg.createdAt).toLocaleString()}`,
      content: msg.content,
      primaryHex: theme.primaryColor,
      accentHex: theme.accentColor,
      filename: `${identity.assistantName.toLowerCase()}-answer-${msg.id.slice(-5)}.pdf`,
    });
    setPdfNoticeId(msg.id);
    setTimeout(() => setPdfNoticeId(null), 1800);
  };

  const handleDownloadMessageAudio = async (msg: ChatMessage) => {
    const cleanText = msg.content.replace(/[#`*]/g, '').trim();
    if (!cleanText) return;
    const lang = detectSpeechLang(cleanText);
    try {
      const result = await synthesizeSpeech(cleanText, lang, 1, 1);
      triggerDownload(
        ttsResultToBlob(result),
        `${identity.assistantName.toLowerCase()}-audio-${msg.id.slice(-5)}.wav`
      );
      setAudioHistory((prev) => [
        {
          id: `aud-${Date.now()}`,
          title: cleanText.slice(0, 42),
          text: cleanText,
          lang,
          voiceName: `${identity.assistantName} TTS Voice`,
          createdAt: Date.now(),
          wavBase64: result.base64,
        },
        ...prev,
      ]);
      setAudioNoticeId(msg.id);
      setTimeout(() => setAudioNoticeId(null), 1800);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Audio export failed.');
    }
  };

  const appendUploadedFiles = (files: File[]) => {
    for (const file of files) {
      const isImg = file.type.startsWith('image/');
      const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      if (!isImg && !isPdf) continue;

      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        const base64 = dataUrl.split(',')[1] || '';
        setAttachments((prev) => [
          ...prev,
          {
            name: file.name || (isImg ? 'photo.png' : 'document.pdf'),
            mimeType: file.type || (isImg ? 'image/png' : 'application/pdf'),
            kind: isImg ? 'image' : 'document',
            data: base64,
            previewUrl: isImg ? dataUrl : undefined,
          },
        ]);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) appendUploadedFiles(files);
    e.target.value = '';
  };

  const handlePasteFiles = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const pastedFiles: File[] = [];
    for (const item of items) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) pastedFiles.push(f);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      appendUploadedFiles(pastedFiles);
    }
  };

  const handleDropFiles = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFiles(false);
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length > 0) appendUploadedFiles(files);
  };

  const stopSpeaking = () => {
    try {
      window.speechSynthesis.cancel();
    } catch {
      /* ignore */
    }
    setSpeakingMsgId(null);
    setOrbSpeaking(false);
  };

  const tryGenerate3DModel = async (text: string): Promise<ModelSpec | null> => {
    try {
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stream: false,
          systemInstruction: MODEL_SPEC_INSTRUCTION,
          messages: [{ role: 'user', content: text }],
        }),
      });
      const data = await resp.json();
      if (!resp.ok) return null;
      return parseModelSpec(String(data.text || ''));
    } catch {
      return null;
    }
  };

  const allSkillsText = () => {
    const chat = getEnabledSkillsText('chat', 10000);
    const code = getEnabledSkillsText('code', 6000);
    return [chat, code].filter(Boolean).join('\n\n');
  };

  const tryGenerateWebsite = async (text: string): Promise<AutoDevProject | null> => {
    try {
      const resp = await fetch('/api/ai/generate-project', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: text,
          targetStack: 'web',
          existingFiles: [],
          stream: false,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) return null;
      const files: ProjectFile[] = Array.isArray(data.files)
        ? data.files
            .filter((f: unknown): f is ProjectFile => Boolean(f) && typeof f === 'object')
            .map((f: ProjectFile) => ({
              path: String(f.path || 'index.html'),
              language: String(f.language || 'html'),
              content: String(f.content || ''),
            }))
        : [];
      if (files.length === 0) return null;
      return {
        id: `proj-chat-${Date.now()}`,
        title: data.title || 'Chat Website',
        description: data.description || text,
        framework: 'HTML / CSS / JS',
        entryFile: data.entryFile || files[0].path,
        files,
        updatedAt: Date.now(),
      };
    } catch {
      return null;
    }
  };

  const tryGenerateMindMap = async (text: string): Promise<MindMapSpec | null> => {
    try {
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stream: false,
          systemInstruction: MIND_MAP_INSTRUCTION,
          messages: [{ role: 'user', content: text }],
        }),
      });
      const data = await resp.json();
      if (!resp.ok) return null;
      return parseMindMap(String(data.text || ''));
    } catch {
      return null;
    }
  };

  const tryGenerateQuiz = async (
    text: string,
    quizAttachments: ChatAttachment[] = [],
    signal?: AbortSignal,
    history: Array<{ role: 'user' | 'assistant'; content: string }> = [],
    onProgress?: (patch: QuizProgressUpdate) => void
  ): Promise<Quiz | null> => {
    const skillPrompt = getFastQuizSkillPrompt();
    const systemInstruction = `${QUIZ_GENERATOR_INSTRUCTION}${skillPrompt ? `\n\n${skillPrompt}` : ''}`;
    const attachmentsPayload = quizAttachments.map((a) => ({
      kind: a.kind,
      mimeType: a.mimeType,
      data: a.data,
    }));

    const requestQuiz = async (
      messages: Array<{ role: 'user' | 'assistant'; content: string }>,
      streamMode: boolean,
      opts: { schema?: boolean; onRaw?: (raw: string) => void } = {}
    ): Promise<string> => {
      const useSchema = opts.schema !== false;
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          model: 'gemini-3.5-flash-lite',
          fast: true,
          stream: streamMode,
          systemInstruction,
          generationConfig: { thinking_level: 'minimal', max_output_tokens: 8192 },
          ...(useSchema
            ? {
                responseFormat: {
                  type: 'text',
                  mime_type: 'application/json',
                  schema: QUIZ_JSON_SCHEMA,
                },
              }
            : {}),
          attachments: attachmentsPayload,
          messages,
        }),
      });
      if (!resp.ok) return '';
      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      if (!streamMode || !contentType.includes('text/event-stream') || !resp.body) {
        const data = await resp.json();
        const out = String(data?.text || '');
        if (out) opts.onRaw?.(out);
        return out;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let raw = '';
      let streamError = '';
      const handleLine = (line: string) => {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) return;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === '[DONE]') return;
        try {
          const ev = JSON.parse(payload) as { type?: string; text?: string; error?: string };
          if (ev.type === 'delta' && typeof ev.text === 'string' && ev.text) {
            raw += ev.text;
            opts.onRaw?.(raw);
          } else if (ev.type === 'error') {
            streamError = String(ev.error || 'Quiz stream failed');
          }
        } catch {
          /* ignore malformed SSE line */
        }
      };
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl = buffer.indexOf('\n');
        while (nl >= 0) {
          handleLine(buffer.slice(0, nl));
          buffer = buffer.slice(nl + 1);
          nl = buffer.indexOf('\n');
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) handleLine(buffer);
      if (!raw && streamError) return '';
      return raw;
    };

    try {
      let total = estimateQuizQuestionCount(text, quizAttachments.length > 0);
      let lastReady = 0;
      const reportRaw = (raw: string, phase: QuizProgressPhase) => {
        const countField = extractQuizCountField(raw);
        if (countField) total = countField;
        const ready = Math.min(total, countQuizQuestionsInPartial(raw));
        if (ready !== lastReady || countField) {
          lastReady = ready;
          onProgress?.({ total, ready, phase });
        }
      };
      const baseMessages = [...history, { role: 'user' as const, content: text }];

      onProgress?.({ phase: 'connecting', total, ready: 0 });
      let raw = await requestQuiz(baseMessages, true, {
        onRaw: (r) => reportRaw(r, 'generating'),
      });

      if (!raw.trim() && !signal?.aborted) {
        // Stream unavailable: one fast non-streaming attempt with the same schema.
        raw = await requestQuiz(baseMessages, false, {
          onRaw: (r) => reportRaw(r, 'generating'),
        });
      }
      if (!raw.trim() && !signal?.aborted) {
        // Schema unsupported/failed: fast JSON-prompted request without response_format.
        raw = await requestQuiz(baseMessages, false, {
          schema: false,
          onRaw: (r) => reportRaw(r, 'generating'),
        });
      }
      if (!raw.trim() || signal?.aborted) return null;

      const parsed = parseQuiz(raw);
      if (parsed) {
        onProgress?.({
          phase: 'finalizing',
          total: parsed.questions.length,
          ready: parsed.questions.length,
        });
        return parsed;
      }

      onProgress?.({ phase: 'repair', ready: 0 });
      const repairRaw = await requestQuiz(
        [
          ...history,
          { role: 'user', content: text },
          { role: 'assistant', content: raw.slice(0, 8000) },
          {
            role: 'user',
            content:
              'Convert the quiz above into the required strict JSON schema only. Keep every question, all 4 options A-D, the correct answer key, solution and shortcut. Return JSON only.',
          },
        ],
        false
      );
      const repaired = parseQuiz(repairRaw);
      if (repaired) {
        onProgress?.({
          phase: 'finalizing',
          total: repaired.questions.length,
          ready: repaired.questions.length,
        });
      }
      return repaired;
    } catch {
      return null;
    }
  };

  const speakText = (text: string, id?: string) => {
    if (!('speechSynthesis' in window)) return;
    // Tapping Speak again (or on another message) always interrupts first.
    if (window.speechSynthesis.speaking || speakingMsgId !== null) {
      stopSpeaking();
      if (speakingMsgId === id) return;
    }
    const utter = new SpeechSynthesisUtterance(text.replace(/[#`*]/g, ''));
    const hasDevanagari = /[\u0900-\u097F]/.test(text);
    utter.lang = hasDevanagari ? 'hi-IN' : 'en-IN';
    utter.onstart = () => setOrbSpeaking(true);
    utter.onend = () => {
      setOrbSpeaking(false);
      setSpeakingMsgId((cur) => (cur === id ? null : cur));
    };
    utter.onerror = () => {
      setOrbSpeaking(false);
      setSpeakingMsgId((cur) => (cur === id ? null : cur));
      setErrorMsg(
        'TTS voice available nahi hai. Settings → Text-to-speech me engine/voice check karo.'
      );
    };
    setSpeakingMsgId(id ?? null);
    window.speechSynthesis.speak(utter);
  };

  const sendMessage = async (overrideMessages?: ChatMessage[], textOverride?: string) => {
    const rawPromptText = (textOverride ?? input).trim();
    if ((!rawPromptText && attachments.length === 0 && !overrideMessages) || isGenerating || !activeSession) {
      return;
    }

    setErrorMsg(null);
    autoFollowRef.current = true;
    setShowScrollDown(false);
    const currentAttachments = overrideMessages ? [] : [...attachments];
    const hasPdf = currentAttachments.some((a) => a.kind === 'document');
    const defaultAttachmentPrompt = hasPdf
      ? 'Read and summarize this PDF clearly, highlighting key points.'
      : 'Analyze this photo in detail and answer clearly.';
    const lastUserMessage = overrideMessages
      ? [...overrideMessages].reverse().find((m) => m.role === 'user')
      : undefined;
    const promptText = rawPromptText || lastUserMessage?.content || defaultAttachmentPrompt;

    let updatedMessages: ChatMessage[];
    if (overrideMessages) {
      updatedMessages = overrideMessages;
    } else {
      const userMsg: ChatMessage = {
        id: `msg-${Date.now()}-u`,
        role: 'user',
        content: promptText,
        createdAt: Date.now(),
        attachmentNames: currentAttachments.map((a) => a.name),
      };
      updatedMessages = [...activeSession.messages, userMsg];
      setInput('');
      setAttachments([]);
    }

    const assistantMsgId = `msg-${Date.now()}-a`;
    const placeholderAssistant: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
      providerUsed: activeProvider?.displayName,
    };

    const nextTitle =
      activeSession.messages.length === 0 && promptText
        ? promptText.slice(0, 38)
        : activeSession.title;

    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? {
              ...s,
              title: nextTitle,
              updatedAt: Date.now(),
              messages: [...updatedMessages, placeholderAssistant],
            }
          : s
      )
    );

    setIsGenerating(true);
    setOrbThinking(true);
    const controller = new AbortController();
    abortRef.current = controller;

    // Study Mode / quiz request: generate the clickable quiz directly (JSON schema)
    // instead of streaming raw text questions. Raw chat remains the fallback.
    const quizFlowRequested = quizStudyMode || looksLikeQuizRequest(promptText);

    if (quizFlowRequested) {
      const quizHistory = updatedMessages
        .slice(0, -1)
        .slice(-2)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 700) }));
      setQuizProgress({
        msgId: assistantMsgId,
        startedAt: Date.now(),
        total: estimateQuizQuestionCount(promptText, currentAttachments.length > 0),
        ready: 0,
        phase: 'connecting',
      });
      const quiz = await tryGenerateQuiz(
        promptText,
        currentAttachments,
        controller.signal,
        quizHistory,
        (patch) =>
          setQuizProgress((prev) =>
            prev && prev.msgId === assistantMsgId ? { ...prev, ...patch } : prev
          )
      );
      setQuizProgress(null);
      if (quiz) {
        const summary = `⚡ **${quizStudyMode ? 'Study Mode quiz' : 'Quiz'} ready** — ${quiz.questions.length} questions${
          quiz.subject ? ` · ${quiz.subject}` : ''
        }${quiz.topic ? ` · ${quiz.topic}` : ''}. Neeche options par click karke answer do; sahi/galat turant dikhega.`;
        autoFollowRef.current = false;
        setShowScrollDown(false);
        setSessions((prev) =>
          prev.map((s) =>
            s.id === activeSession.id
              ? {
                  ...s,
                  updatedAt: Date.now(),
                  messages: s.messages.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          content: summary,
                          quiz,
                          providerUsed: activeProvider?.displayName,
                        }
                      : m
                  ),
                }
              : s
          )
        );
        setIsGenerating(false);
        setOrbThinking(false);
        setOrbSpeaking(false);
        abortRef.current = null;
        window.setTimeout(() => {
          const node = document.getElementById(`aruu-${assistantMsgId}`);
          if (node && typeof node.scrollIntoView === 'function') {
            node.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }, 180);
        return;
      }
      if (controller.signal.aborted) {
        setSessions((prev) =>
          prev.map((s) =>
            s.id === activeSession.id
              ? { ...s, messages: s.messages.filter((m) => m.id !== assistantMsgId) }
              : s
          )
        );
        setIsGenerating(false);
        setOrbThinking(false);
        setOrbSpeaking(false);
        abortRef.current = null;
        return;
      }
    }

    const skillsText = allSkillsText();
    const project = projects.find((p) => p.id === activeProjectId);
    const projectContext = project
      ? `\nCurrent project: ${project.title}. Files: ${project.files.map((f) => f.path).join(', ')}.`
      : '';
    const systemPrompt = `${identity.systemInstruction}\nYour assistant name is ${identity.assistantName}. Personality style: ${identity.personality}.${
      identity.memoryEnabled && identity.customMemoryNotes
        ? `\nUser memory notes: ${identity.customMemoryNotes}`
        : ''
    }${projectContext}${skillsText ? `\n\nFollow these user-enabled agent skills when relevant:\n${skillsText}` : ''}${
      superSearch
        ? '\nResearch mode: use web search, cite sources, and give a thorough, well-structured answer.'
        : ''
    }`;

    // When Photo or PDF attachments are included, prioritize Gemini multimodal pipeline
    const baseOrder = [
      activeProvider,
      ...enabledProviders.filter((p) => p.id !== activeProvider?.id),
    ].filter(Boolean);
    const tryProviderOrder =
      currentAttachments.length > 0 && geminiProvider
        ? [geminiProvider, ...baseOrder.filter((p) => p.id !== geminiProvider.id)]
        : baseOrder;

    let succeeded = false;
    let lastAssistantText = '';
    let lastError = 'All configured AI providers failed.';

    for (const provider of tryProviderOrder) {
      if (controller.signal.aborted) break;
      try {
        if (provider.kind === 'gemini') {
          const resp = await fetch('/api/ai/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              model: provider.model,
              systemInstruction: systemPrompt,
              useWebSearch: useWebSearch || superSearch,
              attachments: currentAttachments.map((a) => ({
                kind: a.kind,
                mimeType: a.mimeType,
                data: a.data,
              })),
              messages: updatedMessages.map((m) => ({
                role: m.role,
                content: m.content,
              })),
              stream: true,
            }),
          });

          if (!resp.ok || !resp.body) {
            const errJson = await resp.json().catch(() => ({}));
            throw new Error(errJson.error || `HTTP ${resp.status}`);
          }

          setOrbThinking(false);
          setOrbSpeaking(true);

          const reader = resp.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let fullText = '';
          let sources: ChatSource[] = [];

          // Coalesce fast token deltas into ~18fps UI updates so long answers don't hang the WebView.
          let flushTimer: number | null = null;
          let lastFlushAt = 0;
          let streamEnded = false;

          const applyStreamText = () => {
            flushTimer = null;
            lastFlushAt = performance.now();
            const snapshot = fullText;
            setSessions((prev) =>
              prev.map((s) =>
                s.id === activeSession.id
                  ? {
                      ...s,
                      messages: s.messages.map((m) =>
                        m.id === assistantMsgId
                          ? { ...m, content: snapshot, providerUsed: provider.displayName }
                          : m
                      ),
                    }
                  : s
              )
            );
          };

          const scheduleStreamFlush = () => {
            if (flushTimer !== null || streamEnded) return;
            const wait = Math.max(20, 70 - (performance.now() - lastFlushAt));
            flushTimer = window.setTimeout(applyStreamText, wait);
          };

          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const chunks = buffer.split('\n\n');
              buffer = chunks.pop() || '';
              for (const chunk of chunks) {
                if (!chunk.startsWith('data: ')) continue;
                let payload: {
                  type?: string;
                  text?: string;
                  error?: string;
                  sources?: ChatSource[];
                };
                try {
                  payload = JSON.parse(chunk.slice(6));
                } catch {
                  continue;
                }
                if (payload.type === 'delta' && payload.text) {
                  fullText += payload.text;
                  scheduleStreamFlush();
                } else if (payload.type === 'done') {
                  sources = payload.sources || [];
                } else if (payload.type === 'error') {
                  throw new Error(payload.error || 'Generation failed');
                }
              }
            }
          } catch (streamErr) {
            streamEnded = true;
            if (flushTimer !== null) {
              window.clearTimeout(flushTimer);
              flushTimer = null;
            }
            if (fullText) {
              const snapshot = fullText;
              setSessions((prev) =>
                prev.map((s) =>
                  s.id === activeSession.id
                    ? {
                        ...s,
                        messages: s.messages.map((m) =>
                          m.id === assistantMsgId
                            ? { ...m, content: snapshot, providerUsed: provider.displayName }
                            : m
                        ),
                      }
                    : s
                )
              );
            }
            throw streamErr;
          }

          streamEnded = true;
          if (flushTimer !== null) {
            window.clearTimeout(flushTimer);
            flushTimer = null;
          }

          lastAssistantText = fullText || 'Done.';
          setSessions((prev) =>
            prev.map((s) =>
              s.id === activeSession.id
                ? {
                    ...s,
                    messages: s.messages.map((m) =>
                      m.id === assistantMsgId
                        ? { ...m, content: lastAssistantText, sources, providerUsed: provider.displayName }
                        : m
                    ),
                  }
                : s
            )
          );
          succeeded = true;
          break;
        } else if (provider.kind === 'local') {
          const resp = await fetch(provider.endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              model: provider.model,
              messages: [
                { role: 'system', content: systemPrompt },
                ...updatedMessages.map((m) => ({ role: m.role, content: m.content })),
              ],
              temperature: provider.temperature,
              max_tokens: provider.maxTokens,
            }),
          });
          if (!resp.ok) throw new Error(`Local AI HTTP ${resp.status}`);
          const json = await resp.json();
          const text = json?.choices?.[0]?.message?.content || json?.response || '';
          lastAssistantText = text;
          setSessions((prev) =>
            prev.map((s) =>
              s.id === activeSession.id
                ? {
                    ...s,
                    messages: s.messages.map((m) =>
                      m.id === assistantMsgId
                        ? { ...m, content: text, providerUsed: provider.displayName }
                        : m
                    ),
                  }
                : s
            )
          );
          succeeded = true;
          break;
        } else {
          const plainKey = provider.encryptedKey ? await decryptApiKey(provider.encryptedKey) : '';
          let parsedHeaders: Record<string, string> = {};
          try {
            parsedHeaders = JSON.parse(provider.customHeaders || '{}');
          } catch {
            parsedHeaders = {};
          }
          let parsedParams: Record<string, unknown> = {};
          try {
            parsedParams = JSON.parse(provider.customParams || '{}');
          } catch {
            parsedParams = {};
          }
          const resp = await fetch('/api/providers/proxy', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              endpoint: provider.endpoint,
              format: provider.format,
              apiKey: plainKey,
              authType: provider.authType,
              customHeaders: parsedHeaders,
              customParams: parsedParams,
              model: provider.model,
              systemInstruction: systemPrompt,
              temperature: provider.temperature,
              maxTokens: provider.maxTokens,
              messages: updatedMessages.map((m) => ({ role: m.role, content: m.content })),
            }),
          });
          const data = await resp.json();
          if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
          lastAssistantText = data.text || '';
          setSessions((prev) =>
            prev.map((s) =>
              s.id === activeSession.id
                ? {
                    ...s,
                    messages: s.messages.map((m) =>
                      m.id === assistantMsgId
                        ? { ...m, content: data.text || '', providerUsed: provider.displayName }
                        : m
                    ),
                  }
                : s
            )
          );
          succeeded = true;
          break;
        }
      } catch (err) {
        if ((err as Error).name === 'AbortError') {
          succeeded = true;
          break;
        }
        lastError = `${provider.displayName}: ${err instanceof Error ? err.message : 'Error'}`;
      }
    }

    if (succeeded && /\b(website|web ?site|landing page|web app|site bna|website bna)\b/i.test(promptText)) {
      const project = await tryGenerateWebsite(promptText);
      if (project) {
        setProjects((prev) => [project, ...prev.filter((p) => p.id !== project.id)]);
        setActiveProjectId(project.id);
        setMessageProjects((prev) => ({ ...prev, [assistantMsgId]: project }));
      }
    }

    if (succeeded && looksLikeMindMap(promptText)) {
      const map = await tryGenerateMindMap(promptText);
      if (map) setMessageMindMaps((prev) => ({ ...prev, [assistantMsgId]: map }));
    }

    if (succeeded && quizFlowRequested) {
      // Last resort: the normal chat returned plain-text MCQs — convert them into
      // a clickable quiz card instead of leaving raw question text.
      const fallbackQuiz = parseQuiz(lastAssistantText);
      if (fallbackQuiz) {
        const summary = `📚 **Quiz ready** — ${fallbackQuiz.questions.length} questions${
          fallbackQuiz.subject ? ` · ${fallbackQuiz.subject}` : ''
        }. Neeche options par click karke answer do.`;
        autoFollowRef.current = false;
        setSessions((prev) =>
          prev.map((s) =>
            s.id === activeSession.id
              ? {
                  ...s,
                  updatedAt: Date.now(),
                  messages: s.messages.map((m) =>
                    m.id === assistantMsgId ? { ...m, content: summary, quiz: fallbackQuiz } : m
                  ),
                }
              : s
          )
        );
        window.setTimeout(() => {
          const node = document.getElementById(`aruu-${assistantMsgId}`);
          if (node && typeof node.scrollIntoView === 'function') {
            node.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }, 160);
      }
    }

    if (succeeded && looksLikeModelRequest(promptText)) {
      const spec = await tryGenerate3DModel(promptText);
      if (spec) {
        setMessageModels((prev) => ({ ...prev, [assistantMsgId]: spec }));
      } else {
        setSessions((prev) =>
          prev.map((s) =>
            s.id === activeSession.id
              ? {
                  ...s,
                  messages: s.messages.map((m) =>
                    m.id === assistantMsgId
                      ? { ...m, content: `3D model nahi ban paya. Dobara try karo.\n\n${m.content}` }
                      : m
                  ),
                }
              : s
          )
        );
      }
    }

    if (!succeeded) {
      setErrorMsg(lastError);
      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSession.id
            ? {
                ...s,
                messages: s.messages.filter((m) => m.id !== assistantMsgId),
              }
            : s
        )
      );
    }

    setIsGenerating(false);
    setOrbThinking(false);
    setOrbSpeaking(false);
    abortRef.current = null;
    window.setTimeout(() => {
      if (autoFollowRef.current) scrollToBottom(true);
    }, 80);
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setIsGenerating(false);
    setOrbThinking(false);
    setOrbSpeaking(false);
  };

  const handleRegenerate = () => {
    if (!activeSession || activeSession.messages.length === 0 || isGenerating) return;
    const msgs = [...activeSession.messages];
    if (msgs[msgs.length - 1].role === 'assistant') {
      msgs.pop();
    }
    sendMessage(msgs);
  };

  const handleShareMessage = async (text: string) => {
    if (navigator.share) {
      await navigator.share({ title: identity.appDisplayName, text }).catch(() => {});
    } else {
      navigator.clipboard.writeText(text);
    }
  };

  const renderToolControls = () => {
    const base =
      'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0';
    const idle = 'border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300';
    const skillsCount = (() => {
      try {
        return (
          JSON.parse(localStorage.getItem('aruu_chat_skills_v1') || '[]').length +
          JSON.parse(localStorage.getItem('aruu_code_skills_v1') || '[]').length
        );
      } catch {
        return 0;
      }
    })();
    return (
      <>
        <select
          aria-label="Active Project"
          value={activeProjectId || ''}
          onChange={(e) => setActiveProjectId(e.target.value)}
          className="px-2 py-1.5 rounded-lg text-[11px] bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 max-w-[140px] truncate"
          title="ChatGPT jaisa project context"
        >
          <option value="">No project</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id} className="bg-white dark:bg-slate-900">
              {p.title}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setSuperSearch((v) => !v)}
          aria-pressed={superSearch}
          className={`${base} ${
            superSearch ? 'border-cyan-500 bg-cyan-500/15 text-cyan-600 dark:text-cyan-300' : idle
          }`}
          title="Super Search: web research + skills + sources"
        >
          Super Search{superSearch ? ' ON' : ''}
        </button>
        <button
          type="button"
          onClick={() => setSkillsPanelOpen((v) => !v)}
          className={`${base} border-pink-500/40 text-pink-500`}
          title="Enabled skills (chat + code) see karo"
        >
          Skills ({skillsCount})
        </button>
        <button
          type="button"
          onClick={() => setVoiceOrbOpen(true)}
          aria-label="Open Voice Orb Assistant"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white whitespace-nowrap shadow-sm hover:opacity-95 shrink-0"
          style={{
            background: `linear-gradient(135deg, ${theme.primaryColor}, ${theme.accentColor})`,
          }}
        >
          <Mic className="w-3.5 h-3.5" />
          <span>Voice Orb</span>
        </button>
        <button
          type="button"
          onClick={() => setGeminiSpecialOpen((v) => !v)}
          aria-label="Gemini Special Engine"
          aria-pressed={geminiSpecialOpen}
          title="Gemini Special"
          className={`${base} ${
            geminiSpecialOpen
              ? 'border-purple-500/70 bg-purple-500/15 text-purple-600 dark:text-purple-300'
              : idle
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-purple-500" />
          <span>Gemini Special</span>
        </button>
        <button
          type="button"
          onClick={() => setStudioDockOpen((v) => !v)}
          aria-label="Orbs and Pets Studio"
          aria-pressed={studioDockOpen}
          title={`Orbs & Pets (${ORB_CATALOG.length})`}
          className={`${base} ${
            studioDockOpen
              ? 'border-pink-500/60 bg-pink-500/15 text-pink-600 dark:text-pink-300'
              : idle
          }`}
        >
          <FuturisticOrb size={20} />
          <span>Orbs &amp; Pets ({ORB_CATALOG.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setUseWebSearch((v) => !v)}
          aria-label="Toggle Web Search"
          aria-pressed={useWebSearch}
          title="Web Search"
          className={`${base} ${
            useWebSearch
              ? 'border-blue-500/60 bg-blue-500/15 text-blue-600 dark:text-blue-300'
              : idle
          }`}
        >
          <Globe className="w-3.5 h-3.5" />
          <span>Web Search</span>
        </button>
        <button
          type="button"
          onClick={handleExportChatPdf}
          disabled={!activeSession || activeSession.messages.length === 0}
          aria-label="Export chat as PDF"
          title="Chat PDF"
          className={`${base} ${idle} disabled:opacity-40`}
        >
          <FileText className="w-3.5 h-3.5 text-pink-500" />
          <span>Chat PDF</span>
        </button>
        <button
          type="button"
          onClick={handleExportChat}
          disabled={!activeSession || activeSession.messages.length === 0}
          aria-label="Download chat as Markdown"
          title="Download Markdown"
          className={`${base} ${idle} disabled:opacity-40`}
        >
          <Download className="w-3.5 h-3.5" />
          <span>MD</span>
        </button>
      </>
    );
  };

  return (
    <div className="flex h-full overflow-hidden">
      {/* Chat History Sidebar (Desktop + Toggleable) */}
      {/* Mobile backdrop: tap outside to close the drawer */}
      {historyOpen && (
        <button
          type="button"
          aria-label="Close history"
          onClick={() => setHistoryOpen(false)}
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
        />
      )}
      {historyOpen && (
        <aside className={`${historyOpen ? 'fixed inset-y-0 left-0 z-50 flex' : 'hidden'} lg:static lg:flex w-[85vw] max-w-72 shrink-0 flex-col border-r border-slate-200 dark:border-white/10 bg-white dark:bg-[#0c0c16]`}>
          <div className="p-3.5 border-b border-slate-200 dark:border-white/10 space-y-2.5">
            <button
              type="button"
              onClick={handleNewChat}
              className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-white flex items-center justify-center gap-2 transition-opacity hover:opacity-95"
              style={{
                background: `linear-gradient(135deg, ${theme.primaryColor}, ${theme.secondaryColor})`,
              }}
            >
              <Plus className="w-4 h-4" />
              New Chat
            </button>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search chat history..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-pink-500"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
            {filteredSessions.map((s) => {
              const active = s.id === activeSession?.id;
              return (
                <div
                  key={s.id}
                  className={`group flex items-center justify-between rounded-xl px-3 py-2.5 text-sm transition-colors ${
                    active
                      ? 'bg-pink-500/15 text-pink-600 dark:text-pink-300 border border-pink-500/30'
                      : 'hover:bg-slate-100 dark:hover:bg-white/5 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSessionId(s.id);
                      setHistoryOpen(false);
                    }}
                    className="flex-1 text-left truncate pr-2 font-medium"
                  >
                    {s.title}
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleTogglePin(s.id)}
                      aria-label={s.pinned ? 'Unpin chat' : 'Pin chat'}
                      className={`p-1 rounded-lg transition-colors ${
                        s.pinned
                          ? 'text-pink-500'
                          : 'text-slate-400 opacity-0 group-hover:opacity-100 hover:text-slate-700 dark:hover:text-white'
                      }`}
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteChat(s.id)}
                      aria-label="Delete chat"
                      className="p-1 rounded-lg text-slate-400 opacity-0 group-hover:opacity-100 hover:text-red-500 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>
      )}

      {/* Main Conversation Canvas */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Toolbar — mobile: one compact row + collapsible Tools panel for more reading space */}
        <div className="shrink-0 border-b border-slate-200 dark:border-white/10 bg-white/60 dark:bg-[#0a0a13]/75 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 px-2 sm:px-4 py-1.5">
            <div className="flex items-center gap-1.5 min-w-0 flex-1 sm:flex-none">
              <button
                type="button"
                onClick={() => setHistoryOpen((v) => !v)}
                className="hidden lg:inline-flex px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap shrink-0"
              >
                {historyOpen ? 'Hide History' : 'Show History'}
              </button>
              <button
                type="button"
                onClick={handleNewChat}
                aria-label="New chat"
                title="New chat"
                className="lg:hidden w-10 h-10 rounded-lg text-white inline-flex items-center justify-center shrink-0"
                style={{ backgroundColor: theme.primaryColor }}
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setHistoryOpen((v) => !v)}
                aria-label="Chat history"
                title="Chat history"
                className="lg:hidden w-10 h-10 rounded-lg border border-slate-200 dark:border-white/10 inline-flex items-center justify-center shrink-0"
              >
                <HistoryIcon className="w-4 h-4" />
              </button>
              <select
                aria-label="Select AI Provider"
                value={activeProvider?.id || ''}
                onChange={(e) => setActiveProviderId(e.target.value)}
                className="min-w-0 flex-1 sm:flex-none h-10 sm:h-auto px-2 py-1.5 rounded-lg text-[11px] sm:text-xs font-medium bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-200 sm:max-w-[220px] truncate"
              >
                {enabledProviders.map((p) => (
                  <option key={p.id} value={p.id} className="bg-white dark:bg-slate-900">
                    {p.displayName} ({p.model})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setToolsOpen((v) => !v)}
                aria-label="More chat tools"
                aria-expanded={toolsOpen}
                title="More tools"
                className={`sm:hidden w-10 h-10 rounded-lg border inline-flex items-center justify-center shrink-0 ${
                  toolsOpen
                    ? 'border-fuchsia-500 bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-300'
                    : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            </div>
            <div className="hidden sm:flex flex-wrap items-center gap-1.5">
              {renderToolControls()}
            </div>
          </div>
          {toolsOpen && (
            <div className="sm:hidden border-t border-slate-200 dark:border-white/10 px-2 py-2 bg-white/85 dark:bg-[#0b0b16]/95">
              <div className="flex flex-wrap items-center gap-1.5">{renderToolControls()}</div>
            </div>
          )}
        </div>

        {skillsPanelOpen && (
          <div className="border-b border-slate-200 dark:border-white/10 bg-pink-500/5 px-4 py-2.5 text-[11px] space-y-1">
            <div className="font-bold text-pink-500">Enabled Skills (Chat + Auto Developer)</div>
            <p className="text-slate-500">
              Dono skill scopes assistant ke prompt me jaate hain. Manage karne ke liye Auto Developer →
              MCP &amp; Skills.
            </p>
            <button
              type="button"
              onClick={() => {
                setActiveTab('features');
                setActiveFeature('autodev');
              }}
              className="px-2 py-1 rounded-lg border border-pink-500/40 text-pink-500 font-medium"
            >
              Skills Manage Karo →
            </button>
          </div>
        )}

        {/* Gemini Special Studio Bar */}
        {geminiSpecialOpen && geminiProvider && (
          <div className="border-b border-slate-200 dark:border-white/10 bg-gradient-to-r from-purple-500/10 via-pink-500/5 to-blue-500/10 backdrop-blur-xl px-4 py-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                <Sparkles className="w-4 h-4 text-purple-500" />
                <span>Gemini Special Engine</span>
                <span className="text-[11px] font-normal text-emerald-500">
                  · Server-Managed Connected
                </span>
              </div>
              <button
                type="button"
                onClick={() => setGeminiSpecialOpen(false)}
                aria-label="Close Gemini Special"
                className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[11px] font-medium text-slate-500 mr-1">Model:</span>
              {[
                { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Smart & Code)' },
                { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (Fast Turbo)' },
              ].map((m) => {
                const selected = geminiProvider.model === m.id && activeProvider?.id === geminiProvider.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setProviders((prev) =>
                        prev.map((p) =>
                          p.id === geminiProvider.id ? { ...p, model: m.id, enabled: true } : p
                        )
                      );
                      setActiveProviderId(geminiProvider.id);
                    }}
                    className={`px-3 py-1.5 rounded-xl font-medium border transition-colors ${
                      selected
                        ? 'border-purple-500 bg-purple-500/20 text-purple-700 dark:text-purple-200'
                        : 'border-slate-200 dark:border-white/10 hover:border-purple-500/40'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}

              <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                <button
                  type="button"
                  onClick={() => setUseWebSearch((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-xl font-medium border ${
                    useWebSearch
                      ? 'border-blue-500 bg-blue-500/20 text-blue-600 dark:text-blue-200'
                      : 'border-slate-200 dark:border-white/10'
                  }`}
                >
                  Google Search {useWebSearch ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="px-2.5 py-1.5 rounded-xl font-medium border border-pink-500/40 bg-pink-500/10 text-pink-600 dark:text-pink-300 inline-flex items-center gap-1"
                >
                  <ImagePlus className="w-3.5 h-3.5" /> Scan Photo
                </button>
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="px-2.5 py-1.5 rounded-xl font-medium border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1"
                >
                  <Camera className="w-3.5 h-3.5" /> Live Camera
                </button>
                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  className="px-2.5 py-1.5 rounded-xl font-medium border border-purple-500/40 bg-purple-500/10 text-purple-600 dark:text-purple-300 inline-flex items-center gap-1"
                >
                  <FileText className="w-3.5 h-3.5" /> Ask PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveFeature('autodev');
                    setActiveTab('features');
                  }}
                  className="px-2.5 py-1.5 rounded-xl font-medium border border-slate-200 dark:border-white/10 hover:border-pink-500/40"
                >
                  Live Code Studio
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="px-2.5 py-1.5 rounded-xl font-medium border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                >
                  All 5 Free Models & Custom APIs →
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Inline 10 Multi-Animation Orbs & 10 Animated Pets Switcher inside AI Chat */}
        {studioDockOpen && (
          <div className="border-b border-slate-200 dark:border-white/10 bg-white/90 dark:bg-[#0d0d19]/95 backdrop-blur-xl px-4 py-3.5 space-y-3 max-h-80 overflow-y-auto">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                <Sparkles className="w-4 h-4 text-pink-500" />
                <span>{ORB_CATALOG.length} Multi-Animation Orbs, 10 Pets & Screen Animations</span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={orb.rotationEnabled}
                    onChange={(e) => setOrb((o) => ({ ...o, rotationEnabled: e.target.checked }))}
                    className="accent-pink-500"
                  />
                  Orb Spin
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pet.enabled}
                    onChange={(e) => setPet((p) => ({ ...p, enabled: e.target.checked }))}
                    className="accent-pink-500"
                  />
                  Show Pet
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pet.snowfallEnabled}
                    onChange={(e) => setPet((p) => ({ ...p, snowfallEnabled: e.target.checked }))}
                    className="accent-pink-500"
                  />
                  Snow / FX
                </label>
                <button
                  type="button"
                  onClick={() => setStudioDockOpen(false)}
                  aria-label="Close Orbs and Pets dock"
                  className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-white/10"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Ambient Screen Animation Picker */}
            <div>
              <div className="text-[11px] font-medium text-slate-500 mb-1.5">
                Screen Animation Style (Smooth Snow & 5 More Effects)
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {AMBIENT_EFFECT_CATALOG.map((eff) => {
                  const selected = (pet.ambientEffect || 'snow') === eff.id && pet.snowfallEnabled;
                  return (
                    <button
                      key={eff.id}
                      type="button"
                      onClick={() =>
                        setPet((p) => ({ ...p, ambientEffect: eff.id, snowfallEnabled: true }))
                      }
                      className={`shrink-0 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                        selected
                          ? 'border-pink-500 bg-pink-500/15 text-pink-600 dark:text-pink-300'
                          : 'border-slate-200 dark:border-white/10 hover:border-pink-500/40'
                      }`}
                    >
                      {eff.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-medium text-slate-500 mb-1.5">
                Select Orb (10 Animated Variants)
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {ORB_CATALOG.map((item) => {
                  const selected = orb.selectedOrbId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setOrb((o) => ({ ...o, selectedOrbId: item.id }))}
                      className={`shrink-0 w-24 p-2 rounded-xl border flex flex-col items-center gap-1 transition-colors ${
                        selected
                          ? 'border-pink-500 bg-pink-500/15'
                          : 'border-slate-200 dark:border-white/10 hover:border-pink-500/40'
                      }`}
                    >
                      <FuturisticOrb orbId={item.id} size={44} />
                      <span className="text-[11px] font-semibold truncate w-full text-center">
                        {item.name}
                      </span>
                      <span className="text-[9px] text-slate-500 truncate w-full text-center">
                        {item.animStyle}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <span className="text-[11px] font-medium text-slate-500">
                  Slide Floating Pet (10 Pets · Drag pet anywhere on screen)
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setPet((p) => ({
                        ...p,
                        enabled: true,
                        selectedPetId:
                          p.selectedPetId <= 1 ? PET_CATALOG.length : p.selectedPetId - 1,
                      }))
                    }
                    aria-label="Previous pet"
                    className="p-1 rounded-lg border border-slate-200 dark:border-white/10 hover:border-blue-500/50"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPet((p) => ({
                        ...p,
                        enabled: true,
                        selectedPetId:
                          p.selectedPetId >= PET_CATALOG.length ? 1 : p.selectedPetId + 1,
                      }))
                    }
                    aria-label="Next pet"
                    className="p-1 rounded-lg border border-slate-200 dark:border-white/10 hover:border-blue-500/50"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={patPet}
                    className="px-2 py-1 rounded-lg text-[11px] font-medium bg-pink-500/15 text-pink-600 dark:text-pink-300 inline-flex items-center gap-1"
                  >
                    <Heart className="w-3 h-3" />
                    <span>Bounce</span>
                  </button>
                  <button
                    type="button"
                    onClick={playWithPet}
                    className="px-2 py-1 rounded-lg text-[11px] font-medium bg-blue-500/15 text-blue-600 dark:text-blue-300 inline-flex items-center gap-1"
                  >
                    <Zap className="w-3 h-3" />
                    <span>Play</span>
                  </button>
                  <button
                    type="button"
                    onClick={resetPetPosition}
                    className="px-2 py-1 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-white/10 inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset Spot</span>
                  </button>
                </div>
              </div>
              <input
                type="range"
                min="1"
                max={PET_CATALOG.length}
                step="1"
                value={pet.selectedPetId}
                onChange={(e) =>
                  setPet((p) => ({ ...p, selectedPetId: Number(e.target.value), enabled: true }))
                }
                aria-label="Slide to switch floating pet"
                className="w-full accent-blue-500 mb-2 cursor-pointer"
              />
              {petReaction && (
                <div className="mb-1.5 text-[11px] font-medium text-pink-600 dark:text-pink-300">
                  {petReaction}
                </div>
              )}
              <div className="flex items-center gap-2 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-1">
                {PET_CATALOG.map((item) => {
                  const selected = pet.selectedPetId === item.id && pet.enabled;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPet((p) => ({ ...p, selectedPetId: item.id, enabled: true }))}
                      className={`shrink-0 snap-center w-24 p-2 rounded-xl border flex flex-col items-center gap-1 transition-colors ${
                        selected
                          ? 'border-blue-500 bg-blue-500/15'
                          : 'border-slate-200 dark:border-white/10 hover:border-blue-500/40'
                      }`}
                    >
                      <PetSvg petId={item.id} size={42} />
                      <span className="text-[11px] font-semibold truncate w-full text-center">
                        {item.name}
                      </span>
                      <span className="text-[9px] text-slate-500 truncate w-full text-center">
                        {item.style}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Messages Area (supports drag-and-drop Photo & PDF) */}
        <div className="relative flex-1 min-h-0 min-w-0">
        <div
          ref={messagesContainerRef}
          onScroll={handleMessagesScroll}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingFiles(true);
          }}
          onDragLeave={() => setIsDraggingFiles(false)}
          onDrop={handleDropFiles}
          className="absolute inset-0 overflow-y-auto overflow-x-hidden px-2 sm:px-4 md:px-8 py-2 sm:py-4 md:py-6 overscroll-contain"
          style={{ fontSize: `${theme.fontSize}px` }}
        >
          {isDraggingFiles && (
            <div className="fixed inset-0 z-40 pointer-events-none flex items-center justify-center bg-slate-950/60 backdrop-blur-sm">
              <div className="px-6 py-4 rounded-2xl border-2 border-dashed border-pink-500 bg-slate-900/95 text-white text-sm font-semibold">
                Drop Photo or PDF here to analyze in AI Chat
              </div>
            </div>
          )}

          {(!activeSession || activeSession.messages.length === 0) ? (
            <div className="max-w-3xl mx-auto flex flex-col items-center justify-center min-h-[60vh] text-center">
              <div className="mb-5">
                <FuturisticOrb interactive onClick={() => setStudioDockOpen((v) => !v)} />
              </div>
              <h1 className="text-2xl md:text-4xl font-bold tracking-tight text-slate-900 dark:text-white mb-2 text-balance">
                {identity.assistantName} — {identity.appDisplayName}
              </h1>
              <p className="text-sm md:text-base text-slate-600 dark:text-slate-300 max-w-xl mb-6 leading-relaxed">
                {identity.welcomeMessage}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-2xl mb-6">
                <button
                  type="button"
                  onClick={() =>
                    sendMessage(
                      undefined,
                      '⚡ Fast Quiz: SSC Maths ke 5 questions banao — Hindi/Hinglish, solution + shortcut ke saath'
                    )
                  }
                  className="text-left p-3.5 rounded-2xl border border-fuchsia-500/40 bg-fuchsia-500/10 hover:border-fuchsia-500 transition-colors text-xs md:text-sm font-semibold text-fuchsia-700 dark:text-fuchsia-300"
                >
                  ⚡ Fast Quiz: 5 SSC Maths questions (solution + shortcut)
                </button>
                {STARTER_PROMPTS.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => sendMessage(undefined, sp)}
                    className="text-left p-3.5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] hover:border-pink-500/50 transition-colors text-xs md:text-sm text-slate-700 dark:text-slate-200"
                  >
                    {sp}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl border border-pink-500/40 bg-pink-500/10 text-pink-600 dark:text-pink-300 inline-flex items-center gap-1.5 font-medium"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  Upload Photo to Ask AI
                </button>
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5 font-medium"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Live Camera Photo
                </button>
                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl border border-purple-500/40 bg-purple-500/10 text-purple-600 dark:text-purple-300 inline-flex items-center gap-1.5 font-medium"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Upload PDF to Ask AI
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveFeature('fx');
                    setActiveTab('features');
                  }}
                  className="px-3.5 py-2 rounded-xl border border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-300 hover:border-fuchsia-500/70 inline-flex items-center gap-1.5 font-medium"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Open AI Animation Studio
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveFeature('autodev');
                    setActiveTab('features');
                  }}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 hover:border-pink-500/50 text-slate-700 dark:text-slate-300"
                >
                  Open AI Auto Developer
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('pdf')}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 hover:border-purple-500/50 text-slate-700 dark:text-slate-300"
                >
                  Open PDF Maker & Reader
                </button>
              </div>
            </div>
          ) : (
            <div
              className="max-w-4xl mx-auto flex flex-col"
              style={{ gap: `${theme.messageSpacing}px` }}
            >
              {activeSession.messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const isLastAssistant =
                  !isUser && idx === activeSession.messages.length - 1;
                const hasQuiz =
                  !isUser &&
                  (Boolean(msg.quiz) ||
                    (isGenerating && quizProgress?.msgId === msg.id));
                return (
                  <div
                    key={msg.id}
                    id={`aruu-${msg.id}`}
                    style={hasQuiz ? { animation: 'none' } : undefined}
                    className={`aruu-message-in flex flex-col ${isUser ? 'items-end' : 'items-start'} ${
                      hasQuiz ? 'relative z-[60]' : ''
                    }`}
                  >
                    <div
                      className={`${
                        hasQuiz
                          ? 'w-full max-w-full px-2.5 py-2.5 sm:px-4 sm:py-3'
                          : 'max-w-[94%] sm:max-w-[90%] md:max-w-[78%] px-3.5 py-2.5 sm:px-4 sm:py-3'
                      } min-w-0 break-words border ${
                        isUser
                          ? 'text-white border-transparent shadow-sm'
                          : 'text-slate-900 dark:text-slate-100 border-slate-200 dark:border-white/10'
                      }`}
                      style={{
                        borderRadius: `${theme.bubbleRadius}px`,
                        backgroundColor: isUser ? theme.userBubbleColor : theme.aiBubbleColor,
                      }}
                    >
                      {msg.attachmentNames && msg.attachmentNames.length > 0 && (
                        <div className="mb-1.5 text-xs opacity-80">
                          Attached: {msg.attachmentNames.join(', ')}
                        </div>
                      )}

                      {isUser ? (
                        <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                      ) : msg.content ? (
                        <>
                          <SafeMarkdown text={msg.content} />
                          {messageModels[msg.id] && (
                            <div className="mt-2">
                              <Model3DPreview spec={messageModels[msg.id]} />
                            </div>
                          )}
                          {messageMindMaps[msg.id] && (
                            <div className="mt-2">
                              <MindMapPreview spec={messageMindMaps[msg.id]} />
                            </div>
                          )}
                          {msg.quiz && (
                            <div className="mt-2">
                              <QuizGenerator spec={msg.quiz} />
                            </div>
                          )}
                          {messageProjects[msg.id] && (
                            <div className="mt-2 p-3 rounded-2xl border border-cyan-500/30 bg-cyan-500/5 space-y-2">
                              <div className="text-xs font-bold text-cyan-600 dark:text-cyan-300">
                                🌐 Website ready: {messageProjects[msg.id].title}
                              </div>
                              <iframe
                                title="Chat website preview"
                                sandbox="allow-scripts"
                                srcDoc={buildBundledSrcDoc(messageProjects[msg.id].files, messageProjects[msg.id].entryFile)}
                                className="w-full h-52 rounded-xl bg-white border border-slate-200 dark:border-white/10"
                              />
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveTab('features');
                                    setActiveFeature('autodev');
                                    setActiveProjectId(messageProjects[msg.id].id);
                                  }}
                                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white"
                                  style={{ backgroundColor: theme.accentColor }}
                                >
                                  Open in Auto Developer
                                </button>
                              </div>
                            </div>
                          )}
                        </>
                      ) : isGenerating && quizProgress && quizProgress.msgId === msg.id ? (
                        <QuizGenerationProgress
                          progress={quizProgress}
                          assistantName={identity.assistantName}
                        />
                      ) : (
                        <div className="aruu-shimmer flex items-center gap-2 text-xs text-slate-400 py-1 rounded-lg px-2">
                          <span className="inline-block w-2 h-2 rounded-full bg-pink-500 animate-bounce" />
                          <span>{identity.assistantName} is thinking...</span>
                        </div>
                      )}

                      {msg.sources && msg.sources.length > 0 && (
                        <div className="mt-3 pt-2 border-t border-slate-200 dark:border-white/10 text-xs space-y-1">
                          <div className="font-medium text-slate-500 dark:text-slate-400">
                            Web Sources
                          </div>
                          {msg.sources.map((src, sIdx) => (
                            <a
                              key={sIdx}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block truncate text-blue-500 hover:underline"
                            >
                              {src.title || src.url}
                            </a>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Message Meta & Actions */}
                    <div className="flex items-center gap-2 mt-1 px-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {theme.showTimestamps && (
                        <span className="tabular-nums">
                          {new Date(msg.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                      {!isUser && msg.providerUsed && (
                        <span>· {msg.providerUsed}</span>
                      )}
                      {!isUser && msg.content && (
                        <div className="flex flex-wrap items-center gap-1.5 ml-1">
                          <button
                            type="button"
                            onClick={() => handleExportMessagePdf(msg)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-pink-500/15 text-pink-600 dark:text-pink-300 hover:bg-pink-500/25 font-medium transition-colors"
                          >
                            <FileDown className="w-3 h-3" />
                            <span>{pdfNoticeId === msg.id ? 'PDF Saved' : 'Create PDF'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDownloadMessageAudio(msg)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-500/15 text-blue-600 dark:text-blue-300 hover:bg-blue-500/25 font-medium transition-colors"
                          >
                            <Download className="w-3 h-3" />
                            <span>{audioNoticeId === msg.id ? 'Audio Saved' : 'Make Audio'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => speakText(msg.content, msg.id)}
                            aria-label={speakingMsgId === msg.id ? 'Stop speaking' : 'Speak answer'}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg font-medium transition-colors ${
                              speakingMsgId === msg.id
                                ? 'bg-red-500/15 text-red-500 hover:bg-red-500/25'
                                : 'hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {speakingMsgId === msg.id ? (
                              <Square className="w-3.5 h-3.5" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                            <span>{speakingMsgId === msg.id ? 'Stop' : 'Speak'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(msg.content);
                              setCopiedId(msg.id);
                              setTimeout(() => setCopiedId(null), 1500);
                            }}
                            aria-label="Copy answer"
                            className="p-1 hover:text-slate-900 dark:hover:text-white"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          {copiedId === msg.id && <span className="text-pink-500">Copied</span>}

                          <button
                            type="button"
                            onClick={() => handleShareMessage(msg.content)}
                            aria-label="Share answer"
                            className="p-1 hover:text-slate-900 dark:hover:text-white"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                          </button>
                          {isLastAssistant && !isGenerating && (
                            <button
                              type="button"
                              onClick={handleRegenerate}
                              aria-label="Regenerate answer"
                              className="p-1 hover:text-slate-900 dark:hover:text-white"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Floating Scroll-to-Bottom / New Answer Button */}
        {showScrollDown && activeSession && activeSession.messages.length > 0 && (
          <button
            type="button"
            onClick={() => scrollToBottom(true)}
            aria-label="Scroll to latest answer"
            className="absolute left-1/2 -translate-x-1/2 bottom-3 z-20 inline-flex items-center gap-1.5 pl-3 pr-4 py-2 rounded-full text-xs font-semibold text-white shadow-lg border border-white/20 bg-slate-900/90 active:scale-95 transition-transform"
            style={{
              boxShadow: `0 6px 20px ${theme.primaryColor}55`,
            }}
          >
            <ArrowDown className="w-4 h-4" />
            <span>{isGenerating ? 'Answer aa raha hai — neeche dekhein' : 'Latest answer'}</span>
          </button>
        )}
        </div>

        {/* Error Banner */}
        {errorMsg && (
          <div className="mx-2 sm:mx-4 md:mx-8 mb-1.5 px-3 py-2 rounded-xl border border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-300 text-xs flex items-center justify-between gap-2">
            <span className="min-w-0 break-words">{errorMsg}</span>
            <span className="flex items-center gap-2 shrink-0">
              {/tts|voice|audio|speak/i.test(errorMsg) && (
                <button
                  type="button"
                  onClick={() => {
                    const native = (
                      window as unknown as { AruuNative?: { openTtsSettings?: () => string } }
                    ).AruuNative;
                    native?.openTtsSettings?.();
                  }}
                  className="px-2 py-1 rounded-lg border border-red-500/40 font-semibold"
                >
                  TTS Settings
                </button>
              )}
              <button type="button" onClick={() => setErrorMsg(null)} aria-label="Dismiss error">
                <X className="w-4 h-4" />
              </button>
            </span>
          </div>
        )}

        {/* Composer */}
        <div className="shrink-0 px-2 sm:px-4 md:px-8 pb-2 pt-1.5 border-t border-slate-200 dark:border-white/10 bg-white/75 dark:bg-[#0a0a13]/85 backdrop-blur-md">
          {attachments.length > 0 && (
            <div className="max-w-4xl mx-auto flex flex-wrap gap-2 mb-2">
              {attachments.map((att, i) => (
                <div
                  key={i}
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-pink-500/30 bg-pink-500/10 text-xs"
                >
                  {att.previewUrl ? (
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      className="w-7 h-7 rounded-lg object-cover border border-white/20"
                    />
                  ) : (
                    <FileText className="w-4 h-4 text-purple-500 shrink-0" />
                  )}
                  <span className="max-w-[150px] truncate font-medium">{att.name}</span>
                  <span className="text-[10px] uppercase opacity-70">
                    {att.kind === 'image' ? 'Photo' : 'PDF'}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${att.name}`}
                    onClick={() =>
                      setAttachments((prev) => prev.filter((_, idx) => idx !== i))
                    }
                    className="p-0.5 hover:text-red-500"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="max-w-4xl mx-auto space-y-1.5">
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleFileChange}
              className="hidden"
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />
            <input
              ref={pdfInputRef}
              type="file"
              accept=".pdf,application/pdf"
              multiple
              onChange={handleFileChange}
              className="hidden"
            />

            <textarea
              ref={composerRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onPaste={handlePasteFiles}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder={`Message ${identity.assistantName}, paste a Photo, or attach a PDF...`}
              className="w-full min-h-[44px] max-h-40 px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm leading-relaxed text-slate-900 dark:text-white focus:outline-none focus:border-pink-500 resize-none overflow-y-auto"
            />

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                aria-label="Upload Photo"
                className="min-h-[44px] px-2.5 sm:px-3 rounded-xl border border-slate-200 dark:border-white/10 flex items-center justify-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-pink-500/50 hover:bg-pink-500/10 shrink-0"
              >
                <ImagePlus className="w-4 h-4 text-pink-500" />
                <span className="hidden sm:inline">Photo</span>
              </button>

              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                aria-label="Take Photo with Camera"
                className="min-h-[44px] px-2.5 sm:px-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 flex items-center justify-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 shrink-0"
              >
                <Camera className="w-4 h-4 text-emerald-500" />
                <span className="hidden sm:inline">Camera</span>
              </button>

              <button
                type="button"
                onClick={() => pdfInputRef.current?.click()}
                aria-label="Upload PDF"
                className="min-h-[44px] px-2.5 sm:px-3 rounded-xl border border-slate-200 dark:border-white/10 flex items-center justify-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-purple-500/50 hover:bg-purple-500/10 shrink-0"
              >
                <FileText className="w-4 h-4 text-purple-500" />
                <span className="hidden sm:inline">PDF</span>
              </button>

              <button
                type="button"
                onClick={() => setVoiceOrbOpen(true)}
                aria-label="Open Voice Orb Assistant"
                className="min-h-[44px] min-w-[44px] rounded-xl border border-pink-500/40 bg-pink-500/10 flex items-center justify-center text-pink-500 hover:bg-pink-500/20 shrink-0"
              >
                <Mic className="w-4 h-4" />
              </button>

              <div className="ml-auto flex items-center gap-2">
                {isGenerating ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    aria-label="Stop generation"
                    className="min-h-[44px] px-4 rounded-xl bg-red-600 text-white font-medium text-sm flex items-center gap-1.5 shrink-0"
                  >
                    <Square className="w-4 h-4" />
                    Stop
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => sendMessage()}
                    disabled={!input.trim() && attachments.length === 0}
                    aria-label="Send message"
                    className="aruu-gradient-flow min-h-[44px] px-4 rounded-xl text-white font-medium text-sm flex items-center gap-1.5 shrink-0 disabled:opacity-40 transition-opacity"
                    style={{
                      background: `linear-gradient(135deg, ${theme.primaryColor}, ${theme.secondaryColor})`,
                    }}
                  >
                    <Send className="w-4 h-4" />
                    Send
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <VoiceOrbModal open={voiceOrbOpen} onClose={() => setVoiceOrbOpen(false)} />
    </div>
  );
};
