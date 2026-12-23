// EMBERLINE GP — shell: screens, input, records, feats, the Ember Cup,
// and wiring engine events to sound and particles.

import { CUP_POINTS, CUP_TRACKS, FEATS, MODES } from './config.js';
import {
  createRace, drainEvents, finalStandings, medalFor, resetToTrack,
  speedRatio, updateRace,
} from './engine.js';
import { createRenderer, H, W } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = W;
canvas.height = H;
const renderer = createRenderer(canvas);
const audio = createAudio();

const store = {
  load() {
    try {
      return JSON.parse(localStorage.getItem('emberline-gp')) ?? {};
    } catch { return {}; }
  },
  save(records) {
    try { localStorage.setItem('emberline-gp', JSON.stringify(records)); } catch { /* private mode */ }
  },
};
const records = {
  bestLap: {}, bestTime: {}, feats: [], racedTracks: [], trialTracks: [], seekerHits: 0,
  ...store.load(),
};

const ui = {
  screen: 'title',
  modeSel: 0, trackSel: 0, racerSel: 0,
  mode: 'race', // engine mode for the current run
  cupMode: false,
  cup: null, cupStandings: [], cupChampion: false,
  paused: false,
  mouse: { x: -1, y: -1 },
  buttons: [],
  records,
  results: [], medal: null, newFeats: [],
  resultsCounted: false,
};
let state = null;
let seedCounter = Math.floor(Math.random() * 100000);

function startRace() {
  const trackIndex = ui.cupMode ? CUP_TRACKS[ui.cup.race] : ui.trackSel;
  state = createRace({
    trackIndex,
    mode: ui.mode,
    playerRacer: ui.racerSel,
    seed: ++seedCounter,
  });
  ui.screen = 'race';
  ui.paused = false;
  ui.resultsCounted = false;
  ui.newFeats = [];
  lastCountLit = -1;
  audio.unlock();
  audio.startMusic();
}

function awardFeat(id) {
  if (!records.feats.includes(id)) {
    records.feats.push(id);
    ui.newFeats.push(FEATS.find((f) => f.id === id));
  }
}

function finishRace() {
  if (ui.resultsCounted) return;
  ui.resultsCounted = true;
  const p = state.player;
  ui.results = finalStandings(state);
  ui.medal = medalFor(state, p.finishTime);
  audio.stopMusic();
  audio.fanfare(p.place === 1);

  if (!records.racedTracks.includes(state.trackIndex)) records.racedTracks.push(state.trackIndex);
  if (p.bestLap && (!records.bestLap[state.trackIndex] || p.bestLap < records.bestLap[state.trackIndex])) {
    records.bestLap[state.trackIndex] = p.bestLap;
  }
  if (!records.bestTime[state.trackIndex] || p.finishTime < records.bestTime[state.trackIndex]) {
    records.bestTime[state.trackIndex] = p.finishTime;
  }
  if (state.mode === 'trial' && !records.trialTracks.includes(state.trackIndex)) {
    records.trialTracks.push(state.trackIndex);
  }
  records.seekerHits += p.seekerHits;

  if (p.place === 1) awardFeat('first-win');
  if (p.place <= 3 && state.mode !== 'trial') awardFeat('podium');
  if (p.place === 1 && p.wasLast) awardFeat('comeback');
  if (p.fullBoosts >= 10) awardFeat('drift-king');
  if (p.place === 1 && p.spins === 0) awardFeat('untouched');
  if (p.coins >= 30) awardFeat('coin-hoard');
  const second = ui.results[1];
  if (p.place === 1 && second && second.projected - p.finishTime < 0.5) awardFeat('photo');
  if (p.slickHits > 0) awardFeat('slick-hit');
  if (records.seekerHits >= 3) awardFeat('seeker-hit');
  if (records.racedTracks.length >= 8) awardFeat('all-tracks');
  if (records.trialTracks.length >= 8) awardFeat('trial-ace');

  if (ui.cupMode && ui.cup) {
    for (const row of ui.results) {
      ui.cup.points[row.kart.racerIdx] += CUP_POINTS[row.place - 1] ?? 0;
    }
  }
  store.save(records);
  ui.screen = 'results';
}

