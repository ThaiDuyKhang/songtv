package vn.songtv.app.tv

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusRestorer
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import vn.songtv.app.BuildConfig
import vn.songtv.app.Channel
import vn.songtv.app.Labels
import vn.songtv.app.Store

/** Việc mà màn hình gọi ngược lên TvApp. */
class TvActions(
    val play: (Channel, List<Channel>, String) -> Unit,
    val toggleFav: (Channel) -> Unit,
    val openCountry: (String) -> Unit,
    val reload: () -> Unit,
    val reloadBili: () -> Unit = {},
    val openBiliChannel: (vn.songtv.app.Bili.Ch) -> Unit = {},
)

private val GridCellsTv = GridCells.Adaptive(180.dp)

// ===================================================================== Trang chủ
/**
 * Trang chủ kiểu "Spotlight" của PhimTV: phía trên là kênh đang được chọn (ảnh lớn, tên, thông tin),
 * nền đổi màu theo kênh; phía dưới là các hàng: Việt Nam, Xem tiếp, Yêu thích, Nổi bật, theo thể loại.
 */
@Composable
fun HomeScreen(data: TvData, actions: TvActions, firstFocus: FocusRequester) {
    var spot by remember { mutableStateOf<Channel?>(null) }
    val rows = remember(data.version) { data.homeRows() }

    // Hero kiểu Netflix (giống web): phim mới Bilibili xen kẽ kênh VN lớn, tự chuyển 8 giây.
    // Di chuyển trên hàng kênh → banner hiện kênh đang chọn; đứng yên 8 giây → quay lại tự chuyển.
    var heroBili by remember { mutableStateOf<List<Channel>>(emptyList()) }
    val heroCfg = vn.songtv.app.Site.info
    LaunchedEffect(heroCfg.heroMode) {
        heroBili = if (heroCfg.heroMode == "tv") emptyList() else runCatching { vn.songtv.app.Hero.bili() }.getOrDefault(emptyList())
    }
    val slides = remember(data.vn, heroBili, heroCfg) { vn.songtv.app.Hero.mix(data.vn, heroBili) }
    var idx by remember { mutableStateOf(0) }
    var focusMoves by remember { mutableStateOf(0) }
    var showFocus by remember { mutableStateOf(false) }
    LaunchedEffect(focusMoves) {
        if (focusMoves > 1) {
            showFocus = true
            kotlinx.coroutines.delay(vn.songtv.app.Hero.DURATION_MS)
            showFocus = false
        }
    }
    LaunchedEffect(slides.size, idx, showFocus) {
        if (slides.size > 1 && !showFocus) {
            kotlinx.coroutines.delay(vn.songtv.app.Hero.DURATION_MS)
            idx = (idx + 1) % slides.size
        }
    }
    val current = (if (showFocus) spot else null) ?: slides.getOrNull(idx % maxOf(1, slides.size)) ?: spot ?: data.vn.firstOrNull() ?: data.featured.firstOrNull()
    // video Bilibili / phim ngắn: banner dạng ảnh bìa
    val isBili = current != null && (vn.songtv.app.Bili.isBili(current) || vn.songtv.app.Pine.isPine(current))
    val tint by animateColorAsState(current?.let { channelHue(it.id) } ?: Tv.Surface, tween(600), label = "tint")

    Box(Modifier.fillMaxSize().background(Tv.Background)) {
        // hero là mục đầu của danh sách: bấm xuống các hàng là banner trôi lên, không che hàng
        val listState = androidx.compose.foundation.lazy.rememberLazyListState()
        // mới mở: TV đặt focus vào hàng đầu làm danh sách cuộn xuống → kéo về đầu để thấy trọn banner
        LaunchedEffect(rows.isNotEmpty()) {
            if (rows.isNotEmpty()) {
                kotlinx.coroutines.delay(350)
                listState.scrollToItem(0)
            }
        }
        LazyColumn(
            state = listState,
            contentPadding = PaddingValues(bottom = 60.dp),
            modifier = Modifier.fillMaxSize(),
        ) {
            item(key = "hero") {
                Box(Modifier.fillMaxWidth().height(310.dp).clipToBounds()) {
                      if (isBili) {
                          // ảnh dọc + "Nền mờ + poster": nền tối mờ, poster rõ bên phải; còn lại phủ kín khung
                          var portrait by remember(current!!.id) { mutableStateOf(false) }
                          val zoom = remember(current.id) { androidx.compose.animation.core.Animatable(1f) }
                          val posterMode = portrait && heroCfg.heroFit == "poster"
                          LaunchedEffect(current.id, heroCfg.heroZoom, posterMode) {
                              zoom.snapTo(1f)
                              // TV: không zoom (ảnh phóng to bị lòi khỏi khung) — chỉ web / điện thoại có hiệu ứng này
                          }
                          coil.compose.AsyncImage(
                              model = current.logo,
                              contentDescription = null,
                              contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                              onSuccess = { st -> st.result.drawable.let { d -> portrait = d.intrinsicHeight > d.intrinsicWidth * 0.9 } },
                              alpha = if (posterMode) 0.3f else 1f,
                              modifier = Modifier.fillMaxSize().graphicsLayer { scaleX = zoom.value; scaleY = zoom.value },
                          )
                          if (posterMode) {
                              coil.compose.AsyncImage(
                                  model = current.logo,
                                  contentDescription = null,
                                  contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                                  modifier = Modifier.align(Alignment.CenterEnd).padding(end = 90.dp, top = 20.dp).size(210.dp, 300.dp).clip(RoundedCornerShape(16.dp)),
                              )
                          }
                      } else {
                          Box(
                              Modifier
                                  .fillMaxSize()
                                  .background(Brush.radialGradient(listOf(tint.copy(alpha = 0.85f), Tv.Background), center = androidx.compose.ui.geometry.Offset(1500f, 260f), radius = 1300f)),
                          )
                          if (current != null) {
                              ChannelArt(
                                  current,
                                  Modifier
                                      .align(Alignment.CenterEnd)
                                      .padding(end = 70.dp)
                                      .size(420.dp, 236.dp)
                                      .clip(RoundedCornerShape(20.dp)),
                                  big = true,
                              )
                          }
                      }
                      Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Tv.Background, Tv.Background.copy(alpha = 0.85f), Color.Transparent), endX = 1300f)))
                      Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Tv.Background.copy(alpha = 0.6f), Tv.Background), startY = 160f)))
                      // chữ + nút của hero
                      Column(
                          Modifier
                              .fillMaxWidth()
                              .height(300.dp)
                              .padding(start = Tv.ContentStart, end = Tv.Gutter, top = 50.dp),
                      ) {
                          if (current != null) {
                              Box(
                                  Modifier.background(if (isBili) Tv.Primary else Color(0xFFDC2626), RoundedCornerShape(5.dp)).padding(horizontal = 10.dp, vertical = 4.dp),
                              ) {
                                  Text(
                                      if (showFocus && !isBili) "ĐANG CHỌN · TRỰC TIẾP" else vn.songtv.app.Hero.badge(current),
                                      style = MaterialTheme.typography.labelSmall,
                                      color = if (isBili) Tv.OnPrimary else Color.White,
                                  )
                              }
                              Spacer(Modifier.height(10.dp))
                              Text(current.name, style = MaterialTheme.typography.displaySmall, color = Color.White, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 760.dp))
                              Spacer(Modifier.height(8.dp))
                              Text(
                                  if (isBili) vn.songtv.app.Hero.meta(current) else listOf(channelMeta(current), "${current.streams.size} nguồn phát").filter { it.isNotBlank() }.joinToString(" · "),
                                  style = MaterialTheme.typography.titleMedium,
                                  color = Tv.TextDim,
                                  maxLines = 2,
                                  modifier = Modifier.widthIn(max = 760.dp),
                              )
                              Spacer(Modifier.height(18.dp))
                              Row(verticalAlignment = Alignment.CenterVertically) {
                                  TvFocusable(
                                      onClick = { actions.play(current, if (showFocus) listOf(current) else slides, "Nổi bật") },
                                      modifier = Modifier.height(48.dp),
                                      shape = RoundedCornerShape(12.dp),
                                      ring = false,
                                      container = Color.White.copy(alpha = 0.92f),
                                      focusedContainer = Tv.Primary,
                                  ) { _ ->
                                      Text(
                                          if (isBili) "▶  Phát" else "▶  Xem ngay",
                                          style = MaterialTheme.typography.titleMedium,
                                          color = Tv.Background,
                                          modifier = Modifier.align(Alignment.Center).padding(horizontal = 24.dp),
                                      )
                                  }
                                  Spacer(Modifier.width(16.dp))
                                  // chấm vị trí slide
                                  if (!showFocus && slides.size > 1) slides.indices.forEach { i ->
                                      Box(
                                          Modifier
                                              .padding(horizontal = 3.dp)
                                              .size(if (i == idx % slides.size) 22.dp else 8.dp, 8.dp)
                                              .background(if (i == idx % slides.size) Color.White else Color.White.copy(alpha = 0.35f), RoundedCornerShape(4.dp)),
                                      )
                                  }
                              }
                          } else if (data.loading) {
                              CircularProgressIndicator(color = Tv.Primary)
                          }
                      }
                }
            }
            item(key = "err") {
                  if (data.error != null && rows.isEmpty()) {
                      Text(
                          data.error ?: "",
                          style = MaterialTheme.typography.bodyLarge,
                          color = Tv.TextDim,
                          modifier = Modifier.padding(start = Tv.ContentStart, top = 20.dp),
                      )
                  }
            }
            items(rows, key = { it.first }) { (title, list) ->
                ChannelRow(
                    title = title,
                    items = list,
                    onPlay = { ch, l -> actions.play(ch, l, title) },
                    onFocusChannel = {
                        spot = it
                        focusMoves++
                    },
                    onLongClick = actions.toggleFav,
                    firstFocus = if (title == rows.firstOrNull()?.first) firstFocus else null,
                )
            }
        }
    }
}

