// Illustrations de l'app : Konverto, le petit fantôme-robot de Konvert, et un objet par format.
// Rendu doux et brillant, façon emoji 3D. Tout est construit en code, rien n'est importé.
// Rendu par build/make-art.js.
import * as THREE from 'three';
import { RoomEnvironment } from '../node_modules/three/examples/jsm/environments/RoomEnvironment.js';

const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.42;
const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 50);

// Lumière principale douce en haut à gauche, contre-jour léger à droite
const key = new THREE.DirectionalLight('#fff6ea', 2.3);
key.position.set(-3, 5, 6);
key.castShadow = true;
key.shadow.mapSize.set(4096, 4096);
key.shadow.radius = 9;
key.shadow.bias = -0.0004;
key.shadow.normalBias = 0.02;
Object.assign(key.shadow.camera, { left: -4, right: 4, top: 3, bottom: -3, far: 20 });
const rim = new THREE.DirectionalLight('#a9b8ff', 1.1);
rim.position.set(4, 1.5, -3);
scene.add(key, rim, new THREE.HemisphereLight('#ffffff', '#9d8cf5', 0.5));

const glossy = (color, extra = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.22, ...extra });
const flat = (color) => glossy(color, { roughness: 0.5, clearcoat: 0.2 });
const INK = '#544e70', CREAM = '#f6eede', ORANGE = '#ff7b45', BLUE = '#3f8cff', PINK = '#ff5288', YELLOW = '#ffc12e', GREEN = '#25c281', VIOLET = '#7a52ff', WOOD = '#c47a41';

function roundedBox(w, h, d, r) {
  const b = Math.min(r * 0.9, d * 0.45, 0.07);
  const s = new THREE.Shape();
  const x = -w / 2 + b, y = -h / 2 + b, W = w - 2 * b, H = h - 2 * b, R = Math.max(0.001, Math.min(r, W / 2, H / 2));
  s.moveTo(x + R, y); s.lineTo(x + W - R, y); s.absarc(x + W - R, y + R, R, -Math.PI / 2, 0);
  s.lineTo(x + W, y + H - R); s.absarc(x + W - R, y + H - R, R, 0, Math.PI / 2);
  s.lineTo(x + R, y + H); s.absarc(x + R, y + H - R, R, Math.PI / 2, Math.PI);
  s.lineTo(x, y + R); s.absarc(x + R, y + R, R, Math.PI, Math.PI * 1.5);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 8, curveSegments: 16 });
  g.translate(0, 0, -(d - 2 * b) / 2);
  return g;
}
const box = (w, h, d, r = 0) => (r ? roundedBox(w, h, d, r) : new THREE.BoxGeometry(w, h, d));
const capsule = (r, l) => new THREE.CapsuleGeometry(r, l, 16, 40);
const sphere = (r, n = 48) => new THREE.SphereGeometry(r, Math.max(n, 40), 40);
const cyl = (a, b, h, n = 48) => new THREE.CylinderGeometry(a, b, h, Math.max(n, 40));
function part(g, geo, color, x = 0, y = 0, z = 0, rot = [0, 0, 0]) {
  const m = new THREE.Mesh(geo, typeof color === 'string' ? glossy(color) : color);
  m.position.set(x, y, z);
  m.rotation.set(...rot);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return m;
}
const tri = (g, r, color, x, y, z) => {
  const s = new THREE.Shape();
  s.moveTo(-r * 0.7, -r); s.lineTo(r, 0); s.lineTo(-r * 0.7, r); s.closePath();
  return part(g, new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.02, bevelSegments: 4 }), color, x, y, z);
};
const disc = (r, d) => new THREE.CylinderGeometry(r, r, d, 64);
const FACE = [Math.PI / 2, 0, 0]; // couche un cylindre face à la caméra
const torus = (r, t, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 20, 72, arc);

