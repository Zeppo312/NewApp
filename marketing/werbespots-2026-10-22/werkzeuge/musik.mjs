// Synthetische Spot-Musik, keine Samples: Rechte liegen beim Projekt.
// Aufruf: node werkzeuge/musik.mjs <dauer> <endkarte-start> <ruhig 0|1>
// → projekt/assets/audio/spot.wav (48 kHz, Stereo, 16 bit)
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const [DUR, END_AT, CALM] = [Number(process.argv[2]), Number(process.argv[3]), process.argv[4] === "1"];
const SR = 48000;
const N = Math.round(SR * DUR);
const L = new Float64Array(N);
const R = new Float64Array(N);
const BPM = CALM ? 100 : 118;
const BEAT = 60 / BPM;
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
// F-Dur: F – Dm – Bb – C
const CHORDS = [[53, 57, 60, 64], [50, 53, 57, 62], [46, 50, 53, 58], [48, 52, 55, 60]];
let seed = 20261022;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const add = (i, l, r) => { if (i >= 0 && i < N) { L[i] += l; R[i] += r; } };

function pad(notes, t0, t1, g) {
  const a = Math.round(t0 * SR), b = Math.min(N, Math.round(t1 * SR));
  for (let i = a; i < b; i++) {
    const t = (i - a) / SR, len = (b - a) / SR;
    const env = Math.min(1, t / 0.3) * Math.min(1, (len - t) / 0.4);
    let l = 0, r = 0;
    for (const m of notes) { const f = hz(m); l += Math.sin(2 * Math.PI * f * 1.001 * t); r += Math.sin(2 * Math.PI * f * 0.999 * t); }
    add(i, l * g * env, r * g * env);
  }
}
function pluck(m, t0, g, pan) {
  const a = Math.round(t0 * SR), len = Math.round(0.45 * SR), f = hz(m);
  for (let k = 0; k < len; k++) {
    const t = k / SR, env = Math.exp(-t * 9) * Math.min(1, t / 0.004);
    const v = (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(4 * Math.PI * f * t) + 0.12 * Math.sin(6 * Math.PI * f * t)) * g * env;
    add(a + k, v * (1 - pan), v * (1 + pan));
  }
}
function kick(t0, g) {
  const a = Math.round(t0 * SR), len = Math.round(0.22 * SR);
  let ph = 0;
  for (let k = 0; k < len; k++) {
    const t = k / SR, f = 45 + 85 * Math.exp(-t * 30);
    ph += 2 * Math.PI * f / SR;
    const v = Math.sin(ph) * Math.exp(-t * 16) * g;
    add(a + k, v, v);
  }
}
function hat(t0, g) {
  const a = Math.round(t0 * SR), len = Math.round(0.05 * SR);
  let prev = 0;
  for (let k = 0; k < len; k++) {
    const n = rnd() * 2 - 1, v = (n - prev) * Math.exp(-k / SR * 70) * g;
    prev = n;
    add(a + k, v * 0.8, v);
  }
}
function bell(notes, t0, g) {
  for (const m of notes) {
    const a = Math.round(t0 * SR), len = Math.round(1.8 * SR), f = hz(m + 12);
    for (let k = 0; k < len; k++) {
      const t = k / SR, v = (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(2 * Math.PI * f * 2.76 * t) * Math.exp(-t * 6)) * Math.exp(-t * 2.4) * g;
      add(a + k, v, v);
    }
  }
}

const bar = 4 * BEAT;
for (let b = 0; b * bar < DUR; b++) {
  const ch = CHORDS[b % 4], t0 = b * bar;
  pad(ch, t0, Math.min(DUR, t0 + bar + 0.2), CALM ? 0.022 : 0.016);
  for (let s = 0; s < 8; s++) {
    const t = t0 + s * BEAT / 2;
    if (t >= END_AT || t >= DUR) break;
    pluck(ch[[0, 2, 1, 3, 2, 1, 3, 2][s]] + 12, t, CALM ? 0.05 : 0.065, s % 2 ? 0.25 : -0.25);
    if (!CALM && s % 2 === 0) kick(t, 0.42);
    if (!CALM && s % 2 === 1) hat(t, 0.05);
  }
}
bell(CHORDS[0], END_AT, 0.05);
kick(END_AT, CALM ? 0.25 : 0.5);

// Ausblenden der letzten 0,6 s, Normierung auf −3 dBFS Spitze (Lautheit regelt der Export).
const fade = Math.round(0.6 * SR);
let peak = 0;
for (let i = 0; i < N; i++) {
  const g = i > N - fade ? (N - i) / fade : 1;
  L[i] *= g; R[i] *= g;
  peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
}
const norm = 0.7 / (peak || 1);
const buf = Buffer.alloc(44 + N * 4);
buf.write("RIFF", 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write("WAVEfmt ", 8);
buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24);
buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) {
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * norm)) * 32767), 44 + i * 4);
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * norm)) * 32767), 46 + i * 4);
}
writeFileSync(join(root, "projekt", "assets", "audio", "spot.wav"), buf);
