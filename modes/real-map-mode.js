// @ts-nocheck
/**
 * modes/real-map-mode.js — Real Map Pathfinding Visualizer
 *
 * Dua mode eksplorasi tersedia:
 *
 * MODE 1 — RIBBON GRAPH (FIND ROUTE):
 * Query rute (Prioritas: Google Maps Directions API -> Fallback: OSRM)
 * -> buat 5 lajur node di kiri-kanan jalur.
 * Algoritma menyebar di dalam pita tersebut secara akurat di badan jalan.
 *
 * MODE 2 — OSM ROAD GRAPH (FREE EXPLORE):
 * Query Overpass API -> ambil SEMUA jalan di bounding box area.
 * Graf dibangun langsung dari geometri OSM: node = titik jalan, edge = segmen jalan.
 * Algoritma menyebar bebas ke seluruh jaringan jalan — tidak terikat satu route.
 */

import { MAP_CONFIG }               from '../config/map-config.js';
import { osrmRoute }                from '../services/routing-service.js';
import { geocode, reverseGeocode }  from '../services/geocoding-service.js';

// ─── Warna ────────────────────────────────────────────────────────
const COLOR = Object.freeze({
  ORIGIN:      '#ffd600',
  DESTINATION: '#ff3d71',
  OSRM_LINE:   '#00e5ff',
  VISITED:     '#1565c0',
  FRONTIER:    '#00b8d4',
  PATH:        '#00e676',
  COURIER:     '#ff6d00',
  NODE_IDLE:   'rgba(0,229,255,0.45)',
});

const SPEED_DELAY = Object.freeze({ 1:120, 2:50, 3:20, 4:8, 5:2 });

// Jumlah sample point dari polyline (sepanjang jalan)
const SAMPLE_COUNT = 40;

// Jumlah lajur kiri-kanan. 5 lajur = -2,-1,0,+1,+2 × LANE_OFFSET
const LANE_COUNT  = 5;

// Jarak antar lajur dalam meter (DIUBAH MENJADI 4m AGAR AKURAT DI ATAS JALAN NYATA)
const LANE_OFFSET = 4;

// ─── FREE GRAPH / OSM ROAD GRAPH constants ───────────────────────
// Faktor padding bounding box saat query Overpass (30% tiap sisi)
const FREE_PADDING    = 0.30;

// ─── Geometri ─────────────────────────────────────────────────────

function haversine([lat1,lng1],[lat2,lng2]) {
  const R=6371000, toR=Math.PI/180;
  const Δφ=(lat2-lat1)*toR, Δλ=(lng2-lng1)*toR;
  const φ1=lat1*toR, φ2=lat2*toR;
  const a=Math.sin(Δφ/2)**2+Math.cos(φ1)*Math.cos(φ2)*Math.sin(Δλ/2)**2;
  return R*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
}

/** Bearing (derajat) dari titik A ke B */
function bearing([lat1,lng1],[lat2,lng2]) {
  const toR=Math.PI/180, toDeg=180/Math.PI;
  const dL=(lng2-lng1)*toR;
  const φ1=lat1*toR, φ2=lat2*toR;
  return (Math.atan2(
    Math.sin(dL)*Math.cos(φ2),
    Math.cos(φ1)*Math.sin(φ2)-Math.sin(φ1)*Math.cos(φ2)*Math.cos(dL)
  ) * toDeg + 360) % 360;
}

/** Geser titik sejauh dist_m ke arah bearing_deg */
function offsetPoint([lat,lng], bearing_deg, dist_m) {
  const R=6371000, toR=Math.PI/180, toDeg=180/Math.PI;
  const d=dist_m/R, b=bearing_deg*toR;
  const φ1=lat*toR, λ1=lng*toR;
  const φ2=Math.asin(Math.sin(φ1)*Math.cos(d)+Math.cos(φ1)*Math.sin(d)*Math.cos(b));
  const λ2=λ1+Math.atan2(Math.sin(b)*Math.sin(d)*Math.cos(φ1),Math.cos(d)-Math.sin(φ1)*Math.sin(φ2));
  return [φ2*toDeg, λ2*toDeg];
}

/** Sample N titik merata dari polyline */
function samplePolyline(coords, n) {
  if (coords.length <= n) return [...coords];
  const result=[], step=(coords.length-1)/(n-1);
  for (let i=0;i<n;i++) result.push(coords[Math.min(Math.round(i*step),coords.length-1)]);
  return result;
}

/**
 * RIBBON GRAPH
 */
function buildRibbonGraph(sampledPolyline) {
  const STEPS = sampledPolyline.length;
  const LANES = LANE_COUNT;
  const midLane = Math.floor(LANES / 2);

  const bearings = [];
  for (let s=0; s<STEPS; s++) {
    if (s < STEPS-1)  bearings.push(bearing(sampledPolyline[s], sampledPolyline[s+1]));
    else              bearings.push(bearings[s-1]); 
  }

  const nodes = [];
  for (let s=0; s<STEPS; s++) {
    const perp = (bearings[s] + 90) % 360;  
    for (let l=0; l<LANES; l++) {
      const laneOffset = (l - midLane) * LANE_OFFSET;  
      nodes.push(offsetPoint(sampledPolyline[s], perp, laneOffset));
    }
  }

  const idx = (s, l) => s * LANES + l;

  const graph = new Map();
  for (let i=0; i<nodes.length; i++) graph.set(i, []);

  function addEdge(a, b) {
    if (a<0||a>=nodes.length||b<0||b>=nodes.length) return;
    const w = haversine(nodes[a], nodes[b]);
    const ga=graph.get(a), gb=graph.get(b);
    if (!ga.some(e=>e.to===b)) ga.push({to:b, weight:w});
    if (!gb.some(e=>e.to===a)) gb.push({to:a, weight:w});
  }

  for (let s=0; s<STEPS; s++) {
    for (let l=0; l<LANES; l++) {
      if (l+1 < LANES) addEdge(idx(s,l), idx(s,l+1));
      if (s+1 < STEPS) {
        addEdge(idx(s,l), idx(s+1,l));        
        if (l+1 < LANES) addEdge(idx(s,l), idx(s+1,l+1)); 
        if (l-1 >= 0)    addEdge(idx(s,l), idx(s+1,l-1)); 
      }
    }
  }

  const startIdx = idx(0,        midLane);  
  const endIdx   = idx(STEPS-1,  midLane);  

  return { nodes, graph, startIdx, endIdx, STEPS, LANES };
}

