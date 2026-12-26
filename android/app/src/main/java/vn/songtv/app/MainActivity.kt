package vn.songtv.app

import coil.load

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.google.android.material.bottomnavigation.BottomNavigationView
import com.google.android.material.chip.Chip
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import kotlinx.coroutines.launch

class MainActivity : AppCompatActivity() {

    lateinit var home: HomeTab
    private lateinit var biliTab: BiliTab
    lateinit var browse: BrowseTab
    lateinit var library: LibraryTab
    lateinit var settings: SettingsTab
    private lateinit var nav: BottomNavigationView
    private lateinit var subtitle: TextView
    private val tabs = mutableMapOf<Int, View>()

    var index: CatalogIndex? = null
        private set
    private var countText = ""

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Store.init(this)
        // TV box / Android TV (không có màn hình cảm ứng) → giao diện TV điều khiển bằng remote
        if (isTvDevice() && !intent.getBooleanExtra("phone_ui", false)) {
            startActivity(android.content.Intent(this, vn.songtv.app.tv.TvActivity::class.java))
            finish()
            return
        }
        setContentView(R.layout.activity_main)

        subtitle = findViewById(R.id.subtitle)
        nav = findViewById(R.id.bottomNav)
        tabs[R.id.nav_home] = findViewById(R.id.tabHome)
        tabs[R.id.nav_browse] = findViewById(R.id.tabBrowse)
        tabs[R.id.nav_library] = findViewById(R.id.tabLibrary)
        tabs[R.id.nav_bili] = findViewById(R.id.tabBili)
        tabs[R.id.nav_settings] = findViewById(R.id.tabSettings)

