// @ts-nocheck
/**
 * utils/random.js
 * ─────────────────────────────────────────────────────────────────
 * Utilitas randomisasi terkontrol untuk Smart Courier Pathfinding.
 *
 * Menggunakan algoritma Mulberry32 sebagai Seeded PRNG (Pseudo-Random
 * Number Generator) — bukan Math.random() bawaan browser — sehingga
 * hasil grid bisa DIREPRODUKSI dari seed yang sama (penting untuk
 * debugging, pengujian ulang, dan presentasi).
 *
 * Digunakan oleh:
 *   - utils/maze-generator.js  → generate posisi wall secara prosedural
 *   - modes/manual-mode.js     → randomize posisi source & destination
 *   - algorithms/*.js          → TIDAK digunakan (algoritma deterministik)
 *
 * CPMK062 — Perancangan algoritma: kontrol reprodusibilitas eksperimen
 * CPMK063 — Evaluasi algoritma: hasil perbandingan konsisten per-seed
 * ─────────────────────────────────────────────────────────────────
 */

import { CELL, inBounds } from './grid-helpers.js';

// ─────────────────────────────────────────────────────────────────
// SEEDED PRNG — MULBERRY32
// ─────────────────────────────────────────────────────────────────

/**
 * Mulberry32 — Seeded Pseudo-Random Number Generator (PRNG) 32-bit.
 *
 * Dipilih karena:
 * - Sangat cepat (hanya beberapa operasi bitwise per call)
 * - Distribusi uniform yang baik (lulus uji SmallCrush)
 * - Deterministik: seed sama → urutan angka sama persis
 * - Cocok untuk aplikasi non-kriptografis (visualisasi, game, simulasi)
 *
 * Referensi: https://github.com/bryc/code/blob/master/jshash/PRNGs.md
 *
 * Kompleksitas per-call: O(1) waktu, O(1) ruang
 *
 * @param {number} seed - Bilangan bulat positif sebagai seed awal
 * @returns {() => number} Fungsi generator yang menghasilkan float [0, 1)
 *
 * @example
 * const rng = mulberry32(42);
 * rng(); // → 0.6235... (selalu sama untuk seed 42)
 * rng(); // → 0.1837...
 */
export function mulberry32(seed) {
  // Pastikan seed adalah integer 32-bit unsigned yang valid
  let s = seed >>> 0; // unsigned right shift → paksa ke uint32

  return function () {
    // Step 1: tambah magic constant 0x6d2b79f5, paksa tetap uint32
    s = (s + 0x6d2b79f5) >>> 0;

    // Step 2-4: serangkaian XOR shift + integer multiply (avalanche effect)
    let z = s;
    z = Math.imul(z ^ (z >>> 15), z | 1); // Math.imul = 32-bit multiply
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);

    // Step 5: normalisasi akhir ke uint32
    z = (z ^ (z >>> 14)) >>> 0;

    // Bagi dengan 2^32 untuk dapat float dalam [0, 1)
    return z / 4294967296;
  };
}

// ─────────────────────────────────────────────────────────────────
// KELAS RNG — ANTARMUKA NYAMAN DI ATAS MULBERRY32
// ─────────────────────────────────────────────────────────────────

/**
 * Kelas RNG — wrapper di atas Mulberry32.
 *
 * Menyediakan semua kebutuhan random project dalam satu objek:
 * float, integer, boolean, shuffle, pick, sample, weighted random.
 *
 * @example
 * const rng = new RNG(12345);
 * rng.int(0, 24);           // → integer acak 0–24
 * rng.float();              // → float [0, 1)
 * rng.shuffle([1,2,3]);     // → array diacak in-place
 * rng.pick(['A*','BFS']);   // → satu elemen acak
 */
export class RNG {
  /**
   * @param {number} [seed] - Seed awal. Jika tidak diisi, gunakan timestamp.
   */
  constructor(seed = Date.now()) {
    this._seed      = seed >>> 0;               // paksa uint32
    this._generator = mulberry32(this._seed);   // buat generator
    this._callCount = 0;                        // untuk debug & logging
  }