// ─── OSM ROAD GRAPH via Overpass API ─────────────────────────────
async function buildOsmRoadGraph(origin, dest) {
  const PAD = FREE_PADDING;
  const minLat = Math.min(origin.lat, dest.lat);
  const maxLat = Math.max(origin.lat, dest.lat);
  const minLng = Math.min(origin.lng, dest.lng);
  const maxLng = Math.max(origin.lng, dest.lng);
  const dLat   = Math.max(maxLat - minLat, 0.004);
  const dLng   = Math.max(maxLng - minLng, 0.004);
  const s = (minLat - dLat * PAD).toFixed(6);
  const w = (minLng - dLng * PAD).toFixed(6);
  const n = (maxLat + dLat * PAD).toFixed(6);
  const e = (maxLng + dLng * PAD).toFixed(6);
  const bbox = `${s},${w},${n},${e}`;

  const query = `[out:json][timeout:25];
(
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street|pedestrian|footway|path|cycleway|road)$"](${bbox});
);
out body;
>;
out skel qt;`;

  const OVERPASS_ENDPOINTS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];

  let data = null;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        body: 'data=' + encodeURIComponent(query),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      });
      if (!resp.ok) continue;
      data = await resp.json();
      if (data?.elements?.length) break;
    } catch (_) { continue; }
  }
  if (!data?.elements?.length) throw new Error('Overpass tidak mengembalikan data jalan. Coba area lebih kecil.');

  const osmNodes = new Map(); 
  const ways     = [];        

  for (const el of data.elements) {
    if (el.type === 'node') {
      osmNodes.set(el.id, { lat: el.lat, lng: el.lon });
    } else if (el.type === 'way' && el.nodes?.length >= 2) {
      ways.push(el.nodes);
    }
  }

  if (!osmNodes.size || !ways.length) throw new Error('Data jalan kosong di area ini.');

  const usedOsmIds = new Set(ways.flat());
  const nodes     = [];          
  const osmToIdx  = new Map();   

  for (const osmId of usedOsmIds) {
    const nd = osmNodes.get(osmId);
    if (!nd) continue;
    osmToIdx.set(osmId, nodes.length);
    nodes.push([nd.lat, nd.lng]);
  }

  const MAX_NODES = 800;
  const stride    = nodes.length > MAX_NODES
    ? Math.max(2, Math.ceil(nodes.length / MAX_NODES))
    : 1;

  const osmIdRefCount = new Map();
  for (const wayNodeIds of ways) {
    for (const id of wayNodeIds) {
      osmIdRefCount.set(id, (osmIdRefCount.get(id) || 0) + 1);
    }
  }

  nodes.length = 0;
  osmToIdx.clear();

  for (const osmId of usedOsmIds) {
    const nd = osmNodes.get(osmId);
    if (!nd) continue;
    const isJunction = (osmIdRefCount.get(osmId) || 0) > 1;
    if (isJunction || osmToIdx.size % stride === 0) {
      osmToIdx.set(osmId, nodes.length);
      nodes.push([nd.lat, nd.lng]);
    }
  }
  
  for (const wayNodeIds of ways) {
    for (const id of [wayNodeIds[0], wayNodeIds[wayNodeIds.length-1]]) {
      if (!osmToIdx.has(id)) {
        const nd = osmNodes.get(id);
        if (nd) { osmToIdx.set(id, nodes.length); nodes.push([nd.lat, nd.lng]); }
      }
    }
  }

  const graph = new Map();
  for (let i = 0; i < nodes.length; i++) graph.set(i, []);
  const wayLines = []; 

  function addEdge(a, b) {
    if (a == null || b == null || a === b) return;
    const w = haversine(nodes[a], nodes[b]);
    const ga = graph.get(a), gb = graph.get(b);
    if (ga && !ga.some(e => e.to === b)) ga.push({ to: b, weight: w });
    if (gb && !gb.some(e => e.to === a)) gb.push({ to: a, weight: w });
  }

  for (const wayNodeIds of ways) {
    const lineCoords = [];
    let prevIdx = null;

    for (let i = 0; i < wayNodeIds.length; i++) {
      const osmId = wayNodeIds[i];
      const curIdx = osmToIdx.get(osmId);
      if (curIdx == null) continue;  
      lineCoords.push(nodes[curIdx]);

      if (prevIdx != null) addEdge(prevIdx, curIdx);
      prevIdx = curIdx;
    }
    if (lineCoords.length >= 2) wayLines.push(lineCoords);
  }

  let startIdx = 0, endIdx = 0, bestS = Infinity, bestE = Infinity;
  for (let i = 0; i < nodes.length; i++) {
    const ds = haversine(nodes[i], [origin.lat, origin.lng]);
    const de = haversine(nodes[i], [dest.lat,   dest.lng]);
    if (ds < bestS) { bestS = ds; startIdx = i; }
    if (de < bestE) { bestE = de; endIdx   = i; }
  }

  const reachable = new Set();
  const bfsQ = [startIdx];
  reachable.add(startIdx);
  while (bfsQ.length) {
    const cur = bfsQ.shift();
    for (const { to } of (graph.get(cur) || [])) {
      if (!reachable.has(to)) { reachable.add(to); bfsQ.push(to); }
    }
  }

  if (!reachable.has(endIdx)) {
    let bestReachable = startIdx, bestDist = Infinity;
    for (const i of reachable) {
      const d = haversine(nodes[i], [dest.lat, dest.lng]);
      if (d < bestDist) { bestDist = d; bestReachable = i; }
    }
    endIdx = bestReachable;
  }

  return { nodes, graph, startIdx, endIdx, wayLines };
}

// ─── Generator Algoritma (yield format Grid Mode) ─────────────────
function* astarGen(graph, nodes, start, end) {
  const gScore=new Map(), fScore=new Map(), cameFrom=new Map();
  const visited=new Set();
  for (let i=0;i<nodes.length;i++){gScore.set(i,Infinity);fScore.set(i,Infinity);}
  gScore.set(start,0); fScore.set(start,haversine(nodes[start],nodes[end]));
  const open=new Set([start]);

  while (open.size>0) {
    let cur=null,bf=Infinity;
    for (const n of open){const f=fScore.get(n)??Infinity; if(f<bf){bf=f;cur=n;}}

    if (cur===end) {
      const path=_reconstructPath(cameFrom,end);
      yield {type:'found',current:cur,newFrontier:[],path,nodesExplored:visited.size};
      return {found:true,path,nodesExplored:visited.size};
    }
    open.delete(cur); visited.add(cur);
    const newFrontier=[];
    for (const {to,weight} of (graph.get(cur)||[])) {
      if (visited.has(to)) continue;
      const tg=(gScore.get(cur)??Infinity)+weight;
      if (tg<(gScore.get(to)??Infinity)) {
        cameFrom.set(to,cur); gScore.set(to,tg);
        fScore.set(to,tg+haversine(nodes[to],nodes[end]));
        if (!open.has(to)){open.add(to);newFrontier.push(to);}
      }
    }
    yield {type:'exploring',current:cur,newFrontier,nodesExplored:visited.size};
  }
  yield {type:'no_path',current:null,newFrontier:[],path:[]};
  return {found:false,path:[],nodesExplored:visited.size};
}

function* dijkstraGen(graph, nodes, start, end) {
  const dist=new Map(),cameFrom=new Map(),visited=new Set();
  for (let i=0;i<nodes.length;i++) dist.set(i,Infinity);
  dist.set(start,0);
  const pq=new Set([start]);

  while (pq.size>0) {
    let cur=null,bd=Infinity;
    for (const n of pq){const d=dist.get(n)??Infinity;if(d<bd){bd=d;cur=n;}}
    if (cur===end){
      const path=_reconstructPath(cameFrom,end);
      yield {type:'found',current:cur,newFrontier:[],path,nodesExplored:visited.size};
      return {found:true,path,nodesExplored:visited.size};
    }
    pq.delete(cur); visited.add(cur);
    const newFrontier=[];
    for (const {to,weight} of (graph.get(cur)||[])) {
      if (visited.has(to)) continue;
      const nd=(dist.get(cur)??Infinity)+weight;
      if (nd<(dist.get(to)??Infinity)){
        dist.set(to,nd); cameFrom.set(to,cur);
        if (!pq.has(to)){pq.add(to);newFrontier.push(to);}
      }
    }
    yield {type:'exploring',current:cur,newFrontier,nodesExplored:visited.size};
  }
  yield {type:'no_path',current:null,newFrontier:[],path:[]};
  return {found:false,path:[],nodesExplored:visited.size};
}

function* bfsGen(graph, nodes, start, end) {
  if (start === end) {
    yield {type:'found',current:end,newFrontier:[],path:[end],nodesExplored:1};
    return {found:true,path:[end],nodesExplored:1};
  }
  const visited=new Set([start]),cameFrom=new Map(),queue=[start];
  while (queue.length>0) {
    const cur=queue.shift();
    const newFrontier=[];
    for (const {to} of (graph.get(cur)||[])) {
      if (!visited.has(to)){
        visited.add(to);cameFrom.set(to,cur);
        if (to===end) {
          const path=_reconstructPath(cameFrom,end);
          yield {type:'exploring',current:cur,newFrontier,nodesExplored:visited.size};
          yield {type:'found',current:end,newFrontier:[],path,nodesExplored:visited.size};
          return {found:true,path,nodesExplored:visited.size};
        }
        queue.push(to);newFrontier.push(to);
      }
    }
    yield {type:'exploring',current:cur,newFrontier,nodesExplored:visited.size};
  }
  yield {type:'no_path',current:null,newFrontier:[],path:[]};
  return {found:false,path:[],nodesExplored:visited.size};
}

