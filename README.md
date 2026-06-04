# paa-pathfinding-2025
Web interaktif untuk memvisualisasikan algoritma A, Dijkstra, dan BFS pada grid dan peta nyata (Leaflet/OSRM).

# 🚀 Smart Courier — Pathfinding Visualizer

> **Mata Kuliah:** Perancangan dan Analisis Algoritma (PAA)
> **Program Studi:** Teknik Informatika — Universitas Maritim Raja Ali Haji
> **Tahun:** 2025/2026

---

## 📖 Deskripsi Proyek

**Smart Courier** adalah aplikasi visualisasi algoritma pencarian jalur (*pathfinding*) berbasis web dengan tema **Cyber Dispatch**. Aplikasi ini mendukung dua mode operasi:

- **Grid Mode (Manual)** — pengguna menggambar grid sendiri, menempatkan titik awal/akhir, dan hambatan (*wall*), lalu menjalankan algoritma secara visual.
- **Real Map Mode** — aplikasi menggunakan peta nyata (OpenStreetMap + OSRM API) dengan konversi alamat melalui Nominatim.

Tiga algoritma yang diimplementasikan dan dibandingkan:

| Algoritma | Kompleksitas Waktu | Optimal? |
|---|---|---|
| A* (A-Star) | O(E log V) | ✅ Ya (dengan heuristik admissible) |
| Dijkstra | O(E log V) | ✅ Ya |
| BFS | O(V + E) | ✅ Ya (bobot seragam) |

---

## 🗂️ Struktur Proyek

```
PROJECT PAA/
├── index.html                  # Entry point & struktur halaman utama
├── style.css                   # Tema Cyber Dispatch & seluruh styling
├── script.js                   # Orkestrasi event UI & inisialisasi mode
├── jsconfig.json               # Konfigurasi path alias & modul ES
│
├── algorithms/
│   ├── astar.js                # Implementasi algoritma A*
│   ├── dijkstra.js             # Implementasi algoritma Dijkstra
│   └── bfs.js                  # Implementasi algoritma BFS
│
├── config/
│   └── map-config.js           # Konfigurasi endpoint peta & default view
│
├── modes/
│   ├── manual-mode.js          # Mode edit grid manual
│   ├── map-mode.js             # Pengelolaan layer & event peta
│   ├── real-map-mode.js        # Mode peta nyata (Leaflet + OSRM)
│   └── google-maps-mode.js     # Integrasi/adaptasi Google Maps (opsional)
│
├── services/
│   ├── geocoding-service.js    # Konversi alamat ↔ koordinat (Nominatim)
│   └── routing-service.js      # Perhitungan rute via OSRM API
│
└── utils/
    ├── complexity.js           # Analisis kompleksitas waktu & ruang
    ├── grid-helpers.js         # Fungsi bantu node, grid, tetangga, status
    ├── maze-generator.js       # Pembangkitan maze (DFS, Prim, Random)
    └── random.js               # PRNG berbasis seed (maze reproducible)
```

---

## 👨‍💻 Tim & Pembagian Tugas

### 1. Muhammad Adib Haryadi — NIM 2401020076
**Peran:** Algorithm Core Lead & Services/Infrastructure

| File | Tanggung Jawab |
|---|---|
| `algorithms/astar.js` | Implementasi penuh A*: cost function, heuristic, update tetangga, rekonstruksi jalur |
| `algorithms/dijkstra.js` | Implementasi Dijkstra: priority queue dan relaksasi jarak |
| `algorithms/bfs.js` | Implementasi BFS untuk pencarian jalur sederhana |
| `utils/grid-helpers.js` | Helper grid: node, tetangga, status start/goal/wall/visited |
| `services/geocoding-service.js` | Integrasi Nominatim untuk konversi alamat ↔ koordinat |
| `services/routing-service.js` | Integrasi OSRM API untuk perhitungan rute peta nyata |
| `config/map-config.js` | Konfigurasi dasar peta, endpoint, dan default view |
| `utils/complexity.js` | Analisis kompleksitas waktu dan ruang A*, Dijkstra, dan BFS |
| `jsconfig.json` | Konfigurasi path alias dan struktur modul proyek |

---

### 2. Giffari Zakka Wali Andry — NIM 2401020088
**Peran:** UI/UX Lead & Entry Point

| File | Tanggung Jawab |
|---|---|
| `index.html` | Struktur halaman utama aplikasi (layout, panel, canvas) |
| `style.css` | Desain tampilan lengkap — tema Cyber Dispatch (dark, scanlines, grid BG) |
| `script.js` | Pengelolaan event UI dan pemanggilan algoritma dari antarmuka |
| `modes/manual-mode.js` | Menjelaskan dan menghubungkan UI dengan mode manual grid |
| `utils/maze-generator.js` | Menjelaskan integrasi tombol *Generate Maze* ke UI |
| `utils/random.js` | Menjelaskan penggunaan seed dari input UI ke modul random |

