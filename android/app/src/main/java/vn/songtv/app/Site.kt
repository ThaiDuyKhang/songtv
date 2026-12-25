package vn.songtv.app

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Thương hiệu (tên, dòng dưới tên, logo) và quyền quản trị — cùng cấu hình với web (Cài đặt → Thương hiệu & SEO),
 * đọc từ cầu nối GET /site. Quản trị mới thấy cầu nối, nguồn dữ liệu, tài khoản bilibili.tv trong Cài đặt.
 */
object Site {
    data class Info(
        val name: String = "An",
        val accent: String = "TV",
        val tagline: String = "",
        val logo: String = "",
        val canEdit: Boolean = false,
        /** Hero trang chủ (Cài đặt → Hero trang chủ trên web): both | tv | movies */
        val heroMode: String = "both",
        /** Ảnh dọc: cover (phủ kín) | poster (nền mờ + poster bên phải) */
        val heroFit: String = "cover",
        val heroZoom: Boolean = true,
        val heroIntervalMs: Long = 8000,
        val heroCount: Int = 10,
        /** Quản trị cho tìm kiếm video / kênh Bilibili (Cài đặt → Nội dung Bilibili) */
        val biliSearch: Boolean = true,
        /** Phim ngắn PineDrama (quản trị bật / tắt) */
        val pineDrama: Boolean = true,
        val epg: Boolean = true,
    ) {
        val brand get() = "$name$accent".ifBlank { "AnTV" }
    }

    /** Trạng thái Compose (giao diện TV tự vẽ lại khi đổi). */
    var info by mutableStateOf(load())
        private set

    /** Giao diện điện thoại đăng ký để vẽ lại thanh trên / Cài đặt. */
    var onChanged: (() -> Unit)? = null

    val brand get() = info.brand
    val canEdit get() = info.canEdit

    /** Địa chỉ logo đầy đủ (ảnh tải lên cầu nối có dạng /site/file/…); trống = dùng logo có sẵn trong app. */
    val logoUrl: String
        get() = info.logo.let { if (it.startsWith("/site/file/")) Store.biliBridge.trimEnd('/') + it else it }

    private fun load(): Info = runCatching { parse(JSONObject(Store.siteJson), Store.siteJson.contains("\"canEdit\":true")) }.getOrDefault(Info())

    private fun parse(o: JSONObject, edit: Boolean) = Info(
        name = o.optString("name", "An"),
        accent = o.optString("nameAccent", "TV"),
        tagline = o.optString("tagline"),
        logo = o.optString("logo"),
        canEdit = edit,
        heroMode = o.optString("heroMode", "both").ifBlank { "both" },
        heroFit = o.optString("heroFit", "cover").ifBlank { "cover" },
        heroZoom = o.optString("heroZoom", "1") != "0",
        heroIntervalMs = (o.optString("heroInterval", "8").toLongOrNull() ?: 8L).coerceIn(3, 30) * 1000,
        heroCount = (o.optString("heroCount", "10").toIntOrNull() ?: 10).coerceIn(2, 20),
        biliSearch = o.optString("biliSearch", "1") != "0",
        pineDrama = o.optString("pineDrama", "1") != "0",
        epg = o.optString("epg", "1") != "0",
    )

    /** Tải lại từ cầu nối (lúc mở app, khi đăng nhập / đăng xuất). Lỗi thì giữ bản đã lưu. */
    suspend fun refresh() {
        val base = Store.biliBridge.trimEnd('/')
        if (base.isBlank()) return
        val next = runCatching {
            withContext(Dispatchers.IO) {
                val conn = URL("$base/site").openConnection() as HttpURLConnection
                conn.connectTimeout = 8000
                conn.readTimeout = 8000
                if (Store.accToken.isNotBlank()) conn.setRequestProperty("Authorization", "Bearer ${Store.accToken}")
                try {
                    val j = JSONObject(conn.inputStream.bufferedReader().readText())
                    val d = j.optJSONObject("data") ?: return@withContext null
                    if (j.optInt("code", -1) != 0) return@withContext null
                    val edit = d.optBoolean("canEdit") && Store.accToken.isNotBlank()
                    Store.siteJson = d.put("canEdit", edit).toString()
                    parse(d, edit)
                } finally {
                    conn.disconnect()
                }
            }
        }.getOrNull() ?: return
        if (next != info) {
            info = next
            onChanged?.invoke()
        }
    }

    /** Báo giao diện vẽ lại (đổi ảnh đại diện, đăng nhập / đăng xuất). */
    var rev by mutableStateOf(0)
        private set

    fun notifyChanged() {
        rev++
        onChanged?.invoke()
    }

    /** Đăng xuất: bỏ quyền quản trị ngay, không chờ mạng. */
    fun dropAdmin() {
        if (!info.canEdit) {
            notifyChanged()
            return
        }
        info = info.copy(canEdit = false)
        Store.siteJson = runCatching { JSONObject(Store.siteJson).put("canEdit", false).toString() }.getOrDefault("{}")
        onChanged?.invoke()
    }
}