function _reconstructPath(cameFrom, end) {
  const path=[]; let cur=end;
  while (cur!==undefined){path.unshift(cur);cur=cameFrom.get(cur);}
  return path;
}

// ─── KELAS UTAMA ──────────────────────────────────────────────────

export class RealMapMode {

  constructor(container, cb) {
    this._container=container; this._cb=cb;
    this._mapContainer=null; this._searchOriginEl=null; this._searchDestEl=null;
    this._btnPickOrigin=null; this._btnPickDest=null; this._btnFindRoute=null;
    this._btnRunAlgo=null; this._btnResetAlgo=null; this._btnClear=null;
    this._btnFreeExplore=null; this._btnRandom=null;
    this._statusBar=null; this._coordOriginEl=null; this._coordDestEl=null;
    this._logEl=null; this._speedSlider=null; this._speedDisplay=null;
    this._phaseBadge=null; this._phaseHint=null;

    this._map=null; this._originMarker=null; this._destMarker=null;
    this._routeLayer=null; this._nodeMarkers=[]; this._pathPolyline=null;
    this._edgeList=[]; this._edgeLines=[];   

    this._originCoords=null; this._destCoords=null;
    this._nodes=[]; this._graph=null;
    this._startIdx=0; this._endIdx=0;
    this._routeReady=false;
    this._freeMode=false;       
    this._freeGridLayer=null;   
    this._clickMode=null; this._isRunning=false; this._stopFlag=false;
    this._results={};
  }

  init() {
    this._buildUI(); this._initLeaflet(); this._bindEvents();
    this._cb?.addLog?.('Real Map Mode siap.','success');
    this._cb?.setStatus?.('REAL MAP READY');
  }

  stop()    { this._stopFlag=true; }

  clear() {
    this._stopFlag=true;
    this._clearVis(); this._clearRoute(); this._clearMarkers();
    this._clearFreeGrid();
    this._originCoords=null; this._destCoords=null;
    this._nodes=[]; this._graph=null; this._routeReady=false;
    this._freeMode=false;
    this._clickMode=null; this._results={};
    this._updateCoordDisplay('origin',null); this._updateCoordDisplay('dest',null);
    this._setMapStatus('Klik SET ORIGIN dan SET DEST untuk memilih titik.');
    this._syncButtons();
    this._cb?.clearStats?.(); this._cb?.clearComparisonTable?.();
    this._cb?.addLog?.('Map dibersihkan.','info');
  }

  destroy() { this._stopFlag=true; if(this._map){this._map.remove();this._map=null;} }
  invalidateSize() { this._map?.invalidateSize({animate:false}); }

  // ─── BUILD UI ────────────────────────────────────────────────

  _buildUI() {
    this._container.innerHTML = `
      <div class="rmap-layout">
        <aside class="sidebar sidebar-left">
          <div class="sidebar-block">
            <h2 class="sidebar-heading"><span class="heading-line"></span>LOKASI</h2>
            <div class="rmap-search-group">
              <label class="rmap-label">ASAL</label>
              <div class="rmap-input-row">
                <input type="text" id="rmap-search-origin" class="rmap-input" placeholder="Cari atau klik peta…" autocomplete="off"/>
                <button class="btn-icon-sq" id="rmap-search-origin-btn">⌕</button>
              </div>
              <div class="rmap-coord-display" id="rmap-coord-origin">—</div>
              <button class="btn btn-ghost rmap-pick-btn" id="rmap-pick-origin">
                <span class="btn-icon">✦</span><span class="btn-label">SET ORIGIN</span>
              </button>
            </div>
            <div class="rmap-search-group" style="margin-top:12px">
              <label class="rmap-label">TUJUAN</label>
              <div class="rmap-input-row">
                <input type="text" id="rmap-search-dest" class="rmap-input" placeholder="Cari atau klik peta…" autocomplete="off"/>
                <button class="btn-icon-sq" id="rmap-search-dest-btn">⌕</button>
              </div>
              <div class="rmap-coord-display" id="rmap-coord-dest">—</div>
              <button class="btn btn-ghost rmap-pick-btn" id="rmap-pick-dest">
                <span class="btn-icon">◎</span><span class="btn-label">SET DESTINATION</span>
              </button>
            </div>
            <button class="btn btn-ghost" id="rmap-btn-random" style="
              width:100%;margin-top:12px;
              border-color:rgba(124,77,255,0.6);color:#b388ff;
              letter-spacing:1.5px;font-size:10px
            ">
              <span class="btn-icon">⚄</span><span class="btn-label">RANDOMIZE LOKASI</span>
            </button>
          </div>

          <div class="sidebar-block">
            <h2 class="sidebar-heading"><span class="heading-line"></span>ALGORITHM</h2>
            <div class="algo-selector" role="group">
              <label class="algo-card active" data-algo="astar" id="rmap-algo-astar">
                <input type="radio" name="rmap-algorithm" value="astar" checked/>
                <span class="algo-name">A<sup>*</sup></span>
                <span class="algo-desc">Heuristic optimal</span>
                <span class="algo-badge">RECOMMENDED</span>
              </label>
              <label class="algo-card" data-algo="dijkstra" id="rmap-algo-dijkstra">
                <input type="radio" name="rmap-algorithm" value="dijkstra"/>
                <span class="algo-name">Dijkstra</span>
                <span class="algo-desc">Guaranteed shortest</span>
              </label>
              <label class="algo-card" data-algo="bfs" id="rmap-algo-bfs">
                <input type="radio" name="rmap-algorithm" value="bfs"/>
                <span class="algo-name">BFS</span>
                <span class="algo-desc">Unweighted uniform</span>
              </label>
            </div>
          </div>

          <div class="sidebar-block">
            <h2 class="sidebar-heading"><span class="heading-line"></span>CONTROLS</h2>
            <div id="rmap-phase-badge" style="
              font-size:9px;letter-spacing:1px;color:#00e5ff;margin-bottom:8px;
              padding:4px 8px;border:1px solid rgba(0,229,255,0.3);border-radius:4px;
              text-align:center;background:rgba(0,229,255,0.05)
            ">PHASE 1 — SET POINTS</div>
            <div class="control-buttons">
              <button class="btn btn-primary"   id="rmap-btn-route"      disabled>
                <span class="btn-icon">⇌</span><span class="btn-label">FIND ROUTE</span><span class="btn-glow"></span>
              </button>
              <button class="btn btn-ghost"     id="rmap-btn-free"       disabled
                style="border-color:rgba(255,111,0,0.6);color:#ff9100">
                <span class="btn-icon">⊞</span><span class="btn-label">FREE EXPLORE</span>
              </button>
              <button class="btn btn-secondary" id="rmap-btn-run"        disabled>
                <span class="btn-icon">▶</span><span class="btn-label">RUN ALGO</span>
              </button>
              <button class="btn btn-ghost"     id="rmap-btn-reset-algo" disabled>
                <span class="btn-icon">↺</span><span class="btn-label">RESET ALGO</span>
              </button>
              <button class="btn btn-ghost"     id="rmap-btn-clear">
                <span class="btn-icon">✕</span><span class="btn-label">CLEAR ALL</span>
              </button>
            </div>
            <div id="rmap-phase-hint" style="margin-top:10px;font-size:9px;color:rgba(200,220,240,0.6);line-height:1.5">
              Pilih titik asal dan tujuan terlebih dahulu.
            </div>
          </div>

          <div class="sidebar-block">
            <h2 class="sidebar-heading"><span class="heading-line"></span>SPEED</h2>
            <div class="speed-control">
              <span class="speed-label">SLOW</span>
              <input type="range" id="rmap-speed" min="1" max="5" value="3" class="slider"/>
              <span class="speed-label">FAST</span>
            </div>
            <div class="speed-value" id="rmap-speed-display">NORMAL</div>
          </div>

        </aside>

        <div class="rmap-center">
          <div class="rmap-status-bar" id="rmap-status-bar">Klik SET ORIGIN untuk memilih titik asal.</div>
          <div class="rmap-map-wrap">
            <div id="rmap-leaflet" class="rmap-leaflet-container"></div>
          </div>
        </div>

        <aside class="sidebar sidebar-right">
          <div class="sidebar-block">
            <h2 class="sidebar-heading"><span class="heading-line"></span>ROUTE INFO</h2>
            <div class="stats-grid">
              <div class="stat-card">
                <span class="stat-label">DISTANCE</span>
                <span class="stat-value" id="rmap-val-dist">—</span>
                <span class="stat-unit">km</span>
              </div>
              <div class="stat-card">
                <span class="stat-label">EST. TIME</span>
                <span class="stat-value" id="rmap-val-dur">—</span>
                <span class="stat-unit">min</span>
              </div>
              <div class="stat-card stat-wide">
                <span class="stat-label">ROUTING SERVICE</span>
                <span class="stat-value mono" id="rmap-val-service" style="font-size:9px">—</span>
              </div>
              <div class="stat-card stat-wide">
                <span class="stat-label">RIBBON GRAPH</span>
                <span class="stat-value" id="rmap-val-graphinfo" style="font-size:9px">—</span>
              </div>
            </div>
          </div>

          <div class="sidebar-block">
            <h2 class="sidebar-heading"><span class="heading-line"></span>STATISTICS</h2>
            <div class="stats-grid">
              <div class="stat-card">
                <span class="stat-label">ALGORITHM</span>
                <span class="stat-value" id="rmap-val-algo">—</span>
              </div>
              <div class="stat-card">
                <span class="stat-label">EXEC TIME</span>
                <span class="stat-value" id="rmap-val-time">—</span>
                <span class="stat-unit">ms</span>
              </div>
              <div class="stat-card">
                <span class="stat-label">NODES EXPLORED</span>
                <span class="stat-value" id="rmap-val-nodes">—</span>
              </div>
              <div class="stat-card">
                <span class="stat-label">PATH LENGTH</span>
                <span class="stat-value" id="rmap-val-path">—</span>
                <span class="stat-unit">nodes</span>
              </div>
            </div>
          </div>

          <div class="sidebar-block">
            <h2 class="sidebar-heading"><span class="heading-line"></span>COMPARISON TABLE</h2>
            <div class="table-wrapper">
              <table class="comparison-table">
                <thead><tr><th>Algo</th><th>Nodes</th><th>Path</th><th>Time</th></tr></thead>
                <tbody id="rmap-comparison-tbody">
                  <tr class="empty-row"><td colspan="4">Run algorithms to compare</td></tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="sidebar-block">
            <h2 class="sidebar-heading"><span class="heading-line"></span>MAP LOG</h2>
            <div class="log-terminal" id="rmap-log" aria-live="polite">
              <div class="log-line">
                <span class="log-time">00:00</span><span class="log-msg">Real Map Mode initialized.</span>
              </div>
            </div>
          </div>
        </aside>
      </div>
    `;

    this._mapContainer   = this._container.querySelector('#rmap-leaflet');
    this._searchOriginEl = this._container.querySelector('#rmap-search-origin');
    this._searchDestEl   = this._container.querySelector('#rmap-search-dest');
    this._btnPickOrigin  = this._container.querySelector('#rmap-pick-origin');
    this._btnPickDest    = this._container.querySelector('#rmap-pick-dest');
    this._btnFindRoute   = this._container.querySelector('#rmap-btn-route');
    this._btnFreeExplore = this._container.querySelector('#rmap-btn-free');
    this._btnRunAlgo     = this._container.querySelector('#rmap-btn-run');
    this._btnResetAlgo   = this._container.querySelector('#rmap-btn-reset-algo');
    this._btnClear       = this._container.querySelector('#rmap-btn-clear');
    this._btnRandom      = this._container.querySelector('#rmap-btn-random');
    this._statusBar      = this._container.querySelector('#rmap-status-bar');
    this._coordOriginEl  = this._container.querySelector('#rmap-coord-origin');
    this._coordDestEl    = this._container.querySelector('#rmap-coord-dest');
    this._logEl          = this._container.querySelector('#rmap-log');
    this._speedSlider    = this._container.querySelector('#rmap-speed');
    this._speedDisplay   = this._container.querySelector('#rmap-speed-display');
    this._phaseBadge     = this._container.querySelector('#rmap-phase-badge');
    this._phaseHint      = this._container.querySelector('#rmap-phase-hint');
  }

