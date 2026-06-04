// @ts-nocheck
/**
 * modes/google-maps-mode.js
 * ─────────────────────────────────────────────────────────────────
 * Mode Peta Nyata menggunakan Google Maps JavaScript API.
 *
 * Hanya aktif jika API key disediakan di config/map-config.js.
 * Jika key kosong, modul ini akan melempar error sehingga map-mode.js
 * otomatis menggunakan Leaflet + OSRM sebagai fallback.
 *
 * Fitur:
 *   - Inisialisasi peta Google Maps
 *   - Menambahkan marker asal & tujuan
 *   - Mencari rute menggunakan Google DirectionsService
 *   - Mengembalikan data rute dalam format seragam
 *   - Animasi rute pada peta dengan DirectionsRenderer
 *   - Mendengarkan klik peta untuk pemilihan titik
 *
 * Digunakan oleh: modes/map-mode.js
 * Syarat: Google Maps JavaScript API + Directions API + Geocoding API
 *   telah diaktifkan di Google Cloud Console.
 *
 * Referensi:
 *   https://developers.google.com/maps/documentation/javascript/directions
 *
 * CPMK064 — Implementasi layanan peta nyata dengan Google Maps API
 * ─────────────────────────────────────────────────────────────────
 */

import { MAP_CONFIG, hasGoogleMapsKey } from '../config/map-config.js';

// ─────────────────────────────────────────────────────────────────
// SCRIPT LOADER — Memuat Google Maps API secara dinamis
// ─────────────────────────────────────────────────────────────────

let googleMapsPromise = null;

/**
 * Memuat Google Maps JavaScript API jika belum ada.
 * Mengembalikan Promise yang resolve saat `google.maps` siap digunakan.
 *
 * @param {string} apiKey - API key dari map-config.js
 * @returns {Promise<void>}
 */
