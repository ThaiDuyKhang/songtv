package vn.songtv.app

import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.TextView
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import coil.load

private object ChannelDiff : DiffUtil.ItemCallback<Channel>() {
    override fun areItemsTheSame(a: Channel, b: Channel) = a.id == b.id
    override fun areContentsTheSame(a: Channel, b: Channel) = a == b
}

/** Nền màu ổn định theo id kênh (khi chưa có logo vẫn phân biệt được). */
internal fun tileBackground(id: String, radiusTop: Float = 0f, radiusAll: Float = 0f): GradientDrawable {
    val hue = ((id.hashCode() % 360) + 360) % 360
    return GradientDrawable(
        GradientDrawable.Orientation.TL_BR,
        intArrayOf(Color.HSVToColor(floatArrayOf(hue.toFloat(), 0.45f, 0.30f)), Color.rgb(11, 16, 32)),
    ).apply {
        if (radiusAll > 0) cornerRadius = radiusAll
        else if (radiusTop > 0) cornerRadii = floatArrayOf(radiusTop, radiusTop, radiusTop, radiusTop, 0f, 0f, 0f, 0f)
    }
}

internal fun initialsOf(name: String) =
    name.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }.take(2).joinToString("") { it.take(1).uppercase() }

internal fun loadLogo(view: ImageView, initials: TextView, url: String) {
    initials.visibility = View.VISIBLE
    if (url.isBlank()) {
        view.setImageDrawable(null)
        view.visibility = View.GONE
        return
    }
    view.visibility = View.VISIBLE
    view.load(url) {
        crossfade(true)
        listener(
            onSuccess = { _, _ -> initials.visibility = View.GONE },
            onError = { _, _ ->
                initials.visibility = View.VISIBLE
                view.visibility = View.GONE
            },
        )
    }
}

/** Thẻ kênh: dạng lưới (row = false) hoặc dạng hàng ngang ở Trang chủ (row = true). */
class ChannelAdapter(
    private val row: Boolean = false,
    private val onClick: (Channel, List<Channel>) -> Unit,
    private val onLongClick: (Channel) -> Unit,
) : ListAdapter<Channel, ChannelAdapter.Holder>(ChannelDiff) {

    /** Hiện tên quốc gia thay vì thể loại (khi tìm ở mọi quốc gia). */
    var showCountry = false

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): Holder {
        val v = LayoutInflater.from(parent.context).inflate(R.layout.item_channel, parent, false)
        if (row) {
            val w = (128 * parent.resources.displayMetrics.density).toInt()
            v.layoutParams = RecyclerView.LayoutParams(w, ViewGroup.LayoutParams.WRAP_CONTENT)
        }
        return Holder(v)
    }

    override fun onBindViewHolder(holder: Holder, position: Int) = holder.bind(getItem(position))

    fun refreshFavMarks() = notifyItemRangeChanged(0, itemCount)

    inner class Holder(v: View) : RecyclerView.ViewHolder(v) {
        private val card: View = v.findViewById(R.id.card)
        private val tile: View = v.findViewById(R.id.tile)
        private val logo: ImageView = v.findViewById(R.id.logo)
        private val initials: TextView = v.findViewById(R.id.initials)
        private val name: TextView = v.findViewById(R.id.name)
        private val meta: TextView = v.findViewById(R.id.meta)
        private val badge: TextView = v.findViewById(R.id.badge)
        private val favMark: ImageView = v.findViewById(R.id.favMark)

        fun bind(ch: Channel) {
            name.text = ch.name
            meta.text = when {
                ch.note.isNotBlank() -> ch.note
                ch.custom -> ch.groups.firstOrNull() ?: "Của tôi"
                showCountry -> Labels.country(ch.country)
                else -> ch.groups.firstOrNull()?.let { Labels.category(it) } ?: Labels.country(ch.country)
            }
            badge.text = if (ch.streams.size > 1 && Store.showSources) "${ch.streams.size} nguồn" else ""
            badge.visibility = if (ch.streams.size > 1) View.VISIBLE else View.GONE
            favMark.visibility = if (Store.isFav(ch.id)) View.VISIBLE else View.GONE
            tile.background = tileBackground(ch.id, radiusTop = 12 * itemView.resources.displayMetrics.density)
            initials.text = initialsOf(ch.name)
            loadLogo(logo, initials, ch.logo)
            card.setOnClickListener { onClick(ch, currentList) }
            card.setOnLongClickListener {
                onLongClick(ch)
                true
            }
        }
    }
}

