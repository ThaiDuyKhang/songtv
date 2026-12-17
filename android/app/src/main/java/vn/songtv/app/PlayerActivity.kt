package vn.songtv.app

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.PlayerView

class PlayerActivity : AppCompatActivity() {

    private var player: ExoPlayer? = null
    private var webView: WebView? = null
    private lateinit var urls: List<String>
    private var attempts: List<Pair<String, String>> = emptyList()
    private var attemptIdx = 0
    private var nativeFails = 0
    private var usingWeb = false
    private lateinit var errorText: TextView
    private lateinit var btnOpen: TextView
    private lateinit var playerView: PlayerView

    private val handler = Handler(Looper.getMainLooper())
    private val watchdog = Runnable { onNativeFail("timeout") }

    companion object {
        private const val UA =
            "Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36"
        private const val REFERER = "https://songtv-k7m2.web.zaka.live/"
        private const val NATIVE_WATCHDOG_MS = 9000L
        private const val MAX_NATIVE_FAILS = 3
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_player)

        urls = intent.getStringArrayListExtra("urls") ?: arrayListOf()
        findViewById<TextView>(R.id.title).text = intent.getStringExtra("name") ?: "SóngTV"
        findViewById<TextView>(R.id.sub).text = intent.getStringExtra("sub") ?: ""
        errorText = findViewById(R.id.errorText)
        btnOpen = findViewById(R.id.btnOpen)
        playerView = findViewById(R.id.player_view)

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }

        findViewById<ImageButton>(R.id.btnBack).setOnClickListener { finish() }

        btnOpen.setOnClickListener {
            val u = urls.getOrNull(attemptIdx.coerceIn(0, urls.lastIndex)) ?: urls.firstOrNull()
            if (u != null) {
                runCatching {
                    startActivity(
                        Intent(Intent.ACTION_VIEW, Uri.parse(u)).apply {
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        },
                    )
                }
            }
        }

        findViewById<ImageButton>(R.id.btnMode).setOnClickListener {
            if (usingWeb) startNative(0) else startWebFallback()
        }

        if (urls.isEmpty()) {
            showFinalError("Kênh này chưa có nguồn phát.")
            return
        }
        attempts = buildAttempts(urls)
        startNative(0)
    }

    /**
     * Mỗi URL sinh ra các cách thử: m3u8/không rõ đuôi → HLS trước, rồi thử progressive.
     * Bỏ qua .mpd (phần lớn là DRM, không phát được bằng player thường).
     */
    private fun buildAttempts(list: List<String>): List<Pair<String, String>> {
        val out = ArrayList<Pair<String, String>>()
        for (u in list) {
            val low = u.lowercase()
            when {
                low.contains(".mpd") -> {
                    // DASH gần như luôn kèm DRM, bỏ qua
                }
                low.contains(".m3u8") || (!low.contains(".mp4") && !low.contains(".ts") && !low.contains(".webm")) -> {
                    out.add(u to MimeTypes.APPLICATION_M3U8)
                    out.add(u to MimeTypes.VIDEO_MP4)
                }
                else -> {
                    out.add(u to MimeTypes.VIDEO_MP4)
                }
            }
        }
        return out
    }

    private fun dataSourceFactory(): DefaultHttpDataSource.Factory =
        DefaultHttpDataSource.Factory()
            .setUserAgent(UA)
            .setDefaultRequestProperties(
                mapOf(
                    "User-Agent" to UA,
                    "Accept" to "*/*",
                    "Referer" to REFERER,
                ),
            )
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(15_000)
            .setReadTimeoutMs(15_000)

    private fun ensurePlayer(): ExoPlayer {
        player?.let { return it }
        val ds = dataSourceFactory()
        val exo = ExoPlayer.Builder(this)
            .setMediaSourceFactory(DefaultMediaSourceFactory(ds))
            .build()
        exo.addListener(object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) {
                onNativeFail("err:${error.errorCodeName}")
            }

            override fun onPlaybackStateChanged(state: Int) {
                if (state == Player.STATE_READY) {
                    handler.removeCallbacks(watchdog)
                    errorText.visibility = View.GONE
                }
                if (state == Player.STATE_ENDED) {
                    onNativeFail("ended")
                }
            }
        })
        player = exo
        playerView.visibility = View.VISIBLE
        playerView.player = exo
        return exo
    }

    private fun startNative(i: Int) {
        usingWeb = false
        webView?.let {
            it.loadUrl("about:blank")
            (it.parent as? ViewGroup)?.removeView(it)
        }
        webView = null
        errorText.visibility = View.GONE
        btnOpen.visibility = View.GONE
        nativeFails = 0
        attemptIdx = i
        playAttempt()
    }

    private fun playAttempt() {
        if (attemptIdx >= attempts.size) {
            startWebFallback()
            return
        }
        val exo = ensurePlayer()
        val (url, mime) = attempts[attemptIdx]
        handler.removeCallbacks(watchdog)
        errorText.visibility = View.GONE
        val item = MediaItem.Builder().setUri(url).setMimeType(mime).build()
        exo.setMediaItem(item)
        exo.prepare()
        exo.playWhenReady = true
        handler.postDelayed(watchdog, NATIVE_WATCHDOG_MS)
    }

    private fun onNativeFail(reason: String) {
        if (usingWeb) return
        handler.removeCallbacks(watchdog)
        player?.stop()
        nativeFails++
        attemptIdx++
        if (nativeFails <= MAX_NATIVE_FAILS && attemptIdx < attempts.size) {
            playAttempt()
        } else {
            startWebFallback()
        }
    }

    // ---------- Fallback: WebView + hls.js (giống hệt trình phát trên web) ----------

    @SuppressLint("SetJavaScriptEnabled")
    private fun startWebFallback() {
        if (usingWeb) return
        usingWeb = true
        handler.removeCallbacks(watchdog)
        player?.let {
            it.stop()
            playerView.player = null
        }
        playerView.visibility = View.GONE
        errorText.visibility = View.GONE
        btnOpen.visibility = View.GONE

        val wv = WebView(this)
        wv.setBackgroundColor(android.graphics.Color.BLACK)
        val lp = FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT,
        )
        lp.gravity = Gravity.CENTER
        wv.layoutParams = lp
        val root = findViewById<FrameLayout>(android.R.id.content).getChildAt(0) as FrameLayout
        root.addView(wv, 0)

        wv.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            useWideViewPort = true
            loadWithOverviewMode = true
            allowFileAccess = true
        }
        wv.webChromeClient = WebChromeClient()
        wv.webViewClient = WebViewClient()
        wv.addJavascriptInterface(object : Any() {
            @android.webkit.JavascriptInterface
            fun onAllFailed() {
                onWebAllFailed()
            }
        }, "SongTV")
        webView = wv

        wv.loadUrl("file:///android_asset/player.html")
        wv.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                val arr = org.json.JSONArray()
                urls.forEach { arr.put(it) }
                wv.evaluateJavascript("startPlayback($arr)", null)
            }
        }
    }

    private fun showFinalError(msg: String) {
        errorText.visibility = View.VISIBLE
        errorText.text = msg
        btnOpen.visibility = View.VISIBLE
    }

    /** WebView gọi về khi đã thử hết nguồn mà không phát được. */
    fun onWebAllFailed() {
        runOnUiThread {
            showFinalError("Không phát được kênh này.\nĐã thử ${urls.size} nguồn — có thể nguồn đang chết hoặc bị chặn mạng.\nBấm \"Mở bằng ứng dụng khác\" để thử VLC.")
        }
    }

    override fun onPause() {
        super.onPause()
        player?.pause()
        webView?.onPause()
    }

    override fun onResume() {
        super.onResume()
        webView?.onResume()
    }

    override fun onDestroy() {
        handler.removeCallbacks(watchdog)
        player?.release()
        player = null
        webView?.destroy()
        webView = null
        super.onDestroy()
    }
}
