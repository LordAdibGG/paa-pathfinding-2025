// @ts-nocheck
/**
 * algorithms/bfs.js
 * ─────────────────────────────────────────────────────────────────
 * Implementasi algoritma BFS (Breadth-First Search) untuk
 * pathfinding pada grid 2D.
 *
 * BFS mengeksplorasi graph LAYER PER LAYER dari source — semua
 * node di jarak 1 edge dulu, lalu jarak 2, lalu 3, dst.
 * Karena urutan ini, BFS menjamin jumlah EDGE MINIMUM pada jalur
 * yang ditemukan (optimal untuk unweighted graph).
 *
 * PERBEDAAN FUNDAMENTAL DARI A* DAN DIJKSTRA:
 *   A*       → MinHeap, priority = f(n) = g(n) + h(n)
 *   Dijkstra → MinHeap, priority = g(n)
 *   BFS      → Queue FIFO, TIDAK ADA priority sama sekali
 *
 *   BFS tidak mengenal konsep "bobot edge" — setiap langkah
 *   dianggap berbiaya sama (1). Ini membuatnya:
 *   - Lebih sederhana dan lebih cepat per-operasi (Queue O(1) vs Heap O(log n))
 *   - TIDAK optimal untuk weighted graph (abaikan bobot edge)
 *   - Optimal untuk unweighted graph (hop count minimum)
 *
 * MENGAPA BFS TETAP PENTING UNTUK PAA?
 *   1. Fondasi semua graph traversal — semua algoritma lain bisa
 *      diturunkan dari BFS (Dijkstra = BFS + bobot, A* = Dijkstra + heuristik)
 *   2. Kompleksitas waktu O(V+E) = O(N²) pada grid — lebih kecil dari
 *      O(N² log N) Dijkstra/A*, tapi mengeksplorasi lebih banyak node
 *   3. Pola eksplorasi "lingkaran" vs A* yang "panah ke tujuan" — ini
 *      perbedaan visual paling dramatis untuk demo di kelas
 *
 * JAMINAN:
 *   - Optimal  : YA, untuk unweighted graph (hop count minimum)
 *   - Optimal  : TIDAK, untuk weighted graph
 *   - Complete : YA, pada graph terbatas (terhubung)
 *
 * KOMPLEKSITAS (pada grid N×N dengan 4-arah, E ≤ 4V):
 *   Waktu : O(V + E) = O(V + 4V) = O(5V) = O(V) = O(N²)
 *   Ruang : O(V) = O(N²) — queue + visited set + cameFrom
 *
 *   Catatan penting untuk presentasi PAA:
 *   Meski Big-O BFS O(N²) lebih kecil dari O(N² log N) milik
 *   Dijkstra/A*, secara EMPIRIS BFS sering mengeksplorasi lebih
 *   banyak node karena tidak terarah. Big-O worst case dan
 *   perilaku rata-rata bisa berbeda — ini poin diskusi yang bagus.
 *
 * MODE yang disediakan:
 *   1. bfs()       → satu kali jalan, kembalikan hasil lengkap
 *   2. bfsSteps()  → generator, yield satu langkah per iterasi
 *                    dipakai manual-mode.js untuk animasi real-time
 *   3. bfsTrace()  → rekam seluruh trace level/depth tiap iterasi
 *                    untuk tabel step-by-step di laporan PAA
 *
 * Referensi:
 *   Moore, E.F. (1959). "The shortest path through a maze."
 *   Proceedings of the International Symposium on the Theory of
 *   Switching, Harvard University Press, pp. 285–292.
 *
 * CPMK061 — Analisis algoritma
 * CPMK062 — Perancangan algoritma
 * CPMK063 — Evaluasi dan perbandingan algoritma
 * CPMK064 — Implementasi algoritma dalam JavaScript
 * ─────────────────────────────────────────────────────────────────
 */

import {
  CELL,
  nodeKey,
  reconstructPath,
  getNeighbors4,
  getNeighbors8,
  findSource,
  findDestination,
  validateGrid,
} from '../utils/grid-helpers.js';

