// @ts-nocheck
/**
 * utils/maze-generator.js
 * ─────────────────────────────────────────────────────────────────
 * Generator labirin dan obstacle untuk grid 25×25 Smart Courier.
 *
 * Menyediakan TIGA mode generate yang bisa dipilih user:
 *
 *   1. RECURSIVE BACKTRACKER (Randomized DFS)
 *      → Labirin "sempurna": setiap sel terhubung, tidak ada loop,
 *        tidak ada ruangan terbuka. Jalur paling berliku-liku.
 *        Terbaik untuk menguji A* vs BFS (perbedaan paling kentara).
 *
 *   2. PRIM'S ALGORITHM (Randomized Prim)
 *      → Labirin "spanning tree" dengan banyak cabang pendek.
 *        Terlihat lebih "organik" dan bercabang merata.
 *        Terbaik untuk menguji Dijkstra (banyak pilihan jalur).
 *
 *   3. RANDOM OBSTACLES (Scatter)
 *      → Bukan labirin sejati; hanya sebar wall acak dengan density.
 *        Lebih terbuka, mirip peta kota dengan halangan acak.
 *        Terbaik sebagai mode default / santai.
 *
 * JAMINAN PENTING:
 *   Mode 1 dan 2 selalu menghasilkan labirin yang CONNECTED —
 *   dijamin ada minimal satu jalur dari SOURCE ke DESTINATION.
 *   Mode 3 tidak menjamin konektivitas, tapi density 0.28
 *   secara statistik menghasilkan jalur yang ada ~95% waktu.
 *
 * Teknis penting:
 *   - Grid 25×25 (ganjil) cocok untuk algoritma labirin berbasis
 *     "sel di indeks ganjil = ruang, sel di indeks genap = dinding"
 *   - Semua generator menerima objek RNG dari random.js
 *     agar hasil REPRODUCIBLE dari seed yang sama
 *
 * Digunakan oleh: modes/manual-mode.js
 *
 * CPMK061 — Analisis: kompleksitas tiap algoritma generate
 * CPMK062 — Perancangan: representasi data & strategi generate
 * ─────────────────────────────────────────────────────────────────
 */

import { CELL, createGrid, inBounds } from './grid-helpers.js';
import { RNG, placeSourceAndDestination } from './random.js';

// ─────────────────────────────────────────────────────────────────
// KONSTANTA
// ─────────────────────────────────────────────────────────────────

/**
 * Empat arah cardinal untuk algoritma labirin.
 * Maze algorithm bergerak 2 sel sekaligus (melompati dinding),
 * sehingga step = 2, bukan 1.
 */
const MAZE_DIRS = Object.freeze([
  { dr: -2, dc:  0 }, // Atas
  { dr:  2, dc:  0 }, // Bawah
  { dr:  0, dc: -2 }, // Kiri
  { dr:  0, dc:  2 }, // Kanan
]);

/**
 * Enum nama algoritma generator — untuk switch dan logging.
 * Dieksport agar manual-mode.js bisa menggunakannya.
 */
export const MAZE_TYPE = Object.freeze({
  RECURSIVE_BACKTRACKER: 'recursive_backtracker',
  PRIMS:                 'prims',
  RANDOM_OBSTACLES:      'random_obstacles',
});

// ─────────────────────────────────────────────────────────────────
// ENTRY POINT UTAMA
// ─────────────────────────────────────────────────────────────────

/**
 * Fungsi utama: generate grid lengkap siap pakai.
 *
 * Mengurus seluruh pipeline:
 *   1. Buat grid kosong (semua WALL)
 *   2. Jalankan algoritma labirin yang dipilih
 *   3. Tempatkan SOURCE dan DESTINATION
 *   4. Kembalikan grid + metadata
 *
 * Kompleksitas total: O(rows × cols) untuk semua mode
 *
 * @param {object}  options
 * @param {number}  [options.rows=25]           - Jumlah baris grid
 * @param {number}  [options.cols=25]           - Jumlah kolom grid
 * @param {string}  [options.type]              - Nilai dari MAZE_TYPE
 * @param {number}  [options.seed]              - Seed PRNG (opsional)
 * @param {number}  [options.density=0.28]      - Hanya untuk RANDOM_OBSTACLES
 * @param {number}  [options.minDistance=10]    - Jarak minimum src–dst
 *
 * @returns {{
 *   grid:        number[][],
 *   source:      {row:number, col:number},
 *   destination: {row:number, col:number},
 *   seed:        number,
 *   type:        string,
 *   wallRatio:   number,
 * }}
 */
