// Synthétise la bande-son (effets + petite musique) calée sur promo.html,
// puis la mixe avec la vidéo muette :
//   node promo/sfx.js   → promo/konvert-promo.mp4 (à partir de promo/konvert-promo-muet.mp4)
// Tout est généré par le code : aucun son externe, donc aucun souci de droits.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const FFMPEG = require('ffmpeg-static');

const SR = 48000;
const DUR = 30;
const N = SR * DUR;
const L = new Float32Array(N);
const R = new Float32Array(N);
const TAU = Math.PI * 2;

let seed = 1;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

// Ajoute un son : fn(tLocal) → échantillon, avec gain et panoramique (-1 gauche … 1 droite)
function add(t0, dur, fn, gain = 1, pan = 0) {
  const s0 = Math.floor(t0 * SR);
  const n = Math.floor(dur * SR);
  const gl = gain * Math.min(1, 1 - pan), gr = gain * Math.min(1, 1 + pan);
  for (let i = 0; i < n; i++) {
    const k = s0 + i;
    if (k < 0 || k >= N) continue;
    const v = fn(i / SR);
    L[k] += v * gl;
    R[k] += v * gr;
  }
}
const decay = (t, d) => Math.exp(-t / d);
const attack = (t, a) => Math.min(1, t / a);

// Oscillateur à fréquence variable (phase intégrée)
function sweep(f0, f1, dur, shape = Math.sin, curve = 1) {
  let ph = 0, last = 0;
  return (t) => {
    const f = f0 + (f1 - f0) * Math.pow(Math.min(1, t / dur), curve);
    ph += TAU * f * (t - last);
    last = t;
    return shape(ph);
  };
}
const saw = (ph) => 2 * ((ph / TAU) % 1) - 1;
const square = (ph) => (Math.sin(ph) >= 0 ? 0.6 : -0.6);

// Filtre passe-bande à état variable dont la fréquence suit une fonction du temps
function bandNoise(fcFn, q = 0.5) {
  let low = 0, band = 0;
  return (t) => {
    const f = 2 * Math.sin(Math.PI * Math.min(fcFn(t), SR / 6) / SR);
    const x = noise();
    low += f * band;
    const high = x - low - q * band;
    band += f * high;
    return band;
  };
}
function lowpass(src, fc) {
  let y = 0;
  const a = 1 - Math.exp(-TAU * fc / SR);
  return (t) => (y += a * (src(t) - y));
}

