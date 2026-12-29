import React, { useMemo, useRef, useState } from 'react';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import {
  ArrowDown,
  ArrowUp,
  BookMarked,
  Download,
  FilePlus2,
  FileText,
  Highlighter,
  Layers,
  Pause,
  Play,
  RotateCw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { useAruuCore } from '../context/AruuContext';
import { createWavBlobFromTextCadence, triggerDownload } from '../utils/audioWav';
import { synthesizeSpeech, ttsResultToBlob } from '../utils/ttsAudio';
import { generateStyledPdf } from '../utils/styledPdf';
import { SafeMarkdown } from './SafeMarkdown';

type PdfToolMode = 'create' | 'images' | 'merge' | 'organize' | 'ai-reader';

interface ExtractedParagraph {
  id: number;
  lang: string;
  text: string;
}

interface PageItem {
  originalIndex: number;
  rotation: number;
}

type HighlightColor = 'none' | 'pink' | 'yellow' | 'blue' | 'green';

export const PdfMakerView: React.FC = () => {
  const { theme, setOrbSpeaking } = useAruuCore();

  const [tool, setTool] = useState<PdfToolMode>('ai-reader');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Create PDF from text
  const [pdfTitle, setPdfTitle] = useState('ARUU AI Study Notes');
  const [pdfBody, setPdfBody] = useState(
    'Write or paste your document text here.\n\nYou can create clean multi-line PDF files directly on your device without external servers.'
  );

  // Images to PDF
  const [imageFiles, setImageFiles] = useState<Array<{ name: string; dataUrl: string; type: string }>>([]);

  // Merge PDFs
  const [mergeFiles, setMergeFiles] = useState<Array<{ name: string; bytes: ArrayBuffer }>>([]);

  // Organize PDF pages
  const [orgPdfBytes, setOrgPdfBytes] = useState<ArrayBuffer | null>(null);
  const [orgPdfName, setOrgPdfName] = useState('');
  const [orgPages, setOrgPages] = useState<PageItem[]>([]);

  // AI PDF Reader & Multi-Voice Narrator
  const [readerPdfBase64, setReaderPdfBase64] = useState('');
  const [readerPdfName, setReaderPdfName] = useState('');
  const [readerLoading, setReaderLoading] = useState(false);
  const [docTitle, setDocTitle] = useState('');
  const [docSummary, setDocSummary] = useState('');
  const [docKeyPoints, setDocKeyPoints] = useState<string[]>([]);
  const [paragraphs, setParagraphs] = useState<ExtractedParagraph[]>([]);
  const [pdfSearch, setPdfSearch] = useState('');
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiAnswer, setAiAnswer] = useState('');
  const [translateTarget, setTranslateTarget] = useState<'Hindi' | 'Hinglish' | 'English'>('Hindi');
  const [highlights, setHighlights] = useState<Record<number, HighlightColor>>({});
  const [underlines, setUnderlines] = useState<Record<number, boolean>>({});
  const [bookmarks, setBookmarks] = useState<Record<number, boolean>>({});
  const [notes, setNotes] = useState<Record<number, string>>({});

  // Multi-Voice PDF Narrator state
  const [voiceChoice, setVoiceChoice] = useState<'auto' | 'hi-female' | 'hi-male' | 'en-female' | 'en-male'>('auto');
  const [readSpeed, setReadSpeed] = useState(1.0);
  const [activeParaIdx, setActiveParaIdx] = useState<number | null>(null);
  const [lastSavedIdx, setLastSavedIdx] = useState<number>(0);
  const [isReading, setIsReading] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const stopReadingRef = useRef(false);

  const handleCreateTextPdf = async () => {
    if (!pdfBody.trim()) {
      setStatusMsg('PDF banane ke liye pehle text likho.');
      return;
    }
    try {
      await generateStyledPdf({
        title: pdfTitle || 'Untitled Document',
        subtitle: 'Created with ARUU AI PDF Maker',
        content: pdfBody,
        primaryHex: theme.primaryColor,
        accentHex: theme.accentColor,
        filename: `${(pdfTitle || 'document').replace(/\s+/g, '-').toLowerCase()}.pdf`,
      });
      setStatusMsg('Styled PDF created and downloaded.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'PDF creation failed');
    }
  };

  const handleImagesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        setImageFiles((prev) => [
          ...prev,
          { name: file.name, dataUrl: String(reader.result || ''), type: file.type },
        ]);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const handleConvertImagesToPdf = async () => {
    if (imageFiles.length === 0) return;
    const doc = await PDFDocument.create();
    for (const img of imageFiles) {
      const bytes = await fetch(img.dataUrl).then((r) => r.arrayBuffer());
      const embedded = img.type.includes('png')
        ? await doc.embedPng(bytes)
        : await doc.embedJpg(bytes);
      const page = doc.addPage([595, 842]);
      const scale = Math.min(515 / embedded.width, 760 / embedded.height, 1);
      const w = embedded.width * scale;
      const h = embedded.height * scale;
      page.drawImage(embedded, {
        x: (595 - w) / 2,
        y: (842 - h) / 2,
        width: w,
        height: h,
      });
    }
    const bytes = await doc.save();
    triggerDownload(
      new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
      'aruu-images-bundle.pdf'
    );
    setStatusMsg(`Converted ${imageFiles.length} image(s) into PDF.`);
  };

  const handleMergeSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    for (const f of files) {
      const buf = await f.arrayBuffer();
      setMergeFiles((prev) => [...prev, { name: f.name, bytes: buf }]);
    }
    e.target.value = '';
  };

  const handleMergeDownload = async () => {
    if (mergeFiles.length < 2) return;
    const merged = await PDFDocument.create();
    for (const item of mergeFiles) {
      const src = await PDFDocument.load(item.bytes);
      const copied = await merged.copyPages(src, src.getPageIndices());
      copied.forEach((p) => merged.addPage(p));
    }
    const bytes = await merged.save();
    triggerDownload(
      new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
      'aruu-merged.pdf'
    );
    setStatusMsg(`Merged ${mergeFiles.length} PDF files.`);
  };

  const handleOrganizeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const doc = await PDFDocument.load(buf);
    setOrgPdfBytes(buf);
    setOrgPdfName(file.name);
    setOrgPages(doc.getPageIndices().map((idx) => ({ originalIndex: idx, rotation: 0 })));
    e.target.value = '';
  };

  const handleExportOrganizedPdf = async () => {
    if (!orgPdfBytes || orgPages.length === 0) return;
    const src = await PDFDocument.load(orgPdfBytes);
    const out = await PDFDocument.create();
    for (const item of orgPages) {
      const [copied] = await out.copyPages(src, [item.originalIndex]);
      if (item.rotation !== 0) {
        copied.setRotation(degrees(item.rotation));
      }
      out.addPage(copied);
    }
    const bytes = await out.save();
    triggerDownload(
      new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
      `edited-${orgPdfName || 'document.pdf'}`
    );
    setStatusMsg('Exported reorganized/rotated PDF.');
  };

  const handleReaderPdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setReaderPdfName(file.name);
    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = String(reader.result || '').split(',')[1] || '';
      setReaderPdfBase64(base64);
      setReaderLoading(true);
      setStatusMsg('Extracting PDF paragraphs & summary with AI...');
      try {
        const resp = await fetch('/api/ai/analyze-pdf', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ base64Pdf: base64, task: 'extract' }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Failed to read PDF');
        setDocTitle(data.title || file.name);
        setDocSummary(data.summary || '');
        setDocKeyPoints(data.keyPoints || []);
        setParagraphs(data.paragraphs || []);
        setLastSavedIdx(0);
        setStatusMsg('PDF loaded into AI Reader & Multi-Voice Narrator.');
        // Directly read the summary aloud after extraction.
        if (data.summary) {
          window.setTimeout(() => speakSummary(String(data.summary)), 450);
        }
      } catch (err) {
        setStatusMsg(err instanceof Error ? err.message : 'PDF extraction error');
      } finally {
        setReaderLoading(false);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const runPdfAiTask = async (task: 'summarize' | 'explain' | 'questions' | 'translate' | 'qa') => {
    if (!readerPdfBase64 || readerLoading) return;
    setReaderLoading(true);
    try {
      const resp = await fetch('/api/ai/analyze-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          base64Pdf: readerPdfBase64,
          task,
          question: aiQuestion,
          targetLanguage: translateTarget,
        }),
      });
      const data = await resp.json();
      setAiAnswer(data.result || data.error || '');
    } catch (err) {
      setAiAnswer(err instanceof Error ? err.message : 'PDF AI task failed');
    } finally {
      setReaderLoading(false);
    }
  };

  const speakParagraphAt = (index: number) => {
    if (!('speechSynthesis' in window) || index >= paragraphs.length) {
      setIsReading(false);
      setActiveParaIdx(null);
      setOrbSpeaking(false);
      return;
    }
    if (stopReadingRef.current) return;

    const para = paragraphs[index];
    setActiveParaIdx(index);
    setLastSavedIdx(index);

    const utter = new SpeechSynthesisUtterance(para.text);
    const hasDevanagari = /[\u0900-\u097F]/.test(para.text) || para.lang === 'hi';
    if (voiceChoice === 'hi-female') {
      utter.lang = 'hi-IN';
      utter.pitch = 1.15;
    } else if (voiceChoice === 'hi-male') {
      utter.lang = 'hi-IN';
      utter.pitch = 0.85;
    } else if (voiceChoice === 'en-female') {
      utter.lang = 'en-US';
      utter.pitch = 1.14;
    } else if (voiceChoice === 'en-male') {
      utter.lang = 'en-IN';
      utter.pitch = 0.86;
    } else {
      utter.lang = hasDevanagari ? 'hi-IN' : 'en-IN';
      utter.pitch = 1.0;
    }
    utter.rate = readSpeed;

    utter.onstart = () => setOrbSpeaking(true);
    utter.onend = () => {
      if (!stopReadingRef.current) {
        speakParagraphAt(index + 1);
      } else {
        setOrbSpeaking(false);
      }
    };
    utter.onerror = () => {
      setIsReading(false);
      setOrbSpeaking(false);
    };

    window.speechSynthesis.speak(utter);
  };

  const startNarration = (startIndex = 0) => {
    if (paragraphs.length === 0) return;
    window.speechSynthesis.cancel();
    stopReadingRef.current = false;
    setIsReading(true);
    setIsPaused(false);
    speakParagraphAt(startIndex);
  };

  const stopNarration = () => {
    stopReadingRef.current = true;
    window.speechSynthesis.cancel();
    setIsReading(false);
    setIsPaused(false);
    setActiveParaIdx(null);
    setOrbSpeaking(false);
  };

  /** Reads the AI summary (and key points) aloud using the selected voice. */
  const speakSummary = (summaryOverride?: string) => {
    const summary = (summaryOverride ?? docSummary).trim();
    const text = [summary, ...docKeyPoints].filter(Boolean).join('. ');
    if (!text || !('speechSynthesis' in window)) return;
    stopNarration();
    const utter = new SpeechSynthesisUtterance(text);
    const hasDevanagari = /[\u0900-\u097F]/.test(text);
    if (voiceChoice === 'hi-female' || voiceChoice === 'hi-male') utter.lang = 'hi-IN';
    else if (voiceChoice === 'en-female' || voiceChoice === 'en-male') utter.lang = 'en-US';
    else utter.lang = hasDevanagari ? 'hi-IN' : 'en-IN';
    utter.rate = readSpeed;
    utter.onstart = () => setOrbSpeaking(true);
    utter.onend = () => setOrbSpeaking(false);
    utter.onerror = () => setOrbSpeaking(false);
    window.speechSynthesis.speak(utter);
  };

  const handleDownloadPdfNarration = async () => {
    const fullText = paragraphs.map((p) => p.text).join(' ');
    if (!fullText.trim()) return;
    const lang =
      voiceChoice.startsWith('hi') || /[\u0900-\u097F]/.test(fullText) ? 'hi-IN' : 'en-IN';
    try {
      setStatusMsg('Rendering real TTS narration audio...');
      const result = await synthesizeSpeech(fullText, lang, readSpeed, 1);
      triggerDownload(
        ttsResultToBlob(result),
        `${(docTitle || 'pdf-narration').replace(/\s+/g, '-').toLowerCase()}.wav`
      );
      setStatusMsg('Narration WAV downloaded.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Narration export failed');
    }
  };

  const filteredParagraphs = useMemo(() => {
    const q = pdfSearch.trim().toLowerCase();
    if (!q) return paragraphs;
    return paragraphs.filter((p) => p.text.toLowerCase().includes(q));
  }, [paragraphs, pdfSearch]);

  return (
    <div className="h-full w-full max-w-full overflow-y-auto overflow-x-hidden p-4 md:p-6 space-y-5">
      {/* Tool Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {[
            { id: 'ai-reader', label: 'AI Reader & Voice Narrator', icon: <Volume2 className="w-4 h-4" /> },
            { id: 'create', label: 'Text to PDF', icon: <FilePlus2 className="w-4 h-4" /> },
            { id: 'images', label: 'Images to PDF', icon: <FileText className="w-4 h-4" /> },
            { id: 'merge', label: 'Merge PDFs', icon: <Layers className="w-4 h-4" /> },
            { id: 'organize', label: 'Split / Rotate / Order', icon: <RotateCw className="w-4 h-4" /> },
          ].map((t) => {
            const active = tool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTool(t.id as PdfToolMode)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap border transition-colors ${
                  active
                    ? 'text-white border-transparent'
                    : 'bg-white/80 dark:bg-white/[0.03] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300'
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
                {t.label}
              </button>
            );
          })}
        </div>
        {statusMsg && <span className="text-xs text-pink-500 font-medium">{statusMsg}</span>}
      </div>

      {/* 1. AI PDF Reader & Multi-Voice Reader */}
      {tool === 'ai-reader' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">PDF Multi-Voice Reader & Annotator</h2>
                  <p className="text-xs text-slate-500">
                    Listen in Hindi/English voices with live paragraph highlighting, bookmarks, and notes.
                  </p>
                </div>
                <label
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer inline-flex items-center gap-1.5"
                  style={{ backgroundColor: theme.primaryColor }}
                >
                  <Upload className="w-4 h-4" />
                  {readerLoading ? 'Reading PDF...' : 'Upload PDF'}
                  <input type="file" accept="application/pdf" onChange={handleReaderPdfUpload} className="hidden" />
                </label>
              </div>

              {/* Voice Narration Bar */}
              <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10">
                <select
                  aria-label="PDF Reader Voice"
                  value={voiceChoice}
                  onChange={(e) => setVoiceChoice(e.target.value as typeof voiceChoice)}
                  className="px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10"
                >
                  <option value="auto">Auto (Hindi + English)</option>
                  <option value="hi-female">Hindi Female</option>
                  <option value="hi-male">Hindi Male</option>
                  <option value="en-female">English Female</option>
                  <option value="en-male">English Male</option>
                </select>

                <select
                  aria-label="Reading Speed"
                  value={readSpeed}
                  onChange={(e) => setReadSpeed(Number(e.target.value))}
                  className="px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10"
                >
                  <option value={0.75}>0.75x</option>
                  <option value={1}>1.0x</option>
                  <option value={1.25}>1.25x</option>
                  <option value={1.5}>1.5x</option>
                  <option value={1.75}>1.75x</option>
                </select>

                <button
                  type="button"
                  disabled={paragraphs.length === 0}
                  onClick={() => startNarration(lastSavedIdx)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <Play className="w-3.5 h-3.5" />
                  {lastSavedIdx > 0 ? `Continue (#${lastSavedIdx + 1})` : 'Read PDF'}
                </button>

                {isReading && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (isPaused) {
                          window.speechSynthesis.resume();
                          setIsPaused(false);
                        } else {
                          window.speechSynthesis.pause();
                          setIsPaused(true);
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-xs border border-slate-300 dark:border-white/15 inline-flex items-center gap-1"
                    >
                      {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                      {isPaused ? 'Resume' : 'Pause'}
                    </button>
                    <button
                      type="button"
                      onClick={stopNarration}
                      className="px-2.5 py-1.5 rounded-lg text-xs bg-red-600 text-white inline-flex items-center gap-1"
                    >
                      <Square className="w-3.5 h-3.5" /> Stop
                    </button>
                  </>
                )}

                <button
                  type="button"
                  disabled={!docSummary}
                  onClick={() => speakSummary()}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium border border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-300 inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <Volume2 className="w-3.5 h-3.5" /> Summary
                </button>

                <button
                  type="button"
                  disabled={paragraphs.length === 0}
                  onClick={handleDownloadPdfNarration}
                  className="ml-auto px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-white/15 inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" /> Export WAV
                </button>
              </div>

              {paragraphs.length > 0 && (
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={pdfSearch}
                    onChange={(e) => setPdfSearch(e.target.value)}
                    placeholder="Search PDF text..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
                  />
                </div>
              )}

              {/* Paragraphs Reader */}
              {paragraphs.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  Upload any PDF document to read paragraphs, highlight in multiple colors, add notes, and listen in Hindi or English voices.
                </div>
              ) : (
                <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {docTitle || readerPdfName}
                  </div>
                  {filteredParagraphs.map((para, idx) => {
                    const isSpoken = activeParaIdx === idx;
                    const hl = highlights[para.id] || 'none';
                    const hlClass =
                      hl === 'pink'
                        ? 'bg-pink-500/20 border-pink-500/40'
                        : hl === 'yellow'
                          ? 'bg-amber-400/20 border-amber-400/40'
                          : hl === 'blue'
                            ? 'bg-blue-500/20 border-blue-500/40'
                            : hl === 'green'
                              ? 'bg-emerald-500/20 border-emerald-500/40'
                              : 'border-slate-200 dark:border-white/10';
                    return (
                      <div
                        key={para.id}
                        className={`p-3.5 rounded-xl border transition-all ${hlClass} ${
                          isSpoken ? 'ring-2 ring-pink-500 shadow-lg' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5 text-[11px] text-slate-500">
                          <span>Paragraph {idx + 1} · {para.lang.toUpperCase()}</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startNarration(idx)}
                              title="Read from this paragraph"
                              className="px-2 py-0.5 rounded bg-pink-500/15 text-pink-500 font-medium"
                            >
                              Speak
                            </button>
                            {(['pink', 'yellow', 'blue', 'green'] as HighlightColor[]).map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() =>
                                  setHighlights((prev) => ({
                                    ...prev,
                                    [para.id]: prev[para.id] === c ? 'none' : c,
                                  }))
                                }
                                aria-label={`Highlight ${c}`}
                                className="p-1 rounded hover:bg-white/10"
                              >
                                <Highlighter
                                  className="w-3 h-3"
                                  style={{
                                    color:
                                      c === 'pink'
                                        ? '#ec4899'
                                        : c === 'yellow'
                                          ? '#f59e0b'
                                          : c === 'blue'
                                            ? '#3b82f6'
                                            : '#10b981',
                                  }}
                                />
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() =>
                                setUnderlines((u) => ({ ...u, [para.id]: !u[para.id] }))
                              }
                              className="px-1.5 py-0.5 rounded text-[10px] underline"
                            >
                              U
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setBookmarks((b) => ({ ...b, [para.id]: !b[para.id] }))
                              }
                              aria-label="Bookmark paragraph"
                              className={bookmarks[para.id] ? 'text-amber-400' : ''}
                            >
                              <BookMarked className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <p
                          className={`text-sm leading-relaxed ${
                            underlines[para.id] ? 'underline decoration-pink-500/60' : ''
                          }`}
                        >
                          {para.text}
                        </p>

                        <input
                          type="text"
                          value={notes[para.id] || ''}
                          onChange={(e) =>
                            setNotes((n) => ({ ...n, [para.id]: e.target.value }))
                          }
                          placeholder="Add note for this paragraph..."
                          className="mt-2 w-full px-2.5 py-1 rounded-lg text-xs bg-white/50 dark:bg-black/20 border border-slate-200 dark:border-white/10"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right: AI PDF Assistant */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-pink-500" />
              <h3 className="text-sm font-bold">AI PDF Study Assistant</h3>
            </div>

            {docSummary && (
              <div className="p-3 rounded-xl bg-slate-100 dark:bg-white/5 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold">Quick Summary</div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => speakSummary()}
                      className="px-2 py-0.5 rounded-lg border border-sky-500/40 text-sky-600 dark:text-sky-300 font-medium"
                    >
                      Read Aloud
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void generateStyledPdf({
                          title: docTitle || 'PDF Summary',
                          subtitle: 'AI Summary · ARUU PDF Reader',
                          content: [docSummary, ...docKeyPoints.map((k) => `- ${k}`)]
                            .filter(Boolean)
                            .join('\n\n'),
                          primaryHex: theme.primaryColor,
                          accentHex: theme.accentColor,
                          filename: 'aruu-pdf-summary.pdf',
                        });
                      }}
                      className="px-2 py-0.5 rounded-lg border border-pink-500/40 text-pink-600 dark:text-pink-300 font-medium"
                    >
                      Save PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(
                          [docSummary, ...docKeyPoints].filter(Boolean).join('\n')
                        );
                      }}
                      className="px-2 py-0.5 rounded-lg border border-slate-300 dark:border-white/15 font-medium"
                    >
                      Copy
                    </button>
                  </div>
                </div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{docSummary}</p>
                {docKeyPoints.length > 0 && (
                  <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                    {docKeyPoints.map((kp, i) => (
                      <li key={i}>{kp}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!readerPdfBase64 || readerLoading}
                onClick={() => runPdfAiTask('summarize')}
                className="px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 disabled:opacity-40"
              >
                Full Summary
              </button>
              <button
                type="button"
                disabled={!readerPdfBase64 || readerLoading}
                onClick={() => runPdfAiTask('explain')}
                className="px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 disabled:opacity-40"
              >
                Explain Difficult Parts
              </button>
              <button
                type="button"
                disabled={!readerPdfBase64 || readerLoading}
                onClick={() => runPdfAiTask('questions')}
                className="px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 disabled:opacity-40"
              >
                Study Questions
              </button>
            </div>

            <div className="flex gap-2">
              <select
                value={translateTarget}
                onChange={(e) => setTranslateTarget(e.target.value as typeof translateTarget)}
                className="px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              >
                <option value="Hindi" className="bg-white dark:bg-slate-900">Translate to Hindi</option>
                <option value="Hinglish" className="bg-white dark:bg-slate-900">Translate to Hinglish</option>
                <option value="English" className="bg-white dark:bg-slate-900">Translate to English</option>
              </select>
              <button
                type="button"
                disabled={!readerPdfBase64 || readerLoading}
                onClick={() => runPdfAiTask('translate')}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white disabled:opacity-40"
                style={{ backgroundColor: theme.accentColor }}
              >
                Translate PDF
              </button>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={aiQuestion}
                onChange={(e) => setAiQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && aiQuestion.trim() && !readerLoading) {
                    e.preventDefault();
                    void runPdfAiTask('qa');
                  }
                }}
                placeholder="Ask a question about this PDF..."
                className="flex-1 px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
              />
              <button
                type="button"
                disabled={!readerPdfBase64 || !aiQuestion.trim() || readerLoading}
                onClick={() => runPdfAiTask('qa')}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white disabled:opacity-40"
                style={{ backgroundColor: theme.primaryColor }}
              >
                Ask
              </button>
            </div>

            {aiAnswer && (
              <div className="space-y-2">
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-black/20 text-xs max-h-80 overflow-y-auto">
                  <SafeMarkdown text={aiAnswer} />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void generateStyledPdf({
                      title: 'AI PDF Answer',
                      subtitle: docTitle || readerPdfName || 'ARUU PDF Assistant',
                      content: aiAnswer,
                      primaryHex: theme.primaryColor,
                      accentHex: theme.accentColor,
                      filename: 'aruu-pdf-answer.pdf',
                    });
                  }}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold text-white"
                  style={{ backgroundColor: theme.primaryColor }}
                >
                  Save Answer as PDF
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. Create PDF from Text */}
      {tool === 'create' && (
        <div className="max-w-3xl rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-5 space-y-4">
          <h2 className="text-lg font-bold">Create PDF from Text</h2>
          <input
            type="text"
            value={pdfTitle}
            onChange={(e) => setPdfTitle(e.target.value)}
            placeholder="Document Title"
            className="w-full px-4 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
          />
          <textarea
            rows={10}
            value={pdfBody}
            onChange={(e) => setPdfBody(e.target.value)}
            className="w-full p-4 rounded-xl text-sm bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
          />
          <button
            type="button"
            onClick={handleCreateTextPdf}
            className="px-5 py-2.5 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-2"
            style={{ backgroundColor: theme.primaryColor }}
          >
            <Download className="w-4 h-4" /> Generate & Download PDF
          </button>
        </div>
      )}

      {/* 3. Images to PDF */}
      {tool === 'images' && (
        <div className="max-w-3xl rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-5 space-y-4">
          <h2 className="text-lg font-bold">Multiple Images to PDF</h2>
          <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white cursor-pointer" style={{ backgroundColor: theme.primaryColor }}>
            <Upload className="w-4 h-4" /> Select PNG / JPG Images
            <input type="file" accept="image/png,image/jpeg" multiple onChange={handleImagesSelected} className="hidden" />
          </label>
          {imageFiles.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {imageFiles.map((img, i) => (
                <div key={i} className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-white/10">
                  <img src={img.dataUrl} alt={img.name} className="w-full h-28 object-cover" />
                  <button
                    type="button"
                    onClick={() => setImageFiles((p) => p.filter((_, idx) => idx !== i))}
                    className="absolute top-1 right-1 p-1 rounded-full bg-black/70 text-white"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <button
            type="button"
            disabled={imageFiles.length === 0}
            onClick={handleConvertImagesToPdf}
            className="px-5 py-2.5 rounded-xl text-xs font-semibold text-white disabled:opacity-40"
            style={{ backgroundColor: theme.accentColor }}
          >
            Build Multi-Page PDF ({imageFiles.length} images)
          </button>
        </div>
      )}

      {/* 4. Merge PDFs */}
      {tool === 'merge' && (
        <div className="max-w-3xl rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-5 space-y-4">
          <h2 className="text-lg font-bold">Merge Multiple PDFs</h2>
          <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white cursor-pointer" style={{ backgroundColor: theme.primaryColor }}>
            <Upload className="w-4 h-4" /> Add PDF Files
            <input type="file" accept="application/pdf" multiple onChange={handleMergeSelect} className="hidden" />
          </label>
          <div className="space-y-2">
            {mergeFiles.map((f, i) => (
              <div key={i} className="flex items-center justify-between px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs">
                <span>{i + 1}. {f.name}</span>
                <button
                  type="button"
                  onClick={() => setMergeFiles((p) => p.filter((_, idx) => idx !== i))}
                  className="text-red-500"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            disabled={mergeFiles.length < 2}
            onClick={handleMergeDownload}
            className="px-5 py-2.5 rounded-xl text-xs font-semibold text-white disabled:opacity-40"
            style={{ backgroundColor: theme.accentColor }}
          >
            Merge & Download PDF
          </button>
        </div>
      )}

      {/* 5. Organize / Split / Delete / Rotate Pages */}
      {tool === 'organize' && (
        <div className="max-w-3xl rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-5 space-y-4">
          <h2 className="text-lg font-bold">Split, Rearrange, Rotate & Delete Pages</h2>
          <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white cursor-pointer" style={{ backgroundColor: theme.primaryColor }}>
            <Upload className="w-4 h-4" /> Load PDF to Edit
            <input type="file" accept="application/pdf" onChange={handleOrganizeUpload} className="hidden" />
          </label>

          {orgPages.length > 0 && (
            <div className="space-y-2">
              {orgPages.map((pg, idx) => (
                <div key={idx} className="flex items-center justify-between px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs">
                  <span>
                    Page #{pg.originalIndex + 1} · Rotation {pg.rotation}°
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() =>
                        setOrgPages((prev) => {
                          const copy = [...prev];
                          [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                          return copy;
                        })
                      }
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 disabled:opacity-30"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === orgPages.length - 1}
                      onClick={() =>
                        setOrgPages((prev) => {
                          const copy = [...prev];
                          [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                          return copy;
                        })
                      }
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 disabled:opacity-30"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setOrgPages((prev) =>
                          prev.map((p, i) =>
                            i === idx ? { ...p, rotation: (p.rotation + 90) % 360 } : p
                          )
                        )
                      }
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={orgPages.length <= 1}
                      onClick={() => setOrgPages((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 rounded-lg text-red-500 border border-slate-200 dark:border-white/10 disabled:opacity-30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            disabled={orgPages.length === 0}
            onClick={handleExportOrganizedPdf}
            className="px-5 py-2.5 rounded-xl text-xs font-semibold text-white disabled:opacity-40"
            style={{ backgroundColor: theme.accentColor }}
          >
            Export Edited / Split PDF
          </button>
        </div>
      )}
    </div>
  );
};
