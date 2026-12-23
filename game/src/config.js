// EMBERLINE GP — every number the title screen brags about lives here:
// 8 tracks, 12 racers, 8 items, 4 modes, 12 feats. The autotest counts them.

export const GAME_TITLE = 'EMBERLINE GP';
export const TAGLINE = 'Drift to charge the ember. Release to burn.';

// ---- world constants (shared by engine and renderer) ----
export const SEG_LEN = 200;          // world units per road segment
export const RUMBLE = 3;             // segments per rumble-strip colour swap
export const ROAD_HALF = 1;          // kart offset 1.0 = road edge
export const MAX_SPEED = 12000;      // world units / second at full throttle
export const LAPS = 3;
export const RACERS_PER_RACE = 12;

// ---- racers: name, colours, and three honest stats (1..5) ----
export const RACERS = [
  { name: 'YOU',      driver: 'Ember',  kart: '#ff5a2a', suit: '#1e3a8a', helmet: '#fff3e0', speed: 3, accel: 3, grip: 3 },
  { name: 'VEX',      driver: 'Vex',    kart: '#7c3aed', suit: '#1f1633', helmet: '#c4b5fd', speed: 5, accel: 2, grip: 2 },
  { name: 'MIRA',     driver: 'Mira',   kart: '#0ea5e9', suit: '#082f49', helmet: '#e0f2fe', speed: 3, accel: 5, grip: 3 },
  { name: 'BRUNO',    driver: 'Bruno',  kart: '#16a34a', suit: '#052e16', helmet: '#bbf7d0', speed: 4, accel: 2, grip: 4 },
  { name: 'SABLE',    driver: 'Sable',  kart: '#111827', suit: '#f59e0b', helmet: '#fde68a', speed: 4, accel: 3, grip: 3 },
  { name: 'PIPPA',    driver: 'Pippa',  kart: '#ec4899', suit: '#500724', helmet: '#fbcfe8', speed: 2, accel: 5, grip: 5 },
  { name: 'KODA',     driver: 'Koda',   kart: '#b45309', suit: '#451a03', helmet: '#fed7aa', speed: 5, accel: 3, grip: 1 },
  { name: 'LUNA',     driver: 'Luna',   kart: '#e5e7eb', suit: '#312e81', helmet: '#a5b4fc', speed: 3, accel: 4, grip: 4 },
  { name: 'OTTO',     driver: 'Otto',   kart: '#0891b2', suit: '#164e63', helmet: '#a5f3fc', speed: 4, accel: 4, grip: 2 },
  { name: 'FERN',     driver: 'Fern',   kart: '#65a30d', suit: '#1a2e05', helmet: '#d9f99d', speed: 2, accel: 4, grip: 5 },
  { name: 'ROOK',     driver: 'Rook',   kart: '#dc2626', suit: '#450a0a', helmet: '#fecaca', speed: 5, accel: 1, grip: 3 },
  { name: 'NOVA',     driver: 'Nova',   kart: '#f59e0b', suit: '#78350f', helmet: '#fef3c7', speed: 3, accel: 3, grip: 4 },
];

// ---- items: what the ember crates hand out, weighted by race position ----
// weightFront / weightBack: leaders get defence, trailers get comebacks.
export const ITEMS = [
  { id: 'boost',  name: 'Ember Boost',  icon: '▲', colour: '#ff7a1a', weightFront: 30, weightBack: 22,
    blurb: 'A lungful of fire: instant boost.' },
  { id: 'triple', name: 'Triple Ember', icon: '▲▲▲', colour: '#ff3d00', weightFront: 4,  weightBack: 16,
    blurb: 'Three boosts, chained at your word.' },
  { id: 'bubble', name: 'Aegis Bubble', icon: '◎', colour: '#38bdf8', weightFront: 26, weightBack: 8,
    blurb: 'A soap-bright shield that eats one hit.' },
  { id: 'slick',  name: 'Ember Slick',  icon: '●', colour: '#a855f7', weightFront: 24, weightBack: 10,
    blurb: 'Drop a burning slick for whoever follows.' },
  { id: 'seeker', name: 'Seeker Spark', icon: '✦', colour: '#facc15', weightFront: 8,  weightBack: 20,
    blurb: 'A homing spark that hunts the kart ahead.' },
  { id: 'comet',  name: 'Comet Crown',  icon: '♛', colour: '#fde047', weightFront: 1,  weightBack: 10,
    blurb: 'Untouchable, faster, and briefly glorious.' },
  { id: 'magnet', name: 'Magnet Ring',  icon: '∩', colour: '#f472b6', weightFront: 5,  weightBack: 8,
    blurb: 'Coins leap to you; each coin is speed.' },
  { id: 'gust',   name: 'Gust Horn',    icon: '≋', colour: '#34d399', weightFront: 2,  weightBack: 6,
    blurb: 'A horn blast that spins every kart near you.' },
];
export const itemById = (id) => ITEMS.find((i) => i.id === id);

