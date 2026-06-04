// @ts-nocheck
/**
 * utils/grid-helpers.js
 * ─────────────────────────────────────────────────────────────────
 * Fungsi-fungsi pembantu untuk operasi grid 2D pada project
 * Smart Courier Pathfinding Visualizer.
 *
 * Digunakan oleh: algorithms/astar.js, dijkstra.js, bfs.js,
 *                 modes/manual-mode.js, utils/maze-generator.js
 *
 * CPMK061 — Analisis algoritma (kompleksitas operasi grid)
 * CPMK062 — Perancangan algoritma (representasi data grid)
 * ─────────────────────────────────────────────────────────────────
 */

// ─────────────────────────────────────────────────────────────────
// KONSTANTA TIPE SEL
// ─────────────────────────────────────────────────────────────────

/** Enum tipe sel — dipakai seluruh project untuk konsistensi */
export const CELL = Object.freeze({
  EMPTY:       0,  // Jalur kosong, bisa dilalui
  WALL:        1,  // Tembok / halangan
  SOURCE:      2,  // Titik asal kurir
  DESTINATION: 3,  // Titik tujuan kurir
  FRONTIER:    4,  // Open set — sedang diproses (visualisasi)
  VISITED:     5,  // Closed set — sudah dikunjungi (visualisasi)
  PATH:        6,  // Jalur final hasil algoritma
});

/** Arah gerakan — 4-directional (atas, kanan, bawah, kiri) */
export const DIRECTIONS_4 = Object.freeze([
  { dr: -1, dc:  0, label: 'UP'    },
  { dr:  0, dc:  1, label: 'RIGHT' },
  { dr:  1, dc:  0, label: 'DOWN'  },
  { dr:  0, dc: -1, label: 'LEFT'  },
]);

/**
 * Arah gerakan — 8-directional (termasuk diagonal)
 * Digunakan A* dengan heuristik Euclidean / Chebyshev
 */
export const DIRECTIONS_8 = Object.freeze([
  { dr: -1, dc:  0, label: 'UP',         cost: 1.0 },
  { dr:  1, dc:  0, label: 'DOWN',       cost: 1.0 },
  { dr:  0, dc: -1, label: 'LEFT',       cost: 1.0 },
  { dr:  0, dc:  1, label: 'RIGHT',      cost: 1.0 },
  { dr: -1, dc: -1, label: 'UP-LEFT',    cost: 1.414 }, // √2
  { dr: -1, dc:  1, label: 'UP-RIGHT',   cost: 1.414 },
  { dr:  1, dc: -1, label: 'DOWN-LEFT',  cost: 1.414 },
  { dr:  1, dc:  1, label: 'DOWN-RIGHT', cost: 1.414 },
]);

// ─────────────────────────────────────────────────────────────────
// PEMBUATAN GRID
// ─────────────────────────────────────────────────────────────────

/**
 * Membuat grid 2D kosong berukuran rows × cols.
 * Setiap sel diisi nilai defaultValue (default: CELL.EMPTY = 0).
 *
 * Representasi: array of arrays → grid[row][col]
 * Kompleksitas: O(rows × cols)
 *
 * @param {number} rows          - Jumlah baris
 * @param {number} cols          - Jumlah kolom
 * @param {number} [defaultValue=CELL.EMPTY] - Nilai awal tiap sel
 * @returns {number[][]}         - Grid 2D
 *
 * @example
 * const grid = createGrid(25, 25);
 * // grid[0][0] === 0, grid[24][24] === 0
 */
export function createGrid(rows, cols, defaultValue = CELL.EMPTY) {
  // Array.from dengan factory function — lebih aman dari new Array(n).fill([])
  // karena fill([]) mengisi referensi yang SAMA ke semua baris
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => defaultValue)
  );
}

/**
 * Membuat salinan deep copy dari sebuah grid.
 * Dipakai sebelum menjalankan algoritma agar grid asli tidak termodifikasi.
 *
 * Kompleksitas: O(rows × cols)
 *
 * @param {number[][]} grid
 * @returns {number[][]} salinan independen grid
 */
export function cloneGrid(grid) {
  return grid.map(row => [...row]);
}

