// EMBERLINE GP — headless rule tests. Imports the game's own modules and
// races whole events in Node: content counts, grid, countdown, drift charge,
// items, hazards, seekers, lap counting, finish order, determinism.
//   node tools/autotest.mjs
import { FEATS, ITEMS, MODES, RACERS, TRACKS } from '../game/src/config.js';
import {
  createRace, drawItem, finalStandings, medalFor, standings, updateRace, useItem,
} from '../game/src/engine.js';
import { buildTrack } from '../game/src/track.js';

let passed = 0;
let failed = 0;
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`PASS ${name}`); }
  else { failed++; console.log(`FAIL ${name} ${detail}`); }
}
const idle = { left: false, right: false, up: false, down: false, drift: false, item: false };
const gas = { ...idle, up: true };

function runRace(state, seconds, input = gas) {
  const dt = 1 / 30;
  for (let t = 0; t < seconds; t += dt) {
    updateRace(state, input, dt);
    if (state.phase === 'finished') break;
  }
  return state;
}

// ---- the title numbers are real ----
check('8 tracks', TRACKS.length === 8);
check('12 racers', RACERS.length === 12);
check('8 items', ITEMS.length === 8);
check('4 modes', MODES.length === 4);
check('12 feats', FEATS.length === 12);
check('every track builds a closed-height road', TRACKS.every((track, i) => {
  const built = buildTrack(track, i);
  return built.count > 300 && built.length === built.count * 200
    && built.segments.some((s) => s.crates.length === 5)
    && built.segments.some((s) => s.coins.length > 0)
    && built.segments.some((s) => s.pad);
}));
check('track building is deterministic', (() => {
  const a = buildTrack(TRACKS[3], 3);
  const b = buildTrack(TRACKS[3], 3);
  return JSON.stringify(a.segments.map((s) => [s.curve, s.y1]))
    === JSON.stringify(b.segments.map((s) => [s.curve, s.y1]));
})());

// ---- grid + countdown + rocket start ----
{
  const s = createRace({ trackIndex: 0, mode: 'race', playerRacer: 0, seed: 7 });
  check('12 karts on the grid', s.karts.length === 12);
  check('player starts 6th', s.player.grid === 5);
  check('grid is behind the line', s.karts.every((k) => k.dist < 0));
  // Hold gas through the countdown: rev overshoots -> stall. Feather it instead.
  const dt = 1 / 60;
  for (let t = 0; t < 3.0; t += dt) updateRace(s, t > 2.75 ? gas : idle, dt);
  check('countdown still running at 3.0s', s.phase === 'countdown');
  for (let t = 0; t < 1.0 && s.phase === 'countdown'; t += dt) updateRace(s, gas, dt);
  check('race starts after countdown', s.phase === 'racing');
  check('feathered rev earns a rocket start', s.player.rocket === true,
    `rev logic missed, boostT=${s.player.boostT}`);
}

