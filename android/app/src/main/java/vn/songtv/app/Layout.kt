package vn.songtv.app

import android.content.Context
import android.view.Gravity
import android.view.ViewGroup
import android.widget.CheckBox
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.view.ContextThemeWrapper
import androidx.core.content.ContextCompat
import com.google.android.material.dialog.MaterialAlertDialogBuilder

/**
 * Thứ tự + ẩn/hiện các mục do người dùng chọn (giống Cài đặt → Sắp xếp trên web).
 * Khoá: "home" (Trang chủ điện thoại), "nav" (thanh dưới), "tvhome" (Trang chủ TV), "tvnav" (menu TV),
 * "bili" (hàng video Bilibili).
 */
object Layout {
    data class Item(val id: String, val label: String)

    val HOME = listOf(
        Item("vn", "Kênh Việt Nam"), Item("bili", "Bilibili"), Item("pinedrama", "Phim ngắn PineDrama"), Item("lichphatsong", "Lịch phát sóng"), Item("recent", "Tiếp tục xem"),
        Item("fav", "Yêu thích"), Item("featured", "Nổi bật"), Item("categories", "Thể loại"), Item("countries", "Quốc gia"),
    )
    val TV_HOME = listOf(
        Item("vn", "Kênh Việt Nam"), Item("bili", "Bilibili"), Item("pinedrama", "Phim ngắn PineDrama"), Item("lichphatsong", "Lịch phát sóng"), Item("recent", "Xem tiếp"), Item("fav", "Yêu thích"),
        Item("featured", "Nổi bật"), Item("categories", "Các hàng theo thể loại"),
    )
    val BILI = listOf(
        Item("continue", "Xem tiếp"), Item("feed", "Mới từ kênh bạn theo dõi"), Item("recommend", "Đề xuất cho bạn"), Item("timeline", "Anime mới cập nhật"),
        Item("kw:lồng tiếng", "Phim lồng tiếng"), Item("kw:phim ngắn", "Phim ngắn"), Item("kw:vietsub", "Vietsub"),
        Item("kw:hoạt hình", "Hoạt hình"), Item("kw:hài hước", "Hài hước"), Item("kw:âm nhạc", "Âm nhạc"),
    )

    /** Danh sách đã lưu: "id" hoặc "!id" (bị ẩn). */
    private fun saved(key: String): List<String> =
        Store.layoutRaw(key).split('\n').filter { it.isNotBlank() }

    fun hidden(key: String) = saved(key).filter { it.startsWith("!") }.map { it.drop(1) }.toSet()

    /** Xếp theo thứ tự đã lưu; mục mới giữ chỗ sau mục đứng trước nó trong danh sách gốc. */
    fun <T> arrange(key: String, items: List<T>, includeHidden: Boolean = false, id: (T) -> String): List<T> {
        val s = saved(key)
        if (s.isEmpty()) return items
        val pos = s.mapIndexed { i, v -> v.removePrefix("!") to i }.toMap()
        val hide = hidden(key)
        var last = -1.0
        return items.mapIndexed { i, t ->
            val p = pos[id(t)]?.toDouble()
            if (p != null) last = p
            Triple(t, p ?: (last + 0.5), i)
        }.sortedWith(compareBy({ it.second }, { it.third }))
            .map { it.first }
            .filter { includeHidden || id(it) !in hide }
    }

    fun save(key: String, ids: List<String>, hide: Set<String>) {
        Store.setLayoutRaw(key, ids.joinToString("\n") { if (it in hide) "!$it" else it })
        Sync.markDirty("layout.app")
    }

    /** Các khoá thứ tự của app (đồng bộ qua tài khoản SóngTV). */
    val KEYS = listOf("home", "nav", "bili", "tvhome", "tvnav")

    /** Hộp thoại sắp xếp: mũi tên lên/xuống, ô tích để hiện/ẩn. Dùng được bằng remote TV. */
    fun edit(ctx0: Context, title: String, key: String, items: List<Item>, hideable: Boolean = true, onSaved: () -> Unit) {
        val ctx = ContextThemeWrapper(ctx0, R.style.Theme_SongTV)
        val dp = ctx.resources.displayMetrics.density
        val order = arrange(key, items, includeHidden = true) { it.id }.toMutableList()
        val hide = hidden(key).toMutableSet()
        val col = LinearLayout(ctx)
        col.orientation = LinearLayout.VERTICAL
        col.setPadding((14 * dp).toInt(), (4 * dp).toInt(), (10 * dp).toInt(), 0)

        fun render() {
            col.removeAllViews()
            order.forEachIndexed { i, it ->
                val row = LinearLayout(ctx)
                row.orientation = LinearLayout.HORIZONTAL
                row.gravity = Gravity.CENTER_VERTICAL
                if (hideable) {
                    val cb = CheckBox(ctx)
                    cb.isChecked = it.id !in hide
                    cb.setOnCheckedChangeListener { _, on -> if (on) hide.remove(it.id) else hide.add(it.id) }
                    row.addView(cb)
                }
                val tv = TextView(ctx)
                tv.text = it.label
                tv.textSize = 15f
                tv.setTextColor(ContextCompat.getColor(ctx, R.color.chalk_100))
                row.addView(tv, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
                fun arrow(icon: Int, desc: String, enabled: Boolean, d: Int): ImageButton {
                    val b = ImageButton(ctx)
                    b.setImageResource(icon)
                    b.contentDescription = desc
                    b.setBackgroundResource(R.drawable.bg_row)
                    b.setColorFilter(ContextCompat.getColor(ctx, R.color.chalk_200))
                    b.isEnabled = enabled
                    b.alpha = if (enabled) 1f else 0.25f
                    b.setOnClickListener {
                        val m = order.removeAt(i)
                        order.add(i + d, m)
                        render()
                        // giữ remote ở đúng mục vừa di chuyển
                        val btn = (if (hideable) 2 else 1) + (if (d < 0) 0 else 1)
                        col.post { (col.getChildAt(i + d) as? LinearLayout)?.getChildAt(btn)?.requestFocus() }
                    }
                    return b
                }
                val size = (40 * dp).toInt()
                row.addView(arrow(R.drawable.ic_arrow_up, "Lên", i > 0, -1), LinearLayout.LayoutParams(size, size))
                row.addView(arrow(R.drawable.ic_arrow_down, "Xuống", i < order.size - 1, 1), LinearLayout.LayoutParams(size, size))
                col.addView(row)
            }
        }
        render()
        val scroll = ScrollView(ctx)
        scroll.addView(col)
        MaterialAlertDialogBuilder(ctx)
            .setTitle(title)
            .setView(scroll)
            .setPositiveButton("Lưu") { _, _ ->
                save(key, order.map { it.id }, hide)
                onSaved()
            }
            .setNeutralButton("Mặc định") { _, _ ->
                Store.setLayoutRaw(key, "")
                Sync.markDirty("layout.app")
                onSaved()
            }
            .setNegativeButton("Huỷ", null)
            .show()
    }
}