/**
 * Mereset seluruh sel visualisasi (FRONTIER, VISITED, PATH)
 * kembali ke EMPTY, tanpa mengubah WALL, SOURCE, DESTINATION.
 *
 * Dipanggil sebelum menjalankan algoritma baru pada grid yang sama.
 * Kompleksitas: O(rows × cols)
 *
 * @param {number[][]} grid - Grid yang akan direset (in-place)
 */
export function clearVisualization(grid) {
  const toReset = new Set([CELL.FRONTIER, CELL.VISITED, CELL.PATH]);
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      if (toReset.has(grid[r][c])) {
        grid[r][c] = CELL.EMPTY;
      }
    }
  }
}

// ─────────────────────────────────────────────────────────────────
// VALIDASI & CEK SEL
// ─────────────────────────────────────────────────────────────────

/**
 * Mengecek apakah koordinat (row, col) berada di dalam batas grid.
 *
 * Kompleksitas: O(1)
 *
 * @param {number} row
 * @param {number} col
 * @param {number} rows - Total baris grid
 * @param {number} cols - Total kolom grid
 * @returns {boolean}
 */
export function inBounds(row, col, rows, cols) {
  return row >= 0 && row < rows && col >= 0 && col < cols;
}

/**
 * Mengecek apakah sel (row, col) bisa dilalui.
 * Sel bisa dilalui jika bukan WALL.
 *
 * Kompleksitas: O(1)
 *
 * @param {number[][]} grid
 * @param {number} row
 * @param {number} col
 * @returns {boolean}
 */
export function isWalkable(grid, row, col) {
  const cell = grid[row][col];
  return cell !== CELL.WALL;
}

/**
 * Mengecek apakah sebuah node adalah WALL.
 * Kompleksitas: O(1)
 */
export function isWall(grid, row, col) {
  return grid[row][col] === CELL.WALL;
}

/**
 * Mengecek apakah sel adalah SOURCE.
 * Kompleksitas: O(1)
 */
export function isSource(grid, row, col) {
  return grid[row][col] === CELL.SOURCE;
}

/**
 * Mengecek apakah sel adalah DESTINATION.
 * Kompleksitas: O(1)
 */
export function isDestination(grid, row, col) {
  return grid[row][col] === CELL.DESTINATION;
}

// ─────────────────────────────────────────────────────────────────
// TETANGGA (NEIGHBORS)
// ─────────────────────────────────────────────────────────────────

/**
 * Mendapatkan semua tetangga yang bisa dilalui dari node (row, col).
 * Mode 4-directional: atas, kanan, bawah, kiri.
 * Digunakan oleh: BFS, Dijkstra
 *
 * Kompleksitas: O(1) — selalu cek maksimal 4 arah
 *
 * @param {number[][]} grid
 * @param {number} row
 * @param {number} col
 * @returns {{ row: number, col: number, cost: number }[]}
 */
export function getNeighbors4(grid, row, col) {
  const rows    = grid.length;
  const cols    = grid[0].length;
  const result  = [];

  for (const { dr, dc } of DIRECTIONS_4) {
    const nr = row + dr;
    const nc = col + dc;
    if (inBounds(nr, nc, rows, cols) && isWalkable(grid, nr, nc)) {
      result.push({ row: nr, col: nc, cost: 1 });
    }
  }

  return result;
}

/**
 * Mendapatkan semua tetangga yang bisa dilalui dari node (row, col).
 * Mode 8-directional: atas, bawah, kiri, kanan + 4 diagonal.
 * Digunakan oleh: A* dengan heuristik Euclidean
 *
 * Untuk diagonal: memotong sudut tembok dilarang (corner cutting = false)
 * agar path terlihat natural dan tidak menembus diagonal tembok.
 *
 * Kompleksitas: O(1) — selalu cek maksimal 8 arah
 *
 * @param {number[][]} grid
 * @param {number} row
 * @param {number} col
 * @param {boolean} [allowCornerCut=false] - Izinkan potong sudut tembok?
 * @returns {{ row: number, col: number, cost: number }[]}
 */
