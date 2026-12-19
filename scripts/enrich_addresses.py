import csv
import json
import math
import os
import re
import osmium

PBF_PATH = "d:/1/Pharmacy/data/raw/iran-latest.osm.pbf"
JSON_PATH = "d:/1/Pharmacy/app/data/pharmacies.json"
CSV_PATH = "d:/1/Pharmacy/data/pharmacies.csv"

GRID_SIZE = 0.004  # ~400m cells


def norm_fa(text):
    if not text:
        return ""
    text = str(text).strip()
    text = text.replace("ي", "ی").replace("ك", "ک").replace("ة", "ه")
    return re.sub(r"\s+", " ", text)


def dist_meters(lat1, lon1, lat2, lon2):
    dlat = (lat2 - lat1) * 111320.0
    dlon = (lon2 - lon1) * 111320.0 * math.cos(math.radians(lat1))
    return math.hypot(dlat, dlon)


class RoadAndPlaceHandler(osmium.SimpleHandler):
    def __init__(self, target_indices, pharmacies, grid):
        super().__init__()
        self.target_indices = target_indices
        self.pharmacies = pharmacies
        self.grid = grid
        self.best_road = {}   # idx -> (dist_m, road_name)
        self.best_place = {}  # idx -> (dist_m, place_name)

    def _nearby_targets(self, lat, lon, radius_cells=1):
        gx = int(lat / GRID_SIZE)
        gy = int(lon / GRID_SIZE)
        for dx in range(-radius_cells, radius_cells + 1):
            for dy in range(-radius_cells, radius_cells + 1):
                cell = self.grid.get((gx + dx, gy + dy))
                if cell:
                    for idx in cell:
                        yield idx

    def node(self, n):
        place = n.tags.get("place")
        if place in ("neighbourhood", "suburb", "quarter"):
            name = norm_fa(n.tags.get("name:fa") or n.tags.get("name"))
            if not name:
                return
            lat, lon = n.location.lat, n.location.lon
            for idx in self._nearby_targets(lat, lon, radius_cells=3):
                p = self.pharmacies[idx]
                d = dist_meters(p["lat"], p["lng"], lat, lon)
                if d <= 1500:
                    prev = self.best_place.get(idx)
                    if prev is None or d < prev[0]:
                        self.best_place[idx] = (d, name)

    def way(self, w):
        hw = w.tags.get("highway")
        if not hw:
            return
        name = norm_fa(w.tags.get("name:fa") or w.tags.get("name"))
        if not name:
            return

        # Quick bbox/node check against spatial grid
        for n in w.nodes:
            if not n.location.valid():
                continue
            lat, lon = n.location.lat, n.location.lon
            for idx in self._nearby_targets(lat, lon, radius_cells=1):
                p = self.pharmacies[idx]
                d = dist_meters(p["lat"], p["lng"], lat, lon)
                if d <= 250:
                    prev = self.best_road.get(idx)
                    if prev is None or d < prev[0]:
                        self.best_road[idx] = (d, name)


def main():
    with open(JSON_PATH, encoding="utf-8") as f:
        pharmacies = json.load(f)

    target_indices = [i for i, p in enumerate(pharmacies) if not p.get("address")]
    print(f"Total pharmacies: {len(pharmacies)}, missing address: {len(target_indices)}", flush=True)

    grid = {}
    for idx in target_indices:
        p = pharmacies[idx]
        key = (int(p["lat"] / GRID_SIZE), int(p["lng"] / GRID_SIZE))
        grid.setdefault(key, []).append(idx)

    print("Scanning PBF for nearby streets & neighborhoods...", flush=True)
    handler = RoadAndPlaceHandler(target_indices, pharmacies, grid)
    handler.apply_file(PBF_PATH, locations=True)

    enriched = 0
    for idx in target_indices:
        road = handler.best_road.get(idx)
        place = handler.best_place.get(idx)
        parts = []
        if place:
            parts.append(place[1])
        if road:
            parts.append(road[1])
        if parts:
            pharmacies[idx]["address"] = "، ".join(parts)
            enriched += 1

    with open(JSON_PATH, "w", encoding="utf-8") as f:
        json.dump(pharmacies, f, ensure_ascii=False, separators=(",", ":"))

    with open(CSV_PATH, "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(pharmacies[0].keys()))
        writer.writeheader()
        writer.writerows(pharmacies)

    total_with_addr = sum(1 for p in pharmacies if p.get("address"))
    print(
        f"Done! Enriched {enriched} pharmacies. Total with address: {total_with_addr}/{len(pharmacies)} "
        f"({total_with_addr * 100 / len(pharmacies):.1f}%)",
        flush=True,
    )


if __name__ == "__main__":
    main()