  /** Seed yang digunakan — simpan untuk reprodusibilitas. */
  get seed() { return this._seed; }

  /** Berapa kali generator sudah dipanggil sejak dibuat. */
  get callCount() { return this._callCount; }

  // ── RAW FLOAT ────────────────────────────────────────────────

  /**
   * Float acak dalam rentang [0, 1).
   * Semua fungsi lain di kelas ini akhirnya memanggil ini.
   *
   * Kompleksitas: O(1)
   * @returns {number}
   */
  float() {
    this._callCount++;
    return this._generator();
  }

  /**
   * Float acak dalam rentang [min, max).
   * Kompleksitas: O(1)
   * @param {number} min
   * @param {number} max
   * @returns {number}
   */
  floatRange(min, max) {
    return min + this.float() * (max - min);
  }

  // ── INTEGER ──────────────────────────────────────────────────

  /**
   * Integer acak inklusif dalam rentang [min, max].
   *
   * Math.floor(rng * (max - min + 1)) + min
   * Distribusi seragam: setiap nilai punya peluang 1/(max-min+1).
   *
   * Kompleksitas: O(1)
   *
   * @param {number} min - Batas bawah inklusif
   * @param {number} max - Batas atas inklusif
   * @returns {number}
   *
   * @example
   * rng.int(0, 24); // → salah satu dari 0,1,2,...,24
   */
  int(min, max) {
    return Math.floor(this.float() * (max - min + 1)) + min;
  }

  /**
   * Integer acak dalam [0, n) — alias ringkas untuk next(n).
   * Sering dipakai sebagai indeks array.
   *
   * Kompleksitas: O(1)
   * @param {number} n - Batas atas eksklusif
   * @returns {number}
   */
  next(n) {
    return Math.floor(this.float() * n);
  }

  // ── BOOLEAN ──────────────────────────────────────────────────

  /**
   * Boolean acak dengan probabilitas `p` untuk menghasilkan true.
   *
   * Kompleksitas: O(1)
   *
   * @param {number} [p=0.5] - Probabilitas true (0.0 – 1.0)
   * @returns {boolean}
   *
   * @example
   * rng.bool(0.3); // → true ~30% kemungkinan, false ~70%
   */
  bool(p = 0.5) {
    return this.float() < p;
  }

  // ── ARRAY OPERATIONS ─────────────────────────────────────────

