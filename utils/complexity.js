// @ts-nocheck
/**
 * utils/complexity.js
 * ─────────────────────────────────────────────────────────────────
 * Analisis kompleksitas algoritma pathfinding untuk project
 * Smart Courier — Perancangan dan Analisis Algoritma (PAA).
 *
 * File ini menyediakan:
 *   1. DATA KOMPLEKSITAS TEORITIS  — Big-O time & space tiap algoritma
 *   2. ANALISIS KONTEKSTUAL GRID   — kompleksitas dalam konteks grid V=N²
 *   3. KALKULASI EMPIRIS           — hitung Big-O aktual dari hasil run
 *   4. KOMPARASI & RANKING         — bandingkan hasil beberapa algoritma
 *   5. PENJELASAN UNTUK UI         — teks ringkasan untuk ditampilkan
 *
 * Notasi yang digunakan:
 *   V = jumlah vertex (node) yang bisa dilalui = sel EMPTY + SOURCE + DEST
 *   E = jumlah edge (sambungan antar node)
 *   Untuk grid 2D N×N dengan 4-arah: E ≤ 4V (setiap sel max 4 tetangga)
 *   Untuk grid 25×25: V ≤ 625, E ≤ 2500
 *   b = branching factor (rata-rata tetangga per node) ≈ 2–4 untuk grid
 *   d = kedalaman solusi (panjang jalur optimal)
 *
 * Sumber referensi:
 *   - Cormen et al., "Introduction to Algorithms" 4th ed. (CLRS)
 *   - Russell & Norvig, "Artificial Intelligence: A Modern Approach" 4th ed.
 *   - Hart, Nilsson & Raphael (1968) — Paper asli A*
 *
 * CPMK061 — Analisis algoritma
 * CPMK063 — Evaluasi dan perbandingan algoritma
 * ─────────────────────────────────────────────────────────────────
 */

// ─────────────────────────────────────────────────────────────────
// SECTION 1 — DATA KOMPLEKSITAS TEORITIS
// ─────────────────────────────────────────────────────────────────

/**
 * Database kompleksitas teoritis tiap algoritma pathfinding.
 *
 * Setiap entri berisi:
 *   time        — kompleksitas waktu kasus terburuk (worst case)
 *   space       — kompleksitas ruang (memori) kasus terburuk
 *   timeAvg     — kompleksitas waktu rata-rata (average case)
 *   timeGrid    — kompleksitas waktu dalam konteks grid N×N
 *   spaceGrid   — kompleksitas ruang dalam konteks grid N×N
 *   optimal     — apakah jalur yang dihasilkan pasti optimal (terpendek)?
 *   complete    — apakah pasti menemukan solusi jika ada?
 *   heuristic   — apakah menggunakan heuristik?
 *   weighted    — apakah mempertimbangkan bobot edge?
 *
 * @type {Record<string, AlgorithmComplexity>}
 *
 * @typedef {object} AlgorithmComplexity
 * @property {string}   time        - Notasi Big-O waktu (worst case)
 * @property {string}   space       - Notasi Big-O ruang (worst case)
 * @property {string}   timeAvg     - Notasi Big-O waktu (average case)
 * @property {string}   timeGrid    - Big-O waktu pada grid N×N
 * @property {string}   spaceGrid   - Big-O ruang pada grid N×N
 * @property {string}   timeLabel   - Label singkat untuk UI
 * @property {string}   spaceLabel  - Label singkat ruang untuk UI
 * @property {boolean}  optimal     - Apakah solusi dijamin optimal?
 * @property {boolean}  complete    - Apakah dijamin menemukan solusi?
 * @property {boolean}  heuristic   - Menggunakan heuristik?
 * @property {boolean}  weighted    - Mempertimbangkan bobot edge?
 * @property {string}   dataStruct  - Struktur data utama
 * @property {string}   strategy    - Strategi pencarian
 */