  // ─── LEAFLET ─────────────────────────────────────────────────

  _initLeaflet() {
    if (!window.L) { this._setMapStatus('ERROR: Leaflet tidak tersedia.'); return; }
    this._map = L.map(this._mapContainer, {
      center:[MAP_CONFIG.DEFAULT_CENTER.lat, MAP_CONFIG.DEFAULT_CENTER.lng],
      zoom:MAP_CONFIG.DEFAULT_ZOOM, zoomControl:true, attributionControl:false,
    });
    L.tileLayer(MAP_CONFIG.OSM_TILE_URL,{maxZoom:19}).addTo(this._map);
    L.control.attribution({position:'bottomright'}).addTo(this._map);
    this._map.on('click', e => this._onMapClick(e.latlng.lat, e.latlng.lng));
    this._map.whenReady(() => setTimeout(()=>this._map?.invalidateSize({animate:false}),100));
  }

  // ─── EVENTS ──────────────────────────────────────────────────

  _bindEvents() {
    this._btnPickOrigin.addEventListener('click', ()=>this._startPick('origin'));
    this._btnPickDest.addEventListener('click',   ()=>this._startPick('destination'));
    this._container.querySelector('#rmap-search-origin-btn')
      .addEventListener('click', ()=>this._searchAndSet(this._searchOriginEl.value,'origin'));
    this._container.querySelector('#rmap-search-dest-btn')
      .addEventListener('click', ()=>this._searchAndSet(this._searchDestEl.value,'destination'));
    this._searchOriginEl.addEventListener('keydown',e=>{if(e.key==='Enter')this._searchAndSet(this._searchOriginEl.value,'origin');});
    this._searchDestEl.addEventListener('keydown',e=>{if(e.key==='Enter')this._searchAndSet(this._searchDestEl.value,'destination');});
    this._btnFindRoute.addEventListener('click',  ()=>this._findRoute());
    this._btnFreeExplore.addEventListener('click', ()=>this._buildFreeExplore());
    this._btnRunAlgo.addEventListener('click',    ()=>this._runAlgorithm());
    this._btnResetAlgo.addEventListener('click',  ()=>this._resetAlgo());
    this._btnClear.addEventListener('click',      ()=>this.clear());
    this._btnRandom.addEventListener('click',     ()=>this._randomizeLocations());
    this._container.querySelectorAll('.algo-card[id^="rmap-algo"]').forEach(card=>{
      card.addEventListener('click',()=>{
        if (this._isRunning) return;
        this._container.querySelectorAll('.algo-card[id^="rmap-algo"]').forEach(c=>c.classList.toggle('active',c===card));
        this._addLog(`Algoritma: ${card.dataset.algo.toUpperCase()}`,'');
      });
    });
    this._speedSlider.addEventListener('input',()=>{
      const v=+this._speedSlider.value;
      this._speedDisplay.textContent=['VERY SLOW','SLOW','NORMAL','FAST','BLAZING'][v-1];
      this._speedSlider.style.setProperty('--pct',((v-1)/4*100)+'%');
    });
    this._speedSlider.dispatchEvent(new Event('input'));
  }

  // ─── PICK MODE ───────────────────────────────────────────────

  _startPick(type) {
    if (this._routeReady){this._addLog('CLEAR ALL dulu untuk ganti titik.','warn');return;}
    this._clickMode=type;
    this._setMapStatus(`✦ Klik peta untuk memilih titik ${type==='origin'?'ASAL':'TUJUAN'}.`);
    this._mapContainer.style.cursor='crosshair';
    this._btnPickOrigin.classList.toggle('active-pick',type==='origin');
    this._btnPickDest.classList.toggle('active-pick',  type==='destination');
  }

