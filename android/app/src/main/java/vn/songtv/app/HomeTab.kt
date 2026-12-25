package vn.songtv.app

import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import com.google.android.material.chip.ChipGroup
import kotlinx.coroutines.launch

/** Trang chủ: xem tiếp, yêu thích, nổi bật, Việt Nam, thể loại, quốc gia. */
class HomeTab(private val act: MainActivity, private val root: SwipeRefreshLayout) {

    private val container: LinearLayout = root.findViewById(R.id.homeSections)
    private var recent: Section? = null
    private var favs: Section? = null
    private val rows = mutableListOf<ChannelAdapter>()
    private val biliRows = mutableListOf<BiliAdapter>()
    private var biliBox: LinearLayout? = null
    private var pineBox: LinearLayout? = null
    private var epgBox: LinearLayout? = null
    private var pineHot: List<Channel> = emptyList()

    private class Section(val view: View, val adapter: ChannelAdapter, val count: TextView?)

    init {
        root.setColorSchemeResources(R.color.gold_500)
        root.setProgressBackgroundColorSchemeResource(R.color.ink_700)
        root.setOnRefreshListener { act.loadIndex(true) }
    }

    fun showOffline() {
        root.isRefreshing = false
        container.removeAllViews()
        val tv = TextView(act)
        tv.text = "Không tải được danh sách kênh.\nKiểm tra kết nối mạng rồi kéo xuống để thử lại.\n\nĐịa chỉ dữ liệu: ${Store.dataBase}\n(đổi trong Cài đặt)"
        tv.gravity = Gravity.CENTER
        tv.setTextColor(ContextCompat.getColor(act, R.color.chalk_300))
        tv.setPadding(act.dp(28), act.dp(80), act.dp(28), act.dp(20))
        container.addView(tv)
        recent = null
        favs = null
        refreshPersonal()
    }

    fun build(idx: CatalogIndex) {
        root.isRefreshing = false
        container.removeAllViews()
        rows.clear()

        // Các mục theo thứ tự người dùng chọn (Cài đặt → Sắp xếp)
        var vn: Section? = null
        var featured: Section? = null
        recent = null
        favs = null
        biliBox = null
        pineBox = null
        epgBox = null
        // Hero kiểu Netflix ở đầu trang: phim mới Bilibili xen kẽ kênh VN lớn (giống web)
        val hero = HeroView(act)
        container.addView(hero)
        var heroVn: List<Channel> = emptyList()
        var heroBili: List<Channel> = emptyList()
        val paintHero = { hero.setSlides(Hero.mix(heroVn, heroBili)) }
        act.lifecycleScope.launch {
            heroBili = if (Site.info.heroMode == "tv") emptyList() else runCatching { Hero.bili() }.getOrDefault(emptyList())
            paintHero()
        }
        for (it in Layout.arrange("home", Layout.HOME) { it.id }) when (it.id) {
            "vn" -> vn = rowSection("Kênh Việt Nam", "Xem tất cả") { act.openBrowse(country = "VN", category = "") }
            "bili" -> {
                // Bilibili: kênh theo dõi, đề xuất, anime, phim, theo chủ đề (tải riêng, hiện khi có)
                biliBox = LinearLayout(act).also { b ->
                    b.orientation = LinearLayout.VERTICAL
                    container.addView(b)
                }
                loadBili()
            }
            "pinedrama" -> {
                pineBox = LinearLayout(act).also { b ->
                    b.orientation = LinearLayout.VERTICAL
                    container.addView(b)
                }
                loadPine(true)
            }
            "lichphatsong" -> {
                epgBox = LinearLayout(act).also { b ->
                    b.orientation = LinearLayout.VERTICAL
                    container.addView(b)
                }
                loadEpg()
            }
            "recent" -> recent = rowSection("Tiếp tục xem", "Tất cả") { act.openLibrary(LibraryTab.RECENT) }
            "fav" -> favs = rowSection("Yêu thích", "Tất cả") { act.openLibrary(LibraryTab.FAV) }
            "featured" -> featured = rowSection("Nổi bật — nhiều nguồn phát", null, null)
            "categories" -> {
                header("Thể loại", null, null)
                val cats = chipGroup()
                idx.categories.filter { c -> c.id != "xxx" || Store.showNsfw }.forEach { c ->
                    act.makeChip(cats, Labels.category(c.id), false) {
                        act.openBrowse(country = "ALL", category = c.id)
                    }.isCheckable = false
                }
            }
            "countries" -> {
                header("Quốc gia", "Tất cả ${idx.countries.size}") { act.openBrowse(country = "", category = "") }
                val countries = chipGroup()
                idx.countries.sortedWith(compareByDescending<Country> { c -> c.code == "VN" }.thenByDescending { c -> c.count }).take(18).forEach { c ->
                    act.makeChip(countries, Labels.country(c.code, c.name), false) {
                        act.openBrowse(country = c.code, category = "")
                    }.isCheckable = false
                }
            }
        }

        refreshPersonal()

        act.lifecycleScope.launch {
            val list = runCatching { Catalog.featured(act) }.getOrDefault(emptyList())
            featured?.let { f ->
                f.adapter.submitList(act.visible(list).sortedByDescending { it.country == "VN" }.take(40))
                f.view.visibility = if (list.isEmpty()) View.GONE else View.VISIBLE
            }
        }
        act.lifecycleScope.launch {
            val list = runCatching { Catalog.country(act, "VN") }.getOrDefault(emptyList())
            heroVn = act.visible(list)
            paintHero()
            vn?.let { v ->
                v.adapter.submitList(act.visible(list).take(40))
                v.view.visibility = if (list.isEmpty()) View.GONE else View.VISIBLE
            }
        }
    }

