// Badge « Owner » : il n'apparaît que si le fichier badge.json du dossier de l'app porte
// une signature valable. Prendre le même pseudo ou écrire le fichier à la main ne suffit pas.
const fs = require('fs');
const crypto = require('crypto');

const PUBLIC_KEY = 'MCowBQYDK2VwAyEAdXByR7oGiE0JSHCGX1vLHWVFOtc5csg3ZBALtTtF/7U=';
const ROLES = ['owner'];

function verify(badge, publicKey = PUBLIC_KEY) {
  try {
    if (!ROLES.includes(badge.role) || typeof badge.sig !== 'string') return null;
    const key = crypto.createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' });
    const ok = crypto.verify(null, Buffer.from(`konvert-badge:${badge.role}`), key, Buffer.from(badge.sig, 'base64'));
    return ok ? badge.role : null;
  } catch {
    return null;
  }
}
function readBadge(file) {
  try {
    return verify(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return null;
  }
}
module.exports = { verify, readBadge };
