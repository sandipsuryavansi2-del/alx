package com.aruu.ai.app.voice

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.core.content.ContextCompat
import com.aruu.ai.app.MainActivity

/**
 * Native Android SpeechRecognizer backed implementation of the web's
 * `SpeechRecognition` / `webkitSpeechRecognition` API, used by Voice Studio,
 * Voice Assistant and the Assistant mic button.
 */
class NativeSpeech(
    private val activity: MainActivity,
    private val onEvent: (type: String, payload: String) -> Unit
) {
    private val main = Handler(Looper.getMainLooper())
    private var recognizer: SpeechRecognizer? = null
    private var listening = false
    private var pendingLang: String? = null
    private var pendingInterim: Boolean = false
    private var startTimeout: Runnable? = null

    private fun cancelStartTimeout() {
        startTimeout?.let { main.removeCallbacks(it) }
        startTimeout = null
    }

    private fun hasMicPermission(): Boolean =
        ContextCompat.checkSelfPermission(activity, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED

    fun start(lang: String, interim: Boolean) {
        main.post {
            if (listening) stopInternal(emitEnd = true)
            pendingLang = lang.ifBlank { "en-IN" }
            pendingInterim = interim
            if (!hasMicPermission()) {
                activity.runOnUiThread {
                    if (!activity.requestMicPermission()) {
                        pendingLang = null
                        onEvent("error", "not-allowed")
                        onEvent("end", "")
                    }
                }
                return@post
            }
            startInternal()
        }
    }

    /** Called by the activity once the runtime permission dialog is answered. */
    fun onPermissionResult(granted: Boolean) {
        main.post {
            if (pendingLang == null) return@post
            if (!granted) {
                pendingLang = null
                onEvent("error", "not-allowed")
                onEvent("end", "")
                return@post
            }
            startInternal()
        }
    }

    private fun startInternal() {
        val lang = pendingLang ?: "en-IN"
        val interim = pendingInterim
        pendingLang = null
        if (!SpeechRecognizer.isRecognitionAvailable(activity)) {
            onEvent("error", "service-not-allowed")
            onEvent("end", "")
            return
        }
        destroyRecognizer()
        val rec = SpeechRecognizer.createSpeechRecognizer(activity)
        recognizer = rec
        rec.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) {
                if (recognizer !== rec) return
                cancelStartTimeout()
                listening = true
                onEvent("start", "")
            }

            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}

            override fun onError(error: Int) {
                if (recognizer !== rec) return
                cancelStartTimeout()
                listening = false
                onEvent("error", mapError(error))
                onEvent("end", "")
                destroyRecognizer()
            }

            override fun onResults(results: Bundle?) {
                if (recognizer !== rec) return
                cancelStartTimeout()
                val text = firstResult(results)
                listening = false
                if (text.isNotEmpty()) onEvent("result", text) else onEvent("error", "no-speech")
                onEvent("end", "")
                destroyRecognizer()
            }

            override fun onPartialResults(partialResults: Bundle?) {
                if (recognizer !== rec || !interim) return
                val text = firstResult(partialResults)
                if (text.isNotEmpty()) onEvent("partial", text)
            }

            override fun onEvent(eventType: Int, params: Bundle?) {}
        })

        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, interim)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, activity.packageName)
            // Finish sooner after the user stops speaking (hints; engines may ignore them).
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1400L)
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 900L)
        }
        try {
            rec.startListening(intent)
        } catch (e: Exception) {
            onEvent("error", "service-not-allowed")
            onEvent("end", "")
            destroyRecognizer()
            return
        }
        // Some broken engines never call onReadyForSpeech/onError — never hang the UI.
        cancelStartTimeout()
        val timeout = Runnable {
            if (recognizer === rec && !listening) {
                startTimeout = null
                onEvent("error", "no-speech")
                onEvent("end", "")
                destroyRecognizer()
            }
        }
        startTimeout = timeout
        main.postDelayed(timeout, 9000L)
    }

    private fun firstResult(bundle: Bundle?): String {
        val list = bundle?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION) ?: return ""
        return list.firstOrNull()?.trim().orEmpty()
    }

    private fun mapError(code: Int): String = when (code) {
        SpeechRecognizer.ERROR_AUDIO -> "audio-capture"
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "not-allowed"
        SpeechRecognizer.ERROR_NETWORK,
        SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "network"
        SpeechRecognizer.ERROR_NO_MATCH -> "no-speech"
        SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "busy"
        SpeechRecognizer.ERROR_SERVER -> "network"
        SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "no-speech"
        SpeechRecognizer.ERROR_CLIENT -> "aborted"
        else -> "no-speech"
    }

    private fun stopInternal(emitEnd: Boolean) {
        val rec = recognizer
        if (rec != null && listening) {
            try {
                rec.stopListening()
            } catch (_: Exception) {
            }
            // Some devices don't deliver onResults after stopListening; finalize shortly after.
            main.postDelayed({
                if (recognizer === rec) {
                    listening = false
                    if (emitEnd) onEvent("end", "")
                    destroyRecognizer()
                }
            }, 2500)
        } else if (emitEnd) {
            onEvent("end", "")
        }
    }

    fun stop() {
        main.post { stopInternal(emitEnd = true) }
    }

    fun abort() {
        main.post {
            pendingLang = null
            cancelStartTimeout()
            val rec = recognizer
            if (rec != null) {
                try {
                    rec.cancel()
                } catch (_: Exception) {
                }
            }
            if (listening || rec != null) {
                listening = false
                onEvent("error", "aborted")
                onEvent("end", "")
            }
            destroyRecognizer()
        }
    }

    private fun destroyRecognizer() {
        cancelStartTimeout()
        val rec = recognizer
        recognizer = null
        if (rec != null) {
            try {
                rec.cancel()
                rec.destroy()
            } catch (_: Exception) {
            }
        }
    }

    fun shutdown() {
        main.post {
            pendingLang = null
            listening = false
            destroyRecognizer()
        }
    }
}
