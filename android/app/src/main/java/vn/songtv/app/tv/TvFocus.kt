package vn.songtv.app.tv

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import kotlinx.coroutines.delay

/**
 * Khối bấm được bằng remote (theo PhimTV): khi được chọn thì phóng to, viền sáng, phát sáng.
 * OK = onClick, giữ OK = onLongClick. Phóng to bằng graphicsLayer nên nhẹ, chạy tốt trên TV box yếu.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun TvFocusable(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    shape: Shape = RoundedCornerShape(12.dp),
    focusedScale: Float = 1.06f,
    container: Color = Color.Transparent,
    focusedContainer: Color = container,
    ring: Boolean = true,
    glow: Boolean = false,
    onFocus: (() -> Unit)? = null,
    onLongClick: (() -> Unit)? = null,
    content: @Composable BoxScope.(focused: Boolean) -> Unit,
) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val scale by animateFloatAsState(if (focused) focusedScale else 1f, tween(160), label = "scale")
    val bg by animateColorAsState(if (focused) focusedContainer else container, tween(140), label = "bg")
    val latestOnFocus by rememberUpdatedState(onFocus)
    LaunchedEffect(focused) { if (focused) latestOnFocus?.invoke() }
    Box(
        modifier
            .zIndex(if (focused) 2f else 0f)
            .graphicsLayer {
                scaleX = scale
                scaleY = scale
            }
            .then(if (focused && glow) Modifier.shadow(20.dp, shape, ambientColor = Tv.Glow, spotColor = Tv.Glow) else Modifier)
            .clip(shape)
            .background(bg)
            .then(if (focused && ring) Modifier.border(3.dp, Tv.Ring, shape) else Modifier)
            .combinedClickable(
                interactionSource = interaction,
                indication = null,
                onLongClick = onLongClick,
                onClick = onClick,
            ),
    ) { content(focused) }
}

/** Màn hình vừa dựng có thể chưa gắn FocusRequester → thử lại vài lần. */
suspend fun FocusRequester.requestWithRetry(attempts: Int = 15): Boolean {
    repeat(attempts) {
        if (runCatching { requestFocus() }.isSuccess) return true
        delay(60)
    }
    return false
}
