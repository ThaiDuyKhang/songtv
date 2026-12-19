package vn.songtv.app

import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Video bilibili.tv qua cầu nối (web/bilibili-bridge) — dùng chung cầu nối với web.
 * Mỗi video được đổi thành một [Channel] có 1 nguồn là file MPD của cầu nối, nên trình phát,
 * yêu thích, "Xem tiếp" dùng lại được hết. Id kênh bắt đầu bằng "bili:".
 */
object Bili {
    const val DEFAULT_BRIDGE = "https://bili.thaiduykhang.com"

    class BiliException(message: String, val code: Int = 0) : Exception(message)
    data class Row(val key: String, val title: String, val items: List<Channel>)
    data class User(val id: String, val name: String, val face: String)
    /** Kênh (người đăng) trên bilibili.tv. */
    data class Ch(val id: String, val name: String, val face: String, val fans: String)

    fun isBili(ch: Channel) = ch.id.startsWith("bili:")
    val enabled get() = Store.biliBridge.isNotBlank()

    // ------------------------------------------------------------------ gọi cầu nối
    private suspend fun call(path: String, post: JSONObject? = null): Any? = withContext(Dispatchers.IO) {
        val base = Store.biliBridge.trimEnd('/')
        if (base.isBlank()) throw BiliException("Chưa có địa chỉ cầu nối Bilibili (Cài đặt)")
        val conn = URL("$base/$path").openConnection() as HttpURLConnection
        try {
            conn.connectTimeout = 12_000
            conn.readTimeout = 30_000
            conn.setRequestProperty("Accept", "application/json")
            conn.setRequestProperty("X-Bili-Sid", Store.biliSid)
            if (post != null) {
                conn.requestMethod = "POST"
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/json")
                conn.outputStream.use { it.write(post.toString().toByteArray()) }
            }
            val ok = conn.responseCode in 200..299
            val text = (if (ok) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            val json = runCatching { JSONObject(text) }.getOrNull()
                ?: throw BiliException("Cầu nối trả về dữ liệu lạ (HTTP ${conn.responseCode})")
            val code = json.optInt("code", -1)
            if (code != 0 || !ok) throw BiliException(json.optString("message").ifBlank { "Lỗi cầu nối (mã $code)" }, code)
            json.opt("data")
        } catch (e: BiliException) {
            throw e
        } catch (e: Exception) {
            throw BiliException("Không gọi được cầu nối: ${e.message ?: e.javaClass.simpleName}")
        } finally {
            conn.disconnect()
        }
    }

    private fun q(v: String) = Uri.encode(v)

    /** Địa chỉ MPD để ExoPlayer phát. */
    fun mpd(params: String) = "${Store.biliBridge.trimEnd('/')}/tv/mpd?$params&sid=${Store.biliSid}"

    private const val REFERER = "https://www.bilibili.tv/"

    /**
     * Hai nguồn cho mỗi video:
     *  1. Tải thẳng từ CDN Bilibili (app tự gửi Referer, không qua VPS → nhanh hơn, tua mượt hơn).
     *  2. Qua cầu nối (dự phòng khi CDN chặn theo IP / mạng) — trình phát tự chuyển sang nếu nguồn 1 lỗi.
     */
    /**
     * Mặc định tải qua cầu nối trước (giống web — máy chủ gần, thường nhanh, ổn định), CDN Bilibili làm nguồn dự phòng.
     * Cài đặt → "Tải video Bilibili thẳng từ CDN" để đảo thứ tự.
     */
    fun streams(params: String): List<Stream> {
        val bridge = Stream(mpd(params), "Bilibili · qua máy chủ")
        val cdn = Stream(mpd("$params&proxy=0"), "Bilibili · thẳng từ CDN", referer = REFERER)
        return if (Store.biliDirect) listOf(cdn, bridge) else listOf(bridge, cdn)
    }

    /** Dựng lại nguồn phát theo cài đặt hiện tại (video đã lưu trong yêu thích / đã xem giữ thứ tự cũ). */
    fun streamsFor(ch: Channel): List<Stream> {
        val p = ch.id.split(":")
        val params = when {
            p.size >= 4 && p[1] == "ogv" && p[3].isNotBlank() -> "ep=${q(p[3])}"
            p.size >= 3 && p[1] == "ogv" -> "season=${q(p[2])}"
            p.size >= 3 && p[1] == "ugc" -> "aid=${q(p[2])}"
            else -> return ch.streams
        }
        return streams(params)
    }

    private fun JSONObject.s(k: String) = optString(k).takeIf { it != "null" } ?: ""

    /** Thẻ video của cầu nối → Channel. */
    fun card(o: JSONObject): Channel? {
        val kind = o.s("kind")
        val id = o.s("id")
        if (id.isBlank()) return null
        val ep = o.s("ep")
        val title = o.s("title").ifBlank { "Bilibili" }
        val (cid, params) = when {
            kind == "ogv" && ep.isNotBlank() -> "bili:ogv:$id:$ep" to "ep=${q(ep)}"
            kind == "ogv" -> "bili:ogv:$id" to "season=${q(id)}"
            else -> "bili:ugc:$id" to "aid=${q(id)}"
        }
        val note = listOf(o.s("author").ifBlank { o.s("badge") }, o.s("duration"), o.s("views").let { if (it.isNotBlank()) "$it lượt xem" else "" })
            .filter { it.isNotBlank() }.take(2).joinToString(" · ")
        return Channel(
            id = cid, name = title, logo = o.s("cover"), groups = listOf("bilibili"), country = "BILI",
            streams = streams(params), note = note.ifBlank { "bilibili.tv" },
        )
    }

    private fun cards(arr: JSONArray?): List<Channel> =
        if (arr == null) emptyList() else (0 until arr.length()).mapNotNull { arr.optJSONObject(it)?.let(::card) }

    /** Một hàng theo khoá (giống web): recommend, timeline (anime mới), kw:lồng tiếng, kw:phim ngắn… */
    suspend fun row(key: String): List<Channel> {
        val d = call("tv/row?key=${q(key)}&pn=1") as? JSONObject ?: return emptyList()
        return cards(d.optJSONArray("items"))
    }

    /** Các hàng trang chủ: Đề xuất, Lịch phát anime, Lồng tiếng, Phim ngắn, Vietsub… */
    suspend fun home(): List<Row> {
        val d = call("tv/home") as? JSONObject ?: return emptyList()
        val rows = d.optJSONArray("rows") ?: return emptyList()
        return (0 until rows.length()).mapNotNull { i ->
            val r = rows.optJSONObject(i) ?: return@mapNotNull null
            val items = cards(r.optJSONArray("items"))
            if (items.isEmpty()) null else Row(r.s("key"), r.s("title"), items)
        }
    }

    private fun ch(o: JSONObject) = Ch(o.s("id"), o.s("name"), o.s("face"), o.s("fans"))

    /** Tất cả kênh đang theo dõi (tối đa ~200), theo thứ tự đã sắp ở Cài đặt của web nếu có. */
    suspend fun following(): List<Ch> {
        val out = ArrayList<Ch>()
        var cursor = "0"
        repeat(10) {
            val d = call("tv/following?cursor=${q(cursor)}") as? JSONObject ?: return@repeat
            val arr = d.optJSONArray("items")
            if (arr != null) for (i in 0 until arr.length()) arr.optJSONObject(i)?.let { o -> ch(o).takeIf { it.id.isNotBlank() }?.let(out::add) }
            cursor = d.s("cursor")
            if (!d.optBoolean("hasMore") || cursor.isBlank()) return out.distinctBy { it.id }
        }
        return out.distinctBy { it.id }
    }

    /** Video của một kênh, mới nhất trước; trang [pn] (20 video / trang). Trả về (video, còn nữa không). */
    suspend fun channelVideos(mid: String, pn: Int): Pair<List<Channel>, Boolean> {
        val d = call("tv/channel?mid=${q(mid)}&pn=$pn") as? JSONObject ?: return emptyList<Channel>() to false
        return cards(d.optJSONArray("items")) to d.optBoolean("hasMore")
    }

    /** Tìm video bilibili.tv. */
    suspend fun search(text: String): List<Channel> = cards((call("tv/search?q=${q(text)}") as? JSONObject)?.optJSONArray("items"))

    /** Video mới từ các kênh đang theo dõi (mới nhất trước). Cần đăng nhập. */
    suspend fun feed(mids: List<String> = Follows.list().map { it.id }): List<Channel> {
        val m = if (mids.isEmpty()) "" else "&mids=${q(mids.take(150).joinToString(","))}"
        return cards((call("tv/feed?pn=1$m") as? JSONObject)?.optJSONArray("items"))
    }

    /** Mục "đang xem dở" (dùng chung với web) → Channel để hiện trong hàng Xem tiếp. */
    fun fromResume(e: JSONObject): Channel? {
        val kind = e.s("kind")
        val id = e.s("id")
        val ep = e.s("ep")
        if (id.isBlank()) return null
        val (cid, params) = if (kind == "ogv" && ep.isNotBlank()) "bili:ogv:$id:$ep" to "ep=${q(ep)}" else "bili:ugc:$id" to "aid=${q(id)}"
        fun fmt(ms: Long): String {
            val t = ms / 1000
            return if (t >= 3600) "%d:%02d:%02d".format(t / 3600, t % 3600 / 60, t % 60) else "%d:%02d".format(t / 60, t % 60)
        }
        val p = e.optLong("p")
        val d = e.optLong("d")
        val author = e.s("author").ifBlank { "Bilibili" }
        return Channel(
            id = cid, name = e.s("title").ifBlank { "Bilibili" }, logo = e.s("cover"), groups = listOf("bilibili"), country = "BILI",
            streams = streams(params), note = "$author · đã xem ${fmt(p)}${if (d > 0) " / ${fmt(d)}" else ""}",
        )
    }

    suspend fun me(): User? {
        val d = call("tv/me") as? JSONObject ?: return null
        if (!d.optBoolean("login")) return null
        return d.optJSONObject("user")?.let { User(it.s("id"), it.s("name"), it.s("face")) }
    }

    suspend fun loginQr(): Pair<String, String> {
        val d = call("tv/login/qr") as JSONObject
        return d.s("url") to d.s("key")
    }

    /** waiting | scanned | expired | ok | error */
    suspend fun poll(key: String): Pair<String, String> {
        val d = call("tv/login/poll?key=${q(key)}") as JSONObject
        return d.s("status") to (d.optJSONObject("user")?.s("name") ?: d.s("message"))
    }

    suspend fun loginCookie(cookie: String): User? {
        call("tv/login/cookie", JSONObject().put("cookie", cookie))
        return me()
    }

    suspend fun logout() {
        call("tv/logout", JSONObject())
    }

    /** Danh sách tập của một phim (season) → mỗi tập là một Channel. */
    suspend fun episodes(season: String, cover: String): List<Channel> {
        val d = call("tv/video?season=${q(season)}") as? JSONObject ?: return emptyList()
        val title = d.s("title")
        val parts = d.optJSONArray("parts") ?: return emptyList()
        return (0 until parts.length()).mapNotNull { i ->
            val p = parts.optJSONObject(i) ?: return@mapNotNull null
            val ep = p.s("id").ifBlank { return@mapNotNull null }
            Channel(
                id = "bili:ogv:$season:$ep", name = p.s("title").ifBlank { "Tập ${i + 1}" },
                logo = p.s("cover").ifBlank { d.s("cover").ifBlank { cover } }, groups = listOf("bilibili"), country = "BILI",
                streams = streams("ep=${q(ep)}"), note = title,
            )
        }
    }

    /**
     * Mở một thẻ Bilibili trong trình phát. Phim (ogv) thì lấy danh sách tập làm hàng chờ
     * để bấm tập sau / tập trước; video thường thì hàng chờ là cả hàng video đang xem.
     */
    fun open(act: ComponentActivity, ch: Channel, list: List<Channel>, title: String, toast: (String) -> Unit) {
        val parts = ch.id.split(":")
        if (parts.getOrNull(1) != "ogv") {
            PlayQueue.set(list, ch, title)
            PlayerActivity.start(act)
            return
        }
        act.lifecycleScope.launch {
            val eps = runCatching { episodes(parts[2], ch.logo) }.getOrDefault(emptyList())
            if (eps.isEmpty()) {
                PlayQueue.set(listOf(ch), ch, title)
            } else {
                val want = parts.getOrNull(3)
                val cur = eps.firstOrNull { it.id.endsWith(":$want") } ?: eps.first()
                PlayQueue.set(eps, cur, ch.name)
                if (eps.size > 1) toast("${eps.size} tập · bấm kênh sau để sang tập kế")
            }
            PlayerActivity.start(act)
        }
    }

    /** Ảnh mã QR (đen trên trắng). */
    fun qr(text: String, size: Int): Bitmap {
        val m = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, size, size, mapOf(EncodeHintType.MARGIN to 1))
        val px = IntArray(size * size) { i -> if (m[i % size, i / size]) Color.BLACK else Color.WHITE }
        return Bitmap.createBitmap(px, size, size, Bitmap.Config.RGB_565)
    }
}
