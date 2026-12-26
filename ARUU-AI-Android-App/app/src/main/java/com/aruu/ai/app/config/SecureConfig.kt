package com.aruu.ai.app.config

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

/**
 * Stores the user's Gemini API key and optional custom backend URL.
 * Preferred storage is AES-256 EncryptedSharedPreferences; if the keystore is
 * unavailable for any reason we fall back to private SharedPreferences.
 */
class SecureConfig(context: Context) {

    private val prefs: SharedPreferences = try {
        val appContext = context.applicationContext
        val masterKey = MasterKey.Builder(appContext)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        EncryptedSharedPreferences.create(
            appContext,
            "aruu_secure_config",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    } catch (e: Exception) {
        context.applicationContext.getSharedPreferences("aruu_config_fallback", Context.MODE_PRIVATE)
    }

    var geminiApiKey: String
        get() = prefs.getString(KEY_GEMINI_API_KEY, "") ?: ""
        set(value) {
            prefs.edit().putString(KEY_GEMINI_API_KEY, value.trim()).apply()
        }

    var backendUrl: String
        get() = prefs.getString(KEY_BACKEND_URL, "") ?: ""
        set(value) {
            prefs.edit().putString(KEY_BACKEND_URL, value.trim()).apply()
        }

    var onboardingDone: Boolean
        get() = prefs.getBoolean(KEY_ONBOARDING_DONE, false)
        set(value) {
            prefs.edit().putBoolean(KEY_ONBOARDING_DONE, value).apply()
        }

    val hasGeminiKey: Boolean
        get() = geminiApiKey.isNotBlank()

    val hasBackend: Boolean
        get() = backendUrl.isNotBlank()

    companion object {
        private const val KEY_GEMINI_API_KEY = "gemini_api_key"
        private const val KEY_BACKEND_URL = "backend_url"
        private const val KEY_ONBOARDING_DONE = "onboarding_done"
    }
}
