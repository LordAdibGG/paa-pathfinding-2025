// @ts-nocheck
/**
 * algorithms/astar.js
 * ─────────────────────────────────────────────────────────────────
 * Implementasi algoritma A* (A-Star) untuk pathfinding pada grid 2D.
 *
 * A* adalah algoritma pencarian jalur terpendek yang menggabungkan:
 *   g(n) — biaya aktual dari SOURCE ke node n
 *   h(n) — estimasi heuristik dari n ke DESTINATION
 *   f(n) = g(n) + h(n) — fungsi evaluasi total
 *
 * Node dengan f(n) terkecil selalu diproses lebih dahulu (via MinHeap).
 * Dengan heuristik ADMISSIBLE (tidak pernah overestimate), A* menjamin
 * jalur yang ditemukan adalah jalur TERPENDEK (optimal).
 *
 * JAMINAN:
 *   - Optimal  : YA, jika h(n) admissible — h(n) ≤ h*(n) untuk semua n
 *   - Complete : YA, pada graph berbobot positif dan terbatas
 *
 * KOMPLEKSITAS (pada grid N×N):
 *   Waktu : O(N² log N)  — setiap node masuk heap max sekali, heap ops O(log V)
 *   Ruang : O(N²)        — open set + closed set + gScore + cameFrom
 *
 * MODE yang disediakan:
 *   1. astar()      → satu kali jalan, kembalikan hasil lengkap
 *   2. astarSteps() → generator, yield satu langkah per iterasi
 *                     dipakai manual-mode.js untuk animasi real-time
 *
 * HEURISTIK yang tersedia:
 *   - Manhattan (default) : untuk grid 4-directional
 *   - Euclidean           : untuk grid 8-directional
 *   - Chebyshev           : untuk grid 8-dir dengan diagonal cost = 1
 *
 * Referensi:
 *   Hart, P.E., Nilsson, N.J., & Raphael, B. (1968).
 *   "A Formal Basis for the Heuristic Determination of Minimum Cost Paths."
 *   IEEE Transactions on Systems Science and Cybernetics, 4(2), 100–107.
 *
 * CPMK061 — Analisis algoritma
 * CPMK062 — Perancangan algoritma
 * CPMK063 — Evaluasi dan perbandingan algoritma
 * CPMK064 — Implementasi algoritma dalam JavaScript
 * ─────────────────────────────────────────────────────────────────
 */

import {
  CELL,
  MinHeap,
  nodeKey,
  reconstructPath,
  getNeighbors4,
  getNeighbors8,
  findSource,
  findDestination,
  validateGrid,
  heuristicManhattan,
  heuristicEuclidean,
  heuristicChebyshev,
} from '../utils/grid-helpers.js';

// ─────────────────────────────────────────────────────────────────
// KONSTANTA & ENUM
// ─────────────────────────────────────────────────────────────────

/**
 * Pilihan heuristik yang tersedia untuk A*.
 * Diekspor agar manual-mode.js bisa menawarkan pilihan ke user.
 */
export const HEURISTIC = Object.freeze({
  MANHATTAN:  'manhattan',   // Untuk 4-directional grid (default)
  EUCLIDEAN:  'euclidean',   // Untuk 8-directional grid
  CHEBYSHEV:  'chebyshev',   // Untuk 8-directional, biaya diagonal = 1
});

/**
 * Pilihan mode gerak grid.
 * 4-dir: hanya atas/bawah/kiri/kanan
 * 8-dir: + diagonal (lebih natural tapi lebih kompleks)
 */
export const MOVEMENT = Object.freeze({
  FOUR_DIR:  4,
  EIGHT_DIR: 8,
});

// ─────────────────────────────────────────────────────────────────
// FUNGSI UTAMA: astar()
// ─────────────────────────────────────────────────────────────────

