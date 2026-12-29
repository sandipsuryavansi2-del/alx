package com.aruu.ai.app.access

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Screen access + control without root.
 *
 * Exposes the visible screen text to the AI and performs taps/typing/global
 * actions. The user must enable it once from Android Settings → Accessibility.
 */
class AruuAccessibilityService : AccessibilityService() {

    companion object {
        @Volatile
        var instance: AruuAccessibilityService? = null
            private set

        fun isEnabled(): Boolean = instance != null
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Screen content is read on demand for the AI; no background collection.
    }

    override fun onInterrupt() {}

    override fun onDestroy() {
        if (instance === this) instance = null
        super.onDestroy()
    }

    // -------------------------------------------------------------------------
    // Reading
    // -------------------------------------------------------------------------
    fun screenSummary(): String {
        val root = rootInActiveWindow ?: return ""
        val sb = StringBuilder()
        val pkg = root.packageName?.toString().orEmpty()
        if (pkg.isNotEmpty()) sb.append("App: ").append(pkg).append('\n')
        val seen = HashSet<String>()
        collectText(root, sb, seen, 0)
        return sb.toString().trim().take(20000)
    }

    private fun collectText(
        node: AccessibilityNodeInfo?,
        sb: StringBuilder,
        seen: MutableSet<String>,
        depth: Int
    ) {
        if (node == null || depth > 40 || sb.length > 20000) return
        val text = node.text?.toString()?.trim().orEmpty()
        val desc = node.contentDescription?.toString()?.trim().orEmpty()
        val label = text.ifEmpty { desc }
        if (label.isNotEmpty() && seen.add(label)) {
            when {
                node.isEditable -> sb.append("• [input] ")
                node.isClickable -> sb.append("• [tap] ")
                else -> sb.append("• ")
            }
            sb.append(label).append('\n')
        }
        for (i in 0 until node.childCount) {
            collectText(node.getChild(i), sb, seen, depth + 1)
        }
    }

    // -------------------------------------------------------------------------
    // Control
    // -------------------------------------------------------------------------
    fun clickText(target: String): Boolean {
        val wanted = target.trim()
        if (wanted.isEmpty()) return false
        val root = rootInActiveWindow ?: return false
        val matches = mutableListOf<AccessibilityNodeInfo>()
        collectMatches(root, wanted, matches, 0)
        if (matches.isEmpty()) return false
        val exact = matches.firstOrNull {
            it.text?.toString()?.equals(wanted, ignoreCase = true) == true ||
                it.contentDescription?.toString()?.equals(wanted, ignoreCase = true) == true
        }
        var node: AccessibilityNodeInfo? = exact ?: matches.first()
        var guard = 0
        while (node != null && !node.isClickable && guard < 12) {
            node = node.parent
            guard++
        }
        val clickable = node ?: return false
        return clickable.performAction(AccessibilityNodeInfo.ACTION_CLICK)
    }

    private fun collectMatches(
        node: AccessibilityNodeInfo?,
        target: String,
        out: MutableList<AccessibilityNodeInfo>,
        depth: Int
    ) {
        if (node == null || depth > 40 || out.size > 30) return
        val text = node.text?.toString().orEmpty()
        val desc = node.contentDescription?.toString().orEmpty()
        if (text.contains(target, ignoreCase = true) || desc.contains(target, ignoreCase = true)) {
            out.add(node)
        }
        for (i in 0 until node.childCount) {
            collectMatches(node.getChild(i), target, out, depth + 1)
        }
    }

    fun setTextOnFocused(text: String): Boolean {
        val root = rootInActiveWindow ?: return false
        val focused = try {
            root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
        } catch (e: Exception) {
            null
        }
        val node = if (focused != null && focused.isEditable) focused else findEditable(root, 0) ?: return false
        return setNodeText(node, text)
    }

