// @ts-nocheck
/**
 * modes/map-mode.js
 * ─────────────────────────────────────────────────────────────────
 * Controller Mode Peta Nyata — Smart Courier.
 *
 * Bertindak sebagai fasad yang memilih engine peta:
 *   - Google Maps (via GoogleMapsMode) jika API key valid.
 *   - Leaflet + OSRM (fallback) jika tidak ada key atau Google gagal.
 *
 * Menyediakan API yang seragam:
 *   - setOrigin(lat, lng)
 *   - setDestination(lat, lng)
 *   - findRoute() → { coordinates, distanceKm, durationMin, serviceName }
 *   - clear()
 *
 * Juga menangani klik peta untuk memilih titik serta pencarian lokasi
 * dengan geocoding Nominatim.
 *
 * Digunakan oleh: script.js (untuk tab Real Map)
 * ─────────────────────────────────────────────────────────────────
 */

import { MAP_CONFIG, hasGoogleMapsKey } from '../config/map-config.js';
import { GoogleMapsMode } from './google-maps-mode.js';
import { osrmRoute } from '../services/routing-service.js';
import { geocode, reverseGeocode } from '../services/geocoding-service.js';

export class MapMode {
  /**
   * @param {HTMLElement} container - Div untuk peta
   * @param {object}      callbacks - Fungsi callback dari script.js
   * @param {Function}    callbacks.onLog               - (msg, type) => void
   * @param {Function}    callbacks.onStatus            - (text) => void
   * @param {Function}    callbacks.onRouteResult       - ({ distanceKm, durationMin, serviceName }) => void
   * @param {Function}    callbacks.onCoordinatesPicked - (type, lat, lng, displayName) => void
   */
  constructor(container, callbacks = {}) {
    this._container = container;
    this._cb = callbacks;

    /** @type {'google'|'leaflet'|null} */
    this._engine = null;

    // Google Maps instance (jika digunakan)
    this._googleMaps = null;

    // Leaflet instance (jika digunakan)
    this._leafletMap = null;

    // Marker & rute Leaflet
    this._originMarker = null;
    this._destinationMarker = null;
    this._routePolyline = null;

    // Mode klik peta: 'origin' | 'destination' | null
    this._clickMode = null;

    // Koordinat tersimpan
    this._originCoords = null;
    this._destCoords = null;
  }

  // ─────────────────────────────────────────────────────────────
  // INITIALIZATION
  // ─────────────────────────────────────────────────────────────

  /**
   * Inisialisasi peta. Otomatis memilih Google Maps atau Leaflet.
   * @returns {Promise<void>}
   */
  async init() {
    // 1. Coba Google Maps jika ada API key
    if (hasGoogleMapsKey()) {
      try {
        this._googleMaps = new GoogleMapsMode(this._container);
        await this._googleMaps.init();
        this._engine = 'google';
        this._setupGoogleClickHandler();
        this._cb?.onLog?.('Google Maps aktif.', 'success');
        this._cb?.onStatus?.('GOOGLE MAPS READY');
        return;
      } catch (err) {
        console.warn('Google Maps init gagal:', err.message);
        this._cb?.onLog?.(`Gagal inisialisasi Google Maps: ${err.message}. Beralih ke OpenStreetMap.`, 'warn');
      }
    } else {
      this._cb?.onLog?.('Google Maps API key tidak diisi. Menggunakan OpenStreetMap.', 'info');
    }

    // 2. Fallback ke Leaflet
    this._initLeaflet();
    this._engine = 'leaflet';
    this._cb?.onLog?.('Peta OpenStreetMap siap.', 'success');
    this._cb?.onStatus?.('LEAFLET MAP READY');
  }

  /**
   * Inisialisasi peta Leaflet dengan tile OSM dan event klik.
   * @private
   */
  _initLeaflet() {
    if (!window.L) {
      throw new Error('Leaflet tidak tersedia. Pastikan library Leaflet sudah dimuat di index.html.');
    }

    this._leafletMap = L.map(this._container, {
      center: [MAP_CONFIG.DEFAULT_CENTER.lat, MAP_CONFIG.DEFAULT_CENTER.lng],
      zoom: MAP_CONFIG.DEFAULT_ZOOM,
      zoomControl: true,
      attributionControl: false,
    });

    L.tileLayer(MAP_CONFIG.OSM_TILE_URL, {
      attribution: MAP_CONFIG.OSM_ATTRIBUTION,
    }).addTo(this._leafletMap);

    // Atribusi kecil di pojok kanan bawah
    L.control.attribution({ position: 'bottomright' }).addTo(this._leafletMap);

    // Event klik peta untuk memilih titik
    this._leafletMap.on('click', (e) => this._onLeafletMapClick(e));
  }

