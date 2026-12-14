// Synthétise la bande-son (effets + petite musique) calée sur promo.html,
// puis la mixe avec la vidéo muette :
//   node promo/sfx.js   → promo/konvert-promo.mp4 (à partir de promo/konvert-promo-muet.mp4)
// Tout est généré par le code : aucun son externe, donc aucun souci de droits.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const FFMPEG = require('ffmpeg-static');

const SR = 48000;
// 10,5 s d'intro 3D, puis la présentation de l'app (ancien montage à partir de 14,3 s)
const INTRO = 10.5;
const OLD_FROM = 14.3;
const DUR = INTRO + (30 - OLD_FROM);
const N = Math.round(SR * DUR);
const L = new Float32Array(N);
const R = new Float32Array(N);
const TAU = Math.PI * 2;

let seed = 1;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

// Ajoute un son : fn(tLocal) → échantillon, avec gain et panoramique (-1 gauche … 1 droite)
let SHIFT = 0; // décalage appliqué aux sons de la présentation
function add(t0, dur, fn, gain = 1, pan = 0) {
  const s0 = Math.floor((t0 + SHIFT) * SR);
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

// Filtre passe-bande appliqué à une source (pour les "voix" cartoon)
function bp(src, fc, q = 0.3) {
  let low = 0, band = 0;
  const f = 2 * Math.sin(Math.PI * fc / SR);
  return (t) => {
    const x = src(t);
    low += f * band;
    const high = x - low - q * band;
    band += f * high;
    return band;
  };
}
// Voix synthétique : dent de scie + 2 formants (voyelle), hauteur qui suit pitch(t)
function voice(t0, dur, pitch, f1, f2, g = 0.3, pan = 0, vib = 0) {
  let ph = 0, last = 0;
  const src = (t) => { ph += TAU * pitch(t) * (1 + vib * Math.sin(TAU * 5.5 * t)) * (t - last); last = t; return saw(ph); };
  const a = bp(src, f1, 0.25), b = bp(src, f2, 0.3);
  add(t0, dur, (t) => (a(t) + 0.5 * b(t)) * attack(t, 0.03) * Math.min(1, (dur - t) / 0.08), g, pan);
}
function clink(t, f = 2600, g = 0.12, pan = 0) {
  add(t, 0.5, (x) => (Math.sin(TAU * f * x) + 0.5 * Math.sin(TAU * f * 2.4 * x)) * decay(x, 0.09), g, pan);
}

/* ===== Intro 3D (0 → 10,5 s), calée sur promo/intro3d.js ===== */

// Ambiance de nuit : bourdon doux + grillons au loin
pad(0, 6.3, [45, 52, 57, 60], 0.012);
for (let x = 0.3; x < 6; x += 0.9) for (let k = 0; k < 3; k++)
  add(x + k * 0.05, 0.035, (s) => Math.sin(TAU * 4700 * s) * Math.sin(Math.PI * s / 0.035), 0.012, 0.7);
// L'horloge du bureau
for (let x = 0.5; x < 6.0; x += 0.5) add(x, 0.03, (s) => Math.sin(TAU * 3100 * s) * decay(s, 0.005), 0.035, -0.6);

// Il tape le lien, clique sur "Télécharger"
for (let x = 1.95; x < 2.62; x += 0.045 + Math.random() * 0.03) key(x, 0.15);
click(2.72, 0.35);

// Le site part en vrille : pubs, erreur, inscription, attente
notif(2.95, 660, 0.18, 0.35);
pop(3.25, 520, 0.28, -0.4);
buzz(3.5, 0.16, 0.1);
voice(3.6, 0.35, (t) => 150 - t * 60, 500, 1100, 0.25, 0); // "hmm ?!"
pop(4.1, 820, 0.28, -0.3);
buzz(4.6, 0.15, 0.3);

// Il s'énerve : grognement + tension qui monte
voice(4.0, 0.9, (t) => 105 + 12 * Math.sin(TAU * 7 * t), 650, 1300, 0.3, 0, 0.04); // "grrrr"
{
  const a = sweep(55, 82, 2.3, saw), b = sweep(55.6, 83, 2.3, saw);
  const lp = lowpass((x) => a(x) + b(x), 450);
  add(3.0, 2.33, (x) => lp(x) * (x / 2.33) ** 1.5, 0.2);
  for (let x = 3.9; x < 5.2; x += 0.42 - (x - 3.9) * 0.1) { kick(x, 0.3); kick(x + 0.14, 0.18); }
}
// Il lève le poing… BAM sur le bureau
whoosh(5.05, 0.3, 500, 2500, 0.3);
voice(5.15, 0.2, (t) => 160 + t * 200, 750, 1250, 0.32); // "rah !"
thud(5.33, 1);
impact(5.33, 0.75);
// Tout saute sur le bureau
clink(5.38, 2400, 0.12, -0.45); // la tasse
clink(5.5, 2550, 0.07, -0.45);
for (let k = 0; k < 7; k++) add(5.36 + k * 0.06 + Math.random() * 0.02, 0.03, (x) => noise() * decay(x, 0.006), 0.18 * (1 - k / 8), 0.1); // le clavier
clink(5.45, 3600, 0.06, 0.4); // le stylo
// La vapeur lui sort des oreilles
add(5.45, 0.85, ((n) => (x) => n(x) * Math.sin(Math.PI * x / 0.85))(bandNoise((x) => 3500 + 2000 * x, 0.15)), 0.12, -0.3);
add(5.6, 0.8, ((n) => (x) => n(x) * Math.sin(Math.PI * x / 0.8))(bandNoise((x) => 3800 + 2000 * x, 0.15)), 0.12, 0.3);
// "Échec du téléchargement" : trombone triste
[[5.55, 55], [5.8, 54], [6.05, 53], [6.3, 52]].forEach(([t, m], i) =>
  voice(t, i === 3 ? 0.65 : 0.24, () => NOTE(m), 600, 1000, 0.22, 0, i === 3 ? 0.03 : 0.005));
// Il s'effondre : soupir
add(6.4, 0.7, ((n) => (x) => n(x) * Math.sin(Math.PI * x / 0.7) ** 2)(bandNoise((x) => 900 - 500 * x, 0.6)), 0.25);

// La lumière divine : chœur, harpe, scintillements
{
  const CH = [60, 64, 67, 72, 76];
  for (const [i, m] of CH.entries()) {
    voice(6.85, 1.75, () => NOTE(m), 800, 1150, 0.075, (i - 2) * 0.3, 0.012); // "aaah"
    add(6.85, 1.75, (x) => Math.sin(TAU * NOTE(m + 12) * x) * Math.min(1, x / 0.5) * Math.min(1, (1.75 - x) / 0.3), 0.02, (2 - i) * 0.3);
  }
  // glissando de harpe
  const SC = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  SC.forEach((st, i) => bell(6.9 + i * 0.055, NOTE(72 + st), 0.07, 0.5, -0.6 + i * 0.12));
  // poussière d'étoiles
  for (let k = 0; k < 22; k++) bell(7.0 + k * 0.065, NOTE(88 + [0, 4, 7, 11, 12][k % 5]), 0.025, 0.25, (Math.random() - 0.5) * 1.4);
}
// Le logo sort de l'écran puis replonge dedans
whoosh(7.3, 0.6, 300, 1500, 0.15, 0.3);
whoosh(8.1, 0.42, 1500, 5000, 0.22);
[84, 88, 91, 96].forEach((m, i) => bell(8.48 + i * 0.04, NOTE(m), 0.1, 0.6, (i - 1.5) * 0.3));

// Il colle le lien, clique : Konvert télécharge, c'est fini
click(8.75, 0.3);
click(8.97, 0.35);
add(9.1, 0.45, ((o) => (x) => o(x) * 0.5 * Math.min(1, (0.45 - x) / 0.05))(sweep(500, 1400, 0.45)), 0.06);
success(9.55, 0.32);
// Il est content : "yeah !" + petite fanfare
voice(9.6, 0.4, (t) => 190 + 80 * Math.min(1, t / 0.15), 700, 1700, 0.26, 0, 0.02);
[[9.62, [60, 64, 67]], [9.82, [62, 65, 69]], [10.0, [64, 67, 72]]].forEach(([t, ch]) => ch.forEach((m, i) => bell(t, NOTE(m + 12), 0.06, 0.5, (i - 1) * 0.4)));
kick(9.6, 0.35); hat(9.85, 0.05); kick(10.1, 0.3);
// On plonge dans l'écran
whoosh(10.0, 0.6, 600, 3000, 0.22);

/* ===== Présentation de l'app (ancien montage, décalé) ===== */
SHIFT = INTRO - OLD_FROM;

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
