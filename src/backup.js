// Sauvegarde des données de Konvert : réglages, profil (photo comprise) et bibliothèque.
// Une sauvegarde est un seul fichier JSON lisible. Les vidéos et les sons, plus lourds,
// sont copiés à part dans un dossier choisi par l'utilisateur.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const KEEP = 12; // sauvegardes automatiques conservées
const KEEP_PROFILE = 5; // dont au plus 5 faites après un changement de profil
const REASONS = ['update', 'daily', 'manual', 'restore', 'export', 'profile'];
const MEDIA = /\.(jpe?g|png|webp|gif|bmp|avif|mp4|mov|mkv|webm|avi|m4v|flv|wmv|mpe?g|3gp|ts|mp3|wav|m4a|aac|flac|ogg|opus)$/i;
const BROWSERS = ['', 'chrome', 'firefox', 'safari', 'edge', 'brave', 'opera', 'vivaldi'];

// Écriture complète ou rien : une coupure de courant ne laisse jamais un fichier à moitié écrit
function writeSafe(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeFileSync(fd, data);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
}

const str = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').slice(0, n) : '');
const isAbs = (p) => typeof p === 'string' && p.length < 4000 && !p.includes('\0') && path.isAbsolute(p);

// Un fichier de sauvegarde peut venir de n'importe où : rien n'est repris sans être vérifié
function cleanData(raw) {
  if (!raw || raw.app !== 'konvert' || typeof raw.settings !== 'object' || !raw.settings || !Array.isArray(raw.library)) {
    throw new Error('Ce fichier n’est pas une sauvegarde Konvert');
  }
  const s = raw.settings;
  const settings = {
    convertNextToSource: s.convertNextToSource !== false,
    notify: s.notify !== false,
    cookiesBrowser: BROWSERS.includes(s.cookiesBrowser) ? s.cookiesBrowser : '',
    profileName: str(s.profileName, 30),
    profileHandle: str(s.profileHandle, 24).toLowerCase().replace(/[^a-z0-9._]/g, ''),
    profileBio: str(s.profileBio, 80),
    formatOptions: s.formatOptions && typeof s.formatOptions === 'object' && !Array.isArray(s.formatOptions) ? s.formatOptions : {},
  };
  if (isAbs(s.outputDir)) settings.outputDir = s.outputDir;
  const seen = new Set();
  const library = raw.library.filter((it) => it && isAbs(it.file) && MEDIA.test(it.file)).slice(0, 20000).map((it) => {
    let id = /^[\w-]{1,64}$/.test(it.id) ? it.id : crypto.randomUUID();
    if (seen.has(id)) id = crypto.randomUUID();
    seen.add(id);
    return {
      id,
      file: path.resolve(it.file),
      title: str(it.title, 300),
      format: path.extname(it.file).slice(1).toLowerCase(),
      thumbnail: /^https:/.test(it.thumbnail || '') ? it.thumbnail : null,
      sourceUrl: /^https?:/.test(it.sourceUrl || '') ? it.sourceUrl : null,
      savedAt: Number(it.savedAt) || 0,
    };
  });
  let avatar = null;
  if (typeof raw.avatar === 'string' && raw.avatar.length < 8e6) {
    const buf = Buffer.from(raw.avatar, 'base64');
    if (buf[0] === 0xff && buf[1] === 0xd8) avatar = buf; // l'app n'enregistre que du JPEG
  }
  // Propre à cet ordinateur : repris seulement quand l'app répare ses propres réglages
  const mediaBackupDir = isAbs(s.mediaBackupDir) ? s.mediaBackupDir : '';
  return { settings, library, avatar, mediaBackupDir, version: str(raw.version, 20), createdAt: Number(raw.createdAt) || 0, reason: REASONS.includes(raw.reason) ? raw.reason : 'manual' };
}

function readBackup(file) {
  if (fs.statSync(file).size > 60e6) throw new Error('Ce fichier n’est pas une sauvegarde Konvert');
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw new Error('Cette sauvegarde est abîmée ou illisible');
  }
  return cleanData(raw);
}

function pack({ settings, library, version, reason }) {
  let avatar = null;
  try {
    if (settings.profileAvatar) avatar = fs.readFileSync(settings.profileAvatar).toString('base64');
  } catch { /* photo absente : le reste est sauvegardé quand même */ }
  const { profileAvatar, ...rest } = settings;
  return JSON.stringify({ app: 'konvert', schema: 1, version, reason, createdAt: Date.now(), settings: rest, library, avatar }, null, 1);
}

// Empreinte des données utiles, pour ne pas refaire une sauvegarde identique
function fingerprint(json) {
  const { settings: { lastYtdlpUpdate, lastVersion, lastNotified, mediaBackupAt, ...settings }, library, avatar } = JSON.parse(json);
  return crypto.createHash('sha1').update(JSON.stringify([settings, library, avatar])).digest('hex');
}

