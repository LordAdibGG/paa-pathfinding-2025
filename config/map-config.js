/**
 * config/map-config.js — Konfigurasi API Peta
 *
 * Isi GOOGLE_MAPS_API_KEY dengan API key yang valid untuk mengaktifkan
 * Google Maps mode. Jika dibiarkan kosong (''), aplikasi akan otomatis
 * menggunakan Leaflet + OpenStreetMap sebagai fallback.
 *
 * Digunakan oleh: modes/map-mode.js, modes/google-maps-mode.js
 */

export const MAP_CONFIG = {

  // ── Google Maps ─────────────────────────────────────────────────
  // Dapatkan API key di: https://console.cloud.google.com/
  // Enable: Maps JavaScript API + Directions API + Geocoding API
  GOOGLE_MAPS_API_KEY: '',   // ← Isi di sini jika punya

  // ── Default map center & zoom ───────────────────────────────────
  // Default: Tanjungpinang, Kepulauan Riau, Indonesia
  DEFAULT_CENTER: {
    lat: 0.9198,
    lng: 104.4605,
  },
  DEFAULT_ZOOM: 13,

  // ── OpenStreetMap tile layer ─────────────────────────────────────
  OSM_TILE_URL: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  OSM_ATTRIBUTION: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',

  // ── OSRM routing service (gratis, no key needed) ─────────────────
  // Demo server — untuk produksi, host sendiri atau pakai Geoapify
  OSRM_URL: 'https://router.project-osrm.org/route/v1',

  // ── Leaflet Routing Machine options ─────────────────────────────
  ROUTING_LANGUAGE: 'id',    // Bahasa petunjuk arah (id = Indonesia)
  SHOW_ALTERNATIVES: false,  // Tampilkan rute alternatif?
};

// Deteksi apakah Google Maps tersedia
export const hasGoogleMapsKey = () =>
  typeof MAP_CONFIG.GOOGLE_MAPS_API_KEY === 'string' &&
  MAP_CONFIG.GOOGLE_MAPS_API_KEY.trim().length > 0;

export default MAP_CONFIG;