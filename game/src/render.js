// render.js — everything drawn: the circuit, the cars, the particles and the
// HUD. The camera follows the player car; the HUD keeps score at the top,
// credits in a corner, the lap number, speed and the next corner visible.

import { fmtTime, kmh, TOTAL_LAPS } from './race.js';
import { TRACK } from './track.js';

const VIEW_W = 1280;
const VIEW_H = 720;

// Deterministic speckles for the grass, so the ground does not look flat.
const SPECKLES = [];
{
  let seed = 1337;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 900; i++) {
    SPECKLES.push({ x: rnd() * 2400, y: rnd() * 1700, r: 1 + rnd() * 2.5, c: rnd() });
  }
}

function drawTrack(ctx, track) {
  const s = track.samples;
  const n = s.length;
  // Grass.
  ctx.fillStyle = '#2c6b34';
  ctx.fillRect(-200, -200, 2800, 2100);
  for (const sp of SPECKLES) {
    ctx.fillStyle = sp.c > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Run-off gravel ring just outside the asphalt.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  s.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
  ctx.closePath();
  ctx.strokeStyle = '#8a7a5a';
  ctx.lineWidth = (TRACK.roadHalfWidth + TRACK.shoulder) * 2;
  ctx.stroke();
  // Asphalt.
  ctx.strokeStyle = '#3a3f47';
  ctx.lineWidth = TRACK.roadHalfWidth * 2;
  ctx.stroke();
  // Centre dashes.
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 4;
  ctx.setLineDash([26, 34]);
  ctx.stroke();
  ctx.setLineDash([]);
  // Kerbs: red/white blocks along both edges.
  for (let i = 0; i < n; i += 2) {
    const p = s[i];
    const nx = -p.ty;
    const ny = p.tx;
    const left = Math.floor(i / 2) % 2 === 0;
    for (const side of [-1, 1]) {
      if ((side === -1) !== left) continue;
      ctx.fillStyle = left ? '#e33' : '#f5f5f5';
      const cx = p.x + nx * side * (TRACK.roadHalfWidth + 6);
      const cy = p.y + ny * side * (TRACK.roadHalfWidth + 6);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.atan2(p.ty, p.tx));
      ctx.fillRect(-8, -8, 16, 16);
      ctx.restore();
    }
  }
  // Start / finish line: a checkered band across the road at sample 0.
  const p0 = s[0];
  const nx0 = -p0.ty;
  const ny0 = p0.tx;
  for (let row = -2; row < 2; row++) {
    for (let col = -7; col < 7; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#111' : '#fff';
      const cx = p0.x + p0.tx * row * 9 + nx0 * col * 9;
      const cy = p0.y + p0.ty * row * 9 + ny0 * col * 9;
      ctx.fillRect(cx - 4.5, cy - 4.5, 9, 9);
    }
  }
  // Corner name boards beside the track.
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const [i, label] of [[64, 'EMBER HAIRPIN'], [200, 'THE ESSES'], [330, 'LANTERN SWEEP'], [460, 'OLD MILL']]) {
    const p = s[i % n];
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    const w = ctx.measureText(label).width + 24;
    ctx.fillRect(p.x - w / 2, p.y - 130, w, 30);
    ctx.fillStyle = '#ffd76a';
    ctx.fillText(label, p.x, p.y - 108);
  }
}

