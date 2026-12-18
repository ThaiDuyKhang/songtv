package vn.songtv.app

import android.content.Intent
import android.net.Uri
import android.view.Gravity
import android.view.View
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.ContextCompat
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.google.android.material.switchmaterial.SwitchMaterial
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch

/** Cài đặt: trình phát, nội dung, dữ liệu, phiên bản. */
class SettingsTab(private val act: MainActivity, root: View) {

    private val list: LinearLayout = root.findViewById(R.id.settingsList)

    init {
        build()
    }

    /** Vẽ lại (khi đổi quyền quản trị / thương hiệu). */
    fun refresh() = build()

    private fun build() {
        list.removeAllViews()

        section("Trình phát")
        val qualities = listOf(0 to "Tự động (theo mạng)", 1080 to "Tối đa 1080p", 720 to "Tối đa 720p (tiết kiệm)", 480 to "Tối đa 480p (rất tiết kiệm 4G)")
        row("Chất lượng video", qualities.find { it.first == Store.maxHeight }?.second ?: "Tự động") {
            val idx = qualities.indexOfFirst { it.first == Store.maxHeight }.coerceAtLeast(0)
            MaterialAlertDialogBuilder(act)
                .setTitle("Chất lượng video")
                .setSingleChoiceItems(qualities.map { it.second }.toTypedArray(), idx) { d, which ->
                    Store.maxHeight = qualities[which].first
                    d.dismiss()
                    build()
                }
                .show()
        }
        toggle("Tự chuyển nguồn khi lỗi", "Nguồn chết thì tự thử nguồn kế tiếp", Store.autoNext) { Store.autoNext = it }
        toggle("Tự mở cửa sổ nhỏ khi thoát", "Đang xem mà bấm Home thì video thu thành cửa sổ nổi (Android 8+)", Store.autoPip) { Store.autoPip = it }
        toggle("Mở trình phát ở chế độ toàn màn hình", "Tắt: video ở trên, danh sách kênh ở dưới", Store.startFullscreen) { Store.startFullscreen = it }

        // Cầu nối, nguồn dữ liệu, tài khoản bilibili.tv: chỉ tài khoản quản trị (như web)
        val admin = Site.canEdit
        section("Nội dung")
        if (admin) row("Địa chỉ dữ liệu kênh", Store.dataBase) { editBase() }
        row("Làm mới danh sách kênh", "Xoá bộ nhớ đệm, tải lại từ máy chủ") {
            act.loadIndex(true)
            act.toast("Đang tải lại danh sách kênh…")
        }

        section("Tài khoản ${Site.brand}")
        row(
            if (Sync.loggedIn) Store.accUser + (if (admin) " · Quản trị" else "") else "Đăng nhập / tạo tài khoản",
            if (Sync.loggedIn) "Đồng bộ yêu thích, video đang xem dở, kênh theo dõi với web / TV · bấm để đồng bộ hoặc đăng xuất"
            else "Lưu yêu thích, video đang xem dở, kênh Bilibili theo dõi — đổi thiết bị vẫn xem tiếp (không cần tài khoản Bilibili)",
        ) {
            val done = {
                build()
                act.reloadBili()
            }
            if (Sync.loggedIn) Sync.accountDialog(act, done) else Sync.loginDialog(act, done)
        }

        if (admin) {
            section("Bilibili")
            row("Cầu nối Bilibili", Store.biliBridge.ifBlank { "Đang tắt — bấm để nhập địa chỉ" }) {
                BiliLogin.ask(act, "Cầu nối Bilibili", "Địa chỉ cầu nối (web/bilibili-bridge) giống ở Cài đặt của web. Nhập dấu - để tắt phần Bilibili.", "https://bili.tenmien.com", Store.biliBridge) { v ->
                    Store.biliBridge = if (v == "-") "" else v
                    build()
                    act.reloadBili()
                }
            }
            val account = row("Tài khoản bilibili.tv", "Đang kiểm tra…", null)
            if (Bili.enabled) {
                act.lifecycleScope.launch {
                    val u = runCatching { Bili.me() }
                    val user = u.getOrNull()
                    account.sub.text = when {
                        u.isFailure -> "Lỗi: ${u.exceptionOrNull()?.message}"
                        user != null -> "${user.name} · bấm để đăng xuất"
                        else -> "Chưa đăng nhập · bấm để đăng nhập (QR, cookie hoặc dùng chung phiên web)"
                    }
                    account.view.isClickable = true
                    account.view.isFocusable = true
                    account.view.setOnClickListener {
                        if (user != null) {
                            act.lifecycleScope.launch {
                                runCatching { Bili.logout() }
                                build()
                                act.reloadBili()
                            }
                        } else {
                            BiliLogin.show(act) {
                                build()
                                act.reloadBili()
                            }
                        }
                    }
                }
            } else account.sub.text = "Cần nhập cầu nối trước"
        }

        section("Giao diện")
        val starts = listOf("home" to "Trang chủ", "bili" to "Bilibili", "browse" to "Kênh", "library" to "Thư viện")
        row("Mở app vào", starts.find { it.first == Store.startTab }?.second ?: "Trang chủ") {
            choose("Mở app vào", starts.map { it.second }, starts.indexOfFirst { it.first == Store.startTab }) { i ->
                Store.startTab = starts[i].first
                build()
            }
        }
        val sizes = listOf("Nhỏ — nhiều kênh trên một hàng", "Vừa", "Lớn — dễ nhìn")
        row("Cỡ thẻ kênh", sizes[Store.cardSize.coerceIn(0, 2)].substringBefore(" —")) {
            choose("Cỡ thẻ kênh", sizes, Store.cardSize) { i ->
                Store.cardSize = i
                act.recreate()
            }
        }
        toggle("Hiện số nguồn trên thẻ", "Nhãn \"3 nguồn\" ở góc thẻ kênh", Store.showSources) {
            Store.showSources = it
            act.recreate()
        }

        section("Sắp xếp")
        row("Các mục trên Trang chủ", "Đổi thứ tự, ẩn mục không dùng") {
            Layout.edit(act, "Các mục trên Trang chủ", "home", Layout.HOME) { act.loadIndex(false) }
        }
        row("Thanh dưới", "Thứ tự các tab") {
            Layout.edit(act, "Thanh dưới", "nav", listOf(
                Layout.Item("home", "Trang chủ"), Layout.Item("bili", "Bilibili"), Layout.Item("browse", "Kênh"),
                Layout.Item("library", "Thư viện"), Layout.Item("settings", "Cài đặt"),
            ), hideable = false) { act.applyNavOrder() }
        }
        row("Các hàng video Bilibili", "Đổi thứ tự, ẩn hàng không xem") {
            Layout.edit(act, "Các hàng video Bilibili", "bili", Layout.BILI) { act.reloadBili() }
        }

        section("Ứng dụng")
        row("Mở giao diện TV", "Giao diện điều khiển bằng remote, dùng cho TV / máy chiếu") {
            act.startActivity(Intent(act, vn.songtv.app.tv.TvActivity::class.java))
        }
        row("Phiên bản", "${BuildConfig.VERSION_NAME} (mã ${BuildConfig.VERSION_CODE})", null)
        row("Kiểm tra cập nhật", "Bản ${BuildConfig.VERSION_NAME} · bấm để tìm bản mới") {
            Updater.check(act)
        }
        row("Tải APK cho Android TV / máy khác", "Một file cài được cho cả điện thoại và Android TV") { apkLink() }
        row("Mẹo", "Nhấn giữ kênh để thêm yêu thích · Trong trình phát: vuốt dọc bên phải chỉnh âm lượng, bên trái chỉnh độ sáng, chạm 2 lần để phóng to", null)
    }

