// Intro 3D de la vidéo : un gars galère à télécharger une vidéo, s'énerve,
// puis Konvert arrive dans une lumière dorée et tout marche.
// Tout est construit en code (formes simples + rendu cartoon), rien n'est importé.
// renderIntro(t) dessine l'image au temps t (secondes), de façon déterministe.
import * as THREE from '../node_modules/three/build/three.module.js';

export const INTRO_END = 10.5;

/* ---------- Outils d'animation ---------- */
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, p) => a + (b - a) * p;
const seg = (t, a, b) => clamp((t - a) / (b - a));
const ease = {
  out: (p) => 1 - Math.pow(1 - p, 3),
  in: (p) => p * p * p,
  inOut: (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
  back: (p) => 1 + 2.2 * Math.pow(p - 1, 3) + 1.2 * Math.pow(p - 1, 2),
};
const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
// Interpolation entre clés [[t, valeur], …]
function kf(t, keys, e = ease.inOut) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const p = e(seg(t, keys[i - 1][0], keys[i][0]));
      const a = keys[i - 1][1], b = keys[i][1];
      if (typeof a === 'number') return lerp(a, b, p);
      const o = {};
      for (const k in a) o[k] = lerp(a[k], b[k], p);
      return o;
    }
  }
  return keys[keys.length - 1][1];
}
// Rebond amorti après un choc
const bounce = (dt, h = 1) => (dt < 0 ? 0 : Math.abs(Math.sin(dt * 18)) * Math.exp(-dt * 6) * h);

/* ---------- Scène ---------- */
const W = 1920, H = 1080;
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#1a1530');
scene.fog = new THREE.Fog('#1a1530', 4, 9);
const camera = new THREE.PerspectiveCamera(34, W / H, 0.05, 30);

// Ombrage cartoon : 3 tons francs
const toonRamp = new THREE.DataTexture(new Uint8Array([70, 150, 255]), 3, 1, THREE.RedFormat);
toonRamp.minFilter = toonRamp.magFilter = THREE.NearestFilter;
toonRamp.needsUpdate = true;
const toon = (color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap: toonRamp, ...extra });
const OUTLINE = new THREE.MeshBasicMaterial({ color: '#15111f', side: THREE.BackSide });

function mesh(geo, mat, x = 0, y = 0, z = 0, parent = scene, { outline = 0, shadow = true } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  if (outline) {
    const o = new THREE.Mesh(geo, OUTLINE);
    o.scale.setScalar(1 + outline);
    m.add(o);
  }
  parent.add(m);
  return m;
}
const box = (w, h, d, r = 0) => (r ? roundedBox(w, h, d, r) : new THREE.BoxGeometry(w, h, d));
function roundedBox(w, h, d, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: r * 0.4, bevelSize: r * 0.4, bevelSegments: 3, curveSegments: 6 });
  g.translate(0, 0, -d / 2);
  return g;
}
const capsule = (r, len) => new THREE.CapsuleGeometry(r, len, 6, 14);
const sphere = (r, ws = 24) => new THREE.SphereGeometry(r, ws, Math.round(ws * 0.7));
const cyl = (rt, rb, h, s = 20) => new THREE.CylinderGeometry(rt, rb, h, s);

// Texture radiale douce (halos, étincelles)
function radialTex(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, inner);
  grd.addColorStop(0.25, inner.replace(/[\d.]+\)$/, '0.55)'));
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const glowTex = radialTex();
function rayTex() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 512;
  const g = c.getContext('2d');
  const v = g.createLinearGradient(0, 512, 0, 0);
  v.addColorStop(0, 'rgba(255,255,255,1)');
  v.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = v;
  g.fillRect(0, 0, 64, 512);
  g.globalCompositeOperation = 'destination-in';
  const h = g.createLinearGradient(0, 0, 64, 0);
  h.addColorStop(0, 'rgba(0,0,0,0)'); h.addColorStop(0.5, 'rgba(0,0,0,1)'); h.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = h;
  g.fillRect(0, 0, 64, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const additive = (map, color, opacity = 1) => new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });

/* ---------- La pièce ---------- */
const floor = mesh(new THREE.PlaneGeometry(12, 12), toon('#3b2f52'), 0, 0, 0, scene, { shadow: false });
floor.rotation.x = -Math.PI / 2;
const rug = mesh(new THREE.CircleGeometry(1.3, 48), toon('#5a3f7a'), 0.1, 0.003, 0.4, scene, { shadow: false });
rug.rotation.x = -Math.PI / 2;
const wall = mesh(new THREE.PlaneGeometry(12, 6), toon('#2c2448'), 0, 3, -1.35, scene, { shadow: false });
const sideWall = mesh(new THREE.PlaneGeometry(12, 6), toon('#261f3f'), -2.6, 3, 2, scene, { shadow: false });
sideWall.rotation.y = Math.PI / 2;

// Fenêtre de nuit avec lune et étoiles
const win = new THREE.Group();
win.position.set(-1.45, 1.75, -1.33);
scene.add(win);
mesh(box(1.1, 0.8, 0.04), toon('#151a3a'), 0, 0, 0, win, { shadow: false });
mesh(box(1.2, 0.06, 0.06), toon('#e9dcc7'), 0, 0.42, 0.01, win);
mesh(box(1.2, 0.06, 0.06), toon('#e9dcc7'), 0, -0.42, 0.01, win);
mesh(box(0.06, 0.9, 0.06), toon('#e9dcc7'), -0.58, 0, 0.01, win);
mesh(box(0.06, 0.9, 0.06), toon('#e9dcc7'), 0.58, 0, 0.01, win);
mesh(box(0.04, 0.8, 0.05), toon('#e9dcc7'), 0, 0, 0.01, win);
mesh(sphere(0.09), new THREE.MeshBasicMaterial({ color: '#fff3c4' }), 0.28, 0.17, 0.03, win, { shadow: false });
for (let i = 0; i < 14; i++) {
  const s = mesh(sphere(0.008 + rnd(i) * 0.008, 6), new THREE.MeshBasicMaterial({ color: '#ffffff' }), -0.5 + rnd(i + 3) * 1.0, -0.35 + rnd(i + 9) * 0.75, 0.025, win, { shadow: false });
  s.userData.tw = i;
}

// Guirlande lumineuse au mur
const bulbs = [];
const bulbColors = ['#ffcf6b', '#ff7aa8', '#8be9ff', '#b79bff'];
for (let i = 0; i < 16; i++) {
  const x = -0.7 + i * 0.18;
  const y = 2.45 - Math.sin((i / 15) * Math.PI) * 0.18;
  const b = mesh(sphere(0.022, 10), new THREE.MeshBasicMaterial({ color: bulbColors[i % 4] }), x, y, -1.32, scene, { shadow: false });
  const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: bulbColors[i % 4], transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
  h.scale.setScalar(0.16);
  b.add(h);
  bulbs.push(h);
}

