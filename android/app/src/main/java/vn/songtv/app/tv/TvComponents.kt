package vn.songtv.app.tv

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusRestorer
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import vn.songtv.app.Channel
import vn.songtv.app.Labels
import vn.songtv.app.R
import vn.songtv.app.Store
import vn.songtv.app.initialsOf

/** Màu nền ổn định theo id kênh (kênh chưa có logo vẫn phân biệt được). */
fun channelHue(id: String): Color {
    val hue = ((id.hashCode() % 360) + 360) % 360
    return Color.hsv(hue.toFloat(), 0.45f, 0.32f)
}

fun channelMeta(ch: Channel, withCountry: Boolean = true): String = if (ch.note.isNotBlank()) ch.note else listOfNotNull(
    if (withCountry && !ch.custom) Labels.country(ch.country) else null,
    ch.groups.firstOrNull()?.let { if (ch.custom) it else Labels.category(it) },
).joinToString(" · ")

/** Ô logo kênh: nền màu theo kênh + logo (hoặc chữ viết tắt khi chưa có logo). */
@Composable
fun ChannelArt(ch: Channel, modifier: Modifier = Modifier, big: Boolean = false) {
    var loaded by remember(ch.id) { mutableStateOf(false) }
    Box(
        modifier.background(Brush.linearGradient(listOf(channelHue(ch.id), Tv.Surface))),
        contentAlignment = Alignment.Center,
    ) {
        if (!loaded) {
            Text(
                initialsOf(ch.name),
                style = if (big) MaterialTheme.typography.displayMedium else MaterialTheme.typography.headlineMedium,
                color = Color.White.copy(alpha = 0.85f),
            )
        }
        if (ch.logo.isNotBlank() && (vn.songtv.app.Bili.isBili(ch) || vn.songtv.app.Pine.isPine(ch))) {
            // Video Bilibili: ảnh bìa phủ kín thẻ
            AsyncImage(
                model = ch.logo,
                contentDescription = ch.name,
                contentScale = ContentScale.Crop,
                onSuccess = { loaded = true },
                modifier = Modifier.fillMaxSize(),
            )
        } else if (ch.logo.isNotBlank()) {
            AsyncImage(
                model = ch.logo,
                contentDescription = ch.name,
                contentScale = ContentScale.Fit,
                onSuccess = { loaded = true },
                modifier = Modifier
                    .fillMaxSize()
                    .padding(if (big) 30.dp else 18.dp),
            )
        }
    }
}

val CardWidth = 208.dp
val CardHeight = 117.dp

