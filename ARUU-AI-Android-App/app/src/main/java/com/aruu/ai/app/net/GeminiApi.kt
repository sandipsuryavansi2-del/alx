package com.aruu.ai.app.net

import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject

class GeminiException(message: String, val status: Int, val rateLimited: Boolean) : Exception(message)

/**
 * Native implementation of the Gemini "Interactions" REST API used by the web
 * server (google-genai SDK `ai.interactions.create`).
 *
 * POST https://generativelanguage.googleapis.com/v1beta/interactions
 * Header: x-goog-api-key
 */
class GeminiApi(private val apiKey: String) {

    private val base = "https://generativelanguage.googleapis.com/v1beta"

    private fun isRateLimit(status: Int, message: String): Boolean {
        if (status == 429) return true
        return Regex("429|rate limit|resource_exhausted|quota", RegexOption.IGNORE_CASE).containsMatchIn(message)
    }

    /** Temporary overload / high-demand errors are worth retrying. */
    private fun isTransientFailure(status: Int, message: String): Boolean {
        if (status == 429 || status == 500 || status == 502 || status == 503 || status == 504) return true
        return Regex(
            "high demand|overloaded|temporarily|try again later|resource_exhausted|rate limit|quota",
            RegexOption.IGNORE_CASE
        ).containsMatchIn(message)
    }

    private fun sleepBeforeRetry(attempt: Int, handle: RequestHandle): Boolean {
        val delayMs = if (attempt <= 1) 1500L else 4000L
        val end = System.currentTimeMillis() + delayMs
        while (System.currentTimeMillis() < end) {
            if (handle.cancelled) return false
            try {
                Thread.sleep(200)
            } catch (e: InterruptedException) {
                Thread.currentThread().interrupt()
                return false
            }
        }
        return !handle.cancelled
    }

    /** Keeps thinking level valid when switching between Lite and Hydrogen models. */
    private fun payloadForModel(payload: JSONObject, model: String): JSONObject {
        val copy = JSONObject(payload.toString()).put("model", model)
        val gc = copy.optJSONObject("generation_config") ?: return copy
        val thinking = gc.optString("thinking_level", "")
        if (model == "gemini-4-hydrogen" && thinking == "minimal") {
            gc.put("thinking_level", "low")
        } else if (model == "gemini-3.5-flash-lite" && (thinking == "medium" || thinking == "high")) {
            gc.put("thinking_level", "low")
        }
        return copy
    }

    private fun executeJsonOnce(payload: JSONObject, handle: RequestHandle): JSONObject {
        val request = Request.Builder()
            .url("$base/interactions")
            .header("x-goog-api-key", apiKey)
            .header("Accept", "application/json")
            .post(payload.toString().toRequestBody(JSON_MEDIA_TYPE))
            .build()
        val call = HttpUtil.http.newCall(request)
        handle.attach(call)
        call.execute().use { resp ->
            val raw = resp.body?.string() ?: ""
            if (!resp.isSuccessful) {
                val msg = HttpUtil.extractErrorMessage(raw)
                throw GeminiException(msg, resp.code, isRateLimit(resp.code, msg))
            }
            return try {
                JSONObject(raw)
            } catch (e: Exception) {
                throw GeminiException("Unexpected Gemini response format", 500, false)
            }
        }
    }

    /**
     * Non-streaming interaction creation: retries temporary high-demand errors
     * with backoff and alternates the fallback model when the primary stays
     * rate-limited/overloaded.
     */
    fun createInteraction(
        payload: JSONObject,
        handle: RequestHandle,
        allowFallback: Boolean = true
    ): JSONObject {
        val primaryModel = payload.optString("model", "gemini-4-hydrogen")
        val models = mutableListOf(primaryModel)
        if (allowFallback) {
            models.add(if (primaryModel == "gemini-3.5-flash-lite") "gemini-4-hydrogen" else "gemini-3.5-flash-lite")
        }
        var last: GeminiException? = null
        for ((modelIndex, model) in models.withIndex()) {
            val modelPayload = payloadForModel(payload, model)
            for (attempt in 1..2) {
                try {
                    return executeJsonOnce(modelPayload, handle)
                } catch (e: GeminiException) {
                    if (handle.cancelled) throw e
                    last = e
                    if (!isTransientFailure(e.status, e.message ?: "")) throw e
                    if (attempt < 2 && !sleepBeforeRetry(attempt, handle)) throw e
                }
            }
            if (modelIndex == models.lastIndex) break
        }
        throw last ?: GeminiException("Gemini request failed.", 500, false)
    }

