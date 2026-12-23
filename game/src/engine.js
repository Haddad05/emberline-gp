// EMBERLINE GP — the race itself: grid, countdown, drift-charged ember
// boosts, tyre heat, items, hazards, seekers, AI rivals with rubber-banding,
// lap counting and the finish. Pure simulation, no DOM: the autotest races
// whole Grands Prix in Node through this same code.

import { ITEMS, LAPS, MAX_SPEED, RACERS, TRACKS } from './config.js';
import { buildTrack, makeRng, segmentAt } from './track.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

export function createRace({ trackIndex = 0, mode = 'race', playerRacer = 0, seed = 1 } = {}) {
  const track = TRACKS[trackIndex];
  const built = buildTrack(track, trackIndex, mode === 'rush');
  const rng = makeRng(seed * 2654435761 + trackIndex * 97 + 13);
  const laps = track.laps ?? LAPS;

  // Grid order: rivals shuffled by seed, player slotted sixth — close enough
  // to smell the podium, far enough to earn it.
  const rivals = RACERS.map((_, i) => i).filter((i) => i !== playerRacer);
  for (let i = rivals.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [rivals[i], rivals[j]] = [rivals[j], rivals[i]];
  }
  const order = mode === 'trial' ? [playerRacer]
    : [...rivals.slice(0, 5), playerRacer, ...rivals.slice(5)];

  const karts = order.map((racerIdx, grid) => {
    const row = Math.floor(grid / 2);
    const col = grid % 2;
    return {
      racerIdx, grid, isPlayer: racerIdx === playerRacer,
      name: RACERS[racerIdx].name,
      dist: -600 - row * 1050, offset: col === 0 ? -0.55 : 0.55,
      speed: 0, steerVis: 0,
      lap: 1, lapStart: 0, lastLap: 0, bestLap: 0, lapTimes: [],
      item: null, itemCount: 0, itemAge: 0,
      boostT: 0, shieldT: 0, cometT: 0, magnetT: 0, spinT: 0, invulnT: 0,
      ember: 0, heat: 0, drifting: false, driftDir: 0, wasDrifting: false,
      coins: 0, finished: false, finishTime: 0, place: grid + 1,
      spins: 0, fullBoosts: 0, slickHits: 0, seekerHits: 0, wasLast: false,
      rev: 0, rocket: false,
      skill: 0.90 + rng() * 0.085,          // AI pace before rubber-banding
      wobble: rng() * Math.PI * 2,
      aiItemT: 0, aiDriftT: 0,
      bumpT: 0,
    };
  });

  return {
    trackIndex, track, built, mode, laps, karts, rng,
    player: karts.find((k) => k.isPlayer),
    phase: 'countdown', countT: 3.6, time: 0,
    hazards: [], seekers: [], events: [],
    message: '', messageT: 0,
    finalLapShown: false,
  };
}

const racerOf = (kart) => RACERS[kart.racerIdx];
export const speedRatio = (kart) => kart.speed / MAX_SPEED;
export const kmh = (kart) => Math.round(speedRatio(kart) * 186);

function emit(state, type, kart, extra = {}) {
  state.events.push({ type, kart, ...extra });
}
export function drainEvents(state) {
  const e = state.events;
  state.events = [];
  return e;
}

function say(state, text, seconds = 2.2) {
  state.message = text;
  state.messageT = seconds;
}

// Weighted item draw: leaders defend, trailers come back.
export function drawItem(state, kart) {
  if (state.mode === 'trial') return 'boost';
  const n = state.karts.length;
  const backness = n <= 1 ? 0 : (kart.place - 1) / (n - 1); // 0 front, 1 last
  let total = 0;
  const weights = ITEMS.map((it) => {
    const w = lerp(it.weightFront, it.weightBack, backness);
    total += w;
    return w;
  });
  let roll = state.rng() * total;
  for (let i = 0; i < ITEMS.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return ITEMS[i].id;
  }
  return 'boost';
}

