package com.aruu.ai.app.net

import android.content.Context
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.IOException

/**
 * Routes `/api/...` requests coming from the bundled web app to the native Kotlin
 * implementations (or forwards them to a user-configured backend server), and
 * proxies external HTTP(S) fetches without browser CORS restrictions.
 */
class AruuApiRouter(
    private val context: Context,
    private val configProvider: () -> Pair<String, String>
) {
    private val ai = AiEndpoints { configProvider().first }
    private val providers = ProviderProxy()

    fun route(target: String, method: String, headersJson: String, body: String, sink: NetSink, handle: RequestHandle) {
        val path = target.substringBefore('?')
        val (_, backendUrl) = configProvider()
        if (backendUrl.isNotBlank()) {
            val base = backendUrl.trim().trimEnd('/')
            forwardExternal(base + target, method, headersJson, body, sink, handle, isBackend = true)
            return
        }
        when (path) {
            "/api/ai/chat" -> ai.chat(body, sink, handle)
            "/api/ai/generate-project" -> ai.generateProject(body, sink, handle)
            "/api/ai/fix-project" -> ai.fixProject(body, sink, handle)
            "/api/ai/analyze-pdf" -> ai.analyzePdf(body, sink, handle)
            "/api/ai/analyze-image" -> ai.analyzeImage(body, sink, handle)
            "/api/ai/analyze-url" -> ai.analyzeUrl(body, sink, handle)
            "/api/ai/voice-intent" -> ai.voiceIntent(body, sink, handle)
            "/api/ai/generate-art" -> ai.generateArt(body, sink, handle)
            "/api/ai/test-gemini-model" -> ai.testGeminiModel(body, sink, handle)
            "/api/providers/proxy" -> providers.proxy(body, sink, handle)
            "/api/providers/models" -> providers.models(body, sink, handle)
            "/api/export-web-zip" -> serveExportAsset("exports/web-source.zip", "ARUU-AI-Web-Source-Code.zip", sink)
            "/api/export-android-zip" -> serveExportAsset("exports/android-template.zip", "ARUU-AI-Android-Studio.zip", sink)
            else -> {
                sink.start(404, "application/json; charset=utf-8")
                sink.writeText(HttpUtil.errorJson("Unknown API route: $path"))
                sink.end()
            }
        }
    }

    private fun serveExportAsset(assetPath: String, downloadName: String, sink: NetSink) {
        try {
            val bytes = context.assets.open(assetPath).use { it.readBytes() }
            sink.start(
                200, "application/zip",
                mapOf(
                    "Content-Disposition" to "attachment; filename=\"$downloadName\"",
                    "Content-Length" to bytes.size.toString()
                )
            )
            // Write in reasonably sized pieces so the WebView bridge stays responsive.
            val chunkSize = 64 * 1024
            var offset = 0
            while (offset < bytes.size) {
                val end = minOf(offset + chunkSize, bytes.size)
                sink.write(bytes.copyOfRange(offset, end))
                offset = end
            }
            sink.end()
        } catch (e: Exception) {
            if (!sink.isStarted) {
                sink.start(500, "application/json; charset=utf-8")
                sink.writeText(HttpUtil.errorJson("Failed to read bundled asset: ${e.message ?: "error"}"))
                sink.end()
            } else {
                sink.fail(e.message ?: "Failed to read bundled asset")
            }
        }
    }

    /**
     * Forwards an HTTP(S) request with OkHttp. Used for external cross-origin
     * fetch() calls from the web app and for the optional custom backend URL.
     */
    fun forwardExternal(
        url: String,
        method: String,
        headersJson: String,
        body: String,
        sink: NetSink,
        handle: RequestHandle,
        isBackend: Boolean = false
    ) {
        val parsed = HttpUtil.parseUrlOrNull(url)
            ?: run {
                sink.start(400, "application/json; charset=utf-8")
                sink.writeText(HttpUtil.errorJson("Invalid URL: $url"))
                sink.end()
                return
            }
        if (parsed.scheme != "http" && parsed.scheme != "https") {
            sink.start(400, "application/json; charset=utf-8")
            sink.writeText(HttpUtil.errorJson("Only http and https URLs are supported."))
            sink.end()
            return
        }

        val headers = JSONObject(headersJson.ifBlank { "{}" })
        val restricted = setOf(
            "host", "content-length", "connection", "accept-encoding", "origin", "referer",
            "user-agent", "cookie", "upgrade", "te", "keep-alive", "transfer-encoding"
        )
        val reqBuilder = Request.Builder()
            .url(parsed)
            .header("User-Agent", "ARUU-AI-Android/1.0")
        val keys = headers.keys()
        var contentType: String? = null
        while (keys.hasNext()) {
            val k = keys.next()
            val lower = k.lowercase()
            if (lower in restricted || lower.startsWith("sec-") || lower.startsWith(":")) continue
            val v = headers.opt(k)
            if (v !is String) continue
            if (lower == "content-type") contentType = v
            try {
                reqBuilder.header(k, v)
            } catch (_: Exception) {
            }
        }

        val upperMethod = method.uppercase().ifBlank { "GET" }
        val requestBody = if (upperMethod == "GET" || upperMethod == "HEAD") {
            null
        } else {
            body.toRequestBody(contentType?.let { safeMediaType(it) })
        }
        reqBuilder.method(upperMethod, requestBody)

        val call = HttpUtil.http.newCall(reqBuilder.build())
        handle.attach(call)
        try {
            call.execute().use { resp ->
                val ct = resp.header("Content-Type") ?: "application/octet-stream"
                val extra = linkedMapOf<String, String>()
                resp.header("Content-Disposition")?.let { extra["Content-Disposition"] = it }
                sink.start(resp.code, ct, extra)
                val input = resp.body?.byteStream()
                if (input != null) {
                    input.use { stream ->
                        val buf = ByteArray(32 * 1024)
                        while (true) {
                            if (handle.cancelled) break
                            val n = try {
                                stream.read(buf)
                            } catch (e: IOException) {
                                if (handle.cancelled) break
                                throw e
                            }
                            if (n <= 0) break
                            sink.write(if (n == buf.size) buf.copyOf() else buf.copyOf(n))
                        }
                    }
                }
                sink.end()
            }
        } catch (e: Exception) {
            if (handle.cancelled) {
                sink.fail("Request cancelled")
            } else if (sink.isStarted) {
                sink.fail(e.message ?: "Network error")
            } else {
                sink.start(502, "application/json; charset=utf-8")
                sink.writeText(HttpUtil.errorJson(e.message ?: "Network request failed"))
                sink.end()
            }
        } finally {
            handle.detach()
        }
    }

    private fun safeMediaType(value: String) = try {
        value.toMediaTypeOrNull()
    } catch (e: Exception) {
        null
    }
}