/**
 * Menjalankan algoritma A* secara SYNCHRONOUS (langsung selesai).
 *
 * Digunakan untuk:
 *   - Mengisi tabel perbandingan (butuh hasil cepat tanpa animasi)
 *   - Unit testing
 *   - Pre-computation sebelum animasi
 *
 * Cara kerja detail:
 *   1. Inisialisasi: masukkan SOURCE ke openSet dengan f = h(source)
 *   2. Loop: ambil node dengan f terkecil dari openSet (MinHeap.pop)
 *   3. Jika node = DESTINATION → rekonstruksi jalur dan selesai
 *   4. Pindahkan node ke closedSet
 *   5. Untuk tiap tetangga node:
 *      a. Skip jika di closedSet (sudah final)
 *      b. Hitung gScore baru = gScore[current] + cost(current, neighbor)
 *      c. Jika gScore baru < gScore[neighbor]:
 *         - Update gScore[neighbor]
 *         - Update cameFrom[neighbor] = current
 *         - Push neighbor ke openSet dengan priority f = g + h
 *   6. Jika openSet kosong dan belum ketemu DESTINATION → tidak ada jalur
 *
 * @param {number[][]} grid               - Grid 2D (tidak dimodifikasi)
 * @param {object}     [options]
 * @param {string}     [options.heuristic=HEURISTIC.MANHATTAN] - Jenis heuristik
 * @param {number}     [options.movement=MOVEMENT.FOUR_DIR]    - Mode gerak
 * @param {number}     [options.weight=1]  - Bobot heuristik (w ≥ 1)
 *                                           w=1 → A* standar (optimal)
 *                                           w>1 → Weighted A* (lebih cepat, tidak selalu optimal)
 *
 * @returns {AStarResult}
 *
 * @description Type: AStarResult
 * @property {boolean}                   found          - Apakah jalur ditemukan?
 *   path: Jalur final source→dest, [] jika tidak ada
 * @property {number}                    pathLength     - Panjang jalur (jumlah node)
 * @property {number}                    nodesExplored  - Jumlah node yang dimasukkan closedSet
 * @property {number}                    nodesVisited   - Jumlah node yang pernah masuk openSet
 * @property {number}                    executionMs    - Waktu eksekusi (ms)
 * @property {number}                    totalCost      - Total biaya jalur (g dari destination)
 * @property {string}                    heuristicUsed  - Nama heuristik yang dipakai
 * @property {number}                    movementMode   - 4 atau 8
 *   exploredOrder: Urutan node masuk closedSet (untuk replay)
 *   frontierOrder: Urutan node masuk openSet (untuk replay)
 */
