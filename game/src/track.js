// The mountain ribbon: one closed Catmull-Rom loop with real elevation, two
// hairpins that punish late braking, and three ember boost strips.
// All geometry is derived from the sample table below — physics, road mesh,
// minimap and AI all read the same numbers, so nothing can disagree.
// three.js arrives as a classic script and sets window.THREE.
const THREE = window.THREE;
import { TRACK_HALF_WIDTH } from './config.js';

// Control points (x, height, z), in lap order. The start line sits mid-way
// along the opening straight; the loop climbs to the first hairpin, drops
// through the esses, sweeps the far ridge and dives into the second.
const CONTROL = [
  [160, 3, -4], [210, 4, -14], [290, 9, 20], [330, 18, 90],
  [345, 26, 150], [315, 27, 195], [255, 22, 185], [215, 14, 130],
  [150, 8, 160], [90, 6, 110], [40, 9, 150], [-30, 12, 120],
  [-80, 8, 40], [-60, 2, -60], [-10, 0, -115], [70, 1, -100],
  [95, 2, -45], [110, 2, 6],
];

export const SAMPLES = 600;

export function buildTrack(random) {
  const points = CONTROL.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(points, true, 'centripetal', 0.5);
  const pos = [];
  const tan = [];
  const cum = [0];
  let prev = curve.getPointAt(0);
  for (let i = 0; i <= SAMPLES; i += 1) {
    const t = i / SAMPLES;
    const p = curve.getPointAt(t);
    pos.push(p);
    tan.push(curve.getTangentAt(t).normalize());
    if (i > 0) cum.push(cum[i - 1] + p.distanceTo(prev));
    prev = p;
  }
  const length = cum[SAMPLES];
  // Curvature per sample, from the turn of the tangent.
  const curveAt = [];
  for (let i = 0; i < SAMPLES; i += 1) {
    const a = tan[i];
    const b = tan[(i + 1) % SAMPLES];
    const angle = Math.acos(Math.min(1, Math.max(-1, a.dot(b))));
    curveAt.push(angle / (length / SAMPLES));
  }
  // Hairpins: runs where curvature stays high. Braking early through one
  // keeps your line; arriving hot pushes you wide.
  const hairpins = [];
  let run = null;
  for (let i = 0; i < SAMPLES; i += 1) {
    if (curveAt[i] > 0.028 && !run) run = { start: i };
    if (curveAt[i] <= 0.028 && run) {
      run.end = i;
      if (run.end - run.start > 6) hairpins.push(run);
      run = null;
    }
  }
  if (run) { run.end = SAMPLES; hairpins.push(run); }
  const hairpinZones = hairpins.map((h) => ({
    s0: (h.start / SAMPLES) * length,
    s1: (h.end / SAMPLES) * length,
    peak: Math.max(...curveAt.slice(h.start, h.end)),
  })).filter((z) => z.s0 < length - 30); // drop the closed-loop seam artefact at the join
  // Three boost strips, always on a straight, always in the same places.
  const boosts = [0.16, 0.52, 0.83].map((f) => f * length);

  function sampleAt(s) {
    const wrapped = ((s % length) + length) % length;
    const target = wrapped;
    // Binary search the cumulative table.
    let lo = 0;
    let hi = SAMPLES;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] < target) lo = mid + 1; else hi = mid;
    }
    const i = Math.max(1, lo);
    const f = (target - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
    const p = pos[i - 1].clone().lerp(pos[i], f);
    const t = tan[i - 1].clone().lerp(tan[i], f).normalize();
    const idx = (i - 1) % SAMPLES;
    return { pos: p, tangent: t, curvature: curveAt[idx], index: idx };
  }

  function leftNormal(tangent) {
    return new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
  }

  // World position for a car at arc length s, lateral offset lat (left +).
  function placeAt(s, lat, out = new THREE.Vector3()) {
    const { pos, tangent } = sampleAt(s);
    const n = leftNormal(tangent);
    return out.set(pos.x + n.x * lat, pos.y, pos.z + n.z * lat);
  }

  // The ideal line: out wide before a corner, tight at the apex, out wide after.
  function racingLineLat(s) {
    const { curvature, index } = sampleAt(s);
    if (curvature < 0.012) return 0;
    const ahead = sampleAt(s + 18);
    const side = Math.sign(
      (ahead.tangent.x * sampleAt(s).tangent.z - ahead.tangent.z * sampleAt(s).tangent.x) || 1,
    );
    return -side * 3.2;
  }

  function cornerSpeed(s) {
    const { curvature } = sampleAt(s);
    return Math.min(62, Math.max(16, Math.sqrt(12 / Math.max(0.004, curvature))));
  }

  // Trackside scatter: rocks and scrub, always clear of the road.
  const scatter = [];
  for (let i = 0; i < 220; i += 1) {
    const s = random() * length;
    const side = random() < 0.5 ? -1 : 1;
    const lat = side * (TRACK_HALF_WIDTH + 5 + random() * 55);
    const p = placeAt(s, lat);
    scatter.push({ x: p.x, y: p.y - 0.4, z: p.z, scale: 0.8 + random() * 2.6, kind: random() < 0.45 ? 'rock' : 'scrub', rot: random() * Math.PI * 2 });
  }

  return {
    length, sampleAt, placeAt, racingLineLat, cornerSpeed,
    hairpinZones, boosts, scatter, samples: SAMPLES,
    minimap() {
      const pts = [];
      for (let i = 0; i < SAMPLES; i += 12) pts.push([pos[i].x, pos[i].z]);
      return pts;
    },
  };
}
