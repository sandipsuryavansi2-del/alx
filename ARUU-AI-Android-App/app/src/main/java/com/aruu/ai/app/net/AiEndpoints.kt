package com.aruu.ai.app.net

import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

/**
 * Native equivalent of every `/api/ai/...` route from the ARUU AI Express server.
 * All Gemini calls use the user's own API key through [GeminiApi] (Interactions REST API).
 */
class AiEndpoints(private val apiKeyProvider: () -> String) {

    private fun requireGeminiKey(): String {
        val key = apiKeyProvider().trim()
        if (key.isEmpty()) {
            throw IllegalStateException(
                "Gemini API key is not set. Tap the gear icon in the ARUU AI header to add your Gemini API key, " +
                    "or configure another provider in Settings → AI Providers."
            )
        }
        return key
    }

    private fun respondJson(sink: NetSink, status: Int, body: String) {
        sink.start(status, "application/json; charset=utf-8")
        sink.writeText(body)
        sink.end()
    }

    private fun writeSse(sink: NetSink, payload: JSONObject) {
        sink.writeText("data: ${payload.toString()}\n\n")
    }

    private fun startSse(sink: NetSink) {
        sink.start(200, "text/event-stream; charset=utf-8", mapOf("Cache-Control" to "no-cache"))
    }

    // -------------------------------------------------------------------------
    // 1. /api/ai/chat
    // -------------------------------------------------------------------------
    fun chat(body: String, sink: NetSink, handle: RequestHandle) {
        var started = false
        try {
            val json = JSONObject(body.ifBlank { "{}" })
            val messages = json.optJSONArray("messages") ?: JSONArray()
            val systemInstruction = json.optString("systemInstruction", "")
            val model = resolveSafeModel(json.optString("model", "gemini-4-hydrogen"))
            val useWebSearch = json.optBoolean("useWebSearch", false)
            val attachments = json.optJSONArray("attachments") ?: JSONArray()
            val stream = json.optBoolean("stream", true)
            val genConfig = sanitizeGenerationConfig(
                json.optJSONObject("generationConfig") ?: json.optJSONObject("generation_config")
            )
            val respFormat = sanitizeResponseFormat(
                json.optJSONObject("responseFormat") ?: json.optJSONObject("response_format")
            )

            val api = GeminiApi(requireGeminiKey())
            val inputSteps = buildChatInput(messages, attachments)
            val payload = JSONObject()
                .put("model", model)
                .put("input", inputSteps)
                .put("store", false)
            if (systemInstruction.isNotEmpty()) payload.put("system_instruction", systemInstruction)
            if (useWebSearch) {
                payload.put("tools", JSONArray().put(JSONObject().put("type", "google_search")))
            }
            if (genConfig != null) payload.put("generation_config", genConfig)
            if (respFormat != null) payload.put("response_format", respFormat)

            if (!stream) {
                val interaction = api.createInteraction(payload, handle)
                val sources = mutableListOf<JSONObject>()
                GeminiApi.collectSources(interaction, sources)
                respondJson(
                    sink, 200,
                    JSONObject()
                        .put("text", GeminiApi.outputTextOf(interaction))
                        .put("sources", GeminiApi.sourcesToJson(sources))
                        .toString()
                )
                return
            }

            val sources = mutableListOf<JSONObject>()
            val result = api.createStreamInteraction(payload, handle) { delta ->
                if (!started) {
                    started = true
                    startSse(sink)
                }
                writeSse(sink, JSONObject().put("type", "delta").put("text", delta))
            }
            sources.addAll(result.sources)
            if (!started) {
                started = true
                startSse(sink)
            }
            writeSse(sink, JSONObject().put("type", "done").put("sources", GeminiApi.sourcesToJson(sources)))
            sink.end()
        } catch (e: Exception) {
            val message = e.message ?: "AI request failed."
            if (!started) {
                respondJson(sink, 500, HttpUtil.errorJson(message))
            } else {
                writeSse(sink, JSONObject().put("type", "error").put("error", message))
                sink.end()
            }
        }
    }

    // -------------------------------------------------------------------------
    // 2. /api/ai/generate-project (streaming markers + non-streaming schema)
    // -------------------------------------------------------------------------
    fun generateProject(body: String, sink: NetSink, handle: RequestHandle) {
        var started = false
        try {
            val json = JSONObject(body.ifBlank { "{}" })
            val prompt = json.optString("prompt", "")
            if (prompt.isEmpty()) {
                respondJson(sink, 400, HttpUtil.errorJson("Prompt is required."))
                return
            }
            val targetStack = json.optString("targetStack", "web")
            // "animation" mode powers AI Animation Studio: pure full-screen Canvas/WebGL/DOM
            // animations with NO website/game layout prompts leaking in from Auto Developer.
            val mode = json.optString("mode", "app").lowercase(Locale.US)
            val animationMode = mode == "animation" || json.optBoolean("animation", false)
            val existingFiles = json.optJSONArray("existingFiles") ?: JSONArray()
            val stream = json.optBoolean("stream", false)
            val model = resolveSafeModel(json.optString("model", "gemini-4-hydrogen"))
            val api = GeminiApi(requireGeminiKey())

            val stackInstructions = stackInstructions(targetStack)
            val existingSummary = if (existingFiles.length() > 0) {
                if (animationMode) {
                    "\nExisting animation files (this is an UPDATE: keep everything that already works and return the COMPLETE updated index.html):\n$existingFiles"
                } else {
                    "\nExisting project files to modify or extend without deleting working code:\n$existingFiles"
                }
            } else ""
            val userInput = if (animationMode) {
                "User animation request: $prompt$existingSummary"
            } else {
                "User Request: $prompt$existingSummary"
            }

            if (stream) {
                val streamSysPrompt = if (animationMode) {
                    ANIMATION_RULES
                } else {
                    "You are ARUU Auto Developer, an expert software engineer. $stackInstructions\n$GAME_RULES\n$WEB_DESIGN_RULES\n\n" +
                        "IMPORTANT OUTPUT FORMAT FOR LIVE CODE STREAMING:\n" +
                        "Output ONLY using these exact section markers (no markdown backtick fences around files, no extra commentary):\n" +
                        "<<<TITLE:Short Project Title>>>\n" +
                        "<<<DESCRIPTION:One sentence summary>>>\n" +
                        "<<<ENTRY:index.html>>>\n" +
                        "<<<FILE:index.html|html>>>\n" +
                        "...raw HTML code...\n" +
                        "<<<FILE:style.css|css>>>\n" +
                        "...raw CSS code...\n" +
                        "<<<FILE:app.js|javascript>>>\n" +
                        "...raw JS code...\n" +
                        "<<<END>>>"
                }
                val payload = JSONObject()
                    .put("model", model)
                    .put("system_instruction", streamSysPrompt)
                    .put("input", userInput)
                    .put("store", false)
                if (animationMode) {
                    payload.put("generation_config", JSONObject().put("max_output_tokens", 32768))
                }
                val accumulated = StringBuilder()
                api.createStreamInteraction(payload, handle) { delta ->
                    accumulated.append(delta)
                    if (!started) {
                        started = true
                        startSse(sink)
                    }
                    writeSse(sink, JSONObject().put("type", "delta").put("text", delta))
                }
                if (!started) {
                    started = true
                    startSse(sink)
                }
                val project = parseStreamedProjectOutput(accumulated.toString(), targetStack)
                if (animationMode) {
                    val title = project.optString("title", "").trim()
                    if (title.isEmpty() || title == "ARUU Live Project") project.put("title", "AI Animation")
                    project.put("description", "Live-code animation generated in ARUU AI Animation Studio.")
                    project.put("framework", "HTML / CSS / JS · Live Animation")
                }
                writeSse(sink, JSONObject().put("type", "done").put("project", project))
                sink.end()
                return
            }

            val schema = JSONObject()
                .put("type", "object")
                .put(
                    "properties",
                    JSONObject()
                        .put("title", stringProp())
                        .put("description", stringProp())
                        .put("framework", stringProp())
                        .put("entryFile", stringProp())
                        .put("files", filesSchema())
                )
                .put(
                    "required",
                    JSONArray().put("title").put("description").put("framework").put("entryFile").put("files")
                )
            val payload = JSONObject()
                .put("model", model)
                .put(
                    "system_instruction",
                    if (animationMode) {
                        "$ANIMATION_RULES\nReturn ONLY valid JSON matching the response schema (title, description, framework, entryFile, files)."
                    } else {
                        "You are ARUU Auto Developer, an expert software engineer. $stackInstructions\n$GAME_RULES\n$WEB_DESIGN_RULES"
                    }
                )
                .put("input", userInput)
                .put("store", false)
                .put(
                    "response_format",
                    JSONObject().put("type", "text").put("mime_type", "application/json").put("schema", schema)
                )
            val interaction = api.createInteraction(payload, handle)
            val parsed = extractJsonObject(GeminiApi.outputTextOf(interaction))
            respondJson(sink, 200, parsed.toString())
        } catch (e: Exception) {
            val message = e.message ?: "Project generation failed."
            if (!started) {
                respondJson(sink, 500, HttpUtil.errorJson(message))
            } else {
                writeSse(sink, JSONObject().put("type", "error").put("error", message))
                sink.end()
            }
        }
    }

