package vn.songtv.app

import android.net.Uri
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Phim ngắn PineDrama qua cầu nối (/pd/...). Mỗi phim là một Channel id "pd:<id>" (thẻ),
 * mỗi tập là Channel id "pd:<id>:<tập>" phát từ /pd/play (cầu nối chuyển hướng sang luồng đã ký).
 * Tập + vị trí đang xem lưu ở khoá "pdresume" — chung định dạng với web: {id:{id,title,cover,episodes,ep,p,t}}.
 */
object Pine {
    data class Item(val id: String, val title: String, val cover: String, val episodes: Int, val views: Long, val desc: String, val free: Int = 0, val freeEps: List<Int> = emptyList())

    val enabled get() = Store.biliBridge.isNotBlank() && Site.info.pineDrama

    fun isPine(ch: Channel) = ch.id.startsWith("pd:")

    private fun base() = Store.biliBridge.trimEnd('/')

    private suspend fun call(path: String): JSONObject = withContext(Dispatchers.IO) {
        if (base().isBlank()) throw IllegalStateException("Chưa có địa chỉ cầu nối")
        val conn = URL("${base()}/pd/$path").openConnection() as HttpURLConnection
        try {
            conn.connectTimeout = 12_000
            conn.readTimeout = 30_000
            conn.setRequestProperty("Accept", "application/json")
            val ok = conn.responseCode in 200..299
            val text = (if (ok) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            val json = runCatching { JSONObject(text) }.getOrNull() ?: throw IllegalStateException("Cầu nối trả về dữ liệu lạ (HTTP ${conn.responseCode})")
            if (!ok || json.optInt("code", -1) != 0) throw IllegalStateException(json.optString("message").ifBlank { "Lỗi PineDrama" })
            json.optJSONObject("data") ?: JSONObject()
        } finally {
            conn.disconnect()
        }
    }

    private fun item(o: JSONObject) = Item(
        o.optString("id"), o.optString("title"), o.optString("cover"), o.optInt("episodes"), o.optLong("views"), o.optString("desc"), o.optInt("free"),
        o.optJSONArray("freeEps")?.let { a -> (0 until a.length()).map { a.optInt(it) }.filter { it > 0 } } ?: emptyList(),
    )

    private fun items(d: JSONObject): List<Item> {
        val a = d.optJSONArray("items") ?: return emptyList()
        return (0 until a.length()).mapNotNull { a.optJSONObject(it)?.let(::item) }.filter { it.id.isNotBlank() }
    }

    suspend fun list(tab: String = "new", cursor: String = "1"): List<Item> = items(call("list?tab=${Uri.encode(tab)}&cursor=${Uri.encode(cursor)}"))

    /** Hàng trang chủ: phim mới nhất (danh mục tự cào). */
    suspend fun home(): List<Item> = runCatching { list("new") }.getOrDefault(emptyList())

    suspend fun search(q: String): List<Item> = items(call("search?q=${Uri.encode(q)}"))

    suspend fun detail(id: String): Item = item(call("detail?id=${Uri.encode(id)}"))

    fun views(n: Long): String = when {
        n >= 1_000_000 -> String.format("%.1fTr", n / 1_000_000.0).replace(".0", "")
        n >= 1_000 -> "${n / 1000}N"
        else -> n.toString()
    }

    /** Thẻ phim (để hiện trong hàng). */
    fun card(it: Item, note: String? = null) = Channel(
        id = "pd:${it.id}", name = it.title, logo = it.cover, groups = listOf("Phim ngắn"), country = "",
        streams = emptyList(),
        note = note ?: listOfNotNull(if (it.free > 0) "Miễn phí" else null, it.episodes.takeIf { n -> n > 0 }?.let { n -> "$n tập" }, it.views.takeIf { v -> v > 0 }?.let { v -> "${views(v)} lượt xem" }).joinToString(" · "),
    )

    fun dramaId(ch: Channel) = ch.id.split(":").getOrNull(1).orEmpty()

    fun episodeOf(ch: Channel) = ch.id.split(":").getOrNull(2)?.toIntOrNull() ?: 0

    /** Danh sách tập (mỗi tập là một Channel) — chỉ các tập đang có link xem miễn phí. */
    fun episodes(it: Item): List<Channel> = (it.freeEps.ifEmpty { (1..maxOf(1, it.episodes)).toList() }).map { n ->
        Channel(
            id = "pd:${it.id}:$n", name = "${it.title} · Tập $n", logo = it.cover, groups = listOf("Phim ngắn"), country = "",
            streams = listOf(Stream("${base()}/pd/play?id=${Uri.encode(it.id)}&ep=$n", "PineDrama")),
            note = "Tập $n/${maxOf(1, it.episodes)}",
        )
    }

    /**
     * Mở phim: thẻ "pd:<id>" → lấy chi tiết, dựng danh sách tập, mở đúng tập đang xem dở.
     * Tập "pd:<id>:<n>" (từ Vừa xem) cũng dựng lại cả danh sách để bấm sang tập kế.
     */
    fun open(act: androidx.activity.ComponentActivity, ch: Channel, toast: (String) -> Unit) {
        val id = dramaId(ch)
        act.lifecycleScope.launch {
            val got = runCatching { detail(id) }
            if (got.isSuccess && got.getOrNull()?.freeEps.isNullOrEmpty()) {
                toast("Phim này chưa có tập xem miễn phí — thử lại sau vài giờ")
                return@launch
            }
            val info = got.getOrNull()
                ?: Item(id, ch.name.substringBeforeLast(" · Tập "), ch.logo, ch.note.substringAfter("/", "").toIntOrNull() ?: 0, 0, "")
            val it = info.copy(
                title = info.title.ifBlank { ch.name.substringBeforeLast(" · Tập ") },
                cover = info.cover.ifBlank { ch.logo },
            )
            val eps = episodes(it)
            val want = episodeOf(ch).takeIf { n -> n > 0 } ?: resumeEp(id)
            val cur = eps.firstOrNull { e -> episodeOf(e) == want } ?: eps.first()
            PlayQueue.set(eps, cur, it.title)
            if (eps.size > 1) toast("${eps.size} tập xem được · tự sang tập kế khi hết")
            PlayerActivity.start(act)
        }
    }

    // ------------------------------------------------------------ xem tiếp
    fun resumeMap(): JSONObject = runCatching { JSONObject(Store.pdResumeJson) }.getOrDefault(JSONObject())

    /** Phim đang xem dở, mới nhất trước. */
    fun continueList(): List<Channel> {
        val m = resumeMap()
        return m.keys().asSequence().mapNotNull { m.optJSONObject(it) }.sortedByDescending { it.optLong("t") }.take(20).map { o ->
            val eps = o.optInt("episodes")
            card(Item(o.optString("id"), o.optString("title"), o.optString("cover"), eps, 0, ""), "Tập ${o.optInt("ep", 1)}${if (eps > 0) "/$eps" else ""}")
        }.toList()
    }

    fun resumeEp(id: String): Int = resumeMap().optJSONObject(id)?.optInt("ep", 1) ?: 1

    /** Vị trí đã xem (ms) của một tập, 0 nếu không có. */
    fun resumePos(ch: Channel): Long {
        val o = resumeMap().optJSONObject(dramaId(ch)) ?: return 0
        return if (o.optInt("ep") == episodeOf(ch)) o.optLong("p") * 1000 else 0
    }

    fun save(ch: Channel, posMs: Long) {
        val id = dramaId(ch)
        if (id.isBlank()) return
        val m = resumeMap()
        val cur = m.optJSONObject(id)
        val title = ch.name.substringBeforeLast(" · Tập ")
        val total = ch.note.substringAfter("/", "").toIntOrNull() ?: cur?.optInt("episodes") ?: 0
        m.put(
            id,
            JSONObject().put("id", id).put("title", title).put("cover", ch.logo).put("episodes", total)
                .put("ep", episodeOf(ch)).put("p", posMs / 1000).put("t", System.currentTimeMillis()),
        )
        // giữ 60 phim gần nhất
        val keys = m.keys().asSequence().toList()
        if (keys.size > 60) keys.sortedBy { m.optJSONObject(it)?.optLong("t") ?: 0 }.take(keys.size - 60).forEach { m.remove(it) }
        Store.pdResumeJson = m.toString()
        Sync.markDirty("pdresume")
    }

    /** Gộp từ tài khoản: mục nào sửa sau thì thắng. */
    fun merge(remote: JSONObject?) {
        if (remote == null) return
        val m = resumeMap()
        var changed = false
        for (k in remote.keys()) {
            val e = remote.optJSONObject(k) ?: continue
            if (e.optLong("t") > (m.optJSONObject(k)?.optLong("t") ?: 0)) {
                m.put(k, e)
                changed = true
            }
        }
        if (changed) Store.pdResumeJson = m.toString()
    }
}