/* ---------- Un objet par format ---------- */
const OBJECTS = {
  mp4(g) { // télé
    part(g, box(1.3, 0.92, 0.3, 0.1), VIOLET, 0, 0, 0);
    part(g, box(0.98, 0.66, 0.06, 0.07), '#cfe2ff', -0.04, 0, 0.18, [0, 0, 0], 0.012);
    tri(g, 0.17, flat(INK), -0.04, 0, 0.23);
    part(g, cyl(0.02, 0.02, 0.5), INK, -0.18, 0.68, 0, [0, 0, 0.5]);
    part(g, cyl(0.02, 0.02, 0.5), INK, 0.18, 0.68, 0, [0, 0, -0.5]);
    for (const x of [-0.4, 0.4]) part(g, cyl(0.05, 0.03, 0.18), INK, x, -0.6, 0);
  },
  mov(g) { // clap de cinéma
    part(g, box(1.3, 0.78, 0.12, 0.05), INK, 0, -0.2, 0);
    part(g, box(1.06, 0.05, 0.02), flat(CREAM), 0, -0.1, 0.09, [0, 0, 0], 0);
    part(g, box(0.5, 0.05, 0.02), flat(CREAM), -0.28, -0.32, 0.09, [0, 0, 0], 0);
    tri(g, 0.1, flat(ORANGE), 0.34, -0.34, 0.08);
    const top = new THREE.Group();
    top.position.set(-0.64, 0.24, 0);
    top.rotation.z = 0.32;
    g.add(top);
    part(top, box(1.3, 0.2, 0.12, 0.03), CREAM, 0.65, 0.1, 0);
    for (let i = 0; i < 4; i++) part(top, box(0.15, 0.2, 0.02), flat(INK), 0.2 + i * 0.31, 0.1, 0.085, [0, 0, -0.4], 0);
  },
  mkv(g) { // carton plein de bobines
    part(g, box(1.1, 0.72, 0.8, 0.02), WOOD, 0, -0.26, 0);
    part(g, box(0.2, 0.72, 0.02), '#e8b98a', 0, -0.26, 0.42, [0, 0, 0], 0);
    part(g, box(0.5, 0.03, 0.78), '#dca06c', -0.72, 0.2, 0, [0, 0, 0.6]);
    part(g, box(0.5, 0.03, 0.78), '#dca06c', 0.72, 0.2, 0, [0, 0, -0.6]);
    part(g, disc(0.34, 0.1), BLUE, -0.2, 0.28, 0, FACE);
    for (let i = 0; i < 5; i++) part(g, disc(0.07, 0.02), flat(INK), -0.2 + Math.cos(i * 1.257 + 0.3) * 0.2, 0.28 + Math.sin(i * 1.257 + 0.3) * 0.2, 0.06, FACE, 0);
    part(g, box(0.3, 0.5, 0.08, 0.03), PINK, 0.28, 0.3, -0.05, [0, 0, -0.18]);
  },
  webm(g) { // globe
    part(g, sphere(0.56, 40), BLUE, 0, 0.1, 0);
    for (const [x, y, z, sx, sy] of [[-0.2, 0.3, 0.42, 1.3, 0.9], [0.25, 0.0, 0.48, 0.9, 1.3], [-0.3, -0.14, 0.42, 0.8, 0.7], [0.12, 0.5, 0.3, 1, 0.5]]) {
      const b = part(g, sphere(0.14, 16), GREEN, x, y, z, [0, 0, 0], 0);
      b.scale.set(sx, sy, 0.5);
    }
    part(g, torus(0.76, 0.035), YELLOW, 0, 0.1, 0, [1.25, 0.25, 0]);
    part(g, cyl(0.05, 0.05, 0.16), INK, 0, -0.62, 0);
    part(g, cyl(0.3, 0.34, 0.08), INK, 0, -0.62, 0);
  },
  avi(g) { // cassette vidéo
    part(g, box(1.36, 0.8, 0.22, 0.05), INK, 0, 0, 0);
    part(g, box(1.0, 0.24, 0.03, 0.03), CREAM, 0, 0.2, 0.13, [0, 0, 0], 0);
    part(g, box(0.7, 0.04, 0.02), flat(PINK), -0.08, 0.2, 0.17, [0, 0, 0], 0);
    for (const x of [-0.33, 0.33]) {
      part(g, disc(0.19, 0.04), '#f2f2f5', x, -0.14, 0.13, FACE, 0);
      part(g, disc(0.08, 0.05), flat(INK), x, -0.14, 0.15, FACE, 0);
    }
  },
  mp3(g) { // cassette audio
    part(g, box(1.36, 0.88, 0.18, 0.07), PINK, 0, 0, 0);
    part(g, box(1.12, 0.52, 0.04, 0.04), CREAM, 0, 0.1, 0.11, [0, 0, 0], 0);
    part(g, box(1.12, 0.1, 0.02), flat(YELLOW), 0, 0.25, 0.15, [0, 0, 0], 0);
    part(g, box(0.74, 0.25, 0.04, 0.05), INK, 0, 0.02, 0.14, [0, 0, 0], 0);
    for (const x of [-0.22, 0.22]) {
      part(g, disc(0.09, 0.04), '#ffffff', x, 0.02, 0.18, FACE, 0);
      part(g, disc(0.035, 0.05), flat(INK), x, 0.02, 0.19, FACE, 0);
    }
    part(g, box(0.7, 0.15, 0.05, 0.02), '#e0507f', 0, -0.34, 0.1, [0, 0, 0], 0);
  },
  m4a(g) { // casque
    part(g, torus(0.52, 0.06, Math.PI), CREAM, 0, 0.1, 0);
    part(g, torus(0.5, 0.045, Math.PI * 0.5), PINK, 0, 0.14, 0.02, [0, 0, Math.PI / 4], 0);
    for (const s of [-1, 1]) {
      part(g, cyl(0.25, 0.25, 0.18, 32), PINK, s * 0.54, -0.12, 0, [0, 0, Math.PI / 2]);
      part(g, cyl(0.2, 0.2, 0.14, 32), INK, s * 0.41, -0.12, 0, [0, 0, Math.PI / 2], 0.015);
    }
  },
  opus(g) { // enceinte connectée
    part(g, box(0.86, 1.2, 0.5, 0.12), BLUE, 0, 0, 0);
    part(g, disc(0.3, 0.06), INK, 0, -0.2, 0.34, FACE, 0.01);
    part(g, disc(0.2, 0.06), '#8fc0ff', 0, -0.2, 0.36, FACE, 0);
    part(g, disc(0.08, 0.06), INK, 0, -0.2, 0.39, FACE, 0);
    part(g, disc(0.15, 0.06), INK, 0, 0.33, 0.34, FACE, 0.01);
    part(g, disc(0.07, 0.06), '#8fc0ff', 0, 0.33, 0.37, FACE, 0);
  },
  ogg(g) { // manette
    part(g, box(0.9, 0.5, 0.24, 0.2), VIOLET, 0, 0.06, 0);
    for (const s of [-1, 1]) part(g, capsule(0.2, 0.28), VIOLET, s * 0.5, -0.12, 0, [0, 0, s * 0.45]);
    part(g, box(0.9, 0.46, 0.26, 0.2), VIOLET, 0, 0.06, 0.01, [0, 0, 0], 0);
    part(g, box(0.26, 0.08, 0.04), CREAM, -0.36, 0.1, 0.22, [0, 0, 0], 0.012);
    part(g, box(0.08, 0.26, 0.04), CREAM, -0.36, 0.1, 0.22, [0, 0, 0], 0.012);
    [[0.36, 0.22, YELLOW], [0.36, -0.02, GREEN], [0.24, 0.1, PINK], [0.48, 0.1, BLUE]].forEach(([x, y, c]) => part(g, disc(0.06, 0.06), c, x, y, 0.22, FACE, 0.01));
  },
  flac(g) { // vinyle et pochette
    part(g, box(1.06, 1.06, 0.06, 0.02), YELLOW, -0.16, 0, 0);
    part(g, disc(0.25, 0.02), ORANGE, -0.16, 0.06, 0.05, FACE, 0);
    part(g, disc(0.5, 0.04), INK, 0.3, 0, -0.09, FACE);
    const v = new THREE.Group();
    v.position.set(0.26, -0.04, 0.16);
    g.add(v);
    part(v, disc(0.46, 0.04), INK, 0, 0, 0, FACE);
    for (const r of [0.38, 0.31, 0.24]) part(v, torus(r, 0.006), '#5a5568', 0, 0, 0.025, [0, 0, 0], 0);
    part(v, disc(0.15, 0.05), PINK, 0, 0, 0.005, FACE, 0);
    part(v, disc(0.025, 0.06), flat(CREAM), 0, 0, 0.005, FACE, 0);
  },
  wav(g) { // micro de studio
    part(g, capsule(0.28, 0.3), '#c9c6d6', 0, 0.3, 0);
    for (let i = 0; i < 5; i++) part(g, torus(0.285, 0.012), '#8d889e', 0, 0.1 + i * 0.1, 0, FACE, 0);
    part(g, cyl(0.3, 0.3, 0.1, 32), PINK, 0, 0.02, 0);
    part(g, cyl(0.2, 0.14, 0.3, 32), INK, 0, -0.18, 0);
    part(g, cyl(0.04, 0.04, 0.3), INK, 0, -0.45, 0);
    part(g, cyl(0.34, 0.38, 0.08, 32), INK, 0, -0.62, 0);
  },
  gif(g) { // bulle avec un visage
    part(g, box(1.3, 0.9, 0.2, 0.24), YELLOW, 0, 0.1, 0);
    part(g, new THREE.ConeGeometry(0.17, 0.4, 4), YELLOW, -0.34, -0.46, 0, [Math.PI, 0, 0.35]);
    for (const x of [-0.22, 0.22]) {
      const e = part(g, sphere(0.07, 16), flat(INK), x, 0.2, 0.2, [0, 0, 0], 0);
      e.scale.set(0.9, 1.4, 0.5);
    }
    part(g, torus(0.2, 0.035, Math.PI), flat(INK), 0, 0.02, 0.2, [0, 0, Math.PI], 0);
  },
  webp(g) { // pile d'images
    part(g, box(1.0, 0.78, 0.05, 0.06), PINK, 0.16, 0.2, -0.2, [0, 0, -0.16]);
    part(g, box(1.0, 0.78, 0.05, 0.06), GREEN, 0.04, 0.08, -0.06, [0, 0, -0.05]);
    part(g, box(1.0, 0.78, 0.05, 0.06), CREAM, -0.08, -0.06, 0.08, [0, 0, 0.06]);
    tri(g, 0.18, flat(YELLOW), -0.08, -0.06, 0.12);
  },
  jpg(g) { // appareil photo
    part(g, box(0.44, 0.2, 0.3, 0.05), INK, 0, 0.42, 0);
    part(g, box(1.3, 0.78, 0.36, 0.1), YELLOW, 0, 0, 0);
    part(g, box(1.34, 0.3, 0.38, 0.02), INK, 0, -0.06, 0, [0, 0, 0], 0);
    part(g, disc(0.32, 0.2), CREAM, 0, -0.04, 0.28, FACE);
    part(g, disc(0.24, 0.04), INK, 0, -0.04, 0.4, FACE, 0);
    part(g, disc(0.15, 0.04), BLUE, 0, -0.04, 0.42, FACE, 0);
    part(g, disc(0.045, 0.04), flat('#ffffff'), -0.06, 0.03, 0.44, FACE, 0);
    part(g, cyl(0.08, 0.08, 0.1), PINK, 0.45, 0.48, 0);
  },
  png(g) { // tableau encadré
    part(g, box(1.26, 1.0, 0.12, 0.04), WOOD, 0, 0, 0);
    part(g, box(1.02, 0.76, 0.04), '#a9d3ff', 0, 0, 0.09, [0, 0, 0], 0.01);
    part(g, disc(0.12, 0.02), flat(YELLOW), 0.28, 0.18, 0.125, FACE, 0);
    const hill = (x, r, c, z) => {
      const s = new THREE.Shape();
      s.moveTo(x - r, -0.38); s.lineTo(x, -0.38 + r * 1.1); s.lineTo(x + r, -0.38); s.closePath();
      part(g, new THREE.ShapeGeometry(s), flat(c), 0, 0, z, [0, 0, 0], 0);
    };
    hill(0.14, 0.36, '#3aa776', 0.125);
    hill(-0.17, 0.33, GREEN, 0.13);
  },
  disk(g) { // disque de sauvegarde
    part(g, box(1.3, 0.8, 0.34, 0.1), CREAM, 0, 0, 0);
    part(g, box(1.06, 0.3, 0.04, 0.05), INK, 0, 0.12, 0.21, [0, 0, 0], 0);
    for (let i = 0; i < 4; i++) part(g, box(0.16, 0.1, 0.03), flat([GREEN, GREEN, GREEN, '#5a5568'][i]), -0.36 + i * 0.24, 0.12, 0.25, [0, 0, 0], 0);
    part(g, disc(0.06, 0.04), PINK, 0.48, -0.22, 0.22, FACE, 0.01);
    part(g, box(0.5, 0.05, 0.02), flat('#b9ae9a'), -0.26, -0.22, 0.21, [0, 0, 0], 0);
  },
};

