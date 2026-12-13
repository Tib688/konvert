const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const api = window.api;

/* ---------- Navigation ---------- */

function showTab(name) {
  $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  $$('.panel').forEach((p) => p.classList.toggle('hidden', p.id !== `tab-${name}`));
  if (name === 'download') $('#url').focus();
}
$$('.nav-item').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

function segmented(container, onChange) {
  const buttons = [...container.querySelectorAll('button')];
  buttons.forEach((b) =>
    b.addEventListener('click', () => {
      buttons.forEach((x) => x.classList.toggle('on', x === b));
      onChange(b.dataset.v);
    })
  );
  return () => buttons.find((b) => b.classList.contains('on')).dataset.v;
}

/* ---------- Téléchargement ---------- */

const PLATFORMS = [
  { re: /(youtube\.com|youtu\.be)/i, name: 'YouTube', color: '#ff0033' },
  { re: /tiktok\.com/i, name: 'TikTok', color: '#111' },
  { re: /(twitter\.com|x\.com)/i, name: 'X', color: '#222' },
  { re: /instagram\.com/i, name: 'Instagram', color: '#d62976' },
  { re: /(facebook\.com|fb\.watch)/i, name: 'Facebook', color: '#1877f2' },
  { re: /reddit\.com|redd\.it/i, name: 'Reddit', color: '#ff4500' },
  { re: /vimeo\.com/i, name: 'Vimeo', color: '#1ab7ea' },
  { re: /soundcloud\.com/i, name: 'SoundCloud', color: '#ff5500' },
  { re: /twitch\.tv/i, name: 'Twitch', color: '#9146ff' },
  { re: /dailymotion\.com|dai\.ly/i, name: 'Dailymotion', color: '#0066dc' },
  { re: /pinterest\./i, name: 'Pinterest', color: '#e60023' },
  { re: /snapchat\.com/i, name: 'Snapchat', color: '#c9b800' },
  { re: /threads\.(net|com)/i, name: 'Threads', color: '#222' },
  { re: /bilibili\.com/i, name: 'Bilibili', color: '#00a1d6' },
];

const urlInput = $('#url');
const getDlFormat = segmented($('#dl-format'), updateDownloadOptions);

function parseUrls(text) {
  return text.split(/\s+/).map((s) => s.trim()).filter((s) => /^https?:\/\/\S+\.\S+/i.test(s));
}

function updateDownloadOptions() {
  const fmt = getDlFormat();
  const isVideo = fmt === 'mp4';
  $('#video-quality-group').classList.toggle('hidden', !isVideo);
  $('#audio-quality-group').classList.toggle('hidden', fmt !== 'mp3' && fmt !== 'm4a');
  $('#compat-toggle').classList.toggle('hidden', !isVideo);

  const urls = parseUrls(urlInput.value);
  const platform = urls.length ? PLATFORMS.find((p) => p.re.test(urls[0])) : null;
  const badge = $('#platform-badge');
  badge.classList.toggle('hidden', !platform);
  if (platform) {
    badge.textContent = urls.length > 1 ? `${platform.name} +${urls.length - 1}` : platform.name;
    badge.style.background = platform.color;
  }
  $('#nowm-toggle').classList.toggle('hidden', !urls.some((u) => /tiktok\.com/i.test(u)) || !isVideo);
}

urlInput.addEventListener('input', updateDownloadOptions);
urlInput.addEventListener('keydown', (e) => e.key === 'Enter' && startDownloads());
$('#paste').addEventListener('click', async () => {
  urlInput.value = (await api.readClipboard()).trim();
  updateDownloadOptions();
  urlInput.focus();
});
$('#download-btn').addEventListener('click', startDownloads);

function startDownloads() {
  const urls = parseUrls(urlInput.value);
  if (!urls.length) {
    urlInput.focus();
    urlInput.parentElement.animate(
      [{ transform: 'translateX(0)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(0)' }],
      { duration: 220 }
    );
    return;
  }
  const fmt = getDlFormat();
  for (const url of urls) {
    api.download({
      url,
      format: fmt,
      quality: $('#dl-quality').value,
      audioQuality: $('#dl-audio-quality').value,
      noWatermark: /tiktok\.com/i.test(url) && $('#dl-nowm').checked,
      compat: $('#dl-compat').checked,
      metadata: $('#dl-meta').checked,
      playlist: $('#dl-playlist').checked,
    });
  }
  urlInput.value = '';
  updateDownloadOptions();
}

/* ---------- Conversion ---------- */

let files = [];
const VIDEO_OUT = ['mp4', 'mov', 'webm', 'mkv', 'avi'];
const ANIMATED_OUT = ['gif', 'webp'];
const IMAGE_OUT = ['jpg', 'png'];

let cvFormat = 'gif';
$$('#cv-format button').forEach((b) =>
  b.addEventListener('click', () => {
    $$('#cv-format button').forEach((x) => x.classList.toggle('on', x === b));
    cvFormat = b.dataset.v;
    updateConvertOptions();
  })
);

