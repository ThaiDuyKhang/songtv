package vn.songtv.app

import android.os.Handler
import android.os.Looper
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.appcompat.view.ContextThemeWrapper
import androidx.lifecycle.lifecycleScope
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Tài khoản SóngTV (lưu trên cầu nối, không phụ thuộc tài khoản Bilibili): đồng bộ yêu thích, đã xem,
 * video Bilibili đang xem dở, kênh Bilibili theo dõi, thứ tự giao diện giữa web / điện thoại / TV.
 * Mỗi khoá có thời điểm sửa; bên sửa sau thắng (riêng "resume" gộp từng video). Cùng giao thức với web.
 */
object Sync {
    private val KEYS = listOf("fav", "recent", "resume", "follows", "layout.app", "profile", "bfav", "pdresume")
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val main = Handler(Looper.getMainLooper())
    private val lock = Mutex()
    private val dirty = HashSet<String>()
    private var applying = false

    /** Gọi khi dữ liệu nhận từ tài khoản đã được áp dụng (để vẽ lại giao diện). */
    var onChanged: (() -> Unit)? = null
    var lastSync = 0L; private set
    var lastError = ""; private set

    val loggedIn get() = Store.accToken.isNotBlank()

    private val pushRun = Runnable { scope.launch { push() } }

    fun markDirty(key: String) {
        if (applying) return
        Store.setSyncTime(key, System.currentTimeMillis())
        if (!loggedIn) return
        synchronized(dirty) { dirty.add(key) }
        main.removeCallbacks(pushRun)
        main.postDelayed(pushRun, 2500)
    }

    /** Video Bilibili đã thích → dạng gửi đi giống web lib/biliFav.ts: {kind, id, ep, title, cover, author, t}. */
    private fun biliToWire(c: Channel): JSONObject? {
        val p = c.id.split(":")
        if (p.size < 3) return null
        return JSONObject().put("kind", p[1]).put("id", p[2]).put("ep", p.getOrNull(3) ?: "")
            .put("title", c.name).put("cover", c.logo).put("author", c.note.substringBefore(" · ")).put("t", System.currentTimeMillis())
    }

    // ------------------------------------------------------------ dữ liệu cục bộ ↔ dạng gửi đi (giống web)
    private fun chanToWire(c: Channel) = JSONObject()
        .put("id", c.id).put("n", c.name).put("l", c.logo)
        .put("g", JSONArray().apply { c.groups.forEach { put(it) } }).put("c", c.country)
        .put("s", JSONArray().apply { c.streams.forEach { put(JSONObject().put("u", it.url).put("q", it.quality).put("r", it.referer).put("a", it.userAgent)) } })
        .put("w", "").put("x", if (c.nsfw) 1 else 0).put("o", 0).apply { if (c.custom) put("custom", true) }

    private fun wireToChan(o: JSONObject): Channel? {
        val s = o.optJSONArray("s") ?: return null
        val streams = (0 until s.length()).mapNotNull { i ->
            s.optJSONObject(i)?.let { Stream(it.optString("u"), it.optString("q"), it.optString("r"), it.optString("a")) }
        }.filter { it.url.startsWith("http") }
        if (streams.isEmpty()) return null
        val g = o.optJSONArray("g") ?: JSONArray()
        return Channel(
            id = o.optString("id"), name = o.optString("n"), logo = o.optString("l"),
            groups = (0 until g.length()).map { g.optString(it) }, country = o.optString("c"),
            streams = streams, nsfw = o.optInt("x") == 1, custom = o.optBoolean("custom") || o.optString("c") == "CUS",
        )
    }

    /** Video Bilibili trong yêu thích / đã xem chỉ giữ trên máy (web không phát được dạng này). */
    private fun appOnly(c: Channel) = Bili.isBili(c) || Pine.isPine(c)
    private fun tvOnly(l: List<Channel>) = l.filterNot(::appOnly)

    private fun local(key: String): Any = when (key) {
        "fav" -> JSONArray().apply { tvOnly(Store.favorites).forEach { put(chanToWire(it)) } }
        "recent" -> JSONArray().apply { tvOnly(Store.recent).forEach { put(chanToWire(it)) } }
        "resume" -> Resume.map()
        "pdresume" -> Pine.resumeMap()
        "follows" -> JSONArray(Store.followsJson)
        "profile" -> runCatching { JSONObject(Store.profileJson) }.getOrDefault(JSONObject())
        "bfav" -> JSONArray().apply { Store.favorites.filter { Bili.isBili(it) }.mapNotNull(::biliToWire).forEach { put(it) } }
        else -> JSONObject().apply { Layout.KEYS.forEach { put(it, Store.layoutRaw(it)) } }
    }

