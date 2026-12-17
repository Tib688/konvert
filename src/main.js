const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, protocol, net, Notification, Tray, Menu, nativeImage } = require('electron');
const { isNewer } = require('./version');
const { readBadge } = require('./badge');
const admin = require('./admin');
const account = require('./account');
const oauth = require('./oauth');

// L'app est en français : dates et menus natifs aussi (jj/mm/aaaa dans le choix de la date de naissance)
app.commandLine.appendSwitch('lang', 'fr');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { Readable } = require('stream');
const MIME = {
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/ogg',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', avif: 'image/avif',
};
const { cleanOldVersions } = require('./cleanup');
const os = require('os');
const { buildConvertArgs, parseProbe } = require('./convert-args');
const formats = require('./formats');
const backup = require('./backup');

const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';

// ffmpeg est embarqué via ffmpeg-static (dépaqueté hors de l'asar au build)
const FFMPEG = require('ffmpeg-static').replace('app.asar', 'app.asar.unpacked');

// yt-dlp est téléchargé au premier lancement puis tenu à jour automatiquement :
// les sites changent souvent, un binaire figé dans l'app cesserait vite de marcher.
const BIN_DIR = path.join(app.getPath('userData'), 'bin');
const YTDLP = path.join(BIN_DIR, IS_WIN ? 'yt-dlp.exe' : 'yt-dlp');
const YTDLP_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/' +
  (IS_WIN ? 'yt-dlp.exe' : IS_MAC ? 'yt-dlp_macos' : 'yt-dlp_linux');

const SETTINGS_FILE = path.join(app.getPath('userData'), 'settings.json');
const LIBRARY_FILE = path.join(app.getPath('userData'), 'library.json');
const BACKUP_DIR = path.join(app.getPath('userData'), 'backups');
const THUMB_DIR = path.join(app.getPath('userData'), 'thumbs');

// Aperçus : le renderer ne lit jamais le disque directement. Il demande une adresse
// kfile:// que le processus principal ne sert que pour les fichiers connus de l'app.
protocol.registerSchemesAsPrivileged([
  { scheme: 'kfile', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);
const MEDIA_EXT = {
  image: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif'],
  video: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v', 'flv', 'wmv', 'mpg', 'mpeg', '3gp', 'ts'],
  audio: ['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'opus'],
};
const knownFiles = new Set();
function mediaKind(p) {
  const ext = path.extname(p).slice(1).toLowerCase();
  return Object.keys(MEDIA_EXT).find((k) => MEDIA_EXT[k].includes(ext)) || null;
}
function allowFile(p) {
  if (p && mediaKind(p) && fs.existsSync(p)) knownFiles.add(path.resolve(p));
}
function fileUrl(p) {
  return `kfile://media/${Buffer.from(path.resolve(p)).toString('base64url')}`;
}
const DEFAULT_SETTINGS = {
  outputDir: path.join(app.getPath('downloads'), 'Konvert'),
  convertNextToSource: true,
  cookiesBrowser: '',
  lastYtdlpUpdate: 0,
  profileName: '',
  profileHandle: '',
  profileBio: '',
  profileAvatar: '',
  notify: true,
  tray: true, // icône dans la barre des menus / zone de notification
  tips: true,
  seenVersion: '', // dernière version dont on a montré les nouveautés // astuces de Konverto en bas de l'écran
  formatOptions: {}, // réglages choisis pour chaque format
  lastVersion: '',
  lastNotified: '', // dernière version signalée par une notification
  mediaBackupDir: '', // dossier où copier aussi les vidéos et les sons
  mediaBackupAt: 0,
};

let win;
const firstRun = !fs.existsSync(SETTINGS_FILE); // tout premier lancement sur cet ordinateur
let settings = loadSettings();
const jobs = new Map(); // id -> ChildProcess
const cancelledEarly = new Set(); // annulés avant le lancement du processus
let jobCounter = 0;

// Lit un fichier de données. S'il est abîmé, repart de la dernière sauvegarde au lieu de tout perdre.
function readData(file, fromBackup) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return null; // premier lancement
  }
  try {
    return JSON.parse(text);
  } catch {
    try { fs.copyFileSync(file, `${file}.abime`); } catch { /* sans gravité */ }
    const last = backup.listBackups(BACKUP_DIR)[0];
    if (!last) return null;
    const data = fromBackup(backup.readBackup(path.join(BACKUP_DIR, last.id)));
    backup.writeSafe(file, JSON.stringify(data, null, 2)); // le fichier abîmé est réparé tout de suite
    return data;
  }
}

function loadSettings() {
  const data = readData(SETTINGS_FILE, (b) => {
    const s = { ...b.settings, mediaBackupDir: b.mediaBackupDir };
    if (b.avatar) s.profileAvatar = writeAvatar(b.avatar);
    return s;
  });
  return { ...DEFAULT_SETTINGS, ...data };
}

function writeAvatar(buf) {
  const out = path.join(app.getPath('userData'), `avatar-${Date.now()}.jpg`);
  backup.writeSafe(out, buf);
  return out;
}

function saveSettings() {
  backup.writeSafe(SETTINGS_FILE, JSON.stringify(settings, null, 2));
}

function send(channel, payload) {
  if (channel === 'job') trackJob(payload);
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

const jobInfo = new Map(); // id -> { kind, title, status, percent }
function trackJob(p) {
  const prev = jobInfo.get(p.id) || {};
  const cur = { ...prev, ...p };
  jobInfo.set(p.id, cur);
  if (p.file) allowFile(p.file);
  if (p.status === 'done' && prev.status !== 'done') { notifyDone(cur); countStats(cur); }
  if (['done', 'error', 'cancelled'].includes(p.status)) setTimeout(() => { jobInfo.delete(p.id); updateProgressBar(); }, 0);
  updateProgressBar();
}
// Statistiques perso : téléchargements, conversions, poids total, formats préférés
function countStats(j) {
  const st = { downloads: 0, conversions: 0, bytes: 0, formats: {}, since: Date.now(), ...(settings.myStats || {}) };
  const f = String(j.format || path.extname(j.file || '').slice(1)).toLowerCase();
  const n = Math.max(1, j.count || 1);
  if (j.kind === 'convert') {
    st.conversions += 1;
    // Une photo convertie (pas une vidéo transformée en image)
    if (mediaKind(j.source?.input || '') === 'image' && !/\.gif$/i.test(j.source?.input || '')) st.photos = (st.photos || 0) + 1;
  } else {
    st.downloads += n;
    if (n > 1) st.playlists = (st.playlists || 0) + 1;
    const h = new Date().getHours();
    if (h < 5) st.night = (st.night || 0) + 1;
  }
  if (f === 'gif') st.gifs = (st.gifs || 0) + 1;
  if (['mp3', 'm4a', 'opus', 'ogg', 'flac', 'wav', 'aac'].includes(f)) st.sounds = (st.sounds || 0) + n;
  st.bytes += j.size || 0;
  if (f) st.formats[f] = (st.formats[f] || 0) + 1;
  markDay(st);
  settings.myStats = st;
  saveSettings();
  send('stats', st);
}
// Jours différents où Konvert a servi (pour le succès « Fidèle »)
function markDay(st) {
  const d = new Date().toISOString().slice(0, 10);
  st.days = st.days || [];
  if (!st.days.includes(d)) st.days = [...st.days, d].slice(-60);
}
// Petits compteurs envoyés par l'interface (favoris, tenues, partage…)
const BUMPS = ['keeps', 'favs', 'outfits', 'shares'];
ipcMain.handle('stats:bump', (_e, key) => {
  if (!BUMPS.includes(key)) return settings.myStats || {};
  const st = { downloads: 0, conversions: 0, bytes: 0, formats: {}, since: Date.now(), ...(settings.myStats || {}) };
  st[key] = (st[key] || 0) + 1;
  markDay(st);
  settings.myStats = st;
  saveSettings();
  send('stats', st);
  return st;
});
// Enregistrer l'image « Mon Konverto »
ipcMain.handle('konverto:save', async (_e, dataUrl) => {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return { error: 'Image invalide' };
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('pictures'), 'Mon Konverto.png'), filters: [{ name: 'Image PNG', extensions: ['png'] }] });
  if (r.canceled || !r.filePath) return { canceled: true };
  fs.writeFileSync(r.filePath, Buffer.from(m[1], 'base64'));
  shell.showItemInFolder(r.filePath);
  return { path: r.filePath };
});
function updateProgressBar() {
  updateTray();
  if (!win || win.isDestroyed()) return;
  const active = [...jobInfo.values()].filter((j) => ['preparing', 'running', 'processing'].includes(j.status));
  if (!active.length) return win.setProgressBar(-1);
  const avg = active.reduce((s, j) => s + (j.percent || 0), 0) / active.length / 100;
  win.setProgressBar(avg > 0 ? Math.min(avg, 0.99) : 2); // 2 = indéterminé
}
function notifyDone(j) {
  if (!settings.notify || !Notification.isSupported() || (win && win.isFocused())) return;
  const n = new Notification({
    title: j.kind === 'convert' ? 'Conversion terminée' : 'Téléchargement terminé',
    body: j.file ? path.basename(j.file) : j.title || '',
    silent: false,
  });
  n.on('click', () => showWindow());
  n.show();
}

