// @ts-nocheck
/**
 * modes/manual-mode.js
 * ─────────────────────────────────────────────────────────────────
 * Controller utama Mode Manual/Grid.
 *
 * Menghubungkan semua komponen:
 *   - Grid 25×25 render di Canvas HTML5
 *   - Algoritma A*, Dijkstra, BFS dengan animasi step-by-step
 *   - Animasi kurir bergerak di jalur final
 *   - Maze generator (3 tipe: DFS, Prim, Random Obstacles)
 *   - Statistik real-time & tabel perbandingan
 *   - Tombol Start / Randomize / Reset
 *
 * DESAIN ARSITEKTUR:
 *   ManualMode menerima semua dependensinya lewat constructor
 *   (dependency injection) — tidak mengimport script.js untuk
 *   menghindari circular dependency.
 *
 *   script.js membuat instance ManualMode dan mengoper:
 *     canvas, ctx, dan semua callback UI (addLog, setStatus, dll)
 *
 * CPMK061 — Analisis kompleksitas algoritma
 * CPMK062 — Perancangan dan implementasi algoritma
 * CPMK063 — Evaluasi dan perbandingan A*, Dijkstra, BFS
 * CPMK064 — Implementasi dalam JavaScript
 * ─────────────────────────────────────────────────────────────────
 */

import {
  CELL,
  cloneGrid,
  clearVisualization,
} from '../utils/grid-helpers.js';

import {
  generateMaze,
  MAZE_TYPE,
  ensureConnected,
} from '../utils/maze-generator.js';

import { generateReadableSeed } from '../utils/random.js';
import { getComplexity }        from '../utils/complexity.js';

import { astar,    astarSteps    } from '../algorithms/astar.js';
import { dijkstra, dijkstraSteps } from '../algorithms/dijkstra.js';
import { bfs,      bfsSteps      } from '../algorithms/bfs.js';

// ─────────────────────────────────────────────────────────────────
// KONSTANTA
// ─────────────────────────────────────────────────────────────────

const GRID_SIZE = 25;
const CANVAS_PX = 500;
const CELL_PX   = CANVAS_PX / GRID_SIZE;  // 20px per sel

/** Palet warna sel untuk Canvas 2D */
const COLOR = Object.freeze({
  EMPTY:       '#0d1825',
  WALL:        '#1a2535',
  WALL_BORDER: '#243040',
  SOURCE:      '#ffd600',
  DESTINATION: '#ff3d71',
  FRONTIER:    '#00b8d4',
  VISITED:     '#1565c0',
  PATH:        '#00e676',
  GRID_LINE:   'rgba(0,229,255,0.06)',
  COURIER:     '#ff6d00',
});

/**
 * Delay (ms) per animasi-step berdasarkan level kecepatan.
 * Speed 1 = VERY SLOW (80ms), Speed 5 = BLAZING (2ms)
 */
const SPEED_DELAY = Object.freeze({
  1: 80,
  2: 30,
  3: 12,
  4: 5,
  5: 2,
});

// ─────────────────────────────────────────────────────────────────
// KELAS UTAMA
// ─────────────────────────────────────────────────────────────────

export class ManualMode {

  /**
   * @param {HTMLCanvasElement}          canvas
   * @param {CanvasRenderingContext2D}   ctx
   * @param {object}  cb         - Callback UI dari script.js
   * @param {Function} cb.addLog
   * @param {Function} cb.setStatus
   * @param {Function} cb.setRunning
   * @param {Function} cb.setOverlay
   * @param {Function} cb.updateStats
   * @param {Function} cb.updateComparisonTable
   * @param {Function} cb.clearStats
   * @param {Function} cb.clearComparisonTable
   * @param {Function} cb.getAlgorithm  - () => string saat ini
   * @param {Function} cb.getSpeed      - () => number saat ini
   */
  constructor(canvas, ctx, cb) {
    this._canvas = canvas;
    this._ctx    = ctx;
    this._cb     = cb;

    // ── Grid state ─────────────────────────────────────────────
    this._grid        = null;
    this._source      = null;
    this._destination = null;
    this._seed        = null;
    this._mazeType    = MAZE_TYPE.RANDOM_OBSTACLES;

    // Rotasi tipe maze saat Randomize
    this._mazeTypes = [
      MAZE_TYPE.RANDOM_OBSTACLES,
      MAZE_TYPE.RECURSIVE_BACKTRACKER,
      MAZE_TYPE.PRIMS,
    ];
    this._mazeTypeIdx = 0;

    // ── Animasi state ──────────────────────────────────────────
    this._isRunning  = false;
    this._stopFlag   = false;

    // ── Hasil per algoritma ────────────────────────────────────
    this._results    = {};
  }