function cupNext() {
  if (ui.cup.race < 3) {
    ui.cup.race++;
    startRace();
  } else {
    ui.cupStandings = Object.entries(ui.cup.points)
      .map(([racerIdx, points]) => ({
        racerIdx: Number(racerIdx), points,
        isPlayer: Number(racerIdx) === ui.racerSel,
      }))
      .sort((a, b) => b.points - a.points);
    ui.cupChampion = ui.cupStandings[0]?.isPlayer === true;
    if (ui.cupChampion) {
      awardFeat('cup-champ');
      store.save(records);
    }
    ui.screen = 'cupFinal';
  }
}

function toMenu() {
  ui.screen = 'title';
  ui.cupMode = false;
  ui.cup = null;
  ui.paused = false;
  audio.stopMusic();
  audio.setEngine(0, false, false);
}

function chooseMode(index) {
  const mode = MODES[index];
  audio.click();
  if (mode.id === 'prix') {
    ui.cupMode = true;
    ui.mode = 'race';
    ui.cup = { race: 0, points: Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [i, 0])) };
    ui.screen = 'racers';
  } else {
    ui.cupMode = false;
    ui.cup = null;
    ui.mode = mode.id;
    ui.screen = 'tracks';
  }
}

function handleAction(action) {
  audio.unlock();
  switch (action.type) {
    case 'mode': ui.modeSel = action.index; chooseMode(action.index); break;
    case 'track': ui.trackSel = action.index; audio.click(); ui.screen = 'racers'; break;
    case 'racer': ui.racerSel = action.index; startRace(); break;
    case 'again':
      if (ui.cupMode) cupNext();
      else startRace();
      break;
    case 'menu': toMenu(); break;
    case 'back': ui.screen = 'title'; break;
    case 'help': ui.screen = 'help'; break;
    case 'feats': ui.screen = 'feats'; break;
    default: break;
  }
}

// ---------- input ----------
const keys = new Set();
let itemQueued = false;
let lastCountLit = -1;

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (e.repeat) return;
  keys.add(k);
  audio.unlock();
  if (k === 'm') { audio.toggleMute(); return; }

  if (ui.screen === 'title') {
    if (k === 'arrowup' || k === 'w') ui.modeSel = (ui.modeSel + MODES.length - 1) % MODES.length;
    if (k === 'arrowdown' || k === 's') ui.modeSel = (ui.modeSel + 1) % MODES.length;
    if (k === 'enter' || k === ' ') chooseMode(ui.modeSel);
    if (k === 'h') ui.screen = 'help';
    if (k === 'f') ui.screen = 'feats';
  } else if (ui.screen === 'tracks') {
    if (k === 'arrowleft' || k === 'a') ui.trackSel = (ui.trackSel + 7) % 8;
    if (k === 'arrowright' || k === 'd') ui.trackSel = (ui.trackSel + 1) % 8;
    if (k === 'arrowup' || k === 'w') ui.trackSel = (ui.trackSel + 4) % 8;
    if (k === 'arrowdown' || k === 's') ui.trackSel = (ui.trackSel + 4) % 8;
    if (k === 'enter' || k === ' ') { audio.click(); ui.screen = 'racers'; }
    if (k === 'escape') ui.screen = 'title';
  } else if (ui.screen === 'racers') {
    if (k === 'arrowleft' || k === 'a') ui.racerSel = (ui.racerSel + 11) % 12;
    if (k === 'arrowright' || k === 'd') ui.racerSel = (ui.racerSel + 1) % 12;
    if (k === 'arrowup' || k === 'w') ui.racerSel = (ui.racerSel + 6) % 12;
    if (k === 'arrowdown' || k === 's') ui.racerSel = (ui.racerSel + 6) % 12;
    if (k === 'enter' || k === ' ') startRace();
    if (k === 'escape') ui.screen = ui.cupMode ? 'title' : 'tracks';
  } else if (ui.screen === 'help' || ui.screen === 'feats') {
    if (k === 'escape' || k === 'enter' || k === ' ') ui.screen = 'title';
  } else if (ui.screen === 'race') {
    if (k === 'escape' || k === 'p') ui.paused = !ui.paused;
    if (k === 'q' && ui.paused) toMenu();
    if (k === 'r' && state && state.phase === 'racing') resetToTrack(state, state.player);
    if (k === ' ' || k === 'e') itemQueued = true;
  } else if (ui.screen === 'results') {
    if (k === 'enter' || k === ' ') handleAction({ type: 'again' });
    if (k === 'escape') toMenu();
  } else if (ui.screen === 'cupFinal') {
    if (k === 'enter' || k === ' ' || k === 'escape') toMenu();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

function canvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * W / rect.width,
    y: (e.clientY - rect.top) * H / rect.height,
  };
}
canvas.addEventListener('mousemove', (e) => { ui.mouse = canvasPos(e); });
canvas.addEventListener('click', (e) => {
  audio.unlock();
  const pos = canvasPos(e);
  const hit = ui.buttons.find((b) => pos.x >= b.x && pos.x <= b.x + b.w
    && pos.y >= b.y && pos.y <= b.y + b.h);
  if (hit) handleAction(hit.action);
  else if (ui.screen === 'race' && state?.phase === 'racing') itemQueued = true;
});