export function getNeighbors8(grid, row, col, allowCornerCut = false) {
  const rows   = grid.length;
  const cols   = grid[0].length;
  const result = [];

  for (const { dr, dc, cost } of DIRECTIONS_8) {
    const nr = row + dr;
    const nc = col + dc;

    if (!inBounds(nr, nc, rows, cols)) continue;
    if (!isWalkable(grid, nr, nc)) continue;

    // Cek corner cutting untuk diagonal
    if (!allowCornerCut && dr !== 0 && dc !== 0) {
      // Diagonal hanya boleh jika KEDUA tetangga cardinal-nya bisa dilalui
      // Contoh: diagonal UP-RIGHT hanya valid jika UP dan RIGHT juga walkable
      const cardinalR = row + dr; // baris tetangga cardinal vertikal
      const cardinalC = col;      // kolom tetangga cardinal vertikal
      const cardinalR2 = row;     // baris tetangga cardinal horizontal
      const cardinalC2 = col + dc;// kolom tetangga cardinal horizontal

      const vertBlocked  = !inBounds(cardinalR, cardinalC, rows, cols)  || !isWalkable(grid, cardinalR, cardinalC);
      const horizBlocked = !inBounds(cardinalR2, cardinalC2, rows, cols) || !isWalkable(grid, cardinalR2, cardinalC2);

      if (vertBlocked || horizBlocked) continue;
    }

    result.push({ row: nr, col: nc, cost });
  }

  return result;
}

// ─────────────────────────────────────────────────────────────────
// HEURISTIK (untuk A*)
// ─────────────────────────────────────────────────────────────────

/**
 * Heuristik Manhattan Distance.
 * Cocok untuk grid 4-directional (hanya horizontal & vertikal).
 * Admissible: tidak pernah overestimate biaya sebenarnya.
 *
 * h(n) = |row_n - row_goal| + |col_n - col_goal|
 *
 * Kompleksitas: O(1)
 *
 * @param {number} r1 - Baris node saat ini
 * @param {number} c1 - Kolom node saat ini
 * @param {number} r2 - Baris destination
 * @param {number} c2 - Kolom destination
 * @returns {number}
 */
export function heuristicManhattan(r1, c1, r2, c2) {
  return Math.abs(r1 - r2) + Math.abs(c1 - c2);
}

/**
 * Heuristik Euclidean Distance.
 * Cocok untuk grid 8-directional (termasuk diagonal).
 * Admissible untuk grid dengan biaya gerak diagonal = √2.
 *
 * h(n) = √((row_n - row_goal)² + (col_n - col_goal)²)
 *
 * Kompleksitas: O(1)
 *
 * @param {number} r1
 * @param {number} c1
 * @param {number} r2
 * @param {number} c2
 * @returns {number}
 */
export function heuristicEuclidean(r1, c1, r2, c2) {
  const dr = r1 - r2;
  const dc = c1 - c2;
  return Math.sqrt(dr * dr + dc * dc);
}

/**
 * Heuristik Chebyshev Distance.
 * Cocok untuk grid 8-directional dengan biaya diagonal = 1
 * (semua gerakan dianggap berbiaya sama).
 *
 * h(n) = max(|row_n - row_goal|, |col_n - col_goal|)
 *
 * Kompleksitas: O(1)
 *
 * @param {number} r1
 * @param {number} c1
 * @param {number} r2
 * @param {number} c2
 * @returns {number}
 */
export function heuristicChebyshev(r1, c1, r2, c2) {
  return Math.max(Math.abs(r1 - r2), Math.abs(c1 - c2));
}

// ─────────────────────────────────────────────────────────────────
// ENKODING & DEKODING NODE
// ─────────────────────────────────────────────────────────────────

/**
 * Mengubah (row, col) menjadi string key untuk dipakai di Map/Set.
 * Lebih efisien daripada menyimpan objek sebagai key.
 *
 * Kompleksitas: O(1)
 *
 * @param {number} row
 * @param {number} col
 * @returns {string} contoh: "5,12"
 */
export function nodeKey(row, col) {
  return `${row},${col}`;
}

/**
 * Mengubah string key kembali menjadi { row, col }.
 * Kebalikan dari nodeKey().
 *
 * Kompleksitas: O(1)
 *
 * @param {string} key - Format "row,col"
 * @returns {{ row: number, col: number }}
 */
export function parseKey(key) {
  const [row, col] = key.split(',').map(Number);
  return { row, col };
}

// ─────────────────────────────────────────────────────────────────
// REKONSTRUKSI JALUR (PATH RECONSTRUCTION)
// ─────────────────────────────────────────────────────────────────