function loadGoogleMapsScript(apiKey) {
  // Jika sudah terload, langsung return promise yang sudah resolve
  if (window.google && window.google.maps) {
    return Promise.resolve();
  }

  // Jika sedang loading, kembalikan promise yang sama
  if (googleMapsPromise) return googleMapsPromise;

  googleMapsPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places`;
    script.async = true;
    script.defer = true;

    script.onload = () => {
      if (window.google && window.google.maps) {
        resolve();
      } else {
        reject(new Error('Google Maps script dimuat, tetapi google.maps tidak tersedia.'));
      }
    };

    script.onerror = () => {
      googleMapsPromise = null; // Reset agar bisa dicoba lagi
      reject(new Error('Gagal memuat Google Maps API. Periksa API key dan koneksi internet.'));
    };

    document.head.appendChild(script);
  });

  return googleMapsPromise;
}

// ─────────────────────────────────────────────────────────────────
// KELAS UTAMA: GoogleMapsMode
// ─────────────────────────────────────────────────────────────────

export class GoogleMapsMode {
  /**
   * @param {HTMLElement} container - Elemen div untuk peta
   */
  constructor(container) {
    this._container = container;
    this._map = null;
    this._originMarker = null;
    this._destinationMarker = null;
    this._directionsRenderer = null;
    this._directionsService = null;
    this._origin = null;
    this._destination = null;

    /** @type {google.maps.MapsEventListener[]} */
    this._clickListeners = [];
  }

  // ─────────────────────────────────────────────────────────────
  // INITIALIZATION
  // ─────────────────────────────────────────────────────────────

  /**
   * Inisialisasi peta Google Maps.
   * Harus dipanggil sekali sebelum method lain.
   *
   * @param {object} [center] - { lat, lng } posisi tengah peta
   * @param {number} [zoom=MAP_CONFIG.DEFAULT_ZOOM]
   * @returns {Promise<void>}
   */
  async init(center = null, zoom = MAP_CONFIG.DEFAULT_ZOOM) {
    if (!hasGoogleMapsKey()) {
      throw new Error(
        'Google Maps API key tidak ditemukan. ' +
        'Isi GOOGLE_MAPS_API_KEY di config/map-config.js atau gunakan Leaflet (default).'
      );
    }

    try {
      await loadGoogleMapsScript(MAP_CONFIG.GOOGLE_MAPS_API_KEY);
    } catch (err) {
      throw err; // Lanjutkan ke map-mode.js untuk fallback
    }

    const mapCenter = center || MAP_CONFIG.DEFAULT_CENTER;
    this._map = new google.maps.Map(this._container, {
      center: { lat: mapCenter.lat, lng: mapCenter.lng },
      zoom: zoom,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
      styles: _darkModeStyle(),
    });

    this._directionsService = new google.maps.DirectionsService();
    this._directionsRenderer = new google.maps.DirectionsRenderer({
      map: this._map,
      suppressMarkers: true,
      polylineOptions: {
        strokeColor: '#00e676',
        strokeOpacity: 0.8,
        strokeWeight: 6,
      },
    });
  }

  // ─────────────────────────────────────────────────────────────
  // MARKER MANAGEMENT
  // ─────────────────────────────────────────────────────────────

  setOrigin(lat, lng) {
    this._clearOriginMarker();
    this._origin = { lat, lng };
    this._originMarker = new google.maps.Marker({
      position: { lat, lng },
      map: this._map,
      label: 'A',
      title: 'Origin',
      icon: _createMarkerIcon('#00e676', 'A'),
      animation: google.maps.Animation.DROP,
    });
  }

  setDestination(lat, lng) {
    this._clearDestinationMarker();
    this._destination = { lat, lng };
    this._destinationMarker = new google.maps.Marker({
      position: { lat, lng },
      map: this._map,
      label: 'B',
      title: 'Destination',
      icon: _createMarkerIcon('#ff3d71', 'B'),
      animation: google.maps.Animation.DROP,
    });
  }

  _clearOriginMarker() {
    if (this._originMarker) {
      this._originMarker.setMap(null);
      this._originMarker = null;
    }
  }

  _clearDestinationMarker() {
    if (this._destinationMarker) {
      this._destinationMarker.setMap(null);
      this._destinationMarker = null;
    }
  }

  // ─────────────────────────────────────────────────────────────
  // ROUTING
  // ─────────────────────────────────────────────────────────────

  /**
   * Mencari rute menggunakan Google DirectionsService.
   *
   * @param {string} [travelMode='DRIVING'] - DRIVING, WALKING, BICYCLING, TRANSIT
   * @returns {Promise<{
   *   coordinates: [number, number][],
   *   distanceKm: number,
   *   durationMin: number,
   *   serviceName: string,
   *   rawLegs: object[]
   * }>}
   */
  async findRoute(travelMode = 'DRIVING') {
    if (!this._origin || !this._destination) {
      throw new Error('Origin dan destination harus diset terlebih dahulu.');
    }

    if (!this._directionsService) {
      throw new Error('Peta belum diinisialisasi.');
    }

    const request = {
      origin: new google.maps.LatLng(this._origin.lat, this._origin.lng),
      destination: new google.maps.LatLng(this._destination.lat, this._destination.lng),
      travelMode: google.maps.TravelMode[travelMode] || google.maps.TravelMode.DRIVING,
    };

    return new Promise((resolve, reject) => {
      this._directionsService.route(request, (response, status) => {
        if (status !== 'OK') {
          reject(new Error(`Google Directions gagal: ${status}`));
          return;
        }

        if (this._directionsRenderer) {
          this._directionsRenderer.setDirections(response);
        }

        const route = response.routes[0];
        const leg = route.legs[0];
        const coordinates = route.overview_path.map(point => [point.lat(), point.lng()]);
        const distanceKm = +(leg.distance.value / 1000).toFixed(2);
        const durationMin = +(leg.duration.value / 60).toFixed(1);

        resolve({
          coordinates,
          distanceKm,
          durationMin,
          serviceName: 'Google Maps Directions',
          rawLegs: route.legs,
        });
      });
    });
  }

  // ─────────────────────────────────────────────────────────────
  // UTILITY
  // ─────────────────────────────────────────────────────────────

  clear() {
    this._clearOriginMarker();
    this._clearDestinationMarker();
    if (this._directionsRenderer) {
      this._directionsRenderer.setMap(null);
      this._directionsRenderer = new google.maps.DirectionsRenderer({
        map: this._map,
        suppressMarkers: true,
        polylineOptions: {
          strokeColor: '#00e676',
          strokeOpacity: 0.8,
          strokeWeight: 6,
        },
      });
    }
    this._origin = null;
    this._destination = null;
  }

  destroy() {
    this.clear();
    this.removeMapClickListener(); // Bersihkan listener klik
    if (this._map) {
      google.maps.event.clearInstanceListeners(this._map);
      this._map = null;
    }
  }

  // ─────────────────────────────────────────────────────────────
  // MAP CLICK LISTENER (untuk integrasi map-mode.js)
  // ─────────────────────────────────────────────────────────────

  /**
   * Menambahkan listener klik peta.
   * Setiap klik akan memanggil callback dengan (lat, lng).
   *
   * @param {function(lat:number, lng:number):void} callback
   */
  addMapClickListener(callback) {
    if (!this._map) return;
    const listener = google.maps.event.addListener(this._map, 'click', (e) => {
      callback(e.latLng.lat(), e.latLng.lng());
    });
    this._clickListeners.push(listener);
  }

  /**
   * Menghapus semua listener klik yang telah ditambahkan.
   */
  removeMapClickListener() {
    if (this._clickListeners.length > 0) {
      for (const listener of this._clickListeners) {
        google.maps.event.removeListener(listener);
      }
      this._clickListeners = [];
    }
  }
}

// ─────────────────────────────────────────────────────────────────
// PRIVATE HELPERS
// ─────────────────────────────────────────────────────────────────

function _createMarkerIcon(color, label) {
  return {
    path: google.maps.SymbolPath.CIRCLE,
    fillColor: color,
    fillOpacity: 1,
    strokeColor: '#ffffff',
    strokeWeight: 2,
    scale: 12,
    labelOrigin: new google.maps.Point(0, 0),
  };
}

function _darkModeStyle() {
  return [
    { elementType: 'geometry', stylers: [{ color: '#242f3e' }] },
    { elementType: 'labels.text.stroke', stylers: [{ color: '#242f3e' }] },
    { elementType: 'labels.text.fill', stylers: [{ color: '#746855' }] },
    {
      featureType: 'administrative.locality',
      elementType: 'labels.text.fill',
      stylers: [{ color: '#d59563' }],
    },
    {
      featureType: 'poi',
      elementType: 'labels.text.fill',
      stylers: [{ color: '#d59563' }],
    },
    {
      featureType: 'poi.park',
      elementType: 'geometry',
      stylers: [{ color: '#263c3f' }],
    },
    {
      featureType: 'poi.park',
      elementType: 'labels.text.fill',
      stylers: [{ color: '#6b9a76' }],
    },
    {
      featureType: 'road',
      elementType: 'geometry',
      stylers: [{ color: '#38414e' }],
    },
    {
      featureType: 'road',
      elementType: 'geometry.stroke',
      stylers: [{ color: '#212a37' }],
    },
    {
      featureType: 'road',
      elementType: 'labels.text.fill',
      stylers: [{ color: '#9ca5b3' }],
    },
    {
      featureType: 'road.highway',
      elementType: 'geometry',
      stylers: [{ color: '#746855' }],
    },
    {
      featureType: 'road.highway',
      elementType: 'geometry.stroke',
      stylers: [{ color: '#1f2835' }],
    },
    {
      featureType: 'road.highway',
      elementType: 'labels.text.fill',
      stylers: [{ color: '#f3d19c' }],
    },
    {
      featureType: 'transit',
      elementType: 'geometry',
      stylers: [{ color: '#2f3948' }],
    },
    {
      featureType: 'transit.station',
      elementType: 'labels.text.fill',
      stylers: [{ color: '#d59563' }],
    },
    {
      featureType: 'water',
      elementType: 'geometry',
      stylers: [{ color: '#17263c' }],
    },
    {
      featureType: 'water',
      elementType: 'labels.text.fill',
      stylers: [{ color: '#515c6d' }],
    },
    {
      featureType: 'water',
      elementType: 'labels.text.stroke',
      stylers: [{ color: '#17263c' }],
    },
  ];
}

export default GoogleMapsMode;