// Poster : le triangle de lecture, clin d'œil
const poster = mesh(box(0.5, 0.66, 0.02), toon('#f4ecdf'), 1.25, 1.85, -1.33);
const tri = new THREE.Shape();
tri.moveTo(-0.08, -0.11); tri.lineTo(0.12, 0); tri.lineTo(-0.08, 0.11);
mesh(new THREE.ShapeGeometry(tri), new THREE.MeshBasicMaterial({ color: '#ff5d7a' }), 0, 0.04, 0.012, poster, { shadow: false });
mesh(box(0.3, 0.025, 0.005), toon('#2c2448'), 0, -0.2, 0.012, poster, { shadow: false });

// Étagère avec livres
const shelf = mesh(box(0.8, 0.04, 0.22), toon('#a5683f'), 1.25, 1.2, -1.22);
['#ff8a5c', '#6ec6ff', '#ffd166', '#8bd17c', '#c792ea'].forEach((c, i) =>
  mesh(box(0.06, 0.2 + rnd(i) * 0.08, 0.16), toon(c), -0.3 + i * 0.075, 0.13, 0, shelf, { outline: 0.04 }));

/* ---------- Le bureau ---------- */
const desk = new THREE.Group();
scene.add(desk);
const wood = toon('#b9774a');
mesh(box(1.9, 0.06, 0.78, 0.015), wood, 0, 0.76, -0.55, desk, { outline: 0.012 });
[[-0.88, -0.2], [0.88, -0.2], [-0.88, -0.88], [0.88, -0.88]].forEach(([x, z]) => mesh(box(0.06, 0.74, 0.06), toon('#8a5634'), x, 0.37, z, desk));

// Écran (avec une texture canvas redessinée à chaque image)
const SCREEN_W = 1024, SCREEN_H = 614;
const screenCanvas = document.createElement('canvas');
screenCanvas.width = SCREEN_W; screenCanvas.height = SCREEN_H;
const sctx = screenCanvas.getContext('2d');
const screenTex = new THREE.CanvasTexture(screenCanvas);
screenTex.colorSpace = THREE.SRGBColorSpace;
screenTex.anisotropy = 8;

const monitor = new THREE.Group();
monitor.position.set(0, 0.79, -0.72);
monitor.rotation.y = 0.18;
scene.add(monitor);
mesh(box(0.3, 0.025, 0.2, 0.01), toon('#2a2733'), 0, 0.01, 0, monitor, { outline: 0.03 });
mesh(box(0.06, 0.32, 0.04), toon('#2a2733'), 0, 0.17, -0.02, monitor, { outline: 0.05 });
const monHead = new THREE.Group();
monHead.position.set(0, 0.42, 0);
monitor.add(monHead);
mesh(box(0.92, 0.56, 0.05, 0.02), toon('#24212c'), 0, 0, 0, monHead, { outline: 0.012 });
const screen = mesh(new THREE.PlaneGeometry(0.86, 0.516), new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false }), 0, 0, 0.037, monHead, { shadow: false });

// Clavier, souris, tasse, plante, lampe
const keyboard = mesh(box(0.5, 0.025, 0.16, 0.01), toon('#e8e4ee'), -0.02, 0.805, -0.32, scene, { outline: 0.02 });
for (let r = 0; r < 3; r++) for (let c = 0; c < 12; c++) mesh(box(0.032, 0.012, 0.03), toon('#ffffff'), -0.2 + c * 0.037, 0.016, -0.045 + r * 0.042, keyboard, { shadow: false });
const mouse = mesh(sphere(0.04), toon('#e8e4ee'), 0.38, 0.8, -0.3, scene, { outline: 0.06 });
mouse.scale.set(0.8, 0.45, 1.2);
const mug = new THREE.Group();
mug.position.set(-0.62, 0.79, -0.42);
scene.add(mug);
mesh(cyl(0.05, 0.045, 0.11), toon('#ff6b8b'), 0, 0.055, 0, mug, { outline: 0.06 });
const handle = mesh(new THREE.TorusGeometry(0.03, 0.009, 8, 16), toon('#ff6b8b'), 0.055, 0.06, 0, mug);
handle.rotation.y = Math.PI / 2;
mesh(cyl(0.044, 0.044, 0.005), toon('#5a3a26'), 0, 0.1, 0, mug, { shadow: false });
const plant = new THREE.Group();
plant.position.set(0.72, 0.79, -0.72);
scene.add(plant);
mesh(cyl(0.07, 0.055, 0.12), toon('#e0794e'), 0, 0.06, 0, plant, { outline: 0.05 });
for (let i = 0; i < 6; i++) {
  const leaf = mesh(sphere(0.045, 10), toon('#5cc27a'), Math.cos(i) * 0.04, 0.17 + rnd(i) * 0.08, Math.sin(i * 2) * 0.04, plant, { outline: 0.08 });
  leaf.scale.set(0.6, 1.4, 0.6);
  leaf.rotation.z = (i - 2.5) * 0.3;
}
const lamp = new THREE.Group();
lamp.position.set(-0.75, 0.79, -0.78);
scene.add(lamp);
mesh(cyl(0.07, 0.08, 0.02), toon('#3d3a48'), 0, 0.01, 0, lamp, { outline: 0.04 });
const lampArm = mesh(cyl(0.012, 0.012, 0.42), toon('#3d3a48'), 0, 0.22, 0, lamp);
const shade = mesh(new THREE.ConeGeometry(0.09, 0.12, 20, 1, true), toon('#ffd27a', { side: THREE.DoubleSide }), 0.06, 0.44, 0.04, lamp, { outline: 0.03 });
shade.rotation.z = -0.6;
const lampBulb = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffc46b', transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
lampBulb.scale.setScalar(0.35);
lampBulb.position.set(0.08, 0.4, 0.05);
lamp.add(lampBulb);
// Petits papiers et stylos qui sautent au coup de poing
const papers = mesh(box(0.2, 0.012, 0.26), toon('#fbf6ee'), 0.55, 0.795, -0.55, scene, { outline: 0.03 });
papers.rotation.y = 0.3;
const pen = mesh(cyl(0.007, 0.007, 0.16, 8), toon('#4d7cff'), 0.5, 0.81, -0.38, scene);
pen.rotation.set(Math.PI / 2, 0, 0.6);

