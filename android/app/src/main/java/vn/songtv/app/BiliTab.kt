package vn.songtv.app

import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** Tab Bilibili: tài khoản, tìm video, các hàng video (kênh theo dõi, đề xuất, anime, phim…). */
class BiliTab(private val act: MainActivity, private val root: SwipeRefreshLayout) {
    private val list: LinearLayout = root.findViewById(R.id.biliSections)
    private val adapters = mutableListOf<BiliAdapter>()
    private var job: Job? = null
    private var loadedOnce = false

    init {
        root.setColorSchemeResources(R.color.gold_500)
        root.setProgressBackgroundColorSchemeResource(R.color.ink_700)
        root.setOnRefreshListener { load() }
    }

    fun onShown() {
        if (!loadedOnce) load()
        adapters.forEach { it.refreshFavMarks() }
    }

    fun load() {
        loadedOnce = true
        job?.cancel()
        list.removeAllViews()
        adapters.clear()
        if (!Bili.enabled) {
            root.isRefreshing = false
            note("Chưa có địa chỉ cầu nối Bilibili.\nVào Cài đặt → Cầu nối Bilibili để nhập.")
            return
        }
        val status = note("Đang tải…")
        searchBox()
        root.isRefreshing = true
        job = act.lifecycleScope.launch {
            val me = runCatching { Bili.me() }
            if (me.isFailure) {
                root.isRefreshing = false
                status.text = "Không gọi được cầu nối ${Store.biliBridge}\n${me.exceptionOrNull()?.message}\n\nKéo xuống để thử lại, hoặc sửa địa chỉ ở Cài đặt."
                return@launch
            }
            val user = me.getOrNull()
            status.text = if (user != null) "Đã đăng nhập: ${user.name}" else "Chưa đăng nhập bilibili.tv — đăng nhập để xem video mới từ kênh bạn theo dõi và chất lượng cao hơn."
            if (user == null) {
                status.setTextColor(ContextCompat.getColor(act, R.color.gold_400))
                status.setOnClickListener { BiliLogin.show(act) { act.reloadBili() } }
                status.append("  Bấm để đăng nhập ›")
            }
            val feed = if (user != null) runCatching { Bili.feed() }.getOrDefault(emptyList()) else emptyList()
            val home = runCatching { Bili.home() }
            root.isRefreshing = false
            val all = listOf(Bili.Row("feed", "Mới từ kênh bạn theo dõi", feed.take(40))) + home.getOrDefault(emptyList())
            val rows = Layout.arrange("bili", all.filter { it.items.isNotEmpty() }) { it.key }
            if (rows.isEmpty()) {
                note("Chưa lấy được video: ${home.exceptionOrNull()?.message ?: "cầu nối không trả về hàng nào"}.\nNếu cầu nối trên VPS là bản cũ, hãy cập nhật (git pull rồi khởi động lại).")
            }
            rows.forEach { row(it.title, it.items) }
        }
    }

    private fun note(text: String): TextView {
        val tv = TextView(act)
        tv.text = text
        tv.textSize = 13.5f
        tv.setTextColor(ContextCompat.getColor(act, R.color.chalk_300))
        tv.setPadding(act.dp(16), act.dp(14), act.dp(16), act.dp(4))
        list.addView(tv)
        return tv
    }

    private fun searchBox() {
        val box = LinearLayout(act)
        box.orientation = LinearLayout.HORIZONTAL
        box.gravity = Gravity.CENTER_VERTICAL
        box.setBackgroundResource(R.drawable.bg_search)
        box.setPadding(act.dp(12), 0, act.dp(12), 0)
        val et = EditText(act)
        et.hint = "Tìm video bilibili.tv…"
        et.background = null
        et.setSingleLine(true)
        et.imeOptions = EditorInfo.IME_ACTION_SEARCH
        et.textSize = 14.5f
        et.setTextColor(ContextCompat.getColor(act, R.color.chalk_100))
        et.setHintTextColor(ContextCompat.getColor(act, R.color.chalk_400))
        box.addView(et, LinearLayout.LayoutParams(0, act.dp(44), 1f))
        val lp = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
        lp.setMargins(act.dp(12), act.dp(10), act.dp(12), act.dp(4))
        list.addView(box, lp)
        et.setOnEditorActionListener { _, id, ev ->
            if (id == EditorInfo.IME_ACTION_SEARCH || ev?.keyCode == KeyEvent.KEYCODE_ENTER) {
                val q = et.text.toString().trim()
                if (q.isNotEmpty()) search(q)
                true
            } else false
        }
    }

    private fun search(q: String) {
        job?.cancel()
        // giữ dòng trạng thái + ô tìm, thay phần dưới bằng kết quả
        while (list.childCount > 2) list.removeViewAt(2)
        adapters.clear()
        val st = note("Đang tìm “$q”…")
        job = act.lifecycleScope.launch {
            val r = runCatching { Bili.search(q) }
            val items = r.getOrDefault(emptyList())
            st.text = when {
                r.isFailure -> "Lỗi tìm kiếm: ${r.exceptionOrNull()?.message}"
                items.isEmpty() -> "Không tìm thấy video nào cho “$q”."
                else -> "Kết quả cho “$q” · ${items.size} video  ·  Kéo xuống để về danh sách"
            }
            if (items.isEmpty()) return@launch
            val rv = RecyclerView(act)
            val span = (act.resources.configuration.screenWidthDp / 200).coerceIn(2, 6)
            rv.layoutManager = GridLayoutManager(act, span)
            rv.isNestedScrollingEnabled = false
            val ad = BiliAdapter(fill = true, onClick = { ch, l -> act.play(ch, l, "Tìm “$q”") }, onLongClick = { act.toggleFav(it) })
            rv.adapter = ad
            ad.submitList(items)
            adapters.add(ad)
            rv.setPadding(act.dp(8), 0, act.dp(8), 0)
            list.addView(rv)
        }
    }

    private fun row(title: String, items: List<Channel>) {
        val tv = TextView(act)
        tv.text = title
        tv.textSize = 17f
        tv.paint.isFakeBoldText = true
        tv.setTextColor(ContextCompat.getColor(act, R.color.chalk_100))
        tv.setPadding(act.dp(16), act.dp(18), act.dp(16), act.dp(6))
        list.addView(tv)
        val rv = RecyclerView(act)
        rv.layoutManager = LinearLayoutManager(act, LinearLayoutManager.HORIZONTAL, false)
        rv.setPadding(act.dp(12), 0, act.dp(12), 0)
        rv.clipToPadding = false
        val ad = BiliAdapter(onClick = { ch, l -> act.play(ch, l, title) }, onLongClick = { act.toggleFav(it) })
        rv.adapter = ad
        ad.submitList(items)
        adapters.add(ad)
        list.addView(rv)
        rv.visibility = View.VISIBLE
    }
}
