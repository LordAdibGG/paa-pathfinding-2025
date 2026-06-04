// @ts-nocheck
/**
 * services/routing-service.js
 * ─────────────────────────────────────────────────────────────────
 * Layanan pencarian rute menggunakan OSRM (OpenStreetMap Routing
 * Machine) — GRATIS dan tidak memerlukan API key.
 *
 * Service ini digunakan oleh:
 *   - modes/map-mode.js        (Leaflet + OSRM default)
 *   - modes/google-maps-mode.js (fallback jika Google Maps key kosong)
 *
 * OSRM adalah alternatif dari Google Directions API. Untuk project
 * kampus tanpa API key, ini langsung bekerja.
 *
 * Referensi OSRM API:
 *   http://project-osrm.org/docs/v5.24.0/api/#route-service
 *
 * CPMK064 — Implementasi algoritma pencarian rute dunia nyata
 * ─────────────────────────────────────────────────────────────────
 */

import { MAP_CONFIG } from '../config/map-config.js';

// ─────────────────────────────────────────────────────────────────
// KONSTANTA
// ─────────────────────────────────────────────────────────────────

/** Profil kendaraan yang didukung OSRM */
const PROFILES = ['driving', 'walking', 'cycling'];

// ─────────────────────────────────────────────────────────────────
// FUNGSI UTAMA
// ─────────────────────────────────────────────────────────────────

/**
 * Mencari rute antara dua titik menggunakan OSRM.
 *
 * Mengirim permintaan HTTP GET ke server OSRM publik
 * (router.project-osrm.org) dan mengembalikan jalur, jarak, dan
 * estimasi waktu tempuh.
 *
 * ⚠️ Rate limit: server publik cocok untuk demo/development.
 * Untuk produksi, host OSRM sendiri atau gunakan layanan berbayar.
 *
 * @param {{ lat: number, lng: number }} origin      - Titik asal
 * @param {{ lat: number, lng: number }} destination  - Titik tujuan
 * @param {string} [profile='driving']                - Moda transportasi:
 *   'driving' | 'walking' | 'cycling'
 *
 * @returns {Promise<{
 *   coordinates: [number, number][],  // Array [lat, lng] untuk Leaflet
 *   distanceKm:  number,              // Jarak dalam kilometer
 *   durationMin: number,              // Estimasi durasi dalam menit
 *   serviceName: string               // Nama layanan
 * }>}
 *
 * @throws {Error} Jika jaringan gagal atau OSRM tidak mengembalikan rute
 */
export async function osrmRoute(origin, destination, profile = 'driving') {
  // ── Validasi input ──────────────────────────────────────────
  if (!origin || !destination) {
    throw new Error('Origin dan destination wajib diisi.');
  }

  if (!PROFILES.includes(profile)) {
    console.warn(`Profil "${profile}" tidak dikenal, fallback ke "driving".`);
    profile = 'driving';
  }

  // ── Bangun URL ──────────────────────────────────────────────
  const baseUrl = MAP_CONFIG.OSRM_URL || 'https://router.project-osrm.org/route/v1';

  // Format koordinat: lng,lat (OSRM)
  const coords = `${origin.lng},${origin.lat};${destination.lng},${destination.lat}`;

  // Parameter: geometries=geojson agar kita dapat array koordinat
  // overview=full agar seluruh bentuk jalan dikembalikan
  const url = `${baseUrl}/${profile}/${coords}?geometries=geojson&overview=full`;

  // ── Fetch ───────────────────────────────────────────────────
  let response;
  try {
    response = await fetch(url);
  } catch (networkError) {
    throw new Error('Gagal terhubung ke server OSRM. Cek koneksi internet.');
  }

  if (!response.ok) {
    throw new Error(`OSRM error ${response.status}: ${response.statusText}`);
  }

  const data = await response.json();

  // ── Parse hasil ─────────────────────────────────────────────
  if (!data || !data.routes || data.routes.length === 0) {
    throw new Error('Tidak ada rute yang ditemukan oleh OSRM.');
  }

  const route = data.routes[0];

  // Konversi dari [lng, lat] ke [lat, lng] untuk Leaflet
  const coordinates = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);

  // Jarak dalam meter → kilometer
  const distanceKm = +(route.distance / 1000).toFixed(2);

  // Durasi dalam detik → menit
  const durationMin = +(route.duration / 60).toFixed(1);

  return {
    coordinates,
    distanceKm,
    durationMin,
    serviceName: 'OpenStreetMap Routing Machine (OSRM)',
  };
}

// ─────────────────────────────────────────────────────────────────
// ALTERNATIF: Rute dengan waypoints (opsional)
// ─────────────────────────────────────────────────────────────────

/**
 * Mencari rute dengan titik perantara (waypoints).
 * Berguna jika ingin menambah titik singgah.
 *
 * @param {{ lat: number, lng: number }[]} points - Array titik, minimal 2
 * @param {string} [profile='driving']
 * @returns {Promise<{ coordinates: [number,number][], distanceKm: number, durationMin: number }>}
 */
export async function osrmRouteWithWaypoints(points, profile = 'driving') {
  if (!points || points.length < 2) {
    throw new Error('Minimal 2 titik diperlukan.');
  }

  // Gabungkan koordinat dengan titik koma
  const coordString = points.map(p => `${p.lng},${p.lat}`).join(';');
  const baseUrl = MAP_CONFIG.OSRM_URL || 'https://router.project-osrm.org/route/v1';
  const url = `${baseUrl}/${profile}/${coordString}?geometries=geojson&overview=full`;

  const response = await fetch(url);
  if (!response.ok) throw new Error(`OSRM error ${response.status}`);

  const data = await response.json();
  if (!data.routes || data.routes.length === 0) throw new Error('Rute tidak ditemukan.');

  const route = data.routes[0];
  const coordinates = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
  const distanceKm = +(route.distance / 1000).toFixed(2);
  const durationMin = +(route.duration / 60).toFixed(1);

  return {
    coordinates,
    distanceKm,
    durationMin,
    serviceName: 'OpenStreetMap Routing Machine (OSRM)',
  };
}

// ─────────────────────────────────────────────────────────────────
// HELPER: Deteksi dukungan OSRM
// ─────────────────────────────────────────────────────────────────

/**
 * Mengecek apakah OSRM dapat dijangkau.
 * Berguna sebelum mencoba fetch rute.
 *
 * @returns {Promise<boolean>}
 */
export async function isOSRMAvailable() {
  try {
    const testUrl = `${MAP_CONFIG.OSRM_URL || 'https://router.project-osrm.org/route/v1'}/driving/0,0;0,0`;
    const response = await fetch(testUrl, { method: 'HEAD' });
    return response.ok;
  } catch {
    return false;
  }
}

// ─────────────────────────────────────────────────────────────────
// DEFAULT EXPORT
// ─────────────────────────────────────────────────────────────────

export default {
  osrmRoute,
  osrmRouteWithWaypoints,
  isOSRMAvailable,
};