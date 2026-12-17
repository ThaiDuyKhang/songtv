package vn.songtv.app

import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import coil.load

class ChannelAdapter(
    private val onClick: (Channel) -> Unit,
    private val onLongClick: (Channel) -> Unit,
) : RecyclerView.Adapter<ChannelAdapter.Holder>() {

    private var items: List<Channel> = emptyList()

    /** Bật khi đang tìm kiếm toàn cầu: thẻ kênh hiện cờ + tên quốc gia. */
    var showCountry: Boolean = false
    var countryLabels: Map<String, String> = emptyMap()

    fun submit(list: List<Channel>) {
        items = list
        notifyDataSetChanged()
    }

    override fun getItemCount(): Int = items.size

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): Holder {
        val view = LayoutInflater.from(parent.context).inflate(R.layout.item_channel, parent, false)
        return Holder(view)
    }

    override fun onBindViewHolder(holder: Holder, position: Int) =
        holder.bind(items[position], onClick, onLongClick, showCountry, countryLabels)

    class Holder(itemView: View) : RecyclerView.ViewHolder(itemView) {
        private val logo: ImageView = itemView.findViewById(R.id.logo)
        private val initials: TextView = itemView.findViewById(R.id.initials)
        private val name: TextView = itemView.findViewById(R.id.name)
        private val meta: TextView = itemView.findViewById(R.id.meta)
        private val badge: TextView = itemView.findViewById(R.id.badge)
        private val tile: View = itemView.findViewById(R.id.tile)

        fun bind(
            ch: Channel,
            onClick: (Channel) -> Unit,
            onLongClick: (Channel) -> Unit,
            showCountry: Boolean = false,
            countryLabels: Map<String, String> = emptyMap(),
        ) {
            name.text = ch.name
            meta.text = if (showCountry) {
                countryLabels[ch.country] ?: ch.country
            } else {
                ch.groups.firstOrNull()?.let { Labels.vi(it) } ?: ch.country
            }
            badge.text = if (ch.streams.size > 1) "${ch.streams.size} nguồn" else ""

            val hue = (ch.id.hashCode() % 360 + 360) % 360
            val bg = GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                intArrayOf(Color.HSVToColor(floatArrayOf(hue.toFloat(), 0.45f, 0.28f)), Color.rgb(11, 16, 32)),
            )
            tile.setBackground(bg)

            initials.text = ch.name.trim().split(" ").take(2).joinToString("") { it.take(1).uppercase() }
            initials.visibility = View.VISIBLE
            logo.visibility = View.VISIBLE

            if (ch.logo.isBlank()) {
                logo.visibility = View.GONE
            } else {
                logo.load(ch.logo) {
                    crossfade(true)
                    listener(
                        onSuccess = { _, _ -> initials.visibility = View.GONE },
                        onError = { _, _ -> initials.visibility = View.VISIBLE },
                    )
                }
            }

            itemView.setOnClickListener { onClick(ch) }
            itemView.setOnLongClickListener {
                onLongClick(ch)
                true
            }
        }
    }
}

object Labels {
    private val map = mapOf(
        "general" to "Tổng hợp", "news" to "Tin tức", "sports" to "Thể thao",
        "movies" to "Phim", "series" to "Phim bộ", "kids" to "Thiếu nhi",
        "music" to "Âm nhạc", "entertainment" to "Giải trí", "culture" to "Văn hoá",
        "documentary" to "Tài liệu", "education" to "Giáo dục", "lifestyle" to "Đời sống",
        "comedy" to "Hài", "animation" to "Hoạt hình", "religious" to "Tôn giáo",
        "business" to "Kinh doanh", "shop" to "Mua sắm", "travel" to "Du lịch",
        "legislative" to "Nghị viện", "weather" to "Thời tiết", "family" to "Gia đình",
        "auto" to "Xe cộ", "cooking" to "Ẩm thực", "science" to "Khoa học", "tech" to "Công nghệ",
        "xxx" to "18+",
    )

    fun vi(id: String): String = map[id] ?: id
}
