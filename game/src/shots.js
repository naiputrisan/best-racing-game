// shots.js — deterministic states for the entry's screenshots, driven by the
// ?shot= query: start shows the title over the grid, play drops the player
// mid-race on lap 2 at speed, end shows the results screen with a final score.

export function applyShot(race, mode) {
  const track = race.track;
  const p = race.player;
  if (mode === 'start') {
    race.phase = 'title';
    return;
  }
  if (mode === 'play') {
    // Mid-race: lap 2, half a lap in, doing ~180 km/h, running P2. The demo
    // autopilot holds the throttle so the shot reads at racing speed.
    race.startCountdown();
    race.phase = 'racing';
    race.demo = true;
    race.countdown = 0;
    race.lap = 2;
    race.raceTime = 61.4;
    race.lapStart = 61.4;
    race.lapTimes = [58.92];
    race.bestLap = 58.92;
    race.score = 3150;
    race.overtakes = 2;
    race.checkpoints = [true, true, false, false];
    race.lastProgress = 0.5;
    // Put the player on the long start straight, rivals close around —
    // spread along the track so nobody spawns inside another car.
    const idx = Math.floor(track.samples.length * 0.08);
    const s = track.samples[idx];
    p.x = s.x; p.y = s.y;
    p.angle = Math.atan2(s.ty, s.tx);
    p.speed = 420;
    race.cars.forEach((c, i) => {
      if (c.isPlayer) return;
      const j = (idx + (i - 1) * 48 + track.samples.length) % track.samples.length;
      const t = track.samples[j];
      const nx = -t.ty;
      const ny = t.tx;
      c.x = t.x + nx * (i % 2 === 0 ? -26 : 26);
      c.y = t.y + ny * (i % 2 === 0 ? -26 : 26);
      c.angle = Math.atan2(t.ty, t.tx);
      c.speed = 400 + i * 8;
    });
    race.position = 2;
    race.prevPosition = 2;
    return;
  }
  if (mode === 'end') {
    // A finished race: P1, three laps, final score on the board.
    race.startCountdown();
    race.phase = 'racing';
    race.lap = 3;
    race.raceTime = 174.62;
    race.lapTimes = [58.92, 57.44, 58.26];
    race.bestLap = 57.44;
    race.score = 3600;
    race.overtakes = 3;
    race.position = 1;
    race.prevPosition = 1;
    race.finish('finished');
  }
}
