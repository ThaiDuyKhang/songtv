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

    private val categoryIcons = mapOf(
        "news" to "📰", "sports" to "⚽", "movies" to "🎬", "series" to "📺", "kids" to "🧸",
        "music" to "🎵", "entertainment" to "🎭", "documentary" to "🌍", "education" to "🎓",
        "comedy" to "😄", "animation" to "🐭", "cooking" to "🍜", "travel" to "✈️",
        "religious" to "🙏", "business" to "💼", "lifestyle" to "🌿", "culture" to "🏛️",
        "general" to "📡", "auto" to "🚗", "science" to "🔬", "weather" to "⛅", "shop" to "🛍️",
    )

    fun category(id: String): String = categories[id] ?: id.replaceFirstChar { it.uppercase() }
    fun categoryIcon(id: String): String = categoryIcons[id] ?: "•"

    private val vi = Locale("vi")

    /** Tên quốc gia tiếng Việt (theo hệ thống), không có thì dùng tên tiếng Anh từ dữ liệu. */
    fun country(code: String, fallback: String = code): String {
        if (code == "CUS") return "Danh sách của tôi"
        val iso = if (code == "UK") "GB" else code
        val name = runCatching { Locale("", iso).getDisplayCountry(vi) }.getOrNull()
        return if (name.isNullOrBlank() || name == iso) fallback else name
    }

    fun flag(code: String): String {
        val iso = (if (code == "UK") "GB" else code).uppercase()
        if (iso.length != 2 || !iso.all { it in 'A'..'Z' }) return "🌐"
        return String(Character.toChars(0x1F1E6 + (iso[0] - 'A'))) + String(Character.toChars(0x1F1E6 + (iso[1] - 'A')))
    }

    /** Bỏ dấu + chữ thường để tìm "thoi su" ra "Thời sự". */
    fun fold(s: String): String =
        Normalizer.normalize(s.lowercase(), Normalizer.Form.NFD)
            .replace(Regex("\\p{Mn}+"), "")
            .replace('đ', 'd')

    fun countLabel(n: Int): String = "%,d".format(n).replace(',', '.')
}
