// Konverto en 3D : le petit fantôme robot, animé (respire, cligne des yeux, sautille) et habillable.
import * as THREE from './vendor/three.module.min.js';

const TAU = Math.PI * 2;
const DARK = 0x16171c;

/* ---------- Couleurs ---------- */
export const BODY_COLORS = {
  white: 0xf4f5f7, cream: 0xf6ecd9, mint: 0xcff3e1, sky: 0xcfe6ff, lavender: 0xe2d8ff,
  pink: 0xffd9e6, peach: 0xffdcc4, night: 0x34384a, gold: 0xf2c75c,
};
export const ACCENT_COLORS = {
  orange: 0xff7a3d, blue: 0x3d8bff, green: 0x2fc26b, pink: 0xff5fa2, violet: 0x8f5cff, gold: 0xf5b80f,
};

/* ---------- Petits outils ---------- */
const mat = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.35, ...o });
const metal = (color, o = {}) => new THREE.MeshStandardMaterial({ color, metalness: 0.85, roughness: 0.25, ...o });
const mesh = (geo, m, pos, rot, scale) => {
  const x = new THREE.Mesh(geo, m);
  if (pos) x.position.set(...pos);
  if (rot) x.rotation.set(...rot);
  if (scale) typeof scale === 'number' ? x.scale.setScalar(scale) : x.scale.set(...scale);
  return x;
};
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const stripes = (a, b, n = 8, diag = false) => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = a;
  g.fillRect(0, 0, w, h);
  g.fillStyle = b;
  for (let i = 0; i < n; i++) {
    if (diag) {
      g.beginPath();
      const x = (i / n) * w * 2 - w;
      g.moveTo(x, 0); g.lineTo(x + w / n, 0); g.lineTo(x + w / n + w, h); g.lineTo(x + w, h); g.fill();
    } else g.fillRect(0, (i / n) * h, w, h / n / 2);
  }
});

/* ---------- Le corps : un fantôme tout rond avec un bas ondulé ---------- */
// Rayon du corps selon la hauteur, pour poser les yeux, les oreilles et les habits dessus
const PROFILE = [[0.0, 0.2], [0.55, 0.16], [0.8, 0.12], [0.83, 0.3], [0.83, 0.62], [0.81, 0.9], [0.77, 1.15], [0.69, 1.38], [0.57, 1.56], [0.41, 1.7], [0.22, 1.78], [0.001, 1.81]];
export function radiusAt(y) {
  for (let i = 1; i < PROFILE.length; i++) {
    const [r0, y0] = PROFILE[i - 1];
    const [r1, y1] = PROFILE[i];
    if (y >= Math.min(y0, y1) && y <= Math.max(y0, y1) && y1 !== y0) return r0 + ((y - y0) / (y1 - y0)) * (r1 - r0);
  }
  return 0.5;
}
// Point de la surface (angle 0 = de face)
const onBody = (y, ang = 0, out = 0) => {
  const r = radiusAt(y) + out;
  return new THREE.Vector3(Math.sin(ang) * r, y, Math.cos(ang) * r);
};
function bodyGeometry() {
  const curve = new THREE.CatmullRomCurve3(PROFILE.map(([r, y]) => new THREE.Vector3(r, y, 0)));
  const pts = curve.getPoints(70).map((p) => new THREE.Vector2(Math.max(0.0005, p.x), p.y));
  const g = new THREE.LatheGeometry(pts, 96);
  // Le bas du fantôme ondule
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < 0.34) {
      const a = Math.atan2(pos.getX(i), pos.getZ(i));
      const k = 1 - y / 0.34;
      pos.setY(i, y + Math.sin(a * 6) * 0.055 * k * k);
    }
  }
  g.computeVertexNormals();
  return g;
}
// Le logo de Konvert sur le ventre
function logoTexture() {
  return canvasTex(256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    g.save();
    g.translate(128, 128);
    g.scale(0.36, 0.36);
    g.translate(-256, -256);
    g.strokeStyle = '#1b1c22';
    g.fillStyle = '#1b1c22';
    g.lineWidth = 40;
    g.lineCap = 'round';
    g.stroke(new Path2D('M126.1 181 A150 150 0 0 1 385.9 181M385.9 331 A150 150 0 0 1 126.1 331'));
    g.fill(new Path2D('M411.9 226 417.1 163 354.7 199zM100.1 286 94.9 349 157.3 313zM226 192v128l104-64z'));
    g.restore();
  });
}

/* ---------- Les habits ----------
   Chaque habit va dans une case : tête, visage, cou, dos, oreilles ou effet. */
const HIDES_ANTENNA = ['cap', 'beret', 'party', 'wizard', 'santa', 'witch', 'nightcap', 'tophat', 'propeller'];
function bentCone(color, { r = 0.5, h = 1, bend = 0.5, tex = null } = {}) {
  // Un bonnet qui retombe : un cône lisse dont la pointe se courbe sur le côté
  const g = new THREE.Group();
  const geo = new THREE.CylinderGeometry(0.014, r, h, 48, 32, true);
  geo.translate(0, h / 2, 0);
  const pos = geo.attributes.position;
  const bendAt = (t) => [bend * h * 0.55 * t * t * t, -bend * h * 0.22 * t * t * t * t];
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / h;
    const [dx, dy] = bendAt(t);
    pos.setX(i, pos.getX(i) + dx);
    pos.setY(i, pos.getY(i) + dy);
  }
  geo.computeVertexNormals();
  g.add(new THREE.Mesh(geo, mat(color, { side: THREE.DoubleSide, ...(tex ? { map: tex } : {}) })));
  const [tx, ty] = bendAt(1);
  const tip = new THREE.Object3D();
  tip.position.set(tx, h + ty, 0);
  g.add(tip);
  g.userData.tip = tip;
  g.userData.tipY = 0;
  return g;
}
function wingShape() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.3, 0.35, 0.75, 0.55, 1.05, 0.5);
  s.bezierCurveTo(0.95, 0.35, 0.9, 0.28, 0.98, 0.2);
  s.bezierCurveTo(0.8, 0.15, 0.78, 0.05, 0.86, -0.04);
  s.bezierCurveTo(0.65, -0.06, 0.6, -0.16, 0.66, -0.26);
  s.bezierCurveTo(0.4, -0.22, 0.2, -0.15, 0, 0);
  return s;
}
function heartShape() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.1);
  s.bezierCurveTo(-0.02, -0.08, -0.13, -0.02, -0.13, 0.05);
  s.bezierCurveTo(-0.13, 0.11, -0.06, 0.13, 0, 0.07);
  s.bezierCurveTo(0.06, 0.13, 0.13, 0.11, 0.13, 0.05);
  s.bezierCurveTo(0.13, -0.02, 0.02, -0.08, 0, -0.1);
  return s;
}
const EYE_Y = 1.17;
const EYE_X = 0.23;
function faceAnchor(obj, y, x = 0, out = 0.02) {
  // Place un objet sur le visage en suivant la courbe du corps
  const ang = Math.asin(x / radiusAt(y));
  const p = onBody(y, ang, out);
  obj.position.copy(p);
  obj.rotation.y = ang;
  return obj;
}