export function generateMaze({
  rows        = 25,
  cols        = 25,
  type        = MAZE_TYPE.RECURSIVE_BACKTRACKER,
  seed,
  density     = 0.28,
  minDistance = 10,
} = {}) {

  // Buat RNG — jika seed tidak diberikan, pakai timestamp
  const rng      = new RNG(seed);
  const usedSeed = rng.seed;

  let grid;

  // ── Pilih algoritma ──────────────────────────────────────────
  switch (type) {

    case MAZE_TYPE.RECURSIVE_BACKTRACKER:
      grid = _recursiveBacktracker(rows, cols, rng);
      break;

    case MAZE_TYPE.PRIMS:
      grid = _primsAlgorithm(rows, cols, rng);
      break;

    case MAZE_TYPE.RANDOM_OBSTACLES:
      grid = _randomObstacles(rows, cols, rng, density);
      break;

    default:
      // Fallback ke recursive backtracker jika type tidak dikenal
      grid = _recursiveBacktracker(rows, cols, rng);
  }

  // ── Tempatkan SOURCE dan DESTINATION ────────────────────────
  const { source, destination } = placeSourceAndDestination(
    grid, rng, minDistance
  );

  // ── Hitung wall ratio ────────────────────────────────────────
  let wallCount = 0;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      if (grid[r][c] === CELL.WALL) wallCount++;

  const wallRatio = wallCount / (rows * cols);

  return { grid, source, destination, seed: usedSeed, type, wallRatio };
}

// ─────────────────────────────────────────────────────────────────
// ALGORITMA 1 — RECURSIVE BACKTRACKER (Randomized DFS)
// ─────────────────────────────────────────────────────────────────

/**
 * Randomized Depth-First Search Maze Generator.
 *
 * Menghasilkan "perfect maze": setiap pasang sel terhubung dengan
 * TEPAT SATU jalur (tidak ada loop, tidak ada ruang terisolir).
 * Karakteristik: lorong panjang berliku, sedikit dead-end pendek.
 *
 * Cara kerja:
 *   - Grid awal: semua WALL
 *   - Mulai dari sel (1,1) — sel pertama "ruang" (indeks ganjil)
 *   - DFS iteratif menggunakan stack eksplisit
 *   - Di setiap langkah: pilih tetangga belum-dikunjungi secara acak,
 *     "gali" dinding antara sel saat ini dan tetangga,
 *     pindah ke tetangga tersebut
 *   - Jika tidak ada tetangga → backtrack (pop stack)
 *   - Ulangi sampai stack kosong
 *
 * Kenapa indeks ganjil?
 *   Untuk grid N×N di mana N ganjil (25), sel "ruang" ada di
 *   posisi (r,c) dengan r dan c keduanya ganjil.
 *   Sel di antara dua ruang (r ganjil, c genap atau sebaliknya)
 *   adalah DINDING yang bisa "digali" oleh algoritma.
 *
 * Kompleksitas:
 *   Waktu : O(rows × cols)  — setiap sel dikunjungi tepat sekali
 *   Ruang : O(rows × cols)  — stack worst case = semua sel
 *
 * @param {number} rows
 * @param {number} cols
 * @param {RNG}    rng
 * @returns {number[][]} Grid dengan labirin DFS
 */
