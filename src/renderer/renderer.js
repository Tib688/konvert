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
    el.innerHTML = icon(type === 'err' ? 'alert' : type === 'ok' ? 'check' : 'check', 'ic sm');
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
    if (name === 'profile') renderLibrary();
  }

  $$('.nav-item').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
  // Raccourcis clavier : pas d'animation, on bascule instantanément
  document.addEventListener('keydown', (e) => {
    if (!(IS_MAC ? e.metaKey : e.ctrlKey)) return;
    const view = { 1: 'download', 2: 'convert', 3: 'profile', 4: 'settings' }[e.key];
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
  const DEFAULT_HINT = 'Un lien collé n’importe où dans la fenêtre arrive ici';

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
    $('#subs-row').hidden = !isVideo;
    $('#dl-name-ext').textContent = `.${dlFormat}`;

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

    $('#dl-name-hint').textContent = urls.length > 1 ? 'Numéroté pour chaque lien : nom 1, nom 2…' : 'Vide : le titre de la vidéo';
    const hint = $('#composer-hint');
    if (urls.length > 1) hint.innerHTML = `<b>${urls.length} liens</b>, enregistrés en .${dlFormat}`;
    else if (urls.some(isTikTok) && isVideo) hint.innerHTML = $('#dl-nowm').checked ? '<b>TikTok</b>, version sans filigrane si elle existe' : '<b>TikTok</b>, filigrane conservé';
    else if (urls.length) hint.innerHTML = `<b>Entrée</b> pour enregistrer en .${dlFormat}`;
    else hint.textContent = DEFAULT_HINT;
  }

  urlInput.addEventListener('input', updateDownloadOptions);
  urlInput.addEventListener('keydown', (e) => e.key === 'Enter' && startDownloads());
  $('#dl-nowm').addEventListener('change', updateDownloadOptions);

  $('#paste').addEventListener('click', async () => {
    const text = (await k.readClipboard()).trim();
    if (!parseUrls(text).length) {
      toast('Aucun lien dans le presse-papiers', 'err');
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
      toast(urlInput.value.trim() ? 'Ce texte n’est pas un lien' : 'Colle d’abord un lien', 'err');
      return;
    }
    const baseName = $('#dl-name').value.trim();
    urls.forEach((url, i) => {
      k.download({
        url,
        filename: baseName ? (urls.length > 1 ? `${baseName} ${i + 1}` : baseName) : '',
        clipStart: $('#dl-from').value,
        clipEnd: $('#dl-to').value,
        subtitles: dlFormat === 'mp4' && $('#dl-subs').checked,
        format: dlFormat,
        quality: $('#dl-quality').value,
        audioQuality: $('#dl-audio-quality').value,
        noWatermark: isTikTok(url) && $('#dl-nowm').checked,
        compat: $('#dl-compat').checked,
        metadata: $('#dl-meta').checked,
        playlist: $('#dl-playlist').checked,
      });
    });
    urlInput.value = '';
    $('#dl-name').value = '';
    $('#dl-from').value = '';
    $('#dl-to').value = '';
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
    $('#cv-name-ext').textContent = `.${cvFormat}`;
    $('#cv-name').placeholder = files.length > 1 ? 'Nom 1, nom 2…' : 'Nom d’origine';

    const n = files.length;
    $('#convert-btn').disabled = n === 0;
    $('#convert-label').textContent = n > 1 ? `Convertir ${n} fichiers en .${cvFormat}` : `Convertir en .${cvFormat}`;
    $('#convert-hint').textContent = n ? `${n} fichier${n > 1 ? 's' : ''} prêt${n > 1 ? 's' : ''}` : 'Aucun fichier pour l’instant';
  }

  function addFiles(paths) {
    const before = files.length;
    for (const p of paths) if (p && !files.includes(p)) files.push(p);
    k.allowMedia(paths);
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
      const ext = name.includes('.') ? '.' + name.split('.').pop().toLowerCase() : '';
      li.innerHTML = `<span class="fthumb">${icon('file', 'ic sm')}</span><span class="name"></span><span class="ext"></span><button class="icon-btn" title="Retirer">${icon('x', 'ic sm')}</button>`;
      $('.name', li).textContent = name;
      $('.name', li).title = p;
      $('.ext', li).textContent = ext;
      $('.ext', li).hidden = !ext;
      $('button', li).addEventListener('click', () => {
        files = files.filter((f) => f !== p);
        renderFiles();
      });
      list.append(li);
      k.thumb(p).then((url) => {
        if (!url) return;
        const img = new Image();
        img.src = url;
        $('.fthumb', li).replaceChildren(img);
      });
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
    const baseName = $('#cv-name').value.trim();
    files.forEach((input, i) => {
      k.convert({
        input,
        filename: baseName ? (files.length > 1 ? `${baseName} ${i + 1}` : baseName) : '',
        format: cvFormat,
        quality: $('#cv-quality').value,
        width: $('#cv-width').value,
        fps: $('#cv-fps').value,
        start: $('#cv-start').value,
        end: $('#cv-end').value,
        mute: $('#cv-mute').checked,
      });
    });
    $('#cv-name').value = '';
    toast(`${files.length > 1 ? `${files.length} conversions lancées` : 'Conversion lancée'} en .${cvFormat}`);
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
  const FORMAT_ICON = { mp4: 'film', mov: 'film', webm: 'film', mkv: 'film', avi: 'film', gif: 'image', webp: 'image', jpg: 'image', png: 'image' };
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
    if (!el.querySelector('.job-title-input')) $('.job-title', el).textContent = s.status === 'done' && s.file ? baseName(s.file) : shortTitle || '';
    $('.job-title', el).title = s.title || '';
    $('.badge', el).textContent = fmt ? `.${fmt}` : '';

    const thumb = $('.thumb', el);
    // Fichier terminé sans miniature en ligne : on la fabrique (un GIF reste animé)
    if (s.status === 'done' && s.file && !s.thumbAsked && (!s.thumbnail || s.kind === 'convert')) {
      s.thumbAsked = true;
      k.thumb(s.file).then((url) => {
        if (url && jobState.get(id) === s) {
          s.thumbnail = url;
          renderJob(id);
        }
      });
    }
    thumb.classList.toggle('clickable', s.status === 'done' && !!s.file);
    if (s.thumbnail && thumb.dataset.src !== s.thumbnail) {
      thumb.querySelector('img')?.remove();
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
    }
    $('.meta-text', el).textContent = s.status === 'done' ? '' : meta;
    $('.meta-text', el).title = s.file || '';

    const errEl = $('.job-error', el);
    errEl.hidden = s.status !== 'error';
    if (s.status === 'error') errEl.textContent = s.error || 'Erreur inconnue';

    const actions = $('.job-actions', el);
    el.draggable = s.status === 'done' && !!s.file;
    const kept = library.some((it) => it.file === s.file);
    const key = `${s.status}|${s.file}|${kept}`;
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
        return b;
      };
      if (active) add('x', 'Annuler', () => k.cancel(id));
      if (s.status === 'done' && s.file) {
        add('pencil', 'Renommer', () => startRename(id));
        add('bookmark', kept ? 'Dans la bibliothèque' : 'Garder dans la bibliothèque', () => keep(s)).classList.toggle('on', kept);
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

  const baseName = (p) => p.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');

  // Clic sur la miniature : aperçu. Glisser la carte : le fichier part vers le Bureau, un mail…
  $('#jobs').addEventListener('click', (e) => {
    const t = e.target.closest('.thumb.clickable');
    if (!t) return;
    const id = [...jobEls].find(([, li]) => li.contains(t))?.[0];
    const s = jobState.get(id);
    if (s?.file) openPreview({ file: s.file, title: s.title, thumbnail: s.thumbnail, sourceUrl: s.source?.url });
  });
  $('#jobs').addEventListener('dragstart', (e) => {
    const li = e.target.closest('.job');
    const id = [...jobEls].find(([, el]) => el === li)?.[0];
    const s = jobState.get(id);
    e.preventDefault();
    if (s?.status === 'done' && s.file) k.startDrag(s.file);
  });

  function startRename(id) {
    const s = jobState.get(id);
    const el = jobEls.get(id);
    const titleEl = $('.job-title', el);
    const input = document.createElement('input');
    input.className = 'job-title-input';
    input.value = baseName(s.file);
    input.spellcheck = false;
    titleEl.replaceChildren(input);
    input.focus();
    input.select();
    let done = false;
    const finish = async (save) => {
      if (done) return;
      done = true;
      if (save && input.value.trim() && input.value.trim() !== baseName(s.file)) {
        const r = await k.rename(s.file, input.value);
        if (r.error) toast(r.error, 'err');
        else {
          await refreshLibrary();
          s.file = r.path;
          toast('Fichier renommé', 'ok');
        }
      }
      titleEl.replaceChildren();
      renderJob(id);
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
  }

  async function keep(item) {
    if (library.some((it) => it.file === item.file)) {
      showView('profile');
      return;
    }
    library = await k.libraryAdd({ file: item.file, title: item.title, thumbnail: /^https:/.test(item.thumbnail || '') ? item.thumbnail : null, sourceUrl: item.source?.url || item.sourceUrl });
    toast('Gardé dans la bibliothèque', 'ok');
    afterLibraryChange();
  }

  k.onJob((data) => {
    const prev = jobState.get(data.id);
    jobState.set(data.id, { ...(prev || {}), ...data });
    renderJob(data.id);
    if (data.status === 'done' && prev?.status !== 'done') toast(`${prev?.kind === 'convert' ? 'Conversion' : 'Téléchargement'} terminé`, 'ok');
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

  /* ---------- Aperçu ---------- */

  let previewItem = null;
  async function openPreview(item) {
    const media = await k.mediaUrl(item.file);
    if (!media) {
      toast('Fichier introuvable : il a peut-être été déplacé ou supprimé.', 'err');
      return;
    }
    previewItem = item;
    const box = $('#preview-media');
    box.replaceChildren();
    if (media.kind === 'image') {
      const img = new Image();
      img.src = media.url; // un GIF s'anime tout seul
      box.append(img);
    } else if (media.kind === 'video') {
      const v = document.createElement('video');
      v.src = media.url;
      v.controls = true;
      v.autoplay = true;
      v.playsInline = true;
      box.append(v);
    } else {
      const wrap = document.createElement('div');
      wrap.className = 'audio';
      const cover = item.thumbnail || (await k.thumb(item.file));
      if (cover) {
        const img = new Image();
        img.src = cover;
        wrap.append(img);
      } else wrap.insertAdjacentHTML('beforeend', `<span class="cover">${icon('music', 'ic lg')}</span>`);
      const a = document.createElement('audio');
      a.src = media.url;
      a.controls = true;
      a.autoplay = true;
      wrap.append(a);
      box.append(wrap);
    }
    $('#preview-name').value = baseName(item.file);
    $('#preview-ext').textContent = '.' + item.file.split('.').pop().toLowerCase();
    updatePreviewKeep();
    const p = $('#preview');
    p.classList.remove('leaving');
    p.hidden = false;
  }
  function updatePreviewKeep() {
    const kept = previewItem && library.some((it) => it.file === previewItem.file);
    $('#preview-keep').classList.toggle('on', !!kept);
    $('#preview-keep').title = kept ? 'Dans la bibliothèque' : 'Garder dans la bibliothèque';
  }
  function closePreview() {
    const p = $('#preview');
    if (p.hidden) return;
    p.querySelectorAll('video, audio').forEach((m) => m.pause());
    p.classList.add('leaving');
    setTimeout(() => {
      p.hidden = true;
      $('#preview-media').replaceChildren();
    }, 150);
    previewItem = null;
  }
  async function renamePreview() {
    if (!previewItem) return;
    const name = $('#preview-name').value.trim();
    if (!name || name === baseName(previewItem.file)) return;
    const old = previewItem.file;
    const r = await k.rename(old, name);
    if (r.error) {
      toast(r.error, 'err');
      $('#preview-name').value = baseName(old);
      return;
    }
    previewItem.file = r.path;
    for (const [id, s] of jobState) if (s.file === old) { s.file = r.path; renderJob(id); }
    await refreshLibrary();
    toast('Fichier renommé', 'ok');
  }
  $('#preview-close').addEventListener('click', closePreview);
  $('#preview').addEventListener('click', (e) => e.target.id === 'preview' && closePreview());
  $('#preview-open').addEventListener('click', () => previewItem && run(k.openPath(previewItem.file)));
  $('#preview-folder').addEventListener('click', () => previewItem && run(k.showItem(previewItem.file)));
  $('#preview-keep').addEventListener('click', async () => {
    if (!previewItem) return;
    if (library.some((it) => it.file === previewItem.file)) {
      const it = library.find((x) => x.file === previewItem.file);
      library = await k.libraryRemove(it.id);
      toast('Retiré de la bibliothèque');
    } else {
      await keep(previewItem);
      return updatePreviewKeep();
    }
    afterLibraryChange();
  });
  $('#preview-name').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') e.target.blur();
    if (e.key === 'Escape') {
      e.target.value = previewItem ? baseName(previewItem.file) : '';
      e.target.blur();
    }
  });
  $('#preview-name').addEventListener('blur', renamePreview);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#preview').hidden && document.activeElement?.id !== 'preview-name') closePreview();
  });

  /* ---------- Profil et bibliothèque ---------- */

  let library = [];
  async function refreshLibrary() {
    library = await k.libraryList();
    afterLibraryChange();
  }
  function afterLibraryChange() {
    for (const id of jobState.keys()) renderJob(id);
    updatePreviewKeep();
    if (currentView === 'profile') renderLibrary();
  }
  function renderLibrary() {
    const list = $('#library');
    $('#lib-empty').hidden = library.length > 0;
    list.hidden = library.length === 0;
    $('#lib-count').textContent = library.length || '';
    const existing = new Map($$('.lib-item', list).map((li) => [li.dataset.id, li]));
    library.forEach((it) => {
      let li = existing.get(it.id);
      if (li && li.dataset.file === it.file) {
        existing.delete(it.id);
        return;
      }
      li?.remove();
      existing.delete(it.id);
      li = document.createElement('li');
      li.className = `lib-item${it.exists ? '' : ' missing'}`;
      li.dataset.id = it.id;
      li.dataset.file = it.file;
      li.innerHTML = `<button class="lib-thumb" type="button">${icon(FORMAT_ICON[it.format] || 'music', 'ic lg')}</button>
        <div class="lib-info"><span class="lib-title"></span><span class="lib-ext"></span><button class="icon-btn" title="Retirer de la bibliothèque">${icon('trash')}</button></div>`;
      $('.lib-title', li).textContent = baseName(it.file);
      $('.lib-title', li).title = it.exists ? it.file : 'Fichier introuvable';
      $('.lib-ext', li).textContent = `.${it.format}`;
      const setImg = (url) => {
        if (!url) return;
        const img = new Image();
        img.src = url;
        $('.lib-thumb', li).append(img);
      };
      if (it.exists) (it.kind === 'image' ? Promise.resolve(it.url) : k.thumb(it.file)).then((u) => setImg(u || it.thumbnail));
      $('.lib-thumb', li).addEventListener('click', () => it.exists ? openPreview(it) : toast('Fichier introuvable : il a peut-être été déplacé ou supprimé.', 'err'));
      $('.lib-info .icon-btn', li).addEventListener('click', async () => {
        library = await k.libraryRemove(it.id);
        afterLibraryChange();
      });
      const idx = library.indexOf(it);
      list.insertBefore(li, list.children[idx] || null);
    });
    for (const li of existing.values()) {
      li.classList.add('leaving');
      setTimeout(() => li.remove(), 200);
    }
  }

  function updateAvatar() {
    const n = $('#profile-name').value.trim();
    $('#avatar').textContent = n ? n[0].toUpperCase() : '';
    $('#avatar').innerHTML = n ? $('#avatar').textContent : icon('user', 'ic lg');
  }
  $('#profile-name').addEventListener('input', updateAvatar);
  $('#profile-name').addEventListener('change', (e) => k.setSettings({ profileName: e.target.value.trim() }));
  $('#profile-name').addEventListener('keydown', (e) => e.key === 'Enter' && e.target.blur());

  /* ---------- Lien copié détecté au retour dans l'app ---------- */

  let lastClip = '';
  async function checkClipboard() {
    const text = ((await k.readClipboard()) || '').trim();
    const url = parseUrls(text)[0];
    if (!url || text === lastClip || urlInput.value.includes(url)) return;
    lastClip = text;
    $('#clip-url').textContent = url.replace(/^https?:\/\/(www\.)?/, '');
    $('#clip-suggest').hidden = false;
  }
  $('#clip-use').addEventListener('click', async () => {
    urlInput.value = ((await k.readClipboard()) || '').trim();
    $('#clip-suggest').hidden = true;
    showView('download');
    updateDownloadOptions();
    urlInput.focus();
  });
  $('#clip-dismiss').addEventListener('click', () => ($('#clip-suggest').hidden = true));
  urlInput.addEventListener('input', () => ($('#clip-suggest').hidden = true));
  window.addEventListener('focus', checkClipboard);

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
      toast('Moteur à jour', 'ok');
    } else toast(`Mise à jour impossible : ${r.error}`, 'err');
  });

  /* ---------- Réglages ---------- */

  async function loadSettings() {
    const s = await k.getSettings();
    $('#out-dir').textContent = s.outputDir;
    $('#set-next').checked = s.convertNextToSource;
    $('#set-cookies').value = s.cookiesBrowser || '';
    $('#set-notify').checked = s.notify !== false;
    $('#profile-name').value = s.profileName || '';
    updateAvatar();
  }

  $('#change-out').addEventListener('click', async () => {
    const dir = await k.chooseFolder();
    if (!dir) return;
    await k.setSettings({ outputDir: dir });
    await loadSettings();
    toast('Dossier mis à jour', 'ok');
  });
  $('#open-out').addEventListener('click', () => run(k.openOutput()));
  $('#open-out-2').addEventListener('click', () => run(k.openOutput()));
  $('#set-notify').addEventListener('change', (e) => k.setSettings({ notify: e.target.checked }));
  $('#set-next').addEventListener('change', (e) => k.setSettings({ convertNextToSource: e.target.checked }));
  $('#set-cookies').addEventListener('change', (e) => {
    k.setSettings({ cookiesBrowser: e.target.value });
    if (e.target.value) toast(`Cookies de ${e.target.selectedOptions[0].textContent} utilisés pour les prochains téléchargements`);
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
  refreshLibrary();
  updateDownloadOptions();
  updateConvertOptions();
  refreshCounters();
  refreshEngine();
  urlInput.focus();
})();