/* ---------- Bibliothèque (Profil) ---------- */

function loadLibrary() {
  const items = readData(LIBRARY_FILE, (b) => b.library);
  return Array.isArray(items) ? items : [];
}
let library = loadLibrary();
library.forEach((it) => allowFile(it.file));
function saveLibrary() {
  backup.writeSafe(LIBRARY_FILE, JSON.stringify(library, null, 2));
}
function libraryView() {
  return library.map((it) => ({ ...it, exists: fs.existsSync(it.file), url: fs.existsSync(it.file) ? fileUrl(it.file) : null, kind: mediaKind(it.file) }));
}

/* ---------- Miniatures et noms de fichiers ---------- */

function thumbFor(p) {
  return new Promise((resolve) => {
    const kind = mediaKind(p);
    if (!kind || !fs.existsSync(p)) return resolve(null);
    allowFile(p);
    if (kind === 'image') return resolve(fileUrl(p)); // un GIF reste animé
    const st = fs.statSync(p);
    const key = crypto.createHash('sha1').update(`${p}|${st.size}|${st.mtimeMs}`).digest('hex').slice(0, 16);
    const out = path.join(THUMB_DIR, `${key}.jpg`);
    const done = () => { if (fs.existsSync(out)) { knownFiles.add(out); resolve(fileUrl(out)); } else resolve(null); };
    if (fs.existsSync(out)) return done();
    fs.mkdirSync(THUMB_DIR, { recursive: true });
    // Vidéo : une image prise à 1 s (ou au début). Audio : la pochette intégrée s'il y en a une.
    const attempt = (seek, next) => {
      const args = ['-hide_banner', '-loglevel', 'error', '-y'];
      if (seek) args.push('-ss', seek);
      args.push('-i', p, '-map', '0:v:0', '-frames:v', '1', '-vf', 'scale=480:-2', out);
      const c = spawn(FFMPEG, args);
      c.on('error', () => resolve(null));
      c.on('close', () => (fs.existsSync(out) || !next ? done() : next()));
    };
    if (kind === 'video') attempt('1', () => attempt(null));
    else attempt(null);
  });
}