/**
 * Merekonstruksi jalur dari destination ke source
 * menggunakan map cameFrom (parent pointer).
 *
 * Semua algoritma (A*, Dijkstra, BFS) menyimpan parent setiap node
 * dalam Map<string_key, {row, col}> agar path bisa direkonstruksi.
 *
 * Rekonstruksi dilakukan dari DESTINATION mundur ke SOURCE,
 * lalu array dibalik agar urutan source → destination.
 *
 * Kompleksitas: O(path_length)
 *
 * @param {Map<string, {row:number, col:number}>} cameFrom
 *   Map dari nodeKey → parent node
 * @param {{ row: number, col: number }} source
 * @param {{ row: number, col: number }} destination
 * @returns {{ row: number, col: number }[]}
 *   Array node dari source ke destination, atau [] jika tidak ada jalur
 */
export function reconstructPath(cameFrom, source, destination) {
  const path   = [];
  let current  = destination;
  const srcKey = nodeKey(source.row, source.col);

  // Telusuri dari destination → source via parent pointer
  while (current !== null && current !== undefined) {
    path.push({ row: current.row, col: current.col });

    const key = nodeKey(current.row, current.col);

    // Berhenti jika sudah sampai source
    if (key === srcKey) break;

    // Ambil parent — jika tidak ada, berarti jalur putus (seharusnya tidak terjadi)
    current = cameFrom.get(key) ?? null;
  }

  // Balik array: sekarang source → destination
  path.reverse();

  // Validasi: path harus dimulai dari source
  if (path.length === 0) return [];
  if (path[0].row !== source.row || path[0].col !== source.col) return [];

  return path;
}

// ─────────────────────────────────────────────────────────────────
// PENCARIAN SOURCE & DESTINATION DI GRID
// ─────────────────────────────────────────────────────────────────

/**
 * Mencari posisi SOURCE di dalam grid.
 * Dipakai saat algoritma perlu tahu titik mulai.
 *
 * Kompleksitas: O(rows × cols) — worst case scan seluruh grid
 *
 * @param {number[][]} grid
 * @returns {{ row: number, col: number } | null}
 */
export function findSource(grid) {
  return findCellType(grid, CELL.SOURCE);
}

/**
 * Mencari posisi DESTINATION di dalam grid.
 *
 * Kompleksitas: O(rows × cols)
 *
 * @param {number[][]} grid
 * @returns {{ row: number, col: number } | null}
 */
export function findDestination(grid) {
  return findCellType(grid, CELL.DESTINATION);
}

/**
 * Helper internal: mencari sel pertama bertipe `type` di grid.
 *
 * @param {number[][]} grid
 * @param {number} type - Nilai CELL yang dicari
 * @returns {{ row: number, col: number } | null}
 */
function findCellType(grid, type) {
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      if (grid[r][c] === type) return { row: r, col: c };
    }
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────
// STATISTIK GRID
// ─────────────────────────────────────────────────────────────────

/**
 * Menghitung statistik komposisi sel grid.
 * Dipakai untuk tampilan info dan validasi sebelum algoritma jalan.
 *
 * Kompleksitas: O(rows × cols)
 *
 * @param {number[][]} grid
 * @returns {{
 *   total:       number,
 *   empty:       number,
 *   walls:       number,
 *   wallRatio:   number,
 *   hasSource:   boolean,
 *   hasDest:     boolean
 * }}
 */
export function getGridStats(grid) {
  const rows  = grid.length;
  const cols  = grid[0]?.length ?? 0;
  const total = rows * cols;

  let walls = 0, hasSource = false, hasDest = false;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const v = grid[r][c];
      if (v === CELL.WALL)        walls++;
      if (v === CELL.SOURCE)      hasSource = true;
      if (v === CELL.DESTINATION) hasDest   = true;
    }
  }

  return {
    total,
    empty:     total - walls,
    walls,
    wallRatio: walls / total,
    hasSource,
    hasDest,
  };
}

// ─────────────────────────────────────────────────────────────────
// PRIORITY QUEUE (Min-Heap)
// Dibutuhkan oleh A* dan Dijkstra untuk memilih node dengan
// f-score / distance terkecil secara efisien.
// ─────────────────────────────────────────────────────────────────

