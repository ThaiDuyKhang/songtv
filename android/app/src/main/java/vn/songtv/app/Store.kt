package vn.songtv.app

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/** Dữ liệu lưu trên máy: yêu thích, đã xem, playlist riêng, nguồn phát tốt, cài đặt. */
object Store {
    const val DEFAULT_BASE = "https://tv.thaiduykhang.com"
    const val RELEASES_URL = "https://github.com/ThaiDuyKhang/songtv/releases"

    private lateinit var prefs: SharedPreferences

    var favorites: List<Channel> = emptyList(); private set
    var recent: List<Channel> = emptyList(); private set
    var custom: List<Channel> = emptyList(); private set

    fun init(ctx: Context) {
        if (::prefs.isInitialized) return
        prefs = ctx.applicationContext.getSharedPreferences("songtv", Context.MODE_PRIVATE)
        favorites = fromJson(prefs.getString("fav", "") ?: "")
        recent = fromJson(prefs.getString("recent", "") ?: "")
        custom = fromJson(prefs.getString("custom", "") ?: "").map { it.copy(custom = true, country = "CUS") }
    }

    // ---------------- Yêu thích / đã xem / playlist ----------------
    fun isFav(id: String) = favorites.any { it.id == id }

    /** Trả về true nếu sau khi bấm kênh đang nằm trong yêu thích. */
    fun toggleFav(ch: Channel): Boolean {
        val exists = isFav(ch.id)
        favorites = if (exists) favorites.filterNot { it.id == ch.id } else listOf(ch) + favorites
        prefs.edit().putString("fav", toJson(favorites)).apply()
        // video Bilibili đồng bộ riêng (khoá "bfav", dùng chung với web)
        Sync.markDirty(if (Bili.isBili(ch)) "bfav" else "fav")
        return !exists
    }

    fun addRecent(ch: Channel) {
        recent = (listOf(ch) + recent.filterNot { it.id == ch.id }).take(40)
        prefs.edit().putString("recent", toJson(recent)).apply()
        Sync.markDirty("recent")
    }

    /** Thay cả danh sách (khi nhận từ tài khoản SóngTV). */
    fun setFavorites(list: List<Channel>) {
        favorites = list.take(400)
        prefs.edit().putString("fav", toJson(favorites)).apply()
    }

    fun setRecent(list: List<Channel>) {
        recent = list.take(40)
        prefs.edit().putString("recent", toJson(recent)).apply()
    }

    // ---------------- Tài khoản SóngTV / đồng bộ ----------------
    var accToken: String
        get() = prefs.getString("acc_token", "") ?: ""
        set(v) = prefs.edit().putString("acc_token", v).apply()
    var accUser: String
        get() = prefs.getString("acc_user", "") ?: ""
        set(v) = prefs.edit().putString("acc_user", v).apply()
    fun syncTime(key: String) = prefs.getLong("sync_t_$key", 0L)
    fun setSyncTime(key: String, t: Long) = prefs.edit().putLong("sync_t_$key", t).apply()

    /** Hồ sơ tài khoản (ảnh đại diện) — đồng bộ khoá "profile", dùng chung với web. */
    var profileJson: String
        get() = prefs.getString("profile", "{}") ?: "{}"
        set(v) = prefs.edit().putString("profile", v).apply()

    /** Thương hiệu / quyền quản trị lấy từ cầu nối (xem Site.kt). */
    var siteJson: String
        get() = prefs.getString("site", "{}") ?: "{}"
        set(v) = prefs.edit().putString("site", v).apply()

    /** Kênh Bilibili theo dõi lưu trong SóngTV: JSON [{id, name, face}]. */
    var followsJson: String
        get() = prefs.getString("follows", "[]") ?: "[]"
        set(v) = prefs.edit().putString("follows", v).apply()

    /** Vị trí xem dở video Bilibili (dùng chung khoá với web): JSON {key: {p,d,t,title,cover,author,kind,id,ep}}. */
    var resumeJson: String
        get() = prefs.getString("resume_map", "{}") ?: "{}"
        set(v) = prefs.edit().putString("resume_map", v).apply()

    /** Phim ngắn PineDrama đang xem (chung định dạng với web): {id:{id,title,cover,episodes,ep,p,t}}. */
    var pdResumeJson: String
        get() = prefs.getString("pd_resume", "{}") ?: "{}"
        set(v) = prefs.edit().putString("pd_resume", v).apply()

