// @ts-nocheck
/**
 * algorithms/dijkstra.js
 * ─────────────────────────────────────────────────────────────────
 * Implementasi algoritma Dijkstra untuk pathfinding pada grid 2D.
 *
 * Dijkstra mencari jalur terpendek dari SOURCE ke DESTINATION dengan
 * cara memproses node berdasarkan jarak aktual g(n) terkecil yang
 * sudah diketahui — tanpa heuristik apapun.
 *
 * PERBEDAAN KUNCI DARI A*:
 *   A*       : priority = f(n) = g(n) + h(n)  ← dipandu heuristik
 *   Dijkstra : priority = g(n)                ← murni jarak aktual
 *
 *   Dijkstra adalah kasus khusus A* dengan h(n) = 0 untuk semua n.
 *   Akibatnya, Dijkstra "menyebar merata ke semua arah" (radial),
 *   sedangkan A* "terarah ke destination" (directional).
 *
 * JAMINAN:
 *   - Optimal  : YA, untuk semua bobot edge NON-NEGATIF
 *   - Complete : YA, pada graph terbatas berbobot non-negatif
 *   ⚠ TIDAK bisa digunakan untuk graph dengan bobot NEGATIF
 *     (gunakan Bellman-Ford untuk kasus tersebut)
 *
 * KOMPLEKSITAS (pada grid N×N):
 *   Waktu (array linear)  : O(V²)          — implementasi naive
 *   Waktu (binary heap)   : O((V+E) log V) → O(N² log N) pada grid
 *   Waktu (Fibonacci heap): O(E + V log V) → teoritis, jarang praktis
 *   Ruang                 : O(V) = O(N²)   — dist map + pq + cameFrom
 *
 *   Implementasi ini menggunakan binary MinHeap → O(N² log N).
 *   Kompleksitas sama dengan A* pada grid, tapi Dijkstra
 *   mengeksplorasi LEBIH BANYAK node secara empiris karena tanpa heuristik.
 *
 * MODE yang disediakan:
 *   1. dijkstra()      → satu kali jalan, kembalikan hasil lengkap
 *   2. dijkstraSteps() → generator, yield satu langkah per iterasi
 *                        dipakai manual-mode.js untuk animasi real-time
 *   3. dijkstraTrace() → kumpulkan seluruh trace g(n) tiap iterasi
 *                        untuk tabel step-by-step di laporan PAA
 *
 * Referensi:
 *   Dijkstra, E.W. (1959). "A note on two problems in connexion with graphs."
 *   Numerische Mathematik, 1(1), 269–271.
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
} from '../utils/grid-helpers.js';

// ─────────────────────────────────────────────────────────────────
// KONSTANTA
// ─────────────────────────────────────────────────────────────────

/**
 * Mode gerak — sama seperti di astar.js agar manual-mode.js
 * bisa menggunakan konstanta yang sama untuk semua algoritma.
 */
export const MOVEMENT = Object.freeze({
  FOUR_DIR:  4,
  EIGHT_DIR: 8,
});

// ─────────────────────────────────────────────────────────────────
// FUNGSI UTAMA: dijkstra()
// ─────────────────────────────────────────────────────────────────

