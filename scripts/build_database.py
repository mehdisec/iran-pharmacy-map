import csv
import json
import math
import os
import re

PBF_PATH = "d:/1/Pharmacy/data/raw/pbf_pharmacies.json"
HOTOSM_PATH = "d:/1/Pharmacy/data/raw/hotosm/health_facilities.geojson"
HS_PATH = "d:/1/Pharmacy/data/raw/iran_healthsites.geojson"

OUT_JSON = "d:/1/Pharmacy/app/data/pharmacies.json"
OUT_CSV = "d:/1/Pharmacy/data/pharmacies.csv"

PROVINCE_FA = {
    "Alborz": "البرز",
    "Ardabil": "اردبیل",
    "Bushehr": "بوشهر",
    "Chaharmahal and Bakhtiari": "چهارمحال و بختیاری",
    "East Azerbaijan": "آذربایجان شرقی",
    "Fars": "فارس",
    "Gilan": "گیلان",
    "Golestan": "گلستان",
    "Hamadan": "همدان",
    "Hormozgan": "هرمزگان",
    "Ilam": "ایلام",
    "Isfahan": "اصفهان",
    "Kerman": "کرمان",
    "Kermanshah": "کرمانشاه",
    "Khuzestan": "خوزستان",
    "Kohgiluyeh and Boyer-Ahmad": "کهگیلویه و بویراحمد",
    "Kurdistan": "کردستان",
    "Lorestan": "لرستان",
    "Markazi": "مرکزی",
    "Mazandaran": "مازندران",
    "North Khorasan": "خراسان شمالی",
    "Qazvin": "قزوین",
    "Qom": "قم",
    "Razavi Khorasan": "خراسان رضوی",
    "Semnan": "سمنان",
    "Sistan and Baluchestan": "سیستان و بلوچستان",
    "South Khorasan": "خراسان جنوبی",
    "Tehran": "تهران",
    "West Azerbaijan": "آذربایجان غربی",
    "Yazd": "یزد",
    "Zanjan": "زنجان",
}


def norm_fa(text):
    if not text:
        return ""
    text = str(text).strip()
    text = text.replace("ي", "ی").replace("ك", "ک").replace("ة", "ه")
    text = re.sub(r"\s+", " ", text)
    return text


def first_non_empty(*vals):
    for v in vals:
        if v is not None:
            s = norm_fa(v)
            if s:
                return s
    return ""


def normalize_website(url):
    url = first_non_empty(url)
    if not url:
        return ""
    if url.startswith("@"):
        return f"https://instagram.com/{url.lstrip('@')}"
    if not re.match(r"^https?://", url, re.I):
        if "." in url:
            return f"https://{url}"
    return url


def normalize_phone(phone):
    phone = first_non_empty(phone)
    if not phone:
        return ""
    # Convert Persian/Arabic digits to ASCII for tel: compatibility
    trans = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
    phone = phone.translate(trans)
    # Keep first phone if multiple separated by ; or /
    phone = re.split(r"[;/,]", phone)[0].strip()
    return phone


def build_address(tags, hot_props=None, hs_props=None):
    full = first_non_empty(
        tags.get("addr:full"),
        hot_props.get("addr_full") if hot_props else "",
    )
    if full:
        return full
    parts = [
        first_non_empty(tags.get("addr:district"), tags.get("addr:suburb")),
        first_non_empty(tags.get("addr:street"), hs_props.get("addr_street") if hs_props else ""),
        first_non_empty(tags.get("addr:housename")),
        (f"پلاک {norm_fa(tags.get('addr:housenumber'))}" if tags.get("addr:housenumber") else ""),
    ]
    addr = "، ".join(p for p in parts if p)
    return addr


def detect_24_7(name, opening_hours):
    oh = (opening_hours or "").lower()
    if "24/7" in oh or "24 hours" in oh:
        return True
    if any(k in name for k in ("شبانه روزی", "شبانه‌روزی", "۲۴ ساعته", "24 ساعته")):
        return True
    return False


def detect_type(name, operator, is_24_7, tags):
    if is_24_7:
        return "24_7"
    combined = f"{name} {operator} {tags.get('building', '')} {tags.get('healthcare:speciality', '')}".lower()
    if any(k in combined for k in ("بیمارستان", "تخصصی", "فوق تخصصی", "کلینیک", "درمانگاه", "hospital", "clinic")):
        return "hospital"
    return "regular"


def nearest_province(lat, lon, prov_points):
    best_p = ""
    best_d = 1e9
    for plat, plon, pfa in prov_points:
        d = (lat - plat) ** 2 + (lon - plon) ** 2
        if d < best_d:
            best_d = d
            best_p = pfa
    return best_p if best_d < 1.5 else ""


