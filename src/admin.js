// Clés admin : l'owner les signe sur son ordinateur avec owner-key.json, et chaque clé ne vaut
// que pour un seul Konvert (son identifiant), jusqu'à une date. Aucun serveur n'est nécessaire.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { writeSafe } = require('./backup');

const PUBLIC_KEY = 'MCowBQYDK2VwAyEAyQi44eB3b8CQFoeRF2h5QuweD04h9hSUawnUVgbOiq0=';
const DAYS = [30, 90, 365];
const DAY = 24 * 3600 * 1000;
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sans les caractères qui se confondent

const read = (file) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
};
const cleanId = (v) => {
  const s = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return s.length === 12 && [...s].every((c) => ALPHABET.includes(c)) ? s.match(/.{4}/g).join('-') : null;
};
const message = (g) => Buffer.from(JSON.stringify(['konvert-admin', g.id, g.exp]));

// Identifiant tiré au hasard : il ne dit rien de l'ordinateur ni de la personne
function deviceId(dir) {
  const file = path.join(dir, 'device.json');
  const known = cleanId((read(file) || {}).id);
  if (known) return known;
  const id = cleanId(Array.from({ length: 12 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join(''));
  writeSafe(file, JSON.stringify({ id }));
  return id;
}

function ownerKey(dir) {
  try {
    const key = crypto.createPrivateKey({ key: Buffer.from(read(path.join(dir, 'owner-key.json')).key, 'base64'), format: 'der', type: 'pkcs8' });
    const pub = crypto.createPublicKey(key).export({ format: 'der', type: 'spki' }).toString('base64');
    return pub === PUBLIC_KEY ? key : null;
  } catch {
    return null;
  }
}

function grant(dir, { id, days }, now = Date.now()) {
  const key = ownerKey(dir);
  if (!key) throw new Error('La clé owner est absente de cet ordinateur');
  const g = { id: cleanId(id), exp: now + (DAYS.includes(days) ? days : 90) * DAY };
  if (!g.id) throw new Error('Cet identifiant n’est pas valable. Il ressemble à ABCD-EFGH-JKMN.');
  g.sig = crypto.sign(null, message(g), key).toString('base64url');
  return { ...g, code: `KONVERT-${Buffer.from(JSON.stringify(g)).toString('base64url')}` };
}

function check(code, id, now = Date.now()) {
  let g;
  try {
    g = JSON.parse(Buffer.from(String(code).replace(/\s/g, '').replace(/^KONVERT-/, ''), 'base64url').toString());
    const pub = crypto.createPublicKey({ key: Buffer.from(PUBLIC_KEY, 'base64'), format: 'der', type: 'spki' });
    if (!Number.isFinite(g.exp) || !crypto.verify(null, message(g), pub, Buffer.from(g.sig, 'base64url'))) throw new Error();
  } catch {
    return { error: 'Cette clé admin n’est pas valable' };
  }
  if (g.id !== id) return { error: 'Cette clé a été faite pour un autre Konvert' };
  if (g.exp < now) return { error: 'Cette clé admin a expiré' };
  return { exp: g.exp };
}

function activate(dir, code) {
  const r = check(code, deviceId(dir));
  if (r.error) throw new Error(r.error);
  writeSafe(path.join(dir, 'admin.json'), JSON.stringify({ code: String(code).replace(/\s/g, '') }));
  return r;
}
// Vérifié à chaque lecture : une clé expirée ne donne plus rien
function current(dir) {
  const saved = read(path.join(dir, 'admin.json'));
  if (!saved) return null;
  const r = check(saved.code, deviceId(dir));
  return r.error ? null : r;
}

const listAdmins = (dir) => { const l = read(path.join(dir, 'admins.json')); return Array.isArray(l) ? l : []; };
const saveAdmins = (dir, list) => writeSafe(path.join(dir, 'admins.json'), JSON.stringify(list, null, 2));

// Compteurs publics de GitHub, rangés par version et par système
function stats(releases) {
  const versions = releases.filter((r) => !r.draft).map((r) => {
    const v = { version: r.tag_name.replace(/^v/, ''), date: Date.parse(r.published_at) || 0, win: 0, mac: 0 };
    for (const a of r.assets || []) {
      if (/\.exe$/i.test(a.name)) v.win += a.download_count;
      else if (/\.dmg$/i.test(a.name)) v.mac += a.download_count;
    }
    return v;
  });
  const sum = (key) => versions.reduce((n, v) => n + v[key], 0);
  return { versions, win: sum('win'), mac: sum('mac'), total: sum('win') + sum('mac') };
}

module.exports = { deviceId, cleanId, ownerKey, grant, check, activate, current, listAdmins, saveAdmins, stats };