    /** Địa chỉ tải APK mới nhất (qua cầu nối) — nhập vào app Downloader trên TV, hoặc mở bằng trình duyệt. */
    private fun apkLink() {
        val url = Store.biliBridge.trimEnd('/') + "/app/apk"
        MaterialAlertDialogBuilder(act)
            .setTitle("Tải APK ${Site.brand}")
            .setMessage("Trên Android TV: mở app Downloader (hoặc trình duyệt), nhập địa chỉ\n\n$url\n\nrồi cài. Lần đầu Android hỏi quyền \"cài ứng dụng không rõ nguồn gốc\", bấm Cho phép.")
            .setPositiveButton("Tải ngay") { _, _ ->
                runCatching { act.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
                    .onFailure { act.toast("Không mở được trình duyệt") }
            }
            .setNeutralButton("Chép địa chỉ") { _, _ ->
                val cm = act.getSystemService(android.content.ClipboardManager::class.java)
                cm?.setPrimaryClip(android.content.ClipData.newPlainText("APK", url))
                act.toast("Đã chép địa chỉ tải")
            }
            .setNegativeButton("Đóng", null)
            .show()
    }

    private fun editBase() {
        val input = EditText(act)
        input.setText(Store.dataBase)
        input.setSingleLine(true)
        val wrap = FrameLayout(act)
        wrap.setPadding(act.dp(22), act.dp(8), act.dp(22), 0)
        wrap.addView(input)
        MaterialAlertDialogBuilder(act)
            .setTitle("Địa chỉ dữ liệu kênh")
            .setMessage("Địa chỉ web ${Site.brand} của bạn (app đọc <địa chỉ>/catalog/…). Ví dụ https://songtv.tenmien.com")
            .setView(wrap)
            .setPositiveButton("Lưu") { _, _ ->
                val v = input.text.toString().trim()
                if (v.startsWith("http")) {
                    Store.dataBase = v
                    act.loadIndex(true)
                    build()
                } else act.toast("Địa chỉ phải bắt đầu bằng http:// hoặc https://")
            }
            .setNeutralButton("Mặc định") { _, _ ->
                Store.dataBase = Store.DEFAULT_BASE
                act.loadIndex(true)
                build()
            }
            .setNegativeButton("Huỷ", null)
            .show()
    }

    private fun section(title: String) {
        val tv = TextView(act)
        tv.text = title.uppercase()
        tv.textSize = 12f
        tv.letterSpacing = 0.08f
        tv.setTextColor(ContextCompat.getColor(act, R.color.gold_500))
        tv.setPadding(act.dp(20), act.dp(22), act.dp(20), act.dp(6))
        list.addView(tv)
    }

    private fun textBlock(title: String, sub: String): LinearLayout {
        val col = LinearLayout(act)
        col.orientation = LinearLayout.VERTICAL
        val t = TextView(act)
        t.text = title
        t.textSize = 15f
        t.setTextColor(ContextCompat.getColor(act, R.color.chalk_100))
        val s = TextView(act)
        s.text = sub
        s.textSize = 12.5f
        s.setTextColor(ContextCompat.getColor(act, R.color.chalk_400))
        col.addView(t)
        col.addView(s)
        return col
    }

    private fun baseRow(): LinearLayout {
        val r = LinearLayout(act)
        r.orientation = LinearLayout.HORIZONTAL
        r.gravity = Gravity.CENTER_VERTICAL
        r.setPadding(act.dp(20), act.dp(12), act.dp(16), act.dp(12))
        r.setBackgroundResource(R.drawable.bg_row)
        return r
    }

    private class RowRef(val view: View, val sub: TextView)

    private fun row(title: String, sub: String, onClick: (() -> Unit)?): RowRef {
        val r = baseRow()
        val block = textBlock(title, sub)
        r.addView(block, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        if (onClick != null) {
            r.isFocusable = true
            r.isClickable = true
            r.setOnClickListener { onClick() }
        }
        list.addView(r)
        return RowRef(r, block.getChildAt(1) as TextView)
    }

    private fun choose(title: String, options: List<String>, current: Int, onPick: (Int) -> Unit) {
        com.google.android.material.dialog.MaterialAlertDialogBuilder(act)
            .setTitle(title)
            .setSingleChoiceItems(options.toTypedArray(), current) { d, which ->
                d.dismiss()
                onPick(which)
            }
            .setNegativeButton("Đóng", null)
            .show()
    }

    private fun toggle(title: String, sub: String, value: Boolean, onChange: (Boolean) -> Unit) {
        val r = baseRow()
        r.addView(textBlock(title, sub), LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        val sw = SwitchMaterial(act)
        sw.isChecked = value
        sw.isClickable = false
        sw.isFocusable = false
        r.addView(sw)
        r.isFocusable = true
        r.isClickable = true
        r.setOnClickListener {
            sw.isChecked = !sw.isChecked
            onChange(sw.isChecked)
        }
        list.addView(r)
    }
}