  // ─────────────────────────────────────────────────────────────
  // PUBLIC API
  // ─────────────────────────────────────────────────────────────

  /** Inisialisasi: generate grid pertama dan render. */
  init() {
    this._buildGrid();
    this._cb.addLog('Grid siap. Pilih algoritma → tekan START.', 'info');
    this._cb.setStatus('SYSTEM READY');
    this._cb.setOverlay('SELECT ALGORITHM → PRESS START');
  }

  /**
   * Jalankan algoritma yang dipilih dengan animasi.
   * @param {string} algo  - 'astar' | 'dijkstra' | 'bfs'
   * @param {number} speed - 1–5
   */
  async start(algo, speed) {
    if (this._isRunning) return;

    this._stopFlag = false;
    this._isRunning = true;
    this._cb.setRunning(true);

    // Bersihkan visualisasi sebelumnya (wall & src/dst tetap)
    this._resetVisualization();

    this._cb.setStatus(`RUNNING — ${algo.toUpperCase()}`);
    this._cb.setOverlay(`${algo.toUpperCase()} SEARCHING...`);
    this._cb.addLog(
      `[${algo.toUpperCase()}] Dispatch! src=(${this._source?.row},${this._source?.col}) → dst=(${this._destination?.row},${this._destination?.col})`,
      'info'
    );

    try {
      const result = await this._animate(algo, speed ?? 3);
      await this._finalize(algo, result);
    } catch (err) {
      this._cb.addLog(`Runtime error: ${err.message}`, 'error');
    }

    this._isRunning = false;
    this._cb.setRunning(false);
  }

  /** Generate grid baru dengan tipe maze bergantian. */
  randomize() {
    if (this._isRunning) { this._stopFlag = true; return; }

    // Rotasi tipe maze
    this._mazeTypeIdx = (this._mazeTypeIdx + 1) % this._mazeTypes.length;
    this._mazeType    = this._mazeTypes[this._mazeTypeIdx];

    this._results = {};
    this._buildGrid();

    const label = {
      [MAZE_TYPE.RANDOM_OBSTACLES]:      'Random Obstacles',
      [MAZE_TYPE.RECURSIVE_BACKTRACKER]: 'DFS Maze',
      [MAZE_TYPE.PRIMS]:                 "Prim's Maze",
    };
    this._cb.addLog(`Grid baru: ${label[this._mazeType]} (seed:${this._seed})`, 'info');
    this._cb.setStatus('GRID RANDOMIZED');
    this._cb.setOverlay(`${label[this._mazeType].toUpperCase()} — READY`);
    this._cb.clearStats();
    this._cb.clearComparisonTable();
  }

  /** Reset visualisasi tanpa generate ulang grid. */
  reset() {
    if (this._isRunning) { this._stopFlag = true; return; }
    this._resetVisualization();
    this._cb.addLog('Visualisasi di-reset. Grid tetap.', '');
    this._cb.setStatus('SYSTEM READY');
    this._cb.setOverlay('SELECT ALGORITHM → PRESS START');
  }

  /** Update kecepatan animasi. */
  setSpeed(v) { /* kecepatan diambil via cb.getSpeed() saat run */ }

  // ─────────────────────────────────────────────────────────────
  // PRIVATE: GRID GENERATION
  // ─────────────────────────────────────────────────────────────

  _buildGrid() {
    this._seed = generateReadableSeed();

    const result = generateMaze({
      rows:        GRID_SIZE,
      cols:        GRID_SIZE,
      type:        this._mazeType,
      seed:        this._seed,
      density:     0.28,
      minDistance: 10,
    });

    this._grid        = result.grid;
    this._source      = result.source;
    this._destination = result.destination;

    // Safety: pastikan terhubung (untuk random obstacles)
    if (this._source && this._destination) {
      ensureConnected(this._grid, this._source, this._destination);
    }

    this._renderFull();
  }