  /**
   * Fisher-Yates Shuffle — mengacak array IN-PLACE.
   *
   * Ini adalah algoritma shuffle yang secara matematis BENAR untuk
   * menghasilkan permutasi uniform (setiap dari n! permutasi
   * memiliki probabilitas yang sama persis = 1/n!).
   *
   * ⚠ Jangan gunakan .sort(() => Math.random() - 0.5) —
   *   itu menghasilkan distribusi yang tidak seragam (biased).
   *
   * Cara kerja:
   *   Iterasi dari elemen terakhir ke depan.
   *   Pada posisi i, tukar arr[i] dengan arr[j] di mana j acak dari [0, i].
   *
   * Kompleksitas: O(n) waktu, O(1) ruang ekstra
   *
   * @template T
   * @param {T[]} arr - Array yang diacak (dimodifikasi in-place)
   * @returns {T[]} Array yang sama setelah diacak
   *
   * @example
   * rng.shuffle([0,1,2,3,4]); // → e.g. [3,1,4,0,2]
   */
  shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      // j dipilih dari [0, i] inklusif
      const j   = Math.floor(this.float() * (i + 1));
      const tmp = arr[i];
      arr[i]    = arr[j];
      arr[j]    = tmp;
    }
    return arr;
  }

  /**
   * Sama seperti shuffle() tapi mengembalikan SALINAN baru.
   * Array asli tidak diubah.
   *
   * Kompleksitas: O(n) waktu, O(n) ruang
   *
   * @template T
   * @param {T[]} arr
   * @returns {T[]}
   */
  shuffled(arr) {
    return this.shuffle([...arr]);
  }

  /**
   * Memilih SATU elemen acak dari array.
   *
   * Kompleksitas: O(1)
   *
   * @template T
   * @param {T[]} arr - Array sumber (tidak dimodifikasi)
   * @returns {T | undefined} Elemen terpilih, undefined jika array kosong
   *
   * @example
   * rng.pick(['A*', 'Dijkstra', 'BFS']); // → 'Dijkstra'
   */
  pick(arr) {
    if (arr.length === 0) return undefined;
    return arr[Math.floor(this.float() * arr.length)];
  }

  /**
   * Memilih `k` elemen UNIK tanpa pengembalian dari array.
   *
   * Implementasi: partial Fisher-Yates — hanya acak k langkah pertama
   * dari salinan array, lalu ambil slice-nya.
   *
   * Kompleksitas: O(k) waktu, O(n) ruang (untuk salinan)
   *
   * @template T
   * @param {T[]} arr - Array sumber
   * @param {number} k  - Jumlah elemen yang diambil
   * @returns {T[]}     - Array baru berisi k elemen unik acak
   *
   * @example
   * rng.sample([0,1,2,3,4,5,6,7,8,9], 3); // → [7, 2, 5]
   */
  sample(arr, k) {
    const copy = [...arr];
    const n    = copy.length;
    const take = Math.min(k, n);

    // Partial Fisher-Yates: acak hanya k elemen pertama
    for (let i = 0; i < take; i++) {
      const j   = i + Math.floor(this.float() * (n - i));
      const tmp = copy[i];
      copy[i]   = copy[j];
      copy[j]   = tmp;
    }

    return copy.slice(0, take);
  }

  /**
   * Weighted random — memilih indeks berdasarkan bobot relatif.
   *
   * Berguna untuk generate terrain beragam:
   * misal 70% EMPTY, 25% WALL, 5% terrain khusus.
   *
   * Cara kerja: roulette wheel selection.
   * Totalkan semua bobot, lalu roll satu angka [0, total),
   * kurangi satu per satu sampai hasil ≤ 0.
   *
   * Kompleksitas: O(n) waktu, O(1) ruang
   *
   * @param {number[]} weights - Array bobot positif (tidak perlu dinormalisasi)
   * @returns {number} Indeks yang terpilih
   *
   * @example
   * // 70% peluang pilih indeks 0, 30% pilih indeks 1
   * rng.weightedIndex([70, 30]); // → 0 atau 1
   *
   * // 3 pilihan dengan bobot berbeda
   * rng.weightedIndex([10, 60, 30]); // → 0 (10%), 1 (60%), atau 2 (30%)
   */
  weightedIndex(weights) {
    const total = weights.reduce((sum, w) => sum + w, 0);
    let r = this.float() * total;

    for (let i = 0; i < weights.length; i++) {
      r -= weights[i];
      if (r <= 0) return i;
    }

    // Fallback akibat floating-point precision edge case
    return weights.length - 1;
  }
}

// ─────────────────────────────────────────────────────────────────
// FUNGSI STANDALONE — tanpa instansiasi kelas
// ─────────────────────────────────────────────────────────────────

/**
 * Integer acak [min, max] menggunakan Math.random().
 * Pakai ini kalau tidak butuh reprodusibilitas (seed).
 *
 * Kompleksitas: O(1)
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Float acak [min, max) menggunakan Math.random().
 * Kompleksitas: O(1)
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function randFloat(min, max) {
  return min + Math.random() * (max - min);
}

/**
 * Boolean acak dengan probabilitas p untuk true.
 * Kompleksitas: O(1)
 * @param {number} [p=0.5]
 * @returns {boolean}
 */
export function randBool(p = 0.5) {
  return Math.random() < p;
}

// ─────────────────────────────────────────────────────────────────
// SEED MANAGEMENT
// ─────────────────────────────────────────────────────────────────

/**
 * Counter internal untuk mencegah dua seed kembar saat
 * dua RNG dibuat dalam milidetik yang sama.
 */
let _seedCounter = 0;

