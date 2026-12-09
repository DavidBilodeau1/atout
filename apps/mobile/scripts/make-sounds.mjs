// Synthesizes the app's sound effects into assets/sounds/*.wav.
// No samples, no licences: everything is generated from oscillators and noise.
// Run: node scripts/make-sounds.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 44100;
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'sounds');

let seed = 12345;
const noise = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return (seed / 4294967296) * 2 - 1;
};

const buffer = (seconds) => new Float32Array(Math.ceil(seconds * RATE));
const env = (t, attack, decay) => (t < attack ? t / attack : Math.exp(-(t - attack) / decay));

/** Adds a tone with a smooth envelope. `harm` adds bell-like overtones. */
function tone(buf, { start = 0, freq, freq2 = freq, len, gain = 0.3, attack = 0.004, decay = len / 4, harm = [] }) {
  const s0 = Math.floor(start * RATE);
  let phase = 0;
  const n = Math.floor(len * RATE);
  for (let i = 0; i < n && s0 + i < buf.length; i++) {
    const t = i / RATE;
    const f = freq + (freq2 - freq) * (i / n);
    phase += (2 * Math.PI * f) / RATE;
    let v = Math.sin(phase);
    for (const [mult, amp] of harm) v += amp * Math.sin(phase * mult);
    const fadeOut = Math.min(1, (n - i) / (0.01 * RATE));
    buf[s0 + i] += v * gain * env(t, attack, decay) * fadeOut;
  }
}

/** Adds filtered noise: a crude band-pass made of two one-pole filters. */
function hiss(buf, { start = 0, len, gain = 0.4, lo = 0.05, hi = 0.6, attack = 0.002, decay = len / 3, sweep = 0 }) {
  const s0 = Math.floor(start * RATE);
  let a = 0;
  let b = 0;
  const n = Math.floor(len * RATE);
  for (let i = 0; i < n && s0 + i < buf.length; i++) {
    const t = i / RATE;
    const k = Math.min(0.99, hi + sweep * (i / n));
    a += k * (noise() - a);
    b += lo * (a - b);
    buf[s0 + i] += (a - b) * gain * env(t, attack, decay);
  }
}

function writeWav(name, buf) {
  let peak = 0;
  for (const v of buf) peak = Math.max(peak, Math.abs(v));
  const scale = peak > 0.95 ? 0.95 / peak : 1;
  const data = Buffer.alloc(buf.length * 2);
  buf.forEach((v, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v * scale)) * 32767), i * 2));
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, `${name}.wav`), Buffer.concat([header, data]));
}

const bell = [[2, 0.35], [3.01, 0.12], [4.2, 0.05]];

const sounds = {
  // A card snapping face up: papery noise + a tiny knock.
  flip() {
    const b = buffer(0.14);
    hiss(b, { len: 0.09, gain: 0.55, hi: 0.75, lo: 0.08, decay: 0.022 });
    tone(b, { start: 0.004, freq: 210, freq2: 150, len: 0.05, gain: 0.22, decay: 0.012 });
    return b;
  },
  // A card sliding off the deck.
  deal() {
    const b = buffer(0.2);
    hiss(b, { len: 0.18, gain: 0.35, hi: 0.25, lo: 0.04, attack: 0.03, decay: 0.05, sweep: 0.5 });
    return b;
  },
  // Your turn: two soft bell notes.
  turn() {
    const b = buffer(0.55);
    tone(b, { freq: 784, len: 0.4, gain: 0.16, decay: 0.12, harm: bell });
    tone(b, { start: 0.1, freq: 1046.5, len: 0.45, gain: 0.16, decay: 0.15, harm: bell });
    return b;
  },
  // Stopping: a wooden knock.
  stay() {
    const b = buffer(0.2);
    tone(b, { freq: 520, freq2: 430, len: 0.15, gain: 0.3, decay: 0.03, harm: [[2.7, 0.3]] });
    hiss(b, { len: 0.02, gain: 0.2, hi: 0.9, decay: 0.006 });
    return b;
  },
  // Bust: a low thud and a falling tone.
  bust() {
    const b = buffer(0.6);
    tone(b, { freq: 120, freq2: 55, len: 0.35, gain: 0.55, decay: 0.12 });
    tone(b, { start: 0.04, freq: 330, freq2: 160, len: 0.45, gain: 0.18, decay: 0.15, harm: [[2, 0.2]] });
    hiss(b, { len: 0.08, gain: 0.25, hi: 0.3, decay: 0.03 });
    return b;
  },
  // Second chance saved you: a glassy upward ping.
  saved() {
    const b = buffer(0.6);
    tone(b, { freq: 660, freq2: 990, len: 0.3, gain: 0.18, decay: 0.1, harm: bell });
    tone(b, { start: 0.12, freq: 1320, len: 0.45, gain: 0.14, decay: 0.16, harm: bell });
    return b;
  },
  // Freeze: icy high shimmer.
  freeze() {
    const b = buffer(0.8);
    for (const [k, f] of [2093, 2637, 3136, 2349].entries()) {
      tone(b, { start: k * 0.06, freq: f, len: 0.55, gain: 0.07, decay: 0.2, harm: [[2.01, 0.2]] });
    }
    hiss(b, { len: 0.6, gain: 0.08, hi: 0.95, lo: 0.4, attack: 0.05, decay: 0.2 });
    return b;
  },
  // Flip Three: three quick rising blips.
  flip3() {
    const b = buffer(0.5);
    [523, 659, 784].forEach((f, k) => tone(b, { start: k * 0.09, freq: f, len: 0.16, gain: 0.2, decay: 0.05, harm: bell }));
    return b;
  },
  // Seven different: a bright arpeggio.
  seven() {
    const b = buffer(1.3);
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, k) =>
      tone(b, { start: k * 0.075, freq: f, len: 0.9, gain: 0.16, decay: 0.3, harm: bell }),
    );
    hiss(b, { start: 0.3, len: 0.8, gain: 0.05, hi: 0.95, lo: 0.5, attack: 0.1, decay: 0.3 });
    return b;
  },
  // Victory: a short fanfare.
  win() {
    const b = buffer(1.8);
    const notes = [
      [0, 523.25],
      [0.14, 659.25],
      [0.28, 783.99],
      [0.46, 1046.5],
      [0.46, 783.99],
      [0.46, 659.25],
    ];
    for (const [t, f] of notes) tone(b, { start: t, freq: f, len: 1.2, gain: 0.13, decay: 0.4, harm: [[2, 0.25], [3, 0.08]] });
    return b;
  },
  // Emote / small UI pop.
  pop() {
    const b = buffer(0.12);
    tone(b, { freq: 600, freq2: 1100, len: 0.08, gain: 0.25, decay: 0.025 });
    return b;
  },
  // Round over: a calm two-note cadence.
  round() {
    const b = buffer(0.9);
    tone(b, { freq: 587.33, len: 0.6, gain: 0.14, decay: 0.2, harm: bell });
    tone(b, { start: 0.16, freq: 880, len: 0.7, gain: 0.14, decay: 0.25, harm: bell });
    return b;
  },
};

for (const [name, make] of Object.entries(sounds)) writeWav(name, make());
console.log(`Wrote ${Object.keys(sounds).length} sounds to ${OUT}`);