    private fun apply(items: JSONObject) {
        var profileChanged = false
        applying = true
        try {
            for (k in KEYS) {
                val it = items.optJSONObject(k) ?: continue
                val t = it.optLong("t")
                if (k == "resume") {
                    Resume.merge(it.optJSONObject("v"))
                    if (t > Store.syncTime(k)) Store.setSyncTime(k, t)
                    continue
                }
                if (k == "pdresume") {
                    Pine.merge(it.optJSONObject("v"))
                    if (t > Store.syncTime(k)) Store.setSyncTime(k, t)
                    continue
                }
                if (t <= Store.syncTime(k)) continue
                when (k) {
                    "fav" -> {
                        val tv = it.optJSONArray("v")?.let { a -> (0 until a.length()).mapNotNull { i -> a.optJSONObject(i)?.let(::wireToChan) } } ?: emptyList()
                        Store.setFavorites(tv + Store.favorites.filter(::appOnly))
                    }
                    "recent" -> {
                        val tv = it.optJSONArray("v")?.let { a -> (0 until a.length()).mapNotNull { i -> a.optJSONObject(i)?.let(::wireToChan) } } ?: emptyList()
                        Store.setRecent((tv + Store.recent.filter(::appOnly)).take(40))
                    }
                    "follows" -> Follows.setFromRemote(it.optJSONArray("v"))
                    "layout.app" -> it.optJSONObject("v")?.let { o -> Layout.KEYS.forEach { key -> Store.setLayoutRaw(key, o.optString(key)) } }
                    "bfav" -> {
                        val bl = it.optJSONArray("v")?.let { a -> (0 until a.length()).mapNotNull { i -> a.optJSONObject(i)?.let { o -> Bili.card(o) } } } ?: emptyList()
                        Store.setFavorites(Store.favorites.filterNot { c -> Bili.isBili(c) } + bl)
                    }
                    "profile" -> {
                        Store.profileJson = (it.optJSONObject("v") ?: JSONObject()).toString()
                        profileChanged = true
                    }
                }
                Store.setSyncTime(k, t)
            }
        } finally {
            applying = false
        }
        // ảnh đại diện từ máy khác → vẽ lại thanh trên (giao diện ở luồng chính)
        if (profileChanged) main.post { Site.notifyChanged() }
        onChanged?.invoke()
    }

    // ------------------------------------------------------------ gọi cầu nối
    /** Lỗi 401 (cầu nối báo hết phiên) — thử lại 1 lần rồi mới đăng xuất. */
    private class Unauthorized(msg: String) : Exception(msg)

    private suspend fun call(path: String, body: JSONObject? = null): JSONObject =
        try {
            callOnce(path, body)
        } catch (e: Unauthorized) {
            // cầu nối vừa cập nhật / khởi động lại có thể trả 401 nhầm trong vài giây → chờ rồi thử lại trước khi đăng xuất
            kotlinx.coroutines.delay(3000)
            try {
                callOnce(path, body)
            } catch (e2: Unauthorized) {
                Store.accToken = ""
                Store.accUser = ""
                throw Exception(e2.message)
            }
        }

    private suspend fun callOnce(path: String, body: JSONObject? = null): JSONObject = withContext(Dispatchers.IO) {
        val base = Store.biliBridge.trimEnd('/')
        if (base.isBlank()) throw Exception("Chưa có địa chỉ cầu nối (Cài đặt → Cầu nối Bilibili)")
        val conn = URL("$base/acc/$path").openConnection() as HttpURLConnection
        try {
            conn.connectTimeout = 12_000
            conn.readTimeout = 30_000
            conn.setRequestProperty("Accept", "application/json")
            if (Store.accToken.isNotBlank()) conn.setRequestProperty("Authorization", "Bearer ${Store.accToken}")
            if (body != null) {
                conn.requestMethod = "POST"
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/json")
                conn.outputStream.use { it.write(body.toString().toByteArray()) }
            }
            val code = conn.responseCode
            val text = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            val j = runCatching { JSONObject(text) }.getOrNull()
                ?: throw Exception(if (code == 404) "Cầu nối chưa có tính năng tài khoản — cập nhật cầu nối trên VPS" else "Lỗi HTTP $code")
            if (j.optInt("code", -1) != 0) {
                if (code == 401 && path != "login" && path != "register" && Store.accToken.isNotBlank()) throw Unauthorized(j.optString("message", "Phiên đăng nhập đã hết"))
                throw Exception(j.optString("message", "Lỗi"))
            }
            j.optJSONObject("data") ?: JSONObject()
        } finally {
            conn.disconnect()
        }
    }

    suspend fun push(all: Boolean = false) = lock.withLock {
        if (!loggedIn) return@withLock
        val keys = if (all) KEYS else synchronized(dirty) { dirty.toList().also { dirty.clear() } }
        if (keys.isEmpty()) return@withLock
        val items = JSONObject()
        keys.forEach { k -> items.put(k, JSONObject().put("v", local(k)).put("t", Store.syncTime(k).coerceAtLeast(1))) }
        runCatching { call("state", JSONObject().put("items", items)) }
            .onSuccess { d ->
                d.optJSONObject("items")?.let(::apply)
                lastSync = System.currentTimeMillis()
                lastError = ""
            }
            .onFailure { e ->
                synchronized(dirty) { dirty.addAll(keys) }
                lastError = e.message ?: "Lỗi đồng bộ"
            }
    }