/* ---------- Effets ---------- */
function key(t, pan = 0) {
  const f = 1800 + Math.random() * 1400;
  add(t, 0.03, (x) => (noise() * 0.6 + Math.sin(TAU * f * x)) * decay(x, 0.006), 0.13, pan);
}
function click(t, g = 0.4) {
  add(t, 0.06, (x) => (noise() * 0.5 + Math.sin(TAU * 1200 * x)) * decay(x, 0.012), g);
  add(t + 0.04, 0.05, (x) => (noise() * 0.4 + Math.sin(TAU * 900 * x)) * decay(x, 0.01), g * 0.6);
}
function pop(t, f = 700, g = 0.35, pan = 0) {
  add(t, 0.25, ((o) => (x) => o(x) * decay(x, 0.07))(sweep(f * 1.8, f, 0.05)), g, pan);
}
function notif(t, f = 880, g = 0.22, pan = 0) {
  add(t, 0.3, (x) => Math.sin(TAU * f * x) * decay(x, 0.08), g, pan);
  add(t + 0.08, 0.4, (x) => Math.sin(TAU * f * 1.5 * x) * decay(x, 0.1), g, pan);
}
function buzz(t, g = 0.14, pan = 0) {
  add(t, 0.22, (x) => (square(TAU * 140 * x) + square(TAU * 148 * x)) * attack(x, 0.005) * (x < 0.19 ? 1 : 0), g, pan);
}
function thud(t, g = 0.85) {
  add(t, 0.5, ((o) => (x) => o(x) * decay(x, 0.14))(sweep(150, 40, 0.18)), g);
  add(t, 0.12, lowpass((x) => noise() * decay(x, 0.03), 2500), g * 0.9);
}
function whoosh(t, dur, f0, f1, g = 0.35, pan = 0) {
  const src = bandNoise((x) => f0 * Math.pow(f1 / f0, x / dur), 0.35);
  add(t, dur, (x) => src(x) * Math.sin(Math.PI * Math.min(1, x / dur)) ** 2, g, pan);
}
function impact(t, g = 1) {
  add(t, 1.8, ((o) => (x) => o(x) * decay(x, 0.5))(sweep(90, 28, 0.6)), g);
  add(t, 0.6, lowpass((x) => noise() * decay(x, 0.12), 1800), g * 0.7);
  add(t, 0.05, (x) => noise() * decay(x, 0.01), g * 0.5);
}
function scratch(t) {
  const src = bandNoise((x) => 900 + 700 * Math.sin(TAU * 9 * x), 0.2);
  add(t, 0.28, (x) => src(x) * (1 - x / 0.28), 0.5);
}
function bell(t, f, g = 0.25, d = 1.2, pan = 0) {
  add(t, d * 3, (x) => (Math.sin(TAU * f * x) + 0.4 * Math.sin(TAU * f * 2.76 * x) * decay(x, d / 3) + 0.2 * Math.sin(TAU * f * 5.4 * x) * decay(x, d / 6)) * decay(x, d) * attack(x, 0.003), g, pan);
}
function success(t, g = 0.3) {
  bell(t, 1046.5, g, 0.5, -0.2);
  bell(t + 0.1, 1568, g, 0.7, 0.2);
}
function kick(t, g = 0.5) {
  add(t, 0.35, ((o) => (x) => o(x) * decay(x, 0.11))(sweep(160, 45, 0.09)), g);
}
function hat(t, g = 0.06, pan = 0.3) {
  let y = 0;
  add(t, 0.05, (x) => { const n = noise(); const h = n - y; y = n; return h * decay(x, 0.012); }, g, pan);
}
const NOTE = (m) => 440 * Math.pow(2, (m - 69) / 12);
function pad(t, dur, notes, g = 0.05) {
  for (const [i, m] of notes.entries()) {
    for (const det of [-0.12, 0.12]) {
      const src = lowpass(((o) => o)(sweep(NOTE(m + det), NOTE(m + det), dur, saw)), 1400);
      add(t, dur, (x) => src(x) * attack(x, 0.25) * Math.min(1, (dur - x) / 0.35), g, (i % 2 ? 0.35 : -0.35) * Math.sign(det));
    }
  }
}

/* ---------- Timeline (calée sur promo.html) ---------- */

// Scène 1-2 : saisie du lien sur le vieux site
for (let x = 2.4; x < 3.3; x += 0.045 + Math.random() * 0.03) key(x, -0.2);
click(3.48);
whoosh(1.55, 0.8, 300, 1800, 0.25);

// Pop-ups (mêmes instants que POPUPS dans promo.html), un son différent pour chacun
const popupSfx = [
  [3.9, () => notif(3.9, 660, 0.2, 0.3)],
  [4.6, () => { notif(4.6, 1046, 0.22, -0.5); bell(4.62, 2093, 0.08, 0.3, -0.5); }],
  [5.3, () => buzz(5.3, 0.13, 0.4)],
  [6.0, () => { pop(6.0, 520, 0.3); bell(6.05, 1318, 0.1, 0.4); }],
  [6.7, () => pop(6.7, 820, 0.3, 0.5)],
  [7.3, () => buzz(7.3, 0.15, -0.4)],
  [7.9, () => notif(7.9, 740, 0.2, 0.1)],
  [8.5, () => buzz(8.5, 0.15, -0.1)],
  [9.0, () => pop(9.0, 960, 0.3, 0.6)],
  [9.4, () => pop(9.4, 600, 0.3, -0.6)],
  [9.8, () => notif(9.8, 990, 0.2, 0)],
  [10.1, () => pop(10.1, 1100, 0.3, 0.4)],
  [10.35, () => notif(10.35, 1200, 0.2, -0.4)],
  [10.6, () => pop(10.6, 1300, 0.3, 0.5)],
];
popupSfx.forEach(([, f]) => f());
// Compte à rebours du "Veuillez patienter" : un tic par seconde
for (let x = 7.7; x < 11.9; x += 1) add(x, 0.03, (s) => Math.sin(TAU * 2600 * s) * decay(s, 0.006), 0.07, 0.5);

// Tension qui monte (bourdon désaccordé + battement de cœur)
{
  const a = sweep(55, 82, 4.4, saw), b = sweep(55.6, 83, 4.4, saw);
  const lp = lowpass((x) => a(x) + b(x), 500);
  add(7.5, 4.6, (x) => lp(x) * (x / 4.6) ** 1.5 * Math.min(1, (4.6 - x) / 0.15), 0.22);
  for (let x = 8.6; x < 11.9; x += 0.62 - (x - 8.6) * 0.06) { kick(x, 0.35); kick(x + 0.16, 0.22); }
}

