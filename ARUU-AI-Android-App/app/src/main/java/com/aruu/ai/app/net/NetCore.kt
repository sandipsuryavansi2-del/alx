package com.aruu.ai.app.net

import okhttp3.Call
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import org.json.JSONObject
import java.util.concurrent.TimeUnit

val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()

/** Destination for a proxied HttpClient response (implemented by the WebView bridge). */
interface NetSink {
    val isStarted: Boolean
    fun start(status: Int, contentType: String, headers: Map<String, String> = emptyMap())
    fun write(bytes: ByteArray)
    fun writeText(text: String) = write(text.toByteArray(Charsets.UTF_8))
    fun end()
    fun fail(message: String)
}

/** Tracks the currently running OkHttp call so JS AbortController can cancel it. */
class RequestHandle {
    @Volatile
    var cancelled: Boolean = false
        private set

    @Volatile
    private var currentCall: Call? = null

    fun attach(call: Call) {
        currentCall = call
        if (cancelled) {
            try {
                call.cancel()
            } catch (_: Exception) {
            }
        }
    }

    fun detach() {
        currentCall = null
    }

    fun cancel() {
        cancelled = true
        try {
            currentCall?.cancel()
        } catch (_: Exception) {
        }
    }
}

object HttpUtil {
    val http: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(180, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .callTimeout(0, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    fun httpForProxy(): OkHttpClient = http

    fun errorJson(message: String): String = JSONObject().put("error", message).toString()

    fun extractErrorMessage(raw: String): String {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return "Request failed"
        return try {
            val obj = JSONObject(trimmed)
            val err = obj.optJSONObject("error")
            if (err != null) {
                val msg = err.optString("message", "")
                if (msg.isNotBlank()) return msg
                val status = err.optString("status", "")
                if (status.isNotBlank()) return "$status error"
            }
            val flat = obj.optString("error", "")
            if (flat.isNotBlank()) return flat
            val message = obj.optString("message", "")
            if (message.isNotBlank()) return message
            trimmed.take(300)
        } catch (e: Exception) {
            trimmed.take(300)
        }
    }

    fun parseUrlOrNull(raw: String): HttpUrl? = raw.trim().toHttpUrlOrNull()

    /** Mirrors the SSRF guard used by the original web server. */
    fun isBlockedHost(hostname: String): Boolean {
        val lower = hostname.lowercase().trim('[', ']')
        if (lower == "localhost" || lower == "0.0.0.0" || lower == "::1" ||
            lower.endsWith(".local") || lower.endsWith(".internal")
        ) {
            return true
        }
        val ipv4 = Regex("^(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})$").matchEntire(lower)
        if (ipv4 != null) {
            val a = ipv4.groupValues[1].toIntOrNull() ?: -1
            val b = ipv4.groupValues[2].toIntOrNull() ?: -1
            if (a == 127 || a == 10 || a == 0 || (a == 169 && b == 254) ||
                (a == 172 && b in 16..31) || (a == 192 && b == 168)
            ) {
                return true
            }
        }
        if (lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80")) {
            return true
        }
        return false
    }
}
