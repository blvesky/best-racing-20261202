// Sound, synthesized — no audio files. Engine hum follows speed, tyres hiss
// while drifting, the start lights beep and the finish chimes.
// Every tone goes through the sfx-engine (sfx-engine.js).
import { createSfxEngine } from './sfx-engine.js';

export function createAudio() {
  let ctx = null;
  let sfx = null;
  let engineOsc = null;
  let engineGain = null;
  let skidSrc = null;
  let skidGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return true;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch { return false; }
    sfx = createSfxEngine(ctx);
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 60;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 700;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();
    skidSrc = ctx.createBufferSource();
    skidSrc.buffer = sfx.noiseBuffer(1);
    skidSrc.loop = true;
    const skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 900;
    skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    skidSrc.connect(skidFilter).connect(skidGain).connect(ctx.destination);
    skidSrc.start();
    return true;
  }

  function beep(freq, seconds, when = 0) {
    if (!ensure() || muted) return;
    sfx.tone(freq, seconds, when, 'sine', 0.18);
  }

  return {
    unlock() { if (ensure() && ctx.state === 'suspended') ctx.resume(); },
    toggleMute() { muted = !muted; return muted; },
    isMuted() { return muted; },
    lightBeep(final) { beep(final ? 880 : 440, 0.16); },
    finishChime() { beep(523, 0.3); beep(659, 0.3, 0.14); beep(784, 0.5, 0.28); },
    update(speed, topSpeed, drifting, racing) {
      if (!ctx || muted) return;
      const ratio = Math.max(0, Math.min(1, speed / topSpeed));
      engineGain.gain.value = racing ? 0.03 + ratio * 0.05 : 0.015;
      engineOsc.frequency.value = 55 + ratio * 165 + (drifting ? 18 : 0);
      skidGain.gain.value = drifting ? 0.06 : 0;
    },
  };
}