---

### 3. Muhammad Fadhil Ferdinan — NIM 2401020047
**Peran:** Algorithm Core & Real Map Mode & Infrastructure

| File | Tanggung Jawab |
|---|---|
| `algorithms/astar.js` | Kontribusi pada open set, closed set, dan rekonstruksi path A* |
| `algorithms/dijkstra.js` | Kontribusi implementasi Dijkstra |
| `algorithms/bfs.js` | Kontribusi implementasi BFS |
| `utils/grid-helpers.js` | Kontribusi fungsi bantu grid untuk seluruh algoritma |
| `modes/real-map-mode.js` | Implementasi konversi node ke koordinat dan visualisasi peta nyata |
| `modes/map-mode.js` | Logika umum mode peta |
| `modes/google-maps-mode.js` | Integrasi/adaptasi layanan peta |
| `services/routing-service.js` | Pengelolaan request dan response OSRM |
| `config/map-config.js` | Konfigurasi routing dan endpoint layanan peta |
| `utils/complexity.js` | Analisis kompleksitas dari sisi routing dan algoritma |
| `jsconfig.json` | Penataan struktur import dan alias modul |

---

### 4. Muhammad Fathir — NIM 2401020082
**Peran:** Grid Mode (Maze & Random)

| File | Tanggung Jawab |
|---|---|
| `modes/manual-mode.js` | Implementasi mode edit grid manual (penempatan wall, start, goal) |
| `utils/maze-generator.js` | Implementasi algoritma pembangkitan maze: DFS, Prim, Random |
| `utils/random.js` | Implementasi PRNG berbasis seed agar maze dapat direproduksi |
| Presentasi Teknis | Menjelaskan algoritma, struktur data, dan mekanisme internal Grid Mode |

---

### 5. Kevin Brian Rizky — NIM 2401020085
**Peran:** Algorithm Core & Real Map Mode

| File | Tanggung Jawab |
|---|---|
| `algorithms/astar.js` | Kontribusi struktur A* (heuristic, priority queue, integrasi UI) |
| `algorithms/dijkstra.js` | Kontribusi implementasi algoritma Dijkstra |
| `algorithms/bfs.js` | Kontribusi implementasi BFS |
| `utils/grid-helpers.js` | Kontribusi helper grid yang digunakan algoritma dan real map |
| `modes/real-map-mode.js` | Implementasi mode peta nyata dan sinkronisasi dengan UI |
| `modes/map-mode.js` | Pengelolaan mode peta, layer, marker, dan event |
| `modes/google-maps-mode.js` | Integrasi atau adaptasi Google Maps bila digunakan |

---

## ⚙️ Cara Menjalankan

Proyek ini menggunakan **ES Modules**, sehingga **wajib dijalankan melalui server lokal**.

### Menggunakan Live Server (VS Code)
1. Buka folder `PROJECT PAA/` di VS Code.
2. Klik kanan `index.html` → **Open with Live Server**.
3. Browser akan otomatis membuka `http://127.0.0.1:5500`.

### Menggunakan Python HTTP Server
```bash
cd "PROJECT PAA"
python -m http.server 5500
# Buka http://localhost:5500
```

> ⚠️ **Jangan** buka `index.html` langsung via `file://` — ES Modules akan diblokir browser karena CORS policy.

---

## 🔧 Konfigurasi (Opsional)

Edit `config/map-config.js` untuk menyesuaikan:
- **`GOOGLE_MAPS_API_KEY`** — isi jika ingin menggunakan Google Maps. Jika kosong, aplikasi otomatis menggunakan OSRM (OpenStreetMap).
- **Default view** — koordinat awal peta saat Real Map Mode dibuka.
- **Endpoint OSRM/Nominatim** — bisa diganti ke instance self-hosted.

---

## 🛠️ Teknologi yang Digunakan

- **Vanilla JavaScript (ES Modules)** — tanpa framework
- **HTML5 Canvas** — rendering grid dan visualisasi algoritma
- **Leaflet.js v1.9.4** — peta interaktif pada Real Map Mode
- **OSRM API** — kalkulasi rute jalan nyata
- **Nominatim (OpenStreetMap)** — geocoding alamat

---

## 📝 Catatan

- Aplikasi sepenuhnya berjalan di sisi klien (*client-side only*), tidak memerlukan backend.
- Analisis kompleksitas algoritma tersedia secara interaktif di dalam aplikasi melalui modul `utils/complexity.js`.
- Maze yang digenerate bersifat reproducible menggunakan seed yang dapat diinput pengguna.