function _recursiveBacktracker(rows, cols, rng) {
  // Mulai dengan semua WALL
  const grid = createGrid(rows, cols, CELL.WALL);

  // Stack iteratif DFS — menyimpan posisi sel yang sedang dikunjungi
  const stack   = [];
  // Set sel yang sudah dikunjungi — key: "row,col"
  const visited = new Set();

  // Sel awal: (1,1) — sel ruang pertama (indeks ganjil)
  const startR = 1;
  const startC = 1;

  grid[startR][startC] = CELL.EMPTY;
  visited.add(`${startR},${startC}`);
  stack.push({ row: startR, col: startC });

  // ── DFS iteratif ──────────────────────────────────────────────
  while (stack.length > 0) {
    const current = stack[stack.length - 1]; // peek top

    // Cari semua tetangga 2-langkah yang belum dikunjungi
    const unvisitedNeighbors = [];
    for (const { dr, dc } of MAZE_DIRS) {
      const nr = current.row + dr;
      const nc = current.col + dc;
      const key = `${nr},${nc}`;

      if (
        inBounds(nr, nc, rows, cols) &&
        !visited.has(key)
      ) {
        unvisitedNeighbors.push({ row: nr, col: nc, dr, dc });
      }
    }

    if (unvisitedNeighbors.length > 0) {
      // Pilih satu tetangga secara acak
      const chosen = rng.pick(unvisitedNeighbors);

      // "Gali" dinding antara sel saat ini dan tetangga:
      // Sel dinding = posisi di ANTARA current dan chosen
      const wallR = current.row + chosen.dr / 2;
      const wallC = current.col + chosen.dc / 2;

      // Buka kedua sel: ruang baru + dinding di antaranya
      grid[wallR][wallC]       = CELL.EMPTY;
      grid[chosen.row][chosen.col] = CELL.EMPTY;

      // Tandai tetangga sebagai dikunjungi, push ke stack
      visited.add(`${chosen.row},${chosen.col}`);
      stack.push({ row: chosen.row, col: chosen.col });

    } else {
      // Tidak ada tetangga → backtrack
      stack.pop();
    }
  }

  return grid;
}

// ─────────────────────────────────────────────────────────────────
// ALGORITMA 2 — PRIM'S ALGORITHM (Randomized Prim)
// ─────────────────────────────────────────────────────────────────

/**
 * Randomized Prim's Maze Generator.
 *
 * Menghasilkan "perfect maze" juga, tapi dengan karakteristik berbeda:
 * banyak percabangan pendek, distribusi lebih merata ke seluruh grid,
 * lorong cenderung lebih pendek dibanding DFS.
 *
 * Cara kerja:
 *   - Grid awal: semua WALL
 *   - Mulai dari sel (1,1), tandai sebagai ruang ("in-maze")
 *   - Tambahkan semua tetangga (2-langkah) ke daftar "frontier"
 *   - Loop:
 *       a. Pilih satu sel frontier secara ACAK (bukan antrian — ini bedanya dengan Prim biasa)
 *       b. Dari sel frontier ini, cari tetangga yang sudah "in-maze"
 *       c. Gali dinding antara frontier dan salah satu tetangga in-maze
 *       d. Tambahkan tetangga-tetangga BARU dari frontier ke daftar frontier
 *       e. Ulangi sampai frontier kosong
 *
 * Perbedaan dengan DFS:
 *   DFS   → backtrack ke jalur sebelumnya (labirin panjang, berliku)
 *   Prim  → selalu pilih dari pool besar frontier (cabang pendek, menyebar)
 *
 * Kompleksitas:
 *   Waktu : O(rows × cols × log(rows × cols)) — akibat Set lookup
 *   Ruang : O(rows × cols) — frontier list worst case semua sel
 *
 * @param {number} rows
 * @param {number} cols
 * @param {RNG}    rng
 * @returns {number[][]}
 */