export const COMPLEXITY_DATA = Object.freeze({

  // ──────────────────────────────────────────────────────────────
  // A* (A-STAR)
  // ──────────────────────────────────────────────────────────────
  /**
   * A* menggunakan fungsi evaluasi f(n) = g(n) + h(n):
   *   g(n) = biaya aktual dari start ke n
   *   h(n) = estimasi heuristik dari n ke goal
   *
   * WAKTU:
   *   Worst case O(b^d) ketika heuristik h(n) = 0 (degenerasi ke Dijkstra)
   *   Dengan heuristik admissible & consistent: O(V log V) pada graph umum,
   *   O(E + V log V) jika pakai binary heap (priority queue).
   *   Pada grid 2D: O(V log V) = O(N² log N²) = O(N² · 2 log N) = O(N² log N)
   *
   * RUANG:
   *   O(V) — menyimpan semua node di open set & closed set dalam kasus terburuk.
   *   Ini kelemahan A*: memori bisa penuh pada graph sangat besar.
   *   (Solusi: IDA* menggunakan O(d) tapi lebih lambat)
   *
   * OPTIMALITAS:
   *   Dijamin optimal JIKA heuristik ADMISSIBLE: h(n) ≤ h*(n)
   *   di mana h*(n) = biaya sebenarnya dari n ke goal.
   *   Manhattan distance admissible untuk grid 4-arah karena tidak pernah
   *   melebihi jarak nyata (tidak ada jalan diagonal).
   *
   * KELENGKAPAN:
   *   Dijamin complete pada graph berbobot positif dan terbatas.
   */
  astar: {
    time:       'O(b^d)',
    timeAvg:    'O(E + V log V)',
    timeGrid:   'O(N² log N)',
    space:      'O(V)',
    spaceGrid:  'O(N²)',
    timeLabel:  'O(N² log N)',
    spaceLabel: 'O(N²)',
    optimal:    true,
    complete:   true,
    heuristic:  true,
    weighted:   true,
    dataStruct: 'Min-Heap (Priority Queue)',
    strategy:   'Best-First Search dengan heuristik f(n) = g(n) + h(n)',
  },

  // ──────────────────────────────────────────────────────────────
  // DIJKSTRA
  // ──────────────────────────────────────────────────────────────
  /**
   * Dijkstra memperluas node berdasarkan g(n) saja (tanpa heuristik).
   * Bisa dianggap sebagai A* dengan h(n) = 0 untuk semua n.
   *
   * WAKTU:
   *   Implementasi naive (array linear): O(V²)
   *   Implementasi binary heap: O((V + E) log V) = O(E log V)
   *   Pada grid 2D (E = 4V): O(4V log V) = O(V log V) = O(N² log N)
   *   Fibonacci heap: O(E + V log V) — teoritis, jarang dipakai praktis
   *
   *   Catatan: Dijkstra dan A* punya kompleksitas sama O(N² log N) pada grid,
   *   tapi A* lebih cepat secara PRAKTIS karena heuristik mengurangi
   *   jumlah node yang sebenarnya dieksplorasi (lebih terarah ke goal).
   *
   * RUANG:
   *   O(V) — priority queue + distance table + parent map
   *
   * OPTIMALITAS:
   *   Dijamin optimal untuk semua bobot non-negatif.
   *   Tidak bisa dipakai untuk bobot negatif (gunakan Bellman-Ford).
   *
   * KELENGKAPAN:
   *   Dijamin complete pada graph terbatas berbobot non-negatif.
   */
  dijkstra: {
    time:       'O(V²)',
    timeAvg:    'O((V + E) log V)',
    timeGrid:   'O(N² log N)',
    space:      'O(V)',
    spaceGrid:  'O(N²)',
    timeLabel:  'O(N² log N)',
    spaceLabel: 'O(N²)',
    optimal:    true,
    complete:   true,
    heuristic:  false,
    weighted:   true,
    dataStruct: 'Min-Heap (Priority Queue)',
    strategy:   'Greedy ekspansi berdasarkan g(n) — jarak aktual minimum',
  },

  // ──────────────────────────────────────────────────────────────
  // BFS (BREADTH-FIRST SEARCH)
  // ──────────────────────────────────────────────────────────────
  /**
   * BFS memperluas node layer per layer (level-order traversal).
   * Tidak mempertimbangkan bobot — semua edge dianggap berbobot 1.
   *
   * WAKTU:
   *   O(V + E) — setiap vertex dan edge dikunjungi tepat sekali.
   *   Pada grid 2D (E = 4V): O(V + 4V) = O(5V) = O(V) = O(N²)
   *
   *   Perhatikan: BFS LEBIH CEPAT dari Dijkstra dan A* dalam notasi Big-O
   *   untuk grid unweighted, karena tidak ada operasi heap (log V).
   *   Ini penting untuk diskusi PAA: kompleksitas terbaik belum tentu
   *   algoritma terbaik untuk semua kasus.
   *
   * RUANG:
   *   O(V) — antrian (queue) bisa berisi semua vertex di layer terlebar.
   *   Untuk grid 2D: layer terlebar = diagonal terpanjang ≈ N√2 ≈ O(N).
   *   Total dengan visited set: O(V) = O(N²).
   *
   * OPTIMALITAS:
   *   Optimal HANYA untuk unweighted graph (semua edge berbobot sama).
   *   Tidak optimal untuk weighted graph (gunakan Dijkstra/A*).
   *
   * KELENGKAPAN:
   *   Dijamin complete pada graph terbatas.
   */
  bfs: {
    time:       'O(V + E)',
    timeAvg:    'O(V + E)',
    timeGrid:   'O(N²)',
    space:      'O(V)',
    spaceGrid:  'O(N²)',
    timeLabel:  'O(N²)',
    spaceLabel: 'O(N²)',
    optimal:    true,    // optimal HANYA untuk unweighted
    complete:   true,
    heuristic:  false,
    weighted:   false,
    dataStruct: 'Queue (FIFO)',
    strategy:   'Level-order traversal — eksplorasi merata ke semua arah',
  },
});