    // -------------------------------------------------------------------------
    // 3. /api/ai/fix-project
    // -------------------------------------------------------------------------
    fun fixProject(body: String, sink: NetSink, handle: RequestHandle) {
        try {
            val json = JSONObject(body.ifBlank { "{}" })
            val files = json.optJSONArray("files") ?: JSONArray()
            if (files.length() == 0) {
                respondJson(sink, 400, HttpUtil.errorJson("No project files were provided for Auto-Fix."))
                return
            }
            val errors = json.optJSONArray("errors") ?: JSONArray()
            val instruction = json.optString("instruction", "").trim()
            val targetStack = json.optString("targetStack", "web")
            val mode = json.optString("mode", "app").lowercase(Locale.US)
            val animationMode = mode == "animation" || json.optBoolean("animation", false)
            val model = resolveSafeModel(json.optString("model", "gemini-4-hydrogen"))
            val api = GeminiApi(requireGeminiKey())

            val errorText = formatErrors(errors)
            val input = "Errors detected:\n$errorText\nAdditional instruction: ${instruction.ifEmpty { "(none)" }}\n" +
                "Target stack: $targetStack\nCurrent files:\n$files"
            val baseSystem = if (animationMode) {
                "You are ARUU AI Animation Debugger. The files below are a live-code animation that must run as a pure, " +
                    "full-screen, auto-playing animated visual inside a sandboxed iframe preview.\n" +
                    "$ANIMATION_RULES\n" +
                    "FIX ALL OF THESE PROBLEMS:\n" +
                    "- Runtime/console/syntax errors, undefined variables, broken APIs, external/CDN dependencies that fail offline.\n" +
                    "- Blank/black screen, missing first frame, missing resize/canvas sizing, or an animation loop that never starts.\n" +
                    "- Frozen/static frames, broken timers, bad delta-time math or a loop that stalls after a few frames.\n" +
                    "- Any website/app UI that does not belong in a pure animation: navbars, headers, hero sections, feature cards, " +
                    "pricing/FAQ blocks, stats/HUD/dashboard panels, stage/node/petal counters, headings, paragraphs, buttons, sliders or menus " +
                    "(keep only controls the user explicitly requested in the additional instruction; otherwise remove them completely).\n" +
                    "Return the COMPLETE updated contents of every project file (never a diff, never only changed lines, never omit unchanged files; " +
                    "never return an empty file unless it was already empty). Keep ALL CSS and JavaScript inline inside index.html."
            } else {
                "You are ARUU Auto Debugger. Fix ALL runtime/console errors and gameplay bugs in the provided project files " +
                    "while preserving all working functionality. $GAME_RULES\n$WEB_DESIGN_RULES\n" +
                    "Return the COMPLETE updated contents of every project file (never a diff, never only changed lines, never omit unchanged files; " +
                    "never return an empty file unless it was already empty). " +
                    "If an error is caused by sandbox restrictions (localStorage/SecurityError, blocked alert/confirm, external resources failing, " +
                    "or a keyboard-only game on a touch phone), fix the code so it works inside the sandboxed preview. " +
                    "If the game is frozen, blank, or not responding to controls, rewrite the broken game loop/input handling so the game starts immediately, " +
                    "draws a first frame, shows visible on-screen touch controls, and is fully playable on a phone."
            }

            // Attempt 1: marker format (same proven format as live project generation; no JSON escaping/truncation issues).
            var resolved: JSONObject? = null
            var lastError: Exception? = null
            try {
                val markerSystem = baseSystem +
                    "\n\nOUTPUT FORMAT (exact markers, no markdown fences around files, no extra commentary):\n" +
                    "<<<SUMMARY:One short sentence describing what you fixed>>>\n" +
                    "<<<FILE:index.html|html>>>\n...complete fixed HTML file...\n" +
                    "<<<FILE:style.css|css>>>\n...complete fixed CSS file...\n" +
                    "<<<FILE:app.js|javascript>>>\n...complete fixed JS file...\n" +
                    "<<<END>>>"
                val payload = JSONObject()
                    .put("model", model)
                    .put("system_instruction", markerSystem)
                    .put("input", input)
                    .put("store", false)
                    .put("generation_config", JSONObject().put("max_output_tokens", 32768))
                val interaction = api.createInteraction(payload, handle)
                val parsed = parseFixOutput(GeminiApi.outputTextOf(interaction))
                if ((parsed.optJSONArray("files")?.length() ?: 0) > 0) resolved = parsed
            } catch (e: Exception) {
                if (handle.cancelled) return
                if (e is GeminiException && (e.status == 401 || e.status == 403)) throw e
                lastError = e
            }

            // Attempt 2: strict JSON schema fallback (covers models that ignore marker formatting).
            if (resolved == null && !handle.cancelled) {
                try {
                    val schema = JSONObject()
                        .put("type", "object")
                        .put(
                            "properties",
                            JSONObject()
                                .put("fixSummary", stringProp())
                                .put("files", filesSchema())
                        )
                        .put("required", JSONArray().put("fixSummary").put("files"))
                    val payload = JSONObject()
                        .put("model", model)
                        .put("system_instruction", baseSystem)
                        .put("input", input)
                        .put("store", false)
                        .put("generation_config", JSONObject().put("max_output_tokens", 32768))
                        .put(
                            "response_format",
                            JSONObject().put("type", "text").put("mime_type", "application/json").put("schema", schema)
                        )
                    val interaction = api.createInteraction(payload, handle)
                    val parsed = extractJsonObject(GeminiApi.outputTextOf(interaction))
                    val fixed = parsed.optJSONArray("files")
                    if (fixed != null && fixed.length() > 0) {
                        if (parsed.optString("fixSummary").isBlank()) {
                            parsed.put("fixSummary", "Bugs fixed and project rerun.")
                        }
                        resolved = parsed
                    }
                } catch (e: Exception) {
                    if (handle.cancelled) return
                    lastError = e
                }
            }

            val result = resolved
            if (result == null) {
                if (handle.cancelled) return
                val msg = lastError?.message?.takeIf { it.isNotBlank() }
                    ?: "Auto-fix did not return any fixed files. Please try again."
                respondJson(sink, 500, HttpUtil.errorJson(msg))
                return
            }
            respondJson(sink, 200, result.toString())
        } catch (e: Exception) {
            if (!handle.cancelled) {
                respondJson(sink, 500, HttpUtil.errorJson(e.message ?: "Auto-fix failed."))
            }
        }
    }