  // ─────────────────────────────────────────────────────────────
  // PRIVATE: ANIMASI UTAMA
  // ─────────────────────────────────────────────────────────────

  /**
   * Jalankan generator algoritma step-by-step,
   * render setiap step ke canvas dengan delay.
   *
   * @param {string} algo
   * @param {number} speed
   * @returns {Promise<object>} result dari generator
   */
  async _animate(algo, speed) {
    const delay        = SPEED_DELAY[speed] ?? 12;
    const workingGrid  = cloneGrid(this._grid);
    const gen          = this._makeGen(algo, workingGrid);

    let lastResult = null;
    let stepCount  = 0;

    while (true) {
      if (this._stopFlag) break;

      const { value, done } = gen.next();

      if (done) {
        lastResult = value;
        break;
      }

      stepCount++;
      const step = value;

      if (step.type === 'exploring') {
        // Render current → VISITED
        const cv = this._grid[step.current.row][step.current.col];
        if (cv !== CELL.SOURCE && cv !== CELL.DESTINATION) {
          this._drawCell(step.current.row, step.current.col, CELL.VISITED);
        }

        // Render frontier baru → FRONTIER
        for (const n of (step.newFrontier ?? [])) {
          const nv = this._grid[n.row][n.col];
          if (nv !== CELL.SOURCE && nv !== CELL.DESTINATION) {
            this._drawCell(n.row, n.col, CELL.FRONTIER);
          }
        }

        // Source & destination selalu di atas layer animasi
        this._drawSpecial();

        // Update overlay setiap 15 step
        if (stepCount % 15 === 0) {
          this._cb.setOverlay(`${algo.toUpperCase()} — EXPLORED: ${stepCount}`);
        }

        if (delay > 0) await this._sleep(delay);

      } else if (step.type === 'found') {
        // Generator yield 'found' lalu return { found: true, ... }.
        // Panggil gen.next() sekali lagi untuk mengambil return value
        // yang sesungguhnya (berisi found:true, pathLength, executionMs, dll).
        const { value: returnVal } = gen.next();
        lastResult = returnVal;
        break;
      } else if (step.type === 'no_path') {
        lastResult = { found: false, path: [], pathLength: 0, nodesExplored: stepCount, executionMs: 0 };
        break;
      }
    }

    return lastResult;
  }

  /**
   * Setelah animasi eksplorasi selesai:
   * render jalur final → animasi kurir → update UI.
   */
  async _finalize(algo, result) {
    if (this._stopFlag) return;

    const c = getComplexity(algo);

    if (!result?.found) {
      // ── Tidak ada jalur ──────────────────────────────────────
      this._cb.setOverlay('NO PATH FOUND ✗');
      this._cb.setStatus('NO PATH');
      this._cb.addLog(`${algo.toUpperCase()}: Tidak ada jalur!`, 'error');

      this._cb.updateStats({
        algo:         algo.toUpperCase(),
        time:         result?.executionMs ?? '—',
        nodes:        result?.nodesExplored ?? '—',
        path:         'NOT FOUND',
        timeComplex:  c.time,
        spaceComplex: c.space,
      });

      this._cb.updateComparisonTable({
        algo:  algo.toUpperCase(),
        nodes: result?.nodesExplored ?? '—',
        path:  '✗',
        time:  result?.executionMs ?? '—',
      });
      return;
    }

    // ── Jalur ditemukan ──────────────────────────────────────
    const { path, pathLength, nodesExplored, executionMs } = result;

    // 1. Render jalur final (hijau)
    this._drawPath(path);
    this._drawSpecial();

    // 2. Update statistik
    this._cb.updateStats({
      algo:         algo.toUpperCase(),
      time:         executionMs,
      nodes:        nodesExplored,
      path:         pathLength,
      timeComplex:  c.time,
      spaceComplex: c.space,
    });

    // 3. Tabel perbandingan
    this._results[algo] = result;
    this._cb.updateComparisonTable({
      algo:  algo.toUpperCase(),
      nodes: nodesExplored,
      path:  pathLength,
      time:  executionMs,
    });

    this._cb.setStatus('PATH FOUND ✓');
    this._cb.setOverlay(`PATH FOUND — ${pathLength} STEPS`);
    this._cb.addLog(
      `${algo.toUpperCase()}: ✓ ${pathLength} langkah, ${nodesExplored} node dieksplorasi, ${executionMs}ms`,
      'success'
    );

    // 4. Animasi kurir
    await this._sleep(250);
    await this._animateCourier(path, this._cb.getSpeed?.() ?? 3);
  }

