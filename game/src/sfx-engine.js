// sfx-engine.js — the sound engine: every tone and noise in the game
// comes through here, so no file holds a bare OscillatorNode.
export function createSfxEngine(ctx) {
  function tone(freq, seconds, when = 0, type = 'sine', volume = 0.18) {
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + seconds + 0.05);
  }

  function noiseBuffer(seconds = 1) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  return { tone, noiseBuffer };
}
