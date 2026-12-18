package vn.songtv.app

import android.view.Gravity
import android.view.ViewGroup
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.appcompat.view.ContextThemeWrapper
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Đăng nhập bilibili.tv trong app: quét mã QR (hợp với TV), dán cookie SESSDATA,
 * hoặc dùng chung phiên đã đăng nhập trên web (dán "mã phiên" ở Cài đặt của web).
 */
object BiliLogin {
    fun show(act: ComponentActivity, onDone: () -> Unit) {
        val ctx = ContextThemeWrapper(act, R.style.Theme_SongTV)
        val dp = act.resources.displayMetrics.density
        fun toast(m: String) = Toast.makeText(act, m, Toast.LENGTH_LONG).show()

        val col = LinearLayout(ctx)
        col.orientation = LinearLayout.VERTICAL
        col.gravity = Gravity.CENTER_HORIZONTAL
        col.setPadding((20 * dp).toInt(), (8 * dp).toInt(), (20 * dp).toInt(), 0)
        val img = ImageView(ctx)
        val size = (220 * dp).toInt()
        col.addView(img, LinearLayout.LayoutParams(size, size))
        val status = TextView(ctx)
        status.text = "Đang lấy mã QR…"
        status.gravity = Gravity.CENTER
        status.setTextColor(ContextCompat.getColor(act, R.color.chalk_200))
        status.setPadding(0, (12 * dp).toInt(), 0, 0)
        col.addView(status, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))

        var job: Job? = null
        val dialog = MaterialAlertDialogBuilder(ctx)
            .setTitle("Đăng nhập bilibili.tv")
            .setView(col)
            .setPositiveButton("Dán cookie", null)
            .setNeutralButton("Mã phiên từ web", null)
            .setNegativeButton("Đóng", null)
            .create()
        dialog.setOnDismissListener { job?.cancel() }
        dialog.show()

        dialog.getButton(android.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            ask(ctx, "Dán cookie", "Trên máy tính: đăng nhập bilibili.tv → F12 → Application → Cookies → chép giá trị SESSDATA.", "SESSDATA hoặc cả dòng cookie") { v ->
                act.lifecycleScope.launch {
                    runCatching { Bili.loginCookie(v) }
                        .onSuccess { u -> toast("Đã đăng nhập: ${u?.name ?: "bilibili.tv"}"); dialog.dismiss(); onDone() }
                        .onFailure { toast(it.message ?: "Không đăng nhập được") }
                }
            }
        }
        dialog.getButton(android.app.AlertDialog.BUTTON_NEUTRAL).setOnClickListener {
            ask(ctx, "Dùng chung phiên với web", "Trên web ${Site.brand} đã đăng nhập: Cài đặt → Mã phiên (cho app) → Chép, rồi dán vào đây. Hai bên dùng chung cầu nối thì mới dùng chung được.", "32 ký tự") { v ->
                val sid = v.trim().lowercase()
                if (!Regex("^[a-f0-9]{32}$").matches(sid)) {
                    toast("Mã phiên phải gồm 32 ký tự 0-9, a-f")
                    return@ask
                }
                val old = Store.biliSid
                Store.biliSid = sid
                act.lifecycleScope.launch {
                    val u = runCatching { Bili.me() }.getOrNull()
                    if (u != null) {
                        toast("Đã dùng phiên của web: ${u.name}")
                        dialog.dismiss()
                        onDone()
                    } else {
                        Store.biliSid = old
                        toast("Mã phiên này chưa đăng nhập hoặc sai cầu nối")
                    }
                }
            }
        }

        job = act.lifecycleScope.launch {
            val (url, key) = runCatching { Bili.loginQr() }.getOrElse {
                status.text = "Không lấy được mã QR: ${it.message}\nDùng cách dán cookie hoặc mã phiên."
                return@launch
            }
            img.setImageBitmap(Bili.qr(url, 480))
            status.text = "Mở app Bilibili (Bstation) trên điện thoại → biểu tượng quét → quét mã này"
            while (isActive) {
                delay(2000)
                val (st, msg) = runCatching { Bili.poll(key) }.getOrElse { "wait" to "" }
                when (st) {
                    "scanned" -> status.text = "Đã quét — xác nhận đăng nhập trên điện thoại"
                    "expired" -> { status.text = "Mã hết hạn — đóng rồi mở lại"; return@launch }
                    "error" -> { status.text = msg.ifBlank { "Lỗi — dùng cách dán cookie" }; return@launch }
                    "ok" -> {
                        toast("Đã đăng nhập: $msg")
                        dialog.dismiss()
                        onDone()
                        return@launch
                    }
                }
            }
        }
    }

    /** Hộp nhập một dòng chữ. */
    fun ask(ctx: android.content.Context, title: String, message: String, hint: String, initial: String = "", onOk: (String) -> Unit) {
        val input = EditText(ctx)
        input.hint = hint
        input.setText(initial)
        input.setSingleLine(true)
        val wrap = FrameLayout(ctx)
        val p = (22 * ctx.resources.displayMetrics.density).toInt()
        wrap.setPadding(p, p / 3, p, 0)
        wrap.addView(input)
        MaterialAlertDialogBuilder(ctx)
            .setTitle(title)
            .setMessage(message)
            .setView(wrap)
            .setPositiveButton("OK") { _, _ -> input.text.toString().trim().takeIf { it.isNotEmpty() }?.let(onOk) }
            .setNegativeButton("Huỷ", null)
            .show()
    }
}
