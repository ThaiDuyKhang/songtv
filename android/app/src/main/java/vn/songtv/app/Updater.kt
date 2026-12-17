package vn.songtv.app

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.appcompat.view.ContextThemeWrapper
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.lifecycle.lifecycleScope
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.google.android.material.progressindicator.LinearProgressIndicator
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/**
 * Kiểm tra bản mới trên GitHub Releases (qua cầu nối, vì repo private) rồi tải và mở trình cài đặt.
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
            MaterialAlertDialogBuilder(ctx)
                .setTitle("Có bản mới ${info.versionName}")
                .setMessage("Bản đang dùng: ${BuildConfig.VERSION_NAME}\nDung lượng: ${info.size / 1_048_576} MB\n\nTải và cài ngay?")
                .setPositiveButton("Cập nhật") { _, _ -> download(act, info) }
                .setNegativeButton("Để sau", null)
                .show()
        }
    }

    private fun download(act: ComponentActivity, info: Info) {
        val ctx = ContextThemeWrapper(act, R.style.Theme_SongTV)
        val dp = act.resources.displayMetrics.density
        val col = LinearLayout(ctx)
        col.orientation = LinearLayout.VERTICAL
        col.setPadding((24 * dp).toInt(), (8 * dp).toInt(), (24 * dp).toInt(), 0)
        val bar = LinearProgressIndicator(ctx)
        bar.max = 100
        val txt = TextView(ctx)
        txt.setTextColor(ContextCompat.getColor(act, R.color.chalk_300))
        txt.setPadding(0, (10 * dp).toInt(), 0, 0)
        txt.text = "Đang tải…"
        col.addView(bar)
        col.addView(txt)
        var job: Job? = null
        val dialog = MaterialAlertDialogBuilder(ctx)
            .setTitle("Đang tải SóngTV ${info.versionName}")
            .setView(col)
            .setNegativeButton("Huỷ") { _, _ -> job?.cancel() }
            .setCancelable(false)
            .show()
        job = act.lifecycleScope.launch {
            val file = runCatching {
                withContext(Dispatchers.IO) {
                    val dir = File(act.cacheDir, "updates").apply { mkdirs() }
                    dir.listFiles()?.forEach { it.delete() }
                    val out = File(dir, "SongTV-${info.versionName}.apk")
                    val conn = URL("${Store.biliBridge.trimEnd('/')}/app/apk?tag=${Uri.encode(info.tag)}").openConnection() as HttpURLConnection
                    conn.connectTimeout = 15_000
                    conn.readTimeout = 60_000
                    if (conn.responseCode !in 200..299) throw Exception("Lỗi tải (HTTP ${conn.responseCode})")
                    val total = conn.contentLengthLong.takeIf { it > 0 } ?: info.size
                    conn.inputStream.use { input ->
                        out.outputStream().use { o ->
                            val buf = ByteArray(64 * 1024)
                            var done = 0L
                            var lastPct = -1
                            while (isActive) {
                                val n = input.read(buf)
                                if (n < 0) break
                                o.write(buf, 0, n)
                                done += n
                                val pct = if (total > 0) (done * 100 / total).toInt() else 0
                                if (pct != lastPct) {
                                    lastPct = pct
                                    withContext(Dispatchers.Main) {
                                        bar.setProgressCompat(pct, true)
                                        txt.text = "${done / 1_048_576} / ${total / 1_048_576} MB"
                                    }
                                }
                            }
                        }
                    }
                    conn.disconnect()
                    if (total > 0 && out.length() < total) throw Exception("Tải chưa hết, thử lại")
                    out
                }
            }
            dialog.dismiss()
            file.onSuccess { install(act, it) }
                .onFailure { if (isActive) Toast.makeText(act, it.message ?: "Lỗi tải bản mới", Toast.LENGTH_LONG).show() }
        }
    }

    private fun install(act: ComponentActivity, file: File) {
        // Android 8+: phải cho phép SóngTV cài ứng dụng một lần
        if (Build.VERSION.SDK_INT >= 26 && !act.packageManager.canRequestPackageInstalls()) {
            Toast.makeText(act, "Bật \"Cho phép cài ứng dụng\" cho SóngTV rồi bấm Cập nhật lần nữa", Toast.LENGTH_LONG).show()
            runCatching {
                act.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${act.packageName}")))
            }
            return
        }
        val uri = FileProvider.getUriForFile(act, "${act.packageName}.files", file)
        val i = Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        runCatching { act.startActivity(i) }.onFailure {
            Toast.makeText(act, "Không mở được trình cài đặt: ${it.message}", Toast.LENGTH_LONG).show()
        }
    }
}
