// EMBER RIDGE — tuning, palette and car roster in one place.
// Palette: exactly 11 colours. 60% dusk slate, 30% asphalt + sandstone,
// <=10% ember orange, spent only on danger / reward / things you can touch.
export const PALETTE = {
  dusk: '#232833',      // 60% — night sky, ground, shadows
  asphalt: '#5B6B8C',   // 30% — road, far ridges
  sandstone: '#B28F6A', // 30% — cliffs, rails, boards
  bone: '#E8E3D5',      // text, lines, player car
  ember: '#FF5A2A',     // <=10% accent — boost, brakes, lights, sparks
  teal: '#4F8A87',
  mustard: '#BE9E63',
  rust: '#A96B5D',
  steel: '#5A7BA6',
  plum: '#7A5A8A',
  olive: '#6B7F4E',
};

export const STEP = 1 / 60;
export const LAPS = 3;
export const TRACK_HALF_WIDTH = 7;
export const START_LIGHT_MS = 650;

// 8 cars, told apart by silhouette first, colour second. The player car is
// the only bone-white wedge; every rival has its own body shape.
export const CAR_DEFS = [
  { name: 'COMET GT', body: 'wedge', color: PALETTE.bone, topSpeed: 61, accel: 27, skill: 0.97, player: true },
  { name: 'KESTREL', body: 'gt', color: PALETTE.teal, topSpeed: 61.5, accel: 26, skill: 0.99 },
  { name: 'BADGER', body: 'pickup', color: PALETTE.mustard, topSpeed: 58, accel: 29, skill: 0.94 },
  { name: 'MERIDIAN', body: 'hatch', color: PALETTE.rust, topSpeed: 57, accel: 27, skill: 0.92 },
  { name: 'LOON', body: 'bubble', color: PALETTE.steel, topSpeed: 56, accel: 26, skill: 0.9 },
  { name: 'SABLE', body: 'coupe', color: PALETTE.plum, topSpeed: 60, accel: 26, skill: 0.96 },
  { name: 'MULE', body: 'van', color: PALETTE.olive, topSpeed: 54, accel: 28, skill: 0.88 },
  { name: 'WASP', body: 'roadster', color: PALETTE.ember, topSpeed: 59, accel: 27, skill: 0.93 },
];

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const BEST_KEY = 'ember-ridge.best';