    // -------------------------------------------------------------------------
    // 4. /api/ai/analyze-pdf
    // -------------------------------------------------------------------------
    fun analyzePdf(body: String, sink: NetSink, handle: RequestHandle) {
        try {
            val json = JSONObject(body.ifBlank { "{}" })
            val base64Pdf = json.optString("base64Pdf", "")
            if (base64Pdf.isEmpty()) {
                respondJson(sink, 400, HttpUtil.errorJson("PDF data is required."))
                return
            }
            val task = json.optString("task", "extract")
            val question = json.optString("question", "")
            val targetLanguage = json.optString("targetLanguage", "English")
            val model = resolveSafeModel(json.optString("model", "gemini-4-hydrogen"))
            val api = GeminiApi(requireGeminiKey())
            val documentBlock = JSONObject()
                .put("type", "document")
                .put("mime_type", "application/pdf")
                .put("data", base64Pdf)

            if (task == "extract") {
                val input = JSONArray()
                    .put(documentBlock)
                    .put(
                        JSONObject().put("type", "text").put(
                            "text",
                            "Extract the document title, a concise summary, key bullet points, and split the readable " +
                                "document content into clean sequential paragraphs suitable for text-to-speech narration " +
                                "(detecting language: \"hi\" for Hindi/Devanagari or \"en\" for English/Hinglish per paragraph)."
                        )
                    )
                val paragraphSchema = JSONObject()
                    .put("type", "object")
                    .put(
                        "properties",
                        JSONObject()
                            .put("id", JSONObject().put("type", "integer"))
                            .put("lang", stringProp())
                            .put("text", stringProp())
                    )
                    .put("required", JSONArray().put("id").put("lang").put("text"))
                val schema = JSONObject()
                    .put("type", "object")
                    .put(
                        "properties",
                        JSONObject()
                            .put("title", stringProp())
                            .put("summary", stringProp())
                            .put("keyPoints", JSONObject().put("type", "array").put("items", stringProp()))
                            .put(
                                "paragraphs",
                                JSONObject().put("type", "array").put("items", paragraphSchema)
                            )
                    )
                    .put(
                        "required",
                        JSONArray().put("title").put("summary").put("keyPoints").put("paragraphs")
                    )
                val payload = JSONObject()
                    .put("model", model)
                    .put("input", input)
                    .put("store", false)
                    .put(
                        "response_format",
                        JSONObject().put("type", "text").put("mime_type", "application/json").put("schema", schema)
                    )
                val interaction = api.createInteraction(payload, handle)
                respondJson(sink, 200, extractJsonObject(GeminiApi.outputTextOf(interaction)).toString())
                return
            }

            val taskPrompt = when (task) {
                "summarize" -> "Provide a clear, structured summary of this PDF with headings and key takeaways."
                "explain" -> "Explain the difficult concepts and paragraphs in this PDF in simple, easy-to-understand language."
                "questions" -> "Generate 8 thoughtful study questions with concise answers based on this PDF."
                "translate" -> "Translate the core content and key sections of this PDF accurately into $targetLanguage."
                else -> if (question.isNotEmpty()) question else "What is this PDF about?"
            }
            val input = JSONArray()
                .put(documentBlock)
                .put(JSONObject().put("type", "text").put("text", taskPrompt))
            val payload = JSONObject()
                .put("model", model)
                .put("input", input)
                .put("store", false)
            val interaction = api.createInteraction(payload, handle)
            respondJson(sink, 200, JSONObject().put("result", GeminiApi.outputTextOf(interaction)).toString())
        } catch (e: Exception) {
            respondJson(sink, 500, HttpUtil.errorJson(e.message ?: "PDF analysis failed."))
        }
    }

    // -------------------------------------------------------------------------
    // 5. /api/ai/analyze-image
    // -------------------------------------------------------------------------
    fun analyzeImage(body: String, sink: NetSink, handle: RequestHandle) {
        try {
            val json = JSONObject(body.ifBlank { "{}" })
            val base64Image = json.optString("base64Image", "")
            if (base64Image.isEmpty()) {
                respondJson(sink, 400, HttpUtil.errorJson("Image data is required."))
                return
            }
            val mimeType = json.optString("mimeType", "image/png")
            val prompt = json.optString("prompt", "Describe this image and extract any visible text.")
            val model = resolveSafeModel(json.optString("model", "gemini-4-hydrogen"))
            val api = GeminiApi(requireGeminiKey())
            val input = JSONArray()
                .put(
                    JSONObject()
                        .put("type", "image")
                        .put("mime_type", mimeType)
                        .put("data", base64Image)
                )
                .put(JSONObject().put("type", "text").put("text", prompt))
            val payload = JSONObject()
                .put("model", model)
                .put("input", input)
                .put("store", false)
            val interaction = api.createInteraction(payload, handle)
            respondJson(sink, 200, JSONObject().put("result", GeminiApi.outputTextOf(interaction)).toString())
        } catch (e: Exception) {
            respondJson(sink, 500, HttpUtil.errorJson(e.message ?: "Image analysis failed."))
        }
    }

