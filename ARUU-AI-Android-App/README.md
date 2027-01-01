# ARUU AI — Android App (v1.0.37)

ARUU AI web app ka poora Android Studio project (Kotlin + Jetpack Compose + WebView).
Web app ka production build (`dist`) APK ke andar bundle hai, is liye app bina internet ke bhi
open hoti hai (AI features ke liye internet chahiye). Web ke saare features Android par kaam karte hain:

| Feature | Android implementation |
|---|---|
| **AI Chat** (Gemini built-in + streaming SSE) | Native Kotlin `AiEndpoints` → Gemini Interactions API, SSE stream bridge ke zariye |
| **Free Test** (17 government exams ke full mock, section & topic tests; Hindi/English/Hinglish) | `/api/ai/chat` batched streaming JSON-schema question generation + AI-generated inline SVG diagrams (Venn diagram, figures, mirror/water image, seating, blood relation), per-exam saved tests, zero-repeat question bank, timer, palette, negative-marking score, analysis & review web app me (localStorage) |
| **Voice Assistant / Voice Studio** (STT + TTS, Hindi/English voices) | Native Android `SpeechRecognizer` + `TextToSpeech` (Web Speech API shim) |
| **TinyASR Studio** (on-device speech-to-text: live mic + audio/video files + audio download) | Official TinyASR WebAssembly (`assets/tinyasr/*.wasm`, Apache-2.0) in Web Workers; AudioWorklet 16 kHz mic capture (`getUserMedia` → runtime `RECORD_AUDIO`); tinylid auto language detection; 37 models downloaded once from HuggingFace/GitHub mirror & cached in Cache Storage; WAV/original downloads via MediaStore |
| **Auto Developer** (project generate, live preview, ZIP import, fix) | `/api/ai/generate-project` + `/api/ai/fix-project` native port (markers + JSON schema) |
| **PDF Maker / PDF AI** (text extract, summary, chat) | `/api/ai/analyze-pdf` (Gemini file input) + web PDF engine |
| **Image Analyzer** | `/api/ai/analyze-image` (vision input) |
| **Link Analyzer** | `/api/ai/analyze-url` (`url_context` tool + sources, SSRF-safe URL check) |
| **Art / SVG Generator** | `/api/ai/generate-art` (SVG clean + preview) |
| **Features Hub** (Phone Control, Pets, Snow, etc.) | Torch, volume, brightness, app-open via native bridge; pets/snow web UI |
| **Settings** (providers: OpenRouter, Groq, OpenAI, Anthropic, DeepSeek, custom, local) | `/api/providers/proxy` + `/api/providers/models` native proxy (OpenAI/Anthropic/custom formats, streaming) |
| **Model tester** (Gemini text / audio TTS / embedding) | `/api/ai/test-gemini-model` native |
| **Exports** (Web ZIP + Android Studio ZIP) | Bundled `assets/exports/web-source.zip` & `android-template.zip` |
| **Downloads** (audio WAV, SVG, JSON, ZIP…) | Native MediaStore download → `Downloads/ARUU AI/` |
| **File picker** (PDF, images, ZIP import, JSON) | `onShowFileChooser` + Activity Result (multi-select supported) |
| **Clipboard, external links** | Native bridge |

---

## 1. App kaise banayein (Build steps)

**Requirements**
- Android Studio **Ladybug (2024.2.1) ya us se naya** (AGP 8.7.2, Kotlin 2.0.21)
- JDK 17 (Android Studio ka embedded JDK kaafi hai)
- Android SDK Platform **35** + Build-Tools (Gradle khud download kar lega)

**Steps**
1. ZIP ko extract karein → folder `ARUU-AI-Android-App`.
2. Android Studio → **Open** → `ARUU-AI-Android-App` folder select karein.
3. Gradle sync hone dein (pehli baar internet chahiye, dependencies download hongi).
4. Menu → **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
   - Ya terminal se: `./gradlew assembleDebug` (Windows: `gradlew.bat assembleDebug`)
   - Debug APK yahan milegi: `app/build/outputs/apk/debug/app-debug.apk`
   - Release (signed) ke liye Android Studio me apni keystore configure karein: **Build → Generate Signed App Bundle / APK**.
