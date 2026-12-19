import json
import os
import time
import requests

OVERPASS_MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]

HEADERS = {
    "User-Agent": "IranPharmacyDirectory/1.0 (https://github.com/local/iran-pharmacy-map)",
    "Accept": "application/json",
}

# Bounding box covering Iran: lat 25.0..40.0, lon 44.0..63.5
# Split into 3x4 = 12 tiles for fast, reliable Overpass queries
LAT_BANDS = [(25.0, 30.0), (30.0, 35.0), (35.0, 40.0)]
LON_BANDS = [(44.0, 49.0), (49.0, 54.0), (54.0, 59.0), (59.0, 63.5)]


def fetch_tile(lat1, lon1, lat2, lon2):
    query = f"""
[out:json][timeout:60];
(
  node["amenity"="pharmacy"]({lat1},{lon1},{lat2},{lon2});
  way["amenity"="pharmacy"]({lat1},{lon1},{lat2},{lon2});
  relation["amenity"="pharmacy"]({lat1},{lon1},{lat2},{lon2});
);
out center tags;
"""
    for attempt in range(len(OVERPASS_MIRRORS)):
        url = OVERPASS_MIRRORS[attempt]
        try:
            resp = requests.post(url, data={"data": query}, headers=HEADERS, timeout=75)
            if resp.status_code == 200:
                return resp.json().get("elements", [])
            print(f"  Mirror {url} returned HTTP {resp.status_code}", flush=True)
        except Exception as e:
            print(f"  Mirror {url} error: {e}", flush=True)
        time.sleep(2)
    raise RuntimeError(f"Failed tile ({lat1},{lon1},{lat2},{lon2})")


def main():
    os.makedirs("d:/1/Pharmacy/data/raw", exist_ok=True)
    all_elements = {}
    tile_idx = 0
    total_tiles = len(LAT_BANDS) * len(LON_BANDS)

    for lat1, lat2 in LAT_BANDS:
        for lon1, lon2 in LON_BANDS:
            tile_idx += 1
            print(f"[{tile_idx}/{total_tiles}] Fetching bbox ({lat1},{lon1}) -> ({lat2},{lon2})...", flush=True)
            elements = fetch_tile(lat1, lon1, lat2, lon2)
            for el in elements:
                key = f"{el['type']}/{el['id']}"
                all_elements[key] = el
            print(f"  Got {len(elements)} elements (unique total: {len(all_elements)})", flush=True)
            time.sleep(1)

    out_path = "d:/1/Pharmacy/data/raw/osm_pharmacies.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"elements": list(all_elements.values())}, f, ensure_ascii=False)
    print(f"Done! Saved {len(all_elements)} raw elements to {out_path}", flush=True)


if __name__ == "__main__":
    main()