/* ---------- Konverto, le fantôme-robot ---------- */
const DEPTH = 0.86; // un peu moins épais que large
const DOME_Y = 0.22, R = 0.6;
// Rayon du corps à une hauteur donnée : dôme en haut, léger évasement vers le bas
function radiusAt(y) {
  if (y > DOME_Y) return R * Math.sqrt(Math.max(0, 1 - ((y - DOME_Y) / 0.68) ** 2));
  return R + 0.07 * Math.min(1, (DOME_Y - y) / 0.9) ** 1.6;
}
// Point du corps vu de face, pour poser le visage et le logo sur la courbe
function onBody(x, y, lift = 0) {
  const r = radiusAt(y);
  return new THREE.Vector3(x, y, Math.sqrt(Math.max(0, 1 - (x / r) ** 2)) * r * DEPTH + lift);
}
function bodyGeometry() {
  const pts = [];
  pts.push(new THREE.Vector2(0.001, -0.38));
  for (let i = 0; i <= 8; i++) pts.push(new THREE.Vector2(0.06 + (i / 8) * 0.4, -0.38 - (i / 8) * 0.2));
  // Bord arrondi
  for (let i = 1; i <= 12; i++) {
    const a = Math.PI * (1 + i / 12);
    pts.push(new THREE.Vector2(0.545 + Math.cos(a) * 0.085, -0.62 + Math.sin(a) * 0.085));
  }
  for (let i = 1; i <= 30; i++) { const y = -0.62 + (i / 30) * (DOME_Y + 0.62); pts.push(new THREE.Vector2(radiusAt(y), y)); }
  for (let i = 1; i <= 40; i++) { const a = (i / 40) * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.0005, Math.cos(a) * R), DOME_Y + Math.sin(a) * 0.68)); }
  const n = 240;
  const g = new THREE.LatheGeometry(pts, n, Math.PI); // couture dans le dos
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const u = Math.atan2(x, z);
    const w = THREE.MathUtils.smoothstep(-y, 0.2, 0.66) * Math.min(1, Math.hypot(x, z) / 0.5);
    p.setY(i, y + Math.cos(u * 5) * 0.075 * w);
    p.setZ(i, z * DEPTH);
  }
  g.computeVertexNormals();
  // Les deux bords de la couture partagent la même normale
  const N = g.attributes.normal, m = pts.length;
  for (let j = 0; j < m; j++) {
    const a = new THREE.Vector3().fromBufferAttribute(N, j).add(new THREE.Vector3().fromBufferAttribute(N, n * m + j)).normalize();
    N.setXYZ(j, a.x, a.y, a.z);
    N.setXYZ(n * m + j, a.x, a.y, a.z);
  }
  return g;
}
const BODY = bodyGeometry();