    // -------------------------------------------------------------------------
    // 6. /api/ai/analyze-url
    // -------------------------------------------------------------------------
    fun analyzeUrl(body: String, sink: NetSink, handle: RequestHandle) {
        try {
            val json = JSONObject(body.ifBlank { "{}" })
            val rawUrl = json.optString("url", "").trim()
            val question = json.optString("question", "")
            val model = resolveSafeModel(json.optString("model", "gemini-4-hydrogen"))
            if (rawUrl.isEmpty()) {
                respondJson(sink, 400, HttpUtil.errorJson("Valid URL is required."))
                return
            }
            val parsed = HttpUtil.parseUrlOrNull(rawUrl)
                ?: throw IllegalArgumentException("Only http and https URLs are permitted.")
            if (parsed.scheme != "http" && parsed.scheme != "https") {
                throw IllegalArgumentException("Only http and https URLs are permitted.")
            }
            if (HttpUtil.isBlockedHost(parsed.host)) {
                throw IllegalArgumentException("Access to private, loopback, or metadata network addresses is blocked.")
            }
            val urlText = parsed.toString()
            val prompt = if (question.isNotEmpty()) {
                "Analyze $urlText and answer: $question. If the page cannot be accessed, clearly state that it could not be retrieved instead of guessing."
            } else {
                "Analyze the webpage at $urlText. Summarize its purpose, key features, useful information, and relevant links. If content cannot be retrieved, state so honestly."
            }
            val api = GeminiApi(requireGeminiKey())
            val payload = JSONObject()
                .put("model", model)
                .put("input", prompt)
                .put("tools", JSONArray().put(JSONObject().put("type", "url_context")))
                .put("store", false)
            val interaction = api.createInteraction(payload, handle)
            val sources = mutableListOf<JSONObject>()
            GeminiApi.collectSources(interaction, sources)
            respondJson(
                sink, 200,
                JSONObject()
                    .put("result", GeminiApi.outputTextOf(interaction))
                    .put("sources", GeminiApi.sourcesToJson(sources))
                    .toString()
            )
        } catch (e: Exception) {
            respondJson(sink, 400, HttpUtil.errorJson(e.message ?: "URL analysis failed."))
        }
    }

    // -------------------------------------------------------------------------
    // 6b. /api/ai/voice-intent
    // -------------------------------------------------------------------------
    fun voiceIntent(body: String, sink: NetSink, handle: RequestHandle) {
        try {
            val json = JSONObject(body.ifBlank { "{}" })
            val command = json.optString("command", "")
            if (command.isEmpty()) {
                respondJson(sink, 400, HttpUtil.errorJson("Voice command is required."))
                return
            }
            val assistantName = json.optString("assistantName", "ARUU")
            val model = resolveSafeModel(json.optString("model", "gemini-3.5-flash-lite"))
            val api = GeminiApi(requireGeminiKey())
            val systemInstruction =
                "You are $assistantName, a fast voice-controlled AI action router supporting Hindi, Hinglish, and English. Reply in the SAME language as the user.\n" +
                    "Classify the user's spoken/typed command into ONE action:\n" +
                    "- \"create_website\": user asks to build/make a website, landing page, or web app.\n" +
                    "- \"create_game\": user asks to make a small game (e.g., racing, snake, shooter, quiz).\n" +
                    "- \"generate_image\": user asks to draw/create an image directly inside ARUU AI.\n" +
                    "- \"open_chatgpt_image\": user specifically asks to go to ChatGPT (\"chatgpt me ja kar...\") to generate an image or prompt.\n" +
                    "- \"create_pdf\": user asks to create a PDF on a topic.\n" +
                    "- \"phone_control\": user asks to open a mobile app (YouTube, WhatsApp, Camera, Gallery, ChatGPT, Notes, Settings, Wi-Fi, Bluetooth), search inside an app (\"YouTube me lofi search karo\", \"Google me weather search karo\", \"ChatGPT me image banao\"), toggle flashlight, set volume/brightness, play/pause music, set alarm/reminder, navigate Home/Back/Recents, scroll/tap, read the screen, or write a note/shayari.\n" +
                    "- \"chat_answer\": general question, conversation, or explanation.\n\n" +
                    "IMPORTANT for voice speed:\n" +
                    "- For \"chat_answer\": answer the user's question DIRECTLY inside spokenReply in 1-3 short sentences (max 45 words), same language as the user. Put the same short answer in answerText. Never say you will answer later or tell them to open another app.\n" +
                    "- For all other actions: spokenReply is one short confirmation sentence (max 20 words) saying what you are doing/opening now.\n" +
                    "- Fill only the parameters needed for the chosen action."
            val schema = JSONObject()
                .put("type", "object")
                .put(
                    "properties",
                    JSONObject()
                        .put(
                            "action",
                            JSONObject().put("type", "string").put(
                                "enum",
                                JSONArray()
                                    .put("create_website")
                                    .put("create_game")
                                    .put("generate_image")
                                    .put("open_chatgpt_image")
                                    .put("create_pdf")
                                    .put("phone_control")
                                    .put("chat_answer")
                            )
                        )
                        .put("spokenReply", stringProp())
                        .put("projectPrompt", stringProp())
                        .put("imagePrompt", stringProp())
                        .put("pdfTopic", stringProp())
                        .put("phoneAction", stringProp())
                        .put("requiresConfirmation", JSONObject().put("type", "boolean"))
                        .put("answerText", stringProp())
                )
                .put("required", JSONArray().put("action").put("spokenReply"))
            val payload = JSONObject()
                .put("model", model)
                .put("system_instruction", systemInstruction)
                .put("input", command)
                .put("store", false)
                .put(
                    "generation_config",
                    JSONObject()
                        .put("thinking_level", if (model == "gemini-3.5-flash-lite") "minimal" else "low")
                        .put("max_output_tokens", 640)
                )
                .put(
                    "response_format",
                    JSONObject().put("type", "text").put("mime_type", "application/json").put("schema", schema)
                )
            val interaction = api.createInteraction(payload, handle)
            respondJson(sink, 200, extractJsonObject(GeminiApi.outputTextOf(interaction)).toString())
        } catch (e: Exception) {
            respondJson(sink, 500, HttpUtil.errorJson(e.message ?: "Voice intent routing failed."))
        }
    }