function spinKart(state, kart, cause) {
  if (kart.cometT > 0 || kart.invulnT > 0 || kart.spinT > 0) return false;
  if (kart.shieldT > 0) {
    kart.shieldT = 0;
    kart.invulnT = 1.2;
    emit(state, 'shieldBlock', kart, { cause });
    return false;
  }
  kart.spinT = 1.15;
  kart.spins++;
  kart.ember = 0;
  kart.drifting = false;
  emit(state, 'spin', kart, { cause });
  return true;
}

export function useItem(state, kart) {
  if (!kart.item || kart.spinT > 0 || kart.finished) return false;
  const id = kart.item;
  if (id === 'triple') {
    kart.boostT = Math.max(kart.boostT, 1.1);
    kart.itemCount--;
    if (kart.itemCount <= 0) kart.item = null;
    emit(state, 'boost', kart, { item: id });
    return true;
  }
  kart.item = null;
  kart.itemCount = 0;
  switch (id) {
    case 'boost':
      kart.boostT = Math.max(kart.boostT, 1.5);
      emit(state, 'boost', kart, { item: id });
      break;
    case 'bubble':
      kart.shieldT = 14;
      emit(state, 'shield', kart);
      break;
    case 'slick': {
      const len = state.built.length;
      state.hazards.push({
        pos: ((kart.dist - 700) % len + len) % len,
        offset: kart.offset, owner: kart, age: 0,
      });
      emit(state, 'slickDrop', kart);
      break;
    }
    case 'seeker': {
      const ahead = state.karts
        .filter((k) => k !== kart && !k.finished && k.dist > kart.dist + 300)
        .sort((a, b) => a.dist - b.dist)[0];
      if (ahead) {
        state.seekers.push({ dist: kart.dist + 400, offset: kart.offset, target: ahead, owner: kart, life: 9 });
        emit(state, 'seekerFire', kart);
      } else {
        kart.boostT = Math.max(kart.boostT, 1.2); // nobody ahead: it becomes a boost
        emit(state, 'boost', kart, { item: id });
      }
      break;
    }
    case 'comet':
      kart.cometT = 6;
      kart.boostT = Math.max(kart.boostT, 6);
      emit(state, 'comet', kart);
      break;
    case 'magnet':
      kart.magnetT = 9;
      emit(state, 'magnet', kart);
      break;
    case 'gust': {
      let hit = 0;
      for (const other of state.karts) {
        if (other === kart || other.finished) continue;
        if (Math.abs(other.dist - kart.dist) < 2600 && Math.abs(other.offset - kart.offset) < 1.5) {
          if (spinKart(state, other, 'gust')) hit++;
        }
      }
      emit(state, 'gust', kart, { hit });
      break;
    }
    default:
      break;
  }
  return true;
}