5. APK ko phone par install karein (Unknown sources / Install unknown apps allow karein).

> Note: Is project ko sandbox me Android SDK 35 + Gradle 8.9 ke sath compile karke debug APK verify ki gayi hai
> (`assembleDebug`, package `com.aruu.ai.app`, versionName `1.0.37`). Sath me ready-to-install debug APK
> (`ARUU-AI-v1.0.37-debug.apk`) bhi alag se di gayi hai — sirf install karke test karna ho to wahi use karein.
> Play Store / release ke liye Android Studio me apni signing key ke sath **Generate Signed APK** karein.
> (Release R8 build is sandbox ki limited memory par complete nahi hua; ProGuard keep rules `proguard-rules.pro` me mojood hain.)

---

## 2. Pehli baar app kholne par (First run)

App kholte hi **ARUU AI Setup** screen aayegi:

- **Gemini API Key** (built-in default provider ke liye zaroori): free key yahan se lein →
  https://aistudio.google.com/app/apikey
  Key sirf aapke phone par encrypted storage (`EncryptedSharedPreferences`, AES-256) me save hoti hai.
- **Custom Backend URL** (optional): agar aapne ARUU AI ka Node server (`server.ts`) kahin deploy kiya hai
  to URL daal dein. Phir har `/api/*` request us server par forward hogi (streaming waisi hi rahegi).
  Khali chhodne par app ka native Kotlin AI engine use hoga.
- **Save & Start** dabayein. Baad me key/backend badalne ke liye web app ke header me **⚙ (gear)** button
  ya app ke setup screen se badal sakte hain.
- **Skip for now**: agar aap Gemini use nahi karna chahte, to skip karke web ke **Settings** tab me
  OpenRouter / Groq / OpenAI / Anthropic / DeepSeek / custom provider ki apni API key daal sakte hain.
  Ye requests native proxy ke through jati hain, is liye browser CORS ka masla nahi aata.

---

## 3. Project structure

```
ARUU-AI-Android-App/
├── settings.gradle.kts, build.gradle.kts, gradle.properties
├── gradlew, gradlew.bat, gradle/wrapper/
└── app/
    ├── build.gradle.kts, proguard-rules.pro
    └── src/main/
        ├── AndroidManifest.xml
        ├── assets/
        │   ├── index.html, assets/…, src/assets/images/…   ← web app ka production build (dist)
        │   ├── aruu/shim.js                                 ← document-start JS shim
        │   ├── tinyasr/                                     ← TinyASR wasm runtime + LICENSE-tinyasr.txt (Apache-2.0)
        │   └── exports/web-source.zip, android-template.zip ← Export ZIP features
        ├── res/                                            ← icons, theme, strings
        └── java/com/aruu/ai/app/
            ├── MainActivity.kt          Compose host + WebView + file chooser + permissions
            ├── config/SecureConfig.kt   Encrypted API key / backend URL storage
            ├── bridge/AruuBridge.kt     @JavascriptInterface (window.AruuNative)
            ├── ui/SetupScreen.kt        First-run / Settings screen (Compose)
            ├── voice/NativeTts.kt       Android TextToSpeech ↔ speechSynthesis shim
            ├── voice/NativeSpeech.kt    Android SpeechRecognizer ↔ SpeechRecognition shim
            └── net/
                ├── NetCore.kt           OkHttp client, streaming NetSink, RequestHandle
                ├── GeminiApi.kt         Gemini Interactions API (SSE + non-stream + output parsing)
                ├── AiEndpoints.kt       /api/ai/* ka native port (prompts/schemas server.ts se)
                ├── ProviderProxy.kt     /api/providers/proxy & /models (OpenAI/Anthropic/custom)
                └── AruuApiRouter.kt     /api/* router + external fetch proxy + exports
```

