// audio.js — procedural WebAudio: engine hum, wind rush, chimes, thunder.
// Everything is synthesized; the game ships no sound files.

export function createAudio() {
  let ctx = null;
  let engineOsc = null, engineGain = null, windGain = null, master = null;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch follows throttle.
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 72;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 36;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.5;
    engineOsc.connect(filter);
    sub.connect(subGain); subGain.connect(filter);
    filter.connect(engineGain); engineGain.connect(master);
    engineOsc.start(); sub.start();
    engineOsc._sub = sub; engineOsc._filter = filter;

    // Wind: filtered noise, loudness follows airspeed.
    const noise = ctx.createBufferSource();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noise.buffer = buffer;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 900;
    band.Q.value = 0.45;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(band); band.connect(windGain); windGain.connect(master);
    noise.start();
    return true;
  }

  function update(flight, flying) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const rpm = flying && flight.fuel > 0 ? 58 + flight.throttle * 118 : 0;
    engineOsc.frequency.setTargetAtTime(Math.max(30, rpm), t, 0.09);
    engineOsc._sub.frequency.setTargetAtTime(Math.max(15, rpm / 2), t, 0.09);
    engineOsc._filter.frequency.setTargetAtTime(420 + flight.throttle * 900, t, 0.1);
    engineGain.gain.setTargetAtTime(flying && flight.fuel > 0 ? 0.05 + flight.throttle * 0.075 : 0, t, 0.12);
    windGain.gain.setTargetAtTime(flying ? Math.min(0.16, flight.speed * 0.0016) : 0, t, 0.15);
  }

  function tone(freq, dur, type = 'sine', gain = 0.16, when = 0) {
    if (!ensure()) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  return {
    unlock: ensure,
    update,
    objective() { tone(880, 0.16); tone(1318, 0.24, 'sine', 0.14, 0.1); },
    bonus() { tone(1174, 0.14); tone(1568, 0.2, 'sine', 0.13, 0.08); tone(2093, 0.3, 'sine', 0.11, 0.16); },
    drop() { tone(520, 0.3, 'triangle', 0.12); tone(392, 0.4, 'triangle', 0.1, 0.14); },
    photo() { tone(2400, 0.05, 'square', 0.05); tone(1800, 0.07, 'square', 0.04, 0.06); },
    thud() { tone(74, 0.34, 'sine', 0.34); },
    alarm() { tone(1180, 0.13, 'square', 0.06); },
    thunder() {
      if (!ensure()) return;
      const t = ctx.currentTime;
      const src = ctx.createBufferSource();
      const buffer = ctx.createBuffer(1, ctx.sampleRate * 1.6, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
      src.buffer = buffer;
      const low = ctx.createBiquadFilter();
      low.type = 'lowpass'; low.frequency.value = 160;
      const g = ctx.createGain(); g.gain.value = 0.5;
      src.connect(low); low.connect(g); g.connect(master);
      src.start(t);
    },
  };
}
