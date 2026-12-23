// EMBERLINE GP — synthesized sound: engine, drift screech, pickups, hits,
// fanfare and a light chiptune loop. No audio files, all WebAudio.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let driftSrc = null;
  let driftGain = null;
  let muted = false;
  let musicTimer = null;
  let musicStep = 0;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    // Engine: two detuned saws through a lowpass, pitch follows speed.
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 60;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 30;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.5;
    engineOsc.connect(filter);
    sub.connect(subGain).connect(filter);
    filter.connect(engineGain).connect(master);
    engineOsc.start();
    sub.start();
    engineOsc._sub = sub;
    engineOsc._filter = filter;
    // Drift screech: looped filtered noise, gain follows drifting.
    const len = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    driftSrc = ctx.createBufferSource();
    driftSrc.buffer = buffer;
    driftSrc.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1400;
    bp.Q.value = 2.2;
    driftGain = ctx.createGain();
    driftGain.gain.value = 0;
    driftSrc.connect(bp).connect(driftGain).connect(master);
    driftSrc.start();
    return true;
  }

  function tone(freq, dur, type = 'sine', vol = 0.25, slideTo = null, delay = 0) {
    if (!ensure()) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise(dur, vol = 0.2, freq = 800, delay = 0) {
    if (!ensure()) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(master);
    src.start(t0);
  }

  // A-minor chiptune: bass pulse + sparkle arpeggio, quiet under the engine.
  const BASS = [110, 110, 131, 110, 98, 98, 147, 131];
  const ARP = [440, 523, 659, 880, 659, 523, 587, 784];
  function startMusic() {
    if (!ensure() || musicTimer) return;
    musicTimer = setInterval(() => {
      if (muted) return;
      const s = musicStep++;
      tone(BASS[s % BASS.length], 0.16, 'triangle', 0.10);
      if (s % 2 === 0) tone(ARP[(s / 2) % ARP.length], 0.14, 'square', 0.028);
    }, 168);
  }
  function stopMusic() {
    if (musicTimer) clearInterval(musicTimer);
    musicTimer = null;
  }

  return {
    unlock() { ensure(); },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    get muted() { return muted; },
    setEngine(ratio, drifting, racing) {
      if (!ctx || !engineOsc) return;
      const t = ctx.currentTime;
      const freq = 55 + ratio * 235;
      engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
      engineOsc._sub.frequency.setTargetAtTime(freq / 2, t, 0.05);
      engineOsc._filter.frequency.setTargetAtTime(500 + ratio * 1600, t, 0.08);
      engineGain.gain.setTargetAtTime(racing ? 0.055 + ratio * 0.05 : 0, t, 0.09);
      driftGain.gain.setTargetAtTime(drifting && racing ? 0.045 : 0, t, 0.06);
    },
    startMusic, stopMusic,
    click() { tone(660, 0.07, 'square', 0.08); },
    countBeep(final) { tone(final ? 880 : 440, final ? 0.5 : 0.22, 'square', 0.16); },
    pickup() { tone(784, 0.1, 'square', 0.12); tone(1175, 0.16, 'square', 0.12, null, 0.08); },
    coin() { tone(1568, 0.09, 'sine', 0.10); tone(2093, 0.14, 'sine', 0.08, null, 0.05); },
    boost() { noise(0.55, 0.22, 2400); tone(220, 0.5, 'sawtooth', 0.07, 880); },
    burst() { noise(0.8, 0.3, 3000); tone(330, 0.7, 'sawtooth', 0.09, 1320); },
    shield() { tone(523, 0.3, 'sine', 0.14, 1046); },
    hit() { noise(0.25, 0.3, 500); tone(140, 0.3, 'sine', 0.25, 60); },
    spin() { tone(720, 0.65, 'square', 0.11, 140); },
    bump() { noise(0.12, 0.16, 700); },
    thump() { noise(0.2, 0.26, 380); },
    fire() { tone(990, 0.35, 'sawtooth', 0.08, 1980); },
    gust() { noise(0.6, 0.26, 1200); tone(196, 0.55, 'triangle', 0.2, 98); },
    lap() { tone(659, 0.14, 'square', 0.12); tone(988, 0.22, 'square', 0.12, null, 0.12); },
    fanfare(win) {
      const notes = win ? [523, 659, 784, 1046, 784, 1046] : [392, 523, 659, 784];
      notes.forEach((n, i) => tone(n, 0.34, 'square', 0.13, null, i * 0.16));
    },
  };
}