// ─────────────────────────────────────────────────────────────────
// QUEUE FIFO — Struktur data inti BFS
// ─────────────────────────────────────────────────────────────────

/**
 * Queue FIFO berbasis circular buffer untuk BFS.
 *
 * Mengapa TIDAK pakai Array.shift()?
 *   Array.shift() di JavaScript adalah O(n) karena menggeser semua
 *   elemen ke kiri setelah elemen pertama dihapus.
 *   Untuk BFS yang bisa memanggil dequeue() ratusan kali,
 *   ini menjadi O(V²) — sangat lambat untuk grid besar.
 *
 * Solusi: gunakan pointer head yang bergerak maju (O(1) dequeue).
 *   Memori tidak dibebaskan sampai Queue di-reset, tapi
 *   untuk grid 25×25 (max 625 node) ini tidak masalah.
 *
 * Kompleksitas:
 *   enqueue : O(1) amortized
 *   dequeue : O(1)
 *   isEmpty : O(1)
 *   size    : O(1)
 */
class Queue {
  constructor() {
    this._data = [];    // Array penyimpan elemen
    this._head = 0;     // Pointer ke elemen pertama (front)
  }

  /** Tambah elemen ke belakang queue — O(1) */
  enqueue(item) {
    this._data.push(item);
  }

  /**
   * Ambil dan hapus elemen dari depan queue — O(1).
   * Pointer head bergerak maju, tidak menggeser array.
   * @returns {any} Elemen pertama, atau undefined jika kosong
   */
  dequeue() {
    if (this.isEmpty()) return undefined;
    return this._data[this._head++];
  }

  /** Lihat elemen depan TANPA menghapusnya — O(1) */
  peek() {
    return this._data[this._head];
  }

  /** true jika queue kosong — O(1) */
  isEmpty() {
    return this._head >= this._data.length;
  }

  /** Jumlah elemen aktif — O(1) */
  get size() {
    return this._data.length - this._head;
  }
}

// ─────────────────────────────────────────────────────────────────
// KONSTANTA
// ─────────────────────────────────────────────────────────────────

/** Mode gerak — konsisten dengan astar.js dan dijkstra.js */
export const MOVEMENT = Object.freeze({
  FOUR_DIR:  4,
  EIGHT_DIR: 8,
});

// ─────────────────────────────────────────────────────────────────
// FUNGSI UTAMA: bfs()
// ─────────────────────────────────────────────────────────────────

/**
 * Menjalankan algoritma BFS secara SYNCHRONOUS.
 *
 * Cara kerja detail:
 *   1. Inisialisasi:
 *      - Tandai source sebagai visited
 *      - Masukkan source ke queue
 *   2. Loop selama queue tidak kosong:
 *      a. Dequeue node current dari DEPAN queue (FIFO) — O(1)
 *      b. Jika current = DESTINATION → rekonstruksi jalur, selesai
 *      c. Untuk tiap tetangga v dari current:
 *         - Jika v BELUM dikunjungi:
 *           · Tandai v sebagai visited (SEGERA — sebelum diproses)
 *           · Simpan cameFrom[v] = current
 *           · Enqueue v ke BELAKANG queue — O(1)
 *   3. Jika queue kosong → tidak ada jalur
 *
 * MENGAPA VISITED DITANDAI SAAT ENQUEUE, BUKAN SAAT DEQUEUE?
 *   Ini perbedaan penting yang sering salah diimplementasikan!
 *
 *   ❌ SALAH: tandai visited saat DEQUEUE
 *      → Node yang sama bisa di-enqueue BERKALI-KALI sebelum diproses
 *      → Kompleksitas bisa meledak dari O(V+E) menjadi O(V*E)
 *
 *   ✓ BENAR: tandai visited saat ENQUEUE
 *      → Setiap node masuk queue TEPAT SATU KALI
 *      → Menjamin O(V+E) = O(N²) pada grid
 *
 * MENGAPA TIDAK PERLU dist / gScore SEPERTI DIJKSTRA?
 *   BFS mengeksplorasi dalam urutan level (jarak hop) yang naik.
 *   Node pertama yang mencapai destination PASTI jalur dengan hop minimum.
 *   Tidak perlu menyimpan dan membandingkan jarak — urutan FIFO sudah menjamin ini.
 *
 * @param {number[][]} grid
 * @param {object}     [options]
 * @param {number}     [options.movement=MOVEMENT.FOUR_DIR] - Mode gerak
 *
 * @returns {BfsResult}
 *
 * Struktur BfsResult yang dikembalikan:
 *   found         : apakah jalur ditemukan?
 *   path          : jalur final [ {row,col}, ... ] source→dest
 *   pathLength    : panjang jalur (jumlah node)
 *   nodesExplored : jumlah node yang di-dequeue
 *   nodesVisited  : jumlah node yang di-enqueue
 *   executionMs   : waktu eksekusi (ms)
 *   totalHops     : jumlah hop = pathLength - 1
 *   movementMode  : 4 atau 8
 *   exploredOrder : urutan node di-dequeue [ {row,col}, ... ]
 *   frontierOrder : urutan node di-enqueue [ {row,col}, ... ]
 *   levelBreaks   : index awal tiap level baru di exploredOrder
 */
