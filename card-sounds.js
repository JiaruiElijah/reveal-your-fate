(function () {
  "use strict";

  const TAU = Math.PI * 2;
  const MUTE_KEY = "tarot-card-sounds-muted";
  const MASTER_GAIN = .40;
  const MAX_VOICES = 8;
  const SEAL_SPACING = .17;

  function snick(at, level, color) {
    return { at, duration: .037, level, color, attack: .095, flutter: 90, release: 2.4 };
  }

  const recipes = {
    rise: {
      duration: .23, peak: .26,
      paper: [{ at: .005, duration: .19, level: .65, color: .46, tilt: .34, attack: .38 }, snick(.13, .19, .85)],
    },
    fan: {
      duration: .88, peak: .37,
      paper: [
        { at: .012, duration: .84, level: .32, color: .46, tilt: .37, attack: .35, flutter: 51 },
        ...[.037, .116, .185, .251, .313, .374, .438, .494, .557, .62, .682, .751, .806].map((at, index) =>
          snick(at, [.56, .70, .63, .78, .66][index % 5], .56 + (index % 6) * .13)),
      ],
    },
    draw: {
      duration: .204, peak: .38,
      paper: [
        { at: 0, duration: .167, level: .77, color: .78, tilt: -.30, attack: .26, flutter: 42 },
        snick(.032, .32, 1.29), snick(.121, .15, .67),
      ],
    },
    place: {
      duration: .13, peak: .43,
      paper: [{ at: .002, duration: .055, level: .44, color: .39, tilt: -.16, attack: .08, release: 2.9 }],
      tones: [{ at: .004, duration: .093, level: .44, from: 146, to: 103, decay: 4.6, overtone: .14 }],
    },
    gather: {
      duration: .385, peak: .36,
      paper: [
        { at: .004, duration: .238, level: .72, color: .37, tilt: .29, attack: .31, flutter: 71 },
        { at: .129, duration: .225, level: .59, color: .66, tilt: -.20, attack: .29, flutter: 59 },
        ...[.023, .067, .101, .157, .2, .232, .272, .31].map((at, index) => snick(at, .49 + (index % 3) * .13, .43 + index * .09)),
        snick(.34, .30, .56),
      ],
    },
    sweep: {
      duration: .51, peak: .33,
      paper: [
        { at: .012, duration: .484, level: .86, color: .51, tilt: -.31, attack: .35, flutter: 37, release: 1.65 },
        { at: .114, duration: .238, level: .31, color: .85, tilt: -.35, attack: .31, flutter: 56 },
        snick(.253, .15, .90),
      ],
    },
    flip: {
      duration: .212, peak: .56,
      paper: [
        { at: .001, duration: .149, level: .69, color: .63, tilt: .72, attack: .39, flutter: 54 },
        snick(.041, .48, .72), snick(.072, .62, 1.02), snick(.113, 1.43, 1.22),
        { at: .134, duration: .064, level: .35, color: .62, tilt: -.23, attack: .12, release: 2.6 },
      ],
      tones: [{ at: .112, duration: .053, level: .35, from: 237, to: 149, decay: 3.8, overtone: .23 }],
    },
    seal: {
      duration: .35, peak: .22,
      paper: [{ at: .003, duration: .128, level: .075, color: .94, tilt: .29, attack: .36, flutter: 67 }],
      tones: [
        { at: .012, duration: .295, level: .22, from: 864, to: 1008, decay: 3.3, overtone: .09 },
        { at: .041, duration: .286, level: .13, from: 1298, to: 1327, decay: 4.2 },
        { at: .072, duration: .199, level: .045, from: 1848, to: 1953, decay: 4.4 },
      ],
    },
    page: {
      duration: .245, peak: .24,
      paper: [{ at: .012, duration: .216, level: .61, color: .49, tilt: .18, attack: .46, flutter: 38 }, snick(.152, .25, .69)],
    },
  };

  function noiseFor(name) {
    let state = Array.from(name).reduce((sum, char) => Math.imul(sum, 31) + char.charCodeAt(0), 1729) >>> 0;
    return () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 2147483648 - 1;
    };
  }

  function paperNoise(samples, sampleRate, noise, part) {
    const { at, duration, level, color, tilt = 0, attack = .22, flutter = 46, release = 2 } = part;
    const start = Math.round(at * sampleRate);
    const count = Math.min(samples.length - start, Math.round(duration * sampleRate));
    const smoothing = (frequency) => 1 - Math.exp(-TAU * frequency / sampleRate);
    const lo = smoothing(240 + color * 490);
    const hi = smoothing(1600 + color * 3100);
    const hiChange = smoothing(1600 + (color + tilt) * 3100) - hi;
    let low = 0;
    let high = 0;
    const phase = noise() * TAU;

    for (let i = 0; i < count; i++) {
      const time = i / Math.max(1, count - 1);
      const white = noise();
      low += (white - low) * lo;
      high += (white - high) * (hi + hiChange * time);
      const envelope = time < attack ? Math.sqrt(time / attack) : ((1 - time) / (1 - attack)) ** release;
      const fibres = .80 + .14 * Math.sin(phase + TAU * flutter * i / sampleRate) + .06 * white;
      samples[start + i] += level * envelope * fibres * (high - low);
    }
  }

  function tone(samples, sampleRate, part) {
    const { at, duration, level, from, to, decay, overtone = 0 } = part;
    const start = Math.round(at * sampleRate);
    const count = Math.min(samples.length - start, Math.round(duration * sampleRate));
    let phase = 0;
    for (let i = 0; i < count; i++) {
      const time = i / Math.max(1, count - 1);
      const frequency = from + (to - from) * time;
      phase += TAU * frequency / sampleRate;
      const attack = Math.min(1, time / .065);
      const envelope = attack * Math.exp(-decay * time) * (1 - time);
      samples[start + i] += level * envelope * (Math.sin(phase) + overtone * Math.sin(phase * 2.02));
    }
  }

  function makeClip(context, name) {
    const recipe = recipes[name];
    const rate = context.sampleRate;
    const clip = context.createBuffer(1, Math.ceil(recipe.duration * rate), rate);
    const samples = clip.getChannelData(0);
    const noise = noiseFor(name);
    for (const part of recipe.paper) paperNoise(samples, rate, noise, part);
    for (const part of recipe.tones || []) tone(samples, rate, part);

    let peak = 0;
    for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
    const gain = recipe.peak / Math.max(.01, peak);
    for (let i = 0; i < samples.length; i++) samples[i] *= gain;
    return clip;
  }

  function storedMute() {
    try { return globalThis.localStorage.getItem(MUTE_KEY) === "1"; }
    catch { return false; }
  }

  let muted = storedMute();
  let context;
  let output;
  let resume;
  let pendingCue;
  let lastSeal = -Infinity;
  const clips = new Map();
  const voices = new Set();

  function unlock() {
    if (muted) return Promise.resolve(false);
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Audio) return Promise.resolve(false);
    try {
      if (!context || context.state === "closed") {
        context = new Audio();
        output = context.createGain();
        output.gain.value = MASTER_GAIN;
        const compressor = context.createDynamicsCompressor();
        compressor.threshold.value = -10;
        compressor.knee.value = 9;
        compressor.ratio.value = 9;
        compressor.attack.value = .004;
        compressor.release.value = .12;
        output.connect(compressor).connect(context.destination);
        clips.clear();
        voices.clear();
        lastSeal = -Infinity;
      }
      if (context.state === "running") return Promise.resolve(true);
      if (resume) return resume;

      resume = Promise.resolve(context.resume()).then(() => {
        const ready = !muted && context.state === "running";
        const cue = pendingCue;
        pendingCue = null;
        if (ready && cue) {
          const elapsed = globalThis.performance.now() - cue.calledAt;
          if (elapsed < 160) play(cue.name, Math.max(0, cue.delayMs - elapsed));
        }
        return ready;
      }).catch(() => false).finally(() => {
        pendingCue = null;
        resume = null;
      });
      return resume;
    } catch { return Promise.resolve(false); }
  }

  function play(name, delayMs = 0) {
    if (muted || !Object.hasOwn(recipes, name)) return false;
    const delay = Number.isFinite(delayMs) ? Math.max(0, Math.min(1500, delayMs)) : 0;
    if (context?.state !== "running") {
      if (resume) pendingCue = { name, delayMs: delay, calledAt: globalThis.performance.now() };
      return false;
    }
    if (voices.size >= MAX_VOICES) return false;

    const when = context.currentTime + delay / 1000;
    if (name === "seal" && Math.abs(when - lastSeal) < SEAL_SPACING) return false;
    try {
      if (!clips.has(name)) clips.set(name, makeClip(context, name));
      const voice = context.createBufferSource();
      voice.buffer = clips.get(name);
      voice.connect(output);
      voice.onended = () => {
        voices.delete(voice);
        voice.disconnect();
      };
      voice.start(when);
      voices.add(voice);
      if (name === "seal") lastSeal = when;
      return true;
    } catch { return false; }
  }

  function setMuted(next) {
    muted = Boolean(next);
    try { globalThis.localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); }
    catch { /* Keep the session setting when storage is unavailable. */ }
    if (output && context?.state !== "closed") {
      const now = context.currentTime;
      output.gain.cancelScheduledValues(now);
      output.gain.setTargetAtTime(muted ? 0 : MASTER_GAIN, now, .009);
      if (muted) {
        pendingCue = null;
        lastSeal = -Infinity;
        for (const voice of voices) voice.stop(now + .028);
      }
    }
    return muted;
  }

  globalThis.TarotCardSounds = Object.freeze({ unlock, play, setMuted, isMuted: () => muted });
}());