    // -------------------------------------------------------------------------
    // 6c. /api/ai/generate-art (SVG artwork)
    // -------------------------------------------------------------------------
    fun generateArt(body: String, sink: NetSink, handle: RequestHandle) {
        try {
            val json = JSONObject(body.ifBlank { "{}" })
            val prompt = json.optString("prompt", "")
            if (prompt.isEmpty()) {
                respondJson(sink, 400, HttpUtil.errorJson("Image prompt is required."))
                return
            }
            val model = resolveSafeModel(json.optString("model", "gemini-4-hydrogen"))
            val api = GeminiApi(requireGeminiKey())
            val systemInstruction =
                "Create a rich, vibrant, layered 800x600 SVG illustration matching the user prompt. Use gradients, clean " +
                    "geometric and organic paths, lighting glow, and deep contrast. Output ONLY valid standalone " +
                    "<svg viewBox=\"0 0 800 600\" xmlns=\"http://www.w3.org/2000/svg\">...</svg> inside JSON. Never include " +
                    "<script>, event handlers, or external image URLs."
            val schema = JSONObject()
                .put("type", "object")
                .put(
                    "properties",
                    JSONObject()
                        .put("title", stringProp())
                        .put("svgCode", stringProp())
                )
                .put("required", JSONArray().put("title").put("svgCode"))
            val payload = JSONObject()
                .put("model", model)
                .put("system_instruction", systemInstruction)
                .put("input", "Illustration prompt: $prompt")
                .put("store", false)
                .put(
                    "response_format",
                    JSONObject().put("type", "text").put("mime_type", "application/json").put("schema", schema)
                )
            val interaction = api.createInteraction(payload, handle)
            val parsed = extractJsonObject(GeminiApi.outputTextOf(interaction))
            val title = parsed.optString("title", "").ifBlank { "Generated Artwork" }
            val svg = parsed.optString("svgCode", "")
                .replace(Regex("<script[\\s\\S]*?>[\\s\\S]*?</script>", RegexOption.IGNORE_CASE), "")
                .replace(Regex("\\son\\w+=\"[^\"]*\""), "")
                .replace(Regex("\\son\\w+='[^']*'"), "")
            respondJson(sink, 200, JSONObject().put("title", title).put("svgCode", svg).toString())
        } catch (e: Exception) {
            respondJson(sink, 500, HttpUtil.errorJson(e.message ?: "Artwork generation failed."))
        }
    }

