package vn.songtv.app

import android.view.View
import android.widget.TextView
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.chip.Chip
import com.google.android.material.chip.ChipGroup
import com.google.android.material.dialog.MaterialAlertDialogBuilder

/** Thư viện: Yêu thích · Đã xem · Của tôi (playlist M3U / Xtream). */
class LibraryTab(private val act: MainActivity, root: View) {

    companion object {
        const val FAV = 0
        const val RECENT = 1
        const val MINE = 2
    }

    private val tabs: ChipGroup = root.findViewById(R.id.libraryTabs)
    private val info: TextView = root.findViewById(R.id.libraryInfo)
    private val action: TextView = root.findViewById(R.id.libraryAction)
    private val grid: RecyclerView = root.findViewById(R.id.libraryGrid)
    private val empty: TextView = root.findViewById(R.id.libraryEmpty)
    private var current = FAV
    private val chips = mutableListOf<Chip>()

    private val adapter = ChannelAdapter(
        onClick = { ch, list -> act.play(ch, list, listOf("Yêu thích", "Đã xem", "Của tôi")[current]) },
        onLongClick = { act.toggleFav(it) },
    )

    init {
        // cỡ thẻ theo Cài đặt → Giao diện: nhỏ / vừa / lớn
        val cell = intArrayOf(96, 118, 150).getOrElse(Store.cardSize) { 118 }
        val span = (act.resources.configuration.screenWidthDp / cell).coerceIn(2, 8)
        grid.layoutManager = GridLayoutManager(act, span)
        grid.adapter = adapter
        listOf("Yêu thích", "Đã xem", "Của tôi").forEachIndexed { i, t ->
            chips.add(act.makeChip(tabs, t, i == current) { select(i) })
        }
        action.setOnClickListener { onAction() }
        refresh()
    }

    fun select(tab: Int) {
        current = tab
        chips.forEachIndexed { i, c -> c.isChecked = i == tab }
        refresh()
    }

    fun refresh() {
        val list = when (current) {
            FAV -> act.visible(Store.favorites)
            // + video Bilibili đang xem dở trên máy khác / web (đồng bộ "resume")
            RECENT -> act.visible(Store.recent).let { r -> r + Resume.continueList().filter { c -> r.none { it.id == c.id } } }
            else -> Store.custom
        }
        chips.getOrNull(0)?.text = "Yêu thích · ${Store.favorites.size}"
        chips.getOrNull(1)?.text = "Đã xem · ${Store.recent.size + Resume.continueList().count { c -> Store.recent.none { it.id == c.id } }}"
        chips.getOrNull(2)?.text = "Của tôi · ${Store.custom.size}"
        adapter.showCountry = current != MINE
        adapter.submitList(list)
        info.text = when (current) {
            FAV -> "Nhấn giữ một kênh bất kỳ để thêm / bỏ yêu thích"
            RECENT -> "40 kênh xem gần nhất"
            else -> "Kênh từ playlist M3U / Xtream bạn đã nhập"
        }
        action.visibility = if (current == FAV) View.GONE else View.VISIBLE
        action.text = if (current == RECENT) "Xoá lịch sử" else "Nhập playlist"
        empty.visibility = if (list.isEmpty()) View.VISIBLE else View.GONE
        empty.text = when (current) {
            FAV -> "Chưa có kênh yêu thích.\nNhấn giữ một kênh, hoặc bấm nút trái tim trong trình phát."
            RECENT -> "Chưa xem kênh nào."
            else -> "Chưa có playlist riêng.\nBấm “Nhập playlist” để thêm link .m3u hoặc tài khoản Xtream."
        }
    }

    private fun onAction() {
        when (current) {
            RECENT -> MaterialAlertDialogBuilder(act)
                .setMessage("Xoá danh sách kênh đã xem?")
                .setPositiveButton("Xoá") { _, _ ->
                    Store.clearRecent()
                    refresh()
                    act.home.refreshPersonal()
                }
                .setNegativeButton("Huỷ", null)
                .show()
            MINE -> {
                val items = if (Store.custom.isEmpty()) arrayOf("Nhập link playlist") else arrayOf("Nhập link playlist", "Xoá toàn bộ danh sách của tôi")
                MaterialAlertDialogBuilder(act)
                    .setTitle("Playlist của tôi")
                    .setItems(items) { _, which ->
                        if (which == 0) act.askPlaylist { refresh() }
                        else MaterialAlertDialogBuilder(act)
                            .setMessage("Xoá ${Store.custom.size} kênh trong danh sách của tôi?")
                            .setPositiveButton("Xoá") { _, _ ->
                                Store.clearCustom()
                                refresh()
                            }
                            .setNegativeButton("Huỷ", null)
                            .show()
                    }
                    .show()
            }
        }
    }
}