    /** Lấy dữ liệu từ tài khoản về, rồi gửi phần máy này sửa sau. */
    suspend fun syncNow() {
        if (!loggedIn) return
        val d = runCatching { call("state") }.getOrElse {
            lastError = it.message ?: "Lỗi đồng bộ"
            return
        }
        val items = d.optJSONObject("items") ?: JSONObject()
        apply(items)
        synchronized(dirty) {
            for (k in KEYS) {
                val remote = items.optJSONObject(k)
                if (k == "resume" || remote == null || Store.syncTime(k) > remote.optLong("t")) dirty.add(k)
            }
        }
        push()
    }

    fun syncInBackground() {
        if (loggedIn) scope.launch { syncNow() }
    }

    suspend fun signIn(username: String, password: String, create: Boolean) {
        val d = call(if (create) "register" else "login", JSONObject().put("username", username).put("password", password))
        Store.accToken = d.optString("token")
        Store.accUser = d.optString("username")
        syncNow()
        // tài khoản mới: gán ảnh đại diện mặc định (giống web)
        if (create && !Store.profileJson.contains("avatar")) Avatars.set(Avatars.default(Store.accUser))
        Site.refresh()
        Site.notifyChanged()
    }

    suspend fun signOut() {
        runCatching { call("logout", JSONObject()) }
        Store.accToken = ""
        Store.accUser = ""
        // ảnh đại diện thuộc tài khoản: bỏ ở máy này
        Store.profileJson = "{}"
        Store.setSyncTime("profile", 0)
        Site.dropAdmin()
    }

    /** Hộp thoại đăng nhập / tạo tài khoản (dùng cho cả điện thoại và TV). */
    fun loginDialog(act: ComponentActivity, onDone: () -> Unit) {
        val ctx = ContextThemeWrapper(act, R.style.Theme_SongTV)
        val dp = act.resources.displayMetrics.density
        val col = LinearLayout(ctx)
        col.orientation = LinearLayout.VERTICAL
        col.setPadding((22 * dp).toInt(), (4 * dp).toInt(), (22 * dp).toInt(), 0)
        val user = EditText(ctx).apply {
            hint = "Tên đăng nhập"
            setSingleLine(true)
            inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD
        }
        val pass = EditText(ctx).apply {
            hint = "Mật khẩu (tối thiểu 6 ký tự)"
            setSingleLine(true)
            inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD
        }
        col.addView(user)
        col.addView(pass)
        val dialog = MaterialAlertDialogBuilder(ctx)
            .setTitle("Tài khoản ${Site.brand}")
            .setMessage("Lưu yêu thích, video đang xem dở, kênh Bilibili theo dõi. Đăng nhập cùng tài khoản trên web / TV là xem tiếp được.")
            .setView(col)
            .setPositiveButton("Đăng nhập", null)
            .setNeutralButton("Tạo tài khoản", null)
            .setNegativeButton("Huỷ", null)
            .show()
        fun go(create: Boolean) {
            val u = user.text.toString().trim()
            val p = pass.text.toString()
            if (u.isEmpty() || p.isEmpty()) return
            act.lifecycleScope.launch {
                runCatching { signIn(u, p, create) }
                    .onSuccess {
                        Toast.makeText(act, "Đã đăng nhập: ${Store.accUser}", Toast.LENGTH_SHORT).show()
                        dialog.dismiss()
                        onDone()
                    }
                    .onFailure { Toast.makeText(act, it.message ?: "Không đăng nhập được", Toast.LENGTH_LONG).show() }
            }
        }
        dialog.getButton(android.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener { go(false) }
        dialog.getButton(android.app.AlertDialog.BUTTON_NEUTRAL).setOnClickListener { go(true) }
    }

    /** Đã đăng nhập: hỏi đồng bộ ngay hay đăng xuất. */
    fun accountDialog(act: ComponentActivity, onDone: () -> Unit) {
        val ctx = ContextThemeWrapper(act, R.style.Theme_SongTV)
        val status = when {
            lastError.isNotBlank() -> "Lỗi đồng bộ gần nhất: $lastError"
            lastSync > 0 -> "Đồng bộ lần cuối: ${java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.getDefault()).format(java.util.Date(lastSync))}"
            else -> "Đồng bộ tự động khi có thay đổi."
        }
        MaterialAlertDialogBuilder(ctx)
            .setTitle(Store.accUser)
            .setMessage(status)
            .setPositiveButton("Đồng bộ ngay") { _, _ ->
                act.lifecycleScope.launch {
                    syncNow()
                    Toast.makeText(act, if (lastError.isBlank()) "Đã đồng bộ" else lastError, Toast.LENGTH_SHORT).show()
                    onDone()
                }
            }
            .setNeutralButton("Đăng xuất") { _, _ ->
                act.lifecycleScope.launch {
                    signOut()
                    onDone()
                }
            }
            .setNegativeButton("Đóng", null)
            .show()
    }
}