  async _onMapClick(lat, lng) {
    if (!this._clickMode) return;
    const type=this._clickMode; this._clickMode=null;
    this._mapContainer.style.cursor='';
    this._btnPickOrigin.classList.remove('active-pick');
    this._btnPickDest.classList.remove('active-pick');
    this._placeMarker(type,lat,lng);
    let name=`${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    try{const r=await reverseGeocode(lat,lng);name=r.displayName;}catch(_){}
    this._updateCoordDisplay(type,{lat,lng,name});
    if(type==='origin'){this._originCoords={lat,lng};if(this._searchOriginEl)this._searchOriginEl.value=name.split(',')[0];}
    else               {this._destCoords  ={lat,lng};if(this._searchDestEl)  this._searchDestEl.value  =name.split(',')[0];}
    this._addLog(`Titik ${type==='origin'?'asal':'tujuan'}: ${name.split(',').slice(0,2).join(', ')}`,'success');
    this._syncButtons();
    if (this._originCoords&&this._destCoords) this._setMapStatus('Kedua titik dipilih. Tekan FIND ROUTE →');
    else this._setMapStatus(type==='origin'?'Asal dipilih. Pilih DESTINATION.':'Tujuan dipilih. Pilih ORIGIN.');
  }

  // ─── GEOCODE ─────────────────────────────────────────────────

  async _searchAndSet(query, type) {
    if (!query?.trim()) return;
    if (this._routeReady){this._addLog('CLEAR ALL dulu untuk ganti lokasi.','warn');return;}
    try {
      const results=await geocode(query,{limit:1});
      if (!results.length){this._addLog(`"${query}" tidak ditemukan.`,'warn');return;}
      const {lat,lng,displayName}=results[0];
      this._placeMarker(type,lat,lng);
      this._updateCoordDisplay(type,{lat,lng,name:displayName});
      if(type==='origin'){this._originCoords={lat,lng};this._searchOriginEl.value=displayName.split(',')[0];}
      else               {this._destCoords  ={lat,lng};this._searchDestEl.value  =displayName.split(',')[0];}
      this._map.setView([lat,lng],14,{animate:true});
      this._addLog(`Ditemukan: ${displayName.split(',').slice(0,2).join(', ')}`,'success');
      this._syncButtons();
    } catch(err){this._addLog(`Geocode error: ${err.message}`,'error');}
  }

  // ─── RANDOMIZE ───────────────────────────────────────────────

  static get ROAD_POINTS_TANJUNGPINANG() {
    return [
      { lat: 0.91869, lng: 104.44286, label:'Jl. Merdeka (Pusat)' },
      { lat: 0.92120, lng: 104.44510, label:'Jl. Hang Tuah' },
      { lat: 0.92340, lng: 104.44720, label:'Jl. Teuku Umar' },
      { lat: 0.91650, lng: 104.44050, label:'Jl. Basuki Rahmat' },
      { lat: 0.91480, lng: 104.43780, label:'Jl. D.I. Panjaitan' },
      { lat: 0.92010, lng: 104.43620, label:'Jl. Agus Salim' },
      { lat: 0.92560, lng: 104.44180, label:'Jl. Raja Ali Haji' },
      { lat: 0.91200, lng: 104.44500, label:'Jl. Pos (Pelabuhan)' },
      { lat: 0.91050, lng: 104.44800, label:'Jl. Gambir' },
      { lat: 0.92780, lng: 104.43900, label:'Jl. Hang Jebat' },
      { lat: 0.92900, lng: 104.43200, label:'Simpang Batu 6' },
      { lat: 0.93400, lng: 104.43000, label:'Jl. Brigjen Katamso Barat' },
      { lat: 0.93750, lng: 104.42600, label:'Jl. Pemuda (Bintan Plaza)' },
      { lat: 0.94100, lng: 104.42250, label:'Jl. WR Supratman' },
      { lat: 0.93100, lng: 104.42800, label:'Jl. Gatot Subroto' },
      { lat: 0.92700, lng: 104.42500, label:'Jl. Tambak' },
      { lat: 0.94500, lng: 104.41900, label:'Jl. Kartini (Batu 7)' },
      { lat: 0.95050, lng: 104.41500, label:'Simpang Batu 8' },
      { lat: 0.91800, lng: 104.46200, label:'Jl. Senggarang Besar' },
      { lat: 0.92200, lng: 104.46800, label:'Jl. Senggarang (tengah)' },
      { lat: 0.90900, lng: 104.45900, label:'Jl. Ir. Sutami' },
      { lat: 0.90500, lng: 104.46500, label:'Jl. Wiratno' },
      { lat: 0.91300, lng: 104.47100, label:'Jl. Riau (Timur)' },
      { lat: 0.93200, lng: 104.45100, label:'Jl. Bukit Bestari' },
      { lat: 0.93700, lng: 104.44700, label:'Jl. Pramuka' },
      { lat: 0.94200, lng: 104.44200, label:'Jl. Hang Lekir' },
      { lat: 0.93500, lng: 104.45600, label:'Jl. Yos Sudarso Baru' },
      { lat: 0.94700, lng: 104.43500, label:'Jl. Sriwijaya' },
      { lat: 0.94900, lng: 104.44000, label:'Perum Bukit Indah' },
      { lat: 0.95800, lng: 104.43200, label:'Jl. Lintas Barat Km 9' },
      { lat: 0.96400, lng: 104.43000, label:'Jl. Lintas Barat Km 10' },
      { lat: 0.97100, lng: 104.42700, label:'Jl. Lintas Barat Km 11' },
      { lat: 0.95300, lng: 104.44800, label:'Jl. Ahmad Yani (Km 8)' },
      { lat: 0.96000, lng: 104.45200, label:'Jl. Ahmad Yani (Km 9)' },
      { lat: 0.96700, lng: 104.45700, label:'Jl. Ahmad Yani (Km 10)' },
    ];
  }

  async _randomizeLocations() {
    if (this._routeReady) { this._addLog('CLEAR ALL dulu sebelum randomize.','warn'); return; }
    if (this._btnRandom)  this._btnRandom.disabled = true;

    this._clearMarkers(); this._clearVis(); this._clearRoute();
    this._originCoords=null; this._destCoords=null;
    this._nodes=[]; this._graph=null; this._routeReady=false; this._freeMode=false;
    this._updateCoordDisplay('origin',null); this._updateCoordDisplay('dest',null);
    this._syncButtons();

    this._addLog('🎲 Randomize lokasi di Tanjungpinang…', 'info');
    this._setMapStatus('Memilih titik random di jalan Tanjungpinang…');

    const pool = RealMapMode.ROAD_POINTS_TANJUNGPINANG;

    let iA, iB, A, B, dist = 0;
    for (let attempt = 0; attempt < 50; attempt++) {
      iA = Math.floor(Math.random() * pool.length);
      do { iB = Math.floor(Math.random() * pool.length); } while (iB === iA);
      A = pool[iA]; B = pool[iB];
      dist = haversine([A.lat, A.lng], [B.lat, B.lng]);
      if (dist >= 500) break;
    }

    const jitter = () => (Math.random() - 0.5) * 0.0009; 
    const pA = { lat: A.lat + jitter(), lng: A.lng + jitter() };
    const pB = { lat: B.lat + jitter(), lng: B.lng + jitter() };

    this._originCoords = pA;
    this._placeMarker('origin', pA.lat, pA.lng);
    let nameA = A.label;
    try { const r = await reverseGeocode(pA.lat, pA.lng); nameA = r.displayName; } catch(_) {}
    this._updateCoordDisplay('origin', { lat:pA.lat, lng:pA.lng, name:nameA });
    if (this._searchOriginEl) this._searchOriginEl.value = nameA.split(',')[0];
    this._addLog(`✦ Asal: ${nameA.split(',').slice(0,2).join(', ')}`, 'success');

    this._destCoords = pB;
    this._placeMarker('destination', pB.lat, pB.lng);
    let nameB = B.label;
    try { const r = await reverseGeocode(pB.lat, pB.lng); nameB = r.displayName; } catch(_) {}
    this._updateCoordDisplay('dest', { lat:pB.lat, lng:pB.lng, name:nameB });
    if (this._searchDestEl) this._searchDestEl.value = nameB.split(',')[0];
    this._addLog(`◎ Tujuan: ${nameB.split(',').slice(0,2).join(', ')}`, 'success');

    if (this._map) {
      const bounds = L.latLngBounds([pA.lat,pA.lng],[pB.lat,pB.lng]);
      this._map.fitBounds(bounds, { padding:[70,70], maxZoom:15, animate:true });
    }

    this._addLog(`↔ Jarak lurus ~${(dist/1000).toFixed(2)} km`, 'info');
    this._setMapStatus('Randomize selesai. Tekan FIND ROUTE atau FREE EXPLORE →');
    this._syncButtons();
    if (this._btnRandom) this._btnRandom.disabled = false;
  }

  // ─── PENGAMBILAN RUTE GOOGLE MAPS ──────────────────────────────
  
  _fetchGoogleRoute(origin, dest) {
    return new Promise((resolve, reject) => {
      const service = new window.google.maps.DirectionsService();
      service.route({
        origin: new window.google.maps.LatLng(origin.lat, origin.lng),
        destination: new window.google.maps.LatLng(dest.lat, dest.lng),
        travelMode: window.google.maps.TravelMode.DRIVING
      }, (response, status) => {
        if (status === 'OK') {
          const route = response.routes[0];
          const path = route.overview_path;
          const coords = path.map(p => [p.lat(), p.lng()]);

          let distM = 0, durS = 0;
          route.legs.forEach(leg => {
            distM += leg.distance.value;
            durS += leg.duration.value;
          });

          resolve({
            coordinates: coords,
            distanceKm: (distM / 1000).toFixed(2),
            durationMin: Math.round(durS / 60)
          });
        } else {
          reject(new Error(status));
        }
      });
    });
  }

  // ─── LOGIKA FALLBACK FIND ROUTE ──────────────────────────────

  async _findRoute() {
    if (!this._originCoords||!this._destCoords) return;
    this._clearVis(); this._clearRoute();
    this._nodes=[]; this._graph=null; this._routeReady=false;
    this._syncButtons(); this._cb?.clearStats?.();
    this._setMapStatus('Memuat rute...');
    this._cb?.setStatus?.('ROUTING…');

    let result = null;
    let serviceName = '';

    try {
      // 1. Coba Google Maps terlebih dahulu jika API terdeteksi
      if (window.google && window.google.maps && window.google.maps.DirectionsService) {
        this._addLog('Mencoba Google Maps Directions API...', 'info');
        result = await this._fetchGoogleRoute(this._originCoords, this._destCoords);
        serviceName = 'Google Maps DirectionsService';
      } else {
        throw new Error('Google Maps API tidak terdeteksi.');
      }
    } catch (err) {
      // 2. Fallback otomatis ke OSRM
      this._addLog(`${err.message} Fallback ke OSRM (Leaflet)...`, 'warn');
      try {
        result = await osrmRoute(this._originCoords, this._destCoords);
        serviceName = 'OSRM (OpenStreetMap)';
      } catch (osrmErr) {
        this._addLog(`Gagal memuat rute: ${osrmErr.message}`, 'error');
        this._setMapStatus(`Gagal: ${osrmErr.message}`);
        this._cb?.setStatus?.('ROUTE ERROR');
        this._syncButtons();
        return;
      }
    }

    // Melanjutkan *Ribbon Graph Builder* dengan data koordinat (entah itu GMaps atau OSRM)
    this._routeLayer = L.polyline(result.coordinates,{
      color:COLOR.OSRM_LINE, weight:4, opacity:0.35, dashArray:'6 4',
    }).addTo(this._map);
    this._map.fitBounds(this._routeLayer.getBounds(),{padding:[50,50]});

    const sampled = samplePolyline(result.coordinates, SAMPLE_COUNT);
    const { nodes, graph, startIdx, endIdx } = buildRibbonGraph(sampled);

    this._nodes    = nodes;
    this._graph    = graph;
    this._startIdx = startIdx;
    this._endIdx   = endIdx;

    this._renderIdleNodes();

    this._setVal('rmap-val-dist',      result.distanceKm);
    this._setVal('rmap-val-dur',       result.durationMin);
    this._setVal('rmap-val-service',   serviceName);
    this._setVal('rmap-val-graphinfo', `${nodes.length} node · ${LANE_COUNT} lanes · ${SAMPLE_COUNT} steps`);

    this._routeReady=true; this._syncButtons();
    const msg=`Rute: ${result.distanceKm}km · ${result.durationMin}min · Ribbon graph: ${nodes.length} node (${SAMPLE_COUNT}×${LANE_COUNT})`;
    this._setMapStatus(`${msg} → Pilih algo, tekan RUN ALGO →`);
    this._addLog(msg,'success');
    this._addLog(`Ribbon graph siap. Algoritma akan menyebar di ${LANE_COUNT} lajur. (LANE_OFFSET = ${LANE_OFFSET}m)`,'info');
    this._cb?.setStatus?.('ROUTE READY');
  }

  // ─── FREE EXPLORE ────────────────────────────────────────────

  async _buildFreeExplore() {
    if (!this._originCoords || !this._destCoords) return;
    if (this._routeReady) {
      this._addLog('CLEAR ALL dulu untuk ganti mode.', 'warn'); return;
    }
    this._clearVis(); this._clearFreeGrid();
    this._nodes=[]; this._graph=null; this._freeMode=true;
    this._cb?.clearStats?.();
    this._setMapStatus('⏳ Mengunduh jaringan jalan dari OpenStreetMap…');
    this._addLog('Query Overpass API untuk data jalan OSM…', 'info');
    this._cb?.setStatus?.('LOADING OSM ROADS…');
    this._syncButtons();

    try {
      const { nodes, graph, startIdx, endIdx, wayLines } =
        await buildOsmRoadGraph(this._originCoords, this._destCoords);

      this._nodes    = nodes;
      this._graph    = graph;
      this._startIdx = startIdx;
      this._endIdx   = endIdx;

      this._drawOsmRoads(wayLines);

      const lats = nodes.map(n=>n[0]), lngs = nodes.map(n=>n[1]);
      this._map.fitBounds([
        [Math.min(...lats), Math.min(...lngs)],
        [Math.max(...lats), Math.max(...lngs)]
      ], {padding:[30,30]});

      this._renderIdleNodes();

      let edgeCount = 0;
      for (const adj of graph.values()) edgeCount += adj.length;

      this._setVal('rmap-val-service',   'OSM Road Graph (Overpass)');
      this._setVal('rmap-val-graphinfo', `${nodes.length} node · ${Math.round(edgeCount/2)} edge`);

      this._routeReady = true;
      this._syncButtons();

      const msg = `OSM Road Graph: ${nodes.length} node, ${Math.round(edgeCount/2)} edge dari ${wayLines.length} jalan.`;
      this._setMapStatus(`${msg} → Pilih algo, tekan RUN ALGO →`);
      this._addLog(msg, 'success');
      this._addLog('Algoritma akan menyebar di seluruh jaringan jalan nyata.', 'info');
      this._cb?.setStatus?.('OSM GRAPH READY');

    } catch (err) {
      this._freeMode = false;
      this._addLog(`OSM Graph error: ${err.message}`, 'error');
      this._setMapStatus(`Gagal: ${err.message}`);
      this._cb?.setStatus?.('OSM ERROR');
      this._syncButtons();
    }
  }

  _drawOsmRoads(wayLines) {
    const group = L.layerGroup();
    const lineOpts = { color:'rgba(255,140,0,0.35)', weight:1.5, interactive:false };
    for (const coords of wayLines) {
      if (coords.length >= 2) L.polyline(coords, lineOpts).addTo(group);
    }
    group.addTo(this._map);
    this._freeGridLayer = group;
  }

  _clearFreeGrid() {
    if (this._freeGridLayer) { this._map?.removeLayer(this._freeGridLayer); this._freeGridLayer=null; }
  }

  _resetAlgo() {
    if (this._isRunning) return;
    this._stopFlag=true;
    if (this._pathPolyline){this._map.removeLayer(this._pathPolyline);this._pathPolyline=null;}
    if (this._freeMode) {
      this._resetEdgeColors();
    } else {
      this._renderIdleNodes();
    }
    this._cb?.clearStats?.();
    const modeLabel = this._freeMode ? 'OSM road graph' : 'Ribbon graph';
    this._setMapStatus('Reset. Pilih algoritma → RUN ALGO →');
    this._addLog(`Visualisasi direset. ${modeLabel} masih aktif.`,'info');
    this._syncButtons();
  }

  // ─── RUN ALGORITHM ───────────────────────────────────────────

  async _runAlgorithm() {
    if (this._isRunning||!this._nodes.length||!this._graph||!this._routeReady) return;
    const algo  = this._getAlgo();
    const speed = +this._speedSlider.value;
    const delay = SPEED_DELAY[speed]??20;

    if (this._pathPolyline){this._map.removeLayer(this._pathPolyline);this._pathPolyline=null;}
    this._renderIdleNodes();

    this._isRunning=true; this._stopFlag=false;
    this._cb?.setRunning?.(true); this._cb?.setStatus?.('RUNNING…');
    const modeLabel = this._freeMode ? 'free graph' : 'ribbon graph';
    this._setMapStatus(`▶ ${algo.toUpperCase()} menjelajah ${modeLabel}…`);
    this._addLog(`[${algo.toUpperCase()}] Mulai dari node ${this._startIdx} → ${this._endIdx}`,'info');
    this._syncButtons();

    const t0=performance.now();
    const gen = algo==='astar'    ? astarGen(this._graph,this._nodes,this._startIdx,this._endIdx)
              : algo==='dijkstra' ? dijkstraGen(this._graph,this._nodes,this._startIdx,this._endIdx)
              :                     bfsGen(this._graph,this._nodes,this._startIdx,this._endIdx);

    let nodesExplored=0, finalPath=[], found=false;

    while (true) {
      if (this._stopFlag) break;
      const {value:step, done}=gen.next();
      if (done) break;

      if (step.type==='exploring') {
        nodesExplored=step.nodesExplored;

        if (this._freeMode) {
          this._colorEdgesForNode(step.current, COLOR.VISITED, 2);
          for (const ni of step.newFrontier) {
            this._colorEdgesForNode(ni, COLOR.FRONTIER, 2.5);
          }
        } else {
          const mc=this._nodeMarkers[step.current];
          if (mc && step.current!==this._startIdx && step.current!==this._endIdx)
            mc.setStyle({fillColor:COLOR.VISITED, color:COLOR.VISITED, fillOpacity:0.85, radius:5});
          for (const ni of step.newFrontier) {
            const mf=this._nodeMarkers[ni];
            if (mf && ni!==this._startIdx && ni!==this._endIdx)
              mf.setStyle({fillColor:COLOR.FRONTIER, color:COLOR.FRONTIER, fillOpacity:1, radius:6});
          }
        }

        if (delay>0) await this._sleep(delay);

      } else if (step.type==='found') {
        nodesExplored=step.nodesExplored??nodesExplored;
        finalPath=step.path??[]; found=true;
        const {value:ret}=gen.next();
        if (ret) nodesExplored=ret.nodesExplored??nodesExplored;
        break;
      } else if (step.type==='no_path') {
        break;
      }
    }

    const execTime=+(performance.now()-t0).toFixed(2);

    if (found && finalPath.length>0) {
      this._drawFinalPath(finalPath);
      await this._animateCourier(finalPath, delay);
    }

    const algoLabel=algo==='astar'?'A*':algo[0].toUpperCase()+algo.slice(1);
    const pathLen=finalPath.length;

    this._setVal('rmap-val-algo',  algoLabel);
    this._setVal('rmap-val-time',  execTime);
    this._setVal('rmap-val-nodes', nodesExplored);
    this._setVal('rmap-val-path',  pathLen);

    this._cb?.updateStats?.({
      algo:algoLabel, time:execTime, nodes:nodesExplored, path:pathLen,
      timeComplex: algo==='bfs'?'O(V + E)':'O((V + E) log V)',
      spaceComplex:'O(V)',
    });

    this._results[algo]={algo:algoLabel,nodes:nodesExplored,path:pathLen,time:execTime};
    this._updateCompTable();

    const msg=found
      ? `✓ ${algoLabel}: ${nodesExplored} dijelajahi · ${pathLen} node path · ${execTime}ms`
      : `✗ ${algoLabel}: Jalur tidak ditemukan (${execTime}ms)`;
    this._addLog(msg, found?'success':'warn');
    this._setMapStatus(found?`✓ Path ditemukan! RESET ALGO untuk coba algo lain.`:`✗ Path tidak ditemukan.`);
    this._cb?.setStatus?.(found?'PATH FOUND':'NO PATH');

    this._isRunning=false; this._cb?.setRunning?.(false); this._syncButtons();
  }

  // ─── ANIMASI KURIR ───────────────────────────────────────────

  async _animateCourier(pathIndices, delay) {
    if (!pathIndices?.length||this._stopFlag) return;
    if (this._freeMode) return;
    const d=Math.max(delay,12);
    for (const idx of pathIndices) {
      if (this._stopFlag) break;
      const m=this._nodeMarkers[idx]; if (!m) continue;
      if (idx!==this._startIdx && idx!==this._endIdx) {
        m.setStyle({fillColor:COLOR.COURIER, color:COLOR.COURIER, fillOpacity:1, radius:8});
        await this._sleep(d);
        m.setStyle({fillColor:COLOR.PATH, color:COLOR.PATH, fillOpacity:1, radius:6});
      }
    }
  }

  // ─── RENDER NODES / EDGES ─────────────────────────────────────

  _renderIdleNodes() {
    this._clearNodeMarkers();
    if (this._freeMode) {
      this._renderIdleEdges();
    } else {
      this._renderRibbonNodes();
    }
  }

  _renderRibbonNodes() {
    this._nodes.forEach((coord, i) => {
      const isStart = i === this._startIdx, isEnd = i === this._endIdx;
      const m = L.circleMarker(coord, {
        radius:      isStart || isEnd ? 8 : 3,
        color:       isStart ? COLOR.ORIGIN : isEnd ? COLOR.DESTINATION : COLOR.NODE_IDLE,
        fillColor:   isStart ? COLOR.ORIGIN : isEnd ? COLOR.DESTINATION : COLOR.NODE_IDLE,
        fillOpacity: isStart || isEnd ? 1 : 0.5,
        weight:      isStart || isEnd ? 2.5 : 0.8,
      }).addTo(this._map);
      if (isStart) m.bindTooltip('START', { permanent: false, direction: 'top' });
      if (isEnd)   m.bindTooltip('END',   { permanent: false, direction: 'top' });
      this._nodeMarkers.push(m);
    });
  }

  _renderIdleEdges() {
    this._edgeList  = [];   
    this._edgeLines = [];   

    const seen = new Set();
    for (const [a, neighbors] of this._graph) {
      for (const { to: b } of neighbors) {
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        if (seen.has(key)) continue;
        seen.add(key);
        this._edgeList.push({ a, b });
        const pl = L.polyline([this._nodes[a], this._nodes[b]], {
          color:   COLOR.NODE_IDLE,
          weight:  1.5,
          opacity: 0.5,
          interactive: false,
        }).addTo(this._map);
        this._edgeLines.push(pl);
      }
    }

    const mS = L.circleMarker(this._nodes[this._startIdx], {
      radius: 10, color: COLOR.ORIGIN, fillColor: COLOR.ORIGIN, fillOpacity: 1, weight: 3,
    }).bindTooltip('START', { permanent: false, direction: 'top' }).addTo(this._map);
    const mE = L.circleMarker(this._nodes[this._endIdx], {
      radius: 10, color: COLOR.DESTINATION, fillColor: COLOR.DESTINATION, fillOpacity: 1, weight: 3,
    }).bindTooltip('END', { permanent: false, direction: 'top' }).addTo(this._map);
    
    this._nodeMarkers[this._startIdx] = mS;
    this._nodeMarkers[this._endIdx]   = mE;
  }

  _colorEdgesForNode(nodeIdx, edgeColor, edgeWeight) {
    if (!this._edgeLines || !this._edgeList) return;
    for (let i = 0; i < this._edgeList.length; i++) {
      const { a, b } = this._edgeList[i];
      if (a === nodeIdx || b === nodeIdx) {
        this._edgeLines[i].setStyle({ color: edgeColor, weight: edgeWeight, opacity: 0.9 });
      }
    }
  }

  _resetEdgeColors() {
    if (!this._edgeLines) return;
    for (const pl of this._edgeLines) {
      pl.setStyle({ color: COLOR.NODE_IDLE, weight: 1.5, opacity: 0.5 });
    }
  }

  _colorPathEdges(pathIndices) {
    if (!this._edgeLines || !this._edgeList) return;
    const pathSet = new Set(pathIndices);
    for (let i = 0; i < this._edgeList.length; i++) {
      const { a, b } = this._edgeList[i];
      if (pathSet.has(a) && pathSet.has(b)) {
        this._edgeLines[i].setStyle({ color: COLOR.PATH, weight: 5, opacity: 1 });
      }
    }
  }

  _drawFinalPath(pathIndices) {
    const coords=pathIndices.map(i=>this._nodes[i]);
    if (this._pathPolyline) this._map.removeLayer(this._pathPolyline);
    this._pathPolyline=L.polyline(coords,{color:COLOR.PATH,weight:5,opacity:0.95}).addTo(this._map);
    if (this._freeMode) {
      this._colorPathEdges(pathIndices);
    } else {
      pathIndices.forEach(i=>{
        const m=this._nodeMarkers[i];
        if (m&&i!==this._startIdx&&i!==this._endIdx)
          m.setStyle({fillColor:COLOR.PATH,color:COLOR.PATH,fillOpacity:1,radius:6});
      });
    }
  }

  // ─── MARKER ──────────────────────────────────────────────────

  _placeMarker(type,lat,lng) {
    const color=type==='origin'?COLOR.ORIGIN:COLOR.DESTINATION;
    const label=type==='origin'?'ORIGIN':'DESTINATION';
    if (type==='origin'){
      if(this._originMarker)this._map.removeLayer(this._originMarker);
      this._originMarker=L.circleMarker([lat,lng],{radius:10,color,fillColor:color,fillOpacity:1,weight:3})
        .bindTooltip(label,{permanent:false,direction:'top'}).addTo(this._map);
    } else {
      if(this._destMarker)this._map.removeLayer(this._destMarker);
      this._destMarker=L.circleMarker([lat,lng],{radius:10,color,fillColor:color,fillOpacity:1,weight:3})
        .bindTooltip(label,{permanent:false,direction:'top'}).addTo(this._map);
    }
  }

  _clearMarkers(){
    if(this._originMarker){this._map?.removeLayer(this._originMarker);this._originMarker=null;}
    if(this._destMarker)  {this._map?.removeLayer(this._destMarker);  this._destMarker=null;}
  }

  _clearRoute() { if(this._routeLayer){this._map?.removeLayer(this._routeLayer);this._routeLayer=null;} }
  
  _clearNodeMarkers(){
    this._nodeMarkers.forEach(m=>{ if(m) this._map?.removeLayer(m); });
    this._nodeMarkers=[];
    if (this._edgeLines) {
      this._edgeLines.forEach(pl=>{ if(pl) this._map?.removeLayer(pl); });
    }
    this._edgeLines=[]; this._edgeList=[];
  }
  
  _clearVis(){
    if(this._pathPolyline){this._map?.removeLayer(this._pathPolyline);this._pathPolyline=null;}
    this._clearNodeMarkers();
  }

  // ─── COMPARISON TABLE ────────────────────────────────────────

  _updateCompTable() {
    const tbody=this._container.querySelector('#rmap-comparison-tbody');
    if (!tbody) return;
    tbody.innerHTML='';
    const entries=Object.values(this._results);
    if (!entries.length){tbody.innerHTML='<tr class="empty-row"><td colspan="4">Run algorithms to compare</td></tr>';return;}
    entries.forEach(r=>{
      const tr=document.createElement('tr');
      tr.innerHTML=`<td>${r.algo}</td><td>${r.nodes}</td><td>${r.path}</td><td>${r.time}ms</td>`;
      tbody.appendChild(tr);
    });
    this._cb?.updateComparisonTable?.(entries[entries.length-1]);
  }

  // ─── BUTTON STATE ────────────────────────────────────────────

  _syncButtons() {
    const both=!!(this._originCoords&&this._destCoords);
    const ready=this._routeReady, running=this._isRunning;
    this._btnFindRoute.disabled    = !both||running||ready;
    this._btnFreeExplore.disabled  = !both||running||ready;
    this._btnRunAlgo.disabled      = !ready||running;
    this._btnResetAlgo.disabled    = !ready||running;
    if (!both)         {
      this._setBadge('PHASE 1 — SET POINTS','#00e5ff');
      this._setHint('Pilih titik asal dan tujuan.');
    } else if (!ready) {
      this._setBadge('PHASE 2 — CHOOSE MODE','#ffd600');
      this._setHint('FIND ROUTE: ikuti satu jalur OSRM (ribbon). FREE EXPLORE: ambil semua jalan OSM di area, algo bebas menyebar ke mana saja.');
    } else if (running) {
      this._setBadge('PHASE 3 — RUNNING…', '#ff6f00');
      this._setHint('Algoritma sedang berjalan…');
    } else {
      const modeLabel = this._freeMode ? 'FREE GRAPH' : 'RIBBON GRAPH';
      this._setBadge(`PHASE 3 — ${modeLabel} READY`, '#00e676');
      this._setHint(`Mode: ${modeLabel}. Pilih algoritma → RUN ALGO. Ganti algo + RESET ALGO tanpa build ulang.`);
    }
  }

  _setBadge(text,color){if(this._phaseBadge){this._phaseBadge.textContent=text;this._phaseBadge.style.color=color;this._phaseBadge.style.borderColor=color;}}
  _setHint(text){if(this._phaseHint)this._phaseHint.textContent=text;}

  // ─── UTIL ────────────────────────────────────────────────────

  _getAlgo(){return this._container.querySelector('input[name="rmap-algorithm"]:checked')?.value??'astar';}
  _setMapStatus(t){if(this._statusBar)this._statusBar.textContent=t;}
  _updateCoordDisplay(type,data){
    const el=type==='origin'?this._coordOriginEl:this._coordDestEl; if(!el)return;
    el.textContent=data?`${data.lat.toFixed(5)}, ${data.lng.toFixed(5)}`:'—';
    el.title=data?.name??'';
  }
  _setVal(id,val){const el=this._container.querySelector(`#${id}`);if(el)el.textContent=val??'—';}
  _addLog(msg,type=''){
    if(!this._logEl)return;
    const time=new Date().toTimeString().slice(0,5);
    const line=document.createElement('div');
    line.className=`log-line${type?' log-'+type:''}`;
    line.innerHTML=`<span class="log-time">${time}</span><span class="log-msg">${msg}</span>`;
    this._logEl.appendChild(line);
    this._logEl.scrollTop=this._logEl.scrollHeight;
    while(this._logEl.children.length>60)this._logEl.removeChild(this._logEl.firstChild);
    this._cb?.addLog?.(msg,type);
  }
  _sleep(ms){return new Promise(r=>setTimeout(r,ms));}
}

export default RealMapMode;