// Le logo Konvert, en noir, imprimé sur la courbe du ventre
const logoTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d');
  g.scale(2, 2);
  g.strokeStyle = g.fillStyle = '#17151f';
  g.lineWidth = 40;
  g.stroke(new Path2D('M126.1 181 A150 150 0 0 1 385.9 181M385.9 331 A150 150 0 0 1 126.1 331'));
  g.fill(new Path2D('M411.9 226 417.1 163 354.7 199zM100.1 286 94.9 349 157.3 313zM226 192v128l104-64z'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
})();
function decal(size, cy) {
  const g = new THREE.PlaneGeometry(size, size, 40, 40);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = onBody(p.getX(i), p.getY(i) + cy, 0.006);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

const JET = () => new THREE.MeshPhysicalMaterial({ color: '#17151f', roughness: 0.45, clearcoat: 0.2 });
// Bras : petites nageoires. [angle, longueur] — 0 pend, 180 lève tout droit
function ghost(parent, { pos = [0, 0, 0], scale = 1, rot = [0, 0, 0], left = 60, right = 60, mood = 'happy', look = [0, 0] } = {}) {
  const g = new THREE.Group();
  g.position.set(...pos); g.scale.setScalar(scale); g.rotation.set(...rot);
  parent.add(g);
  const white = new THREE.MeshPhysicalMaterial({ color: '#f7f6fb', roughness: 0.55, clearcoat: 0.15, clearcoatRoughness: 0.5, side: THREE.DoubleSide });
  part(g, BODY, white);

  // Bras
  for (const [s, deg] of [[-1, left], [1, right]]) {
    const a = new THREE.Group();
    a.position.set(s * 0.54, -0.02, 0.08);
    a.rotation.z = s * THREE.MathUtils.degToRad(deg);
    g.add(a);
    const arm = part(a, capsule(0.115, 0.2), white, 0, -0.14, 0);
    arm.scale.z = 0.85;
  }

  // Détails de robot : antenne et écouteurs
  part(g, cyl(0.026, 0.026, 0.14), INK, 0, 0.94, 0);
  part(g, sphere(0.056), ORANGE, 0, 1.03, 0);
  for (const s of [-1, 1]) {
    part(g, cyl(0.14, 0.14, 0.1), INK, s * 0.59, 0.3, 0, [0, 0, Math.PI / 2]);
    part(g, cyl(0.09, 0.09, 0.05), ORANGE, s * 0.64, 0.3, 0, [0, 0, Math.PI / 2]);
  }

  // Visage : deux yeux pleins, un regard franc, un sourire en coin. Ni joues ni langue, pour rester graphique
  const line = (pts, t) => {
    part(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, t, 14), JET());
    for (const q of [pts[0], pts[pts.length - 1]]) part(g, sphere(t), JET(), q.x, q.y, q.z);
  };
  const eyeY = 0.36 + look[1];
  for (const s of [-1, 1]) {
    const ex = s * 0.165 + look[0];
    if (mood === 'sleep') {
      line([-0.075, -0.04, 0, 0.04, 0.075].map((d) => onBody(ex + d, eyeY - 0.03 + d * d * 4, 0.002)), 0.02);
      continue;
    }
    // Pastille verticale posée sur la courbe, coupée en haut par la paupière
    const W = 0.074, H = 0.135, lid = mood === 'open' ? 0.135 : 0.092;
    const sh = new THREE.Shape();
    const top = (x) => Math.min(lid - s * x * 0.12, Math.sqrt(Math.max(0, 1 - (x / W) ** 2)) * W + H - W);
    for (let k = 0; k <= 32; k++) {
      const a = Math.PI + (k / 32) * Math.PI;
      const x = Math.cos(a) * W, y = Math.sin(a) * W - (H - W);
      if (k) sh.lineTo(x, y); else sh.moveTo(x, y);
    }
    for (let k = 0; k <= 32; k++) { const x = W - (k / 32) * 2 * W; sh.lineTo(x, top(x)); }
    sh.closePath();
    const at = onBody(ex, eyeY);
    const e = part(g, new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 4 }), JET(), at.x, at.y, at.z - 0.012, [-0.1, Math.atan2(at.x, at.z) * 0.9, 0]);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.021, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));
    dot.position.set(0.026, 0.042, 0.022);
    e.add(dot);
  }
  const mx = look[0], my = 0.155 + look[1];
  if (mood === 'open') {
    // Grand sourire net, plus haut d'un côté
    const sh = new THREE.Shape();
    sh.moveTo(-0.105, 0.012); sh.quadraticCurveTo(0, -0.012, 0.115, 0.03);
    sh.bezierCurveTo(0.1, -0.1, -0.075, -0.115, -0.105, 0.012);
    const at = onBody(mx, my);
    part(g, new THREE.ExtrudeGeometry(sh, { depth: 0.01, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.006, bevelSegments: 4, curveSegments: 24 }), JET(), at.x, at.y, at.z - 0.01, [-0.02, 0, 0]);
  } else if (mood === 'sleep') {
    line([-0.035, 0, 0.035].map((d) => onBody(mx + d, my + 0.01, 0.002)), 0.016);
  } else {
    line([[-0.085, -0.012], [-0.04, -0.03], [0.02, -0.028], [0.07, 0.0], [0.1, 0.035]].map(([x, y]) => onBody(mx + x, my + y, 0.002)), 0.018);
  }

  const belly = new THREE.Mesh(decal(0.44, -0.2), new THREE.MeshPhysicalMaterial({ map: logoTex, transparent: true, roughness: 0.3, clearcoat: 0.6, depthWrite: false }));
  belly.receiveShadow = true;
  g.add(belly);
  return g;
}

