package com.aruu.ai.app.overlay

import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.view.animation.LinearInterpolator
import android.widget.LinearLayout
import android.widget.Toast
import com.aruu.ai.app.MainActivity
import com.aruu.ai.app.R

/**
 * Floating "Dynamic Island" pill with an animated RGB waveform.
 * Runs as a foreground service so it stays visible in the background.
 */
class AruuIslandService : Service() {

    companion object {
        const val ACTION_START = "com.aruu.ai.app.island.START"
        const val ACTION_STOP = "com.aruu.ai.app.island.STOP"
        const val ACTION_RGB_ON = "com.aruu.ai.app.island.RGB_ON"
        const val ACTION_RGB_OFF = "com.aruu.ai.app.island.RGB_OFF"

        private const val CHANNEL_ID = "aruu_voice_island"
        private const val NOTIF_ID = 4242

        @Volatile
        var isRunning = false
            private set

        @Volatile
        var rgbEnabled = true

        @Volatile
        var instance: AruuIslandService? = null
    }

    private val main = Handler(Looper.getMainLooper())
    private var windowManager: WindowManager? = null
    private var islandView: View? = null
    private var pillBg: GradientDrawable? = null
    private val bars = mutableListOf<View>()
    private var rgbAnimator: ValueAnimator? = null
    private val barAnimators = mutableListOf<ObjectAnimator>()

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        instance = this
        createChannel()
        startAsForeground()
        if (!Settings.canDrawOverlays(this)) {
            Toast.makeText(this, "Overlay permission needed for Dynamic Island", Toast.LENGTH_LONG).show()
            stopSelf()
            return
        }
        addIslandView()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> stopSelf()
            ACTION_RGB_ON -> setRgb(true)
            ACTION_RGB_OFF -> setRgb(false)
            else -> Unit
        }
        return START_STICKY
    }

    override fun onDestroy() {
        isRunning = false
        if (instance === this) instance = null
        rgbAnimator?.cancel()
        rgbAnimator = null
        barAnimators.forEach { it.cancel() }
        barAnimators.clear()
        try {
            islandView?.let { windowManager?.removeView(it) }
        } catch (_: Exception) {
        }
        islandView = null
        super.onDestroy()
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val mgr = getSystemService(NotificationManager::class.java)
            if (mgr.getNotificationChannel(CHANNEL_ID) == null) {
                val channel = NotificationChannel(
                    CHANNEL_ID,
                    getString(R.string.island_channel_name),
                    NotificationManager.IMPORTANCE_LOW
                )
                channel.setShowBadge(false)
                mgr.createNotificationChannel(channel)
            }
        }
    }

    private fun startAsForeground() {
        val openIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        val notification = builder
            .setSmallIcon(R.drawable.ic_aruu_island)
            .setContentTitle("ARUU voice assistant")
            .setContentText("Dynamic Island active")
            .setContentIntent(openIntent)
            .setOngoing(true)
            .build()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIF_ID, notification, android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIF_ID, notification)
        }
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun addIslandView() {
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        val pill = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(14), dp(9), dp(14), dp(9))
        }
        pill.setOnClickListener {
            try {
                startActivity(
                    Intent(this, MainActivity::class.java).addFlags(
                        Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                    )
                )
            } catch (_: Exception) {
            }
        }
        pillBg = GradientDrawable().apply {
            cornerRadius = dp(40).toFloat()
            setColor(Color.parseColor("#D90B0B14"))
            setStroke(dp(2), Color.parseColor("#FFEC4899"))
        }
        pill.background = pillBg

        // Waveform bars.
        for (i in 0 until 7) {
            val bar = View(this)
            val lp = LinearLayout.LayoutParams(dp(3), dp(14))
            lp.marginStart = dp(2)
            lp.marginEnd = dp(2)
            bar.layoutParams = lp
            val barBg = GradientDrawable().apply {
                cornerRadius = dp(2).toFloat()
                setColor(Color.parseColor("#FFEC4899"))
            }
            bar.background = barBg
            bar.pivotY = dp(7).toFloat()
            pill.addView(bar)
            bars.add(bar)

            val wave = ObjectAnimator.ofFloat(bar, "scaleY", 0.35f, 1f).apply {
                duration = 420L + i * 95L
                startDelay = i * 70L
                repeatMode = ValueAnimator.REVERSE
                repeatCount = ValueAnimator.INFINITE
                interpolator = LinearInterpolator()
                start()
            }
            barAnimators.add(wave)
        }

        islandView = pill
        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            } else {
                @Suppress("DEPRECATION")
                WindowManager.LayoutParams.TYPE_PHONE
            },
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            y = dp(10)
        }
        try {
            windowManager?.addView(pill, params)
            isRunning = true
        } catch (e: Exception) {
            Toast.makeText(this, "Island overlay failed: ${e.message}", Toast.LENGTH_LONG).show()
            stopSelf()
            return
        }
        setRgb(rgbEnabled)
    }

    fun setRgb(enabled: Boolean) {
        main.post {
            rgbEnabled = enabled
            if (enabled) {
                startRgbAnimator()
            } else {
                rgbAnimator?.cancel()
                rgbAnimator = null
                applyColors(330f)
            }
        }
    }

    private fun startRgbAnimator() {
        rgbAnimator?.cancel()
        rgbAnimator = ValueAnimator.ofFloat(0f, 360f).apply {
            duration = 4200
            repeatCount = ValueAnimator.INFINITE
            interpolator = LinearInterpolator()
            addUpdateListener { anim ->
                applyColors((anim.animatedValue as Float))
            }
            start()
        }
    }

    private fun applyColors(hue: Float) {
        val stroke = Color.HSVToColor(floatArrayOf(hue % 360f, 0.9f, 1f))
        pillBg?.setStroke(dp(2), stroke)
        bars.forEachIndexed { i, bar ->
            val color = Color.HSVToColor(floatArrayOf((hue + i * 30f) % 360f, 0.85f, 1f))
            (bar.background as? GradientDrawable)?.setColor(color)
        }
    }
}