// Tampons "Pubs. Abonnements. Attente. Filigranes."
[9.6, 10.2, 10.8, 11.4].forEach((t) => thud(t));

// Effondrement + scratch + "Stop."
whoosh(11.85, 0.6, 2500, 150, 0.4);
scratch(12.28);
impact(12.6, 1);

// "Il existe plus simple."
whoosh(13.45, 0.6, 400, 2200, 0.2);

// Logo : montée + carillon
whoosh(14.1, 0.6, 200, 4000, 0.3);
[72, 76, 79, 84].forEach((m, i) => bell(14.55 + i * 0.09, NOTE(m), 0.16, 1.4, (i - 1.5) * 0.3));
impact(14.55, 0.35);

// Musique douce sous la démo de l'app (120 bpm, 4 accords)
const CHORDS = [[53, 57, 60, 64], [55, 59, 62, 67], [57, 60, 64, 69], [52, 55, 59, 64]];
for (let i = 0; i < 6; i++) pad(14.5 + i * 2, 2.05, CHORDS[i % 4], 0.018);
for (let b = 16.5; b < 27.2; b += 0.5) {
  kick(b, 0.32);
  hat(b + 0.25, 0.05, 0.3);
  if (Math.round((b - 16.5) / 0.5) % 4 === 2) add(b, 0.12, lowpass((x) => noise() * decay(x, 0.04), 3500), 0.12);
}

// App
whoosh(16.4, 0.6, 1500, 300, 0.2);
for (let x = 17.2; x < 17.9; x += 0.04 + Math.random() * 0.025) key(x, 0.1);
pop(17.5, 900, 0.25);
pop(18.0, 1200, 0.15);
click(18.8, 0.35);
add(19.05, 1.25, ((o) => (x) => o(x) * 0.5 * Math.min(1, (1.25 - x) / 0.1))(sweep(500, 1300, 1.25)), 0.05);
success(20.3);

// Glisser-déposer + GIF
whoosh(21.1, 0.8, 600, 2400, 0.25, 0.4);
pop(22.0, 420, 0.4);
click(22.4, 0.3);
add(22.7, 0.8, ((o) => (x) => o(x) * Math.min(1, (0.8 - x) / 0.1))(sweep(600, 1400, 0.8)), 0.04);
success(23.5);

// Arguments : pops ascendants
whoosh(23.95, 0.55, 2000, 300, 0.2);
[0, 2, 4, 5, 7, 9].forEach((st, i) => pop(24.75 + i * 0.22, NOTE(76 + st), 0.28, (i % 3 - 1) * 0.4));

// Fin
whoosh(26.9, 0.5, 2500, 400, 0.18);
impact(27.3, 0.45);
[60, 64, 67, 72, 76].forEach((m, i) => bell(27.32 + i * 0.07, NOTE(m + 12), 0.13, 1.8, (i - 2) * 0.25));
pad(27.3, 2.7, [48, 55, 60, 64, 67], 0.022);

/* ---------- Normalisation, fondu final, export ---------- */
for (let i = 0; i < N; i++) {
  const fadeOut = Math.min(1, (N - i) / (SR * 0.4));
  L[i] = Math.tanh(L[i] * 1.1) * fadeOut;
  R[i] = Math.tanh(R[i] * 1.1) * fadeOut;
}
let peak = 0;
for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
const norm = 0.89 / peak;

const wav = Buffer.alloc(44 + N * 4);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + N * 4, 4); wav.write('WAVE', 8);
wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22);
wav.writeUInt32LE(SR, 24); wav.writeUInt32LE(SR * 4, 28); wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34);
wav.write('data', 36); wav.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) {
  wav.writeInt16LE(Math.round(L[i] * norm * 32767), 44 + i * 4);
  wav.writeInt16LE(Math.round(R[i] * norm * 32767), 46 + i * 4);
}
const wavPath = path.join(__dirname, 'sfx.wav');
fs.writeFileSync(wavPath, wav);
console.log('Bande-son :', wavPath);

const silent = path.join(__dirname, 'konvert-promo-muet.mp4');
const out = path.join(__dirname, 'konvert-promo.mp4');
const r = spawnSync(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-i', silent, '-i', wavPath,
  '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out], { stdio: 'inherit' });
console.log(r.status === 0 ? `Vidéo avec son : ${out}` : 'Échec du mixage');