const BUILDERS = {
  cap(acc) {
    const g = new THREE.Group();
    const red = mat(0xe5484d);
    g.add(mesh(new THREE.SphereGeometry(0.6, 48, 20, 0, TAU, 0, Math.PI / 2), red, [0, 0, 0], null, [1, 0.58, 1]));
    const brim = mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.035, 40, 1, false, -Math.PI / 2, Math.PI), red, [0, 0.01, 0.42], null, [1, 1, 0.95]);
    g.add(brim);
    g.add(mesh(new THREE.SphereGeometry(0.05, 16, 12), mat(0xc13a3f), [0, 0.35, 0]));
    g.add(mesh(new THREE.TorusGeometry(0.6, 0.025, 8, 64), mat(0xffffff), [0, 0.01, 0], [Math.PI / 2, 0, 0]));
    g.position.y = 1.5;
    g.rotation.x = -0.1;
    return g;
  },
  beret() {
    const g = new THREE.Group();
    g.add(mesh(new THREE.SphereGeometry(0.66, 40, 20), mat(0x7a1f3d, { roughness: 0.9, clearcoat: 0 }), [0, 0, 0], null, [1, 0.28, 1]));
    g.add(mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.12, 12), mat(0x5c1730), [0, 0.2, 0]));
    g.position.set(0.05, 1.66, -0.02);
    g.rotation.z = -0.28;
    return g;
  },
  party() {
    const g = new THREE.Group();
    const t = stripes('#ff5fa2', '#ffd23f', 10, true);
    g.add(mesh(new THREE.ConeGeometry(0.3, 0.72, 40, 1, true), mat(0xffffff, { map: t, side: THREE.DoubleSide }), [0, 0.36, 0]));
    g.add(mesh(new THREE.SphereGeometry(0.09, 20, 16), mat(0x3dd6ff), [0, 0.74, 0]));
    g.add(mesh(new THREE.TorusGeometry(0.3, 0.04, 10, 40), mat(0x3dd6ff), [0, 0.02, 0], [Math.PI / 2, 0, 0]));
    g.position.set(0.12, 1.68, 0);
    g.rotation.z = -0.22;
    return g;
  },
  wizard() {
    const g = new THREE.Group();
    const stars = canvasTex(512, 256, (c, w, h) => {
      c.fillStyle = '#2c2a6b';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#ffd86b';
      for (let i = 0; i < 26; i++) {
        const x = (i * 97) % w, y = (i * 53) % h, r = 6 + (i % 3) * 3;
        c.beginPath();
        for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU - Math.PI / 2, rr = k % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
        c.fill();
      }
    });
    g.add(mesh(new THREE.CylinderGeometry(0.88, 0.88, 0.035, 64), mat(0x2c2a6b), [0, 0, 0]));
    const cone = bentCone(0xffffff, { r: 0.5, h: 1.15, bend: 0.7, tex: stars });
    g.add(cone);
    g.add(mesh(new THREE.TorusGeometry(0.5, 0.05, 10, 48), mat(0xffd86b, { metalness: 0.5 }), [0, 0.04, 0], [Math.PI / 2, 0, 0]));
    g.position.y = 1.58;
    return g;
  },
  santa() {
    const g = new THREE.Group();
    const cone = bentCone(0xd8282f, { r: 0.52, h: 0.95, bend: 1.4 });
    g.add(cone);
    cone.userData.tip.add(mesh(new THREE.SphereGeometry(0.11, 20, 16), mat(0xffffff, { roughness: 1, clearcoat: 0 }), [0, cone.userData.tipY, 0]));
    g.add(mesh(new THREE.TorusGeometry(0.54, 0.1, 16, 48), mat(0xffffff, { roughness: 1, clearcoat: 0 }), [0, 0.02, 0], [Math.PI / 2, 0, 0]));
    g.position.y = 1.55;
    return g;
  },
  witch() {
    const g = new THREE.Group();
    const black = 0x2a2238;
    g.add(mesh(new THREE.CylinderGeometry(0.98, 0.98, 0.03, 64), mat(black), [0, 0, 0]));
    g.add(bentCone(black, { r: 0.5, h: 1.2, bend: 0.9 }));
    g.add(mesh(new THREE.CylinderGeometry(0.47, 0.5, 0.12, 48, 1, true), mat(0x8f5cff), [0, 0.07, 0]));
    g.position.y = 1.6;
    return g;
  },
  nightcap() {
    const g = new THREE.Group();
    const cone = bentCone(0xffffff, { r: 0.52, h: 1.0, bend: 1.6, tex: stripes('#3d6fd8', '#cfe0ff', 10) });
    g.add(cone);
    cone.userData.tip.add(mesh(new THREE.SphereGeometry(0.11, 20, 16), mat(0xffd23f, { roughness: 1, clearcoat: 0 }), [0, cone.userData.tipY, 0]));
    g.add(mesh(new THREE.TorusGeometry(0.54, 0.07, 14, 48), mat(0xcfe0ff, { roughness: 1, clearcoat: 0 }), [0, 0.02, 0], [Math.PI / 2, 0, 0]));
    g.position.y = 1.55;
    g.rotation.z = 0.1;
    return g;
  },
  crown() {
    const g = new THREE.Group();
    const gold = metal(0xf5c542);
    g.add(mesh(new THREE.CylinderGeometry(0.42, 0.38, 0.2, 48, 1, true), new THREE.MeshStandardMaterial({ color: 0xf5c542, metalness: 0.9, roughness: 0.22, side: THREE.DoubleSide }), [0, 0, 0]));
    const gems = [0xe5484d, 0x3d8bff, 0x2fc26b];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      g.add(mesh(new THREE.ConeGeometry(0.075, 0.2, 12), gold, [Math.sin(a) * 0.41, 0.19, Math.cos(a) * 0.41]));
      g.add(mesh(new THREE.SphereGeometry(0.03, 12, 10), gold, [Math.sin(a) * 0.41, 0.3, Math.cos(a) * 0.41]));
      if (i % 2 === 0) g.add(mesh(new THREE.SphereGeometry(0.045, 16, 12), new THREE.MeshPhysicalMaterial({ color: gems[i % 3], roughness: 0.05, transmission: 0.3, clearcoat: 1 }), [Math.sin(a) * 0.405, 0.0, Math.cos(a) * 0.405]));
    }
    g.position.y = 1.7;
    g.rotation.z = 0.08;
    return g;
  },
  headband() {
    const g = new THREE.Group();
    g.add(mesh(new THREE.TorusGeometry(0.66, 0.065, 16, 64), mat(0xffffff, { map: stripes('#e5484d', '#ffffff', 2), roughness: 0.8, clearcoat: 0 }), [0, 0, 0], [Math.PI / 2, 0, 0]));
    g.position.y = 1.4;
    g.rotation.x = 0.12;
    return g;
  },
  flowers() {
    const g = new THREE.Group();
    const cols = [0xff6b9a, 0xffd23f, 0xffffff, 0xb08cff, 0xff8c42];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const f = new THREE.Group();
      for (let k = 0; k < 5; k++) {
        const b = (k / 5) * TAU;
        f.add(mesh(new THREE.SphereGeometry(0.045, 10, 8), mat(cols[i % cols.length]), [Math.cos(b) * 0.05, Math.sin(b) * 0.05, 0], null, [1, 1, 0.5]));
      }
      f.add(mesh(new THREE.SphereGeometry(0.03, 10, 8), mat(0xffc21a), [0, 0, 0.02]));
      f.position.set(Math.sin(a) * 0.52, 0, Math.cos(a) * 0.52);
      f.lookAt(Math.sin(a) * 2, 0.6, Math.cos(a) * 2);
      g.add(f);
      g.add(mesh(new THREE.SphereGeometry(0.05, 8, 6), mat(0x3fae5a), [Math.sin(a + 0.26) * 0.53, -0.02, Math.cos(a + 0.26) * 0.53], null, [1, 0.4, 1.6]));
    }
    g.position.y = 1.58;
    return g;
  },
  headbow() {
    const g = new THREE.Group();
    const pink = mat(0xff5fa2);
    g.add(mesh(new THREE.ConeGeometry(0.14, 0.26, 24), pink, [-0.13, 0, 0], [0, 0, Math.PI / 2], [1, 1, 0.55]));
    g.add(mesh(new THREE.ConeGeometry(0.14, 0.26, 24), pink, [0.13, 0, 0], [0, 0, -Math.PI / 2], [1, 1, 0.55]));
    g.add(mesh(new THREE.SphereGeometry(0.07, 16, 12), mat(0xe0428a), [0, 0, 0]));
    faceAnchor(g, 1.52, 0.33, 0.04);
    g.rotation.z = -0.5;
    return g;
  },
  glasses() {
    const g = new THREE.Group();
    const frame = mat(0x1d1e24, { metalness: 0.4 });
    for (const s of [-1, 1]) {
      const lens = faceAnchor(new THREE.Group(), EYE_Y, s * EYE_X, 0.075);
      lens.add(mesh(new THREE.TorusGeometry(0.13, 0.019, 10, 40), frame));
      lens.add(mesh(new THREE.CircleGeometry(0.12, 32), new THREE.MeshPhysicalMaterial({ color: 0xbfe3ff, transparent: true, opacity: 0.18, roughness: 0, clearcoat: 1 })));
      g.add(lens);
    }
    g.add(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.2, 8), frame, [0, EYE_Y + 0.03, radiusAt(EYE_Y) + 0.07], [0, 0, Math.PI / 2]));
    return g;
  },
  sunglasses() {
    const g = new THREE.Group();
    const frame = mat(0x101114, { metalness: 0.6 });
    const lensMat = new THREE.MeshPhysicalMaterial({ color: 0x111827, roughness: 0.05, metalness: 0.4, clearcoat: 1 });
    for (const s of [-1, 1]) {
      const lens = faceAnchor(new THREE.Group(), EYE_Y, s * EYE_X, 0.08);
      lens.add(mesh(new THREE.CircleGeometry(0.14, 6), lensMat, [0, 0, 0], [0, 0, Math.PI / 6], [1.15, 0.85, 1]));
      lens.add(mesh(new THREE.TorusGeometry(0.14, 0.018, 8, 6), frame, [0, 0, 0], [0, 0, Math.PI / 6], [1.15, 0.85, 1]));
      g.add(lens);
    }
    g.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.16, 8), frame, [0, EYE_Y + 0.06, radiusAt(EYE_Y) + 0.08], [0, 0, Math.PI / 2]));
    return g;
  },
  hearts() {
    const g = new THREE.Group();
    const m = new THREE.MeshPhysicalMaterial({ color: 0xff3d7f, roughness: 0.15, clearcoat: 1, transparent: true, opacity: 0.92 });
    const geo = new THREE.ExtrudeGeometry(heartShape(), { depth: 0.02, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3 });
    for (const s of [-1, 1]) {
      const h = faceAnchor(new THREE.Group(), EYE_Y, s * EYE_X, 0.07);
      h.add(mesh(geo, m, [0, 0, 0], null, 1.45));
      g.add(h);
    }
    g.add(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 8), m, [0, EYE_Y + 0.07, radiusAt(EYE_Y) + 0.07], [0, 0, Math.PI / 2]));
    return g;
  },
  bowtie(acc) {
    const g = new THREE.Group();
    const m = mat(acc);
    g.add(mesh(new THREE.ConeGeometry(0.1, 0.17, 20), m, [-0.09, 0, 0], [0, 0, -Math.PI / 2], [1, 1, 0.5]));
    g.add(mesh(new THREE.ConeGeometry(0.1, 0.17, 20), m, [0.09, 0, 0], [0, 0, Math.PI / 2], [1, 1, 0.5]));
    g.add(mesh(new THREE.SphereGeometry(0.05, 16, 12), m, [0, 0, 0.01], null, [1, 1, 0.7]));
    faceAnchor(g, 0.8, 0, 0.04);
    return g;
  },
  scarf() {
    const g = new THREE.Group();
    const t = stripes('#2fc26b', '#f4f5f7', 6);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(6, 1);
    const m = mat(0xffffff, { map: t, roughness: 0.9, clearcoat: 0 });
    g.add(mesh(new THREE.TorusGeometry(radiusAt(0.84) + 0.02, 0.1, 18, 64), m, [0, 0.84, 0], [Math.PI / 2, 0, 0]));
    const tail = mesh(new THREE.BoxGeometry(0.2, 0.5, 0.06, 2, 6, 1), m);
    tail.position.copy(onBody(0.62, 0.45, 0.09));
    tail.rotation.set(0.12, 0.45, 0.12);
    g.add(tail);
    return g;
  },
  cape() {
    const g = new THREE.Group();
    const geo = new THREE.CylinderGeometry(0.9, 1.12, 1.3, 40, 10, true, Math.PI / 2 + 0.25, Math.PI - 0.5);
    geo.userData.base = geo.attributes.position.array.slice();
    const m = new THREE.MeshPhysicalMaterial({ color: 0xd6303a, roughness: 0.6, sheen: 1, sheenColor: 0xff8080, side: THREE.DoubleSide });
    const c = mesh(geo, m, [0, 0.7, 0]);
    c.userData.wave = true;
    g.add(c);
    g.add(mesh(new THREE.TorusGeometry(radiusAt(1.32) + 0.03, 0.035, 10, 64), metal(0xf5c542), [0, 1.32, 0], [Math.PI / 2, 0, 0]));
    return g;
  },
  wings(acc, gold = false) {
    const g = new THREE.Group();
    const geo = new THREE.ExtrudeGeometry(wingShape(), { depth: 0.04, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 3, curveSegments: 24 });
    const m = gold ? metal(0xf5c542, { roughness: 0.3 }) : new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.5, iridescence: 0.6, sheen: 0.5 });
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(s * 0.25, 1.0, -0.62);
      const w = mesh(geo, m, [0, 0, 0], [0, 0, 0], [s * 1.2, 1.2, 1.2]);
      pivot.add(w);
      pivot.userData.flap = s;
      g.add(pivot);
    }
    return g;
  },
  goldwings(acc) { return BUILDERS.wings(acc, true); },
  dj(acc) {
    const g = new THREE.Group();
    const band = mat(0x1d1e24);
    g.add(mesh(new THREE.TorusGeometry(0.86, 0.05, 12, 64, Math.PI), band, [0, 1.2, 0], null, [1, 0.82, 1]));
    for (const s of [-1, 1]) {
      const cup = new THREE.Group();
      cup.add(mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.16, 36), band, [0, 0, 0], [0, 0, Math.PI / 2]));
      cup.add(mesh(new THREE.TorusGeometry(0.2, 0.03, 10, 40), new THREE.MeshStandardMaterial({ color: acc, emissive: acc, emissiveIntensity: 0.9 }), [s * 0.085, 0, 0], [0, Math.PI / 2, 0]));
      cup.position.set(s * (radiusAt(1.2) + 0.06), 1.2, 0);
      g.add(cup);
    }
    g.userData.hideEars = true;
    return g;
  },
  halo() {
    const g = new THREE.Group();
    g.add(mesh(new THREE.TorusGeometry(0.34, 0.04, 16, 64), new THREE.MeshStandardMaterial({ color: 0xffe08a, emissive: 0xffc93d, emissiveIntensity: 1.2, metalness: 0.4, roughness: 0.3 }), [0, 0, 0], [Math.PI / 2, 0, 0]));
    g.position.y = 2.28;
    g.userData.spin = 0.6;
    return g;
  },
  // Habits des défis de la semaine
  tophat(acc) {
    const g = new THREE.Group();
    const black = mat(0x15161b, { roughness: 0.35, clearcoat: 0.8 });
    g.add(mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.035, 64), black, [0, 0, 0]));
    g.add(mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.62, 48), black, [0, 0.32, 0]));
    g.add(mesh(new THREE.CylinderGeometry(0.445, 0.445, 0.11, 48, 1, true), mat(acc, { side: THREE.DoubleSide }), [0, 0.1, 0]));
    g.position.set(0, 1.62, 0);
    g.rotation.z = -0.1;
    return g;
  },
  propeller() {
    const g = new THREE.Group();
    const t = stripes('#ff5f6d', '#3dd6ff', 6);
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.set(2, 1);
    g.add(mesh(new THREE.SphereGeometry(0.6, 48, 20, 0, TAU, 0, Math.PI / 2), mat(0xffffff, { map: t }), [0, 0, 0], null, [1, 0.55, 1]));
    g.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.2, 10), metal(0xc9ccd6), [0, 0.42, 0]));
    const rotor = new THREE.Group();
    rotor.position.y = 0.53;
    rotor.add(mesh(new THREE.SphereGeometry(0.05, 16, 12), mat(0xffd23f)));
    for (const s of [-1, 1]) rotor.add(mesh(new THREE.BoxGeometry(0.42, 0.015, 0.09), mat(s > 0 ? 0xffd23f : 0x2fc26b), [s * 0.22, 0, 0], [s * 0.35, 0, 0]));
    rotor.userData.spin = 9;
    g.add(rotor);
    g.position.y = 1.5;
    return g;
  },
  monocle() {
    const g = new THREE.Group();
    const gold = metal(0xf5c542);
    const lens = faceAnchor(new THREE.Group(), EYE_Y, EYE_X, 0.075);
    lens.add(mesh(new THREE.TorusGeometry(0.135, 0.02, 12, 48), gold));
    lens.add(mesh(new THREE.CircleGeometry(0.125, 32), new THREE.MeshPhysicalMaterial({ color: 0xdff1ff, transparent: true, opacity: 0.2, roughness: 0, clearcoat: 1 })));
    g.add(lens);
    // La chaîne qui pend
    const pts = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      pts.push(new THREE.Vector3(0.1 + t * 0.12, -0.13 - t * 0.42 + Math.sin(t * Math.PI) * -0.05, -0.02 * t));
    }
    lens.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.008, 6), gold));
    return g;
  },
  medal(acc) {
    const g = new THREE.Group();
    const ribbon = mat(acc, { roughness: 0.8, clearcoat: 0 });
    g.add(mesh(new THREE.TorusGeometry(radiusAt(0.86) + 0.015, 0.03, 8, 64), ribbon, [0, 0.86, 0], [Math.PI / 2, 0, 0], [1, 1, 0.6]));
    const front = faceAnchor(new THREE.Group(), 0.62, 0, 0.05);
    front.add(mesh(new THREE.BoxGeometry(0.1, 0.2, 0.02), ribbon, [0, 0.12, 0]));
    front.add(mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.035, 40), mat(0xf5c542, { metalness: 0.35, roughness: 0.3 }), [0, -0.04, 0], [Math.PI / 2, 0, 0]));
    const star = new THREE.Shape();
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * TAU + Math.PI / 2, r = k % 2 ? 0.035 : 0.085;
      star[k ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    front.add(mesh(new THREE.ExtrudeGeometry(star, { depth: 0.012, bevelEnabled: false }), mat(0xfff4c4, { metalness: 0.2 }), [0, -0.04, 0.018]));
    g.add(front);
    return g;
  },
  bandana(acc) {
    const g = new THREE.Group();
    const dots = canvasTex(256, 256, (c, w, h) => {
      c.fillStyle = '#' + new THREE.Color(acc).getHexString();
      c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(255,255,255,0.9)';
      for (let y = 12; y < h; y += 32) for (let x = (y / 32) % 2 ? 28 : 12; x < w; x += 32) { c.beginPath(); c.arc(x, y, 5, 0, TAU); c.fill(); }
    });
    dots.wrapS = dots.wrapT = THREE.RepeatWrapping;
    const ringTex = dots.clone();
    ringTex.repeat.set(10, 1);
    ringTex.needsUpdate = true;
    dots.repeat.set(3, 3);
    const m = mat(0xffffff, { map: dots, roughness: 0.85, clearcoat: 0, side: THREE.DoubleSide });
    g.add(mesh(new THREE.TorusGeometry(radiusAt(0.74) + 0.02, 0.05, 12, 64), mat(0xffffff, { map: ringTex, roughness: 0.85, clearcoat: 0 }), [0, 0.74, 0], [Math.PI / 2, 0, 0]));
    const tri = new THREE.Shape();
    tri.moveTo(-0.3, 0);
    tri.lineTo(0.3, 0);
    tri.lineTo(0, -0.34);
    tri.closePath();
    const front = faceAnchor(new THREE.Group(), 0.74, 0, 0.06);
    front.add(mesh(new THREE.ShapeGeometry(tri), m, [0, 0, 0], [-0.12, 0, 0], [0.85, 0.85, 1]));
    g.add(front);
    return g;
  },
  snow() { return particles(['#ffffff', '#dff3ff', '#bfe3ff'], 40, 1.0, 0.07); },
  sparkles() { return particles(['#ffffff', '#fff3b0', '#ffd6f0'], 26, 0.9, 0.06); },
  aura() { return particles(['#ff5f6d', '#ffc371', '#fff07a', '#5ce1a6', '#5cc8ff', '#a17cff'], 60, 1.05, 0.08); },
};
function particles(colors, n, radius, size) {
  const g = new THREE.Group();
  const tex = canvasTex(64, 64, (c) => {
    const r = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.35, 'rgba(255,255,255,0.7)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = r;
    c.fillRect(0, 0, 64, 64);
  });
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: colors[i % colors.length], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.scale.setScalar(size * (0.7 + Math.random() * 0.8));
    s.userData.orbit = { a: Math.random() * TAU, y: 0.15 + Math.random() * 1.9, r: radius + Math.random() * 0.25, v: 0.35 + Math.random() * 0.5, p: Math.random() * TAU };
    g.add(s);
  }
  g.userData.particles = true;
  return g;
}

