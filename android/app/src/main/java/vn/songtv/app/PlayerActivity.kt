package vn.songtv.app

import android.annotation.SuppressLint
import android.app.PictureInPictureParams
import android.app.UiModeManager
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Rational
import android.view.GestureDetector
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.OrientationEventListener
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.VideoSize
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Trình phát: ExoPlayer (HLS/MP4), tự chuyển nguồn khi lỗi, dự phòng WebView + hls.js.
 * Có chọn nguồn, chọn độ phân giải, âm thanh, tỉ lệ khung, toàn màn hình, cửa sổ nhỏ (PiP),
 * kênh trước/sau, danh sách kênh, vuốt chỉnh âm lượng/độ sáng, điều khiển bằng remote TV.
 */
class PlayerActivity : AppCompatActivity() {

    companion object {
        private const val UA =
            "Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36"
        private const val FIRST_FRAME_TIMEOUT = 12_000L
        private const val HIDE_DELAY = 4_000L

        fun start(ctx: Context) {
            ctx.startActivity(Intent(ctx, PlayerActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT))
        }
    }

    // ---- view ----
    private lateinit var stage: FrameLayout
    private lateinit var playerView: PlayerView
    private lateinit var webHolder: FrameLayout
    private lateinit var spinner: ProgressBar
    private lateinit var statusText: TextView
    private lateinit var touchLayer: FrameLayout
    private lateinit var controls: View
    private lateinit var titleView: TextView
    private lateinit var subView: TextView
    private lateinit var liveBadge: View
    private lateinit var seekRow: View
    private lateinit var seekBar: android.widget.SeekBar
    private lateinit var posText: TextView
    private lateinit var durText: TextView
    private var seeking = false
    /** Đã nhảy tới vị trí xem dở của video này chưa (mỗi lần mở video chỉ một lần). */
    private var resumeDone = false
    /** Nối lại giữa chừng: tua về đúng chỗ đang xem sau khi phát lại. */
    private var pendingSeek = 0L
    private var lastSave = 0L
    private lateinit var btnPlay: ImageButton
    private lateinit var btnPrev: ImageButton
    private lateinit var btnNext: ImageButton
    private lateinit var btnFav: ImageButton
    private lateinit var btnList: ImageButton
    private lateinit var btnPip: ImageButton
    private lateinit var btnFull: ImageButton
    private lateinit var btnSource: TextView
    private lateinit var btnQuality: TextView
    private lateinit var btnAudio: TextView
    private lateinit var btnAspect: TextView
    private lateinit var gestureHint: TextView
    private var seekAcc = 0
    private var lastDoubleTap = 0L
    private lateinit var errorBox: View
    private lateinit var errorText: TextView
    private lateinit var sidePanel: View
    private lateinit var below: View
    private lateinit var infoTitle: TextView
    private lateinit var infoMeta: TextView
    private lateinit var infoFav: ImageButton
    private lateinit var queueTitle: TextView
    private lateinit var queueAdapter: QueueAdapter
    private lateinit var sideAdapter: QueueAdapter
    private lateinit var queueList: RecyclerView
    private lateinit var sideList: RecyclerView

    // ---- trạng thái phát ----
    private var player: ExoPlayer? = null
    private var webView: WebView? = null
    private var usingWeb = false
    private lateinit var channel: Channel
    private var streams: List<Stream> = emptyList()
    private var streamIdx = 0
    private var mimeTry = 0
    private val failed = HashSet<Int>()
    private var manualPick = false
    /** Nguồn đã từng phát được trong lần mở kênh này → bị ngắt giữa chừng thì nối lại chính nó. */
    private val okStreams = HashSet<Int>()
    private var reconnects = 0
    /** Nguồn web dự phòng bắt đầu từ nguồn nào (để quy đổi lại số thứ tự). */
    private var webStart = 0
    private var resizeIdx = 0
    private var lockedLandscape = false
    /** Toàn màn hình dọc (video dọc như phim ngắn): không xoay ngang. */
    private var portraitFull = false
    private var unlockWhenPortrait = false
    private var volAcc = -1f
    private var brightAcc = -1f

    private val handler = Handler(Looper.getMainLooper())
    private val hideControls = Runnable { setControls(false) }
    private val progressTick = object : Runnable {
        override fun run() {
            updateProgress()
            handler.postDelayed(this, 500)
        }
    }
    private val hideHint = Runnable { gestureHint.visibility = View.GONE }
    private val watchdog = Runnable { onStreamFail("hết thời gian chờ") }
    private val stallDog = Runnable { onStreamFail("đứng hình quá lâu") }
    private val reconnectRun = Runnable { if (!isFinishing) playCurrent() }

    private val isTv by lazy {
        (getSystemService(UI_MODE_SERVICE) as UiModeManager).currentModeType == Configuration.UI_MODE_TYPE_TELEVISION ||
            packageManager.hasSystemFeature(PackageManager.FEATURE_LEANBACK)
    }
    private val audio by lazy { getSystemService(AUDIO_SERVICE) as AudioManager }
    private var orientationListener: OrientationEventListener? = null

    private val resizeModes = listOf(
        AspectRatioFrameLayout.RESIZE_MODE_FIT to "Vừa khung",
        AspectRatioFrameLayout.RESIZE_MODE_ZOOM to "Lấp đầy",
        AspectRatioFrameLayout.RESIZE_MODE_FILL to "Kéo giãn",
    )

