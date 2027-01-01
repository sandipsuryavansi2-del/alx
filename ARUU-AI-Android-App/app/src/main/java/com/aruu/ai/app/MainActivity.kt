package com.aruu.ai.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.AssetManager
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.util.Log
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.MimeTypeMap
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color as ComposeColor
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.aruu.ai.app.bridge.AruuBridge
import com.aruu.ai.app.config.SecureConfig
import com.aruu.ai.app.ui.SetupScreen
import com.aruu.ai.app.voice.NativeSpeech
import com.aruu.ai.app.voice.NativeTts
import java.io.File

class MainActivity : ComponentActivity() {

    private lateinit var config: SecureConfig
    private lateinit var bridge: AruuBridge
    private lateinit var nativeSpeech: NativeSpeech
    private var nativeTts: NativeTts? = null

    private val showSetup = mutableStateOf(false)
    private var webView: WebView? = null
    private var pendingFilePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingCameraUri: Uri? = null
    private var pendingCameraFile: File? = null
    private var pendingWebPermissionRequest: PermissionRequest? = null
    private var pendingAudioWebPermissionRequest: PermissionRequest? = null

    private val micPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (::nativeSpeech.isInitialized) nativeSpeech.onPermissionResult(granted)
        // A WebView getUserMedia({audio:true}) request (TinyASR recording) may be waiting for this permission.
        val audioReq = pendingAudioWebPermissionRequest
        pendingAudioWebPermissionRequest = null
        if (audioReq != null) {
            if (granted) requestWebPermissionIfNeeded(audioReq) else audioReq.deny()
        }
        if (!granted) {
            Toast.makeText(
                this,
                "Microphone permission is needed for voice input and TinyASR recording. Allow it from Android Settings → Apps → ARUU AI → Permissions.",
                Toast.LENGTH_LONG
            ).show()
        }
    }

    private val cameraPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val req = pendingWebPermissionRequest
        pendingWebPermissionRequest = null
        if (req != null) {
            if (granted) {
                requestWebPermissionIfNeeded(req)
            } else {
                req.deny()
                Toast.makeText(
                    this,
                    "Camera permission AR Camera FX ke liye zaroori hai. Settings → Apps → ARUU AI → Permissions se allow karo.",
                    Toast.LENGTH_LONG
                ).show()
            }
        }
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = pendingFilePathCallback
        pendingFilePathCallback = null
        val cameraUri = pendingCameraUri
        val cameraFile = pendingCameraFile
        pendingCameraUri = null
        pendingCameraFile = null
        if (callback == null) return@registerForActivityResult
        // Camera capture returns no Intent data: the photo lives at cameraUri.
        if (cameraUri != null) {
            val captured =
                result.resultCode == RESULT_OK &&
                    (cameraFile == null || (cameraFile.exists() && cameraFile.length() > 0))
            callback.onReceiveValue(if (captured) arrayOf(cameraUri) else null)
            return@registerForActivityResult
        }
        val data = result.data
        if (result.resultCode != RESULT_OK || data == null) {
            callback.onReceiveValue(null)
            return@registerForActivityResult
        }
        val uris = mutableListOf<Uri>()
        val clip = data.clipData
        if (clip != null) {
            for (i in 0 until clip.itemCount) {
                clip.getItemAt(i)?.uri?.let { uris.add(it) }
            }
        } else {
            data.data?.let { uris.add(it) }
        }
        callback.onReceiveValue(if (uris.isEmpty()) null else uris.toTypedArray())
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }

        config = SecureConfig(this)
        bridge = AruuBridge(this) { config.geminiApiKey to config.backendUrl }
        nativeSpeech = NativeSpeech(this) { type, payload -> bridge.postSpeechEvent(type, payload) }
        nativeTts = NativeTts(
            applicationContext,
            { id, type -> bridge.postTtsEvent(id, type) },
            { id, base64, mime, error -> bridge.postTtsFileEvent(id, base64, mime, error) }
        )
        bridge.speech = nativeSpeech
        bridge.tts = nativeTts
        showSetup.value = !config.onboardingDone

        setContent {
            MaterialTheme(
                colorScheme = darkColorScheme(
                    primary = ComposeColor(0xFFEC4899),
                    background = ComposeColor(0xFF07070D),
                    surface = ComposeColor(0xFF0E0E1A)
                )
            ) {
                AppContent()
            }
        }
    }

    @Composable
    private fun AppContent() {
        val setupVisible = showSetup.value
        BackHandler(enabled = setupVisible && config.onboardingDone) {
            showSetup.value = false
        }
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(ComposeColor(0xFF07070D))
                .windowInsetsPadding(WindowInsets.safeDrawing)
        ) {
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { ctx ->
                    createWebView(ctx).also { wv ->
                        webView = wv
                        bridge.webView = wv
                    }
                }
            )
            if (setupVisible) {
                SetupScreen(
                    initialKey = config.geminiApiKey,
                    initialBackend = config.backendUrl,
                    firstRun = !config.onboardingDone,
                    onSave = { key, backend ->
                        config.geminiApiKey = key
                        config.backendUrl = backend
                        config.onboardingDone = true
                        showSetup.value = false
                    },
                    onSkip = {
                        config.onboardingDone = true
                        showSetup.value = false
                    }
                )
            }
        }
    }

    /** Opens the native configuration overlay (called from the header gear button). */
    fun openNativeSettings() {
        showSetup.value = true
    }

    /** Launches the runtime microphone permission dialog. Returns true if launched. */
    fun requestMicPermission(): Boolean {
        return try {
            micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
            true
        } catch (e: Exception) {
            false
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView(context: Context): WebView {
        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/aruu/vision/", VisionAssetHandler(assets))
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        val wv = WebView(context)
        wv.layoutParams = ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        )
        wv.setBackgroundColor(Color.parseColor("#07070D"))

        val s = wv.settings
        s.javaScriptEnabled = true
        s.domStorageEnabled = true
        s.databaseEnabled = true
        s.allowFileAccess = true
        s.allowContentAccess = true
        s.javaScriptCanOpenWindowsAutomatically = true
        s.mediaPlaybackRequiresUserGesture = false
        s.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        s.cacheMode = WebSettings.LOAD_DEFAULT
        s.useWideViewPort = true
        s.loadWithOverviewMode = true
        s.builtInZoomControls = false
        s.displayZoomControls = false
        s.setSupportZoom(false)
        // Keep web layout at 100% even if the phone's system font size is huge (prevents broken/overflowing UI).
        s.textZoom = 100
        s.setSupportMultipleWindows(false)
        wv.overScrollMode = android.view.View.OVER_SCROLL_NEVER
        if (BuildConfig.DEBUG) {
            WebView.setWebContentsDebuggingEnabled(true)
        }

        wv.addJavascriptInterface(bridge, "AruuNative")

        val shimCode = try {
            assets.open("aruu/shim.js").bufferedReader(Charsets.UTF_8).use { it.readText() }
        } catch (e: Exception) {
            Log.w("MainActivity", "Unable to read shim: ${e.message}")
            ""
        }

        var injectedAtStart = false
        if (shimCode.isNotEmpty() && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            try {
                WebViewCompat.addDocumentStartJavaScript(
                    wv,
                    shimCode,
                    setOf("https://appassets.androidplatform.net")
                )
                injectedAtStart = true
            } catch (e: Exception) {
                injectedAtStart = false
            }
        }

        wv.webViewClient = object : WebViewClientCompat() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url
                val scheme = url.scheme?.lowercase() ?: ""
                if (scheme == "https" && url.host == "appassets.androidplatform.net") return false
                if (scheme == "about" || scheme == "blob" || scheme == "data" || scheme == "javascript") return false
                if (scheme == "http" || scheme == "https" || scheme == "mailto" || scheme == "tel") {
                    openExternalUrl(url.toString())
                }
                return true
            }

            override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                if (!injectedAtStart && shimCode.isNotEmpty()) {
                    view.evaluateJavascript(shimCode, null)
                }
            }

            override fun onPageFinished(view: WebView, url: String) {
                super.onPageFinished(view, url)
                if (!injectedAtStart && shimCode.isNotEmpty()) {
                    view.evaluateJavascript(shimCode, null)
                }
            }

            override fun onRenderProcessGone(view: WebView?, detail: RenderProcessGoneDetail?): Boolean {
                // WebView renderer crashed or was killed by Android to free memory.
                // Recover by recreating the activity instead of letting the whole app crash/hang.
                Log.w("MainActivity", "WebView renderer gone (crashed=${detail?.didCrash()}); restarting")
                try {
                    if (view != null) {
                        (view.parent as? ViewGroup)?.removeView(view)
                        view.destroy()
                    }
                } catch (_: Exception) {
                }
                if (webView === view) webView = null
                bridge.webView = null
                Toast.makeText(this@MainActivity, "ARUU AI restart ho raha hai...", Toast.LENGTH_SHORT).show()
                recreate()
                return true
            }
        }

        wv.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(consoleMessage: ConsoleMessage): Boolean {
                Log.d("AruuWebConsole", "${consoleMessage.message()} @${consoleMessage.lineNumber()}")
                return true
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                val host = request.origin?.host
                if (host != "appassets.androidplatform.net") {
                    request.deny()
                    return
                }
                requestWebPermissionIfNeeded(request)
            }

            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                if (!injectedAtStart && shimCode.isNotEmpty() && view != null && newProgress in 25..60) {
                    view.evaluateJavascript(shimCode, null)
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                pendingFilePathCallback?.onReceiveValue(null)
                pendingFilePathCallback = filePathCallback
                // <input type="file" accept="image/*" capture="environment"> → camera.
                if (fileChooserParams?.isCaptureEnabled == true) {
                    val cameraIntent = buildCameraCaptureIntent()
                    if (cameraIntent != null) {
                        try {
                            fileChooserLauncher.launch(cameraIntent)
                            return true
                        } catch (e: Exception) {
                            pendingCameraUri = null
                            pendingCameraFile = null
                            Log.w("MainActivity", "Camera capture unavailable: ${e.message}")
                        }
                    }
                }
                val intent = buildFileChooserIntent(fileChooserParams)
                return try {
                    fileChooserLauncher.launch(intent)
                    true
                } catch (e: Exception) {
                    pendingFilePathCallback = null
                    filePathCallback?.onReceiveValue(null)
                    false
                }
            }
        }

        wv.loadUrl("https://appassets.androidplatform.net/index.html")
        return wv
    }

    /**
     * Grants a WebView media permission request, first asking Android for whichever runtime permission is
     * still missing (microphone for getUserMedia audio — TinyASR recording & voice input — and camera for
     * AR Camera FX). Missing permissions are requested one at a time; the launcher callbacks call this
     * again until every requested resource is granted or denied.
     */
    private fun requestWebPermissionIfNeeded(request: PermissionRequest) {
        val wantsAudio = request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
        val wantsVideo = request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
        val audioGranted = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
        val videoGranted = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.CAMERA
        ) == PackageManager.PERMISSION_GRANTED

        if (wantsAudio && !audioGranted) {
            pendingWebPermissionRequest?.deny()
            pendingWebPermissionRequest = null
            pendingAudioWebPermissionRequest?.deny()
            pendingAudioWebPermissionRequest = request
            if (!requestMicPermission()) {
                pendingAudioWebPermissionRequest = null
                request.deny()
            }
            return
        }
        if (wantsVideo && !videoGranted) {
            pendingWebPermissionRequest?.deny()
            pendingWebPermissionRequest = request
            pendingAudioWebPermissionRequest?.deny()
            pendingAudioWebPermissionRequest = null
            try {
                cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
            } catch (e: Exception) {
                pendingWebPermissionRequest = null
                request.deny()
            }
            return
        }
        grantWebPermission(request)
    }

    private fun grantWebPermission(request: PermissionRequest) {
        val toGrant = request.resources.filter { res ->
            when (res) {
                PermissionRequest.RESOURCE_VIDEO_CAPTURE ->
                    ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
                PermissionRequest.RESOURCE_AUDIO_CAPTURE ->
                    ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
                else -> false
            }
        }
        if (toGrant.isEmpty()) request.deny() else request.grant(toGrant.toTypedArray())
    }

    /**
     * Serves bundled MediaPipe runtime assets from assets/aruu/vision/ with correct MIME types
     * (.wasm must be application/wasm, ES modules text/javascript) so offline AR works.
     */
    private class VisionAssetHandler(private val assetManager: AssetManager) : WebViewAssetLoader.PathHandler {
        override fun handle(path: String): WebResourceResponse? {
            val clean = path.trimStart('/')
            if (clean.isEmpty() || clean.contains("..")) return null
            return try {
                val stream = assetManager.open("aruu/vision/$clean")
                val mime = when {
                    clean.endsWith(".wasm", ignoreCase = true) -> "application/wasm"
                    clean.endsWith(".js", ignoreCase = true) || clean.endsWith(".mjs", ignoreCase = true) -> "text/javascript"
                    clean.endsWith(".json", ignoreCase = true) -> "application/json"
                    else -> "application/octet-stream"
                }
                val headers = mapOf(
                    "Cache-Control" to "public, max-age=86400"
                )
                WebResourceResponse(mime, null, 200, "OK", headers, stream)
            } catch (e: Exception) {
                null
            }
        }
    }

    private fun buildCameraCaptureIntent(): Intent? {
        return try {
            val dir = File(cacheDir, "camera").apply { mkdirs() }
            // Keep the cache small: drop captures older than a day.
            val cutoff = System.currentTimeMillis() - 24 * 60 * 60 * 1000L
            dir.listFiles()?.forEach { f -> if (f.isFile && f.lastModified() < cutoff) f.delete() }
            val photo = File(dir, "capture-${System.currentTimeMillis()}.jpg")
            val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", photo)
            val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, uri)
                addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                clipData = ClipData.newRawUri("aruu-camera-output", uri)
            }
            if (intent.resolveActivity(packageManager) == null) {
                photo.delete()
                return null
            }
            pendingCameraUri = uri
            pendingCameraFile = photo
            intent
        } catch (e: Exception) {
            Log.w("MainActivity", "Unable to prepare camera capture: ${e.message}")
            pendingCameraUri = null
            pendingCameraFile = null
            null
        }
    }

    private fun buildFileChooserIntent(params: WebChromeClient.FileChooserParams?): Intent {        val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
        }
        val accepts = params?.acceptTypes?.map { it.trim() }?.filter { it.isNotEmpty() } ?: emptyList()
        if (accepts.isNotEmpty()) {
            val mimes = accepts.mapNotNull { acceptToMime(it) }.distinct()
            when {
                mimes.size == 1 -> intent.type = mimes[0]
                mimes.size > 1 -> {
                    intent.type = "*/*"
                    intent.putExtra(Intent.EXTRA_MIME_TYPES, mimes.toTypedArray())
                }
                else -> {
                    val ext = accepts.first().removePrefix(".").lowercase()
                    val mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext)
                    if (mime != null) intent.type = mime
                }
            }
        }
        val allowMultiple = params?.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, allowMultiple)
        return intent
    }

    private fun acceptToMime(raw: String): String? {
        val v = raw.trim().lowercase()
        if (v.isEmpty() || v == "*/*" || v == "*") return null
        if (v.startsWith(".")) {
            return when (v) {
                ".pdf" -> "application/pdf"
                ".json" -> "application/json"
                ".txt", ".md", ".csv", ".js", ".ts", ".tsx", ".jsx", ".py", ".java", ".kt",
                ".html", ".htm", ".css", ".xml", ".yml", ".yaml" -> "text/plain"
                ".jpg", ".jpeg" -> "image/jpeg"
                ".png" -> "image/png"
                ".webp" -> "image/webp"
                ".gif" -> "image/gif"
                ".zip" -> "application/zip"
                ".mp3" -> "audio/mpeg"
                ".wav" -> "audio/wav"
                else -> MimeTypeMap.getSingleton().getMimeTypeFromExtension(v.removePrefix("."))
            }
        }
        if (v.contains("/")) return v
        return MimeTypeMap.getSingleton().getMimeTypeFromExtension(v)
    }

    private fun openExternalUrl(url: String) {
        try {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
        } catch (e: Exception) {
            Log.w("MainActivity", "Unable to open external URL: ${e.message}")
        }
    }

    override fun onResume() {
        super.onResume()
        webView?.onResume()
    }

    override fun onPause() {
        webView?.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        nativeTts?.shutdown()
        if (::nativeSpeech.isInitialized) nativeSpeech.shutdown()
        val wv = webView
        webView = null
        bridge.webView = null
        if (wv != null) {
            try {
                (wv.parent as? ViewGroup)?.removeView(wv)
                wv.stopLoading()
                wv.destroy()
            } catch (_: Exception) {
            }
        }
        super.onDestroy()
    }
}
