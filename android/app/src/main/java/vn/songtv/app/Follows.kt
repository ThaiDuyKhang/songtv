package vn.songtv.app

import org.json.JSONArray
import org.json.JSONObject

/** Kênh Bilibili theo dõi lưu trong SóngTV (không cần tài khoản Bilibili, đồng bộ qua tài khoản SóngTV). */
object Follows {
    fun list(): List<Bili.Ch> = runCatching {
        val a = JSONArray(Store.followsJson)
        (0 until a.length()).mapNotNull { i ->
            a.optJSONObject(i)?.let { Bili.Ch(it.optString("id"), it.optString("name"), it.optString("face"), "") }
        }.filter { it.id.isNotBlank() }
    }.getOrDefault(emptyList())

    fun isFollowing(id: String) = list().any { it.id == id }

    /** Trả về true nếu sau khi bấm đang theo dõi. */
    fun toggle(c: Bili.Ch): Boolean {
        val cur = list()
        val on = cur.none { it.id == c.id }
        val next = if (on) listOf(c) + cur else cur.filterNot { it.id == c.id }
        Store.followsJson = toJson(next.take(300)).toString()
        Sync.markDirty("follows")
        return on
    }

    fun toJson(l: List<Bili.Ch>) = JSONArray().apply {
        l.forEach { put(JSONObject().put("id", it.id).put("name", it.name).put("face", it.face)) }
    }

    fun setFromRemote(a: JSONArray?) {
        Store.followsJson = (a ?: JSONArray()).toString()
    }
}
