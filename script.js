/**
 * script.js — Smart Courier Pathfinding Visualizer
 */

import { ManualMode } from './modes/manual-mode.js';
import { RealMapMode } from './modes/real-map-mode.js';

const SPEED_LABELS = ['VERY SLOW', 'SLOW', 'NORMAL', 'FAST', 'BLAZING'];

const appState = {
  mode:      'manual',
  algorithm: 'astar',
  speed:     3,
  isRunning: false,
  realMapInitialized: false,
};

const canvas    = document.getElementById('grid-canvas');
const ctx       = canvas.getContext('2d');
const logEl     = document.getElementById('log-terminal');
const statusEl  = document.getElementById('system-status');
const overlayEl = document.getElementById('overlay-text');

// ─── RealMapMode instance (hoisted) ──────────────────────────────
let realMapMode = null;

// ─── Callbacks (defined before use) ──────────────────────────────

function updateStats(stats) {
  const map = {
    'val-algo':       stats.algo        ?? '—',
    'val-time':       stats.time        ?? '—',
    'val-nodes':      stats.nodes       ?? '—',
    'val-path':       stats.path        ?? '—',
    'val-complexity': stats.timeComplex  ?? '—',
    'val-space':      stats.spaceComplex ?? '—',
  };
  for (const [id, val] of Object.entries(map)) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.textContent = val;
    const card = el.closest('.stat-card');
    if (card) {
      card.classList.remove('updating');
      void card.offsetWidth;
      card.classList.add('updating');
    }
  }
}

function clearStats() {
  ['val-algo','val-time','val-nodes','val-path','val-complexity','val-space']
    .forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = '—';
    });
}

function updateComparisonTable(result) {
  const tbody   = document.getElementById('comparison-tbody');
  const algoKey = result.algo.toLowerCase().replace(/[^a-z]/g, '');
  tbody.querySelector('.empty-row')?.remove();
  let row = tbody.querySelector(`.row-${algoKey}`);
  if (!row) {
    row = document.createElement('tr');
    row.className = `row-${algoKey}`;
    tbody.appendChild(row);
  }
  row.innerHTML = `
    <td>${result.algo}</td>
    <td>${result.nodes ?? '—'}</td>
    <td>${result.path  ?? '—'}</td>
    <td>${result.time  != null ? result.time + 'ms' : '—'}</td>
  `;
}

function clearComparisonTable() {
  document.getElementById('comparison-tbody').innerHTML =
    '<tr class="empty-row"><td colspan="4">Run algorithms to compare</td></tr>';
}

function addLog(msg, type = '') {
  const time = new Date().toTimeString().slice(0, 5);
  const line = document.createElement('div');
  line.className = `log-line${type ? ' log-' + type : ''}`;
  line.innerHTML = `<span class="log-time">${time}</span><span class="log-msg">${msg}</span>`;
  logEl.appendChild(line);
  logEl.scrollTop = logEl.scrollHeight;
  while (logEl.children.length > 60) logEl.removeChild(logEl.firstChild);
}

function setStatus(text) {
  statusEl.textContent = text;
}

function setRunning(flag) {
  appState.isRunning = flag;
  document.body.classList.toggle('is-running', flag);
  ['btn-start', 'btn-randomize', 'btn-reset'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) btn.disabled = flag;
  });
  document.querySelectorAll('#panel-manual .algo-card').forEach(c => {
    c.style.pointerEvents = flag ? 'none' : '';
    c.style.opacity       = flag ? '0.5'  : '';
  });
}

function setOverlay(text) {
  overlayEl.textContent = text;
}

// ─── initRealMapIfNeeded (hoisted, uses module-level realMapMode) ─

