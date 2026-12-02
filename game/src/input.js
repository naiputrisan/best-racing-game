// input.js — keyboard and mouse input. Arrows / WASD steer and pedal, Space
// brakes, M mutes, R restarts, Enter / click starts from the title screen.

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    up: false, down: false, left: false, right: false,
    brake: false, start: false, restart: false, mute: false,
    clicked: false,
  };

  function refresh() {
    state.up = keys.has('ArrowUp') || keys.has('KeyW');
    state.down = keys.has('ArrowDown') || keys.has('KeyS');
    state.left = keys.has('ArrowLeft') || keys.has('KeyA');
    state.right = keys.has('ArrowRight') || keys.has('KeyD');
    state.brake = keys.has('Space');
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Enter') state.start = true;
    if (e.code === 'KeyR') state.restart = true;
    if (e.code === 'KeyM') state.mute = true;
    refresh();
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    refresh();
  });
  window.addEventListener('blur', () => { keys.clear(); refresh(); });
  canvas.addEventListener('pointerdown', () => { state.clicked = true; });

  // Edge-triggered flags are consumed by the game loop each frame.
  state.consumeStart = () => { const v = state.start || state.clicked; state.start = false; state.clicked = false; return v; };
  state.consumeRestart = () => { const v = state.restart; state.restart = false; return v; };
  state.consumeMute = () => { const v = state.mute; state.mute = false; return v; };

  state.steer = () => (state.right ? 1 : 0) - (state.left ? 1 : 0);
  state.throttle = () => (state.up ? 1 : 0);
  state.brakePedal = () => (state.down || state.brake ? 1 : 0);
  return state;
}