    class StreamResult(val sources: List<JSONObject>, val interaction: JSONObject?)

    /**
     * Streaming interaction creation (SSE). Calls [onDelta] for each text delta.
     * Retries temporary errors only before any delta was emitted (retrying after
     * partial output would duplicate text), then tries the alternate model.
     */
    fun createStreamInteraction(
        payload: JSONObject,
        handle: RequestHandle,
        onDelta: (String) -> Unit
    ): StreamResult {
        val streamPayload = JSONObject(payload.toString())
        streamPayload.put("stream", true)
        val primaryModel = streamPayload.optString("model", "gemini-4-hydrogen")
        val models = mutableListOf(
            primaryModel,
            if (primaryModel == "gemini-3.5-flash-lite") "gemini-4-hydrogen" else "gemini-3.5-flash-lite"
        )
        var last: GeminiException? = null
        for ((modelIndex, model) in models.withIndex()) {
            val modelPayload = payloadForModel(streamPayload, model)
            for (attempt in 1..2) {
                var emitted = false
                try {
                    return streamOnce(modelPayload, handle) { delta ->
                        emitted = true
                        onDelta(delta)
                    }
                } catch (e: GeminiException) {
                    if (handle.cancelled) throw e
                    last = e
                    if (emitted || !isTransientFailure(e.status, e.message ?: "")) throw e
                    if (attempt < 2 && !sleepBeforeRetry(attempt, handle)) throw e
                }
            }
            if (modelIndex == models.lastIndex) break
        }
        throw last ?: GeminiException("Gemini stream failed.", 500, false)
    }

    private fun streamOnce(
        payload: JSONObject,
        handle: RequestHandle,
        onDelta: (String) -> Unit
    ): StreamResult {
        val request = Request.Builder()
            .url("$base/interactions")
            .header("x-goog-api-key", apiKey)
            .header("Accept", "text/event-stream")
            .post(payload.toString().toRequestBody(JSON_MEDIA_TYPE))
            .build()
        val call = HttpUtil.http.newCall(request)
        handle.attach(call)
        call.execute().use { resp ->
            if (!resp.isSuccessful) {
                val raw = resp.body?.string() ?: ""
                val msg = HttpUtil.extractErrorMessage(raw)
                throw GeminiException(msg, resp.code, isRateLimit(resp.code, msg))
            }
            val source = resp.body?.source() ?: throw GeminiException("Empty stream response", 500, false)
            var completed: JSONObject? = null
            var emittedAny = false
            val sources = mutableListOf<JSONObject>()
            while (true) {
                val line = source.readUtf8Line() ?: break
                val trimmed = line.trim()
                if (trimmed.isEmpty() || !trimmed.startsWith("data:")) continue
                val data = trimmed.removePrefix("data:").trim()
                if (data == "[DONE]") break
                if (data.isEmpty()) continue
                val event = try {
                    JSONObject(data)
                } catch (e: Exception) {
                    continue
                }
                when (event.optString("event_type")) {
                    "step.delta" -> {
                        val delta = event.optJSONObject("delta")
                        if (delta != null && delta.optString("type") == "text") {
                            val t = delta.opt("text") as? String ?: ""
                            if (t.isNotEmpty()) {
                                emittedAny = true
                                onDelta(t)
                            }
                        }
                    }
                    "interaction.completed" -> {
                        val inter = event.optJSONObject("interaction")
                        if (inter != null) {
                            completed = inter
                            collectSources(inter, sources)
                        }
                    }
                    "error" -> {
                        val err = event.optJSONObject("error")
                        val msg = (err?.opt("message") as? String)?.takeIf { it.isNotBlank() }
                            ?: event.opt("message") as? String
                            ?: "Gemini stream error"
                        throw GeminiException(msg, 500, isRateLimit(500, msg))
                    }
                }
            }
            if (!emittedAny && completed != null) {
                val fallbackText = outputTextOf(completed)
                if (fallbackText.isNotEmpty()) onDelta(fallbackText)
            }
            return StreamResult(sources.toList(), completed)
        }
    }

