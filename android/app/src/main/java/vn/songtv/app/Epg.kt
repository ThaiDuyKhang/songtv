package vn.songtv.app

import android.net.Uri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/** Lịch phát sóng (EPG) qua cầu nối (/epg/...). Khớp theo mã kênh + tên kênh của AnTV. */
object Epg {
    data class Prog(val start: Long, val stop: Long, val title: String, val desc: String, val cat: String)
    data class NowNext(val now: Prog?, val next: Prog?)

    val enabled get() = Store.biliBridge.isNotBlank() && Site.info.epg

    private fun base() = Store.biliBridge.trimEnd('/')

    private fun tzOffMin() = TimeZone.getDefault().getOffset(System.currentTimeMillis()) / 60000

    private suspend fun call(path: String): JSONObject = withContext(Dispatchers.IO) {
        if (base().isBlank()) throw IllegalStateException("Chưa có địa chỉ cầu nối")
        val conn = URL("${base()}/epg/$path").openConnection() as HttpURLConnection
        try {
            conn.connectTimeout = 12_000
            conn.readTimeout = 30_000
            conn.setRequestProperty("Accept", "application/json")
            val ok = conn.responseCode in 200..299
            val text = (if (ok) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            val json = runCatching { JSONObject(text) }.getOrNull() ?: throw IllegalStateException("Cầu nối trả về dữ liệu lạ (HTTP ${conn.responseCode})")
            if (!ok || json.optInt("code", -1) != 0) throw IllegalStateException(json.optString("message").ifBlank { "Lỗi EPG" })
            json.optJSONObject("data") ?: JSONObject()
        } finally {
            conn.disconnect()
        }
    }

    private fun prog(o: JSONObject?) = o?.let { Prog(it.optLong("start"), it.optLong("stop"), it.optString("title"), it.optString("desc"), it.optString("cat")) }

    /** Đang chiếu + kế tiếp cho nhiều kênh một lần. Trả Map theo mã kênh. */
    suspend fun now(channels: List<Channel>): Map<String, NowNext> {
        if (channels.isEmpty()) return emptyMap()
        val ids = channels.joinToString(",") { it.id }
        val names = channels.joinToString("|") { it.name }
        val d = call("now?ids=${Uri.encode(ids)}&names=${Uri.encode(names)}")
        val out = HashMap<String, NowNext>()
        for (ch in channels) {
            val o = d.optJSONObject(ch.id) ?: continue
            out[ch.id] = NowNext(prog(o.optJSONObject("now")), prog(o.optJSONObject("next")))
        }
        return out
    }

    /** Số ngày có lịch tính từ hôm nay (1..4), đọc maxStart từ /epg/status. */
    suspend fun dayCount(): Int {
        val d = runCatching { call("status") }.getOrNull() ?: return 1
        val maxStart = d.optLong("maxStart")
        if (maxStart <= 0L) return 1
        val c0 = Calendar.getInstance().apply { set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0) }
        val cn = Calendar.getInstance().apply { timeInMillis = maxStart; set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0) }
        val diff = ((cn.timeInMillis - c0.timeInMillis) / 86400000L).toInt()
        return diff.coerceIn(0, 3) + 1
    }

    /** Lịch cả ngày của một kênh. date = YYYY-MM-DD theo giờ máy. */
    suspend fun day(ch: Channel, date: String): List<Prog> {
        val d = call("day?id=${Uri.encode(ch.id)}&name=${Uri.encode(ch.name)}&date=$date&tzoff=${tzOffMin()}")
        val a = d.optJSONArray("items") ?: return emptyList()
        return (0 until a.length()).mapNotNull { prog(a.optJSONObject(it)) }
    }

    private val clock = SimpleDateFormat("HH:mm", Locale.getDefault())
    fun hhmm(ms: Long): String = clock.format(Date(ms))
    private val full = SimpleDateFormat("HH:mm dd/MM/yyyy", Locale.getDefault())
    fun dateFull(ms: Long): String = full.format(Date(ms))

    /** YYYY-MM-DD cho hôm nay + offset ngày */
    fun dayKey(offsetDays: Int): String {
        val c = Calendar.getInstance()
        c.add(Calendar.DAY_OF_YEAR, offsetDays)
        return SimpleDateFormat("yyyy-MM-dd", Locale.US).format(c.time)
    }

    fun dayLabel(offsetDays: Int): String = when (offsetDays) {
        0 -> "Hôm nay"
        1 -> "Ngày mai"
        else -> {
            val c = Calendar.getInstance(); c.add(Calendar.DAY_OF_YEAR, offsetDays)
            SimpleDateFormat("EEE dd/MM", Locale("vi")).format(c.time)
        }
    }
}