// One kart's driving for one tick. input: {left,right,up,down,drift,item}
function driveKart(state, kart, input, dt) {
  const r = racerOf(kart);
  const seg = segmentAt(state.built, kart.dist);
  const curveAhead = segmentAt(state.built, kart.dist + 1600).curve;
  const ratio = speedRatio(kart);
  const offroad = Math.abs(kart.offset) > 1;

  // --- steering & drift (the emberline) ---
  const steerIn = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const gripFactor = 0.75 + r.grip * 0.09 - (kart.heat > 0.75 ? 0.22 : 0);
  const wantDrift = input.drift && steerIn !== 0 && ratio > 0.42 && kart.spinT <= 0;
  if (wantDrift && !kart.drifting) {
    kart.drifting = true;
    kart.driftDir = steerIn;
    kart.ember = Math.max(kart.ember, 0.02);
    emit(state, 'driftStart', kart);
  }
  if (kart.drifting) {
    if (!input.drift || ratio < 0.3 || kart.spinT > 0) {
      // Release: bank the ember as boost. Full charge = EMBER BURST + shield.
      if (kart.ember >= 0.98) {
        kart.boostT = Math.max(kart.boostT, 2.4);
        kart.shieldT = Math.max(kart.shieldT, 2.5);
        kart.fullBoosts++;
        emit(state, 'emberBurst', kart);
      } else if (kart.ember >= 0.32) {
        kart.boostT = Math.max(kart.boostT, 0.55 + kart.ember * 1.5);
        emit(state, 'driftBoost', kart, { charge: kart.ember });
      }
      kart.ember = 0;
      kart.drifting = false;
    } else {
      kart.ember = clamp(kart.ember + dt / 1.55, 0, 1);
      kart.heat = clamp(kart.heat + dt * 0.20, 0, 1);
    }
  }
  if (!kart.drifting) kart.heat = clamp(kart.heat - dt * 0.16, 0, 1);

  const steerPower = (kart.drifting ? 1.55 : 2.0) * gripFactor;
  kart.offset += steerIn * steerPower * dt * clamp(ratio * 1.6, 0, 1);
  // Centrifugal push: corners throw you wide unless you drift through them.
  const push = seg.curve * ratio * ratio * (kart.drifting ? 0.16 : 0.34) / gripFactor;
  kart.offset -= push * dt;
  kart.steerVis = lerp(kart.steerVis, steerIn + (kart.drifting ? kart.driftDir * 0.7 : 0), dt * 10);
  kart.offset = clamp(kart.offset, -2.35, 2.35);

  // --- speed ---
  let top = MAX_SPEED * (0.945 + r.speed * 0.016);
  if (kart.boostT > 0) top *= kart.cometT > 0 ? 1.34 : 1.30;
  if (offroad && kart.cometT <= 0) top = Math.min(top, MAX_SPEED * 0.44);
  if (kart.heat >= 0.99) top = Math.min(top, MAX_SPEED * 0.86); // cooked tyres
  if (kart.spinT > 0) top = 0;
  const accel = MAX_SPEED * (0.30 + r.accel * 0.055) * (kart.boostT > 0 ? 1.9 : 1);
  if (input.up && kart.spinT <= 0) kart.speed += accel * dt;
  else if (input.down) kart.speed -= MAX_SPEED * 0.85 * dt;
  else kart.speed -= MAX_SPEED * 0.16 * dt;
  if (kart.speed > top) kart.speed = Math.max(top, kart.speed - MAX_SPEED * 0.55 * dt);
  kart.speed = clamp(kart.speed, 0, MAX_SPEED * 1.42);

  kart.dist += kart.speed * dt;
  kart.boostT = Math.max(0, kart.boostT - dt);
  kart.shieldT = Math.max(0, kart.shieldT - dt);
  kart.cometT = Math.max(0, kart.cometT - dt);
  kart.magnetT = Math.max(0, kart.magnetT - dt);
  kart.invulnT = Math.max(0, kart.invulnT - dt);
  kart.bumpT = Math.max(0, kart.bumpT - dt);
  if (kart.spinT > 0) kart.spinT = Math.max(0, kart.spinT - dt);
  if (kart.item) kart.itemAge += dt;

  // --- roadside collision: only the planted dressing bites ---
  if (Math.abs(kart.offset) > 1.15 && kart.speed > MAX_SPEED * 0.2) {
    for (const spr of seg.sprites) {
      if (Math.abs(spr.offset - kart.offset) < 0.28) {
        kart.speed *= 0.42;
        kart.offset = Math.sign(kart.offset) * 1.12;
        emit(state, 'thump', kart);
        break;
      }
    }
  }

  // --- pickups on this segment ---
  if (!kart.finished && kart.speed > 0) {
    for (const crate of seg.crates) {
      if (!crate.taken && !kart.item && Math.abs(crate.offset - kart.offset) < 0.34) {
        crate.taken = true;
        crate.respawn = 6;
        kart.item = drawItem(state, kart);
        kart.itemCount = kart.item === 'triple' ? 3 : 1;
        kart.itemAge = 0;
        kart.aiItemT = 0.8 + state.rng() * 2.4;
        emit(state, 'pickup', kart, { item: kart.item });
      }
    }
    for (const coin of seg.coins) {
      const reach = kart.magnetT > 0 ? 1.1 : 0.32;
      if (!coin.taken && Math.abs(coin.offset - kart.offset) < reach) {
        coin.taken = true;
        kart.coins++;
        kart.speed = Math.min(MAX_SPEED * 1.3, kart.speed + MAX_SPEED * 0.012);
        emit(state, 'coin', kart);
      }
    }
    if (seg.pad && Math.abs(seg.padOffset - kart.offset) < 0.5 && kart.boostT < 0.85) {
      kart.boostT = 0.9;
      emit(state, 'pad', kart);
    }
  }
  void curveAhead;
}