/* ---------- Le personnage ---------- */
const SKIN = '#f2b98f';
const skinMat = toon(SKIN);
const hoodie = toon('#7b5cf0');
const pants = toon('#2f3b66');
const hairMat = toon('#3a2418');
const black = new THREE.MeshBasicMaterial({ color: '#1a1420' });
const white = new THREE.MeshBasicMaterial({ color: '#ffffff' });

const guy = new THREE.Group();
guy.position.set(0.02, 0, 0.02);
guy.rotation.y = Math.PI;
scene.add(guy);

// Chaise
const chair = new THREE.Group();
guy.add(chair);
mesh(box(0.5, 0.07, 0.48, 0.02), toon('#ff8a5c'), 0, 0.47, 0, chair, { outline: 0.02 });
mesh(box(0.5, 0.62, 0.07, 0.02), toon('#ff8a5c'), 0, 0.86, -0.26, chair, { outline: 0.02 });
mesh(cyl(0.025, 0.025, 0.4), toon('#3d3a48'), 0, 0.24, 0, chair);
for (let i = 0; i < 5; i++) {
  const a = (i / 5) * Math.PI * 2;
  const leg = mesh(box(0.035, 0.03, 0.3), toon('#3d3a48'), Math.sin(a) * 0.15, 0.04, Math.cos(a) * 0.15, chair);
  leg.rotation.y = a;
}

// Jambes (assis)
for (const sx of [-1, 1]) {
  const thigh = mesh(capsule(0.085, 0.3), pants, sx * 0.11, 0.57, 0.2, guy, { outline: 0.04 });
  thigh.rotation.x = Math.PI / 2;
  mesh(capsule(0.075, 0.34), pants, sx * 0.11, 0.33, 0.4, guy, { outline: 0.04 });
  mesh(box(0.11, 0.07, 0.2, 0.02), toon('#f4f4f6'), sx * 0.11, 0.05, 0.46, guy, { outline: 0.03 });
}

// Buste (pivot aux hanches) → cou → tête ; épaules → coudes → mains
const spine = new THREE.Group();
spine.position.set(0, 0.58, 0);
guy.add(spine);
const torso = mesh(capsule(0.21, 0.26), hoodie, 0, 0.3, 0, spine, { outline: 0.035 });
torso.scale.set(1.08, 1, 0.82);
const hood = mesh(new THREE.TorusGeometry(0.13, 0.05, 10, 24), hoodie, 0, 0.5, -0.04, spine, { outline: 0.06 });
hood.rotation.x = Math.PI / 2.3;
// Cordons et poche
mesh(cyl(0.008, 0.008, 0.12, 6), white, -0.04, 0.42, 0.17, spine, { shadow: false });
mesh(cyl(0.008, 0.008, 0.12, 6), white, 0.04, 0.42, 0.17, spine, { shadow: false });
mesh(box(0.2, 0.08, 0.02, 0.01), toon('#6a4cdf'), 0, 0.2, 0.17, spine, { shadow: false });

const neck = new THREE.Group();
neck.position.set(0, 0.55, 0.01);
spine.add(neck);
const head = new THREE.Group();
head.position.set(0, 0.17, 0.02);
neck.add(head);
const skull = mesh(sphere(0.19, 32), skinMat, 0, 0, 0, head, { outline: 0.035 });
skull.scale.set(1, 1.04, 0.96);
const hair = mesh(new THREE.SphereGeometry(0.2, 32, 18, 0, Math.PI * 2, 0, 1.35), hairMat, 0, 0.012, -0.012, head, { outline: 0.03 });
hair.rotation.x = -0.35;
for (let i = 0; i < 5; i++) {
  const tuft = mesh(new THREE.ConeGeometry(0.04, 0.1, 8), hairMat, -0.08 + i * 0.04, 0.19, 0.07 - Math.abs(i - 2) * 0.01, head, { outline: 0.06 });
  tuft.rotation.set(0.9, 0, (i - 2) * -0.25);
}
for (const sx of [-1, 1]) mesh(sphere(0.045, 12), skinMat, sx * 0.19, -0.005, 0, head, { outline: 0.06 });
mesh(sphere(0.035, 14), toon('#e9a57f'), 0, -0.02, 0.19, head, { outline: 0.06 });
const cheeks = [-1, 1].map((sx) => {
  const c = mesh(sphere(0.035, 12), new THREE.MeshBasicMaterial({ color: '#ff7f8f', transparent: true, opacity: 0.35 }), sx * 0.11, -0.05, 0.155, head, { shadow: false });
  c.scale.set(1, 0.6, 0.4);
  return c;
});
const eyes = [-1, 1].map((sx) => {
  const g = new THREE.Group();
  g.position.set(sx * 0.068, 0.035, 0.165);
  head.add(g);
  const white_ = mesh(sphere(0.042, 18), white, 0, 0, 0, g, { outline: 0.1, shadow: false });
  white_.scale.set(1, 1.15, 0.55);
  const pupil = mesh(sphere(0.022, 14), black, 0, -0.004, 0.022, g, { shadow: false });
  pupil.scale.set(1, 1.15, 0.6);
  const shine = mesh(sphere(0.007, 8), white, 0.008, 0.01, 0.034, g, { shadow: false });
  return { g, pupil, shine };
});
const brows = [-1, 1].map((sx) => {
  const b = mesh(box(0.07, 0.016, 0.02, 0.006), hairMat, sx * 0.07, 0.1, 0.175, head, { shadow: false });
  b.userData.sx = sx;
  return b;
});
const smile = mesh(new THREE.TorusGeometry(0.048, 0.011, 8, 20, Math.PI), black, 0, -0.065, 0.172, head, { shadow: false });
smile.rotation.z = Math.PI;
const frown = mesh(new THREE.TorusGeometry(0.04, 0.01, 8, 20, Math.PI), black, 0, -0.1, 0.17, head, { shadow: false });
const openMouth = mesh(sphere(0.03, 16), toon('#5a1a2a'), 0, -0.085, 0.165, head, { shadow: false });
openMouth.scale.set(1, 1.2, 0.35);
const grit = mesh(box(0.08, 0.025, 0.01, 0.006), white, 0, -0.085, 0.175, head, { outline: 0.15, shadow: false });

