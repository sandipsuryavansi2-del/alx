package com.aruu.ai.app.voice

import android.content.Context
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Base64
import java.io.File
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

/**
 * Native Android TextToSpeech backed implementation of the web's
 * `speechSynthesis.speak()` calls (Voice Studio, Assistant auto-read,
 * Auto Developer voice replies and PDF narration).
 *
 * Live speech and WAV export ("Save clip") are serialized on the same TTS
 * engine: an export never interrupts an utterance that is currently playing,
 * and new speech waits for an in-flight export to finish. A watchdog recovers
 * if a device TTS engine forgets to fire onDone/onError, so the voice loop
 * can never stay stuck.
 */
class NativeTts(
    context: Context,
    private val onEvent: (id: String, type: String) -> Unit,
    private val onFileEvent: (id: String, base64: String?, mime: String?, error: String?) -> Unit =
        { _, _, _, _ -> }
) {
    private val appContext = context.applicationContext
    private val synthRequests = ConcurrentHashMap<String, File>()

    private data class Utter(
        val id: String,
        val text: String,
        val lang: String,
        val rate: Float,
        val pitch: Float,
        val volume: Float
    )

    private data class ExportRequest(
        val id: String,
        val text: String,
        val lang: String,
        val rate: Double,
        val pitch: Double
    )

    private val main = Handler(Looper.getMainLooper())
    private val queue = ArrayDeque<Utter>()
    private val exportQueue = ArrayDeque<ExportRequest>()
    private val ignoredIds = HashSet<String>()
    private var current: Utter? = null
    private var tts: TextToSpeech? = null
    private var ready = false
    private var initFailed = false
    private var paused = false
    private var exporting = false
    private var watchdog: Runnable? = null

    init {
        main.post {
            try {
                tts = TextToSpeech(context.applicationContext) { status ->
                    main.post {
                        if (status == TextToSpeech.SUCCESS) {
                            ready = true
                            configureListener()
                            playNext()
                            runNextExport()
                        } else {
                            initFailed = true
                            failAll()
                        }
                    }
                }
            } catch (e: Exception) {
                initFailed = true
                failAll()
            }
        }
    }

    private fun configureListener() {
        tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {
                if (utteranceId == null || ignoredIds.contains(utteranceId)) return
                main.post {
                    if (!ignoredIds.contains(utteranceId) && current?.id == utteranceId) {
                        onEvent(utteranceId, "start")
                    }
                }
            }

            override fun onDone(utteranceId: String?) {
                if (utteranceId == null) return
                val exportFile = synthRequests.remove(utteranceId)
                if (exportFile != null) {
                    main.post {
                        exporting = false
                        finishExport(utteranceId, exportFile)
                        playNext()
                        runNextExport()
                    }
                    return
                }
                if (ignoredIds.contains(utteranceId)) return
                main.post {
                    if (ignoredIds.contains(utteranceId)) return@post
                    if (current?.id == utteranceId) {
                        current = null
                        cancelWatchdog()
                        onEvent(utteranceId, "end")
                        playNext()
                        runNextExport()
                    }
                }
            }

            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String?) {
                handleError(utteranceId)
            }

            override fun onError(utteranceId: String?, errorCode: Int) {
                handleError(utteranceId)
            }

            override fun onStop(utteranceId: String?, interrupted: Boolean) {
                if (utteranceId == null) return
                val exportFile = synthRequests.remove(utteranceId)
                if (exportFile != null) {
                    // Export was interrupted (e.g. engine shutdown) — report and unblock queue.
                    main.post {
                        exporting = false
                        exportFile.delete()
                        onFileEvent(utteranceId, null, null, "TTS export was stopped")
                        playNext()
                        runNextExport()
                    }
                }
            }
        })
    }

    private fun handleError(utteranceId: String?) {
        if (utteranceId == null) return
        val exportFile = synthRequests.remove(utteranceId)
        if (exportFile != null) {
            main.post {
                exporting = false
                exportFile.delete()
                onFileEvent(utteranceId, null, null, "TTS synthesis failed")
                playNext()
                runNextExport()
            }
            return
        }
        if (ignoredIds.contains(utteranceId)) return
        main.post {
            if (ignoredIds.contains(utteranceId)) return@post
            if (current?.id == utteranceId) {
                current = null
                cancelWatchdog()
                onEvent(utteranceId, "error")
                playNext()
                runNextExport()
            }
        }
    }

    private fun failAll() {
        cancelWatchdog()
        val pending = mutableListOf<Utter>()
        current?.let { pending.add(it) }
        pending.addAll(queue)
        current = null
        queue.clear()
        for (u in pending) onEvent(u.id, "error")
        while (exportQueue.isNotEmpty()) {
            val req = exportQueue.removeFirst()
            onFileEvent(req.id, null, null, "Text-to-Speech engine is not available. Phone settings me TTS engine check karo.")
        }
        for (id in synthRequests.keys.toList()) {
            val file = synthRequests.remove(id) ?: continue
            file.delete()
            exporting = false
            onFileEvent(id, null, null, "Text-to-Speech engine is not available. Phone settings me TTS engine check karo.")
        }
    }

    private fun applyLanguage(engine: TextToSpeech, lang: String) {
        val locale = Locale.forLanguageTag(lang)
        val langResult = engine.setLanguage(locale)
        if (langResult == TextToSpeech.LANG_MISSING_DATA || langResult == TextToSpeech.LANG_NOT_SUPPORTED) {
            // Fall back progressively: Hindi -> India English -> US English
            if (lang.startsWith("hi", ignoreCase = true)) {
                val fallback = engine.setLanguage(Locale("en", "IN"))
                if (fallback == TextToSpeech.LANG_MISSING_DATA || fallback == TextToSpeech.LANG_NOT_SUPPORTED) {
                    engine.setLanguage(Locale.US)
                }
            } else {
                engine.setLanguage(Locale.US)
            }
        }
    }

    private fun cancelWatchdog() {
        watchdog?.let { main.removeCallbacks(it) }
        watchdog = null
    }

    private fun armWatchdog(u: Utter) {
        cancelWatchdog()
        val budget = minOf(120000L, maxOf(9000L, u.text.length * 220L + 6000L))
        val runnable = Runnable {
            if (current?.id == u.id) {
                // Engine never delivered onDone/onError — recover instead of freezing the queue.
                current = null
                watchdog = null
                try {
                    tts?.stop()
                } catch (_: Exception) {
                }
                onEvent(u.id, "end")
                playNext()
                runNextExport()
            }
        }
        watchdog = runnable
        main.postDelayed(runnable, budget)
    }

    /**
     * Queues real spoken audio for WAV export. Runs only when live speech is
     * idle so it never cuts off an utterance that is currently playing.
     */
    fun synthesizeToFile(id: String, text: String, lang: String, rate: Double, pitch: Double) {
        main.post {
            if (text.isBlank()) {
                onFileEvent(id, null, null, "Nothing to speak")
                return@post
            }
            if (initFailed) {
                onFileEvent(id, null, null, "Text-to-Speech engine is not available. Phone settings me TTS engine check karo.")
                return@post
            }
            exportQueue.addLast(ExportRequest(id, text, lang, rate, pitch))
            runNextExport()
        }
    }

    private fun runNextExport() {
        if (exporting || !ready || initFailed || current != null || queue.isNotEmpty()) return
        val req = exportQueue.removeFirstOrNull() ?: return
        val engine = tts
        if (engine == null) {
            onFileEvent(req.id, null, null, "Text-to-Speech engine is not available.")
            runNextExport()
            return
        }
        exporting = true
        var file: File? = null
        try {
            val dir = File(appContext.cacheDir, "tts-export").apply { mkdirs() }
            val outFile = File(dir, "aruu-tts-${System.currentTimeMillis()}-${System.nanoTime()}.wav")
            file = outFile
            synthRequests[req.id] = outFile
            val targetLang = req.lang.ifBlank { "en-IN" }
            applyLanguage(engine, targetLang)
            // Prefer the best installed voice for this language.
            try {
                val language = Locale.forLanguageTag(targetLang).language
                val bestVoice = engine.voices
                    ?.filter { it.locale.language.equals(language, ignoreCase = true) }
                    ?.maxByOrNull { it.quality }
                if (bestVoice != null) engine.voice = bestVoice
            } catch (_: Exception) {
            }
            engine.setSpeechRate(req.rate.toFloat().coerceIn(0.1f, 4.0f))
            engine.setPitch(req.pitch.toFloat().coerceIn(0.1f, 2.0f))
            var result = engine.synthesizeToFile(req.text, Bundle(), outFile, req.id)
            if (result != TextToSpeech.SUCCESS) {
                // Retry with the engine's default voice (some engines reject explicit voices).
                try {
                    engine.voice = engine.defaultVoice
                } catch (_: Exception) {
                }
                result = engine.synthesizeToFile(req.text, Bundle(), outFile, req.id)
            }
            if (result != TextToSpeech.SUCCESS) {
                synthRequests.remove(req.id)
                outFile.delete()
                exporting = false
                onFileEvent(
                    req.id,
                    null,
                    null,
                    "TTS engine file export support nahi karta. Settings → Text-to-speech me 'Speech Services by Google' select karo, ya sirf Speak use karo."
                )
                runNextExport()
            }
        } catch (e: Exception) {
            synthRequests.remove(req.id)
            try {
                file?.delete()
            } catch (_: Exception) {
            }
            exporting = false
            onFileEvent(req.id, null, null, e.message ?: "TTS export failed")
            runNextExport()
        }
    }

    /** Engine/voice diagnostics shown in the UI. */
    fun engineInfo(): String {
        val engine = tts ?: return "TTS engine unavailable"
        return try {
            val voices = engine.voices?.size ?: 0
            val langs = engine.availableLanguages
                ?.map { it.toLanguageTag() }
                ?.distinct()
                ?.take(12)
                ?.joinToString(", ")
                .orEmpty()
            "Voices: $voices" + if (langs.isNotEmpty()) " · Languages: $langs" else ""
        } catch (e: Exception) {
            "TTS info unavailable"
        }
    }

    private fun finishExport(id: String, file: File) {
        try {
            val bytes = file.readBytes()
            file.delete()
            if (bytes.isEmpty()) {
                onFileEvent(id, null, null, "TTS returned empty audio")
                return
            }
            onFileEvent(id, Base64.encodeToString(bytes, Base64.NO_WRAP), "audio/wav", null)
        } catch (e: Exception) {
            onFileEvent(id, null, null, e.message ?: "Could not read TTS audio")
        }
    }

    fun speak(id: String, text: String, lang: String, rate: Double, pitch: Double, volume: Double) {
        val utter = Utter(
            id = id,
            text = text,
            lang = lang.ifBlank { "en-IN" },
            rate = rate.toFloat().coerceIn(0.1f, 4.0f),
            pitch = pitch.toFloat().coerceIn(0.1f, 2.0f),
            volume = volume.toFloat().coerceIn(0.0f, 1.0f)
        )
        main.post {
            if (initFailed) {
                onEvent(id, "error")
                return@post
            }
            queue.addLast(utter)
            playNext()
        }
    }

    private fun playNext() {
        if (!ready || paused || current != null || exporting) return
        val next = queue.removeFirstOrNull() ?: return
        val engine = tts ?: run {
            onEvent(next.id, "error")
            return
        }
        ignoredIds.remove(next.id)
        current = next
        try {
            applyLanguage(engine, next.lang)
            engine.setSpeechRate(next.rate)
            engine.setPitch(next.pitch)
            val params = Bundle()
            params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, next.volume)
            val queued = engine.speak(next.text, TextToSpeech.QUEUE_FLUSH, params, next.id)
            if (queued != TextToSpeech.SUCCESS) {
                ignoredIds.add(next.id)
                current = null
                cancelWatchdog()
                onEvent(next.id, "error")
                playNext()
                runNextExport()
                return
            }
            armWatchdog(next)
        } catch (e: Exception) {
            ignoredIds.add(next.id)
            current = null
            cancelWatchdog()
            onEvent(next.id, "error")
            playNext()
            runNextExport()
        }
    }

    fun pause() {
        main.post {
            if (paused) return@post
            paused = true
            val cur = current
            if (cur != null) {
                ignoredIds.add(cur.id)
                cancelWatchdog()
                if (!exporting) {
                    try {
                        tts?.stop()
                    } catch (_: Exception) {
                    }
                }
            }
        }
    }

    fun resume() {
        main.post {
            if (!paused) return@post
            paused = false
            val cur = current
            if (cur != null) {
                // Re-speak the current utterance from the start (Android TTS has no pause/resume).
                ignoredIds.remove(cur.id)
                try {
                    val params = Bundle()
                    params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, cur.volume)
                    val queued = tts?.speak(cur.text, TextToSpeech.QUEUE_FLUSH, params, cur.id)
                        ?: TextToSpeech.ERROR
                    if (queued != TextToSpeech.SUCCESS) {
                        ignoredIds.add(cur.id)
                        current = null
                        cancelWatchdog()
                        onEvent(cur.id, "error")
                        playNext()
                        runNextExport()
                    } else {
                        armWatchdog(cur)
                    }
                } catch (_: Exception) {
                    current = null
                    cancelWatchdog()
                    onEvent(cur.id, "error")
                    playNext()
                    runNextExport()
                }
            } else {
                playNext()
                runNextExport()
            }
        }
    }

    fun stop() {
        main.post {
            paused = false
            val pending = mutableListOf<Utter>()
            current?.let { pending.add(it) }
            pending.addAll(queue)
            for (u in pending) ignoredIds.add(u.id)
            current = null
            queue.clear()
            cancelWatchdog()
            // While exporting there is no live speech; don't abort the export.
            if (!exporting) {
                try {
                    tts?.stop()
                } catch (_: Exception) {
                }
            }
            main.postDelayed({
                if (!exporting) ignoredIds.clear()
                playNext()
                runNextExport()
            }, 250)
        }
    }

    fun shutdown() {
        main.post {
            paused = false
            cancelWatchdog()
            queue.clear()
            exportQueue.clear()
            current?.let { ignoredIds.add(it.id) }
            current = null
            exporting = false
            for (id in synthRequests.keys.toList()) {
                synthRequests.remove(id)?.delete()
            }
            try {
                tts?.stop()
                tts?.shutdown()
            } catch (_: Exception) {
            }
            tts = null
        }
    }
}