/** Thẻ kênh 16:9, tên + mô tả bên dưới (như hàng phim của PhimTV). */
@Composable
fun ChannelCard(
    ch: Channel,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    onFocus: (() -> Unit)? = null,
    onLongClick: (() -> Unit)? = null,
    showCountry: Boolean = true,
    fill: Boolean = false,
) {
    // fill = true: thẻ rộng theo ô lưới (lưới kênh), false: kích thước cố định (hàng ngang)
    Column(if (fill) Modifier.fillMaxWidth() else Modifier.width(CardWidth)) {
        TvFocusable(
            onClick = onClick,
            modifier = if (fill) modifier.fillMaxWidth().aspectRatio(16f / 9f) else modifier.size(CardWidth, CardHeight),
            focusedScale = 1.08f,
            container = Tv.Surface,
            glow = true,
            onFocus = onFocus,
            onLongClick = onLongClick,
        ) {
            ChannelArt(ch, Modifier.fillMaxSize())
            if (ch.streams.size > 1 && vn.songtv.app.Store.showSources) {
                Text(
                    "${ch.streams.size} nguồn",
                    style = MaterialTheme.typography.labelSmall,
                    color = Tv.Text,
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(7.dp)
                        .background(Color.Black.copy(alpha = 0.6f), RoundedCornerShape(4.dp))
                        .padding(horizontal = 6.dp, vertical = 2.dp),
                )
            }
            if (Store.isFav(ch.id)) {
                Icon(
                    painterResource(R.drawable.ic_heart),
                    contentDescription = "Yêu thích",
                    tint = Tv.Primary,
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(8.dp)
                        .size(16.dp),
                )
            }
        }
        Spacer(Modifier.height(9.dp))
        Text(ch.name, style = MaterialTheme.typography.titleSmall, color = Tv.Text, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(
            channelMeta(ch, showCountry),
            style = MaterialTheme.typography.labelMedium,
            color = Tv.TextDim,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** Một hàng kênh cuộn ngang. */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun ChannelRow(
    title: String,
    items: List<Channel>,
    onPlay: (Channel, List<Channel>) -> Unit,
    onFocusChannel: (Channel) -> Unit,
    onLongClick: (Channel) -> Unit,
    firstFocus: FocusRequester? = null,
) {
    Column(Modifier.padding(bottom = 26.dp)) {
        Text(
            title,
            style = MaterialTheme.typography.titleLarge,
            color = Tv.Text,
            modifier = Modifier.padding(start = Tv.ContentStart, bottom = 12.dp),
        )
        LazyRow(
            contentPadding = PaddingValues(start = Tv.ContentStart, end = Tv.Gutter),
            horizontalArrangement = Arrangement.spacedBy(18.dp),
            modifier = Modifier.focusRestorer(),
        ) {
            itemsIndexed(items, key = { _, ch -> ch.id }) { i, ch ->
                ChannelCard(
                    ch,
                    onClick = { onPlay(ch, items) },
                    modifier = if (i == 0 && firstFocus != null) Modifier.focusRequester(firstFocus) else Modifier,
                    onFocus = { onFocusChannel(ch) },
                    onLongClick = { onLongClick(ch) },
                )
            }
        }
    }
}

/** Nút "viên thuốc" để lọc (quốc gia / thể loại). */
@Composable
fun TvChip(label: String, selected: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    TvFocusable(
        onClick = onClick,
        modifier = modifier.height(40.dp),
        shape = RoundedCornerShape(20.dp),
        focusedScale = 1.06f,
        ring = false,
        container = if (selected) Tv.Primary else Tv.SurfaceHigh,
        focusedContainer = Tv.Text,
    ) { focused ->
        Text(
            label,
            style = MaterialTheme.typography.labelLarge,
            color = when {
                focused -> Tv.Background
                selected -> Tv.OnPrimary
                else -> Tv.Text
            },
            maxLines = 1,
            modifier = Modifier
                .align(Alignment.Center)
                .padding(horizontal = 18.dp),
        )
    }
}

data class NavItem(val key: String, val label: String, val icon: Int)

/** Menu dọc bên trái: thu gọn còn biểu tượng, mở rộng khi remote trỏ vào (kiểu PhimTV / Netflix). */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun SideRail(
    items: List<NavItem>,
    selected: String,
    requesters: Map<String, FocusRequester>,
    onSelect: (NavItem) -> Unit,
    contentFocus: FocusRequester? = null,
    modifier: Modifier = Modifier,
) {
    var expanded by remember { mutableStateOf(false) }
    val width by animateDpAsState(if (expanded) Tv.RailExpanded else Tv.RailCollapsed, tween(200), label = "rail")
    // Menu mở: làm tối cả màn hình phía sau để chữ menu không đè lên nội dung
    if (expanded) {
        Box(
            Modifier
                .fillMaxSize()
                .background(Brush.horizontalGradient(0f to Tv.Background, 0.3f to Tv.Background.copy(alpha = 0.92f), 1f to Tv.Background.copy(alpha = 0.55f))),
        )
    }
    Column(
        modifier
            .fillMaxHeight()
            .width(width)
            .background(
                // nền đặc: các hàng cuộn sang trái nằm khuất dưới menu, không lộ qua
                Brush.horizontalGradient(listOf(Tv.Background, Tv.Background)),
            )
            .onFocusChanged { expanded = it.hasFocus }
            .focusRestorer()
            .focusGroup()
            .padding(vertical = 18.dp, horizontal = 14.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.height(48.dp)) {
            // logo trơn (cùng cấu hình với web: Cài đặt → Thương hiệu & SEO)
            val site = vn.songtv.app.Site.info
            val logoUrl = vn.songtv.app.Site.logoUrl
            if (logoUrl.isBlank()) {
                androidx.compose.foundation.Image(painterResource(R.drawable.brand_logo), contentDescription = null, modifier = Modifier.size(48.dp))
            } else {
                coil.compose.AsyncImage(
                    model = logoUrl,
                    contentDescription = null,
                    placeholder = painterResource(R.drawable.brand_logo),
                    error = painterResource(R.drawable.brand_logo),
                    modifier = Modifier.size(48.dp),
                )
            }
            if (expanded) {
                Spacer(Modifier.width(14.dp))
                Text(
                    androidx.compose.ui.text.buildAnnotatedString {
                        append(site.name)
                        pushStyle(androidx.compose.ui.text.SpanStyle(color = Tv.Primary))
                        append(site.accent)
                        pop()
                    },
                    style = MaterialTheme.typography.headlineSmall, color = Tv.Text, maxLines = 1,
                )
            }
        }
        Spacer(Modifier.height(14.dp))
        @Composable
        fun navButton(item: NavItem) {
            val isSelected = selected == item.key
            TvFocusable(
                onClick = { onSelect(item) },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(40.dp)
                    // Bấm phải từ menu → luôn quay về vùng nội dung (thẻ phim đầu tiên bị menu mở rộng che,
                    // nên tìm focus theo hướng mặc định hay trượt)
                    .then(contentFocus?.let { cf -> Modifier.focusProperties { right = cf } } ?: Modifier)
                    .then(requesters[item.key]?.let { Modifier.focusRequester(it) } ?: Modifier),
                shape = RoundedCornerShape(21.dp),
                focusedScale = 1.03f,
                ring = false,
                focusedContainer = Tv.Primary,
            ) { focused ->
                val tint = when {
                    focused -> Tv.OnPrimary
                    isSelected -> Tv.Primary
                    else -> Tv.TextDim
                }
                Row(Modifier.fillMaxSize().padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(painterResource(item.icon), contentDescription = item.label, tint = tint, modifier = Modifier.size(22.dp))
                    if (expanded) {
                        Spacer(Modifier.width(16.dp))
                        Text(
                            item.label,
                            style = MaterialTheme.typography.titleMedium,
                            color = if (focused) Tv.OnPrimary else if (isSelected) Tv.Text else Tv.TextDim,
                            maxLines = 1,
                        )
                    }
                }
            }
        }
        // Các mục cuộn được (TV thấp không đủ chỗ cho tất cả); "Cài đặt" luôn ghim ở đáy để dễ thấy
        Column(
            Modifier
                .weight(1f)
                .verticalScroll(androidx.compose.foundation.rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            items.filter { it.key != "settings" }.forEach { navButton(it) }
        }
        items.find { it.key == "settings" }?.let {
            Spacer(Modifier.height(6.dp))
            navButton(it)
        }
    }
}

/** Tiêu đề màn hình + dòng phụ. */
@Composable
fun ScreenHeader(title: String, sub: String? = null) {
    Column(Modifier.padding(start = Tv.ContentStart, top = 30.dp, bottom = 14.dp, end = Tv.Gutter)) {
        Text(title, style = MaterialTheme.typography.displaySmall, color = Tv.Text)
        if (!sub.isNullOrBlank()) {
            Spacer(Modifier.height(4.dp))
            Text(sub, style = MaterialTheme.typography.bodyMedium, color = Tv.TextDim)
        }
    }
}
