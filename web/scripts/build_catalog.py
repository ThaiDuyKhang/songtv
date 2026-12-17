#!/usr/bin/env python3
"""Build static channel catalog (JSON) for the IPTV web app + Android app.

Source: iptv-org public API (https://iptv-org.github.io/api).
Output: public/catalog/{index.json,search.json,c/<CC>.json,featured.json}
"""
import json, os, sys, urllib.request, collections, re, time

BASE = "https://iptv-org.github.io/api"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "catalog")
CACHE = "/tmp/iptv-cache"

# ---------------------------------------------------------------------------
# Chỉ giữ những quốc gia / vùng lãnh thổ có nền điện ảnh - truyền hình lớn,
# hoặc có đông người Việt xem nhiều. Danh sách xếp theo THỨ TỰ ƯU TIÊN hiển thị
# (Việt Nam lên đầu). Thêm/bớt quốc gia chỉ cần sửa đúng danh sách này.
# ---------------------------------------------------------------------------
MAJOR = [
    # Đông Nam Á
    "VN", "TH", "PH", "ID", "MY", "SG", "MM", "KH", "LA", "MN",
    # Đông Bắc Á
    "CN", "KR", "JP", "TW", "HK", "MO",
    # Bắc Mỹ
    "US", "CA", "MX",
    # Châu Âu
    "UK", "FR", "DE", "IT", "ES", "PT", "NL", "BE", "CH", "AT", "IE",
    "SE", "NO", "DK", "FI", "IS", "PL", "CZ", "SK", "HU", "RO", "BG",
    "GR", "HR", "RS", "SI", "UA", "RU", "TR", "LT", "LV", "EE",
    # Nam Á
    "IN", "PK", "BD", "LK", "NP",
    # Trung Đông - Bắc Phi
    "IL", "SA", "AE", "QA", "KW", "EG", "MA", "IR",
    # Mỹ Latinh
    "BR", "AR", "CL", "CO", "PE", "VE", "EC", "UY", "BO", "PY", "CR", "PA", "DO", "GT",
    # Châu Úc - Phi
    "AU", "NZ", "ZA", "NG", "KE",
]
MAJOR_RANK = {c: i for i, c in enumerate(MAJOR)}
os.makedirs(CACHE, exist_ok=True)


def fetch(name):
    path = os.path.join(CACHE, name)
    if os.path.exists(path) and os.path.getsize(path) > 1000:
        return json.load(open(path))
    for attempt in range(3):
        try:
            with urllib.request.urlopen(f"{BASE}/{name}", timeout=90) as r:
                raw = r.read()
            open(path, "wb").write(raw)
            return json.loads(raw)
        except Exception as e:
            print(f"retry {name}: {e}", file=sys.stderr)
            time.sleep(2)
    raise SystemExit(f"cannot fetch {name}")


def slug(s):
    s = s.lower()
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s[:40] or "ch"


def main():
    channels = fetch("channels.json")
    streams = fetch("streams.json")
    cats = {c["id"]: c["name"] for c in fetch("categories.json")}
    countries = {c["code"]: c for c in fetch("countries.json")}

    by_id = {}
    for c in channels:
        if c.get("closed"):
            continue
        by_id[c["id"]] = c

    streams_by_ch = collections.defaultdict(list)
    for s in streams:
        cid = s.get("channel")
        if cid not in by_id:
            continue
        url = (s.get("url") or "").strip()
        if not url.startswith("http"):
            continue
        streams_by_ch[cid].append({
            "u": url,
            "q": s.get("quality") or "",
            "r": s.get("referrer") or "",
            "a": s.get("user_agent") or "",
        })

    def score(ch, urls):
        sc = len(urls) * 3
        if ch.get("logo"):
            sc += 6
        if any(u["q"] in ("1080p", "1080i", "4K", "2160p") for u in urls):
            sc += 8
        elif any(u["q"] for u in urls):
            sc += 4
        if ch.get("categories"):
            sc += 2
        return sc

    per_country = collections.defaultdict(list)
    search_rows = []
    for cid, urls in streams_by_ch.items():
        ch = by_id[cid]
        code = (ch.get("country") or "ZZ").upper()
        if code not in MAJOR_RANK:
            continue
        item = {
            "id": cid,
            "n": ch.get("name") or cid,
            "l": ch.get("logo") or "",
            "g": [k for k in (ch.get("categories") or []) if k in cats][:4],
            "c": code,
            "s": urls[:8],
            "w": ch.get("website") or "",
            "x": 1 if (ch.get("is_nsfw") or "xxx" in (ch.get("categories") or [])) else 0,
            "o": 1 if "Not 24/7" in (ch.get("alt_names") or []) else 0,
        }
        per_country[code].append(item)
        search_rows.append([item["n"], cid, code, item["x"]])

    total_ch = 0
    total_streams = 0
    country_index = []
    featured = []
    for code, items in per_country.items():
        items.sort(key=lambda it: (-score(by_id[it["id"]], it["s"]), it["n"].lower()))
        os.makedirs(os.path.join(OUT, "c"), exist_ok=True)
        with open(os.path.join(OUT, "c", f"{code}.json"), "w", encoding="utf-8") as f:
            json.dump(items, f, ensure_ascii=False, separators=(",", ":"))
        meta = countries.get(code, {"name": code, "flag": ""})
        total_ch += len(items)
        total_streams += sum(len(i["s"]) for i in items)
        country_index.append({
            "code": code,
            "name": meta.get("name") or code,
            "flag": meta.get("flag") or "",
            "count": len(items),
        })
        if code in ("VN", "US", "KR", "CN", "JP", "TH", "UK", "FR", "DE", "TW", "HK", "PH", "ID", "IN"):
            for it in items[:24]:
                if not it["x"]:
                    featured.append(it)

    country_index.sort(key=lambda c: MAJOR_RANK.get(c["code"], 999))
    # stable dedupe for featured
    seen = set()
    feat = []
    for it in featured:
        if it["id"] in seen:
            continue
        seen.add(it["id"])
        feat.append(it)
    feat.sort(key=lambda it: (-score(by_id[it["id"]], it["s"]), it["n"].lower()))

    cat_counts = collections.Counter()
    for items in per_country.values():
        for it in items:
            for g in it["g"]:
                cat_counts[g] += 1

    index = {
        "generated": time.strftime("%Y-%m-%d"),
        "total_channels": total_ch,
        "total_streams": total_streams,
        "countries": country_index,
        "categories": [
            {"id": k, "name": cats.get(k, k), "count": v}
            for k, v in cat_counts.most_common()
        ],
    }
    with open(os.path.join(OUT, "index.json"), "w", encoding="utf-8") as f:
        json.dump(index, f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(OUT, "featured.json"), "w", encoding="utf-8") as f:
        json.dump(feat, f, ensure_ascii=False, separators=(",", ":"))
    search_rows.sort(key=lambda r: r[0].lower())
    with open(os.path.join(OUT, "search.json"), "w", encoding="utf-8") as f:
        json.dump(search_rows, f, ensure_ascii=False, separators=(",", ":"))

    sizes = sum(os.path.getsize(os.path.join(dp, fn)) for dp, _, fs in os.walk(OUT) for fn in fs)
    print(f"channels={total_ch} streams={total_streams} countries={len(country_index)} "
          f"featured={len(feat)} total={sizes/1024/1024:.2f}MB")


if __name__ == "__main__":
    main()
