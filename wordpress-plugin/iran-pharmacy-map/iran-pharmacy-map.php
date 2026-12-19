<?php
/**
 * Plugin Name: نقشه داروخانه‌های ایران (Iran Pharmacy Map)
 * Description: نمایش نقشه تعاملی داروخانه‌های سراسر ایران با شورت‌کد [iran_pharmacy_map]
 * Version: 1.0.0
 * Author: Iran Pharmacy Map
 * Text Domain: iran-pharmacy-map
 */

if (!defined('ABSPATH')) {
    exit;
}

class Iran_Pharmacy_Map_Plugin {
    public function __construct() {
        add_shortcode('iran_pharmacy_map', array($this, 'render_shortcode'));
    }

    public function render_shortcode($atts) {
        $atts = shortcode_atts(array(
            'height'     => '78vh',
            'neshan_key' => '',
            'balad_key'  => '',
        ), $atts, 'iran_pharmacy_map');

        $base_url = plugin_dir_url(__FILE__) . 'assets/';

        wp_enqueue_style('pm-vazirmatn', 'https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/Vazirmatn-font-face.css', array(), '33.003');
        wp_enqueue_style('pm-leaflet', 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css', array(), '1.9.4');
        wp_enqueue_style('pm-markercluster', 'https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css', array('pm-leaflet'), '1.5.3');
        wp_enqueue_style('pm-markercluster-def', 'https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.Default.css', array('pm-markercluster'), '1.5.3');
        wp_enqueue_style('pm-maplibre', 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css', array(), '4.7.1');
        wp_enqueue_style('pm-app-style', $base_url . 'css/style.css', array('pm-leaflet'), '1.0.0');

        wp_enqueue_script('pm-leaflet', 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js', array(), '1.9.4', true);
        wp_enqueue_script('pm-markercluster', 'https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js', array('pm-leaflet'), '1.5.3', true);
        wp_enqueue_script('pm-maplibre', 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js', array(), '4.7.1', true);
        wp_enqueue_script('pm-maplibre-leaflet', 'https://unpkg.com/@maplibre/maplibre-gl-leaflet@0.0.22/leaflet-maplibre-gl.js', array('pm-leaflet', 'pm-maplibre'), '0.0.22', true);

        $config = array(
            'dataUrl'   => $base_url . 'data/pharmacies.json',
            'neshanKey' => sanitize_text_field($atts['neshan_key']),
            'baladKey'  => sanitize_text_field($atts['balad_key']),
        );
        wp_register_script('pm-app-script', $base_url . 'js/app.js', array('pm-leaflet', 'pm-markercluster', 'pm-maplibre-leaflet'), '1.0.0', true);
        wp_add_inline_script('pm-app-script', 'window.PHARMACY_MAP_CONFIG = ' . wp_json_encode($config) . ';', 'before');
        wp_enqueue_script('pm-app-script');

        $height = esc_attr($atts['height']);

        ob_start();
        ?>
        <div id="pharmacy-app" class="pm-app pm-embed-wp" style="height: <?php echo $height; ?>;">
            <div id="pm-map" class="pm-map" aria-label="نقشه داروخانه‌های ایران"></div>

            <aside id="pm-sidebar" class="pm-sidebar" aria-label="جستجو و لیست داروخانه‌ها">
                <div class="pm-sidebar-header">
                    <div class="pm-brand">
                        <div class="pm-brand-icon" aria-hidden="true">✚</div>
                        <div>
                            <h2 class="pm-title">داروخانه‌ یاب ایران</h2>
                            <p id="pm-subtitle" class="pm-subtitle">در حال بارگذاری اطلاعات...</p>
                        </div>
                        <button id="pm-settings-btn" class="pm-icon-btn" type="button" title="تنظیمات نقشه و API" aria-label="تنظیمات">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <circle cx="12" cy="12" r="3"></circle>
                                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
                            </svg>
                        </button>
                        <button id="pm-sheet-toggle" class="pm-sheet-toggle" type="button" aria-label="باز و بسته کردن لیست">
                            <span class="pm-chevron"></span>
                        </button>
                    </div>

                    <div class="pm-search-box">
                        <svg class="pm-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="11" cy="11" r="8"></circle>
                            <path d="m21 21-4.3-4.3"></path>
                        </svg>
                        <input id="pm-search-input" type="search" placeholder="جستجوی نام داروخانه، شهر یا خیابان..." autocomplete="off" />
                        <button id="pm-search-clear" class="pm-clear-btn hidden" type="button" aria-label="پاک کردن جستجو">×</button>
                    </div>

                    <div class="pm-controls-row">
                        <select id="pm-province-select" class="pm-select" aria-label="انتخاب استان">
                            <option value="">همه استان‌ها (کل ایران)</option>
                        </select>
                    </div>

                    <div class="pm-chips" role="group" aria-label="فیلترهای سریع">
                        <button class="pm-chip active" data-filter="all" type="button">همه</button>
                        <button class="pm-chip" data-filter="24_7" type="button"><span class="pm-dot pm-dot-24"></span>شبانه‌روزی</button>
                        <button class="pm-chip" data-filter="hospital" type="button"><span class="pm-dot pm-dot-hosp"></span>بیمارستانی</button>
                        <button class="pm-chip" data-filter="phone" type="button">دارای تلفن</button>
                        <button class="pm-chip" data-filter="wheelchair" type="button">مناسب ویلچر</button>
                    </div>
                </div>

                <div id="pm-list-header" class="pm-list-header">
                    <span id="pm-visible-count">۰ داروخانه در این محدوده</span>
                    <div class="pm-list-actions">
                        <button id="pm-export-csv-btn" class="pm-text-btn" type="button">دانلود CSV</button>
                        <button id="pm-nearby-btn" class="pm-text-btn" type="button">اطراف من</button>
                    </div>
                </div>

                <div id="pm-list" class="pm-list" role="list"></div>
                <div id="pm-detail" class="pm-detail hidden" aria-live="polite"></div>
            </aside>

            <div class="pm-fab-group">
                <div class="pm-layer-wrap">
                    <button id="pm-layers-btn" class="pm-fab pm-fab-secondary" type="button" title="تغییر ظاهر نقشه" aria-label="تغییر ظاهر نقشه">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
                            <polyline points="2 17 12 22 22 17"></polyline>
                            <polyline points="2 12 12 17 22 12"></polyline>
                        </svg>
                    </button>
                    <div id="pm-layers-menu" class="pm-layers-menu hidden" role="menu">
                        <div class="pm-layers-title">انتخاب نقشه پایه</div>
                        <button class="pm-layer-opt active" data-layer="ofm_liberty" type="button">نقشه فارسی (پیش‌فرض)</button>
                        <button class="pm-layer-opt" data-layer="ofm_positron" type="button">مینیمال روشن</button>
                        <button class="pm-layer-opt" data-layer="osm_standard" type="button">استاندارد (OSM)</button>
                        <button class="pm-layer-opt" data-layer="esri_satellite" type="button">نمای ماهواره‌ای</button>
                        <div class="pm-layers-divider"></div>
                        <button class="pm-layer-opt" data-layer="neshan" type="button">نشان (نیازمند API Key)</button>
                        <button class="pm-layer-opt" data-layer="balad" type="button">بلد (نیازمند API Key)</button>
                    </div>
                </div>

                <button id="pm-locate-btn" class="pm-fab" type="button" title="موقعیت مکانی من" aria-label="نمایش داروخانه‌های اطراف من">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="3"></circle>
                        <path d="M12 2v3m0 14v3M2 12h3m14 0h3"></path>
                        <circle cx="12" cy="12" r="7" stroke-opacity="0.35"></circle>
                    </svg>
                </button>
                <button id="pm-fit-iran-btn" class="pm-fab pm-fab-secondary" type="button" title="نمای کل ایران" aria-label="نمایش نقشه کل ایران">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"></path>
                    </svg>
                </button>
            </div>

            <div class="pm-legend" aria-hidden="true">
                <span><i class="pm-dot pm-dot-reg"></i>روزانه</span>
                <span><i class="pm-dot pm-dot-24"></i>شبانه‌روزی</span>
                <span><i class="pm-dot pm-dot-hosp"></i>بیمارستانی</span>
            </div>

            <div id="pm-toast" class="pm-toast hidden" role="status"></div>

            <div id="pm-settings-modal" class="pm-modal hidden" role="dialog" aria-modal="true" aria-labelledby="pm-settings-title">
                <div class="pm-modal-backdrop" id="pm-settings-backdrop"></div>
                <div class="pm-modal-card">
                    <div class="pm-modal-header">
                        <h3 id="pm-settings-title" class="pm-modal-title">تنظیمات نقشه و API</h3>
                        <button id="pm-settings-close" class="pm-icon-btn" type="button" aria-label="بستن">×</button>
                    </div>
                    <div class="pm-modal-body">
                        <p class="pm-modal-desc">
                            نقشه‌های فارسی و ماهواره‌ای کاملاً رایگان هستند. در صورت تمایل به استفاده از نقشه <strong>نشان</strong> یا <strong>بلد</strong>، کلید API خود را وارد کنید.
                        </p>
                        <label class="pm-field">
                            <span>کلید API نشان (Neshan Web Key)</span>
                            <input id="pm-neshan-key" type="text" dir="ltr" placeholder="web.xxxxxxxxxxxxxxxx" autocomplete="off" />
                        </label>
                        <label class="pm-field">
                            <span>کلید API بلد (Balad Public Key)</span>
                            <input id="pm-balad-key" type="text" dir="ltr" placeholder="xxxxxxxxxxxxxxxxxxxx" autocomplete="off" />
                        </label>
                        <hr class="pm-modal-divider" />
                        <div class="pm-import-section">
                            <div class="pm-import-header">
                                <strong>ایمپورت دیتای جدید (فایل CSV)</strong>
                                <button id="pm-csv-sample-btn" class="pm-text-btn" type="button">دانلود فایل نمونه CSV</button>
                            </div>
                            <p class="pm-modal-desc">
                                فایل باید با فرمت <strong>CSV (UTF-8)</strong> باشد. ستون‌های الزامی: <code dir="ltr">name, lat, lng</code>
                            </p>
                            <div class="pm-import-actions">
                                <input id="pm-csv-file" type="file" accept=".csv,text/csv" class="pm-file-input" />
                                <button id="pm-csv-clear-btn" class="pm-btn-ghost pm-btn-sm" type="button">حذف داده‌های ایمپورت‌شده</button>
                            </div>
                            <div id="pm-import-status" class="pm-import-status"></div>
                        </div>
                    </div>
                    <div class="pm-modal-footer">
                        <button id="pm-settings-save" class="pm-btn-primary" type="button">ذخیره تنظیمات</button>
                        <button id="pm-settings-clear" class="pm-btn-ghost" type="button">پاک کردن کلیدها</button>
                    </div>
                </div>
            </div>
        </div>
        <?php
        return ob_get_clean();
    }
}

new Iran_Pharmacy_Map_Plugin();
