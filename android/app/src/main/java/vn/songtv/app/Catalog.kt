package vn.songtv.app

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

data class Stream(val url: String, val quality: String)

data class Channel(
    val id: String,
    val name: String,
    val logo: String,
    val groups: List<String>,
    val country: String,
    val streams: List<Stream>,
    val nsfw: Boolean,
    val custom: Boolean = false,
) {
    /** Nguồn HLS lên đầu vì trình phát chạy mượt nhất với .m3u8 */
    fun ordered(): List<Stream> = streams.sortedByDescending { s ->
        when {
            s.url.contains(".m3u8", true) -> 100
            s.url.contains(".mp4", true) -> 60
            else -> 10
        }
    }
}

data class Country(val code: String, val name: String, val flag: String, val count: Int)

object Catalog {
    private const val BASE = "https://songtv-k7m2.web.zaka.live/catalog"
    private const val UA = "Mozilla/5.0 (Linux; Android 13; SongTV 1.0)"

    private fun cacheFile(ctx: Context, path: String) =
        File(ctx.cacheDir, "catalog_" + path.replace('/', '_')).also { it.parentFile?.mkdirs() }

    private fun fetch(ctx: Context, path: String, maxAgeMs: Long = 6 * 3600_000L): String {
        val file = cacheFile(ctx, path)
        val fresh = file.exists() && System.currentTimeMillis() - file.lastModified() < maxAgeMs
        if (fresh) return file.readText()
        return try {
            val conn = URL("$BASE/$path").openConnection() as HttpURLConnection
            conn.connectTimeout = 9000
            conn.readTimeout = 20000
            conn.setRequestProperty("User-Agent", UA)
            val text = conn.inputStream.bufferedReader().use { it.readText() }
            file.writeText(text)
            text
        } catch (e: Exception) {
            if (file.exists()) file.readText() else throw e
        }
    }

    private fun parseChannel(jo: JSONObject): Channel? {
        val urls = jo.optJSONArray("s") ?: return null
        val streams = ArrayList<Stream>(urls.length())
        for (i in 0 until urls.length()) {
            val o = urls.optJSONObject(i) ?: continue
            val u = o.optString("u")
            if (u.startsWith("http")) streams.add(Stream(u, o.optString("q")))
        }
        if (streams.isEmpty()) return null
        val gs = jo.optJSONArray("g")
        val groups = ArrayList<String>()
        if (gs != null) for (i in 0 until gs.length()) groups.add(gs.optString(i))
        return Channel(
            id = jo.optString("id"),
            name = jo.optString("n"),
            logo = jo.optString("l"),
            groups = groups,
            country = jo.optString("c"),
            streams = streams,
            nsfw = jo.optInt("x") == 1,
        )
    }

    private fun parseList(text: String): List<Channel> {
        val arr = JSONArray(text)
        val out = ArrayList<Channel>(arr.length())
        for (i in 0 until arr.length()) {
            val c = parseChannel(arr.getJSONObject(i))
            if (c != null) out.add(c)
        }
        return out
    }

    suspend fun index(ctx: Context): List<Country> = withContext(Dispatchers.IO) {
        val jo = JSONObject(fetch(ctx, "index.json"))
        val arr = jo.optJSONArray("countries") ?: JSONArray()
        val out = ArrayList<Country>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            out.add(Country(o.optString("code"), o.optString("name"), o.optString("flag"), o.optInt("count")))
        }
        out
    }

    suspend fun country(ctx: Context, code: String): List<Channel> = withContext(Dispatchers.IO) {
        parseList(fetch(ctx, "c/$code.json"))
    }

    suspend fun featured(ctx: Context): List<Channel> = withContext(Dispatchers.IO) {
        parseList(fetch(ctx, "featured.json"))
    }

    /** Toàn bộ kênh của mọi quốc gia — dùng cho ô tìm kiếm (tìm không giới hạn theo quốc gia). */
    suspend fun all(ctx: Context): List<Channel> = withContext(Dispatchers.IO) {
        parseList(fetch(ctx, "all.json", 24 * 3600_000L))
    }
}