/**
 * Menghasilkan seed acak baru berbasis timestamp + counter.
 *
 * Algoritma: XOR antara timestamp (ms) dan counter yang dikali
 * konstanta Knuth (2654435761 ≈ 2^32 / φ, di mana φ = golden ratio).
 * Teknik ini menyebar bit dengan baik sehingga seed tidak berurutan.
 *
 * Kompleksitas: O(1)
 * @returns {number} Seed uint32
 */
export function generateSeed() {
  return ((Date.now() ^ (_seedCounter++ * 2654435761)) >>> 0);
}

/**
 * Menghasilkan seed yang mudah dibaca manusia (4 digit: 1000–9999).
 * Berguna untuk ditampilkan di UI agar user bisa mencatat seed.
 *
 * Kompleksitas: O(1)
 * @returns {number}
 */
export function generateReadableSeed() {
  return randInt(1000, 9999);
}

/**
 * Memvalidasi input seed dari user.
 * Input bisa berupa string atau number; harus bisa dikonversi ke
 * bilangan bulat non-negatif dalam range uint32.
 *
 * @param {string | number} input - Input mentah dari form UI
 * @returns {{ valid: boolean, seed: number, reason: string }}
 *
 * @example
 * parseSeed('1234')      // → { valid: true,  seed: 1234, reason: 'OK' }
 * parseSeed('abc')       // → { valid: false, seed: 0,    reason: 'Seed harus berupa angka.' }
 * parseSeed(-5)          // → { valid: false, seed: 0,    reason: 'Seed harus positif.' }
 * parseSeed(5000000000)  // → { valid: false, seed: 0,    reason: 'Seed maksimal 4294967295.' }
 */
export function parseSeed(input) {
  const n = Number(input);

  if (isNaN(n) || !isFinite(n)) {
    return { valid: false, seed: 0, reason: 'Seed harus berupa angka.' };
  }
  if (!Number.isInteger(n)) {
    return { valid: false, seed: 0, reason: 'Seed harus bilangan bulat.' };
  }
  if (n < 0) {
    return { valid: false, seed: 0, reason: 'Seed harus bilangan positif.' };
  }
  if (n > 4294967295) {
    return { valid: false, seed: 0, reason: 'Seed maksimal 4294967295 (uint32).' };
  }

  return { valid: true, seed: n >>> 0, reason: 'OK' };
}

// ─────────────────────────────────────────────────────────────────
// PENEMPATAN PADA GRID
// ─────────────────────────────────────────────────────────────────

/**
 * Memilih satu sel EMPTY acak dari grid menggunakan RNG.
 *
 * Strategi: scan seluruh grid, kumpulkan semua sel EMPTY,
 * lalu pick satu. Lebih aman dari "loop acak sampai ketemu"
 * yang bisa infinite-loop jika grid hampir penuh.
 *
 * Kompleksitas: O(rows × cols) scan + O(1) pick
 *
 * @param {number[][]} grid
 * @param {RNG} rng
 * @returns {{ row: number, col: number } | null} null jika tidak ada sel kosong
 */
export function randomEmptyCell(grid, rng) {
  const empty = [];
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      if (grid[r][c] === CELL.EMPTY) {
        empty.push({ row: r, col: c });
      }
    }
  }
  if (empty.length === 0) return null;
  return rng.pick(empty);
}

/**
 * Menempatkan SOURCE dan DESTINATION secara acak di grid.
 *
 * Aturan:
 * 1. Keduanya harus di sel EMPTY
 * 2. Tidak boleh di posisi yang sama
 * 3. Jarak Manhattan minimum = minDistance (default 10)
 *    → Memastikan simulasi pathfinding tidak trivial
 *
 * Jika setelah MAX_ATTEMPTS gagal menemukan pasangan yang cukup jauh,
 * fallback ke posisi pojok kiri-atas vs. pojok kanan-bawah.
 *
 * Kompleksitas: O(rows × cols + maxAttempts)
 *
 * @param {number[][]} grid        - Dimodifikasi in-place
 * @param {RNG}        rng
 * @param {number}     [minDistance=10] - Jarak Manhattan minimum src–dst
 * @returns {{ source: {row,col}, destination: {row,col} }}
 */
