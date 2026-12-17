package vn.songtv.app.tv

import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import vn.songtv.app.R

/** Bảng màu TV: nền đêm + vàng đồng (giống web SóngTV), phong cách "Đèn chiếu" của PhimTV. */
object Tv {
    class Accent(val name: String, val color: Color, val on: Color)
    class Backdrop(val name: String, val bg: Color, val surface: Color, val high: Color)

    val ACCENTS = listOf(
        Accent("Vàng đồng", Color(0xFFF2B950), Color(0xFF1A1200)),
        Accent("Xanh ngọc", Color(0xFF3DD6B5), Color(0xFF00201A)),
        Accent("Hồng", Color(0xFFF27BA8), Color(0xFF2A0012)),
        Accent("Xanh dương", Color(0xFF6AA8FF), Color(0xFF001433)),
        Accent("Tím", Color(0xFFB48CFF), Color(0xFF1B0A33)),
    )
    val BACKDROPS = listOf(
        Backdrop("Xanh đêm", Color(0xFF05070E), Color(0xFF0E1426), Color(0xFF1A2440)),
        Backdrop("Đen tuyệt đối", Color(0xFF000000), Color(0xFF0D0D10), Color(0xFF1C1C22)),
        Backdrop("Xám than", Color(0xFF121316), Color(0xFF1D1F24), Color(0xFF2B2F37)),
    )
    val SCALES = listOf(0.9f to "Nhỏ", 1f to "Vừa", 1.1f to "Lớn", 1.2f to "Rất lớn")

    // Màu đọc từ Cài đặt; đổi là cả giao diện TV đổi theo ngay
    var Background by mutableStateOf(BACKDROPS[0].bg)
    var Surface by mutableStateOf(BACKDROPS[0].surface)
    var SurfaceHigh by mutableStateOf(BACKDROPS[0].high)
    var Primary by mutableStateOf(ACCENTS[0].color)
    var OnPrimary by mutableStateOf(ACCENTS[0].on)
    val Text = Color(0xFFF4F6FB)
    val TextDim = Color(0xFF9AA6BF)
    val Ring = Color(0xFFFFFFFF)
    val Glow get() = Primary.copy(alpha = 0.6f)
    var Scale by mutableStateOf(1f)

    fun applyPrefs() {
        val a = ACCENTS.getOrElse(vn.songtv.app.Store.tvAccent) { ACCENTS[0] }
        val b = BACKDROPS.getOrElse(vn.songtv.app.Store.tvBg) { BACKDROPS[0] }
        Primary = a.color
        OnPrimary = a.on
        Background = b.bg
        Surface = b.surface
        SurfaceHigh = b.high
        Scale = SCALES.getOrElse(vn.songtv.app.Store.tvScale) { SCALES[1] }.first
    }

    /** Menu dọc: thu gọn / mở rộng; nội dung chừa lề trái bằng [ContentStart]. */
    val RailCollapsed = 80.dp
    val RailExpanded = 250.dp
    val ContentStart = 112.dp
    val Gutter = 48.dp
}

val Inter = FontFamily(
    Font(R.font.inter_regular, FontWeight.Normal),
    Font(R.font.inter_medium, FontWeight.Medium),
    Font(R.font.inter_semibold, FontWeight.SemiBold),
    Font(R.font.inter_bold, FontWeight.Bold),
    Font(R.font.inter_extrabold, FontWeight.ExtraBold),
)

private fun style(size: Int, line: Int, weight: FontWeight, tracking: Float = 0f) =
    TextStyle(fontFamily = Inter, fontSize = size.sp, lineHeight = line.sp, fontWeight = weight, letterSpacing = tracking.sp)

private fun tvTypography() = Typography(
    displayMedium = style(40, 46, FontWeight.ExtraBold, -1f),
    displaySmall = style(32, 38, FontWeight.ExtraBold, -0.6f),
    headlineMedium = style(26, 32, FontWeight.Bold, -0.3f),
    headlineSmall = style(22, 28, FontWeight.Bold),
    titleLarge = style(19, 25, FontWeight.Bold),
    titleMedium = style(16, 22, FontWeight.SemiBold),
    titleSmall = style(14, 19, FontWeight.SemiBold),
    bodyLarge = style(16, 24, FontWeight.Normal),
    bodyMedium = style(14, 20, FontWeight.Normal),
    bodySmall = style(12, 17, FontWeight.Normal),
    labelLarge = style(14, 19, FontWeight.SemiBold),
    labelMedium = style(12, 16, FontWeight.Medium),
    labelSmall = style(11, 14, FontWeight.Bold, 0.2f),
)

@Composable
fun SongTvTheme(content: @Composable () -> Unit) {
    val scheme = darkColorScheme(
        primary = Tv.Primary,
        onPrimary = Tv.OnPrimary,
        secondary = Tv.Primary,
        background = Tv.Background,
        onBackground = Tv.Text,
        surface = Tv.Surface,
        onSurface = Tv.Text,
        surfaceVariant = Tv.SurfaceHigh,
        onSurfaceVariant = Tv.TextDim,
    )
    val typography = remember { tvTypography() }
    MaterialTheme(colorScheme = scheme, typography = typography) {
        val d = LocalDensity.current
        // Cỡ giao diện: phóng to / thu nhỏ toàn bộ theo Cài đặt
        CompositionLocalProvider(
            LocalContentColor provides Tv.Text,
            LocalDensity provides Density(d.density * Tv.Scale, d.fontScale),
        ) { content() }
    }
}
