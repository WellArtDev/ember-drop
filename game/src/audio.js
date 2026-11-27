// Ember Drop — procedural sound. No audio files: every sound is a WebAudio
// oscillator or filtered noise, built when the first gesture unlocks audio.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let windSource = null;
  let windGain = null;
  let windFilter = null;
  let crackleGain = null;
  let muted = false;
  let started = false;
  let lastBeep = 0;

  function noiseBuffer(seconds = 2) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  /** Build the graph on the first user gesture (browsers require one). */
  function ensure() {
    if (started) return;
    started = true;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);

    // Engine: two detuned saws through a low-pass, pitch follows throttle.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'sawtooth';
    engineOsc2.frequency.value = 55 * 1.5;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 320;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    engineOsc2.start();

    // Wind: looped noise through a band-pass, loudness follows airspeed.
    windSource = ctx.createBufferSource();
    windSource.buffer = noiseBuffer(3);
    windSource.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSource.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    windSource.start();

    // Fire crackle: looped noise, gain follows closeness to a burning zone.
    const crackle = ctx.createBufferSource();
    crackle.buffer = noiseBuffer(2);
    crackle.loop = true;
    crackle.playbackRate.value = 0.4;
    const crackleFilter = ctx.createBiquadFilter();
    crackleFilter.type = 'highpass';
    crackleFilter.frequency.value = 1800;
    crackleGain = ctx.createGain();
    crackleGain.gain.value = 0;
    crackle.connect(crackleFilter);
    crackleFilter.connect(crackleGain);
    crackleGain.connect(master);
    crackle.start();
  }

  function burst({ frequency = 1000, duration = 0.3, type = 'sine', gain = 0.3, slideTo = null }) {
    if (!started || muted) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, ctx.currentTime);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(g);
    g.connect(master);
    osc.start();
    osc.stop(ctx.currentTime + duration + 0.05);
  }

  function noiseBurst({ duration = 0.5, gain = 0.4, filterFreq = 1200, type = 'lowpass' }) {
    if (!started || muted) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(duration + 0.1);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start();
    src.stop(ctx.currentTime + duration + 0.05);
  }

  return {
    ensure,
    get muted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },

    /** Continuous layers: engine hum, wind, and fire crackle by distance. */
    update({ throttle, speed, onGround, nearestFireDistance, nearestFireIntensity }) {
      if (!started) return;
      const t = ctx.currentTime;
      const engineTarget = onGround && throttle < 0.05 ? 0 : 0.05 + throttle * 0.16;
      engineGain.gain.setTargetAtTime(engineTarget, t, 0.15);
      engineOsc.frequency.setTargetAtTime(52 + throttle * 68, t, 0.1);
      engineOsc2.frequency.setTargetAtTime((52 + throttle * 68) * 1.5, t, 0.1);
      windGain.gain.setTargetAtTime(Math.min(0.22, (speed / 92) * 0.22), t, 0.2);
      windFilter.frequency.setTargetAtTime(420 + speed * 9, t, 0.2);
      const crackleTarget =
        nearestFireIntensity > 0
          ? Math.max(0, 0.16 * (1 - nearestFireDistance / 700)) * (nearestFireIntensity / 100)
          : 0;
      crackleGain.gain.setTargetAtTime(crackleTarget, t, 0.3);
    },

    splash() {
      noiseBurst({ duration: 0.7, gain: 0.35, filterFreq: 900 });
    },
    whoosh() {
      noiseBurst({ duration: 1.1, gain: 0.5, filterFreq: 500 });
      burst({ frequency: 300, duration: 0.9, type: 'sine', gain: 0.15, slideTo: 90 });
    },
    chime() {
      burst({ frequency: 660, duration: 0.5, type: 'sine', gain: 0.25 });
      setTimeout(() => burst({ frequency: 990, duration: 0.7, type: 'sine', gain: 0.25 }), 140);
    },
    crash() {
      noiseBurst({ duration: 0.8, gain: 0.6, filterFreq: 300 });
      burst({ frequency: 120, duration: 0.6, type: 'sawtooth', gain: 0.3, slideTo: 40 });
    },
    /** Short warning beep, at most once every 0.9 s. */
    beep() {
      const now = performance.now();
      if (now - lastBeep < 900) return;
      lastBeep = now;
      burst({ frequency: 880, duration: 0.16, type: 'square', gain: 0.12 });
    },
    click() {
      burst({ frequency: 1200, duration: 0.06, type: 'square', gain: 0.08 });
    },
  };
}