// ===================================================================== Lưới kênh có bộ lọc
/**
 * Lưới kênh. [country] = mã nước (null = mọi nước), [category] = thể loại cố định (null = không cố định).
 * Hàng nút phía trên để lọc thêm: theo thể loại (khi xem 1 nước) hoặc theo nước (khi xem 1 thể loại).
 */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun GridScreen(
    title: String,
    data: TvData,
    actions: TvActions,
    firstFocus: FocusRequester,
    country: String? = null,
    category: String? = null,
    source: List<Channel>? = null,
) {
    val base = remember(data.version, country, category, source) {
        (source ?: data.all).let { l -> if (country != null) l.filter { it.country == country } else l }
            .let { l -> if (category != null) l.filter { category in it.groups } else l }
            .let { data.visible(it) }
            .sortedWith(compareByDescending<Channel> { it.country == "VN" }.thenByDescending { it.streams.size })
    }
    // Bộ lọc phụ
    val filters: List<Pair<String, String>> = remember(base, country, category) {
        if (category != null || country == null) {
            base.groupingBy { it.country }.eachCount().entries
                .sortedWith(compareByDescending<Map.Entry<String, Int>> { it.key == "VN" }.thenByDescending { it.value })
                .map { it.key to "${Labels.country(it.key)} · ${it.value}" }
        } else {
            val counts = HashMap<String, Int>()
            base.forEach { ch -> ch.groups.distinct().forEach { counts[it] = (counts[it] ?: 0) + 1 } }
            counts.entries.sortedByDescending { it.value }.map { it.key to "${Labels.category(it.key)} · ${it.value}" }
        }
    }
    var filter by remember(country, category) { mutableStateOf<String?>(null) }
    val shown = remember(base, filter) {
        when {
            filter == null -> base
            category != null || country == null -> base.filter { it.country == filter }
            else -> base.filter { filter in it.groups }
        }
    }
    val listTitle = buildString {
        append(title)
        filters.find { it.first == filter }?.let { append(" · ").append(it.second.substringBefore(" ·")) }
    }

    Column(Modifier.fillMaxSize()) {
        ScreenHeader(title, if (data.loading && base.isEmpty()) "Đang tải danh sách kênh…" else "${Labels.countLabel(shown.size)} kênh")
        if (filters.size > 1) {
            LazyRow(
                contentPadding = PaddingValues(start = Tv.ContentStart, end = Tv.Gutter),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier
                    .padding(bottom = 18.dp)
                    .focusRestorer(),
            ) {
                item(key = "_all") { TvChip("Tất cả · ${base.size}", filter == null, { filter = null }) }
                items(filters, key = { it.first }) { (key, label) -> TvChip(label, filter == key, { filter = key }) }
            }
        }
        LazyVerticalGrid(
            columns = GridCellsTv,
            contentPadding = PaddingValues(start = Tv.ContentStart, end = Tv.Gutter, top = 8.dp, bottom = 60.dp),
            horizontalArrangement = Arrangement.spacedBy(18.dp),
            verticalArrangement = Arrangement.spacedBy(22.dp),
            modifier = Modifier.fillMaxSize(),
        ) {
            if (shown.isEmpty() && !data.loading) {
                item(span = { GridItemSpan(maxLineSpan) }) {
                    Text("Không có kênh nào.", style = MaterialTheme.typography.bodyLarge, color = Tv.TextDim)
                }
            }
            itemsIndexed(shown, key = { _, ch -> ch.id }) { i, ch ->
                ChannelCard(
                    ch,
                    onClick = { actions.play(ch, shown, listTitle) },
                    modifier = if (i == 0) Modifier.focusRequester(firstFocus) else Modifier,
                    onLongClick = { actions.toggleFav(ch) },
                    showCountry = country == null,
                    fill = true,
                )
            }
        }
    }
}