// ---- a full autopilot race finishes with sane order and laps ----
{
  const s = createRace({ trackIndex: 0, mode: 'race', playerRacer: 0, seed: 42 });
  s.autopilot = true;
  runRace(s, 420, idle);
  check('autopilot race reaches the finish', s.phase === 'finished',
    `phase=${s.phase} time=${s.time.toFixed(1)} playerDist=${Math.round(s.player.dist)}`);
  const rows = finalStandings(s);
  check('12 classified', rows.length === 12);
  check('places are 1..12', rows.every((r, i) => r.place === i + 1));
  check('player recorded 3 lap times', s.player.lapTimes.length === 3,
    `laps=${s.player.lapTimes.length}`);
  check('best lap is the fastest lap',
    Math.abs(s.player.bestLap - Math.min(...s.player.lapTimes)) < 0.001);
  check('race time is plausible (90-260s)', s.player.finishTime > 90 && s.player.finishTime < 260,
    `t=${s.player.finishTime.toFixed(1)}`);
  check('medal function answers', ['gold', 'silver', 'bronze', null].includes(medalFor(s, s.player.finishTime)));
  console.log(`  info: winner ${rows[0].kart.name} ${rows[0].projected.toFixed(1)}s, `
    + `player ${ordinalText(s.player.place)} ${s.player.finishTime.toFixed(1)}s, `
    + `best lap ${s.player.bestLap.toFixed(1)}s`);
}
function ordinalText(n) { return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`; }

// ---- every track is raceable to a finish (autopilot, time trial) ----
for (let i = 0; i < TRACKS.length; i++) {
  const s = createRace({ trackIndex: i, mode: 'trial', playerRacer: 0, seed: 3 });
  s.autopilot = true;
  runRace(s, 420, idle);
  check(`time trial finishes on ${TRACKS[i].name}`, s.phase === 'finished',
    `dist=${Math.round(s.player.dist)}/${3 * s.built.length}`);
}

// ---- drift charges ember; release boosts; full charge bursts ----
{
  const s = createRace({ trackIndex: 2, mode: 'race', playerRacer: 0, seed: 9 });
  s.phase = 'racing';
  const p = s.player;
  p.dist = 20000; p.speed = 11000; p.offset = -0.55;
  const driftRight = { ...gas, right: true, drift: true };
  for (let t = 0; t < 1.0; t += 1 / 60) updateRace(s, driftRight, 1 / 60);
  check('drifting charges the ember', p.drifting && p.ember > 0.45, `ember=${p.ember.toFixed(2)}`);
  check('drifting heats the tyres', p.heat > 0.12, `heat=${p.heat.toFixed(2)}`);
  updateRace(s, gas, 1 / 60); // release
  check('release banks a drift boost', !p.drifting && p.boostT > 0.8, `boostT=${p.boostT.toFixed(2)}`);
  // Long drift through a real bend: centrifugal push balances the steering.
  const bend = s.built.segments.find((seg) => seg.curve >= 3.4 && seg.index > 200);
  p.dist = bend.z; p.speed = 11000; p.offset = -0.5; p.boostT = 0; p.heat = 0;
  for (let t = 0; t < 1.9; t += 1 / 60) {
    p.speed = Math.max(p.speed, 9500); // keep the kart loaded through the bend
    updateRace(s, { ...gas, right: true, drift: true }, 1 / 60);
  }
  check('long drift reaches full charge', p.ember >= 0.98, `ember=${p.ember.toFixed(2)}`);
  updateRace(s, gas, 1 / 60);
  check('full charge = ember burst + shield', p.fullBoosts === 1 && p.shieldT > 1.5 && p.boostT > 1.8);
}

// ---- items: draw weighting, pickup, use, hazards, seekers ----
{
  const s = createRace({ trackIndex: 0, mode: 'race', playerRacer: 0, seed: 21 });
  s.phase = 'racing';
  const p = s.player;
  // Leaders rarely draw the comet; trailers draw it far more often.
  p.place = 1;
  let cometFront = 0;
  for (let i = 0; i < 4000; i++) if (drawItem(s, p) === 'comet') cometFront++;
  p.place = 12;
  let cometBack = 0;
  for (let i = 0; i < 4000; i++) if (drawItem(s, p) === 'comet') cometBack++;
  check('comeback weighting favours last place', cometBack > cometFront * 3,
    `front=${cometFront} back=${cometBack}`);

  // Crate pickup grants an item.
  const crateSeg = s.built.segments.find((seg) => seg.crates.length);
  p.dist = crateSeg.z + 40;
  p.offset = crateSeg.crates[2].offset;
  p.speed = 9000;
  p.item = null;
  updateRace(s, gas, 1 / 60);
  check('driving through a crate grants an item', p.item !== null, `item=${p.item}`);

  // Slick: drop it, a rival crossing it spins exactly once.
  const rival = s.karts.find((k) => !k.isPlayer);
  p.item = 'slick'; p.itemCount = 1;
  useItem(s, p);
  check('slick drops a hazard', s.hazards.length === 1);
  const hz = s.hazards[0];
  hz.age = 2;
  rival.dist = hz.pos;
  rival.offset = hz.offset;
  rival.speed = 9000;
  rival.shieldT = 0; rival.cometT = 0; rival.invulnT = 0; rival.spinT = 0;
  const spinsBefore = rival.spins;
  updateRace(s, gas, 1 / 60);
  check('rival spins on the slick', rival.spinT > 0 && rival.spins === spinsBefore + 1);
  check('slick hit credited to owner', p.slickHits === 1);

  // Bubble eats one hit.
  rival.spinT = 0; rival.shieldT = 10; rival.invulnT = 0;
  p.item = 'slick'; p.itemCount = 1;
  useItem(s, p);
  const hz2 = s.hazards[s.hazards.length - 1];
  hz2.age = 2;
  rival.dist = hz2.pos; rival.offset = hz2.offset; rival.speed = 9000;
  updateRace(s, gas, 1 / 60);
  check('aegis bubble blocks the spin and pops', rival.spinT === 0 && rival.shieldT === 0);

  // Seeker hunts the kart ahead and lands.
  p.dist = 30000; p.speed = 9000;
  rival.dist = 34500; rival.offset = 0.2; rival.speed = 8000;
  rival.spinT = 0; rival.shieldT = 0; rival.invulnT = 0;
  for (const k of s.karts) if (k !== p && k !== rival) k.dist = 1000;
  p.item = 'seeker'; p.itemCount = 1;
  useItem(s, p);
  check('seeker launches', s.seekers.length === 1);
  for (let t = 0; t < 3 && rival.spinT <= 0; t += 1 / 30) updateRace(s, gas, 1 / 30);
  check('seeker lands and spins the target', rival.spinT > 0 && p.seekerHits === 1);

  // Gust spins neighbours; triple gives three boosts.
  p.item = 'triple'; p.itemCount = 3;
  useItem(s, p); useItem(s, p);
  check('triple ember counts down', p.item === 'triple' && p.itemCount === 1);
  useItem(s, p);
  check('triple ember empties', p.item === null);
}

// ---- offroad + reset + standings ----
{
  const s = createRace({ trackIndex: 3, mode: 'race', playerRacer: 0, seed: 4 });
  s.phase = 'racing';
  const p = s.player;
  p.dist = 24000; p.offset = 1.8; p.speed = 11500;
  for (let t = 0; t < 2.5; t += 1 / 60) { p.offset = 1.8; updateRace(s, gas, 1 / 60); }
  check('offroad caps speed hard', p.speed < 12000 * 0.62, `speed=${Math.round(p.speed)}`);
  const rows = standings(s);
  check('standings sorted by distance',
    rows.every((k, i) => i === 0 || rows[i - 1].dist >= k.dist || rows[i - 1].finished));
}

// ---- same seed, same race (determinism) ----
{
  const run = () => {
    const s = createRace({ trackIndex: 5, mode: 'rush', playerRacer: 2, seed: 77 });
    s.autopilot = true;
    runRace(s, 90, idle);
    return s.karts.map((k) => Math.round(k.dist)).join(',');
  };
  check('identical seeds race identically', run() === run());
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
