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
 * Kiểm tra bản mới trên GitHub Releases (qua cầu nối, vì repo private). Có bản mới thì tải bằng trình tải xuống của
 * Android (DownloadManager: chạy nền, có tiến trình trên thanh thông báo); tải xong bấm thông báo là mở màn hình cài đặt.
 * App không xin quyền "cài ứng dụng khác" (quyền đó làm Google Play Protect coi app là có hại) — trình tải xuống / Files
 * của hệ thống mới là bên mở trình cài đặt.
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
                        "Bấm Cập nhật: app tải bản mới trong nền (xem tiến trình trên thanh thông báo). Tải xong bấm vào thông báo " +
                        "“AnTV ${info.versionName}” để cài đè lên bản cũ — không mất dữ liệu.",
                )
                .setPositiveButton("Cập nhật") { _, _ -> download(act, url, info) }
                .setNegativeButton("Để sau", null)
                .show()
        }
    }

    /** Tải bằng DownloadManager; không dùng được (TV thiếu trình tải xuống…) thì quay về mở trình duyệt. */
    private fun download(act: ComponentActivity, url: String, info: Info) {
        val dm = act.getSystemService(android.content.Context.DOWNLOAD_SERVICE) as? android.app.DownloadManager
        if (dm == null) return openDownload(act, url)
        val prefs = act.getSharedPreferences("updater", android.content.Context.MODE_PRIVATE)
        // xoá file bản cũ đã tải lần trước
        prefs.getLong("dl", -1L).takeIf { it >= 0 }?.let { runCatching { dm.remove(it) } }
        val name = "AnTV-${info.versionName}.apk"
        val id = runCatching {
            val req = android.app.DownloadManager.Request(Uri.parse(url))
                .setTitle("AnTV ${info.versionName}")
                .setDescription("Tải xong bấm vào đây để cài bản mới")
                .setMimeType("application/vnd.android.package-archive")
                .setNotificationVisibility(android.app.DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            if (android.os.Build.VERSION.SDK_INT >= 29) req.setDestinationInExternalPublicDir(android.os.Environment.DIRECTORY_DOWNLOADS, name)
            else req.setDestinationInExternalFilesDir(act, android.os.Environment.DIRECTORY_DOWNLOADS, name)
            dm.enqueue(req)
        }.getOrElse { return openDownload(act, url) }
        prefs.edit().putLong("dl", id).apply()
        watch(act, dm, id, info, url)
    }

    /** Hộp tiến trình trong app; tải xong chỉ đường mở trình cài đặt (thông báo hoặc mục Tải xuống). */
    private fun watch(act: ComponentActivity, dm: android.app.DownloadManager, id: Long, info: Info, url: String) {
        val ctx = ContextThemeWrapper(act, R.style.Theme_SongTV)
        val bar = android.widget.ProgressBar(ctx, null, android.R.attr.progressBarStyleHorizontal).apply { max = 100; isIndeterminate = true }
        val pad = (20 * act.resources.displayMetrics.density).toInt()
        val box = android.widget.FrameLayout(ctx).apply { setPadding(pad, pad / 2, pad, 0); addView(bar) }
        val dlg = MaterialAlertDialogBuilder(ctx)
            .setTitle("Đang tải AnTV ${info.versionName}…")
            .setView(box)
            .setPositiveButton("Chạy nền", null)
            .setNegativeButton("Huỷ") { _, _ -> runCatching { dm.remove(id) } }
            .show()
        act.lifecycleScope.launch {
            while (dlg.isShowing) {
                val (status, done, total) = withContext(Dispatchers.IO) {
                    runCatching {
                        dm.query(android.app.DownloadManager.Query().setFilterById(id)).use { c ->
                            if (!c.moveToFirst()) Triple(-1, 0L, 0L)
                            else Triple(
                                c.getInt(c.getColumnIndexOrThrow(android.app.DownloadManager.COLUMN_STATUS)),
                                c.getLong(c.getColumnIndexOrThrow(android.app.DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)),
                                c.getLong(c.getColumnIndexOrThrow(android.app.DownloadManager.COLUMN_TOTAL_SIZE_BYTES)),
                            )
                        }
                    }.getOrDefault(Triple(-1, 0L, 0L))
                }
                if (total > 0) {
                    bar.isIndeterminate = false
                    bar.progress = (done * 100 / total).toInt()
                    dlg.setTitle("Đang tải AnTV ${info.versionName}… ${done * 100 / total}%")
                }
                when (status) {
                    android.app.DownloadManager.STATUS_SUCCESSFUL -> {
                        dlg.dismiss()
                        installHint(act, info)
                        return@launch
                    }
                    android.app.DownloadManager.STATUS_FAILED, -1 -> {
                        dlg.dismiss()
                        if (status == -1) return@launch // đã huỷ
                        MaterialAlertDialogBuilder(ctx)
                            .setTitle("Tải không được")
                            .setMessage("Mở bằng trình duyệt để tải thay?")
                            .setPositiveButton("Mở trình duyệt") { _, _ -> openDownload(act, url) }
                            .setNegativeButton("Đóng", null)
                            .show()
                        return@launch
                    }
                }
                kotlinx.coroutines.delay(500)
            }
        }
    }

    private fun installHint(act: ComponentActivity, info: Info) {
        MaterialAlertDialogBuilder(ContextThemeWrapper(act, R.style.Theme_SongTV))
            .setTitle("Đã tải xong ${info.versionName}")
            .setMessage(
                "Bấm vào thông báo “AnTV ${info.versionName}” trên thanh thông báo để cài.\n\n" +
                    "Hoặc bấm Mở mục Tải xuống rồi chọn file AnTV-${info.versionName}.apk. Lần đầu Android có thể hỏi " +
                    "cho phép cài từ ứng dụng Tải xuống / Files — bấm Cho phép.",
            )
            .setPositiveButton("Mở mục Tải xuống") { _, _ ->
                runCatching {
                    act.startActivity(Intent(android.app.DownloadManager.ACTION_VIEW_DOWNLOADS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }.onFailure { Toast.makeText(act, "Máy không có mục Tải xuống — mở ứng dụng Files để cài", Toast.LENGTH_LONG).show() }
            }
            .setNegativeButton("Đóng", null)
            .show()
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