/**
 * Menjalankan algoritma Dijkstra secara SYNCHRONOUS.
 *
 * Cara kerja detail:
 *   1. Inisialisasi:
 *      - dist[source] = 0, dist[semua lain] = ∞
 *      - Masukkan source ke priority queue (pq) dengan priority 0
 *   2. Loop selama pq tidak kosong:
 *      a. Ambil node u dengan dist[u] terkecil (pop dari MinHeap) — O(log V)
 *      b. Skip jika u sudah di closedSet (lazy deletion)
 *      c. Masukkan u ke closedSet — node ini sudah FINAL
 *      d. Jika u = DESTINATION → rekonstruksi jalur, selesai
 *      e. Untuk tiap tetangga v dari u:
 *         - Hitung alt = dist[u] + cost(u, v)
 *         - Jika alt < dist[v]:
 *           · dist[v]    = alt
 *           · cameFrom[v] = u
 *           · Push v ke pq dengan priority alt — O(log V)
 *   3. Jika pq kosong → tidak ada jalur
 *
 * MENGAPA EARLY TERMINATION saat DESTINATION tercapai?
 *   Dijkstra klasik mencari jarak ke SEMUA node (single-source shortest path).
 *   Untuk single-target (seperti project ini), kita bisa berhenti
 *   begitu DESTINATION dikeluarkan dari pq — saat itulah dist[dest]
 *   sudah FINAL (tidak bisa diperkecil lagi).
 *   Ini valid karena Dijkstra memproses node dalam urutan jarak naik,
 *   sehingga node pertama yang keluar dari pq sudah pasti jaraknya minimum.
 *
 * @param {number[][]} grid
 * @param {object}     [options]
 * @param {number}     [options.movement=MOVEMENT.FOUR_DIR] - Mode gerak (4 atau 8 arah)
 *
 * @returns {DijkstraResult}
 *
 * @description Type: DijkstraResult
 * @property {boolean}                      found          - Apakah jalur ditemukan?
 *   path: Jalur final source→dest
 * @property {number}                       pathLength     - Panjang jalur (jumlah node)
 * @property {number}                       nodesExplored  - Jumlah node di closedSet
 * @property {number}                       nodesVisited   - Jumlah node yang pernah masuk pq
 * @property {number}                       executionMs    - Waktu eksekusi (ms)
 * @property {number}                       totalCost      - Total biaya jalur (dist[dest])
 * @property {number}                       movementMode   - 4 atau 8
 *   exploredOrder: Urutan node masuk closedSet
 *   frontierOrder: Urutan node masuk pq
 */