// ---- modes ----
export const MODES = [
  { id: 'prix',  name: 'EMBER CUP',   blurb: 'Four tracks, points every race, one champion.' },
  { id: 'race',  name: 'SINGLE RACE', blurb: 'Pick a track. Twelve karts. Three laps.' },
  { id: 'trial', name: 'TIME TRIAL',  blurb: 'You, the clock, and your best lap ghost time.' },
  { id: 'rush',  name: 'EMBER RUSH',  blurb: 'Crates everywhere, boost pads doubled, chaos.' },
];

// Cup order: four of the eight tracks.
export const CUP_TRACKS = [0, 2, 5, 7];
export const CUP_POINTS = [15, 12, 10, 8, 7, 6, 5, 4, 3, 2, 1, 0];

// ---- feats (achievements) ----
export const FEATS = [
  { id: 'first-win',    name: 'First Flame',     blurb: 'Win any race.' },
  { id: 'podium',       name: 'Podium Regular',  blurb: 'Finish in the top 3.' },
  { id: 'comeback',     name: 'From the Ashes',  blurb: 'Win after running last.' },
  { id: 'drift-king',   name: 'Emberline Artist', blurb: 'Bank 10 full-charge drift boosts in one race.' },
  { id: 'untouched',    name: 'Clean Sheet',     blurb: 'Win without spinning once.' },
  { id: 'coin-hoard',   name: 'Coin Baron',      blurb: 'Collect 30 coins in one race.' },
  { id: 'photo',        name: 'Photo Finish',    blurb: 'Win by less than half a second.' },
  { id: 'cup-champ',    name: 'Cup Champion',    blurb: 'Win the Ember Cup.' },
  { id: 'trial-ace',    name: 'Clockwork',       blurb: 'Set a best lap on every track.' },
  { id: 'slick-hit',    name: 'Slippery When Hot', blurb: 'Spin a rival with your Ember Slick.' },
  { id: 'seeker-hit',   name: 'Spark Hunter',    blurb: 'Land three Seeker Sparks.' },
  { id: 'all-tracks',   name: 'Grand Tourist',   blurb: 'Race on all 8 tracks.' },
];