export function bfs(grid, {
  movement = MOVEMENT.FOUR_DIR,
} = {}) {

  const startTime = performance.now();

  // ── Validasi ────────────────────────────────────────────────
  const validation = validateGrid(grid);
  if (!validation.valid) {
    return _failResult(validation.reason, movement, performance.now() - startTime);
  }

  // ── Inisialisasi ────────────────────────────────────────────
  const source      = findSource(grid);
  const destination = findDestination(grid);

  const getNeighbors = movement === MOVEMENT.EIGHT_DIR
    ? (r, c) => getNeighbors8(grid, r, c)
    : (r, c) => getNeighbors4(grid, r, c);

  /**
   * queue — Queue FIFO, struktur data inti BFS.
   * Dequeue dari depan (FIFO), enqueue ke belakang.
   * Ini yang membuat BFS berbeda dari DFS (stack LIFO).
   */
  const queue = new Queue();

  /**
   * visited — Set<nodeKey> node yang sudah di-enqueue.
   * Ditandai SAAT ENQUEUE, bukan saat dequeue (lihat penjelasan di atas).
   * Lookup O(1) dengan Set.
   */
  const visited = new Set();

  /**
   * cameFrom — Map dari nodeKey → node parent.
   * BFS menyimpan parent hanya SEKALI — karena jalur pertama
   * yang ditemukan BFS sudah pasti jalur dengan hop minimum.
   * Tidak perlu update seperti di Dijkstra.
   */
  const cameFrom = new Map();

  /**
   * depth — Map dari nodeKey → level/kedalaman BFS.
   * Level 0 = source, level 1 = tetangga source, dst.
   * Berguna untuk menampilkan "pola cincin" di visualisasi
   * dan untuk analisis PAA (berapa level sampai destination).
   */
  const depth = new Map();

  // Tracking urutan (untuk animasi & analisis)
  const exploredOrder = [];  // urutan dequeue
  const frontierOrder = [];  // urutan enqueue
  const levelBreaks   = [];  // index awal tiap level baru

  // ── Seed: masukkan source ke queue ──────────────────────────
  const srcKey = nodeKey(source.row, source.col);
  visited.add(srcKey);
  queue.enqueue({ row: source.row, col: source.col });
  frontierOrder.push({ row: source.row, col: source.col });
  depth.set(srcKey, 0);

  // ── Main loop BFS ─────────────────────────────────────────
  let currentLevel     = 0;   // Level yang sedang diproses
  let nodesAtNextLevel = 0;   // Berapa node di level berikutnya
  let nodesAtCurrLevel = 1;   // Berapa node di level sekarang (dimulai 1 = source)
  let nodesProcessed   = 0;   // Counter untuk deteksi pergantian level

  while (!queue.isEmpty()) {

    // Dequeue dari DEPAN — O(1)
    const current    = queue.dequeue();
    const currentKey = nodeKey(current.row, current.col);

    exploredOrder.push({ row: current.row, col: current.col });
    nodesProcessed++;

    // ── Deteksi level break ─────────────────────────────────
    // Berguna untuk visualisasi "pola cincin" BFS
    if (nodesProcessed === 1 || nodesProcessed > nodesAtCurrLevel) {
      if (nodesProcessed > 1) {
        currentLevel++;
        nodesAtCurrLevel += nodesAtNextLevel;
        nodesAtNextLevel = 0;
      }
      levelBreaks.push(exploredOrder.length - 1);
    }

    // ── Cek goal ──────────────────────────────────────────────
    //
    // Dequeue destination = jalur hop minimum SUDAH PASTI ditemukan.
    // Berbeda dari Dijkstra yang cek saat dequeue untuk alasan
    // yang sama (urutan pemrosesan menjamin optimalitas).
    //
    if (current.row === destination.row && current.col === destination.col) {
      const path        = reconstructPath(cameFrom, source, destination);
      const executionMs = +(performance.now() - startTime).toFixed(3);

      return {
        found:         true,
        path,
        pathLength:    path.length,
        nodesExplored: exploredOrder.length,
        nodesVisited:  frontierOrder.length,
        executionMs,
        totalHops:     path.length - 1,
        movementMode:  movement,
        exploredOrder,
        frontierOrder,
        levelBreaks,
        depthReached:  depth.get(currentKey) ?? 0,
      };
    }

    // ── Ekspansi tetangga ──────────────────────────────────────
    const neighbors = getNeighbors(current.row, current.col);

    for (const neighbor of neighbors) {
      const neighborKey = nodeKey(neighbor.row, neighbor.col);

      // Skip jika SUDAH dikunjungi (enqueue pernah dilakukan)
      if (visited.has(neighborKey)) continue;

      // Tandai visited SEKARANG — sebelum enqueue
      // Ini mencegah node masuk queue lebih dari sekali
      visited.add(neighborKey);

      // Simpan parent — BFS tidak pernah perlu update ini
      // karena jalur pertama yang ditemukan sudah pasti optimal
      cameFrom.set(neighborKey, { row: current.row, col: current.col });

      // Simpan kedalaman level
      const neighborDepth = (depth.get(currentKey) ?? 0) + 1;
      depth.set(neighborKey, neighborDepth);

      // Enqueue ke BELAKANG — O(1)
      queue.enqueue({ row: neighbor.row, col: neighbor.col });
      frontierOrder.push({ row: neighbor.row, col: neighbor.col });
      nodesAtNextLevel++;
    }

  } // end while

  // Queue kosong → destination tidak terjangkau
  const executionMs = +(performance.now() - startTime).toFixed(3);
  return {
    found:         false,
    path:          [],
    pathLength:    0,
    nodesExplored: exploredOrder.length,
    nodesVisited:  frontierOrder.length,
    executionMs,
    totalHops:     0,
    movementMode:  movement,
    exploredOrder,
    frontierOrder,
    levelBreaks,
    depthReached:  0,
  };
}