function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  if (car.crashTimer > 0) ctx.globalAlpha = 0.5 + 0.5 * Math.sin(performance.now() / 60);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(2, 4, 30, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  // Body: a rounded rectangle with a nose, cockpit and rear wing, so each car
  // reads as a silhouette, not a box.
  const L = car.length;
  const W = car.width;
  ctx.fillStyle = car.color;
  roundRect(ctx, -L / 2, -W / 2, L, W, 9);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(-L / 2, -W / 2, 10, W); // rear wing base
  ctx.fillStyle = '#1b1e24';
  roundRect(ctx, -6, -W / 2 + 5, 20, W - 10, 5); // cockpit
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillRect(6, -W / 2 + 7, 5, W - 14); // windshield glint
  ctx.fillStyle = '#fff';
  ctx.fillRect(L / 2 - 4, -W / 2 + 3, 3, 6); // headlights
  ctx.fillRect(L / 2 - 4, W / 2 - 9, 3, 6);
  // Wheels.
  ctx.fillStyle = '#101216';
  ctx.fillRect(-L / 2 + 6, -W / 2 - 4, 12, 5);
  ctx.fillRect(-L / 2 + 6, W / 2 - 1, 12, 5);
  ctx.fillRect(L / 2 - 16, -W / 2 - 4, 12, 5);
  ctx.fillRect(L / 2 - 16, W / 2 - 1, 12, 5);
  // Player marker.
  if (car.isPlayer) {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(0, -W / 2 - 16);
    ctx.lineTo(-7, -W / 2 - 28);
    ctx.lineTo(7, -W / 2 - 28);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawMinimap(ctx, race) {
  const s = race.track.samples;
  const x0 = VIEW_W - 230;
  const y0 = VIEW_H - 150;
  const scale = 200 / 2400;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  roundRect(ctx, x0 - 10, y0 - 10, 220, 140, 10);
  ctx.fill();
  ctx.beginPath();
  s.forEach((p, i) => {
    const px = x0 + p.x * scale;
    const py = y0 + p.y * scale;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.strokeStyle = '#888';
  ctx.lineWidth = 5;
  ctx.stroke();
  for (const c of race.cars) {
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.arc(x0 + c.x * scale, y0 + c.y * scale, c.isPlayer ? 6 : 4, 0, Math.PI * 2);
    ctx.fill();
    if (c.isPlayer) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); }
  }
  ctx.restore();
}

function drawHUD(ctx, race) {
  const p = race.player;
  // Top bar: score centred, lap left, speed right.
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 0, VIEW_W, 64);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(`SCORE ${race.score.toLocaleString('en-US')}`, VIEW_W / 2, 42);
  ctx.textAlign = 'left';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(`LAP ${Math.min(race.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 20, 42);
  ctx.fillStyle = '#ffd76a';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText(`P${race.position} / 4`, 20, 66 + 2);
  // Speed readout, top right.
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText(`${kmh(p.speed)}`, VIEW_W - 90, 44);
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillStyle = '#9fb3a8';
  ctx.fillText('km/h', VIEW_W - 20, 42);
  // Credits (lives) in the top-right corner, under the speed.
  ctx.textAlign = 'right';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillStyle = '#ff6b6b';
  ctx.fillText('♥'.repeat(Math.max(0, race.credits)) + '☆'.repeat(Math.max(0, 3 - race.credits)), VIEW_W - 20, 84);
  ctx.fillStyle = '#9fb3a8';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('CREDITS', VIEW_W - 88, 84);
  // Bottom-left: next corner + lap times.
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(14, VIEW_H - 96, 250, 82);
  ctx.fillStyle = '#9fb3a8';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('NEXT', 26, VIEW_H - 72);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.fillText(race.nextCornerName.toUpperCase(), 26, VIEW_H - 48);
  ctx.fillStyle = '#9fb3a8';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText(`BEST LAP  ${fmtTime(race.bestLap)}`, 26, VIEW_H - 26);
  // Floating messages.
  ctx.textAlign = 'center';
  ctx.font = 'bold 30px system-ui, sans-serif';
  race.messages.forEach((m, i) => {
    ctx.globalAlpha = Math.min(1, m.ttl);
    ctx.fillStyle = '#ffd76a';
    ctx.fillText(m.text, VIEW_W / 2, 130 + i * 38);
  });
  ctx.globalAlpha = 1;
  drawMinimap(ctx, race);
}

function drawCountdown(ctx, race) {
  const n = Math.ceil(race.countdown);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText('EMBER RIDGE GRAND PRIX', VIEW_W / 2, 200);
  // Start lights.
  for (let i = 0; i < 3; i++) {
    const lit = race.countdown < 3.2 - i * 0.8;
    ctx.beginPath();
    ctx.arc(VIEW_W / 2 - 70 + i * 70, 300, 30, 0, Math.PI * 2);
    ctx.fillStyle = lit ? '#ff2d2d' : '#3a1515';
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  ctx.fillStyle = '#ffd76a';
  ctx.font = 'bold 90px system-ui, sans-serif';
  ctx.fillText(n > 0 ? String(n) : 'GO!', VIEW_W / 2, 450);
  ctx.fillStyle = '#fff';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('↑ accelerate · ↓ brake / reverse · ← → steer · Space brake', VIEW_W / 2, 520);
}

function drawTitle(ctx, race) {
  ctx.fillStyle = 'rgba(6,20,12,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffb020';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText('EMBER RIDGE', VIEW_W / 2, 210);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText('GRAND PRIX', VIEW_W / 2, 280);
  ctx.fillStyle = '#ffd76a';
  ctx.font = '22px system-ui, sans-serif';
  ctx.fillText('3 laps · 4 cars · one ridge · no mercy', VIEW_W / 2, 330);
  ctx.fillStyle = '#fff';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('↑ accelerate   ↓ brake / reverse   ← → steer   Space brake   M mute', VIEW_W / 2, 420);
  ctx.fillStyle = '#9fb3a8';
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText('Beat Mira, Koda and Sable. Brake early into the hairpin,', VIEW_W / 2, 470);
  ctx.fillText('carry speed through the Esses, and mind the credits —', VIEW_W / 2, 496);
  ctx.fillText('a hard crash into the barrier costs one.', VIEW_W / 2, 522);
  ctx.fillStyle = '#ffd76a';
  ctx.font = 'bold 26px system-ui, sans-serif';
  const blink = Math.floor(performance.now() / 500) % 2 === 0;
  if (blink) ctx.fillText('PRESS ENTER OR CLICK TO RACE', VIEW_W / 2, 600);
}

function drawFinished(ctx, race) {
  ctx.fillStyle = 'rgba(6,20,12,0.78)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  const won = race.finishReason === 'finished' && race.position === 1;
  ctx.fillStyle = won ? '#ffd76a' : '#fff';
  ctx.font = 'bold 58px system-ui, sans-serif';
  ctx.fillText(
    race.finishReason === 'finished'
      ? (won ? '🏆 YOU WIN THE RIDGE!' : `RACE OVER — P${race.position}`)
      : 'OUT OF CREDITS — DNF',
    VIEW_W / 2, 190,
  );
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(`FINAL SCORE  ${race.finalScore.toLocaleString('en-US')}`, VIEW_W / 2, 270);
  ctx.font = '22px system-ui, sans-serif';
  ctx.fillStyle = '#cfe0d4';
  ctx.fillText(`Total time  ${fmtTime(race.totalTime)}      Best lap  ${fmtTime(race.bestLap)}`, VIEW_W / 2, 320);
  ctx.fillText(`Overtakes  ${race.overtakes}      Laps  ${race.lapTimes.length}/${TOTAL_LAPS}`, VIEW_W / 2, 356);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillStyle = '#9fb3a8';
  ctx.fillText('Lap times: ' + race.lapTimes.map(fmtTime).join('   ·   '), VIEW_W / 2, 410);
  ctx.fillStyle = '#ffd76a';
  ctx.font = 'bold 24px system-ui, sans-serif';
  const blink = Math.floor(performance.now() / 500) % 2 === 0;
  if (blink) ctx.fillText('PRESS R TO RACE AGAIN', VIEW_W / 2, 500);
}

export function render(ctx, race) {
  ctx.save();
  // Fit the 1280x720 view into the canvas, letterboxed.
  const scale = Math.min(ctx.canvas.width / VIEW_W, ctx.canvas.height / VIEW_H);
  const ox = (ctx.canvas.width - VIEW_W * scale) / 2;
  const oy = (ctx.canvas.height - VIEW_H * scale) / 2;
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);

  // Camera: keep the player centred, clamped to the world.
  const p = race.player;
  const zoom = 0.85;
  const camX = Math.max(VIEW_W / 2 / zoom - 100, Math.min(2400 - VIEW_W / 2 / zoom + 100, p.x));
  const camY = Math.max(VIEW_H / 2 / zoom - 100, Math.min(1700 - VIEW_H / 2 / zoom + 100, p.y));
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-camX, -camY);

  drawTrack(ctx, race.track);
  for (const m of race.skidMarks) {
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(m.angle);
    ctx.globalAlpha = Math.min(0.5, m.ttl / 4);
    ctx.fillStyle = '#222';
    ctx.fillRect(-16, -14, 32, 4);
    ctx.fillRect(-16, 10, 32, 4);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  for (const pt of race.particles) {
    ctx.globalAlpha = Math.max(0, pt.ttl / pt.max) * 0.6;
    ctx.fillStyle = `rgb(${pt.color})`;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size * (1.6 - pt.ttl / pt.max), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Draw rivals first, player last so the player sits on top.
  for (const c of race.cars) if (!c.isPlayer) drawCar(ctx, c);
  drawCar(ctx, race.player);
  ctx.restore();

  if (race.phase === 'racing' || race.phase === 'countdown') drawHUD(ctx, race);
  if (race.phase === 'countdown') drawCountdown(ctx, race);
  if (race.phase === 'title') drawTitle(ctx, race);
  if (race.phase === 'finished') drawFinished(ctx, race);
  ctx.restore();
}
