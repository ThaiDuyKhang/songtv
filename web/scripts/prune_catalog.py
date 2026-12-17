#!/usr/bin/env python3
"""
Lọc danh sách kênh trong public/catalog/: chỉ giữ các nước châu Á + Mỹ, bỏ kênh tin chiến sự / quân sự.
Chạy sau build_catalog.py (mỗi lần cập nhật dữ liệu kênh):

    python3 scripts/build_catalog.py && python3 scripts/prune_catalog.py

Muốn giữ thêm nước nào thì thêm mã vào ALLOW; muốn bỏ thêm kênh nào thì thêm vào BLOCK.
"""
import json
import os
import re

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public")
CAT = os.path.join(ROOT, "catalog")

# Đông Nam Á, Đông Á, Nam Á, Mỹ
ALLOW = set("VN TH PH ID MY SG MM KH LA CN HK MO TW KR JP MN IN PK BD LK NP US".split())

# Kênh tin quốc tế/thời sự chiến sự, kênh quân sự (khớp theo id hoặc tên kênh)
BLOCK = re.compile(
    r"(^|\W)(military|army|navy|warfare|weapon|militar|frontline|ukraine|israel|gaza|i24|"
    r"al ?jazeera|press ?tv|trt ?world|al ?arabiya|al ?mayadeen|alalam|hispan ?tv|sputnik|zvezda)(\W|$)"
    r"|^cgtn(?!documentary|globalbiz)|^rt[a-z]*\.|^cctvweapon",
    re.I,
)


def load(name):
    with open(os.path.join(CAT, name), encoding="utf-8") as f:
        return json.load(f)


def save(name, data):
    with open(os.path.join(CAT, name), "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))


def blocked(ch):
    return bool(BLOCK.search(ch.get("id", "")) or BLOCK.search(ch.get("n", "")))


def main():
    idx = load("index.json")
    keep_ids, removed_ids = set(), set()
    countries, cat_count, streams = [], {}, 0

    for c in idx["countries"]:
        path = os.path.join(CAT, "c", f"{c['code']}.json")
        if not os.path.exists(path):
            continue
        chans = load(f"c/{c['code']}.json")
        if c["code"] not in ALLOW:
            removed_ids.update(ch["id"] for ch in chans)
            os.remove(path)
            continue
        kept = [ch for ch in chans if not blocked(ch)]
        removed_ids.update(ch["id"] for ch in chans if blocked(ch))
        save(f"c/{c['code']}.json", kept)
        keep_ids.update(ch["id"] for ch in kept)
        streams += sum(len(ch.get("s", [])) for ch in kept)
        for ch in kept:
            for g in set(ch.get("g", [])):
                cat_count[g] = cat_count.get(g, 0) + 1
        countries.append({**c, "count": len(kept)})

    countries.sort(key=lambda c: (c["code"] != "VN", -c["count"]))
    idx["countries"] = countries
    idx["categories"] = sorted(
        [{**c, "count": cat_count[c["id"]]} for c in idx["categories"] if cat_count.get(c["id"])],
        key=lambda c: -c["count"],
    )
    idx["total_channels"] = len(keep_ids)
    idx["total_streams"] = streams
    save("index.json", idx)

    save("featured.json", [ch for ch in load("featured.json") if ch["id"] in keep_ids])
    save("search.json", [r for r in load("search.json") if r[1] in keep_ids])
    save("logos.json", {k: v for k, v in load("logos.json").items() if k in keep_ids})

    # logo tải sẵn của kênh đã bỏ
    logos_dir = os.path.join(ROOT, "logos")
    gone = 0
    for fn in os.listdir(logos_dir) if os.path.isdir(logos_dir) else []:
        if fn.endswith(".webp") and fn[: -len(".webp")] in removed_ids:
            os.remove(os.path.join(logos_dir, fn))
            gone += 1

    print(f"giữ {len(keep_ids)} kênh / {len(countries)} nước, bỏ {len(removed_ids)} kênh, xoá {gone} logo")


if __name__ == "__main__":
    main()
