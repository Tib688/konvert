(() => {
  const k = window.konvert;
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const IS_MAC = k.platform === 'darwin';

  document.body.classList.add(`platform-${k.platform}`);
  $$('.nav-item kbd').forEach((el) => (el.textContent = el.textContent.replace('⌘', IS_MAC ? '⌘' : 'Ctrl ')));

  const icon = (name, cls = 'ic') => `<svg class="${cls}"><use href="#i-${name}"/></svg>`;

  /* ---------- Notifications ---------- */

  function toast(message, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = icon(type === 'err' ? 'alert' : type === 'ok' ? 'check' : 'spark', 'ic sm');
    el.append(message);
    $('#toasts').append(el);
    setTimeout(() => {
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 180);
    }, type === 'err' ? 4200 : 2400);
  }

  // Les actions qui renvoient un message d'erreur (ouvrir un fichier…) l'affichent ici
  async function run(promise) {
    const err = await promise;
    if (typeof err === 'string' && err) toast(err, 'err');
  }

  /* ---------- Navigation ---------- */

  let currentView = 'download';

  function moveIndicator() {
    const active = $(`.nav-item[data-view="${currentView}"]`);
    $('.nav-indicator').style.transform = `translateY(${active.offsetTop}px)`;
  }

  function showView(name, { animate = true } = {}) {
    if (name === currentView) return;
    currentView = name;
    $$('.nav-item').forEach((b) => (b.dataset.view === name ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    $$('.view').forEach((v) => {
      const on = v.dataset.view === name;
      v.hidden = !on;
      v.classList.remove('entering');
      if (on && animate) {
        void v.offsetWidth; // relance l'animation d'entrée
        v.classList.add('entering');
      }
    });
    $('.content').scrollTop = 0;
    moveIndicator();
    if (name === 'download') $('#url').focus();
  }

  $$('.nav-item').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
  // Raccourcis clavier : pas d'animation, on bascule instantanément
  document.addEventListener('keydown', (e) => {
    if (!(IS_MAC ? e.metaKey : e.ctrlKey)) return;
    const view = { 1: 'download', 2: 'convert', 3: 'settings' }[e.key];
    if (view) {
      e.preventDefault();
      showView(view, { animate: false });
    }
  });

  /* ---------- Télécharger ---------- */

  const PLATFORMS = [
    { re: /(youtube\.com|youtu\.be)/i, name: 'YouTube', color: '#ff3b3b' },
    { re: /tiktok\.com/i, name: 'TikTok', color: '#25f4ee' },
    { re: /(twitter\.com|\/\/(www\.)?x\.com)/i, name: 'X', color: '#e7e9ea' },
    { re: /instagram\.com/i, name: 'Instagram', color: '#e1306c' },
    { re: /(facebook\.com|fb\.watch)/i, name: 'Facebook', color: '#1877f2' },
    { re: /reddit\.com|redd\.it/i, name: 'Reddit', color: '#ff4500' },
    { re: /vimeo\.com/i, name: 'Vimeo', color: '#1ab7ea' },
    { re: /soundcloud\.com/i, name: 'SoundCloud', color: '#ff7700' },
    { re: /twitch\.tv/i, name: 'Twitch', color: '#9146ff' },
    { re: /dailymotion\.com|dai\.ly/i, name: 'Dailymotion', color: '#0a84ff' },
    { re: /pinterest\./i, name: 'Pinterest', color: '#e60023' },
    { re: /snapchat\.com/i, name: 'Snapchat', color: '#fffc00' },
    { re: /threads\.(net|com)/i, name: 'Threads', color: '#e7e9ea' },
    { re: /bilibili\.com/i, name: 'Bilibili', color: '#00a1d6' },
  ];
  const DEFAULT_HINT = 'Astuce : colle un lien n’importe où dans la fenêtre, il atterrit ici.';

  const urlInput = $('#url');
  let dlFormat = 'mp4';
  let badgeToken = 0;

  $$('#dl-format .format-card').forEach((card) =>
    card.addEventListener('click', () => {
      dlFormat = card.dataset.v;
      $$('#dl-format .format-card').forEach((c) => c.setAttribute('aria-checked', String(c === card)));
      updateDownloadOptions();
    })
  );

  const parseUrls = (text) => (text || '').split(/\s+/).map((s) => s.trim()).filter((s) => /^https?:\/\/\S+\.\S+/i.test(s));
  const isTikTok = (u) => /tiktok\.com/i.test(u);

  function updateDownloadOptions() {
    const isVideo = dlFormat === 'mp4';
    $('#video-quality-row').hidden = !isVideo;
    $('#audio-quality-row').hidden = !(dlFormat === 'mp3' || dlFormat === 'm4a');
    $('#compat-row').hidden = !isVideo;
    $('#nowm-row').hidden = !isVideo;

    const urls = parseUrls(urlInput.value);
    const platform = urls.length ? PLATFORMS.find((p) => p.re.test(urls[0])) : null;
    const badge = $('#platform-badge');
    if (platform) {
      const label = urls.length > 1 ? `${platform.name} +${urls.length - 1}` : platform.name;
      if (badge.hidden || badge.textContent !== label) {
        badge.hidden = true; // ré-affiché juste après pour rejouer l'apparition
        badge.textContent = label;
        badge.style.setProperty('--dot', platform.color);
        const token = ++badgeToken;
        requestAnimationFrame(() => token === badgeToken && (badge.hidden = false));
      }
    } else {
      badgeToken++;
      badge.hidden = true;
    }

    const hint = $('#composer-hint');
    if (urls.length > 1) hint.innerHTML = `<b>${urls.length} liens</b> seront téléchargés en ${dlFormat.toUpperCase()}.`;
    else if (urls.some(isTikTok) && isVideo) hint.innerHTML = $('#dl-nowm').checked ? '<b>TikTok</b> : la version sans filigrane sera choisie si elle existe.' : '<b>TikTok</b> : filigrane conservé (option désactivée).';
    else if (urls.length) hint.innerHTML = `Prêt : <b>Entrée</b> pour lancer le téléchargement en ${dlFormat.toUpperCase()}.`;
    else hint.textContent = DEFAULT_HINT;
  }

  urlInput.addEventListener('input', updateDownloadOptions);
  urlInput.addEventListener('keydown', (e) => e.key === 'Enter' && startDownloads());
  $('#dl-nowm').addEventListener('change', updateDownloadOptions);

  $('#paste').addEventListener('click', async () => {
    const text = (await k.readClipboard()).trim();
    if (!parseUrls(text).length) {
      toast('Le presse-papiers ne contient pas de lien.', 'err');
      return;
    }
    urlInput.value = text;
    updateDownloadOptions();
    urlInput.focus();
  });
  $('#download-btn').addEventListener('click', startDownloads);

  function startDownloads() {
    const urls = parseUrls(urlInput.value);
    if (!urls.length) {
      const c = $('#composer');
      c.classList.remove('shake');
      void c.offsetWidth;
      c.classList.add('shake');
      urlInput.focus();
      toast(urlInput.value.trim() ? 'Ce texte ne ressemble pas à un lien.' : 'Colle d’abord un lien.', 'err');
      return;
    }
    for (const url of urls) {
      k.download({
        url,
        format: dlFormat,
        quality: $('#dl-quality').value,
        audioQuality: $('#dl-audio-quality').value,
        noWatermark: isTikTok(url) && $('#dl-nowm').checked,
        compat: $('#dl-compat').checked,
        metadata: $('#dl-meta').checked,
        playlist: $('#dl-playlist').checked,
      });
    }
    urlInput.value = '';
    updateDownloadOptions();
  }

  /* ---------- Convertir ---------- */

  let files = [];
  let cvFormat = 'gif';
  const VIDEO_OUT = ['mp4', 'mov', 'webm', 'mkv', 'avi'];
  const ANIMATED_OUT = ['gif', 'webp'];
  const IMAGE_OUT = ['jpg', 'png'];

  $$('#cv-format .chips button').forEach((b) =>
    b.addEventListener('click', () => {
      cvFormat = b.dataset.v;
      $$('#cv-format .chips button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      updateConvertOptions();
    })
  );

  function updateConvertOptions() {
    const visual = [...VIDEO_OUT, ...ANIMATED_OUT, ...IMAGE_OUT].includes(cvFormat);
    $$('[data-for="visual"]').forEach((el) => (el.hidden = !visual));
    $$('[data-for="animated"]').forEach((el) => (el.hidden = !ANIMATED_OUT.includes(cvFormat)));
    $$('[data-for="video"]').forEach((el) => (el.hidden = !VIDEO_OUT.includes(cvFormat)));
    $$('[data-for="timed"]').forEach((el) => (el.hidden = IMAGE_OUT.includes(cvFormat)));
    $('#cv-start-label').textContent = IMAGE_OUT.includes(cvFormat) ? 'Instant capturé' : 'Début';
    $('#cv-width').placeholder = ANIMATED_OUT.includes(cvFormat) ? '480' : 'Originale';

    const n = files.length;
    const fmt = cvFormat.toUpperCase();
    $('#convert-btn').disabled = n === 0;
    $('#convert-label').textContent = n > 1 ? `Convertir ${n} fichiers en ${fmt}` : `Convertir en ${fmt}`;
    $('#convert-hint').textContent = n ? `${n} fichier${n > 1 ? 's' : ''} prêt${n > 1 ? 's' : ''}.` : 'Ajoute au moins un fichier pour commencer.';
  }

  function addFiles(paths) {
    const before = files.length;
    for (const p of paths) if (p && !files.includes(p)) files.push(p);
    renderFiles();
    if (files.length > before) showView('convert');
  }

  function renderFiles() {
    const list = $('#file-list');
    const existing = new Map($$('.file-row', list).map((li) => [li.dataset.path, li]));
    for (const p of files) {
      if (existing.has(p)) {
        existing.delete(p);
        continue;
      }
      const li = document.createElement('li');
      li.className = 'file-row';
      li.dataset.path = p;
      const name = p.split(/[\\/]/).pop();
      const ext = name.includes('.') ? name.split('.').pop().toUpperCase() : '';
      li.innerHTML = `${icon('file', 'ic sm')}<span class="name"></span><span class="ext"></span><button class="icon-btn" title="Retirer">${icon('x', 'ic sm')}</button>`;
      $('.name', li).textContent = name;
      $('.name', li).title = p;
      $('.ext', li).textContent = ext;
      $('.ext', li).hidden = !ext;
      $('button', li).addEventListener('click', () => {
        files = files.filter((f) => f !== p);
        renderFiles();
      });
      list.append(li);
    }
    // Les fichiers retirés sortent en douceur
    for (const li of existing.values()) {
      li.classList.add('leaving');
      setTimeout(() => li.remove(), 180);
    }
    updateConvertOptions();
  }

  $('#dropzone').addEventListener('click', async () => addFiles(await k.chooseFiles()));

  $('#convert-btn').addEventListener('click', () => {
    if (!files.length) return;
    for (const input of files) {
      k.convert({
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
    toast(`${files.length > 1 ? `${files.length} conversions lancées` : 'Conversion lancée'} en ${cvFormat.toUpperCase()}.`);
    files = [];
    renderFiles();
  });

  /* ---------- Glisser-déposer n'importe où ---------- */

  const overlay = $('#drop-overlay');
  let dragDepth = 0;
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    dragDepth++;
    overlay.classList.add('show');
    $('#dropzone').classList.add('over');
  });
  window.addEventListener('dragleave', (e) => {
    if (!hasFiles(e)) return;
    if (--dragDepth <= 0) {
      dragDepth = 0;
      overlay.classList.remove('show');
      $('#dropzone').classList.remove('over');
    }
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    overlay.classList.remove('show');
    $('#dropzone').classList.remove('over');
    const dropped = [...e.dataTransfer.files].map((f) => k.pathForFile(f)).filter(Boolean);
    if (dropped.length) {
      addFiles(dropped);
      return;
    }
    // Un lien glissé depuis le navigateur
    const text = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
    if (parseUrls(text).length) {
      urlInput.value = text.trim();
      showView('download');
      updateDownloadOptions();
    }
  });

  /* ---------- Activité ---------- */

  const jobEls = new Map();
  const jobState = new Map();
  const ACTIVE = ['preparing', 'running', 'processing'];
  const FINISHED = ['done', 'error', 'cancelled'];
  const FORMAT_ICON = { mp4: 'film', mov: 'film', webm: 'film', mkv: 'film', avi: 'film', gif: 'spark', webp: 'spark', jpg: 'image', png: 'image' };
  const STATUS_TEXT = { preparing: 'Préparation…', running: 'En cours…', processing: 'Finalisation…', done: 'Terminé', error: 'Échec', cancelled: 'Annulé' };

  function createJobEl(id) {
    const li = document.createElement('li');
    li.className = 'job';
    li.innerHTML = `
      <div class="job-top">
        <div class="thumb"></div>
        <div class="job-info">
          <div class="job-title"></div>
          <div class="job-meta"><span class="status-icon">${icon('check')}</span><span class="badge"></span><span class="meta-text num"></span></div>
        </div>
        <div class="job-actions"></div>
      </div>
      <div class="job-error" hidden></div>
      <div class="bar"><i></i></div>`;
    $('#jobs').prepend(li);
    jobEls.set(id, li);
    return li;
  }

  function renderJob(id) {
    const s = jobState.get(id);
    const el = jobEls.get(id) || createJobEl(id);
    const fmt = (s.format || '').toLowerCase();
    const shortTitle = s.kind === 'download' && s.title === s.source?.url ? s.title.replace(/^https?:\/\/(www\.)?/, '') : s.title;
    $('.job-title', el).textContent = shortTitle || '';
    $('.job-title', el).title = s.title || '';
    $('.badge', el).textContent = fmt.toUpperCase();

    const thumb = $('.thumb', el);
    if (s.thumbnail && thumb.dataset.src !== s.thumbnail) {
      thumb.dataset.src = s.thumbnail;
      const img = new Image();
      img.onload = () => img.classList.add('loaded');
      img.src = s.thumbnail;
      thumb.append(img);
    } else if (!thumb.dataset.icon) {
      thumb.dataset.icon = '1';
      thumb.insertAdjacentHTML('afterbegin', icon(FORMAT_ICON[fmt] || 'music'));
    }

    const known = typeof s.percent === 'number' && s.percent > 0;
    const active = ACTIVE.includes(s.status);
    el.className = `job ${s.status || ''}${active && (!known || s.status === 'processing') ? ' indeterminate' : ''}`;
    $('.bar i', el).style.transform = active && known && s.status !== 'processing' ? `scaleX(${Math.min(1, s.percent / 100)})` : '';

    let meta = STATUS_TEXT[s.status] || '';
    if (s.status === 'running' && known) {
      const parts = [`${s.percent.toFixed(0)}\u00a0%`];
      if (s.speed && !/N\/A|Unknown/.test(s.speed)) parts.push(s.speed.replace('MiB', ' Mo').replace('KiB', ' Ko'));
      if (s.eta && !/N\/A|Unknown/.test(s.eta)) parts.push(`reste ${s.eta}`);
      meta = parts.join(' · ');
    } else if (s.status === 'done' && s.file) meta = s.file.split(/[\\/]/).pop();
    $('.meta-text', el).textContent = meta;
    $('.meta-text', el).title = s.file || '';

    const errEl = $('.job-error', el);
    errEl.hidden = s.status !== 'error';
    if (s.status === 'error') errEl.textContent = s.error || 'Erreur inconnue';

    const actions = $('.job-actions', el);
    const key = `${s.status}|${!!s.file}`;
    if (actions.dataset.key !== key) {
      actions.dataset.key = key;
      actions.replaceChildren();
      const add = (name, title, fn) => {
        const b = document.createElement('button');
        b.className = 'icon-btn';
        b.title = title;
        b.innerHTML = icon(name, 'ic sm');
        b.addEventListener('click', fn);
        actions.append(b);
      };
      if (active) add('x', 'Annuler', () => k.cancel(id));
      if (s.status === 'done' && s.file) {
        add('play', 'Ouvrir', () => run(k.openPath(s.file)));
        add('folder', 'Afficher dans le dossier', () => run(k.showItem(s.file)));
      }
      if ((s.status === 'error' || s.status === 'cancelled') && s.source) {
        add('retry', 'Réessayer', () => {
          removeJob(id);
          s.kind === 'convert' ? k.convert(s.source) : k.download(s.source);
        });
      }
    }
    refreshCounters();
  }

  function removeJob(id) {
    const el = jobEls.get(id);
    jobEls.delete(id);
    jobState.delete(id);
    if (el) {
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 200);
    }
    refreshCounters();
  }

  k.onJob((data) => {
    const prev = jobState.get(data.id);
    jobState.set(data.id, { ...(prev || {}), ...data });
    renderJob(data.id);
    if (data.status === 'done' && prev?.status !== 'done') toast(`${prev?.kind === 'convert' ? 'Conversion' : 'Téléchargement'} terminé.`, 'ok');
  });

  $('#clear-done').addEventListener('click', () => {
    for (const [id, s] of jobState) if (FINISHED.includes(s.status)) removeJob(id);
  });

  function refreshCounters() {
    const all = [...jobState.values()];
    const running = all.filter((s) => ACTIVE.includes(s.status)).length;
    $('#empty').hidden = all.length > 0;
    $('#jobs').hidden = all.length === 0;
    $('#clear-done').disabled = !all.some((s) => FINISHED.includes(s.status));
    $('#count').hidden = running === 0;
    $('#count').textContent = running;
    const engine = $('#engine');
    if (!engine.classList.contains('bad')) {
      engine.classList.toggle('busy', running > 0);
      $('#engine-title').textContent = running ? `${running} tâche${running > 1 ? 's' : ''} en cours` : 'Moteur prêt';
    }
  }

  /* ---------- Moteur yt-dlp ---------- */

  k.onSetup((s) => {
    $('#setup-banner').hidden = s.state !== 'downloading';
    if (s.state === 'downloading') {
      $('#setup-bar').style.transform = `scaleX(${(s.percent || 0) / 100})`;
      $('#setup-pct').textContent = `${Math.round(s.percent || 0)}\u00a0%`;
    }
    if (s.state === 'ready') refreshEngine();
  });

  async function refreshEngine() {
    const r = await k.ytdlpStatus();
    const engine = $('#engine');
    engine.classList.toggle('bad', !r.ok);
    $('#ytdlp-version').textContent = r.ok ? `Version ${r.version} · mise à jour automatique chaque jour` : `Indisponible : ${r.error}`;
    $('#engine-sub').textContent = r.ok ? `yt-dlp ${r.version}` : 'Vérifie ta connexion';
    if (!r.ok) $('#engine-title').textContent = 'Moteur indisponible';
    else refreshCounters();
  }

  $('#update-ytdlp').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    $('span', btn).textContent = 'Mise à jour…';
    const r = await k.ytdlpUpdate();
    btn.disabled = false;
    $('span', btn).textContent = 'Mettre à jour';
    if (r.ok) {
      $('#ytdlp-version').textContent = `Version ${r.version} · à jour`;
      $('#engine-sub').textContent = `yt-dlp ${r.version}`;
      $('#engine').classList.remove('bad');
      toast('Moteur à jour.', 'ok');
    } else toast(`Mise à jour impossible : ${r.error}`, 'err');
  });

  /* ---------- Réglages ---------- */

  async function loadSettings() {
    const s = await k.getSettings();
    $('#out-dir').textContent = s.outputDir;
    $('#set-next').checked = s.convertNextToSource;
    $('#set-cookies').value = s.cookiesBrowser || '';
  }

  $('#change-out').addEventListener('click', async () => {
    const dir = await k.chooseFolder();
    if (!dir) return;
    await k.setSettings({ outputDir: dir });
    await loadSettings();
    toast('Dossier mis à jour.', 'ok');
  });
  $('#open-out').addEventListener('click', () => run(k.openOutput()));
  $('#open-out-2').addEventListener('click', () => run(k.openOutput()));
  $('#set-next').addEventListener('change', (e) => k.setSettings({ convertNextToSource: e.target.checked }));
  $('#set-cookies').addEventListener('change', (e) => {
    k.setSettings({ cookiesBrowser: e.target.value });
    if (e.target.value) toast(`Cookies de ${e.target.selectedOptions[0].textContent} utilisés pour les prochains téléchargements.`);
  });

  /* ---------- Démarrage ---------- */

  // Coller un lien n'importe où l'envoie dans le champ de téléchargement
  document.addEventListener('paste', (e) => {
    if (document.activeElement?.tagName === 'INPUT') return;
    const text = e.clipboardData.getData('text');
    if (parseUrls(text).length) {
      showView('download');
      urlInput.value = text.trim();
      updateDownloadOptions();
    }
  });

  window.addEventListener('resize', moveIndicator);
  moveIndicator();
  loadSettings();
  updateDownloadOptions();
  updateConvertOptions();
  refreshCounters();
  refreshEngine();
  urlInput.focus();
})();