def main():
    with open(PBF_PATH, encoding="utf-8") as f:
        pbf_items = json.load(f)

    with open(HOTOSM_PATH, encoding="utf-8") as f:
        hot_feats = json.load(f)["features"]

    with open(HS_PATH, encoding="utf-8") as f:
        hs_feats = json.load(f)["features"]

    # Index HOTOSM by id (e.g. "node/12345") and collect province reference points
    hot_by_id = {}
    prov_points = []
    for feat in hot_feats:
        props = feat.get("properties", {})
        fid = props.get("id")
        if fid:
            hot_by_id[fid] = props
        geom = feat.get("geometry") or {}
        coords = geom.get("coordinates")
        adm1 = props.get("adm1_name")
        if coords and adm1 in PROVINCE_FA:
            if geom.get("type") == "Point":
                prov_points.append((coords[1], coords[0], PROVINCE_FA[adm1]))

    # Index Healthsites by "osm_type/osm_id"
    hs_by_id = {}
    for feat in hs_feats:
        props = feat.get("properties", {})
        otype = props.get("osm_type")
        oid = props.get("osm_id")
        if otype and oid:
            hs_by_id[f"{otype}/{oid}"] = props

    records = []
    seen_coords = set()

    for item in pbf_items:
        tags = item.get("tags", {})
        if tags.get("disused:amenity") or tags.get("abandoned:amenity"):
            continue
        # Only keep items actually inside Iran if addr:country is explicitly non-IR
        country = tags.get("addr:country", "").upper()
        if country and country != "IR":
            continue

        lat = round(float(item["lat"]), 6)
        lng = round(float(item["lon"]), 6)
        osm_key = f"{item['osm_type']}/{item['osm_id']}"

        hot_props = hot_by_id.get(osm_key, {})
        hs_props = hs_by_id.get(osm_key, {})

        name = first_non_empty(
            tags.get("name:fa"),
            tags.get("name"),
            hot_props.get("name_fa"),
            hot_props.get("name"),
            hs_props.get("name"),
        )
        if not name:
            name = "داروخانه"

        # Deduplicate exact same location & name
        coord_sig = (round(lat, 4), round(lng, 4), name)
        if coord_sig in seen_coords:
            continue
        seen_coords.add(coord_sig)

        name_en = first_non_empty(tags.get("name:en"), hot_props.get("name_en"))
        adm1 = hot_props.get("adm1_name", "")
        province = PROVINCE_FA.get(adm1, "")
        if not province:
            province = nearest_province(lat, lng, prov_points)

        city = first_non_empty(
            tags.get("addr:city"),
            hot_props.get("addr_city"),
            hs_props.get("addr_city"),
            hot_props.get("adm2_name"),
        )

        address = build_address(tags, hot_props, hs_props)
        phone = normalize_phone(
            first_non_empty(
                tags.get("phone"),
                tags.get("contact:phone"),
                tags.get("mobile"),
                tags.get("contact:mobile"),
            )
        )
        website = normalize_website(
            first_non_empty(
                tags.get("website"),
                tags.get("contact:website"),
                tags.get("url"),
                hs_props.get("url"),
                tags.get("contact:instagram"),
            )
        )
        opening_hours = first_non_empty(tags.get("opening_hours"), hs_props.get("opening_hours"))
        operator = first_non_empty(tags.get("operator"), hs_props.get("operator"))
        is_24_7 = detect_24_7(name, opening_hours)
        ptype = detect_type(name, operator, is_24_7, tags)
        wheelchair = tags.get("wheelchair") == "yes"

        records.append({
            "id": osm_key,
            "name": name,
            "name_en": name_en,
            "lat": lat,
            "lng": lng,
            "province": province,
            "city": city,
            "address": address,
            "phone": phone,
            "website": website,
            "opening_hours": opening_hours,
            "is_24_7": is_24_7,
            "type": ptype,
            "operator": operator,
            "wheelchair": wheelchair,
        })

    # Sort by province, city, name
    records.sort(key=lambda r: (r["province"], r["city"], r["name"]))

    os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(records, f, ensure_ascii=False, separators=(",", ":"))

    with open(OUT_CSV, "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(records[0].keys()))
        writer.writeheader()
        writer.writerows(records)

    size_kb = os.path.getsize(OUT_JSON) // 1024
    stats = {
        "total": len(records),
        "with_province": sum(1 for r in records if r["province"]),
        "with_city": sum(1 for r in records if r["city"]),
        "with_address": sum(1 for r in records if r["address"]),
        "with_phone": sum(1 for r in records if r["phone"]),
        "with_website": sum(1 for r in records if r["website"]),
        "is_24_7": sum(1 for r in records if r["is_24_7"]),
        "hospital": sum(1 for r in records if r["type"] == "hospital"),
        "json_size_kb": size_kb,
    }
    print("Database built successfully:", json.dumps(stats, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
