// Illustrations de l'app, dans le même univers que la vidéo : un objet par format
// et quelques scènes avec le personnage. Rendu par build/make-art.js.
import { kit, renderIntro, READY } from './intro3d.js';

const { THREE, scene, camera, renderer, toon, mesh, box, capsule, sphere, cyl, sctx, screenTex, SCREEN_W, SCREEN_H, rr } = kit;
const O = { outline: 0.035 };
const flat = (color) => new THREE.MeshBasicMaterial({ color });
const INK = '#443f59', CREAM = '#f6eede', ORANGE = '#ff8a5c', BLUE = '#5b9dff', PINK = '#ff6b9a', YELLOW = '#ffcb52', GREEN = '#4cc98f', VIOLET = '#7b5cf0', WOOD = '#c98450';

// Contour régulier : l'épaisseur ne dépend pas des proportions de la pièce
function part(g, geo, color, x = 0, y = 0, z = 0, rot = [0, 0, 0], line = 0.022) {
  const m = mesh(geo, typeof color === 'string' ? toon(color) : color, x, y, z, g);
  m.rotation.set(...rot);
  if (line) {
    geo.computeBoundingBox();
    const s = geo.boundingBox.getSize(new THREE.Vector3());
    const c = geo.boundingBox.getCenter(new THREE.Vector3());
    const o = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#15111f', side: THREE.BackSide }));
    const k = ['x', 'y', 'z'].map((a) => 1 + (2 * line) / Math.max(s[a], 0.02));
    o.scale.set(...k);
    o.position.set(c.x * (1 - k[0]), c.y * (1 - k[1]), c.z * (1 - k[2]));
    m.add(o);
  }
  return m;
}
const tri = (g, r, color, x, y, z) => {
  const s = new THREE.Shape();
  s.moveTo(-r * 0.7, -r); s.lineTo(r, 0); s.lineTo(-r * 0.7, r); s.closePath();
  return part(g, new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false }), color, x, y, z, [0, 0, 0], 0);
};
const disc = (r, d) => new THREE.CylinderGeometry(r, r, d, 48);
const FACE = [Math.PI / 2, 0, 0]; // couche un cylindre face à la caméra
const torus = (r, t, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 12, 40, arc);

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
    part(g, cyl(0.05, 0.05, 0.16), INK, 0, -0.52, 0);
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
    part(g, box(1.2, 0.5, 0.24, 0.2), YELLOW, 0, 0.0, 0.01, [0, 0, 0], 0);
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

/* ---------- Personnage ---------- */
function pose({ arms: [l, r], spine = 0, nod = 0, turn = 0, tilt = 0, mood = 'happy', look = 0 }) {
  [l, r].forEach((p, i) => {
    const a = kit.arms[i];
    a.shoulder.rotation.x = p.sh;
    a.shoulder.rotation.z = a.sx * p.out;
    a.elbow.rotation.x = p.el;
    a.elbow.rotation.z = a.sx * (p.in || 0);
  });
  kit.spine.rotation.x = spine;
  kit.spine.scale.y = 1;
  kit.neck.rotation.set(nod, turn, tilt);
  kit.guy.position.y = 0;
  const asleep = mood === 'sleep';
  kit.eyes.forEach((e) => { e.g.scale.set(1, asleep ? 0.09 : mood === 'wow' ? 1.3 : 1, 1); e.pupil.position.x = look; });
  kit.brows.forEach((b) => { b.rotation.z = b.userData.sx * 0.1; b.position.y = asleep ? 0.09 : 0.118; });
  kit.smile.visible = mood !== 'wow';
  kit.smile.scale.setScalar(asleep ? 0.7 : 1.35);
  kit.openMouth.visible = mood === 'wow';
  kit.frown.visible = kit.grit.visible = false;
  kit.cheeks.forEach((c) => (c.material.opacity = 0.6));
}

function screenArt() { // l'écran du bureau : une vidéo qui se télécharge
  const g = sctx;
  g.fillStyle = '#141415'; g.fillRect(0, 0, SCREEN_W, SCREEN_H);
  g.fillStyle = '#ff7a4d'; rr(g, 60, 60, SCREEN_W - 120, 330, 28); g.fill();
  g.fillStyle = '#141415'; g.beginPath(); g.moveTo(465, 145); g.lineTo(595, 225); g.lineTo(465, 305); g.closePath(); g.fill();
  g.fillStyle = '#34343a'; rr(g, 60, 450, SCREEN_W - 120, 34, 17); g.fill();
  g.fillStyle = '#4cc98f'; rr(g, 60, 450, 640, 34, 17); g.fill();
  screenTex.needsUpdate = true;
}

const temp = [];
function add(name, parent, pos, scale, rot = [0, 0, 0]) {
  const g = new THREE.Group();
  OBJECTS[name](g);
  g.position.set(...pos);
  g.scale.setScalar(scale);
  g.rotation.set(...rot);
  parent.add(g);
  temp.push(g);
  return g;
}