    // ======================================================================
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Store.init(this)
        setContentView(R.layout.activity_player)
        // Android 15 vẽ tràn viền: khi không toàn màn hình thì chừa chỗ thanh trạng thái / điều hướng
        androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.playerRoot)) { v, insets ->
            val b = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            if (barsHidden) v.setPadding(0, 0, 0, 0) else v.setPadding(b.left, b.top, b.right, b.bottom)
            insets
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
        bindViews()
        setupLists()
        setupButtons()
        setupGestures()
        setupBack()

        if (PlayQueue.list.isEmpty()) {
            finish()
            return
        }
        if (!isTv && Store.startFullscreen) {
            lockedLandscape = true
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        }
        applyLayout()
        loadChannel(PlayQueue.index)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // Đang mở (ví dụ ở cửa sổ nhỏ) mà chọn kênh khác từ màn hình chính
        queueAdapter.items = PlayQueue.list
        sideAdapter.items = PlayQueue.list
        loadChannel(PlayQueue.index)
    }

    private fun bindViews() {
        stage = findViewById(R.id.stage)
        playerView = findViewById(R.id.playerView)
        webHolder = findViewById(R.id.webHolder)
        spinner = findViewById(R.id.spinner)
        statusText = findViewById(R.id.statusText)
        touchLayer = findViewById(R.id.touchLayer)
        controls = findViewById(R.id.controls)
        titleView = findViewById(R.id.title)
        subView = findViewById(R.id.sub)
        liveBadge = findViewById(R.id.liveBadge)
        seekRow = findViewById(R.id.seekRow)
        seekBar = findViewById(R.id.seekBar)
        posText = findViewById(R.id.posText)
        durText = findViewById(R.id.durText)
        seekBar.setOnSeekBarChangeListener(object : android.widget.SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: android.widget.SeekBar, p: Int, fromUser: Boolean) {
                if (!fromUser) return
                val d = player?.duration ?: return
                posText.text = fmtTime(d * p / 1000)
                // remote / bàn phím: tua ngay; kéo tay: tua khi thả
                if (!seeking) player?.seekTo(d * p / 1000)
                scheduleHide()
            }

            override fun onStartTrackingTouch(sb: android.widget.SeekBar) {
                seeking = true
                handler.removeCallbacks(hideControls)
            }

            override fun onStopTrackingTouch(sb: android.widget.SeekBar) {
                seeking = false
                val d = player?.duration ?: return
                player?.seekTo(d * sb.progress / 1000)
                scheduleHide()
            }
        })
        handler.post(progressTick)
        btnPlay = findViewById(R.id.btnPlay)
        btnPrev = findViewById(R.id.btnPrev)
        btnNext = findViewById(R.id.btnNext)
        btnFav = findViewById(R.id.btnFav)
        btnList = findViewById(R.id.btnList)
        btnPip = findViewById(R.id.btnPip)
        btnFull = findViewById(R.id.btnFull)
        btnSource = findViewById(R.id.btnSource)
        btnQuality = findViewById(R.id.btnQuality)
        btnAudio = findViewById(R.id.btnAudio)
        btnAspect = findViewById(R.id.btnAspect)
        gestureHint = findViewById(R.id.gestureHint)
        errorBox = findViewById(R.id.errorBox)
        errorText = findViewById(R.id.errorText)
        sidePanel = findViewById(R.id.sidePanel)
        below = findViewById(R.id.below)
        infoTitle = findViewById(R.id.infoTitle)
        infoMeta = findViewById(R.id.infoMeta)
        infoFav = findViewById(R.id.infoFav)
        queueTitle = findViewById(R.id.queueTitle)
        queueList = findViewById(R.id.queueList)
        sideList = findViewById(R.id.sideList)
    }

    private fun setupLists() {
        queueAdapter = QueueAdapter { loadChannel(it) }
        sideAdapter = QueueAdapter {
            loadChannel(it)
            sidePanel.visibility = View.GONE
        }
        queueList.layoutManager = LinearLayoutManager(this)
        queueList.adapter = queueAdapter
        sideList.layoutManager = LinearLayoutManager(this)
        sideList.adapter = sideAdapter
        queueAdapter.items = PlayQueue.list
        sideAdapter.items = PlayQueue.list
    }

    private fun setupButtons() {
        findViewById<View>(R.id.btnBack).setOnClickListener { onBackPressedDispatcher.onBackPressed() }
        btnPlay.setOnClickListener { togglePlay(); scheduleHide() }
        btnPrev.setOnClickListener { stepChannel(-1) }
        btnNext.setOnClickListener { stepChannel(1) }
        btnFav.setOnClickListener { toggleFav() }
        infoFav.setOnClickListener { toggleFav() }
        btnList.setOnClickListener { toggleSidePanel() }
        btnPip.setOnClickListener { enterPip() }
        btnFull.setOnClickListener { toggleFullscreen() }
        btnSource.setOnClickListener { showSources() }
        btnQuality.setOnClickListener { showQuality() }
        btnAudio.setOnClickListener { showAudio() }
        btnAspect.setOnClickListener { cycleAspect() }
        findViewById<View>(R.id.errRetry).setOnClickListener { restart() }
        findViewById<View>(R.id.errSource).setOnClickListener { showSources() }
        findViewById<View>(R.id.errOpen).setOnClickListener { openExternal() }
        findViewById<View>(R.id.errBack).setOnClickListener { finish() }

        if (isTv) btnFull.visibility = View.GONE
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || isTv ||
            !packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
        ) btnPip.visibility = View.GONE

        // Mỗi lần thao tác trên bảng điều khiển thì đếm lại thời gian tự ẩn
        listOf<View>(btnPlay, btnPrev, btnNext, btnFav, btnList, btnSource, btnQuality, btnAudio, btnAspect, btnFull)
            .forEach { v -> v.setOnFocusChangeListener { _, has -> if (has) scheduleHide() } }
    }

    private fun setupBack() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                when {
                    sidePanel.visibility == View.VISIBLE -> sidePanel.visibility = View.GONE
                    isTv && controls.visibility == View.VISIBLE && errorBox.visibility != View.VISIBLE -> setControls(false)
                    !isTv && (portraitFull || (lockedLandscape && !Store.startFullscreen)) -> toggleFullscreen()
                    else -> finish()
                }
            }
        })
    }

    // ======================================================================
    // Kênh & nguồn
    // ======================================================================
    private fun loadChannel(index: Int) {
        val list = PlayQueue.list
        if (list.isEmpty()) return
        saveProgress(force = true)
        resumeDone = false
        pendingSeek = 0L
        seekRow.visibility = View.GONE
        val i = ((index % list.size) + list.size) % list.size
        PlayQueue.index = i
        channel = list[i]
        // Bilibili: luôn theo thứ tự nguồn trong Cài đặt (mặc định qua máy chủ trước), không theo "nguồn chạy được lần trước"
        streams = if (Bili.isBili(channel)) Bili.streamsFor(channel)
        else channel.ordered(Store.goodUrl(channel.id)).filterNot { it.url.contains(".mpd", true) }.ifEmpty { channel.streams }
        failed.clear()
        okStreams.clear()
        manualPick = false
        Store.addRecent(channel)

        titleView.text = channel.name
        val meta = if (channel.note.isNotBlank()) channel.note else listOfNotNull(
            if (channel.custom) null else Labels.country(channel.country),
            channel.groups.firstOrNull()?.let { if (channel.custom) it else Labels.category(it) },
            "${channel.streams.size} nguồn",
        ).joinToString(" · ")
        subView.text = meta
        infoTitle.text = channel.name
        infoMeta.text = meta
        queueTitle.text = "${PlayQueue.title.ifBlank { "Danh sách" }} · ${list.size} ${if (Pine.isPine(channel)) "tập" else "kênh"}"
        findViewById<TextView>(R.id.sideTitle).text = queueTitle.text
        updateFav()
        btnPrev.isEnabled = list.size > 1
        btnNext.isEnabled = list.size > 1
        btnPrev.alpha = if (list.size > 1) 1f else 0.35f
        btnNext.alpha = btnPrev.alpha

        queueAdapter.current = i
        sideAdapter.current = i
        queueList.scrollToPosition(i)
        sideList.scrollToPosition(i)

        playStream(0)
        setControls(true)
    }

    private fun stepChannel(d: Int) {
        if (PlayQueue.list.size < 2) return
        loadChannel(PlayQueue.index + d)
        toast("${PlayQueue.index + 1}/${PlayQueue.list.size} · ${channel.name}")
    }

    /** Các cách thử cho một nguồn: HLS trước, rồi để ExoPlayer tự nhận dạng. */
    private fun mimesFor(s: Stream): List<String?> {
        val low = s.url.lowercase()
        return when {
            low.contains("/tv/mpd?") -> listOf(MimeTypes.APPLICATION_MPD) // video Bilibili qua cầu nối
            low.contains(".m3u8") -> listOf(MimeTypes.APPLICATION_M3U8, null)
            low.contains(".mp4") || low.contains(".ts") || low.contains(".webm") || low.contains(".mkv") -> listOf(null)
            else -> listOf(MimeTypes.APPLICATION_M3U8, null)
        }
    }

    private fun playStream(i: Int) {
        if (streams.isEmpty()) {
            showError("Kênh này chưa có nguồn phát.")
            return
        }
        leaveWeb()
        handler.removeCallbacks(reconnectRun)
        handler.removeCallbacks(stallDog)
        streamIdx = i.coerceIn(0, streams.lastIndex)
        mimeTry = 0
        reconnects = 0
        errorBox.visibility = View.GONE
        playCurrent()
    }

    private fun playCurrent() {
        val exo = ensurePlayer()
        val s = streams[streamIdx]
        val mime = mimesFor(s).getOrNull(mimeTry)
        handler.removeCallbacks(watchdog)
        handler.removeCallbacks(stallDog)
        handler.removeCallbacks(reconnectRun)
        setLoading(true)
        statusText.text = if (reconnects > 0) "Đang nối lại nguồn ${streamIdx + 1}…" else "Đang mở nguồn ${streamIdx + 1}/${streams.size}…"
        updateSourceLabel()
        btnQuality.text = "Tự động"
        btnAudio.visibility = View.GONE

        val headers = HashMap<String, String>()
        if (s.referer.isNotBlank()) {
            headers["Referer"] = s.referer
            runCatching { Uri.parse(s.referer) }.getOrNull()?.let { u ->
                if (u.scheme != null && u.host != null) headers["Origin"] = "${u.scheme}://${u.host}"
            }
        }
        val ds = DefaultHttpDataSource.Factory()
            .setUserAgent(s.userAgent.ifBlank { UA })
            .setDefaultRequestProperties(headers)
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(15_000)
            .setReadTimeoutMs(20_000)
        val item = MediaItem.Builder().setUri(s.url).apply { if (mime != null) setMimeType(mime) }.build()
        // Mạng chập chờn: thử tải lại mỗi đoạn nhiều lần trước khi coi là lỗi
        val source = DefaultMediaSourceFactory(ds)
            .setLoadErrorHandlingPolicy(androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy(8))
            .createMediaSource(item)
        exo.setMediaSource(source)
        exo.prepare()
        exo.playWhenReady = true
        handler.postDelayed(watchdog, FIRST_FRAME_TIMEOUT)
    }

    private fun onStreamFail(reason: String) {
        if (usingWeb) return
        handler.removeCallbacks(watchdog)
        handler.removeCallbacks(stallDog)
        player?.stop()
        // Nguồn này vừa phát được mà bị ngắt giữa chừng (thường gặp với kênh live) → nối lại chính nó,
        // không nhảy sang nguồn khác
        if (streamIdx in okStreams && reconnects < 4) {
            reconnects++
            if (isVod()) pendingSeek = maxOf(pendingSeek, player?.currentPosition ?: 0L)
            setLoading(true)
            statusText.text = "Mất tín hiệu ($reason) → nối lại nguồn ${streamIdx + 1} (lần $reconnects)…"
            handler.postDelayed(reconnectRun, 1200L * reconnects)
            return
        }
        if (mimeTry + 1 < mimesFor(streams[streamIdx]).size) {
            keepPosition()
            mimeTry++
            playCurrent()
            return
        }
        failed.add(streamIdx)
        val next = (1 until streams.size).map { (streamIdx + it) % streams.size }.firstOrNull { it !in failed }
        when {
            // Bạn tự chọn nguồn này → không tự nhảy sang nguồn khác
            manualPick -> showError("Nguồn ${streamIdx + 1} không phát được ($reason).\nBấm Thử lại hoặc chọn nguồn khác.")
            next != null && Store.autoNext -> {
                toast("Nguồn ${streamIdx + 1} lỗi → thử nguồn ${next + 1}")
                keepPosition()
                streamIdx = next
                mimeTry = 0
                playCurrent()
            }
            next != null -> showError("Nguồn ${streamIdx + 1} không phát được ($reason).\nChọn nguồn khác để thử.")
            else -> startWeb() // đã thử hết bằng ExoPlayer → thử trình phát web
        }
    }

    private fun restart() {
        // Thử lại đúng nguồn đang chọn (không quay về nguồn đầu)
        failed.clear()
        keepPosition()
        playStream(streamIdx)
    }

    /** Phim / video (không phải live): nhớ chỗ đang xem để nguồn mới mở ra xem tiếp, không chạy lại từ đầu. */
    private fun keepPosition() {
        if (!isVod()) return
        val pos = player?.currentPosition ?: 0L
        if (pos > 0) pendingSeek = maxOf(pendingSeek, pos)
    }

    // ---------------------------------------------------------------- ExoPlayer
    private fun ensurePlayer(): ExoPlayer {
        player?.let { return it }
        val exo = ExoPlayer.Builder(this)
            .setAudioAttributes(
                AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(),
                true,
            )
            .setHandleAudioBecomingNoisy(true)
            .build()
        applyQualityCap(exo)
        exo.addListener(object : Player.Listener {
            override fun onPlaybackStateChanged(state: Int) {
                when (state) {
                    Player.STATE_BUFFERING -> {
                        setLoading(true)
                        // đã phát được rồi mà đứng quá lâu → nối lại
                        if (streamIdx in okStreams) {
                            handler.removeCallbacks(stallDog)
                            handler.postDelayed(stallDog, 25_000L)
                        }
                    }
                    Player.STATE_READY -> onReady()
                    Player.STATE_ENDED -> if (exo.isCurrentMediaItemLive || exo.duration == C.TIME_UNSET) onStreamFail("luồng bị ngắt")
                    else {
                        setLoading(false)
                        // phim ngắn: hết tập thì tự sang tập kế tiếp
                        if (Pine.isPine(channel) && PlayQueue.index < PlayQueue.list.size - 1) stepChannel(1)
                    }
                    else -> Unit
                }
            }

            override fun onPlayerError(error: PlaybackException) {
                if (error.errorCode == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW) {
                    exo.seekToDefaultPosition()
                    exo.prepare()
                    return
                }
                onStreamFail(error.errorCodeName.removePrefix("ERROR_CODE_").lowercase().replace('_', ' '))
            }

            override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
                if (!playWhenReady && reason == Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_FOCUS_LOSS) {
                    toast("Tạm dừng vì ứng dụng khác đang dùng âm thanh — bấm Phát để xem tiếp")
                    setControls(true)
                }
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                btnPlay.setImageResource(if (isPlaying) R.drawable.ic_pause else R.drawable.ic_play)
                if (isPlaying) scheduleHide()
            }

            override fun onTracksChanged(tracks: Tracks) {
                val audios = tracks.groups.count { it.type == C.TRACK_TYPE_AUDIO }
                btnAudio.visibility = if (audios > 1) View.VISIBLE else View.GONE
                updateQualityLabel()
            }

            override fun onVideoSizeChanged(videoSize: VideoSize) {
                updateQualityLabel()
                // Đang toàn màn hình (do bấm nút) mà chuyển sang video khác chiều → đổi theo video
                if (isTv) return
                if (portraitFull && !isVerticalVideo() && videoSize.width > 0) {
                    portraitFull = false
                    lockedLandscape = true
                    requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                    applyLayout()
                } else if (lockedLandscape && !Store.startFullscreen && isVerticalVideo()) {
                    lockedLandscape = false
                    portraitFull = true
                    requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
                    applyLayout()
                }
            }
        })
        player = exo
        playerView.player = exo
        playerView.visibility = View.VISIBLE
        return exo
    }

    private fun onReady() {
        handler.removeCallbacks(watchdog)
        handler.removeCallbacks(stallDog)
        if (okStreams.add(streamIdx) || reconnects > 0) reconnects = 0
        if (isVod()) {
            seekRow.visibility = View.VISIBLE
            val d = player?.duration ?: 0L
            if (d > 0) seekBar.keyProgressIncrement = maxOf(1, (10_000L * 1000 / d).toInt()) // remote: mỗi lần bấm ~10 giây
            when {
                pendingSeek > 0 -> {
                    player?.seekTo(pendingSeek)
                    pendingSeek = 0L
                    resumeDone = true
                }
                !resumeDone -> {
                    resumeDone = true
                    val pos = if (Pine.isPine(channel)) Pine.resumePos(channel) else Store.resumePos(channel.id)
                    if (pos > 0 && (d <= 0 || pos < d - 30_000)) {
                        player?.seekTo(pos)
                        toast("Xem tiếp từ ${fmtTime(pos)}")
                    }
                }
            }
        } else seekRow.visibility = View.GONE
        setLoading(false)
        statusText.text = ""
        errorBox.visibility = View.GONE
        Store.setGoodUrl(channel.id, streams[streamIdx].url)
        liveBadge.visibility = if (player?.isCurrentMediaItemLive == true || player?.duration == C.TIME_UNSET) View.VISIBLE else View.GONE
        updateQualityLabel()
    }

    private fun applyQualityCap(exo: ExoPlayer) {
        val h = Store.maxHeight
        val b = exo.trackSelectionParameters.buildUpon()
        if (h > 0) b.setMaxVideoSize(Int.MAX_VALUE, h) else b.clearVideoSizeConstraints()
        exo.trackSelectionParameters = b.build()
    }

    private fun updateSourceLabel() {
        val q = streams.getOrNull(streamIdx)?.quality?.takeIf { it.isNotBlank() }
        btnSource.text = "Nguồn ${streamIdx + 1}/${streams.size}" + (q?.let { " · $it" } ?: "")
    }

    private fun updateQualityLabel() {
        val exo = player ?: return
        val h = exo.videoFormat?.height ?: 0
        val manual = exo.trackSelectionParameters.overrides.keys.any { it.type == C.TRACK_TYPE_VIDEO }
        btnQuality.text = when {
            usingWeb -> "Tự động"
            h <= 0 -> "Tự động"
            manual -> "${h}p"
            else -> "Tự động · ${h}p"
        }
    }

    // ---------------------------------------------------------------- WebView dự phòng
    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    private fun startWeb() {
        if (usingWeb) return
        usingWeb = true
        handler.removeCallbacks(watchdog)
        handler.removeCallbacks(stallDog)
        handler.removeCallbacks(reconnectRun)
        player?.stop()
        playerView.visibility = View.GONE
        setLoading(true)
        statusText.text = "Thử trình phát dự phòng…"
        btnQuality.text = "Tự động"

        val wv = WebView(this)
        wv.setBackgroundColor(android.graphics.Color.BLACK)
        wv.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            userAgentString = UA
        }
        wv.webChromeClient = WebChromeClient()
        wv.addJavascriptInterface(object {
            @JavascriptInterface
            fun onAllFailed() = runOnUiThread {
                showError("Không phát được ${channel.name}.\nĐã thử ${streams.size} nguồn — nguồn có thể đang tắt hoặc chặn mạng của bạn.")
            }

            @JavascriptInterface
            fun onPlaying(i: Int) = runOnUiThread {
                setLoading(false)
                statusText.text = ""
                val real = (webStart + i) % streams.size.coerceAtLeast(1)
                if (real in streams.indices) {
                    streamIdx = real
                    updateSourceLabel()
                    Store.setGoodUrl(channel.id, streams[real].url)
                }
                scheduleHide()
            }
        }, "SongTV")
        wv.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                // thử từ nguồn đang chọn trở đi, không quay về nguồn đầu
                val arr = org.json.JSONArray()
                webStart = streamIdx
                streams.indices.map { (webStart + it) % streams.size }.forEach { arr.put(streams[it].url) }
                wv.evaluateJavascript("startPlayback($arr)", null)
            }
        }
        webHolder.removeAllViews()
        webHolder.addView(wv, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        webHolder.visibility = View.VISIBLE
        webView = wv
        wv.loadUrl("file:///android_asset/player.html")
    }

    private fun leaveWeb() {
        if (!usingWeb && webView == null) return
        usingWeb = false
        webView?.let {
            it.loadUrl("about:blank")
            webHolder.removeView(it)
            it.destroy()
        }
        webView = null
        webHolder.visibility = View.GONE
        playerView.visibility = View.VISIBLE
    }

    // ======================================================================
    // Hộp thoại chọn nguồn / chất lượng / âm thanh
    // ======================================================================
    private fun showSources() {
        if (streams.isEmpty()) return
        val labels = streams.mapIndexed { i, s ->
            val host = runCatching { Uri.parse(s.url).host }.getOrNull() ?: ""
            val mark = when {
                i == streamIdx && errorBox.visibility != View.VISIBLE -> "Đang phát · "
                i in failed -> "Lỗi · "
                else -> ""
            }
            val type = when {
                s.url.contains(".m3u8", true) -> "HLS"
                s.url.contains(".mp4", true) -> "MP4"
                else -> "Luồng"
            }
            "${mark}Nguồn ${i + 1} · ${s.quality.ifBlank { type }} · $host"
        }.toTypedArray()
        MaterialAlertDialogBuilder(this)
            .setTitle("Chọn nguồn phát (${streams.size})")
            .setSingleChoiceItems(labels, streamIdx) { d, which ->
                d.dismiss()
                failed.remove(which)
                manualPick = true
                keepPosition()
                playStream(which)
            }
            .setNegativeButton("Đóng", null)
            .show()
    }

    private data class TrackOpt(val label: String, val group: Tracks.Group?, val track: Int, val height: Int)

    private fun showQuality() {
        val exo = player
        if (exo == null || usingWeb) {
            toast("Nguồn này đang phát bằng trình dự phòng, không chọn được độ phân giải")
            return
        }
        val seen = HashSet<Int>()
        val opts = mutableListOf<TrackOpt>()
        for (g in exo.currentTracks.groups) {
            if (g.type != C.TRACK_TYPE_VIDEO) continue
            for (i in 0 until g.length) {
                if (!g.isTrackSupported(i)) continue
                val f = g.getTrackFormat(i)
                if (f.height <= 0 || !seen.add(f.height)) continue
                val br = if (f.bitrate > 0) " · %.1f Mbps".format(f.bitrate / 1_000_000f) else ""
                opts.add(TrackOpt("${f.height}p$br", g, i, f.height))
            }
        }
        if (opts.isEmpty()) {
            toast("Nguồn này chỉ có một độ phân giải")
            return
        }
        opts.sortByDescending { it.height }
        opts.add(0, TrackOpt("Tự động (theo tốc độ mạng)", null, -1, 0))
        val manual = exo.trackSelectionParameters.overrides.keys.any { it.type == C.TRACK_TYPE_VIDEO }
        val cur = exo.videoFormat?.height ?: 0
        val checked = if (!manual) 0 else opts.indexOfFirst { it.height == cur }.coerceAtLeast(0)
        MaterialAlertDialogBuilder(this)
            .setTitle("Độ phân giải")
            .setSingleChoiceItems(opts.map { it.label }.toTypedArray(), checked) { d, which ->
                d.dismiss()
                val o = opts[which]
                val b = exo.trackSelectionParameters.buildUpon()
                if (o.group == null) b.clearOverridesOfType(C.TRACK_TYPE_VIDEO)
                else b.setOverrideForType(TrackSelectionOverride(o.group.mediaTrackGroup, o.track))
                exo.trackSelectionParameters = b.build()
                updateQualityLabel()
            }
            .setNegativeButton("Đóng", null)
            .show()
    }

    private fun showAudio() {
        val exo = player ?: return
        val opts = mutableListOf<TrackOpt>()
        for (g in exo.currentTracks.groups) {
            if (g.type != C.TRACK_TYPE_AUDIO) continue
            for (i in 0 until g.length) {
                if (!g.isTrackSupported(i)) continue
                val f = g.getTrackFormat(i)
                val name = f.label ?: f.language?.let { java.util.Locale(it).getDisplayLanguage(java.util.Locale("vi")) }
                    ?: "Âm thanh ${opts.size + 1}"
                opts.add(TrackOpt(name, g, i, 0))
            }
        }
        if (opts.size < 2) return
        val checked = opts.indexOfFirst { it.group?.isTrackSelected(it.track) == true }.coerceAtLeast(0)
        MaterialAlertDialogBuilder(this)
            .setTitle("Âm thanh")
            .setSingleChoiceItems(opts.map { it.label }.toTypedArray(), checked) { d, which ->
                d.dismiss()
                val o = opts[which]
                exo.trackSelectionParameters = exo.trackSelectionParameters.buildUpon()
                    .setOverrideForType(TrackSelectionOverride(o.group!!.mediaTrackGroup, o.track))
                    .build()
            }
            .show()
    }

    private fun cycleAspect() {
        resizeIdx = (resizeIdx + 1) % resizeModes.size
        val (mode, label) = resizeModes[resizeIdx]
        playerView.resizeMode = mode
        btnAspect.text = label
        scheduleHide()
    }

    // ======================================================================
    // Điều khiển
    // ======================================================================
    private fun togglePlay() {
        if (usingWeb) {
            webView?.evaluateJavascript("togglePlay()") { r ->
                btnPlay.setImageResource(if (r?.contains("pause") == true) R.drawable.ic_play else R.drawable.ic_pause)
            }
            return
        }
        val exo = player ?: return
        if (exo.isPlaying) exo.pause() else {
            if (exo.playbackState == Player.STATE_IDLE) exo.prepare()
            if (exo.isCurrentMediaItemLive) exo.seekToDefaultPosition()
            exo.play()
        }
    }

    private fun toggleFav() {
        val on = Store.toggleFav(channel)
        updateFav()
        toast(if (on) "Đã thêm vào yêu thích" else "Đã bỏ yêu thích")
    }

    private fun updateFav() {
        val on = Store.isFav(channel.id)
        val icon = if (on) R.drawable.ic_heart else R.drawable.ic_heart_outline
        btnFav.setImageResource(icon)
        infoFav.setImageResource(icon)
    }

    private fun toggleSidePanel() {
        val show = sidePanel.visibility != View.VISIBLE
        sidePanel.visibility = if (show) View.VISIBLE else View.GONE
        if (show) {
            setControls(false)
            sideList.scrollToPosition(PlayQueue.index)
            sideList.post { sideList.findViewHolderForAdapterPosition(PlayQueue.index)?.itemView?.requestFocus() }
        }
    }

    private fun openExternal() {
        val s = streams.getOrNull(streamIdx) ?: return
        val intent = Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse(s.url), "video/*")
            .putExtra("title", channel.name)
        runCatching { startActivity(Intent.createChooser(intent, "Mở bằng ứng dụng khác (VLC, MX Player…)")) }
            .onFailure { toast("Không có ứng dụng nào mở được link này") }
    }

    private fun showError(msg: String) {
        handler.removeCallbacks(watchdog)
        handler.removeCallbacks(stallDog)
        handler.removeCallbacks(reconnectRun)
        setLoading(false)
        statusText.text = ""
        errorText.text = msg
        errorBox.visibility = View.VISIBLE
        setControls(false)
        errorBox.post { findViewById<View>(R.id.errRetry).requestFocus() }
    }

    private fun setControls(show: Boolean) {
        handler.removeCallbacks(hideControls)
        // dòng "Đang mở nguồn…" nằm đè thanh nút khi màn hình dọc → chỉ hiện lúc bảng điều khiển ẩn
        statusText.visibility = if (show) View.INVISIBLE else View.VISIBLE
        if (show) {
            if (controls.visibility != View.VISIBLE) {
                controls.alpha = 0f
                controls.visibility = View.VISIBLE
                controls.animate().alpha(1f).setDuration(160).start()
            }
            scheduleHide()
        } else if (controls.visibility == View.VISIBLE) {
            controls.animate().alpha(0f).setDuration(200).withEndAction {
                controls.visibility = View.GONE
                if (isFull()) hideSystemBars(true)
            }.start()
        }
    }

    private fun scheduleHide() {
        handler.removeCallbacks(hideControls)
        val playing = player?.isPlaying == true || usingWeb
        if (playing) handler.postDelayed(hideControls, HIDE_DELAY)
    }

    // ======================================================================
    // Toàn màn hình / xoay / PiP
    // ======================================================================
    private fun isLandscape() = resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
    private fun isFull() = isTv || isLandscape() || portraitFull

    /** Video dọc (cao hơn rộng), có tính tỉ lệ điểm ảnh và góc xoay của luồng. */
    private fun isVerticalVideo(): Boolean {
        val v = player?.videoSize ?: return false
        if (v.width <= 0 || v.height <= 0) return false
        var w = v.width * v.pixelWidthHeightRatio
        var h = v.height.toFloat()
        if (v.unappliedRotationDegrees == 90 || v.unappliedRotationDegrees == 270) w = h.also { h = w }
        return h > w * 1.05f
    }

    private fun toggleFullscreen() {
        if (isTv) return
        if (portraitFull) {
            // thoát toàn màn hình dọc: về bố cục thường, mở khoá xoay
            portraitFull = false
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            applyLayout()
            return
        }
        if (!isFull() && isVerticalVideo()) {
            // video dọc: phóng to theo chiều dọc, khoá dọc để không bị xoay ngang
            portraitFull = true
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
            applyLayout()
            return
        }
        if (isFull()) {
            lockedLandscape = false
            unlockWhenPortrait = true
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
            startOrientationWatch()
        } else {
            lockedLandscape = true
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        }
    }

    /** Sau khi thoát toàn màn hình: khi người dùng cầm máy dọc lại thì mở khoá xoay tự động. */
    private fun startOrientationWatch() {
        if (orientationListener == null) {
            orientationListener = object : OrientationEventListener(this) {
                override fun onOrientationChanged(angle: Int) {
                    if (angle == ORIENTATION_UNKNOWN || !unlockWhenPortrait) return
                    if (angle < 20 || angle > 340) {
                        unlockWhenPortrait = false
                        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
                        disable()
                    }
                }
            }
        }
        orientationListener?.enable()
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        applyLayout()
    }

    private fun applyLayout() {
        val pip = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInPictureInPictureMode
        val full = isFull() || pip
        val lp = stage.layoutParams as LinearLayout.LayoutParams
        if (full) {
            lp.height = ViewGroup.LayoutParams.MATCH_PARENT
            lp.weight = 1f
            below.visibility = View.GONE
        } else {
            val w = resources.displayMetrics.widthPixels
            lp.height = (w * 9f / 16f).roundToInt()
            lp.weight = 0f
            below.visibility = View.VISIBLE
            sidePanel.visibility = View.GONE
        }
        stage.layoutParams = lp
        btnFull.setImageResource(if (full) R.drawable.ic_fullscreen_exit else R.drawable.ic_fullscreen)
        btnList.visibility = if (full && PlayQueue.list.size > 1) View.VISIBLE else View.GONE
        hideSystemBars(full)
        if (pip) {
            controls.visibility = View.GONE
            errorBox.visibility = View.GONE
        }
    }

    private var barsHidden = false

    private fun hideSystemBars(hide: Boolean) {
        barsHidden = hide
        WindowCompat.setDecorFitsSystemWindows(window, !hide)
        findViewById<View>(R.id.playerRoot).requestApplyInsets()
        val c = WindowInsetsControllerCompat(window, window.decorView)
        if (hide) {
            c.hide(WindowInsetsCompat.Type.systemBars())
            c.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        } else {
            c.show(WindowInsetsCompat.Type.systemBars())
        }
    }

    private fun enterPip() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val size = player?.videoSize
        val ratio = if (size != null && size.width > 0 && size.height > 0) {
            Rational(size.width, size.height).let {
                // Android chỉ nhận tỉ lệ trong khoảng 1:2.39 – 2.39:1
                val v = it.toFloat()
                if (v > 2.39f || v < 0.42f) Rational(16, 9) else it
            }
        } else Rational(16, 9)
        runCatching { enterPictureInPictureMode(PictureInPictureParams.Builder().setAspectRatio(ratio).build()) }
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (Store.autoPip && !isTv && (player?.isPlaying == true || usingWeb) &&
            packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
        ) enterPip()
    }

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        // một số máy: tắt PiP báo "thoát PiP" khi app đã bị ẩn → cũng là người dùng tắt cửa sổ nhỏ
        if (!isInPictureInPictureMode && !lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.STARTED)) {
            closeFromPip()
            return
        }
        applyLayout()
    }

    // ======================================================================
    // Cử chỉ: chạm = hiện/ẩn, chạm 2 lần = toàn màn hình, vuốt dọc = âm lượng / độ sáng
    // ======================================================================
    @SuppressLint("ClickableViewAccessibility")
    private fun setupGestures() {
        val detector = GestureDetector(this, object : GestureDetector.SimpleOnGestureListener() {
            override fun onDown(e: MotionEvent): Boolean {
                volAcc = -1f
                brightAcc = -1f
                return true
            }

            override fun onSingleTapConfirmed(e: MotionEvent): Boolean {
                if (sidePanel.visibility == View.VISIBLE) sidePanel.visibility = View.GONE
                else setControls(controls.visibility != View.VISIBLE)
                return true
            }

            override fun onDoubleTap(e: MotionEvent): Boolean {
                // Video có độ dài (Bilibili…): chạm 2 lần bên trái / phải để tua lùi / tới 10 giây (giống web);
                // chạm 2 lần ở giữa hoặc khi xem kênh live: phóng to toàn màn hình
                val third = touchLayer.width / 3f
                if (isVod() && (e.x < third || e.x > third * 2)) {
                    val fwd = e.x > third * 2
                    val now = System.currentTimeMillis()
                    seekAcc = if (now - lastDoubleTap < 1200 && (seekAcc > 0) == fwd) seekAcc + (if (fwd) 10 else -10) else if (fwd) 10 else -10
                    lastDoubleTap = now
                    seekBy(if (fwd) 10_000 else -10_000)
                    showHint(if (fwd) R.drawable.ic_next else R.drawable.ic_prev, "${if (seekAcc > 0) "+" else "−"}${abs(seekAcc)} giây")
                } else toggleFullscreen()
                return true
            }

            override fun onScroll(e1: MotionEvent?, e2: MotionEvent, distanceX: Float, distanceY: Float): Boolean {
                val start = e1 ?: return false
                if (abs(e2.y - start.y) < abs(e2.x - start.x) * 1.2f) return false
                // tránh vùng mép trên/dưới (vuốt mở thanh hệ thống)
                if (start.y < touchLayer.height * 0.08f || start.y > touchLayer.height * 0.92f) return false
                val delta = distanceY / touchLayer.height.coerceAtLeast(1)
                if (start.x > touchLayer.width / 2f) changeVolume(delta) else changeBrightness(delta)
                return true
            }
        })
        touchLayer.setOnTouchListener { _, ev -> detector.onTouchEvent(ev) }
    }

    private fun changeVolume(delta: Float) {
        val max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
        if (volAcc < 0) volAcc = audio.getStreamVolume(AudioManager.STREAM_MUSIC).toFloat()
        volAcc = (volAcc + delta * max * 1.6f).coerceIn(0f, max.toFloat())
        audio.setStreamVolume(AudioManager.STREAM_MUSIC, volAcc.roundToInt(), 0)
        showHint(R.drawable.ic_volume, "${(volAcc / max * 100).roundToInt()}%")
    }

    private fun changeBrightness(delta: Float) {
        if (brightAcc < 0) {
            val cur = window.attributes.screenBrightness
            brightAcc = if (cur in 0f..1f) cur else runCatching {
                Settings.System.getInt(contentResolver, Settings.System.SCREEN_BRIGHTNESS) / 255f
            }.getOrDefault(0.5f)
        }
        brightAcc = (brightAcc + delta * 1.4f).coerceIn(0.02f, 1f)
        window.attributes = window.attributes.apply { screenBrightness = brightAcc }
        showHint(R.drawable.ic_brightness, "${(brightAcc * 100).roundToInt()}%")
    }

    private fun showHint(icon: Int, text: String) {
        gestureHint.setCompoundDrawablesRelativeWithIntrinsicBounds(icon, 0, 0, 0)
        gestureHint.text = text
        gestureHint.visibility = View.VISIBLE
        handler.removeCallbacks(hideHint)
        handler.postDelayed(hideHint, 900)
    }

    // ======================================================================
    // Remote TV / bàn phím
    // ======================================================================
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN) {
            val idle = controls.visibility != View.VISIBLE && sidePanel.visibility != View.VISIBLE &&
                errorBox.visibility != View.VISIBLE
            when (event.keyCode) {
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_MEDIA_PLAY, KeyEvent.KEYCODE_MEDIA_PAUSE -> {
                    togglePlay(); return true
                }
                KeyEvent.KEYCODE_CHANNEL_UP, KeyEvent.KEYCODE_MEDIA_NEXT -> { stepChannel(1); return true }
                KeyEvent.KEYCODE_CHANNEL_DOWN, KeyEvent.KEYCODE_MEDIA_PREVIOUS -> { stepChannel(-1); return true }
                KeyEvent.KEYCODE_MENU -> { showSources(); return true }
                KeyEvent.KEYCODE_DPAD_UP -> if (idle) { stepChannel(-1); return true }
                KeyEvent.KEYCODE_DPAD_DOWN -> if (idle) { stepChannel(1); return true }
                KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> if (isVod()) { seekBy(10_000); setControls(true); return true }
                KeyEvent.KEYCODE_MEDIA_REWIND -> if (isVod()) { seekBy(-10_000); setControls(true); return true }
                KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_RIGHT -> if (idle) {
                    if (isVod()) {
                        seekBy(if (event.keyCode == KeyEvent.KEYCODE_DPAD_RIGHT) 10_000 else -10_000)
                        setControls(true)
                        seekBar.requestFocus()
                        return true
                    }
                    if (isFull() && PlayQueue.list.size > 1 && event.keyCode == KeyEvent.KEYCODE_DPAD_RIGHT) toggleSidePanel()
                    else setControls(true)
                    return true
                }
                KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> if (idle) {
                    setControls(true)
                    btnPlay.requestFocus()
                    return true
                }
            }
            if (controls.visibility == View.VISIBLE) scheduleHide()
        }
        return super.dispatchKeyEvent(event)
    }

    // ======================================================================
    override fun onStart() {
        super.onStart()
        webView?.onResume()
        player?.let {
            if (it.playbackState != Player.STATE_IDLE) {
                if (it.isCurrentMediaItemLive) it.seekToDefaultPosition()
                it.playWhenReady = true
            }
        }
    }

    override fun onStop() {
        super.onStop()
        saveProgress(force = true)
        val pip = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInPictureInPictureMode
        if (pip) {
            // bị ẩn trong lúc đang PiP = người dùng bấm X tắt cửa sổ nhỏ → dừng hẳn, không chạy ngầm có tiếng
            closeFromPip()
            return
        }
        player?.playWhenReady = false
        webView?.onPause()
    }

    /** Tắt cửa sổ PiP: dừng video (đã lưu chỗ đang xem), đóng trình phát để mở lại app không còn trình phát ẩn. */
    private fun closeFromPip() {
        player?.playWhenReady = false
        player?.stop()
        webView?.onPause()
        webView?.loadUrl("about:blank")
        finishAndRemoveTask()
    }

    /** Video có độ dài (không phải kênh live). */
    private fun isVod(): Boolean {
        val p = player ?: return false
        return !usingWeb && !p.isCurrentMediaItemLive && p.duration != C.TIME_UNSET && p.duration > 0
    }

    private fun fmtTime(ms: Long): String {
        val t = (ms / 1000).coerceAtLeast(0)
        val h = t / 3600
        val m = (t % 3600) / 60
        val s = t % 60
        return if (h > 0) "%d:%02d:%02d".format(h, m, s) else "%d:%02d".format(m, s)
    }

    private fun updateProgress() {
        val p = player ?: return
        if (!isVod() || seekRow.visibility != View.VISIBLE) return
        val d = p.duration
        if (!seeking) {
            seekBar.progress = (p.currentPosition * 1000 / d).toInt()
            posText.text = fmtTime(p.currentPosition)
        }
        seekBar.secondaryProgress = (p.bufferedPosition * 1000 / d).toInt()
        durText.text = fmtTime(d)
        saveProgress(force = false)
    }

    /** Lưu vị trí đang xem (mỗi 5 giây, và khi thoát / đổi video). */
    private fun saveProgress(force: Boolean) {
        if (!::channel.isInitialized || !resumeDone) return
        val p = player ?: return
        if (!isVod()) return
        val now = System.currentTimeMillis()
        if (!force && now - lastSave < 5000) return
        lastSave = now
        Store.saveResumePos(channel.id, p.currentPosition, p.duration, channel)
    }

    private fun seekBy(ms: Long) {
        val p = player ?: return
        val d = p.duration
        p.seekTo((p.currentPosition + ms).coerceIn(0, if (d > 0) d else Long.MAX_VALUE))
        updateProgress()
    }

    override fun onDestroy() {
        saveProgress(force = true)
        handler.removeCallbacksAndMessages(null)
        orientationListener?.disable()
        player?.release()
        player = null
        webView?.destroy()
        webView = null
        super.onDestroy()
    }

    private fun setLoading(on: Boolean) {
        spinner.visibility = if (on) View.VISIBLE else View.GONE
        btnPlay.visibility = if (on) View.INVISIBLE else View.VISIBLE
        if (!on) statusText.text = ""
    }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
}