// Bras : l'épaule tourne en X (avant/arrière) et en Z (écarté)
function makeArm(sx) {
  const shoulder = new THREE.Group();
  shoulder.position.set(sx * 0.25, 0.47, 0);
  shoulder.rotation.order = 'ZXY';
  spine.add(shoulder);
  mesh(capsule(0.062, 0.18), hoodie, 0, -0.13, 0, shoulder, { outline: 0.05 });
  const elbow = new THREE.Group();
  elbow.position.set(0, -0.27, 0);
  shoulder.add(elbow);
  mesh(capsule(0.056, 0.17), hoodie, 0, -0.12, 0, elbow, { outline: 0.05 });
  const hand = mesh(sphere(0.06, 16), skinMat, 0, -0.26, 0, elbow, { outline: 0.06 });
  hand.scale.set(0.9, 1, 0.75);
  return { shoulder, elbow, hand, sx };
}
const arms = [makeArm(-1), makeArm(1)];

// Fumée qui sort des oreilles quand il s'énerve
const puffMat = (o) => new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: o, depthWrite: false, fog: false });
const puffs = [];
for (let i = 0; i < 10; i++) {
  const p = mesh(sphere(0.04, 12), puffMat(0), 0, 0, 0, scene, { shadow: false });
  puffs.push(p);
}

/* ---------- Lumières ---------- */
scene.add(new THREE.HemisphereLight('#8f84c9', '#2a2140', 0.7));
const moon = new THREE.DirectionalLight('#9fb4ff', 0.7);
moon.position.set(-3, 4, 1);
scene.add(moon);
const key = new THREE.DirectionalLight('#ffe2c4', 0.9);
key.position.set(1.5, 3, 2.5);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -2; key.shadow.camera.right = 2; key.shadow.camera.top = 2; key.shadow.camera.bottom = -1;
key.shadow.bias = -0.0005;
scene.add(key);
const screenLight = new THREE.PointLight('#bcd2ff', 2.2, 3, 1.2);
screenLight.position.set(0.05, 1.22, -0.45);
scene.add(screenLight);
const lampLight = new THREE.PointLight('#ffb35c', 1.6, 2.5, 1.4);
lampLight.position.set(-0.68, 1.25, -0.72);
scene.add(lampLight);
const holyLight = new THREE.PointLight('#ffd27a', 0, 4, 1);
scene.add(holyLight);

/* ---------- La lueur divine ---------- */
const holy = new THREE.Group();
scene.add(holy);
const holyGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffe7a3', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
holy.add(holyGlow);
const rayGroup = new THREE.Group();
holy.add(rayGroup);
const rayMap = rayTex();
const rays = [];
for (let i = 0; i < 14; i++) {
  const geo = new THREE.PlaneGeometry(0.12 + rnd(i) * 0.1, 1.6 + rnd(i + 5) * 0.8);
  geo.translate(0, geo.parameters.height / 2, 0);
  const r = new THREE.Mesh(geo, additive(rayMap, '#ffe3a0', 0));
  r.rotation.z = (i / 14) * Math.PI * 2;
  rayGroup.add(r);
  rays.push(r);
}
const sparkles = [];
for (let i = 0; i < 70; i++) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: i % 3 ? '#fff1b8' : '#ffffff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(s);
  sparkles.push(s);
}

// Le logo Konvert (texture tirée de assets/logo.svg)
const logoCanvas = document.createElement('canvas');
logoCanvas.width = logoCanvas.height = 512;
const logoTex = new THREE.CanvasTexture(logoCanvas);
logoTex.colorSpace = THREE.SRGBColorSpace;
const logo = new THREE.Group();
scene.add(logo);
const logoHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffd98a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
logoHalo.scale.setScalar(0.9);
logo.add(logoHalo);
const logoPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshBasicMaterial({ map: logoTex, transparent: true, opacity: 0, toneMapped: false, depthWrite: false }));
logo.add(logoPlane);
const logoImg = new Image();
export const READY = new Promise((resolve) => {
  logoImg.onload = () => {
    const g = logoCanvas.getContext('2d');
    g.drawImage(logoImg, 0, 0, 512, 512);
    logoTex.needsUpdate = true;
    resolve(true);
  };
  logoImg.onerror = () => resolve(false);
});
logoImg.src = '../assets/logo.svg';