function _primsAlgorithm(rows, cols, rng) {
  const grid  = createGrid(rows, cols, CELL.WALL);
  const inMaze = new Set(); // key: "row,col" sel yang sudah masuk labirin

  // Helper: key string
  const key = (r, c) => `${r},${c}`;

  // Helper: tambah tetangga frontier dari (r, c) ke frontierList
  function addFrontier(r, c, frontierList, frontierSet) {
    for (const { dr, dc } of MAZE_DIRS) {
      const nr  = r + dr;
      const nc  = c + dc;
      const k   = key(nr, nc);
      if (inBounds(nr, nc, rows, cols) && !inMaze.has(k) && !frontierSet.has(k)) {
        frontierList.push({ row: nr, col: nc });
        frontierSet.add(k);
      }
    }
  }

  // Sel awal (1, 1)
  const startR = 1, startC = 1;
  grid[startR][startC] = CELL.EMPTY;
  inMaze.add(key(startR, startC));

  const frontierList = []; // Array frontier (untuk pick acak O(1))
  const frontierSet  = new Set(); // Set untuk cek duplikat O(1)
  addFrontier(startR, startC, frontierList, frontierSet);

  // ── Loop utama ────────────────────────────────────────────────
  while (frontierList.length > 0) {

    // Ambil satu frontier secara ACAK — ini yang membuat Prim's berbeda
    // Swap dengan elemen terakhir lalu pop → O(1), tidak perlu shift
    const idx      = rng.next(frontierList.length);
    const cell     = frontierList[idx];
    frontierList[idx] = frontierList[frontierList.length - 1];
    frontierList.pop();

    const ck = key(cell.row, cell.col);

    // Jika sudah in-maze (bisa terjadi akibat duplikat), skip
    if (inMaze.has(ck)) continue;

    // Cari semua tetangga yang sudah in-maze
    const mazedNeighbors = [];
    for (const { dr, dc } of MAZE_DIRS) {
      const nr = cell.row + dr;
      const nc = cell.col + dc;
      if (inBounds(nr, nc, rows, cols) && inMaze.has(key(nr, nc))) {
        mazedNeighbors.push({ row: nr, col: nc, dr, dc });
      }
    }

    if (mazedNeighbors.length === 0) continue; // Tidak terhubung, skip

    // Pilih satu tetangga in-maze secara acak
    const neighbor = rng.pick(mazedNeighbors);

    // Gali dinding antara cell (frontier) dan neighbor (in-maze).
    // neighbor.dr/dc = arah dari sel in-maze ke frontier (step +2).
    // Dinding berada di tengah: neighbor + dr/2, neighbor + dc/2.
    const wallR = neighbor.row + neighbor.dr / 2;
    const wallC = neighbor.col + neighbor.dc / 2;

    grid[wallR][wallC]        = CELL.EMPTY; // buka dinding
    grid[cell.row][cell.col]  = CELL.EMPTY; // buka sel frontier

    // Masukkan sel ini ke labirin
    inMaze.add(ck);

    // Tambahkan tetangga-tetangga baru ke frontier
    addFrontier(cell.row, cell.col, frontierList, frontierSet);
  }

  return grid;
}

// ─────────────────────────────────────────────────────────────────
// ALGORITMA 3 — RANDOM OBSTACLES (Scatter)
// ─────────────────────────────────────────────────────────────────

/**
 * Mode paling sederhana: grid terbuka dengan wall ditaburkan acak.
 *
 * Bukan labirin sejati — tidak ada jaminan konektivitas secara
 * struktural. Tapi dengan density ≤ 0.35, secara statistik
 * hampir selalu ada jalur. Kalau tidak ada, user bisa Randomize lagi.
 *
 * Pola tebar: campuran cluster kecil + scatter individual
 * untuk tampilan lebih natural (tidak terlalu "pixel noise").
 *
 * Kompleksitas: O(rows × cols)
 *
 * @param {number} rows
 * @param {number} cols
 * @param {RNG}    rng
 * @param {number} density - Proporsi sel yang jadi wall (0.0 – 0.5)
 * @returns {number[][]}
 */