// ─────────────────────────────────────────────────────────────────
// GENERATOR: bfsSteps()
// ─────────────────────────────────────────────────────────────────

/**
 * Generator BFS — yield satu langkah per iterasi loop utama.
 *
 * Pola pemakaian di manual-mode.js (konsisten dengan astarSteps & dijkstraSteps):
 *   const gen = bfsSteps(grid, options);
 *   const { value: step, done } = gen.next();
 *   if (!done) renderStep(step);
 *
 * Setiap step BFS berisi informasi tambahan yang tidak ada di A-star/Dijkstra:
 *   - level      : kedalaman BFS node saat ini (berapa hop dari source)
 *   - isNewLevel : apakah ini node pertama di level baru?
 *
 * Informasi level ini berguna untuk animasi "cincin melebar" yang
 * secara visual membedakan BFS dari algoritma lain.
 *
 * @param {number[][]} grid
 * @param {object}     [options]
 * @param {number}     [options.movement=MOVEMENT.FOUR_DIR]
 * @yields {BfsStep}
 * @returns {BfsResult}
 *
 * Struktur BfsStep yang di-yield:
 *   type         : 'exploring' | 'found' | 'no_path'
 *   current      : node yang sedang diproses { row, col }
 *   newFrontier  : tetangga baru yang di-enqueue [ {row,col}, ... ]
 *   closedList   : semua node yang sudah di-dequeue [ {row,col}, ... ]
 *   nodesExplored: jumlah node yang sudah final
 *   queueSize    : ukuran queue saat ini
 *   level        : kedalaman BFS (hop dari source)
 *   isNewLevel   : apakah ini node pertama di level baru?
 *   path         : jalur final (hanya ada jika type='found')
 */