function initRealMapIfNeeded() {
  if (appState.realMapInitialized) return;
  appState.realMapInitialized = true;

  const rmapRoot = document.getElementById('rmap-root');
  if (!rmapRoot) {
    console.error('[RealMap] #rmap-root not found!');
    return;
  }

  realMapMode = new RealMapMode(rmapRoot, {
    addLog,
    setStatus,
    setRunning,
    updateStats,
    updateComparisonTable,
    clearStats,
    clearComparisonTable,
    getAlgorithm: () => appState.algorithm,
    getSpeed:     () => appState.speed,
  });

  realMapMode.init();

  // invalidateSize setelah panel benar-benar visible di DOM
  setTimeout(() => {
    realMapMode.invalidateSize?.();
  }, 200);
}

// ─── Tab switching ────────────────────────────────────────────────

function initTabs() {
  document.querySelectorAll('.tab-btn').forEach(tab => {
    tab.addEventListener('click', () => {
      const mode = tab.dataset.mode;
      if (mode === appState.mode) return;

      appState.mode = mode;

      document.querySelectorAll('.tab-btn').forEach(t => {
        const active = t.dataset.mode === mode;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', active);
      });

      document.querySelectorAll('.mode-panel').forEach(panel => {
        const show = panel.id === `panel-${mode}`;
        panel.classList.toggle('active', show);
      });

      setStatus(mode === 'manual' ? 'GRID MODE ACTIVE' : 'MAP MODE ACTIVE');
      addLog(`Mode: ${mode === 'manual' ? 'Grid Mode' : 'Real Map Mode'}`, 'info');

      if (mode === 'map') {
        // Panel sudah visible — init Leaflet setelah browser selesai layout
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            initRealMapIfNeeded();
          });
        });
      }
    });
  });
}

// ─── Algo selector (hanya untuk #panel-manual) ───────────────────

function initAlgoSelector() {
  document.querySelectorAll('#panel-manual .algo-card').forEach(card => {
    card.addEventListener('click', () => {
      if (appState.isRunning) return;
      const algo = card.dataset.algo;
      appState.algorithm = algo;
      document.querySelectorAll('#panel-manual .algo-card').forEach(c => {
        c.classList.toggle('active', c.dataset.algo === algo);
      });
      addLog(`Algoritma dipilih: ${algo.toUpperCase()}`, '');
    });
  });
}

// ─── Speed slider ─────────────────────────────────────────────────

function initSpeedSlider() {
  const slider  = document.getElementById('speed-slider');
  const display = document.getElementById('speed-display');

  function update() {
    const v = parseInt(slider.value, 10);
    appState.speed = v;
    display.textContent = SPEED_LABELS[v - 1];
    const pct = ((v - 1) / 4) * 100;
    slider.style.setProperty('--pct', pct + '%');
  }

  slider.addEventListener('input', update);
  update();
}

// ─── Footer clock ─────────────────────────────────────────────────

function startFooterClock() {
  const el = document.getElementById('footer-clock');
  const tick = () => {
    el.textContent = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
    });
  };
  tick();
  setInterval(tick, 1000);
}

// ─── DOMContentLoaded ─────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  initTabs();
  initAlgoSelector();
  initSpeedSlider();
  startFooterClock();

  const manualMode = new ManualMode(canvas, ctx, {
    addLog,
    setStatus,
    setRunning,
    setOverlay,
    updateStats,
    updateComparisonTable,
    clearStats,
    clearComparisonTable,
    getAlgorithm: () => appState.algorithm,
    getSpeed:     () => appState.speed,
  });

  manualMode.init();

  document.getElementById('btn-start').addEventListener('click', () => {
    if (appState.isRunning) return;
    manualMode.start(appState.algorithm, appState.speed);
  });

  document.getElementById('btn-randomize').addEventListener('click', () => {
    if (appState.isRunning) return;
    manualMode.randomize();
  });

  document.getElementById('btn-reset').addEventListener('click', () => {
    manualMode.reset();
  });

  document.getElementById('speed-slider').addEventListener('input', (e) => {
    appState.speed = parseInt(e.target.value, 10);
    manualMode.setSpeed(appState.speed);
  });

  addLog('Smart Courier siap.', 'success');
});