function _randomObstacles(rows, cols, rng, density) {
  // Mulai dengan semua EMPTY (kebalikan dari maze — lebih terbuka)
  const grid = createGrid(rows, cols, CELL.EMPTY);

  // ── Batas tepi (border wall opsional — dinonaktifkan untuk kebebasan) ──
  // Tidak menambah border wall agar src/dst bisa di pojok

  // ── Cluster wall: blok 2×2 atau 3×2 acak ─────────────────────
  // Memberikan obstacle yang lebih "terasa" daripada titik tersebar
  const clusterCount = Math.floor(rows * cols * density * 0.4);
  for (let i = 0; i < clusterCount; i++) {
    const r  = rng.int(1, rows - 2);
    const c  = rng.int(1, cols - 2);
    const h  = rng.int(1, 3); // tinggi cluster 1–3
    const w  = rng.int(1, 3); // lebar  cluster 1–3

    for (let dr = 0; dr < h; dr++) {
      for (let dc = 0; dc < w; dc++) {
        const nr = r + dr;
        const nc = c + dc;
        if (inBounds(nr, nc, rows, cols)) {
          grid[nr][nc] = CELL.WALL;
        }
      }
    }
  }

  // ── Scatter individual: titik wall acak ──────────────────────
  // Mengisi sisa density agar total mendekati target
  const scatterTarget = Math.floor(rows * cols * density * 0.6);
  let   scatterPlaced = 0;

  for (let r = 0; r < rows && scatterPlaced < scatterTarget; r++) {
    for (let c = 0; c < cols && scatterPlaced < scatterTarget; c++) {
      if (grid[r][c] === CELL.EMPTY && rng.bool(density)) {
        grid[r][c] = CELL.WALL;
        scatterPlaced++;
      }
    }
  }

  return grid;
}

// ─────────────────────────────────────────────────────────────────
// POST-PROCESSING
// ─────────────────────────────────────────────────────────────────

/**
 * Menjamin konektivitas antara SOURCE dan DESTINATION dengan
 * menggali jalur lurus jika BFS menemukan keduanya terputus.
 *
 * Dipakai sebagai safety net untuk mode RANDOM_OBSTACLES.
 * Mode maze (DFS/Prim) sudah terjamin connected secara struktural.
 *
 * Strategi:
 *   1. BFS dari SOURCE
 *   2. Jika DESTINATION tidak tercapai → gali "escape corridor"
 *      menggunakan jalur lurus Manhattan (row dulu, lalu col)
 *   3. Gali 1 sel lebar saja agar tidak merusak terlalu banyak wall
 *
 * Kompleksitas: O(rows × cols) untuk BFS
 *
 * @param {number[][]}          grid
 * @param {{row:number,col:number}} source
 * @param {{row:number,col:number}} destination
 * @returns {boolean} true jika sudah terhubung (atau setelah digali)
 */
export function ensureConnected(grid, source, destination) {
  // ── Cek konektivitas dengan BFS ───────────────────────────────
  if (_isConnected(grid, source, destination)) return true;

  // ── Gali escape corridor: row dulu, lalu col ──────────────────
  const { row: sr, col: sc } = source;
  const { row: dr, col: dc } = destination;

  // Fase 1: Bergerak secara vertikal dari source ke row destination
  const rowStep = sr < dr ? 1 : -1;
  for (let r = sr; r !== dr; r += rowStep) {
    if (grid[r][sc] === CELL.WALL) grid[r][sc] = CELL.EMPTY;
  }

  // Fase 2: Bergerak secara horizontal dari (dr, sc) ke destination
  const colStep = sc < dc ? 1 : -1;
  for (let c = sc; c !== dc + colStep; c += colStep) {
    if (grid[dr][c] === CELL.WALL) grid[dr][c] = CELL.EMPTY;
  }

  // Pastikan destination sel sendiri terbuka
  grid[dr][dc] = CELL.DESTINATION;

  return true;
}

/**
 * BFS sederhana untuk cek konektivitas antara dua titik.
 * Hanya mengembalikan boolean, tidak menyimpan path.
 *
 * Kompleksitas: O(rows × cols)
 *
 * @param {number[][]}          grid
 * @param {{row:number,col:number}} start
 * @param {{row:number,col:number}} end
 * @returns {boolean}
 */
function _isConnected(grid, start, end) {
  const rows    = grid.length;
  const cols    = grid[0].length;
  const visited = new Set();
  const queue   = [{ row: start.row, col: start.col }];
  const DIRS4   = [[-1,0],[1,0],[0,-1],[0,1]];

  visited.add(`${start.row},${start.col}`);

  while (queue.length > 0) {
    const { row, col } = queue.shift();

    // Cek apakah sampai di destination
    if (row === end.row && col === end.col) return true;

    for (const [dr, dc] of DIRS4) {
      const nr  = row + dr;
      const nc  = col + dc;
      const key = `${nr},${nc}`;

      if (
        inBounds(nr, nc, rows, cols) &&
        !visited.has(key) &&
        grid[nr][nc] !== CELL.WALL
      ) {
        visited.add(key);
        queue.push({ row: nr, col: nc });
      }
    }
  }

  return false; // Destination tidak tercapai
}