export function* bfsSteps(grid, {
  movement = MOVEMENT.FOUR_DIR,
} = {}) {

  const startTime = performance.now();

  // ── Validasi ─────────────────────────────────────────────────
  const validation = validateGrid(grid);
  if (!validation.valid) {
    yield {
      type: 'no_path', current: null,
      newFrontier: [], closedList: [],
      nodesExplored: 0, queueSize: 0,
      level: 0, isNewLevel: false,
    };
    return _failResult(validation.reason, movement, performance.now() - startTime);
  }

  // ── Setup identik dengan bfs() ───────────────────────────────
  const source      = findSource(grid);
  const destination = findDestination(grid);

  const getNeighbors = movement === MOVEMENT.EIGHT_DIR
    ? (r, c) => getNeighbors8(grid, r, c)
    : (r, c) => getNeighbors4(grid, r, c);

  const queue         = new Queue();
  const visited       = new Set();
  const cameFrom      = new Map();
  const depth         = new Map();
  const exploredOrder = [];
  const frontierOrder = [];
  const levelBreaks   = [];

  const srcKey = nodeKey(source.row, source.col);
  visited.add(srcKey);
  queue.enqueue({ row: source.row, col: source.col });
  frontierOrder.push({ row: source.row, col: source.col });
  depth.set(srcKey, 0);

  // Tracking level
  let currentLevel     = 0;
  let nodesAtCurrLevel = 1;
  let nodesAtNextLevel = 0;
  let nodesProcessed   = 0;

  // Set untuk yield closedList snapshot
  const closedSet = new Set();

  // ── Generator loop ───────────────────────────────────────────
  while (!queue.isEmpty()) {

    const current    = queue.dequeue();
    const currentKey = nodeKey(current.row, current.col);

    exploredOrder.push({ row: current.row, col: current.col });
    closedSet.add(currentKey);
    nodesProcessed++;

    // ── Deteksi level baru ──────────────────────────────────────
    let isNewLevel = false;
    if (nodesProcessed === 1 || nodesProcessed > nodesAtCurrLevel) {
      if (nodesProcessed > 1) {
        currentLevel++;
        nodesAtCurrLevel += nodesAtNextLevel;
        nodesAtNextLevel = 0;
      }
      levelBreaks.push(exploredOrder.length - 1);
      isNewLevel = true;
    }

    const nodeDepth = depth.get(currentKey) ?? 0;

    // ── Cek goal ───────────────────────────────────────────────
    if (current.row === destination.row && current.col === destination.col) {
      const path        = reconstructPath(cameFrom, source, destination);
      const executionMs = +(performance.now() - startTime).toFixed(3);

      yield {
        type:          'found',
        current,
        newFrontier:   [],
        closedList:    _setToArray(closedSet),
        nodesExplored: exploredOrder.length,
        queueSize:     queue.size,
        level:         nodeDepth,
        isNewLevel,
        path,
      };

      return {
        found:         true,
        path,
        pathLength:    path.length,
        nodesExplored: exploredOrder.length,
        nodesVisited:  frontierOrder.length,
        executionMs,
        totalHops:     path.length - 1,
        movementMode:  movement,
        exploredOrder,
        frontierOrder,
        levelBreaks,
        depthReached:  nodeDepth,
      };
    }

    // ── Ekspansi tetangga ──────────────────────────────────────
    const neighbors   = getNeighbors(current.row, current.col);
    const newFrontier = [];

    for (const neighbor of neighbors) {
      const neighborKey = nodeKey(neighbor.row, neighbor.col);
      if (visited.has(neighborKey)) continue;

      visited.add(neighborKey);
      cameFrom.set(neighborKey, { row: current.row, col: current.col });
      depth.set(neighborKey, nodeDepth + 1);

      queue.enqueue({ row: neighbor.row, col: neighbor.col });
      frontierOrder.push({ row: neighbor.row, col: neighbor.col });
      newFrontier.push({ row: neighbor.row, col: neighbor.col });
      nodesAtNextLevel++;
    }

    // ── Yield langkah ini ──────────────────────────────────────
    yield {
      type:          'exploring',
      current,
      newFrontier,
      closedList:    _setToArray(closedSet),
      nodesExplored: exploredOrder.length,
      queueSize:     queue.size,
      level:         nodeDepth,
      isNewLevel,
      path:          null,
    };

  } // end while

  // Queue kosong → tidak ada jalur
  const executionMs = +(performance.now() - startTime).toFixed(3);

  yield {
    type:          'no_path',
    current:       null,
    newFrontier:   [],
    closedList:    _setToArray(closedSet),
    nodesExplored: exploredOrder.length,
    queueSize:     0,
    level:         0,
    isNewLevel:    false,
    path:          [],
  };

  return {
    found:         false,
    path:          [],
    pathLength:    0,
    nodesExplored: exploredOrder.length,
    nodesVisited:  frontierOrder.length,
    executionMs,
    totalHops:     0,
    movementMode:  movement,
    exploredOrder,
    frontierOrder,
    levelBreaks,
    depthReached:  0,
  };
}

