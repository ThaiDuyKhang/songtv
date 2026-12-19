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
import coil.load

/** Tab Bilibili: tài khoản, tìm video, các hàng video (kênh theo dõi, đề xuất, anime, phim…). */
class BiliTab(private val act: MainActivity, private val root: SwipeRefreshLayout) {
    private val list: LinearLayout = root.findViewById(R.id.biliSections)
    private val adapters = mutableListOf<BiliAdapter>()
    private var job: Job? = null
    private var loadedOnce = false
    /** Đang xem trang một kênh (Back để quay lại danh sách). */
    private var openCh: Bili.Ch? = null

    init {
        root.setColorSchemeResources(R.color.gold_500)
        root.setProgressBackgroundColorSchemeResource(R.color.ink_700)
        root.setOnRefreshListener { load() }
    }

    fun onShown() {
        if (!loadedOnce) load()
        adapters.forEach { it.refreshFavMarks() }
    }

    /** Back trên điện thoại: đang ở trang kênh thì về danh sách. */
    fun handleBack(): Boolean {
        if (openCh == null) return false
        openCh = null
        load()
        return true
    }

    fun load() {
        loadedOnce = true
        openCh = null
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
            // Xem tiếp: video đang xem dở (dùng chung với web qua tài khoản SóngTV)
            val cont = Resume.continueList()
            if (cont.isNotEmpty()) row("Xem tiếp", cont)
            // Kênh theo dõi: lưu trong SóngTV (không cần tài khoản Bilibili) + danh sách trên Bilibili nếu đã đăng nhập
            val local = Follows.list()
            val remote = if (user != null) runCatching { Bili.following() }.getOrDefault(emptyList()) else emptyList()
            val chans = local + remote.filter { r -> local.none { it.id == r.id } }
            if (chans.isNotEmpty()) channelRow(chans)
            val feed = if (user != null || local.isNotEmpty()) runCatching { Bili.feed() }.getOrDefault(emptyList()) else emptyList()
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

    /** Hàng ảnh đại diện các kênh đang theo dõi; bấm để xem toàn bộ video của kênh. */
    private fun channelRow(chans: List<Bili.Ch>) {
        val tv = TextView(act)
        tv.text = "Kênh đang theo dõi · ${chans.size}"
        tv.textSize = 17f
        tv.paint.isFakeBoldText = true
        tv.setTextColor(ContextCompat.getColor(act, R.color.chalk_100))
        tv.setPadding(act.dp(16), act.dp(18), act.dp(16), act.dp(8))
        list.addView(tv)
        val rv = RecyclerView(act)
        rv.layoutManager = LinearLayoutManager(act, LinearLayoutManager.HORIZONTAL, false)
        rv.setPadding(act.dp(10), 0, act.dp(10), 0)
        rv.clipToPadding = false
        rv.adapter = ChAdapter(chans) { openChannel(it) }
        list.addView(rv)
    }

    /** Trang kênh: toàn bộ video, mới nhất trước, bấm "Xem thêm" để tải tiếp. */
    private fun openChannel(c: Bili.Ch) {
        job?.cancel()
        openCh = c
        list.removeAllViews()
        adapters.clear()
        val head = TextView(act)
        head.text = "‹  ${c.name}"
        head.textSize = 19f
        head.paint.isFakeBoldText = true
        head.setTextColor(ContextCompat.getColor(act, R.color.chalk_100))
        head.setPadding(act.dp(16), act.dp(16), act.dp(16), act.dp(4))
        head.isClickable = true
        head.isFocusable = true
        head.setOnClickListener { handleBack() }
        list.addView(head)
        // Theo dõi kênh trong SóngTV (không cần tài khoản Bilibili)
        val follow = TextView(act)
        fun paintFollow() {
            val on = Follows.isFollowing(c.id)
            follow.text = if (on) "✓  Đang theo dõi" else "+  Theo dõi kênh"
            follow.setTextColor(ContextCompat.getColor(act, if (on) R.color.chalk_200 else R.color.gold_400))
        }
        follow.textSize = 14f
        follow.setBackgroundResource(R.drawable.bg_search)
        follow.gravity = Gravity.CENTER
        follow.isClickable = true
        follow.isFocusable = true
        follow.setOnClickListener {
            Follows.toggle(c)
            paintFollow()
        }
        paintFollow()
        val flp = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, act.dp(40))
        flp.setMargins(act.dp(16), act.dp(6), act.dp(16), 0)
        follow.setPadding(act.dp(18), 0, act.dp(18), 0)
        list.addView(follow, flp)
        val st = note(if (c.fans.isNotBlank()) "${c.fans} người theo dõi · đang tải video…" else "Đang tải video…")
        val rv = RecyclerView(act)
        val span = (act.resources.configuration.screenWidthDp / 200).coerceIn(2, 6)
        rv.layoutManager = GridLayoutManager(act, span)
        rv.isNestedScrollingEnabled = false
        rv.setPadding(act.dp(8), 0, act.dp(8), 0)
        val all = ArrayList<Channel>()
        val ad = BiliAdapter(fill = true, onClick = { ch, _ -> act.play(ch, all.toList(), c.name) }, onLongClick = { act.toggleFav(it) })
        rv.adapter = ad
        adapters.add(ad)
        list.addView(rv)
        val more = TextView(act)
        more.text = "Xem thêm video"
        more.gravity = Gravity.CENTER
        more.textSize = 14f
        more.setTextColor(ContextCompat.getColor(act, R.color.gold_400))
        more.setBackgroundResource(R.drawable.bg_search)
        more.isClickable = true
        more.isFocusable = true
        more.visibility = View.GONE
        val lp = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, act.dp(46))
        lp.setMargins(act.dp(16), act.dp(14), act.dp(16), 0)
        list.addView(more, lp)
        var pn = 1
        fun page() {
            more.isEnabled = false
            more.text = "Đang tải…"
            job = act.lifecycleScope.launch {
                val r = runCatching { Bili.channelVideos(c.id, pn) }
                more.isEnabled = true
                more.text = "Xem thêm video"
                r.onSuccess { (items, hasMore) ->
                    all.addAll(items.filter { n -> all.none { it.id == n.id } })
                    ad.submitList(all.toList())
                    st.text = listOf(if (c.fans.isNotBlank()) "${c.fans} người theo dõi" else "", "${all.size} video" + if (hasMore) "+" else "")
                        .filter { it.isNotBlank() }.joinToString(" · ")
                    pn++
                    more.visibility = if (hasMore) View.VISIBLE else View.GONE
                }.onFailure { st.text = "Không tải được video: ${it.message}" }
            }
        }
        more.setOnClickListener { page() }
        page()
    }

    private class ChAdapter(val items: List<Bili.Ch>, val onClick: (Bili.Ch) -> Unit) : RecyclerView.Adapter<ChAdapter.H>() {
        class H(v: View, val img: android.widget.ImageView, val name: TextView) : RecyclerView.ViewHolder(v)

        override fun onCreateViewHolder(parent: android.view.ViewGroup, viewType: Int): H {
            val ctx = parent.context
            val d = ctx.resources.displayMetrics.density
            val col = LinearLayout(ctx)
            col.orientation = LinearLayout.VERTICAL
            col.gravity = Gravity.CENTER_HORIZONTAL
            col.setPadding((6 * d).toInt(), (4 * d).toInt(), (6 * d).toInt(), (4 * d).toInt())
            col.isClickable = true
            col.isFocusable = true
            col.setBackgroundResource(R.drawable.bg_row)
            val img = android.widget.ImageView(ctx)
            img.scaleType = android.widget.ImageView.ScaleType.CENTER_CROP
            col.addView(img, LinearLayout.LayoutParams((60 * d).toInt(), (60 * d).toInt()))
            val name = TextView(ctx)
            name.textSize = 12f
            name.maxLines = 2
            name.gravity = Gravity.CENTER
            name.ellipsize = android.text.TextUtils.TruncateAt.END
            name.setTextColor(ContextCompat.getColor(ctx, R.color.chalk_200))
            name.setPadding(0, (6 * d).toInt(), 0, 0)
            col.addView(name, LinearLayout.LayoutParams((78 * d).toInt(), LinearLayout.LayoutParams.WRAP_CONTENT))
            return H(col, img, name)
        }

        override fun getItemCount() = items.size

        override fun onBindViewHolder(h: H, position: Int) {
            val c = items[position]
            h.name.text = c.name
            h.img.load(c.face) {
                crossfade(true)
                transformations(coil.transform.CircleCropTransformation())
            }
            h.itemView.setOnClickListener { onClick(c) }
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
        if (!Site.info.biliSearch) {
            note("Quản trị đã tắt tìm kiếm Bilibili — chỉ xem kênh đang theo dõi")
            return
        }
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