// ─────────────────────────────────────────────────────────────────
// PRESET GENERATOR — shortcut untuk manual-mode.js
// ─────────────────────────────────────────────────────────────────

/**
 * Kumpulan preset siap pakai untuk tombol Randomize di UI.
 * Setiap preset memanggil generateMaze() dengan parameter tertentu.
 * manual-mode.js cukup panggil salah satu dari ini.
 *
 * @example
 * import { PRESETS } from './maze-generator.js';
 * const result = PRESETS.classic(1234); // seed opsional
 */
export const PRESETS = {

  /**
   * CLASSIC DFS — Labirin berliku, sempit, dramatis.
   * Menunjukkan perbedaan paling jelas antara A* dan BFS.
   * @param {number} [seed]
   */
  classic: (seed) => generateMaze({
    type:        MAZE_TYPE.RECURSIVE_BACKTRACKER,
    seed,
    minDistance: 12,
  }),

  /**
   * ORGANIC — Labirin Prim, banyak cabang pendek, terlihat alami.
   * Bagus untuk demo Dijkstra.
   * @param {number} [seed]
   */
  organic: (seed) => generateMaze({
    type:        MAZE_TYPE.PRIMS,
    seed,
    minDistance: 10,
  }),

  /**
   * OPEN MAP — Obstacle acak, grid terbuka.
   * Paling mudah, cocok untuk demo pertama.
   * @param {number} [seed]
   * @param {number} [density=0.25]
   */
  open: (seed, density = 0.25) => generateMaze({
    type:     MAZE_TYPE.RANDOM_OBSTACLES,
    seed,
    density,
    minDistance: 8,
  }),

  /**
   * DENSE — Obstacle sangat padat, menguji ketangguhan algoritma.
   * Gunakan untuk menunjukkan kasus terburuk (worst case).
   * @param {number} [seed]
   */
  dense: (seed) => generateMaze({
    type:     MAZE_TYPE.RANDOM_OBSTACLES,
    seed,
    density:  0.38,
    minDistance: 6,
  }),
};

// ─────────────────────────────────────────────────────────────────
// METADATA ALGORITMA — untuk ditampilkan di UI
// ─────────────────────────────────────────────────────────────────

/**
 * Deskripsi metadata tiap tipe maze untuk panel UI.
 * Dipakai manual-mode.js untuk menampilkan info kepada user.
 *
 * @type {Record<string, {label:string, description:string, timeComplex:string, spaceComplex:string}>}
 */
export const MAZE_INFO = {
  [MAZE_TYPE.RECURSIVE_BACKTRACKER]: {
    label:       'Recursive Backtracker (DFS)',
    description: 'Labirin sempurna dengan jalur tunggal. Lorong panjang & berliku.',
    timeComplex: 'O(V)',       // V = jumlah sel
    spaceComplex:'O(V)',       // stack DFS worst case
    wallRatioApprox: '~50%',
    guaranteed:  true,
  },
  [MAZE_TYPE.PRIMS]: {
    label:       "Prim's Algorithm",
    description: 'Labirin sempurna dengan banyak cabang pendek. Terlihat organik.',
    timeComplex: 'O(V log V)',
    spaceComplex:'O(V)',
    wallRatioApprox: '~50%',
    guaranteed:  true,
  },
  [MAZE_TYPE.RANDOM_OBSTACLES]: {
    label:       'Random Obstacles',
    description: 'Obstacle acak, grid terbuka. Jalur tidak dijamin tapi hampir selalu ada.',
    timeComplex: 'O(V)',
    spaceComplex:'O(1)',
    wallRatioApprox: '~25–38%',
    guaranteed:  false,
  },
};