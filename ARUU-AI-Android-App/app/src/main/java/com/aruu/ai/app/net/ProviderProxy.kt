package com.aruu.ai.app.net

import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Native replacement for the web server's `/api/providers/proxy` and
 * `/api/providers/models` endpoints. Used for OpenAI / Anthropic / custom
 * OpenAI-compatible providers configured in the web app's Settings screen.
 */
class ProviderProxy {

    private fun respondJson(sink: NetSink, status: Int, payload: JSONObject) {
        sink.start(status, "application/json; charset=utf-8")
        sink.writeText(payload.toString())
        sink.end()
    }

    private fun hostOf(url: String): String = try {
        java.net.URI(url).host ?: url
    } catch (_: Exception) {
        url
    }

    /**
     * Turns an upstream error into a short, human-readable message. Providers
     * (and Cloudflare in front of them) often answer with a full HTML page, which
     * used to be dumped raw into the provider card.
     */
    private fun summarizeUpstreamError(status: Int, raw: String, url: String): String {
        val host = hostOf(url)
        val text = raw.trim()
        if (text.isEmpty()) return "Upstream HTTP $status from $host."
        try {
            val obj = JSONObject(text)
            val errObj = obj.optJSONObject("error")
            val msg = (errObj?.optString("message") ?: "")
                .ifBlank { errObj?.optString("type") ?: "" }
                .ifBlank { obj.optString("error", "") }
                .ifBlank { obj.optString("message", "") }
            if (msg.isNotBlank()) return "Upstream HTTP $status from $host: ${msg.take(300)}"
        } catch (_: Exception) {
        }
        if (text.startsWith("<")) {
            val title = Regex("<title[^>]*>([\\s\\S]*?)</title>", RegexOption.IGNORE_CASE)
                .find(text)?.groupValues?.get(1)
                ?.replace(Regex("\\s+"), " ")?.trim().orEmpty()
            val plain = text
                .replace(Regex("<script[\\s\\S]*?</script>", RegexOption.IGNORE_CASE), " ")
                .replace(Regex("<style[\\s\\S]*?</style>", RegexOption.IGNORE_CASE), " ")
                .replace(Regex("<!--[\\s\\S]*?-->"), " ")
                .replace(Regex("<[^>]+>"), " ")
                .replace("&nbsp;", " ")
                .replace(Regex("\\s+"), " ")
                .trim()
            val lower = "$title $plain".lowercase()
            val hint = when {
                lower.contains("cloudflare") || lower.contains("attention required") ||
                    lower.contains("just a moment") || lower.contains("access denied") ||
                    lower.contains("you have been blocked") ->
                    "The provider's security layer (Cloudflare) blocked the request."
                status == 401 || status == 403 -> "The provider denied access."
                status == 404 -> "Endpoint or model was not found."
                status == 429 -> "Rate limit reached."
                else -> ""
            }
            val snippet = title.ifBlank { plain }.take(140)
            return buildString {
                append("Upstream HTTP $status from $host.")
                if (hint.isNotEmpty()) append(" $hint")
                if (snippet.isNotEmpty()) append(" Server: \"$snippet\".")
                append(" Check the API key, model name and endpoint URL.")
            }
        }
        return "Upstream HTTP $status from $host: ${text.take(300)}"
    }

    private fun validateHttpsEndpoint(raw: String): String {
        val parsed = HttpUtil.parseUrlOrNull(raw)
            ?: throw IllegalArgumentException("Invalid endpoint URL.")
        if (parsed.scheme != "https") {
            throw IllegalArgumentException("Remote custom provider endpoints must use HTTPS.")
        }
        if (HttpUtil.isBlockedHost(parsed.host)) {
            throw IllegalArgumentException("Private or loopback addresses cannot be called via server proxy.")
        }
        return parsed.toString()
    }