  /**
   * Pasang listener klik pada Google Maps (setelah init).
   * @private
   */
  _setupGoogleClickHandler() {
    // Coba gunakan metode publik jika tersedia, jika tidak akses langsung
    if (typeof this._googleMaps.addMapClickListener === 'function') {
      this._googleMaps.addMapClickListener((lat, lng) => this._onGoogleMapClick(lat, lng));
    } else if (this._googleMaps._map) {
      // Fallback: akses langsung (asumsi _map adalah google.maps.Map)
      google.maps.event.addListener(this._googleMaps._map, 'click', (e) => {
        this._onGoogleMapClick(e.latLng.lat(), e.latLng.lng());
      });
    }
  }

  // ─────────────────────────────────────────────────────────────
  // PUBLIC API — Marker
  // ─────────────────────────────────────────────────────────────

  /**
   * Menempatkan marker asal.
   * @param {number} lat
   * @param {number} lng
   */
  setOrigin(lat, lng) {
    this._originCoords = { lat, lng };
    if (this._engine === 'google') {
      this._googleMaps.setOrigin(lat, lng);
    } else if (this._leafletMap) {
      if (this._originMarker) this._leafletMap.removeLayer(this._originMarker);
      this._originMarker = L.circleMarker([lat, lng], {
        radius: 8,
        color: '#00e676',
        fillColor: '#00e676',
        fillOpacity: 0.9,
        weight: 2,
      }).addTo(this._leafletMap);
    }
  }

  /**
   * Menempatkan marker tujuan.
   * @param {number} lat
   * @param {number} lng
   */
  setDestination(lat, lng) {
    this._destCoords = { lat, lng };
    if (this._engine === 'google') {
      this._googleMaps.setDestination(lat, lng);
    } else if (this._leafletMap) {
      if (this._destinationMarker) this._leafletMap.removeLayer(this._destinationMarker);
      this._destinationMarker = L.circleMarker([lat, lng], {
        radius: 8,
        color: '#ff3d71',
        fillColor: '#ff3d71',
        fillOpacity: 0.9,
        weight: 2,
      }).addTo(this._leafletMap);
    }
  }

  // ─────────────────────────────────────────────────────────────
  // PUBLIC API — Routing
  // ─────────────────────────────────────────────────────────────

  /**
   * Mencari rute antara titik asal dan tujuan.
   * @returns {Promise<{coordinates: [number,number][], distanceKm: number, durationMin: number, serviceName: string}>}
   */
  async findRoute() {
    if (!this._originCoords || !this._destCoords) {
      throw new Error('Asal dan tujuan belum ditentukan.');
    }

    let result;
    if (this._engine === 'google') {
      result = await this._googleMaps.findRoute();
    } else {
      // Leaflet → OSRM
      result = await osrmRoute(this._originCoords, this._destCoords);
      // Gambar polyline
      if (this._routePolyline) this._leafletMap.removeLayer(this._routePolyline);
      if (result.coordinates && result.coordinates.length > 0) {
        this._routePolyline = L.polyline(result.coordinates, {
          color: '#00e676',
          weight: 5,
          opacity: 0.8,
        }).addTo(this._leafletMap);
        // Fit map ke rute
        this._leafletMap.fitBounds(this._routePolyline.getBounds(), { padding: [30, 30] });
      }
    }

    // Panggil callback
    if (result && this._cb.onRouteResult) {
      this._cb.onRouteResult({
        distanceKm: result.distanceKm,
        durationMin: result.durationMin,
        serviceName: result.serviceName,
      });
    }

    return result;
  }

  // ─────────────────────────────────────────────────────────────
  // PUBLIC API — Klik Peta untuk Memilih Titik
  // ─────────────────────────────────────────────────────────────