// ===================================================================== Quốc gia
@Composable
fun CountriesScreen(data: TvData, actions: TvActions, firstFocus: FocusRequester) {
    val countries = data.index?.countries.orEmpty()
        .sortedWith(compareByDescending<vn.songtv.app.Country> { it.code == "VN" }.thenByDescending { it.count })
    Column(Modifier.fillMaxSize()) {
        ScreenHeader("Quốc gia", "${countries.size} nước · châu Á và Mỹ")
        LazyVerticalGrid(
            columns = GridCells.Adaptive(240.dp),
            contentPadding = PaddingValues(start = Tv.ContentStart, end = Tv.Gutter, bottom = 60.dp),
            horizontalArrangement = Arrangement.spacedBy(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            itemsIndexed(countries, key = { _, c -> c.code }) { i, c ->
                TvFocusable(
                    onClick = { actions.openCountry(c.code) },
                    modifier = Modifier
                        .height(86.dp)
                        .then(if (i == 0) Modifier.focusRequester(firstFocus) else Modifier),
                    shape = RoundedCornerShape(14.dp),
                    container = Tv.Surface,
                    focusedContainer = Tv.SurfaceHigh,
                    glow = true,
                ) {
                    Row(Modifier.fillMaxSize().padding(horizontal = 18.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            Modifier
                                .size(46.dp)
                                .background(Tv.SurfaceHigh, RoundedCornerShape(10.dp)),
                            contentAlignment = Alignment.Center,
                        ) { Text(c.code, style = MaterialTheme.typography.titleSmall, color = Tv.Primary) }
                        Spacer(Modifier.width(14.dp))
                        Column {
                            Text(Labels.country(c.code, c.name), style = MaterialTheme.typography.titleMedium, color = Tv.Text, maxLines = 1)
                            Text("${c.count} kênh", style = MaterialTheme.typography.labelMedium, color = Tv.TextDim)
                        }
                    }
                }
            }
        }
    }
}

// ===================================================================== Yêu thích & đã xem
@Composable
fun LibraryScreen(data: TvData, actions: TvActions, firstFocus: FocusRequester) {
    var tab by remember { mutableStateOf(0) }
    // Đã xem: thêm video Bilibili đang xem dở trên web / máy khác (đồng bộ "resume")
    val recentAll = remember(data.version) { Store.recent.let { r -> r + vn.songtv.app.Resume.continueList().filter { c -> r.none { it.id == c.id } } } }
    val list = remember(data.version, tab) { data.visible(if (tab == 0) Store.favorites else recentAll) }
    Column(Modifier.fillMaxSize()) {
        ScreenHeader("Của tôi", "Giữ OK trên một kênh bất kỳ để thêm / bỏ yêu thích")
        Row(Modifier.padding(start = Tv.ContentStart, bottom = 18.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            TvChip("Yêu thích · ${Store.favorites.size}", tab == 0, { tab = 0 })
            TvChip("Đã xem · ${recentAll.size}", tab == 1, { tab = 1 })
        }
        if (list.isEmpty()) {
            Text(
                if (tab == 0) "Chưa có kênh yêu thích." else "Chưa xem kênh nào.",
                style = MaterialTheme.typography.bodyLarge,
                color = Tv.TextDim,
                modifier = Modifier.padding(start = Tv.ContentStart),
            )
        }
        LazyVerticalGrid(
            columns = GridCellsTv,
            contentPadding = PaddingValues(start = Tv.ContentStart, end = Tv.Gutter, top = 8.dp, bottom = 60.dp),
            horizontalArrangement = Arrangement.spacedBy(18.dp),
            verticalArrangement = Arrangement.spacedBy(22.dp),
        ) {
            itemsIndexed(list, key = { _, ch -> ch.id }) { i, ch ->
                ChannelCard(
                    ch,
                    onClick = { actions.play(ch, list, if (tab == 0) "Yêu thích" else "Đã xem") },
                    modifier = if (i == 0) Modifier.focusRequester(firstFocus) else Modifier,
                    onLongClick = { actions.toggleFav(ch) },
                    fill = true,
                )
            }
        }
    }
}

// ===================================================================== Tìm kiếm
@Composable
fun SearchScreen(data: TvData, actions: TvActions, firstFocus: FocusRequester) {
    var q by remember { mutableStateOf("") }
    val results = remember(q, data.version) {
        val f = Labels.fold(q.trim())
        if (f.length < 2) emptyList()
        else data.visible(data.all).filter { Labels.fold(it.name).contains(f) }
            .sortedWith(compareBy<Channel>({ if (Labels.fold(it.name).startsWith(f)) 0 else 1 }, { it.country != "VN" }, { it.name.length }))
            .take(300)
    }
    Column(Modifier.fillMaxSize()) {
        ScreenHeader("Tìm kênh", "Gõ tên kênh, không cần dấu — ví dụ: vtv, htv, thoi su")
        OutlinedTextField(
            value = q,
            onValueChange = { q = it },
            singleLine = true,
            placeholder = { Text("Tên kênh…", color = Tv.TextDim) },
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions = KeyboardActions(onSearch = { }),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = Tv.Primary,
                unfocusedBorderColor = Tv.SurfaceHigh,
                focusedTextColor = Tv.Text,
                unfocusedTextColor = Tv.Text,
                cursorColor = Tv.Primary,
            ),
            textStyle = MaterialTheme.typography.titleLarge,
            modifier = Modifier
                .padding(start = Tv.ContentStart, end = Tv.Gutter, bottom = 20.dp)
                .widthIn(max = 720.dp)
                .fillMaxWidth()
                .focusRequester(firstFocus),
        )
        if (q.trim().length >= 2 && results.isEmpty()) {
            Text("Không tìm thấy kênh nào.", color = Tv.TextDim, modifier = Modifier.padding(start = Tv.ContentStart))
        }
        LazyVerticalGrid(
            columns = GridCellsTv,
            contentPadding = PaddingValues(start = Tv.ContentStart, end = Tv.Gutter, top = 8.dp, bottom = 60.dp),
            horizontalArrangement = Arrangement.spacedBy(18.dp),
            verticalArrangement = Arrangement.spacedBy(22.dp),
        ) {
            itemsIndexed(results, key = { _, ch -> ch.id }) { _, ch ->
                ChannelCard(
                    ch,
                    onClick = { actions.play(ch, results, "Tìm “${q.trim()}”") },
                    onLongClick = { actions.toggleFav(ch) },
                    fill = true,
                )
            }
        }
    }
}

// ===================================================================== Cài đặt
@Composable
fun SettingsScreen(data: TvData, actions: TvActions, firstFocus: FocusRequester) {
    var rev by remember { mutableStateOf(0) }
    val context = androidx.compose.ui.platform.LocalContext.current
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    var editing by remember { mutableStateOf(false) }
    var base by remember { mutableStateOf(Store.dataBase) }
    val qualities = listOf(0 to "Tự động", 1080 to "Tối đa 1080p", 720 to "Tối đa 720p", 480 to "Tối đa 480p")

    @Composable
    fun row(title: String, value: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
        TvFocusable(
            onClick = onClick,
            modifier = modifier
                .widthIn(max = 820.dp)
                .fillMaxWidth()
                .height(68.dp),
            shape = RoundedCornerShape(14.dp),
            focusedScale = 1.02f,
            container = Tv.Surface,
            focusedContainer = Tv.SurfaceHigh,
        ) {
            Row(Modifier.fillMaxSize().padding(horizontal = 22.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(title, style = MaterialTheme.typography.titleMedium, color = Tv.Text, modifier = Modifier.weight(1f))
                Text(value, style = MaterialTheme.typography.titleMedium, color = Tv.Primary, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }

    Column(Modifier.fillMaxSize()) {
        ScreenHeader("Cài đặt", "Bấm OK để đổi")
        LazyColumn(
            contentPadding = PaddingValues(start = Tv.ContentStart, end = Tv.Gutter, bottom = 60.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item(key = "q$rev") {
                row("Chất lượng video", qualities.find { it.first == Store.maxHeight }?.second ?: "Tự động", Modifier.focusRequester(firstFocus)) {
                    val i = qualities.indexOfFirst { it.first == Store.maxHeight }
                    Store.maxHeight = qualities[(i + 1) % qualities.size].first
                    rev++
                }
            }
            item(key = "a$rev") {
                row("Tự chuyển nguồn khi lỗi", if (Store.autoNext) "Bật" else "Tắt") {
                    Store.autoNext = !Store.autoNext
                    rev++
                }
            }
            val admin = vn.songtv.app.Site.info.canEdit
            if (admin) item(key = "b") {
                if (editing) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        OutlinedTextField(
                            value = base,
                            onValueChange = { base = it },
                            singleLine = true,
                            textStyle = MaterialTheme.typography.titleMedium,
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = Tv.Primary,
                                focusedTextColor = Tv.Text,
                                unfocusedTextColor = Tv.Text,
                            ),
                            modifier = Modifier.width(560.dp),
                        )
                        Spacer(Modifier.width(12.dp))
                        TvChip("Lưu", true, {
                            if (base.trim().startsWith("http")) {
                                Store.dataBase = base.trim()
                                editing = false
                                actions.reload()
                            }
                        })
                        Spacer(Modifier.width(8.dp))
                        TvChip("Mặc định", false, {
                            Store.dataBase = Store.DEFAULT_BASE
                            base = Store.DEFAULT_BASE
                            editing = false
                            actions.reload()
                        })
                    }
                } else {
                    row("Địa chỉ dữ liệu kênh", Store.dataBase) { editing = true }
                }
            }
            item(key = "r") { row("Làm mới danh sách kênh", "Tải lại") { actions.reload() } }
            item(key = "acc$rev${Store.accUser}") {
                row("Tài khoản ${vn.songtv.app.Site.brand}", if (vn.songtv.app.Sync.loggedIn) "${Store.accUser}${if (admin) " · Quản trị" else ""} · đồng bộ / đăng xuất" else "Đăng nhập để xem tiếp trên mọi thiết bị") {
                    val act = context as androidx.activity.ComponentActivity
                    val done = {
                        rev++
                        actions.reloadBili()
                        data.bump()
                    }
                    if (vn.songtv.app.Sync.loggedIn) vn.songtv.app.Sync.accountDialog(act, done) else vn.songtv.app.Sync.loginDialog(act, done)
                }
            }
            // ảnh đại diện (giống web, đồng bộ theo tài khoản): bấm để đổi sang ảnh kế tiếp
            if (vn.songtv.app.Sync.loggedIn) item(key = "av$rev${vn.songtv.app.Site.rev}") {
                val cur = vn.songtv.app.Avatars.current()
                val all = vn.songtv.app.Avatars.ALL
                val idx = all.indexOfFirst { it.first == cur }.coerceAtLeast(0)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    androidx.compose.foundation.Image(
                        androidx.compose.ui.res.painterResource(vn.songtv.app.Avatars.res(cur)),
                        contentDescription = null,
                        modifier = Modifier.padding(end = 12.dp).size(44.dp),
                    )
                    row("Ảnh đại diện", "${all[idx].second} · bấm để đổi", Modifier.weight(1f)) {
                        vn.songtv.app.Avatars.set(all[(idx + 1) % all.size].first)
                        rev++
                    }
                }
            }
            if (admin) item(key = "bb$rev") {
                row("Cầu nối Bilibili", Store.biliBridge.ifBlank { "Đang tắt" }) {
                    vn.songtv.app.BiliLogin.ask(
                        context, "Cầu nối Bilibili", "Địa chỉ cầu nối giống ở Cài đặt của web. Nhập dấu - để tắt.",
                        "https://bili.tenmien.com", Store.biliBridge,
                    ) { v ->
                        Store.biliBridge = if (v == "-") "" else v
                        rev++
                        actions.reloadBili()
                    }
                }
            }
            item(key = "ba$rev${data.biliUser?.id}") {
                val u = data.biliUser
                row("Tài khoản bilibili.tv", if (u != null) "${u.name} · bấm để đăng xuất" else "Chưa đăng nhập · bấm để quét QR") {
                    if (u != null) {
                        scope.launch {
                            runCatching { vn.songtv.app.Bili.logout() }
                            actions.reloadBili()
                        }
                    } else {
                        vn.songtv.app.BiliLogin.show(context as androidx.activity.ComponentActivity) { actions.reloadBili() }
                    }
                }
            }
            item(key = "g1$rev") {
                row("Màu nhấn", Tv.ACCENTS.getOrElse(Store.tvAccent) { Tv.ACCENTS[0] }.name) {
                    Store.tvAccent = (Store.tvAccent + 1) % Tv.ACCENTS.size
                    Tv.applyPrefs()
                    rev++
                }
            }
            item(key = "g2$rev") {
                row("Màu nền", Tv.BACKDROPS.getOrElse(Store.tvBg) { Tv.BACKDROPS[0] }.name) {
                    Store.tvBg = (Store.tvBg + 1) % Tv.BACKDROPS.size
                    Tv.applyPrefs()
                    rev++
                }
            }
            item(key = "g3$rev") {
                row("Cỡ giao diện", Tv.SCALES.getOrElse(Store.tvScale) { Tv.SCALES[1] }.second) {
                    Store.tvScale = (Store.tvScale + 1) % Tv.SCALES.size
                    Tv.applyPrefs()
                    rev++
                }
            }
            item(key = "g4$rev") {
                val starts = listOf("home" to "Trang chủ", "bili" to "Bilibili", "vn" to "Kênh Việt Nam")
                row("Mở app vào", starts.find { it.first == Store.tvStart }?.second ?: "Trang chủ") {
                    val i = starts.indexOfFirst { it.first == Store.tvStart }
                    Store.tvStart = starts[(i + 1) % starts.size].first
                    rev++
                }
            }
            item(key = "g5$rev") {
                row("Hiện số nguồn trên thẻ", if (Store.showSources) "Bật" else "Tắt") {
                    Store.showSources = !Store.showSources
                    data.bump()
                    rev++
                }
            }
            item(key = "bdirect$rev") {
                row("Tải video Bilibili thẳng từ CDN", if (Store.biliDirect) "Bật · đang tải thẳng CDN Bilibili" else "Tắt · qua máy chủ AnTV (khuyên dùng)") {
                    Store.biliDirect = !Store.biliDirect
                    rev++
                }
            }
            item(key = "o1") {
                row("Sắp xếp Trang chủ", "Đổi thứ tự / ẩn") {
                    vn.songtv.app.Layout.edit(context, "Các mục trên Trang chủ", "tvhome", vn.songtv.app.Layout.TV_HOME) { data.bump() }
                }
            }
            item(key = "o2") {
                row("Sắp xếp menu", "Thứ tự các mục bên trái") {
                    vn.songtv.app.Layout.edit(context, "Menu bên trái", "tvnav", NAV.map { vn.songtv.app.Layout.Item(it.key, it.label) }, hideable = false) { data.bump() }
                }
            }
            item(key = "o3") {
                row("Sắp xếp hàng Bilibili", "Đổi thứ tự / ẩn") {
                    vn.songtv.app.Layout.edit(context, "Các hàng video Bilibili", "bili", vn.songtv.app.Layout.BILI) { actions.reloadBili() }
                }
            }
            item(key = "v") {
                row("Kiểm tra cập nhật", "Bản ${BuildConfig.VERSION_NAME} · bấm để tìm bản mới") {
                    vn.songtv.app.Updater.check(context as androidx.activity.ComponentActivity)
                }
            }
        }
    }
}

/** Màn hình chờ khi chưa có dữ liệu. */
@Composable
fun Loading() {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        CircularProgressIndicator(color = Tv.Primary)
    }
}

// ===================================================================== Bilibili
/** Tất cả hàng video Bilibili: kênh theo dõi, đề xuất, anime, lồng tiếng, phim ngắn… */
@Composable
fun BiliScreen(data: TvData, actions: TvActions, firstFocus: FocusRequester) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val login = {
        vn.songtv.app.BiliLogin.show(context as androidx.activity.ComponentActivity) { actions.reloadBili() }
    }
    Column(Modifier.fillMaxSize()) {
        ScreenHeader(
            "Bilibili",
            when {
                !vn.songtv.app.Bili.enabled -> "Chưa có cầu nối — nhập địa chỉ ở Cài đặt"
                data.biliUser != null -> "Đã đăng nhập: ${data.biliUser?.name}"
                else -> "Video, phim, anime có phụ đề tiếng Việt từ bilibili.tv"
            },
        )
        Row(Modifier.padding(start = Tv.ContentStart, bottom = 14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            if (vn.songtv.app.Bili.enabled && data.biliUser == null) {
                TvChip("Đăng nhập bằng mã QR", true, { login() }, modifier = Modifier.focusRequester(firstFocus))
            }
            TvChip("Tải lại", false, { actions.reloadBili() }, modifier = if (data.biliUser != null || !vn.songtv.app.Bili.enabled) Modifier.focusRequester(firstFocus) else Modifier)
        }
        if (vn.songtv.app.Bili.enabled && data.bili.isEmpty()) {
            Text(data.biliError?.let { "Chưa lấy được video từ ${Store.biliBridge}: $it" } ?: "Đang tải video…", style = MaterialTheme.typography.bodyLarge, color = Tv.TextDim, modifier = Modifier.padding(start = Tv.ContentStart))
        }
        LazyColumn(contentPadding = PaddingValues(bottom = 60.dp), modifier = Modifier.fillMaxSize()) {
            if (data.biliChannels.isNotEmpty()) {
                item(key = "_channels") { FollowedRow(data.biliChannels, actions.openBiliChannel) }
            }
            items(data.bili, key = { it.first }) { (title, list) ->
                ChannelRow(
                    title = title.removePrefix("Bilibili · "),
                    items = data.visible(list),
                    onPlay = { ch, l -> actions.play(ch, l, title) },
                    onFocusChannel = {},
                    onLongClick = actions.toggleFav,
                )
            }
        }
    }
}

/** Hàng kênh đang theo dõi (ảnh đại diện tròn); OK để xem toàn bộ video của kênh. */
@Composable
private fun FollowedRow(chans: List<vn.songtv.app.Bili.Ch>, onOpen: (vn.songtv.app.Bili.Ch) -> Unit) {
    Column(Modifier.padding(bottom = 18.dp)) {
        Text(
            "Kênh đang theo dõi · ${chans.size}",
            style = MaterialTheme.typography.titleLarge,
            color = Tv.Text,
            modifier = Modifier.padding(start = Tv.ContentStart, bottom = 12.dp),
        )
        LazyRow(
            contentPadding = PaddingValues(start = Tv.ContentStart, end = Tv.Gutter),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            items(chans, key = { it.id }) { c ->
                TvFocusable(
                    onClick = { onOpen(c) },
                    modifier = Modifier.width(120.dp),
                    shape = RoundedCornerShape(16.dp),
                    focusedContainer = Tv.SurfaceHigh,
                ) {
                    Column(
                        Modifier.fillMaxWidth().padding(vertical = 10.dp, horizontal = 6.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        coil.compose.AsyncImage(
                            model = c.face,
                            contentDescription = c.name,
                            contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                            modifier = Modifier
                                .size(76.dp)
                                .clip(androidx.compose.foundation.shape.CircleShape)
                                .background(Tv.Surface),
                        )
                        Spacer(Modifier.height(8.dp))
                        Text(c.name, style = MaterialTheme.typography.labelLarge, color = Tv.Text, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
    }
}

/** Trang một kênh Bilibili: toàn bộ video (mới nhất trước), tự tải thêm khi kéo gần cuối. */
@Composable
fun BiliChannelScreen(c: vn.songtv.app.Bili.Ch, actions: TvActions, firstFocus: FocusRequester) {
    val items = remember(c.id) { androidx.compose.runtime.mutableStateListOf<Channel>() }
    var pn by remember(c.id) { mutableStateOf(1) }
    var more by remember(c.id) { mutableStateOf(true) }
    var loading by remember(c.id) { mutableStateOf(false) }
    var error by remember(c.id) { mutableStateOf<String?>(null) }
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    fun load() {
        if (loading || !more) return
        loading = true
        scope.launch {
            runCatching { vn.songtv.app.Bili.channelVideos(c.id, pn) }
                .onSuccess { (list, hasMore) ->
                    items.addAll(list.filter { n -> items.none { it.id == n.id } })
                    more = hasMore
                    pn++
                }
                .onFailure { error = it.message; more = false }
            loading = false
        }
    }
    LaunchedEffect(c.id) { load() }
    var following by remember(c.id) { mutableStateOf(vn.songtv.app.Follows.isFollowing(c.id)) }
    Column(Modifier.fillMaxSize()) {
        ScreenHeader(
            c.name,
            when {
                error != null -> "Không tải được video: $error"
                items.isEmpty() -> "Đang tải video…"
                else -> listOf(if (c.fans.isNotBlank()) "${c.fans} người theo dõi" else "", "${items.size}${if (more) "+" else ""} video")
                    .filter { it.isNotBlank() }.joinToString(" · ")
            },
        )
        Row(Modifier.padding(start = Tv.ContentStart, bottom = 14.dp)) {
            TvChip(
                if (following) "Đang theo dõi" else "Theo dõi kênh",
                following,
                {
                    following = vn.songtv.app.Follows.toggle(c)
                    actions.reloadBili()
                },
            )
        }
        LazyVerticalGrid(
            columns = GridCellsTv,
            contentPadding = PaddingValues(start = Tv.ContentStart, end = Tv.Gutter, top = 8.dp, bottom = 60.dp),
            horizontalArrangement = Arrangement.spacedBy(18.dp),
            verticalArrangement = Arrangement.spacedBy(22.dp),
            modifier = Modifier.fillMaxSize(),
        ) {
            itemsIndexed(items, key = { _, ch -> ch.id }) { i, ch ->
                if (i >= items.size - 8) LaunchedEffect(items.size) { load() }
                ChannelCard(
                    ch,
                    onClick = { actions.play(ch, items.toList(), c.name) },
                    modifier = if (i == 0) Modifier.focusRequester(firstFocus) else Modifier,
                    onLongClick = { actions.toggleFav(ch) },
                    fill = true,
                )
            }
        }
    }
}