/* ---------- Le personnage ---------- */
function buildKonverto(look) {
  const root = new THREE.Group(); // tourne et sautille
  const body = new THREE.Group(); // s'écrase et s'étire
  root.add(body);
  const bodyColor = BODY_COLORS[look.body] ?? BODY_COLORS.white;
  const acc = ACCENT_COLORS[look.accent] ?? ACCENT_COLORS.orange;
  const isGold = look.body === 'gold';
  const skin = isGold ? metal(bodyColor, { roughness: 0.28 }) : mat(bodyColor, { roughness: 0.38, clearcoat: 0.7, sheen: 0.3, sheenColor: 0xffffff });
  body.add(mesh(bodyGeometry(), skin));

  // Ventre : logo
  const logo = mesh(new THREE.CylinderGeometry(radiusAt(0.6) + 0.004, radiusAt(0.6) + 0.004, 0.42, 24, 1, true, -0.27, 0.54), new THREE.MeshStandardMaterial({ map: logoTexture(), transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }), [0, 0.6, 0]);
  body.add(logo);

  // Yeux (ovales noirs brillants) et yeux heureux (^ ^)
  const dark = look.body === 'night' ? 0xf4f5f7 : DARK;
  const eyeMat = new THREE.MeshPhysicalMaterial({ color: dark, roughness: 0.15, clearcoat: 1 });
  const eyes = [];
  const happyEyes = [];
  for (const s of [-1, 1]) {
    const holder = faceAnchor(new THREE.Group(), EYE_Y, s * EYE_X, -0.012);
    const gaze = new THREE.Group(); // bouge pour regarder autour
    const eye = mesh(new THREE.SphereGeometry(0.1, 32, 24), eyeMat, [0, 0, 0], null, [0.78, 1.22, 0.42]);
    eye.add(mesh(new THREE.SphereGeometry(0.028, 12, 10), new THREE.MeshBasicMaterial({ color: look.body === 'night' ? DARK : 0xffffff }), [0.03, 0.045, 0.085]));
    gaze.add(eye);
    holder.add(gaze);
    const happy = mesh(new THREE.TorusGeometry(0.075, 0.022, 10, 24, Math.PI), eyeMat, [0, -0.02, 0.03]);
    happy.visible = false;
    holder.add(happy);
    body.add(holder);
    eyes.push({ eye, look: gaze });
    happyEyes.push(happy);
  }
  // Bouche : sourire, ou bouche ouverte quand il parle ou rit
  const mouthHolder = faceAnchor(new THREE.Group(), 0.97, 0, -0.005);
  const smile = mesh(new THREE.TorusGeometry(0.1, 0.022, 10, 28, Math.PI), eyeMat, [0, 0.03, 0.01], [0, 0, Math.PI]);
  const open = new THREE.Group();
  open.add(mesh(new THREE.SphereGeometry(0.1, 28, 18, 0, TAU, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2a0f14, roughness: 0.6 }), [0, 0.02, 0], [-Math.PI / 2, 0, 0], [1, 1, 0.4]));
  open.add(mesh(new THREE.SphereGeometry(0.05, 16, 12), mat(0xff7a8a), [0, -0.03, 0.02], null, [1.2, 0.6, 0.5]));
  open.scale.set(1, 0.001, 1);
  mouthHolder.add(smile, open);
  body.add(mouthHolder);
  // Joues roses
  const blush = new THREE.MeshBasicMaterial({ color: 0xff8fb1, transparent: true, opacity: 0.35, depthWrite: false });
  const cheeks = [];
  for (const s of [-1, 1]) {
    const c = faceAnchor(new THREE.Group(), 1.03, s * 0.4, 0.004);
    c.rotation.x = -0.08;
    c.add(mesh(new THREE.SphereGeometry(0.07, 24, 12), blush, [0, 0, -0.05], null, [1.3, 0.75, 0.8]));
    body.add(c);
    cheeks.push(c);
  }

  // Oreilles (écouteurs de robot)
  const ears = new THREE.Group();
  const grey = mat(0x3a3d46, { metalness: 0.35, roughness: 0.35 });
  const accMat = mat(acc, { roughness: 0.3 });
  for (const s of [-1, 1]) {
    const e = new THREE.Group();
    e.add(mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.14, 36), grey, [0, 0, 0], [0, 0, Math.PI / 2]));
    e.add(mesh(new THREE.TorusGeometry(0.15, 0.032, 12, 40), accMat, [s * 0.075, 0, 0], [0, Math.PI / 2, 0]));
    e.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 28), mat(0x555a66), [s * 0.08, 0, 0], [0, 0, Math.PI / 2]));
    e.position.set(s * (radiusAt(1.2) + 0.02), 1.2, -0.02);
    ears.add(e);
  }
  body.add(ears);

  // Antenne qui ressort sur le dessus
  const antenna = new THREE.Group();
  antenna.position.y = 1.79;
  antenna.add(mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.06, 20), grey, [0, 0.02, 0]));
  const stem = new THREE.Group();
  stem.add(mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.26, 10), grey, [0, 0.15, 0]));
  stem.add(mesh(new THREE.SphereGeometry(0.075, 24, 18), accMat, [0, 0.3, 0]));
  antenna.add(stem);
  body.add(antenna);

  // Petits bras
  const arms = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * (radiusAt(0.78) - 0.06), 0.78, 0.05);
    pivot.add(mesh(new THREE.CapsuleGeometry(0.1, 0.16, 8, 16), skin, [s * 0.12, -0.08, 0], [0, 0, s * 0.9]));
    body.add(pivot);
    arms.push({ pivot, s });
  }

  // Habits
  const worn = new THREE.Group();
  body.add(worn);
  const slots = ['head', 'face', 'neck', 'back', 'ears', 'fx'];
  for (const slot of slots) {
    const id = look[slot];
    if (!id || !BUILDERS[id]) continue;
    const o = BUILDERS[id](acc);
    o.userData.slot = slot;
    worn.add(o);
    if (o.userData.hideEars) ears.visible = false;
    if (slot === 'head' && HIDES_ANTENNA.includes(id)) antenna.visible = false;
  }
  return { root, body, eyes, happyEyes, smile, open, cheeks, stem, arms, worn };
}