  // ─────────────────────────────────────────────────────────────
  // PRIVATE: ANIMASI KURIR
  // ─────────────────────────────────────────────────────────────

  /**
   * Gerakkan kurir (titik oranye) mengikuti jalur final step-by-step.
   * @param {{ row:number, col:number }[]} path
   * @param {number} speed
   */
  async _animateCourier(path, speed) {
    if (!path?.length) return;

    const delay = Math.max((SPEED_DELAY[speed] ?? 12) * 4, 18);
    this._cb.setOverlay('COURIER DISPATCHED...');
    this._cb.addLog('Kurir bergerak...', 'info');

    for (let i = 0; i < path.length; i++) {
      if (this._stopFlag) break;

      const prev = path[i - 1] ?? null;
      const curr = path[i];

      // Hapus gambar kurir dari posisi sebelumnya
      if (prev) {
        // Jika bukan source, gambar kembali sebagai PATH
        if (!(prev.row === this._source?.row && prev.col === this._source?.col)) {
          this._drawCell(prev.row, prev.col, CELL.PATH);
        } else {
          this._drawCell(prev.row, prev.col, CELL.SOURCE);
        }
      }

      // Gambar kurir di posisi baru
      this._drawCourierDot(curr.row, curr.col);

      // Jaga destination terlihat
      this._drawSpecial();

      this._cb.setOverlay(`COURIER: ${i + 1}/${path.length}`);
      await this._sleep(delay);
    }

    if (!this._stopFlag) {
      // Gambar kembali destination normal setelah kurir tiba
      this._drawCell(
        this._destination.row, this._destination.col, CELL.DESTINATION
      );
      this._cb.setOverlay('COURIER ARRIVED ✓');
      this._cb.addLog('Kurir tiba di tujuan!', 'success');
    }
  }

  // ─────────────────────────────────────────────────────────────
  // PRIVATE: CANVAS RENDERING
  // ─────────────────────────────────────────────────────────────

