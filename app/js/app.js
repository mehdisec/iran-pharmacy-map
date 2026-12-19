(() => {
  "use strict";

  const CONFIG = Object.assign(
    {
      dataUrl: "./data/pharmacies.json",
      defaultCenter: [32.4279, 53.688], // Iran center
      defaultZoom: 5,
      userZoom: 14,
      maxListItems: 80,
    },
    window.PHARMACY_MAP_CONFIG || {}
  );

  const STORAGE_KEY = "pm_settings_v1";
  const IMPORT_STORAGE_KEY = "pm_imported_pharmacies_v1";

  function loadImportedPharmacies() {
    try {
      const arr = JSON.parse(localStorage.getItem(IMPORT_STORAGE_KEY) || "[]");
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function saveImportedPharmacies(list) {
    try {
      localStorage.setItem(IMPORT_STORAGE_KEY, JSON.stringify(list));
    } catch (_) {}
  }

  function loadSettings() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    } catch (_) {}
    return {
      neshanKey: saved.neshanKey || CONFIG.neshanKey || "",
      baladKey: saved.baladKey || CONFIG.baladKey || "",
      baseLayer: saved.baseLayer || "ofm_liberty",
    };
  }

  function saveSettings(next) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch (_) {}
  }

  const state = {
    basePharmacies: [],
    importedPharmacies: loadImportedPharmacies(),
    allPharmacies: [],
    filtered: [],
    markersById: new Map(),
    userLocation: null, // { lat, lng }
    userMarker: null,
    userCircle: null,
    activeFilter: "all",
    selectedProvince: "",
    searchQuery: "",
    selectedPharmacy: null,
    map: null,
    baseLayer: null,
    clusterGroup: null,
    settings: loadSettings(),
  };

  // DOM Elements
  const el = {
    sidebar: document.getElementById("pm-sidebar"),
    sheetToggle: document.getElementById("pm-sheet-toggle"),
    subtitle: document.getElementById("pm-subtitle"),
    searchInput: document.getElementById("pm-search-input"),
    searchClear: document.getElementById("pm-search-clear"),
    provinceSelect: document.getElementById("pm-province-select"),
    chips: document.querySelectorAll(".pm-chip"),
    listHeader: document.getElementById("pm-list-header"),
    visibleCount: document.getElementById("pm-visible-count"),
    exportCsvBtn: document.getElementById("pm-export-csv-btn"),
    nearbyBtn: document.getElementById("pm-nearby-btn"),
    list: document.getElementById("pm-list"),
    detail: document.getElementById("pm-detail"),
    locateBtn: document.getElementById("pm-locate-btn"),
    fitIranBtn: document.getElementById("pm-fit-iran-btn"),
    layersBtn: document.getElementById("pm-layers-btn"),
    layersMenu: document.getElementById("pm-layers-menu"),
    layerOpts: document.querySelectorAll(".pm-layer-opt"),
    settingsBtn: document.getElementById("pm-settings-btn"),
    settingsModal: document.getElementById("pm-settings-modal"),
    settingsBackdrop: document.getElementById("pm-settings-backdrop"),
    settingsClose: document.getElementById("pm-settings-close"),
    neshanKeyInput: document.getElementById("pm-neshan-key"),
    baladKeyInput: document.getElementById("pm-balad-key"),
    settingsSave: document.getElementById("pm-settings-save"),
    settingsClear: document.getElementById("pm-settings-clear"),
    csvSampleBtn: document.getElementById("pm-csv-sample-btn"),
    csvFileInput: document.getElementById("pm-csv-file"),
    csvClearBtn: document.getElementById("pm-csv-clear-btn"),
    importStatus: document.getElementById("pm-import-status"),
    toast: document.getElementById("pm-toast"),
  };

  // Helpers
  function escapeHtml(str) {
    if (!str) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeText(str) {
    if (!str) return "";
    return String(str)
      .trim()
      .toLowerCase()
      .replace(/ي/g, "ی")
      .replace(/ك/g, "ک")
      .replace(/ة/g, "ه")
      .replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
      .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
  }

  function toPersianDigits(num) {
    return String(num).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]);
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function formatDistance(km) {
    if (km == null) return "";
    if (km < 1) {
      return `${toPersianDigits(Math.round(km * 1000))} متر`;
    }
    return `${toPersianDigits(km.toFixed(1))} کیلومتر`;
  }

  let toastTimer = null;
  function showToast(msg, duration = 3500) {
    el.toast.textContent = msg;
    el.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.classList.add("hidden");
    }, duration);
  }

  function getTypeMeta(p) {
    if (p.type === "24_7" || p.is_24_7) {
      return { label: "شبانه‌روزی", badgeClass: "pm-badge-24", markerClass: "pm-marker-24" };
    }
    if (p.type === "hospital") {
      return { label: "بیمارستانی / تخصصی", badgeClass: "pm-badge-hosp", markerClass: "pm-marker-hosp" };
    }
    return { label: "روزانه", badgeClass: "pm-badge-reg", markerClass: "pm-marker-reg" };
  }

  function createMapLibreLayer(styleUrl, persianLabels = true) {
    if (!window.maplibregl || !L.maplibreGL) {
      throw new Error("MapLibre not available");
    }
    if (
      typeof maplibregl.getRTLTextPluginStatus === "function" &&
      maplibregl.getRTLTextPluginStatus() === "unavailable"
    ) {
      maplibregl.setRTLTextPlugin(
        "https://unpkg.com/@mapbox/mapbox-gl-rtl-text@0.2.3/mapbox-gl-rtl-text.js",
        true
      );
    }
    const glLayer = L.maplibreGL({
      style: styleUrl,
      attributionControl: false,
    });
    if (persianLabels) {
      glLayer.on("add", () => {
        const glMap = glLayer.getMaplibreMap && glLayer.getMaplibreMap();
        if (!glMap) return;
        glMap.on("load", () => {
          const style = glMap.getStyle();
          if (!style || !Array.isArray(style.layers)) return;
          style.layers.forEach((layer) => {
            if (layer.type === "symbol" && layer.layout && layer.layout["text-field"]) {
              try {
                glMap.setLayoutProperty(layer.id, "text-field", [
                  "coalesce",
                  ["get", "name:fa"],
                  ["get", "name"],
                ]);
              } catch (_) {}
            }
          });
        });
      });
    }
    return glLayer;
  }

  function setBaseLayer(layerId) {
    if (!state.map) return;

    if (layerId === "neshan" && !state.settings.neshanKey) {
      openSettingsModal();
      showToast("برای استفاده از نقشه نشان، ابتدا کلید API نشان را وارد کنید.");
      return;
    }
    if (layerId === "balad" && !state.settings.baladKey) {
      openSettingsModal();
      showToast("برای استفاده از نقشه بلد، ابتدا کلید API بلد را وارد کنید.");
      return;
    }

    let nextLayer = null;
    try {
      if (layerId === "ofm_liberty") {
        nextLayer = createMapLibreLayer("https://tiles.openfreemap.org/styles/liberty", true);
      } else if (layerId === "ofm_positron") {
        nextLayer = createMapLibreLayer("https://tiles.openfreemap.org/styles/positron", true);
      } else if (layerId === "esri_satellite") {
        nextLayer = L.tileLayer(
          "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
          { maxZoom: 19, attribution: "&copy; Esri" }
        );
      } else if (layerId === "neshan") {
        nextLayer = L.tileLayer(
          `https://api.neshan.org/v1/vector/{z}/{x}/{y}.png?key=${encodeURIComponent(state.settings.neshanKey)}`,
          { maxZoom: 19, minZoom: 1, attribution: "&copy; Neshan" }
        );
      } else if (layerId === "balad") {
        nextLayer = createMapLibreLayer(
          `https://tile-vector.services.balad.ir/styles/vector.json?api_key=${encodeURIComponent(state.settings.baladKey)}`,
          false
        );
      } else {
        nextLayer = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: "&copy; OpenStreetMap",
        });
      }
    } catch (err) {
      console.warn("Base layer fallback to OSM:", err);
      nextLayer = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap",
      });
      layerId = "osm_standard";
    }

    if (state.baseLayer) {
      state.map.removeLayer(state.baseLayer);
    }
    state.baseLayer = nextLayer.addTo(state.map);
    state.settings.baseLayer = layerId;
    saveSettings(state.settings);

    el.layerOpts.forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-layer") === layerId);
    });
  }

  function parseCsv(text) {
    const clean = text.replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let cell = "";
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (inQuotes) {
        if (ch === '"' && clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cell += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ",") {
          row.push(cell.trim());
          cell = "";
        } else if (ch === "\r" || ch === "\n") {
          if (ch === "\r" && clean[i + 1] === "\n") i++;
          row.push(cell.trim());
          if (row.some((c) => c !== "")) rows.push(row);
          row = [];
          cell = "";
        } else {
          cell += ch;
        }
      }
    }
    if (cell !== "" || row.length > 0) {
      row.push(cell.trim());
      if (row.some((c) => c !== "")) rows.push(row);
    }
    return rows;
  }

  function parseBool(val) {
    const s = String(val || "").trim().toLowerCase();
    return s === "true" || s === "1" || s === "yes" || s === "بله";
  }

  function csvEscape(val) {
    const s = val == null ? "" : String(val);
    if (/[",\r\n]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  function exportFilteredCsv() {
    const list = state.filtered;
    if (!list || list.length === 0) {
      showToast("داروخانه‌ای برای خروجی گرفتن وجود ندارد.");
      return;
    }
    const headers = [
      "id", "name", "name_en", "lat", "lng", "province", "city",
      "address", "phone", "website", "opening_hours", "is_24_7", "type", "operator", "wheelchair"
    ];
    const lines = [headers.join(",")];
    list.forEach((p) => {
      lines.push(headers.map((h) => csvEscape(p[h])).join(","));
    });
    const csvContent = "\uFEFF" + lines.join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `iran-pharmacies-${state.selectedProvince || "all"}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`${toPersianDigits(list.length)} داروخانه در فایل CSV ذخیره شد.`);
  }

  function downloadSampleCsv() {
    const sample =
      "\uFEFF" +
      "name,lat,lng,province,city,address,phone,website,opening_hours,is_24_7,type,operator,wheelchair\n" +
      "داروخانه شبانه‌روزی نمونه,35.6892,51.3890,تهران,تهران,خیابان انقلاب نرسیده به میدان فردوسی,02166000000,https://example.ir,24/7,true,24_7,,true\n" +
      "داروخانه دکتر آزمایشی,35.7219,51.3347,تهران,تهران,بلوار مرزداران خیابان ابراهیمی,02144000000,,08:00-22:00,false,regular,,false\n";
    const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sample-pharmacies.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function handleCsvImport(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rows = parseCsv(String(reader.result || ""));
        if (rows.length < 2) {
          showToast("فایل CSV خالی است یا سطر داده ندارد.");
          return;
        }
        const headers = rows[0].map((h) => h.trim().toLowerCase());
        const idx = (k) => headers.indexOf(k);
        if (idx("name") === -1 || idx("lat") === -1 || idx("lng") === -1) {
          showToast("ستون‌های الزامی name, lat, lng در فایل CSV یافت نشد.");
          return;
        }

        const imported = [];
        for (let r = 1; r < rows.length; r++) {
          const cols = rows[r];
          const get = (k) => (idx(k) !== -1 && cols[idx(k)] !== undefined ? cols[idx(k)].trim() : "");
          const lat = parseFloat(get("lat"));
          const lng = parseFloat(get("lng"));
          const name = get("name");
          if (!name || !Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
            continue;
          }
          const is247 = parseBool(get("is_24_7"));
          const rawType = get("type");
          const ptype = rawType === "24_7" || rawType === "hospital" || rawType === "regular"
            ? rawType
            : is247
              ? "24_7"
              : "regular";

          imported.push({
            id: get("id") || `csv/${Date.now()}_${r}`,
            name,
            name_en: get("name_en"),
            lat: Number(lat.toFixed(6)),
            lng: Number(lng.toFixed(6)),
            province: get("province"),
            city: get("city"),
            address: get("address"),
            phone: get("phone"),
            website: get("website"),
            opening_hours: get("opening_hours"),
            is_24_7: is247 || ptype === "24_7",
            type: ptype,
            operator: get("operator"),
            wheelchair: parseBool(get("wheelchair")),
          });
        }

        if (imported.length === 0) {
          showToast("هیچ ردیف معتبری با مختصات صحیح در فایل پیدا نشد.");
          return;
        }

        state.importedPharmacies = state.importedPharmacies.concat(imported);
        saveImportedPharmacies(state.importedPharmacies);
        mergeAndRefreshData(true);
        showToast(`${toPersianDigits(imported.length)} داروخانه جدید با موفقیت اضافه شد.`);
      } catch (err) {
        console.error("CSV import error:", err);
        showToast("خطا در خواندن فایل CSV.");
      } finally {
        el.csvFileInput.value = "";
      }
    };
    reader.readAsText(file, "UTF-8");
  }

  function openSettingsModal() {
    el.neshanKeyInput.value = state.settings.neshanKey || "";
    el.baladKeyInput.value = state.settings.baladKey || "";
    updateImportStatus();
    el.settingsModal.classList.remove("hidden");
  }

  function closeSettingsModal() {
    el.settingsModal.classList.add("hidden");
  }

  // Initialize Map with Persian Vector Labels (fallback to OSM Raster)
  function initMap() {
    const map = L.map("pm-map", {
      center: CONFIG.defaultCenter,
      zoom: CONFIG.defaultZoom,
      zoomControl: false,
    });
    state.map = map;

    L.control.zoom({ position: "bottomright" }).addTo(map);
    setBaseLayer(state.settings.baseLayer || "ofm_liberty");

    let clusterGroup = null;
    try {
      if (typeof L.markerClusterGroup === "function") {
        clusterGroup = L.markerClusterGroup({
          chunkedLoading: true,
          maxClusterRadius: 48,
          spiderfyOnMaxZoom: true,
          showCoverageOnHover: false,
        });
        map.addLayer(clusterGroup);
      }
    } catch (err) {
      console.warn("MarkerCluster fallback to LayerGroup:", err);
      clusterGroup = null;
    }

    if (!clusterGroup) {
      clusterGroup = L.layerGroup().addTo(map);
    }

    map.on("moveend zoomend", () => {
      if (!state.selectedPharmacy) {
        renderVisibleList();
      }
    });

    state.clusterGroup = clusterGroup;
  }

  function mergeAndRefreshData(fitImported = false) {
    const byId = new Map();
    state.basePharmacies.forEach((p) => byId.set(p.id, p));
    state.importedPharmacies.forEach((p) => byId.set(p.id, p));
    state.allPharmacies = Array.from(byId.values());

    el.subtitle.textContent = `${toPersianDigits(state.allPharmacies.length)} داروخانه ثبت‌شده در سراسر ایران`;
    populateProvinces(state.allPharmacies);
    applyFilters(fitImported);
    updateImportStatus();
  }

  function updateImportStatus() {
    if (!el.importStatus) return;
    if (state.importedPharmacies.length > 0) {
      el.importStatus.textContent = `${toPersianDigits(state.importedPharmacies.length)} داروخانه ایمپورت‌شده فعال است.`;
    } else {
      el.importStatus.textContent = "";
    }
  }

  // Load Database
  async function loadData() {
    try {
      const resp = await fetch(CONFIG.dataUrl);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      state.basePharmacies = data;
      mergeAndRefreshData(false);
      requestUserLocation(true);
    } catch (err) {
      console.error("Failed to load pharmacies:", err);
      el.subtitle.textContent = `خطا در بارگذاری اطلاعات: ${err && err.message ? err.message : err}`;
      showToast("بارگذاری دیتابیس داروخانه‌ها با خطا مواجه شد.");
    }
  }

  function populateProvinces(data) {
    const prev = el.provinceSelect.value;
    el.provinceSelect.innerHTML = `<option value="">همه استان‌ها (کل ایران)</option>`;
    const counts = new Map();
    data.forEach((p) => {
      if (p.province) counts.set(p.province, (counts.get(p.province) || 0) + 1);
    });
    const provinces = Array.from(counts.keys()).sort((a, b) => a.localeCompare(b, "fa"));
    const frag = document.createDocumentFragment();
    provinces.forEach((prov) => {
      const opt = document.createElement("option");
      opt.value = prov;
      opt.textContent = `${prov} (${toPersianDigits(counts.get(prov))})`;
      frag.appendChild(opt);
    });
    el.provinceSelect.appendChild(frag);
    if (prev && counts.has(prev)) {
      el.provinceSelect.value = prev;
    }
  }

  // Filtering & Markers
  function applyFilters(fitBounds = false) {
    const q = normalizeText(state.searchQuery);
    const prov = state.selectedProvince;
    const filter = state.activeFilter;

    state.filtered = state.allPharmacies.filter((p) => {
      if (prov && p.province !== prov) return false;
      if (filter === "24_7" && !p.is_24_7 && p.type !== "24_7") return false;
      if (filter === "hospital" && p.type !== "hospital") return false;
      if (filter === "phone" && !p.phone) return false;
      if (filter === "wheelchair" && !p.wheelchair) return false;

      if (q) {
        const haystack = normalizeText(
          `${p.name} ${p.name_en} ${p.city} ${p.province} ${p.address}`
        );
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    rebuildMarkers();

    if (fitBounds && state.filtered.length > 0) {
      const bounds = L.latLngBounds(state.filtered.map((p) => [p.lat, p.lng]));
      state.map.fitBounds(bounds, { padding: [40, 40], maxZoom: 13 });
    } else {
      renderVisibleList();
    }
  }

  function rebuildMarkers() {
    if (!state.clusterGroup) return;
    state.clusterGroup.clearLayers();
    state.markersById.clear();

    const markers = state.filtered.map((p) => {
      const meta = getTypeMeta(p);
      const icon = L.divIcon({
        className: "",
        html: `<div class="pm-marker ${meta.markerClass}"></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });

      const marker = L.marker([p.lat, p.lng], { icon });
      marker.on("click", () => selectPharmacy(p, false));

      const popupHtml = `
        <div class="pm-popup-title">${escapeHtml(p.name)}</div>
        <div class="pm-popup-sub">${escapeHtml(meta.label)}${p.city ? ` • ${escapeHtml(p.city)}` : ""}</div>
        <button class="pm-popup-btn" data-pid="${escapeHtml(p.id)}">مشاهده جزئیات و مسیریابی</button>
      `;
      marker.bindPopup(popupHtml);
      marker.on("popupopen", (e) => {
        const btn = e.popup.getElement()?.querySelector(".pm-popup-btn");
        if (btn) {
          btn.addEventListener("click", () => selectPharmacy(p, false));
        }
      });

      state.markersById.set(p.id, marker);
      return marker;
    });

    if (typeof state.clusterGroup.addLayers === "function") {
      state.clusterGroup.addLayers(markers);
    } else {
      markers.forEach((m) => state.clusterGroup.addLayer(m));
    }
  }

  // Render Sidebar List based on current map viewport
  function renderVisibleList() {
    if (!state.map) return;
    const bounds = state.map.getBounds();

    let visible = state.filtered.filter((p) => bounds.contains([p.lat, p.lng]));

    if (state.userLocation) {
      visible = visible.map((p) => ({
        ...p,
        _dist: haversineKm(state.userLocation.lat, state.userLocation.lng, p.lat, p.lng),
      }));
      visible.sort((a, b) => a._dist - b._dist);
    }

    el.visibleCount.textContent = `${toPersianDigits(visible.length)} داروخانه در این محدوده`;

    if (visible.length === 0) {
      el.list.innerHTML = `<div class="pm-empty">در این محدوده داروخانه‌ای با فیلترهای فعلی یافت نشد. نقشه را جابه‌جا یا زوم را کمتر کنید.</div>`;
      return;
    }

    const slice = visible.slice(0, CONFIG.maxListItems);
    el.list.innerHTML = slice
      .map((p) => {
        const meta = getTypeMeta(p);
        const distHtml =
          p._dist != null ? `<span class="pm-dist">${formatDistance(p._dist)}</span>` : "";
        const locText = [p.city, p.province].filter(Boolean).join("، ");
        return `
          <div class="pm-card" role="listitem" data-id="${escapeHtml(p.id)}">
            <div class="pm-card-top">
              <h3 class="pm-card-name">${escapeHtml(p.name)}</h3>
              <span class="pm-badge ${meta.badgeClass}">${meta.label}</span>
            </div>
            <div class="pm-card-meta">
              ${distHtml}
              ${locText ? `<span>${escapeHtml(locText)}</span>` : ""}
              ${p.phone ? `<span>📞 ${escapeHtml(toPersianDigits(p.phone))}</span>` : ""}
            </div>
          </div>
        `;
      })
      .join("");

    el.list.querySelectorAll(".pm-card").forEach((card) => {
      card.addEventListener("click", () => {
        const id = card.getAttribute("data-id");
        const found = state.filtered.find((x) => x.id === id);
        if (found) selectPharmacy(found, true);
      });
    });
  }

  // Show Pharmacy Detail
  function selectPharmacy(p, flyTo = true) {
    state.selectedPharmacy = p;
    el.sidebar.classList.remove("collapsed");
    el.list.classList.add("hidden");
    el.listHeader.classList.add("hidden");
    el.detail.classList.remove("hidden");

    if (flyTo) {
      state.map.flyTo([p.lat, p.lng], Math.max(state.map.getZoom(), 16), { duration: 0.6 });
      const marker = state.markersById.get(p.id);
      if (marker) {
        setTimeout(() => marker.openPopup(), 350);
      }
    }

    const meta = getTypeMeta(p);
    const dist = state.userLocation
      ? formatDistance(haversineKm(state.userLocation.lat, state.userLocation.lng, p.lat, p.lng))
      : "";

    const websiteHtml = p.website
      ? `<a href="${escapeHtml(p.website)}" target="_blank" rel="noopener noreferrer">${escapeHtml(p.website)}</a>`
      : `<span style="color: var(--pm-muted)">ثبت نشده</span>`;

    const phoneHtml = p.phone
      ? `<a href="tel:${escapeHtml(p.phone)}">${escapeHtml(toPersianDigits(p.phone))}</a>`
      : `<span style="color: var(--pm-muted)">ثبت نشده</span>`;

    const gmapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
    const neshanUrl = `https://neshan.org/maps/routing/car/destination/${p.lat},${p.lng}`;
    const baladUrl = `https://balad.ir/directions?destination=${p.lng},${p.lat}`;
    const wazeUrl = `https://waze.com/ul?ll=${p.lat},${p.lng}&navigate=yes`;

    el.detail.innerHTML = `
      <button id="pm-back-list" class="pm-back-btn" type="button">← بازگشت به لیست</button>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
        <span class="pm-badge ${meta.badgeClass}">${meta.label}</span>
        ${dist ? `<span class="pm-dist" style="font-size:12px;">فاصله: ${dist}</span>` : ""}
      </div>
      <h2 class="pm-detail-title">${escapeHtml(p.name)}</h2>
      ${p.name_en ? `<div style="font-size:12px;color:var(--pm-muted);margin-bottom:8px;">${escapeHtml(p.name_en)}</div>` : ""}

      <div class="pm-detail-rows">
        <div class="pm-detail-row">
          <span class="pm-detail-label">استان / شهر</span>
          <span class="pm-detail-val">${escapeHtml([p.province, p.city].filter(Boolean).join(" — ") || "نامشخص")}</span>
        </div>
        <div class="pm-detail-row">
          <span class="pm-detail-label">آدرس</span>
          <span class="pm-detail-val">${escapeHtml(p.address || "ثبت نشده")}</span>
        </div>
        <div class="pm-detail-row">
          <span class="pm-detail-label">تلفن</span>
          <span class="pm-detail-val">${phoneHtml}</span>
        </div>
        <div class="pm-detail-row">
          <span class="pm-detail-label">وب‌سایت</span>
          <span class="pm-detail-val">${websiteHtml}</span>
        </div>
        <div class="pm-detail-row">
          <span class="pm-detail-label">ساعت کاری</span>
          <span class="pm-detail-val">${escapeHtml(p.opening_hours || (p.is_24_7 ? "۲۴ ساعته (شبانه‌روزی)" : "ثبت نشده"))}</span>
        </div>
        ${p.operator ? `
        <div class="pm-detail-row">
          <span class="pm-detail-label">بهره‌بردار</span>
          <span class="pm-detail-val">${escapeHtml(p.operator)}</span>
        </div>` : ""}
        ${p.wheelchair ? `
        <div class="pm-detail-row">
          <span class="pm-detail-label">دسترسی ویلچر</span>
          <span class="pm-detail-val">دارد (مناسب ویلچر)</span>
        </div>` : ""}
      </div>

      <div class="pm-nav-title">مسیریابی مستقیم با:</div>
      <div class="pm-nav-grid">
        <a class="pm-nav-btn" href="${gmapsUrl}" target="_blank" rel="noopener">Google Maps</a>
        <a class="pm-nav-btn" href="${neshanUrl}" target="_blank" rel="noopener">نشان (Neshan)</a>
        <a class="pm-nav-btn" href="${baladUrl}" target="_blank" rel="noopener">بلد (Balad)</a>
        <a class="pm-nav-btn" href="${wazeUrl}" target="_blank" rel="noopener">Waze</a>
      </div>
    `;

    document.getElementById("pm-back-list").addEventListener("click", closeDetail);
  }

  function closeDetail() {
    state.selectedPharmacy = null;
    el.detail.classList.add("hidden");
    el.list.classList.remove("hidden");
    el.listHeader.classList.remove("hidden");
    renderVisibleList();
  }

  // Browser Geolocation
  function requestUserLocation(isInitial = false) {
    if (!("geolocation" in navigator)) {
      if (!isInitial) showToast("مرورگر شما از موقعیت‌یابی پشتیبانی نمی‌کند.");
      return;
    }

    if (!isInitial) showToast("در حال دریافت موقعیت مکانی شما...");

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        state.userLocation = { lat, lng };

        if (state.userMarker) state.map.removeLayer(state.userMarker);
        if (state.userCircle) state.map.removeLayer(state.userCircle);

        state.userMarker = L.marker([lat, lng], {
          icon: L.divIcon({
            className: "",
            html: `<div class="pm-user-marker"></div>`,
            iconSize: [18, 18],
            iconAnchor: [9, 9],
          }),
          zIndexOffset: 1000,
        })
          .addTo(state.map)
          .bindPopup("موقعیت فعلی شما");

        state.userCircle = L.circle([lat, lng], {
          radius: 3000,
          color: "#2563eb",
          weight: 1,
          fillColor: "#2563eb",
          fillOpacity: 0.08,
        }).addTo(state.map);

        state.map.flyTo([lat, lng], CONFIG.userZoom, { duration: 0.9 });
        showToast("داروخانه‌های اطراف شما نمایش داده شد.");
      },
      (err) => {
        if (!isInitial) {
          showToast("دسترسی به موقعیت مکانی داده نشد. می‌توانید استان را انتخاب یا نقشه را مرور کنید.");
        } else {
          // Fallback softly to Tehran on initial load if denied
          state.map.setView([35.6892, 51.389], 11);
        }
        console.warn("Geolocation error:", err.message);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    );
  }

  // Event Bindings
  function bindEvents() {
    let debounceTimer = null;
    el.searchInput.addEventListener("input", () => {
      state.searchQuery = el.searchInput.value;
      el.searchClear.classList.toggle("hidden", !state.searchQuery);
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        closeDetail();
        applyFilters(Boolean(state.searchQuery.trim()));
      }, 250);
    });

    el.searchClear.addEventListener("click", () => {
      el.searchInput.value = "";
      state.searchQuery = "";
      el.searchClear.classList.add("hidden");
      closeDetail();
      applyFilters(false);
    });

    el.provinceSelect.addEventListener("change", () => {
      state.selectedProvince = el.provinceSelect.value;
      closeDetail();
      applyFilters(Boolean(state.selectedProvince));
    });

    el.chips.forEach((chip) => {
      chip.addEventListener("click", () => {
        el.chips.forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        state.activeFilter = chip.getAttribute("data-filter") || "all";
        closeDetail();
        applyFilters(false);
      });
    });

    el.locateBtn.addEventListener("click", () => requestUserLocation(false));
    el.nearbyBtn.addEventListener("click", () => requestUserLocation(false));
    if (el.exportCsvBtn) {
      el.exportCsvBtn.addEventListener("click", exportFilteredCsv);
    }

    el.fitIranBtn.addEventListener("click", () => {
      closeDetail();
      state.map.flyTo(CONFIG.defaultCenter, CONFIG.defaultZoom, { duration: 0.7 });
    });

    el.sheetToggle.addEventListener("click", () => {
      el.sidebar.classList.toggle("collapsed");
    });

    // Layer Switcher
    el.layersBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      el.layersMenu.classList.toggle("hidden");
    });

    el.layerOpts.forEach((btn) => {
      btn.addEventListener("click", () => {
        const layerId = btn.getAttribute("data-layer");
        el.layersMenu.classList.add("hidden");
        setBaseLayer(layerId);
      });
    });

    document.addEventListener("click", (e) => {
      if (!el.layersMenu.classList.contains("hidden") && !e.target.closest(".pm-layer-wrap")) {
        el.layersMenu.classList.add("hidden");
      }
    });

    // Settings Modal
    el.settingsBtn.addEventListener("click", openSettingsModal);
    el.settingsClose.addEventListener("click", closeSettingsModal);
    el.settingsBackdrop.addEventListener("click", closeSettingsModal);

    el.settingsSave.addEventListener("click", () => {
      state.settings.neshanKey = el.neshanKeyInput.value.trim();
      state.settings.baladKey = el.baladKeyInput.value.trim();
      saveSettings(state.settings);
      closeSettingsModal();
      showToast("تنظیمات با موفقیت ذخیره شد.");
    });

    el.settingsClear.addEventListener("click", () => {
      el.neshanKeyInput.value = "";
      el.baladKeyInput.value = "";
      state.settings.neshanKey = "";
      state.settings.baladKey = "";
      if (state.settings.baseLayer === "neshan" || state.settings.baseLayer === "balad") {
        setBaseLayer("ofm_liberty");
      } else {
        saveSettings(state.settings);
      }
      closeSettingsModal();
      showToast("کلیدهای API پاک شدند.");
    });

    el.csvSampleBtn.addEventListener("click", downloadSampleCsv);
    el.csvFileInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      handleCsvImport(file);
    });
    el.csvClearBtn.addEventListener("click", () => {
      state.importedPharmacies = [];
      saveImportedPharmacies([]);
      mergeAndRefreshData(false);
      showToast("داده‌های ایمپورت‌شده حذف شدند.");
    });
  }

  // Boot
  try {
    initMap();
    bindEvents();
  } catch (err) {
    console.error("Map init error:", err);
    el.subtitle.textContent = "خطا در راه‌اندازی نقشه";
  }
  loadData();
})();
