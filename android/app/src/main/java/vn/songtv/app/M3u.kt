package vn.songtv.app

import org.json.JSONArray
import org.json.JSONObject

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
        for (raw in text.lineSequence()) {
            val line = raw.trim()
            if (line.isEmpty()) continue
            if (line.startsWith("#EXTINF")) {
                val a = attrs(line)
                name = line.substringAfter(',', "").trim().ifEmpty { a["tvg-name"] ?: "Kênh" }
                logo = a["tvg-logo"] ?: ""
                group = a["group-title"] ?: "Khác"
                continue
            }
            if (line.startsWith("#")) continue
            if (!line.startsWith("http", true)) continue
            val key = "$name|$group"
            val existing = out[key]
            val stream = Stream(line, "")
            if (existing != null) {
                out[key] = existing.copy(streams = existing.streams + stream)
            } else {
                out[key] = Channel(
                    id = "x" + Integer.toHexString((name + line).hashCode()),
                    name = name.ifEmpty { "Kênh" },
                    logo = logo,
                    groups = listOf(group),
                    country = "CUS",
                    streams = listOf(stream),
                    nsfw = false,
                    custom = true,
                )
            }
            name = ""
            logo = ""
            group = "Khác"
        }
        return out.values.toList()
    }

    fun toJson(list: List<Channel>): String {
        val arr = JSONArray()
        for (c in list) {
            val o = JSONObject()
            o.put("id", c.id)
            o.put("n", c.name)
            o.put("l", c.logo)
            val g = JSONArray(); c.groups.forEach { g.put(it) }; o.put("g", g)
            o.put("c", c.country)
            val s = JSONArray()
            c.streams.forEach { st -> s.put(JSONObject().put("u", st.url).put("q", st.quality)) }
            o.put("s", s)
            o.put("x", if (c.nsfw) 1 else 0)
            arr.put(o)
        }
        return arr.toString()
    }

    fun fromJson(text: String): List<Channel> {
        if (text.isBlank()) return emptyList()
        return runCatching {
            val arr = JSONArray(text)
            (0 until arr.length()).mapNotNull { i ->
                val o = arr.getJSONObject(i)
                val s = o.optJSONArray("s") ?: JSONArray()
                val streams = (0 until s.length()).map { k ->
                    val so = s.getJSONObject(k)
                    Stream(so.optString("u"), so.optString("q"))
                }
                val g = o.optJSONArray("g") ?: JSONArray()
                Channel(
                    id = o.optString("id"),
                    name = o.optString("n"),
                    logo = o.optString("l"),
                    groups = (0 until g.length()).map { k -> g.optString(k) },
                    country = o.optString("c", "CUS"),
                    streams = streams,
                    nsfw = o.optInt("x") == 1,
                    custom = true,
                )
            }
        }.getOrDefault(emptyList())
    }
}
