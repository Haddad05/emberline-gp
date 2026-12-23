// EMBERLINE GP — screenshot staging (?shot=grid|drift|night|podium).
// Each shot plays the real engine first (autopilot laps, real pickups and
// bumps), then arranges the final moment so the frame reads at a glance.
// The pixels are the game's own renderer; nothing is composited.

import { FEATS, MAX_SPEED } from './config.js';
import { createRace, finalStandings, standings, updateRace } from './engine.js';

const idle = { left: false, right: false, up: false, down: false, drift: false, item: false };

function autopilot(state, seconds) {
  state.autopilot = true;
  const dt = 1 / 30;
  // Burn the countdown first.
  for (let t = 0; t < 4 && state.phase === 'countdown'; t += dt) updateRace(state, idle, dt);
  for (let t = 0; t < seconds && state.phase === 'racing'; t += dt) updateRace(state, idle, dt);
  state.autopilot = false;
  state.events = [];
}

// Find a crate row deep into the lap and put the camera a few seconds behind it.
function crateRowDist(state, afterIndex = 150) {
  const seg = state.built.segments.find((s) => s.index > afterIndex && s.crates.length);
  return seg ? seg.z : state.built.length * 0.5;
}

function arrangePack(state, baseDist, lap) {
  const spreads = [5200, 3900, 2600, 1300, 0, -1500, -2900, -4300, -5800, -7300, -8900, -10600];
  const offsets = [-0.5, 0.45, -0.2, 0.62, 0.1, -0.62, 0.3, -0.35, 0.55, -0.1, 0.2, -0.55];
  const others = state.karts.filter((k) => !k.isPlayer);
  state.player.dist = baseDist;
  state.player.offset = 0.1;
  others.forEach((kart, i) => {
    const slot = i < 4 ? i : i + 1; // player holds 5th in the spread table
    kart.dist = baseDist + spreads[slot];
    kart.offset = offsets[slot];
    kart.speed = MAX_SPEED * (0.86 + (i % 4) * 0.03);
    kart.lap = lap;
    kart.finished = false;
    kart.spinT = 0;
  });
  const p = state.player;
  p.speed = MAX_SPEED * 0.92;
  p.lap = lap;
  p.finished = false;
  p.spinT = 0;
  standings(state);
}

export function stageShot(shot, ui) {
  if (shot === 'grid') {
    const state = createRace({ trackIndex: 0, mode: 'race', playerRacer: 0, seed: 7 });
    state.countT = 1.35; // two red lights lit, gantry ahead, whole grid in frame
    state.player.rev = 0.8;
    state.player.coins = 0;
    standings(state);
    return { state, ui: { screen: 'race' } };
  }

  if (shot === 'drift') {
    const state = createRace({ trackIndex: 2, mode: 'race', playerRacer: 0, seed: 11 });
    autopilot(state, 38);
    const base = state.built.length + crateRowDist(state) - 6800; // lap 2
    arrangePack(state, base, 2);
    const p = state.player;
    p.drifting = true;
    p.driftDir = 1;
    p.steerVis = 1.35;
    p.ember = 0.84;
    p.heat = 0.58;
    p.item = 'seeker';
    p.itemCount = 1;
    p.coins = 14;
    p.bestLap = 41.2;
    state.time = 83.4;
    state.message = '';
    state.messageT = 0;
    // A rival ahead is boosting; another carries a bubble.
    const ahead = state.karts.find((k) => k.place === 3);
    if (ahead) ahead.boostT = 1.2;
    const leader = state.karts.find((k) => k.place === 1);
    if (leader) leader.shieldT = 8;
    return { state, ui: { screen: 'race' } };
  }

  if (shot === 'night') {
    const state = createRace({ trackIndex: 1, mode: 'rush', playerRacer: 0, seed: 5 });
    autopilot(state, 46);
    const base = state.built.length * 2 + crateRowDist(state, 210) - 7200; // final lap
    arrangePack(state, base, 3);
    const p = state.player;
    p.shieldT = 9;
    p.boostT = 1.4;
    p.item = 'gust';
    p.itemCount = 1;
    p.coins = 23;
    p.bestLap = 39.8;
    p.heat = 0.34;
    state.time = 121.7;
    state.message = 'FINAL LAP!';
    state.messageT = 2.2;
    // Seeker spark mid-hunt, ember slick waiting up the road.
    const target = state.karts.find((k) => k.place === 4);
    if (target) {
      state.seekers.push({
        dist: p.dist + 3400, offset: target.offset, target, owner: p, life: 5,
      });
    }
    const len = state.built.length;
    state.hazards.push({
      pos: ((p.dist + 9800) % len + len) % len, offset: -0.3,
      owner: state.karts[1], age: 3,
    });
    const rival = state.karts.find((k) => k.place === 2);
    if (rival) { rival.item = 'slick'; rival.itemCount = 1; }
    return { state, ui: { screen: 'race' } };
  }

  // podium: player crosses first, classification + medal + feat.
  const state = createRace({ trackIndex: 0, mode: 'race', playerRacer: 0, seed: 7 });
  autopilot(state, 30);
  const total = state.laps * state.built.length;
  arrangePack(state, total - 2400, 3);
  // Everyone else is still on the road behind the winner.
  state.karts.filter((k) => !k.isPlayer).forEach((kart, i) => {
    kart.dist = total - 2600 - i * 1500;
    kart.finished = false;
  });
  const p = state.player;
  p.dist = total + 900;
  p.finished = true;
  p.finishTime = 128.4;
  p.bestLap = 41.2;
  p.coins = 21;
  p.fullBoosts = 7;
  p.spins = 1;
  state.phase = 'finished';
  state.time = 128.4;
  state.message = '';
  state.messageT = 0;
  standings(state);
  p.place = 1;
  return {
    state,
    ui: {
      screen: 'results',
      results: finalStandings(state),
      medal: 'gold',
      newFeats: [FEATS.find((f) => f.id === 'first-win')],
      cup: null,
    },
  };
}