        applyNavOrder()
        // Thanh dưới chỉ chừa chỗ cho thanh điều hướng của Android (không cộng chiều cao bàn phím)
        androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(nav) { v, insets ->
            val b = insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.navigationBars())
            v.setPadding(0, 0, 0, b.bottom)
            insets
        }
        home = HomeTab(this, findViewById(R.id.tabHome))
        browse = BrowseTab(this, findViewById(R.id.tabBrowse))
        library = LibraryTab(this, findViewById(R.id.tabLibrary))
        biliTab = BiliTab(this, findViewById(R.id.tabBili))
        settings = SettingsTab(this, findViewById(R.id.tabSettings))
        applyBrand()

        nav.setOnItemSelectedListener { item ->
            showTab(item.itemId)
            true
        }
        nav.setOnItemReselectedListener { item ->
            if (item.itemId == R.id.nav_browse) browse.scrollTop()
        }
        // Mở app vào tab đã chọn ở Cài đặt → Giao diện
        if (savedInstanceState == null) {
            when (Store.startTab) {
                "bili" -> nav.selectedItemId = R.id.nav_bili
                "browse" -> nav.selectedItemId = R.id.nav_browse
                "library" -> nav.selectedItemId = R.id.nav_library
            }
        }

        findViewById<android.widget.ImageView>(R.id.btnAccount).let { b -> b.setOnClickListener { AccountMenu.onClick(this, b) } }
        findViewById<View>(R.id.btnSearch).setOnClickListener {
            if (searching) browse.closeSearch() else openBrowse(country = "ALL", focusSearch = true)
        }
        // Android 15 vẽ tràn viền: chừa chỗ cho thanh trạng thái, thanh điều hướng và bàn phím
        androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.mainRoot)) { v, insets ->
            val t = androidx.core.view.WindowInsetsCompat.Type.systemBars() or androidx.core.view.WindowInsetsCompat.Type.displayCutout()
            val bars = insets.getInsets(t)
            val ime = insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.ime())
            val imeOn = insets.isVisible(androidx.core.view.WindowInsetsCompat.Type.ime()) && ime.bottom > bars.bottom
            // Bàn phím mở: ẩn thanh dưới (nằm cố định dưới đáy, bị bàn phím che), nội dung kết thúc ngay trên bàn phím.
            // Bàn phím đóng: thanh dưới tự chừa chỗ cho thanh điều hướng của Android.
            nav.visibility = if (imeOn) View.GONE else View.VISIBLE
            v.setPadding(bars.left, bars.top, bars.right, if (imeOn) ime.bottom else 0)
            insets
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                when {
                    nav.selectedItemId == R.id.nav_browse && browse.handleBack() -> Unit
                    nav.selectedItemId == R.id.nav_bili && biliTab.handleBack() -> Unit
                    nav.selectedItemId != R.id.nav_home -> nav.selectedItemId = R.id.nav_home
                    else -> finish()
                }
            }
        })

        loadIndex(false)
    }

    /** Đang mở ô tìm trên thanh trên cùng. */
    var searching = false
        private set

    fun setSearchMode(on: Boolean) {
        searching = on
        findViewById<View>(R.id.titleBlock).visibility = if (on) View.GONE else View.VISIBLE
        findViewById<View>(R.id.btnAccount).visibility = if (on) View.GONE else View.VISIBLE
        findViewById<View>(R.id.searchBar).visibility = if (on) View.VISIBLE else View.GONE
        // tìm kiếm là tìm trên mọi quốc gia → ẩn nút quốc gia cho ô tìm rộng hơn
        findViewById<View>(R.id.btnCountry).visibility = if (on || nav.selectedItemId != R.id.nav_browse) View.GONE else View.VISIBLE
        findViewById<android.widget.ImageButton>(R.id.btnSearch).setImageResource(if (on) R.drawable.ic_close else R.drawable.ic_search)
    }

    private fun showTab(id: Int) {
        tabs.forEach { (k, v) -> v.visibility = if (k == id) View.VISIBLE else View.GONE }
        findViewById<View>(R.id.btnCountry).visibility = if (id == R.id.nav_browse) View.VISIBLE else View.GONE
        if (id != R.id.nav_browse && searching) browse.closeSearch()
        when (id) {
            R.id.nav_home -> home.refreshPersonal()
            R.id.nav_library -> library.refresh()
            R.id.nav_browse -> browse.onShown()
            R.id.nav_bili -> biliTab.onShown()
        }
    }

    fun loadIndex(force: Boolean) {
        subtitle.text = "Đang tải danh sách kênh…"
        lifecycleScope.launch {
            if (force) Catalog.clear(this@MainActivity)
            val idx = runCatching { Catalog.index(this@MainActivity, force) }.getOrNull()
            index = idx
            if (idx == null) {
                subtitle.text = "Không tải được dữ liệu — kiểm tra mạng"
                home.showOffline()
                return@launch
            }
            countText = "${Labels.countLabel(idx.total)} kênh · ${idx.countries.size} quốc gia"
            applyBrand()
            home.build(idx)
            browse.setIndex(idx)
        }
    }

    override fun onResume() {
        super.onResume()
        // vừa bật quyền "cài ứng dụng khác" xong → mở trình cài cho bản đã tải
        Updater.resumePendingInstall(this)
        // quay lại từ trình phát: cập nhật "Đã xem", dấu yêu thích
        home.refreshPersonal()
        library.refresh()
        browse.refreshMarks()
        // lấy dữ liệu mới từ thiết bị khác (tài khoản SóngTV)
        Sync.onChanged = {
            runOnUiThread {
                home.refreshPersonal()
                library.refresh()
                browse.refreshMarks()
            }
        }
        Sync.syncInBackground()
        // thương hiệu + quyền quản trị (cùng cấu hình với web)
        Site.onChanged = {
            runOnUiThread {
                applyBrand()
                settings.refresh()
            }
        }
        lifecycleScope.launch { Site.refresh() }
    }

    /** Mở tab theo tên (menu tài khoản). */
    fun openTab(name: String) {
        nav.selectedItemId = when (name) {
            "bili" -> R.id.nav_bili
            "browse" -> R.id.nav_browse
            "library" -> R.id.nav_library
            "settings" -> R.id.nav_settings
            else -> R.id.nav_home
        }
    }

    /** Logo và tên thương hiệu ở thanh trên (sửa ở Cài đặt → Thương hiệu & SEO trên web). */
    fun applyBrand() {
        AccountMenu.paint(findViewById(R.id.btnAccount))
        val info = Site.info
        val title = findViewById<TextView>(R.id.appTitle)
        title.text = android.text.SpannableString(info.name + info.accent).apply {
            setSpan(
                android.text.style.ForegroundColorSpan(androidx.core.content.ContextCompat.getColor(this@MainActivity, R.color.gold_500)),
                info.name.length, length, android.text.Spannable.SPAN_EXCLUSIVE_EXCLUSIVE,
            )
        }
        if (info.tagline.isNotBlank()) subtitle.text = info.tagline else if (countText.isNotBlank()) subtitle.text = countText
        val logo = findViewById<android.widget.ImageView>(R.id.brandLogo)
        val url = Site.logoUrl
        if (url.isBlank()) logo.setImageResource(R.drawable.brand_logo)
        else logo.load(url) {
            placeholder(R.drawable.brand_logo)
            error(R.drawable.brand_logo)
        }
    }

    fun openBrowse(country: String? = null, category: String? = null, focusSearch: Boolean = false) {
        nav.selectedItemId = R.id.nav_browse
        browse.open(country, category, focusSearch)
    }

    fun openBili() {
        nav.selectedItemId = R.id.nav_bili
    }

    fun openLibrary(tab: Int) {
        nav.selectedItemId = R.id.nav_library
        library.select(tab)
    }

    fun play(ch: Channel, list: List<Channel>, title: String) {
        if (Pine.isPine(ch)) {
            Pine.open(this, ch) { toast(it) }
            return
        }
        if (ch.streams.isEmpty()) {
            toast("Kênh này chưa có nguồn phát")
            return
        }
        if (Bili.isBili(ch)) {
            Bili.open(this, ch, list, title) { toast(it) }
            return
        }
        PlayQueue.set(list, ch, title)
        PlayerActivity.start(this)
    }

    /** Thanh dưới theo thứ tự người dùng chọn (Cài đặt → Sắp xếp). */
    fun applyNavOrder() {
        val sel = nav.selectedItemId
        nav.menu.clear()
        Layout.arrange("nav", NAV_ITEMS) { it.key }.forEachIndexed { i, n ->
            nav.menu.add(android.view.Menu.NONE, n.id, i, n.title).setIcon(n.icon)
        }
        if (nav.menu.findItem(sel) != null) nav.selectedItemId = sel
    }

    /** Cầu nối / tài khoản Bilibili đổi → tải lại các hàng Bilibili ở Trang chủ. */
    fun reloadBili() {
        home.loadBili()
        biliTab.load()
    }

    fun toggleFav(ch: Channel) {
        val on = Store.toggleFav(ch)
        toast(if (on) "Đã thêm vào yêu thích: ${ch.name}" else "Đã bỏ yêu thích: ${ch.name}")
        home.refreshPersonal()
        library.refresh()
        browse.refreshMarks()
    }

    fun makeChip(group: ViewGroup, text: String, checked: Boolean, onClick: () -> Unit): Chip {
        val chip = LayoutInflater.from(this).inflate(R.layout.item_chip, group, false) as Chip
        chip.id = View.generateViewId()
        chip.text = text
        chip.isCheckable = true
        chip.isChecked = checked
        chip.setOnClickListener { onClick() }
        group.addView(chip)
        return chip
    }

    fun askPlaylist(onDone: () -> Unit) {
        val input = EditText(this)
        input.hint = "https://…/playlist.m3u hoặc get.php?username=…"
        input.setSingleLine(true)
        val wrap = FrameLayout(this)
        wrap.setPadding(dp(22), dp(8), dp(22), 0)
        wrap.addView(input)
        MaterialAlertDialogBuilder(this)
            .setTitle("Nhập playlist M3U / Xtream")
            .setMessage("Dán link playlist .m3u hoặc link get.php của tài khoản Xtream Codes.")
            .setView(wrap)
            .setPositiveButton("Nhập") { _, _ ->
                val url = input.text.toString().trim()
                if (url.isEmpty()) return@setPositiveButton
                toast("Đang tải playlist…")
                lifecycleScope.launch {
                    val list = runCatching { M3u.download(url) }.getOrDefault(emptyList())
                    if (list.isEmpty()) {
                        toast("Không đọc được playlist này")
                    } else {
                        val added = Store.addCustom(list)
                        toast("Đã thêm $added kênh (${list.size} trong playlist)")
                        onDone()
                    }
                }
            }
            .setNegativeButton("Huỷ", null)
            .show()
    }

    fun visible(list: List<Channel>) = if (Store.showNsfw) list else list.filterNot { it.nsfw }

    private fun isTvDevice(): Boolean {
        val ui = getSystemService(UI_MODE_SERVICE) as android.app.UiModeManager
        val pm = packageManager
        return ui.currentModeType == android.content.res.Configuration.UI_MODE_TYPE_TELEVISION ||
            pm.hasSystemFeature(android.content.pm.PackageManager.FEATURE_LEANBACK) ||
            !pm.hasSystemFeature(android.content.pm.PackageManager.FEATURE_TOUCHSCREEN)
    }

    fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()

    fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()
}

private class NavDef(val key: String, val id: Int, val title: String, val icon: Int)

private val NAV_ITEMS = listOf(
    NavDef("home", R.id.nav_home, "Trang chủ", R.drawable.ic_home),
    NavDef("bili", R.id.nav_bili, "Bilibili", R.drawable.ic_bili),
    NavDef("browse", R.id.nav_browse, "Kênh", R.drawable.ic_apps),
    NavDef("library", R.id.nav_library, "Thư viện", R.drawable.ic_library),
    NavDef("settings", R.id.nav_settings, "Cài đặt", R.drawable.ic_settings),
)