// AI brain: racing line, corner braking, drift on long bends, item timing,
// hazard dodging, and rubber-banding that keeps the pack honest but close.
function aiInput(state, kart, dt) {
  const input = { left: false, right: false, up: true, down: false, drift: false, item: false };
  const ahead = segmentAt(state.built, kart.dist + 2200);
  const farAhead = segmentAt(state.built, kart.dist + 5200);
  let target = clamp(-ahead.curve * 0.16, -0.72, 0.72)
    + Math.sin(state.time * 0.35 + kart.wobble) * 0.14;

  // Dodge a slick we can see.
  const len = state.built.length;
  for (const hz of state.hazards) {
    const rel = ((hz.pos - (kart.dist % len)) % len + len) % len;
    if (rel > 0 && rel < 2600 && Math.abs(hz.offset - kart.offset) < 0.55 && kart.skill > 0.93) {
      target = clamp(hz.offset + (kart.offset >= hz.offset ? 0.85 : -0.85), -0.9, 0.9);
    }
  }
  // Aim for a crate when empty-handed.
  if (!kart.item) {
    for (let d = 600; d < 4200; d += 600) {
      const seg = segmentAt(state.built, kart.dist + d);
      const crate = seg.crates.find((c) => !c.taken);
      if (crate) { target = crate.offset; break; }
    }
  }
  if (target - kart.offset > 0.09) input.right = true;
  else if (target - kart.offset < -0.09) input.left = true;

  // Corner speed: brake for the bend ahead according to grip.
  const bend = Math.max(Math.abs(ahead.curve), Math.abs(farAhead.curve) * 0.85);
  const cornerCap = MAX_SPEED * clamp(1.06 - bend * 0.055 + racerOf(kart).grip * 0.012, 0.55, 1.05);
  if (kart.speed > cornerCap && kart.boostT <= 0) {
    input.up = false;
    if (kart.speed > cornerCap * 1.12) input.down = true;
  }
  // Drift long bends, release on exit for the ember boost.
  kart.aiDriftT -= dt;
  if (Math.abs(ahead.curve) > 2.6 && kart.speed > MAX_SPEED * 0.55 && kart.aiDriftT <= 0) {
    input.drift = true;
    if (ahead.curve > 0) { input.right = true; input.left = false; }
    else { input.left = true; input.right = false; }
    if (kart.ember >= 0.99) kart.aiDriftT = 2.5; // release next tick
  }
  // Items: use them like you mean it.
  if (kart.item) {
    kart.aiItemT -= dt;
    if (kart.aiItemT <= 0) {
      const id = kart.item;
      const someoneAhead = state.karts.some((k) => k !== kart && k.dist > kart.dist && k.dist - kart.dist < 9000);
      const someoneBehind = state.karts.some((k) => k !== kart && kart.dist > k.dist && kart.dist - k.dist < 6000);
      if (id === 'seeker' && !someoneAhead) kart.aiItemT = 1;
      else if (id === 'slick' && !someoneBehind && kart.itemAge < 6) kart.aiItemT = 1;
      else input.item = true;
    }
  }
  return input;
}

// Rubber-band target speed multiplier for an AI kart vs the player.
function rubberBand(state, kart) {
  if (kart.isPlayer || state.mode === 'trial') return 1;
  const gap = kart.dist - state.player.dist; // + ahead of player
  if (gap > 26000) return 0.955;
  if (gap > 12000) return 0.978;
  if (gap < -34000) return 1.055;
  if (gap < -16000) return 1.032;
  return 1;
}

function rankKarts(state) {
  const sorted = [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.dist - a.dist;
  });
  sorted.forEach((kart, i) => { kart.place = i + 1; });
  return sorted;
}
export const standings = (state) => rankKarts(state);