/* ---------- Ce qu'affiche l'écran ---------- */
const OLD_URL = 'https://www.tiktok.com/@ami/video/7451…';
function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
const POPUPS = [
  { t: 2.95, x: 560, y: 150, w: 400, title: 'Version gratuite limitée', body: 'Passez à Premium pour continuer', btn: '9,99 € / mois', color: '#2f7bf6' },
  { t: 3.25, x: 70, y: 300, w: 380, title: 'Publicité', body: 'Le téléchargement démarre après la pub', btn: '0:30', color: '#888' },
  { t: 3.5, x: 420, y: 360, w: 420, title: 'Erreur 403', body: 'Impossible de récupérer la vidéo', btn: 'Réessayer', color: '#e5484d' },
  { t: 4.1, x: 140, y: 100, w: 360, title: 'Créez un compte', body: 'pour télécharger en HD', btn: 'S’inscrire', color: '#2f7bf6' },
  { t: 4.6, x: 600, y: 420, w: 360, title: 'Patientez…', body: 'Serveurs surchargés', btn: '47 min', color: '#f2a531' },
];
function drawSite(t) {
  const g = sctx;
  g.fillStyle = '#eef0f4';
  g.fillRect(0, 0, SCREEN_W, SCREEN_H);
  // Barre du navigateur
  g.fillStyle = '#d9dce3'; g.fillRect(0, 0, SCREEN_W, 44);
  ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(22 + i * 22, 22, 7, 0, 7); g.fill(); });
  g.fillStyle = '#fff'; rr(g, 100, 10, 700, 24, 12); g.fill();
  g.fillStyle = '#666'; g.font = '15px Helvetica, Arial'; g.fillText('telecharge-video-gratuit-online.net', 116, 27);
  // Bandeau de pub qui clignote
  const blink = Math.floor(t * 4) % 2;
  g.fillStyle = blink ? '#ffe14d' : '#ff5a5a'; g.fillRect(0, 44, SCREEN_W, 62);
  g.fillStyle = '#111'; g.font = 'bold 30px Helvetica, Arial'; g.textAlign = 'center';
  g.fillText('PUB · OFFRE LIMITÉE · PUB', SCREEN_W / 2, 86);
  // Pubs latérales
  g.fillStyle = '#7cc7ff'; g.fillRect(14, 124, 120, 470);
  g.fillStyle = '#c38bff'; g.fillRect(SCREEN_W - 134, 124, 120, 470);
  g.fillStyle = '#fff'; g.font = 'bold 26px Helvetica, Arial';
  g.fillText('PUB', 74, 350); g.fillText('PUB', SCREEN_W - 74, 350);
  // Corps du site
  g.fillStyle = '#222'; g.font = 'bold 38px Helvetica, Arial';
  g.fillText('Téléchargeur vidéo GRATUIT*', SCREEN_W / 2, 170);
  g.fillStyle = '#888'; g.font = '17px Helvetica, Arial';
  g.fillText('*version gratuite limitée', SCREEN_W / 2, 198);
  g.fillStyle = '#fff'; g.strokeStyle = '#bbb'; g.lineWidth = 3;
  rr(g, 200, 226, 624, 56, 8); g.fill(); g.stroke();
  const typed = OLD_URL.slice(0, Math.floor(seg(t, 1.95, 2.6) * OLD_URL.length));
  g.fillStyle = '#333'; g.font = '22px Helvetica, Arial'; g.textAlign = 'left';
  g.fillText(typed + (Math.floor(t * 2.5) % 2 && t < 2.7 ? '|' : ''), 218, 262);
  const pressed = t > 2.72 && t < 2.9;
  g.fillStyle = pressed ? '#10892b' : '#19b33a';
  rr(g, 362, 304 + (pressed ? 4 : 0), 300, 58, 8); g.fill();
  g.fillStyle = '#fff'; g.font = 'bold 26px Helvetica, Arial'; g.textAlign = 'center';
  g.fillText('TÉLÉCHARGER', SCREEN_W / 2, 342 + (pressed ? 4 : 0));
  if (t > 2.85) {
    const pct = Math.min(4, (t - 2.85) * 2);
    g.fillStyle = '#ddd'; rr(g, 200, 392, 624, 22, 6); g.fill();
    g.fillStyle = '#f9a33a'; rr(g, 200, 392, 624 * pct / 100, 22, 6); g.fill();
    g.fillStyle = '#666'; g.font = '18px Helvetica, Arial';
    g.fillText(`${Math.floor(pct)} %  ·  temps restant : ${47 + Math.floor((t - 2.85) * 3)} min`, SCREEN_W / 2, 444);
  }
  // Pop-ups
  for (const p of POPUPS) {
    if (t < p.t) continue;
    const s = ease.back(seg(t, p.t, p.t + 0.22));
    g.save();
    g.translate(p.x + p.w / 2, p.y + 80);
    g.scale(s, s);
    g.translate(-p.w / 2, -80);
    g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 24; g.shadowOffsetY = 8;
    g.fillStyle = '#fff'; rr(g, 0, 0, p.w, 170, 12); g.fill();
    g.shadowColor = 'transparent';
    g.fillStyle = '#e8e9ee'; rr(g, 0, 0, p.w, 34, 12); g.fill(); g.fillRect(0, 20, p.w, 14);
    g.fillStyle = '#999'; g.font = '20px Helvetica, Arial'; g.textAlign = 'right'; g.fillText('✕', p.w - 14, 25);
    g.textAlign = 'left'; g.fillStyle = '#111'; g.font = 'bold 24px Helvetica, Arial'; g.fillText(p.title, 20, 70);
    g.fillStyle = '#555'; g.font = '18px Helvetica, Arial'; g.fillText(p.body, 20, 98);
    g.fillStyle = p.color; rr(g, 20, 114, 170, 40, 8); g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 18px Helvetica, Arial'; g.textAlign = 'center'; g.fillText(p.btn, 105, 140);
    g.restore();
  }
  // Après le coup de poing : grand message d'échec
  if (t > 5.4) {
    const a = seg(t, 5.4, 5.6);
    g.fillStyle = `rgba(20,0,0,${0.55 * a})`; g.fillRect(0, 0, SCREEN_W, SCREEN_H);
    g.save();
    g.translate(SCREEN_W / 2, SCREEN_H / 2);
    g.rotate(-0.05);
    g.scale(lerp(1.6, 1, ease.out(a)), lerp(1.6, 1, ease.out(a)));
    g.globalAlpha = a;
    g.fillStyle = '#e5484d'; rr(g, -330, -62, 660, 124, 10); g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 54px Helvetica, Arial'; g.textAlign = 'center';
    g.fillText('ÉCHEC DU TÉLÉCHARGEMENT', 0, 20);
    g.restore();
  }
  g.textAlign = 'left';
}
// L'app Konvert telle qu'elle est aujourd'hui (thème sombre, accent ambre)
function drawKonvert(t) {
  const g = sctx;
  g.fillStyle = '#141415'; g.fillRect(0, 0, SCREEN_W, SCREEN_H);
  g.fillStyle = '#0f0f10'; g.fillRect(0, 0, 210, SCREEN_H);
  g.fillStyle = 'rgba(237,237,237,.08)'; g.fillRect(210, 0, 1, SCREEN_H);
  if (logoImg.complete) g.drawImage(logoImg, 20, 22, 34, 34);
  g.fillStyle = '#ededed'; g.font = '600 20px -apple-system, Helvetica, Arial'; g.fillText('Konvert', 64, 46);
  [['Télécharger', true], ['Convertir', false], ['Profil', false], ['Réglages', false]].forEach(([n, on], i) => {
    if (on) { g.fillStyle = '#232325'; rr(g, 12, 84 + i * 40, 186, 34, 8); g.fill(); }
    g.fillStyle = on ? '#ededed' : '#a1a1a6'; g.font = '500 16px -apple-system, Helvetica, Arial';
    g.fillText(n, 30, 107 + i * 40);
  });
  g.fillStyle = '#ededed'; g.font = '500 30px -apple-system, Helvetica, Arial';
  g.fillText('Enregistrer une vidéo depuis un lien', 246, 74);
  g.fillStyle = '#19191b'; g.strokeStyle = 'rgba(237,237,237,.14)'; g.lineWidth = 1.5;
  rr(g, 246, 104, 740, 64, 14); g.fill(); g.stroke();
  const pasted = t > 8.75;
  g.fillStyle = pasted ? '#ededed' : '#85858b'; g.font = '19px -apple-system, Helvetica, Arial';
  g.fillText(pasted ? OLD_URL : 'Colle un ou plusieurs liens', 270, 143);
  const press = t > 8.95 && t < 9.08;
  g.fillStyle = '#ededed'; rr(g, 836, 114 + (press ? 2 : 0), 138, 44, 9); g.fill();
  g.fillStyle = '#141415'; g.font = '600 17px -apple-system, Helvetica, Arial'; g.textAlign = 'center';
  g.fillText('Télécharger', 905, 142 + (press ? 2 : 0));
  g.textAlign = 'left';
  // Format
  g.fillStyle = '#a1a1a6'; g.font = '500 15px -apple-system, Helvetica, Arial'; g.fillText('Format', 246, 210);
  ['.mp4', '.mp3', '.m4a', '.wav', '.flac'].forEach((f, i) => {
    g.fillStyle = i === 0 ? '#232325' : '#19191b'; rr(g, 246 + i * 128, 224, 118, 50, 10); g.fill();
    g.fillStyle = i === 0 ? '#e8a33d' : '#ededed'; g.font = '500 17px ui-monospace, Menlo, monospace';
    g.fillText(f, 262 + i * 128, 255);
  });
  // Tâche
  if (t > 9.05) {
    const a = ease.out(seg(t, 9.05, 9.25));
    g.globalAlpha = a;
    g.fillStyle = '#19191b'; rr(g, 246, 300 + (1 - a) * 12, 740, 96, 14); g.fill();
    const grd = g.createLinearGradient(262, 316, 362, 380);
    grd.addColorStop(0, '#25f4ee'); grd.addColorStop(1, '#fe2c55');
    g.fillStyle = grd; rr(g, 262, 316 + (1 - a) * 12, 112, 64, 8); g.fill();
    const p = seg(t, 9.1, 9.55);
    const done = p >= 1;
    g.fillStyle = '#ededed'; g.font = '500 19px -apple-system, Helvetica, Arial';
    g.fillText('Vidéo de mon ami', 392, 344);
    g.font = '15px ui-monospace, Menlo, monospace';
    g.fillStyle = done ? '#4cc38a' : '#85858b';
    g.fillText(done ? '✓ .mp4  terminé, sans filigrane' : `.mp4  ${Math.round(p * 100)} %  ·  24 Mo/s`, 392, 372);
    if (!done) {
      g.fillStyle = 'rgba(237,237,237,.14)'; g.fillRect(392, 384, 560, 3);
      g.fillStyle = '#e8a33d'; g.fillRect(392, 384, 560 * p, 3);
    }
    g.globalAlpha = 1;
  }
}
// Fond Konvert (le même que la suite de la vidéo, pour un raccord invisible)
function drawKonvertBg() {
  const g = sctx;
  g.fillStyle = '#0b0c10'; g.fillRect(0, 0, SCREEN_W, SCREEN_H);
}
function drawScreen(t) {
  if (t < 8.5) {
    drawSite(t);
    // La lumière divine envahit l'écran par le coin
    const h = seg(t, 6.9, 8.2);
    if (h > 0) {
      const g = sctx;
      const grd = g.createRadialGradient(SCREEN_W - 10, 10, 0, SCREEN_W - 10, 10, 900 * ease.out(h));
      grd.addColorStop(0, `rgba(255,246,214,${0.95 * h})`);
      grd.addColorStop(0.4, `rgba(255,214,120,${0.5 * h})`);
      grd.addColorStop(1, 'rgba(255,200,100,0)');
      g.fillStyle = grd; g.fillRect(0, 0, SCREEN_W, SCREEN_H);
    }
  } else if (t < 10.0) drawKonvert(t);
  else drawKonvertBg();
  // Flash quand le logo entre dans l'écran
  const f = Math.max(0, 1 - Math.abs(t - 8.5) / 0.2);
  if (f > 0) { sctx.fillStyle = `rgba(255,248,225,${f})`; sctx.fillRect(0, 0, SCREEN_W, SCREEN_H); }
  screenTex.needsUpdate = true;
}

