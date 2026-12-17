package vn.songtv.app

/** Một nguồn phát của kênh. referer / userAgent: một số nguồn bắt buộc phải gửi kèm. */
data class Stream(
    val url: String,
    val quality: String = "",
    val referer: String = "",
    val userAgent: String = "",
)

data class Channel(
    val id: String,
    val name: String,
    val logo: String,
    val groups: List<String>,
    val country: String,
    val streams: List<Stream>,
    val nsfw: Boolean = false,
    val custom: Boolean = false,
    /** Dòng mô tả riêng (video Bilibili: tác giả · thời lượng). Trống thì hiện quốc gia / thể loại. */
    val note: String = "",
) {
    /** Sắp nguồn: nguồn phát được lần trước lên đầu, rồi HLS, rồi chất lượng cao hơn. */
    fun ordered(goodUrl: String?): List<Stream> = streams.sortedWith(
        compareByDescending<Stream> { it.url == goodUrl }
            .thenByDescending {
                when {
                    it.url.contains(".m3u8", true) -> 3
                    it.url.contains(".mp4", true) -> 2
                    it.url.contains(".mpd", true) -> 0
                    else -> 1
                }
            }
            .thenByDescending { qualityNumber(it.quality) },
    )

    companion object {
        fun qualityNumber(q: String): Int = Regex("(\\d{3,4})").find(q)?.groupValues?.get(1)?.toIntOrNull() ?: 0
    }
}

data class Country(val code: String, val name: String, val flag: String, val count: Int)

data class Category(val id: String, val count: Int)

data class CatalogIndex(val countries: List<Country>, val categories: List<Category>, val total: Int)

/** Danh sách kênh đang phát (để bấm kênh trước / sau, xem danh sách trong trình phát). */
object PlayQueue {
    var list: List<Channel> = emptyList()
    var index: Int = 0
    var title: String = ""

    fun set(channels: List<Channel>, current: Channel, title: String) {
        val clean = channels.ifEmpty { listOf(current) }.take(600)
        list = clean
        index = clean.indexOfFirst { it.id == current.id }.takeIf { it >= 0 } ?: run {
            list = listOf(current) + clean
            0
        }
        this.title = title
    }
}