export function updateRace(state, playerInput, dt) {
  dt = Math.min(dt, 1 / 30);
  if (state.messageT > 0) state.messageT -= dt;

  if (state.phase === 'countdown') {
    state.countT -= dt;
    const p = state.player;
    if (playerInput.up) p.rev = clamp(p.rev + dt * 0.85, 0, 1.25);
    else p.rev = clamp(p.rev - dt * 1.6, 0, 1.25);
    for (const kart of state.karts) {
      if (!kart.isPlayer) kart.rev = 0.72 + Math.sin(kart.wobble) * 0.18;
    }
    if (state.countT <= 0) {
      state.phase = 'racing';
      state.time = 0;
      for (const kart of state.karts) {
        kart.lapStart = 0;
        if (kart.rev >= 0.62 && kart.rev <= 0.98) {
          kart.boostT = 1.3;
          kart.rocket = true;
          emit(state, 'rocketStart', kart);
        } else if (kart.rev > 1.08) {
          kart.spinT = 0.9;
          emit(state, 'stallStart', kart);
        }
        kart.rev = 0;
      }
      say(state, 'GO!', 1.1);
      emit(state, 'go', state.player);
    }
    return state;
  }
  if (state.phase !== 'racing') return state;

  state.time += dt;
  const len = state.built.length;

  for (const kart of state.karts) {
    if (kart.finished) {
      // Victory cruise: keep rolling gently so the podium shot stays alive.
      kart.speed = Math.max(MAX_SPEED * 0.3, kart.speed - MAX_SPEED * 0.2 * dt);
      kart.dist += kart.speed * dt;
      continue;
    }
    let input;
    if (kart.isPlayer && !state.autopilot) {
      input = playerInput;
      if (input.item) useItem(state, kart);
    } else {
      input = aiInput(state, kart, dt);
      if (input.item) useItem(state, kart);
      // AI pace: cap by skill × rubber-band unless boosting.
      const cap = MAX_SPEED * kart.skill * rubberBand(state, kart)
        * (0.965 + racerOf(kart).speed * 0.014);
      if (kart.boostT <= 0 && kart.speed > cap) {
        kart.speed = Math.max(cap, kart.speed - MAX_SPEED * 0.35 * dt);
      }
    }
    driveKart(state, kart, input, dt);
    if ((!kart.isPlayer || state.autopilot) && kart.boostT <= 0 && state.mode !== 'trial') {
      const cap = MAX_SPEED * kart.skill * rubberBand(state, kart)
        * (0.965 + racerOf(kart).speed * 0.014);
      if (kart.speed > cap) kart.speed = cap;
    }

    // Lap bookkeeping.
    const lapNow = Math.floor(Math.max(0, kart.dist) / len) + 1;
    if (lapNow > kart.lap && lapNow <= state.laps && kart.dist > 0) {
      const lapTime = state.time - kart.lapStart;
      kart.lastLap = lapTime;
      kart.lapTimes.push(lapTime);
      if (!kart.bestLap || lapTime < kart.bestLap) kart.bestLap = lapTime;
      kart.lapStart = state.time;
      kart.lap = lapNow;
      if (kart.isPlayer) {
        if (lapNow === state.laps) { say(state, 'FINAL LAP!', 2.4); emit(state, 'finalLap', kart); }
        else if (lapNow < state.laps) say(state, `LAP ${lapNow} / ${state.laps}`, 1.8);
      }
    }
    if (!kart.finished && kart.dist >= state.laps * len) {
      kart.finished = true;
      kart.finishTime = state.time;
      const lapTime = state.time - kart.lapStart;
      kart.lastLap = lapTime;
      kart.lapTimes.push(lapTime);
      if (!kart.bestLap || lapTime < kart.bestLap) kart.bestLap = lapTime;
      emit(state, 'finish', kart);
      if (kart.isPlayer) {
        rankKarts(state);
        say(state, kart.place === 1 ? 'YOU WIN!' : `FINISH — ${ordinal(kart.place)}`, 4);
        state.phase = 'finished';
        state.finishAt = state.time;
      }
    }
  }

  // Kart-to-kart bumps: shoulders, not demolition.
  for (let i = 0; i < state.karts.length; i++) {
    for (let j = i + 1; j < state.karts.length; j++) {
      const a = state.karts[i], b = state.karts[j];
      const dd = Math.abs(a.dist - b.dist);
      const doff = Math.abs(a.offset - b.offset);
      if (dd < 620 && doff < 0.34 && a.spinT <= 0 && b.spinT <= 0) {
        const push = (0.34 - doff) * 0.5 + 0.01;
        const dir = a.offset <= b.offset ? -1 : 1;
        a.offset = clamp(a.offset + dir * push, -2.35, 2.35);
        b.offset = clamp(b.offset - dir * push, -2.35, 2.35);
        const faster = a.speed > b.speed ? a : b;
        const slower = faster === a ? b : a;
        if (faster.cometT > 0 && slower.cometT <= 0) {
          spinKart(state, slower, 'comet');
        } else {
          faster.speed = Math.max(slower.speed * 0.96, faster.speed - MAX_SPEED * 0.05);
          if (faster.bumpT <= 0) { emit(state, 'bump', faster); faster.bumpT = 0.5; }
        }
      }
    }
  }

  // Hazards age, then bite whoever crosses them.
  for (const hz of state.hazards) hz.age += dt;
  state.hazards = state.hazards.filter((hz) => hz.age < 45);
  for (const kart of state.karts) {
    if (kart.finished || kart.speed < MAX_SPEED * 0.15) continue;
    const pos = ((kart.dist % len) + len) % len;
    for (const hz of state.hazards) {
      if (hz.age < 0.8) continue;
      if (hz.owner === kart && hz.age < 4) continue;
      let rel = Math.abs(pos - hz.pos);
      rel = Math.min(rel, len - rel);
      if (rel < 420 && Math.abs(kart.offset - hz.offset) < 0.32) {
        if (spinKart(state, kart, 'slick')) {
          hz.owner.slickHits++;
          emit(state, 'slickHit', hz.owner, { victim: kart });
        }
        hz.age = 999; // consumed
      }
    }
  }

  // Seekers hunt.
  for (const sk of state.seekers) {
    sk.life -= dt;
    const target = sk.target;
    sk.dist += MAX_SPEED * 1.38 * dt;
    sk.offset = lerp(sk.offset, target.offset, dt * 3.2);
    if (sk.dist >= target.dist - 200 && !target.finished) {
      if (spinKart(state, target, 'seeker')) {
        sk.owner.seekerHits++;
        emit(state, 'seekerHit', sk.owner, { victim: target });
      }
      sk.life = 0;
    }
    if (target.finished) sk.life = 0;
  }
  state.seekers = state.seekers.filter((sk) => sk.life > 0);

  // Crate respawns.
  for (const seg of state.built.segments) {
    for (const crate of seg.crates) {
      if (crate.taken) {
        crate.respawn -= dt;
        if (crate.respawn <= 0) crate.taken = false;
      }
    }
  }

  rankKarts(state);
  const p = state.player;
  if (p.place === state.karts.length && state.karts.length > 1) p.wasLast = true;
  if (p.speed < MAX_SPEED * 0.08 && state.time > 4 && !p.finished && p.spinT <= 0) {
    // Gentle nudge so a stuck player always knows the way back.
    if (!state.stuckShown) { say(state, 'HOLD ↑ TO DRIVE — R RESETS TO TRACK', 2.6); state.stuckShown = true; }
  }
  return state;
}

export function resetToTrack(state, kart) {
  kart.offset = 0;
  kart.speed = Math.max(kart.speed, MAX_SPEED * 0.25);
  kart.spinT = 0;
  kart.heat = 0;
  emit(state, 'reset', kart);
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function formatTime(t) {
  if (!t || !isFinite(t)) return '--:--.-';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

// Medal thresholds from track length: gold is a clean, boosted run.
export function medalFor(state, time) {
  const par = (state.laps * state.built.length) / (MAX_SPEED * 0.80);
  if (time <= par) return 'gold';
  if (time <= par * 1.14) return 'silver';
  if (time <= par * 1.32) return 'bronze';
  return null;
}

// Projected final standings once the player finishes: finished karts by time,
// the rest by remaining distance at their current pace.
export function finalStandings(state) {
  const total = state.laps * state.built.length;
  return [...state.karts]
    .map((kart) => ({
      kart,
      projected: kart.finished
        ? kart.finishTime
        : state.time + Math.max(0, total - kart.dist) / Math.max(MAX_SPEED * 0.55, kart.speed),
    }))
    .sort((a, b) => a.projected - b.projected)
    .map((row, i) => ({ ...row, place: i + 1 }));
}
