// Génère build/icon.png (1024×1024) sans dépendance : carré arrondi en dégradé + triangle "play".
// electron-builder en dérive automatiquement les .icns (Mac) et .ico (Windows).
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const S = 1024;
const px = Buffer.alloc(S * S * 4);
const from = [124, 92, 255];
const to = [255, 79, 139];
const margin = 100, radius = 190;

function insideRoundRect(x, y) {
  const lo = margin, hi = S - margin;
  if (x < lo || x > hi || y < lo || y > hi) return 0;
  const cx = Math.min(Math.max(x, lo + radius), hi - radius);
  const cy = Math.min(Math.max(y, lo + radius), hi - radius);
  const d = Math.hypot(x - cx, y - cy);
  return Math.max(0, Math.min(1, radius - d + 0.5));
}

// Triangle play (coins légèrement décalés vers la droite pour l'équilibre optique)
const tri = [[410, 330], [410, 694], [720, 512]];
function insideTriangle(x, y) {
  let a = 1;
  for (let i = 0; i < 3; i++) {
    const [x1, y1] = tri[i], [x2, y2] = tri[(i + 1) % 3];
    const len = Math.hypot(x2 - x1, y2 - y1);
    const dist = ((x2 - x1) * (y - y1) - (y2 - y1) * (x - x1)) / len;
    a = Math.min(a, Math.max(0, Math.min(1, -dist + 0.5)));
  }
  return a;
}

for (let y = 0; y < S; y++) {
  for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4;
    const shape = insideRoundRect(x + 0.5, y + 0.5);
    if (!shape) continue;
    const t = (x + y) / (2 * S);
    const play = insideTriangle(x + 0.5, y + 0.5);
    for (let c = 0; c < 3; c++) {
      const g = from[c] + (to[c] - from[c]) * t;
      px[i + c] = Math.round(g + (255 - g) * play);
    }
    px[i + 3] = Math.round(255 * shape);
  }
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

const raw = Buffer.alloc((S * 4 + 1) * S);
for (let y = 0; y < S; y++) px.copy(raw, y * (S * 4 + 1) + 1, y * S * 4, (y + 1) * S * 4);
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(S, 0);
ihdr.writeUInt32BE(S, 4);
ihdr[8] = 8; ihdr[9] = 6;
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);
const out = path.join(__dirname, '..', 'build', 'icon.png');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, png);
console.log('Icône écrite :', out);
