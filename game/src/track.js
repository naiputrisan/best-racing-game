// track.js — the Ember Ridge circuit: a closed Catmull-Rom loop, its geometry,
// checkpoints and lap logic. Everything about "where is the road" lives here.

export const TRACK = {
  name: 'Ember Ridge',
  laps: 3,
  roadHalfWidth: 58,
  shoulder: 26,
};

// Control points of the circuit, in world pixels. A long start straight, a
// hairpin (Turn 1 "Ember Hairpin"), S-curves, and a fast sweeping final bend.
const CONTROL = [
  [420, 1180], [760, 1360], [1150, 1410], [1520, 1300], [1820, 1080],
  [1970, 780], [1860, 480], [1500, 340], [1100, 300], [820, 460],
  [620, 720], [480, 960],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Sample the closed loop densely; each sample carries its point, tangent and
// cumulative distance so cars can ask "where am I on the lap".
export function buildTrack() {
  const n = CONTROL.length;
  const samples = [];
  const perSegment = 48;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let k = 0; k < perSegment; k++) {
      const [x, y] = catmullRom(p0, p1, p2, p3, k / perSegment);
      samples.push({ x, y, tx: 0, ty: 0, dist: 0 });
    }
  }
  let total = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    a.tx = dx / len;
    a.ty = dy / len;
    a.dist = total;
    total += len;
  }
  const track = { samples, length: total, control: CONTROL };
  // Convenience methods so cars can ask the track directly.
  track.nearestSample = (x, y) => nearestSample(track, x, y);
  track.lateralOffset = (x, y) => lateralOffset(track, x, y);
  track.lapProgress = (x, y) => lapProgress(track, x, y);
  return track;
}

// Nearest sample index to a point (coarse scan, then local refine). The track
// is small enough that a full scan every frame is cheap.
export function nearestSample(track, x, y) {
  let best = 0;
  let bestD = Infinity;
  const s = track.samples;
  for (let i = 0; i < s.length; i++) {
    const dx = s[i].x - x;
    const dy = s[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  return { index: best, dist: Math.sqrt(bestD), sample: s[best] };
}

// Signed lateral offset from the centreline: negative = left of travel.
export function lateralOffset(track, x, y) {
  const { sample, dist } = nearestSample(track, x, y);
  const nx = -sample.ty;
  const ny = sample.tx;
  const side = (x - sample.x) * nx + (y - sample.y) * ny;
  return { offset: side, dist, sample };
}

// Progress along the lap in [0, 1): sample distance over total length.
export function lapProgress(track, x, y) {
  const { sample } = nearestSample(track, x, y);
  return sample.dist / track.length;
}

// Corner names for the HUD ("next: Ember Hairpin") — one per control point.
export const CORNERS = [
  { at: 0.00, name: 'Start Straight' },
  { at: 0.10, name: 'Ember Hairpin' },
  { at: 0.22, name: 'Foxglove Bend' },
  { at: 0.34, name: 'Ridge Climb' },
  { at: 0.46, name: 'Copper Kink' },
  { at: 0.58, name: 'The Esses' },
  { at: 0.70, name: 'Lantern Sweep' },
  { at: 0.82, name: 'Old Mill Turn' },
  { at: 0.92, name: 'Final Bend' },
];

export function nextCorner(track, x, y) {
  const p = lapProgress(track, x, y);
  for (const c of CORNERS) if (c.at > p + 0.01) return c;
  return CORNERS[0];
}