    private fun buildHeaders(
        apiKey: String,
        authType: String,
        customHeaders: JSONObject?
    ): MutableMap<String, String> {
        val headers = linkedMapOf<String, String>("Content-Type" to "application/json")
        if (customHeaders != null) {
            val keys = customHeaders.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                val v = customHeaders.opt(k)
                if (k.isNotBlank() && v is String) headers[k.trim()] = v
            }
        }
        // Cloudflare-fronted APIs often reject OkHttp's default signature, so use a
        // normal mobile browser user agent unless the user configured their own.
        if (!headers.keys.any { it.equals("User-Agent", ignoreCase = true) }) {
            headers["User-Agent"] =
                "Mozilla/5.0 (Linux; Android 15; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
        }
        if (!headers.keys.any { it.equals("Accept", ignoreCase = true) }) {
            headers["Accept"] = "application/json"
        }
        if (apiKey.isNotEmpty()) {
            when (authType) {
                "x-api-key" -> headers["x-api-key"] = apiKey
                "api-key" -> headers["api-key"] = apiKey
                "none" -> Unit
                else -> headers["Authorization"] = "Bearer $apiKey"
            }
        }
        return headers
    }

    private fun isNullish(v: Any?): Boolean = v == null || v == JSONObject.NULL

    private fun putIfNotNull(target: JSONObject, key: String, value: Any?) {
        if (!isNullish(value)) target.put(key, value)
    }

    /** Reads a chain of nested JSON properties, mirroring JS `a ?? b ?? c`. */
    private fun firstNonNull(root: Any?, path: List<String>): Any? {
        var cur: Any? = root
        for (key in path) {
            if (cur is JSONObject) {
                val next = cur.opt(key)
                if (isNullish(next)) return null
                cur = next
            } else if (cur is JSONArray) {
                val idx = key.toIntOrNull() ?: return null
                if (idx < 0 || idx >= cur.length()) return null
                val next = cur.opt(idx)
                if (isNullish(next)) return null
                cur = next
            } else {
                return null
            }
        }
        return cur
    }

    private fun valueToText(v: Any?): String = when {
        isNullish(v) -> ""
        v is String -> v
        v is JSONObject || v is JSONArray -> v.toString()
        else -> v.toString()
    }

    fun proxy(body: String, sink: NetSink, handle: RequestHandle) {
        val startedAt = System.currentTimeMillis()
        try {
            val json = JSONObject(body.ifBlank { "{}" })
            val endpoint = json.optString("endpoint", "").trim()
            if (endpoint.isEmpty()) {
                respondJson(sink, 400, JSONObject().put("error", "Endpoint URL is required."))
                return
            }
            val format = json.optString("format", "openai").ifEmpty { "openai" }
            val apiKey = json.optString("apiKey", "")
            val authType = json.optString("authType", "bearer").ifEmpty { "bearer" }
            val customHeaders = json.optJSONObject("customHeaders")
            val customParams = json.optJSONObject("customParams")
            val model = json.optString("model", "")
            val messages = json.optJSONArray("messages") ?: JSONArray()
            val systemInstruction = json.optString("systemInstruction", "")
            val temperature: Any? = if (json.has("temperature") && !json.isNull("temperature")) {
                json.opt("temperature")
            } else {
                0.7
            }
            val maxTokens: Any? = if (json.has("maxTokens") && !json.isNull("maxTokens")) {
                json.opt("maxTokens")
            } else {
                1024
            }
            val testOnly = json.optBoolean("testOnly", false)

            val targetUrl = validateHttpsEndpoint(endpoint)
            val headers = buildHeaders(apiKey, authType, customHeaders)
            val promptMessages: JSONArray = if (testOnly) {
                JSONArray().put(JSONObject().put("role", "user").put("content", "Reply with OK"))
            } else {
                messages
            }

            val bodyPayload = JSONObject()
            if (format == "anthropic") {
                if (!headers.keys.any { it.equals("anthropic-version", ignoreCase = true) }) {
                    headers["anthropic-version"] = "2023-06-01"
                }
                bodyPayload.put("model", model.ifEmpty { "claude-3-5-sonnet-latest" })
                bodyPayload.put("max_tokens", maxTokens)
                putIfNotNull(bodyPayload, "system", systemInstruction.ifEmpty { null })
                val mapped = JSONArray()
                for (i in 0 until promptMessages.length()) {
                    val m = promptMessages.optJSONObject(i) ?: continue
                    mapped.put(
                        JSONObject()
                            .put("role", if (m.optString("role") == "assistant") "assistant" else "user")
                            .put("content", m.optString("content", ""))
                    )
                }
                bodyPayload.put("messages", mapped)
            } else if (format == "custom") {
                val openAiMessages = JSONArray()
                if (systemInstruction.isNotEmpty()) {
                    openAiMessages.put(JSONObject().put("role", "system").put("content", systemInstruction))
                }
                for (i in 0 until promptMessages.length()) openAiMessages.put(promptMessages.get(i))
                var lastUserText = ""
                for (i in promptMessages.length() - 1 downTo 0) {
                    val m = promptMessages.optJSONObject(i) ?: continue
                    if (m.optString("role") == "user") {
                        lastUserText = m.optString("content", "")
                        break
                    }
                }
                putIfNotNull(bodyPayload, "model", model.ifEmpty { null })
                bodyPayload.put("messages", openAiMessages)
                bodyPayload.put("prompt", lastUserText)
                putIfNotNull(bodyPayload, "system", systemInstruction.ifEmpty { null })
                bodyPayload.put("temperature", temperature)
                bodyPayload.put("max_tokens", maxTokens)
            } else {
                val openAiMessages = JSONArray()
                if (systemInstruction.isNotEmpty()) {
                    openAiMessages.put(JSONObject().put("role", "system").put("content", systemInstruction))
                }
                for (i in 0 until promptMessages.length()) openAiMessages.put(promptMessages.get(i))
                bodyPayload.put("model", model.ifEmpty { "gpt-4o-mini" })
                bodyPayload.put("messages", openAiMessages)
                bodyPayload.put("temperature", temperature)
                bodyPayload.put("max_tokens", maxTokens)
            }

            if (customParams != null) {
                val keys = customParams.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    if (k.isNotBlank()) {
                        val v = customParams.opt(k)
                        if (v == JSONObject.NULL) bodyPayload.remove(k.trim()) else bodyPayload.put(k.trim(), v)
                    }
                }
            }

            val client = HttpUtil.http.newBuilder()
                .callTimeout(30, TimeUnit.SECONDS)
                .readTimeout(30, TimeUnit.SECONDS)
                .build()
            val reqBuilder = Request.Builder().url(targetUrl).post(bodyPayload.toString().toRequestBody(JSON_MEDIA_TYPE))
            for ((k, v) in headers) {
                try {
                    reqBuilder.header(k, v)
                } catch (_: Exception) {
                }
            }
            val call = client.newCall(reqBuilder.build())
            handle.attach(call)
            call.execute().use { upstream ->
                val rawText = upstream.body?.string() ?: ""
                if (!upstream.isSuccessful) {
                    respondJson(
                        sink, upstream.code,
                        JSONObject().put("error", summarizeUpstreamError(upstream.code, rawText, targetUrl))
                    )
                    return
                }
                var reply = ""
                var usage: Any? = null
                val parsed = try {
                    JSONObject(rawText)
                } catch (e: Exception) {
                    null
                }
                if (parsed == null) {
                    // Could be a JSON string literal or plain text
                    val trimmed = rawText.trim()
                    reply = if (trimmed.startsWith("\"") && trimmed.endsWith("\"") && trimmed.length >= 2) {
                        try {
                            (org.json.JSONTokener(trimmed).nextValue() as? String) ?: trimmed.removeSurrounding("\"")
                        } catch (e2: Exception) {
                            trimmed.removeSurrounding("\"")
                        }
                    } else {
                        rawText.take(4000)
                    }
                } else {
                    usage = parsed.opt("usage").takeIf { !isNullish(it) }
                    if (format == "anthropic") {
                        val v = firstNonNull(parsed, listOf("content", "0", "text"))
                        reply = valueToText(v)
                    } else {
                        val chain = listOf(
                            listOf("choices", "0", "message", "content"),
                            listOf("choices", "0", "text"),
                            listOf("candidates", "0", "content", "parts", "0", "text"),
                            listOf("response"),
                            listOf("output_text"),
                            listOf("reply"),
                            listOf("result"),
                            listOf("answer"),
                            listOf("text"),
                            listOf("message")
                        )
                        for (path in chain) {
                            val v = firstNonNull(parsed, path)
                            if (!isNullish(v)) {
                                reply = valueToText(v)
                                break
                            }
                        }
                    }
                }
                val out = JSONObject()
                    .put("text", reply)
                    .put("latencyMs", System.currentTimeMillis() - startedAt)
                if (!isNullish(usage)) out.put("usage", usage)
                respondJson(sink, 200, out)
            }
        } catch (e: Exception) {
            respondJson(sink, 400, JSONObject().put("error", e.message ?: "Custom provider request failed."))
        } finally {
            handle.detach()
        }
    }

    fun models(body: String, sink: NetSink, handle: RequestHandle) {
        try {
            val json = JSONObject(body.ifBlank { "{}" })
            val baseUrl = json.optString("baseUrl", "")
            val endpoint = json.optString("endpoint", "")
            val apiKey = json.optString("apiKey", "")
            val authType = json.optString("authType", "bearer").ifEmpty { "bearer" }
            val customHeaders = json.optJSONObject("customHeaders")
            val sourceUrl = (baseUrl.ifBlank { endpoint }).trim()
            if (sourceUrl.isEmpty()) {
                respondJson(sink, 400, JSONObject().put("error", "Base URL or Endpoint is required."))
                return
            }
            val modelsUrl = when {
                sourceUrl.endsWith("/models") -> sourceUrl
                sourceUrl.contains("/chat/completions") -> sourceUrl.replace(Regex("/chat/completions.*$"), "/models")
                else -> "${sourceUrl.trimEnd('/')}/models"
            }
            val targetUrl = validateHttpsEndpoint(modelsUrl)
            val headers = buildHeaders(apiKey, authType, customHeaders)
            headers.remove("Content-Type")
            val client = HttpUtil.http.newBuilder()
                .callTimeout(15, TimeUnit.SECONDS)
                .readTimeout(15, TimeUnit.SECONDS)
                .build()
            val reqBuilder = Request.Builder().url(targetUrl).get()
            for ((k, v) in headers) {
                try {
                    reqBuilder.header(k, v)
                } catch (_: Exception) {
                }
            }
            val call = client.newCall(reqBuilder.build())
            handle.attach(call)
            call.execute().use { upstream ->
                val rawText = upstream.body?.string() ?: ""
                if (!upstream.isSuccessful) {
                    respondJson(
                        sink, upstream.code,
                        JSONObject().put("error", summarizeUpstreamError(upstream.code, rawText, targetUrl))
                    )
                    return
                }
                val root: Any? = try {
                    org.json.JSONTokener(rawText.trim()).nextValue()
                } catch (_: Exception) {
                    null
                }
                if (root == null) {
                    respondJson(
                        sink, 502,
                        JSONObject().put(
                            "error",
                            "The provider returned an invalid models response (not JSON). Check the base URL."
                        )
                    )
                    return
                }
                val modelIds = mutableListOf<String>()
                fun addId(value: Any?) {
                    val id = when (value) {
                        is String -> value
                        is JSONObject -> value.optString("id", "").ifEmpty {
                            value.optString("name", "").ifEmpty { value.optString("model", "") }
                        }
                        else -> ""
                    }.trim()
                    if (id.isNotEmpty() && !modelIds.contains(id)) modelIds.add(id)
                }
                fun readList(list: JSONArray?) {
                    if (list == null) return
                    for (i in 0 until list.length()) addId(list.opt(i))
                }
                when (root) {
                    is JSONArray -> readList(root)
                    is JSONObject -> {
                        val data = root.opt("data")
                        when (data) {
                            is JSONArray -> readList(data)
                            is JSONObject -> readList(data.optJSONArray("models") ?: data.optJSONArray("data"))
                            is String -> addId(data)
                        }
                        readList(root.optJSONArray("models"))
                        readList(root.optJSONArray("model_ids"))
                        readList(root.optJSONArray("available_models"))
                        if (modelIds.isEmpty()) {
                            val keys = root.keys()
                            while (keys.hasNext()) {
                                val k = keys.next()
                                if (k in listOf("object", "error", "usage")) continue
                                val v = root.opt(k)
                                if (v is JSONObject) addId(v)
                            }
                        }
                    }
                }
                val limited = JSONArray()
                for (id in modelIds.take(80)) limited.put(id)
                respondJson(sink, 200, JSONObject().put("models", limited))
            }
        } catch (e: Exception) {
            respondJson(sink, 400, JSONObject().put("error", e.message ?: "Model auto-detection failed."))
        } finally {
            handle.detach()
        }
    }
}