    private fun setNodeText(node: AccessibilityNodeInfo, text: String): Boolean {
        val args = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
        }
        if (node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)) return true
        // Fallback for older/custom fields: focus, select all, paste-like set.
        node.performAction(AccessibilityNodeInfo.ACTION_FOCUS)
        return node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
    }

    private fun findEditable(node: AccessibilityNodeInfo?, depth: Int): AccessibilityNodeInfo? {
        if (node == null || depth > 40) return null
        if (node.isEditable && node.isEnabled) return node
        for (i in 0 until node.childCount) {
            findEditable(node.getChild(i), depth + 1)?.let { return it }
        }
        return null
    }

    /** Types into the focused field and presses the app's send button if found. */
    fun submitText(text: String): Boolean {
        val root = rootInActiveWindow ?: return false
        if (!setTextOnFocused(text)) return false
        val send = findClickableByLabel(root, "send", 0)
            ?: findClickableByLabel(root, "submit", 0)
            ?: findClickableByLabel(root, "arrow", 0)
        if (send != null && send.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return true
        val focused = try {
            root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
        } catch (e: Exception) {
            null
        }
        return focused?.performAction(AccessibilityNodeInfo.ACTION_CLICK) == true
    }

    private fun findClickableByLabel(
        node: AccessibilityNodeInfo?,
        label: String,
        depth: Int
    ): AccessibilityNodeInfo? {
        if (node == null || depth > 40) return null
        val text = node.text?.toString().orEmpty()
        val desc = node.contentDescription?.toString().orEmpty()
        if (node.isClickable &&
            (text.contains(label, ignoreCase = true) || desc.contains(label, ignoreCase = true))
        ) {
            return node
        }
        for (i in 0 until node.childCount) {
            findClickableByLabel(node.getChild(i), label, depth + 1)?.let { return it }
        }
        return null
    }

    fun global(action: String): Boolean {
        val id = when (action.lowercase().trim()) {
            "back" -> GLOBAL_ACTION_BACK
            "home" -> GLOBAL_ACTION_HOME
            "recents", "recent" -> GLOBAL_ACTION_RECENTS
            "notifications" -> GLOBAL_ACTION_NOTIFICATIONS
            "quick", "quick_settings", "quick settings" -> GLOBAL_ACTION_QUICK_SETTINGS
            "power", "power_menu" -> GLOBAL_ACTION_POWER_DIALOG
            else -> return false
        }
        return performGlobalAction(id)
    }

    fun performTap(x: Float, y: Float): Boolean = performGesture(120L) { path ->
        path.moveTo(x, y)
        path.lineTo(x, y)
    }

    fun performSwipe(x1: Float, y1: Float, x2: Float, y2: Float, durationMs: Long): Boolean =
        performGesture(durationMs.coerceIn(60L, 3000L)) { path ->
            path.moveTo(x1, y1)
            path.lineTo(x2, y2)
        }

    private fun performGesture(durationMs: Long, build: (Path) -> Unit): Boolean {
        val path = Path()
        build(path)
        val stroke = GestureDescription.StrokeDescription(path, 0, durationMs.coerceAtLeast(1))
        val gesture = GestureDescription.Builder().addStroke(stroke).build()
        val latch = CountDownLatch(1)
        val ok = AtomicBoolean(false)
        Handler(Looper.getMainLooper()).post {
            try {
                val dispatched = dispatchGesture(
                    gesture,
                    object : GestureResultCallback() {
                        override fun onCompleted(gestureDescription: GestureDescription?) {
                            ok.set(true)
                            latch.countDown()
                        }

                        override fun onCancelled(gestureDescription: GestureDescription?) {
                            ok.set(false)
                            latch.countDown()
                        }
                    },
                    null
                )
                if (!dispatched) latch.countDown()
            } catch (e: Exception) {
                latch.countDown()
            }
        }
        latch.await(3, TimeUnit.SECONDS)
        return ok.get()
    }
}
