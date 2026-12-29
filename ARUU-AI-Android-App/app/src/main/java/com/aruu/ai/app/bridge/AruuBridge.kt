package com.aruu.ai.app.bridge

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.AlarmClock
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.util.Log
import android.view.KeyEvent
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.Toast
import com.aruu.ai.app.MainActivity
import com.aruu.ai.app.access.AruuAccessibilityService
import com.aruu.ai.app.net.AruuApiRouter
import com.aruu.ai.app.net.NetSink
import com.aruu.ai.app.net.RequestHandle
import com.aruu.ai.app.overlay.AruuIslandService
import com.aruu.ai.app.server.PreviewServer
import com.aruu.ai.app.voice.NativeSpeech
import com.aruu.ai.app.voice.NativeTts
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.ConcurrentHashMap

/**
 * JavaScript bridge exposed to the bundled web app as `window.AruuNative`.
 * Handles network requests, downloads, clipboard, TTS, speech recognition,
 * settings, and best-effort phone control actions.
 */
class AruuBridge(
    private val activity: MainActivity,
    private val configProvider: () -> Pair<String, String>
) {
    private val main = Handler(Looper.getMainLooper())
    private val router = AruuApiRouter(activity.applicationContext, configProvider)
    private val handles = ConcurrentHashMap<String, RequestHandle>()

    @Volatile
    var webView: WebView? = null

    var tts: NativeTts? = null
    var speech: NativeSpeech? = null

    @Volatile
    private var torchOn = false

    private fun postJs(script: String) {
        main.post {
            try {
                webView?.evaluateJavascript(script, null)
            } catch (_: Exception) {
            }
        }
    }

    private fun jsString(value: String?): String = JSONObject.quote(value ?: "")

    // -------------------------------------------------------------------------
    // Logging
    // -------------------------------------------------------------------------
    @JavascriptInterface
    fun log(message: String) {
        Log.d("AruuWeb", message.take(1500))
    }

    // -------------------------------------------------------------------------
    // HTTP bridge
    // -------------------------------------------------------------------------
    private inner class BridgeSink(private val id: String) : NetSink {
        @Volatile
        private var started = false

        @Volatile
        private var finished = false

        override val isStarted: Boolean
            get() = started

        override fun start(status: Int, contentType: String, headers: Map<String, String>) {
            if (started || finished) return
            started = true
            val headerObj = JSONObject()
            headerObj.put("Content-Type", contentType)
            headerObj.put("content-type", contentType)
            for ((k, v) in headers) headerObj.put(k, v)
            postJs(
                "window.__aruuStart && window.__aruuStart(${jsString(id)}, ${status}, ${jsString(headerObj.toString())});"
            )
        }

        override fun write(bytes: ByteArray) {
            if (finished) return
            if (!started) start(200, "application/octet-stream")
            val chunkSize = 48 * 1024
            var offset = 0
            while (offset < bytes.size) {
                val end = minOf(offset + chunkSize, bytes.size)
                val part = if (offset == 0 && end == bytes.size) bytes else bytes.copyOfRange(offset, end)
                val b64 = Base64.encodeToString(part, Base64.NO_WRAP)
                postJs("window.__aruuChunk && window.__aruuChunk(${jsString(id)}, ${jsString(b64)});")
                offset = end
            }
        }

        override fun end() {
            if (finished) return
            finished = true
            postJs("window.__aruuEnd && window.__aruuEnd(${jsString(id)}, null);")
        }

        override fun fail(message: String) {
            if (finished) return
            finished = true
            postJs("window.__aruuEnd && window.__aruuEnd(${jsString(id)}, ${jsString(message)});")
        }
    }

    @JavascriptInterface
    fun httpStart(id: String, method: String, target: String, headersJson: String, body: String) {
        val handle = RequestHandle()
        handles[id] = handle
        Thread {
            val sink = BridgeSink(id)
            try {
                when {
                    target == "/api" || target.startsWith("/api/") -> {
                        router.route(target, method, headersJson, body, sink, handle)
                    }
                    target.startsWith("http://") || target.startsWith("https://") -> {
                        router.forwardExternal(target, method, headersJson, body, sink, handle)
                    }
                    else -> {
                        sink.start(404, "application/json; charset=utf-8")
                        sink.writeText(JSONObject().put("error", "Not found: $target").toString())
                        sink.end()
                    }
                }
            } catch (e: Exception) {
                Log.w("AruuBridge", "httpStart error: ${e.message}")
                if (handle.cancelled) {
                    sink.fail("Request cancelled")
                } else if (!sink.isStarted) {
                    try {
                        sink.start(500, "application/json; charset=utf-8")
                        sink.writeText(JSONObject().put("error", e.message ?: "Network request failed").toString())
                        sink.end()
                    } catch (_: Exception) {
                        sink.fail(e.message ?: "Network request failed")
                    }
                } else {
                    sink.fail(e.message ?: "Network request failed")
                }
            } finally {
                handles.remove(id)
                handle.detach()
            }
        }.start()
    }

    @JavascriptInterface
    fun httpAbort(id: String) {
        handles.remove(id)?.cancel()
    }

    // -------------------------------------------------------------------------
    // Downloads
    // -------------------------------------------------------------------------
    @JavascriptInterface
    fun download(name: String, mime: String, base64Data: String) {
        Thread {
            try {
                val bytes = Base64.decode(base64Data, Base64.DEFAULT)
                val safeName = sanitizeFileName(name.ifBlank { "aruu-download-${System.currentTimeMillis()}" })
                val safeMime = mime.ifBlank { "application/octet-stream" }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    saveToMediaStore(safeName, safeMime, bytes)
                } else {
                    saveToAppDownloads(safeName, bytes)
                }
            } catch (e: Exception) {
                Log.w("AruuBridge", "download failed: ${e.message}")
                toast("Download failed: ${e.message ?: "error"}")
            }
        }.start()
    }

    private fun sanitizeFileName(raw: String): String {
        val cleaned = raw.replace(Regex("[\\\\/:*?\"<>|\\u0000-\\u001F]"), "_").trim()
        return cleaned.ifBlank { "aruu-download-${System.currentTimeMillis()}" }.take(160)
    }

    private fun saveToMediaStore(name: String, mime: String, bytes: ByteArray) {
        val resolver = activity.contentResolver
        val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, name)
            put(MediaStore.Downloads.MIME_TYPE, mime)
            put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/ARUU AI")
            put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
        if (uri == null) {
            toast("Download failed: could not create file in Downloads")
            return
        }
        resolver.openOutputStream(uri)?.use { out -> out.write(bytes) } ?: run {
            toast("Download failed: could not open output stream")
            return
        }
        val done = ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }
        resolver.update(uri, done, null, null)
        toast("Saved to Downloads/ARUU AI/$name")
    }

    @Suppress("DEPRECATION")
    private fun saveToAppDownloads(name: String, bytes: ByteArray) {
        val baseDir = activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: activity.filesDir
        val dir = File(baseDir, "ARUU AI")
        if (!dir.exists()) dir.mkdirs()
        val file = File(dir, name)
        FileOutputStream(file).use { it.write(bytes) }
        toast("Saved to ${file.absolutePath}")
    }

    private fun toast(message: String) {
        main.post {
            try {
                Toast.makeText(activity, message, Toast.LENGTH_LONG).show()
            } catch (_: Exception) {
            }
        }
    }

    // -------------------------------------------------------------------------
    // Clipboard / external links / settings
    // -------------------------------------------------------------------------
    @JavascriptInterface
    fun copyToClipboard(text: String) {
        main.post { copyToClipboardInternal(text) }
    }

    private fun copyToClipboardInternal(text: String) {
        try {
            val cm = activity.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            cm.setPrimaryClip(ClipData.newPlainText("ARUU AI", text))
        } catch (_: Exception) {
        }
    }

    @JavascriptInterface
    fun openExternal(url: String) {
        main.post {
            try {
                val uri = Uri.parse(url)
                val scheme = uri.scheme?.lowercase() ?: ""
                if (scheme != "http" && scheme != "https" && scheme != "mailto" && scheme != "tel") return@post
                val intent = Intent(Intent.ACTION_VIEW, uri).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                activity.startActivity(intent)
            } catch (e: Exception) {
                toast("No app available to open this link")
            }
        }
    }

    // -------------------------------------------------------------------------
    // Localhost preview server (open the generated site in Chrome)
    // -------------------------------------------------------------------------
    @JavascriptInterface
    fun startPreviewServer(filesJson: String, entryFile: String): String =
        PreviewServer.start(filesJson, entryFile)

    @JavascriptInterface
    fun stopPreviewServer(): String = PreviewServer.stop()

    @JavascriptInterface
    fun previewServerUrl(): String = PreviewServer.url()

    @JavascriptInterface
    fun openSettings() {
        main.post { activity.openNativeSettings() }
    }

    // -------------------------------------------------------------------------
    // Text to speech
    // -------------------------------------------------------------------------
    @JavascriptInterface
    fun ttsSpeak(id: String, text: String, lang: String, rate: Double, pitch: Double, volume: Double) {
        val engine = tts
        if (engine == null) {
            postTtsEvent(id, "error")
            return
        }
        engine.speak(id, text, lang, rate, pitch, volume)
    }

    @JavascriptInterface
    fun ttsStop() {
        tts?.stop()
    }

    @JavascriptInterface
    fun ttsPause() {
        tts?.pause()
    }

    @JavascriptInterface
    fun ttsResume() {
        tts?.resume()
    }

    fun postTtsEvent(id: String, type: String) {
        postJs("window.__aruuTtsEvent && window.__aruuTtsEvent(${jsString(id)}, ${jsString(type)});")
    }

    @JavascriptInterface
    fun ttsSynthesizeToFile(id: String, text: String, lang: String, rate: Double, pitch: Double) {
        tts?.synthesizeToFile(id, text, lang, rate, pitch)
    }

    @JavascriptInterface
    fun ttsEngineInfo(): String = tts?.engineInfo() ?: "TTS engine unavailable"

    @JavascriptInterface
    fun openTtsSettings(): String {
        main.post {
            try {
                activity.startActivity(
                    Intent("com.android.settings.TTS_SETTINGS").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            } catch (_: Exception) {
                try {
                    activity.startActivity(
                        Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    )
                } catch (_: Exception) {
                }
            }
        }
        return "Text-to-speech settings opened"
    }

    fun postTtsFileEvent(id: String, base64: String?, mime: String?, error: String?) {
        if (base64.isNullOrEmpty()) {
            postJs(
                "window.__aruuTtsFileDone && window.__aruuTtsFileDone(${jsString(id)}, ${jsString(mime ?: "")}, ${jsString(error ?: "TTS export failed")});"
            )
            return
        }
        val chunkSize = 48 * 1024
        var offset = 0
        while (offset < base64.length) {
            val end = minOf(offset + chunkSize, base64.length)
            postJs(
                "window.__aruuTtsFileChunk && window.__aruuTtsFileChunk(${jsString(id)}, ${jsString(base64.substring(offset, end))});"
            )
            offset = end
        }
        postJs(
            "window.__aruuTtsFileDone && window.__aruuTtsFileDone(${jsString(id)}, ${jsString(mime ?: "audio/wav")}, \"\");"
        )
    }

    // -------------------------------------------------------------------------
    // Speech recognition
    // -------------------------------------------------------------------------
    @JavascriptInterface
    fun startSpeech(lang: String, interim: Boolean) {
        val engine = speech
        if (engine == null) {
            postSpeechEvent("error", "service-not-allowed")
            postSpeechEvent("end", "")
            return
        }
        engine.start(lang, interim)
    }

    @JavascriptInterface
    fun stopSpeech() {
        speech?.stop()
    }

    @JavascriptInterface
    fun abortSpeech() {
        speech?.abort()
    }

    fun postSpeechEvent(type: String, payload: String) {
        postJs(
            "window.__aruuSpeechEvent && window.__aruuSpeechEvent(${jsString(type)}, ${jsString(payload)});"
        )
    }

    // -------------------------------------------------------------------------
    // Screen access (AccessibilityService) + RGB Dynamic Island
    // -------------------------------------------------------------------------
    @JavascriptInterface
    fun accessibilityStatus(): String =
        if (AruuAccessibilityService.isEnabled()) "enabled" else "disabled"

    @JavascriptInterface
    fun openAccessibilitySettings(): String {
        main.post {
            try {
                activity.startActivity(
                    Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            } catch (_: Exception) {
            }
        }
        return "Accessibility settings opened. ARUU AI ko enable karo."
    }

    @JavascriptInterface
    fun readScreen(): String =
        AruuAccessibilityService.instance?.screenSummary().orEmpty()

    @JavascriptInterface
    fun screenAction(action: String, arg1: String, arg2: String): String {
        val svc = AruuAccessibilityService.instance
            ?: return "Screen access off hai: Settings → Accessibility → ARUU AI enable karo."
        val first = arg1.trim()
        return try {
            when (action) {
                "read" -> svc.screenSummary()
                "clickText" -> if (svc.clickText(first)) "Clicked: $first" else "Screen par '$first' nahi mila"
                "typeText" -> if (svc.setTextOnFocused(arg1)) "Text typed" else "Koi input field nahi mila"
                "submitText" -> if (svc.submitText(arg1)) "Typed and submitted" else "Submit nahi ho paya"
                "global" -> if (svc.global(first)) "Done: $first" else "Global action failed"
                "tap" -> {
                    val parts = first.split(',').mapNotNull { it.trim().toFloatOrNull() }
                    if (parts.size >= 2 && svc.performTap(parts[0], parts[1])) {
                        "Tapped (${parts[0]}, ${parts[1]})"
                    } else {
                        "Tap failed"
                    }
                }
                "swipe" -> {
                    val parts = first.split(',').mapNotNull { it.trim().toFloatOrNull() }
                    if (parts.size >= 4 &&
                        svc.performSwipe(parts[0], parts[1], parts[2], parts[3], 300)
                    ) {
                        "Swiped"
                    } else {
                        "Swipe failed"
                    }
                }
                else -> "Unknown screen action: $action"
            }
        } catch (e: Exception) {
            "Screen action failed: ${e.message}"
        }
    }

    @JavascriptInterface
    fun islandControl(command: String, rgb: Boolean): String {
        return try {
            when (command) {
                "start" -> {
                    if (!Settings.canDrawOverlays(activity)) {
                        return "Overlay permission chahiye: Settings → Apps → ARUU AI → Display over other apps allow karo"
                    }
                    AruuIslandService.rgbEnabled = rgb
                    val intent = Intent(activity, AruuIslandService::class.java).setAction(
                        if (rgb) AruuIslandService.ACTION_RGB_ON else AruuIslandService.ACTION_START
                    )
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        activity.startForegroundService(intent)
                    } else {
                        activity.startService(intent)
                    }
                    "Dynamic Island started (RGB ${if (rgb) "ON" else "OFF"})"
                }
                "stop" -> {
                    activity.stopService(Intent(activity, AruuIslandService::class.java))
                    "Dynamic Island stopped"
                }
                "rgb_on" -> {
                    AruuIslandService.instance?.setRgb(true)
                    "RGB ON"
                }
                "rgb_off" -> {
                    AruuIslandService.instance?.setRgb(false)
                    "RGB OFF"
                }
                "status" -> if (AruuIslandService.isRunning) "running" else "stopped"
                else -> "Unknown island command"
            }
        } catch (e: Exception) {
            "Island error: ${e.message}"
        }
    }

    @JavascriptInterface
    fun overlayStatus(): String =
        if (Settings.canDrawOverlays(activity)) "granted" else "denied"

    @JavascriptInterface
    fun openOverlaySettings(): String {
        main.post {
            try {
                activity.startActivity(
                    Intent(
                        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                        Uri.parse("package:${activity.packageName}")
                    ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            } catch (_: Exception) {
            }
        }
        return "Overlay settings opened"
    }

    @JavascriptInterface
    fun shareText(text: String) {
        main.post {
            try {
                val send = Intent(Intent.ACTION_SEND)
                    .setType("text/plain")
                    .putExtra(Intent.EXTRA_TEXT, text)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                activity.startActivity(
                    Intent.createChooser(send, "Share to Notes")
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            } catch (_: Exception) {
            }
        }
    }

    // -------------------------------------------------------------------------
    // Phone control (best-effort real device actions for the Phone Control tab)
    // -------------------------------------------------------------------------
    @JavascriptInterface
    fun phoneAction(command: String): String {
        val cmd = command.trim()
        if (cmd.isEmpty()) return ""
        val lower = cmd.lowercase()
        return try {
            // Screen-level commands run through the AccessibilityService when enabled.
            val screenService = AruuAccessibilityService.instance
            if (screenService != null) {
                val screenResult = runScreenCommand(screenService, cmd, lower)
                if (screenResult != null) return screenResult
            }
            when {
                lower.contains("alarm") -> setAlarm(cmd)
                lower.contains("youtube") &&
                    (lower.contains("search") || lower.contains("dhundo") || lower.contains("khojo")) -> {
                    val q = extractSearchQuery(cmd, "youtube")
                    openUrl("https://www.youtube.com/results?search_query=${Uri.encode(q)}")
                    "YouTube search opened: $q"
                }
                lower.contains("google") &&
                    (lower.contains("search") || lower.contains("dhundo") || lower.contains("khojo")) -> {
                    val q = extractSearchQuery(cmd, "google")
                    openUrl("https://www.google.com/search?q=${Uri.encode(q)}")
                    "Google search opened: $q"
                }
                lower.contains("chatgpt") || lower.contains("chat gpt") -> openChatGpt(cmd)
                lower.contains("music") || lower.contains("song") || lower.contains("gana") ->
                    mediaControl(lower)
                lower.contains("note") -> openNotes()
                lower.contains("flashlight") || lower.contains("torch") -> {
                    val turnOn = !lower.contains("off") && !lower.contains("band")
                    setTorch(turnOn)
                }
                lower.contains("volume") -> {
                    val num = Regex("\\d+").find(lower)?.value?.toIntOrNull() ?: 70
                    setMediaVolume(num.coerceIn(0, 100))
                }
                lower.contains("brightness") -> {
                    val num = Regex("\\d+").find(lower)?.value?.toIntOrNull() ?: 70
                    setBrightness(num.coerceIn(0, 100))
                }
                lower.contains("home") -> {
                    startActivitySafely(
                        Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    )
                    "Home screen opened"
                }
                lower.contains("back") -> {
                    main.post { activity.onBackPressedDispatcher.onBackPressed() }
                    "Back pressed"
                }
                lower.contains("recents") || lower.contains("recent apps") ->
                    "Recents key is not accessible to third-party apps; use the system gesture"
                lower.contains("wifi") || lower.contains("wi-fi") -> {
                    startActivitySafely(Intent(Settings.ACTION_WIFI_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    "Wi-Fi settings opened"
                }
                lower.contains("bluetooth") -> {
                    startActivitySafely(Intent(Settings.ACTION_BLUETOOTH_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    "Bluetooth settings opened"
                }
                lower.contains("settings") -> {
                    startActivitySafely(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    "System settings opened"
                }
                else -> openKnownApp(lower)
            }
        } catch (e: Exception) {
            "Action failed: ${e.message ?: "unknown error"}"
        }
    }

    private fun setTorch(on: Boolean): String {
        val cm = activity.getSystemService(Context.CAMERA_SERVICE) as CameraManager
        val cameraId = cm.cameraIdList.firstOrNull { id ->
            try {
                cm.getCameraCharacteristics(id).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
            } catch (e: Exception) {
                false
            }
        } ?: return "This device has no camera flash"
        cm.setTorchMode(cameraId, on)
        torchOn = on
        return "Flashlight turned ${if (on) "ON" else "OFF"} (CameraManager.setTorchMode)"
    }

    private fun setMediaVolume(percent: Int): String {
        val am = activity.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
        val target = Math.round(max * (percent / 100.0)).toInt()
        try {
            am.setStreamVolume(AudioManager.STREAM_MUSIC, target, 0)
        } catch (e: SecurityException) {
            return "Volume change was blocked by the system (Do Not Disturb / Audio policy)"
        }
        return "Media volume set to $percent% (AudioManager.setStreamVolume)"
    }

    private fun setBrightness(percent: Int): String {
        val value = Math.round(255 * (percent / 100.0)).toInt().coerceIn(1, 255)
        return try {
            Settings.System.putInt(activity.contentResolver, Settings.System.SCREEN_BRIGHTNESS_MODE, Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL)
            Settings.System.putInt(activity.contentResolver, Settings.System.SCREEN_BRIGHTNESS, value)
            "Screen brightness set to $percent%"
        } catch (e: SecurityException) {
            "Brightness needs 'Modify system settings' permission: open Android Settings → Apps → ARUU AI → Modify system settings, then retry"
        }
    }

    private fun openKnownApp(lower: String): String {
        val packages = listOf(
            "youtube" to "com.google.android.youtube",
            "whatsapp business" to "com.whatsapp.w4b",
            "whatsapp" to "com.whatsapp",
            "instagram" to "com.instagram.android",
            "chrome" to "com.android.chrome",
            "facebook" to "com.facebook.katana",
            "telegram" to "org.telegram.messenger",
            "spotify" to "com.spotify.music",
            "gmail" to "com.google.android.gm",
            "maps" to "com.google.android.apps.maps",
            "google maps" to "com.google.android.apps.maps",
            "play store" to "com.android.vending",
            "chatgpt" to "com.openai.chatgpt",
            "keep" to "com.google.android.keep",
            "notes" to "com.google.android.keep"
        )
        if (lower.contains("camera")) {
            startActivitySafely(Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return "Camera opened"
        }
        if (lower.contains("gallery") || lower.contains("photos")) {
            val photos = activity.packageManager.getLaunchIntentForPackage("com.google.android.apps.photos")
            if (photos != null) {
                photos.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                startActivitySafely(photos)
                return "Gallery opened"
            }
            startActivitySafely(Intent(Intent.ACTION_VIEW).setType("image/*").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return "Gallery opened"
        }
        for ((keyword, pkg) in packages) {
            if (lower.contains(keyword)) {
                val launch = activity.packageManager.getLaunchIntentForPackage(pkg)
                if (launch != null) {
                    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    startActivitySafely(launch)
                    return "${keyword.replaceFirstChar { it.uppercase() }} opened"
                }
                // Fallback: try a web URL in the default browser
                if (keyword == "youtube") {
                    startActivitySafely(
                        Intent(Intent.ACTION_VIEW, Uri.parse("https://www.youtube.com")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    )
                    return "YouTube opened in browser"
                }
                return "${keyword.replaceFirstChar { it.uppercase() }} is not installed on this device"
            }
        }
        val openMatch = Regex("open\\s+(?:the\\s+)?([a-z0-9 ]+)").find(lower)
        if (openMatch != null) {
            val name = openMatch.groupValues[1].trim()
            val launch = activity.packageManager.getLaunchIntentForPackage(name)
            if (launch != null) {
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                startActivitySafely(launch)
                return "Opened $name"
            }
            // Match any installed app by its visible label (e.g. "open Paytm").
            val byLabel = openAppByLabel(name)
            if (byLabel != null) return byLabel
            return "App '$name' was not found on this device"
        }
        return ""
    }

    private fun startActivitySafely(intent: Intent) {
        try {
            activity.startActivity(intent)
        } catch (e: Exception) {
            throw IllegalStateException("No activity available for this action")
        }
    }

    private fun openUrl(url: String) {
        startActivitySafely(
            Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
    }

    /** Returns null when the command is not a screen action, so phoneAction can continue. */
    private fun runScreenCommand(
        svc: AruuAccessibilityService,
        cmd: String,
        lower: String
    ): String? {
        return try {
            when {
                Regex("(?i)\\b(read screen|screen padho|screen par kya)\\b").containsMatchIn(lower) ->
                    svc.screenSummary().ifEmpty { "Screen empty hai." }
                Regex("(?i)\\bscroll\\b").containsMatchIn(lower) -> {
                    val down = !Regex("(?i)\\bup\\b").containsMatchIn(lower)
                    val ok = svc.performSwipe(
                        540f,
                        if (down) 1500f else 500f,
                        540f,
                        if (down) 500f else 1500f,
                        320
                    )
                    if (ok) "Scrolled ${if (down) "down" else "up"}" else "Scroll failed"
                }
                Regex("(?i)\\b(tap|click|press|dabao)\\b").containsMatchIn(lower) -> {
                    val target = cmd
                        .replace(Regex("(?i)\\b(tap|click|press|dabao|on|par|button)\\b"), " ")
                        .trim()
                    if (target.isNotEmpty() && svc.clickText(target)) "Clicked: $target" else null
                }
                Regex("(?i)\\b(type|write|likho|likh do|enter)\\b").containsMatchIn(lower) -> {
                    val text = cmd
                        .replace(Regex("(?i)^.*?\\b(type|write|likho|likh do|enter)\\b"), "")
                        .trim()
                    if (text.isNotEmpty() && svc.setTextOnFocused(text)) "Typed: $text" else null
                }
                Regex("(?i)\\b(back|peeche)\\b").containsMatchIn(lower) ->
                    if (svc.global("back")) "Back" else null
                Regex("(?i)\\b(home|ghar)\\b").containsMatchIn(lower) ->
                    if (svc.global("home")) "Home" else null
                Regex("(?i)\\b(recents?|recent apps)\\b").containsMatchIn(lower) ->
                    if (svc.global("recents")) "Recents" else null
                Regex("(?i)\\bnotifications?\\b").containsMatchIn(lower) ->
                    if (svc.global("notifications")) "Notifications" else null
                else -> null
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun openAppByLabel(name: String): String? {
        val pm = activity.packageManager
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val resolved = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            pm.queryIntentActivities(intent, PackageManager.ResolveInfoFlags.of(0L))
        } else {
            @Suppress("DEPRECATION")
            pm.queryIntentActivities(intent, 0)
        }
        val match = resolved.firstOrNull { info ->
            val label = info.loadLabel(pm).toString()
            label.equals(name, ignoreCase = true) || label.contains(name, ignoreCase = true)
        } ?: return null
        val pkg = match.activityInfo.packageName
        val launch = pm.getLaunchIntentForPackage(pkg) ?: return null
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startActivitySafely(launch)
        return "${match.loadLabel(pm)} opened"
    }

    private fun extractSearchQuery(raw: String, appName: String): String {
        var q = raw.trim()
        q = q.replace(
            Regex("(?i)\\b(open|kholo|khol|search|dhundo|khojo|karo|kar|do|for|me|par|on|app|browser)\\b"),
            " "
        )
        q = q.replace(Regex("(?i)\\b${Regex.escape(appName)}\\b"), " ")
        q = q.replace(Regex("\\s+"), " ").trim()
        return q.ifEmpty { raw.trim() }
    }

    private fun openChatGpt(raw: String): String {
        val wantsPrompt =
            Regex("(?i)(search|dhundo|khojo|image|photo|banao|generate|likho|pooch|question)")
                .containsMatchIn(raw)
        val query = if (wantsPrompt) extractSearchQuery(raw, "chatgpt") else ""
        val launch = activity.packageManager.getLaunchIntentForPackage("com.openai.chatgpt")
        if (launch != null) {
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            startActivitySafely(launch)
            if (query.isNotBlank()) {
                val svc = AruuAccessibilityService.instance
                if (svc != null) {
                    Thread {
                        try {
                            Thread.sleep(1800)
                            svc.submitText(query)
                        } catch (_: Exception) {
                        }
                    }.start()
                    return "ChatGPT opened, prompt bheja ja raha hai: $query"
                }
                copyToClipboardInternal(query)
                return "ChatGPT opened. Prompt clipboard me hai (screen access on karo to auto-send hoga)."
            }
            return "ChatGPT opened"
        }
        openUrl(
            "https://chatgpt.com/" + if (query.isNotBlank()) "?q=${Uri.encode(query)}" else ""
        )
        return "ChatGPT web opened" + if (query.isNotBlank()) " with prompt" else ""
    }

    private fun setAlarm(raw: String): String {
        val match = Regex("(\\d{1,2})(?:[:.](\\d{2}))?").find(raw)
        var hour = match?.groupValues?.get(1)?.toIntOrNull() ?: 7
        val minute = match?.groupValues?.get(2)?.toIntOrNull() ?: 0
        val lower = raw.lowercase()
        if (hour in 1..11 &&
            (lower.contains("pm") || lower.contains("shaam") || lower.contains("raat") ||
                lower.contains("evening"))
        ) {
            hour += 12
        }
        if (hour !in 0..23 || minute !in 0..59) {
            return "Alarm time samajh nahi aaya. Bolo: '7:30 baje ka alarm lagao'"
        }
        startActivitySafely(
            Intent(AlarmClock.ACTION_SET_ALARM)
                .putExtra(AlarmClock.EXTRA_HOUR, hour)
                .putExtra(AlarmClock.EXTRA_MINUTES, minute)
                .putExtra(AlarmClock.EXTRA_MESSAGE, "ARUU AI alarm")
                .putExtra(AlarmClock.EXTRA_SKIP_UI, false)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
        return "Alarm set for %02d:%02d".format(hour, minute)
    }

    private fun mediaControl(lower: String): String {
        val am = activity.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        val key = when {
            lower.contains("pause") || lower.contains("band") || lower.contains("stop") ->
                KeyEvent.KEYCODE_MEDIA_PAUSE
            lower.contains("next") -> KeyEvent.KEYCODE_MEDIA_NEXT
            lower.contains("previous") || lower.contains("pichla") ->
                KeyEvent.KEYCODE_MEDIA_PREVIOUS
            else -> KeyEvent.KEYCODE_MEDIA_PLAY
        }
        am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, key))
        am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, key))
        return when (key) {
            KeyEvent.KEYCODE_MEDIA_PLAY -> "Music play bheja"
            KeyEvent.KEYCODE_MEDIA_PAUSE -> "Music pause bheja"
            KeyEvent.KEYCODE_MEDIA_NEXT -> "Next track"
            else -> "Previous track"
        }
    }

    private fun openNotes(): String {
        val launch = activity.packageManager.getLaunchIntentForPackage("com.google.android.keep")
        if (launch != null) {
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            startActivitySafely(launch)
            return "Notes (Google Keep) opened"
        }
        return "Notes app nahi mila. Text clipboard me copy kar diya hai."
    }
}
