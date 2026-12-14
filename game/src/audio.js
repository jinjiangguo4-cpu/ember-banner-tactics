// Synthesized sound for Ember Banner Tactics: every effect is a few
// oscillators and filtered noise, generated at play time. No audio files,
// no network, and silence until the first user gesture (browser policy).

let ctx = null;
let master = null;
let muted = false;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.32;
  master.connect(ctx.destination);
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.32;
}

function tone(freq, dur, { type = 'sine', vol = 0.5, slide = 0, delay = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur, { vol = 0.4, freq = 900, delay = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
}

// One named effect per game event, so main.js never tunes frequencies.
export const sfx = {
  select() { tone(660, 0.07, { type: 'triangle', vol: 0.25 }); },
  step() { noise(0.05, { vol: 0.10, freq: 500 }); },
  sword() { noise(0.14, { vol: 0.4, freq: 2600 }); tone(190, 0.12, { type: 'square', vol: 0.16, slide: -90 }); },
  bow() { tone(880, 0.16, { type: 'sawtooth', vol: 0.10, slide: -520 }); noise(0.08, { vol: 0.14, freq: 1800 }); },
  magic() { tone(523, 0.22, { type: 'triangle', vol: 0.3, slide: 420 }); tone(1046, 0.3, { vol: 0.16, delay: 0.06 }); },
  fireball() { noise(0.5, { vol: 0.55, freq: 320 }); tone(96, 0.5, { type: 'sine', vol: 0.6, slide: -50 }); },
  heal() { [523, 659, 784].forEach((f, i) => tone(f, 0.24, { type: 'triangle', vol: 0.26, delay: i * 0.09 })); },
  miss() { noise(0.12, { vol: 0.18, freq: 1200 }); },
  crit() { tone(1180, 0.18, { type: 'square', vol: 0.22, slide: 500 }); noise(0.2, { vol: 0.4, freq: 3000 }); },
  fall() { tone(220, 0.45, { type: 'triangle', vol: 0.4, slide: -140 }); },
  shield() { tone(392, 0.2, { type: 'triangle', vol: 0.3 }); tone(587, 0.26, { type: 'triangle', vol: 0.24, delay: 0.08 }); },
  horn() { tone(196, 0.5, { type: 'sawtooth', vol: 0.20 }); tone(294, 0.5, { type: 'sawtooth', vol: 0.16, delay: 0.05 }); },
  victory() { [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, 0.42, { type: 'triangle', vol: 0.32, delay: i * 0.13 })); },
  defeat() { [392, 370, 330, 262].forEach((f, i) => tone(f, 0.5, { type: 'triangle', vol: 0.3, delay: i * 0.2 })); },
};
