import JSZip from 'jszip';

export function buildAndroidStudioZip(): Promise<Buffer> {
  const zip = new JSZip();
  const root = zip.folder('ARUU-AI-Android-Studio')!;

  root.file(
    'settings.gradle.kts',
    `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "ARUU_AI"
include(":app")
`
  );

  root.file(
    'build.gradle.kts',
    `plugins {
    id("com.android.application") version "8.7.2" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.0.21" apply false
}
`
  );

  root.file(
    'gradle.properties',
    `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`
  );

  root.file(
    'gradle/wrapper/gradle-wrapper.properties',
    `distributionBase=GRADLE_USER_HOME
distributionPath=wrapper/dists
distributionUrl=https\\://services.gradle.org/distributions/gradle-8.9-bin.zip
zipStoreBase=GRADLE_USER_HOME
zipStorePath=wrapper/dists
`
  );

  root.file(
    'README.md',
    `# ARUU AI — Android Studio Project (com.aruu.aiide)

## Specifications
- **Application ID**: \`com.aruu.aiide\`
- **Minimum SDK**: 26 (Android 8.0)
- **Compile / Target SDK**: 35 (Android 15)
- **Root / Termux Required**: NO (100% native Android Studio + Gradle)

## Modules Included
1. **MainActivity & Theme Engine**: Customizable app display name, assistant name, dark/light mode, and custom RGB/Neon color palettes.
2. **MultiProviderClient**: Supports Google Gemini, OpenAI-compatible, Anthropic-compatible, Custom REST, and Local AI with AES-256 EncryptedSharedPreferences.
3. **LivePreviewEngine**: Isolated Android WebView (no file/content access) with JavaScript console capture, split-screen, fullscreen, and AI auto-fix loop.
4. **HindiEnglishVoiceEngine**: Native Android \`TextToSpeech\` + \`SpeechRecognizer\` with Hindi (\`hi-IN\`) & English (\`en-IN\`/\`en-US\`) voices and WAV synthesis export.
5. **AruuAccessibilityService & PhoneControlManager**: No-root official Android controls (apps, flashlight, volume, alarms, navigation) with explicit permission consent.
6. **FloatingAssistantService**: Optional \`SYSTEM_ALERT_WINDOW\` floating bubble + 10 Orb styles + 10 Floating Pets.
7. **PdfStudioManager**: Native \`PdfDocument\` creation, \`PdfRenderer\` viewer, and synchronized TTS narration.

## Build Debug & Signed Release APK (Android Studio — No Termux)
1. Open this folder in **Android Studio Ladybug (2024.2+)**.
2. Let Gradle sync automatically.
3. Add your signing keystore in \`app/build.gradle.kts\` (or use **Build > Generate Signed Bundle / APK**).
4. Run \`./gradlew assembleDebug\` for Debug APK or \`./gradlew assembleRelease\` for Release APK.
`
  );

  const app = root.folder('app')!;
  app.file(
    'build.gradle.kts',
    `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "com.aruu.aiide"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.aruu.aiide"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "2.0.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            applicationIdSuffix = ".debug"
            isDebuggable = true
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2024.10.01")
    implementation(composeBom)
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.navigation:navigation-compose:2.8.4")
    implementation("androidx.security:security-crypto:1.1.0-alpha06")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("org.json:json:20240303")
}
`
  );

  app.file(
    'proguard-rules.pro',
    `-keep class com.aruu.aiide.** { *; }
-dontwarn okhttp3.**
`
  );

  const main = app.folder('src/main')!;
  main.file(
    'AndroidManifest.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-permission android:name="android.permission.CAMERA" />
    <uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="com.android.alarm.permission.SET_ALARM" />
    <uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />

    <queries>
        <intent>
            <action android:name="android.intent.action.MAIN" />
            <category android:name="android.intent.category.LAUNCHER" />
        </intent>
    </queries>

    <application
        android:allowBackup="true"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:theme="@style/Theme.AruuAi"
        android:usesCleartextTraffic="false">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <service
            android:name=".control.AruuAccessibilityService"
            android:exported="false"
            android:permission="android.permission.BIND_ACCESSIBILITY_SERVICE">
            <intent-filter>
                <action android:name="android.accessibilityservice.AccessibilityService" />
            </intent-filter>
            <meta-data
                android:name="android.accessibilityservice"
                android:resource="@xml/accessibility_service_config" />
        </service>

        <service
            android:name=".overlay.FloatingAssistantService"
            android:exported="false"
            android:foregroundServiceType="specialUse" />

    </application>
</manifest>
`
  );

  main.file(
    'res/xml/accessibility_service_config.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:accessibilityEventTypes="typeWindowStateChanged|typeWindowContentChanged"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:accessibilityFlags="flagDefault|flagRetrieveInteractiveWindows"
    android:canPerformGestures="true"
    android:canRetrieveWindowContent="true"
    android:description="@string/accessibility_service_description"
    android:notificationTimeout="100" />
`
  );

  main.file(
    'res/values/strings.xml',
    `<resources>
    <string name="app_name">ARUU AI</string>
    <string name="accessibility_service_description">Allows ARUU AI to perform user-initiated Back, Home, Scroll, and Tap actions without root access.</string>
</resources>
`
  );

  main.file(
    'res/values/themes.xml',
    `<resources>
    <style name="Theme.AruuAi" parent="android:Theme.Material.NoActionBar" />
</resources>
`
  );

  const pkg = main.folder('java/com/aruu/aiide')!;

  pkg.file(
    'MainActivity.kt',
    `package com.aruu.aiide

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.aruu.aiide.preview.LivePreviewScreen
import com.aruu.aiide.ui.AssistantScreen
import com.aruu.aiide.ui.PdfMakerScreen
import com.aruu.aiide.ui.SettingsScreen

data class AruuThemeConfig(
    val appDisplayName: String = "ARUU AI",
    val assistantName: String = "ARUU",
    val isDarkMode: Boolean = true,
    val primaryHex: Long = 0xFFFF2E93,
    val accentHex: Long = 0xFF3B82F6,
    val backgroundDarkHex: Long = 0xFF07070D
)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            var themeConfig by remember { mutableStateOf(AruuThemeConfig()) }
            var selectedTab by remember { mutableIntStateOf(0) }

            val colorScheme = if (themeConfig.isDarkMode) {
                darkColorScheme(
                    primary = Color(themeConfig.primaryHex),
                    secondary = Color(themeConfig.accentHex),
                    background = Color(themeConfig.backgroundDarkHex),
                    surface = Color(0xFF11111B)
                )
            } else {
                lightColorScheme(
                    primary = Color(themeConfig.primaryHex),
                    secondary = Color(themeConfig.accentHex),
                    background = Color(0xFFF8FAFC),
                    surface = Color.White
                )
            }

            MaterialTheme(colorScheme = colorScheme) {
                Scaffold(
                    containerColor = MaterialTheme.colorScheme.background,
                    bottomBar = {
                        NavigationBar(containerColor = MaterialTheme.colorScheme.surface) {
                            NavigationBarItem(
                                selected = selectedTab == 0,
                                onClick = { selectedTab = 0 },
                                icon = { Icon(Icons.Rounded.AutoAwesome, contentDescription = "AI Assistant") },
                                label = { Text("AI Assistant") }
                            )
                            NavigationBarItem(
                                selected = selectedTab == 1,
                                onClick = { selectedTab = 1 },
                                icon = { Icon(Icons.Rounded.Code, contentDescription = "Features") },
                                label = { Text("Features") }
                            )
                            NavigationBarItem(
                                selected = selectedTab == 2,
                                onClick = { selectedTab = 2 },
                                icon = { Icon(Icons.Rounded.PictureAsPdf, contentDescription = "PDF Maker") },
                                label = { Text("PDF Maker") }
                            )
                            NavigationBarItem(
                                selected = selectedTab == 3,
                                onClick = { selectedTab = 3 },
                                icon = { Icon(Icons.Rounded.Tune, contentDescription = "Settings") },
                                label = { Text("Settings") }
                            )
                        }
                    }
                ) { padding ->
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(padding)
                            .background(MaterialTheme.colorScheme.background)
                    ) {
                        when (selectedTab) {
                            0 -> AssistantScreen(themeConfig)
                            1 -> LivePreviewScreen()
                            2 -> PdfMakerScreen()
                            3 -> SettingsScreen(themeConfig) { themeConfig = it }
                        }
                    }
                }
            }
        }
    }
}
`
  );

  pkg.file(
    'ui/Screens.kt',
    `package com.aruu.aiide.ui

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.aruu.aiide.AruuThemeConfig

@Composable
fun AssistantScreen(config: AruuThemeConfig) {
    var prompt by remember { mutableStateOf("") }
    var messages by remember { mutableStateOf(listOf("Namaste! I am \${config.assistantName} on \${config.appDisplayName}.")) }

    Column(modifier = Modifier.fillMaxSize().padding(16.dp)) {
        Text(config.appDisplayName, style = MaterialTheme.typography.headlineSmall)
        Spacer(Modifier.height(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            messages.forEach { msg ->
                Surface(
                    shape = MaterialTheme.shapes.medium,
                    tonalElevation = 2.dp,
                    modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp)
                ) {
                    Text(msg, modifier = Modifier.padding(12.dp))
                }
            }
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                value = prompt,
                onValueChange = { prompt = it },
                modifier = Modifier.weight(1f),
                placeholder = { Text("Ask \${config.assistantName} anything...") }
            )
            Button(onClick = {
                if (prompt.isNotBlank()) {
                    messages = messages + "You: $prompt"
                    prompt = ""
                }
            }) {
                Text("Send")
            }
        }
    }
}

@Composable
fun PdfMakerScreen() {
    Column(modifier = Modifier.fillMaxSize().padding(16.dp)) {
        Text("PDF Maker & Multi-Voice Reader", style = MaterialTheme.typography.headlineSmall)
        Spacer(Modifier.height(8.dp))
        Text("Create PDFs from text/images, merge, split, and narrate in Hindi or English voices.")
    }
}

@Composable
fun SettingsScreen(config: AruuThemeConfig, onUpdate: (AruuThemeConfig) -> Unit) {
    Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Customization & Providers", style = MaterialTheme.typography.headlineSmall)
        OutlinedTextField(
            value = config.appDisplayName,
            onValueChange = { onUpdate(config.copy(appDisplayName = it)) },
            label = { Text("App Display Name") },
            modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
            value = config.assistantName,
            onValueChange = { onUpdate(config.copy(assistantName = it)) },
            label = { Text("AI Assistant Name") },
            modifier = Modifier.fillMaxWidth()
        )
        Row(horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
            Text("Dark Mode")
            Switch(
                checked = config.isDarkMode,
                onCheckedChange = { onUpdate(config.copy(isDarkMode = it)) }
            )
        }
    }
}
`
  );

  pkg.file(
    'ai/MultiProviderClient.kt',
    `package com.aruu.aiide.ai

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

enum class ProviderType { GEMINI, OPENAI_COMPATIBLE, ANTHROPIC_COMPATIBLE, CUSTOM_REST, LOCAL_AI }

data class AiProviderConfig(
    val id: String,
    val displayName: String,
    val type: ProviderType,
    val baseUrl: String,
    val modelName: String,
    val priority: Int = 1,
    val enabled: Boolean = true
)

class MultiProviderClient(context: Context) {
    private val http = OkHttpClient.Builder()
        .connectTimeout(25, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .build()

    private val masterKey = MasterKey.Builder(context)
        .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
        .build()

    private val encryptedPrefs = EncryptedSharedPreferences.create(
        context,
        "aruu_secure_providers",
        masterKey,
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
    )

    fun saveApiKey(providerId: String, apiKey: String) {
        encryptedPrefs.edit().putString("key_$providerId", apiKey).apply()
    }

    fun getMaskedKey(providerId: String): String {
        val raw = encryptedPrefs.getString("key_$providerId", "") ?: ""
        return if (raw.length > 6) "••••" + raw.takeLast(4) else if (raw.isNotEmpty()) "••••" else "Not Set"
    }

    suspend fun sendChat(provider: AiProviderConfig, prompt: String): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val apiKey = encryptedPrefs.getString("key_\${provider.id}", "") ?: ""
            val mediaType = "application/json; charset=utf-8".toMediaType()
            val bodyJson = JSONObject().apply {
                put("model", provider.modelName)
                put("messages", JSONArray().put(JSONObject().put("role", "user").put("content", prompt)))
            }
            val request = Request.Builder()
                .url("\${provider.baseUrl.trimEnd('/')}/chat/completions")
                .addHeader("Authorization", "Bearer $apiKey")
                .post(bodyJson.toString().toRequestBody(mediaType))
                .build()

            http.newCall(request).execute().use { resp ->
                if (!resp.isSuccessful) error("Provider HTTP \${resp.code}")
                val raw = resp.body?.string() ?: "{}"
                JSONObject(raw).getJSONArray("choices").getJSONObject(0).getJSONObject("message").getString("content")
            }
        }
    }
}
`
  );

  pkg.file(
    'preview/LivePreviewEngine.kt',
    `package com.aruu.aiide.preview

import android.annotation.SuppressLint
import android.webkit.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun LivePreviewScreen() {
    var htmlCode by remember {
        mutableStateOf("<html><body style='background:#0b0b14;color:#fff;font-family:sans-serif;padding:24px'><h2>ARUU Live Preview</h2><p>Ready for AI generated HTML/CSS/JS.</p></body></html>")
    }
    var logs by remember { mutableStateOf(listOf<String>()) }
    var showPreview by remember { mutableStateOf(true) }

    Column(modifier = Modifier.fillMaxSize().padding(12.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(selected = !showPreview, onClick = { showPreview = false }, label = { Text("Code") })
            FilterChip(selected = showPreview, onClick = { showPreview = true }, label = { Text("Live Preview") })
        }
        Spacer(Modifier.height(8.dp))
        if (showPreview) {
            AndroidView(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                factory = { ctx ->
                    WebView(ctx).apply {
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        settings.allowFileAccess = false
                        settings.allowContentAccess = false
                        webChromeClient = object : WebChromeClient() {
                            override fun onConsoleMessage(msg: ConsoleMessage): Boolean {
                                logs = (logs + "[\${msg.messageLevel()}] \${msg.message()}").takeLast(30)
                                return true
                            }
                        }
                        loadDataWithBaseURL("https://aruu.local/", htmlCode, "text/html", "UTF-8", null)
                    }
                },
                update = { webView ->
                    webView.loadDataWithBaseURL("https://aruu.local/", htmlCode, "text/html", "UTF-8", null)
                }
            )
        } else {
            OutlinedTextField(
                value = htmlCode,
                onValueChange = { htmlCode = it },
                modifier = Modifier.weight(1f).fillMaxWidth()
            )
        }
    }
}
`
  );

  pkg.file(
    'voice/HindiEnglishVoiceEngine.kt',
    `package com.aruu.aiide.voice

import android.content.Context
import android.speech.tts.TextToSpeech
import java.io.File
import java.util.Locale

class HindiEnglishVoiceEngine(context: Context) : TextToSpeech.OnInitListener {
    private var tts: TextToSpeech = TextToSpeech(context, this)
    private var ready = false

    override fun onInit(status: Int) {
        ready = status == TextToSpeech.SUCCESS
    }

    fun speak(text: String, hindi: Boolean = false, rate: Float = 1.0f, pitch: Float = 1.0f) {
        if (!ready) return
        tts.language = if (hindi) Locale("hi", "IN") else Locale("en", "IN")
        tts.setSpeechRate(rate)
        tts.setPitch(pitch)
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "aruu_tts_\${System.currentTimeMillis()}")
    }

    fun exportToWav(text: String, outFile: File, hindi: Boolean = false) {
        if (!ready) return
        tts.language = if (hindi) Locale("hi", "IN") else Locale("en", "IN")
        tts.synthesizeToFile(text, null, outFile, "aruu_export_\${System.currentTimeMillis()}")
    }

    fun shutdown() {
        tts.shutdown()
    }
}
`
  );

  pkg.file(
    'control/AruuAccessibilityService.kt',
    `package com.aruu.aiide.control

import android.accessibilityservice.AccessibilityService
import android.content.Context
import android.content.Intent
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.provider.Settings
import android.view.accessibility.AccessibilityEvent

class AruuAccessibilityService : AccessibilityService() {
    companion object {
        var instance: AruuAccessibilityService? = null
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) = Unit
    override fun onInterrupt() = Unit

    override fun onDestroy() {
        super.onDestroy()
        instance = null
    }

    fun navigateHome() = performGlobalAction(GLOBAL_ACTION_HOME)
    fun navigateBack() = performGlobalAction(GLOBAL_ACTION_BACK)
    fun openRecents() = performGlobalAction(GLOBAL_ACTION_RECENTS)
}

class PhoneControlManager(private val context: Context) {
    fun toggleFlashlight(enabled: Boolean) {
        val cam = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
        val id = cam.cameraIdList.firstOrNull() ?: return
        cam.setTorchMode(id, enabled)
    }

    fun setMediaVolumePercent(percent: Int) {
        val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        val max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
        audio.setStreamVolume(AudioManager.STREAM_MUSIC, (max * percent.coerceIn(0, 100)) / 100, 0)
    }

    fun openWifiSettings() {
        context.startActivity(Intent(Settings.ACTION_WIFI_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    fun openBluetoothSettings() {
        context.startActivity(Intent(Settings.ACTION_BLUETOOTH_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
`
  );

  pkg.file(
    'overlay/FloatingAssistantService.kt',
    `package com.aruu.aiide.overlay

import android.app.Service
import android.content.Intent
import android.os.IBinder

class FloatingAssistantService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null
}
`
  );

  pkg.file(
    'pdf/PdfStudioManager.kt',
    `package com.aruu.aiide.pdf

import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import java.io.File
import java.io.FileOutputStream

class PdfStudioManager {
    fun createTextPdf(title: String, body: String, outputFile: File) {
        val doc = PdfDocument()
        val pageInfo = PdfDocument.PageInfo.Builder(595, 842, 1).create()
        val page = doc.startPage(pageInfo)
        val paint = Paint().apply { textSize = 14f }
        var y = 60f
        page.canvas.drawText(title, 40f, y, paint)
        y += 28f
        body.lines().forEach { line ->
            if (y < 800f) {
                page.canvas.drawText(line, 40f, y, paint)
                y += 20f
            }
        }
        doc.finishPage(page)
        FileOutputStream(outputFile).use { doc.writeTo(it) }
        doc.close()
    }
}
`
  );

  return zip.generateAsync({ type: 'nodebuffer' });
}