    fun clearRecent() {
        recent = emptyList()
        prefs.edit().remove("recent").apply()
    }

    fun addCustom(list: List<Channel>): Int {
        val ids = custom.map { it.id }.toSet()
        val fresh = list.filterNot { it.id in ids }
        custom = (fresh + custom).take(5000)
        prefs.edit().putString("custom", toJson(custom)).apply()
        return fresh.size
    }

    fun clearCustom() {
        custom = emptyList()
        prefs.edit().remove("custom").apply()
    }

    // ---------------- Nguồn phát tốt (để lần sau mở nhanh) ----------------
    fun goodUrl(channelId: String): String? = prefs.getString("good_$channelId", null)
    /** Vị trí đang xem dở (ms) của video có độ dài; 0 = chưa xem / đã xem hết. */
    fun resumePos(id: String): Long {
        Resume.keyOf(id)?.let { return Resume.get(it)?.optLong("p") ?: 0L }
        return prefs.getLong("pos_$id", 0L)
    }

    fun saveResumePos(id: String, posMs: Long, durMs: Long, ch: Channel? = null) {
        // gần hết (còn < 30 giây hoặc > 97%) hay mới xem < 10 giây thì coi như không cần xem tiếp
        val done = durMs > 0 && (durMs - posMs < 30_000 || posMs > durMs * 0.97)
        val p = if (posMs < 10_000 || done) 0L else posMs
        // phim ngắn: nhớ tập đang xem (kể cả đã xem hết tập, để lần sau mở đúng tập)
        if (id.startsWith("pd:")) {
            if (ch != null) Pine.save(ch, if (done) 0L else posMs)
            return
        }
        // video Bilibili: lưu chung khoá với web để đổi thiết bị vẫn xem tiếp
        Resume.keyOf(id)?.let { key ->
            if (ch != null) Resume.save(key, p, durMs, ch)
            return
        }
        val e = prefs.edit()
        if (p == 0L) e.remove("pos_$id") else e.putLong("pos_$id", p)
        e.apply()
    }

    fun setGoodUrl(channelId: String, url: String) = prefs.edit().putString("good_$channelId", url).apply()

    // ---------------- Cài đặt ----------------
    var dataBase: String
        get() = prefs.getString("base", DEFAULT_BASE)?.takeIf { it.isNotBlank() } ?: DEFAULT_BASE
        set(v) = prefs.edit().putString("base", v.trim().trimEnd('/')).apply()

    /** Giới hạn độ phân giải: 0 = tự động, hoặc 1080 / 720 / 480. */
    var maxHeight: Int
        get() = prefs.getInt("max_h", 0)
        set(v) = prefs.edit().putInt("max_h", v).apply()

    var autoNext: Boolean
        get() = prefs.getBoolean("auto_next", true)
        set(v) = prefs.edit().putBoolean("auto_next", v).apply()

    var autoPip: Boolean
        get() = prefs.getBoolean("auto_pip", true)
        set(v) = prefs.edit().putBoolean("auto_pip", v).apply()

    /** Kênh 18+ luôn ẩn (đã bỏ cài đặt). */
    val showNsfw: Boolean get() = false

    var startFullscreen: Boolean
        get() = prefs.getBoolean("start_full", false)
        set(v) = prefs.edit().putBoolean("start_full", v).apply()

    /** Địa chỉ cầu nối Bilibili (web/bilibili-bridge). Trống = tắt phần Bilibili. */
    var biliBridge: String
        get() = prefs.getString("bili_bridge", null) ?: Bili.DEFAULT_BRIDGE
        set(v) = prefs.edit().putString("bili_bridge", v.trim().trimEnd('/')).apply()

    /** Mã phiên với cầu nối (32 ký tự hex) — cầu nối giữ cookie đăng nhập theo mã này. */
    var biliSid: String
        get() = prefs.getString("bili_sid", null)?.takeIf { it.length == 32 } ?: run {
            val b = ByteArray(16).also { java.security.SecureRandom().nextBytes(it) }
            val sid = b.joinToString("") { "%02x".format(it) }
            prefs.edit().putString("bili_sid", sid).apply()
            sid
        }
        set(v) = prefs.edit().putString("bili_sid", v).apply()

