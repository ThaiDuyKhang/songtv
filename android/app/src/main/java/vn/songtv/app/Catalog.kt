package vn.songtv.app

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/** Tải danh sách kênh (JSON tĩnh của web SóngTV), có cache trên máy để mở nhanh và dùng khi mất mạng. */
object Catalog {
    private const val UA = "SongTV-Android/${BuildConfig.VERSION_NAME}"
    private const val MAX_AGE = 6 * 3600_000L

    private val memory = ConcurrentHashMap<String, List<Channel>>()
    @Volatile private var indexCache: CatalogIndex? = null

    private fun base(): String = Store.dataBase.trimEnd('/')

    /** Logo: link ngoài giữ nguyên, link nội bộ (logos/x.webp) ghép với địa chỉ web. */
    fun logoUrl(l: String): String = when {
        l.isBlank() -> ""
        l.startsWith("http") -> l
        else -> base() + "/" + l.trimStart('/')
    }

    private fun cacheFile(ctx: Context, path: String) =
        File(ctx.cacheDir, "catalog_" + path.replace('/', '_'))

    private fun fetch(ctx: Context, path: String, force: Boolean = false): String {
        val file = cacheFile(ctx, path)
        val fresh = !force && file.exists() && System.currentTimeMillis() - file.lastModified() < MAX_AGE
        if (fresh) return file.readText()
        return try {
            val conn = URL("${base()}/catalog/$path").openConnection() as HttpURLConnection
            conn.connectTimeout = 10_000
            conn.readTimeout = 25_000
            conn.setRequestProperty("User-Agent", UA)
            if (conn.responseCode !in 200..299) throw java.io.IOException("HTTP ${conn.responseCode}")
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
            if (u.startsWith("http")) streams.add(Stream(u, o.optString("q"), o.optString("r"), o.optString("a")))
        }
        if (streams.isEmpty()) return null
        val gs = jo.optJSONArray("g")
        val groups = ArrayList<String>()
        if (gs != null) for (i in 0 until gs.length()) groups.add(gs.optString(i))
        return Channel(
            id = jo.optString("id"),
            name = jo.optString("n"),
            logo = logoUrl(jo.optString("l")),
            groups = groups,
            country = jo.optString("c"),
            streams = streams,
            nsfw = jo.optInt("x") == 1,
        )
    }

    private fun parseList(text: String): List<Channel> {
        val arr = JSONArray(text)
        val out = ArrayList<Channel>(arr.length())
        for (i in 0 until arr.length()) parseChannel(arr.getJSONObject(i))?.let { out.add(it) }
        return out
    }

    suspend fun index(ctx: Context, force: Boolean = false): CatalogIndex = withContext(Dispatchers.IO) {
        if (!force) indexCache?.let { return@withContext it }
        val jo = JSONObject(fetch(ctx, "index.json", force))
        val ca = jo.optJSONArray("countries") ?: JSONArray()
        val countries = (0 until ca.length()).map {
            val o = ca.getJSONObject(it)
            Country(o.optString("code"), o.optString("name"), o.optString("flag"), o.optInt("count"))
        }
        val ga = jo.optJSONArray("categories") ?: JSONArray()
        val categories = (0 until ga.length()).map {
            val o = ga.getJSONObject(it)
            Category(o.optString("id"), o.optInt("count"))
        }
        CatalogIndex(countries, categories, jo.optInt("total_channels", countries.sumOf { it.count }))
            .also { indexCache = it }
    }

    suspend fun country(ctx: Context, code: String, force: Boolean = false): List<Channel> =
        withContext(Dispatchers.IO) {
            if (!force) memory[code]?.let { return@withContext it }
            parseList(fetch(ctx, "c/$code.json", force)).also { memory[code] = it }
        }

    suspend fun featured(ctx: Context, force: Boolean = false): List<Channel> = withContext(Dispatchers.IO) {
        if (!force) memory["_featured"]?.let { return@withContext it }
        parseList(fetch(ctx, "featured.json", force)).also { memory["_featured"] = it }
    }

    /** Toàn bộ kênh mọi quốc gia (tải song song từng quốc gia, lần sau lấy từ cache). */
    suspend fun all(ctx: Context, onProgress: (done: Int, total: Int) -> Unit = { _, _ -> }): List<Channel> =
        withContext(Dispatchers.IO) {
            memory["_all"]?.let { return@withContext it }
            val idx = index(ctx)
            val done = AtomicInteger(0)
            val gate = Semaphore(6)
            val parts = coroutineScope {
                idx.countries.map { c ->
                    async {
                        gate.withPermit {
                            val list = runCatching { country(ctx, c.code) }.getOrDefault(emptyList())
                            onProgress(done.incrementAndGet(), idx.countries.size)
                            list
                        }
                    }
                }.awaitAll()
            }
            val seen = HashSet<String>()
            parts.flatten().filter { seen.add(it.id) }.also { memory["_all"] = it }
        }

    fun clear(ctx: Context) {
        memory.clear()
        indexCache = null
        ctx.cacheDir.listFiles()?.filter { it.name.startsWith("catalog_") }?.forEach { it.delete() }
    }
}