/* ---------- Postures ---------- */
// sh : épaule en avant (négatif = bras vers l'avant/le haut), out : écarté, el : coude
const P = {
  rest: { sh: -0.25, out: -0.25, el: -0.8, spine: 0.05, nod: 0.05 },
  type: { sh: -0.2, out: -0.6, el: -1.55, spine: 0.14, nod: 0.12 },
  head: { sh: -2.15, out: 0.25, el: -1.9, spine: 0, nod: -0.05 },
  raise: { sh: -2.6, out: 0.05, el: -0.15, spine: -0.12, nod: -0.12 },
  slam: { sh: -1.25, out: 2.35, el: -1.9, spine: 0.2, nod: 0.02 },
  slump: { sh: -1.85, out: 1.85, el: -1.75, spine: 0.42, nod: 0.35 },
  lift: { sh: -0.2, out: -0.6, el: -1.55, spine: 0.15, nod: -0.15 },
  surprise: { sh: -0.7, out: 0.95, el: -1.7, spine: -0.1, nod: -0.2 },
  cheer: { sh: -2.75, out: -0.3, el: -0.05, spine: -0.18, nod: -0.25 },
};
const poseKeys = [
  [0, P.rest], [1.7, P.rest], [1.95, P.type], [2.65, P.type], [3.6, P.type],
  [3.95, P.head], [4.95, P.head], [5.15, P.raise], [5.32, P.slam], [5.9, P.slam],
  [6.3, P.slump], [7.1, P.slump], [7.45, P.lift], [7.75, P.surprise], [8.4, P.surprise],
  [8.7, P.type], [9.35, P.type], [9.6, P.cheer], [10.5, P.cheer],
];
// Expressions : sourcils (angle, hauteur), bouche, yeux, rougeur
const MOOD = {
  calm: { brow: 0, browY: 0, mouth: 0, eye: 1, red: 0 },
  annoyed: { brow: 0.25, browY: -0.008, mouth: 1, eye: 0.85, red: 0.1 },
  angry: { brow: 0.5, browY: -0.016, mouth: 2, eye: 0.7, red: 0.6 },
  sad: { brow: -0.35, browY: 0.004, mouth: 1, eye: 0.55, red: 0 },
  wow: { brow: -0.15, browY: 0.03, mouth: 3, eye: 1.35, red: 0 },
  happy: { brow: -0.1, browY: 0.015, mouth: 4, eye: 0.95, red: 0 },
};
function moodAt(t) {
  if (t < 3.0) return MOOD.calm;
  if (t < 3.9) return MOOD.annoyed;
  if (t < 6.1) return MOOD.angry;
  if (t < 7.45) return MOOD.sad;
  if (t < 9.5) return MOOD.wow;
  return MOOD.happy;
}