// Garde un nom lisible sur Mac comme sur Windows
function cleanName(name) {
  return String(name || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .slice(0, 180);
}

/* ---------- Fichiers ouverts avec Konvert (glissés sur l'icône) ---------- */
let pendingOpen = [];
let rendererReady = false;
function openFiles(paths) {
  const ok = paths.filter((p) => p && !p.startsWith('-') && mediaKind(p) && fs.existsSync(p)).map((p) => path.resolve(p));
  if (!ok.length) return;
  ok.forEach(allowFile);
  if (win && rendererReady) {
    send('open-files', ok);
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  } else pendingOpen.push(...ok);
}
// Mac : fichier lâché sur l'icône du Dock ou « Ouvrir avec »
app.on('open-file', (e, p) => { e.preventDefault(); openFiles([p]); });
// Windows : fichier lâché sur l'icône. Une seule fenêtre Konvert à la fois.
if (!app.requestSingleInstanceLock()) app.exit(0);
else app.on('second-instance', (_e, argv) => {
  openFiles(argv.slice(1));
  showWindow();
});
ipcMain.handle('open-files:ready', () => {
  rendererReady = true;
  const list = pendingOpen.splice(0);
  if (process.platform !== 'darwin') list.push(...process.argv.slice(app.isPackaged ? 1 : 2).filter((p) => mediaKind(p) && fs.existsSync(p)).map((p) => path.resolve(p)));
  list.forEach(allowFile);
  return [...new Set(list)];
});

/* ---------- Mode compact : petite fenêtre toujours devant ---------- */
let normalBounds = null;
ipcMain.handle('window:compact', (_e, on) => {
  if (!win) return false;
  if (on) {
    normalBounds = win.getBounds();
    win.setMinimumSize(340, 300);
    const { width, height } = settings.compactSize || { width: 380, height: 540 };
    win.setSize(width, height, true);
    win.setAlwaysOnTop(true, 'floating');
  } else {
    settings.compactSize = { width: win.getBounds().width, height: win.getBounds().height };
    saveSettings();
    win.setAlwaysOnTop(false);
    win.setMinimumSize(720, 560);
    if (normalBounds) win.setBounds(normalBounds, true);
  }
  return on;
});

function createWindow() {
  win = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 720,
    minHeight: 560,
    backgroundColor: '#0b0c0f',
    titleBarStyle: IS_MAC ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 18, y: 18 },
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
  // Avec l'icône dans la barre des menus, fermer la fenêtre la cache : les téléchargements continuent
  win.on('close', (e) => {
    if (quitting || !tray) return;
    e.preventDefault();
    win.hide();
    if (!IS_MAC && !settings.trayHinted && Notification.isSupported()) {
      settings.trayHinted = true;
      saveSettings();
      new Notification({ title: 'Konvert continue en arrière-plan', body: 'Retrouve-le dans la zone de notification, en bas à droite. Clic droit pour quitter.' }).show();
    }
  });
  // Les liens externes s'ouvrent dans le navigateur, jamais dans l'app
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

/* ---------- yt-dlp : installation et mises à jour ---------- */

let ytdlpReady = null;

function ensureYtDlp() {
  if (ytdlpReady) return ytdlpReady;
  ytdlpReady = (async () => {
    if (!fs.existsSync(YTDLP)) {
      await downloadYtDlp();
    } else if (Date.now() - settings.lastYtdlpUpdate > 24 * 3600 * 1000) {
      updateYtDlp().catch(() => {}); // en arrière-plan, sans bloquer
    }
  })();
  ytdlpReady.catch(() => { ytdlpReady = null; });
  return ytdlpReady;
}

async function downloadYtDlp() {
  send('setup', { state: 'downloading', percent: 0 });
  fs.mkdirSync(BIN_DIR, { recursive: true });
  const res = await fetch(YTDLP_URL);
  if (!res.ok) throw new Error(`Préparation impossible (HTTP ${res.status}). Vérifie ta connexion internet.`);
  const total = Number(res.headers.get('content-length')) || 0;
  const tmp = YTDLP + '.part';
  const out = fs.createWriteStream(tmp);
  let received = 0;
  for await (const chunk of res.body) {
    received += chunk.length;
    if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
    if (total) send('setup', { state: 'downloading', percent: (received / total) * 100 });
  }
  await new Promise((resolve, reject) => out.end((err) => (err ? reject(err) : resolve())));
  fs.renameSync(tmp, YTDLP);
  if (!IS_WIN) fs.chmodSync(YTDLP, 0o755);
  settings.lastYtdlpUpdate = Date.now();
  saveSettings();
  send('setup', { state: 'ready' });
}

function updateYtDlp() {
  return new Promise((resolve, reject) => {
    const p = spawn(YTDLP, ['-U'], { env: childEnv() });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('error', reject);
    p.on('close', (code) => {
      if (code === 0) {
        settings.lastYtdlpUpdate = Date.now();
        saveSettings();
        resolve(out.trim().split('\n').pop());
      } else reject(new Error(out.trim() || `code ${code}`));
    });
  });
}

function ytdlpVersion() {
  return new Promise((resolve) => {
    const p = spawn(YTDLP, ['--version'], { env: childEnv() });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.on('error', () => resolve(null));
    p.on('close', () => resolve(out.trim() || null));
  });
}

function childEnv() {
  // ELECTRON_RUN_AS_NODE permet à yt-dlp d'utiliser l'exécutable de l'app comme
  // runtime JavaScript Node (requis par YouTube) sans rien installer de plus.
  return { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', ELECTRON_RUN_AS_NODE: '1' };
}

/* ---------- Jobs communs ---------- */

function newJobId() {
  return `job${++jobCounter}`;
}

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (IS_WIN) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F']);
  else child.kill('SIGTERM');
}

const sizeOf = (f) => { try { return fs.statSync(f).size; } catch { return null; } };
function uniquePath(dir, base, ext, taken = new Set()) {
  let candidate = path.join(dir, `${base}.${ext}`);
  for (let i = 1; fs.existsSync(candidate) || taken.has(candidate); i++) candidate = path.join(dir, `${base} (${i}).${ext}`);
  return candidate;
}

function lastErrorLine(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const err = [...lines].reverse().find((l) => /error/i.test(l));
  return (err || lines.pop() || 'Erreur inconnue').replace(/^ERROR:\s*/, '').slice(0, 400);
}

/* ---------- Téléchargement depuis une URL ---------- */

// MP4 et MKV sortent directement du téléchargement. Les autres formats sont téléchargés
// dans la meilleure qualité du site, puis mis au format par Konvert avec les réglages choisis.
const DIRECT = ['mp4', 'mkv'];

// Nom des fichiers téléchargés, d'après le modèle choisi dans les réglages
const NAME_TEMPLATES = {
  title: '%(title).150B',
  'title-id': '%(title).150B [%(id)s]',
  'artist-title': '%(artist,uploader|Inconnu).60B - %(track,title).120B',
  'date-title': '%(upload_date>%Y-%m-%d|)s %(title).150B',
  'channel-title': '%(uploader|Inconnu).60B - %(title).120B',
};
const nameTemplate = () => NAME_TEMPLATES[settings.nameTemplate] || NAME_TEMPLATES['title-id'];
const FORMATS_KIND = (f) => formats.FORMATS[f]?.kind;

function buildDownloadArgs(o, opt, dir) {
  const direct = DIRECT.includes(o.format);
  const audio = formats.FORMATS[o.format].kind === 'audio';
  const args = [
    '--newline', '--progress', '--no-simulate', '--no-mtime',
    '--progress-template', 'download:PROG|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s|%(progress.filename)s',
    '--print', 'before_dl:META|%(title)s|%(thumbnail)s|%(artist,uploader)s',
    '--print', 'after_move:FILE|%(filepath)s',
    '--ffmpeg-location', FFMPEG,
    '--js-runtimes', `node:${process.execPath}`,
    '-P', dir,
    '-o', o.playlist ? `%(playlist_title|)s/${nameTemplate()}.%(ext)s`
      : cleanName(o.filename) ? `${cleanName(o.filename).replace(/%/g, '%%')}.%(ext)s` : `${nameTemplate()}.%(ext)s`,
    o.playlist ? '--yes-playlist' : '--no-playlist',
  ];
  if (o.playlist && /^[0-9,\-]{1,2000}$/.test(o.playlistItems || '')) args.push('--playlist-items', o.playlistItems);
  // Vitesse maximale choisie dans les réglages (par exemple 5M = 5 Mo/s)
  if (/^\d+(\.\d+)?[KM]$/.test(settings.rateLimit || '')) args.push('-r', settings.rateLimit);
  // Sous-titres à part, en .srt à côté de la vidéo
  if (o.subsFile && FORMATS_KIND(o.format) === 'video') args.push('--write-subs', '--write-auto-subs', '--sub-langs', 'fr.*,en.*', '--convert-subs', 'srt');
  if (settings.cookiesBrowser) args.push('--cookies-from-browser', settings.cookiesBrowser);
  if (o.metadata) args.push('--embed-metadata');
  // Ne garder qu'un passage de la vidéo, par exemple 1:20 à 2:05
  const from = (o.clipStart || '').trim();
  const to = (o.clipEnd || '').trim();
  if (from || to) args.push('--download-sections', `*${from || '0'}-${to || 'inf'}`, '--force-keyframes-at-cuts');

  if (audio) {
    // « Garder le son d'origine » : on demande d'abord au site le codec voulu
    const codec = opt.bitrate === 'source' ? { m4a: 'ba[acodec^=mp4a]/', opus: 'ba[acodec=opus]/' }[o.format] || '' : '';
    args.push('-f', `${codec}ba/b`);
    if (o.metadata && ['mp3', 'm4a', 'flac'].includes(o.format)) args.push('--write-thumbnail', '--convert-thumbnails', 'jpg');
  } else {
    const noWm = o.noWatermark ? '[format_note!*=?watermark]' : '';
    args.push('-f', noWm ? `bv*${noWm}+ba/b${noWm}/bv*+ba/b` : 'bv*+ba/b');
    const sort = [];
    if (opt.res && opt.res !== 'best') sort.push(`res:${opt.res}`);
    if (opt.fps === '30') sort.push('fps:30');
    if (o.format === 'mp4') {
      if (opt.dlcodec === 'h264') sort.push('vcodec:h264', 'acodec:aac');
      sort.push('ext:mp4:m4a');
    } else if (o.format === 'mov') sort.push(...(/^prores/.test(opt.codec) ? [] : [`vcodec:${opt.codec}`]), 'acodec:aac');
    else if (o.format === 'webm') sort.push(`vcodec:${opt.codec}`, 'acodec:opus');
    if (sort.length) args.push('-S', sort.join(','));
    const box = direct ? o.format : 'mkv';
    args.push('--merge-output-format', box);
    if (direct) args.push('--remux-video', box);
    if (opt.subs && opt.subs !== 'none') {
      const langs = opt.subs === 'all' ? 'all,-live_chat' : opt.subs.split(',').map((l) => `${l}.*`).join(',');
      args.push('--write-subs', '--sub-langs', langs, '--embed-subs', '--compat-options', 'no-keep-subs');
    }
    if (o.metadata && o.format === 'mp4') args.push('--embed-thumbnail');
  }
  args.push('--', o.url);
  return args;
}

// Met un fichier téléchargé au format voulu, dans le dossier des téléchargements
async function finishDownload(id, o, file, stagingDir) {
  const rel = path.relative(stagingDir, file);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('Fichier téléchargé introuvable');
  const { dir, name } = path.parse(rel);
  const outDir = path.join(settings.outputDir, dir);
  fs.mkdirSync(outDir, { recursive: true });
  const output = uniquePath(outDir, name, o.format);
  const cover = path.join(path.dirname(file), `${name}.jpg`);
  await runFfmpeg(id, { input: file, format: o.format, options: o.options, cover: o.metadata && fs.existsSync(cover) ? cover : null }, output, 'dl');
  // Sous-titres .srt demandés à part : rangés à côté de la vidéo, avec le même nom
  for (const f of fs.readdirSync(path.dirname(file))) {
    if (f.startsWith(name) && f.endsWith('.srt')) {
      const lang = f.slice(name.length).replace(/\.srt$/, '');
      try { fs.copyFileSync(path.join(path.dirname(file), f), path.join(outDir, `${path.parse(output).name}${lang}.srt`)); } catch {}
    }
  }
  return output;
}

async function startDownload(o) {
  const id = newJobId();
  send('job', { id, kind: 'download', status: 'preparing', title: o.url, format: o.format, source: o });
  try {
    await ensureYtDlp();
  } catch (e) {
    send('job', { id, status: 'error', error: e.message });
    return id;
  }
  if (cancelledEarly.delete(id)) return id;
  if (!formats.FORMATS[o.format] || formats.FORMATS[o.format].cvOnly) {
    send('job', { id, status: 'error', error: `Format non pris en charge : ${o.format}` });
    return id;
  }
  const direct = DIRECT.includes(o.format);
  const opt = formats.clean(o.format, 'dl', o.options);
  let dir;
  try {
    fs.mkdirSync(settings.outputDir, { recursive: true });
    dir = direct ? settings.outputDir : fs.mkdtempSync(path.join(os.tmpdir(), 'konvert-'));
  } catch (e) {
    send('job', { id, status: 'error', error: `Le dossier des téléchargements est inaccessible : ${e.message}` });
    return id;
  }
  const cleanup = () => { if (!direct) fs.rm(dir, { recursive: true, force: true }, () => {}); };
  const downloaded = [];

  const seen = new Set();
  let paused = false;

  // Lance (ou relance après une pause) yt-dlp : les morceaux déjà reçus sont repris
  const runOnce = async () => {
    await takeSlot(id);
    if (cancelledEarly.delete(id)) { freeSlot(); cleanup(); return send('job', { id, status: 'cancelled' }); }
    const child = spawn(YTDLP, buildDownloadArgs(o, opt, dir), { env: childEnv() });
    jobs.set(id, child);
    let stderr = '';
    let lastFile = null;
    let buffer = '';
    let part = 0, partName = null, item = 0;
    send('job', { id, status: 'running', percent: 0 });

    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop();
      for (const line of lines) {
        if (line.startsWith('PROG|')) {
          const [, pct, speed, eta, name = ''] = line.split('|');
          const percent = parseFloat(pct);
          if (name !== partName) {
            partName = name;
            part += 1;
          }
          send('job', { id, status: 'running', percent: isNaN(percent) ? undefined : percent, speed: speed.trim(), eta: eta.trim(), part, item });
        } else if (line.startsWith('META|')) {
          const [, title, thumb, uploader = ''] = line.split('|');
          item += 1;
          part = 0;
          partName = null;
          send('job', { id, title, thumbnail: thumb && thumb !== 'NA' ? thumb : null, percent: 0, item, uploader: uploader !== 'NA' ? uploader : '' });
        } else if (line.startsWith('FILE|')) {
          lastFile = line.slice(5);
          if (!seen.has(lastFile)) { seen.add(lastFile); downloaded.push(lastFile); }
          if (direct) send('job', { id, file: lastFile });
        } else if (/\[(ExtractAudio|Merger|VideoRemuxer|EmbedThumbnail|Metadata|FFmpeg)/.test(line)) {
          send('job', { id, status: 'processing', percent: 0 });
        }
      }
    });
    child.stderr.on('data', (d) => {
      const s = d.toString('utf8');
      stderr += s;
      if (/\[(ExtractAudio|Merger|VideoRemuxer|EmbedThumbnail)/.test(s)) send('job', { id, status: 'processing', percent: 0 });
    });
    child.on('error', (e) => {
      jobs.delete(id);
      freeSlot();
      cleanup();
      send('job', { id, status: 'error', error: e.message });
    });
    child.on('close', async (code) => {
      jobs.delete(id);
      freeSlot();
      if (child.paused) {
        paused = true;
        resumers.set(id, () => { paused = false; send('job', { id, status: 'queued' }); runOnce(); });
        return send('job', { id, status: 'paused' });
      }
      if (child.cancelled) {
        cleanup();
        return send('job', { id, status: 'cancelled' });
      }
      if (code !== 0 && !(downloaded.length && !direct && o.playlist)) {
        cleanup();
        return send('job', { id, status: 'error', error: friendlyError(lastErrorLine(stderr)) });
      }
      if (direct) return send('job', { id, status: 'done', percent: 100, file: lastFile, size: sizeOf(lastFile) });
      try {
        if (!downloaded.length) throw new Error('Le site n’a renvoyé aucun fichier');
        let out;
        for (const f of downloaded) {
          send('job', { id, status: 'processing', percent: 0 });
          out = await finishDownload(id, o, f, dir);
        }
        send('job', { id, status: 'done', percent: 100, file: out, size: sizeOf(out), count: downloaded.length });
      } catch (e) {
        send('job', e.cancelled ? { id, status: 'cancelled' } : { id, status: 'error', error: e.message });
      } finally {
        cleanup();
      }
    });
  };
  runOnce();
  return id;
}

/* ---------- File d'attente : quelques téléchargements à la fois, les autres attendent ---------- */
const resumers = new Map(); // id -> relance après une pause
let running = 0;
const waiting = [];
const maxParallel = () => Math.min(5, Math.max(1, parseInt(settings.parallel, 10) || 2));
function takeSlot(id) {
  if (running < maxParallel()) { running += 1; return Promise.resolve(); }
  send('job', { id, status: 'queued' });
  return new Promise((resolve) => waiting.push({ id, resolve }));
}
function freeSlot() {
  running = Math.max(0, running - 1);
  while (waiting.length && running < maxParallel()) {
    running += 1;
    waiting.shift().resolve();
  }
}

// Liste des vidéos d'une playlist, pour choisir lesquelles télécharger
async function playlistEntries(url) {
  await ensureYtDlp();
  return new Promise((resolve, reject) => {
    const args = ['--flat-playlist', '--yes-playlist', '-J', '--playlist-end', '500', '--js-runtimes', `node:${process.execPath}`];
    if (settings.cookiesBrowser) args.push('--cookies-from-browser', settings.cookiesBrowser);
    const child = spawn(YTDLP, [...args, '--', url], { env: childEnv() });
    let out = '', err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', reject);
    child.on('close', (code) => {
      try {
        const j = JSON.parse(out);
        const entries = (j.entries || []).map((e, i) => ({ n: i + 1, title: e.title || e.id || `Vidéo ${i + 1}`, duration: e.duration || null }));
        resolve({ title: j.title || '', entries });
      } catch {
        reject(new Error(code ? friendlyError(lastErrorLine(err)) : 'Ce lien n’est pas une playlist'));
      }
    });
  });
}

function friendlyError(msg) {
  if (/login|cookies|sign in|private|rate-limit/i.test(msg)) {
    return msg + ' — Astuce : dans Réglages, active « Utiliser les cookies du navigateur » (connecté au site).';
  }
  if (/Unsupported URL/i.test(msg)) return 'Ce lien n’est pas pris en charge.';
  return msg;
}

/* ---------- Conversion de fichiers locaux (ffmpeg) ---------- */

function ffmpegText(args) {
  return new Promise((resolve) => {
    const p = spawn(FFMPEG, args);
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('error', () => resolve(''));
    p.on('close', () => resolve(out));
  });
}
const probe = async (file) => parseProbe(await ffmpegText(['-hide_banner', '-i', file]));
let encoderInfo;
function encoders() {
  encoderInfo ||= ffmpegText(['-hide_banner', '-encoders']).then((t) => ({ svtav1: /libsvtav1/.test(t) }));
  return encoderInfo;
}

// Lance ffmpeg pour une tâche et suit sa progression. Supprime la sortie en cas d'échec ou d'annulation.
async function runFfmpeg(id, o, output, ctx) {
  const cancelError = () => Object.assign(new Error('Annulé'), { cancelled: true });
  const [src, env] = await Promise.all([probe(o.input), encoders()]);
  if (cancelledEarly.delete(id)) throw cancelError();
  const kind = formats.FORMATS[o.format]?.kind;
  if (kind === 'audio' && !src.acodec) throw new Error('Ce fichier n’a pas de son');
  if (kind === 'video' && !src.vcodec) throw new Error('Ce fichier ne contient que du son. Choisis un format audio.');
  const built = buildConvertArgs(o, output, src, env, ctx);

  return new Promise((resolve, reject) => {
    const child = spawn(FFMPEG, built.args);
    jobs.set(id, child);
    let duration = null;
    let stderr = '';
    let lastSent = 0;
    child.stderr.on('data', (d) => {
      stderr = (stderr + d.toString()).slice(-8000);
      if (duration === null) {
        const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
        if (m) {
          duration = +m[1] * 3600 + +m[2] * 60 + +m[3];
          if (built.end) duration = Math.min(duration, built.end);
          if (built.start) duration = Math.max(0.01, duration - built.start);
          duration /= built.tempo || 1;
        }
      }
    });
    child.stdout.on('data', (d) => {
      const m = /out_time_us=(\d+)/g;
      let match, us = null;
      while ((match = m.exec(d.toString()))) us = +match[1];
      if (us !== null && duration && Date.now() - lastSent > 120) {
        lastSent = Date.now();
        send('job', { id, status: ctx === 'dl' ? 'processing' : 'running', speed: '', eta: '', percent: Math.min(99.5, (us / 1e6 / duration) * 100) });
      }
    });
    const fail = (e) => {
      jobs.delete(id);
      fs.rm(output, { force: true }, () => {});
      reject(e);
    };
    child.on('error', fail);
    child.on('close', (code) => {
      if (child.cancelled) return fail(cancelError());
      if (code !== 0) return fail(new Error(o.options?.codec === 'copy'
        ? `Le contenu de ce fichier ne va pas dans un .${o.format}. Choisis un autre « Type d’image ».`
        : lastErrorLine(stderr)));
      jobs.delete(id);
      resolve(output);
    });
  });
}

const reserved = new Set(); // sorties de conversions en cours, pour ne jamais écrire deux fois au même endroit

async function startConvert(o) {
  const id = newJobId();
  const base = cleanName(o.filename) || path.parse(o.input).name;
  allowFile(o.input);
  send('job', { id, kind: 'convert', status: 'running', title: path.basename(o.input), format: o.format, percent: 0, source: o });
  let output;
  try {
    if (!formats.FORMATS[o.format]) throw new Error(`Format non pris en charge : ${o.format}`);
    const dir = settings.convertNextToSource ? path.dirname(o.input) : settings.outputDir;
    fs.mkdirSync(dir, { recursive: true });
    output = uniquePath(dir, base, o.format, reserved);
    reserved.add(output);
    await runFfmpeg(id, o, output, 'cv');
    send('job', { id, status: 'done', percent: 100, file: output, size: sizeOf(output), inputSize: sizeOf(o.input) });
  } catch (e) {
    send('job', e.cancelled ? { id, status: 'cancelled' } : { id, status: 'error', error: e.message });
  } finally {
    reserved.delete(output);
  }
  return id;
}

/* ---------- Frise du passage : 10 images de la vidéo, ou l'onde du son ---------- */

function ffmpegBuffer(args) {
  return new Promise((resolve) => {
    const p = spawn(FFMPEG, args);
    const chunks = [];
    p.stdout.on('data', (d) => chunks.push(d));
    p.on('error', () => resolve(null));
    p.on('close', (code) => resolve(code === 0 && chunks.length ? Buffer.concat(chunks) : null));
    setTimeout(() => { try { p.kill(); } catch {} }, 20000);
  });
}
const stripCache = new Map();
ipcMain.handle('media:strip', async (_e, p) => {
  const abs = path.resolve(String(p || ''));
  if (!knownFiles.has(abs) || !fs.existsSync(abs)) return null;
  const key = `${abs}|${fs.statSync(abs).mtimeMs}`;
  if (stripCache.has(key)) return stripCache.get(key);
  const info = await probe(abs);
  if (!info.duration || info.still) return null;
  let img = null;
  const kind = info.vcodec ? 'video' : 'audio';
  if (kind === 'video') {
    const N = 10;
    const args = ['-hide_banner', '-loglevel', 'error'];
    for (let i = 0; i < N; i++) args.push('-ss', String(Math.max(0, ((i + 0.5) / N) * info.duration - 0.05)), '-i', abs);
    const parts = [...Array(N).keys()].map((i) => `[${i}:v:0]scale=120:68:force_original_aspect_ratio=increase,crop=120:68,setsar=1,trim=end_frame=1[v${i}]`);
    args.push('-filter_complex', `${parts.join(';')};${[...Array(N).keys()].map((i) => `[v${i}]`).join('')}hstack=inputs=${N}`,
      '-frames:v', '1', '-q:v', '4', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1');
    const buf = await ffmpegBuffer(args);
    if (buf) img = `data:image/jpeg;base64,${buf.toString('base64')}`;
  } else {
    const buf = await ffmpegBuffer(['-hide_banner', '-loglevel', 'error', '-i', abs, '-filter_complex',
      'aformat=channel_layouts=mono,showwavespic=s=1200x120:colors=white:scale=sqrt', '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', 'pipe:1']);
    if (buf) img = `data:image/png;base64,${buf.toString('base64')}`;
  }
  const r = { duration: info.duration, kind, img };
  stripCache.set(key, r);
  return r;
});

/* ---------- Icône dans la barre des menus (Mac) / zone de notification (Windows) ---------- */

let tray = null;
let quitting = false;
app.on('before-quit', () => { quitting = true; });

function showWindow() {
  if (!win || win.isDestroyed()) createWindow();
  else {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
}
const activeJobs = () => [...jobInfo.values()].filter((j) => ['preparing', 'running', 'processing', 'queued', 'paused'].includes(j.status));
function trayStatus() {
  const act = activeJobs();
  if (!act.length) return { line: 'Rien en cours', pct: null };
  const run = act.filter((j) => j.status !== 'queued' && j.status !== 'paused');
  const pct = run.length ? Math.round(run.reduce((s, j) => s + (j.percent || 0), 0) / run.length) : null;
  const n = act.length;
  return { line: `${n} ${n > 1 ? 'tâches' : 'tâche'} en cours${pct !== null ? ` · ${pct} %` : ''}`, pct };
}
const clipboardLink = () => {
  const t = clipboard.readText().trim();
  return /^https?:\/\/\S+$/i.test(t) && t.length < 2000 ? t : '';
};
function trayMenu() {
  const st = trayStatus();
  const link = clipboardLink();
  return Menu.buildFromTemplate([
    { label: st.line, enabled: false },
    { type: 'separator' },
    { label: 'Ouvrir Konvert', click: showWindow },
    {
      label: link ? 'Télécharger le lien copié' : 'Télécharger le lien copié (aucun lien copié)',
      enabled: !!link,
      click: () => {
        if (!win || win.isDestroyed()) createWindow();
        const go = () => send('tray:download', link);
        if (win.webContents.isLoading()) win.webContents.once('did-finish-load', () => setTimeout(go, 800));
        else go();
      },
    },
    { label: 'Ouvrir le dossier Konvert', click: () => { fs.mkdirSync(settings.outputDir, { recursive: true }); shell.openPath(settings.outputDir); } },
    { type: 'separator' },
    { label: 'Quitter Konvert', click: () => { quitting = true; app.quit(); } },
  ]);
}
function createTray() {
  if (tray || settings.tray === false) return;
  const file = path.join(__dirname, 'tray', IS_MAC ? 'trayTemplate.png' : 'tray.png');
  const img = nativeImage.createFromPath(file);
  if (IS_MAC) img.setTemplateImage(true);
  tray = new Tray(img);
  tray.setToolTip('Konvert');
  const pop = () => tray.popUpContextMenu(trayMenu());
  if (IS_MAC) tray.on('click', pop);
  else tray.on('click', showWindow);
  tray.on('right-click', pop);
  updateTray();
}
function destroyTray() {
  if (!tray) return;
  tray.destroy();
  tray = null;
}
function updateTray() {
  if (!tray) return;
  const st = trayStatus();
  tray.setToolTip(st.pct === null ? `Konvert · ${st.line}` : `Konvert · ${st.line}`);
  // Mac : le pourcentage s'affiche à côté de l'icône pendant le travail
  if (IS_MAC) tray.setTitle(st.pct !== null && activeJobs().length ? ` ${st.pct} %` : '', { fontType: 'monospacedDigit' });
}
ipcMain.handle('window:show', () => showWindow());

/* ---------- Sauvegarde ---------- */

const backupData = (reason, version = app.getVersion()) => ({ settings, library, version, reason });

// Au démarrage, avant tout le reste : une copie à chaque nouvelle version, puis une par jour
function autoBackup() {
  const now = app.getVersion();
  const isNew = settings.lastVersion !== now;
  const used = fs.existsSync(SETTINGS_FILE) || library.length > 0;
  let made = false;
  if (used) {
    if (isNew) made = !!backup.createBackup(BACKUP_DIR, backupData('update', settings.lastVersion || 'précédente'));
    else {
      const last = backup.listBackups(BACKUP_DIR)[0];
      if (!last || Date.now() - last.createdAt > 24 * 3600 * 1000) backup.createBackup(BACKUP_DIR, backupData('daily'));
    }
  }
  if (isNew) {
    settings.lastVersion = now;
    saveSettings();
  }
  return { updated: made, version: now };
}
let startupBackup = { updated: false };
let mediaCopy = null;

// Copie les vidéos et les sons dans le dossier choisi (disque externe, clé USB, iCloud…)
function runMediaCopy() {
  if (mediaCopy) return mediaCopy;
  const dir = settings.mediaBackupDir;
  mediaCopy = (async () => {
    // Le dossier choisi doit déjà exister : s'il a disparu, le disque est sûrement débranché
    if (!dir || !fs.existsSync(dir)) throw new Error('Dossier de sauvegarde introuvable. Le disque est peut-être débranché.');
    const r = await backup.copyMedia({ dir, library: [...library], json: backup.pack(backupData('manual')), onProgress: (p) => send('backup', p) });
    settings.mediaBackupAt = Date.now();
    saveSettings();
    return r;
  })().finally(() => { mediaCopy = null; });
  return mediaCopy;
}

async function applyBackup(data, mediaDir) {
  backup.createBackup(BACKUP_DIR, backupData('restore')); // pour pouvoir revenir en arrière
  const patch = { ...data.settings };
  if (patch.outputDir) {
    try { fs.mkdirSync(patch.outputDir, { recursive: true }); } catch { delete patch.outputDir; } // autre ordinateur
  }
  const oldAvatar = settings.profileAvatar;
  settings = { ...settings, ...patch, profileAvatar: data.avatar ? writeAvatar(data.avatar) : '' };
  if (oldAvatar && oldAvatar !== settings.profileAvatar) fs.rm(oldAvatar, { force: true }, () => {});
  let r = { library: data.library, recovered: 0, missing: data.library.filter((it) => !fs.existsSync(it.file)).length };
  if (mediaDir && fs.existsSync(mediaDir)) r = await backup.recoverMedia({ dir: mediaDir, library: data.library, outputDir: settings.outputDir });
  library = r.library;
  library.forEach((it) => allowFile(it.file));
  saveSettings();
  saveLibrary();
  return { ok: true, items: library.length, recovered: r.recovered, missing: r.missing };
}
const attempt = (fn) => async (...a) => {
  try {
    return await fn(...a);
  } catch (e) {
    return { error: e.message };
  }
};

/* ---------- IPC ---------- */

ipcMain.handle('settings:get', () => ({ ...settings, firstRun, appVersion: app.getVersion() }));

/* Version installée, et dernière version publiée (sans réponse de GitHub : on ne dit rien) */
const RELEASES = 'https://github.com/Tib688/konvert/releases/latest';
async function latestVersion() {
  const opts = () => ({ cache: 'no-store', headers: { 'User-Agent': 'Konvert' }, signal: AbortSignal.timeout(8000) });
  try {
    const res = await net.fetch('https://api.github.com/repos/Tib688/konvert/releases/latest', opts());
    const tag = res.ok && (await res.json()).tag_name;
    if (/^v?\d+\.\d+/.test(tag || '')) return tag.replace(/^v/, '');
  } catch { /* deuxième essai ci-dessous */ }
  // L'API limite le nombre de demandes par connexion : la page publique, elle, répond toujours
  try {
    const res = await fetch(RELEASES, { ...opts(), method: 'HEAD' }); // net.fetch ne donne pas l’adresse finale
    return (/\/tag\/v?(\d+\.\d+[\w.-]*)$/.exec(res.url) || [])[1] || null;
  } catch {
    return null;
  }
}
// Une version sort quelques minutes avant ses fichiers : elle n'est annoncée que si celui
// de cet ordinateur est déjà en ligne
async function isDownloadable(version) {
  const file = IS_MAC ? `Konvert-${version}-mac-${process.arch}.dmg` : `Konvert-Setup-${version}.exe`;
  try {
    const res = await fetch(`https://github.com/Tib688/konvert/releases/download/v${version}/${file}`, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(8000) });
    return res.status !== 404;
  } catch {
    return true; // dans le doute, mieux vaut prévenir
  }
}
// Une seule notification par version, pour ne pas insister
function notifyUpdate(version) {
  if (!settings.notify || settings.lastNotified === version || !Notification.isSupported()) return;
  settings.lastNotified = version;
  saveSettings();
  const n = new Notification({ title: 'Nouvelle mise à jour disponible', body: `Konvert ${version} est sorti. Clique pour le télécharger.` });
  n.on('click', () => shell.openExternal(RELEASES));
  n.show();
}
ipcMain.handle('app:version', async () => {
  const current = app.getVersion();
  let latest = await latestVersion();
  let newer = !!latest && isNewer(latest, current);
  if (newer && !(await isDownloadable(latest))) {
    latest = current;
    newer = false;
  }
  if (newer) notifyUpdate(latest);
  return { current, latest, newer };
});
ipcMain.handle('settings:set', (_e, patch) => {
  settings = { ...settings, ...patch };
  saveSettings();
  if ('tray' in patch) (patch.tray ? createTray : destroyTray)();
  return settings;
});
// Réglages d'un format, retenus pour la prochaine fois
ipcMain.handle('format:save', (_e, ctx, fmt, options) => {
  if (!formats.FORMATS[fmt] || !['dl', 'cv'].includes(ctx)) return;
  settings.formatOptions = { ...settings.formatOptions, [`${ctx}:${fmt}`]: formats.clean(fmt, ctx, options) };
  saveSettings();
});

ipcMain.handle('backup:status', () => ({
  list: backup.listBackups(BACKUP_DIR),
  startup: startupBackup,
  mediaDir: settings.mediaBackupDir,
  mediaAt: settings.mediaBackupAt,
  mediaBusy: !!mediaCopy,
}));
ipcMain.handle('backup:now', attempt(() => ({ id: backup.createBackup(BACKUP_DIR, backupData('manual')) })));
ipcMain.handle('backup:restore', attempt((_e, id) => {
  if (!backup.listBackups(BACKUP_DIR).some((b) => b.id === id)) throw new Error('Sauvegarde introuvable');
  return applyBackup(backup.readBackup(path.join(BACKUP_DIR, id)), settings.mediaBackupDir);
}));
ipcMain.handle('backup:export', attempt(async () => {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), 'Sauvegarde Konvert.json'), filters: [{ name: 'Sauvegarde Konvert', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return null;
  backup.writeSafe(r.filePath, backup.pack(backupData('export')));
  return { file: r.filePath };
}));
ipcMain.handle('backup:import', attempt(async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Sauvegarde Konvert', extensions: ['json'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  // Un fichier pris dans un dossier de sauvegarde complet permet aussi de retrouver les vidéos
  return applyBackup(backup.readBackup(r.filePaths[0]), path.dirname(r.filePaths[0]));
}));
ipcMain.handle('backup:mediaDir', attempt(async (_e, off) => {
  if (off) {
    settings.mediaBackupDir = '';
    saveSettings();
    return { dir: '' };
  }
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], buttonLabel: 'Sauvegarder ici' });
  if (r.canceled || !r.filePaths[0]) return null;
  // Toujours un sous-dossier à nous, pour ne rien mélanger avec les fichiers déjà présents
  const picked = r.filePaths[0];
  const dir = path.basename(picked) === 'Sauvegarde Konvert' ? picked : path.join(picked, 'Sauvegarde Konvert');
  fs.mkdirSync(dir, { recursive: true });
  settings.mediaBackupDir = dir;
  settings.mediaBackupAt = 0;
  saveSettings();
  return { dir };
}));
ipcMain.handle('backup:media', attempt(() => runMediaCopy()));

