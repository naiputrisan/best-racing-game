// car.js — car physics for the player and the AI rivals: acceleration,
// braking, steering that bites less the faster you go, off-road drag, drift
// and barrier crashes. One update function serves every car on the grid.

export const CAR_COLORS = {
  player: '#ffb020', // ember orange
  rivals: ['#2fa8ff', '#ff4d6d', '#37d67a'],
};

export const CAR_NAMES = ['You', 'Mira', 'Koda', 'Sable'];

export function makeCar(x, y, angle, color, name, isPlayer) {
  return {
    x, y, angle, speed: 0,
    color, name, isPlayer: !!isPlayer,
    width: 34, length: 54,
    offRoad: false, drifting: false,
    // AI state
    aiOffset: 0, aiTargetSpeed: 1, aiWobble: 0,
    // crash / respawn
    crashTimer: 0, finished: false, finishTime: 0,
  };
}

const MAX_SPEED = 540;      // px/s, ~218 km/h on the HUD scale
const ACCEL = 460;
const BRAKE = 760;
const REVERSE_MAX = 140;
const GRIP_ROAD = 1.0;
const GRIP_GRASS = 0.45;

// Steer input in [-1, 1]; dt in seconds. Returns nothing; mutates the car.
export function driveCar(car, steer, throttle, brake, dt, track) {
  if (car.crashTimer > 0) {
    car.crashTimer -= dt;
    car.speed *= Math.pow(0.02, dt);
    return;
  }
  const lat = track.lateralOffset(car.x, car.y);
  const half = track.roadHalfWidth;
  const onRoad = Math.abs(lat.offset) < half;
  car.offRoad = !onRoad;

  // Longitudinal: throttle, brake, reverse, drag.
  if (throttle > 0) {
    const cap = onRoad ? MAX_SPEED : MAX_SPEED * 0.42;
    if (car.speed < cap) car.speed += ACCEL * throttle * dt;
  }
  if (brake > 0) {
    if (car.speed > 0) car.speed -= BRAKE * brake * dt;
    else car.speed = Math.max(car.speed - ACCEL * 0.5 * brake * dt, -REVERSE_MAX);
  }
  const drag = onRoad ? 0.25 : 1.6;
  car.speed -= car.speed * drag * dt;
  if (car.speed < 0.5 && car.speed > -0.5 && throttle === 0 && brake === 0) car.speed = 0;
  car.speed = Math.max(-REVERSE_MAX, Math.min(MAX_SPEED, car.speed));

  // Steering: sharper at low speed, and grass halves the bite.
  const grip = onRoad ? GRIP_ROAD : GRIP_GRASS;
  const speedFactor = Math.min(1, Math.abs(car.speed) / 220);
  const turnRate = 2.9 * (0.35 + 0.65 * (1 - speedFactor * 0.55)) * grip;
  const dir = car.speed >= 0 ? 1 : -1;
  car.angle += steer * turnRate * speedFactor * dir * dt;

  // Drift: hard steering at speed slides the tail and leaves marks.
  car.drifting = onRoad && Math.abs(steer) > 0.75 && Math.abs(car.speed) > 300;
  const slide = car.drifting ? 0.35 : 0;
  const vx = Math.cos(car.angle) * car.speed;
  const vy = Math.sin(car.angle) * car.speed;
  const px = -Math.sin(car.angle);
  const py = Math.cos(car.angle);
  const lateral = (px * vx + py * vy) * slide;
  car.x += (vx - px * lateral * 0.4) * dt;
  car.y += (vy - py * lateral * 0.4) * dt;

  // Barrier: beyond the shoulder the car crashes, loses a credit (player) and
  // is towed back to the centreline.
  const beyond = Math.abs(lat.offset) - (half + 26);
  if (beyond > 70 && Math.abs(car.speed) > 120) {
    crashCar(car, track);
  } else if (beyond > 70) {
    // Creeping in the rough: push back toward the road.
    const s = track.nearestSample(car.x, car.y);
    const nx = -s.sample.ty;
    const ny = s.sample.tx;
    const push = Math.sign(lat.offset) * -1;
    car.x += nx * push * 60 * dt;
    car.y += ny * push * 60 * dt;
  }
}

export function crashCar(car, track) {
  const s = track.nearestSample(car.x, car.y);
  car.x = s.sample.x;
  car.y = s.sample.y;
  car.angle = Math.atan2(s.sample.ty, s.sample.tx);
  car.speed = 0;
  car.crashTimer = 0.9;
  car.crashed = true;
}

// Simple circle collision between two cars: push apart and trade a little
// speed. Only positions are forced apart; speeds are barely touched, so a
// bump never grinds the whole field to a halt.
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = 46;
  if (d > 0.01 && d < min) {
    const push = (min - d) / 2;
    const nx = dx / d;
    const ny = dy / d;
    a.x -= nx * push; a.y -= ny * push;
    b.x += nx * push; b.y += ny * push;
    a.speed *= 0.995;
    b.speed *= 0.995;
    return true;
  }
  return false;
}

// AI driver: chase a point a little ahead on the centreline, with a personal
// lateral offset and a target speed that eases off before sharp corners.
export function driveAI(car, track, dt, difficulty) {
  const lookAhead = 26 + Math.abs(car.speed) * 0.16;
  const s = track.nearestSample(car.x, car.y);
  const idx = (s.index + Math.round(lookAhead / 3)) % track.samples.length;
  const target = track.samples[idx];
  // Corner ahead? Measure how much the tangent turns in the next stretch.
  const ahead = track.samples[(idx + 26) % track.samples.length];
  const turn = Math.abs(target.tx * ahead.ty - target.ty * ahead.tx);
  const cornerSlow = 1 - Math.min(0.55, turn * 3.2);

  const nx = -target.ty;
  const ny = target.tx;
  const aimX = target.x + nx * car.aiOffset;
  const aimY = target.y + ny * car.aiOffset;
  const desired = Math.atan2(aimY - car.y, aimX - car.x);
  let diff = desired - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 2.2));
  const targetSpeed = MAX_SPEED * (0.86 + difficulty * 0.1) * cornerSlow;
  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed * 1.06 ? 1 : 0;
  driveCar(car, steer, throttle, brake, dt, track);
}