### Kaam kaise karta hai

1. Web build `https://appassets.androidplatform.net/index.html` se load hota hai (`WebViewAssetLoader`
   assets ko serve karta hai) — is liye secure origin milta hai aur WebCrypto / localStorage / blobs sab kaam karte hain.
2. `aruu/shim.js` document-start par inject hota hai aur ye cheezein native bridge se replace karta hai:
   - `fetch()` → `/api/*` native router ko, baaki cross-origin requests (provider `local` endpoint etc.)
     native OkHttp proxy ko (CORS-free, streaming SSE support, AbortController support).
   - `speechSynthesis` / `SpeechSynthesisUtterance` → Android TTS.
   - `SpeechRecognition` / `webkitSpeechRecognition` → Android SpeechRecognizer (runtime mic permission maangta hai).
   - `getUserMedia({audio:true})` (TinyASR mic recording) → WebView `onPermissionRequest` runtime `RECORD_AUDIO` permission maang kar grant karta hai.
   - Blob/data downloads (`<a download>`, `URL.createObjectURL`) → `Downloads/ARUU AI/` me save.
   - `navigator.clipboard.writeText`, `window.open` external links.
3. Header me inject hone wala **⚙ gear button** native settings screen kholta hai.

---

## 4. Permissions

| Permission | Kyun |
|---|---|
| `INTERNET` | AI API calls, providers, fonts |
| `RECORD_AUDIO` | Voice input (Assistant, Voice Studio) aur TinyASR Studio mic recording — runtime par maanga jata hai |
| `WRITE_EXTERNAL_STORAGE` (maxSdk 28) | Purane Android par downloads |
| Torch / volume / brightness / apps | Features Hub → Phone Control (best-effort; brightness ke liye system "Modify system settings" chahiye ho sakta hai) |

---

## 5. Zaroori notes / limitations

- **Fonts ab offline bundled hain** (`assets/fonts/*.woff2`) — app kholte hi fonts load hote hain, Google Fonts par wait nahi karna padta.
- **TTS / Speech Recognition** phone ke installed engines par depend karte hain (Google Speech Services / Google TTS).
  Agar koi engine na ho to Voice features error dikha sakte hain — Play Store se "Speech Recognition & Synthesis" aur
  "Google" app update karein.
- **TinyASR Studio:** speech engine (WASM + Silero VAD + tinylid) app me bundled hai, lekin 37 speech models (~30–38 MB each, gzip) size ki wajah se APK me nahi hain — pehli baar kisi model ko use karne par internet chahiye (HuggingFace `TelegramMessenger/TinyASR`, fallback GitHub raw), phir wo device ke Cache Storage me save rehta hai aur offline chalta hai. Live mic ke liye updated Android System WebView (WebAssembly + AudioWorklet + DecompressionStream) chahiye; purane WebView par saaf error message dikhta hai. Audio processing poori tarah device par hoti hai — koi audio server par nahi jata.
- **TinyASR downloads:** recording ka 16 kHz mono WAV aur uploaded file ka WAV/original file `Downloads/ARUU AI` me save hote hain. Android WebView bridge se bahut badi files (original > ~50 MB, WAV > ~80 MB) memory safe limit ki wajah se refuse hoti hain aur message dikhata hai.
- **Phone Control** me Recents key / Do Not Disturb / kuch system actions third-party apps ke liye Android block karta hai;
  wahan app log me saaf reason dikhata hai.
- **Release build** ProGuard/R8 enabled hai; bridge class aur OkHttp ke keep rules `proguard-rules.pro` me hain.
- Export ka **"Android Studio ZIP"** feature original starter template (`server/androidTemplate.ts`) hi deta hai,
  jaisa web version deta tha. Is app ka apna full source code aapke paas ye project hai.
- API keys web ke Settings me AES-GCM se encrypt hoti hain aur Gemini key native encrypted prefs me.

