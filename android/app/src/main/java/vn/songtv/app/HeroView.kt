package vn.songtv.app

import android.annotation.SuppressLint
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.view.GestureDetector
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.ContextCompat
import coil.load
import kotlin.math.abs

/** Hero trang chủ điện thoại kiểu Netflix: ảnh nền tràn khung, tự chuyển, vuốt trái / phải, chấm chọn slide. */
@SuppressLint("ViewConstructor", "ClickableViewAccessibility")
class HeroView(private val act: MainActivity) : FrameLayout(act) {
    private var slides: List<Channel> = emptyList()
    private var cur = 0
    private val main = Handler(Looper.getMainLooper())
    private val next = Runnable { show(cur + 1) }

    private val back = ImageView(act).apply { scaleType = ImageView.ScaleType.CENTER_CROP }
    private val logo = ImageView(act).apply { scaleType = ImageView.ScaleType.FIT_CENTER }
    /** Poster dọc khi chọn "Nền mờ + poster" trong Cài đặt → Hero trang chủ */
    private val poster = ImageView(act).apply { scaleType = ImageView.ScaleType.CENTER_CROP; visibility = GONE }
    private val badge = TextView(act)
    private val title = TextView(act)
    private val meta = TextView(act)
    private val btnPlay = TextView(act)
    private val btnMore = TextView(act)
    private val dots = LinearLayout(act)
    private val text = LinearLayout(act)

    init {
        layoutParams = LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, act.dp(400)).apply { bottomMargin = act.dp(6) }
        setBackgroundColor(ContextCompat.getColor(act, R.color.ink_950))
        addView(back, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        addView(logo, LayoutParams(act.dp(200), act.dp(120), Gravity.END or Gravity.TOP).apply { topMargin = act.dp(70); marginEnd = act.dp(24) })
        addView(poster, LayoutParams(act.dp(120), act.dp(170), Gravity.END or Gravity.TOP).apply { topMargin = act.dp(36); marginEnd = act.dp(20) })
        poster.clipToOutline = true
        poster.outlineProvider = object : android.view.ViewOutlineProvider() {
            override fun getOutline(view: View, outline: android.graphics.Outline) {
                outline.setRoundRect(0, 0, view.width, view.height, act.dp(12).toFloat())
            }
        }
        // lớp tối: dưới → trên và trái → phải, hoà vào nền trang
        val ink = ContextCompat.getColor(act, R.color.ink_950)
        addView(View(act).apply {
            background = GradientDrawable(GradientDrawable.Orientation.BOTTOM_TOP, intArrayOf(ink, Color.argb(200, 5, 7, 14), Color.argb(40, 5, 7, 14)))
        }, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        addView(View(act).apply {
            background = GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT, intArrayOf(Color.argb(170, 5, 7, 14), Color.TRANSPARENT))
        }, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))