    /** Embedding request (models/gemini-embedding-2:batchEmbedContents). */
    fun embed(model: String, text: String, handle: RequestHandle): JSONObject {
        val requests = JSONArray().put(
            JSONObject()
                .put("model", "models/$model")
                .put("content", JSONObject().put("parts", JSONArray().put(JSONObject().put("text", text))))
        )
        val body = JSONObject().put("requests", requests)
        val request = Request.Builder()
            .url("$base/models/$model:batchEmbedContents")
            .header("x-goog-api-key", apiKey)
            .header("Accept", "application/json")
            .post(body.toString().toRequestBody(JSON_MEDIA_TYPE))
            .build()
        val call = HttpUtil.http.newCall(request)
        handle.attach(call)
        call.execute().use { resp ->
            val raw = resp.body?.string() ?: ""
            if (!resp.isSuccessful) {
                val msg = HttpUtil.extractErrorMessage(raw)
                throw GeminiException(msg, resp.code, isRateLimit(resp.code, msg))
            }
            return try {
                JSONObject(raw)
            } catch (e: Exception) {
                throw GeminiException("Unexpected embedding response format", 500, false)
            }
        }
    }

    companion object {
        /**
         * Extracts the concatenated text of the last model output step, mirroring
         * the google-genai SDK's `output_text` helper.
         */
        fun outputTextOf(interaction: JSONObject): String {
            val direct = interaction.opt("output_text") as? String ?: ""
            if (direct.isNotEmpty()) return direct
            val steps = interaction.optJSONArray("steps") ?: return ""
            val parts = mutableListOf<String>()
            var collecting = false
            var breakOuter = false
            for (i in steps.length() - 1 downTo 0) {
                if (breakOuter) break
                val step = steps.optJSONObject(i) ?: continue
                when (step.optString("type")) {
                    "user_input" -> break
                    "thought" -> continue
                    "model_output" -> {
                        val content = step.optJSONArray("content") ?: continue
                        for (j in content.length() - 1 downTo 0) {
                            val item = content.optJSONObject(j) ?: continue
                            if (item.optString("type") == "text") {
                                collecting = true
                                parts.add(item.opt("text") as? String ?: "")
                            } else if (collecting) {
                                breakOuter = true
                                break
                            }
                        }
                    }
                    else -> if (collecting) breakOuter = true
                }
            }
            return parts.reversed().joinToString("")
        }

        /** Collects url_citation annotations from model output steps. */
        fun collectSources(interaction: JSONObject, out: MutableList<JSONObject>) {
            val steps = interaction.optJSONArray("steps") ?: return
            for (i in 0 until steps.length()) {
                val step = steps.optJSONObject(i) ?: continue
                if (step.optString("type") != "model_output") continue
                val content = step.optJSONArray("content") ?: continue
                for (j in 0 until content.length()) {
                    val block = content.optJSONObject(j) ?: continue
                    if (block.optString("type") != "text") continue
                    val annotations = block.optJSONArray("annotations") ?: continue
                    for (k in 0 until annotations.length()) {
                        val ann = annotations.optJSONObject(k) ?: continue
                        if (ann.optString("type") == "url_citation") {
                            val url = ann.opt("url") as? String ?: ""
                            if (url.isNotEmpty()) {
                                val source = JSONObject().put("url", url)
                                val title = ann.opt("title") as? String ?: ""
                                if (title.isNotEmpty()) source.put("title", title)
                                out.add(source)
                            }
                        }
                    }
                }
            }
        }

        fun sourcesToJson(sources: List<JSONObject>): JSONArray {
            val arr = JSONArray()
            for (s in sources) arr.put(s)
            return arr
        }

        /** Extracts base64 audio data from the last audio output block. */
        fun outputAudioData(interaction: JSONObject): String {
            val direct = interaction.optJSONObject("output_audio")
            val directData = direct?.opt("data") as? String ?: ""
            if (directData.isNotEmpty()) return directData

            val steps = interaction.optJSONArray("steps") ?: return ""
            for (i in steps.length() - 1 downTo 0) {
                val step = steps.optJSONObject(i) ?: continue
                if (step.optString("type") == "user_input") break
                if (step.optString("type") != "model_output") continue
                val content = step.optJSONArray("content") ?: continue
                for (j in content.length() - 1 downTo 0) {
                    val item = content.optJSONObject(j) ?: continue
                    if (item.optString("type") == "audio") {
                        val data = item.opt("data") as? String ?: ""
                        if (data.isNotEmpty()) return data
                    }
                }
            }
            return ""
        }
    }
}
