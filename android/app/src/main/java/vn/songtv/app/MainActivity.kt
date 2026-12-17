package vn.songtv.app

import android.content.Intent
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.widget.EditText
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.RecyclerView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URL

class MainActivity : AppCompatActivity() {

    private lateinit var adapter: ChannelAdapter
    private lateinit var grid: RecyclerView
    private lateinit var chips: LinearLayout
    private lateinit var progress: ProgressBar
    private lateinit var subtitle: TextView
    private lateinit var empty: TextView
    private lateinit var btnFav: ImageButton
    private lateinit var searchBox: EditText

    private var countries: List<Country> = emptyList()
    private var channels: List<Channel> = emptyList()
    private var custom: List<Channel> = emptyList()
    private var favorites: List<Channel> = emptyList()

    /** Toàn bộ kênh mọi quốc gia (tải lười khi bắt đầu tìm kiếm). */
    private var allChannels: List<Channel> = emptyList()
    private var allLoading = false
    private var searchResults: List<Channel> = emptyList()
    private var searching = false
    private var searchJob: Job? = null

    private var currentCode = "VN"
    private var query = ""
    private var favOnly = false

    private var countryLabels: Map<String, String> = emptyMap()

    private val prefs by lazy { getSharedPreferences("songtv", MODE_PRIVATE) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        grid = findViewById(R.id.grid)
        chips = findViewById(R.id.chips)
        progress = findViewById(R.id.progress)
        subtitle = findViewById(R.id.subtitle)
        empty = findViewById(R.id.empty)
        btnFav = findViewById(R.id.btnFav)
        searchBox = findViewById(R.id.search)

        custom = M3u.fromJson(prefs.getString("custom", "") ?: "")
        favorites = M3u.fromJson(prefs.getString("fav", "") ?: "")

        adapter = ChannelAdapter(
            onClick = { play(it) },
            onLongClick = { toggleFavorite(it) },
        )
        val span = (resources.configuration.screenWidthDp / 120).coerceIn(2, 6)
        grid.layoutManager = GridLayoutManager(this, span)
        grid.adapter = adapter

        searchBox.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) = Unit
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) = Unit
            override fun afterTextChanged(s: Editable?) {
                query = s?.toString()?.trim()?.lowercase() ?: ""
                onQueryChanged()
            }
        })

        btnFav.setOnClickListener {
            favOnly = !favOnly
            btnFav.setColorFilter(
                ContextCompat.getColor(this, if (favOnly) R.color.gold_500 else R.color.chalk_400),
            )
            highlightChips()
            render()
        }

        findViewById<ImageButton>(R.id.btnAdd).setOnClickListener { askPlaylist() }

        loadIndex()
    }

    private fun loadIndex() {
        progress.visibility = View.VISIBLE
        lifecycleScope.launch {
            val loaded = runCatching { Catalog.index(this@MainActivity) }.getOrDefault(emptyList())
            countries = loaded
            countryLabels = loaded.associate { it.code to "${it.flag} ${it.name}" }
            adapter.countryLabels = countryLabels
            progress.visibility = View.GONE
            if (loaded.isEmpty()) {
                subtitle.text = "Không kết nối được — kiểm tra mạng rồi mở lại"
                empty.visibility = View.VISIBLE
                empty.text = "Không tải được danh sách kênh. Kiểm tra kết nối mạng."
                return@launch
            }
            val total = loaded.sumOf { it.count }
            subtitle.text = "$total kênh · ${loaded.size} quốc gia"
            buildChips()
            loadCountry(currentCode)
            // Tải sẵn toàn bộ kênh để ô tìm kiếm quét được mọi quốc gia ngay lập tức.
            lifecycleScope.launch { ensureAll() }
        }
    }

    /** Trả về danh sách toàn bộ kênh của mọi quốc gia (tải 1 lần, có cache). */
    private suspend fun ensureAll(): List<Channel> {
        if (allChannels.isNotEmpty()) return allChannels
        if (allLoading) {
            // đợi vòng tải đang chạy
            while (allLoading) kotlinx.coroutines.delay(120)
            return allChannels
        }
        allLoading = true
        val loaded = runCatching { Catalog.all(this@MainActivity) }.getOrDefault(emptyList())
        allChannels = loaded
        allLoading = false
        return loaded
    }

    private fun onQueryChanged() {
        searchJob?.cancel()
        if (query.length < 2) {
            searching = false
            searchResults = emptyList()
            highlightChips()
            render()
            return
        }
        searching = true
        highlightChips()
        render()
        searchJob = lifecycleScope.launch {
            val pool = ensureAll()
            val q = query
            if (q.length < 2) return@launch
            val res = pool.asSequence()
                .filter { !it.nsfw && it.name.lowercase().contains(q) }
                .sortedWith(
                    compareBy(
                        { if (it.name.lowercase().startsWith(q)) 0 else 1 },
                        { it.name.lowercase().length },
                        { it.name.lowercase() },
                    ),
                )
                .take(300)
                .toList()
            if (q != query) return@launch
            searchResults = res
            searching = false
            render()
        }
    }

    private fun buildChips() {
        chips.removeAllViews()
        val order = listOf("VN", "US", "UK", "FR", "DE", "TH", "KR", "JP", "CN", "IN", "RU", "BR")
        val sorted = (order.mapNotNull { c -> countries.find { it.code == c } } +
            countries.filter { it.code !in order }).distinctBy { it.code }.take(18)

        if (custom.isNotEmpty()) addChip("CUS", "★ Của tôi (${custom.size})")

        sorted.forEach { c ->
            addChip(c.code, "${c.flag} ${c.name}")
        }
        highlightChips()
    }

    private fun addChip(code: String, label: String) {
        val tv = TextView(this)
        tv.text = label
        tv.textSize = 12.5f
        tv.setPadding(dp(14), dp(7), dp(14), dp(7))
        tv.gravity = Gravity.CENTER
        val lp = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT)
        lp.marginEnd = dp(8)
        tv.layoutParams = lp
        tv.isClickable = true
        tv.setBackgroundResource(R.drawable.bg_chip)
        tv.setTextColor(ContextCompat.getColor(this, R.color.chalk_300))
        tv.tag = code
        tv.setOnClickListener {
            favOnly = false
            btnFav.setColorFilter(ContextCompat.getColor(this, R.color.chalk_400))
            currentCode = code
            if (query.isNotEmpty()) {
                // Xoá ô tìm kiếm để quay về danh sách theo quốc gia
                searchBox.setText("")
                return@setOnClickListener
            }
            highlightChips()
            loadCountry(code)
        }
        chips.addView(tv)
    }

    private fun highlightChips() {
        for (i in 0 until chips.childCount) {
            val v = chips.getChildAt(i) as TextView
            val on = !favOnly && query.length < 2 && v.tag == currentCode
            v.setBackgroundResource(if (on) R.drawable.bg_chip_on else R.drawable.bg_chip)
            v.setTextColor(ContextCompat.getColor(this, if (on) R.color.ink_950 else R.color.chalk_300))
        }
    }

    private fun loadCountry(code: String) {
        if (code == "CUS") {
            channels = custom
            render()
            return
        }
        progress.visibility = View.VISIBLE
        lifecycleScope.launch {
            val loaded = runCatching { Catalog.country(this@MainActivity, code) }.getOrDefault(emptyList())
            channels = loaded
            progress.visibility = View.GONE
            render()
        }
    }

    private fun render() {
        val globalSearch = query.length >= 2 && !favOnly
        val base = when {
            favOnly -> favorites
            globalSearch -> searchResults
            currentCode == "CUS" -> custom
            else -> channels
        }
        val shown = base.filter { ch ->
            (!ch.nsfw) && (!globalSearch || ch.name.lowercase().contains(query))
        }
        adapter.showCountry = globalSearch
        adapter.submit(shown)

        if (globalSearch) {
            val n = countries.size.coerceAtLeast(182)
            subtitle.text = if (searching) "Đang tìm ở $n quốc gia…" else "Tìm thấy ${shown.size} kênh · toàn bộ $n quốc gia"
        } else if (countries.isNotEmpty()) {
            subtitle.text = "${countries.sumOf { it.count }} kênh · ${countries.size} quốc gia"
        }

        empty.visibility = if (shown.isEmpty()) View.VISIBLE else View.GONE
        empty.text = when {
            favOnly -> "Chưa lưu kênh nào. Nhấn giữ một kênh để lưu vào yêu thích."
            globalSearch && searching -> "Đang tìm trong ${countries.size.coerceAtLeast(182)} quốc gia…"
            globalSearch -> "Không có kênh nào tên như vậy ở tất cả ${countries.size.coerceAtLeast(182)} quốc gia."
            else -> "Chưa có kênh trong mục này."
        }
        progress.visibility = if (globalSearch && searching) View.VISIBLE else View.GONE
    }

    private fun toggleFavorite(ch: Channel) {
        val exists = favorites.any { it.id == ch.id }
        favorites = if (exists) favorites.filterNot { it.id == ch.id } else listOf(ch) + favorites
        prefs.edit().putString("fav", M3u.toJson(favorites)).apply()
        Toast.makeText(
            this,
            if (exists) "Đã bỏ lưu: ${ch.name}" else "Đã lưu: ${ch.name}",
            Toast.LENGTH_SHORT,
        ).show()
        if (favOnly) render()
    }

    private fun play(ch: Channel) {
        val urls = ch.ordered().map { it.url }.take(8)
        if (urls.isEmpty()) {
            Toast.makeText(this, "Kênh này chưa có nguồn phát", Toast.LENGTH_SHORT).show()
            return
        }
        startActivity(
            Intent(this, PlayerActivity::class.java)
                .putExtra("name", ch.name)
                .putExtra("sub", ch.groups.firstOrNull()?.let { Labels.vi(it) } ?: ch.country)
                .putStringArrayListExtra("urls", ArrayList(urls)),
        )
    }

    private fun askPlaylist() {
        val input = EditText(this)
        input.hint = "https://.../playlist.m3u"
        input.setSingleLine(true)
        input.setTextColor(ContextCompat.getColor(this, R.color.chalk_100))
        val wrap = LinearLayout(this)
        wrap.setPadding(dp(20), dp(8), dp(20), 0)
        wrap.addView(input, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))

        AlertDialog.Builder(this)
            .setTitle("Nhập playlist M3U / Xtream")
            .setMessage("Dán link playlist .m3u hoặc link get.php của tài khoản Xtream Codes.")
            .setView(wrap)
            .setPositiveButton("Nhập") { _, _ -> importPlaylist(input.text.toString().trim()) }
            .setNegativeButton("Huỷ", null)
            .show()
    }

    private fun importPlaylist(url: String) {
        if (url.isEmpty()) return
        progress.visibility = View.VISIBLE
        lifecycleScope.launch {
            val parsed = withContext(Dispatchers.IO) {
                runCatching {
                    val conn = URL(url).openConnection() as HttpURLConnection
                    conn.connectTimeout = 10000
                    conn.readTimeout = 25000
                    conn.setRequestProperty("User-Agent", "SongTV/1.0")
                    val text = conn.inputStream.bufferedReader().use { it.readText() }
                    M3u.parse(text)
                }.getOrDefault(emptyList())
            }
            progress.visibility = View.GONE
            if (parsed.isEmpty()) {
                Toast.makeText(this@MainActivity, "Không đọc được playlist này", Toast.LENGTH_LONG).show()
                return@launch
            }
            val ids = custom.map { it.id }.toSet()
            custom = (parsed.filterNot { it.id in ids } + custom).take(5000)
            prefs.edit().putString("custom", M3u.toJson(custom)).apply()
            Toast.makeText(this@MainActivity, "Đã thêm ${parsed.size} kênh", Toast.LENGTH_SHORT).show()
            buildChips()
            currentCode = "CUS"
            highlightChips()
            channels = custom
            render()
        }
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()
}