ipcMain.handle('dialog:folder', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], defaultPath: settings.outputDir });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('dialog:files', async () => {
  const r = await dialog.showOpenDialog(win, {
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Vidéos et audios', extensions: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v', 'flv', 'wmv', 'gif', 'mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'mpg', 'mpeg', '3gp', 'ts'] },
      { name: 'Tous les fichiers', extensions: ['*'] },
    ],
  });
  if (r.canceled) return [];
  r.filePaths.forEach(allowFile);
  return r.filePaths;
});
/* Profil : photo recadrée en carré 400×400 dans le dossier de l'app */
function profileView() {
  const a = settings.profileAvatar;
  const ok = a && fs.existsSync(a);
  if (ok) knownFiles.add(path.resolve(a));
  return { name: settings.profileName, handle: settings.profileHandle, bio: settings.profileBio, avatar: ok ? fileUrl(a) : null, role: role() };
}
ipcMain.handle('profile:get', () => profileView());
/* ---------- Panneau admin ---------- */

const DATA_DIR = app.getPath('userData');
function role() {
  // Le rôle du compte en ligne d'abord, puis l'ancien badge signé et les clés admin de cet ordinateur
  const r = account.accountRole();
  if (r) return r;
  if (readBadge(path.join(DATA_DIR, 'badge.json'))) return 'owner';
  return admin.current(DATA_DIR) ? 'admin' : null;
}
const only = (roles, fn) => attempt((...a) => {
  if (!roles.includes(role())) throw new Error('Réservé au panneau admin');
  return fn(...a);
});
let statsCache = null;
ipcMain.handle('admin:access', () => ({ id: admin.deviceId(DATA_DIR), role: role(), exp: (admin.current(DATA_DIR) || {}).exp || null }));
ipcMain.handle('admin:activate', attempt((_e, code) => admin.activate(DATA_DIR, code)));
ipcMain.handle('admin:stats', only(['owner', 'admin'], async (_e, force) => {
  if (!force && statsCache && Date.now() - statsCache.at < 5 * 60 * 1000) return statsCache;
  let res;
  try {
    res = await net.fetch('https://api.github.com/repos/Tib688/konvert/releases?per_page=100', { cache: 'no-store', headers: { 'User-Agent': 'Konvert' }, signal: AbortSignal.timeout(10000) });
  } catch {
    throw new Error('Impossible de charger les statistiques. Regarde ta connexion internet.');
  }
  if (!res.ok) throw new Error('GitHub ne répond pas pour le moment. Réessaie dans quelques minutes.');
  statsCache = { ...admin.stats(await res.json()), at: Date.now() };
  return statsCache;
}));
const adminList = () => ({ canGrant: !!admin.ownerKey(DATA_DIR), list: admin.listAdmins(DATA_DIR) });
ipcMain.handle('admin:list', only(['owner'], adminList));
ipcMain.handle('admin:grant', only(['owner'], (_e, { name, id, days } = {}) => {
  const clean = String(name || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 30);
  if (!clean) throw new Error('Donne un nom à cet admin');
  const g = admin.grant(DATA_DIR, { id, days: Number(days) });
  admin.saveAdmins(DATA_DIR, [{ name: clean, id: g.id, exp: g.exp, code: g.code }, ...admin.listAdmins(DATA_DIR).filter((a) => a.id !== g.id)]);
  return { ...adminList(), code: g.code };
}));
ipcMain.handle('admin:forget', only(['owner'], (_e, id) => {
  admin.saveAdmins(DATA_DIR, admin.listAdmins(DATA_DIR).filter((a) => a.id !== id));
  return adminList();
}));
ipcMain.handle('clipboard:write', (_e, text) => clipboard.writeText(String(text).slice(0, 2000)));