/** Danh sách kênh trong trình phát (dọc). */
class QueueAdapter(private val onClick: (Int) -> Unit) : RecyclerView.Adapter<QueueAdapter.Holder>() {
    var items: List<Channel> = emptyList()
        set(v) {
            field = v
            notifyDataSetChanged()
        }
    var current: Int = -1
        set(v) {
            val old = field
            field = v
            if (old in items.indices) notifyItemChanged(old)
            if (v in items.indices) notifyItemChanged(v)
        }

    override fun getItemCount() = items.size

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
        Holder(LayoutInflater.from(parent.context).inflate(R.layout.item_queue, parent, false))

    override fun onBindViewHolder(holder: Holder, position: Int) = holder.bind(items[position], position)

    inner class Holder(v: View) : RecyclerView.ViewHolder(v) {
        private val tile: View = v.findViewById(R.id.qTile)
        private val logo: ImageView = v.findViewById(R.id.qLogo)
        private val initials: TextView = v.findViewById(R.id.qInitials)
        private val name: TextView = v.findViewById(R.id.qName)
        private val meta: TextView = v.findViewById(R.id.qMeta)
        private val now: TextView = v.findViewById(R.id.qNow)

        fun bind(ch: Channel, pos: Int) {
            name.text = ch.name
            meta.text = if (ch.note.isNotBlank()) ch.note else listOfNotNull(
                ch.groups.firstOrNull()?.let { if (ch.custom) it else Labels.category(it) },
                if (ch.custom) null else Labels.country(ch.country),
                if (ch.streams.size > 1) "${ch.streams.size} nguồn" else null,
            ).joinToString(" · ")
            tile.background = tileBackground(ch.id, radiusAll = 8 * itemView.resources.displayMetrics.density)
            initials.text = initialsOf(ch.name)
            loadLogo(logo, initials, ch.logo)
            val on = pos == current
            itemView.isSelected = on
            now.visibility = if (on) View.VISIBLE else View.GONE
            itemView.setOnClickListener { onClick(pos) }
        }
    }
}

data class CountryRow(val code: String, val flag: String, val name: String, val count: Int)

class CountryAdapter(private val selected: String, private val onPick: (CountryRow) -> Unit) :
    RecyclerView.Adapter<CountryAdapter.Holder>() {
    var items: List<CountryRow> = emptyList()
        set(v) {
            field = v
            notifyDataSetChanged()
        }

    override fun getItemCount() = items.size

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
        Holder(LayoutInflater.from(parent.context).inflate(R.layout.item_country, parent, false))

    override fun onBindViewHolder(holder: Holder, position: Int) = holder.bind(items[position])

    inner class Holder(v: View) : RecyclerView.ViewHolder(v) {
        private val flag: TextView = v.findViewById(R.id.cFlag)
        private val name: TextView = v.findViewById(R.id.cName)
        private val count: TextView = v.findViewById(R.id.cCount)

        fun bind(r: CountryRow) {
            flag.text = r.flag
            name.text = r.name
            count.text = Labels.countLabel(r.count)
            itemView.isSelected = r.code == selected
            itemView.setOnClickListener { onPick(r) }
        }
    }
}

/** Thẻ video Bilibili (ảnh bìa 16:9, tiêu đề 2 dòng) cho hàng ngang ở Trang chủ. */
class BiliAdapter(
    private val fill: Boolean = false,
    private val onClick: (Channel, List<Channel>) -> Unit,
    private val onLongClick: (Channel) -> Unit,
) : ListAdapter<Channel, BiliAdapter.Holder>(ChannelDiff) {

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): Holder {
        val v = LayoutInflater.from(parent.context).inflate(R.layout.item_bili, parent, false)
        if (fill) v.layoutParams = RecyclerView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        return Holder(v)
    }

    override fun onBindViewHolder(holder: Holder, position: Int) = holder.bind(getItem(position))

    fun refreshFavMarks() = notifyItemRangeChanged(0, itemCount)

    inner class Holder(v: View) : RecyclerView.ViewHolder(v) {
        private val card: View = v.findViewById(R.id.bCard)
        private val cover: ImageView = v.findViewById(R.id.bCover)
        private val fav: ImageView = v.findViewById(R.id.bFav)
        private val title: TextView = v.findViewById(R.id.bTitle)
        private val meta: TextView = v.findViewById(R.id.bMeta)

        fun bind(ch: Channel) {
            title.text = ch.name
            meta.text = ch.note
            fav.visibility = if (Store.isFav(ch.id)) View.VISIBLE else View.GONE
            cover.load(ch.logo) { crossfade(true) }
            card.setOnClickListener { onClick(ch, currentList) }
            card.setOnLongClickListener {
                onLongClick(ch)
                true
            }
        }
    }
}