    // -------------------------------------------------------------------------
    // 6d. /api/ai/test-gemini-model
    // -------------------------------------------------------------------------
    fun testGeminiModel(body: String, sink: NetSink, handle: RequestHandle) {
        val startedAt = System.currentTimeMillis()
        try {
            val json = JSONObject(body.ifBlank { "{}" })
            val model = json.optString("model", "gemini-4-hydrogen")
            val rawPrompt = json.optString("prompt", "")
            val testPrompt = rawPrompt.trim().ifEmpty { "Reply with OK and a 6-word greeting." }
            val api = GeminiApi(requireGeminiKey())

            when (model) {
                "gemini-embedding-2" -> {
                    val result = api.embed("gemini-embedding-2", testPrompt, handle)
                    val values = result.optJSONArray("embeddings")
                        ?.optJSONObject(0)?.optJSONArray("values") ?: JSONArray()
                    val dims = values.length()
                    val previewValues = (0 until minOf(4, dims)).map {
                        String.format(Locale.US, "%.4f", values.optDouble(it, 0.0))
                    }
                    respondJson(
                        sink, 200,
                        JSONObject()
                            .put("ok", true)
                            .put("model", model)
                            .put("latencyMs", System.currentTimeMillis() - startedAt)
                            .put("dimensions", dims)
                            .put("preview", "Generated $dims-dim embedding vector [${previewValues.joinToString(", ")}...]")
                            .toString()
                    )
                }

                "gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts" -> {
                    val speechPrompt = rawPrompt.trim().ifEmpty { "Namaste! $model voice test successful." }
                    val speechInput: Any = if (model == "gemini-3.8-flash-tts") {
                        JSONArray().put(
                            JSONObject()
                                .put("type", "text")
                                .put("text", speechPrompt)
                                .put(
                                    "annotations",
                                    JSONArray().put(
                                        JSONObject()
                                            .put("type", "speech_metadata")
                                            .put("style", "Warm, clear futuristic assistant voice")
                                    )
                                )
                        )
                    } else {
                        speechPrompt
                    }
                    val payload = JSONObject()
                        .put("model", model)
                        .put("input", speechInput)
                        .put("response_format", JSONObject().put("type", "audio"))
                        .put(
                            "generation_config",
                            JSONObject().put(
                                "speech_config",
                                JSONArray().put(
                                    JSONObject()
                                        .put("language", "en-US")
                                        .put("voice", if (model == "gemini-3.8-flash-tts") "Puck" else "Kore")
                                )
                            )
                        )
                        .put("store", false)
                    val interaction = api.createInteraction(payload, handle, allowFallback = false)
                    val audioData = GeminiApi.outputAudioData(interaction)
                    val kb = Math.round(audioData.length * 3.0 / 4.0 / 1024.0)
                    respondJson(
                        sink, 200,
                        JSONObject()
                            .put("ok", audioData.isNotEmpty())
                            .put("model", model)
                            .put("latencyMs", System.currentTimeMillis() - startedAt)
                            .put("audioBase64", audioData)
                            .put("mimeType", "audio/wav")
                            .put(
                                "preview",
                                if (audioData.isNotEmpty()) "Synthesized WAV audio ($kb KB)"
                                else "Audio synthesis returned empty payload."
                            )
                            .toString()
                    )
                }

                "gemini-4-hydrogen", "gemini-3.5-flash-lite" -> {
                    val payload = JSONObject()
                        .put("model", model)
                        .put("input", testPrompt)
                        .put(
                            "generation_config",
                            JSONObject().put(
                                "thinking_level",
                                if (model == "gemini-3.5-flash-lite") "minimal" else "low"
                            )
                        )
                        .put("store", false)
                    val interaction = api.createInteraction(payload, handle, allowFallback = false)
                    val preview = GeminiApi.outputTextOf(interaction).trim().ifEmpty { "OK" }
                    respondJson(
                        sink, 200,
                        JSONObject()
                            .put("ok", true)
                            .put("model", model)
                            .put("latencyMs", System.currentTimeMillis() - startedAt)
                            .put("preview", preview)
                            .toString()
                    )
                }

                else -> respondJson(
                    sink, 400,
                    HttpUtil.errorJson("Unsupported free-tier Gemini model: $model")
                )
            }
        } catch (e: Exception) {
            respondJson(
                sink, 500,
                JSONObject()
                    .put("ok", false)
                    .put("latencyMs", System.currentTimeMillis() - startedAt)
                    .put("error", e.message ?: "Gemini model test failed.")
                    .toString()
            )
        }
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------
    private fun resolveSafeModel(model: String?): String =
        if (model == "gemini-3.5-flash-lite") "gemini-3.5-flash-lite" else "gemini-4-hydrogen"

    /** Only allow safe generation options from clients (thinking speed / output size). */
    private fun sanitizeGenerationConfig(json: JSONObject?): JSONObject? {
        if (json == null) return null
        val out = JSONObject()
        val thinking = json.optString("thinking_level", json.optString("thinkingLevel", ""))
        if (thinking == "minimal" || thinking == "low" || thinking == "medium" || thinking == "high") {
            out.put("thinking_level", thinking)
        }
        val maxTokens = if (json.has("max_output_tokens")) json.optInt("max_output_tokens", 0)
            else json.optInt("maxOutputTokens", 0)
        if (maxTokens > 0) out.put("max_output_tokens", minOf(maxTokens, 32768))
        if (json.has("temperature")) {
            val t = json.optDouble("temperature", Double.NaN)
            if (!t.isNaN() && t >= 0.0 && t <= 2.0) out.put("temperature", t)
        }
        val topP = if (json.has("top_p")) json.optDouble("top_p", Double.NaN)
            else json.optDouble("topP", Double.NaN)
        if (!topP.isNaN() && topP > 0.0 && topP <= 1.0) out.put("top_p", topP)
        val speech = json.opt("speech_config")
        if (speech != null) out.put("speech_config", speech)
        return if (out.length() > 0) out else null
    }

    /** Only allow JSON-schema / text structured output formats from clients. */
    private fun sanitizeResponseFormat(json: JSONObject?): JSONObject? {
        if (json == null) return null
        val type = json.optString("type", "text").ifBlank { "text" }
        if (type != "text" && type != "audio") return null
        val out = JSONObject().put("type", type)
        val mime = json.optString("mime_type", json.optString("mimeType", ""))
        if (mime.isNotEmpty()) out.put("mime_type", mime)
        val schema = json.optJSONObject("schema")
        if (schema != null) out.put("schema", schema)
        return out
    }

    private fun formatErrors(errors: JSONArray): String {
        val lines = mutableListOf<String>()
        for (i in 0 until errors.length()) {
            val text = when (val item = errors.opt(i)) {
                null -> ""
                is String -> item
                is JSONObject -> {
                    val level = item.optString("level", "")
                    val message = item.optString("message", "").ifEmpty { item.optString("text", "") }
                    if (level.isNotEmpty() && message.isNotEmpty()) "[$level] $message" else message.ifEmpty { level }
                }
                else -> item.toString()
            }.trim()
            if (text.isNotEmpty()) lines.add(text)
            if (lines.size >= 40) break
        }
        return if (lines.isEmpty()) {
            "(no console errors captured yet — inspect the code carefully and fix any gameplay, touch-control or runtime problems)"
        } else {
            lines.joinToString("\n").take(6000)
        }
    }

    private fun stringProp(): JSONObject = JSONObject().put("type", "string")

    private fun filesSchema(): JSONObject = JSONObject()
        .put("type", "array")
        .put(
            "items",
            JSONObject()
                .put("type", "object")
                .put(
                    "properties",
                    JSONObject()
                        .put("path", stringProp())
                        .put("language", stringProp())
                        .put("content", stringProp())
                )
                .put("required", JSONArray().put("path").put("language").put("content"))
        )

    private fun stackInstructions(targetStack: String): String = when (targetStack) {
        "python" ->
            "Generate a self-contained browser-playable Python/Web project OR clean Python script plus an " +
                "interactive HTML/Canvas wrapper in index.html so it runs live inside an isolated web preview."
        "kotlin" ->
            "Generate clean Android Kotlin + Jetpack Compose files AND include an interactive HTML/CSS/JS live " +
                "preview simulation in index.html so the user can test the UI immediately."
        "java" ->
            "Generate clean Java source files AND an interactive HTML/CSS/JS live preview in index.html."
        else ->
            "Generate a complete, polished, self-contained interactive HTML, CSS, and JavaScript project with " +
                "index.html as entryFile and a mobile viewport meta tag. Do not rely on external CDN scripts, " +
                "fonts, images or blocked URLs — everything must run offline inside the preview sandbox."
    }

    private fun buildChatInput(messages: JSONArray, attachments: JSONArray): JSONArray {
        val inputSteps = JSONArray()
        for (i in 0 until messages.length()) {
            val m = messages.optJSONObject(i) ?: continue
            val role = m.optString("role")
            if (role == "user") {
                val blocks = JSONArray()
                if (i == messages.length() - 1) {
                    for (j in 0 until attachments.length()) {
                        val att = attachments.optJSONObject(j) ?: continue
                        val kind = att.optString("kind")
                        val data = att.opt("data") as? String ?: ""
                        val mime = att.opt("mimeType") as? String ?: ""
                        if (data.isNotEmpty() && mime.isNotEmpty()) {
                            if (kind == "image") {
                                blocks.put(
                                    JSONObject().put("type", "image").put("mime_type", mime).put("data", data)
                                )
                            } else if (kind == "document") {
                                blocks.put(
                                    JSONObject().put("type", "document").put("mime_type", mime).put("data", data)
                                )
                            }
                        }
                    }
                }
                blocks.put(JSONObject().put("type", "text").put("text", m.opt("content") as? String ?: ""))
                inputSteps.put(JSONObject().put("type", "user_input").put("content", blocks))
            } else if (role == "assistant") {
                val content = m.opt("content") as? String ?: ""
                if (content.isNotEmpty()) {
                    inputSteps.put(
                        JSONObject().put("type", "model_output").put(
                            "content",
                            JSONArray().put(JSONObject().put("type", "text").put("text", content))
                        )
                    )
                }
            }
        }
        return inputSteps
    }

    companion object {
        /**
         * Dedicated system prompt for AI Animation Studio (`mode = "animation"`).
         * Deliberately does NOT include GAME_RULES / WEB_DESIGN_RULES: those demand navbars, hero
         * sections, feature grids, pricing/FAQ cards or game HUDs, which made the model output a
         * website/game shell instead of the requested pure animation.
         */
        private val ANIMATION_RULES = """
You are ARUU AI Animation Engine, an elite creative-coding animator and generative artist.
Your ONLY job: turn the user's request into ONE breathtaking, continuous, full-screen LIVE animation that runs instantly inside a sandboxed mobile iframe.

WHAT TO BUILD:
- A pure visual animation — like a looping video/GIF that happens to be coded: particles, glowing trees, galaxies, anime silhouettes, flowers, fireflies, waves, portals, rain, fireworks, abstract motion graphics, etc. — whatever the user asks for.
- Prefer HTML5 Canvas 2D (reliable, fast, crisp) or WebGL only for heavy particle workloads. Pure HTML + inline CSS + inline JavaScript in a single index.html file.
- Full-bleed stage: html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: #05060d; } with a canvas filling the whole viewport (100vw x 100vh, position fixed, inset 0). It must look cinematic on a portrait phone screen AND on desktop: center the composition, handle resize, orientation change and devicePixelRatio.
- Auto-play immediately on load; draw a visible first frame right away (never a blank screen); smooth requestAnimationFrame loop using delta-time; seamless loop or continuous evolution. Keep per-frame allocations low so it stays smooth on phones.
- Strong art direction: rich dark (or user-requested) background, vibrant glowing palette, depth layers, soft glow/bloom, gradients, particles with varied sizes/speeds, organic easing and subtle camera motion. Every element must be animated — no static screenshots.

HARD RULES — NEVER VIOLATE:
- NO website or app layout: NO navbar, NO header/hero section, NO feature cards, NO pricing/FAQ/footer, NO side panels, NO stats/HUD/dashboard boxes, NO headings or paragraphs about the animation, NO log/status text, NO stage/nodes/petals counters, NO progress bars, NO scrollbars or scrolling.
- NO interactive controls (no buttons, sliders, checkboxes, inputs, play/pause/replant/reset buttons, menus) unless the user explicitly asks for controls. The animation must auto-play and loop forever by itself.
- NO external resources of any kind: no CDNs, no imports, no libraries (no three.js, GSAP, p5.js), no web fonts, no remote images/videos/audio, no fetch/XHR/WebSocket. Everything must work 100% offline.
- NO localStorage/sessionStorage/cookies/alert/confirm/prompt.
- Do not use script type="module" with imports; one inline classic script is best (multiple inline scripts/styles are fine if clean).
- Never return an empty, partial or commented-out animation. No placeholders, no TODO, no "add your code here".

SELF-CHECK BEFORE FINISHING (do this silently):
- Every variable and function is defined; braces/parens balance; no syntax errors; no undefined APIs; canvas context exists; the animation loop actually starts on window load (or immediately if the script is at the end of body).
- The first painted frame already shows visible artwork (not just black): call resize() once, then start the loop immediately.
- For growth/bloom scenes (tree, flower, lotus etc.) start the growth animation promptly (within ~0.3s) and let it complete within a few seconds, then keep looping petals/particles/camera forever.

OUTPUT FORMAT (exact markers, no markdown code fences around files, no commentary before or after):
<<<TITLE:Short catchy title>>>
<<<DESCRIPTION:One short sentence>>>
<<<ENTRY:index.html>>>
<<<FILE:index.html|html>>>
...COMPLETE raw HTML file...
<<<END>>>
Put ALL CSS and JS inside index.html — do NOT output separate style.css or app.js files.
For updates: keep everything that already works and return the complete updated index.html.
""".trim()

        private const val GAME_RULES =
            "Always produce complete, clean, bug-free, self-contained code that works immediately inside a sandboxed iframe preview on a phone.\n" +
                "PREVIEW SANDBOX RULES (critical):\n" +
                "- The preview iframe has an opaque origin: localStorage, sessionStorage and cookies may throw SecurityError. NEVER rely on storage for game state or High Score; keep scores in in-memory JS variables (e.g. let highScore = 0) and, if you ever read storage, wrap it in try/catch.\n" +
                "- Never depend on alert(), confirm(), prompt(), window.open(), external CDNs, external fonts, remote images or network calls. Everything must work offline.\n" +
                "- index.html must include <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no\"> and a responsive layout/canvas that fits a phone screen without horizontal scrolling.\n" +
                "GAME RULES (for Snake, Racing, Shooter, Flappy, Arcade, Quiz, etc.):\n" +
                "- Render with smooth HTML5 Canvas + requestAnimationFrame, vivid colors/neon theme if requested, live Score + High Score + a working Restart button, and clear Start / Game Over states.\n" +
                "- Controls MUST work on touch phones AND desktop: add visible on-screen touch controls (directional D-pad / action buttons with pointerdown/pointerup/touchstart/touchend or swipe handling) AND keyboard controls (Arrow keys + WASD, calling e.preventDefault() on arrow/space keys). Never generate a keyboard-only game.\n" +
                "- Put touch-action:none, -webkit-user-select:none and user-select:none on the game canvas (and action buttons), call preventDefault() on touchstart/touchmove on the canvas, and handle pointer/touch events so touches do not scroll the page or cancel controls.\n" +
                "- The game must start immediately on page load: size the canvas responsively on load/resize, draw the first frame right away (never a blank screen), guard the animation loop, and let one failed line never freeze the whole game.\n" +
                "- Make scoring, collisions, level progression, pause/game-over and reset actually work and keep physics tuned so the game is genuinely playable (no instant death, no impossible obstacles).\n" +
                "- Link local relative CSS/JS files cleanly (e.g. style.css, app.js) with plain <link href=\"style.css\"> and <script src=\"app.js\"></script>; no build tools, ESM imports or npm packages."

        private const val WEB_DESIGN_RULES =
            "WEB DESIGN RULES (for websites / web apps):\n" +
                "- Make it look handcrafted and premium, never like an AI template: a real brand name, strong hero headline, clear value proposition, and real section copy (NO lorem ipsum, NO placeholder text).\n" +
                "- Futuristic visual language: dark glassy surfaces, layered gradient/mesh glows, neon accents used sparingly, fine 1px borders, generous spacing, and large display typography with a clear hierarchy.\n" +
                "- Complete page structure: sticky glass navbar with working mobile menu, hero + CTA, feature grid, showcase/gallery, stats, testimonial or pricing, FAQ, and a footer with links.\n" +
                "- Micro-interactions: hover lifts, visible focus states, subtle scroll-reveal with IntersectionObserver, animated gradient accents, and prefers-reduced-motion support.\n" +
                "- Responsive mobile-first layout: clamp() typography, CSS grid/flex, no horizontal overflow, 44px touch targets.\n" +
                "- Clean code: CSS variables, semantic HTML, accessible contrast, alt text, and inline SVG/CSS art (no external CDNs, fonts or images).\n" +
                "- Avoid the generic AI look: no giant emoji headings, no unstyled default buttons, no random gradient-on-everything, and no fake stats without labels."

        fun extractJsonObject(raw: String?): JSONObject {
            val text = (raw ?: "").trim()
            if (text.isEmpty()) return JSONObject()
            val cleaned = text
                .replace(Regex("^```(?:json)?\\s*", RegexOption.IGNORE_CASE), "")
                .replace(Regex("\\s*```$"), "")
                .trim()
            return try {
                JSONObject(cleaned)
            } catch (e: Exception) {
                val start = cleaned.indexOf('{')
                val end = cleaned.lastIndexOf('}')
                if (start != -1 && end > start) {
                    JSONObject(cleaned.substring(start, end + 1))
                } else {
                    throw IllegalStateException("AI returned an invalid JSON response.")
                }
            }
        }

        fun stripOuterCodeFences(content: String): String {
            val trimmed = content.trim()
            val match = Regex("^```[a-zA-Z0-9_-]*\\n([\\s\\S]*?)\\n?```$").matchEntire(trimmed)
            if (match != null) return match.groupValues[1]
            var out = content
            if (out.startsWith("\r\n")) out = out.substring(2) else if (out.startsWith("\n")) out = out.substring(1)
            if (out.endsWith("\r\n")) out = out.dropLast(2) else if (out.endsWith("\n")) out = out.dropLast(1)
            return out
        }

        fun parseStreamedProjectOutput(raw: String, fallbackStack: String): JSONObject {
            val cleaned = raw.trim()
            if (cleaned.isEmpty()) throw IllegalStateException("AI returned an empty project response.")

            if (cleaned.startsWith("{") ||
                Regex("^```(?:json)?\\s*\\{", RegexOption.IGNORE_CASE).containsMatchIn(cleaned)
            ) {
                val parsed = extractJsonObject(cleaned)
                val files = parsed.optJSONArray("files")
                if (files != null && files.length() > 0) return parsed
            }

            val titleMatch = Regex("<<<TITLE:([^\\n>]+)>>>").find(cleaned)
            val descMatch = Regex("<<<DESCRIPTION:([^\\n>]+)>>>").find(cleaned)
            val entryMatch = Regex("<<<ENTRY:([^\\n>]+)>>>").find(cleaned)
            val headerRegex = Regex("<<<FILE:([^|\\n>]+)\\|?([^>\\n]*)>>>")
            val matches = headerRegex.findAll(cleaned).toList()
            val files = JSONArray()

            for (i in matches.indices) {
                val m = matches[i]
                val filePath = m.groupValues[1].trim()
                val languageFromTag = m.groupValues[2].trim()
                val startIdx = m.range.last + 1
                val nextIdx = if (i + 1 < matches.size) {
                    matches[i + 1].range.first
                } else {
                    cleaned.indexOf("<<<END>>>", startIdx)
                }
                val endIdx = if (nextIdx != -1) nextIdx else cleaned.length
                if (startIdx > endIdx || startIdx > cleaned.length) continue
                val rawContent = cleaned.substring(startIdx, endIdx)
                val content = stripOuterCodeFences(rawContent)
                val ext = filePath.substringAfterLast('.', "txt")
                files.put(
                    JSONObject()
                        .put("path", filePath)
                        .put("language", languageFromTag.ifEmpty { ext })
                        .put("content", content)
                )
            }

            if (files.length() == 0) return extractJsonObject(cleaned)

            var entryFile = entryMatch?.groupValues?.get(1)?.trim().orEmpty()
            if (entryFile.isEmpty()) {
                for (i in 0 until files.length()) {
                    val p = files.getJSONObject(i).optString("path", "")
                    if (p.endsWith("index.html")) {
                        entryFile = p
                        break
                    }
                }
            }
            if (entryFile.isEmpty()) entryFile = files.getJSONObject(0).optString("path", "")

            val title = titleMatch?.groupValues?.get(1)?.trim()?.takeIf { it.isNotEmpty() } ?: "ARUU Live Project"
            val description = descMatch?.groupValues?.get(1)?.trim()?.takeIf { it.isNotEmpty() }
                ?: "Generated live inside ARUU Auto Developer."
            val framework = if (fallbackStack == "web") "HTML / CSS / JS" else fallbackStack.uppercase()

            return JSONObject()
                .put("title", title)
                .put("description", description)
                .put("framework", framework)
                .put("entryFile", entryFile)
                .put("files", files)
        }

        /**
         * Parses Auto-Fix output. Accepts marker format (<<<SUMMARY:...>>>, <<<FILE:path|lang>>>,
         * <<<END>>>) and JSON format ({fixSummary, files}), stripping fences/BOM noise and
         * rejecting empty file stubs so a malformed response can never wipe working code.
         */
        fun parseFixOutput(raw: String?): JSONObject {
            val cleaned = (raw ?: "").trim()
            if (cleaned.isEmpty()) throw IllegalStateException("AI returned an empty Auto-Fix response.")

            fun fromJson(text: String): JSONObject? {
                return try {
                    val parsed = extractJsonObject(text)
                    val jsonFiles = parsed.optJSONArray("files") ?: return null
                    if (jsonFiles.length() == 0) return null
                    val sanitized = JSONArray()
                    val seen = HashMap<String, Int>()
                    for (i in 0 until jsonFiles.length()) {
                        val f = jsonFiles.optJSONObject(i) ?: continue
                        val path = f.optString("path", "").trim().replace(Regex("^(\\.?/)+"), "")
                        if (path.isEmpty()) continue
                        val content = f.optString("content", "")
                        if (content.isBlank()) continue
                        val ext = path.substringAfterLast('.', "txt")
                        val lang = f.optString("language", "").trim().ifEmpty { ext }
                        val normalized = JSONObject()
                            .put("path", path)
                            .put("language", lang)
                            .put("content", content)
                        if (seen.containsKey(path)) {
                            sanitized.put(seen[path]!!, normalized)
                        } else {
                            seen[path] = sanitized.length()
                            sanitized.put(normalized)
                        }
                    }
                    if (sanitized.length() == 0) return null
                    val summary = parsed.optString("fixSummary", "").trim().ifEmpty { "Bugs fixed and project rerun." }
                    JSONObject().put("fixSummary", summary).put("files", sanitized)
                } catch (_: Exception) {
                    null
                }
            }

            // Some models answer with JSON even when markers are requested.
            if (cleaned.startsWith("{") ||
                Regex("^```(?:json)?\\s*\\{", RegexOption.IGNORE_CASE).containsMatchIn(cleaned)
            ) {
                fromJson(cleaned)?.let { return it }
            }

            val summaryMatch = Regex("<<<SUMMARY:([\\s\\S]*?)>>>").find(cleaned)
            val headerRegex = Regex("<<<FILE:([^|\\n>]+)\\|?([^>\\n]*)>>>")
            val matches = headerRegex.findAll(cleaned).toList()
            val ordered = LinkedHashMap<String, JSONObject>()
            for (i in matches.indices) {
                val m = matches[i]
                val filePath = m.groupValues[1].trim().replace(Regex("^(\\.?/)+"), "")
                if (filePath.isEmpty()) continue
                val languageFromTag = m.groupValues[2].trim()
                val startIdx = m.range.last + 1
                val nextIdx = if (i + 1 < matches.size) {
                    matches[i + 1].range.first
                } else {
                    val endTag = cleaned.indexOf("<<<END>>>", startIdx)
                    if (endTag != -1) endTag else cleaned.length
                }
                if (startIdx > nextIdx || startIdx > cleaned.length) continue
                val content = stripOuterCodeFences(cleaned.substring(startIdx, nextIdx))
                if (content.isBlank()) continue
                val ext = filePath.substringAfterLast('.', "txt")
                val fileObj = JSONObject()
                    .put("path", filePath)
                    .put("language", languageFromTag.ifEmpty { ext })
                    .put("content", content)
                ordered[filePath] = fileObj
            }

            if (ordered.isEmpty()) {
                fromJson(cleaned)?.let { return it }
                throw IllegalStateException("AI did not return any fixed files.")
            }

            val files = JSONArray()
            for (f in ordered.values) files.put(f)
            val summary = summaryMatch?.groupValues?.get(1)?.trim().orEmpty()
                .ifEmpty { "Bugs fixed and project rerun." }
            return JSONObject()
                .put("fixSummary", summary)
                .put("files", files)
        }
    }
}