export function placeSourceAndDestination(grid, rng, minDistance = 10) {
  const rows = grid.length;
  const cols = grid[0].length;

  // Kumpulkan semua posisi EMPTY
  const emptyCells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] === CELL.EMPTY) {
        emptyCells.push({ row: r, col: c });
      }
    }
  }

  let source      = null;
  let destination = null;
  const MAX_ATTEMPTS = 300;

  // Cari pasangan dengan jarak Manhattan ≥ minDistance
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const a = rng.pick(emptyCells);
    const b = rng.pick(emptyCells);
    if (!a || !b) break;

    const dist = Math.abs(a.row - b.row) + Math.abs(a.col - b.col);
    if (dist >= minDistance) {
      source      = a;
      destination = b;
      break;
    }
  }

  // Fallback: pojok kiri-atas vs pojok kanan-bawah
  if (!source || !destination) {
    source      = _nearestEmpty(grid, 0,        0);
    destination = _nearestEmpty(grid, rows - 1, cols - 1);
  }

  // Tulis ke grid
  if (source)      grid[source.row][source.col]           = CELL.SOURCE;
  if (destination) grid[destination.row][destination.col] = CELL.DESTINATION;

  return { source, destination };
}

/**
 * Helper: mencari sel EMPTY terdekat dari (startRow, startCol)
 * dengan spiral outward scan.
 *
 * Dipakai sebagai fallback di placeSourceAndDestination().
 *
 * Kompleksitas: O(radius² ) di mana radius = jarak ke sel EMPTY terdekat
 *
 * @param {number[][]} grid
 * @param {number} startRow
 * @param {number} startCol
 * @returns {{ row: number, col: number } | null}
 */
function _nearestEmpty(grid, startRow, startCol) {
  const rows = grid.length;
  const cols = grid[0].length;

  // Cek titik awal itu sendiri
  if (grid[startRow]?.[startCol] === CELL.EMPTY) {
    return { row: startRow, col: startCol };
  }

  // Spiral outward: radius 1, 2, 3, ...
  for (let radius = 1; radius < Math.max(rows, cols); radius++) {
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        // Hanya periksa sel yang tepat di tepian kotak radius ini
        if (Math.abs(dr) !== radius && Math.abs(dc) !== radius) continue;
        const r = startRow + dr;
        const c = startCol + dc;
        if (inBounds(r, c, rows, cols) && grid[r][c] === CELL.EMPTY) {
          return { row: r, col: c };
        }
      }
    }
  }

  return null; // Grid penuh — tidak ada sel kosong
}

// ─────────────────────────────────────────────────────────────────
// PENEMPATAN WALL ACAK SEDERHANA
// ─────────────────────────────────────────────────────────────────

/**
 * Mengisi grid dengan wall acak berdasarkan density.
 *
 * Berbeda dari maze-generator.js yang menghasilkan labirin terkoneksi,
 * ini hanya "tebar wall" — mode "Random Obstacles" yang lebih kasual.
 *
 * Proteksi: SOURCE dan DESTINATION tidak pernah ditimpa wall.
 *
 * Nilai density yang disarankan:
 *   0.15 → jarang, hampir selalu ada jalur
 *   0.28 → sedang, tantangan optimal untuk demo ← DEFAULT
 *   0.40 → padat, sering tidak ada jalur
 *   >0.5 → terlalu padat, hindari
 *
 * Kompleksitas: O(rows × cols)
 *
 * @param {number[][]} grid          - Dimodifikasi in-place
 * @param {RNG}        rng
 * @param {number}     [density=0.28]
 */
export function fillRandomWalls(grid, rng, density = 0.28) {
  const PROTECTED = new Set([CELL.SOURCE, CELL.DESTINATION]);

  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      // Jangan timpa SOURCE/DESTINATION atau sel non-EMPTY
      if (PROTECTED.has(grid[r][c])) continue;
      if (grid[r][c] !== CELL.EMPTY)  continue;

      if (rng.bool(density)) {
        grid[r][c] = CELL.WALL;
      }
    }
  }
}