package vn.songtv.app

import org.json.JSONObject

/** Ảnh đại diện hoạt hình — cùng bộ và cùng cách chọn mặc định với web (khoá đồng bộ "profile"). */
object Avatars {
    val ALL = listOf(
        "cat" to "Mèo", "dog" to "Cún", "bear" to "Gấu", "panda" to "Gấu trúc", "fox" to "Cáo", "rabbit" to "Thỏ",
        "frog" to "Ếch", "penguin" to "Cánh cụt", "tiger" to "Hổ", "koala" to "Koala", "pig" to "Heo", "owl" to "Cú",
    )

    fun res(id: String): Int = when (id) {
        "dog" -> R.drawable.av_dog
        "bear" -> R.drawable.av_bear
        "panda" -> R.drawable.av_panda
        "fox" -> R.drawable.av_fox
        "rabbit" -> R.drawable.av_rabbit
        "frog" -> R.drawable.av_frog
        "penguin" -> R.drawable.av_penguin
        "tiger" -> R.drawable.av_tiger
        "koala" -> R.drawable.av_koala
        "pig" -> R.drawable.av_pig
        "owl" -> R.drawable.av_owl
        else -> R.drawable.av_cat
    }

    /** Giống defaultAvatar() trên web: băm tên đăng nhập. */
    fun default(user: String): String {
        var h = 0L
        for (c in user) h = (h * 31 + c.code) and 0xffffffffL
        return ALL[(h % ALL.size).toInt()].first
    }

    /** Ảnh đang dùng của tài khoản đăng nhập. */
    fun current(): String {
        val id = runCatching { JSONObject(Store.profileJson).optString("avatar") }.getOrDefault("")
        return if (ALL.any { it.first == id }) id else default(Store.accUser)
    }

    fun set(id: String) {
        Store.profileJson = runCatching { JSONObject(Store.profileJson) }.getOrDefault(JSONObject()).put("avatar", id).toString()
        Sync.markDirty("profile")
        Site.notifyChanged()
    }
}