// ─────────────────────────────────────────────────────────────────
// TRACE: bfsTrace()
// ─────────────────────────────────────────────────────────────────

/**
 * Menjalankan BFS dan merekam SELURUH trace per iterasi.
 *
 * Tabel trace untuk laporan PAA — menampilkan struktur level BFS:
 *
 *   Level | Step | Node   | Queue saat ini      | cameFrom
 *   ------|------|--------|---------------------|----------
 *     0   |  1   | (1,1)  | [(1,2),(2,1)]       | —
 *     1   |  2   | (1,2)  | [(2,1),(1,3),(2,2)] | (1,1)
 *     1   |  3   | (2,1)  | [(1,3),(2,2),(3,1)] | (1,1)
 *     2   |  4   | (1,3)  | [(2,2),(3,1),(1,4)] | (1,2)
 *     ...
 *
 * Kompleksitas: O(V+E) = O(N²) — sama dengan bfs()
 *
 * @param {number[][]} grid
 * @param {object}     [options]
 * @returns {{ steps: BfsTraceStep[], result: BfsResult }}
 *
 * Struktur BfsTraceStep:
 *   stepNum     : nomor urut langkah
 *   level       : BFS level / depth dari source
 *   isNewLevel  : apakah ini awal level baru?
 *   row, col    : posisi node yang diproses
 *   queueSize   : ukuran queue setelah step ini
 *   visitedCount: total node visited setelah step ini
 *   newFrontier : tetangga baru yang di-enqueue [ {row,col}, ... ]
 */
export function bfsTrace(grid, options = {}) {
  const steps  = [];
  const gen    = bfsSteps(grid, options);
  let   result = null;
  let   stepNum = 0;

  while (true) {
    const { value, done } = gen.next();

    if (done) {
      result = value;
      break;
    }

    if (value.type === 'exploring' || value.type === 'found') {
      stepNum++;

      steps.push({
        stepNum,
        level:        value.level,
        isNewLevel:   value.isNewLevel,
        row:          value.current.row,
        col:          value.current.col,
        queueSize:    value.queueSize,
        visitedCount: value.nodesExplored,
        newFrontier:  value.newFrontier,
      });

      if (value.type === 'found') break;
    } else if (value.type === 'no_path') {
      break;
    }
  }

  return { steps, result };
}