  /** Render seluruh grid dari awal (full repaint). */
  _renderFull() {
    this._ctx.clearRect(0, 0, CANVAS_PX, CANVAS_PX);
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        this._drawCell(r, c, this._grid[r][c]);
      }
    }
  }

  /**
   * Gambar satu sel pada koordinat (row, col) dengan tipe cellType.
   * cellType bisa berbeda dari this._grid[row][col] (untuk animasi).
   *
   * @param {number} row
   * @param {number} col
   * @param {number} cellType - Nilai CELL enum
   */
  _drawCell(row, col, cellType) {
    const ctx = this._ctx;
    const x   = col * CELL_PX;
    const y   = row * CELL_PX;
    const s   = CELL_PX;

    // Reset shadow setiap cell
    ctx.shadowBlur = 0;

    switch (cellType) {

      case CELL.EMPTY:
        ctx.fillStyle = COLOR.EMPTY;
        ctx.fillRect(x, y, s, s);
        ctx.strokeStyle = COLOR.GRID_LINE;
        ctx.lineWidth   = 0.5;
        ctx.strokeRect(x, y, s, s);
        break;

      case CELL.WALL:
        ctx.fillStyle = COLOR.WALL;
        ctx.fillRect(x, y, s, s);
        ctx.strokeStyle = COLOR.WALL_BORDER;
        ctx.lineWidth   = 0.5;
        ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
        break;

      case CELL.SOURCE:
        // Gold dengan glow + label "S"
        ctx.shadowColor = COLOR.SOURCE;
        ctx.shadowBlur  = 10;
        ctx.fillStyle   = COLOR.SOURCE;
        ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
        ctx.shadowBlur  = 0;
        ctx.fillStyle    = '#080c10';
        ctx.font         = `bold ${Math.floor(s * 0.5)}px Orbitron, monospace`;
        ctx.textAlign    = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('S', x + s / 2, y + s / 2);
        break;

      case CELL.DESTINATION:
        // Hot pink dengan glow + label "D"
        ctx.shadowColor = COLOR.DESTINATION;
        ctx.shadowBlur  = 10;
        ctx.fillStyle   = COLOR.DESTINATION;
        ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
        ctx.shadowBlur  = 0;
        ctx.fillStyle    = '#ffffff';
        ctx.font         = `bold ${Math.floor(s * 0.5)}px Orbitron, monospace`;
        ctx.textAlign    = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('D', x + s / 2, y + s / 2);
        break;

      case CELL.FRONTIER:
        // Cyan muda — open set
        ctx.globalAlpha = 0.75;
        ctx.fillStyle   = COLOR.FRONTIER;
        ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(0,184,212,0.35)';
        ctx.lineWidth   = 0.5;
        ctx.strokeRect(x, y, s, s);
        break;

      case CELL.VISITED:
        // Biru tua — closed set
        ctx.globalAlpha = 0.85;
        ctx.fillStyle   = COLOR.VISITED;
        ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
        ctx.globalAlpha = 1;
        break;

      case CELL.PATH:
        // Hijau — jalur final
        ctx.fillStyle   = COLOR.PATH;
        ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
        ctx.strokeStyle = 'rgba(0,230,118,0.4)';
        ctx.lineWidth   = 0.5;
        ctx.strokeRect(x, y, s, s);
        break;

      default:
        ctx.fillStyle = COLOR.EMPTY;
        ctx.fillRect(x, y, s, s);
    }

    ctx.shadowBlur = 0;
  }

  /**
   * Gambar kurir (lingkaran oranye) di atas sel.
   * @param {number} row
   * @param {number} col
   */
  _drawCourierDot(row, col) {
    const ctx    = this._ctx;
    const cx     = col * CELL_PX + CELL_PX / 2;
    const cy     = row * CELL_PX + CELL_PX / 2;
    const radius = CELL_PX * 0.36;

    // Glow
    ctx.shadowColor = COLOR.COURIER;
    ctx.shadowBlur  = 12;

    // Lingkaran utama
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = COLOR.COURIER;
    ctx.fill();

    // Titik putih di tengah
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.32, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    ctx.shadowBlur = 0;
  }

  /**
   * Render jalur final (array path) dengan warna PATH.
   * Skip source dan destination agar tidak tertimpa.
   * @param {{ row:number, col:number }[]} path
   */
  _drawPath(path) {
    if (!path?.length) return;
    for (const n of path) {
      const v = this._grid[n.row][n.col];
      if (v !== CELL.SOURCE && v !== CELL.DESTINATION) {
        this._drawCell(n.row, n.col, CELL.PATH);
      }
    }
  }

  /**
   * Re-render source dan destination selalu di atas semua layer.
   * Dipanggil setiap akhir step animasi.
   */
  _drawSpecial() {
    if (this._source)      this._drawCell(this._source.row,      this._source.col,      CELL.SOURCE);
    if (this._destination) this._drawCell(this._destination.row, this._destination.col, CELL.DESTINATION);
  }

  /**
   * Bersihkan sel visualisasi (FRONTIER/VISITED/PATH) dari grid
   * lalu re-render canvas penuh.
   */
  _resetVisualization() {
    if (!this._grid) return;
    clearVisualization(this._grid);
    this._renderFull();
  }

  // ─────────────────────────────────────────────────────────────
  // PRIVATE: HELPERS
  // ─────────────────────────────────────────────────────────────

  /** Buat generator step untuk algoritma yang dipilih. */
  _makeGen(algo, grid) {
    switch (algo) {
      case 'dijkstra': return dijkstraSteps(grid);
      case 'bfs':      return bfsSteps(grid);
      case 'astar':
      default:         return astarSteps(grid);
    }
  }

  /** Promise sleep untuk animasi. */
  _sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
  }
}