export function astar(grid, {
  heuristic = HEURISTIC.MANHATTAN,
  movement  = MOVEMENT.FOUR_DIR,
  weight    = 1,
} = {}) {

  const startTime = performance.now();

  // ── Validasi ────────────────────────────────────────────────
  const validation = validateGrid(grid);
  if (!validation.valid) {
    return _failResult(validation.reason, heuristic, movement, performance.now() - startTime);
  }

  // ── Inisialisasi ────────────────────────────────────────────
  const source      = findSource(grid);
  const destination = findDestination(grid);

  // Fungsi heuristik yang dipilih
  const hFn = _selectHeuristic(heuristic);

  // Fungsi untuk mendapat tetangga berdasarkan mode gerak
  const getNeighbors = movement === MOVEMENT.EIGHT_DIR
    ? (r, c) => getNeighbors8(grid, r, c)
    : (r, c) => getNeighbors4(grid, r, c);

  /**
   * openSet  — MinHeap berisi node yang AKAN diproses.
   *            Priority = f(n) = g(n) + w*h(n)
   *            Heap memastikan node dengan f terkecil selalu diambil dulu.
   */
  const openSet = new MinHeap();

  /**
   * closedSet — Set node yang SUDAH FINAL (tidak perlu diproses lagi).
   *             Menggunakan Set<string> untuk lookup O(1).
   */
  const closedSet = new Set();

  /**
   * gScore — Map dari nodeKey → biaya aktual terbaik yang diketahui
   *          dari SOURCE ke node tersebut.
   *          Default: Infinity (belum pernah dikunjungi)
   */
  const gScore = new Map();

  /**
   * cameFrom — Map dari nodeKey → node parent.
   *            Dipakai reconstructPath() untuk menelusuri jalur balik.
   */
  const cameFrom = new Map();

  // Untuk tracking urutan eksplorasi (keperluan animasi)
  const exploredOrder = [];
  const frontierOrder = [];

  // ── Seed: masukkan SOURCE ke openSet ────────────────────────
  const srcKey = nodeKey(source.row, source.col);
  const hStart = hFn(source.row, source.col, destination.row, destination.col);

  gScore.set(srcKey, 0);
  // f(source) = g(source) + h(source) = 0 + h(source)
  openSet.push({ row: source.row, col: source.col }, hStart * weight);
  frontierOrder.push({ row: source.row, col: source.col });

  // ── Main loop A* ─────────────────────────────────────────────
  while (!openSet.isEmpty()) {

    // Ambil node dengan f terkecil — O(log V)
    const current    = openSet.pop();
    const currentKey = nodeKey(current.row, current.col);

    // Jika sudah di closedSet, skip (lazy deletion — bisa ada duplikat di heap)
    if (closedSet.has(currentKey)) continue;

    // Masukkan ke closedSet (node ini sudah final)
    closedSet.add(currentKey);
    exploredOrder.push({ row: current.row, col: current.col });

    // ── Cek: apakah sudah sampai DESTINATION? ──────────────────
    if (current.row === destination.row && current.col === destination.col) {
      // Rekonstruksi jalur dari cameFrom map
      const path        = reconstructPath(cameFrom, source, destination);
      const executionMs = +(performance.now() - startTime).toFixed(3);

      return {
        found:         true,
        path,
        pathLength:    path.length,
        nodesExplored: closedSet.size,
        nodesVisited:  frontierOrder.length,
        executionMs,
        totalCost:     gScore.get(currentKey) ?? 0,
        heuristicUsed: heuristic,
        movementMode:  movement,
        exploredOrder,
        frontierOrder,
      };
    }

    // ── Ekspansi: proses semua tetangga node current ───────────
    const neighbors = getNeighbors(current.row, current.col);

    for (const neighbor of neighbors) {
      const neighborKey = nodeKey(neighbor.row, neighbor.col);

      // Skip jika tetangga sudah di closedSet
      if (closedSet.has(neighborKey)) continue;

      // Hitung g_tentative = g(current) + cost(current → neighbor)
      const gCurrent   = gScore.get(currentKey) ?? Infinity;
      const gTentative = gCurrent + neighbor.cost;

      // Bandingkan dengan g terbaik yang sudah diketahui
      const gNeighbor = gScore.get(neighborKey) ?? Infinity;

      if (gTentative < gNeighbor) {
        // Jalur ke neighbor lewat current LEBIH BAIK → update

        // Simpan parent (untuk rekonstruksi)
        cameFrom.set(neighborKey, { row: current.row, col: current.col });

        // Update gScore
        gScore.set(neighborKey, gTentative);

        // Hitung h dan f
        const h = hFn(
          neighbor.row, neighbor.col,
          destination.row, destination.col
        );
        const f = gTentative + (h * weight);

        // Push ke openSet dengan priority f
        // (lazy deletion: bisa ada entri lama di heap, akan di-skip saat di-pop)
        openSet.push({ row: neighbor.row, col: neighbor.col }, f);
        frontierOrder.push({ row: neighbor.row, col: neighbor.col });
      }
    }
  } // end while

  // openSet kosong → tidak ada jalur
  const executionMs = +(performance.now() - startTime).toFixed(3);
  return {
    found:         false,
    path:          [],
    pathLength:    0,
    nodesExplored: closedSet.size,
    nodesVisited:  frontierOrder.length,
    executionMs,
    totalCost:     Infinity,
    heuristicUsed: heuristic,
    movementMode:  movement,
    exploredOrder,
    frontierOrder,
  };
}

// ─────────────────────────────────────────────────────────────────
// GENERATOR: astarSteps()
// ─────────────────────────────────────────────────────────────────

