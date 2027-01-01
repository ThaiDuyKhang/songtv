package vn.songtv.app.tv

import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import vn.songtv.app.CatalogIndex
import vn.songtv.app.Catalog
import vn.songtv.app.Channel
import vn.songtv.app.Labels
import vn.songtv.app.Layout
import vn.songtv.app.Bili
import vn.songtv.app.Pine
import vn.songtv.app.Epg
import vn.songtv.app.PlayQueue
import vn.songtv.app.PlayerActivity
import vn.songtv.app.R
import vn.songtv.app.Store

/** Dữ liệu dùng chung cho các màn hình TV. [version] tăng mỗi khi dữ liệu đổi → các màn hình tính lại. */
class TvData {
    var index by mutableStateOf<CatalogIndex?>(null)
    var all by mutableStateOf<List<Channel>>(emptyList())
    var vn by mutableStateOf<List<Channel>>(emptyList())
    var featured by mutableStateOf<List<Channel>>(emptyList())
    /** Hàng video Bilibili (đã có tiêu đề), hàng "kênh theo dõi" đứng đầu nếu đã đăng nhập. */
    var bili by mutableStateOf<List<Pair<String, List<Channel>>>>(emptyList())
    /** Phim ngắn PineDrama: đang xem dở + thịnh hành */
    var pine by mutableStateOf<List<Channel>>(emptyList())
    /** Kênh VN đang có lịch phát sóng (EPG) */
    var epgNow by mutableStateOf<List<Channel>>(emptyList())
    var biliUser by mutableStateOf<Bili.User?>(null)
    var biliError by mutableStateOf<String?>(null)
    var biliChannels by mutableStateOf<List<Bili.Ch>>(emptyList())
    var loading by mutableStateOf(true)
    var error by mutableStateOf<String?>(null)
    var version by mutableIntStateOf(0)

    fun bump() {
        version++
    }

    fun visible(list: List<Channel>) = if (Store.showNsfw) list else list.filterNot { it.nsfw }

    /** Các hàng của Trang chủ: Việt Nam luôn đầu tiên. */
    fun homeRows(): List<Pair<String, List<Channel>>> {
        val rows = ArrayList<Pair<String, List<Channel>>>()
        fun add(title: String, list: List<Channel>) {
            val v = visible(list)
            if (v.isNotEmpty()) rows.add(title to v.take(40))
        }
        val byCat = { id: String -> all.filter { id in it.groups }.sortedWith(compareByDescending<Channel> { it.country == "VN" }.thenByDescending { it.streams.size }) }
        // Thứ tự các khối do người dùng chọn (Cài đặt → Sắp xếp Trang chủ)
        for (sec in Layout.arrange("tvhome", Layout.TV_HOME) { it.id }) when (sec.id) {
            "vn" -> add("Kênh Việt Nam", vn.sortedByDescending { it.streams.size })
            "bili" -> bili.forEach { (t, l) -> add(t, l) }
            "pinedrama" -> if (Pine.enabled) add("Phim ngắn mới · PineDrama", pine)
            "lichphatsong" -> if (Epg.enabled) add("Đang chiếu · Lịch phát sóng", epgNow)
            "recent" -> add("Xem tiếp", Store.recent)
            "fav" -> add("Yêu thích", Store.favorites)
            "featured" -> add("Nổi bật", featured.sortedByDescending { it.country == "VN" })
            "categories" -> for (id in listOf("news", "sports", "movies", "kids", "music", "entertainment", "documentary", "animation")) {
                add(Labels.category(id), byCat(id))
            }
        }
        return rows
    }
}

private object Keys {
    const val SEARCH = "search"
    const val HOME = "home"
    const val VN = "vn"
    const val NEWS = "news"
    const val BILI = "bili"
    const val SPORTS = "sports"
    const val MOVIES = "movies"
    const val KIDS = "kids"
    const val MUSIC = "music"
    const val COUNTRIES = "countries"
    const val LIBRARY = "library"
    const val SETTINGS = "settings"
}

internal val NAV = listOf(
    NavItem(Keys.SEARCH, "Tìm kiếm", R.drawable.ic_search),
    NavItem(Keys.HOME, "Trang chủ", R.drawable.ic_home),
    NavItem(Keys.VN, "Việt Nam", R.drawable.ic_star),
    NavItem(Keys.BILI, "Bilibili", R.drawable.ic_bili),
    NavItem(Keys.NEWS, "Tin tức", R.drawable.ic_news),
    NavItem(Keys.SPORTS, "Thể thao", R.drawable.ic_sports),
    NavItem(Keys.MOVIES, "Phim", R.drawable.ic_movie),
    NavItem(Keys.KIDS, "Thiếu nhi", R.drawable.ic_kids),
    NavItem(Keys.MUSIC, "Âm nhạc", R.drawable.ic_music),
    NavItem(Keys.COUNTRIES, "Quốc gia", R.drawable.ic_globe),
    NavItem(Keys.LIBRARY, "Của tôi", R.drawable.ic_heart_outline),
    NavItem(Keys.SETTINGS, "Cài đặt", R.drawable.ic_settings),
)

