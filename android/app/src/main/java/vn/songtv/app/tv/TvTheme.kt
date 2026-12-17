package vn.songtv.app.tv

import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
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
    val Background = Color(0xFF05070E)
    val Surface = Color(0xFF0E1426)
    val SurfaceHigh = Color(0xFF1A2440)
    val Primary = Color(0xFFF2B950)
    val OnPrimary = Color(0xFF1A1200)
    val Text = Color(0xFFF4F6FB)
    val TextDim = Color(0xFF9AA6BF)
    val Ring = Color(0xFFFFFFFF)
    val Glow = Color(0x99F2B950)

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
        CompositionLocalProvider(LocalContentColor provides Tv.Text) { content() }
    }
}