function updateConvertOptions() {
  const visual = [...VIDEO_OUT, ...ANIMATED_OUT, ...IMAGE_OUT].includes(cvFormat);
  $$('[data-for="visual"]').forEach((el) => el.classList.toggle('hidden', !visual));
  $$('[data-for="animated"]').forEach((el) => el.classList.toggle('hidden', !ANIMATED_OUT.includes(cvFormat)));
  $$('[data-for="video"]').forEach((el) => el.classList.toggle('hidden', !VIDEO_OUT.includes(cvFormat)));
  $$('[data-for="timed"]').forEach((el) => el.classList.toggle('hidden', IMAGE_OUT.includes(cvFormat)));
  $('#cv-start-label').textContent = IMAGE_OUT.includes(cvFormat) ? 'Instant de la capture' : 'Début';
  $('#cv-width').placeholder = ANIMATED_OUT.includes(cvFormat) ? '480' : 'Originale';
  $('#convert-btn').disabled = files.length === 0;
  $('#convert-btn').textContent = files.length > 1 ? `Convertir ${files.length} fichiers en ${cvFormat.toUpperCase()}` : `Convertir en ${cvFormat.toUpperCase()}`;
}

function addFiles(paths) {
  for (const p of paths) if (p && !files.includes(p)) files.push(p);
  renderFiles();
}

function renderFiles() {
  const list = $('#file-list');
  list.replaceChildren(
    ...files.map((p, i) => {
      const chip = document.createElement('div');
      chip.className = 'file-chip';
      const name = document.createElement('span');
      name.textContent = p.split(/[\\/]/).pop();
      name.title = p;
      const rm = document.createElement('button');
      rm.textContent = '×';
      rm.title = 'Retirer';
      rm.onclick = () => {
        files.splice(i, 1);
        renderFiles();
      };
      chip.append(name, rm);
      return chip;
    })
  );
  updateConvertOptions();
}

const dropzone = $('#dropzone');
dropzone.addEventListener('click', async () => addFiles(await api.chooseFiles()));
dropzone.addEventListener('keydown', async (e) => {
  if (e.key === 'Enter' || e.key === ' ') addFiles(await api.chooseFiles());
});

// Glisser-déposer n'importe où dans la fenêtre
const overlay = $('#drop-overlay');
let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  if (!e.dataTransfer.types.includes('Files')) return;
  dragDepth++;
  overlay.classList.remove('hidden');
});
window.addEventListener('dragleave', () => {
  if (--dragDepth <= 0) {
    dragDepth = 0;
    overlay.classList.add('hidden');
  }
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  overlay.classList.add('hidden');
  const dropped = [...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean);
  if (dropped.length) {
    addFiles(dropped);
    showTab('convert');
  } else {
    // Un lien glissé depuis le navigateur
    const text = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
    if (parseUrls(text || '').length) {
      urlInput.value = text.trim();
      showTab('download');
      updateDownloadOptions();
    }
  }
});

$('#convert-btn').addEventListener('click', () => {
  for (const input of files) {
    api.convert({
      input,
      format: cvFormat,
      quality: $('#cv-quality').value,
      width: $('#cv-width').value,
      fps: $('#cv-fps').value,
      start: $('#cv-start').value,
      end: $('#cv-end').value,
      mute: $('#cv-mute').checked,
    });
  }
  files = [];
  renderFiles();
});

/* ---------- File d'activité ---------- */

const jobEls = new Map();
const jobState = new Map();
const STATUS_TEXT = {
  preparing: 'Préparation…',
  running: 'En cours…',
  processing: 'Finalisation (conversion)…',
  done: 'Terminé',
  error: 'Erreur',
  cancelled: 'Annulé',
};

const ICONS = {
  cancel: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  folder: '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10-6.5z"/></svg>',
};

function iconButton(icon, title, onClick) {
  const b = document.createElement('button');
  b.className = 'icon-btn';
  b.title = title;
  b.innerHTML = ICONS[icon];
  b.onclick = onClick;
  return b;
}

function createJobEl(id) {
  const el = document.createElement('div');
  el.className = 'job indeterminate';
  el.innerHTML = `
    <div class="thumb"></div>
    <div class="job-main">
      <div class="job-title"><span class="t"></span><span class="badge"></span></div>
      <div class="job-sub"></div>
      <div class="bar"><i></i></div>
    </div>
    <div class="job-actions"></div>`;
  $('#jobs').prepend(el);
  $('#empty').classList.add('hidden');
  jobEls.set(id, el);
  return el;
}