const up = (out, el = -0.35) => ({ sh: -2.7, out, el });
const SCENES = {
  // Il reçoit plein de vidéos et de sons
  download: { size: [560, 440], show: [], cam: [[0, 1.2, -2.6], [0, 1.2, 0], 30], setup() {
    pose({ arms: [up(-0.75, -0.2), up(-0.75, -0.2)], spine: -0.06, nod: -0.12, tilt: 0.08 });
    add('mp4', scene, [0.6, 1.56, -0.05], 0.28, [0.05, Math.PI + 0.35, 0.16]);
    add('mp3', scene, [-0.64, 1.56, -0.05], 0.28, [0.05, Math.PI - 0.35, -0.2]);
    add('gif', scene, [0.68, 1.08, 0.1], 0.2, [0, Math.PI + 0.3, -0.12]);
    add('jpg', scene, [-0.68, 1.06, 0.1], 0.2, [0, Math.PI - 0.3, 0.14]);
  } },
  // Un clap dans une main, une bulle dans l'autre : changer de format
  convert: { size: [560, 440], show: [], cam: [[0, 1.16, -2.6], [0, 1.16, 0], 30], setup() {
    pose({ arms: [{ sh: -0.9, out: 0.75, el: -1.25 }, { sh: -0.9, out: 0.75, el: -1.25 }], nod: 0, turn: 0.22, tilt: -0.08, look: 0.006 });
    add('mov', scene, [0.47, 1.22, -0.4], 0.26, [0, Math.PI + 0.25, 0.12]);
    add('gif', scene, [-0.47, 1.26, -0.4], 0.26, [0, Math.PI - 0.25, -0.1]);
  } },
  // Il dort sur son bureau : rien à faire
  sleep: { size: [440, 300], show: ['desk', 'keys', 'mug', 'chair'], cam: [[0.72, 1.62, -1.75], [0.0, 0.98, -0.2], 30], setup() {
    pose({ arms: [{ sh: -1.85, out: 1.85, el: -1.75 }, { sh: -1.85, out: 1.85, el: -1.75 }], spine: 0.42, nod: 0.3, tilt: 0.3, mood: 'sleep' });
  } },
  // Il protège ses fichiers
  backup: { size: [560, 440], show: [], cam: [[0, 1.16, -2.6], [0, 1.16, 0], 30], setup() {
    pose({ arms: [{ sh: -1.05, out: -0.1, el: -0.9, in: 0.3 }, { sh: -1.05, out: -0.1, el: -0.9, in: 0.3 }], nod: 0.05, tilt: 0.1 });
    add('disk', scene, [0, 0.92, -0.44], 0.4, [0.05, Math.PI, 0.04]);
  } },
  // Bibliothèque vide : il montre un cadre
  library: { size: [560, 440], show: [], cam: [[0, 1.2, -2.6], [0, 1.2, 0], 30], setup() {
    pose({ arms: [{ sh: -0.9, out: 0.75, el: -1.25 }, up(-0.55, -0.3)], turn: 0.2, tilt: -0.06 });
    add('png', scene, [0.47, 1.22, -0.4], 0.3, [0, Math.PI + 0.22, 0.06]);
    add('flac', scene, [-0.6, 1.06, 0.05], 0.22, [0, Math.PI - 0.3, 0.1]);
  } },
  // Bannière du profil : sa chambre, la nuit
  cover: { size: [1640, 440], show: ['room', 'desk', 'monitor', 'keys', 'mug', 'plant', 'lamp', 'chair', 'guy'], opaque: true, cam: [[1.5, 1.5, 1.5], [0.28, 1.3, -0.7], 22], setup() {
    pose({ arms: [{ sh: -0.2, out: -0.6, el: -1.55 }, { sh: -0.2, out: -0.6, el: -1.55 }], spine: 0.1, nod: 0.05 });
  } },
};

const lights = [];
export const ART = [...Object.keys(OBJECTS).map((n) => `f-${n}`), ...Object.keys(SCENES)];

export async function draw(name) {
  await READY;
  renderIntro(0.5); // remet la scène à zéro
  temp.splice(0).forEach((g) => g.parent.remove(g));
  lights.splice(0).forEach((l) => scene.remove(l));
  const obj = name.startsWith('f-') ? name.slice(2) : null;
  const def = obj ? { size: [320, 320], show: [], cam: [[0, 0, 5], [0, 0, 0], 22] } : SCENES[name];
  const on = new Set(def.show);
  const [desk, monitor, keyboard, mouse, mug, plant, lamp, papers, pen] = kit.deskParts;
  kit.room.forEach((o) => (o.visible = on.has('room')));
  desk.visible = on.has('desk');
  monitor.visible = on.has('monitor');
  keyboard.visible = mouse.visible = papers.visible = pen.visible = on.has('keys');
  mug.visible = on.has('mug'); plant.visible = on.has('plant'); lamp.visible = on.has('lamp');
  kit.fx.forEach((o) => (o.visible = def.opaque && o === kit.fx[2]));
  kit.guy.visible = !obj;
  kit.chair.visible = on.has('chair');

  const bg = scene.background;
  const { near, far } = scene.fog;
  if (!def.opaque) { scene.background = null; scene.fog.near = 100; scene.fog.far = 200; }
  // Lumière plus claire que dans la vidéo, pour rester lisible en petit
  const front = new THREE.DirectionalLight('#ffffff', def.opaque ? 0.5 : obj ? 1.5 : 0.55);
  front.position.set(obj ? -2 : 2, 3, obj ? 4 : -4);
  const fill = new THREE.AmbientLight('#ffffff', def.opaque ? 0.35 : obj ? 0.9 : 0.5);
  scene.add(front, fill);
  lights.push(front, fill);
  const keyPos = kit.key.position.clone();
  if (!def.opaque && !obj) kit.key.position.set(1.5, 3, -2.5);

  if (obj) add(obj, scene, [0, 0, 0], 1, [0.22, -0.42, 0.04]);
  else { screenArt(); def.setup(); }

  const [w, h] = def.size;
  renderer.setSize(w * 2, h * 2, false);
  renderer.setClearColor(0x000000, 0);
  camera.aspect = w / h;
  camera.fov = def.cam[2];
  camera.position.set(...def.cam[0]);
  camera.lookAt(...def.cam[1]);
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  scene.background = bg; scene.fog.near = near; scene.fog.far = far;
  kit.key.position.copy(keyPos);
  return { url, w, h };
}