// ─────────────────────────────────────────────────────────────────
// INTERNAL HELPERS
// ─────────────────────────────────────────────────────────────────

/**
 * Konversi Set<nodeKey> ke array {row, col}.
 * @param {Set<string>} set
 * @returns {{ row:number, col:number }[]}
 */
function _setToArray(set) {
  return [...set].map(k => {
    const [r, c] = k.split(',').map(Number);
    return { row: r, col: c };
  });
}

/**
 * Objek hasil gagal.
 * @param {string} reason
 * @param {number} movement
 * @param {number} executionMs
 * @returns {BfsResult}
 */
function _failResult(reason, movement, executionMs) {
  return {
    found:         false,
    path:          [],
    pathLength:    0,
    nodesExplored: 0,
    nodesVisited:  0,
    executionMs:   +executionMs.toFixed(3),
    totalHops:     0,
    movementMode:  movement,
    exploredOrder: [],
    frontierOrder: [],
    levelBreaks:   [],
    depthReached:  0,
    error:         reason,
  };
}

// ─────────────────────────────────────────────────────────────────
// VERIFIKASI
// ─────────────────────────────────────────────────────────────────

/**
 * Verifikasi cepat BFS pada grid 5×5 dummy.
 * Grid IDENTIK dengan verifyAstar() dan verifyDijkstra() agar
 * semua tiga bisa dibandingkan secara langsung.
 *
 * Verifikasi khusus BFS:
 *   - totalHops === pathLength - 1 (hop count)
 *   - depthReached harus > 0
 *   - BFS optimal untuk unweighted → panjang jalur harus sama
 *     dengan Dijkstra (keduanya mencari hop minimum)
 *
 * @returns {boolean}
 */
export function verifyBfs() {
  const { EMPTY: E, WALL: W, SOURCE: S, DESTINATION: D } = CELL;

  // Grid identik dengan verify fungsi sebelumnya
  const grid = [
    [S, E, E, E, E],
    [E, W, W, W, E],
    [E, E, E, W, E],
    [E, W, E, E, E],
    [E, W, E, E, D],
  ];

  const result = bfs(grid);

  const ok1 = result.found === true;
  const ok2 = result.path.length > 0;
  const ok3 = result.path[0].row === 0 && result.path[0].col === 0;
  const ok4 = result.path[result.path.length - 1].row === 4
           && result.path[result.path.length - 1].col === 4;
  const ok5 = result.totalHops === result.pathLength - 1;
  const ok6 = result.nodesExplored > 0;
  const ok7 = result.depthReached > 0;

  const allOk = ok1 && ok2 && ok3 && ok4 && ok5 && ok6 && ok7;

  console.group('BFS Verification');
  console.log('Found:             ', ok1 ? '✓' : '✗', result.found);
  console.log('Path not empty:    ', ok2 ? '✓' : '✗', result.pathLength);
  console.log('Starts at source:  ', ok3 ? '✓' : '✗');
  console.log('Ends at dest:      ', ok4 ? '✓' : '✗');
  console.log('Hops = length - 1: ', ok5 ? '✓' : '✗',
    `hops=${result.totalHops}, len=${result.pathLength}`);
  console.log('Explored > 0:      ', ok6 ? '✓' : '✗', result.nodesExplored);
  console.log('Depth reached:     ', ok7 ? '✓' : '✗', result.depthReached);
  console.log('Level breaks:      ', result.levelBreaks);
  console.log('Exec time (ms):    ', result.executionMs);
  console.log('Path:              ', result.path.map(n => `(${n.row},${n.col})`).join(' → '));
  console.log('Overall:           ', allOk ? '✅ ALL PASS' : '❌ FAILED');
  console.groupEnd();

  return allOk;
}