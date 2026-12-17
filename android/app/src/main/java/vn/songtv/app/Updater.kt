package vn.songtv.app

import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.appcompat.view.ContextThemeWrapper
import androidx.lifecycle.lifecycleScope
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Kiểm tra bản mới trên GitHub Releases (qua cầu nối, vì repo private), có bản mới thì mở trình duyệt để tải.
 * Cầu nối cần token chỉ đọc: biến GITHUB_TOKEN hoặc file data/github_token trên VPS.
 */
object Updater {
    data class Info(val versionName: String, val versionCode: Int, val tag: String, val size: Long)

    private suspend fun latest(): Info = withContext(Dispatchers.IO) {
        val base = Store.biliBridge.trimEnd('/')
        if (base.isBlank()) throw Exception("Chưa có địa chỉ cầu nối (Cài đặt → Cầu nối Bilibili)")
        val conn = URL("$base/app/latest").openConnection() as HttpURLConnection
        conn.connectTimeout = 12_000
        conn.readTimeout = 20_000
        try {
            val ok = conn.responseCode in 200..299
            val text = (if (ok) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            val json = runCatching { JSONObject(text) }.getOrNull()
                ?: throw Exception(if (conn.responseCode == 404) "Cầu nối chưa có tính năng cập nhật — cập nhật cầu nối trên VPS" else "Lỗi HTTP ${conn.responseCode}")
            if (json.optInt("code", -1) != 0) throw Exception(json.optString("message", "Lỗi cầu nối"))
            val d = json.getJSONObject("data")
            Info(d.optString("versionName"), d.optInt("versionCode"), d.optString("tag"), d.optLong("size"))
        } finally {
            conn.disconnect()
        }
    }

    /** So sánh: ưu tiên versionCode, không có thì so từng số của versionName. */
    private fun isNewer(i: Info): Boolean {
        if (i.versionCode > 0) return i.versionCode > BuildConfig.VERSION_CODE
        val a = i.versionName.split('.').map { it.toIntOrNull() ?: 0 }
        val b = BuildConfig.VERSION_NAME.split('.').map { it.toIntOrNull() ?: 0 }
        for (k in 0 until maxOf(a.size, b.size)) {
            val x = a.getOrElse(k) { 0 }
            val y = b.getOrElse(k) { 0 }
            if (x != y) return x > y
        }
        return false
    }

    fun check(act: ComponentActivity) {
        val ctx = ContextThemeWrapper(act, R.style.Theme_SongTV)
        val toast = { m: String -> Toast.makeText(act, m, Toast.LENGTH_LONG).show() }
        toast("Đang kiểm tra bản mới…")
        act.lifecycleScope.launch {
            val info = runCatching { latest() }.getOrElse {
                MaterialAlertDialogBuilder(ctx)
                    .setTitle("Không kiểm tra được bản mới")
                    .setMessage("${it.message}\n\nBạn vẫn có thể tải tay ở trang Releases trên GitHub.")
                    .setPositiveButton("Mở Releases") { _, _ ->
                        runCatching { act.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(Store.RELEASES_URL))) }
                    }
                    .setNegativeButton("Đóng", null)
                    .show()
                return@launch
            }
            if (!isNewer(info)) {
                toast("Đang dùng bản mới nhất (${BuildConfig.VERSION_NAME})")
                return@launch
            }
            val url = "${Store.biliBridge.trimEnd('/')}/app/apk?tag=${Uri.encode(info.tag)}"
            MaterialAlertDialogBuilder(ctx)
                .setTitle("Có bản mới ${info.versionName}")
                .setMessage(
                    "Bản đang dùng: ${BuildConfig.VERSION_NAME}\nDung lượng: ${info.size / 1_048_576} MB\n\n" +
                        "Bấm Tải về để mở trình duyệt tải file, tải xong mở file để cài đè lên bản cũ.",
                )
                .setPositiveButton("Tải về") { _, _ -> openDownload(act, url) }
                .setNegativeButton("Để sau", null)
                .show()
        }
    }

    /**
     * Mở link tải bằng trình duyệt. App không tự cài APK (quyền "cài ứng dụng khác" khiến Google Play Protect
     * coi app là có hại), trình duyệt tải về và Android hỏi cài như bình thường.
     */
    private fun openDownload(act: ComponentActivity, url: String) {
        val ok = runCatching {
            act.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }.isSuccess
        if (!ok) {
            // TV thường không có trình duyệt: đưa link để nhập vào app Downloader
            MaterialAlertDialogBuilder(ContextThemeWrapper(act, R.style.Theme_SongTV))
                .setTitle("Tải bản mới")
                .setMessage("Máy này chưa có trình duyệt. Cài app \"Downloader\" (by AFTVnews) từ Google Play rồi nhập địa chỉ:\n\n$url")
                .setPositiveButton("Đóng", null)
                .show()
        }
    }
}
