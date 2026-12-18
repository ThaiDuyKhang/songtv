package vn.songtv.app

import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope

/**
 * Hero trang chủ kiểu Netflix (giống web HeroCarousel): xen kẽ phim / anime mới từ Bilibili và kênh Việt Nam lớn,
 * tự chuyển mỗi 8 giây. Dùng chung cho điện thoại (HomeTab) và Android TV (HomeScreen).
 */
object Hero {
    const val DURATION_MS = 8000L

    private val NATIONAL = listOf(
        Regex("^VTV ?1\\b", RegexOption.IGNORE_CASE), Regex("^HTV ?7\\b", RegexOption.IGNORE_CASE),
        Regex("^VTV ?3\\b", RegexOption.IGNORE_CASE), Regex("^HTV ?9\\b", RegexOption.IGNORE_CASE),
        Regex("^VTV ?6\\b|^VTV ?Cần Thơ", RegexOption.IGNORE_CASE), Regex("^VTV ?2\\b", RegexOption.IGNORE_CASE),
        Regex("^HTV ?2\\b", RegexOption.IGNORE_CASE), Regex("^THVL ?1\\b|^Vĩnh Long ?1|^Vinh Long TV ?1", RegexOption.IGNORE_CASE),
        Regex("^VTC ?1\\b", RegexOption.IGNORE_CASE),
    )

    /** Kênh quốc gia trước (theo thứ tự trên), thiếu thì lấy kênh nhiều nguồn nhất. */
    fun channels(vn: List<Channel>, n: Int = 4): List<Channel> {
        val out = ArrayList<Channel>()
        for (rx in NATIONAL) {
            vn.firstOrNull { rx.containsMatchIn(it.name) && it !in out }?.let(out::add)
            if (out.size >= n) return out
        }
        for (c in vn.sortedByDescending { it.streams.size }) {
            if (out.size >= n) break
            if (c !in out && c.logo.isNotBlank()) out.add(c)
        }
        return out
    }

    /** Phim / anime mới cập nhật + phim lồng tiếng (bỏ trùng, có ảnh bìa). */
    suspend fun bili(): List<Channel> = coroutineScope {
        val a = async { runCatching { Bili.row("timeline") }.getOrDefault(emptyList()) }
        val b = async { runCatching { Bili.row("kw:lồng tiếng") }.getOrDefault(emptyList()) }
        val seen = HashSet<String>()
        val take = { l: List<Channel>, n: Int -> l.filter { it.logo.isNotBlank() && seen.add(it.id) }.take(n) }
        take(a.await(), 4) + take(b.await(), 3)
    }

    /** Xen kẽ: phim, kênh, phim, kênh… */
    fun mix(vn: List<Channel>, bili: List<Channel>): List<Channel> {
        val tv = channels(vn)
        val out = ArrayList<Channel>()
        for (i in 0 until maxOf(tv.size, bili.size)) {
            bili.getOrNull(i)?.let(out::add)
            tv.getOrNull(i)?.let(out::add)
        }
        return out
    }

    /** Màu nền theo kênh (như web hueFor). */
    fun hue(id: String): Float {
        var h = 0
        for (c in id) h = (h * 31 + c.code) and 0x7fffffff
        return (h % 360).toFloat()
    }

    fun badge(ch: Channel) = if (Bili.isBili(ch)) "PHIM MỚI · BILIBILI" else "● TRỰC TIẾP"

    fun meta(ch: Channel) =
        if (Bili.isBili(ch)) listOf(ch.note, "phụ đề / lồng tiếng Việt").filter { it.isNotBlank() }.joinToString(" · ")
        else "Xem trực tiếp ${ch.name} miễn phí · ${ch.streams.size} nguồn phát dự phòng"
}