/**
 * Generator A* — mengembalikan satu langkah per iterasi loop.
 *
 * Digunakan oleh manual-mode.js untuk animasi step-by-step:
 *   const gen = astarSteps(grid, options);
 *   // Setiap frame animasi:
 *   const { value: step, done } = gen.next();
 *   if (!done) renderStep(step);
 *
 * Setiap yield mengembalikan objek AStarStep yang berisi:
 *   - Informasi node yang baru saja diproses (current)
 *   - Daftar tetangga yang baru masuk openSet
 *   - Status keseluruhan (nodesExplored, openSetSize)
 *   - Flag: apakah langkah ini adalah langkah terakhir?
 *
 * Ketika selesai (done=true), nilai return adalah AStarResult lengkap.
 *
 * @param {number[][]} grid
 * @param {object}     [options] - Sama seperti astar()
 * @yields {AStarStep}
 * @returns {AStarResult}
 *
 * @description Type: AStarStep
 * @property {'exploring'|'found'|'no_path'} type - Tipe langkah ini
 *   current: Node yang sedang diproses
 *   newFrontier: Tetangga baru yang masuk openSet
 *   closedList: Semua node di closedSet saat ini
 * @property {number}                        nodesExplored
 * @property {number}                        openSetSize
 * @property {number}                        gCurrent   - g(current)
 * @property {number}                        hCurrent   - h(current)
 * @property {number}                        fCurrent   - f(current)
 *   path: Hanya ada jika type='found'
 */
export function* astarSteps(grid, {
  heuristic = HEURISTIC.MANHATTAN,
  movement  = MOVEMENT.FOUR_DIR,
  weight    = 1,
} = {}) {

  const startTime = performance.now();

  // ── Validasi ────────────────────────────────────────────────
  const validation = validateGrid(grid);
  if (!validation.valid) {
    yield { type: 'no_path', current: null, newFrontier: [], closedList: [], nodesExplored: 0, openSetSize: 0, gCurrent: 0, hCurrent: 0, fCurrent: 0 };
    return _failResult(validation.reason, heuristic, movement, performance.now() - startTime);
  }

  // ── Setup identik dengan astar() ────────────────────────────
  const source      = findSource(grid);
  const destination = findDestination(grid);
  const hFn         = _selectHeuristic(heuristic);
  const getNeighbors = movement === MOVEMENT.EIGHT_DIR
    ? (r, c) => getNeighbors8(grid, r, c)
    : (r, c) => getNeighbors4(grid, r, c);

  const openSet    = new MinHeap();
  const closedSet  = new Set();
  const gScore     = new Map();
  const cameFrom   = new Map();
  const exploredOrder = [];
  const frontierOrder = [];

  const srcKey  = nodeKey(source.row, source.col);
  const hStart  = hFn(source.row, source.col, destination.row, destination.col);

  gScore.set(srcKey, 0);
  openSet.push({ row: source.row, col: source.col }, hStart * weight);
  frontierOrder.push({ row: source.row, col: source.col });

  // ── Generator loop ───────────────────────────────────────────
  while (!openSet.isEmpty()) {

    const current    = openSet.pop();
    const currentKey = nodeKey(current.row, current.col);

    // Lazy deletion: skip jika sudah di closedSet
    if (closedSet.has(currentKey)) continue;

    closedSet.add(currentKey);
    exploredOrder.push({ row: current.row, col: current.col });

    const gCurrent = gScore.get(currentKey) ?? 0;
    const hCurrent = hFn(current.row, current.col, destination.row, destination.col);
    const fCurrent = gCurrent + hCurrent * weight;

    // ── Cek goal ───────────────────────────────────────────────
    if (current.row === destination.row && current.col === destination.col) {
      const path        = reconstructPath(cameFrom, source, destination);
      const executionMs = +(performance.now() - startTime).toFixed(3);

      // Yield langkah terakhir dengan jalur final
      yield {
        type:          'found',
        current,
        newFrontier:   [],
        closedList:    [...closedSet].map(k => {
          const [r, c] = k.split(',').map(Number);
          return { row: r, col: c };
        }),
        nodesExplored: closedSet.size,
        openSetSize:   openSet.size,
        gCurrent,
        hCurrent,
        fCurrent,
        path,
      };

      // Return nilai final ke pemanggil (via gen.return())
      return {
        found:         true,
        path,
        pathLength:    path.length,
        nodesExplored: closedSet.size,
        nodesVisited:  frontierOrder.length,
        executionMs,
        totalCost:     gCurrent,
        heuristicUsed: heuristic,
        movementMode:  movement,
        exploredOrder,
        frontierOrder,
      };
    }

    // ── Ekspansi tetangga ──────────────────────────────────────
    const neighbors    = getNeighbors(current.row, current.col);
    const newFrontier  = []; // tetangga yang baru masuk openSet di langkah ini

    for (const neighbor of neighbors) {
      const neighborKey = nodeKey(neighbor.row, neighbor.col);
      if (closedSet.has(neighborKey)) continue;

      const gTentative = gCurrent + neighbor.cost;
      const gNeighbor  = gScore.get(neighborKey) ?? Infinity;

      if (gTentative < gNeighbor) {
        cameFrom.set(neighborKey, { row: current.row, col: current.col });
        gScore.set(neighborKey, gTentative);

        const h = hFn(neighbor.row, neighbor.col, destination.row, destination.col);
        const f = gTentative + h * weight;

        openSet.push({ row: neighbor.row, col: neighbor.col }, f);
        frontierOrder.push({ row: neighbor.row, col: neighbor.col });
        newFrontier.push({ row: neighbor.row, col: neighbor.col });
      }
    }

    // ── Yield: informasi langkah ini ke pemanggil ─────────────
    yield {
      type:          'exploring',
      current,
      newFrontier,
      closedList:    [...closedSet].map(k => {
        const [r, c] = k.split(',').map(Number);
        return { row: r, col: c };
      }),
      nodesExplored: closedSet.size,
      openSetSize:   openSet.size,
      gCurrent,
      hCurrent,
      fCurrent,
      path:          null,
    };

  } // end while

  // ── Tidak ada jalur ────────────────────────────────────────
  const executionMs = +(performance.now() - startTime).toFixed(3);

  yield {
    type:          'no_path',
    current:       null,
    newFrontier:   [],
    closedList:    [...closedSet].map(k => {
      const [r, c] = k.split(',').map(Number);
      return { row: r, col: c };
    }),
    nodesExplored: closedSet.size,
    openSetSize:   0,
    gCurrent:      0,
    hCurrent:      0,
    fCurrent:      0,
    path:          [],
  };

  return {
    found:         false,
    path:          [],
    pathLength:    0,
    nodesExplored: closedSet.size,
    nodesVisited:  frontierOrder.length,
    executionMs,
    totalCost:     Infinity,
    heuristicUsed: heuristic,
    movementMode:  movement,
    exploredOrder,
    frontierOrder,
  };
}