/** Giao diện TV (Android TV / TV box): điều khiển hoàn toàn bằng remote. */
class TvActivity : ComponentActivity() {
    private val data = TvData()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Store.init(this)
        Tv.applyPrefs()
        load(false)
        loadBili()
        setContent { SongTvTheme { TvApp(data, ::load, ::loadBili) } }
    }

    override fun onResume() {
        super.onResume()
        // lấy dữ liệu mới từ thiết bị khác (tài khoản SóngTV)
        vn.songtv.app.Sync.onChanged = {
            runOnUiThread {
                data.bump()
                loadBili()
            }
        }
        vn.songtv.app.Sync.syncInBackground()
        // thương hiệu + quyền quản trị (Site.info là state Compose nên giao diện tự vẽ lại)
        lifecycleScope.launch { vn.songtv.app.Site.refresh() }
        data.bump() // quay về từ trình phát: cập nhật "Xem tiếp", yêu thích
        loadPine()
    }

    /** Hàng phim ngắn: phim đang xem dở trước, rồi thịnh hành. */
    fun loadPine() {
        if (!Pine.enabled) return
        lifecycleScope.launch {
            val cont = Pine.continueList()
            val hot = Pine.home().map { Pine.card(it) }
            data.pine = (cont + hot.filter { h -> cont.none { it.id == h.id } }).take(40)
            data.bump()
        }
    }

    /** Hàng "Đang chiếu": kênh VN đang có lịch phát sóng. */
    fun loadEpgTv() {
        if (!Epg.enabled) {
            data.epgNow = emptyList(); data.bump(); return
        }
        lifecycleScope.launch {
            val nm = runCatching { Epg.now(data.vn) }.getOrDefault(emptyMap())
            data.epgNow = data.vn.filter { nm[it.id]?.let { n -> n.now != null || n.next != null } == true }.take(40)
            data.bump()
        }
    }

    /** Các hàng Bilibili: kênh theo dõi (khi đã đăng nhập) + trang chủ bilibili.tv. */
    fun loadBili() {
        loadPine()
        loadEpgTv()
        if (!Bili.enabled) {
            data.bili = emptyList()
            data.biliUser = null
            data.bump()
            return
        }
        lifecycleScope.launch {
            val meR = runCatching { Bili.me() }
            val user = meR.getOrNull()
            data.biliUser = user
            val local = vn.songtv.app.Follows.list()
            val remote = if (user != null) runCatching { Bili.following() }.getOrDefault(emptyList()) else emptyList()
            data.biliChannels = local + remote.filter { r -> local.none { it.id == r.id } }
            val feed = if (user != null || local.isNotEmpty()) runCatching { Bili.feed() }.getOrDefault(emptyList()) else emptyList()
            val homeR = runCatching { Bili.home() }
            val all = listOf(
                Bili.Row("continue", "Xem tiếp", vn.songtv.app.Resume.continueList()),
                Bili.Row("feed", "Mới từ kênh theo dõi", feed.take(40)),
            ) + homeR.getOrDefault(emptyList())
            data.biliError = (meR.exceptionOrNull() ?: homeR.exceptionOrNull())?.message
                ?: if (all.all { it.items.isEmpty() }) "Cầu nối không trả về video nào" else null
            // Thứ tự / ẩn hàng theo Cài đặt → Sắp xếp
            data.bili = Layout.arrange("bili", all.filter { it.items.isNotEmpty() }) { it.key }
                .map { "Bilibili · ${it.title}" to it.items }
            data.bump()
        }
    }

    private fun load(force: Boolean) {
        data.loading = true
        data.error = null
        lifecycleScope.launch {
            if (force) Catalog.clear(this@TvActivity)
            val idx = runCatching { Catalog.index(this@TvActivity, force) }.getOrNull()
            if (idx == null) {
                data.loading = false
                data.error = "Không tải được danh sách kênh. Kiểm tra mạng, hoặc đổi địa chỉ dữ liệu trong Cài đặt."
                data.bump()
                return@launch
            }
            data.index = idx
            data.vn = runCatching { Catalog.country(this@TvActivity, "VN") }.getOrDefault(emptyList())
            data.featured = runCatching { Catalog.featured(this@TvActivity) }.getOrDefault(emptyList())
            data.bump()
            loadEpgTv()
            data.all = runCatching { Catalog.all(this@TvActivity) }.getOrDefault(emptyList())
            data.loading = false
            data.bump()
        }
    }
}

