package com.aruu.ai.app.server

import android.util.Log
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.util.concurrent.ConcurrentHashMap

/**
 * Tiny loopback-only HTTP server that serves the current Auto Developer project
 * so it can be opened in Chrome at http://127.0.0.1:<port>/ while the app stays
 * running. Binds strictly to 127.0.0.1 and only serves in-memory project files.
 */
object PreviewServer {
    private var serverSocket: ServerSocket? = null
    private var thread: Thread? = null

    @Volatile
    private var running = false

    private val files = ConcurrentHashMap<String, Pair<String, String>>() // path -> (content, mime)

    @Volatile
    private var entryPath = "/index.html"

    @Volatile
    var port: Int = 0
        private set

    fun isRunning(): Boolean = running

    fun url(): String = if (running && port > 0) "http://127.0.0.1:$port/" else ""

    @Synchronized
    fun start(filesJson: String, entryFile: String): String {
        stop()
        try {
            val arr = org.json.JSONArray(filesJson)
            val map = LinkedHashMap<String, String>()
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val path = obj.optString("path", "").trim().trimStart('/')
                if (path.isEmpty()) continue
                map[path] = obj.optString("content", "")
            }
            if (map.isEmpty()) return "No files to serve"

            files.clear()
            for ((path, content) in map) files["/$path"] = content to mimeOf(path)

            val entry = entryFile.trim().trimStart('/')
            entryPath = "/" + entry.ifEmpty { map.keys.first() }
            if (!files.containsKey(entryPath)) {
                entryPath = files.keys.firstOrNull { it.endsWith(".html") } ?: files.keys.first()
            }

            val socket = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
            serverSocket = socket
            port = socket.localPort
            running = true
            thread = Thread {
                while (running) {
                    try {
                        val client = socket.accept()
                        Thread { handle(client) }.apply { isDaemon = true }.start()
                    } catch (e: Exception) {
                        if (running) Log.w("PreviewServer", "accept: ${e.message}")
                    }
                }
            }.apply {
                isDaemon = true
                start()
            }
            return "Preview server running at http://127.0.0.1:$port/"
        } catch (e: Exception) {
            running = false
            return "Preview server failed: ${e.message}"
        }
    }

    @Synchronized
    fun stop(): String {
        running = false
        try {
            serverSocket?.close()
        } catch (_: Exception) {
        }
        serverSocket = null
        thread = null
        port = 0
        return "Preview server stopped"
    }

    private fun handle(client: Socket) {
        try {
            client.use { socket ->
                val input = BufferedInputStream(socket.getInputStream())
                val output = BufferedOutputStream(socket.getOutputStream())
                val requestLine = readLine(input) ?: return
                while (true) {
                    val line = readLine(input) ?: break
                    if (line.isEmpty()) break
                }
                val parts = requestLine.split(" ")
                if (parts.size < 2) return
                val method = parts[0].uppercase()
                var path = parts[1].substringBefore('?').substringBefore('#')
                if (path == "/" || path.isEmpty()) path = entryPath
                path = try {
                    URLDecoder.decode(path, "UTF-8")
                } catch (_: Exception) {
                    path
                }
                if (path.contains("..")) {
                    respond(output, method, 400, "Bad request", "text/plain; charset=utf-8")
                    return
                }
                val file = files[path]
                    ?: files[path.trimEnd('/') + "/index.html"]
                if (file == null) {
                    respond(
                        output,
                        method,
                        404,
                        "<h1>404</h1><p>${path.replace("<", "&lt;")} not found</p>",
                        "text/html; charset=utf-8"
                    )
                    return
                }
                respond(output, method, 200, file.first, file.second)
            }
        } catch (e: Exception) {
            Log.w("PreviewServer", "handle: ${e.message}")
        }
    }

    private fun readLine(input: BufferedInputStream): String? {
        val sb = StringBuilder()
        while (true) {
            val b = input.read()
            if (b == -1) return if (sb.isEmpty()) null else sb.toString()
            if (b == '\n'.code) break
            if (b != '\r'.code) sb.append(b.toChar())
        }
        return sb.toString()
    }

    private fun respond(
        out: BufferedOutputStream,
        method: String,
        status: Int,
        body: String,
        mime: String
    ) {
        val bytes = body.toByteArray(Charsets.UTF_8)
        val reason = when (status) {
            200 -> "OK"
            400 -> "Bad Request"
            404 -> "Not Found"
            else -> "Error"
        }
        val header = "HTTP/1.1 $status $reason\r\n" +
            "Content-Type: $mime\r\n" +
            "Content-Length: ${bytes.size}\r\n" +
            "Cache-Control: no-store\r\n" +
            "Connection: close\r\n\r\n"
        out.write(header.toByteArray(Charsets.UTF_8))
        if (method != "HEAD") out.write(bytes)
        out.flush()
    }

    private fun mimeOf(path: String): String =
        when (path.substringAfterLast('.', "").lowercase()) {
            "html", "htm" -> "text/html; charset=utf-8"
            "css" -> "text/css; charset=utf-8"
            "js", "mjs" -> "application/javascript; charset=utf-8"
            "json" -> "application/json; charset=utf-8"
            "svg" -> "image/svg+xml"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "webp" -> "image/webp"
            "gif" -> "image/gif"
            "woff2" -> "font/woff2"
            "woff" -> "font/woff"
            "ttf" -> "font/ttf"
            "mp3" -> "audio/mpeg"
            "wav" -> "audio/wav"
            "txt", "md" -> "text/plain; charset=utf-8"
            else -> "application/octet-stream"
        }
}
