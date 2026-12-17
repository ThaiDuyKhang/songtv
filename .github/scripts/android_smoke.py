#!/usr/bin/env python3
"""Thử nhanh APK trên máy ảo Android: bấm qua các màn hình, chụp ảnh, bắt crash.
Dùng: python3 android_smoke.py <apk> <thư mục ảnh>"""
import os, re, subprocess, sys, time
import xml.etree.ElementTree as ET

APK, OUT = sys.argv[1], sys.argv[2]
PKG = "vn.songtv.app"
os.makedirs(OUT, exist_ok=True)
log = []


def adb(*a, timeout=60):
    try:
        return subprocess.run(["adb", *a], capture_output=True, text=True, timeout=timeout).stdout
    except subprocess.TimeoutExpired:
        return ""


def note(msg):
    print(msg, flush=True)
    log.append(msg)


step = [0]


def shot(name):
    step[0] += 1
    path = f"{OUT}/{step[0]:02d}-{name}.png"
    subprocess.run(f"adb exec-out screencap -p > '{path}'", shell=True, timeout=60)
    note(f"📸 {os.path.basename(path)}")


def dump():
    for _ in range(3):
        adb("shell", "rm", "-f", "/sdcard/ui.xml")
        adb("shell", "uiautomator", "dump", "/sdcard/ui.xml", timeout=40)
        x = adb("shell", "cat", "/sdcard/ui.xml")
        if "<hierarchy" in x:
            try:
                return ET.fromstring(x[x.index("<hierarchy"):])
            except ET.ParseError:
                pass
        time.sleep(2)
    return None


def dismiss_system_dialogs(root):
    """Máy ảo hay hiện "... isn't responding" của launcher → bấm Wait/Close app cho qua."""
    if root is None:
        return False
    texts = [n.get("text", "") for n in root.iter("node")]
    if not any("isn't responding" in t or "keeps stopping" in t for t in texts):
        return False
    for n in root.iter("node"):
        if n.get("text") in ("Wait", "Close app", "Close"):
            x1, y1, x2, y2 = map(int, re.findall(r"\d+", n.get("bounds", "[0,0][0,0]")))
            adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))
            note("🧹 đóng hộp thoại hệ thống của máy ảo")
            time.sleep(2)
            return True
    return False


def find(pred):
    root = dump()
    if dismiss_system_dialogs(root):
        root = dump()
    if root is None:
        return None
    for n in root.iter("node"):
        if pred(n):
            x1, y1, x2, y2 = map(int, re.findall(r"\d+", n.get("bounds", "[0,0][0,0]")))
            return (x1 + x2) // 2, (y1 + y2) // 2
    return None


def tap(pt):
    adb("shell", "input", "tap", str(pt[0]), str(pt[1]))


def tap_text(t, exact=False):
    pt = find(lambda n: (n.get("text", "") == t) if exact else (t in n.get("text", "")))
    if pt:
        tap(pt)
        note(f"👆 chữ “{t}”")
    else:
        note(f"⚠️ không thấy chữ “{t}”")
    return pt is not None


def tap_id(i):
    pt = find(lambda n: n.get("resource-id", "").endswith(":id/" + i))
    if pt:
        tap(pt)
        note(f"👆 id/{i}")
    else:
        note(f"⚠️ không thấy id/{i}")
    return pt is not None


def crashed():
    out = adb("logcat", "-d", "-v", "brief", "AndroidRuntime:E", "*:S")
    return "FATAL EXCEPTION" in out, out


size = re.findall(r"(\d+)x(\d+)", adb("shell", "wm", "size"))
W, H = map(int, size[-1]) if size else (1080, 1920)
note(f"Màn hình {W}x{H}")

adb("wait-for-device")
for _ in range(60):
    if adb("shell", "getprop", "sys.boot_completed").strip() == "1":
        break
    time.sleep(2)
time.sleep(10)  # để launcher của máy ảo khởi động xong, tránh hộp thoại "not responding"
adb("shell", "am", "broadcast", "-a", "android.intent.action.CLOSE_SYSTEM_DIALOGS")
adb("logcat", "-c")
note(adb("install", "-r", APK, timeout=240).strip())
adb("shell", "am", "start", "-n", f"{PKG}/.MainActivity")
time.sleep(18)
shot("trang-chu")
adb("shell", "input", "swipe", str(W // 2), str(int(H * 0.75)), str(W // 2), str(int(H * 0.3)), "400")
time.sleep(2)
shot("trang-chu-cuon")

tap_text("Kênh", exact=True)
time.sleep(10)
shot("tab-kenh")

if tap_id("btnCountry"):
    time.sleep(3)
    shot("chon-quoc-gia")
    adb("shell", "input", "keyevent", "KEYCODE_BACK")
    time.sleep(2)

tap_text("Tin tức")
time.sleep(3)
shot("loc-tin-tuc")

adb("shell", "input", "tap", str(W // 2), str(int(H * 0.08)))  # chạm ô tìm kiếm
if tap_id("browseSearch"):
    adb("shell", "input", "text", "vtv")
    time.sleep(3)
    adb("shell", "input", "keyevent", "KEYCODE_BACK")  # ẩn bàn phím
    time.sleep(1)
    shot("tim-vtv")

if not tap_id("card"):
    adb("shell", "input", "tap", str(W // 4), str(int(H * 0.45)))
time.sleep(20)
shot("trinh-phat-doc")

adb("shell", "input", "tap", str(W // 2), str(int(H * 0.15)))  # hiện bảng điều khiển
time.sleep(1)
if not tap_id("btnSource"):
    adb("shell", "input", "tap", str(W // 2), str(int(H * 0.15)))
    time.sleep(1)
    tap_id("btnSource")
time.sleep(2)
shot("chon-nguon")
adb("shell", "input", "keyevent", "KEYCODE_BACK")
time.sleep(1)

adb("shell", "input", "tap", str(W // 2), str(int(H * 0.15)))
time.sleep(1)
tap_id("btnFull")
time.sleep(6)
shot("toan-man-hinh")
adb("shell", "input", "tap", str(H // 2), str(W // 2))  # ngang: chạm giữa
time.sleep(1)
shot("toan-man-hinh-dieu-khien")
if tap_id("btnQuality"):
    time.sleep(2)
    shot("chon-do-phan-giai")
    adb("shell", "input", "keyevent", "KEYCODE_BACK")
    time.sleep(1)

adb("shell", "input", "tap", str(H // 2), str(W // 2))
time.sleep(1)
if tap_id("btnList"):
    time.sleep(2)
    shot("danh-sach-kenh")
adb("shell", "input", "keyevent", "KEYCODE_BACK")
time.sleep(2)
adb("shell", "input", "keyevent", "KEYCODE_BACK")
time.sleep(3)
adb("shell", "input", "keyevent", "KEYCODE_BACK")
time.sleep(3)
shot("quay-ve")

tap_text("Cài đặt", exact=True)
time.sleep(2)
shot("cai-dat")
tap_text("Thư viện", exact=True)
time.sleep(2)
shot("thu-vien")

bad, trace = crashed()
open(f"{OUT}/crash.txt", "w").write(trace if bad else "Không có crash.\n")
app_log = adb("logcat", "-d", "-v", "time", "-t", "4000")
open(f"{OUT}/logcat.txt", "w").write(app_log)
open(f"{OUT}/steps.txt", "w").write("\n".join(log) + "\n")
note("💥 CRASH" if bad else "✅ không crash")
sys.exit(0)
