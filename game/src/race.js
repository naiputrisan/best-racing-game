// race.js — the race itself: countdown, laps, checkpoints, positions, timing,
// score and credits. The player starts with 3 credits; a barrier crash costs
// one, and running out ends the race (DNF). Finishing 3 laps ends it with a
// final score: position bonus plus a time bonus.

import { buildTrack, nextCorner } from './track.js';
import { makeCar, driveCar, driveAI, collideCars, CAR_COLORS, CAR_NAMES } from './car.js';

export const TOTAL_LAPS = 3;
export const START_CREDITS = 3;
export const MAX_SPEED = 540;

const POSITION_BONUS = [5000, 3000, 2000, 1000];

export function createRace() {
  const track = buildTrack();
  const cars = [];
  // Grid: player at the back, rivals ahead, all on the start straight facing
  // along the track (sample 0 is the start/finish line).
  const s0 = track.samples[0];
  const grid = [
    { slot: 0, color: CAR_COLORS.rivals[0], name: CAR_NAMES[1], player: false },
    { slot: 1, color: CAR_COLORS.rivals[1], name: CAR_NAMES[2], player: false },
    { slot: 2, color: CAR_COLORS.rivals[2], name: CAR_NAMES[3], player: false },
    { slot: 3, color: CAR_COLORS.player, name: CAR_NAMES[0], player: true },
  ];
  for (const g of grid) {
    const back = g.slot * 70;
    const side = g.slot % 2 === 0 ? -28 : 28;
    const spacing = track.length / track.samples.length;
    const idx = (track.samples.length - Math.round(back / spacing) + track.samples.length) % track.samples.length;
    const s = track.samples[idx];
    const nx = -s.ty;
    const ny = s.tx;
    const car = makeCar(
      s.x + nx * side, s.y + ny * side,
      Math.atan2(s.ty, s.tx), g.color, g.name, g.player,
    );
    car.aiOffset = g.player ? 0 : (g.slot % 2 === 0 ? -24 : 24) + (g.slot - 1) * 6;
    car.difficulty = g.player ? 0 : 0.55 + g.slot * 0.12;
    cars.push(car);
  }
  const player = cars.find((c) => c.isPlayer);

  const race = {
    track, cars, player,
    phase: 'title', // title | countdown | racing | finished
    countdown: 0,
    raceTime: 0,
    lap: 1,
    checkpoints: [false, false, false, false],
    credits: START_CREDITS,
    score: 0,
    overtakes: 0,
    lapTimes: [],
    lapStart: 0,
    bestLap: null,
    position: 4,
    prevPosition: 4,
    finishReason: '', // 'finished' | 'dnf'
    finalScore: 0,
    totalTime: 0,
    particles: [],
    skidMarks: [],
    messages: [],
    lastProgress: track.lapProgress(player.x, player.y),
    nextCornerName: 'Ember Hairpin',
  };
  for (const c of cars) { c.lapDone = 0; c._lastProg = track.lapProgress(c.x, c.y); }

  race.startCountdown = () => {
    race.phase = 'countdown';
    race.countdown = 3.2;
    race.raceTime = 0;
    race.lap = 1;
    race.checkpoints = [false, false, false, false];
    race.credits = START_CREDITS;
    race.score = 0;
    race.overtakes = 0;
    race.lapTimes = [];
    race.lapStart = 0;
    race.bestLap = null;
    race.position = 4;
    race.prevPosition = 4;
    race.finishReason = '';
    race.finalScore = 0;
    race.messages = [];
  };

  race.addMessage = (text) => {
    race.messages.push({ text, ttl: 2.2 });
  };

  race.finish = (reason) => {
    race.phase = 'finished';
    race.finishReason = reason;
    race.totalTime = race.raceTime;
    if (reason === 'finished') {
      const timeBonus = Math.max(0, 6000 - Math.floor(race.totalTime) * 12);
      race.finalScore = race.score + POSITION_BONUS[race.position - 1] + timeBonus;
    } else {
      race.finalScore = race.score;
    }
  };

  // Rank by laps completed, then progress along the current lap.
  function rankCars() {
    const scored = cars.map((c) => {
      const prog = track.lapProgress(c.x, c.y);
      // Wrap detection per car, so a rival that laps you actually counts.
      if (c._lastProg > 0.92 && prog < 0.08) c.lapDone = (c.lapDone || 0) + 1;
      c._lastProg = prog;
      const lapDone = c.lapDone || 0;
      return { car: c, key: lapDone * 10 + prog };
    });
    scored.sort((a, b) => b.key - a.key);
    scored.forEach((s, i) => { s.car.raceRank = i + 1; });
    return scored;
  }

  race.update = (input, audio, dt) => {
    dt = Math.min(dt, 0.05);
    if (race.phase === 'title') {
      if (input.consumeStart()) { race.startCountdown(); audio.countdown(true); }
      return;
    }
    if (race.phase === 'finished') {
      if (input.consumeRestart()) resetRace(race);
      // Let the cars roll gently on the results screen.
      for (const c of race.cars) { c.speed *= Math.pow(0.1, dt); c.x += Math.cos(c.angle) * c.speed * dt; c.y += Math.sin(c.angle) * c.speed * dt; }
      return;
    }
    if (race.phase === 'countdown') {
      race.countdown -= dt;
      if (race.countdown <= 0) { race.phase = 'racing'; race.lapStart = 0; }
      return;
    }

    // Racing.
    race.raceTime += dt;
    const p = race.player;
    if (race.demo) driveAI(p, race.track, dt, 0.9);
    else driveCar(p, input.steer(), input.throttle(), input.brakePedal(), dt, race.track);
    for (const c of race.cars) {
      if (!c.isPlayer && !c.finished) driveAI(c, race.track, dt, c.difficulty);
    }
    for (let i = 0; i < race.cars.length; i++) {
      for (let j = i + 1; j < race.cars.length; j++) collideCars(race.cars[i], race.cars[j]);
    }

    // Player crash costs a credit.
    if (p.crashed) {
      p.crashed = false;
      race.credits -= 1;
      audio.crash();
      race.addMessage(race.credits > 0 ? `CRASH! ${race.credits} credit${race.credits === 1 ? '' : 's'} left` : 'CRASH! No credits left');
      if (race.credits <= 0) { race.finish('dnf'); return; }
    }

    // Checkpoints at 25/50/75% of the lap; the finish line only counts once
    // all three are passed, so cutting the track cannot fake a lap.
    const prog = track.lapProgress(p.x, p.y);
    const marks = [0.25, 0.5, 0.75];
    marks.forEach((m, i) => {
      if (!race.checkpoints[i] && prog > m && race.lastProgress < m + 0.5) {
        race.checkpoints[i] = true;
        race.score += 250;
      }
    });
    // Crossing the line (progress wraps from ~1 to ~0). The grid sits just
    // behind the line, so ignore crossings in the first seconds of the race.
    if (race.raceTime > 5 && race.lastProgress > 0.92 && prog < 0.08) {
      if (race.checkpoints.every(Boolean)) {
        const lapTime = race.raceTime - race.lapStart;
        race.lapTimes.push(lapTime);
        if (!race.bestLap || lapTime < race.bestLap) race.bestLap = lapTime;
        race.lapStart = race.raceTime;
        race.score += 1000;
        if (race.lap >= TOTAL_LAPS) {
          p.finished = true;
          p.finishTime = race.raceTime;
          // Rivals keep their order by progress; rank once more, then finish.
          rankCars();
          race.finish('finished');
          return;
        }
        race.lap += 1;
        race.checkpoints = [false, false, false, false];
        race.addMessage(`LAP ${race.lap} — ${fmtTime(lapTime)}`);
      } else {
        race.addMessage('Missed a checkpoint — lap not counted');
        race.checkpoints = [false, false, false, false];
      }
    }
    race.lastProgress = prog;

    // Positions and overtakes.
    rankCars();
    race.position = p.raceRank;
    if (race.position < race.prevPosition) {
      race.overtakes += 1;
      race.score += 150;
      audio.overtake();
      if (race.position === 1) race.addMessage('P1! Leading the race');
    }
    race.prevPosition = race.position;
    race.nextCornerName = nextCorner(track, p.x, p.y).name;

    // Particles: drift smoke and off-road dust.
    for (const c of race.cars) {
      if (c.drifting || (c.offRoad && Math.abs(c.speed) > 150)) {
        race.particles.push({
          x: c.x - Math.cos(c.angle) * 26, y: c.y - Math.sin(c.angle) * 26,
          vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30,
          ttl: 0.6, max: 0.6, size: 7 + Math.random() * 6,
          color: c.drifting ? '200,200,200' : '150,120,80',
        });
        if (c.drifting) {
          race.skidMarks.push({ x: c.x, y: c.y, angle: c.angle, ttl: 4 });
          if (race.skidMarks.length > 220) race.skidMarks.shift();
        }
      }
    }
    for (const pt of race.particles) { pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.ttl -= dt; }
    race.particles = race.particles.filter((pt) => pt.ttl > 0);
    for (const m of race.skidMarks) m.ttl -= dt;
    race.skidMarks = race.skidMarks.filter((m) => m.ttl > 0);
    for (const m of race.messages) m.ttl -= dt;
    race.messages = race.messages.filter((m) => m.ttl > 0);

    audio.update(p.speed, MAX_SPEED, p.drifting, true);
  };

  function resetRace(race) {
    const fresh = createRace();
    for (const k of Object.keys(fresh)) race[k] = fresh[k];
  }

  return race;
}

export function fmtTime(t) {
  if (t == null || !isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

export function kmh(speed) {
  return Math.round(Math.abs(speed) * 0.42);
}
