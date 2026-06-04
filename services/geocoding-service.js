// @ts-nocheck
/**
 * services/geocoding-service.js
 * ─────────────────────────────────────────────────────────────────
 * Layanan Geocoding — mengubah alamat/nama tempat ⇄ koordinat.
 *
 * Menggunakan Nominatim (OpenStreetMap) secara GRATIS dan tanpa
 * API key. Cocok untuk project kampus yang tidak memiliki Google
 * Cloud API key.
 *
 * Digunakan oleh:
 *   - modes/map-mode.js (input alamat, klik pada peta)
 *   - modes/google-maps-mode.js (jika API key tersedia, bisa override)
 *
 * Nominatim Usage Policy:
 *   https://operations.osmfoundation.org/policies/nominatim/
 *   - Wajib menyertakan header User-Agent
 *   - Maksimal 1 permintaan per detik (untuk layanan publik)
 *
 * Alternatif berbayar: Google Geocoding API, Mapbox, dll.
 *
 * CPMK064 — Implementasi layanan pendukung GIS dalam JavaScript
 * ─────────────────────────────────────────────────────────────────
 */

// ─────────────────────────────────────────────────────────────────
// KONFIGURASI NOMINATIM
// ─────────────────────────────────────────────────────────────────

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';

/**
 * User-Agent wajib untuk Nominatim — gunakan nama project dan versi.
 * Ganti jika project dipublikasikan secara luas.
 */
const USER_AGENT = 'SmartCourierPathfinding/1.0 (PAA Kampus)';

// ─────────────────────────────────────────────────────────────────
// FORWARD GEOCODING: String → Koordinat
// ─────────────────────────────────────────────────────────────────

/**
 * Mengubah alamat/nama tempat menjadi koordinat (lat, lng).
 *
 * Mengirim permintaan ke Nominatim Search API.
 *
 * @param {string} query    - Nama tempat atau alamat (contoh: "Tanjungpinang", "Jl. Merdeka No.1")
 * @param {object} [options]
 * @param {number} [options.limit=5]      - Maksimal hasil yang dikembalikan
 * @param {string} [options.countrycodes] - Kode negara 2 huruf ISO 3166-1 alpha-2 (contoh: 'id' untuk Indonesia)
 * @param {string} [options.language='id'] - Bahasa preferensi (contoh: 'id', 'en')
 *
 * @returns {Promise<{
 *   lat: number,
 *   lng: number,
 *   displayName: string,
 *   type: string,
 *   importance: number,
 * }[]>} Array dari hasil pencarian, paling relevan di depan
 *
 * @throws {Error} Jika jaringan gagal atau Nominatim error
 *
 * @example
 * const results = await geocode('Tanjungpinang');
 * console.log(results[0]); // { lat: 0.9198, lng: 104.4605, displayName: 'Tanjungpinang, Kepulauan Riau, Indonesia', ... }
 */
export async function geocode(query, options = {}) {
  if (!query || typeof query !== 'string') {
    throw new Error('Parameter query (string) wajib diisi.');
  }

  const {
    limit = 5,
    countrycodes = 'id',
    language = 'id',
  } = options;

  const params = new URLSearchParams({
    q:            query,
    format:       'json',
    addressdetails: 0,
    limit:        limit.toString(),
  });

  if (countrycodes) params.set('countrycodes', countrycodes);
  if (language)     params.set('accept-language', language);

  const url = `${NOMINATIM_BASE}/search?${params.toString()}`;

  let response;
  try {
    response = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        'Accept':     'application/json',
      },
    });
  } catch (err) {
    throw new Error('Gagal menghubungi Nominatim. Cek koneksi internet.');
  }

  if (!response.ok) {
    throw new Error(`Nominatim search error ${response.status}: ${response.statusText}`);
  }

  const data = await response.json();

  if (!Array.isArray(data) || data.length === 0) {
    return []; // tidak ditemukan
  }

  // Transform ke format yang seragam (lat, lng, display_name)
  return data.map(item => ({
    lat:         parseFloat(item.lat),
    lng:         parseFloat(item.lon),
    displayName: item.display_name || '',
    type:        item.type || '',
    importance:  item.importance || 0,
  }));
}

// ─────────────────────────────────────────────────────────────────
// REVERSE GEOCODING: Koordinat → Alamat
// ─────────────────────────────────────────────────────────────────

/**
 * Mengubah koordinat (lat, lng) menjadi alamat atau nama tempat.
 *
 * @param {number} lat  - Latitude
 * @param {number} lng  - Longitude
 * @param {string} [language='id'] - Bahasa preferensi
 *
 * @returns {Promise<{
 *   lat: number,
 *   lng: number,
 *   displayName: string,
 *   address: object,
 *   category: string,
 *   type: string,
 * }>} Objek alamat, dengan properti `displayName` yang siap ditampilkan
 *
 * @throws {Error} Jika gagal atau koordinat tidak valid
 *
 * @example
 * const place = await reverseGeocode(0.9198, 104.4605);
 * console.log(place.displayName); // "Universitas Maritim Raja Ali Haji, Jl. Raya Dompak, Tanjungpinang, ..."
 */
export async function reverseGeocode(lat, lng, language = 'id') {
  if (typeof lat !== 'number' || typeof lng !== 'number') {
    throw new Error('Latitude dan longitude harus berupa angka.');
  }

  const params = new URLSearchParams({
    lat:    lat.toString(),
    lon:    lng.toString(),
    format: 'json',
    addressdetails: '1',
  });

  if (language) params.set('accept-language', language);

  const url = `${NOMINATIM_BASE}/reverse?${params.toString()}`;

  let response;
  try {
    response = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        'Accept':     'application/json',
      },
    });
  } catch (err) {
    throw new Error('Gagal menghubungi Nominatim untuk reverse geocode.');
  }

  if (!response.ok) {
    throw new Error(`Nominatim reverse error ${response.status}: ${response.statusText}`);
  }

  const data = await response.json();

  if (!data || data.error) {
    throw new Error('Koordinat tidak valid atau di luar cakupan.');
  }

  return {
    lat:         parseFloat(data.lat),
    lng:         parseFloat(data.lon),
    displayName: data.display_name || '',
    address:     data.address || {},
    category:    data.category || '',
    type:        data.type || '',
  };
}

// ─────────────────────────────────────────────────────────────────
// HELPER: DETEKSI KETERSEDIAAN
// ─────────────────────────────────────────────────────────────────

/**
 * Mengecek apakah layanan Nominatim dapat dijangkau.
 * @returns {Promise<boolean>}
 */
export async function isGeocodingAvailable() {
  try {
    const testUrl = `${NOMINATIM_BASE}/search?format=json&q=test&limit=1`;
    const response = await fetch(testUrl, {
      headers: { 'User-Agent': USER_AGENT },
    });
    return response.ok;
  } catch {
    return false;
  }
}

// ─────────────────────────────────────────────────────────────────
// DEFAULT EXPORT
// ─────────────────────────────────────────────────────────────────

export default {
  geocode,
  reverseGeocode,
  isGeocodingAvailable,
};