// main.js — bootstrap: canvas, input, audio, race state and the frame loop.
// A ?shot=start|play|end query jumps straight to a screenshot state.

import { createRace } from './race.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { render } from './render.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');

function fitCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
}
fitCanvas();
window.addEventListener('resize', fitCanvas);

const input = createInput(canvas);
const audio = createAudio();
const race = createRace();

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) applyShot(race, shot);

let last = performance.now();
let statusTimer = 0;

function frame(now) {
  const dt = (now - last) / 1000;
  last = now;
  if (input.consumeMute()) audio.setMuted(!audio.isMuted());
  race.update(input, audio, dt);
  if (race.phase === 'racing' || race.phase === 'countdown') audio.unlock();
  render(ctx, race);
  statusTimer += dt;
  if (statusTimer > 1) {
    statusTimer = 0;
    status.textContent =
      race.phase === 'racing'
        ? `Lap ${race.lap} of 3, position ${race.position} of 4, score ${race.score}`
        : race.phase === 'countdown'
          ? 'Lights out soon — get ready to race.'
          : race.phase === 'finished'
            ? `Race over. Final score ${race.finalScore}.`
            : 'Ember Ridge Grand Prix. Press Enter to race.';
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
