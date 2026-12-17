package vn.songtv.app

import android.content.Context
import android.text.Editable
import android.text.TextWatcher
import android.view.KeyEvent
import android.view.LayoutInflater
import android.view.View
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.ProgressBar
import android.widget.TextView
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.bottomsheet.BottomSheetBehavior
import com.google.android.material.bottomsheet.BottomSheetDialog
import com.google.android.material.chip.ChipGroup
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Tab Kênh: lọc theo quốc gia + thể loại, tìm kiếm không dấu. */
class BrowseTab(private val act: MainActivity, root: View) {

    companion object {
        const val ALL = "ALL"
        const val MINE = "CUS"
    }

    // Ô tìm và nút quốc gia nằm trên thanh trên cùng (MainActivity)
    private val search: EditText = act.findViewById(R.id.browseSearch)
    private val btnClear: View = act.findViewById(R.id.btnClearSearch)
    private val btnCountry: TextView = act.findViewById(R.id.btnCountry)
    private val btnReset: TextView = root.findViewById(R.id.btnResetFilter)
    private val chips: ChipGroup = root.findViewById(R.id.categoryChips)
    private val count: TextView = root.findViewById(R.id.browseCount)
    private val grid: RecyclerView = root.findViewById(R.id.browseGrid)
    private val progress: ProgressBar = root.findViewById(R.id.browseProgress)
    private val empty: TextView = root.findViewById(R.id.browseEmpty)

    private val adapter = ChannelAdapter(
        onClick = { ch, list -> act.play(ch, list, titleNow()) },
        onLongClick = { act.toggleFav(it) },
    )

    private var index: CatalogIndex? = null
    private var country = Store.lastCountry
    private var category = ""
    private var query = ""
    private var pool: List<Channel> = emptyList()
    private var loadJob: Job? = null
    private var typeJob: Job? = null
    private var loading = false