// ─────────────────────────────────────────────────────────────────
// SECTION 2 — PROFIL ALGORITMA LENGKAP (untuk UI)
// ─────────────────────────────────────────────────────────────────

/**
 * Profil lengkap setiap algoritma untuk ditampilkan di panel UI.
 * Berisi kelebihan, kekurangan, kapan sebaiknya digunakan,
 * dan poin-poin untuk diskusi akademik.
 *
 * @type {Record<string, AlgorithmProfile>}
 *
 * @typedef {object} AlgorithmProfile
 * @property {string}   fullName    - Nama lengkap algoritma
 * @property {string}   inventor    - Penemu / tahun publikasi
 * @property {string}   summary     - Ringkasan satu kalimat
 * @property {string[]} pros        - Kelebihan
 * @property {string[]} cons        - Kekurangan
 * @property {string[]} bestFor     - Kasus penggunaan terbaik
 * @property {string[]} discussion  - Poin diskusi PAA
 */
export const ALGORITHM_PROFILES = Object.freeze({

  astar: {
    fullName: 'A* (A-Star) Search Algorithm',
    inventor: 'Hart, Nilsson & Raphael — Stanford, 1968',
    summary:  'Algoritma pencarian jalur terpendek yang menggabungkan '
            + 'biaya aktual g(n) dan estimasi heuristik h(n) untuk '
            + 'memandu eksplorasi ke arah tujuan secara efisien.',
    pros: [
      'Optimal: menjamin jalur terpendek jika heuristik admissible',
      'Complete: selalu menemukan solusi jika ada',
      'Efisien: heuristik mengurangi node yang dieksplorasi secara signifikan',
      'Fleksibel: pilihan heuristik bisa disesuaikan (Manhattan, Euclidean)',
      'Generalisasi Dijkstra: Dijkstra adalah A* dengan h(n) = 0',
    ],
    cons: [
      'Memori O(V): semua node disimpan di open/closed set',
      'Kualitas bergantung pada heuristik — heuristik buruk = lambat',
      'Lebih kompleks diimplementasikan dibanding BFS/Dijkstra',
      'Heuristik inadmissible dapat menghasilkan jalur suboptimal',
    ],
    bestFor: [
      'Grid atau graph dengan informasi posisi tersedia (ada heuristik baik)',
      'Kasus di mana perlu jalur optimal dengan efisiensi tinggi',
      'Game pathfinding (karakter NPC mencari jalur)',
      'Peta navigasi GPS',
    ],
    discussion: [
      'Mengapa Manhattan lebih baik dari Euclidean untuk grid 4-arah?',
      'Buktikan bahwa A* dengan heuristik admissible selalu optimal',
      'Apa yang terjadi jika h(n) > h*(n)? (inadmissible)',
      'Bandingkan jumlah node yang dieksplorasi A* vs Dijkstra pada grid ini',
    ],
  },

  dijkstra: {
    fullName: "Dijkstra's Shortest Path Algorithm",
    inventor: 'Edsger W. Dijkstra — 1956, dipublikasi 1959',
    summary:  'Algoritma greedy yang menemukan jalur terpendek dari '
            + 'satu sumber ke semua vertex dalam graph berbobot '
            + 'non-negatif, menggunakan priority queue untuk selalu '
            + 'memproses vertex dengan jarak terkecil saat ini.',
    pros: [
      'Optimal untuk semua bobot edge non-negatif',
      'Complete: selalu menemukan solusi',
      'Menghasilkan shortest-path tree dari sumber ke SEMUA vertex',
      'Lebih sederhana dipahami dibanding A* (tidak perlu heuristik)',
      'Dapat dipakai saat heuristik tidak tersedia',
    ],
    cons: [
      'Lebih lambat dari A* pada graph besar karena tanpa heuristik',
      'Eksplorasi "buta": menyebar ke semua arah sama rata',
      'Tidak efisien untuk single-target (mengeksplorasi lebih dari perlu)',
      'Tidak bisa dipakai untuk bobot negatif',
    ],
    bestFor: [
      'Graph berbobot di mana heuristik tidak tersedia atau tidak reliabel',
      'Routing jaringan komputer (OSPF menggunakan Dijkstra)',
      'Single-source shortest path ke semua tujuan',
      'Verifikasi hasil A* (keduanya harus menghasilkan panjang jalur sama)',
    ],
    discussion: [
      'Mengapa Dijkstra tidak bisa menangani bobot negatif?',
      'Tunjukkan Dijkstra adalah kasus khusus A* dengan h(n) = 0',
      'Bagaimana implementasi dengan Fibonacci Heap mencapai O(E + V log V)?',
      'Bandingkan jumlah node dieksplorasi Dijkstra vs A* pada maze yang sama',
    ],
  },

  bfs: {
    fullName: 'Breadth-First Search (BFS)',
    inventor: 'Konrad Zuse — 1945 (tidak dipublikasi); Edward F. Moore — 1959',
    summary:  'Algoritma pencarian yang mengeksplorasi graph layer per '
            + 'layer dari sumber, menjamin jalur dengan jumlah edge '
            + 'minimum (hop terpendek) untuk unweighted graph.',
    pros: [
      'Paling sederhana diimplementasikan',
      'Kompleksitas waktu terbaik: O(V) — lebih cepat dari Dijkstra/A* secara Big-O',
      'Optimal untuk unweighted graph (semua edge berbobot sama)',
      'Dapat mendeteksi apakah path ada atau tidak',
      'Tidak memerlukan priority queue — hanya queue biasa',
    ],
    cons: [
      'Tidak optimal untuk weighted graph (abaikan bobot edge)',
      'Eksplorasi "membabi buta": tidak terarah ke tujuan',
      'Mengeksplorasi jauh lebih banyak node dibanding A* pada grid besar',
      'Memori: queue bisa besar pada graph lebar',
    ],
    bestFor: [
      'Unweighted graph di mana "terpendek" berarti jumlah langkah minimum',
      'Cek konektivitas: apakah dua node terhubung?',
      'Social network analysis (derajat pemisahan)',
      'Level-order traversal pada pohon',
    ],
    discussion: [
      'Mengapa BFS optimal untuk unweighted tapi tidak untuk weighted?',
      'Kapan BFS lebih baik dipakai dibanding Dijkstra atau A*?',
      'Buktikan BFS menemukan jalur dengan jumlah edge minimum',
      'Bandingkan pola eksplorasi BFS (melingkar) vs A* (terarah) pada grid ini',
    ],
  },
});