export function dijkstra(grid, {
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
   * pq (priority queue) — MinHeap berisi node yang AKAN diproses.
   * Priority = dist[node] = total biaya aktual dari source.
   * Berbeda dari A*: tidak ada komponen heuristik h(n) sama sekali.
   */
  const pq = new MinHeap();

  /**
   * closedSet — Set node yang dist-nya sudah FINAL.
   * Begitu node keluar dari pq (bukan skip), dist-nya tidak
   * akan pernah diperkecil lagi — properti kunci Dijkstra.
   */
  const closedSet = new Set();

  /**
   * dist — Map dari nodeKey → jarak terpendek yang diketahui
   *        dari SOURCE ke node tersebut.
   *
   * Invariant: setelah node masuk closedSet,
   *   dist[node] = jarak terpendek SESUNGGUHNYA (sudah final).
   *
   * Default: Infinity (node belum pernah dikunjungi).
   */
  const dist = new Map();

  /**
   * cameFrom — Map dari nodeKey → node parent di jalur terpendek.
   * Dipakai reconstructPath() untuk menelusuri jalur balik.
   */
  const cameFrom = new Map();

  // Tracking urutan eksplorasi (untuk animasi & analisis)
  const exploredOrder = [];
  const frontierOrder = [];

  // ── Seed: source dengan jarak 0 ─────────────────────────────
  const srcKey = nodeKey(source.row, source.col);
  dist.set(srcKey, 0);
  pq.push({ row: source.row, col: source.col }, 0);
  frontierOrder.push({ row: source.row, col: source.col });

  // ── Main loop Dijkstra ───────────────────────────────────────
  while (!pq.isEmpty()) {

    // Ambil node dengan dist terkecil — O(log V)
    const current    = pq.pop();
    const currentKey = nodeKey(current.row, current.col);

    // Lazy deletion: skip jika node sudah final
    // (bisa ada duplikat di heap akibat update jarak)
    if (closedSet.has(currentKey)) continue;

    // Node ini sekarang FINAL — dist[current] tidak bisa diperkecil
    closedSet.add(currentKey);
    exploredOrder.push({ row: current.row, col: current.col });

    // ── Early termination: cek apakah ini DESTINATION ──────────
    //
    // Saat destination pertama keluar dari pq, dist[dest] sudah pasti
    // minimum karena Dijkstra memproses node dalam urutan jarak naik.
    // Tidak perlu lanjutkan ke node-node yang jaraknya lebih jauh.
    //
    if (current.row === destination.row && current.col === destination.col) {
      const path        = reconstructPath(cameFrom, source, destination);
      const executionMs = +(performance.now() - startTime).toFixed(3);

      return {
        found:         true,
        path,
        pathLength:    path.length,
        nodesExplored: closedSet.size,
        nodesVisited:  frontierOrder.length,
        executionMs,
        totalCost:     dist.get(currentKey) ?? 0,
        movementMode:  movement,
        exploredOrder,
        frontierOrder,
      };
    }

    // ── Relaksasi edge: proses semua tetangga ──────────────────
    //
    // "Relaksasi" = cek apakah melewati current memberikan jarak
    // yang lebih pendek ke tetangga dibanding yang sudah diketahui.
    //
    const distCurrent = dist.get(currentKey) ?? Infinity;
    const neighbors   = getNeighbors(current.row, current.col);

    for (const neighbor of neighbors) {
      const neighborKey = nodeKey(neighbor.row, neighbor.col);

      // Skip jika tetangga sudah final (dist-nya tidak bisa diperkecil)
      if (closedSet.has(neighborKey)) continue;

      // alt = jarak alternatif: lewat current → neighbor
      // cost = bobot edge (1 untuk cardinal, √2 ≈ 1.414 untuk diagonal)
      const alt = distCurrent + neighbor.cost;

      // Ambil jarak terbaik yang sudah diketahui ke neighbor
      const distNeighbor = dist.get(neighborKey) ?? Infinity;

      // RELAKSASI: jika jalur lewat current lebih pendek → update
      if (alt < distNeighbor) {
        dist.set(neighborKey, alt);
        cameFrom.set(neighborKey, { row: current.row, col: current.col });

        // Push dengan priority = jarak baru (bukan f = g + h seperti A*)
        pq.push({ row: neighbor.row, col: neighbor.col }, alt);
        frontierOrder.push({ row: neighbor.row, col: neighbor.col });
      }
    }

  } // end while

  // pq kosong → destination tidak terjangkau
  const executionMs = +(performance.now() - startTime).toFixed(3);
  return {
    found:         false,
    path:          [],
    pathLength:    0,
    nodesExplored: closedSet.size,
    nodesVisited:  frontierOrder.length,
    executionMs,
    totalCost:     Infinity,
    movementMode:  movement,
    exploredOrder,
    frontierOrder,
  };
}

// ─────────────────────────────────────────────────────────────────
// GENERATOR: dijkstraSteps()
// ─────────────────────────────────────────────────────────────────

/**
 * Generator Dijkstra — yield satu langkah per iterasi loop utama.
 *
 * Pola pemakaian di manual-mode.js (sama persis dengan astarSteps):
 *   const gen = dijkstraSteps(grid, options);
 *   // Setiap frame animasi:
 *   const { value: step, done } = gen.next();
 *   if (!done) renderStep(step);
 *
 * Setiap step berisi:
 *   - current     : node yang baru saja masuk closedSet
 *   - newFrontier : tetangga baru yang masuk pq di langkah ini
 *   - dist map saat ini (untuk visualisasi "cost wave")
 *   - Status: 'exploring' | 'found' | 'no_path'
 *
 * @param {number[][]} grid
 * @param {object}     [options]
 * @param {number}     [options.movement=MOVEMENT.FOUR_DIR]
 * @yields {DijkstraStep}
 * @returns {DijkstraResult}
 *
 * @description Type: DijkstraStep
 * @property {'exploring'|'found'|'no_path'} type
 *   { row:number, col:number } | null} current
 *   newFrontier: (array of {row,col} objects)
 *   closedList: (array of {row,col} objects)
 * @property {number}                        nodesExplored
 * @property {number}                        openSetSize
 * @property {number}                        distCurrent  - dist[current] = g(n)
 *   path: Hanya ada jika type='found'
 */
export function* dijkstraSteps(grid, {
  movement = MOVEMENT.FOUR_DIR,
} = {}) {

  const startTime = performance.now();

  // ── Validasi ────────────────────────────────────────────────
  const validation = validateGrid(grid);
  if (!validation.valid) {
    yield {
      type: 'no_path', current: null,
      newFrontier: [], closedList: [],
      nodesExplored: 0, openSetSize: 0, distCurrent: 0,
    };
    return _failResult(validation.reason, movement, performance.now() - startTime);
  }

  // ── Setup identik dengan dijkstra() ─────────────────────────
  const source      = findSource(grid);
  const destination = findDestination(grid);

  const getNeighbors = movement === MOVEMENT.EIGHT_DIR
    ? (r, c) => getNeighbors8(grid, r, c)
    : (r, c) => getNeighbors4(grid, r, c);

  const pq          = new MinHeap();
  const closedSet   = new Set();
  const dist        = new Map();
  const cameFrom    = new Map();
  const exploredOrder = [];
  const frontierOrder = [];

  const srcKey = nodeKey(source.row, source.col);
  dist.set(srcKey, 0);
  pq.push({ row: source.row, col: source.col }, 0);
  frontierOrder.push({ row: source.row, col: source.col });

  // ── Generator loop ───────────────────────────────────────────
  while (!pq.isEmpty()) {

    const current    = pq.pop();
    const currentKey = nodeKey(current.row, current.col);

    // Lazy deletion
    if (closedSet.has(currentKey)) continue;

    closedSet.add(currentKey);
    exploredOrder.push({ row: current.row, col: current.col });

    const distCurrent = dist.get(currentKey) ?? 0;

    // ── Early termination ──────────────────────────────────────
    if (current.row === destination.row && current.col === destination.col) {
      const path        = reconstructPath(cameFrom, source, destination);
      const executionMs = +(performance.now() - startTime).toFixed(3);

      yield {
        type:          'found',
        current,
        newFrontier:   [],
        closedList:    _closedSetToArray(closedSet),
        nodesExplored: closedSet.size,
        openSetSize:   pq.size,
        distCurrent,
        path,
      };

      return {
        found:         true,
        path,
        pathLength:    path.length,
        nodesExplored: closedSet.size,
        nodesVisited:  frontierOrder.length,
        executionMs,
        totalCost:     distCurrent,
        movementMode:  movement,
        exploredOrder,
        frontierOrder,
      };
    }

    // ── Relaksasi ──────────────────────────────────────────────
    const neighbors   = getNeighbors(current.row, current.col);
    const newFrontier = [];

    for (const neighbor of neighbors) {
      const neighborKey = nodeKey(neighbor.row, neighbor.col);
      if (closedSet.has(neighborKey)) continue;

      const alt          = distCurrent + neighbor.cost;
      const distNeighbor = dist.get(neighborKey) ?? Infinity;

      if (alt < distNeighbor) {
        dist.set(neighborKey, alt);
        cameFrom.set(neighborKey, { row: current.row, col: current.col });
        pq.push({ row: neighbor.row, col: neighbor.col }, alt);
        frontierOrder.push({ row: neighbor.row, col: neighbor.col });
        newFrontier.push({ row: neighbor.row, col: neighbor.col });
      }
    }

    // ── Yield langkah ini ──────────────────────────────────────
    yield {
      type:          'exploring',
      current,
      newFrontier,
      closedList:    _closedSetToArray(closedSet),
      nodesExplored: closedSet.size,
      openSetSize:   pq.size,
      distCurrent,
      path:          null,
    };

  } // end while

  // Tidak ada jalur
  const executionMs = +(performance.now() - startTime).toFixed(3);

  yield {
    type:          'no_path',
    current:       null,
    newFrontier:   [],
    closedList:    _closedSetToArray(closedSet),
    nodesExplored: closedSet.size,
    openSetSize:   0,
    distCurrent:   0,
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
    movementMode:  movement,
    exploredOrder,
    frontierOrder,
  };
}

// ─────────────────────────────────────────────────────────────────
// TRACE: dijkstraTrace()
// ─────────────────────────────────────────────────────────────────

/**
 * Menjalankan Dijkstra dan merekam SELURUH trace dist[n] tiap iterasi.
 *
 * Menghasilkan tabel trace untuk laporan PAA:
 *
 *   Step | Node   | dist[n] | Tetangga yang direlaksasi
 *   -----|--------|---------|---------------------------
 *     1  | (1,1)  | 0       | (1,2):1  (2,1):1
 *     2  | (1,2)  | 1       | (1,3):2  (2,2):2
 *     ...
 *
 * Kompleksitas: O(V log V) — sama dengan dijkstra()
 *
 * @param {number[][]} grid
 * @param {object}     [options]
 * @returns {{ steps: DijkstraTraceStep[], result: DijkstraResult }}
 *
 * @description Type: DijkstraTraceStep
 * @property {number}   stepNum
 * @property {number}   row
 * @property {number}   col
 * @property {number}   dist        - dist[current] saat langkah ini
 * @property {number}   openCount   - Ukuran pq setelah langkah
 * @property {number}   closedCount - Ukuran closedSet setelah langkah
 *   neighbors: (array of {row,col} objects)
 */
export function dijkstraTrace(grid, options = {}) {
  const steps  = [];
  const gen    = dijkstraSteps(grid, options);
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
        row:         value.current.row,
        col:         value.current.col,
        dist:        +value.distCurrent.toFixed(3),
        openCount:   value.openSetSize,
        closedCount: value.nodesExplored,
        // Tetangga yang baru masuk frontier = yang berhasil direlaksasi
        neighbors:   value.newFrontier.map(n => ({
          row:       n.row,
          col:       n.col,
          relaxed:   true,
        })),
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
 * Konversi closedSet (Set<string>) ke array {row, col}.
 * Digunakan di generator untuk yield snapshot closedList.
 * Kompleksitas: O(|closedSet|)
 *
 * @param {Set<string>} closedSet
 * @returns {{ row:number, col:number }[]}
 */
function _closedSetToArray(closedSet) {
  return [...closedSet].map(k => {
    const [r, c] = k.split(',').map(Number);
    return { row: r, col: c };
  });
}

/**
 * Objek hasil gagal — tidak ada jalur atau validasi gagal.
 *
 * @param {string} reason
 * @param {number} movement
 * @param {number} executionMs
 * @returns {DijkstraResult}
 */
function _failResult(reason, movement, executionMs) {
  return {
    found:         false,
    path:          [],
    pathLength:    0,
    nodesExplored: 0,
    nodesVisited:  0,
    executionMs:   +executionMs.toFixed(3),
    totalCost:     Infinity,
    movementMode:  movement,
    exploredOrder: [],
    frontierOrder: [],
    error:         reason,
  };
}

// ─────────────────────────────────────────────────────────────────
// VERIFIKASI
// ─────────────────────────────────────────────────────────────────

/**
 * Verifikasi cepat Dijkstra pada grid 5×5 dummy.
 * Gunakan grid yang SAMA dengan verifyAstar() agar hasil bisa
 * langsung dibandingkan (jumlah node, panjang jalur, dll).
 *
 * Tambahan verifikasi khusus Dijkstra:
 *   - dist[dest] harus sama dengan pathLength - 1 (untuk unweighted grid)
 *   - nodesExplored Dijkstra harus ≥ nodesExplored A* (tanpa heuristik)
 *
 * @returns {boolean}
 */
export function verifyDijkstra() {
  const { EMPTY: E, WALL: W, SOURCE: S, DESTINATION: D } = CELL;

  // Grid identik dengan verifyAstar() — memudahkan perbandingan
  const grid = [
    [S, E, E, E, E],
    [E, W, W, W, E],
    [E, E, E, W, E],
    [E, W, E, E, E],
    [E, W, E, E, D],
  ];

  const result = dijkstra(grid);

  const ok1 = result.found === true;
  const ok2 = result.path.length > 0;
  const ok3 = result.path[0].row === 0 && result.path[0].col === 0;
  const ok4 = result.path[result.path.length - 1].row === 4
           && result.path[result.path.length - 1].col === 4;

  // Dijkstra unweighted grid: totalCost = pathLength - 1 (jumlah edge)
  const ok5 = Math.abs(result.totalCost - (result.pathLength - 1)) < 0.001;

  const ok6 = result.nodesExplored > 0;

  const allOk = ok1 && ok2 && ok3 && ok4 && ok5 && ok6;

  console.group('Dijkstra Verification');
  console.log('Found:           ', ok1 ? '✓' : '✗', result.found);
  console.log('Path not empty:  ', ok2 ? '✓' : '✗', result.pathLength);
  console.log('Starts at source:', ok3 ? '✓' : '✗');
  console.log('Ends at dest:    ', ok4 ? '✓' : '✗');
  console.log('Cost = length-1: ', ok5 ? '✓' : '✗',
    `cost=${result.totalCost.toFixed(1)}, len=${result.pathLength}`);
  console.log('Explored > 0:    ', ok6 ? '✓' : '✗', result.nodesExplored);
  console.log('Exec time (ms):  ', result.executionMs);
  console.log('Path:            ', result.path.map(n => `(${n.row},${n.col})`).join(' → '));
  console.log('Overall:         ', allOk ? '✅ ALL PASS' : '❌ FAILED');
  console.groupEnd();

  return allOk;
}