/* ---------- La scène ---------- */
function makeRenderer(canvas, alpha = true) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha, preserveDrawingBuffer: true });
  r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.05;
  return r;
}
function lights(scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3f55, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(2.5, 4, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fc4ff, 1.6);
  rim.position.set(-3, 2.5, -3);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffe3d0, 0.6);
  fill.position.set(-3, 1, 3);
  scene.add(fill);
}
function shadowDisc() {
  const tex = canvasTex(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(0,0,0,0.55)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  return mesh(new THREE.PlaneGeometry(2.2, 2.2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }), [0, 0.001, 0], [-Math.PI / 2, 0, 0]);
}
function disposeTree(o) {
  o.traverse((x) => {
    x.geometry?.dispose();
    const ms = Array.isArray(x.material) ? x.material : x.material ? [x.material] : [];
    ms.forEach((m) => { m.map?.dispose(); m.dispose(); });
  });
}

/* ---------- Konverto vivant, sur une page ---------- */
export function createKonverto(canvas, { look = {}, interactive = true, zoom = 1 } = {}) {
  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  lights(scene);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  const shadow = shadowDisc();
  scene.add(shadow);
  let k = buildKonverto(look);
  scene.add(k.root);

  const st = {
    rotY: 0.35, velY: 0, dragging: false, lastX: 0, idleAt: performance.now(),
    hop: 0, hopV: 0, squash: 1, squashV: 0, happyUntil: 0, talkUntil: 0, sadUntil: 0,
    blinkAt: performance.now() + 1500, blink: 0, lookAt: new THREE.Vector2(), lookTarget: new THREE.Vector2(), lookChange: 0,
    spin: 0, antennaV: 0, antennaA: 0, lastY: 0, pointer: null, wave: 0,
  };

  function resize() {
    const w = canvas.clientWidth || 300, h = canvas.clientHeight || 300;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Zone étroite : la caméra recule pour que Konverto et ses bras restent entiers
    const fitW = (2.9 / (2 * Math.tan((15 * Math.PI) / 180) * camera.aspect));
    camera.position.set(0, 1.3, Math.max(6.3, fitW) / zoom);
    camera.lookAt(0, 1.05, 0);
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  // Glisser pour le faire tourner, cliquer pour le chatouiller
  let downAt = 0, moved = 0;
  const onDown = (e) => {
    st.dragging = true; st.lastX = e.clientX; downAt = performance.now(); moved = 0;
    canvas.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    const r = canvas.getBoundingClientRect();
    st.pointer = { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -(((e.clientY - r.top) / r.height) * 2 - 1) };
    if (!st.dragging) return;
    const dx = e.clientX - st.lastX;
    moved += Math.abs(dx);
    st.lastX = e.clientX;
    st.rotY += dx * 0.012;
    st.velY = dx * 0.012;
    st.idleAt = performance.now();
  };
  const onUp = (e) => {
    st.dragging = false;
    if (moved < 6 && performance.now() - downAt < 400) api.react('tickle');
  };
  const onLeave = () => { st.pointer = null; };
  if (interactive) {
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointerleave', onLeave);
  }

  const clock = new THREE.Clock();
  let raf = 0, alive = true;
  function frame() {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, clock.getDelta());
    const t = clock.elapsedTime;
    const now = performance.now();
    const happy = now < st.happyUntil;

    // Rotation : inertie, puis il se remet doucement de face
    if (!st.dragging) {
      st.rotY += st.velY;
      st.velY *= 0.92;
      if (now - st.idleAt > 3500 && Math.abs(st.velY) < 0.002) {
        const target = Math.round(st.rotY / TAU) * TAU + 0.18 * Math.sin(t * 0.4);
        st.rotY += (target - st.rotY) * 0.03;
      }
    }
    if (st.spin > 0) { const s = Math.min(st.spin, dt * 9); st.rotY += s; st.spin -= s; }
    k.root.rotation.y = st.rotY;

    // Sautillement (ressort) et écrasement
    st.hopV -= 9.8 * dt * 1.4;
    st.hop += st.hopV * dt;
    if (st.hop <= 0) {
      if (st.hopV < -1.2) st.squashV += st.hopV * 0.7;
      st.hop = 0;
      st.hopV = 0;
    }
    st.squashV += ((1 - st.squash) * 180 - st.squashV * 10) * dt;
    st.squash += st.squashV * dt;
    const float = 0.06 * Math.sin(t * 1.7);
    const breath = 1 + 0.012 * Math.sin(t * 2.2);
    k.root.position.y = float + st.hop;
    const sq = Math.max(0.75, Math.min(1.25, st.squash)) * breath;
    k.body.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    k.root.rotation.z = 0.035 * Math.sin(t * 0.9) + (now < st.sadUntil ? 0.08 * Math.sin(t * 14) : 0);
    shadow.scale.setScalar(1 - Math.min(0.45, (st.hop + float + 0.06) * 0.6));
    shadow.material.opacity = 1 - Math.min(0.6, st.hop * 0.8);

    // Antenne qui suit les mouvements (ressort)
    const vy = (k.root.position.y - st.lastY) / Math.max(dt, 0.001);
    st.lastY = k.root.position.y;
    st.antennaV += (-st.antennaA * 60 - vy * 0.9 - st.velY * 20) * dt - st.antennaV * 5 * dt;
    st.antennaA += st.antennaV * dt;
    k.stem.rotation.z = st.antennaA + 0.05 * Math.sin(t * 2.1);
    k.stem.rotation.x = 0.04 * Math.sin(t * 1.3);

    // Clignement des yeux
    if (now > st.blinkAt) {
      st.blink = 1;
      st.blinkAt = now + 1800 + Math.random() * 3200;
      if (Math.random() < 0.18) st.blinkAt = now + 220; // double clignement
    }
    st.blink = Math.max(0, st.blink - dt * 7);
    const lid = 1 - Math.sin(st.blink * Math.PI) * 0.92;

    // Le regard : suit la souris, ou regarde autour de lui
    if (st.pointer) st.lookTarget.set(st.pointer.x * 0.05, (st.pointer.y - 0.1) * 0.04);
    else if (now > st.lookChange) {
      st.lookChange = now + 2000 + Math.random() * 3500;
      st.lookTarget.set((Math.random() - 0.5) * 0.07, (Math.random() - 0.5) * 0.04);
    }
    st.lookAt.lerp(st.lookTarget, 0.1);
    k.eyes.forEach(({ eye, look }) => {
      look.position.set(st.lookAt.x, st.lookAt.y, 0);
      eye.scale.y = 1.22 * lid;
      eye.visible = !happy;
    });
    k.happyEyes.forEach((h) => (h.visible = happy));
    k.cheeks.forEach((c) => (c.children[0].material.opacity = happy ? 0.6 : 0.32));

    // Bouche : parle, rit ou sourit
    let openAmt = 0;
    if (now < st.talkUntil) openAmt = 0.35 + 0.65 * Math.abs(Math.sin(t * 13));
    else if (happy) openAmt = 0.9;
    else if (now < st.sadUntil) openAmt = 0.25;
    k.open.scale.y += (Math.max(0.001, openAmt) - k.open.scale.y) * 0.35;
    k.smile.visible = k.open.scale.y < 0.25;
    k.open.visible = k.open.scale.y > 0.06;
    k.smile.rotation.z = now < st.sadUntil ? 0 : Math.PI;

    // Bras : petits gestes, en l'air quand il est content
    st.wave = happy ? 1 : st.wave * 0.95;
    k.arms.forEach(({ pivot, s }) => {
      pivot.rotation.z = s * (0.1 * Math.sin(t * 2 + s) + st.wave * (1.4 + 0.35 * Math.sin(t * 16)));
    });

    // Habits animés
    k.worn.traverse((o) => {
      if (o.userData.spin) o.rotation.y += o.userData.spin * dt;
      if (o.userData.flap) o.rotation.y = o.userData.flap * (0.35 + 0.25 * Math.sin(t * (happy ? 12 : 3)));
      if (o.userData.wave) {
        const p = o.geometry.attributes.position, b = o.geometry.userData.base;
        for (let i = 0; i < p.count; i++) {
          const y = b[i * 3 + 1];
          const d = Math.max(0, 0.65 - y) * 0.09;
          p.setZ(i, b[i * 3 + 2] - d * (1 + Math.sin(t * 3 + b[i * 3] * 4 + y * 3)));
        }
        p.needsUpdate = true;
      }
      if (o.userData.particles) o.children.forEach((s) => {
        const q = s.userData.orbit;
        q.a += q.v * dt;
        s.position.set(Math.sin(q.a) * q.r, q.y + 0.1 * Math.sin(t * 2 + q.p), Math.cos(q.a) * q.r);
        s.material.opacity = 0.55 + 0.45 * Math.sin(t * 3 + q.p);
      });
    });
    renderer.render(scene, camera);
  }
  frame();

  const api = {
    setLook(newLook, { celebrate = true } = {}) {
      scene.remove(k.root);
      disposeTree(k.root);
      k = buildKonverto(newLook);
      scene.add(k.root);
      if (celebrate) api.react('joy');
    },
    react(kind) {
      const now = performance.now();
      if (kind === 'joy' || kind === 'tickle') {
        st.squashV -= 3;
        st.hopV = kind === 'joy' ? 4.6 : 3.4;
        st.happyUntil = now + (kind === 'joy' ? 1500 : 900);
        if (kind === 'tickle' && Math.random() < 0.5) st.spin = TAU;
      } else if (kind === 'sad') {
        st.sadUntil = now + 1200;
      } else if (kind === 'talk') {
        st.talkUntil = now + 1100;
      }
    },
    turn(delta) { st.velY += delta; st.idleAt = performance.now(); },
    snapshot(size = 1024) {
      // Image nette, de face, sans le sol
      const w = canvas.width, h = canvas.height, ry = k.root.rotation.y;
      renderer.setSize(size, size, false);
      camera.aspect = 1;
      camera.updateProjectionMatrix();
      k.root.rotation.y = Math.round(ry / TAU) * TAU + 0.25;
      shadow.visible = false;
      camera.position.set(0, 1.35, 7.6 / zoom);
      camera.lookAt(0, 1.15, 0);
      renderer.render(scene, camera);
      const url = canvas.toDataURL('image/png');
      shadow.visible = true;
      k.root.rotation.y = ry;
      renderer.setSize(w / renderer.getPixelRatio(), h / renderer.getPixelRatio(), false);
      resize();
      return url;
    },
    dispose() {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      disposeTree(scene);
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
  return api;
}

/* ---------- Vignettes des habits pour la garde-robe ---------- */
let thumbRenderer = null;
const thumbCache = new Map();
const FRAMES = { head: [0, 1.72, 0, 2.7], face: [0, 1.17, 0.7, 1.25], neck: [0, 0.8, 0.35, 2.1], back: [0, 1.0, -0.4, 3.2], ears: [0, 1.2, 0, 2.9], fx: [0, 1.25, 0, 4.4] };
export function itemThumb(id, slot, accent = 'orange') {
  const key = `${id}:${accent}`;
  if (thumbCache.has(key)) return thumbCache.get(key);
  if (!thumbRenderer) {
    const c = document.createElement('canvas');
    thumbRenderer = makeRenderer(c);
    thumbRenderer.setPixelRatio(1);
    thumbRenderer.setSize(160, 160, false);
  }
  const scene = new THREE.Scene();
  lights(scene);
  const ghost = buildKonverto({ body: 'white', accent, [slot]: id });
  // Seul l'habit apparaît sur la vignette
  ghost.body.children.forEach((c) => { if (c !== ghost.worn) c.visible = false; });
  scene.add(ghost.root);
  const [x, y, z, d] = FRAMES[slot] || FRAMES.head;
  const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  const dir = slot === 'back' ? new THREE.Vector3(-0.55, 0.3, -0.8) : new THREE.Vector3(0.35, 0.2, 1);
  dir.normalize().multiplyScalar(d);
  cam.position.set(x + dir.x, y + dir.y, z + dir.z);
  cam.lookAt(x, y, z);
  ghost.worn.traverse((o) => {
    if (o.userData.particles) o.children.forEach((s) => { const q = s.userData.orbit; s.position.set(Math.sin(q.a) * q.r, q.y, Math.cos(q.a) * q.r); });
  });
  thumbRenderer.render(scene, cam);
  const url = thumbRenderer.domElement.toDataURL('image/png');
  disposeTree(scene);
  thumbCache.set(key, url);
  return url;
}

/* ---------- Image d'un Konverto (profil, partage) sans page ouverte ---------- */
export function renderLook(look, size = 512) {
  const c = document.createElement('canvas');
  c.style.width = c.style.height = `${size}px`;
  c.width = c.height = size;
  const r = makeRenderer(c);
  r.setPixelRatio(1);
  r.setSize(size, size, false);
  const scene = new THREE.Scene();
  lights(scene);
  const k = buildKonverto(look);
  k.root.rotation.y = 0.25;
  scene.add(k.root);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  cam.position.set(0, 1.35, 7.6);
  cam.lookAt(0, 1.15, 0);
  k.worn.traverse((o) => {
    if (o.userData.particles) o.children.forEach((s) => { const q = s.userData.orbit; s.position.set(Math.sin(q.a) * q.r, q.y, Math.cos(q.a) * q.r); });
  });
  r.render(scene, cam);
  const url = c.toDataURL('image/png');
  disposeTree(scene);
  r.dispose();
  r.forceContextLoss();
  return url;
}

window.Konverto3D = { createKonverto, itemThumb, renderLook, BODY_COLORS, ACCENT_COLORS };
window.dispatchEvent(new Event('konverto3d-ready'));
