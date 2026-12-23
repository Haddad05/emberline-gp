// EMBERLINE GP — pseudo-3D renderer: projected road segments, billboard
// karts and dressing, skyline parallax, particles, HUD, menus and podium.
// Everything is drawn with canvas paths; there are no image assets.

import { FEATS, ITEMS, MAX_SPEED, MODES, RACERS, SEG_LEN, TRACKS, itemById } from './config.js';
import { formatTime, kmh, ordinal, speedRatio, standings } from './engine.js';
import { segmentAt, trackOutline } from './track.js';

export const W = 1280;
export const H = 720;
const ROAD_W = 2100;
const CAM_H = 1180;
const CAM_DEPTH = 0.84;
const PLAYER_Z = CAM_H * CAM_DEPTH;
const DRAW_DIST = 115;
const FOG_DENSITY = 4.6;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * f), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * f), 0, 255);
  const b = clamp(Math.round((n & 255) * f), 0, 255);
  return `rgb(${r},${g},${b})`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let skyScroll = 0;
  let time = 0;
  const particles = [];
  const outlineCache = new Map();

  function outline(built) {
    if (!outlineCache.has(built.index)) outlineCache.set(built.index, trackOutline(built));
    return outlineCache.get(built.index);
  }

  function spawn(x, y, vx, vy, life, size, colour, gravity = 0) {
    if (particles.length > 420) particles.shift();
    particles.push({ x, y, vx, vy, life, maxLife: life, size, colour, gravity });
  }

  // ---------- sky & backdrop ----------
  function drawSky(track, curvePull, dt) {
    skyScroll += curvePull * dt;
    const grad = ctx.createLinearGradient(0, 0, 0, H * 0.62);
    grad.addColorStop(0, track.sky[0]);
    grad.addColorStop(1, track.sky[1]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    const night = track.decor === 'harbor' || track.decor === 'foundry';
    if (night) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (let i = 0; i < 90; i++) {
        const sx = ((i * 173.3 - skyScroll * 6) % W + W) % W;
        const sy = (i * 97.7) % (H * 0.42);
        ctx.globalAlpha = 0.35 + ((i * 37) % 10) / 16;
        ctx.fillRect(sx, sy, 2, 2);
      }
      ctx.globalAlpha = 1;
    }
    // Sun / moon with a soft halo, drifting against the corners.
    const sunX = W * 0.72 - (skyScroll * 14 % (W * 1.4));
    const sunY = H * 0.30;
    const halo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 190);
    halo.addColorStop(0, track.sun);
    halo.addColorStop(0.25, 'rgba(255,210,120,0.35)');
    halo.addColorStop(1, 'rgba(255,210,120,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
    ctx.fillStyle = track.sun;
    ctx.beginPath();
    ctx.arc(sunX, sunY, night ? 34 : 46, 0, Math.PI * 2);
    ctx.fill();
    if (night) {
      ctx.fillStyle = track.sky[0];
      ctx.beginPath();
      ctx.arc(sunX + 16, sunY - 8, 30, 0, Math.PI * 2);
      ctx.fill();
    }
    // Two silhouette ridges, parallaxed.
    ridge(track.far, H * 0.555, 82, skyScroll * 22, 0.9);
    ridge(track.near, H * 0.60, 50, skyScroll * 48, 1.7);
  }

  function ridge(colour, baseY, amp, scroll, seed) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 16) {
      const t = (x + scroll) * 0.004 * seed;
      const y = baseY - Math.abs(Math.sin(t * 1.7 + seed) * amp
        + Math.sin(t * 4.3) * amp * 0.32);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  }

  // ---------- road ----------
  function project(p, camX, camY, camZ) {
    p.camX = p.worldX - camX;
    p.camY = p.worldY - camY;
    p.camZ = p.worldZ - camZ;
    p.scale = CAM_DEPTH / Math.max(1, p.camZ);
    p.screenX = Math.round(W / 2 + p.scale * p.camX * W / 2);
    p.screenY = Math.round(H / 2 - p.scale * p.camY * H / 2);
    p.screenW = Math.round(p.scale * ROAD_W * W / 2);
  }

  function polygon(x1, y1, x2, y2, x3, y3, x4, y4, colour) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
    ctx.closePath();
    ctx.fill();
  }

  function drawSegment(track, seg, x1, y1, w1, x2, y2, w2, fog) {
    const band = Math.floor(seg.index / 3) % 2;
    ctx.fillStyle = track.ground[band];
    ctx.fillRect(0, y2, W, y1 - y2);
    const r1 = w1 * 0.16, r2 = w2 * 0.16;
    polygon(x1 - w1 - r1, y1, x1 - w1, y1, x2 - w2, y2, x2 - w2 - r2, y2, track.rumble[band]);
    polygon(x1 + w1 + r1, y1, x1 + w1, y1, x2 + w2, y2, x2 + w2 + r2, y2, track.rumble[band]);
    polygon(x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2, track.road[band]);
    if (seg.start) {
      // Chequered start line.
      const cols = 10;
      for (let c = 0; c < cols; c++) {
        const t0 = c / cols, t1 = (c + 1) / cols;
        polygon(
          lerp(x1 - w1, x1 + w1, t0), y1, lerp(x1 - w1, x1 + w1, t1), y1,
          lerp(x2 - w2, x2 + w2, t1), y2, lerp(x2 - w2, x2 + w2, t0), y2,
          (c + seg.index) % 2 ? '#f8fafc' : '#111827');
      }
    } else if (band === 0) {
      const l1 = w1 * 0.022, l2 = w2 * 0.022;
      for (const laneX of [-0.36, 0.36]) {
        polygon(x1 + w1 * laneX - l1, y1, x1 + w1 * laneX + l1, y1,
          x2 + w2 * laneX + l2, y2, x2 + w2 * laneX - l2, y2, track.lane);
      }
    }
    if (seg.pad) {
      const px1 = x1 + w1 * seg.padOffset, px2 = x2 + w2 * seg.padOffset;
      const pw1 = w1 * 0.42, pw2 = w2 * 0.42;
      const pulse = 0.75 + Math.sin(time * 9 + seg.index) * 0.25;
      ctx.globalAlpha = pulse;
      polygon(px1 - pw1, y1, px1 + pw1, y1, px2 + pw2, y2, px2 - pw2, y2, '#f97316');
      ctx.globalAlpha = 1;
      polygon(px1 - pw1 * 0.55, y1, px1 + pw1 * 0.55, y1,
        px2 + pw2 * 0.55, y2, px2 - pw2 * 0.55, y2, '#fde68a');
    }
    if (fog > 0.02) {
      ctx.globalAlpha = fog;
      ctx.fillStyle = track.sky[1];
      ctx.fillRect(0, y2, W, y1 - y2);
      ctx.globalAlpha = 1;
    }
  }

  // ---------- billboards ----------
  function drawDecor(kind, variant, x, y, w) {
    if (w < 4) return;
    const h = w * 1.5;
    ctx.save();
    ctx.translate(x, y);
    if (kind === 'pine' || kind === 'petal') {
      ctx.fillStyle = '#5b3a1e';
      ctx.fillRect(-w * 0.05, -h * 0.28, w * 0.1, h * 0.28);
      const leaf = kind === 'pine' ? ['#14532d', '#166534', '#15803d'][variant]
        : ['#f9a8d4', '#f472b6', '#fbcfe8'][variant];
      ctx.fillStyle = leaf;
      for (let i = 0; i < 3; i++) {
        const tw = w * (0.95 - i * 0.24), ty = -h * (0.22 + i * 0.26);
        ctx.beginPath();
        ctx.moveTo(-tw / 2, ty); ctx.lineTo(tw / 2, ty); ctx.lineTo(0, ty - h * 0.42);
        ctx.closePath(); ctx.fill();
      }
    } else if (kind === 'dune' || kind === 'canyon') {
      ctx.fillStyle = ['#b45309', '#92400e', '#d97706'][variant];
      ctx.beginPath();
      ctx.moveTo(-w * 0.7, 0); ctx.lineTo(-w * 0.42, -h * 0.75);
      ctx.lineTo(w * 0.3, -h * 0.92); ctx.lineTo(w * 0.62, -h * 0.4);
      ctx.lineTo(w * 0.72, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.moveTo(-w * 0.42, -h * 0.75); ctx.lineTo(w * 0.3, -h * 0.92);
      ctx.lineTo(w * 0.1, -h * 0.3); ctx.lineTo(-w * 0.2, -h * 0.2);
      ctx.closePath(); ctx.fill();
      if (kind === 'dune' && variant === 1) { // lone palm
        ctx.strokeStyle = '#166534'; ctx.lineWidth = Math.max(2, w * 0.05);
        for (let i = 0; i < 5; i++) {
          const a = -Math.PI * (0.15 + i * 0.18);
          ctx.beginPath();
          ctx.moveTo(0, -h * 0.95);
          ctx.quadraticCurveTo(Math.cos(a) * w * 0.4, -h * 0.95 + Math.sin(a) * w * 0.4 - w * 0.12,
            Math.cos(a) * w * 0.62, -h * 0.95 + Math.sin(a) * w * 0.5 + w * 0.1);
          ctx.stroke();
        }
      }
    } else if (kind === 'harbor' || kind === 'foundry') {
      const body = kind === 'harbor' ? ['#123a52', '#0f2a3d', '#164e63'][variant]
        : ['#3f2a1d', '#2b1a10', '#4a2c17'][variant];
      ctx.fillStyle = body;
      ctx.fillRect(-w * 0.42, -h, w * 0.84, h);
      ctx.fillStyle = kind === 'harbor' ? '#22d3ee' : '#fb923c';
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 3; c++) {
          if ((r * 3 + c + variant) % 3 !== 0) {
            ctx.globalAlpha = 0.85;
            ctx.fillRect(-w * 0.32 + c * w * 0.24, -h * 0.88 + r * h * 0.2, w * 0.13, h * 0.1);
          }
        }
      }
      ctx.globalAlpha = 1;
      if (kind === 'foundry') { // chimney with ember smoke glow
        ctx.fillStyle = '#292524';
        ctx.fillRect(w * 0.18, -h * 1.3, w * 0.16, h * 0.34);
        ctx.fillStyle = 'rgba(249,115,22,0.8)';
        ctx.beginPath(); ctx.arc(w * 0.26, -h * 1.34, w * 0.09, 0, Math.PI * 2); ctx.fill();
      } else { // crane arm
        ctx.strokeStyle = '#0ea5e9'; ctx.lineWidth = Math.max(2, w * 0.045);
        ctx.beginPath();
        ctx.moveTo(-w * 0.3, -h); ctx.lineTo(w * 0.55, -h * 1.22);
        ctx.lineTo(w * 0.55, -h * 0.8); ctx.stroke();
      }
    } else if (kind === 'coast') {
      if (variant === 0) { // lighthouse
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(-w * 0.2, 0); ctx.lineTo(-w * 0.13, -h); ctx.lineTo(w * 0.13, -h);
        ctx.lineTo(w * 0.2, 0); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(-w * 0.165, -h * 0.72, w * 0.33, h * 0.2);
        ctx.fillRect(-w * 0.145, -h * 0.38, w * 0.29, h * 0.2);
        ctx.fillStyle = '#fde68a';
        ctx.beginPath(); ctx.arc(0, -h * 1.04, w * 0.13, 0, Math.PI * 2); ctx.fill();
      } else { // beach umbrella + rock
        ctx.fillStyle = ['#0ea5e9', '#f472b6', '#facc15'][variant];
        ctx.beginPath();
        ctx.arc(0, -h * 0.55, w * 0.55, Math.PI, 0); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#78350f'; ctx.lineWidth = Math.max(2, w * 0.04);
        ctx.beginPath(); ctx.moveTo(0, -h * 0.55); ctx.lineTo(w * 0.08, 0); ctx.stroke();
      }
    } else if (kind === 'frost') {
      ctx.fillStyle = ['#e0f2fe', '#bae6fd', '#f0f9ff'][variant];
      ctx.beginPath();
      ctx.moveTo(-w * 0.55, 0); ctx.lineTo(-w * 0.12, -h * 1.05);
      ctx.lineTo(w * 0.28, -h * 0.55); ctx.lineTo(w * 0.55, 0);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(56,189,248,0.45)';
      ctx.beginPath();
      ctx.moveTo(-w * 0.12, -h * 1.05); ctx.lineTo(w * 0.28, -h * 0.55);
      ctx.lineTo(w * 0.05, 0); ctx.lineTo(-w * 0.2, 0);
      ctx.closePath(); ctx.fill();
    } else if (kind === 'sign') {
      ctx.fillStyle = '#334155';
      ctx.fillRect(-w * 0.045, -h * 0.62, w * 0.09, h * 0.62);
      const cols = ['#ff5a2a', '#0ea5e9', '#facc15', '#ec4899'];
      ctx.fillStyle = cols[variant % 4];
      roundRect(-w * 0.5, -h * 1.05, w, h * 0.46, w * 0.08);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = `900 ${Math.max(6, w * 0.3)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(['GP', '▲▲', 'EMBER', 'GO!'][variant % 4], 0, -h * 0.82);
    }
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ---------- karts ----------
  function drawKart(kart, x, y, w, opts = {}) {
    if (w < 7) return;
    const r = RACERS[kart.racerIdx];
    const h = w * 0.78;
    const spin = kart.spinT > 0 ? Math.sin((1.15 - kart.spinT) * Math.PI * 4) * 0.9 : 0;
    const tilt = clamp(kart.steerVis, -1.7, 1.7) * 0.10 + spin;
    const bounce = kart.speed > 100 ? Math.sin(time * 31 + kart.grid * 2.1) * h * 0.008 * speedRatio(kart) : 0;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.ellipse(x, y + h * 0.02, w * 0.52, h * 0.10, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(x, y + bounce);
    ctx.rotate(tilt);
    if (kart.cometT > 0) {
      const glow = ctx.createRadialGradient(0, -h * 0.4, w * 0.1, 0, -h * 0.4, w * 0.85);
      glow.addColorStop(0, 'rgba(253,224,71,0.55)');
      glow.addColorStop(1, 'rgba(253,224,71,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(-w, -h * 1.4, w * 2, h * 1.6);
    }
    // Rear wheels (big, planted) then fronts.
    const wheel = (wx, wy, ww, wh) => {
      ctx.fillStyle = '#111827';
      roundRect(wx - ww / 2, wy - wh, ww, wh, ww * 0.32); ctx.fill();
      ctx.fillStyle = '#374151';
      roundRect(wx - ww * 0.30, wy - wh * 0.82, ww * 0.6, wh * 0.62, ww * 0.2); ctx.fill();
      ctx.fillStyle = '#9ca3af';
      ctx.beginPath(); ctx.arc(wx, wy - wh * 0.5, ww * 0.17, 0, Math.PI * 2); ctx.fill();
    };
    wheel(-w * 0.40, 0, w * 0.21, h * 0.42);
    wheel(w * 0.40, 0, w * 0.21, h * 0.42);
    wheel(-w * 0.335, -h * 0.30, w * 0.15, h * 0.30);
    wheel(w * 0.335, -h * 0.30, w * 0.15, h * 0.30);
    // Body: nose tapering away, wide rear deck.
    const bodyGrad = ctx.createLinearGradient(0, -h * 0.75, 0, 0);
    bodyGrad.addColorStop(0, shade(r.kart, 1.25));
    bodyGrad.addColorStop(0.55, r.kart);
    bodyGrad.addColorStop(1, shade(r.kart, 0.62));
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(-w * 0.26, -h * 0.64);
    ctx.quadraticCurveTo(0, -h * 0.76, w * 0.26, -h * 0.64);
    ctx.lineTo(w * 0.34, -h * 0.40);
    ctx.quadraticCurveTo(w * 0.47, -h * 0.34, w * 0.45, -h * 0.13);
    ctx.quadraticCurveTo(0, -h * 0.02, -w * 0.45, -h * 0.13);
    ctx.quadraticCurveTo(-w * 0.47, -h * 0.34, -w * 0.34, -h * 0.40);
    ctx.closePath(); ctx.fill();
    // Side pods with a darker intake slit.
    ctx.fillStyle = shade(r.kart, 0.72);
    roundRect(-w * 0.46, -h * 0.34, w * 0.17, h * 0.17, h * 0.05); ctx.fill();
    roundRect(w * 0.29, -h * 0.34, w * 0.17, h * 0.17, h * 0.05); ctx.fill();
    ctx.fillStyle = 'rgba(10,10,16,0.55)';
    roundRect(-w * 0.43, -h * 0.29, w * 0.11, h * 0.07, h * 0.03); ctx.fill();
    roundRect(w * 0.32, -h * 0.29, w * 0.11, h * 0.07, h * 0.03); ctx.fill();
    // Racing stripe + number roundel.
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.beginPath();
    ctx.moveTo(-w * 0.075, -h * 0.70); ctx.lineTo(w * 0.075, -h * 0.70);
    ctx.lineTo(w * 0.11, -h * 0.10); ctx.lineTo(-w * 0.11, -h * 0.10);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.font = `900 ${Math.max(7, w * 0.17)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(kart.racerIdx + 1), 0, -h * 0.30);
    // Spoiler on struts.
    ctx.fillStyle = shade(r.kart, 0.7);
    ctx.fillRect(-w * 0.30, -h * 0.66, w * 0.055, h * 0.2);
    ctx.fillRect(w * 0.245, -h * 0.66, w * 0.055, h * 0.2);
    const wingGrad = ctx.createLinearGradient(-w * 0.48, 0, w * 0.48, 0);
    wingGrad.addColorStop(0, shade(r.kart, 0.75));
    wingGrad.addColorStop(0.5, shade(r.kart, 1.3));
    wingGrad.addColorStop(1, shade(r.kart, 0.75));
    ctx.fillStyle = wingGrad;
    roundRect(-w * 0.48, -h * 0.80, w * 0.96, h * 0.15, h * 0.05); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillRect(-w * 0.46, -h * 0.745, w * 0.30, h * 0.045);
    ctx.fillRect(w * 0.16, -h * 0.745, w * 0.30, h * 0.045);
    // Exhausts + boost flames.
    for (const ex of [-0.17, 0.17]) {
      ctx.fillStyle = '#1f2937';
      ctx.beginPath(); ctx.arc(w * ex, -h * 0.10, w * 0.052, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#6b7280';
      ctx.beginPath(); ctx.arc(w * ex, -h * 0.10, w * 0.033, 0, Math.PI * 2); ctx.fill();
      if (kart.boostT > 0) {
        const fl = h * (0.34 + Math.sin(time * 47 + ex * 20) * 0.09);
        const fg = ctx.createLinearGradient(0, -h * 0.08, 0, fl);
        fg.addColorStop(0, '#fff7cc'); fg.addColorStop(0.35, '#fbbf24');
        fg.addColorStop(0.7, '#f97316'); fg.addColorStop(1, 'rgba(220,38,38,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(w * ex - w * 0.055, -h * 0.06);
        ctx.quadraticCurveTo(w * ex, fl, w * ex + w * 0.055, -h * 0.06);
        ctx.closePath(); ctx.fill();
      }
    }
    // Driver: suit, arms to the wheel, helmet with visor stripe.
    ctx.fillStyle = r.suit;
    ctx.beginPath();
    ctx.moveTo(-w * 0.145, -h * 0.52);
    ctx.quadraticCurveTo(0, -h * 0.84, w * 0.145, -h * 0.52);
    ctx.lineTo(w * 0.12, -h * 0.34); ctx.lineTo(-w * 0.12, -h * 0.34);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = r.suit;
    ctx.lineWidth = Math.max(2, w * 0.055);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-w * 0.15, -h * 0.62); ctx.lineTo(-w * 0.20, -h * 0.78);
    ctx.moveTo(w * 0.15, -h * 0.62); ctx.lineTo(w * 0.20, -h * 0.78);
    ctx.stroke();
    const helmR = w * 0.132;
    const helmGrad = ctx.createRadialGradient(-helmR * 0.35, -h * 0.98, helmR * 0.2, 0, -h * 0.92, helmR * 1.25);
    helmGrad.addColorStop(0, shade(r.helmet, 1.12));
    helmGrad.addColorStop(1, shade(r.helmet, 0.72));
    ctx.fillStyle = helmGrad;
    ctx.beginPath(); ctx.arc(0, -h * 0.92, helmR, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = r.kart;
    ctx.beginPath();
    ctx.arc(0, -h * 0.92, helmR, Math.PI * 1.08, Math.PI * 1.92);
    ctx.lineTo(0, -h * 0.92); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.ellipse(-helmR * 0.38, -h * 1.0, helmR * 0.30, helmR * 0.16, -0.6, 0, Math.PI * 2);
    ctx.fill();
    // Aegis bubble.
    if (kart.shieldT > 0) {
      ctx.strokeStyle = 'rgba(56,189,248,0.9)';
      ctx.lineWidth = Math.max(2, w * 0.018);
      ctx.fillStyle = 'rgba(56,189,248,0.13)';
      ctx.beginPath(); ctx.ellipse(0, -h * 0.48, w * 0.58, h * 0.66, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(224,242,254,0.75)';
      ctx.beginPath();
      ctx.ellipse(-w * 0.18, -h * 0.78, w * 0.20, h * 0.16, -0.7, Math.PI * 0.9, Math.PI * 1.7);
      ctx.stroke();
    }
    ctx.restore();

    if (opts.nameTag && (w > 48 || kart.isPlayer)) {
      ctx.font = `800 ${clamp(w * 0.13, 11, 19)}px system-ui, sans-serif`;
      const label = kart.isPlayer ? 'YOU ▼' : kart.name;
      const tw = ctx.measureText(label).width + 16;
      // Keep the whole tag on screen even for karts at the road's edge.
      const tx = clamp(x, tw / 2 + 6, W - tw / 2 - 6);
      ctx.fillStyle = kart.isPlayer ? 'rgba(255,90,42,0.92)' : 'rgba(10,12,20,0.62)';
      roundRect(tx - tw / 2, y - h * 1.32, tw, 22, 11); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, tx, y - h * 1.32 + 11);
    }
  }

  function drawCrate(x, y, w) {
    if (w < 5) return;
    const bob = Math.sin(time * 3.4 + x * 0.01) * w * 0.10;
    const cy = y - w * 0.85 + bob;
    const glow = ctx.createRadialGradient(x, cy, 2, x, cy, w * 1.05);
    glow.addColorStop(0, 'rgba(255,150,50,0.55)');
    glow.addColorStop(1, 'rgba(255,150,50,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - w * 1.1, cy - w * 1.1, w * 2.2, w * 2.2);
    ctx.save();
    ctx.translate(x, cy);
    ctx.rotate(Math.sin(time * 2.2 + x * 0.013) * 0.22);
    const s = w * 0.52;
    const grad = ctx.createLinearGradient(-s, -s, s, s);
    grad.addColorStop(0, '#fde68a'); grad.addColorStop(0.5, '#f97316'); grad.addColorStop(1, '#c2410c');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -s); ctx.lineTo(s * 0.78, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 0.78, 0);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,247,204,0.95)';
    ctx.lineWidth = Math.max(1.5, w * 0.045);
    ctx.stroke();
    // Flame glyph.
    ctx.fillStyle = '#fff7cc';
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.52);
    ctx.quadraticCurveTo(s * 0.34, -s * 0.05, s * 0.20, s * 0.30);
    ctx.quadraticCurveTo(s * 0.10, s * 0.52, 0, s * 0.52);
    ctx.quadraticCurveTo(-s * 0.24, s * 0.44, -s * 0.22, s * 0.05);
    ctx.quadraticCurveTo(-s * 0.20, -s * 0.22, 0, -s * 0.52);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath();
    ctx.ellipse(x, y, w * 0.42, w * 0.10, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCoin(x, y, w) {
    if (w < 4) return;
    const squash = Math.abs(Math.cos(time * 4.2 + x * 0.02)) * 0.85 + 0.15;
    const cy = y - w * 0.62 + Math.sin(time * 3 + x * 0.015) * w * 0.06;
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = Math.max(1.5, w * 0.07);
    ctx.beginPath();
    ctx.ellipse(x, cy, w * 0.34 * squash, w * 0.42, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.ellipse(x, cy, w * 0.20 * squash, w * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawSlick(x, y, w) {
    if (w < 5) return;
    ctx.fillStyle = 'rgba(88,28,135,0.88)';
    ctx.beginPath();
    ctx.ellipse(x, y - w * 0.05, w * 0.55, w * 0.17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(168,85,247,0.8)';
    ctx.beginPath();
    ctx.ellipse(x - w * 0.1, y - w * 0.08, w * 0.34, w * 0.10, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      const fx = x + (i - 1) * w * 0.26;
      const fh = w * (0.30 + Math.sin(time * 13 + i * 2.4 + x) * 0.09);
      ctx.fillStyle = i === 1 ? '#fbbf24' : '#f97316';
      ctx.beginPath();
      ctx.moveTo(fx - w * 0.09, y - w * 0.08);
      ctx.quadraticCurveTo(fx, y - fh, fx + w * 0.09, y - w * 0.08);
      ctx.closePath(); ctx.fill();
    }
  }

  // ---------- race scene ----------
  function drawRace(state, dt, opts = {}) {
    time += dt;
    const { built, track, player } = state;
    // Countdown grid reveal: pull the camera back, up and centred so the
    // whole twelve-kart grid is in frame, then ease into the chase camera
    // during the last light so GO! starts from the normal view.
    let gridPull = 0;
    if (state.phase === 'countdown') {
      const t = clamp((state.countT - 0.55) / 0.75, 0, 1);
      gridPull = t * t * (3 - 2 * t);
    }
    const rawPosition = player.dist - PLAYER_Z - gridPull * 4600;
    const position = ((rawPosition % built.length) + built.length) % built.length;
    const baseSeg = segmentAt(built, position);
    const basePct = ((position % SEG_LEN) + SEG_LEN) % SEG_LEN / SEG_LEN;
    const playerSeg = segmentAt(built, player.dist);
    const playerPct = ((player.dist % SEG_LEN) + SEG_LEN) % SEG_LEN / SEG_LEN;
    const playerY = lerp(playerSeg.y1, playerSeg.y2, playerPct);
    const camY = CAM_H * (1 + gridPull * 0.78) + playerY;
    const camXBase = player.offset * ROAD_W * 0.78 * (1 - gridPull);

    drawSky(track, playerSeg.curve * speedRatio(player) * 0.55, dt);
    ctx.fillStyle = track.ground[1];
    ctx.fillRect(0, H * 0.52, W, H * 0.48);

    // Project every visible segment.
    let maxY = H;
    let x = 0;
    let dx = -(baseSeg.curve * basePct);
    const visible = [];
    for (let n = 0; n < DRAW_DIST; n++) {
      const seg = built.segments[(baseSeg.index + n) % built.count];
      seg.looped = seg.index < baseSeg.index;
      seg.fog = 1 - Math.exp(-FOG_DENSITY * Math.pow(n / DRAW_DIST, 2) * 0.55);
      seg.clip = maxY;
      const camZ = position - (seg.looped ? built.length : 0);
      seg.p1 = { worldX: x, worldY: seg.y1, worldZ: seg.z };
      seg.p2 = { worldX: x + dx, worldY: seg.y2, worldZ: seg.z + SEG_LEN };
      project(seg.p1, camXBase, camY, camZ);
      project(seg.p2, camXBase, camY, camZ);
      x += dx;
      dx += seg.curve;
      seg.visible = seg.p1.camZ > CAM_DEPTH && seg.p2.screenY < seg.p1.screenY
        && seg.p2.screenY < maxY;
      if (seg.visible) {
        drawSegment(track, seg,
          seg.p1.screenX, seg.p1.screenY, seg.p1.screenW,
          seg.p2.screenX, seg.p2.screenY, seg.p2.screenW, seg.fog);
        maxY = seg.p1.screenY;
        visible.push(seg);
      }
    }

    // Billboards back to front, clipped by the hill crest in front of them.
    const kartSeg = new Map();
    for (const kart of state.karts) {
      const seg = segmentAt(built, kart.dist);
      if (!kartSeg.has(seg.index)) kartSeg.set(seg.index, []);
      kartSeg.get(seg.index).push(kart);
    }
    for (let n = visible.length - 1; n >= 0; n--) {
      const seg = visible[n];
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, seg.clip);
      ctx.clip();
      const scale = seg.p1.scale;
      const destX = (offset) => seg.p1.screenX + scale * offset * ROAD_W * W / 2;
      const sortedSprites = [...seg.sprites].sort((a, b) => Math.abs(b.offset) - Math.abs(a.offset));
      for (const spr of sortedSprites) {
        if (seg.p1.camZ < 900 + gridPull * 2200) continue; // beside the camera: would fill the screen (wider during the grid reveal)
        const worldW = spr.kind === 'sign' ? 640
          : (spr.kind === 'harbor' || spr.kind === 'foundry') ? 1120
          : (spr.kind === 'dune' || spr.kind === 'canyon' || spr.kind === 'frost') ? 1450 : 1050;
        const w = scale * worldW * W / 2 * spr.scale;
        drawDecor(spr.kind, spr.variant, destX(spr.offset), seg.p1.screenY, w);
      }
      for (const crate of seg.crates) {
        if (!crate.taken && seg.p1.camZ > 700) drawCrate(destX(crate.offset), seg.p1.screenY, scale * 390 * W / 2);
      }
      for (const coin of seg.coins) {
        if (!coin.taken && seg.p1.camZ > 700) drawCoin(destX(coin.offset), seg.p1.screenY, scale * 135 * W / 2);
      }
      for (const hz of state.hazards) {
        if (Math.floor(hz.pos / SEG_LEN) === seg.index) {
          drawSlick(destX(hz.offset), seg.p1.screenY, scale * 780 * W / 2);
        }
      }
      for (const sk of state.seekers) {
        if (segmentAt(built, sk.dist).index === seg.index) {
          const sx = destX(sk.offset);
          const sy = seg.p1.screenY - scale * 700 * H / 2;
          const sw = Math.max(6, scale * 390 * W / 2);
          const glow = ctx.createRadialGradient(sx, sy, 1, sx, sy, sw);
          glow.addColorStop(0, '#fff7cc'); glow.addColorStop(0.4, '#facc15');
          glow.addColorStop(1, 'rgba(249,115,22,0)');
          ctx.fillStyle = glow;
          ctx.fillRect(sx - sw, sy - sw, sw * 2, sw * 2);
          spawn(sx, sy, (Math.random() - 0.5) * 30, 40, 0.4, 5, '#fbbf24');
        }
      }
      const here = (kartSeg.get(seg.index) ?? [])
        .sort((a, b) => a.dist - b.dist);
      for (const kart of here) {
        if (opts.hideKarts) continue; // results screen: podium karts only
        // Behind the camera; during the countdown reveal the rows behind
        // the player are part of the grid shot, so the cull moves with it.
        if (kart.dist < player.dist - 500 - gridPull * 5200) continue;
        const pct = ((kart.dist % SEG_LEN) + SEG_LEN) % SEG_LEN / SEG_LEN;
        const kScale = lerp(seg.p1.scale, seg.p2.scale, pct);
        const kx = lerp(seg.p1.screenX, seg.p2.screenX, pct)
          + kScale * kart.offset * ROAD_W * W / 2;
        const ky = lerp(seg.p1.screenY, seg.p2.screenY, pct);
        const kw = kScale * 452 * W / 2;
        kart._screen = { x: kx, y: ky, w: kw };
        drawKart(kart, kx, ky, kw, { nameTag: !kart.isPlayer || state.phase === 'countdown' });
        if (kart.drifting && kw > 60) {
          for (const side of [-0.4, 0.4]) {
            spawn(kx + side * kw, ky - kw * 0.05,
              -kart.driftDir * 130 + (Math.random() - 0.5) * 60,
              -30 - Math.random() * 50, 0.55, kw * 0.075,
              kart.ember > 0.66 ? '#f97316' : kart.ember > 0.33 ? '#fbbf24' : '#e5e7eb');
          }
        }
        if (kart.boostT > 0 && kw > 60) {
          spawn(kx + (Math.random() - 0.5) * kw * 0.4, ky + kw * 0.12,
            (Math.random() - 0.5) * 40, 190, 0.32, kw * 0.09, '#fb923c');
        }
      }
      ctx.restore();
    }

    // Start gantry over the line when it is in view.
    drawGantry(state, visible);

    // Particles.
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.gravity * dt;
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1) * 0.5;
      ctx.fillStyle = p.colour;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - p.life / p.maxLife), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Speed lines at full boost.
    if (player.boostT > 0 && speedRatio(player) > 0.85) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + time * 2;
        const r0 = 330 + Math.sin(time * 23 + i * 3.1) * 60;
        ctx.beginPath();
        ctx.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0 * 0.62);
        ctx.lineTo(W / 2 + Math.cos(a) * (r0 + 90), H / 2 + Math.sin(a) * (r0 + 90) * 0.62);
        ctx.stroke();
      }
    }
  }

  function drawGantry(state, visible) {
    const seg = visible.find((s) => s.index === 0);
    if (!seg || seg.p1.screenW < 40) return;
    const { screenX: x, screenY: y, screenW: w } = seg.p1;
    const postH = w * 0.60;
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(x - w * 1.22, y - postH, w * 0.07, postH);
    ctx.fillRect(x + w * 1.15, y - postH, w * 0.07, postH);
    const grad = ctx.createLinearGradient(x - w * 1.25, 0, x + w * 1.25, 0);
    grad.addColorStop(0, '#c2410c'); grad.addColorStop(0.5, '#ff5a2a'); grad.addColorStop(1, '#c2410c');
    ctx.fillStyle = grad;
    roundRect(x - w * 1.28, y - postH - w * 0.24, w * 2.56, w * 0.26, w * 0.05);
    ctx.fill();
    ctx.fillStyle = '#fff7ed';
    const bannerText = `EMBERLINE GP · ${state.track.name}`;
    let bannerFs = clamp(w * 0.155, 10, 44);
    ctx.font = `900 ${bannerFs}px system-ui, sans-serif`;
    const bannerTw = ctx.measureText(bannerText).width;
    if (bannerTw > w * 2.56 - 28) {
      bannerFs *= (w * 2.56 - 28) / bannerTw;
      ctx.font = `900 ${bannerFs}px system-ui, sans-serif`;
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(bannerText, x, y - postH - w * 0.11);
    // Chequered flags on the posts.
    for (const side of [-1.22, 1.15]) {
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 4; c++) {
          ctx.fillStyle = (r + c) % 2 ? '#f8fafc' : '#111827';
          ctx.fillRect(x + w * side + c * w * 0.055, y - postH + r * w * 0.055, w * 0.055, w * 0.055);
        }
      }
    }
  }

  // ---------- HUD ----------
  function panel(x, y, w, h, alpha = 0.55) {
    ctx.fillStyle = `rgba(8,10,18,${alpha})`;
    roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  function drawHud(state, ui) {
    const p = state.player;
    // Position + lap, top left.
    panel(18, 16, 218, 104);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#fff';
    ctx.font = '900 56px system-ui, sans-serif';
    const placeText = state.mode === 'trial' ? 'SOLO' : ordinal(p.place);
    ctx.fillText(placeText, 34, 74);
    if (state.mode !== 'trial') {
      const placeW = ctx.measureText(placeText).width;
      ctx.font = '700 24px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillText(`/ ${state.karts.length}`, 40 + placeW, 74);
    }
    ctx.font = '800 25px system-ui, sans-serif';
    ctx.fillStyle = '#fdba74';
    ctx.fillText(`LAP ${Math.min(p.lap, state.laps)}/${state.laps}`, 34, 108);

    // Timer, top centre.
    panel(W / 2 - 128, 16, 256, 76);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = '900 38px ui-monospace, monospace';
    ctx.fillText(state.phase === 'countdown' ? 'GET READY' : formatTime(state.time), W / 2, 56);
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText(p.bestLap ? `BEST LAP ${formatTime(p.bestLap)}` : state.track.name, W / 2, 80);

    drawMinimap(state);
    drawStandings(state);
    drawSpeedo(state);
    drawItemSlot(state);
    if (state.phase !== 'countdown') drawEmberGauge(state);

    // Coins.
    ctx.textAlign = 'left';
    ctx.font = '900 24px system-ui, sans-serif';
    ctx.fillStyle = '#facc15';
    ctx.beginPath(); ctx.arc(42, 158, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(`× ${p.coins}`, 62, 167);

    if (state.phase === 'countdown') drawCountdown(state);
    if (state.messageT > 0 && state.message) {
      const a = clamp(state.messageT, 0, 1);
      ctx.globalAlpha = a;
      ctx.font = '900 64px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 10;
      ctx.strokeStyle = 'rgba(20,8,0,0.75)';
      ctx.strokeText(state.message, W / 2, 196);
      ctx.fillStyle = state.message === 'GO!' ? '#4ade80' : '#fff7ed';
      ctx.fillText(state.message, W / 2, 196);
      ctx.globalAlpha = 1;
    }
    if (ui.paused) {
      ctx.fillStyle = 'rgba(4,6,12,0.62)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff';
      ctx.font = '900 58px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PAUSED', W / 2, H / 2 - 30);
      ctx.font = '600 24px system-ui, sans-serif';
      ctx.fillText('Esc / P resume · R reset to track · Q quit to menu', W / 2, H / 2 + 24);
    }
  }

  function drawCountdown(state) {
    const t = state.countT;
    const lit = t > 2.7 ? 0 : t > 1.8 ? 1 : t > 0.9 ? 2 : 3;
    panel(W / 2 - 150, 104, 300, 108, 0.68);
    for (let i = 0; i < 3; i++) {
      const cx = W / 2 - 82 + i * 82;
      ctx.fillStyle = i < lit ? '#ef4444' : '#374151';
      ctx.beginPath(); ctx.arc(cx, 150, 30, 0, Math.PI * 2); ctx.fill();
      if (i < lit) {
        ctx.fillStyle = 'rgba(239,68,68,0.35)';
        ctx.beginPath(); ctx.arc(cx, 150, 44, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.fillStyle = '#fff';
    ctx.font = '800 21px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.track.name, W / 2, 200);
    // Rev meter: hold gas into the green for a rocket start.
    const p = state.player;
    panel(W / 2 - 190, H - 148, 380, 62, 0.68);
    ctx.font = '800 17px system-ui, sans-serif';
    ctx.fillStyle = '#fdba74';
    ctx.fillText('HOLD ↑ — KEEP THE NEEDLE IN THE GREEN', W / 2, H - 122);
    const bx = W / 2 - 164, bw = 328;
    ctx.fillStyle = '#1f2937';
    roundRect(bx, H - 112, bw, 16, 8); ctx.fill();
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(bx + bw * (0.62 / 1.25), H - 112, bw * (0.36 / 1.25), 16);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(bx + bw * (1.08 / 1.25), H - 112, bw * (0.17 / 1.25), 16);
    ctx.fillStyle = '#fff';
    const nx = bx + bw * clamp(p.rev / 1.25, 0, 1);
    ctx.fillRect(nx - 3, H - 118, 6, 28);
  }

  function drawMinimap(state) {
    const pts = outline(state.built);
    const mx = W - 216, my = 16, mw = 198, mh = 158;
    panel(mx, my, mw, mh, 0.5);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach((pt, i) => {
      const px = mx + 16 + pt.x * (mw - 32);
      const py = my + 14 + pt.y * (mh - 44);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
    // Start tick.
    ctx.fillStyle = '#facc15';
    ctx.fillRect(mx + 13 + pts[0].x * (mw - 32), my + 11 + pts[0].y * (mh - 44), 7, 7);
    for (const kart of state.karts) {
      const frac = ((kart.dist % state.built.length) + state.built.length) % state.built.length
        / state.built.length;
      const pt = pts[Math.floor(frac * (pts.length - 1))];
      const px = mx + 16 + pt.x * (mw - 32);
      const py = my + 14 + pt.y * (mh - 44);
      ctx.fillStyle = kart.isPlayer ? '#ff5a2a' : RACERS[kart.racerIdx].kart;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = kart.isPlayer ? 2.4 : 1.2;
      ctx.beginPath();
      ctx.arc(px, py, kart.isPlayer ? 6.5 : 4.4, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.track.name, mx + mw / 2, my + mh - 8);
  }

  function drawStandings(state) {
    if (state.mode === 'trial') return;
    const rows = standings(state);
    const p = state.player;
    const show = rows.slice(0, 5);
    if (!show.includes(p)) show.push(p);
    panel(18, 196, 196, 34 + show.length * 30, 0.55);
    ctx.textAlign = 'left';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillText('STANDINGS', 32, 220);
    show.forEach((kart, i) => {
      const y = 248 + i * 30;
      ctx.fillStyle = RACERS[kart.racerIdx].kart;
      roundRect(30, y - 15, 20, 20, 5); ctx.fill();
      ctx.font = kart.isPlayer ? '900 19px system-ui, sans-serif' : '700 18px system-ui, sans-serif';
      ctx.fillStyle = kart.isPlayer ? '#ffb59d' : '#fff';
      ctx.fillText(`${kart.place}. ${kart.name}`, 58, y + 2);
      if (kart.item) {
        ctx.fillStyle = itemById(kart.item).colour;
        ctx.font = '900 16px system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(itemById(kart.item).icon, 200, y + 2);
        ctx.textAlign = 'left';
      }
    });
  }

  function drawSpeedo(state) {
    const p = state.player;
    const cx = W - 128, cy = H - 108, r = 86;
    panel(cx - 104, cy - 104, 208, 196, 0.42);
    ctx.lineWidth = 13;
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.78, Math.PI * 2.22);
    ctx.stroke();
    const frac = clamp(kmh(p) / 240, 0, 1);
    const grad = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
    grad.addColorStop(0, '#38bdf8'); grad.addColorStop(0.6, '#facc15'); grad.addColorStop(1, '#ef4444');
    ctx.strokeStyle = grad;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.78, Math.PI * (0.78 + 1.44 * frac));
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = '900 52px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(kmh(p)), cx, cy + 16);
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText('km/h', cx, cy + 42);
    if (p.boostT > 0) {
      ctx.fillStyle = '#fb923c';
      ctx.font = '900 19px system-ui, sans-serif';
      ctx.fillText('▲ BOOST', cx, cy - 46);
    }
  }

  function drawItemSlot(state) {
    const p = state.player;
    const x = 18, y = H - 148;
    panel(x, y, 196, 130, 0.68);
    ctx.textAlign = 'center';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillText('ITEM — SPACE / E', x + 98, y + 26);
    if (p.item) {
      const item = itemById(p.item);
      const pulse = 1 + Math.sin(time * 6) * 0.05;
      ctx.save();
      ctx.translate(x + 98, y + 66);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = item.colour;
      ctx.font = '900 52px system-ui, sans-serif';
      ctx.fillText(item.icon, 0, 18);
      ctx.restore();
      ctx.fillStyle = '#fff';
      ctx.font = '900 20px system-ui, sans-serif';
      ctx.fillText(p.item === 'triple' ? `${item.name} ×${p.itemCount}` : item.name, x + 98, y + 110);
    } else {
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 7]);
      roundRect(x + 62, y + 40, 72, 56, 12);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = '700 16px system-ui, sans-serif';
      ctx.fillText('grab an ember crate', x + 98, y + 110);
    }
    if (p.shieldT > 0) {
      ctx.fillStyle = '#38bdf8';
      ctx.font = '900 16px system-ui, sans-serif';
      ctx.fillText('◎ AEGIS UP', x + 98, y - 10);
    }
    if (p.cometT > 0) {
      ctx.fillStyle = '#fde047';
      ctx.font = '900 16px system-ui, sans-serif';
      ctx.fillText('♛ COMET!', x + 98, y - 10);
    }
  }

  function drawEmberGauge(state) {
    const p = state.player;
    const w = 360, x = W / 2 - w / 2, y = H - 76;
    panel(x - 14, y - 34, w + 28, 92, 0.5);
    ctx.textAlign = 'left';
    ctx.font = '900 16px system-ui, sans-serif';
    ctx.fillStyle = '#fdba74';
    ctx.fillText('EMBER — drift to charge, release to boost', x, y - 12);
    // Ember charge bar with tier ticks.
    ctx.fillStyle = '#1f2937';
    roundRect(x, y, w, 20, 10); ctx.fill();
    if (p.ember > 0.01) {
      const grad = ctx.createLinearGradient(x, 0, x + w, 0);
      grad.addColorStop(0, '#facc15'); grad.addColorStop(0.55, '#f97316'); grad.addColorStop(1, '#fff7cc');
      ctx.fillStyle = grad;
      roundRect(x, y, Math.max(14, w * p.ember), 20, 10); ctx.fill();
      if (p.ember >= 0.98) {
        ctx.fillStyle = '#fff';
        ctx.font = '900 17px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('EMBER BURST READY — RELEASE!', W / 2, y + 16);
        ctx.textAlign = 'left';
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (const t of [0.32, 0.66, 0.98]) ctx.fillRect(x + w * t, y - 3, 2.5, 26);
    // Tyre heat.
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillStyle = p.heat > 0.75 ? '#f87171' : 'rgba(255,255,255,0.65)';
    ctx.fillText(p.heat > 0.75 ? 'TYRES COOKING — grip fading!' : 'TYRE HEAT', x, y + 42);
    ctx.fillStyle = '#1f2937';
    roundRect(x + 118, y + 30, w - 118, 11, 6); ctx.fill();
    ctx.fillStyle = p.heat > 0.75 ? '#ef4444' : '#f59e0b';
    if (p.heat > 0.02) { roundRect(x + 118, y + 30, Math.max(10, (w - 118) * p.heat), 11, 6); ctx.fill(); }
  }

  // ---------- menus ----------
  function backdrop(trackIdx) {
    const track = TRACKS[trackIdx % TRACKS.length];
    drawSky(track, 0.12, 0.016);
    ctx.fillStyle = track.ground[0];
    ctx.fillRect(0, H * 0.62, W, H * 0.38);
    // A road sweeping to the horizon for flavour.
    polygon(W * 0.30, H, W * 0.70, H, W * 0.535, H * 0.62, W * 0.465, H * 0.62, track.road[0]);
    polygon(W * 0.285, H, W * 0.30, H, W * 0.465, H * 0.62, W * 0.455, H * 0.62, track.rumble[1]);
    polygon(W * 0.70, H, W * 0.715, H, W * 0.545, H * 0.62, W * 0.535, H * 0.62, track.rumble[1]);
    ctx.fillStyle = 'rgba(6,8,16,0.34)';
    ctx.fillRect(0, 0, W, H);
  }

  function logo(y, scale = 1) {
    ctx.textAlign = 'center';
    ctx.save();
    ctx.translate(W / 2, y);
    ctx.scale(scale, scale);
    ctx.font = 'italic 900 92px system-ui, sans-serif';
    const grad = ctx.createLinearGradient(-330, 0, 330, 0);
    grad.addColorStop(0, '#fde68a'); grad.addColorStop(0.45, '#ff7a1a'); grad.addColorStop(1, '#dc2626');
    ctx.lineWidth = 14;
    ctx.strokeStyle = 'rgba(30,8,0,0.85)';
    ctx.strokeText('EMBERLINE', 0, 0);
    ctx.fillStyle = grad;
    ctx.fillText('EMBERLINE', 0, 0);
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.lineWidth = 9;
    ctx.strokeText('G R A N D   P R I X', 0, 52);
    ctx.fillStyle = '#fff7ed';
    ctx.fillText('G R A N D   P R I X', 0, 52);
    ctx.restore();
  }

  function button(ui, x, y, w, h, label, action, selected, sub = '') {
    ui.buttons.push({ x, y, w, h, action });
    const hover = ui.mouse.x >= x && ui.mouse.x <= x + w && ui.mouse.y >= y && ui.mouse.y <= y + h;
    ctx.fillStyle = selected ? 'rgba(255,90,42,0.92)' : hover ? 'rgba(255,255,255,0.22)' : 'rgba(8,10,18,0.66)';
    roundRect(x, y, w, h, 14); ctx.fill();
    ctx.strokeStyle = selected ? '#ffd9c7' : 'rgba(255,255,255,0.28)';
    ctx.lineWidth = selected ? 3 : 1.5;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = '900 25px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + w / 2, y + (sub ? 36 : h / 2 + 9));
    if (sub) {
      ctx.font = '600 16.5px system-ui, sans-serif';
      ctx.fillStyle = selected ? '#ffe8d6' : 'rgba(255,255,255,0.72)';
      ctx.fillText(sub, x + w / 2, y + 62);
    }
  }

  function drawTitle(ui) {
    time += 0.016;
    backdrop(ui.trackSel);
    logo(150);
    ctx.textAlign = 'center';
    ctx.font = '700 23px system-ui, sans-serif';
    ctx.fillStyle = '#ffe8d6';
    ctx.fillText('Drift to charge the ember. Release to burn. Mind the tyre heat.', W / 2, 248);
    ctx.font = '800 19px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('8 tracks · 12 racers · 8 items · 4 modes · 12 feats', W / 2, 282);
    MODES.forEach((mode, i) => {
      button(ui, W / 2 - 300, 306 + i * 80, 600, 70, mode.name,
        { type: 'mode', index: i }, ui.modeSel === i, mode.blurb);
    });
    button(ui, W / 2 - 300, 630, 292, 50, 'HOW TO PLAY (H)', { type: 'help' }, false);
    button(ui, W / 2 + 8, 630, 292, 50, 'FEATS (F)', { type: 'feats' }, false);
    ctx.font = '600 18px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText('↑↓ choose · Enter confirm · click works too · M mute', W / 2, H - 26);
  }

  function drawTrackSelect(ui) {
    time += 0.016;
    backdrop(ui.trackSel);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = '900 46px system-ui, sans-serif';
    ctx.fillText(ui.mode === 'cup' ? 'EMBER CUP' : 'CHOOSE YOUR TRACK', W / 2, 74);
    TRACKS.forEach((track, i) => {
      const col = i % 4, row = Math.floor(i / 4);
      const x = 56 + col * 300, y = 110 + row * 232, w = 272, h = 208;
      const sel = ui.trackSel === i;
      ui.buttons.push({ x, y, w, h, action: { type: 'track', index: i } });
      const grad = ctx.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, track.sky[0]); grad.addColorStop(0.62, track.sky[1]);
      grad.addColorStop(0.63, track.ground[0]); grad.addColorStop(1, track.ground[1]);
      ctx.fillStyle = grad;
      roundRect(x, y, w, h, 16); ctx.fill();
      ctx.strokeStyle = sel ? '#ff5a2a' : 'rgba(255,255,255,0.35)';
      ctx.lineWidth = sel ? 5 : 2;
      ctx.stroke();
      // Mini outline.
      const fake = { index: i, segments: null };
      void fake;
      ctx.fillStyle = track.sun;
      ctx.beginPath(); ctx.arc(x + w * 0.78, y + 52, 20, 0, Math.PI * 2); ctx.fill();
      polygon(x + w * 0.34, y + h, x + w * 0.66, y + h, x + w * 0.54, y + h * 0.63,
        x + w * 0.46, y + h * 0.63, track.road[0]);
      ctx.fillStyle = 'rgba(6,8,16,0.55)';
      roundRect(x, y + h - 74, w, 74, 16); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '900 23px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(track.name, x + w / 2, y + h - 42);
      ctx.font = '600 15.5px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      const rec = ui.records.bestLap[i];
      ctx.fillText(rec ? `${track.sub} · best ${formatTime(rec)}` : track.sub, x + w / 2, y + h - 16);
    });
    ctx.font = '600 18px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('Arrow keys choose · Enter race · Esc back', W / 2, H - 24);
  }

  function drawRacerSelect(ui) {
    time += 0.016;
    backdrop(ui.trackSel);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = '900 46px system-ui, sans-serif';
    ctx.fillText('PICK YOUR KART', W / 2, 70);
    RACERS.forEach((racer, i) => {
      const col = i % 6, row = Math.floor(i / 6);
      const x = 52 + col * 200, y = 104 + row * 248, w = 182, h = 226;
      const sel = ui.racerSel === i;
      ui.buttons.push({ x, y, w, h, action: { type: 'racer', index: i } });
      panel(x, y, w, h, sel ? 0.78 : 0.52);
      if (sel) {
        ctx.strokeStyle = '#ff5a2a'; ctx.lineWidth = 4;
        roundRect(x, y, w, h, 14); ctx.stroke();
      }
      const fakeKart = {
        racerIdx: i, grid: i, speed: 0, steerVis: 0, spinT: 0,
        boostT: sel ? 1 : 0, shieldT: 0, cometT: 0, name: racer.name, isPlayer: false,
      };
      drawKart(fakeKart, x + w / 2, y + 138, 128, {});
      ctx.fillStyle = '#fff';
      ctx.font = '900 22px system-ui, sans-serif';
      ctx.fillText(racer.driver.toUpperCase(), x + w / 2, y + 168);
      const stats = [['SPD', racer.speed], ['ACC', racer.accel], ['GRP', racer.grip]];
      stats.forEach(([label, v], s) => {
        const sy = y + 182 + s * 15;
        ctx.font = '800 11.5px system-ui, sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.textAlign = 'left';
        ctx.fillText(label, x + 16, sy + 4);
        for (let d = 0; d < 5; d++) {
          ctx.fillStyle = d < v ? '#fb923c' : 'rgba(255,255,255,0.22)';
          ctx.beginPath();
          ctx.arc(x + 58 + d * 20, sy, 6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.textAlign = 'center';
      });
    });
    ctx.font = '600 18px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('Arrow keys choose · Enter to the grid · Esc back', W / 2, H - 24);
  }

  function drawHelp(ui) {
    time += 0.016;
    backdrop(0);
    logo(120, 0.72);
    panel(W / 2 - 430, 216, 860, 400, 0.72);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff';
    ctx.font = '700 22px system-ui, sans-serif';
    const lines = [
      '↑ / W — accelerate        ↓ / S — brake',
      '← → / A D — steer          Shift — drift (charge the ember!)',
      'Space / E — use item       R — reset to track',
      'P / Esc — pause            M — mute',
      '',
      'Hold a drift through a corner: the ember gauge fills yellow →',
      'orange → white. Release for a boost; release at full charge for',
      'an EMBER BURST with a shield. Drifting cooks your tyres — hot',
      'tyres grip less, so ease off between corners.',
      '',
      'Ember crates hand out 8 items; leaders get defence, trailers',
      'get comebacks. Coins are speed. Orange pads are free boost.',
    ];
    lines.forEach((line, i) => ctx.fillText(line, W / 2 - 390, 268 + i * 32));
    button(ui, W / 2 - 150, 632, 300, 56, 'BACK', { type: 'back' }, true);
  }

  function drawResults(state, ui) {
    drawRace(state, 0.016, { hideKarts: true });
    ctx.fillStyle = 'rgba(4,6,12,0.45)';
    ctx.fillRect(0, 0, W, H);
    const rows = ui.results;
    const p = state.player;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = '900 54px system-ui, sans-serif';
    const headline = state.mode === 'trial'
      ? `TIME TRIAL — ${formatTime(p.finishTime)}`
      : p.place === 1 ? '★ YOU WIN!' : `FINISHED ${ordinal(p.place).toUpperCase()}`;
    ctx.fillText(headline, W / 2, 84);
    if (ui.medal) {
      ctx.font = '900 26px system-ui, sans-serif';
      ctx.fillStyle = { gold: '#facc15', silver: '#e5e7eb', bronze: '#f59e0b' }[ui.medal];
      ctx.fillText(`● ${ui.medal.toUpperCase()} MEDAL`, W / 2, 122);
    }
    // Podium: top three karts on blocks.
    const podiumOrder = [rows[1], rows[0], rows[2]].filter(Boolean);
    const heights = [86, 128, 62];
    podiumOrder.forEach((row, i) => {
      const cx = W / 2 + (i - 1) * 215;
      const baseY = 468;
      const bh = heights[i];
      ctx.fillStyle = ['#9ca3af', '#facc15', '#d97706'][i];
      roundRect(cx - 95, baseY - bh, 190, bh, 10); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.font = '900 44px system-ui, sans-serif';
      ctx.fillText(String(row.place), cx, baseY - bh / 2 + 16);
      const fakeKart = { ...row.kart, spinT: 0, boostT: 0, shieldT: 0, cometT: 0, steerVis: 0, speed: 0 };
      drawKart(fakeKart, cx, baseY - bh - 6, 176, {});
      ctx.fillStyle = '#fff';
      ctx.font = '900 24px system-ui, sans-serif';
      ctx.fillText(row.kart.isPlayer ? 'YOU' : row.kart.name, cx, baseY + 36);
      ctx.font = '700 19px ui-monospace, monospace';
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillText(formatTime(row.projected), cx, baseY + 62);
    });
    // Full classification, two columns.
    panel(34, 150, 294, 44 + rows.length * 27, 0.6);
    ctx.textAlign = 'left';
    ctx.font = '900 18px system-ui, sans-serif';
    ctx.fillStyle = '#fdba74';
    ctx.fillText(ui.cup ? `EMBER CUP — RACE ${ui.cup.race + 1} OF 4` : 'CLASSIFICATION', 54, 180);
    rows.forEach((row, i) => {
      const y = 210 + i * 27;
      ctx.fillStyle = RACERS[row.kart.racerIdx].kart;
      roundRect(52, y - 14, 18, 18, 4); ctx.fill();
      ctx.font = row.kart.isPlayer ? '900 19px system-ui, sans-serif' : '700 18px system-ui, sans-serif';
      ctx.fillStyle = row.kart.isPlayer ? '#ffb59d' : '#fff';
      ctx.fillText(`${row.place}. ${row.kart.isPlayer ? 'YOU' : row.kart.name}`, 78, y);
      ctx.textAlign = 'right';
      ctx.font = '700 16px ui-monospace, monospace';
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillText(ui.cup ? `${ui.cup.points[row.kart.racerIdx]} pts` : formatTime(row.projected), 312, y);
      ctx.textAlign = 'left';
    });
    // Player stats card.
    panel(W - 328, 150, 294, 196, 0.6);
    ctx.font = '900 18px system-ui, sans-serif';
    ctx.fillStyle = '#fdba74';
    ctx.fillText('YOUR RACE', W - 308, 182);
    ctx.font = '700 19px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    const stats = [
      `Best lap      ${formatTime(p.bestLap)}`,
      `Coins         ${p.coins}`,
      `Full boosts   ${p.fullBoosts}`,
      `Spins         ${p.spins}`,
      `Top speed     ${kmh({ speed: MAX_SPEED * 1.3 })} km/h`,
    ];
    stats.forEach((s, i) => ctx.fillText(s, W - 308, 216 + i * 28));
    if (ui.newFeats.length) {
      ctx.fillStyle = '#facc15';
      ctx.font = '900 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`★ FEAT UNLOCKED: ${ui.newFeats.map((f) => f.name).join(' · ')}`, W / 2, 576);
    }
    const label = ui.cup && ui.cup.race < 3 ? 'NEXT RACE →'
      : ui.cup ? 'CUP RESULTS' : 'RACE AGAIN';
    button(ui, W / 2 - 330, 606, 300, 62, label, { type: 'again' }, true);
    button(ui, W / 2 + 30, 606, 300, 62, 'MAIN MENU', { type: 'menu' }, false);
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText('Enter = continue · Esc = menu', W / 2, 700);
  }

  function drawCupFinal(ui) {
    time += 0.016;
    backdrop(7);
    logo(130, 0.8);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.fillText(ui.cupChampion ? '★ EMBER CUP CHAMPION!' : 'EMBER CUP — FINAL STANDINGS', W / 2, 268);
    const rows = ui.cupStandings;
    panel(W / 2 - 290, 300, 580, 44 + rows.length * 30, 0.66);
    rows.forEach((row, i) => {
      const y = 342 + i * 30;
      ctx.fillStyle = RACERS[row.racerIdx].kart;
      roundRect(W / 2 - 262, y - 15, 20, 20, 5); ctx.fill();
      ctx.textAlign = 'left';
      ctx.font = row.isPlayer ? '900 21px system-ui, sans-serif' : '700 20px system-ui, sans-serif';
      ctx.fillStyle = row.isPlayer ? '#ffb59d' : '#fff';
      ctx.fillText(`${i + 1}. ${row.isPlayer ? 'YOU' : RACERS[row.racerIdx].name}`, W / 2 - 230, y);
      ctx.textAlign = 'right';
      ctx.fillText(`${row.points} pts`, W / 2 + 252, y);
    });
    button(ui, W / 2 - 170, H - 96, 340, 60, 'MAIN MENU', { type: 'menu' }, true);
  }

  function drawFeats(ui) {
    time += 0.016;
    backdrop(4);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.fillText(`FEATS — ${ui.records.feats.length} / ${FEATS.length}`, W / 2, 76);
    FEATS.forEach((feat, i) => {
      const col = i % 3, row = Math.floor(i / 3);
      const x = 64 + col * 400, y = 116 + row * 122, w = 376, h = 104;
      const got = ui.records.feats.includes(feat.id);
      panel(x, y, w, h, got ? 0.78 : 0.5);
      ctx.textAlign = 'left';
      ctx.font = '900 34px system-ui, sans-serif';
      ctx.fillStyle = got ? '#facc15' : 'rgba(255,255,255,0.3)';
      ctx.fillText(got ? '★' : '☆', x + 20, y + 52);
      ctx.font = '900 22px system-ui, sans-serif';
      ctx.fillStyle = got ? '#fff' : 'rgba(255,255,255,0.55)';
      ctx.fillText(feat.name, x + 70, y + 42);
      ctx.font = '600 16.5px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.fillText(feat.blurb, x + 70, y + 70);
    });
    button(ui, W / 2 - 150, H - 92, 300, 56, 'BACK', { type: 'back' }, true);
  }

  return {
    draw(state, ui, dt) {
      ui.buttons = [];
      switch (ui.screen) {
        case 'title': drawTitle(ui); break;
        case 'tracks': drawTrackSelect(ui); break;
        case 'racers': drawRacerSelect(ui); break;
        case 'help': drawHelp(ui); break;
        case 'feats': drawFeats(ui); break;
        case 'results': drawResults(state, ui); break;
        case 'cupFinal': drawCupFinal(ui); break;
        default:
          drawRace(state, dt);
          drawHud(state, ui);
      }
    },
    burst(x, y, colour, n = 16) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 60 + Math.random() * 220;
        spawn(x, y, Math.cos(a) * sp, Math.sin(a) * sp - 60, 0.7, 5, colour, 260);
      }
    },
  };
}