## 6. Version

- Package: `com.aruu.ai.app` · Label: **ARUU AI** · versionName `1.0.37` (versionCode 38)
- v1.0.37: **TinyASR Studio — On-device Speech to Text + Audio Download** — (1) Naya **TinyASR Studio** (Features Hub → TinyASR Studio, aur Special Voice Assistant me "TinyASR Studio" tab) official TinyASR WebAssembly engine (single-thread, offline runtime) par chalta hai — audio processing poori tarah device par hoti hai, koi audio server par nahi jata. (2) **Live recording:** mic se bolte hi transcript live banta hai (committed words + live partial tail); auto mode me **tinylid** bhasha pehchan kar sahi model khud chunta hai aur zarurat par ab tak ki recording ko naye model me replay karta hai. 37 speech models (English, Hindi, Marathi, Urdu, Bengali, Tamil, Telugu, Gujarati, Punjabi, Arabic, Chinese, Spanish, French, German, Russian, Japanese, Korean, Turkish, aur zyada) manual dropdown se bhi choose ho sakte hain, har model ke andar language/script variant (jaise Hindi Devanagari / Marathi Devanagari / Urdu). (3) **Audio/video file transcription:** file choose karo ya card par drag & drop — Web Audio se 16 kHz mono me decode hoke transcribe hoti hai, progress % aur realtime speed ke saath; auto mode me tinylid pehle language detect karta hai (short/unsure audio par likeliest known language ya saved language). (4) **Audio download:** har recording ka exact 16 kHz mono 16-bit WAV "Save audio (WAV)" se download hota hai (browser me file download, Android app me `Downloads/ARUU AI`); uploaded file ke liye 16 kHz WAV aur original audio/video file — dono download ho sakti hain. Transcript me kisi bhi word par click karo to audio wahin se play hota hai aur bolta hua word highlight rehta hai; Copy, TXT aur SRT subtitles download bhi hain. (5) Models pehli baar use par HuggingFace (`TelegramMessenger/TinyASR`) se download hote hain (GitHub raw fallback), live progress ke saath, aur Cache Storage me save ho jate hain — agla use offline. Engine WASM (`tinyasr.wasm` / `tinyasr-relaxed.wasm` relaxed-SIMD fallback) aur Apache-2.0 license app me bundled hain; "Model cache clear karo" button bhi hai. (6) Android WebView ab `getUserMedia` mic permission popup properly maangta hai (runtime `RECORD_AUDIO` request, camera ke saath sequential) aur mic se silence aane par processed-audio fallback + input status dikhata hai. Baaki saare existing features waise hi kaam karte hain.
- v1.0.36: **Reasoning Diagrams — Venn diagram & figure questions me actual diagram** — (1) Free Test ke Reasoning (aur Maths/geometry) questions me jahan figure/diagram ki zarurat hoti hai, wahan ab **actual diagram** aata hai — AI question ke saath inline **SVG diagram** generate karta hai aur app use question card + options + result review me render karti hai. (2) **Venn Diagram** questions me hamesha actual Venn diagram (circles + labels/numbers) hota hai; **seating arrangement, blood relation/family tree, direction sense, mirror image, water image, paper folding/cutting, figure series, counting/embedded/hidden figures, dice/cube, geometry/graph** jaise questions ke liye bhi diagram banta hai; figure-based options (mirror image, figure series, odd figure) ke liye option diagrams (`optionDiagrams`) bante hain. (3) Local validation: agar koi question figure/आकृति/Venn diagram maang raha hai lekin usme valid diagram nahi hai, to wo question **reject** hota hai aur AI se feedback ke saath dobara generate karwaya jata hai — is liye diagram ke bina aisa question aata hi nahi. Purani saved papers ke diagram-less figure questions par \"naya Fresh test generate karo\" notice dikhta hai. (4) Diagrams sanitized SVG hain (scripts/event handlers/external links strip) aur offline `<img>` data URL se render hote hain — internet ke bina bhi dikhte hain, dark mode me bhi readable. Generation output token limit 16384 kiya gaya taaki 10 questions + diagrams poore aayein.
- v1.0.35: **Free Test upgrade — Saved Tests per exam + Zero Repeat Questions** — (1) Har exam section (jaise **SSC GD**) me ab **Saved Tests** list dikhti hai: us exam ke saare generated Full Mock, Section Test aur Topic Test papers (title, mode, language, questions, date, last score) ke saath **Resume Test** (chalu test), **Result dekho** (submitted score), aur **Test start karo / Dobara attempt karo**. Home ke exam card par bhi "N saved" badge dikhta hai, is liye GD test generate hone ke baad hamesha SSC GD section me save milta hai (app restart ke baad bhi, localStorage). (2) Naya test generate karne par **purane kisi bhi test ka question repeat nahi hota** — har generated question normalized key ke saath localStorage seen-ledger me save hota hai; naye paper me AI ko pehle ke questions ki avoid-list di jati hai aur locally duplicate/purane questions reject hoke shortfall retry se fresh questions liye jate hain. Purane saved papers (v1.0.34 tak ke) auto backfill hote hain. (3) Sab exams/modes par apply: Full Mock, Section Test, Topic Test, aur Result se "New Fresh Mock" — sab me purane questions avoid hote hain; Section aur Topic tests ke liye bhi ab **Fresh Section Test banao / Fresh Topic Test banao** buttons hain (jab saved test pehle se ho).
- v1.0.34: **Free Test — Sarkari Exam Mock Tests** — naya main **Free Test** tab (mobile bottom nav me bhi) jisme government exam search (Hindi/English/Hinglish, jaise "पुलिस", "रेलवे", "ssc gd", "bank clerk") + 17 exams ke exact patterns: SSC CGL Tier 1, SSC CHSL Tier 1, SSC GD Constable CBT (80 Q / 160 marks / 60 min / −0.25), SSC MTS Session 1, RRB NTPC CBT 1 & 2, RRB Group D, RRB ALP CBT 1, IBPS PO/Clerk Prelims, SBI PO Prelims, UPSC CSE GS Paper 1 & CSAT Paper 2, MPSC Rajyaseva Paper I & II, Maharashtra Police Constable, CTET Paper 1. Har exam ka **Full Mock** (exam pattern jitne questions, utna time, utne marks, wahi negative marking, live progress "X/N ready" + kitna baki), **Section Test**, aur **Topic Test** (10/20/25 Q) banao — language English / Hindi / Hinglish. AI questions batches me parallel generate hote hain (`gemini-3.5-flash-lite`, minimal thinking, strict JSON schema, streaming) with duplicate-check, shortfall retry, fallback aur partial-paper retry. Test me deadline-based timer (app band karke wapas aao to resume), question palette (answered/marked/visited), Mark for Review, Clear Response, Prev/Save & Next, time khatam par auto-submit; har answer localStorage me save. Submit ke baad score (negative marking ke sath), percentage, accuracy, attempt/time, break-even % aur smart analysis; section-wise performance bars, weak topics, aur **galat questions ka full review** (tumhara answer vs correct answer + detailed solution + short trick), filters (All/Wrong/Correct/Skipped/Marked), **Retry Wrong Questions**, **Practice Skipped**, **Retry Same Mock**, **New Fresh Mock** (paper cache se instant), aur attempt history/delete.
- v1.0.33: **Fast Quiz + Voice Assistant Fix + Study Mode Settings** — (1) Quiz ab `gemini-3.5-flash-lite` + `thinking_level: minimal` + strict JSON schema par chalta hai (pehle slow `gemini-4-hydrogen` free-text tha, is liye late + repair call). Quiz bante waqt live progress dikhta hai: kitne questions ready / kitne baki, elapsed seconds, gradient progress bar; stream fail ho to non-stream aur format repair fallback. Naya built-in **Fast Quiz Master** chat skill (pre-enabled, sab exam/subject/type cover, original question + similar-type, max 12 per batch) + ek-click "Fast Quiz" quick prompt (empty chat me). (2) Study Mode ab **Settings → Study Mode & Fast Quiz** me ON/OFF switch hai (persisted `aruu_study_mode_v1`); AI Chat ke upar wala green Study Mode banner aur duplicate toolbar/More buttons hata diye — reading space aur zyada. (3) Voice Assistant fixes: voice-intent ab lite + minimal thinking (fast reply, direct short `chat_answer`), requests par timeout, TTS stuck-state watchdog + mic loop auto-recovery, `ERROR_RECOGNIZER_BUSY` ko permission-denied samajhne wala bug fix (mic ab permanently stop nahi hota), native SpeechRecognizer start timeout + silence tuning, native TTS export ab live speech ko cut nahi karta (serialized WAV export queue), TTS engine errors/watchdog se queue recover, Voice Studio bhi fast lite model + concise answers + real mic error messages, aur tab chhodne par mic/TTS cleanup. (4) Android bridge + web server `/api/ai/chat` ab `generationConfig` (thinking_level/max_output_tokens) aur `responseFormat` schema safely pass karte hain, streaming me missing deltas ka completed-interaction text fallback, aur model fallback par thinking level auto-adjust. (5) Quiz regenerate par purane answers reset hote hain + multiple bug fixes.
- v1.0.32: **Quiz raw text fix + clickable options + reading space** — Study Mode/quiz request ab pehle direct structured JSON quiz generate karta hai (raw text question list nahi), phir bhi fail ho to plain-text/Hindi format parser (`(a)`, `© c`, `12।`, answer key) raw MCQs ko clickable quiz card me convert karta hai + repair pass. Quiz card me Study tab default hai jisme saare questions ek saath dikhte hain aur har option clickable radio-style hai (click par turant CORRECT/WRONG + solution + shortcut + retry); Practice/Practice one-by-one optional, Exam Mode ka result dashboard + review wired, Answers tab alag. Quiz ab chat history me persist hota hai. Mobile reading space: AI Chat toolbar ek compact row + Tools panel (saare features safe), chhota auto-grow composer, slim header/nav, wider bubbles, aur quiz card par **Focus** full-screen reading mode.
- v1.0.31: **Quiz Study Mode + clickable answers + pasted-question support** — AI Chat header me special "Study Mode" toggle: on karte hi koi bhi question/topic/pasted question bhejo, AI usi type ke questions bana kar clickable Study Mode quiz deta hai (radio options, click par turant CORRECT/WRONG + solution + shortcut). Quiz card me ab Study Mode default hai (Practice/Exam/Show Answers bhi), aur pasted question detect ho kar similar-type questions generate hote hain.
- v1.0.30: **Smart Quiz Generator under AI Assistant** — AI Chat me quiz command detect hota hai (jaise "SSC GD Maths ke 20 questions banao"), AI se JSON quiz banata hai; QuizGenerator view message ke andar aata hai (Practice Mode: ek question at a time, select A-D, lock, CORRECT/WRONG, solution + shortcut; Exam Mode: full paper, timer, submit, result dashboard; Show Answers se poora answer key). Support all Indian exams/subjects, Hindi/English/Hinglish commands. **Teenon Visual FX bugs ka real fix + polish** — (1) **AI Animation:** generation ab dedicated animation-only system prompt use karta hai (pehle Auto Developer ka website/game prompt override kar raha tha, is liye cards/navbar/HUD buttons wali website banti thi); final preview par watchdog verify karta hai (blank / frozen / rAF-stall / website-UI detect) aur zarurat par khud Auto-Fix chalata hai (max 2 baar) + manual Auto-Fix button. (2) **AR Skull & X-Ray Hand:** mirrored cheek landmark dx ki wajah se `atan2 ≈ ±π` ho kar skull 180° ulta ho jata tha — ab visual-x se sort karke roll hamesha ±90° ke andar rehta hai, skull art (cranium, sockets, nose cavity, teeth arch, jaw, cheekbones, scanlines, hologram sweep) naya aur face landmarks par locked, hand bones (metacarpals + phalanges + knuckle arch) anatomical; detection loop ab face/hand ko stagger karta hai aur camera 640×480 hai, jisse overlay ~8-12 fps se ~30 fps tak smooth. (3) **Anime & Sketch Studio:** naya local (offline) Anime engine — edge-preserving bilateral smoothing + XDoG/Sobel clean ink lineart + cel-band posterization + vibrant anime grading + skin lift/highlights; Anime ab default style hai, PNG/WebM drawing-process export ke saath; Pencil/Charcoal/Edge/Color Art sab pehle jaise.
- v1.0.28: **AI Animation Studio** (Features → Visual FX → AI Animation, aur AI Chat empty screen se direct shortcut) — AI chat me jo bolo uske hisaab se AI live code (HTML/CSS/JS Canvas/WebGL) stream karta hai, wahi code neeche live dikhta hai aur upar animation ka live preview chalti hai (Split / Preview / Code views, fullscreen, replay, copy, HTML download, Auto Developer me save, follow-up changes ke liye chat, 8 preset prompts jaise Sakura Tree, Anime Aura, 3D Galaxy, Fireworks, DNA Helix, Lotus, Cyberpunk City, Butterfly Garden; Gemini fail ho to enabled external providers par fallback). **Fixes:** AI Chat history drawer ab app launch par auto-open nahi hota; Particle Tree ka unwanted heading "3D Particle Tree — Grow Your Imagination" hata diya aur tree ka shape improve kiya (chhota thick trunk, root flare, dense umbrella canopy, glowing moss tufts, zyada falling petals).
- v1.0.27: Visual FX Studio (Features → Visual FX) — teenon viral video effects app ke andar offline: (1) 3D Sakura particle tree (seed → branches → leaves → bloom, Auto Seasons green/winter/autumn/sakura, falling petals, touch orbit/zoom, PNG), (2) AR Skull & X-Ray Hand Camera (MediaPipe offline face + hand landmarks, neon skull mask, 21-point skeleton hands, sci-fi HUD, photo upload fallback, PNG capture + WebM recording), (3) Sketch → Color Art Studio me Color Illustration style + Drawing Process animation (paper → pencil → shading → color wash → final, line boil, flipbook pages, WebM export).
- v1.0.26: Bugfix — mobile history drawer backdrop + empty chat cleanup, Voice Assistant TTS reply reliable (cancel ke baad delayed speak).
- v1.0.25: AI Chat me website banao → live preview + Open in Auto Developer, Super Search, Project selector (ChatGPT jaisa), dono skill scopes chat me, mobile History, 3D model + Mind Map inline, aur Mind Map AI tab.
- v1.0.24: Export ZIP section sab jagah se hata; skills do alag scopes (Auto Developer / AI Chat) + 600 tak import; AI Chat me "3d model bna do" ke liye live WebGL 3D preview (drag, PNG download).
- v1.0.23: Bottom nav me Auto Developer + PDF Maker dono, Auto Developer me App Code/Android Project ZIP export card, aur GitHub Copilot Skills (awesome-copilot) auto-import preset.
- v1.0.22: Bottom nav me PDF Maker ki jagah Auto Developer, aur enabled skills AI Chat + Auto Developer (generate, auto-fix, assistant) dono me inject hoti hain.
- v1.0.21: Skills injection fix — har enabled skill ka excerpt prompt me jata hai (ek badi skill baaki ko block nahi karti), Code Agent me "Skills loaded" + prompt preview + step log.
- v1.0.20: MCP tool arguments auto-fill connect ke baad bhi, required-hint, Auto-fill button, aur lambi tool description collapse (ab arguments box hamesha visible).
- v1.0.19: MCP tool select par example arguments auto-fill + required args validation, aur coding skills ke liye quick GitHub presets (Anthropic/NVIDIA skills) import.
- v1.0.18: Hosted MCP servers (DeepWiki, Context7) bina Termux ke "Add & Connect" se chal jate hain; local servers ke liye supergateway command catalog me hai.
- v1.0.17: MCP & Skills tab — free MCP servers catalog (GitHub links + commands), MCP server add/connect/tool-call, GitHub se SKILL.md import, aur enabled skills Code Agent me inject hoti hain.
- v1.0.16: TTS export devices ke liye free online TTS fallback (Google voice endpoint se asli speech → decoded WAV), taake Make Audio har phone par kaam kare.
- v1.0.15: Auto Developer me futuristic website design rules, aur preview me "Open in Chrome" (loopback localhost server se generated site Chrome me khulti hai).
- v1.0.14: TTS/Speak fixes (engine busy-state clear, best voice chunna, engine settings button, actionable errors), toolbar overlap fix, premium chat animations (message entrance, shimmer, gradient flow), aur styled PDF output + summary/answer PDF export.
- v1.0.13: Voice Download Fix (Phase 1) — "Make Audio"/WAV export ab real Android TTS se banta hai (fake tone nahi), Hindi/English, speed/pitch support, chunked base64 transfer, aur TTS errors properly handle hote hain.
- v1.0.12: Auto Developer preview bada + collapsible console, Sketch Studio (photo se live pencil/charcoal/edge sketch), 4 naye hologram orbs, Futuristic/Simple UI style toggle + Holo theme, aur Code Agent (generate → test → auto-fix loop).
- v1.0.11: Voice hands-free continuous conversation (auto-restart listening, stop words), voice se screen actions (tap/type/scroll/global), kisi bhi app ko naam se open, aur island tap se app open.
- v1.0.10: Screen Access & RGB Island panel Settings me bhi add, aur Features → Phone Control me shared panel.
- v1.0.9: Screen Access (AccessibilityService) se screen read + tap/type/global actions, RGB Dynamic Island foreground overlay (color on/off), voice se alarm/music/YouTube/Google/ChatGPT actions, aur Notes ke liye shayari share flow.
- v1.0.8: Chat message Speak ab toggle hai (Speak → Stop), speech cancel par proper end event, aur purane builds me dikh rahi toolbar comment line hat gayi.
- v1.0.7: AI Chat screen bada + compact toolbar, PDF upload par summary auto-read aloud + Read Summary/Copy + Enter-to-ask, Auto Developer me project ZIP drag-drop import, aur naye ambient animations (Snow Storm, Autumn Leaves, Heart Rain) with reduced-motion fix.
- v1.0.6: Gemini high-demand/limit handling — automatic retry with backoff, 60s cooldown ke baad dusre provider par switch, Auto Developer me fallback readiness hint.
- v1.0.5: AI Chat composer bada + Camera button (system camera se live photo capture karke chat me attach), photo/PDF/mic actions alag row me.
- v1.0.4: Free AI APIs Directory & Live Test Lab — 10 free-tier providers ke GET models link, automatic model detection, 1-tap live test, aur "Save as Provider"/"Use in Builder" actions.
- v1.0.3: Custom API fixes — models ka automatic detect + auto-select, base URL se endpoint auto-fill, API key optional, clean upstream error messages, aur browser-compatible request headers.
- v1.0.2: Auto Developer fixes — sandboxed preview me localStorage/alert shims, mobile viewport + touch-friendly game preview, AI Auto-Fix fallback parsing, empty-file protection, aur streaming recovery.
- v1.0.1: Mobile toolbar/overflow fixes, auto-scroll + scroll-to-bottom button while answers stream, offline fonts, streaming/WebView performance optimizations, native WebView recovery + safe keyboard insets.
- minSdk 26 (Android 8.0+) · targetSdk/compileSdk 35