// ─────────────────────────────────────────────────────────────────
// SECTION 3 — KALKULASI EMPIRIS DARI HASIL RUN
// ─────────────────────────────────────────────────────────────────

/**
 * Menghitung estimasi kompleksitas empiris dari hasil eksekusi nyata.
 *
 * Ini BUKAN Big-O teoritis, melainkan observasi dari satu run.
 * Berguna untuk membandingkan teori vs praktik di UI.
 *
 * Rumus rasio efisiensi:
 *   exploration_ratio = nodesExplored / totalWalkableNodes
 *   → Menunjukkan berapa persen grid yang "dilihat" algoritma
 *   → A* dengan heuristik baik: 10–40%
 *   → Dijkstra: 30–70%
 *   → BFS: 30–70% (mirip Dijkstra tapi tanpa bobot)
 *
 * @param {object} runResult
 * @param {string} runResult.algo         - Nama algoritma ('astar'|'dijkstra'|'bfs')
 * @param {number} runResult.nodesExplored - Jumlah node yang dikunjungi
 * @param {number} runResult.pathLength    - Panjang jalur final
 * @param {number} runResult.executionMs   - Waktu eksekusi (ms)
 * @param {number} runResult.totalNodes    - Total node walkable di grid
 * @param {number} [runResult.gridN=25]    - Ukuran sisi grid N (default 25)
 *
 * @returns {EmpiricalResult}
 *
 * @typedef {object} EmpiricalResult
 * @property {number} explorationRatio   - nodesExplored / totalNodes (0–1)
 * @property {number} pathEfficiency     - pathLength / nodesExplored (0–1)
 * @property {string} explorationLabel   - Label persentase eksplorasi
 * @property {string} efficiencyRating   - Rating: EXCELLENT|GOOD|FAIR|POOR
 * @property {string} theoreticalTime    - Big-O waktu teoritis
 * @property {string} theoreticalSpace   - Big-O ruang teoritis
 * @property {number} theoreticalOps     - Estimasi operasi teoritis (N² log N, dll)
 * @property {string} vsTheoryNote       - Catatan perbandingan teori vs praktik
 */
