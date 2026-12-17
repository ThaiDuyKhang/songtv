package vn.songtv.app

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URL

/** Đọc playlist M3U / link get.php của Xtream Codes. */
object M3u {
    private fun attrs(line: String): Map<String, String> {
        val map = HashMap<String, String>()
        val re = Regex("([A-Za-z0-9_-]+)=\"([^\"]*)\"")
        for (m in re.findAll(line)) map[m.groupValues[1].lowercase()] = m.groupValues[2]
        return map
    }

    fun parse(text: String): List<Channel> {
        val out = LinkedHashMap<String, Channel>()
        var name = ""
        var logo = ""
        var group = "Khác"
        var referer = ""
        var ua = ""
        for (raw in text.lineSequence()) {
            val line = raw.trim()
            if (line.isEmpty()) continue
            if (line.startsWith("#EXTINF")) {
                val a = attrs(line)
                name = line.substringAfterLast(',', "").trim().ifEmpty { a["tvg-name"] ?: "Kênh" }
                logo = a["tvg-logo"] ?: ""
                group = a["group-title"]?.ifBlank { null } ?: "Khác"
                referer = a["http-referrer"] ?: a["referrer"] ?: ""
                ua = a["http-user-agent"] ?: a["user-agent"] ?: ""
                continue
            }
            if (line.startsWith("#EXTVLCOPT", true)) {
                val v = line.substringAfter(':')
                if (v.startsWith("http-referrer=", true)) referer = v.substringAfter('=')
                if (v.startsWith("http-user-agent=", true)) ua = v.substringAfter('=')
                continue
            }
            if (line.startsWith("#")) continue
            if (!line.startsWith("http", true)) continue
            val key = "$name|$group"
            val stream = Stream(line, "", referer, ua)
            val existing = out[key]
            out[key] = existing?.copy(streams = existing.streams + stream) ?: Channel(
                id = "x" + Integer.toHexString((name + group).hashCode()),
                name = name.ifEmpty { "Kênh" },
                logo = logo,
                groups = listOf(group),
                country = "CUS",
                streams = listOf(stream),
                custom = true,
            )
            name = ""; logo = ""; group = "Khác"; referer = ""; ua = ""
        }
        return out.values.toList()
    }

    suspend fun download(url: String): List<Channel> = withContext(Dispatchers.IO) {
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.connectTimeout = 12_000
        conn.readTimeout = 30_000
        conn.instanceFollowRedirects = true
        conn.setRequestProperty("User-Agent", "SongTV-Android/${BuildConfig.VERSION_NAME}")
        val text = conn.inputStream.bufferedReader().use { it.readText() }
        parse(text)
    }
}