// ─────────────────────────────────────────────────────────────────
// ANALISIS LANGKAH DEMI LANGKAH (untuk panel PAA)
// ─────────────────────────────────────────────────────────────────

/**
 * Menjalankan A* dan mengumpulkan SEMUA snapshot f/g/h setiap iterasi.
 *
 * Dipakai untuk membuat tabel trace A* step-by-step yang sering diminta
 * dalam laporan dan presentasi PAA:
 *
 *   Step | Current | g(n)  | h(n)  | f(n)  | Neighbors opened
 *   -----|---------|-------|-------|-------|------------------
 *     1  | (1,1)   | 0     | 22    | 22    | (1,2),(2,1)
 *     2  | (1,2)   | 1     | 21    | 22    | (1,3),(2,2)
 *     ...
 *
 * Kompleksitas: O(V log V) — sama dengan astar() karena logic identik
 *
 * @param {number[][]} grid
 * @param {object}     [options]
 * @returns {{ steps: TraceStep[], result: AStarResult }}
 *
 * @description Type: TraceStep
 * @property {number}   stepNum
 * @property {number}   row
 * @property {number}   col
 * @property {number}   g       - g(current) saat langkah ini
 * @property {number}   h       - h(current)
 * @property {number}   f       - f(current) = g + h
 * @property {number}   openCount   - Ukuran openSet setelah langkah ini
 * @property {number}   closedCount - Ukuran closedSet setelah langkah ini
 *   expanded: (array of {row,col} objects)
 */