/* ---------- Plans de caméra ---------- */
const v = (x, y, z) => new THREE.Vector3(x, y, z);
const SHOTS = [
  // plan large, il est concentré
  { a: 0, b: 1.85, from: [v(1.9, 1.75, 1.9), v(0, 1.05, -0.3)], to: [v(1.55, 1.6, 1.5), v(0, 1.08, -0.3)] },
  // par-dessus l'épaule : l'écran
  { a: 1.85, b: 3.75, from: [v(0.98, 1.66, 0.42), v(0.0, 1.19, -0.7)], to: [v(0.86, 1.6, 0.26), v(0.0, 1.19, -0.7)] },
  // face à lui : il s'énerve, tape sur le bureau
  { a: 3.75, b: 5.0, from: [v(0.62, 1.4, -0.72), v(0.02, 1.24, -0.06)], to: [v(0.66, 1.42, -0.76), v(0.02, 1.22, -0.08)] },
  // plus large : le coup de poing sur le bureau
  { a: 5.0, b: 6.85, from: [v(0.95, 1.5, -0.95), v(0.0, 1.0, -0.2)], to: [v(1.02, 1.55, -1.02), v(0.0, 0.98, -0.2)] },
  // plan de côté : la lumière arrive par le coin de l'écran
  { a: 6.85, b: 8.55, from: [v(1.85, 1.5, 0.55), v(-0.05, 1.22, -0.45)], to: [v(1.6, 1.42, 0.35), v(-0.05, 1.25, -0.45)] },
  // l'écran : Konvert télécharge la vidéo
  { a: 8.55, b: 9.45, from: [v(0.9, 1.6, 0.2), v(0.02, 1.2, -0.7)], to: [v(0.78, 1.54, 0.08), v(0.02, 1.2, -0.7)] },
  // face à lui : il est content
  { a: 9.45, b: 10.05, from: [v(0.62, 1.45, -0.72), v(0.02, 1.3, -0.05)], to: [v(0.55, 1.42, -0.66), v(0.02, 1.32, -0.05)] },
  // on plonge dans l'écran
  { a: 10.05, b: 10.47, from: [v(0.78, 1.54, 0.08), v(0.02, 1.2, -0.7)], to: [v(0.045, 1.21, -0.47), v(0.0, 1.21, -0.72)], e: (p) => p * p },
];

const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
function placeCamera(t) {
  const s = SHOTS.find((x) => t < x.b) || SHOTS[SHOTS.length - 1];
  const p = (s.e || ease.inOut)(seg(t, s.a, s.b));
  tmpA.lerpVectors(s.from[0], s.to[0], p);
  tmpB.lerpVectors(s.from[1], s.to[1], p);
  // Secousse au coup de poing
  const shake = Math.exp(-Math.max(0, t - 5.33) * 7) * (t > 5.33 ? 1 : 0) * 0.03;
  tmpA.x += (rnd(Math.floor(t * 60)) - 0.5) * shake;
  tmpA.y += (rnd(Math.floor(t * 60) + 9) - 0.5) * shake;
  camera.position.copy(tmpA);
  camera.lookAt(tmpB);
  camera.fov = s === SHOTS[SHOTS.length - 1] ? lerp(34, 28, p) : 34;
  camera.updateProjectionMatrix();
}