    // ---------------- Giao diện ----------------
    /** Điện thoại: mở app vào tab nào (home | bili | browse | library). */
    var startTab: String
        get() = prefs.getString("ui_start", "home") ?: "home"
        set(v) = prefs.edit().putString("ui_start", v).apply()

    /** Điện thoại: cỡ thẻ kênh trong lưới — 0 nhỏ, 1 vừa, 2 lớn. */
    var cardSize: Int
        get() = prefs.getInt("ui_card", 1)
        set(v) = prefs.edit().putInt("ui_card", v).apply()

    /** Video Bilibili: ưu tiên tải thẳng CDN Bilibili (mặc định tắt = qua cầu nối, giống web, thường nhanh và ổn định hơn). */
    var biliDirect: Boolean
        get() = prefs.getBoolean("bili_direct", false)
        set(v) = prefs.edit().putBoolean("bili_direct", v).apply()

    /** Hiện "N nguồn" trên thẻ kênh. */
    var showSources: Boolean
        get() = prefs.getBoolean("ui_sources", true)
        set(v) = prefs.edit().putBoolean("ui_sources", v).apply()

    /** TV: màu nhấn, nền, cỡ giao diện (chỉ số trong danh sách của TvTheme), mở app vào màn hình nào. */
    var tvAccent: Int
        get() = prefs.getInt("tv_accent", 0)
        set(v) = prefs.edit().putInt("tv_accent", v).apply()
    var tvBg: Int
        get() = prefs.getInt("tv_bg", 0)
        set(v) = prefs.edit().putInt("tv_bg", v).apply()
    var tvScale: Int
        get() = prefs.getInt("tv_scale", 1)
        set(v) = prefs.edit().putInt("tv_scale", v).apply()
    var tvStart: String
        get() = prefs.getString("tv_start", "home") ?: "home"
        set(v) = prefs.edit().putString("tv_start", v).apply()

    fun layoutRaw(key: String): String = prefs.getString("layout_$key", "") ?: ""
    fun setLayoutRaw(key: String, v: String) = prefs.edit().putString("layout_$key", v).apply()

    var lastCountry: String
        get() = prefs.getString("last_country", "VN") ?: "VN"
        set(v) = prefs.edit().putString("last_country", v).apply()

    // ---------------- JSON (giữ định dạng cũ để không mất dữ liệu bản trước) ----------------
    fun toJson(list: List<Channel>): String {
        val arr = JSONArray()
        for (c in list) {
            val s = JSONArray()
            c.streams.forEach { st ->
                s.put(JSONObject().put("u", st.url).put("q", st.quality).put("r", st.referer).put("a", st.userAgent))
            }
            val g = JSONArray()
            c.groups.forEach { g.put(it) }
            arr.put(
                JSONObject()
                    .put("id", c.id).put("n", c.name).put("l", c.logo).put("g", g).put("c", c.country)
                    .put("s", s).put("x", if (c.nsfw) 1 else 0).put("m", if (c.custom) 1 else 0).put("o", c.note),
            )
        }
        return arr.toString()
    }

    fun fromJson(text: String): List<Channel> {
        if (text.isBlank()) return emptyList()
        return runCatching {
            val arr = JSONArray(text)
            (0 until arr.length()).mapNotNull { i ->
                val o = arr.optJSONObject(i) ?: return@mapNotNull null
                val s = o.optJSONArray("s") ?: JSONArray()
                val streams = (0 until s.length()).mapNotNull { k ->
                    val so = s.optJSONObject(k) ?: return@mapNotNull null
                    Stream(so.optString("u"), so.optString("q"), so.optString("r"), so.optString("a"))
                }.filter { it.url.startsWith("http") }
                if (streams.isEmpty()) return@mapNotNull null
                val g = o.optJSONArray("g") ?: JSONArray()
                Channel(
                    id = o.optString("id"),
                    name = o.optString("n"),
                    logo = o.optString("l"),
                    groups = (0 until g.length()).map { k -> g.optString(k) },
                    country = o.optString("c", ""),
                    streams = streams,
                    nsfw = o.optInt("x") == 1,
                    custom = o.optInt("m") == 1 || o.optString("c") == "CUS",
                    note = o.optString("o", ""),
                )
            }
        }.getOrDefault(emptyList())
    }
}