    init {
        // cỡ thẻ theo Cài đặt → Giao diện: nhỏ / vừa / lớn
        val cell = intArrayOf(96, 118, 150).getOrElse(Store.cardSize) { 118 }
        val span = (act.resources.configuration.screenWidthDp / cell).coerceIn(2, 8)
        grid.layoutManager = GridLayoutManager(act, span)
        grid.adapter = adapter
        grid.setHasFixedSize(true)

        search.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) = Unit
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) = Unit
            override fun afterTextChanged(s: Editable?) {
                val q = s?.toString()?.trim() ?: ""
                btnClear.visibility = if (q.isEmpty()) View.GONE else View.VISIBLE
                typeJob?.cancel()
                typeJob = act.lifecycleScope.launch {
                    delay(220)
                    query = q
                    render()
                }
            }
        })
        search.setOnEditorActionListener { _, actionId, event ->
            if (actionId == EditorInfo.IME_ACTION_SEARCH || event?.keyCode == KeyEvent.KEYCODE_ENTER) {
                hideKeyboard()
                true
            } else false
        }
        btnClear.setOnClickListener { search.setText("") }
        btnCountry.setOnClickListener { pickCountry() }
        btnReset.setOnClickListener {
            category = ""
            search.setText("")
            query = ""
            rebuildChips()
            render()
        }
        count.setOnClickListener {
            // "Tìm ở mọi quốc gia"
            if (query.isNotEmpty() && country != ALL) setCountry(ALL)
        }
        updateCountryButton()
    }

    /** Đóng ô tìm trên thanh trên cùng, bỏ từ khoá. */
    fun closeSearch() {
        hideKeyboard()
        search.setText("")
        query = ""
        act.setSearchMode(false)
        render()
    }

    fun setIndex(idx: CatalogIndex) {
        index = idx
        if (country != ALL && country != MINE && idx.countries.none { it.code == country }) country = "VN"
        updateCountryButton()
        loadPool()
    }

    fun onShown() {
        if (pool.isEmpty() && index != null && !loading) loadPool()
    }

    fun open(countryArg: String?, categoryArg: String?, focusSearch: Boolean) {
        if (categoryArg != null) category = categoryArg
        when {
            countryArg == "" -> {
                rebuildChips()
                render()
                pickCountry()
            }
            countryArg != null && countryArg != country -> setCountry(countryArg)
            else -> {
                rebuildChips()
                render()
            }
        }
        if (focusSearch) {
            act.setSearchMode(true)
            search.requestFocus()
            val imm = act.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
            imm.showSoftInput(search, InputMethodManager.SHOW_IMPLICIT)
        }
    }

    /** Nút Back: bỏ tìm kiếm / bỏ lọc trước khi rời tab. */
    fun handleBack(): Boolean {
        if (query.isNotEmpty() || search.text.isNotEmpty() || act.searching) {
            closeSearch()
            return true
        }
        if (category.isNotEmpty()) {
            category = ""
            rebuildChips()
            render()
            return true
        }
        return false
    }

    fun scrollTop() = grid.scrollToPosition(0)

    fun refreshMarks() = adapter.refreshFavMarks()

    private fun setCountry(code: String) {
        country = code
        if (code != ALL && code != MINE) Store.lastCountry = code
        updateCountryButton()
        loadPool()
    }

    private fun countryName(code: String): String = when (code) {
        ALL -> "Tất cả quốc gia"
        MINE -> "Danh sách của tôi"
        else -> Labels.country(code, index?.countries?.find { it.code == code }?.name ?: code)
    }

    private fun updateCountryButton() {
        btnCountry.text = countryName(country)
    }

    private fun titleNow(): String = buildString {
        append(countryName(country))
        if (category.isNotEmpty()) append(" · ").append(Labels.category(category))
        if (query.isNotEmpty()) append(" · “").append(query).append("”")
    }

    private fun loadPool() {
        loadJob?.cancel()
        loading = true
        progress.visibility = View.VISIBLE
        empty.visibility = View.GONE
        adapter.submitList(emptyList())
        count.text = if (country == ALL) "Đang tải kênh của mọi quốc gia…" else "Đang tải…"
        loadJob = act.lifecycleScope.launch {
            pool = when (country) {
                MINE -> Store.custom
                ALL -> runCatching {
                    Catalog.all(act) { done, total ->
                        act.runOnUiThread { count.text = "Đang tải kênh của mọi quốc gia… $done/$total" }
                    }
                }.getOrDefault(emptyList())
                else -> runCatching { Catalog.country(act, country) }.getOrDefault(emptyList())
            }
            loading = false
            progress.visibility = View.GONE
            rebuildChips()
            render()
            grid.scrollToPosition(0)
        }
    }

    private fun rebuildChips() {
        chips.removeAllViews()
        val base = act.visible(pool)
        val counts = HashMap<String, Int>()
        base.forEach { ch -> ch.groups.distinct().forEach { g -> counts[g] = (counts[g] ?: 0) + 1 } }
        if (category.isNotEmpty() && counts[category] == null) {
            // thể loại đang chọn không có ở nơi này → vẫn hiện để người dùng thấy và bỏ được
            counts[category] = 0
        }
        act.makeChip(chips, "Tất cả · ${base.size}", category.isEmpty()) { pickCategory("") }.tag = ""
        counts.entries
            .sortedWith(compareByDescending<Map.Entry<String, Int>> { it.key == category }.thenByDescending { it.value })
            .forEach { (id, n) ->
                val label = if (country == MINE) id else Labels.category(id)
                act.makeChip(chips, "$label · $n", id == category) { pickCategory(id) }.tag = id
            }
    }

    private fun pickCategory(id: String) {
        category = id
        for (i in 0 until chips.childCount) {
            val c = chips.getChildAt(i) as com.google.android.material.chip.Chip
            c.isChecked = c.tag == id
        }
        render()
        grid.scrollToPosition(0)
    }

    private fun render() {
        if (loading) return
        val q = Labels.fold(query)
        var list = act.visible(pool).asSequence()
        if (category.isNotEmpty()) list = list.filter { category in it.groups }
        if (q.isNotEmpty()) {
            list = list.filter { Labels.fold(it.name).contains(q) || it.id.lowercase().contains(q) }
                .sortedWith(compareBy({ if (Labels.fold(it.name).startsWith(q)) 0 else 1 }, { it.name.length }))
        }
        val shown = list.toList()
        adapter.showCountry = country == ALL
        adapter.submitList(shown)

        btnReset.visibility = if (category.isNotEmpty() || query.isNotEmpty()) View.VISIBLE else View.GONE
        count.text = buildString {
            append("${Labels.countLabel(shown.size)} kênh · ").append(countryName(country))
            if (category.isNotEmpty()) append(" · ").append(Labels.category(category))
            if (query.isNotEmpty() && country != ALL) append("   ·   Tìm ở mọi quốc gia ›")
        }
        empty.visibility = if (shown.isEmpty()) View.VISIBLE else View.GONE
        empty.text = when {
            pool.isEmpty() && country == MINE -> "Chưa có playlist riêng.\nVào Thư viện → Của tôi → Nhập playlist."
            pool.isEmpty() -> "Không tải được danh sách kênh. Kiểm tra mạng rồi thử lại."
            query.isNotEmpty() && country != ALL -> "Không có kênh nào khớp ở ${countryName(country)}.\nBấm “Tìm ở mọi quốc gia” phía trên."
            else -> "Không có kênh nào khớp bộ lọc."
        }
    }

    private fun pickCountry() {
        val idx = index ?: return
        val dialog = BottomSheetDialog(act)
        val view = LayoutInflater.from(act).inflate(R.layout.sheet_country, null)
        dialog.setContentView(view)
        val rows = buildList {
            add(CountryRow(ALL, "", "Tất cả quốc gia", idx.total))
            if (Store.custom.isNotEmpty()) add(CountryRow(MINE, "", "Danh sách của tôi", Store.custom.size))
            idx.countries.sortedWith(compareByDescending<Country> { it.code == "VN" }.thenByDescending { it.count })
                .forEach { add(CountryRow(it.code, it.code, Labels.country(it.code, it.name), it.count)) }
        }
        val ad = CountryAdapter(country) { r ->
            dialog.dismiss()
            if (r.code != country) setCountry(r.code)
        }
        ad.items = rows
        val list = view.findViewById<RecyclerView>(R.id.countryList)
        list.layoutManager = LinearLayoutManager(act)
        list.adapter = ad
        val box = view.findViewById<EditText>(R.id.countrySearch)
        box.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) = Unit
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) = Unit
            override fun afterTextChanged(s: Editable?) {
                val q = Labels.fold(s?.toString()?.trim() ?: "")
                ad.items = if (q.isEmpty()) rows else rows.filter {
                    Labels.fold(it.name).contains(q) || it.code.lowercase() == q ||
                        Labels.fold(idx.countries.find { c -> c.code == it.code }?.name ?: "").contains(q)
                }
            }
        })
        dialog.behavior.state = BottomSheetBehavior.STATE_EXPANDED
        dialog.show()
        list.post { list.findViewHolderForAdapterPosition(rows.indexOfFirst { it.code == country }.coerceAtLeast(0))?.itemView?.requestFocus() }
    }

    private fun hideKeyboard() {
        val imm = act.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
        imm.hideSoftInputFromWindow(search.windowToken, 0)
        search.clearFocus()
    }
}