/* ---------- Image au temps t ---------- */
const SLAM = 5.33;
const corner = new THREE.Vector3();
export function renderIntro(t) {
  drawScreen(t);

  // Posture
  const pose = kf(t, poseKeys);
  // Frappe au clavier : petits rebonds des mains
  const typing = (t > 1.95 && t < 2.7) || (t > 8.75 && t < 8.95);
  arms.forEach((a, i) => {
    const tap = typing ? Math.max(0, Math.sin(t * 34 + i * 2.1)) * 0.12 : 0;
    // Mains sur la tête : il la secoue
    const shakeHead = t > 4.0 && t < 4.95 ? Math.sin(t * 16) * 0.06 : 0;
    a.shoulder.rotation.x = pose.sh + tap * 0.5 + shakeHead;
    a.shoulder.rotation.z = a.sx * pose.out;
    a.elbow.rotation.x = pose.el - tap;
  });
  // Clic de souris (main droite) quand il lance le téléchargement
  if (t > 2.62 && t < 2.95) arms[0].elbow.rotation.x += Math.sin(seg(t, 2.62, 2.95) * Math.PI) * 0.25;
  // Contentement : bras qui s'agitent en l'air
  if (t > 9.6) arms.forEach((a, i) => (a.shoulder.rotation.z += Math.sin(t * 14 + i * Math.PI) * 0.12));
  spine.rotation.x = pose.spine + (t > SLAM && t < SLAM + 0.5 ? bounce(t - SLAM, 0.05) : 0);
  // Souffle : petite respiration permanente
  spine.scale.y = 1 + Math.sin(t * 3) * 0.008;
  const headShake = t > 4.0 && t < 4.95 ? Math.sin(t * 16) * 0.22 : 0;
  neck.rotation.x = pose.nod;
  neck.rotation.y = headShake + (t > 7.45 && t < 8.5 ? -0.25 : 0) + (t < 1.85 ? Math.sin(t * 2) * 0.05 : 0);
  neck.rotation.z = t > 6.3 && t < 7.1 ? 0.25 : t > 9.6 ? Math.sin(t * 9) * 0.1 : 0;
  // Saute de joie sur sa chaise
  guy.position.y = t > 9.6 ? Math.abs(Math.sin((t - 9.6) * 10)) * 0.03 : 0;

  // Visage
  const m = moodAt(t);
  const mPrev = moodAt(t - 0.15);
  const mp = 1; // changement franc, plus lisible en cartoon
  brows.forEach((b) => {
    b.rotation.z = b.userData.sx * -m.brow * mp + b.userData.sx * -mPrev.brow * (1 - mp);
    b.position.y = 0.1 + m.browY;
  });
  const blink = [1.2, 3.3, 6.6, 9.9].some((x) => t > x && t < x + 0.12) ? 0.1 : 1;
  eyes.forEach((e) => {
    e.g.scale.set(1, m.eye * blink, 1);
    e.pupil.position.x = t > 7.45 && t < 8.5 ? 0.008 : 0;
  });
  smile.visible = m.mouth === 0 || m.mouth === 4;
  smile.scale.setScalar(m.mouth === 4 ? 1.35 : 0.7);
  frown.visible = m.mouth === 1;
  grit.visible = m.mouth === 2;
  openMouth.visible = m.mouth === 3;
  openMouth.scale.set(1, 1.3, 0.35);
  skinMat.color.set(SKIN).lerp(new THREE.Color('#ff6b5e'), m.red * (t > 4.6 && t < 6.2 ? 1 : 0.4));
  cheeks.forEach((c) => (c.material.opacity = m.mouth === 4 ? 0.6 : 0.3));

  // Objets qui sautent au coup de poing
  const dt = t - SLAM;
  keyboard.position.y = 0.805 + bounce(dt, 0.035);
  keyboard.rotation.z = bounce(dt, 0.04) * (Math.sin(dt * 9) > 0 ? 1 : -1);
  mouse.position.y = 0.8 + bounce(dt - 0.02, 0.05);
  mug.position.y = 0.79 + bounce(dt - 0.03, 0.07);
  mug.rotation.z = bounce(dt, 0.2);
  pen.position.y = 0.81 + bounce(dt - 0.01, 0.09);
  pen.rotation.y = dt > 0 ? Math.min(dt, 0.6) * 4 : 0;
  papers.position.y = 0.795 + bounce(dt - 0.04, 0.04);
  plant.rotation.z = bounce(dt, 0.12) * Math.sin(dt * 20);
  lamp.rotation.z = bounce(dt, 0.08) * Math.sin(dt * 15);
  monHead.rotation.z = dt > 0 ? Math.sin(dt * 22) * Math.exp(-dt * 5) * 0.06 : 0;
  monHead.position.y = 0.42 + bounce(dt, 0.015);

  // Fumée par les oreilles
  head.updateWorldMatrix(true, false);
  puffs.forEach((p, i) => {
    const side = i % 2 ? 1 : -1;
    const start = 5.45 + Math.floor(i / 2) * 0.13;
    const life = seg(t, start, start + 0.75);
    p.visible = life > 0 && life < 1;
    if (!p.visible) return;
    const ear = new THREE.Vector3(side * 0.22, 0.0, 0).applyMatrix4(head.matrixWorld);
    p.position.set(ear.x + side * life * 0.12 * (guy.rotation.y ? -1 : 1), ear.y + life * 0.28, ear.z);
    p.scale.setScalar(0.5 + life * 1.4);
    p.material.opacity = (1 - life) * 0.85;
  });

  // Lumières : la pièce s'assombrit, puis la lueur dorée
  const gloom = seg(t, 6.0, 6.8) * (1 - seg(t, 7.0, 7.6));
  const h = ease.out(seg(t, 6.9, 7.9)) * (1 - seg(t, 8.45, 8.7));
  screenLight.intensity = lerp(1.3, 0.6, gloom) + h * 1.2;
  screenLight.color.set(t > 5.4 && t < 6.9 ? '#ff9a9a' : t >= 8.5 ? '#ffd9a8' : '#bcd2ff');
  key.intensity = lerp(0.9, 0.4, gloom) + h * 0.2;
  lampLight.intensity = lerp(1.6, 0.9, gloom);
  bulbs.forEach((b, i) => (b.material.opacity = 0.35 + 0.25 * Math.sin(t * 3 + i)));

  // Coin supérieur droit de l'écran, en coordonnées monde
  monHead.updateWorldMatrix(true, false);
  corner.set(0.41, 0.24, 0.06).applyMatrix4(monHead.matrixWorld);
  holy.position.copy(corner);
  holy.lookAt(camera.position);
  holyLight.position.copy(corner).add(v(0, 0, 0.25));
  holyLight.intensity = h * 6;
  holyGlow.material.opacity = h;
  holyGlow.scale.setScalar(0.3 + h * 1.1 + Math.sin(t * 6) * 0.05);
  rayGroup.rotation.z = t * 0.35;
  rays.forEach((r, i) => (r.material.opacity = h * (0.45 + 0.35 * Math.sin(t * 2.3 + i * 1.7))));
  sparkles.forEach((s, i) => {
    const born = 6.95 + rnd(i) * 1.3;
    const life = (t - born) / 1.6;
    s.visible = life > 0 && life < 1 && t < 8.6;
    if (!s.visible) return;
    const ang = rnd(i + 11) * Math.PI * 2;
    const dist = 0.05 + ease.out(life) * (0.4 + rnd(i + 21) * 0.6);
    s.position.set(corner.x + Math.cos(ang) * dist * 0.6, corner.y + Math.sin(ang) * dist * 0.6 + life * 0.1, corner.z + Math.abs(Math.sin(ang * 3)) * dist * 0.8);
    s.scale.setScalar((0.02 + rnd(i + 5) * 0.035) * (1 - life * 0.6) * (0.7 + 0.3 * Math.sin(t * 20 + i)));
    s.material.opacity = Math.sin(life * Math.PI);
  });
  // Joie : quelques étincelles autour de lui
  if (t > 9.5 && t < 10.05) sparkles.slice(0, 24).forEach((s, i) => {
    const life = ((t - 9.5) * 1.4 + rnd(i)) % 1;
    s.visible = true;
    const ang = rnd(i + 2) * Math.PI * 2;
    s.position.set(0.02 + Math.cos(ang) * 0.4, 1.4 + Math.sin(ang) * 0.3 + life * 0.25, 0.12 + Math.sin(ang * 2) * 0.15);
    s.scale.setScalar(0.035 * (1 - life));
    s.material.opacity = Math.sin(life * Math.PI);
  });

  // Le logo sort du coin, flotte devant lui, puis plonge dans l'écran
  const lIn = ease.out(seg(t, 7.35, 8.0));
  const lDive = ease.in(seg(t, 8.15, 8.5));
  const hover = v(0.0, 1.28, -0.42);
  const screenCenter = v(0, 0, 0.06).applyMatrix4(monHead.matrixWorld);
  logo.position.copy(corner).lerp(hover, lIn).lerp(screenCenter, lDive);
  logo.position.y += Math.sin(t * 3.2) * 0.012 * (1 - lDive);
  logo.quaternion.copy(camera.quaternion);
  logo.rotateZ(Math.sin(t * 2) * 0.06 * (1 - lDive));
  logo.scale.setScalar(lerp(0.25, 1, lIn) * lerp(1, 0.3, lDive));
  const lOp = t > 7.3 && t < 8.55 ? Math.min(1, lIn * 1.5) * (1 - seg(t, 8.42, 8.52)) : 0;
  logoPlane.material.opacity = lOp;
  logoHalo.material.opacity = lOp * 0.9;
  logoHalo.scale.setScalar(0.7 + Math.sin(t * 5) * 0.05);

  win.children.forEach((c) => { if (c.userData.tw !== undefined) c.scale.setScalar(0.6 + 0.4 * Math.abs(Math.sin(t * 2 + c.userData.tw))); });

  placeCamera(t);
  renderer.render(scene, camera);
}

// Éléments réutilisés par art.js pour les illustrations de l'app
export const kit = {
  THREE, scene, camera, renderer, toon, mesh, box, capsule, sphere, cyl, sctx, screenTex, SCREEN_W, SCREEN_H, rr,
  room: [floor, rug, wall, sideWall, win, poster, shelf, ...bulbs.map((b) => b.parent)],
  deskParts: [desk, monitor, keyboard, mouse, mug, plant, lamp, papers, pen],
  fx: [holy, logo, lampBulb, ...puffs, ...sparkles],
  guy, chair, spine, neck, head, arms, eyes, smile, openMouth, frown, grit, brows, cheeks, key, hoodie,
};
