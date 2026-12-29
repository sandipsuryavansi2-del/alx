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

    private val main = Handler(Looper.getMainLooper())
    private val queue = ArrayDeque<Utter>()
    private val ignoredIds = HashSet<String>()
    private var current: Utter? = null
    private var tts: TextToSpeech? = null
    private var ready = false
    private var initFailed = false
    private var paused = false

    init {
        main.post {
            try {
                tts = TextToSpeech(context.applicationContext) { status ->
                    main.post {
                        if (status == TextToSpeech.SUCCESS) {
                            ready = true
                            configureListener()
                            playNext()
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
                    main.post { finishExport(utteranceId, exportFile) }
                    return
                }
                if (ignoredIds.contains(utteranceId)) return
                main.post {
                    if (ignoredIds.contains(utteranceId)) return@post
                    if (current?.id == utteranceId) {
                        current = null
                        onEvent(utteranceId, "end")
                        playNext()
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
                // Interrupted by cancel()/pause()/stop() — those methods manage state.
                if (utteranceId != null) {
                    val exportFile = synthRequests.remove(utteranceId)
                    if (exportFile != null) {
                        main.post {
                            exportFile.delete()
                            onFileEvent(utteranceId, null, null, "TTS export was stopped")
                        }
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
                exportFile.delete()
                onFileEvent(utteranceId, null, null, "TTS synthesis failed")
            }
            return
        }
        if (ignoredIds.contains(utteranceId)) return
        main.post {
            if (ignoredIds.contains(utteranceId)) return@post
            if (current?.id == utteranceId) {
                current = null
                onEvent(utteranceId, "error")
                playNext()
            }
        }
    }

    private fun failAll() {
        val pending = mutableListOf<Utter>()
        current?.let { pending.add(it) }
        pending.addAll(queue)
        current = null
        queue.clear()
        for (u in pending) onEvent(u.id, "error")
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

    /** Renders real spoken audio to a WAV file and returns it as base64. */
    fun synthesizeToFile(id: String, text: String, lang: String, rate: Double, pitch: Double) {
        main.post {
            val engine = tts
            if (engine == null || !ready || initFailed) {
                onFileEvent(id, null, null, "Text-to-Speech engine is not available. Phone settings me TTS engine check karo.")
                return@post
            }
            if (text.isBlank()) {
                onFileEvent(id, null, null, "Nothing to speak")
                return@post
            }
            try {
                // Free the engine: file synthesis fails while another utterance plays.
                val pending = mutableListOf<Utter>()
                current?.let { pending.add(it) }
                pending.addAll(queue)
                for (u in pending) ignoredIds.add(u.id)
                current = null
                queue.clear()
                try {
                    engine.stop()
                } catch (_: Exception) {
                }

                val dir = File(appContext.cacheDir, "tts-export").apply { mkdirs() }
                val file = File(dir, "aruu-tts-${System.currentTimeMillis()}.wav")
                synthRequests[id] = file
                val targetLang = lang.ifBlank { "en-IN" }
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
                engine.setSpeechRate(rate.toFloat().coerceIn(0.1f, 4.0f))
                engine.setPitch(pitch.toFloat().coerceIn(0.1f, 2.0f))
                var result = engine.synthesizeToFile(text, Bundle(), file, id)
                if (result != TextToSpeech.SUCCESS) {
                    // Retry with the engine's default voice (some engines reject explicit voices).
                    try {
                        engine.voice = engine.defaultVoice
                    } catch (_: Exception) {
                    }
                    result = engine.synthesizeToFile(text, Bundle(), file, id)
                }
                if (result != TextToSpeech.SUCCESS) {
                    synthRequests.remove(id)
                    file.delete()
                    onFileEvent(
                        id,
                        null,
                        null,
                        "TTS engine file export support nahi karta. Settings → Text-to-speech me 'Speech Services by Google' select karo, ya sirf Speak use karo."
                    )
                }
            } catch (e: Exception) {
                synthRequests.remove(id)
                onFileEvent(id, null, null, e.message ?: "TTS export failed")
            }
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
        if (!ready || paused || current != null) return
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
            engine.speak(next.text, TextToSpeech.QUEUE_FLUSH, params, next.id)
        } catch (e: Exception) {
            ignoredIds.add(next.id)
            current = null
            onEvent(next.id, "error")
            playNext()
        }
    }

    fun pause() {
        main.post {
            if (paused) return@post
            paused = true
            val cur = current
            if (cur != null) {
                ignoredIds.add(cur.id)
                try {
                    tts?.stop()
                } catch (_: Exception) {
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
                    tts?.speak(cur.text, TextToSpeech.QUEUE_FLUSH, params, cur.id)
                } catch (_: Exception) {
                    current = null
                    onEvent(cur.id, "error")
                    playNext()
                }
            } else {
                playNext()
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
            try {
                tts?.stop()
            } catch (_: Exception) {
            }
            // The shim's cancel() already resets its state and drops callbacks for old ids.
            main.postDelayed({ ignoredIds.clear() }, 2000)
        }
    }

    fun shutdown() {
        main.post {
            queue.clear()
            current?.let { ignoredIds.add(it.id) }
            current = null
            try {
                tts?.stop()
                tts?.shutdown()
            } catch (_: Exception) {
            }
            tts = null
        }
    }
}
