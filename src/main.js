const { app, BrowserWindow, ipcMain, dialog, shell, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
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
const DEFAULT_SETTINGS = {
  outputDir: path.join(app.getPath('downloads'), 'Konvert'),
  convertNextToSource: true,
  cookiesBrowser: '',
  lastYtdlpUpdate: 0,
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
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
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
  if (!res.ok) throw new Error(`Téléchargement de yt-dlp impossible (HTTP ${res.status})`);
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
    '-o', o.playlist ? '%(playlist_title|)s/%(title).150B [%(id)s].%(ext)s' : '%(title).150B [%(id)s].%(ext)s',
    o.playlist ? '--yes-playlist' : '--no-playlist',
  ];
  if (settings.cookiesBrowser) args.push('--cookies-from-browser', settings.cookiesBrowser);
  if (o.metadata) args.push('--embed-metadata');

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
  const base = path.parse(o.input).name;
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
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('clipboard:read', () => clipboard.readText());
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
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  for (const child of jobs.values()) killTree(child);
  if (!IS_MAC) app.quit();
});
