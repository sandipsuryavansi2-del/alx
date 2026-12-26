# ARUU AI

This repository contains the ARUU AI project in two parts:

- **`ARUU-AI-Android-App/`** — Android app (Kotlin + Jetpack Compose + WebView). The web app is bundled offline inside the APK (via `WebViewAssetLoader`), so the app works without internet for the visuals; AI features need internet and a Gemini API key.
- **`web/`** — the web app source (React + TypeScript + Vite).

## Android app

Build (requires Android SDK):

```bash
cd ARUU-AI-Android-App
./gradlew assembleDebug
```

The debug APK is produced in `app/build/outputs/apk/debug/`.

## Web app

```bash
cd web
npm install
npm run dev      # dev server
npm run build    # production build (dist/)
```

AI features (`/api/ai/*`) use a dev server (`server.ts`) and need a Gemini API key (see `.env.example`).
