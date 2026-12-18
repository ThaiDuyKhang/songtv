package vn.songtv.app

import android.view.View
import android.widget.GridLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.PopupMenu
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.view.ContextThemeWrapper
import androidx.lifecycle.lifecycleScope
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import kotlinx.coroutines.launch

/**
 * Nút tài khoản ở thanh trên (giống web): chưa đăng nhập → hộp đăng nhập / đăng ký;
 * đã đăng nhập → ảnh đại diện, bấm mở menu: yêu thích, đã xem, video đang xem, kênh theo dõi,
 * tài khoản Bilibili, đổi ảnh đại diện, đồng bộ, cài đặt, đăng xuất.
 */
object AccountMenu {
    /** Vẽ nút theo trạng thái đăng nhập. */
    fun paint(btn: ImageView) {
        val dp = btn.resources.displayMetrics.density
        if (Sync.loggedIn) {
            btn.setImageResource(Avatars.res(Avatars.current()))
            btn.imageTintList = null
            btn.background = null
            btn.setPadding((2 * dp).toInt(), (2 * dp).toInt(), (2 * dp).toInt(), (2 * dp).toInt())
            btn.contentDescription = "Tài khoản ${Store.accUser}"
        } else {
            btn.setImageResource(R.drawable.ic_login)
            btn.imageTintList = android.content.res.ColorStateList.valueOf(androidx.core.content.ContextCompat.getColor(btn.context, R.color.ink_950))
            btn.setBackgroundResource(R.drawable.bg_chip_on)
            btn.setPadding((10 * dp).toInt(), (10 * dp).toInt(), (10 * dp).toInt(), (10 * dp).toInt())
            btn.contentDescription = "Đăng nhập"
        }
    }

    fun onClick(act: MainActivity, anchor: View) {
        if (!Sync.loggedIn) {
            Sync.loginDialog(act) { act.applyBrand() }
            return
        }
        val ctx = ContextThemeWrapper(act, R.style.Theme_SongTV)
        val menu = PopupMenu(ctx, anchor)
        val m = menu.menu
        val head = m.add(0, 0, 0, Store.accUser + if (Site.canEdit) "  ·  Quản trị" else "")
        head.isEnabled = false
        m.add(1, 1, 1, "Kênh yêu thích")
        m.add(1, 2, 2, "Kênh đã xem")
        m.add(1, 3, 3, "Video đang xem")
        m.add(1, 4, 4, "Kênh đang theo dõi")
        val bili = m.add(2, 5, 5, "Tài khoản Bilibili")
        m.add(3, 6, 6, "Đổi ảnh đại diện")
        m.add(3, 7, 7, "Đồng bộ ngay")
        m.add(3, 8, 8, "Cài đặt")
        m.add(4, 9, 9, "Đăng xuất")
        // tên tài khoản bilibili.tv (đăng nhập ở cầu nối)
        act.lifecycleScope.launch {
            val u = runCatching { Bili.me() }.getOrNull()
            bili.title = "Tài khoản Bilibili · " + (u?.name ?: "chưa đăng nhập")
        }
        menu.setOnMenuItemClickListener { item ->
            when (item.itemId) {
                1 -> act.openLibrary(LibraryTab.FAV)
                2 -> act.openLibrary(LibraryTab.RECENT)
                3, 4 -> act.openTab("bili")
                5 -> act.lifecycleScope.launch {
                    act.openTab("bili")
                    val u = runCatching { Bili.me() }.getOrNull()
                    if (u == null) BiliLogin.show(act) { act.reloadBili() }
                    else Toast.makeText(act, "Đã đăng nhập Bilibili: ${u.name}", Toast.LENGTH_SHORT).show()
                }
                6 -> pickAvatar(act)
                7 -> act.lifecycleScope.launch {
                    Sync.syncNow()
                    Toast.makeText(act, if (Sync.lastError.isBlank()) "Đã đồng bộ" else Sync.lastError, Toast.LENGTH_SHORT).show()
                }
                8 -> act.openTab("settings")
                9 -> act.lifecycleScope.launch {
                    Sync.signOut()
                    act.applyBrand()
                    act.settings.refresh()
                }
            }
            true
        }
        menu.show()
    }

    /** Lưới 12 ảnh đại diện hoạt hình. */
    fun pickAvatar(act: MainActivity) {
        val ctx = ContextThemeWrapper(act, R.style.Theme_SongTV)
        val dp = act.resources.displayMetrics.density
        val cur = Avatars.current()
        val grid = GridLayout(ctx).apply {
            columnCount = 4
            setPadding((16 * dp).toInt(), (8 * dp).toInt(), (16 * dp).toInt(), 0)
        }
        val dialog = MaterialAlertDialogBuilder(ctx).setTitle("Chọn ảnh đại diện").setView(grid).setNegativeButton("Đóng", null).create()
        val w = ((act.resources.configuration.screenWidthDp.coerceAtMost(420) - 80) / 4)
        Avatars.ALL.forEach { (id, name) ->
            val cell = LinearLayout(ctx).apply {
                orientation = LinearLayout.VERTICAL
                gravity = android.view.Gravity.CENTER_HORIZONTAL
                setPadding(0, (6 * dp).toInt(), 0, (6 * dp).toInt())
                isClickable = true
                isFocusable = true
                if (id == cur) setBackgroundResource(R.drawable.bg_avatar_sel)
                setOnClickListener {
                    Avatars.set(id)
                    dialog.dismiss()
                }
            }
            cell.addView(ImageView(ctx).apply {
                setImageResource(Avatars.res(id))
                layoutParams = LinearLayout.LayoutParams(((w - 16) * dp).toInt(), ((w - 16) * dp).toInt())
            })
            cell.addView(TextView(ctx).apply {
                text = name
                textSize = 11.5f
                setTextColor(androidx.core.content.ContextCompat.getColor(act, R.color.chalk_300))
                gravity = android.view.Gravity.CENTER
            })
            grid.addView(cell, GridLayout.LayoutParams().apply { width = (w * dp).toInt() })
        }
        dialog.show()
    }
}
