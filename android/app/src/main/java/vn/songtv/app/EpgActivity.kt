package vn.songtv.app

import android.app.Dialog
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import coil.load
import kotlinx.coroutines.launch

/** Màn hình Lịch phát sóng (điện thoại): chọn kênh (có EPG) + ngày, xem lịch, bấm xem kênh. */
class EpgActivity : AppCompatActivity() {
    private var channels: List<Channel> = emptyList()
    private var withEpg: List<Channel> = emptyList()
    private var nowMap: Map<String, Epg.NowNext> = emptyMap()
    private var sel: Channel? = null
    private var dayOffset = 0
    private var nDays = 4

    private lateinit var chanRow: LinearLayout
    private lateinit var dateRow: LinearLayout
    private lateinit var selTitle: TextView
    private lateinit var watchBtn: TextView
    private lateinit var listBox: LinearLayout
    private lateinit var spinner: ProgressBar
    private lateinit var empty: TextView

    private fun c(id: Int) = ContextCompat.getColor(this, id)
    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    override fun onCreate(s: Bundle?) {
        super.onCreate(s)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(c(R.color.ink_950))
            fitsSystemWindows = true
        }

        // thanh trên
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(8), dp(10), dp(16), dp(10))
        }
        val back = TextView(this).apply {
            text = "‹ Thoát"
            textSize = 15f
            setTextColor(c(R.color.chalk_200))
            setPadding(dp(10), dp(8), dp(12), dp(8))
            isClickable = true
            setOnClickListener { finish() }
        }
        val title = TextView(this).apply {
            text = "Lịch phát sóng"
            textSize = 19f
            setTextColor(c(R.color.chalk_100))
            typeface = Typeface.DEFAULT_BOLD
            setPadding(dp(4), 0, 0, 0)
        }
        bar.addView(back)
        bar.addView(title)
        root.addView(bar)

        // chọn ngày
        dateRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; setPadding(dp(12), dp(2), dp(12), dp(6)) }
        root.addView(hscroll(dateRow))

        // chọn kênh
        chanRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; setPadding(dp(12), dp(2), dp(12), dp(8)) }
        root.addView(hscroll(chanRow))

        // tên kênh + nút xem
        val selBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(16), dp(4), dp(16), dp(6))
        }
        selTitle = TextView(this).apply {
            textSize = 16f; setTextColor(c(R.color.chalk_100)); typeface = Typeface.DEFAULT_BOLD
        }
        watchBtn = TextView(this).apply {
            text = "▶  Xem kênh"
            textSize = 13f
            setTextColor(c(R.color.ink_950))
            typeface = Typeface.DEFAULT_BOLD
            setBackgroundResource(R.drawable.bg_chip_on)
            setPadding(dp(14), dp(7), dp(14), dp(7))
            visibility = View.GONE
            isClickable = true
            setOnClickListener { sel?.let { play(it) } }
        }
        selBar.addView(selTitle, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        selBar.addView(watchBtn)
        root.addView(selBar)

        // danh sách lịch
        spinner = ProgressBar(this).apply { visibility = View.GONE }
        root.addView(spinner, LinearLayout.LayoutParams(dp(32), dp(32)).apply { gravity = Gravity.CENTER_HORIZONTAL; topMargin = dp(40) })
        empty = TextView(this).apply {
            textSize = 13.5f; setTextColor(c(R.color.chalk_400)); gravity = Gravity.CENTER
            setPadding(dp(24), dp(40), dp(24), dp(24)); visibility = View.GONE
        }
        root.addView(empty)
        listBox = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(12), 0, dp(12), dp(24)) }
        val sv = ScrollView(this).apply { addView(listBox); isFillViewport = true }
        root.addView(sv, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))

        setContentView(root)
        buildDates()
        loadChannels(intent.getStringExtra("channel"))
    }

    private fun hscroll(inner: View) = HorizontalScrollView(this).apply {
        isHorizontalScrollBarEnabled = false
        addView(inner)
    }

    private fun buildDates() {
        dateRow.removeAllViews()
        dateRow.visibility = if (nDays > 1) View.VISIBLE else View.GONE
        for (i in 0 until nDays) {
            val b = pill(Epg.dayLabel(i), i == dayOffset) {
                dayOffset = i; buildDates(); loadDay()
            }
            dateRow.addView(b)
        }
    }

    private fun pill(label: String, active: Boolean, onClick: () -> Unit): TextView {
        return TextView(this).apply {
            text = label
            textSize = 13f
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(if (active) c(R.color.ink_950) else c(R.color.chalk_300))
            setBackgroundResource(if (active) R.drawable.bg_chip_on else R.drawable.bg_chip)
            setPadding(dp(14), dp(8), dp(14), dp(8))
            isClickable = true
            setOnClickListener { onClick() }
            val lp = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT)
            lp.rightMargin = dp(8)
            layoutParams = lp
        }
    }

    private fun loadChannels(preselect: String?) {
        spinner.visibility = View.VISIBLE
        lifecycleScope.launch {
            val vn = runCatching { Catalog.country(this@EpgActivity, "VN") }.getOrDefault(emptyList())
            channels = vn
            nDays = runCatching { Epg.dayCount() }.getOrDefault(1)
            buildDates()
            nowMap = runCatching { Epg.now(vn) }.getOrDefault(emptyMap())
            withEpg = vn.filter { nowMap[it.id]?.let { n -> n.now != null || n.next != null } == true }
            spinner.visibility = View.GONE
            if (withEpg.isEmpty()) {
                empty.text = if (Site.canEdit) "Chưa lấy được lịch. Đặt nguồn XMLTV trong data/epg-sources.txt trên máy chủ."
                else "Lịch phát sóng đang được cập nhật, vui lòng quay lại sau."
                empty.visibility = View.VISIBLE
                return@launch
            }
            sel = withEpg.firstOrNull { it.id == preselect } ?: withEpg.first()
            buildChannels()
            loadDay()
        }
    }

    private fun buildChannels() {
        chanRow.removeAllViews()
        for (ch in withEpg) {
            val active = ch.id == sel?.id
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setBackgroundResource(if (active) R.drawable.bg_card_active else R.drawable.bg_card)
                setPadding(dp(8), dp(7), dp(12), dp(7))
                isClickable = true
                setOnClickListener { sel = ch; buildChannels(); loadDay() }
                val lp = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT)
                lp.rightMargin = dp(8)
                layoutParams = lp
            }
            val img = ImageView(this).apply { scaleType = ImageView.ScaleType.FIT_CENTER }
            if (ch.logo.isNotBlank()) img.load(ch.logo)
            card.addView(img, LinearLayout.LayoutParams(dp(28), dp(28)).apply { rightMargin = dp(8) })
            val tv = TextView(this).apply {
                text = ch.name
                textSize = 13f
                maxLines = 1
                setTextColor(if (active) c(R.color.gold_400) else c(R.color.chalk_200))
                if (active) typeface = Typeface.DEFAULT_BOLD
            }
            card.addView(tv)
            chanRow.addView(card)
        }
    }

    private fun loadDay() {
        val ch = sel ?: return
        selTitle.text = ch.name
        watchBtn.visibility = View.VISIBLE
        listBox.removeAllViews()
        empty.visibility = View.GONE
        spinner.visibility = View.VISIBLE
        lifecycleScope.launch {
            val items = runCatching { Epg.day(ch, Epg.dayKey(dayOffset)) }.getOrDefault(emptyList())
            spinner.visibility = View.GONE
            if (items.isEmpty()) {
                empty.text = "Kênh này chưa có lịch cho ngày đã chọn."
                empty.visibility = View.VISIBLE
                return@launch
            }
            val now = System.currentTimeMillis()
            var liveView: View? = null
            for (p in items) {
                val live = dayOffset == 0 && p.start <= now && (if (p.stop > 0) now < p.stop else true)
                val past = dayOffset == 0 && p.stop in 1 until now
                val rowV = progRow(p, live, past)
                if (live) liveView = rowV
                listBox.addView(rowV)
            }
            liveView?.let { v -> v.post { (listBox.parent as? ScrollView)?.smoothScrollTo(0, v.top - dp(8)) } }
        }
    }

    private fun progRow(p: Epg.Prog, live: Boolean, past: Boolean): View {
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setBackgroundColor(if (live) 0x26F2B950 else 0)
            setPadding(dp(8), dp(10), dp(8), dp(10))
            alpha = if (past) 0.5f else 1f
            isClickable = true
            setOnClickListener { showDetail(p) }
        }
        val time = TextView(this).apply {
            text = Epg.hhmm(p.start)
            textSize = 12.5f
            setTextColor(c(R.color.chalk_300))
            typeface = Typeface.MONOSPACE
        }
        row.addView(time, LinearLayout.LayoutParams(dp(46), LinearLayout.LayoutParams.WRAP_CONTENT))
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val t = TextView(this).apply {
            text = if (live) "● ${p.title}" else p.title
            textSize = 13.5f
            setTextColor(if (live) c(R.color.gold_400) else c(R.color.chalk_100))
            if (live) typeface = Typeface.DEFAULT_BOLD
        }
        col.addView(t)
        if (p.desc.isNotBlank()) {
            col.addView(TextView(this).apply {
                text = p.desc
                textSize = 12f
                maxLines = 2
                setTextColor(c(R.color.chalk_400))
            })
        }
        row.addView(col, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        return row
    }

    /** Hộp chi tiết một chương trình. */
    private fun showDetail(p: Epg.Prog) {
        val ch = sel ?: return
        val now = System.currentTimeMillis()
        val stop = if (p.stop > 0) p.stop else p.start + 3600_000L
        val live = p.start <= now && now < stop
        val past = stop <= now
        val durMin = ((stop - p.start) / 60000L).coerceAtLeast(1)

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundResource(R.drawable.bg_panel)
            setPadding(dp(18), dp(16), dp(18), dp(16))
        }
        card.addView(TextView(this).apply {
            text = "Chi tiết chương trình"; textSize = 12f; setTextColor(c(R.color.chalk_400))
        })
        card.addView(TextView(this).apply {
            text = p.title; textSize = 19f; typeface = Typeface.DEFAULT_BOLD; setTextColor(c(R.color.chalk_100))
            setPadding(0, dp(8), 0, 0)
        })
        val status = when { live -> "● ĐANG PHÁT SÓNG"; past -> "✓ ĐÃ PHÁT SÓNG"; else -> "◷ SẮP PHÁT SÓNG" }
        card.addView(TextView(this).apply {
            text = "${Epg.hhmm(p.start)} – ${Epg.hhmm(stop)}   ·   $status"
            textSize = 12.5f; setTextColor(if (live) c(R.color.gold_400) else c(R.color.chalk_300)); setPadding(0, dp(4), 0, dp(10))
        })
        if (p.desc.isNotBlank()) card.addView(TextView(this).apply {
            text = p.desc; textSize = 13.5f; setTextColor(c(R.color.chalk_200)); setPadding(0, 0, 0, dp(10))
        })
        fun info(k: String, v: String) = TextView(this).apply {
            text = "$k: $v"; textSize = 13f; setTextColor(c(R.color.chalk_200)); setPadding(0, dp(3), 0, dp(3))
        }
        card.addView(info("Bắt đầu", Epg.dateFull(p.start)))
        card.addView(info("Kết thúc", Epg.dateFull(stop)))
        card.addView(info("Thời lượng", "$durMin phút"))
        card.addView(info("Kênh phát sóng", ch.name))

        val dlg = Dialog(this)
        dlg.window?.setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
        val sv = ScrollView(this).apply { setPadding(dp(16), dp(16), dp(16), dp(16)); addView(card) }
        card.addView(TextView(this).apply {
            text = "▶  Xem kênh"; textSize = 13f; typeface = Typeface.DEFAULT_BOLD
            setTextColor(c(R.color.ink_950)); setBackgroundResource(R.drawable.bg_chip_on)
            gravity = Gravity.CENTER; setPadding(dp(14), dp(11), dp(14), dp(11))
            isClickable = true
            setOnClickListener { dlg.dismiss(); play(ch) }
            val lp = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT); lp.topMargin = dp(14); layoutParams = lp
        })
        dlg.setContentView(sv)
        dlg.show()
    }

    private fun play(ch: Channel) {
        if (ch.streams.isEmpty()) {
            Toast.makeText(this, "Kênh chưa có nguồn phát", Toast.LENGTH_SHORT).show()
            return
        }
        PlayQueue.set(withEpg, ch, "Lịch phát sóng")
        PlayerActivity.start(this)
    }
}
