const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, protocol, net, Notification } = require('electron');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { cleanOldVersions } = require('./cleanup');
const { buildConvertArgs } = require('./convert-args');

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
};

let win;
let settings = loadSettings();
const jobs = new Map(); // id -> ChildProcess
const cancelledEarly = new Set(); // annulés avant le lancement du processus
let jobCounter = 0;

function loadSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings() {
  fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true });
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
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
  if (p.status === 'done' && prev.status !== 'done') notifyDone(cur);
  if (['done', 'error', 'cancelled'].includes(p.status)) setTimeout(() => { jobInfo.delete(p.id); updateProgressBar(); }, 0);
  updateProgressBar();
}
function updateProgressBar() {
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
  n.on('click', () => { if (win) { win.show(); win.focus(); } });
  n.show();
}

/* ---------- Bibliothèque (Profil) ---------- */

function loadLibrary() {
  try {
    const items = JSON.parse(fs.readFileSync(LIBRARY_FILE, 'utf8'));
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}
let library = loadLibrary();
library.forEach((it) => allowFile(it.file));
function saveLibrary() {
  fs.mkdirSync(path.dirname(LIBRARY_FILE), { recursive: true });
  fs.writeFileSync(LIBRARY_FILE, JSON.stringify(library, null, 2));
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

function createWindow() {
  win = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 1000,
    minHeight: 640,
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

function uniquePath(dir, base, ext) {
  let candidate = path.join(dir, `${base}.${ext}`);
  for (let i = 1; fs.existsSync(candidate); i++) candidate = path.join(dir, `${base} (${i}).${ext}`);
  return candidate;
}

function lastErrorLine(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const err = [...lines].reverse().find((l) => /error/i.test(l));
  return (err || lines.pop() || 'Erreur inconnue').replace(/^ERROR:\s*/, '').slice(0, 400);
}

/* ---------- Téléchargement depuis une URL ---------- */

const AUDIO_FORMATS = ['mp3', 'm4a', 'wav', 'flac', 'opus'];

function buildDownloadArgs(o) {
  const args = [
    '--newline', '--progress', '--no-simulate', '--no-mtime',
    '--progress-template', 'download:PROG|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s',
    '--print', 'before_dl:META|%(title)s|%(thumbnail)s',
    '--print', 'after_move:FILE|%(filepath)s',
    '--ffmpeg-location', FFMPEG,
    '--js-runtimes', `node:${process.execPath}`,
    '-P', settings.outputDir,
    '-o', o.playlist ? '%(playlist_title|)s/%(title).150B [%(id)s].%(ext)s'
      : cleanName(o.filename) ? `${cleanName(o.filename).replace(/%/g, '%%')}.%(ext)s` : '%(title).150B [%(id)s].%(ext)s',
    o.playlist ? '--yes-playlist' : '--no-playlist',
  ];
  if (settings.cookiesBrowser) args.push('--cookies-from-browser', settings.cookiesBrowser);
  if (o.metadata) args.push('--embed-metadata');
  // Ne garder qu'un passage de la vidéo, par exemple 1:20 à 2:05
  const from = (o.clipStart || '').trim();
  const to = (o.clipEnd || '').trim();
  if (from || to) args.push('--download-sections', `*${from || '0'}-${to || 'inf'}`, '--force-keyframes-at-cuts');

  if (AUDIO_FORMATS.includes(o.format)) {
    args.push('-f', 'ba/b', '-x', '--audio-format', o.format);
    if (o.format === 'mp3' || o.format === 'm4a' || o.format === 'opus') {
      args.push('--audio-quality', o.audioQuality || '0');
    }
    if (o.metadata && (o.format === 'mp3' || o.format === 'm4a')) args.push('--embed-thumbnail');
  } else {
    // Vidéo MP4
    const noWm = o.noWatermark ? '[format_note!*=?watermark]' : '';
    args.push('-f', noWm ? `bv*${noWm}+ba/b${noWm}/bv*+ba/b` : 'bv*+ba/b');
    const sort = [];
    if (o.quality && o.quality !== 'best') sort.push(`res:${o.quality}`);
    if (o.compat) sort.push('vcodec:h264', 'acodec:aac');
    sort.push('ext:mp4:m4a');
    args.push('-S', sort.join(','), '--merge-output-format', 'mp4', '--remux-video', 'mp4');
    if (o.subtitles) args.push('--write-subs', '--sub-langs', 'fr.*,en.*', '--embed-subs', '--compat-options', 'no-keep-subs');
    if (o.metadata) args.push('--embed-thumbnail');
  }
  args.push('--', o.url);
  return args;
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
  fs.mkdirSync(settings.outputDir, { recursive: true });

  const child = spawn(YTDLP, buildDownloadArgs(o), { env: childEnv() });
  jobs.set(id, child);
  let stderr = '';
  let lastFile = null;
  let buffer = '';
  send('job', { id, status: 'running', percent: 0 });

  child.stdout.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop();
    for (const line of lines) {
      if (line.startsWith('PROG|')) {
        const [, pct, speed, eta] = line.split('|');
        const percent = parseFloat(pct);
        send('job', { id, status: 'running', percent: isNaN(percent) ? undefined : percent, speed: speed.trim(), eta: eta.trim() });
      } else if (line.startsWith('META|')) {
        const [, title, thumb] = line.split('|');
        send('job', { id, title, thumbnail: thumb && thumb !== 'NA' ? thumb : null, percent: 0 });
      } else if (line.startsWith('FILE|')) {
        lastFile = line.slice(5);
        send('job', { id, file: lastFile });
      } else if (/\[(ExtractAudio|Merger|VideoRemuxer|EmbedThumbnail|Metadata|FFmpeg)/.test(line)) {
        send('job', { id, status: 'processing' });
      }
    }
  });
  child.stderr.on('data', (d) => {
    const s = d.toString('utf8');
    stderr += s;
    if (/\[(ExtractAudio|Merger|VideoRemuxer|EmbedThumbnail)/.test(s)) send('job', { id, status: 'processing' });
  });
  child.on('error', (e) => send('job', { id, status: 'error', error: e.message }));
  child.on('close', (code) => {
    const cancelled = child.cancelled;
    jobs.delete(id);
    if (cancelled) send('job', { id, status: 'cancelled' });
    else if (code === 0) send('job', { id, status: 'done', percent: 100, file: lastFile });
    else send('job', { id, status: 'error', error: friendlyError(lastErrorLine(stderr)) });
  });
  return id;
}

function friendlyError(msg) {
  if (/login|cookies|sign in|private|rate-limit/i.test(msg)) {
    return msg + ' — Astuce : dans Réglages, active « Utiliser les cookies du navigateur » (connecté au site).';
  }
  if (/Unsupported URL/i.test(msg)) return 'Ce lien n’est pas pris en charge.';
  return msg;
}

/* ---------- Conversion de fichiers locaux (ffmpeg) ---------- */

function startConvert(o) {
  const id = newJobId();
  const base = cleanName(o.filename) || path.parse(o.input).name;
  allowFile(o.input);
  const dir = settings.convertNextToSource ? path.dirname(o.input) : settings.outputDir;
  fs.mkdirSync(dir, { recursive: true });
  const output = uniquePath(dir, base, o.format);
  send('job', { id, kind: 'convert', status: 'running', title: path.basename(o.input), format: o.format, percent: 0, source: o });

  let built;
  try {
    built = buildConvertArgs(o, output);
  } catch (e) {
    send('job', { id, status: 'error', error: e.message });
    return id;
  }

  const child = spawn(FFMPEG, built.args);
  jobs.set(id, child);
  let duration = null;
  let stderr = '';
  let lastSent = 0;

  child.stderr.on('data', (d) => {
    const s = d.toString();
    stderr = (stderr + s).slice(-8000);
    if (duration === null) {
      const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
      if (m) {
        duration = +m[1] * 3600 + +m[2] * 60 + +m[3];
        if (built.end) duration = Math.min(duration, built.end);
        if (built.start) duration = Math.max(0.01, duration - built.start);
      }
    }
  });
  child.stdout.on('data', (d) => {
    const m = /out_time_us=(\d+)/g;
    let match, us = null;
    while ((match = m.exec(d.toString()))) us = +match[1];
    if (us !== null && duration && Date.now() - lastSent > 120) {
      lastSent = Date.now();
      send('job', { id, percent: Math.min(99.5, (us / 1e6 / duration) * 100) });
    }
  });
  child.on('error', (e) => send('job', { id, status: 'error', error: e.message }));
  child.on('close', (code) => {
    const cancelled = child.cancelled;
    jobs.delete(id);
    if (cancelled) {
      fs.rm(output, { force: true }, () => {});
      send('job', { id, status: 'cancelled' });
    } else if (code === 0) send('job', { id, status: 'done', percent: 100, file: output });
    else {
      fs.rm(output, { force: true }, () => {});
      send('job', { id, status: 'error', error: lastErrorLine(stderr) });
    }
  });
  return id;
}

/* ---------- IPC ---------- */

ipcMain.handle('settings:get', () => settings);
ipcMain.handle('settings:set', (_e, patch) => {
  settings = { ...settings, ...patch };
  saveSettings();
  return settings;
});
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
  return { name: settings.profileName, handle: settings.profileHandle, bio: settings.profileBio, avatar: ok ? fileUrl(a) : null };
}
ipcMain.handle('profile:get', () => profileView());
ipcMain.handle('profile:save', (_e, p) => {
  const clip = (v, n) => String(v || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, n);
  settings.profileName = clip(p.name, 30);
  settings.profileHandle = clip(p.handle, 24).toLowerCase().replace(/[^a-z0-9._]/g, '');
  settings.profileBio = clip(p.bio, 80);
  if (p.avatar === null && settings.profileAvatar) {
    fs.rm(settings.profileAvatar, { force: true }, () => {});
    settings.profileAvatar = '';
  } else if (typeof p.avatar === 'string' && pendingAvatars.has(p.avatar)) {
    if (settings.profileAvatar && settings.profileAvatar !== p.avatar) fs.rm(settings.profileAvatar, { force: true }, () => {});
    settings.profileAvatar = p.avatar;
  }
  saveSettings();
  return profileView();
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
ipcMain.handle('job:cancel', (_e, id) => {
  const child = jobs.get(id);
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
    // Les en-têtes (Range) sont transmis pour pouvoir avancer dans une vidéo
    return net.fetch(pathToFileURL(p).toString(), { headers: req.headers, bypassCustomProtocolHandlers: true });
  });
  createWindow();
  // Anciennes versions de Konvert → corbeille (résultat affiché par l'interface)
  cleanupResult = cleanOldVersions({ app, shell, appId: 'app.konvert.desktop' }).catch(() => []);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  for (const child of jobs.values()) killTree(child);
  if (!IS_MAC) app.quit();
});
