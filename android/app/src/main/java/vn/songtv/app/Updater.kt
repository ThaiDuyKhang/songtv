package vn.songtv.app

import android.content.Intent
import android.net.Uri
import android.provider.Settings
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
 * Android (DownloadManager: chạy nền, có tiến trình), tải xong MỞ THẲNG màn hình cài đặt để cài đè — như AnMovies.
 * Lần đầu, nếu chưa bật "Cho phép cài ứng dụng từ nguồn này" cho AnTV thì đưa vào cài đặt bật một lần; sau đó quay lại
 * app là tự mở trình cài. Android luôn bắt bấm xác nhận "Cài đặt", không thể cài ngầm.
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
                        "Bấm Cập nhật: app tải bản mới trong nền rồi tự mở màn hình cài để cài đè lên bản cũ — không mất dữ liệu.",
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
        prefs.edit().putLong("dl", id).putString("ver", info.versionName).apply()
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
                        installApk(act, dm, id, info)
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

    /** Tải xong: mở thẳng màn hình cài. Chưa được phép thì đưa đi bật quyền một lần. */
    private fun installApk(act: ComponentActivity, dm: android.app.DownloadManager, id: Long, info: Info) {
        val uri = runCatching { dm.getUriForDownloadedFile(id) }.getOrNull() ?: return installHint(act, info)
        if (android.os.Build.VERSION.SDK_INT >= 26 && !act.packageManager.canRequestPackageInstalls()) {
            act.getSharedPreferences("updater", android.content.Context.MODE_PRIVATE).edit().putBoolean("pending", true).apply()
            MaterialAlertDialogBuilder(ContextThemeWrapper(act, R.style.Theme_SongTV))
                .setTitle("Cho phép cài bản cập nhật")
                .setMessage(
                    "Để cài thẳng trong app (khỏi mở Files), bật “Cho phép từ nguồn này” cho AnTV. Chỉ cần làm một lần, " +
                        "lần sau cập nhật là cài luôn.",
                )
                .setPositiveButton("Mở cài đặt") { _, _ -> openUnknownSources(act) }
                .setNegativeButton("Cài thủ công") { _, _ -> installHint(act, info) }
                .setCancelable(false)
                .show()
            return
        }
        if (!fireInstall(act, uri)) installHint(act, info)
    }

    /** Mở trình cài hệ thống cho file APK đã tải (content:// uri). Trả về mở được hay không. */
    private fun fireInstall(act: ComponentActivity, uri: Uri): Boolean = runCatching {
        act.startActivity(
            Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK),
        )
    }.isSuccess

    private fun openUnknownSources(act: ComponentActivity) {
        val ok = runCatching {
            act.startActivity(
                Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${act.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
        }.isSuccess
        if (!ok) runCatching { act.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    }

    /** Gọi trong MainActivity.onResume: vừa bật quyền xong thì mở trình cài cho file đã tải. */
    fun resumePendingInstall(act: ComponentActivity) {
        val prefs = act.getSharedPreferences("updater", android.content.Context.MODE_PRIVATE)
        if (!prefs.getBoolean("pending", false)) return
        if (android.os.Build.VERSION.SDK_INT >= 26 && !act.packageManager.canRequestPackageInstalls()) return // chưa bật xong
        val id = prefs.getLong("dl", -1L)
        prefs.edit().putBoolean("pending", false).apply()
        if (id < 0) return
        val dm = act.getSystemService(android.content.Context.DOWNLOAD_SERVICE) as? android.app.DownloadManager ?: return
        val uri = runCatching { dm.getUriForDownloadedFile(id) }.getOrNull() ?: return
        fireInstall(act, uri)
    }

    private fun installHint(act: ComponentActivity, info: Info) {
        MaterialAlertDialogBuilder(ContextThemeWrapper(act, R.style.Theme_SongTV))
            .setTitle("Đã tải xong ${info.versionName}")
            .setMessage(
                "Không mở được màn hình cài tự động. Bấm vào thông báo “AnTV ${info.versionName}”, hoặc Mở mục Tải xuống " +
                    "rồi chọn file AnTV-${info.versionName}.apk để cài.",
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