// ---- tracks ----
// sections: [segments, curve, hill] — curve -6..6 (sign = direction),
// hill is the total rise over the section in world units. The builder eases
// curve and height in and out so the road never kinks.
// decor: which roadside billboards the renderer plants.
// sky: [top, horizon]; ground: [light, dark] grass bands; road/rumble/lane.
export const TRACKS = [
  {
    name: 'SUNSET DUNES', sub: 'Golden hour over the erg', laps: 3, decor: 'dune',
    sky: ['#2b1055', '#ff7e47'], sun: '#ffd23e', far: '#7c2d4e', near: '#a13d63',
    ground: ['#e8a04c', '#d98e3a'], road: ['#4b4453', '#453e4d'], rumble: ['#f8fafc', '#dc2626'], lane: '#fde68a',
    sections: [
      [30, 0, 0], [34, 2, 600], [26, 0, -400], [38, -3, 900], [24, 0, 0],
      [40, 4, -800], [28, -2, 300], [34, 0, 1200], [36, -4, -900], [26, 1, 0],
      [38, 3, 500], [30, 0, -1300], [34, -2, 200], [28, 0, 0],
    ],
  },
  {
    name: 'NEON HARBOR', sub: 'Rain-slick docks, midnight', laps: 3, decor: 'harbor',
    sky: ['#020617', '#164e63'], sun: '#e0f2fe', far: '#0f2a3d', near: '#123a52',
    ground: ['#0b2536', '#09202f'], road: ['#1e293b', '#1a2436'], rumble: ['#22d3ee', '#0e7490'], lane: '#67e8f9',
    sections: [
      [28, 0, 0], [36, -3, 300], [24, 0, 0], [42, 4, -200], [26, 2, 500],
      [30, 0, -500], [38, -4, 200], [28, 0, 0], [34, 3, 700], [36, -2, -700],
      [26, 0, 0], [40, 5, 100], [30, -3, -100], [26, 0, 0],
    ],
  },
  {
    name: 'PINEWOOD PASS', sub: 'Switchbacks through the pines', laps: 3, decor: 'pine',
    sky: ['#0c4a6e', '#bae6fd'], sun: '#fff7cc', far: '#166534', near: '#14532d',
    ground: ['#22c55e', '#1db954'], road: ['#57534e', '#4f4a45'], rumble: ['#ffffff', '#b91c1c'], lane: '#fef9c3',
    sections: [
      [26, 0, 400], [30, 4, 900], [22, -4, 600], [34, 0, -300], [38, -5, 1100],
      [24, 3, -600], [30, 0, 800], [36, 5, -400], [26, -3, 0], [32, 0, -1400],
      [38, -4, 500], [28, 2, -500], [30, 0, 0],
    ],
  },
  {
    name: 'CORAL COAST', sub: 'Salt air and hairpins', laps: 3, decor: 'coast',
    sky: ['#0369a1', '#7dd3fc'], sun: '#ffffff', far: '#0e7490', near: '#155e75',
    ground: ['#fde68a', '#fcd34d'], road: ['#475569', '#3f4c63'], rumble: ['#ffffff', '#0284c7'], lane: '#ffffff',
    sections: [
      [32, 0, 0], [40, 2, 400], [28, -2, -200], [30, 0, 600], [44, -3, -600],
      [26, 4, 300], [34, 0, -300], [38, 3, 900], [28, -4, -900], [32, 0, 0],
      [36, -2, 500], [30, 2, -500], [28, 0, 0],
    ],
  },
  {
    name: 'EMBER FOUNDRY', sub: 'The works never cool', laps: 3, decor: 'foundry',
    sky: ['#1c0a00', '#7c2d12'], sun: '#fb923c', far: '#431407', near: '#571f0b',
    ground: ['#292524', '#211d1b'], road: ['#3f3f46', '#37373d'], rumble: ['#f97316', '#7c2d12'], lane: '#fdba74',
    sections: [
      [28, 0, 0], [34, 3, 500], [24, -3, 0], [40, 0, 1000], [30, -4, -500],
      [36, 4, 200], [26, 0, -700], [38, -5, 600], [30, 2, 0], [34, 0, -1100],
      [40, 3, 400], [28, -2, -400], [26, 0, 0],
    ],
  },
  {
    name: 'FROSTBITE RIDGE', sub: 'Thin air, thick ice', laps: 3, decor: 'frost',
    sky: ['#1e3a8a', '#bfdbfe'], sun: '#ffffff', far: '#93c5fd', near: '#60a5fa',
    ground: ['#f8fafc', '#e2e8f0'], road: ['#64748b', '#59687c'], rumble: ['#38bdf8', '#ffffff'], lane: '#e0f2fe',
    sections: [
      [30, 0, 800], [36, -2, 700], [26, 2, -400], [40, 4, 300], [28, 0, -1000],
      [34, -4, 600], [30, 3, -200], [38, 0, 900], [32, -3, -900], [28, 0, 0],
      [36, 5, 200], [30, -2, -200], [28, 0, -800],
    ],
  },
  {
    name: 'PETAL CIRCUIT', sub: 'Blossom drift season', laps: 3, decor: 'petal',
    sky: ['#831843', '#fda4af'], sun: '#fff1f2', far: '#9d174d', near: '#be185d',
    ground: ['#86efac', '#6ee7a0'], road: ['#57534e', '#4c4742'], rumble: ['#fdf2f8', '#db2777'], lane: '#fce7f3',
    sections: [
      [28, 0, 0], [38, 3, 400], [26, -3, 200], [34, 0, -600], [42, -4, 800],
      [28, 2, -400], [32, 0, 0], [36, 4, 600], [30, -2, -600], [34, 0, 1000],
      [38, -3, -1000], [28, 1, 0], [26, 0, 0],
    ],
  },
  {
    name: 'CANYON CROWN', sub: 'The final ascent', laps: 3, decor: 'canyon',
    sky: ['#451a03', '#f59e0b'], sun: '#fef3c7', far: '#92400e', near: '#b45309',
    ground: ['#d97706', '#c26704'], road: ['#44403c', '#3b3733'], rumble: ['#fef3c7', '#991b1b'], lane: '#fde68a',
    sections: [
      [26, 0, 600], [34, -4, 1000], [24, 4, 400], [38, 0, -800], [44, 5, 900],
      [28, -3, -500], [32, 0, 1200], [40, -5, -600], [30, 3, 0], [36, 0, -1800],
      [42, 4, 500], [30, -2, -500], [28, 0, 0],
    ],
  },
];

// Medal times per track are derived from track length in the engine.
export const MEDALS = [
  { id: 'gold', name: 'GOLD', colour: '#facc15' },
  { id: 'silver', name: 'SILVER', colour: '#e5e7eb' },
  { id: 'bronze', name: 'BRONZE', colour: '#d97706' },
];
