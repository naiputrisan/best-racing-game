// audio.js — all sound is synthesised with WebAudio, no audio files: an
// engine hum whose pitch follows speed, a skid hiss, and a start beep.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let skidSrc = null;
  let skidGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 60;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();
    // Skid: looped filtered noise.
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    skidSrc = ctx.createBufferSource();
    skidSrc.buffer = buf;
    skidSrc.loop = true;
    const skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 1400;
    skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    skidSrc.connect(skidFilter).connect(skidGain).connect(ctx.destination);
    skidSrc.start();
    return ctx;
  }

  function beep(freq, when, dur) {
    if (!ctx || muted) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'square';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.12, ctx.currentTime + when);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + when + dur);
    o.connect(g).connect(ctx.destination);
    o.start(ctx.currentTime + when);
    o.stop(ctx.currentTime + when + dur + 0.02);
  }

  return {
    unlock() { const c = ensure(); if (c && c.state === 'suspended') c.resume(); },
    setMuted(m) {
      muted = m;
      if (engineGain) engineGain.gain.value = 0;
      if (skidGain) skidGain.gain.value = 0;
    },
    isMuted() { return muted; },
    update(speed, maxSpeed, drifting, racing) {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      const rev = 0.25 + 0.75 * Math.abs(speed) / maxSpeed;
      engineOsc.frequency.setTargetAtTime(55 + rev * 220, t, 0.05);
      engineGain.gain.setTargetAtTime(racing ? 0.045 + rev * 0.03 : 0, t, 0.1);
      skidGain.gain.setTargetAtTime(drifting && racing ? 0.05 : 0, t, 0.08);
    },
    countdown(final) {
      if (!ensure()) return;
      beep(440, 0, 0.12);
      beep(440, 0.5, 0.12);
      beep(440, 1.0, 0.12);
      if (final) beep(880, 1.5, 0.35);
    },
    crash() { if (ensure()) beep(110, 0, 0.25); },
    overtake() { if (ensure()) beep(660, 0, 0.08); },
  };
}