export function calcEmpiricalComplexity(runResult) {
  const {
    algo,
    nodesExplored,
    pathLength,
    executionMs,
    totalNodes,
    gridN = 25,
  } = runResult;

  const cData = COMPLEXITY_DATA[algo];
  if (!cData) throw new Error(`Unknown algorithm: "${algo}"`);

  // ── Rasio eksplorasi ─────────────────────────────────────────
  const explorationRatio = totalNodes > 0
    ? Math.min(1, nodesExplored / totalNodes)
    : 0;

  // ── Efisiensi jalur ──────────────────────────────────────────
  // Berapa persen node yang dieksplorasi akhirnya masuk jalur?
  const pathEfficiency = nodesExplored > 0
    ? Math.min(1, pathLength / nodesExplored)
    : 0;

  // ── Rating efisiensi eksplorasi ──────────────────────────────
  let efficiencyRating;
  if      (explorationRatio < 0.20) efficiencyRating = 'EXCELLENT';
  else if (explorationRatio < 0.40) efficiencyRating = 'GOOD';
  else if (explorationRatio < 0.65) efficiencyRating = 'FAIR';
  else                              efficiencyRating = 'POOR';

  // ── Estimasi operasi teoritis ─────────────────────────────────
  // Hitung nilai numerik dari fungsi Big-O pada N=gridN
  const V = gridN * gridN;           // total vertex = N²
  let theoreticalOps;
  switch (algo) {
    case 'astar':
    case 'dijkstra':
      // O(N² log N) = V * log2(N)
      theoreticalOps = Math.round(V * Math.log2(gridN));
      break;
    case 'bfs':
      // O(N²) = V
      theoreticalOps = V;
      break;
    default:
      theoreticalOps = V;
  }

  // ── Catatan perbandingan teori vs praktik ─────────────────────
  const pctExplored = (explorationRatio * 100).toFixed(1);
  let vsTheoryNote;

  if (algo === 'astar') {
    if (explorationRatio < 0.30) {
      vsTheoryNote = `Heuristik efektif: hanya ${pctExplored}% grid dieksplorasi (jauh di bawah worst case O(N² log N)).`;
    } else {
      vsTheoryNote = `Heuristik kurang efektif pada maze ini: ${pctExplored}% grid dieksplorasi. Mendekati perilaku Dijkstra.`;
    }
  } else if (algo === 'dijkstra') {
    vsTheoryNote = `Tanpa heuristik: ${pctExplored}% grid dieksplorasi secara merata. Konsisten dengan O(N² log N).`;
  } else {
    vsTheoryNote = `BFS mengeksplorasi ${pctExplored}% grid layer-by-layer. Pola melingkar dari sumber.`;
  }

  return {
    explorationRatio,
    pathEfficiency,
    explorationLabel:  `${(explorationRatio * 100).toFixed(1)}%`,
    efficiencyRating,
    theoreticalTime:   cData.timeLabel,
    theoreticalSpace:  cData.spaceLabel,
    theoreticalOps,
    vsTheoryNote,
    nodesExplored,
    pathLength,
    executionMs,
  };
}