export function astarTrace(grid, options = {}) {
  const steps  = [];
  const gen    = astarSteps(grid, options);
  let   result = null;
  let   stepNum = 0;

  // Dapatkan hFn untuk trace
  const hFn = _selectHeuristic(options.heuristic ?? HEURISTIC.MANHATTAN);
  const dest = findDestination(grid);

  while (true) {
    const { value, done } = gen.next();

    if (done) {
      result = value;
      break;
    }

    if (value.type === 'exploring' || value.type === 'found') {
      stepNum++;

      const expanded = value.newFrontier.map(n => ({
        row: n.row,
        col: n.col,
        g:   +(value.gCurrent + 1).toFixed(3), // approx — cost 1 per step
        h:   +hFn(n.row, n.col, dest.row, dest.col).toFixed(3),
        f:   +(value.gCurrent + 1 + hFn(n.row, n.col, dest.row, dest.col)).toFixed(3),
      }));

      steps.push({
        stepNum,
        row:         value.current.row,
        col:         value.current.col,
        g:           +value.gCurrent.toFixed(3),
        h:           +value.hCurrent.toFixed(3),
        f:           +value.fCurrent.toFixed(3),
        openCount:   value.openSetSize,
        closedCount: value.nodesExplored,
        expanded,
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
 * Memilih fungsi heuristik berdasarkan nama.
 *
 * @param {string} name - Nilai dari HEURISTIC enum
 * @returns {(r1:number, c1:number, r2:number, c2:number) => number}
 */
function _selectHeuristic(name) {
  switch (name) {
    case HEURISTIC.EUCLIDEAN:  return heuristicEuclidean;
    case HEURISTIC.CHEBYSHEV:  return heuristicChebyshev;
    case HEURISTIC.MANHATTAN:
    default:                   return heuristicManhattan;
  }
}

/**
 * Membuat objek hasil gagal (tidak ada jalur / validasi gagal).
 *
 * @param {string} reason
 * @param {string} heuristic
 * @param {number} movement
 * @param {number} executionMs
 * @returns {AStarResult}
 */
function _failResult(reason, heuristic, movement, executionMs) {
  return {
    found:         false,
    path:          [],
    pathLength:    0,
    nodesExplored: 0,
    nodesVisited:  0,
    executionMs:   +executionMs.toFixed(3),
    totalCost:     Infinity,
    heuristicUsed: heuristic,
    movementMode:  movement,
    exploredOrder: [],
    frontierOrder: [],
    error:         reason,
  };
}

// ─────────────────────────────────────────────────────────────────
// DEMO / VERIFIKASI (digunakan saat testing manual)
// ─────────────────────────────────────────────────────────────────

/**
 * Fungsi verifikasi cepat — menjalankan A* pada grid kecil dummy
 * dan memastikan hasilnya masuk akal.
 *
 * Dipanggil dari konsol browser atau unit test:
 *   import { verifyAstar } from './algorithms/astar.js';
 *   verifyAstar(); // logs ke console
 *
 * @returns {boolean} true jika semua verifikasi lolos
 */
export function verifyAstar() {
  // Grid 5×5 sederhana:
  //   S = SOURCE (0,0)   D = DESTINATION (4,4)
  //   1 = WALL            0 = EMPTY
  //
  //   S  0  0  0  0
  //   0  1  1  1  0
  //   0  0  0  1  0
  //   0  1  0  0  0
  //   0  1  0  0  D

  const { EMPTY: E, WALL: W, SOURCE: S, DESTINATION: D } = CELL;
  const grid = [
    [S, E, E, E, E],
    [E, W, W, W, E],
    [E, E, E, W, E],
    [E, W, E, E, E],
    [E, W, E, E, D],
  ];

  const result = astar(grid);

  const ok1 = result.found === true;
  const ok2 = result.path.length > 0;
  const ok3 = result.path[0].row === 0 && result.path[0].col === 0;
  const ok4 = result.path[result.path.length - 1].row === 4
           && result.path[result.path.length - 1].col === 4;
  const ok5 = result.nodesExplored > 0;

  const allOk = ok1 && ok2 && ok3 && ok4 && ok5;

  console.group('A* Verification');
  console.log('Found:         ', ok1 ? '✓' : '✗', result.found);
  console.log('Path length:   ', ok2 ? '✓' : '✗', result.pathLength);
  console.log('Starts at src: ', ok3 ? '✓' : '✗');
  console.log('Ends at dest:  ', ok4 ? '✓' : '✗');
  console.log('Explored nodes:', ok5 ? '✓' : '✗', result.nodesExplored);
  console.log('Exec time (ms):', result.executionMs);
  console.log('Path:          ', result.path.map(n => `(${n.row},${n.col})`).join(' → '));
  console.log('Overall:       ', allOk ? '✅ ALL PASS' : '❌ FAILED');
  console.groupEnd();

  return allOk;
}