function listBackups(dir) {
  let names = [];
  try {
    names = fs.readdirSync(dir).filter((n) => /^konvert-[\w.-]+\.json$/.test(n));
  } catch {
    return [];
  }
  const out = [];
  for (const id of names) {
    try {
      const b = readBackup(path.join(dir, id));
      out.push({ id, createdAt: b.createdAt, version: b.version, reason: b.reason, items: b.library.length, name: b.settings.profileName, handle: b.settings.profileHandle });
    } catch { /* fichier abîmé : ignoré */ }
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}

function createBackup(dir, data) {
  const json = pack(data);
  const list = listBackups(dir);
  if (data.reason === 'daily' && list[0]) {
    try {
      if (fingerprint(fs.readFileSync(path.join(dir, list[0].id), 'utf8')) === fingerprint(json)) return null;
    } catch { /* illisible : on en refait une */ }
  }
  const d = new Date();
  const p = (n, l = 2) => String(n).padStart(l, '0');
  const id = `konvert-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}${p(d.getMilliseconds(), 3)}-${data.reason}.json`;
  writeSafe(path.join(dir, id), json);
  if (data.reason === 'profile') {
    // Plusieurs retouches de suite ne comptent que pour une, et ne chassent pas les autres sauvegardes
    const same = listBackups(dir).filter((b) => b.reason === 'profile' && b.id !== id);
    same.filter((b, i) => i >= KEEP_PROFILE - 1 || Date.now() - b.createdAt < 5 * 60 * 1000).forEach((b) => fs.rmSync(path.join(dir, b.id), { force: true }));
  }
  // Les sauvegardes faites avant une mise à jour sont gardées plus longtemps que les quotidiennes
  const all = listBackups(dir);
  const extra = all.length - KEEP;
  if (extra > 0) {
    const order = [...all].reverse().sort((a, b) => (a.reason === 'update') - (b.reason === 'update'));
    for (const b of order.filter((x) => x.id !== id).slice(0, extra)) fs.rmSync(path.join(dir, b.id), { force: true });
  }
  return id;
}

/* ---------- Copie des vidéos et des sons ---------- */

const MANIFEST = 'konvert-fichiers.json';
function readManifest(dir) {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, MANIFEST), 'utf8'));
    return m && typeof m.files === 'object' && m.files ? m.files : {};
  } catch {
    return {};
  }
}
const sameFile = (a, b) => a.size === b.size && Math.abs(a.mtimeMs - b.mtimeMs) < 2500; // FAT arrondit à 2 s

// Copie ce qui manque ou a changé. Ne supprime jamais rien dans le dossier de sauvegarde.
async function copyMedia({ dir, library, json, onProgress = () => {} }) {
  const mediaDir = path.join(dir, 'Fichiers');
  await fs.promises.mkdir(mediaDir, { recursive: true });
  const files = readManifest(dir);
  const taken = new Set(Object.values(files).map((n) => String(n).toLowerCase()));
  const res = { copied: 0, kept: 0, missing: 0, failed: 0 };
  for (const [i, it] of library.entries()) {
    onProgress({ done: i, total: library.length, name: path.basename(it.file) });
    let st;
    try {
      st = await fs.promises.stat(it.file);
    } catch {
      res.missing++;
      continue;
    }
    let name = files[it.file] && path.basename(files[it.file]);
    if (!name) {
      const { name: base, ext } = path.parse(it.file);
      name = base + ext;
      for (let n = 1; taken.has(name.toLowerCase()) || fs.existsSync(path.join(mediaDir, name)); n++) name = `${base} (${n})${ext}`;
    }
    const target = path.join(mediaDir, name);
    const old = await fs.promises.stat(target).catch(() => null);
    if (old && sameFile(old, st)) {
      res.kept++;
    } else {
      const tmp = `${target}.partiel`;
      try {
        await fs.promises.copyFile(it.file, tmp);
        await fs.promises.utimes(tmp, st.atime, st.mtime);
        await fs.promises.rename(tmp, target);
        res.copied++;
      } catch (e) {
        await fs.promises.rm(tmp, { force: true }).catch(() => {});
        if (e.code === 'ENOSPC') throw new Error('Il n’y a plus de place dans le dossier de sauvegarde');
        res.failed++;
        continue;
      }
    }
    files[it.file] = name;
    taken.add(name.toLowerCase());
  }
  writeSafe(path.join(dir, MANIFEST), JSON.stringify({ files }, null, 1));
  writeSafe(path.join(dir, 'Sauvegarde Konvert.json'), json);
  onProgress({ done: library.length, total: library.length });
  return res;
}

// Retrouve dans un dossier de sauvegarde les fichiers disparus de l'ordinateur
async function recoverMedia({ dir, library, outputDir }) {
  const files = readManifest(dir);
  let recovered = 0;
  let missing = 0;
  const next = [];
  for (const it of library) {
    if (fs.existsSync(it.file)) {
      next.push(it);
      continue;
    }
    const name = files[it.file] && path.basename(files[it.file]);
    const from = name && path.join(dir, 'Fichiers', name);
    if (!from || !fs.existsSync(from) || !MEDIA.test(name)) {
      missing++;
      next.push(it);
      continue;
    }
    const { name: base, ext } = path.parse(name);
    let to = path.join(outputDir, name);
    for (let n = 1; fs.existsSync(to); n++) to = path.join(outputDir, `${base} (${n})${ext}`);
    try {
      await fs.promises.mkdir(outputDir, { recursive: true });
      await fs.promises.copyFile(from, to);
      recovered++;
      next.push({ ...it, file: to });
    } catch {
      missing++;
      next.push(it);
    }
  }
  return { library: next, recovered, missing };
}

module.exports = { writeSafe, readBackup, listBackups, createBackup, pack, copyMedia, recoverMedia };