// ─────────────────────────────────────────────────────────────────
// SECTION 4 — KOMPARASI MULTI-ALGORITMA
// ─────────────────────────────────────────────────────────────────

/**
 * Membandingkan hasil beberapa algoritma dan menghasilkan analisis
 * komparatif lengkap untuk tabel dan panel PAA.
 *
 * Memberikan ranking berdasarkan:
 *   1. Jumlah node dieksplorasi (efisiensi eksplorasi)
 *   2. Panjang jalur (kualitas solusi)
 *   3. Waktu eksekusi (performa empiris)
 *
 * @param {Array<{algo:string, nodesExplored:number, pathLength:number, executionMs:number}>} results
 * @param {number} totalNodes - Total node walkable di grid
 * @param {number} [gridN=25]
 *
 * @returns {ComparisonResult}
 *
 * @typedef {object} ComparisonResult
 * @property {RankedResult[]} ranked        - Hasil diurutkan dari terbaik
 * @property {string}         winner        - Nama algo paling efisien
 * @property {string}         shortestPath  - Nama algo dengan jalur terpendek
 * @property {string}         fastest       - Nama algo tercepat (ms)
 * @property {object}         deltas        - Selisih metrik antar algoritma
 * @property {string[]}       insights      - Daftar kalimat insight untuk UI
 */
export function compareAlgorithms(results, totalNodes, gridN = 25) {
  if (!results || results.length === 0) {
    return { ranked: [], winner: '—', shortestPath: '—', fastest: '—', deltas: {}, insights: [] };
  }

  // ── Hitung empirical data untuk tiap hasil ───────────────────
  const enriched = results.map(r => ({
    ...r,
    empirical: calcEmpiricalComplexity({ ...r, totalNodes, gridN }),
  }));

  // ── Ranking berdasarkan nodes dieksplorasi (ascending) ───────
  const byNodes   = [...enriched].sort((a, b) => a.nodesExplored - b.nodesExplored);
  // Ranking berdasarkan panjang jalur (ascending — lebih pendek lebih baik)
  const byPath    = [...enriched].sort((a, b) => a.pathLength    - b.pathLength);
  // Ranking berdasarkan waktu eksekusi (ascending)
  const byTime    = [...enriched].sort((a, b) => a.executionMs   - b.executionMs);

  // ── Skor gabungan (Borda count sederhana) ───────────────────
  // Tiap algoritma mendapat skor rank (1=terbaik) dari tiap kategori.
  // Skor total terkecil = pemenang keseluruhan.
  const scoreMap = {};
  enriched.forEach(r => { scoreMap[r.algo] = 0; });

  byNodes.forEach((r, i) => { scoreMap[r.algo] += (i + 1); });
  byPath.forEach( (r, i) => { scoreMap[r.algo] += (i + 1); });
  byTime.forEach( (r, i) => { scoreMap[r.algo] += (i + 1); });

  // Urutkan berdasarkan skor total (ascending = terbaik di depan)
  const ranked = enriched
    .map(r => ({ ...r, score: scoreMap[r.algo] }))
    .sort((a, b) => a.score - b.score);

  // ── Selisih metrik ───────────────────────────────────────────
  const minNodes = byNodes[0].nodesExplored;
  const maxNodes = byNodes[byNodes.length - 1].nodesExplored;
  const minPath  = byPath[0].pathLength;
  const maxPath  = byPath[byPath.length - 1].pathLength;
  const minTime  = byTime[0].executionMs;
  const maxTime  = byTime[byTime.length - 1].executionMs;

  const deltas = {
    nodesDelta:    maxNodes - minNodes,
    nodesDeltaPct: minNodes > 0 ? (((maxNodes - minNodes) / minNodes) * 100).toFixed(1) : '∞',
    pathDelta:     maxPath - minPath,
    timeDelta:     +(maxTime - minTime).toFixed(3),
  };

  // ── Insight otomatis ─────────────────────────────────────────
  const insights = _generateInsights(enriched, byNodes, byPath, byTime, deltas);

  return {
    ranked,
    winner:      byNodes[0].algo.toUpperCase(),
    shortestPath: byPath[0].algo.toUpperCase(),
    fastest:     byTime[0].algo.toUpperCase(),
    deltas,
    insights,
  };
}

