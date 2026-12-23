// EMBERLINE GP — turns a track recipe (sections of curve + hill) into the
// segment list the engine races on and the renderer projects. Pure and
// deterministic: same recipe, same road, every run.

import { SEG_LEN } from './config.js';

const easeInOut = (a, b, t) => a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Deterministic little RNG so decor, crates and coins land identically.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Build segments: each has curve, world y at both ends, and roadside dressing.
// Item crates sit in rows across the road; coins arc along the racing line;
// boost pads reward the brave line on corner exits.
export function buildTrack(track, trackIndex, rush = false) {
  const segments = [];
  let y = 0;
  const addSegment = (curve, y1, y2) => {
    const n = segments.length;
    segments.push({
      index: n, curve, y1, y2,
      z: n * SEG_LEN,
      sprites: [],      // {kind, offset, scale}
      crates: [],       // {offset, taken, respawn}
      coins: [],        // {offset, taken}
      pad: false,       // boost pad across part of the road
      padOffset: 0,
      start: false,
    });
  };

  for (const [rawLen, curve, hill] of track.sections) {
    const len = rawLen * 4; // recipe lengths are in 4-segment beats: ~37s laps
    const startY = y;
    const endY = y + hill;
    const enter = Math.max(4, Math.floor(len * 0.3));
    const leave = Math.max(4, Math.floor(len * 0.3));
    const hold = len - enter - leave;
    for (let i = 0; i < enter; i++) {
      addSegment(easeInOut(0, curve, i / enter),
        easeInOut(startY, endY, i / len), easeInOut(startY, endY, (i + 1) / len));
    }
    for (let i = 0; i < hold; i++) {
      const t = (enter + i) / len;
      addSegment(curve, easeInOut(startY, endY, t), easeInOut(startY, endY, t + 1 / len));
    }
    for (let i = 0; i < leave; i++) {
      const t = (enter + hold + i) / len;
      addSegment(easeInOut(curve, 0, i / leave),
        easeInOut(startY, endY, t), easeInOut(startY, endY, t + 1 / len));
    }
    y = endY;
  }
  // Close the loop vertically: ease the last stretch back to y=0.
  const total = segments.length;
  const closeFrom = Math.floor(total * 0.92);
  for (let i = closeFrom; i < total; i++) {
    const t = (i - closeFrom) / (total - closeFrom);
    const seg = segments[i];
    seg.y1 = easeInOut(seg.y1, 0, t);
    seg.y2 = easeInOut(seg.y2, 0, Math.min(1, t + 1 / (total - closeFrom)));
  }
  segments[0].start = true;
  segments[1].start = true;

  const rng = makeRng(1000 + trackIndex * 7919);
  const crateEvery = rush ? 84 : 156;
  let lastPad = -999;
  for (let i = 0; i < total; i++) {
    const seg = segments[i];
    // Roadside dressing, denser on the outside of corners.
    if (i % 2 === 0 && rng() < 0.85) {
      const side = rng() < 0.5 ? -1 : 1;
      seg.sprites.push({
        kind: track.decor, offset: side * (1.7 + rng() * 2.6),
        scale: 0.8 + rng() * 0.9, variant: Math.floor(rng() * 3),
      });
    }
    if (i % 47 === 13 && rng() < 0.9) {
      const side = rng() < 0.5 ? -1 : 1;
      seg.sprites.push({
        kind: 'sign', offset: side * (1.35 + rng() * 0.3),
        scale: 0.7 + rng() * 0.4, variant: Math.floor(rng() * 4),
      });
    }
    // Item crate rows: five across, never on the start straight's first rows.
    if (i > 40 && i % crateEvery === 0) {
      for (const off of [-0.72, -0.36, 0, 0.36, 0.72]) {
        seg.crates.push({ offset: off, taken: false, respawn: 0 });
      }
    }
    // Coin arcs: eight coins sweeping across the road.
    if (i > 60 && i % 190 === 60) {
      for (let c = 0; c < 8; c++) {
        const s = segments[(i + c * 2) % total];
        s.coins.push({ offset: Math.sin(c / 7 * Math.PI * 1.4) * 0.7, taken: false });
      }
    }
    // Boost pads on corner exits (curve easing back toward straight).
    if (i > 40 && Math.abs(seg.curve) > 2.4
        && Math.abs(segments[(i + 30) % total].curve) < 0.9
        && i - lastPad > (rush ? 80 : 150)) {
      lastPad = i;
      for (let k = 0; k < 3; k++) {
        const ps = segments[(i + k) % total];
        ps.pad = true;
        ps.padOffset = clamp(-Math.sign(seg.curve) * 0.45, -0.6, 0.6);
      }
    }
  }

  const length = total * SEG_LEN;
  return { segments, length, count: total, track, index: trackIndex };
}

export function segmentAt(built, dist) {
  const n = built.count;
  const idx = Math.floor(dist / SEG_LEN) % n;
  return built.segments[(idx + n) % n];
}

// 2D outline for the minimap: a closed circuit blob whose wiggles are
// seeded by the track, so each map reads as its own circuit at a glance.
export function trackOutline(built) {
  const phase = built.index * 1.37;
  const pts = [];
  for (let i = 0; i < built.count; i++) {
    const t = (i / built.count) * Math.PI * 2 - Math.PI / 2;
    const r = 0.34 + 0.105 * Math.sin(3 * t + phase)
      + 0.065 * Math.sin(5 * t + phase * 2.1)
      + 0.04 * Math.sin(2 * t - phase);
    pts.push({ x: 0.5 + Math.cos(t) * r * 1.28, y: 0.5 + Math.sin(t) * r });
  }
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const p of pts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const w = Math.max(0.01, maxX - minX), h = Math.max(0.01, maxY - minY);
  return pts.map((p) => ({ x: (p.x - minX) / w, y: (p.y - minY) / h }));
}