function renderJob(id) {
  const s = jobState.get(id);
  const el = jobEls.get(id) || createJobEl(id);
  el.querySelector('.t').textContent = s.title || '';
  el.querySelector('.badge').textContent = (s.format || '').toUpperCase();

  const thumb = el.querySelector('.thumb');
  if (s.thumbnail && thumb.dataset.src !== s.thumbnail) {
    thumb.dataset.src = s.thumbnail;
    thumb.textContent = '';
    thumb.style.backgroundImage = `url("${s.thumbnail.replace(/"/g, '%22')}")`;
  } else if (!s.thumbnail) {
    thumb.textContent = (s.format || '').toUpperCase();
  }

  const known = typeof s.percent === 'number' && s.percent > 0;
  const active = ['preparing', 'running', 'processing'].includes(s.status);
  el.classList.toggle('indeterminate', active && (!known || s.status === 'processing'));
  el.classList.toggle('done', s.status === 'done');
  el.classList.toggle('error', s.status === 'error');
  el.querySelector('.bar i').style.width = `${s.status === 'error' || s.status === 'cancelled' ? 100 : s.percent || 0}%`;

  const sub = el.querySelector('.job-sub');
  sub.classList.toggle('err', s.status === 'error');
  if (s.status === 'error') sub.textContent = s.error || 'Erreur';
  else if (s.status === 'running' && known) {
    const parts = [`${s.percent.toFixed(1)} %`];
    if (s.speed && s.speed !== 'N/A' && s.speed !== 'Unknown') parts.push(s.speed);
    if (s.eta && s.eta !== 'N/A' && s.eta !== 'Unknown') parts.push(`reste ${s.eta}`);
    sub.textContent = parts.join(' · ');
  } else if (s.status === 'done' && s.file) sub.textContent = s.file;
  else sub.textContent = STATUS_TEXT[s.status] || '';

  const actions = el.querySelector('.job-actions');
  const key = `${s.status}|${!!s.file}`;
  if (actions.dataset.key !== key) {
    actions.dataset.key = key;
    actions.replaceChildren();
    if (active) actions.append(iconButton('cancel', 'Annuler', () => api.cancel(id)));
    if (s.status === 'done' && s.file) {
      actions.append(iconButton('play', 'Ouvrir', () => api.openPath(s.file)));
      actions.append(iconButton('folder', 'Afficher dans le dossier', () => api.showItem(s.file)));
    }
  }
  updateEngineStatus();
}

api.onJob((data) => {
  jobState.set(data.id, { ...(jobState.get(data.id) || {}), ...data });
  renderJob(data.id);
});

$('#clear-done').addEventListener('click', () => {
  for (const [id, s] of jobState) {
    if (['done', 'error', 'cancelled'].includes(s.status)) {
      jobEls.get(id)?.remove();
      jobEls.delete(id);
      jobState.delete(id);
    }
  }
  $('#empty').classList.toggle('hidden', jobState.size > 0);
});

function updateEngineStatus() {
  const running = [...jobState.values()].filter((s) => ['preparing', 'running', 'processing'].includes(s.status)).length;
  $('.dot').classList.toggle('busy', running > 0);
  $('#engine-status').textContent = running ? `${running} tâche${running > 1 ? 's' : ''} en cours` : 'Moteur prêt';
}

/* ---------- Installation de yt-dlp ---------- */

api.onSetup((s) => {
  const banner = $('#setup-banner');
  banner.classList.toggle('hidden', s.state !== 'downloading');
  if (s.state === 'downloading') $('#setup-bar').style.width = `${s.percent || 0}%`;
  if (s.state === 'ready') refreshYtdlpVersion();
});

async function refreshYtdlpVersion() {
  const r = await api.ytdlpStatus();
  $('#ytdlp-version').textContent = r.ok ? `Version ${r.version}` : `Indisponible : ${r.error}`;
  $('.dot').classList.toggle('bad', !r.ok);
  if (!r.ok) $('#engine-status').textContent = 'Moteur indisponible';
}

$('#update-ytdlp').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  btn.textContent = 'Mise à jour…';
  const r = await api.ytdlpUpdate();
  $('#ytdlp-version').textContent = r.ok ? `Version ${r.version} (à jour)` : `Échec : ${r.error}`;
  btn.disabled = false;
  btn.textContent = 'Mettre à jour';
});

/* ---------- Réglages ---------- */

async function loadSettings() {
  const s = await api.getSettings();
  $('#out-dir').textContent = s.outputDir;
  $('#set-next').checked = s.convertNextToSource;
  $('#set-cookies').value = s.cookiesBrowser || '';
}

$('#change-out').addEventListener('click', async () => {
  const dir = await api.chooseFolder();
  if (dir) {
    await api.setSettings({ outputDir: dir });
    loadSettings();
  }
});
$('#open-out').addEventListener('click', async () => api.openPath((await api.getSettings()).outputDir));
$('#set-next').addEventListener('change', (e) => api.setSettings({ convertNextToSource: e.target.checked }));
$('#set-cookies').addEventListener('change', (e) => api.setSettings({ cookiesBrowser: e.target.value }));

/* ---------- Démarrage ---------- */

// Raccourci : coller un lien n'importe où ouvre l'onglet Télécharger
document.addEventListener('paste', (e) => {
  if (document.activeElement?.tagName === 'INPUT') return;
  const text = e.clipboardData.getData('text');
  if (parseUrls(text).length) {
    showTab('download');
    urlInput.value = text.trim();
    updateDownloadOptions();
  }
});

loadSettings();
updateDownloadOptions();
updateConvertOptions();
refreshYtdlpVersion();
urlInput.focus();