/**
 * Menghasilkan kalimat insight otomatis dari data komparasi.
 * Mengacu pada teori Big-O dan karakteristik masing-masing algoritma.
 *
 * @param {object[]} enriched
 * @param {object[]} byNodes
 * @param {object[]} byPath
 * @param {object[]} byTime
 * @param {object}   deltas
 * @returns {string[]}
 */
function _generateInsights(enriched, byNodes, byPath, byTime, deltas) {
  const insights = [];

  // Temukan data tiap algo
  const astar    = enriched.find(r => r.algo === 'astar');
  const dijkstra = enriched.find(r => r.algo === 'dijkstra');
  const bfs      = enriched.find(r => r.algo === 'bfs');

  // Insight: A* vs Dijkstra — node eksplorasi
  if (astar && dijkstra) {
    const diff = dijkstra.nodesExplored - astar.nodesExplored;
    if (diff > 0) {
      const pct = ((diff / dijkstra.nodesExplored) * 100).toFixed(0);
      insights.push(
        `A* mengeksplorasi ${diff} node lebih sedikit dari Dijkstra (${pct}% lebih efisien) — efek heuristik Manhattan.`
      );
    } else if (diff === 0) {
      insights.push(
        'A* dan Dijkstra mengeksplorasi jumlah node yang sama — heuristik tidak memberi keuntungan pada maze ini.'
      );
    } else {
      insights.push(
        `Dijkstra lebih efisien dari A* pada grid ini — heuristik overestimate atau maze sangat terbuka.`
      );
    }
  }

  // Insight: BFS vs weighted algorithms — panjang jalur
  if (bfs && (astar || dijkstra)) {
    const weighted = astar || dijkstra;
    if (bfs.pathLength === weighted.pathLength) {
      insights.push(
        `BFS menghasilkan panjang jalur sama dengan ${weighted.algo.toUpperCase()} — konsisten: pada unweighted grid, BFS sudah optimal.`
      );
    } else {
      insights.push(
        `BFS memberikan jalur ${bfs.pathLength} langkah vs ${weighted.algo.toUpperCase()} ${weighted.pathLength} langkah ` +
        `— perbedaan muncul karena BFS tidak mempertimbangkan bobot edge.`
      );
    }
  }

  // Insight: waktu eksekusi vs kompleksitas
  if (bfs) {
    const bfsRatio    = bfs.empirical.explorationRatio;
    const astarRatio  = astar?.empirical.explorationRatio ?? 1;
    if (bfsRatio > astarRatio * 1.5) {
      insights.push(
        `BFS mengeksplorasi ~${(bfsRatio * 100).toFixed(0)}% grid vs A* ${(astarRatio * 100).toFixed(0)}% — ` +
        `membuktikan keunggulan heuristik meski Big-O BFS lebih kecil (O(N²) vs O(N² log N)).`
      );
    }
  }

  // Insight: panjang jalur — semua sama?
  const paths = enriched.map(r => r.pathLength);
  if (paths.every(p => p === paths[0]) && paths[0] > 0) {
    insights.push(
      `Ketiga algoritma menemukan jalur dengan panjang sama (${paths[0]} langkah) — ` +
      `membuktikan semua optimal pada unweighted grid ini.`
    );
  }

  // Insight: delta node signifikan
  if (deltas.nodesDelta > 50) {
    insights.push(
      `Selisih node dieksplorasi mencapai ${deltas.nodesDelta} node (${deltas.nodesDeltaPct}%) — ` +
      `heuristik memberi dampak nyata pada maze ini.`
    );
  }

  // Fallback jika tidak ada insight yang di-generate
  if (insights.length === 0) {
    insights.push('Jalankan semua tiga algoritma untuk mendapatkan analisis komparatif.');
  }

  return insights;
}

// ─────────────────────────────────────────────────────────────────
// SECTION 5 — HELPER UNTUK UI
// ─────────────────────────────────────────────────────────────────