let stage;
function add(name, pos, scale, rot = [0, 0, 0]) {
  const g = new THREE.Group();
  OBJECTS[name](g);
  g.position.set(...pos); g.scale.setScalar(scale); g.rotation.set(...rot);
  stage.add(g);
  return g;
}

const HALF = { size: [560, 440], cam: [[0, 0.2, 7.6], [0, 0.17, 0], 19.5] };
const SCENES = {
  // Il reçoit plein de vidéos et de sons
  download: { ...HALF, setup() {
    ghost(stage, { pos: [0, -0.16, 0], rot: [0, 0, -0.05], left: 145, right: 145, mood: 'open' });
    add('mp4', [-1.22, 0.78, 0], 0.5, [0.1, 0.35, 0.14]);
    add('mp3', [1.22, 0.76, 0], 0.5, [0.1, -0.35, -0.14]);
    add('gif', [-1.28, -0.42, 0.2], 0.36, [0, 0.35, -0.1]);
    add('jpg', [1.28, -0.4, 0.2], 0.36, [0, -0.35, 0.12]);
  } },
  // Un clap d'un côté, une bulle de l'autre : changer de format
  convert: { ...HALF, setup() {
    ghost(stage, { pos: [0, -0.16, 0], rot: [0, 0.1, 0.05], left: 105, right: 105, mood: 'happy', look: [0.02, 0] });
    add('mov', [-1.12, 0.12, 0.25], 0.5, [0.05, 0.32, 0.08]);
    add('gif', [1.14, 0.16, 0.25], 0.52, [0.05, -0.32, -0.06]);
  } },
  // Il dort sur un nuage : rien à faire
  sleep: { size: [440, 300], cam: [[0, 0.5, 7.6], [0, 0.12, 0], 20], setup() {
    ghost(stage, { pos: [0, 0.2, 0], rot: [0.12, 0.1, 0.2], left: 22, right: 22, mood: 'sleep' });
    const cloud = '#dfe9ff';
    for (const [x, y, z, r] of [[-1.15, -0.72, 0.1, 0.36], [-0.65, -0.68, 0.3, 0.46], [0, -0.78, 0.42, 0.52], [0.65, -0.68, 0.3, 0.46], [1.15, -0.72, 0.1, 0.36], [0, -0.7, -0.4, 0.5]]) part(stage, sphere(r), glossy(cloud, { roughness: 0.7, clearcoat: 0 }), x, y, z);
    for (const [x, y, s] of [[1.0, 0.75, 0.16], [1.32, 1.06, 0.22]]) {
      const z = new THREE.Group();
      z.position.set(x, y, 0); z.scale.setScalar(s); z.rotation.z = -0.15;
      stage.add(z);
      part(z, box(1, 0.26, 0.26, 0.1), '#ffffff', 0, 0.42, 0);
      part(z, box(1, 0.26, 0.26, 0.1), '#ffffff', 0, -0.42, 0);
      part(z, box(1.1, 0.26, 0.26, 0.1), '#ffffff', 0, 0, 0, [0, 0, 0.75]);
    }
  } },
  // Il protège tes données
  backup: { ...HALF, setup() {
    ghost(stage, { pos: [-0.28, -0.16, 0], rot: [0, 0.15, 0.06], left: 35, right: 95, mood: 'happy', look: [0.04, -0.02] });
    add('disk', [0.98, -0.16, 0.35], 0.72, [0.1, -0.35, -0.04]);
  } },
  // Bibliothèque vide : il montre un cadre
  library: { ...HALF, setup() {
    ghost(stage, { pos: [0, -0.16, 0], rot: [0, -0.05, -0.05], left: 105, right: 150, mood: 'open' });
    add('png', [-1.1, 0.16, 0.2], 0.52, [0.05, 0.32, 0.06]);
    add('flac', [1.14, -0.3, 0.1], 0.44, [0.05, -0.32, -0.08]);
  } },
  // Il sort du bas de l'écran pour donner une astuce : seul le haut du corps se voit
  peek: { size: [220, 180], cam: [[0, 0.62, 6.4], [0, 0.48, 0], 19], setup() {
    ghost(stage, { pos: [0, -0.02, 0], rot: [0.06, -0.18, -0.04], left: 40, right: 150, mood: 'open', look: [-0.03, 0.01] });
  } },
  // Il vole d'un endroit à l'autre pour le tutoriel : le corps entier, un bras qui montre
  fly: { size: [220, 240], cam: [[0, 0.25, 7.4], [0, 0.02, 0], 21], setup() {
    ghost(stage, { pos: [0, 0, 0], rot: [0.08, -0.22, -0.1], left: 50, right: 135, mood: 'open', look: [-0.02, 0.01] });
  } },
  // Bannière du profil : il flotte au milieu de ses fichiers
  cover: { size: [1640, 440], bg: '#2b2170', cam: [[0, 0.2, 9], [0, 0.2, 0], 15], setup() {
    ghost(stage, { pos: [0.55, -0.06, 0.2], rot: [0, -0.08, -0.06], left: 125, right: 140, mood: 'open' });
    [['jpg', -3.9, 0.62, 0.5, 0.1], ['mp4', -2.35, 0.5, 0.62, -0.1], ['wav', -1.35, -0.42, 0.5, 0.15], ['m4a', -0.75, 0.75, 0.42, 0.1], ['mp3', 1.85, 0.6, 0.55, -0.12], ['gif', 2.35, -0.55, 0.5, 0.08], ['ogg', 3.2, 0.35, 0.55, 0.12], ['webm', 4.2, -0.35, 0.55, 0]]
      .forEach(([n, x, y, s, r]) => add(n, [x, y, 0], s, [0.1, -x * 0.1, r]));
  } },
};

export const ART = [...Object.keys(OBJECTS).map((n) => `f-${n}`), ...Object.keys(SCENES)];

export async function draw(name) {
  if (stage) scene.remove(stage);
  stage = new THREE.Group();
  scene.add(stage);
  const obj = name.startsWith('f-') ? name.slice(2) : null;
  const def = obj ? { size: [320, 320], cam: [[0, 0, 5], [0, 0, 0], 22] } : SCENES[name];
  scene.background = def.bg ? new THREE.Color(def.bg) : null;
  if (obj) add(obj, [0, 0, 0], 1, [0.22, -0.42, 0.04]);
  else def.setup();
  const [w, h] = def.size;
  renderer.setSize(w * 2, h * 2, false);
  renderer.setClearColor(0x000000, 0);
  camera.aspect = w / h;
  camera.fov = def.cam[2];
  camera.position.set(...def.cam[0]);
  camera.lookAt(...def.cam[1]);
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  return { url: canvas.toDataURL('image/png'), w, h };
}