function playerInput() {
  return {
    left: keys.has('arrowleft') || keys.has('a'),
    right: keys.has('arrowright') || keys.has('d'),
    up: keys.has('arrowup') || keys.has('w'),
    down: keys.has('arrowdown') || keys.has('s'),
    drift: keys.has('shift'),
    item: itemQueued,
  };
}

function handleEvents() {
  for (const ev of drainEvents(state)) {
    const mine = ev.kart?.isPlayer;
    const sx = ev.kart?._screen?.x ?? W / 2;
    const sy = (ev.kart?._screen?.y ?? H * 0.7) - 60;
    switch (ev.type) {
      case 'pickup': if (mine) { audio.pickup(); renderer.burst(sx, sy, '#fbbf24', 14); } break;
      case 'coin': if (mine) audio.coin(); break;
      case 'boost': case 'driftBoost': case 'pad': if (mine) audio.boost(); break;
      case 'emberBurst': if (mine) { audio.burst(); renderer.burst(sx, sy, '#ff7a1a', 26); } break;
      case 'shield': if (mine) audio.shield(); break;
      case 'shieldBlock': if (mine) { audio.shield(); renderer.burst(sx, sy, '#38bdf8', 18); } break;
      case 'spin': if (mine) audio.spin(); else if (ev.kart) renderer.burst(sx, sy, '#e5e7eb', 12); break;
      case 'bump': if (mine) audio.bump(); break;
      case 'thump': if (mine) audio.thump(); break;
      case 'seekerFire': if (mine) audio.fire(); break;
      case 'gust': audio.gust(); break;
      case 'comet': if (mine) { audio.burst(); renderer.burst(sx, sy, '#fde047', 30); } break;
      case 'finalLap': audio.lap(); break;
      case 'go': audio.countBeep(true); break;
      case 'rocketStart': if (mine) audio.boost(); break;
      case 'stallStart': if (mine) audio.hit(); break;
      default: break;
    }
  }
}

// ---------- screenshot staging (?shot=grid|drift|night|podium) ----------
const shot = new URLSearchParams(location.search).get('shot');
if (shot) {
  const staged = stageShot(shot, ui);
  state = staged.state;
  Object.assign(ui, staged.ui);
  for (let i = 0; i < 26; i++) renderer.draw(state, ui, 1 / 60);
  document.title = 'EMBERLINE GP — shot ready';
} else {
  let last = performance.now();
  let acc = 0;
  const STEP = 1 / 60;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    dt = Math.min(dt, 0.1);
    if (ui.screen === 'race' && state && !ui.paused) {
      acc += dt;
      while (acc >= STEP) {
        const input = playerInput();
        updateRace(state, input, STEP);
        if (input.item) itemQueued = false;
        acc -= STEP;
        if (state.phase === 'finished') { finishRace(); break; }
      }
      handleEvents();
      if (state.phase === 'countdown') {
        const lit = state.countT > 2.7 ? 0 : state.countT > 1.8 ? 1 : state.countT > 0.9 ? 2 : 3;
        if (lit !== lastCountLit && lit > 0) { audio.countBeep(false); lastCountLit = lit; }
      }
      audio.setEngine(speedRatio(state.player), state.player.drifting,
        state.phase === 'racing' || state.phase === 'countdown');
    } else if (ui.screen !== 'race') {
      audio.setEngine(0, false, false);
    }
    renderer.draw(state, ui, dt);
  }
  requestAnimationFrame(frame);
}