    fun refreshPersonal() {
        recent?.let {
            val list = act.visible(Store.recent)
            it.adapter.submitList(list)
            it.view.visibility = if (list.isEmpty()) View.GONE else View.VISIBLE
        }
        favs?.let {
            val list = act.visible(Store.favorites)
            it.adapter.submitList(list)
            it.view.visibility = if (list.isEmpty()) View.GONE else View.VISIBLE
        }
        rows.forEach { it.refreshFavMarks() }
        biliRows.forEach { it.refreshFavMarks() }
        loadPine(false)
    }

    /** Hàng "Phim ngắn" (PineDrama): đang xem dở + thịnh hành. [fetch] = tải lại danh sách thịnh hành. */
    fun loadPine(fetch: Boolean) {
        val box = pineBox ?: return
        if (!Pine.enabled) {
            box.removeAllViews()
            return
        }
        act.lifecycleScope.launch {
            if (fetch || pineHot.isEmpty()) pineHot = Pine.home().map { Pine.card(it) }
            val cont = Pine.continueList()
            val items = cont + pineHot.filter { h -> cont.none { it.id == h.id } }
            box.removeAllViews()
            if (items.isEmpty()) return@launch
            val head = header("Phim ngắn mới · PineDrama", null, null)
            container.removeView(head)
            box.addView(head)
            val rv = RecyclerView(act)
            rv.layoutManager = LinearLayoutManager(act, LinearLayoutManager.HORIZONTAL, false)
            rv.setPadding(act.dp(12), 0, act.dp(12), 0)
            rv.clipToPadding = false
            val adapter = BiliAdapter(onClick = { ch, list -> act.play(ch, list, "Phim ngắn") }, onLongClick = { })
            rv.adapter = adapter
            adapter.submitList(items.take(40))
            box.addView(rv, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        }
    }

    /** Hàng "Lịch phát sóng": kênh đang phát, bấm mở lịch cả ngày. */
    fun loadEpg() {
        val box = epgBox ?: return
        box.removeAllViews()
        if (!Epg.enabled) return
        act.lifecycleScope.launch {
            val vn = runCatching { Catalog.country(act, "VN") }.getOrDefault(emptyList())
            val nm = runCatching { Epg.now(vn) }.getOrDefault(emptyMap())
            val has = vn.filter { nm[it.id]?.let { n -> n.now != null || n.next != null } == true }
            box.removeAllViews()
            if (has.isEmpty()) return@launch
            val head = header("Lịch phát sóng", "Mở") { act.startActivity(android.content.Intent(act, EpgActivity::class.java)) }
            container.removeView(head)
            box.addView(head)
            val rv = RecyclerView(act)
            rv.layoutManager = LinearLayoutManager(act, LinearLayoutManager.HORIZONTAL, false)
            rv.setPadding(act.dp(12), 0, act.dp(12), 0)
            rv.clipToPadding = false
            val adapter = ChannelAdapter(
                row = true,
                onClick = { ch, _ -> act.startActivity(android.content.Intent(act, EpgActivity::class.java).putExtra("channel", ch.id)) },
                onLongClick = { act.toggleFav(it) },
            )
            rv.adapter = adapter
            adapter.submitList(has)
            box.addView(rv, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        }
    }

    /** Tải lại các hàng Bilibili (gọi khi mở app, đổi cầu nối, đăng nhập / đăng xuất). */
    fun loadBili() {
        val box = biliBox ?: return
        box.removeAllViews()
        biliRows.clear()
        if (!Bili.enabled) return
        act.lifecycleScope.launch {
            val logged = runCatching { Bili.me() != null }.getOrDefault(false)
            val feed = if (logged || Follows.list().isNotEmpty()) runCatching { Bili.feed() }.getOrDefault(emptyList()) else emptyList()
            val homeR = runCatching { Bili.home() }
            val home = homeR.getOrDefault(emptyList())
            if (feed.isEmpty() && home.isEmpty()) {
                // Không ẩn đi: báo lý do để người dùng biết vì sao chưa có video
                box.removeAllViews()
                val head = header("Bilibili", "Mở", { act.openBili() })
                container.removeView(head)
                box.addView(head)
                val tv = TextView(act)
                tv.text = "Chưa lấy được video từ cầu nối ${Store.biliBridge}: ${homeR.exceptionOrNull()?.message ?: "không có hàng nào"}"
                tv.textSize = 13f
                tv.setTextColor(ContextCompat.getColor(act, R.color.chalk_400))
                tv.setPadding(act.dp(16), 0, act.dp(16), act.dp(4))
                box.addView(tv)
                return@launch
            }
            box.removeAllViews()
            val all = listOf(Bili.Row("continue", "Xem tiếp", Resume.continueList()), Bili.Row("feed", "Mới từ kênh bạn theo dõi", feed.take(30))) + home
            Layout.arrange("bili", all.filter { it.items.isNotEmpty() }) { it.key }
                .forEachIndexed { i, r -> biliRow(box, if (i == 0) "Bilibili · ${r.title}" else r.title, r.items) }
        }
    }

    private fun biliRow(box: LinearLayout, title: String, items: List<Channel>) {
        val head = header(title, null, null)
        container.removeView(head)
        box.addView(head)
        val rv = RecyclerView(act)
        rv.layoutManager = LinearLayoutManager(act, LinearLayoutManager.HORIZONTAL, false)
        rv.setPadding(act.dp(12), 0, act.dp(12), 0)
        rv.clipToPadding = false
        val adapter = BiliAdapter(onClick = { ch, list -> act.play(ch, list, title) }, onLongClick = { act.toggleFav(it) })
        rv.adapter = adapter
        adapter.submitList(items)
        biliRows.add(adapter)
        box.addView(rv, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
    }

    // ---------- dựng giao diện ----------
    private fun header(title: String, action: String?, onAction: (() -> Unit)?): LinearLayout {
        val row = LinearLayout(act)
        row.orientation = LinearLayout.HORIZONTAL
        row.gravity = Gravity.CENTER_VERTICAL
        row.setPadding(act.dp(16), act.dp(18), act.dp(8), act.dp(6))

        val tv = TextView(act)
        tv.text = title
        tv.textSize = 17f
        tv.setTextColor(ContextCompat.getColor(act, R.color.chalk_100))
        tv.paint.isFakeBoldText = true
        row.addView(tv, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))

        if (action != null && onAction != null) {
            val a = TextView(act)
            a.text = "$action ›"
            a.textSize = 13f
            a.setTextColor(ContextCompat.getColor(act, R.color.gold_400))
            a.setPadding(act.dp(10), act.dp(6), act.dp(10), act.dp(6))
            a.setBackgroundResource(R.drawable.bg_row)
            a.isFocusable = true
            a.isClickable = true
            a.setOnClickListener { onAction() }
            row.addView(a)
        }
        container.addView(row)
        return row
    }

    private fun rowSection(title: String, action: String?, onAction: (() -> Unit)?): Section {
        val wrap = LinearLayout(act)
        wrap.orientation = LinearLayout.VERTICAL
        container.addView(wrap)

        // header được thêm vào container rồi chuyển vào wrap
        val head = header(title, action, onAction)
        container.removeView(head)
        wrap.addView(head)

        val rv = RecyclerView(act)
        rv.layoutManager = LinearLayoutManager(act, LinearLayoutManager.HORIZONTAL, false)
        rv.setPadding(act.dp(12), 0, act.dp(12), 0)
        rv.clipToPadding = false
        val adapter = ChannelAdapter(
            row = true,
            onClick = { ch, list -> act.play(ch, list, title) },
            onLongClick = { act.toggleFav(it) },
        )
        rv.adapter = adapter
        rows.add(adapter)
        wrap.addView(rv, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        wrap.visibility = View.GONE
        return Section(wrap, adapter, null)
    }

    private fun chipGroup(): ChipGroup {
        val g = ChipGroup(act)
        g.chipSpacingHorizontal = act.dp(6)
        g.chipSpacingVertical = act.dp(2)
        g.setPadding(act.dp(16), 0, act.dp(16), 0)
        container.addView(g, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        return g
    }
}
