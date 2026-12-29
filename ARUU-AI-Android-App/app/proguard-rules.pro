# Keep JS bridge methods reachable from WebView JavaScript
-keep class com.aruu.ai.app.bridge.AruuBridge { *; }
-keepclassmembers class com.aruu.ai.app.bridge.AruuBridge {
    @android.webkit.JavascriptInterface <methods>;
}

# OkHttp / Tink optional dependencies
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
-keep class com.google.crypto.tink.** { *; }
-dontwarn com.google.crypto.tink.**