/* ---------- Compte ---------- */

account.init(app.getPath('userData'));
const avatarData = (f) => {
  try { return f && fs.existsSync(f) ? `data:image/jpeg;base64,${fs.readFileSync(f).toString('base64')}` : ''; } catch { return ''; }
};
// Le profil du compte devient le profil de l'app sur cet appareil
function applyAccountProfile(p) {
  if (!p) return;
  settings.profileName = p.name || p.pseudo || '';
  settings.profileHandle = p.pseudo || '';
  settings.profileBio = p.bio || '';
  const sig = crypto.createHash('sha1').update(p.avatar || '').digest('hex');
  if (sig !== settings.profileAvatarSig) {
    if (settings.profileAvatar) fs.rm(settings.profileAvatar, { force: true }, () => {});
    const m = /^data:image\/\w+;base64,(.+)$/.exec(p.avatar || '');
    settings.profileAvatar = m ? writeAvatar(Buffer.from(m[1], 'base64')) : '';
    settings.profileAvatarSig = sig;
  }
  saveSettings();
}
const accountView = () => ({ ...account.status(), profile: profileView() });
ipcMain.handle('konverto:publish', attempt(async (_e, d) => ({ ok: await account.publishLook(d || {}) })));
ipcMain.handle('konverto:lookup', attempt(async (_e, pseudo) => account.getLookByPseudo(pseudo)));
ipcMain.handle('announce:get', () => account.getAnnounce());
ipcMain.handle('announce:set', attempt(async (_e, text) => {
  if (role() !== 'owner') throw new Error('Réservé à l’owner');
  return { announce: await account.setAnnounce(text) };
}));
ipcMain.handle('report:send', attempt(async (_e, r) => {
  if (!/^https?:\/\//.test(r?.url || '')) throw new Error('Lien invalide');
  await account.sendReport({ url: r.url, error: r.error, version: app.getVersion(), os: IS_MAC ? 'Mac' : process.platform === 'win32' ? 'Windows' : 'Linux' });
  return { ok: true };
}));
ipcMain.handle('reports:list', attempt(async () => ({ reports: await account.listReports() })));
ipcMain.handle('reports:delete', attempt(async (_e, id) => { await account.deleteReport(id); return { ok: true }; }));
ipcMain.handle('account:status', () => accountView());
ipcMain.handle('account:refresh', attempt(async () => {
  const s = await account.refresh();
  if (s.user && settings.accountDirty) {
    // Profil changé sans Internet : on l'envoie maintenant
    await account.saveProfile({ pseudo: settings.profileHandle, name: settings.profileName, bio: settings.profileBio, avatar: avatarData(settings.profileAvatar) })
      .then(() => { settings.accountDirty = false; saveSettings(); }).catch(() => {});
  } else if (s.user) applyAccountProfile(s.user);
  return accountView();
}));
ipcMain.handle('account:signUp', attempt(async (_e, form) => {
  const s = await account.signUp({ ...form, name: settings.profileName });
  applyAccountProfile(s.user);
  return accountView();
}));
ipcMain.handle('account:signIn', attempt(async (_e, form) => {
  const s = await account.signIn(form);
  applyAccountProfile(s.user);
  return accountView();
}));
ipcMain.handle('account:signOut', () => {
  account.signOut();
  return accountView();
});
// Google et Discord : la page de connexion s'ouvre dans le navigateur
ipcMain.handle('account:google', attempt(async () => {
  const c = account.providerConfig();
  const s = await account.signInWithGoogle(await oauth.google({ clientId: c.googleClientId, server: c.authServer }));
  if (s.user && !s.needsProfile) applyAccountProfile(s.user);
  win?.focus();
  return accountView();
}));
ipcMain.handle('account:discord', attempt(async () => {
  const c = account.providerConfig();
  const s = await account.signInWithDiscord(await oauth.discord({ clientId: c.discordClientId, server: c.authServer }));
  if (s.user && !s.needsProfile) applyAccountProfile(s.user);
  win?.focus();
  return accountView();
}));
ipcMain.handle('account:cancel', () => oauth.cancel());
ipcMain.handle('account:complete', attempt(async (_e, form) => {
  const s = await account.completeProfile(form);
  applyAccountProfile(s.user);
  return accountView();
}));
// Photo du compte Google ou Discord, proposée comme photo de profil
ipcMain.handle('profile:fetchPhoto', async (_e, url) => {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' || !/(^|\.)(googleusercontent\.com|discordapp\.com)$/.test(u.hostname)) return null;
  try {
    const res = await fetch(u, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    const src = path.join(app.getPath('temp'), `konvert-photo-${Date.now()}`);
    fs.writeFileSync(src, Buffer.from(await res.arrayBuffer()));
    const out = path.join(app.getPath('userData'), `avatar-${Date.now()}.jpg`);
    const ok = await new Promise((resolve) => {
      const p = spawn(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-i', src, '-frames:v', '1', '-vf', "crop='min(iw,ih)':'min(iw,ih)',scale=400:400", '-q:v', '3', out]);
      p.on('close', (c) => resolve(c === 0 && fs.existsSync(out)));
      p.on('error', () => resolve(false));
    });
    fs.rm(src, { force: true }, () => {});
    if (!ok) return null;
    pendingAvatars.add(out);
    knownFiles.add(out);
    return { path: out, url: fileUrl(out) };
  } catch {
    return null;
  }
});
ipcMain.handle('account:reset', attempt((_e, email) => account.resetPassword(email)));
ipcMain.handle('account:pseudo', attempt((_e, pseudo) => account.checkPseudoFree(pseudo)));

ipcMain.handle('profile:save', async (_e, p) => {
  const before = JSON.stringify([settings.profileName, settings.profileHandle, settings.profileBio, settings.profileAvatar]);
  const clip = (v, n) => String(v || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, n);
  const handle = clip(p.handle, 24).toLowerCase().replace(/[^a-z0-9._]/g, '');
  // Connecté : le compte passe d'abord (le pseudo doit être libre), sans Internet on l'enverra plus tard
  if (account.status().user) {
    const avatar = p.avatar === null ? '' : typeof p.avatar === 'string' && pendingAvatars.has(p.avatar) ? avatarData(p.avatar) : undefined;
    try {
      const s = await account.saveProfile({ pseudo: handle, name: clip(p.name, 30), bio: clip(p.bio, 80), avatar });
      settings.profileAvatarSig = crypto.createHash('sha1').update(s.user.avatar || '').digest('hex');
      settings.accountDirty = false;
    } catch (e) {
      if (e.code !== 'OFFLINE') return { ...profileView(), error: e.message };
      settings.accountDirty = true;
    }
  }
  settings.profileName = clip(p.name, 30);
  settings.profileHandle = handle;
  settings.profileBio = clip(p.bio, 80);
  if (p.avatar === null && settings.profileAvatar) {
    fs.rm(settings.profileAvatar, { force: true }, () => {});
    settings.profileAvatar = '';
  } else if (typeof p.avatar === 'string' && pendingAvatars.has(p.avatar)) {
    if (settings.profileAvatar && settings.profileAvatar !== p.avatar) fs.rm(settings.profileAvatar, { force: true }, () => {});
    settings.profileAvatar = p.avatar;
  }
  saveSettings();
  // Le pseudo et la photo sont copiés tout de suite, sans attendre la sauvegarde du jour
  let saved = true;
  if (before !== JSON.stringify([settings.profileName, settings.profileHandle, settings.profileBio, settings.profileAvatar])) {
    try { backup.createBackup(BACKUP_DIR, backupData('profile')); } catch { saved = false; }
  }
  return { ...profileView(), saved };
});
// Choix d'une photo : renvoie un aperçu, enregistré seulement avec « Enregistrer »
const pendingAvatars = new Set();
ipcMain.handle('profile:pickPhoto', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'bmp', 'avif'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  const out = path.join(app.getPath('userData'), `avatar-${Date.now()}.jpg`);
  const ok = await new Promise((resolve) => {
    const p = spawn(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-i', r.filePaths[0], '-frames:v', '1',
      '-vf', "crop='min(iw,ih)':'min(iw,ih)',scale=400:400", '-q:v', '3', out]);
    p.on('close', (c) => resolve(c === 0 && fs.existsSync(out)));
    p.on('error', () => resolve(false));
  });
  if (!ok) return { error: 'Cette image ne peut pas être utilisée' };
  pendingAvatars.add(out);
  knownFiles.add(out);
  return { path: out, url: fileUrl(out) };
});
let cleanupResult = Promise.resolve([]);
ipcMain.handle('cleanup:result', () => cleanupResult);
ipcMain.handle('clipboard:read', () => clipboard.readText());

// Fichiers choisis ou déposés par l'utilisateur : autorisés pour l'aperçu
ipcMain.handle('media:allow', (_e, paths) => { (paths || []).forEach(allowFile); });
ipcMain.handle('media:thumb', (_e, p) => thumbFor(p));
ipcMain.handle('media:url', (_e, p) => {
  if (!p || !knownFiles.has(path.resolve(p)) || !fs.existsSync(p)) return null;
  return { url: fileUrl(p), kind: mediaKind(p) };
});

// Renommer un fichier produit par l'app, dans son dossier, en gardant l'extension
ipcMain.handle('file:rename', (_e, p, newName) => {
  const abs = path.resolve(p || '');
  if (!knownFiles.has(abs)) return { error: 'Ce fichier ne peut pas être renommé ici' };
  if (!fs.existsSync(abs)) return { error: 'Fichier introuvable : il a peut-être été déplacé ou supprimé.' };
  const base = cleanName(newName);
  if (!base) return { error: 'Le nom est vide' };
  const { dir, ext, name } = path.parse(abs);
  if (base === name) return { path: abs };
  const target = path.join(dir, base + ext);
  if (fs.existsSync(target)) return { error: 'Un fichier porte déjà ce nom' };
  try {
    fs.renameSync(abs, target);
  } catch (e) {
    return { error: `Renommage impossible : ${e.message}` };
  }
  knownFiles.delete(abs);
  knownFiles.add(target);
  library = library.map((it) => (it.file === abs ? { ...it, file: target, title: base } : it));
  saveLibrary();
  return { path: target };
});

// Glisser un fichier terminé vers le Bureau, un mail, une messagerie…
ipcMain.on('file:drag', async (e, p) => {
  const abs = path.resolve(p || '');
  if (!knownFiles.has(abs) || !fs.existsSync(abs)) return;
  const icon = await app.getFileIcon(abs, { size: 'normal' });
  e.sender.startDrag({ file: abs, icon });
});

ipcMain.handle('library:list', () => libraryView());
ipcMain.handle('library:add', (_e, item) => {
  const abs = path.resolve(item?.file || '');
  if (!knownFiles.has(abs)) return libraryView();
  if (!library.some((it) => it.file === abs)) {
    library.unshift({
      id: crypto.randomUUID(),
      file: abs,
      title: String(item.title || path.parse(abs).name).slice(0, 300),
      format: path.extname(abs).slice(1).toLowerCase(),
      thumbnail: /^https:/.test(item.thumbnail || '') ? item.thumbnail : null,
      sourceUrl: /^https?:/.test(item.sourceUrl || '') ? item.sourceUrl : null,
      savedAt: Date.now(),
    });
    saveLibrary();
  }
  return libraryView();
});
ipcMain.handle('library:fav', (_e, id) => {
  const it = library.find((x) => x.id === id);
  if (it) { it.fav = !it.fav; saveLibrary(); }
  return libraryView();
});
ipcMain.handle('stats:get', () => settings.myStats || {});
ipcMain.handle('library:remove', (_e, id) => {
  library = library.filter((it) => it.id !== id);
  saveLibrary();
  return libraryView();
});
ipcMain.handle('link:open', (_e, url) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); });
ipcMain.handle('shell:showItem', (_e, p) => {
  if (!p || !fs.existsSync(p)) return 'Fichier introuvable : il a peut-être été déplacé ou supprimé.';
  shell.showItemInFolder(p);
  return '';
});
ipcMain.handle('shell:openPath', async (_e, p) => {
  if (!p || !fs.existsSync(p)) return 'Fichier introuvable : il a peut-être été déplacé ou supprimé.';
  return shell.openPath(p);
});
// Le dossier n'existe pas tant qu'aucun téléchargement n'a eu lieu : on le crée avant de l'ouvrir
ipcMain.handle('shell:openOutput', () => {
  fs.mkdirSync(settings.outputDir, { recursive: true });
  return shell.openPath(settings.outputDir);
});
ipcMain.handle('download:start', (_e, o) => startDownload(o));
ipcMain.handle('convert:start', (_e, o) => startConvert(o));
ipcMain.handle('job:pause', (_e, id) => {
  const child = jobs.get(id);
  if (child && !child.cancelled) { child.paused = true; killTree(child); }
});
ipcMain.handle('job:resume', (_e, id) => {
  const go = resumers.get(id);
  resumers.delete(id);
  if (go) go();
});
ipcMain.handle('playlist:list', attempt((_e, url) => playlistEntries(String(url || ''))));
ipcMain.handle('job:cancel', (_e, id) => {
  const child = jobs.get(id);
  // En pause ou dans la file : on l'annule sans attendre
  if (resumers.delete(id)) return send('job', { id, status: 'cancelled' });
  const queued = waiting.findIndex((w) => w.id === id);
  if (queued >= 0) { const [w] = waiting.splice(queued, 1); cancelledEarly.add(id); running += 1; w.resolve(); return; }
  if (child) {
    child.cancelled = true;
    killTree(child);
  } else {
    // Encore en préparation (installation du moteur) : on l'annule dès maintenant
    cancelledEarly.add(id);
    send('job', { id, status: 'cancelled' });
  }
});
ipcMain.handle('ytdlp:status', async () => {
  try {
    await ensureYtDlp();
    return { ok: true, version: await ytdlpVersion() };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});
ipcMain.handle('ytdlp:update', async () => {
  try {
    if (!fs.existsSync(YTDLP)) await downloadYtDlp();
    else await updateYtDlp();
    return { ok: true, version: await ytdlpVersion() };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});

app.whenReady().then(() => {
  protocol.handle('kfile', (req) => {
    let p;
    try {
      p = Buffer.from(new URL(req.url).pathname.slice(1), 'base64url').toString();
    } catch {
      return new Response('', { status: 400 });
    }
    if (!knownFiles.has(path.resolve(p)) || !fs.existsSync(p)) return new Response('', { status: 404 });
    // Lecture par morceaux (Range) : indispensable pour avancer dans une vidéo ou un son
    const size = fs.statSync(p).size;
    const type = MIME[path.extname(p).slice(1).toLowerCase()] || 'application/octet-stream';
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
    if (!m) {
      return new Response(Readable.toWeb(fs.createReadStream(p)), { status: 200, headers: { 'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes' } });
    }
    let start = m[1] ? +m[1] : Math.max(0, size - +m[2]);
    let end = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
    if (start >= size || start > end) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    return new Response(Readable.toWeb(fs.createReadStream(p, { start, end })), {
      status: 206,
      headers: { 'Content-Type': type, 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes' },
    });
  });
  // La sauvegarde passe avant tout : rien n'est nettoyé ni modifié avant elle
  try {
    startupBackup = autoBackup();
  } catch (e) {
    startupBackup = { updated: false, error: e.message };
  }
  createWindow();
  createTray();
  if (settings.mediaBackupDir && (startupBackup.updated || Date.now() - settings.mediaBackupAt > 24 * 3600 * 1000)) runMediaCopy().catch(() => {});
  // Anciennes versions de Konvert → corbeille (résultat affiché par l'interface)
  cleanupResult = cleanOldVersions({ app, shell, appId: 'app.konvert.desktop' }).catch(() => []);
  app.on('activate', () => showWindow());
});

app.on('window-all-closed', () => {
  for (const child of jobs.values()) killTree(child);
  if (!IS_MAC) app.quit();
});