/**
 * MinHeap — Priority Queue berbasis binary heap minimum.
 *
 * Digunakan A* dan Dijkstra sebagai open set / frontier.
 * Lebih efisien dari array linear: insert O(log n), extractMin O(log n).
 *
 * Elemen heap: { priority: number, value: any }
 * Node dengan priority TERKECIL ada di puncak (index 0).
 *
 * Kompleksitas:
 *   - insert / push   : O(log n)
 *   - extractMin / pop: O(log n)
 *   - peek            : O(1)
 *   - isEmpty         : O(1)
 *
 * @example
 * const pq = new MinHeap();
 * pq.push({ row: 0, col: 0 }, 0);      // priority = 0
 * pq.push({ row: 1, col: 1 }, 5);      // priority = 5
 * pq.pop();  // → { row: 0, col: 0 }   // diambil yang terkecil
 */
export class MinHeap {
  constructor() {
    /** @type {{ priority: number, value: any }[]} */
    this._heap = [];
  }

  /** Jumlah elemen dalam heap. */
  get size() { return this._heap.length; }

  /** true jika heap kosong. */
  isEmpty() { return this._heap.length === 0; }

  /**
   * Memasukkan elemen baru ke heap.
   * @param {any}    value    - Data yang disimpan
   * @param {number} priority - Nilai prioritas (lebih kecil = lebih prioritas)
   */
  push(value, priority) {
    this._heap.push({ priority, value });
    this._bubbleUp(this._heap.length - 1);
  }

  /**
   * Mengambil dan menghapus elemen dengan priority terkecil.
   * @returns {any} value dari elemen prioritas tertinggi, atau undefined jika kosong
   */
  pop() {
    if (this.isEmpty()) return undefined;

    const top  = this._heap[0].value;
    const last = this._heap.pop();

    if (!this.isEmpty()) {
      this._heap[0] = last;
      this._sinkDown(0);
    }

    return top;
  }

  /**
   * Melihat elemen prioritas tertinggi TANPA menghapusnya.
   * @returns {{ priority: number, value: any } | undefined}
   */
  peek() {
    return this._heap[0];
  }

  // ── Internal: naik ke atas jika lebih kecil dari parent ──────
  _bubbleUp(i) {
    while (i > 0) {
      const parent = (i - 1) >> 1; // Math.floor((i-1)/2)
      if (this._heap[parent].priority <= this._heap[i].priority) break;
      this._swap(i, parent);
      i = parent;
    }
  }

  // ── Internal: turun ke bawah jika lebih besar dari child ─────
  _sinkDown(i) {
    const n = this._heap.length;
    while (true) {
      let smallest = i;
      const left   = 2 * i + 1;
      const right  = 2 * i + 2;

      if (left  < n && this._heap[left].priority  < this._heap[smallest].priority) smallest = left;
      if (right < n && this._heap[right].priority < this._heap[smallest].priority) smallest = right;

      if (smallest === i) break;
      this._swap(i, smallest);
      i = smallest;
    }
  }

  _swap(a, b) {
    [this._heap[a], this._heap[b]] = [this._heap[b], this._heap[a]];
  }
}

// ─────────────────────────────────────────────────────────────────
// VALIDASI GRID SEBELUM ALGORITMA
// ─────────────────────────────────────────────────────────────────

/**
 * Memvalidasi grid sebelum algoritma dijalankan.
 * Mengembalikan objek { valid: boolean, reason: string }.
 *
 * Pengecekan:
 * 1. Grid tidak null / kosong
 * 2. Ada SOURCE
 * 3. Ada DESTINATION
 * 4. Grid tidak terlalu padat (> 80% wall = kemungkinan tidak ada jalur)
 *
 * @param {number[][]} grid
 * @returns {{ valid: boolean, reason: string }}
 */
export function validateGrid(grid) {
  if (!grid || grid.length === 0) {
    return { valid: false, reason: 'Grid is null or empty.' };
  }

  const stats = getGridStats(grid);

  if (!stats.hasSource) {
    return { valid: false, reason: 'No SOURCE found in grid.' };
  }

  if (!stats.hasDest) {
    return { valid: false, reason: 'No DESTINATION found in grid.' };
  }

  if (stats.wallRatio > 0.8) {
    return { valid: false, reason: `Grid terlalu padat (${(stats.wallRatio * 100).toFixed(0)}% wall). Kurangi obstacle.` };
  }

  return { valid: true, reason: 'OK' };
}