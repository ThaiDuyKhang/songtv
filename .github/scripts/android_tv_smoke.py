#!/usr/bin/env python3
"""Thử giao diện TV trên máy ảo Android TV: bấm remote ảo, chụp ảnh, bắt crash.
Dùng: python3 android_tv_smoke.py <apk> <thư mục ảnh>"""
import os, subprocess, sys, time

APK, OUT = sys.argv[1], sys.argv[2]
PKG = "vn.songtv.app"
os.makedirs(OUT, exist_ok=True)
log, step = [], [0]


def adb(*a, timeout=90):
    try:
        return subprocess.run(["adb", *a], capture_output=True, text=True, timeout=timeout).stdout
    except subprocess.TimeoutExpired:
        return ""


def note(m):
    print(m, flush=True)
    log.append(m)


def shot(name):
    step[0] += 1
    p = f"{OUT}/tv-{step[0]:02d}-{name}.png"
    subprocess.run(f"adb exec-out screencap -p > '{p}'", shell=True, timeout=60)
    note(f"📸 {os.path.basename(p)}")


def key(*names, wait=0.6):
    for n in names:
        adb("shell", "input", "keyevent", f"KEYCODE_{n}")
        time.sleep(wait)


adb("wait-for-device")
for _ in range(90):
    if adb("shell", "getprop", "sys.boot_completed").strip() == "1":
        break
    time.sleep(2)
time.sleep(15)
adb("logcat", "-c")
note(adb("install", "-r", APK, timeout=300).strip())
# mở như người dùng mở từ launcher (MainActivity tự chuyển sang giao diện TV)
adb("shell", "am", "start", "-n", f"{PKG}/.MainActivity")
time.sleep(30)
shot("trang-chu")
key("DPAD_DOWN", "DPAD_DOWN")
time.sleep(2)
shot("trang-chu-hang-bilibili")
key("DPAD_RIGHT", "DPAD_RIGHT", "DPAD_RIGHT")
time.sleep(2)
shot("chon-kenh-thu-4")
key("DPAD_DOWN")
time.sleep(2)
shot("hang-thu-2")
key("DPAD_LEFT", "DPAD_LEFT", "DPAD_LEFT", "DPAD_LEFT", "DPAD_LEFT")
time.sleep(1.5)
shot("menu-mo-rong")
# menu: Tìm kiếm, Trang chủ, Việt Nam, Tin tức...
key("DPAD_UP", "DPAD_UP", "DPAD_UP", "DPAD_UP", "DPAD_UP", "DPAD_UP", "DPAD_UP", "DPAD_UP", "DPAD_UP", "DPAD_UP", "DPAD_UP")
key("DPAD_DOWN", "DPAD_DOWN", "DPAD_DOWN")  # Tìm kiếm → Trang chủ → Việt Nam → Bilibili
key("DPAD_CENTER")
time.sleep(12)
shot("bilibili")
key("DPAD_DOWN")
time.sleep(1)
shot("bilibili-chon-video")
key("DPAD_CENTER")
time.sleep(30)
shot("bilibili-trinh-phat")
key("DPAD_CENTER")
time.sleep(1.5)
shot("bilibili-trinh-phat-dieu-khien")
key("BACK")
time.sleep(1)
key("BACK")
time.sleep(3)
shot("quay-lai")
key("DPAD_LEFT", "DPAD_LEFT", "DPAD_LEFT", "DPAD_LEFT")
key("DPAD_DOWN", "DPAD_DOWN", "DPAD_DOWN", "DPAD_DOWN", "DPAD_DOWN", "DPAD_DOWN")  # → Quốc gia
key("DPAD_CENTER")
time.sleep(3)
shot("quoc-gia")
key("DPAD_LEFT", "DPAD_LEFT")
key("DPAD_DOWN", "DPAD_DOWN")  # → Cài đặt
key("DPAD_CENTER")
time.sleep(2)
shot("cai-dat")

out = adb("logcat", "-d", "-v", "brief", "AndroidRuntime:E", "*:S")
bad = "FATAL EXCEPTION" in out
open(f"{OUT}/tv-crash.txt", "w").write(out if bad else "Không có crash.\n")
open(f"{OUT}/tv-steps.txt", "w").write("\n".join(log) + "\n")
note("💥 CRASH" if bad else "✅ không crash")