        text.orientation = LinearLayout.VERTICAL
        badge.textSize = 10.5f
        badge.typeface = Typeface.DEFAULT_BOLD
        badge.letterSpacing = 0.12f
        badge.setPadding(act.dp(8), act.dp(4), act.dp(8), act.dp(4))
        text.addView(badge, LinearLayout.LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT))
        title.textSize = 28f
        title.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        title.setTextColor(Color.WHITE)
        title.maxLines = 2
        title.ellipsize = android.text.TextUtils.TruncateAt.END
        title.setLineSpacing(0f, 1.0f)
        title.setShadowLayer(18f, 0f, 3f, Color.argb(160, 0, 0, 0))
        text.addView(title, LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply { topMargin = act.dp(10) })
        meta.textSize = 13.5f
        meta.maxLines = 2
        meta.setTextColor(ContextCompat.getColor(act, R.color.chalk_200))
        text.addView(meta, LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply { topMargin = act.dp(6) })
        val btns = LinearLayout(act)
        btns.orientation = LinearLayout.HORIZONTAL
        fun pill(v: TextView, bg: Int, fg: Int) {
            v.textSize = 15f
            v.typeface = Typeface.DEFAULT_BOLD
            v.setTextColor(fg)
            v.gravity = Gravity.CENTER
            v.setPadding(act.dp(20), 0, act.dp(20), 0)
            v.background = GradientDrawable().apply { cornerRadius = act.dp(12).toFloat(); setColor(bg) }
            v.isClickable = true
            v.isFocusable = true
        }
        pill(btnPlay, Color.WHITE, ContextCompat.getColor(act, R.color.ink_950))
        pill(btnMore, Color.argb(48, 255, 255, 255), Color.WHITE)
        btns.addView(btnPlay, LinearLayout.LayoutParams(LayoutParams.WRAP_CONTENT, act.dp(46)))
        btns.addView(btnMore, LinearLayout.LayoutParams(LayoutParams.WRAP_CONTENT, act.dp(46)).apply { marginStart = act.dp(10) })
        text.addView(btns, LinearLayout.LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT).apply { topMargin = act.dp(16) })
        addView(text, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT, Gravity.BOTTOM).apply {
            marginStart = act.dp(16); marginEnd = act.dp(16); bottomMargin = act.dp(34)
        })
        dots.orientation = LinearLayout.HORIZONTAL
        addView(dots, LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply { bottomMargin = act.dp(12) })

        // vuốt trái / phải để chuyển
        val gd = GestureDetector(act, object : GestureDetector.SimpleOnGestureListener() {
            override fun onDown(e: MotionEvent) = true
            override fun onFling(e1: MotionEvent?, e2: MotionEvent, vx: Float, vy: Float): Boolean {
                if (abs(vx) < abs(vy) || abs(vx) < 400) return false
                show(if (vx < 0) cur + 1 else cur - 1)
                return true
            }
        })
        setOnTouchListener { v, e ->
            if (e.action == MotionEvent.ACTION_DOWN) v.parent?.requestDisallowInterceptTouchEvent(false)
            gd.onTouchEvent(e)
        }
        visibility = GONE
    }

    fun setSlides(list: List<Channel>) {
        if (list.map { it.id } == slides.map { it.id }) return
        slides = list
        visibility = if (list.isEmpty()) GONE else VISIBLE
        dots.removeAllViews()
        list.indices.forEach { i ->
            dots.addView(View(act).apply { setOnClickListener { show(i) } }, LinearLayout.LayoutParams(act.dp(6), act.dp(6)).apply { marginStart = act.dp(3); marginEnd = act.dp(3) })
        }
        if (list.isNotEmpty()) show(0)
    }

    private fun show(i: Int) {
        if (slides.isEmpty()) return
        cur = ((i % slides.size) + slides.size) % slides.size
        val ch = slides[cur]
        val bili = Bili.isBili(ch)
        // ảnh nền
        val info = Site.info
        poster.visibility = GONE
        back.animate().cancel()
        back.scaleX = 1f
        back.scaleY = 1f
        if (bili) {
            back.background = null
            logo.visibility = GONE
            back.load(ch.logo) {
                crossfade(500)
                listener(onSuccess = { _, r ->
                    val d = r.drawable
                    val portrait = d.intrinsicHeight > d.intrinsicWidth * 0.9
                    if (portrait && info.heroFit == "poster") {
                        // nền mờ (tối) + poster rõ bên phải
                        back.alpha = 0.35f
                        poster.setImageDrawable(d)
                        poster.visibility = VISIBLE
                    }
                })
            }
        } else {
            val h = Hero.hue(ch.id)
            back.setImageDrawable(null)
            back.background = GradientDrawable(
                GradientDrawable.Orientation.TR_BL,
                intArrayOf(Color.HSVToColor(floatArrayOf(h, 0.6f, 0.36f)), Color.HSVToColor(floatArrayOf((h + 40) % 360, 0.55f, 0.12f)), ContextCompat.getColor(act, R.color.ink_950)),
            )
            logo.visibility = if (ch.logo.isBlank()) GONE else VISIBLE
            logo.load(ch.logo) { crossfade(400); listener(onError = { _, _ -> logo.visibility = GONE }) }
        }
        back.alpha = 0.4f
        back.animate().alpha(1f).setDuration(600).withEndAction {
            // hiệu ứng zoom chậm (tắt được ở Cài đặt → Hero trang chủ)
            if (info.heroZoom && bili && poster.visibility != VISIBLE) back.animate().scaleX(1.12f).scaleY(1.12f).setDuration(Hero.DURATION_MS).start()
        }.start()
        // chữ
        badge.text = Hero.badge(ch)
        badge.setTextColor(if (bili) ContextCompat.getColor(act, R.color.ink_950) else Color.WHITE)
        badge.background = GradientDrawable().apply {
            cornerRadius = act.dp(4).toFloat()
            setColor(if (bili) ContextCompat.getColor(act, R.color.gold_500) else Color.rgb(220, 38, 38))
        }
        title.text = ch.name
        meta.text = Hero.meta(ch)
        text.alpha = 0f
        text.translationY = act.dp(12).toFloat()
        text.animate().alpha(1f).translationY(0f).setDuration(500).start()
        btnPlay.text = if (bili) "▶  Phát" else "▶  Xem ngay"
        btnPlay.setOnClickListener { act.play(ch, slides, "Nổi bật") }
        if (bili) {
            btnMore.text = "ⓘ  Xem thêm"
            btnMore.setOnClickListener { act.openTab("bili") }
        } else {
            btnMore.text = if (Store.isFav(ch.id)) "✓  Đã lưu" else "+  Danh sách"
            btnMore.setOnClickListener {
                act.toggleFav(ch)
                btnMore.text = if (Store.isFav(ch.id)) "✓  Đã lưu" else "+  Danh sách"
            }
        }
        for (k in 0 until dots.childCount) {
            val d = dots.getChildAt(k)
            d.background = GradientDrawable().apply { cornerRadius = act.dp(3).toFloat(); setColor(if (k == cur) Color.WHITE else Color.argb(100, 255, 255, 255)) }
            d.layoutParams = (d.layoutParams as LinearLayout.LayoutParams).apply { width = act.dp(if (k == cur) 18 else 6) }
        }
        main.removeCallbacks(next)
        if (slides.size > 1) main.postDelayed(next, Hero.DURATION_MS)
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        if (slides.size > 1) {
            main.removeCallbacks(next)
            main.postDelayed(next, Hero.DURATION_MS)
        }
    }

    override fun onDetachedFromWindow() {
        main.removeCallbacks(next)
        super.onDetachedFromWindow()
    }
}
