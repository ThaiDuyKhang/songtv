package vn.songtv.app

import java.text.Normalizer
import java.util.Locale

object Labels {
    private val categories = mapOf(
        "general" to "Tổng hợp", "news" to "Tin tức", "entertainment" to "Giải trí",
        "music" to "Âm nhạc", "religious" to "Tôn giáo", "movies" to "Phim",
        "sports" to "Thể thao", "series" to "Phim bộ", "kids" to "Thiếu nhi",
        "documentary" to "Tài liệu", "education" to "Giáo dục", "culture" to "Văn hoá",
        "legislative" to "Chính luận", "comedy" to "Hài", "lifestyle" to "Đời sống",
        "animation" to "Hoạt hình", "classic" to "Kinh điển", "shop" to "Mua sắm",
        "outdoor" to "Ngoài trời", "business" to "Kinh doanh", "cooking" to "Ẩm thực",
        "travel" to "Du lịch", "family" to "Gia đình", "public" to "Công cộng",
        "auto" to "Xe cộ", "science" to "Khoa học", "weather" to "Thời tiết",
        "relax" to "Thư giãn", "interactive" to "Tương tác", "tech" to "Công nghệ",
        "xxx" to "18+",
    )

    fun category(id: String): String = categories[id] ?: id.replaceFirstChar { it.uppercase() }

    private val vi = Locale("vi")

    /** Tên quốc gia tiếng Việt (theo hệ thống), không có thì dùng tên tiếng Anh từ dữ liệu. */
    fun country(code: String, fallback: String = code): String {
        if (code == "CUS") return "Danh sách của tôi"
        val iso = if (code == "UK") "GB" else code
        val name = runCatching { Locale("", iso).getDisplayCountry(vi) }.getOrNull()
        return if (name.isNullOrBlank() || name == iso) fallback else name
    }

    /** Bỏ dấu + chữ thường để tìm "thoi su" ra "Thời sự". */
    fun fold(s: String): String =
        Normalizer.normalize(s.lowercase(), Normalizer.Form.NFD)
            .replace(Regex("\\p{Mn}+"), "")
            .replace('đ', 'd')

    fun countLabel(n: Int): String = "%,d".format(n).replace(',', '.')
}
