import io
import json
import os
import zipfile
import requests

HOTOSM_URL = "https://production-raw-data-api.s3.amazonaws.com/ISO3/IRN/health_facilities/hotosm_irn_health_facilities_osm_geojson.zip"
HEALTHSITES_URL = "https://data.humdata.org/dataset/c8c6a40f-6ff2-4210-86e7-2d63cb8c8c75/resource/8cf05bed-3a20-485f-b427-d57d829be447/download/iran.geojson"

RAW_DIR = "d:/1/Pharmacy/data/raw"


def main():
    os.makedirs(RAW_DIR, exist_ok=True)

    print("1. Downloading HOTOSM Iran Health Facilities GeoJSON ZIP...", flush=True)
    r1 = requests.get(HOTOSM_URL, timeout=120)
    r1.raise_for_status()
    with zipfile.ZipFile(io.BytesIO(r1.content)) as zf:
        print("   ZIP contents:", zf.namelist(), flush=True)
        zf.extractall(os.path.join(RAW_DIR, "hotosm"))

    print("2. Downloading Iran Healthsites GeoJSON...", flush=True)
    r2 = requests.get(HEALTHSITES_URL, timeout=120)
    r2.raise_for_status()
    hs_path = os.path.join(RAW_DIR, "iran_healthsites.geojson")
    with open(hs_path, "wb") as f:
        f.write(r2.content)
    print(f"   Saved {len(r2.content) // 1024} KB to {hs_path}", flush=True)


if __name__ == "__main__":
    main()