/**
 * Mengambil kompleksitas waktu teoritis suatu algoritma.
 * Shortcut untuk manual-mode.js dan stat panel.
 *
 * @param {string} algoName - 'astar' | 'dijkstra' | 'bfs'
 * @returns {{ time: string, space: string, timeGrid: string, spaceGrid: string }}
 */
export function getComplexity(algoName) {
  const data = COMPLEXITY_DATA[algoName];
  if (!data) return { time: '—', space: '—', timeGrid: '—', spaceGrid: '—' };
  return {
    time:      data.timeLabel,
    space:     data.spaceLabel,
    timeGrid:  data.timeGrid,
    spaceGrid: data.spaceGrid,
  };
}

/**
 * Mengambil profil lengkap suatu algoritma.
 *
 * @param {string} algoName
 * @returns {AlgorithmProfile | null}
 */
export function getProfile(algoName) {
  return ALGORITHM_PROFILES[algoName] ?? null;
}

/**
 * Menghasilkan label rating efisiensi dengan warna untuk UI.
 * Nilai dari calcEmpiricalComplexity().efficiencyRating.
 *
 * @param {string} rating - 'EXCELLENT' | 'GOOD' | 'FAIR' | 'POOR'
 * @returns {{ label: string, color: string, emoji: string }}
 */
export function getRatingMeta(rating) {
  const map = {
    EXCELLENT: { label: 'EXCELLENT', color: '#00e676', emoji: '★' },
    GOOD:      { label: 'GOOD',      color: '#00e5ff', emoji: '●' },
    FAIR:      { label: 'FAIR',      color: '#ffb300', emoji: '◐' },
    POOR:      { label: 'POOR',      color: '#ff3d71', emoji: '○' },
  };
  return map[rating] ?? map['FAIR'];
}

/**
 * Menghasilkan teks ringkasan satu baris kompleksitas untuk sidebar stats.
 *
 * @param {string} algoName
 * @returns {string}  contoh: "O(N² log N) time · O(N²) space"
 */
export function getComplexitySummary(algoName) {
  const c = COMPLEXITY_DATA[algoName];
  if (!c) return '—';
  return `${c.timeLabel} time · ${c.spaceLabel} space`;
}

/**
 * Membandingkan kompleksitas teoritis dua algoritma.
 * Mengembalikan teks yang siap ditampilkan di UI.
 *
 * @param {string} algoA
 * @param {string} algoB
 * @returns {string[]} Array kalimat perbandingan
 */
export function compareComplexity(algoA, algoB) {
  const a = COMPLEXITY_DATA[algoA];
  const b = COMPLEXITY_DATA[algoB];
  if (!a || !b) return ['Data tidak tersedia.'];

  const lines = [];

  // Waktu
  if (a.timeGrid === b.timeGrid) {
    lines.push(`Kompleksitas waktu: ${a.timeGrid} — SAMA untuk kedua algoritma.`);
  } else {
    lines.push(
      `Kompleksitas waktu: ${algoA.toUpperCase()} ${a.timeGrid} vs ` +
      `${algoB.toUpperCase()} ${b.timeGrid}.`
    );
  }

  // Ruang
  lines.push(
    `Kompleksitas ruang: keduanya ${a.spaceGrid} (menyimpan semua node dalam worst case).`
  );

  // Heuristik
  if (a.heuristic !== b.heuristic) {
    const withH = a.heuristic ? algoA.toUpperCase() : algoB.toUpperCase();
    const noH   = a.heuristic ? algoB.toUpperCase() : algoA.toUpperCase();
    lines.push(
      `${withH} menggunakan heuristik — lebih terarah ke tujuan. ` +
      `${noH} tidak — mengeksplorasi lebih merata.`
    );
  }

  // Optimalitas
  const aOpt = a.optimal ? 'optimal' : 'tidak selalu optimal';
  const bOpt = b.optimal ? 'optimal' : 'tidak selalu optimal';
  if (aOpt !== bOpt) {
    lines.push(`Optimalitas: ${algoA.toUpperCase()} ${aOpt} · ${algoB.toUpperCase()} ${bOpt}.`);
  } else {
    lines.push(`Keduanya ${aOpt} pada grid ini.`);
  }

  return lines;
}