@Composable
fun TvApp(data: TvData, reload: (Boolean) -> Unit, reloadBili: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var screen by remember {
        mutableStateOf(
            when (Store.tvStart) {
                "bili" -> Keys.BILI
                "vn" -> Keys.VN
                else -> Keys.HOME
            },
        )
    }
    var country by remember { mutableStateOf<String?>(null) }
    var biliCh by remember { mutableStateOf<Bili.Ch?>(null) }
    val requesters = remember { NAV.associate { it.key to FocusRequester() } }
    val contentFocus = remember { FocusRequester() }

    val actions = remember {
        TvActions(
            play = { ch, list, title ->
                if (Pine.isPine(ch)) {
                    Pine.open(context as ComponentActivity, ch) { Toast.makeText(context, it, Toast.LENGTH_SHORT).show() }
                } else if (Bili.isBili(ch)) {
                    Bili.open(context as ComponentActivity, ch, list, title) {
                        Toast.makeText(context, it, Toast.LENGTH_SHORT).show()
                    }
                } else {
                    PlayQueue.set(list, ch, title)
                    PlayerActivity.start(context)
                }
            },
            toggleFav = { ch ->
                val on = Store.toggleFav(ch)
                Toast.makeText(context, if (on) "Đã thêm vào yêu thích: ${ch.name}" else "Đã bỏ yêu thích: ${ch.name}", Toast.LENGTH_SHORT).show()
                data.bump()
            },
            openCountry = { code ->
                country = code
                screen = "country"
            },
            reload = { reload(true) },
            reloadBili = reloadBili,
            openBiliChannel = { c ->
                biliCh = c
                screen = "bilich"
            },
        )
    }

    // Back: từ màn hình con về Trang chủ; ở Trang chủ thì thoát app như thường
    BackHandler(enabled = screen != Keys.HOME) {
        screen = when (screen) {
            "country" -> Keys.COUNTRIES
            "bilich" -> Keys.BILI
            else -> Keys.HOME
        }
        scope.launch { requesters[screen]?.requestWithRetry() }
    }

    // Đổi màn hình → đưa remote vào phần tử đầu tiên của nội dung
    LaunchedEffect(screen, country) {
        delay(80)
        contentFocus.requestWithRetry()
    }

    Box(
        Modifier
            .fillMaxSize()
            .background(Tv.Background),
    ) {
        key(screen, country, biliCh?.id) {
            when (screen) {
                Keys.HOME -> HomeScreen(data, actions, contentFocus)
                Keys.SEARCH -> SearchScreen(data, actions, contentFocus)
                Keys.VN -> GridScreen("Kênh Việt Nam", data, actions, contentFocus, country = "VN", source = data.vn.ifEmpty { data.all })
                Keys.BILI -> BiliScreen(data, actions, contentFocus)
                Keys.NEWS -> GridScreen("Tin tức", data, actions, contentFocus, category = "news")
                Keys.SPORTS -> GridScreen("Thể thao", data, actions, contentFocus, category = "sports")
                Keys.MOVIES -> GridScreen("Phim", data, actions, contentFocus, category = "movies")
                Keys.KIDS -> GridScreen("Thiếu nhi", data, actions, contentFocus, category = "kids")
                Keys.MUSIC -> GridScreen("Âm nhạc", data, actions, contentFocus, category = "music")
                Keys.COUNTRIES -> CountriesScreen(data, actions, contentFocus)
                "bilich" -> biliCh?.let { BiliChannelScreen(it, actions, contentFocus) }
                "country" -> GridScreen(Labels.country(country ?: ""), data, actions, contentFocus, country = country)
                Keys.LIBRARY -> LibraryScreen(data, actions, contentFocus)
                Keys.SETTINGS -> SettingsScreen(data, actions, contentFocus)
            }
        }
        SideRail(
            items = remember(data.version) { Layout.arrange("tvnav", NAV) { it.key } },
            selected = when (screen) {
                "country" -> Keys.COUNTRIES
                "bilich" -> Keys.BILI
                else -> screen
            },
            requesters = requesters,
            onSelect = { screen = it.key },
            contentFocus = contentFocus,
        )
    }
}