  /**
   * Mengaktifkan mode klik peta.
   * @param {'origin'|'destination'} mode
   */
  enableClickMode(mode) {
    this._clickMode = mode;
    this._cb?.onLog?.(`Klik pada peta untuk memilih titik ${mode === 'origin' ? 'asal' : 'tujuan'}.`, 'info');
  }

  /**
   * Menonaktifkan mode klik peta.
   */
  disableClickMode() {
    this._clickMode = null;
  }

  // ─────────────────────────────────────────────────────────────
  // PUBLIC API — Pencarian Lokasi (Geocoding)
  // ─────────────────────────────────────────────────────────────

  /**
   * Mencari koordinat dari nama lokasi dan menempatkannya sebagai asal/tujuan.
   * @param {string} query
   * @param {'origin'|'destination'} type
   * @returns {Promise<{lat: number, lng: number, displayName: string} | null>}
   */
  async searchAndSetLocation(query, type) {
    const results = await geocode(query, { limit: 1 });
    if (!results.length) {
      throw new Error(`Lokasi "${query}" tidak ditemukan.`);
    }

    const loc = results[0];
    if (type === 'origin') {
      this.setOrigin(loc.lat, loc.lng);
    } else {
      this.setDestination(loc.lat, loc.lng);
    }

    // Beritahu UI
    this._cb?.onCoordinatesPicked?.(type, loc.lat, loc.lng, loc.displayName);
    return loc;
  }

  // ─────────────────────────────────────────────────────────────
  // PUBLIC API — Utilitas
  // ─────────────────────────────────────────────────────────────

  /**
   * Hapus semua marker dan rute, reset koordinat.
   */
  clear() {
    if (this._engine === 'google') {
      this._googleMaps.clear();
    } else if (this._leafletMap) {
      if (this._originMarker) { this._leafletMap.removeLayer(this._originMarker); this._originMarker = null; }
      if (this._destinationMarker) { this._leafletMap.removeLayer(this._destinationMarker); this._destinationMarker = null; }
      if (this._routePolyline) { this._leafletMap.removeLayer(this._routePolyline); this._routePolyline = null; }
    }
    this._originCoords = null;
    this._destCoords = null;
    this._clickMode = null;
  }

  /**
   * Hancurkan peta dan bersihkan semua listener (untuk pergantian mode).
   */
  destroy() {
    if (this._engine === 'google') {
      this._googleMaps.destroy();
    } else if (this._leafletMap) {
      this._leafletMap.remove();
      this._leafletMap = null;
    }
    this._engine = null;
    this._googleMaps = null;
    this.clear();
  }

  // ─────────────────────────────────────────────────────────────
  // PRIVATE — Event Handler
  // ─────────────────────────────────────────────────────────────

  /**
   * Menangani klik pada peta Leaflet.
   * @param {L.LeafletEvent} e
   */
  async _onLeafletMapClick(e) {
    if (!this._clickMode) return;

    const { lat, lng } = e.latlng;
    this._handleMapClick(lat, lng);
  }

  /**
   * Menangani klik pada Google Maps.
   * @param {number} lat
   * @param {number} lng
   */
  async _onGoogleMapClick(lat, lng) {
    if (!this._clickMode) return;
    this._handleMapClick(lat, lng);
  }

  /**
   * Proses klik peta: set marker, reverse geocode, panggil callback.
   * @param {number} lat
   * @param {number} lng
   */
  async _handleMapClick(lat, lng) {
    const type = this._clickMode;
    // Set marker
    if (type === 'origin') {
      this.setOrigin(lat, lng);
    } else {
      this.setDestination(lat, lng);
    }

    // Reverse geocode untuk mendapatkan nama tempat
    let displayName = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    try {
      const addr = await reverseGeocode(lat, lng);
      displayName = addr.displayName;
    } catch (e) {
      // Biarkan pakai koordinat
    }

    // Panggil callback
    this._cb?.onCoordinatesPicked?.(type, lat, lng, displayName);

    // Matikan mode klik setelah satu kali pilih
    this._clickMode = null;
    this._cb?.onLog?.(`Titik ${type === 'origin' ? 'asal' : 'tujuan'} dipilih: ${displayName}`, 'success');
  }
}

export default MapMode;