package vn.songtv.app

import org.json.JSONObject

/**
 * Vị trí xem dở video Bilibili, dùng chung khoá với web: "ugc:<aid>" hoặc "ogv:<season>:<ep>".
 * Mỗi mục: {p, d, t, title, cover, author, kind, id, ep}; p = 0 là đã xem hết / không cần xem tiếp.
 */
object Resume {
    /** Id kênh của app ("bili:ugc:123", "bili:ogv:5:77") → khoá chung; null nếu không phải video Bilibili. */
    fun keyOf(channelId: String): String? {
        val p = channelId.split(":")
        if (p.firstOrNull() != "bili") return null
        return when {
            p.getOrNull(1) == "ugc" && p.size >= 3 -> "ugc:${p[2]}"
            p.getOrNull(1) == "ogv" && p.size >= 4 -> "ogv:${p[2]}:${p[3]}"
            else -> null
        }
    }

    fun map(): JSONObject = runCatching { JSONObject(Store.resumeJson) }.getOrDefault(JSONObject())

    fun get(key: String): JSONObject? = map().optJSONObject(key)?.takeIf { it.optLong("p") > 0 }

    fun save(key: String, p: Long, d: Long, ch: Channel) {
        val m = map()
        val cur = m.optJSONObject(key)
        if (cur != null && cur.optLong("p") == p && p == 0L) return
        val parts = key.split(":")
        m.put(
            key,
            JSONObject()
                .put("p", p).put("d", d).put("t", System.currentTimeMillis())
                .put("title", ch.name).put("cover", ch.logo).put("author", ch.note.substringBefore(" · "))
                .put("kind", parts[0]).put("id", parts.getOrElse(1) { "" }).put("ep", parts.getOrElse(2) { "" }),
        )
        trim(m)
        Store.resumeJson = m.toString()
        Sync.markDirty("resume")
    }

    /** Gộp từ tài khoản: mục nào sửa sau thì thắng. */
    fun merge(remote: JSONObject?) {
        if (remote == null) return
        val m = map()
        var changed = false
        for (k in remote.keys()) {
            val e = remote.optJSONObject(k) ?: continue
            val cur = m.optJSONObject(k)
            if (cur == null || e.optLong("t") > cur.optLong("t")) {
                m.put(k, e)
                changed = true
            }
        }
        if (changed) {
            trim(m)
            Store.resumeJson = m.toString()
        }
    }

    private fun trim(m: JSONObject) {
        if (m.length() <= 300) return
        val keys = m.keys().asSequence().toList().sortedByDescending { m.optJSONObject(it)?.optLong("t") ?: 0 }
        keys.drop(300).forEach { m.remove(it) }
    }

    /** Hàng "Xem tiếp": video đang xem dở, mới nhất trước. */
    fun continueList(): List<Channel> {
        val m = map()
        return m.keys().asSequence()
            .mapNotNull { k -> m.optJSONObject(k)?.let { k to it } }
            .filter { it.second.optLong("p") > 0 }
            .sortedByDescending { it.second.optLong("t") }
            .take(30)
            .mapNotNull { (_, e) -> Bili.fromResume(e) }
            .toList()
    }
}
