(() => {
  const k = window.konvert;
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const IS_MAC = k.platform === 'darwin';

  document.body.classList.add(`platform-${k.platform}`);

  const icon = (name, cls = 'ic') => `<svg class="${cls}"><use href="#i-${name}"/></svg>`;
  // Famille d'un format, pour sa couleur : vidéo (bleu), son (rose), image (jaune)
  const KINDS = {
    video: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v'],
    audio: ['mp3', 'm4a', 'wav', 'flac', 'ogg', 'opus', 'aac'],
    image: ['gif', 'webp', 'jpg', 'jpeg', 'png'],
  };
  // Objet illustré d'un format (cassette pour .mp3…), sinon une icône
  const formatArt = (fmt, cls = 'ic') => (window.KonvertFormats.FORMATS[fmt] ? `<img class="fmt-mini" src="img/f-${fmt}.webp" alt="" />` : icon(FORMAT_ICON[fmt] || 'music', cls));
  const kindOf = (fmt) => Object.keys(KINDS).find((kd) => KINDS[kd].includes(String(fmt || '').toLowerCase())) || '';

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
    // Profil et Réglages sont dans la barre du bas : rien à surligner dans le menu
    const active = $(`.nav-item[data-view="${currentView}"]`);
    $('.nav-indicator').classList.toggle('off', !active);
    if (active) $('.nav-indicator').style.transform = `translateY(${active.offsetTop}px)`;
  }

  function showView(name, { animate = true } = {}) {
    if (name === currentView) return;
    currentView = name;
    $$('.go').forEach((b) => (b.dataset.view === name ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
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
    scheduleTip(name);
    if (name === 'download') $('#url').focus();
    if (name === 'profile') {
      renderLibrary();
      refreshBackup();
    }
    if (name === 'settings') {
      refreshBackup();
      loadAccess();
    }
    if (name === 'admin') loadAdmin();
    if (name === 'help') $('#help-q').focus({ preventScroll: true });
  }

  $$('.go').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
  // Raccourcis clavier : pas d'animation, on bascule instantanément
  document.addEventListener('keydown', (e) => {
    if (!(IS_MAC ? e.metaKey : e.ctrlKey)) return;
    const view = { 1: 'download', 2: 'convert', 3: 'profile', 4: 'settings', 5: 'help' }[e.key];
    if (view) {
      e.preventDefault();
      showView(view, { animate: false });
    }
  });

  /* ---------- Fiche et réglages du format choisi ---------- */

  const { FORMATS, fieldsFor, clean, estimateKbps } = window.KonvertFormats;
  const formatOptions = {}; // « dl:mp3 » → réglages, retenus pour chaque format
  const optionsOf = (ctx, fmt) => (formatOptions[`${ctx}:${fmt}`] ||= clean(fmt, ctx));
  const saveTimers = {};
  function saveOptions(ctx, fmt) {
    const key = `${ctx}:${fmt}`;
    clearTimeout(saveTimers[key]);
    saveTimers[key] = setTimeout(() => k.formatSave(ctx, fmt, formatOptions[key]), 250);
  }

  const nb = (n, d = 0) => n.toLocaleString('fr-FR', { maximumFractionDigits: d });
  function formatNote(ctx, fmt, opts) {
    if (FORMATS[fmt].kind !== 'audio') return '';
    const kbps = estimateKbps(fmt, opts);
    const weight = kbps ? `Environ ${nb(kbps)} kbps, soit ${nb((kbps * 60) / 8 / 1000, 1)} Mo par minute de son. ` : '';
    if (opts.bitrate === 'source') return 'Le fichier garde le débit du site, sans aucune perte.';
    return weight + (ctx === 'dl'
      ? 'Les sites comme YouTube envoient souvent autour de 130 à 160 kbps : un débit plus haut évite d’en perdre, mais n’ajoute pas de détails.'
      : 'Le résultat ne peut pas être meilleur que le fichier de départ.');
  }

  function renderFormat(ctx, fmt) {
    const f = FORMATS[fmt];
    const opts = optionsOf(ctx, fmt);
    const panel = $(`#${ctx}-panel`);
    panel.dataset.kind = f.kind;
    $(`#${ctx}-art`).src = `img/f-${fmt}.webp`;
    $(`#${ctx}-ext`).textContent = `.${fmt}`;
    $(`#${ctx}-title`).textContent = f.title;
    $(`#${ctx}-about`).textContent = f.about;
    $(`#${ctx}-facts`).replaceChildren(...f.facts.map(([dt, dd]) => {
      const d = document.createElement('div');
      d.append(Object.assign(document.createElement('dt'), { textContent: dt }), Object.assign(document.createElement('dd'), { textContent: dd }));
      return d;
    }));

    const rows = fieldsFor(fmt, ctx).map((fd) => {
      const id = `${ctx}-o-${fd.id}`;
      const row = document.createElement(fd.type === 'switch' ? 'label' : 'div');
      row.className = 'row';
      row.innerHTML = '<div class="row-text"><b></b><span></span></div>';
      $('b', row).textContent = fd.label;
      const hint = $('span', row);
      let input;
      if (fd.type === 'switch') {
        input = Object.assign(document.createElement('input'), { type: 'checkbox', className: 'switch', checked: opts[fd.id] });
        row.append(input);
      } else if (fd.type === 'number') {
        const box = document.createElement('div');
        box.className = 'input-unit';
        input = Object.assign(document.createElement('input'), { type: 'number', min: fd.min, max: fd.max, value: opts[fd.id], placeholder: 'Originale' });
        box.append(input, Object.assign(document.createElement('em'), { textContent: fd.unit }));
        row.append(box);
      } else {
        const box = document.createElement('div');
        box.className = 'select';
        input = document.createElement('select');
        fd.options.forEach(([v, label]) => input.append(new Option(label, v)));
        input.value = opts[fd.id];
        box.append(input);
        box.insertAdjacentHTML('beforeend', icon('chevron', 'ic sm'));
        row.append(box);
      }
      input.id = id;
      input.setAttribute('aria-label', fd.label);
      const sync = () => {
        hint.textContent = fd.type === 'select' ? fd.options.find(([v]) => v === input.value)[2] : fd.hint;
      };
      sync();
      input.addEventListener(fd.type === 'number' ? 'input' : 'change', () => {
        opts[fd.id] = fd.type === 'switch' ? input.checked : input.value;
        sync();
        refresh();
        saveOptions(ctx, fmt);
        if (ctx === 'dl') updateDownloadOptions();
      });
      // Un nombre hors limites est corrigé en sortant du champ
      if (fd.type === 'number') input.addEventListener('blur', () => { input.value = opts[fd.id] = clean(fmt, ctx, opts)[fd.id]; });
      return { fd, row };
    });
    // Certains réglages n'ont de sens qu'avec d'autres (pas de débit si le son est retiré…)
    function refresh() {
      rows.forEach(({ fd, row }) => (row.hidden = !!fd.when && !fd.when(opts)));
      const note = formatNote(ctx, fmt, opts);
      $(`#${ctx}-note`).textContent = note;
      $(`#${ctx}-note`).hidden = !note;
    }
    $(`#${ctx}-fields`).replaceChildren(...rows.map((r) => r.row));
    refresh();
  }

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
      renderFormat('dl', dlFormat);
      updateDownloadOptions();
    })
  );

  const parseUrls = (text) => (text || '').split(/\s+/).map((s) => s.trim()).filter((s) => /^https?:\/\/\S+\.\S+/i.test(s));
  const isTikTok = (u) => /tiktok\.com/i.test(u);

  function updateDownloadOptions() {
    const isVideo = FORMATS[dlFormat].kind === 'video';
    $('#dl-meta-hint').textContent = ['mp4', 'mp3', 'm4a', 'flac'].includes(dlFormat)
      ? 'Ajoutés dans le fichier' : `Le titre est ajouté. Un .${dlFormat} ne prend pas la miniature`;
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
    else if (urls.some(isTikTok) && isVideo) hint.innerHTML = optionsOf('dl', dlFormat).nowm ? '<b>TikTok</b>, version sans filigrane si elle existe' : '<b>TikTok</b>, filigrane conservé';
    else if (urls.length) hint.innerHTML = `<b>Entrée</b> pour enregistrer en .${dlFormat}`;
    else hint.textContent = DEFAULT_HINT;
  }

  urlInput.addEventListener('input', updateDownloadOptions);
  urlInput.addEventListener('keydown', (e) => e.key === 'Enter' && startDownloads());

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

  // Playlist : on montre les vidéos et on garde celles qui sont cochées
  async function choosePlaylist(url) {
    const m = $('#pl-modal');
    $('#pl-title').textContent = 'Lecture de la playlist…';
    $('#pl-count').textContent = '';
    $('#pl-list').replaceChildren();
    $('#pl-ok').disabled = true;
    m.hidden = false;
    m.classList.remove('leaving');
    const r = await k.playlist(url);
    if (m.hidden) return null;
    if (r.error || !r.entries?.length) {
      closePl();
      toast(r.error || 'Aucune vidéo trouvée dans cette playlist', 'err');
      return null;
    }
    $('#pl-title').textContent = r.title || 'Playlist';
    $('#pl-list').replaceChildren(...r.entries.map((e) => {
      const li = document.createElement('li');
      li.innerHTML = '<label><input type="checkbox" checked /><span class="num"></span><b></b><em class="num"></em></label>';
      li.dataset.n = e.n;
      $('span', li).textContent = e.n;
      $('b', li).textContent = e.title;
      $('em', li).textContent = e.duration ? `${Math.floor(e.duration / 60)}:${String(Math.round(e.duration % 60)).padStart(2, '0')}` : '';
      return li;
    }));
    const count = () => {
      const n = $$('#pl-list input:checked').length;
      $('#pl-count').textContent = `${n} sur ${r.entries.length} vidéos`;
      $('#pl-ok').disabled = !n;
      $('#pl-all').checked = n === r.entries.length;
    };
    count();
    $('#pl-list').onchange = count;
    $('#pl-all').onchange = (e) => { $$('#pl-list input').forEach((i) => (i.checked = e.target.checked)); count(); };
    return new Promise((resolve) => {
      $('#pl-ok').onclick = () => {
        const picked = $$('#pl-list li').filter((li) => $('input', li).checked).map((li) => li.dataset.n);
        closePl();
        resolve(picked.length === r.entries.length ? '' : picked.join(','));
      };
      $('#pl-cancel').onclick = $('#pl-close').onclick = () => { closePl(); resolve(null); };
    });
  }
  function closePl() {
    const m = $('#pl-modal');
    if (m.hidden) return;
    m.classList.add('leaving');
    setTimeout(() => { m.hidden = true; m.classList.remove('leaving'); }, 150);
  }

  async function startDownloads() {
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
    let playlistItems = '';
    if ($('#dl-playlist').checked && urls.length === 1) {
      playlistItems = await choosePlaylist(urls[0]);
      if (playlistItems === null) return;
    }
    urls.forEach((url, i) => {
      k.download({
        url,
        filename: baseName ? (urls.length > 1 ? `${baseName} ${i + 1}` : baseName) : '',
        clipStart: $('#dl-from').value,
        clipEnd: $('#dl-to').value,
        format: dlFormat,
        options: { ...optionsOf('dl', dlFormat) },
        noWatermark: isTikTok(url) && !!optionsOf('dl', dlFormat).nowm,
        metadata: $('#dl-meta').checked,
        playlist: $('#dl-playlist').checked,
        playlistItems,
        subsFile: $('#dl-subs-file').checked,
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
  $$('#cv-format .chips button').forEach((b) =>
    b.addEventListener('click', () => {
      cvFormat = b.dataset.v;
      $$('#cv-format .chips button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      renderFormat('cv', cvFormat);
      updateConvertOptions();
    })
  );

  // Préréglages : le bon format, la bonne taille et le bon cadrage en un clic
  const PRESETS = {
    discord: { format: 'mp4', target: '10', crop: '' },
    whatsapp: { format: 'mp4', target: '16', crop: '' },
    instagram: { format: 'mp4', target: '', crop: '4:5' },
    tiktok: { format: 'mp4', target: '', crop: '9:16' },
    sound: { format: 'mp3', target: '', crop: '' },
    gif: { format: 'gif', target: '', crop: '' },
  };
  $$('#cv-presets button').forEach((b) => b.addEventListener('click', () => {
    const p = PRESETS[b.dataset.preset];
    $(`#cv-format button[data-v="${p.format}"]`).click();
    $('#cv-target').value = p.target;
    $('#cv-crop').value = p.crop;
    $$('#cv-presets button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    toast(`Préréglage ${$('b', b).textContent} choisi`);
  }));
  const unpreset = () => $$('#cv-presets button').forEach((x) => x.setAttribute('aria-pressed', 'false'));
  $('#cv-target').addEventListener('change', unpreset);
  $('#cv-crop').addEventListener('change', unpreset);

  function updateConvertOptions() {
    const still = FORMATS[cvFormat].group === 'still';
    $('#cv-clip-label').textContent = still ? 'Instant capturé' : 'Passage';
    $('#cv-clip-hint').textContent = still ? 'Le moment de la vidéo à garder en image, par exemple 0:12' : 'Ne garder qu’une partie, par exemple de 0:05 à 0:12';
    $('#cv-clip-to').hidden = $('#cv-end').hidden = still;
    const kind = FORMATS[cvFormat].kind;
    $('#cv-crop-row').hidden = kind === 'audio';
    $('#cv-target-row').hidden = kind !== 'video' || cvFormat === 'avi';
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

  // Fichiers lâchés sur l'icône de Konvert : direction Convertir
  const openFromIcon = (paths) => {
    if (!paths?.length) return;
    if (document.body.classList.contains('compact')) toggleCompact(false);
    showView('convert');
    addFiles(paths);
  };
  k.onOpenFiles(openFromIcon);
  setTimeout(() => k.openFilesReady().then(openFromIcon), 300);

  // Mode compact : le lien et l'activité, dans une petite fenêtre toujours devant
  async function toggleCompact(on) {
    document.body.classList.toggle('compact', on);
    $('#compact-btn').setAttribute('aria-pressed', String(on));
    $('#compact-btn').title = on ? 'Revenir à la grande fenêtre' : 'Mode compact : petite fenêtre toujours devant';
    if (on) showView('download');
    await k.compact(on);
  }
  $('#compact-btn').addEventListener('click', () => toggleCompact(!document.body.classList.contains('compact')));

  $('#convert-btn').addEventListener('click', () => {
    if (!files.length) return;
    const baseName = $('#cv-name').value.trim();
    files.forEach((input, i) => {
      k.convert({
        input,
        filename: baseName ? (files.length > 1 ? `${baseName} ${i + 1}` : baseName) : '',
        format: cvFormat,
        options: { ...optionsOf('cv', cvFormat) },
        start: $('#cv-start').value,
        end: FORMATS[cvFormat].group === 'still' ? '' : $('#cv-end').value,
        crop: FORMATS[cvFormat].kind === 'audio' ? '' : $('#cv-crop').value,
        targetMB: FORMATS[cvFormat].kind === 'video' ? $('#cv-target').value : '',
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
  const ACTIVE = ['queued', 'preparing', 'running', 'processing', 'paused'];
  const FINISHED = ['done', 'error', 'cancelled'];
  const FORMAT_ICON = { mp4: 'film', mov: 'film', webm: 'film', mkv: 'film', avi: 'film', gif: 'image', webp: 'image', jpg: 'image', png: 'image' };
  const STATUS_TEXT = { preparing: 'Préparation…', running: 'En cours…', processing: 'Finalisation…', done: 'Terminé', error: 'Échec', cancelled: 'Annulé' };

  function createJobEl(id) {
    const li = document.createElement('li');
    li.className = 'job';
    li.dataset.id = id;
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
      <div class="job-steps" aria-hidden="true">
        <div class="step" data-step="0"><i></i><span>Lien</span></div>
        <div class="step" data-step="1"><i></i><span>Téléchargement</span></div>
        <div class="step" data-step="2"><i></i><span>Finition</span></div>
      </div>
      <div class="bar"><i></i></div>
      <p class="job-say" aria-live="polite"><span class="say-what"></span><span class="say-num num"></span></p>`;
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
    el.dataset.kind = kindOf(fmt);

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
      thumb.querySelector('img:not(.fmt-mini)')?.remove();
      thumb.dataset.src = s.thumbnail;
      const img = new Image();
      img.onload = () => img.classList.add('loaded');
      img.src = s.thumbnail;
      thumb.append(img);
    } else if (!thumb.dataset.icon) {
      thumb.dataset.icon = '1';
      thumb.insertAdjacentHTML('afterbegin', formatArt(fmt));
    }

    const known = typeof s.percent === 'number' && s.percent > 0;
    const active = ACTIVE.includes(s.status);
    el.className = `job ${s.status || ''}${active && !known ? ' indeterminate' : ''}`;
    const fill = active && known ? Math.min(1, s.percent / 100) : 0;
    $('.bar i', el).style.transform = fill ? `scaleX(${fill})` : '';

    // Étapes d'un téléchargement : lien, téléchargement, finition
    const step = { preparing: 0, running: 1, processing: 2 }[s.status] ?? (s.status === 'done' ? 3 : -1);
    if (s.kind === 'download') {
      if (step >= 0) s.lastStep = Math.min(step, 2);
      for (const st of $$('.step', el)) {
        const n = +st.dataset.step;
        st.classList.toggle('done', step > n);
        st.classList.toggle('now', step === n);
        st.classList.toggle('stuck', FINISHED.includes(s.status) && s.status !== 'done' && s.lastStep === n);
        $('i', st).style.setProperty('--f', step === n && known ? fill : 0);
      }
    }
    el.classList.toggle('stepped', s.kind === 'download');

    const say = progressText(s, known);
    $('.say-what', el).textContent = say.line;
    $('.say-num', el).textContent = say.num || '';
    $('.meta-text', el).textContent = say.meta;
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
      if (s.kind === 'download' && s.status === 'running') add('pause', 'Mettre en pause', () => k.pause(id));
      if (s.status === 'paused') add('play', 'Reprendre', () => k.resume(id));
      if (active) add('x', 'Annuler', () => k.cancel(id));
      if (s.status === 'done' && s.file) {
        add('pencil', 'Renommer', () => startRename(id));
        add('bookmark', kept ? 'Dans la bibliothèque' : 'Garder dans la bibliothèque', () => keep(s)).classList.toggle('on', kept);
        add('folder', 'Afficher dans le dossier', () => run(k.showItem(s.file)));
      }
      if (s.status === 'error' && s.kind !== 'convert' && s.source?.url && !s.reported) {
        add('flag', 'Ça ne marche pas : prévenir l’équipe', async () => {
          const r = await k.report({ url: s.source.url, error: s.error || '' });
          if (r.error) return toast(r.error, 'err');
          s.reported = true;
          renderJob(id);
          toast('Merci ! Le lien a été envoyé à l’équipe Konvert.', 'ok');
        });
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

  // Ce qui se passe, dit simplement, et les chiffres utiles à côté
  const nice = {
    speed: (v) => (v && !/N\/A|Unknown/.test(v) ? v.replace(/([\d.]+)\s*([KMG])iB\/s/, (_, n, u) => `${(+n).toFixed(u === 'K' ? 0 : 1).replace('.', ',')} ${u}o/s`) : ''),
    eta: (sec) => (sec == null || !isFinite(sec) ? '' : sec < 60 ? `reste ${Math.max(1, Math.round(sec))} s` : `reste ${Math.floor(sec / 60)} min ${String(Math.round(sec % 60)).padStart(2, '0')}`),
    size: (b) => (b == null ? '' : b < 1e6 ? `${Math.max(1, Math.round(b / 1e3))} Ko` : b < 1e9 ? `${(b / 1e6).toFixed(1).replace('.', ',')} Mo` : `${(b / 1e9).toFixed(2).replace('.', ',')} Go`),
  };
  const etaSeconds = (v) => {
    if (!v || /N\/A|Unknown/.test(v)) return null;
    return v.split(':').reduce((t, x) => t * 60 + (+x || 0), 0);
  };
  // Estimation du temps restant quand l'outil n'en donne pas (mise au format, conversion)
  function guessEta(s) {
    const key = `${s.status}|${s.part || 0}|${s.item || 0}`;
    if (s.etaKey !== key || !(s.percent > 0)) {
      s.etaKey = key;
      s.etaStart = performance.now();
      s.etaFrom = s.percent || 0;
      return null;
    }
    const done = s.percent - s.etaFrom;
    const spent = (performance.now() - s.etaStart) / 1000;
    if (done < 3 || spent < 1.5) return null;
    return (spent / done) * (100 - s.percent);
  }
  function progressText(s, known) {
    const fmt = (s.format || '').toLowerCase();
    const pct = known ? `${Math.floor(s.percent)}\u00a0%` : '';
    const join = (...a) => a.filter(Boolean).join(' · ');
    const multi = s.item > 1 || s.source?.playlist ? `Vidéo ${s.item || 1} · ` : '';
    if (s.status === 'done') {
      // Conversion : la taille avant et après, pour voir le gain
      if (s.kind === 'convert' && s.inputSize && s.size) {
        const diff = Math.round((1 - s.size / s.inputSize) * 100);
        return { line: 'Prêt', num: `${nice.size(s.inputSize)} → ${nice.size(s.size)}${diff ? ` (${diff > 0 ? '−' : '+'}${Math.abs(diff)} %)` : ''}`, meta: '' };
      }
      return { line: s.count > 1 ? `Prêt · ${s.count} fichiers` : 'Prêt', num: nice.size(s.size), meta: '' };
    }
    if (s.status === 'queued') return { line: 'Dans la file, en attente de son tour…', meta: 'En attente' };
    if (s.status === 'paused') return { line: 'En pause. Reprends quand tu veux, rien n’est perdu.', meta: 'En pause' };
    if (s.status === 'error') return { line: '', meta: 'Échec' };
    if (s.status === 'cancelled') return { line: '', meta: 'Annulé' };
    if (s.kind === 'convert') {
      return { line: known ? `Conversion en .${fmt}` : 'Lecture du fichier…', meta: pct, num: nice.eta(guessEta(s)) };
    }
    if (s.status === 'preparing') return { line: 'Konvert lit le lien et choisit la meilleure qualité…', meta: '' };
    if (s.status === 'running') {
      const what = s.part > 1 ? 'Le son' : DIRECT_FORMATS.includes(fmt) ? 'La vidéo' : 'Le fichier';
      return { line: multi + (known ? what : 'Connexion au site…'), meta: pct, num: join(nice.speed(s.speed), nice.eta(etaSeconds(s.eta))) };
    }
    const line = DIRECT_FORMATS.includes(fmt) ? 'Assemblage de l’image et du son…' : `Mise au format .${fmt}`;
    return { line: multi + line, meta: pct, num: nice.eta(guessEta(s)) || (known ? '' : 'Presque fini') };
  }
  const DIRECT_FORMATS = ['mp4', 'mkv'];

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
  let libFilter = 'all';
  $('#lib-q').addEventListener('input', () => renderLibrary());

  // Statistiques perso, sous la bio du profil
  function renderStats(st) {
    const box = $('#my-stats');
    if (!st || !(st.downloads || st.conversions)) { box.hidden = true; return; }
    const top = Object.entries(st.formats || {}).sort((a, b) => b[1] - a[1])[0];
    box.hidden = false;
    box.innerHTML = '<span><b class="num"></b> téléchargements</span><span><b class="num"></b> conversions</span><span><b class="num"></b> au total</span><span class="st-top"></span>';
    const b = $$('b', box);
    b[0].textContent = st.downloads || 0;
    b[1].textContent = st.conversions || 0;
    b[2].textContent = nice.size(st.bytes || 0) || '0 Ko';
    $('.st-top', box).textContent = top ? `Format préféré : .${top[0]}` : '';
    // Tenues de Konverto débloquées
    renderOutfits?.(st);
  }
  k.stats().then(renderStats);
  k.onStats(renderStats);
  function renderLibrary() {
    const list = $('#library');
    const counts = { video: 0, audio: 0, image: 0 };
    library.forEach((it) => counts[kindOf(it.format) || it.kind] !== undefined && counts[kindOf(it.format) || it.kind]++);
    $('#st-all').textContent = library.length;
    $('#st-video').textContent = counts.video;
    $('#st-audio').textContent = counts.audio;
    $('#st-image').textContent = counts.image;
    const q = ($('#lib-q').value || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const shown = library
      .filter((it) => libFilter === 'all' || (libFilter === 'fav' ? it.fav : (kindOf(it.format) || it.kind) === libFilter))
      .filter((it) => !q || `${baseName(it.file)} ${it.title || ''} ${it.format}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q))
      .sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0));
    $('#lib-empty').hidden = shown.length > 0;
    $('#lib-empty-title').textContent = q ? `Rien ne correspond à « ${$('#lib-q').value.trim()} »` : { all: 'Rien d’enregistré pour l’instant', video: 'Aucune vidéo enregistrée', audio: 'Aucun son enregistré', image: 'Aucune image enregistrée', fav: 'Aucun favori : touche l’étoile d’un fichier' }[libFilter];
    list.hidden = shown.length === 0;
    const existing = new Map($$('.lib-item', list).map((li) => [li.dataset.id, li]));
    shown.forEach((it, idx) => {
      let li = existing.get(it.id);
      if (li && li.dataset.file === it.file && li.dataset.fav === String(!!it.fav)) {
        existing.delete(it.id);
        if (list.children[idx] !== li) list.insertBefore(li, list.children[idx] || null);
        return;
      }
      li?.remove();
      existing.delete(it.id);
      li = document.createElement('li');
      li.className = `lib-item${it.exists ? '' : ' missing'}`;
      li.dataset.id = it.id;
      li.dataset.file = it.file;
      li.dataset.kind = kindOf(it.format) || it.kind || '';
      li.dataset.fav = String(!!it.fav);
      li.innerHTML = `<button class="lib-thumb" type="button">${formatArt(it.format, 'ic lg')}</button>
        <span class="lib-ext mono"></span>
        <div class="lib-tools">
          <button class="lib-fav${it.fav ? ' on' : ''}" type="button" title="${it.fav ? 'Retirer des favoris' : 'Ajouter aux favoris'}">${icon('star', 'ic sm')}</button>
          ${it.sourceUrl ? `<button class="lib-again" type="button" title="Re-télécharger ce lien">${icon('retry', 'ic sm')}</button>` : ''}
          <button class="lib-remove" type="button" title="Retirer du profil">${icon('trash', 'ic sm')}</button>
        </div>
        <div class="lib-info"><span class="lib-title"></span></div>`;
      $('.lib-title', li).textContent = baseName(it.file);
      $('.lib-title', li).title = it.exists ? it.file : 'Fichier introuvable';
      $('.lib-ext', li).textContent = `.${it.format}`;
      const setImg = (url) => {
        if (!url) return;
        const img = new Image();
        img.onload = () => img.classList.add('loaded');
        img.src = url;
        $('.lib-thumb', li).append(img);
      };
      if (it.exists) (it.kind === 'image' ? Promise.resolve(it.url) : k.thumb(it.file)).then((u) => setImg(u || it.thumbnail));
      $('.lib-thumb', li).addEventListener('click', () => it.exists ? openPreview(it) : toast('Fichier introuvable : il a peut-être été déplacé ou supprimé.', 'err'));
      $('.lib-fav', li).addEventListener('click', async () => {
        library = await k.libraryFav(it.id);
        afterLibraryChange();
      });
      $('.lib-again', li)?.addEventListener('click', () => {
        urlInput.value = it.sourceUrl;
        showView('download');
        updateDownloadOptions();
        urlInput.focus();
        toast('Lien remis dans la barre : choisis le format puis Entrée');
      });
      $('.lib-remove', li).addEventListener('click', async () => {
        library = await k.libraryRemove(it.id);
        afterLibraryChange();
      });
      list.insertBefore(li, list.children[idx] || null);
    });
    for (const li of existing.values()) {
      li.classList.add('leaving');
      setTimeout(() => li.remove(), 200);
    }
    moveTabIndicator();
  }

  // Onglets Tout / Vidéos / Sons / Images
  function moveTabIndicator() {
    const tab = $(`#lib-tabs .tab[aria-selected="true"]`);
    const ind = $('#lib-tabs .tab-indicator');
    if (!tab || !tab.offsetWidth) return;
    ind.style.width = `${tab.offsetWidth}px`;
    ind.style.transform = `translateX(${tab.offsetLeft}px)`;
  }
  $$('#lib-tabs .tab').forEach((tab) => tab.addEventListener('click', () => {
    libFilter = tab.dataset.f;
    $$('#lib-tabs .tab').forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
    $$('.lib-item', $('#library')).forEach((li) => li.remove());
    renderLibrary();
  }));

  // Profil : affichage + fenêtre « Modifier le profil »
  let profile = { name: '', handle: '', bio: '', avatar: null };
  function paintAvatar(el, name, url) {
    el.innerHTML = '';
    if (url) {
      const img = new Image();
      img.src = url;
      img.alt = '';
      el.append(img);
    } else if (name) el.textContent = name.trim()[0].toUpperCase();
    else el.innerHTML = icon('user', 'ic lg');
  }
  function renderProfile() {
    const name = profile.name || 'Mon profil';
    $('#p-name').textContent = name;
    $('#p-handle').textContent = profile.handle ? `@${profile.handle}` : '@' + (profile.name ? profile.name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '') || 'moi' : 'moi');
    $('#p-bio').textContent = profile.bio || 'Ajoute une bio avec « Modifier le profil »';
    $('#p-bio').classList.toggle('placeholder', !profile.bio);
    paintAvatar($('#avatar'), profile.name, profile.avatar);
    paintAvatar($('#me-avatar'), profile.name, profile.avatar);
    $('#me-name').textContent = name;
    for (const el of [$('#p-role'), $('#me-role')]) {
      el.hidden = !profile.role;
      el.textContent = profile.role === 'owner' ? 'Owner' : 'Admin';
      el.classList.toggle('admin', profile.role === 'admin');
    }
    $('#admin-link').hidden = !profile.role;
    if (!profile.role && currentView === 'admin') showView('profile');
  }
  let draftPhoto; // undefined : inchangée, null : retirée, {path,url} : nouvelle
  function openEdit() {
    draftPhoto = undefined;
    $('#e-name').value = profile.name;
    $('#e-handle').value = profile.handle;
    $('#e-bio').value = profile.bio;
    $('#e-bio-count').textContent = `${profile.bio.length}/80`;
    paintAvatar($('#edit-avatar'), profile.name, profile.avatar);
    $('#photo-remove').hidden = !profile.avatar;
    $('#edit-modal').hidden = false;
    $('#edit-modal').classList.remove('leaving');
    setTimeout(() => $('#e-name').focus(), 50);
  }
  function closeEdit() {
    const m = $('#edit-modal');
    if (m.hidden) return;
    m.classList.add('leaving');
    setTimeout(() => { m.hidden = true; m.classList.remove('leaving'); }, 150);
  }
  $('#edit-profile').addEventListener('click', openEdit);
  $('#p-saved').addEventListener('click', () => {
    showView('settings');
    $('.set-backup').scrollIntoView({ block: 'start' });
  });
  $('#edit-close').addEventListener('click', closeEdit);
  $('#edit-cancel').addEventListener('click', closeEdit);
  $('#edit-modal').addEventListener('mousedown', (e) => e.target === e.currentTarget && closeEdit());
  $('#e-bio').addEventListener('input', (e) => ($('#e-bio-count').textContent = `${e.target.value.length}/80`));
  $('#e-handle').addEventListener('input', (e) => {
    const clean = e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, '');
    if (clean !== e.target.value) e.target.value = clean;
  });
  $('#e-name').addEventListener('input', () => {
    if (draftPhoto === null || (draftPhoto === undefined && !profile.avatar)) paintAvatar($('#edit-avatar'), $('#e-name').value, null);
  });
  $('#photo-pick').addEventListener('click', async () => {
    const r = await k.pickPhoto();
    if (!r) return;
    if (r.error) return toast(r.error, 'err');
    draftPhoto = r;
    paintAvatar($('#edit-avatar'), '', r.url);
    $('#photo-remove').hidden = false;
  });
  $('#photo-remove').addEventListener('click', () => {
    draftPhoto = null;
    paintAvatar($('#edit-avatar'), $('#e-name').value, null);
    $('#photo-remove').hidden = true;
  });
  $('#edit-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const patch = { name: $('#e-name').value, handle: $('#e-handle').value, bio: $('#e-bio').value };
    if (draftPhoto === null) patch.avatar = null;
    else if (draftPhoto) patch.avatar = draftPhoto.path;
    const r = await k.profileSave(patch);
    if (r.error) return toast(r.error, 'err');
    const { saved, ...next } = r;
    profile = next;
    renderProfile();
    refreshBackup();
    closeEdit();
    if (saved) toast('Profil enregistré et sauvegardé', 'ok');
    else toast('Profil enregistré, mais la copie de secours a échoué', 'err');
  });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && closeEdit());
  window.addEventListener('resize', moveTabIndicator);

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

  /* ---------- Préparation (outil de téléchargement, invisible pour l'utilisateur) ---------- */

  k.onSetup((s) => {
    $('#setup-banner').hidden = s.state !== 'downloading';
    if (s.state === 'downloading') {
      $('#setup-bar').style.transform = `scaleX(${(s.percent || 0) / 100})`;
      $('#setup-pct').textContent = `${Math.round(s.percent || 0)}\u00a0%`;
    }
    if (s.state === 'ready') checkReady();
  });

  async function checkReady() {
    const r = await k.ytdlpStatus();
    if (!r.ok) toast('Konvert n’arrive pas à se préparer. Vérifie ta connexion internet.', 'err');
  }

  $('#update-ytdlp').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    $('span', btn).textContent = 'Réparation…';
    const r = await k.ytdlpUpdate();
    btn.disabled = false;
    $('span', btn).textContent = 'Réparer';
    if (r.ok) toast('Téléchargements réparés', 'ok');
    else toast('Réparation impossible. Vérifie ta connexion internet.', 'err');
  });

  /* ---------- Réglages ---------- */

  let settingsCache = {};
  async function loadSettings() {
    const s = await k.getSettings();
    settingsCache = s;
    renderOutfits(myStats);
    $('#out-dir').textContent = s.outputDir;
    $('#set-next').checked = s.convertNextToSource;
    $('#set-cookies').value = s.cookiesBrowser || '';
    $('#set-notify').checked = s.notify !== false;
    $('#set-parallel').value = String(s.parallel || 2);
    $('#set-rate').value = s.rateLimit || '';
    $('#set-name').value = s.nameTemplate || 'title-id';
    $('#set-tips').checked = tipsOn = s.tips !== false;
    checkNews(s);
    for (const key of Object.keys(formatOptions)) delete formatOptions[key];
    for (const [key, v] of Object.entries(s.formatOptions || {})) {
      const [ctx, fmt] = key.split(':');
      if (FORMATS[fmt]) formatOptions[key] = clean(fmt, ctx, v);
    }
    renderFormat('dl', dlFormat);
    renderFormat('cv', cvFormat);
    updateDownloadOptions();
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
  $('#set-parallel').addEventListener('change', (e) => k.setSettings({ parallel: e.target.value }));
  $('#set-rate').addEventListener('change', (e) => k.setSettings({ rateLimit: e.target.value }));
  $('#set-name').addEventListener('change', (e) => k.setSettings({ nameTemplate: e.target.value }));
  $('#set-tips').addEventListener('change', (e) => {
    tipsOn = e.target.checked;
    k.setSettings({ tips: tipsOn });
    if (!tipsOn) hideTip();
  });
  $('#set-next').addEventListener('change', (e) => k.setSettings({ convertNextToSource: e.target.checked }));
  $('#set-cookies').addEventListener('change', (e) => {
    k.setSettings({ cookiesBrowser: e.target.value });
    if (e.target.value) toast(`Cookies de ${e.target.selectedOptions[0].textContent} utilisés pour les prochains téléchargements`);
  });

  /* ---------- Sauvegarde ---------- */

  const WHY = { update: 'mise à jour', daily: 'auto', manual: 'manuelle', restore: 'avant retour', export: 'fichier', profile: 'profil' };
  const when = (t) => {
    const d = new Date(t);
    const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5);
    const day = days === 0 ? 'aujourd’hui' : days === 1 ? 'hier' : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
    return `${day} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
  };
  const plural = (n, one, many) => `${nb(n)} ${n > 1 ? many : one}`;
  let backupState = null;

  async function refreshBackup() {
    const b = (backupState = await k.backupStatus());
    const last = b.list[0];
    $('#bk-last').textContent = last
      ? `Automatique chaque jour et à chaque nouvelle version. Dernière : ${when(last.createdAt)}`
      : 'Automatique chaque jour et à chaque nouvelle version';
    $('#p-saved').hidden = !last;
    if (last) $('#p-saved span').textContent = `Pseudo et profil sauvegardés ${when(last.createdAt)}`;
    const chosen = $('#bk-list').value;
    $('#bk-list').replaceChildren(...b.list.map((x) => new Option(`${when(x.createdAt)} · ${WHY[x.reason]}${x.handle ? ` · @${x.handle}` : ''}`, x.id)));
    if (b.list.some((x) => x.id === chosen)) $('#bk-list').value = chosen;
    $('#bk-restore-row').hidden = !b.list.length;
    $('#bk-media-dir').hidden = $('#bk-media-off').hidden = !b.mediaDir;
    $('#bk-media-dir').textContent = b.mediaDir;
    if (!b.mediaBusy) {
      $('#bk-media').disabled = false;
      $('#bk-media').textContent = b.mediaDir ? 'Copier maintenant' : 'Choisir un dossier…';
      $('#bk-media-hint').textContent = !b.mediaDir ? 'Copie aussi les fichiers sur un disque externe, une clé USB ou un dossier iCloud'
        : b.mediaAt ? `Copiés ${when(b.mediaAt)}. Les nouveaux s’ajoutent chaque jour` : 'Pas encore copiés';
    }
    return b;
  }

  // Une action risquée demande un second clic sur le même bouton
  function confirmClick(btn, label, action) {
    const normal = btn.textContent;
    let timer;
    const reset = () => { clearTimeout(timer); delete btn.dataset.armed; btn.textContent = normal; };
    btn.addEventListener('click', async () => {
      if (!btn.dataset.armed) {
        btn.dataset.armed = '1';
        btn.textContent = label;
        timer = setTimeout(reset, 4000);
        return;
      }
      reset();
      btn.disabled = true;
      await action();
      btn.disabled = false;
    });
  }

  async function afterRestore(r) {
    if (!r) return;
    if (r.error) return toast(r.error, 'err');
    await Promise.all([loadSettings(), refreshLibrary(), loadProfile(), refreshBackup()]);
    const parts = [`Sauvegarde restaurée : ${plural(r.items, 'fichier', 'fichiers')} dans la bibliothèque`];
    if (r.recovered) parts.push(`${plural(r.recovered, 'récupéré', 'récupérés')}`);
    if (r.missing) parts.push(`${plural(r.missing, 'introuvable', 'introuvables')} sur cet ordinateur`);
    toast(parts.join(', '), 'ok');
  }

  $('#bk-now').addEventListener('click', async () => {
    const r = await k.backupNow();
    if (r.error) return toast(`Sauvegarde impossible : ${r.error}`, 'err');
    await refreshBackup();
    toast('Sauvegarde faite', 'ok');
  });
  confirmClick($('#bk-restore'), 'Confirmer ?', async () => afterRestore(await k.backupRestore($('#bk-list').value)));
  $('#bk-export').addEventListener('click', async () => {
    const r = await k.backupExport();
    if (r?.error) toast(`Export impossible : ${r.error}`, 'err');
    else if (r) toast('Fichier de sauvegarde enregistré', 'ok');
  });
  $('#bk-import').addEventListener('click', async () => afterRestore(await k.backupImport()));
  $('#bk-media-off').addEventListener('click', async () => {
    await k.backupMediaDir(true);
    await refreshBackup();
    toast('Copie arrêtée. Les fichiers déjà copiés restent dans le dossier');
  });
  $('#bk-media').addEventListener('click', async () => {
    if (!backupState?.mediaDir) {
      const r = await k.backupMediaDir();
      if (!r) return;
      if (r.error) return toast(r.error, 'err');
      await refreshBackup();
    }
    $('#bk-media').disabled = true;
    $('#bk-media').textContent = 'Copie…';
    const r = await k.backupMedia();
    await refreshBackup();
    if (r.error) return toast(r.error, 'err');
    const bad = r.failed + r.missing;
    toast(`${plural(r.copied, 'fichier copié', 'fichiers copiés')}, ${nb(r.kept)} déjà à jour${bad ? `, ${plural(bad, 'introuvable ou illisible', 'introuvables ou illisibles')}` : ''}`, r.failed ? 'err' : 'ok');
  });
  k.onBackup((p) => {
    if (p.done >= p.total) return void setTimeout(refreshBackup, 100);
    $('#bk-media').disabled = true;
    $('#bk-media').textContent = 'Copie…';
    $('#bk-media-hint').textContent = `${p.done + 1} sur ${p.total} : ${p.name}`;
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
  loadSettings().then(() => scheduleTip(currentView));
  refreshLibrary();
  updateDownloadOptions();
  updateConvertOptions();
  refreshCounters();
  checkReady();
  k.cleanupResult().then((list) => {
    if (list?.length) toast(list.length === 1 ? 'Ancienne version de Konvert mise à la corbeille' : `${list.length} anciennes versions de Konvert mises à la corbeille`, 'ok');
  });
  async function loadProfile() {
    const p = await k.profileGet();
    profile = { ...p, name: p.name || '', handle: p.handle || '', bio: p.bio || '' };
    renderProfile();
  }
  loadProfile();

  // Sous le nom : la version, et si elle est à jour quand GitHub répond
  let version = { newer: false };
  let checkedAt = 0;
  async function checkVersion() {
    checkedAt = Date.now();
    const v = await k.appVersion();
    // Sans réponse, une mise à jour déjà trouvée reste affichée
    if (!v.latest && version.newer) return v;
    version = v;
    const sub = $('#me-sub');
    sub.classList.toggle('ok', !!v.latest && !v.newer);
    sub.classList.toggle('new', v.newer);
    sub.textContent = v.latest && !v.newer ? `À jour · ${v.current}` : `Version ${v.current}`;
    $('#update-pill').hidden = !v.newer;
    $('#update-text').textContent = v.newer ? `Télécharger la ${v.latest}` : '';
    $('#app-version').textContent = `Konvert ${v.current}`;
    $('#app-version-hint').textContent = v.newer ? `La version ${v.latest} est disponible`
      : v.latest ? 'Tu as la dernière version' : 'Impossible de vérifier. Regarde ta connexion internet.';
    $('#check-update span').textContent = v.newer ? `Télécharger la ${v.latest}` : 'Rechercher une mise à jour';
    $('#check-update use').setAttribute('href', v.newer ? '#i-download' : '#i-retry');
    return v;
  }
  /* ---------- Astuces de Konverto ---------- */

  // Il sort du bas de l'écran une fois par page et par lancement, puis repart tout seul
  const TIPS = {
    download: [
      'Tu peux coller plusieurs liens d’un coup : ils se téléchargent les uns après les autres.',
      'Un lien copié ? Colle-le n’importe où dans la fenêtre, il arrive tout seul dans la barre.',
      'Pour de la musique, choisis .mp3 : ça se lit sur tous les appareils.',
      '« Passage » garde seulement un morceau de la vidéo, par exemple de 1:20 à 2:05.',
      'Instagram ou une vidéo privée ne passe pas ? Active les cookies du navigateur dans les réglages.',
      'Perdu ? La page Aide, dans le menu à gauche, montre tout en images.',
    ],
    convert: [
      'Glisse tes fichiers directement dans la fenêtre, pas besoin de les chercher.',
      'Une petite vidéo en .gif, c’est parfait pour un mème.',
      'Le fichier converti arrive à côté de l’original. Tu peux changer ça dans les réglages.',
    ],
    profile: [
      'Appuie sur le signet d’un fichier terminé pour le garder sur ton profil.',
      'Ton profil est sauvegardé dès que tu le modifies.',
    ],
    settings: [
      'Un site ne marche plus ? « Réparer » remet les téléchargements à jour.',
      'Tu changes d’ordinateur ? « Exporter » emporte ton profil et tes réglages.',
    ],
  };
  let tipsOn = true;
  let tipsClosed = false;
  let tipTimer = 0;
  let tipLeave = 0;
  const tipShown = new Set();
  const tipIndex = {};
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  function hideTip() {
    clearTimeout(tipTimer);
    const dock = $('#tip');
    if (dock.hidden) return;
    dock.classList.add('leaving');
    setTimeout(() => { dock.hidden = true; dock.classList.remove('leaving'); }, reducedMotion.matches ? 0 : 200);
  }
  function showTip(view, next) {
    const list = TIPS[view];
    tipIndex[view] = next ? (tipIndex[view] + 1) % list.length : Math.floor(Math.random() * list.length);
    $('#tip-text').textContent = list[tipIndex[view]];
    $('#tip').dataset.view = view;
    $('#tip').dataset.mood = '';
    $('#tip-next').hidden = false;
    $('#tip').hidden = false;
    clearTimeout(tipLeave);
    tipLeave = setTimeout(() => { if (!$('#tip').matches(':hover')) hideTip(); }, 14000);
  }
  function scheduleTip(view) {
    clearTimeout(tipTimer);
    if (!$('#tip').hidden) hideTip();
    if (!tipsOn || tipsClosed || !TIPS[view] || tipShown.has(view)) return;
    tipTimer = setTimeout(() => {
      if (currentView !== view || $$('.job').length || authOpen() || touring()) return; // pas pendant un téléchargement ni la visite
      tipShown.add(view);
      showTip(view);
    }, 1400);
  }
  // Konverto réagit : content quand un gros téléchargement finit, inquiet en cas d'erreur
  const CHEERS = ['Et voilà, c’est prêt !', 'Bien joué, tout est arrivé.', 'Livraison terminée !', 'Hop, c’est dans ton dossier.'];
  const WORRIES = ['Oups, ça n’a pas marché. Le message sur la carte dit pourquoi.', 'Aïe, un souci. Tu peux réessayer avec le bouton de la carte.'];
  let doneCount = 0;
  function reactKonverto(mood, text) {
    if (!tipsOn || authOpen() || touring() || !['download', 'convert'].includes(currentView)) return;
    clearTimeout(tipTimer);
    const dock = $('#tip');
    dock.dataset.view = currentView;
    dock.dataset.mood = mood;
    $('#tip-text').textContent = text;
    $('#tip-next').hidden = true;
    dock.hidden = false;
    clearTimeout(tipLeave);
    tipLeave = setTimeout(() => { if (!dock.matches(':hover')) hideTip(); }, 6000);
  }
  k.onJob((d) => {
    if (d.status === 'done') {
      doneCount += 1;
      const big = (d.size || 0) > 150e6 || (d.count || 0) > 1;
      if (big || doneCount === 1 || doneCount % 5 === 0) reactKonverto('joy', d.count > 1 ? `${d.count} fichiers d’un coup, bravo !` : CHEERS[doneCount % CHEERS.length]);
    } else if (d.status === 'error') reactKonverto('worried', WORRIES[Math.floor(Math.random() * WORRIES.length)]);
  });

  /* ---------- Tenues de Konverto, débloquées en utilisant Konvert ---------- */
  const OUTFITS = [
    { id: '', name: 'Aucune', need: () => true, hint: '' },
    { id: 'cap', name: 'Casquette', need: (s) => s.downloads >= 10, hint: '10 téléchargements' },
    { id: 'glasses', name: 'Lunettes', need: (s) => s.conversions >= 10, hint: '10 conversions' },
    { id: 'bow', name: 'Nœud papillon', need: (s) => s.downloads + s.conversions >= 50, hint: '50 fichiers' },
    { id: 'crown', name: 'Couronne', need: (s) => s.downloads + s.conversions >= 200 || profile.role === 'owner', hint: '200 fichiers' },
    { id: 'santa', name: 'Bonnet de Noël', need: () => new Date().getMonth() === 11, hint: 'En décembre' },
    { id: 'witch', name: 'Chapeau de sorcière', need: () => new Date().getMonth() === 9, hint: 'En octobre' },
  ];
  const OUTFIT_SVG = {
    cap: '<path d="M118 112c2-34 30-52 64-52s62 18 64 52z" fill="#e5484d"/><path d="M170 108h112c6 0 6 10 0 10H170z" fill="#c13a3f"/><circle cx="182" cy="60" r="6" fill="#c13a3f"/>',
    glasses: '<rect x="116" y="148" width="52" height="38" rx="12" fill="#15161a"/><rect x="176" y="148" width="52" height="38" rx="12" fill="#15161a"/><path d="M166 160h12" stroke="#15161a" stroke-width="6"/><path d="M126 156l14 0" stroke="#fff" stroke-opacity=".35" stroke-width="4" stroke-linecap="round"/>',
    bow: '<path d="M182 252l-30-16v32zM182 252l30-16v32z" fill="#7c5cff"/><circle cx="182" cy="252" r="8" fill="#5b3fd6"/>',
    crown: '<path d="M140 104l-6-44 26 22 22-30 22 30 26-22-6 44z" fill="#f5c542" stroke="#d9a520" stroke-width="3" stroke-linejoin="round"/><circle cx="182" cy="90" r="6" fill="#e5484d"/>',
    santa: '<path d="M124 108c10-40 50-58 92-44 22 8 40 22 56 46l-18 6c-12-14-26-24-40-28z" fill="#e5484d"/><rect x="116" y="100" width="134" height="20" rx="10" fill="#fff"/><circle cx="270" cy="114" r="12" fill="#fff"/>',
    witch: '<path d="M110 112h144c8 0 8 10 0 10H110c-8 0-8-10 0-10z" fill="#2b2140"/><path d="M140 114c10-30 22-60 60-84-6 26-6 56 20 84z" fill="#3a2d58"/><rect x="146" y="102" width="70" height="10" fill="#7c5cff"/>',
  };
  let myStats = { downloads: 0, conversions: 0 };
  function paintOutfit() {
    const id = settingsCache?.outfit || '';
    const o = OUTFITS.find((x) => x.id === id);
    $('#tip-outfit').innerHTML = o && o.need(myStats) ? OUTFIT_SVG[id] || '' : '';
  }
  function renderOutfits(st) {
    myStats = { downloads: 0, conversions: 0, ...st };
    const cur = settingsCache?.outfit || '';
    $('#outfit-list').replaceChildren(...OUTFITS.map((o) => {
      const ok = o.need(myStats);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'outfit-btn';
      b.disabled = !ok;
      b.setAttribute('aria-pressed', String(o.id === cur));
      b.title = ok ? o.name : `À débloquer : ${o.hint}`;
      b.innerHTML = `<svg viewBox="0 0 352 288" aria-hidden="true"><image href="img/peek.webp" width="352" height="288"/>${OUTFIT_SVG[o.id] || ''}</svg><span></span>`;
      $('span', b).textContent = ok ? o.name : o.hint;
      b.addEventListener('click', () => {
        settingsCache = { ...settingsCache, outfit: o.id };
        k.setSettings({ outfit: o.id });
        renderOutfits(myStats);
        toast(o.id ? `Konverto porte : ${o.name.toLowerCase()}` : 'Konverto sans tenue');
      });
      return b;
    }));
    paintOutfit();
  }

  $('#tip-next').addEventListener('click', () => showTip($('#tip').dataset.view, true));
  $('#tip-close').addEventListener('click', () => {
    tipsClosed = true;
    hideTip();
  });
  $('#tip').addEventListener('mouseleave', () => {
    clearTimeout(tipLeave);
    tipLeave = setTimeout(hideTip, 4000);
  });

  /* ---------- Nouveautés, une fois après chaque mise à jour ---------- */

  const NEWS = {
    '1.4.6': [
      ['download', 'Des téléchargements plus clairs', 'Chaque carte montre l’étape en cours : lien, téléchargement, finition. Avec la vitesse, le temps restant et la taille du fichier.'],
      ['help', 'Une page Aide', 'Des guides en images et les questions fréquentes, avec une recherche. Elle est dans le menu à gauche.'],
      ['spark', 'Konverto plus discret', 'Fini les grandes images : Konverto sort du bas de l’écran avec une astuce, puis repart.'],
    ],
  };
  function checkNews(s) {
    if (!s.appVersion || s.seenVersion === s.appVersion) return;
    k.setSettings({ seenVersion: s.appVersion });
    if (!s.firstRun && NEWS[s.appVersion]) openNews(s.appVersion);
  }
  function openNews(v) {
    $('#news-version').textContent = `Version ${v}`;
    $('#news-list').replaceChildren(...NEWS[v].map(([ic, title, text], i) => {
      const li = document.createElement('li');
      li.style.setProperty('--i', i);
      li.innerHTML = `<span class="news-ic">${icon(ic)}</span><span><b></b><span></span></span>`;
      $('b', li).textContent = title;
      $('span > span', li).textContent = text;
      return li;
    }));
    const m = $('#news-modal');
    m.hidden = false;
    m.classList.remove('leaving');
    setTimeout(() => $('#news-ok').focus(), 50);
  }
  function closeNews() {
    const m = $('#news-modal');
    if (m.hidden) return;
    m.classList.add('leaving');
    setTimeout(() => { m.hidden = true; m.classList.remove('leaving'); }, 150);
  }
  $('#news-ok').addEventListener('click', closeNews);
  $('#news-close').addEventListener('click', closeNews);
  $('#news-help').addEventListener('click', () => { closeNews(); showView('help'); });
  $('#news-modal').addEventListener('mousedown', (e) => e.target === e.currentTarget && closeNews());
  document.addEventListener('keydown', (e) => e.key === 'Escape' && closeNews());
  window.__openNews = openNews; // pour les tests

  /* ---------- Aide ---------- */

  // Recherche sans accents ni majuscules, et filtre par sujet
  const plain = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  let helpTopic = 'all';
  function filterHelp() {
    const words = plain($('#help-q').value.trim()).split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const el of $$('#guides .guide, #faq details')) {
      const topicOk = helpTopic === 'all' || el.dataset.topic.split(' ').includes(helpTopic);
      const text = el.dataset.plain ||= plain(el.textContent);
      const ok = topicOk && words.every((w) => text.includes(w));
      el.hidden = !ok;
      if (ok) shown += 1;
      // Une recherche ouvre les réponses qui correspondent
      if (el.tagName === 'DETAILS') el.open = ok && words.length > 0;
    }
    $('#faq').hidden = !$$('#faq details').some((d) => !d.hidden);
    $('.help-faq-title').hidden = $('#faq').hidden;
    $('#help-empty').hidden = shown > 0;
  }
  $('#help-q').addEventListener('input', filterHelp);
  $('#help-q').addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && e.target.value) {
      e.target.value = '';
      filterHelp();
    }
  });
  $('#help-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    helpTopic = chip.dataset.topic;
    $$('#help-chips .chip').forEach((c) => c.setAttribute('aria-selected', String(c === chip)));
    filterHelp();
  });
  $$('.help-go').forEach((b) => b.addEventListener('click', () => {
    showView(b.dataset.go);
    if (b.dataset.focus) {
      const target = $(b.dataset.focus);
      target.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      target.classList.add('flash');
      setTimeout(() => target.classList.remove('flash'), 1600);
    }
  }));
  if (!IS_MAC) $$('.mod-key').forEach((k) => (k.textContent = 'Ctrl'));
  // Une seule réponse ouverte à la fois, sauf pendant une recherche
  $('#faq').addEventListener('toggle', (e) => {
    if (!e.target.open || $('#help-q').value.trim()) return;
    $$('#faq details[open]').forEach((d) => d !== e.target && (d.open = false));
  }, true);

  /* ---------- Compte : créer un compte ou se connecter, une seule fois par appareil ---------- */

  let account = { enabled: false, user: null };
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const authOpen = () => !$('#auth').hidden;

  function authStep(name) {
    const cur = $('.auth-step:not([hidden])');
    const next = $(`.auth-step[data-step="${name}"]`);
    if (cur === next) return;
    $$('.auth-error, .auth-ok').forEach((e) => (e.hidden = true));
    if (cur) cur.hidden = true;
    next.hidden = false;
    next.classList.remove('entering');
    void next.offsetWidth;
    next.classList.add('entering');
    // Le mail tapé suit d'un écran à l'autre
    const mail = $('#su-email').value || $('#si-email').value;
    if (name === 'signin' && !$('#si-email').value) $('#si-email').value = mail;
    if (name === 'reset') $('#rs-email').value = $('#si-email').value;
    if (name === 'signup' && !$('#su-pseudo').value && profile.handle) $('#su-pseudo').value = profile.handle;
    if (name === 'profile') {
      paintAvatar($('#sp-avatar'), profile.name, signupPhoto?.url || profile.avatar);
      $('#sp-bio').value = profile.bio || '';
      $('#sp-count').textContent = `${$('#sp-bio').value.length}/80`;
    }
    setTimeout(() => $('input, textarea, button.primary', next)?.focus(), 60);
  }
  function openAuth(step = 'welcome') {
    hideTip(true);
    $('#auth').hidden = false;
    $('#auth').classList.remove('leaving');
    $$('.auth-step').forEach((s) => (s.hidden = true));
    authStep(step);
  }
  function closeAuth() {
    const a = $('#auth');
    a.classList.add('leaving');
    setTimeout(() => { a.hidden = true; a.classList.remove('leaving'); }, reduced() ? 0 : 220);
  }
  $('#auth').addEventListener('click', (e) => {
    const to = e.target.closest('[data-to]');
    if (to) authStep(to.dataset.to);
    const eye = e.target.closest('.pw-eye');
    if (eye) {
      const input = eye.previousElementSibling;
      input.type = input.type === 'password' ? 'text' : 'password';
      eye.classList.toggle('on', input.type === 'text');
      eye.title = input.type === 'text' ? 'Cacher' : 'Afficher';
    }
  });

  function showError(id, msg) {
    const el = $(id);
    el.textContent = msg;
    el.hidden = !msg;
  }
  // Bouton occupé pendant l'appel au serveur
  async function busy(btn, fn) {
    if (btn.disabled) return;
    btn.disabled = true;
    btn.classList.add('loading');
    try { return await fn(); } finally { btn.disabled = false; btn.classList.remove('loading'); }
  }
  // Une erreur montre aussi le champ en cause, avec un petit mouvement
  function shake(input) {
    input?.closest('.edit-field')?.classList.add('bad');
    if (input && !reduced()) input.closest('.edit-field').animate([{ translate: '0' }, { translate: '-5px' }, { translate: '4px' }, { translate: '-2px' }, { translate: '0' }], { duration: 280, easing: 'ease-out' });
    input?.focus();
  }
  $('#auth').addEventListener('input', (e) => {
    const field = e.target.closest('.edit-field');
    if (!field?.classList.contains('bad')) return;
    field.classList.remove('bad');
    $('.auth-error', e.target.closest('.auth-step')).hidden = true;
  });

  // Âge d'après la date de naissance, comme le serveur
  function ageFrom(value) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
    if (!m) return -1;
    const now = new Date();
    let age = now.getFullYear() - +m[1];
    if (now.getMonth() + 1 < +m[2] || (now.getMonth() + 1 === +m[2] && now.getDate() < +m[3])) age -= 1;
    return age;
  }
  $('#su-birth').max = new Date().toISOString().slice(0, 10);

  // Force du mot de passe : trois barres
  $('#su-pass').addEventListener('input', (e) => {
    const v = e.target.value;
    const level = !v ? 0 : v.length < 8 ? 1 : (/[a-z]/i.test(v) && /\d/.test(v) && (v.length >= 12 || /[^a-z0-9]/i.test(v))) ? 3 : 2;
    $('#su-meter').dataset.level = level;
    $('#su-pass-hint').textContent = ['Au moins 8 caractères', 'Trop court', 'Correct. Ajoute des chiffres ou des signes pour le renforcer.', 'Solide'][level];
  });

  // Pseudo : nettoyé en direct, puis on demande s'il est libre
  let pseudoTimer;
  const cleanHandle = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '.').replace(/[^a-z0-9._]/g, '').slice(0, 24);
  const watchPseudo = (input, hintSel) => input.addEventListener('input', (e) => {
    const clean = e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, '');
    if (clean !== e.target.value) e.target.value = clean;
    const hint = $(hintSel);
    hint.className = '';
    hint.textContent = 'Lettres, chiffres, points et tirets bas';
    clearTimeout(pseudoTimer);
    if (clean.length < 3) return;
    pseudoTimer = setTimeout(async () => {
      const r = await k.accountPseudo(clean);
      if (input.value !== clean || r.error) return;
      hint.className = r.free ? 'ok' : 'bad';
      hint.textContent = r.free ? `@${clean} est libre` : `@${clean} est déjà pris`;
    }, 450);
  });
  watchPseudo($('#su-pseudo'), '#su-pseudo-hint');
  watchPseudo($('#cp-pseudo'), '#cp-pseudo-hint');
  $('#cp-birth').max = $('#su-birth').max;

  /* Google et Discord : la connexion se fait dans le navigateur, puis revient ici */
  let socialFrom = 'welcome';
  function renderSocial() {
    const p = account.providers || {};
    $$('.social').forEach((s) => (s.hidden = !p.google && !p.discord));
    $$('[data-social="google"]').forEach((b) => (b.hidden = !p.google));
    $$('[data-social="discord"]').forEach((b) => (b.hidden = !p.discord));
  }
  $('#auth').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-social]');
    if (!b) return;
    const which = b.dataset.social;
    socialFrom = $('.auth-step:not([hidden])').dataset.step;
    $('#oauth-title').textContent = which === 'google' ? 'Connexion avec Google' : 'Connexion avec Discord';
    authStep('oauth');
    const r = await (which === 'google' ? k.accountGoogle() : k.accountDiscord());
    if (r.error) {
      authStep(socialFrom);
      if (r.error !== 'Connexion annulée') showError(socialFrom === 'signin' ? '#si-error' : '#w-error', r.error);
      return;
    }
    afterAccount(r);
  });
  $('#oauth-cancel').addEventListener('click', () => k.accountCancel());

  // Après Google ou Discord : profil à compléter la première fois, sinon directement dans l'app
  async function afterAccount(r) {
    account = r;
    renderAccount();
    if (r.needsProfile) return openComplete(r.hints || {});
    profile = { ...profile, ...r.profile };
    renderProfile();
    closeAuth();
    toast(`Content de te revoir${profile.name ? `, ${profile.name}` : ''} !`, 'ok');
  }
  function openComplete(hints) {
    if ($('#auth').hidden) openAuth('complete');
    else authStep('complete');
    $('#cp-sub').textContent = hints.name ? `Bienvenue ${hints.name} ! Choisis ton pseudo et indique ta date de naissance.` : 'Choisis ton pseudo et indique ta date de naissance.';
    $('#cp-pseudo').value = cleanHandle(hints.pseudo || hints.name);
    $('#cp-pseudo').dispatchEvent(new Event('input', { bubbles: true }));
    $('#cp-birth').value = '';
    $('#cp-error').hidden = true;
    signupPhoto = null;
    socialPhoto = hints.photo || '';
  }
  let socialPhoto = '';
  $('#auth [data-step="complete"]').addEventListener('submit', (e) => {
    e.preventDefault();
    const birthdate = $('#cp-birth').value;
    const pseudo = $('#cp-pseudo').value.trim();
    const age = ageFrom(birthdate);
    const err = (msg, input) => { showError('#cp-error', msg); shake(input); };
    if (age < 0 || age > 120) return err('Indique ta date de naissance', $('#cp-birth'));
    if (age < 13) return err('Il faut avoir au moins 13 ans pour créer un compte', $('#cp-birth'));
    if (!/^[a-z0-9._]{3,24}$/.test(pseudo)) return err('Pseudo : 3 à 24 caractères, lettres, chiffres, points et tirets bas', $('#cp-pseudo'));
    busy($('#cp-submit'), async () => {
      const r = await k.accountComplete({ pseudo, birthdate });
      if (r.error) return err(r.error, /pseudo/i.test(r.error) ? $('#cp-pseudo') : /naissance|ans/.test(r.error) ? $('#cp-birth') : null);
      account = r;
      profile = { ...profile, ...r.profile };
      renderProfile();
      renderAccount();
      // La photo du compte Google ou Discord est proposée d'office
      if (socialPhoto) {
        const photo = await k.fetchPhoto(socialPhoto);
        if (photo) signupPhoto = photo;
      }
      authStep('profile');
      if (signupPhoto) paintAvatar($('#sp-avatar'), profile.name, signupPhoto.url);
    });
  });
  $('#cp-out').addEventListener('click', async () => {
    account = await k.accountSignOut();
    renderAccount();
    profile = { ...profile, role: (await k.profileGet()).role };
    renderProfile();
    $('#cp-pseudo').value = '';
    authStep('welcome');
  });

  $('#auth [data-step="signup"]').addEventListener('submit', (e) => {
    e.preventDefault();
    const email = $('#su-email').value.trim();
    const password = $('#su-pass').value;
    const birthdate = $('#su-birth').value;
    const pseudo = $('#su-pseudo').value.trim();
    const age = ageFrom(birthdate);
    const err = (msg, input) => { showError('#su-error', msg); shake(input); };
    if (!/^\S+@\S+\.\S+$/.test(email)) return err('Écris ton mail, par exemple toi@exemple.com', $('#su-email'));
    if (password.length < 8) return err('Mot de passe trop court : au moins 8 caractères', $('#su-pass'));
    if (age < 0 || age > 120) return err('Indique ta date de naissance', $('#su-birth'));
    if (age < 13) return err('Il faut avoir au moins 13 ans pour créer un compte', $('#su-birth'));
    if (!/^[a-z0-9._]{3,24}$/.test(pseudo)) return err('Pseudo : 3 à 24 caractères, lettres, chiffres, points et tirets bas', $('#su-pseudo'));
    busy($('#su-submit'), async () => {
      const r = await k.accountSignUp({ email, password, birthdate, pseudo });
      if (r.error) {
        const field = /pseudo/i.test(r.error) ? '#su-pseudo' : /mail|compte existe/i.test(r.error) ? '#su-email' : /passe/i.test(r.error) ? '#su-pass' : /naissance|ans/.test(r.error) ? '#su-birth' : null;
        return err(r.error, field && $(field));
      }
      account = r;
      profile = { ...profile, ...r.profile };
      renderProfile();
      renderAccount();
      $('#su-pass').value = '';
      authStep('profile');
    });
  });

  // Étape 2 : photo et bio, puis la visite avec Konverto
  let signupPhoto;
  $('#sp-photo').addEventListener('click', async () => {
    const r = await k.pickPhoto();
    if (!r) return;
    if (r.error) return showError('#sp-error', r.error);
    signupPhoto = r;
    paintAvatar($('#sp-avatar'), profile.name, r.url);
  });
  $('#sp-bio').addEventListener('input', (e) => ($('#sp-count').textContent = `${e.target.value.length}/80`));
  function finishSignup() {
    signupPhoto = undefined;
    closeAuth();
    setTimeout(startTour, reduced() ? 50 : 420);
  }
  $('#sp-skip').addEventListener('click', finishSignup);
  $('#sp-done').addEventListener('click', () => busy($('#sp-done'), async () => {
    const bio = $('#sp-bio').value;
    if (!signupPhoto && bio === (profile.bio || '')) return finishSignup();
    const r = await k.profileSave({ name: profile.name, handle: profile.handle, bio, avatar: signupPhoto?.path });
    if (r.error) return showError('#sp-error', r.error);
    const { saved, ...next } = r;
    profile = next;
    renderProfile();
    finishSignup();
  }));

  $('#auth [data-step="signin"]').addEventListener('submit', (e) => {
    e.preventDefault();
    const email = $('#si-email').value.trim();
    const password = $('#si-pass').value;
    if (!email) return showError('#si-error', 'Écris ton mail'), shake($('#si-email'));
    if (!password) return showError('#si-error', 'Écris ton mot de passe'), shake($('#si-pass'));
    busy($('#si-submit'), async () => {
      const r = await k.accountSignIn({ email, password });
      if (r.error) return showError('#si-error', r.error), shake(/passe|incorrect/.test(r.error) ? $('#si-pass') : null);
      account = r;
      profile = { ...profile, ...r.profile };
      renderProfile();
      renderAccount();
      $('#si-pass').value = '';
      closeAuth();
      toast(`Content de te revoir${profile.name ? `, ${profile.name}` : ''} !`, 'ok');
    });
  });

  $('#auth [data-step="reset"]').addEventListener('submit', (e) => {
    e.preventDefault();
    const email = $('#rs-email').value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) return showError('#rs-error', 'Écris le mail de ton compte'), shake($('#rs-email'));
    busy($('#rs-submit'), async () => {
      const r = await k.accountReset(email);
      if (r?.error && !/incorrect/.test(r.error)) return showError('#rs-error', r.error);
      // On ne dit jamais si un compte existe pour ce mail
      showError('#rs-error', '');
      $('#rs-ok').hidden = false;
    });
  });

  // Réglages → Compte
  function renderAccount() {
    $('#set-account').hidden = !account.enabled;
    renderSocial();
    const u = account.user;
    const via = { google: 'avec Google', discord: 'avec Discord' }[u?.provider] || '';
    $('#acc-email').textContent = u ? u.email || `@${u.pseudo || profile.handle}` : 'Pas connecté';
    $('#acc-hint').textContent = u ? `@${u.pseudo || profile.handle} · connecté ${via ? `${via} ` : ''}sur cet ordinateur, même après les mises à jour` : '';
    $('#acc-out').hidden = !u;
  }
  $('#acc-out').addEventListener('click', async () => {
    account = await k.accountSignOut();
    renderAccount();
    // Le badge et le panneau admin suivent le compte
    profile = { ...profile, role: (await k.profileGet()).role };
    renderProfile();
    toast('Tu es déconnecté', 'ok');
    openAuth('welcome');
  });

  async function startAccount() {
    account = await k.accountStatus();
    renderAccount();
    if (!account.enabled) return;
    if (!account.user) return openAuth('welcome');
    if (account.needsProfile) return openComplete(account.hints || {});
    // Déjà connecté sur cet appareil : on renouvelle en arrière-plan, sans rien demander
    const r = await k.accountRefresh();
    if (r.error) return;
    account = r;
    renderAccount();
    if (!r.user) return openAuth('signin');
    if (r.needsProfile) return openComplete(r.hints || {});
    profile = { ...profile, ...r.profile };
    renderProfile();
  }

  /* ---------- Visite guidée : Konverto vole d'un endroit à l'autre ---------- */

  const TOUR = [
    { title: 'Salut, moi c’est Konverto !', text: 'Je vais te montrer Konvert en quelques secondes. Suis-moi !' },
    { at: '#composer', view: 'download', text: 'Colle ici le lien d’une vidéo : YouTube, TikTok, Instagram… Tu peux aussi coller n’importe où dans la fenêtre.' },
    { at: '#view-download .col-format', view: 'download', text: 'Choisis le format. .mp4 pour une vidéo, .mp3 pour la musique. Dans le doute, garde .mp4.' },
    { at: '.activity', text: 'Tes téléchargements arrivent ici. Tu vois chaque étape, la vitesse et le temps restant.' },
    { at: '.nav-item[data-view="convert"]', text: 'Ici, tu changes le format d’un fichier que tu as déjà sur ton ordinateur.' },
    { at: '.nav-item[data-view="help"]', text: 'Perdu ? L’Aide explique tout en images.' },
    { at: '.me', text: 'Ton profil est ici, et les réglages juste à côté.' },
    { title: 'À toi de jouer !', text: 'Je repasserai de temps en temps avec une astuce. Bon téléchargement !' },
  ];
  const GHOST = { w: 104, h: 114 };
  let tourAt = -1;
  let ghostPos = null;
  let flight = null;
  const touring = () => tourAt >= 0;

  function startTour() {
    hideTip(true);
    showView('download', { animate: false });
    $('#tour').hidden = false;
    $('#tour').classList.remove('leaving');
    $('#tour-dots').replaceChildren(...TOUR.map(() => document.createElement('i')));
    ghostPos = null;
    tourAt = -1;
    tourGo(0);
  }
  function endTour() {
    tourAt = -1;
    flight?.cancel();
    $('#tour').classList.add('leaving');
    setTimeout(() => { $('#tour').hidden = true; $('#tour').classList.remove('leaving'); }, reduced() ? 0 : 260);
  }

  // Où se poser : à côté de l'élément montré, du côté où il y a de la place
  function placeFor(step) {
    const W = innerWidth, H = innerHeight;
    const el = step.at && $(step.at);
    const r = el && el.getBoundingClientRect();
    const bubbleW = Math.min(300, W - 48);
    if (!r || !r.width) {
      const x = Math.round(W / 2 - (GHOST.w + 16 + bubbleW) / 2);
      return { spot: null, ghost: { x, y: Math.round(H / 2 - GHOST.h / 2) }, bubble: 'right', flip: false };
    }
    const clampY = (y) => Math.max(16, Math.min(H - GHOST.h - 16, y));
    const spot = { x: r.left - 6, y: r.top - 6, w: r.width + 12, h: r.height + 12 };
    const roomRight = W - r.right, roomLeft = r.left;
    const need = GHOST.w + 16 + bubbleW + 24;
    if (roomRight >= need || (roomRight >= roomLeft && roomRight >= GHOST.w + 32)) {
      return { spot, ghost: { x: r.right + 16, y: clampY(r.top + Math.min(r.height, 200) / 2 - GHOST.h / 2) }, bubble: roomRight >= need ? 'right' : 'below', flip: true };
    }
    if (roomLeft >= need) {
      return { spot, ghost: { x: r.left - 16 - GHOST.w, y: clampY(r.top + Math.min(r.height, 200) / 2 - GHOST.h / 2) }, bubble: 'left', flip: false };
    }
    // Pas de place sur les côtés : au-dessus ou en dessous de l'élément
    const below = H - r.bottom > r.top;
    const x = Math.max(16, Math.min(W - GHOST.w - bubbleW - 32, r.left + 24));
    return { spot, ghost: { x, y: below ? Math.min(H - GHOST.h - 16, r.bottom + 12) : Math.max(16, r.top - GHOST.h - 12) }, bubble: 'right', flip: false };
  }

  function placeBubble(p) {
    const b = $('#tour-bubble');
    const W = innerWidth, H = innerHeight;
    const bw = b.offsetWidth, bh = b.offsetHeight;
    let x, y;
    if (p.bubble === 'right') { x = p.ghost.x + GHOST.w + 12; y = p.ghost.y + 8; }
    else if (p.bubble === 'left') { x = p.ghost.x - bw - 12; y = p.ghost.y + 8; }
    else { x = p.ghost.x - bw / 2 + GHOST.w / 2; y = p.ghost.y + GHOST.h + 8; }
    x = Math.max(16, Math.min(W - bw - 16, x));
    y = Math.max(16, Math.min(H - bh - 16, y));
    b.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    b.dataset.side = p.bubble;
  }

  function placeSpot(spot) {
    const s = $('#tour-spot');
    s.classList.toggle('none', !spot);
    if (!spot) return;
    s.style.transform = `translate(${spot.x}px, ${spot.y}px)`;
    s.style.width = `${spot.w}px`;
    s.style.height = `${spot.h}px`;
  }

  async function tourGo(i, { instant = false } = {}) {
    const step = TOUR[i];
    const first = tourAt < 0;
    tourAt = i;
    if (step.view) showView(step.view, { animate: false });
    if (step.at) $(step.at)?.scrollIntoView({ block: 'nearest' });
    await new Promise(requestAnimationFrame);
    const p = placeFor(step);

    $$('#tour-dots i').forEach((d, n) => d.classList.toggle('on', n === i));
    $('#tour-title').textContent = step.title || '';
    $('#tour-title').hidden = !step.title;
    $('#tour-text').textContent = step.text;
    $('#tour-next').textContent = i === TOUR.length - 1 ? 'Terminer' : i === 0 ? 'C’est parti' : 'Suivant';
    $('#tour-skip').hidden = i === TOUR.length - 1;
    $('#tour-ghost img').classList.toggle('flip', p.flip);

    const ghost = $('#tour-ghost');
    const bubble = $('#tour-bubble');
    const to = p.ghost;
    placeSpot(p.spot);
    bubble.classList.remove('show');

    if (first || instant || reduced() || !ghostPos) {
      // Arrivée : il monte doucement depuis le bas de l'écran
      flight?.cancel();
      ghost.style.transform = `translate(${to.x}px, ${to.y}px)`;
      if (first && !reduced()) {
        flight = ghost.animate([
          { transform: `translate(${to.x}px, ${innerHeight + 40}px) rotate(-6deg)`, opacity: 0 },
          { transform: `translate(${to.x}px, ${to.y - 14}px) rotate(3deg)`, opacity: 1, offset: 0.75 },
          { transform: `translate(${to.x}px, ${to.y}px) rotate(0deg)`, opacity: 1 },
        ], { duration: 900, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
        await flight.finished.catch(() => {});
      }
    } else {
      // Vol : il glisse en arc, penché dans le sens où il va
      const from = ghostPos;
      const dx = to.x - from.x, dy = to.y - from.y;
      const dist = Math.hypot(dx, dy);
      const lift = Math.min(90, 24 + dist * 0.18);
      const tilt = Math.max(-14, Math.min(14, dx * 0.03));
      const mid = (t, a, b) => a + (b - a) * t;
      flight?.cancel();
      flight = ghost.animate([
        { transform: `translate(${from.x}px, ${from.y}px) rotate(0deg)` },
        { transform: `translate(${mid(0.25, from.x, to.x)}px, ${mid(0.25, from.y, to.y) - lift * 0.75}px) rotate(${tilt}deg)`, offset: 0.25 },
        { transform: `translate(${mid(0.6, from.x, to.x)}px, ${mid(0.6, from.y, to.y) - lift}px) rotate(${tilt}deg)`, offset: 0.6 },
        { transform: `translate(${to.x}px, ${to.y - 6}px) rotate(${-tilt * 0.3}deg)`, offset: 0.9 },
        { transform: `translate(${to.x}px, ${to.y}px) rotate(0deg)` },
      ], { duration: Math.max(700, Math.min(1400, dist * 1.1)), easing: 'cubic-bezier(0.45, 0, 0.25, 1)' });
      ghost.style.transform = `translate(${to.x}px, ${to.y}px)`;
      await flight.finished.catch(() => {});
    }
    if (tourAt !== i) return;
    ghostPos = to;
    placeBubble(p);
    bubble.classList.add('show');
    $('#tour-next').focus({ preventScroll: true });
  }

  $('#tour-next').addEventListener('click', () => (tourAt >= TOUR.length - 1 ? endTour() : tourGo(tourAt + 1)));
  $('#tour-skip').addEventListener('click', endTour);
  document.addEventListener('keydown', (e) => {
    if (!touring()) return;
    if (e.key === 'Escape') endTour();
    if (e.key === 'ArrowRight' && tourAt < TOUR.length - 1) tourGo(tourAt + 1);
    if (e.key === 'ArrowLeft' && tourAt > 0) tourGo(tourAt - 1);
  });
  window.addEventListener('resize', () => touring() && tourGo(tourAt, { instant: true }));
  $('#help-tour').addEventListener('click', startTour);
  window.__startTour = startTour; // pour les tests

  startAccount();

  /* ---------- Panneau admin ---------- */

  const day = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const copy = async (text, done) => {
    await k.copyText(text);
    toast(done, 'ok');
  };
  async function loadAccess() {
    const a = await k.adminAccess();
    $('#device-id').textContent = a.id;
    $('#row-grant').hidden = a.role !== 'owner';
    $('#activate-form').hidden = a.role === 'owner';
    $('#activate-title').textContent = a.role === 'admin' ? 'Tu es admin' : 'Tu as une clé admin ?';
    $('#activate-hint').textContent = a.role === 'admin' ? `Jusqu’au ${day(a.exp)}. Colle une nouvelle clé pour prolonger` : 'Envoie ton identifiant à l’owner, puis colle ici la clé reçue';
  }
  async function loadStats(force) {
    const s = await k.adminStats(force);
    if (s.error) {
      $('#st-note').textContent = s.error;
      return;
    }
    $('#st-total').textContent = s.total.toLocaleString('fr-FR');
    $('#st-win').textContent = s.win.toLocaleString('fr-FR');
    $('#st-mac').textContent = s.mac.toLocaleString('fr-FR');
    const max = Math.max(1, ...s.versions.map((v) => v.win + v.mac));
    $('#st-versions').replaceChildren(...s.versions.map((v) => {
      const li = document.createElement('li');
      li.title = `${day(v.date)} : ${v.win} Windows, ${v.mac} Mac`;
      li.innerHTML = '<span class="mono"></span><span class="track"><i class="win"></i><i class="mac"></i></span><b></b>';
      $('.mono', li).textContent = v.version;
      $('.win', li).style.width = `${(v.win / max) * 100}%`;
      $('.mac', li).style.width = `${(v.mac / max) * 100}%`;
      $('b', li).textContent = v.win + v.mac;
      return li;
    }));
    $('#st-note').textContent = `Compté par GitHub, mis à jour à ${new Date(s.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}. Une même personne peut compter plusieurs fois.`;
  }
  function renderAdmins({ canGrant, list }) {
    $$('#grant-form input, #grant-form select, #grant-form button').forEach((el) => { el.disabled = !canGrant; });
    const box = $('#admin-list');
    if (!list.length) {
      box.innerHTML = '<div class="row"><div class="row-text"><span></span></div></div>';
      $('span', box).textContent = canGrant ? 'Aucun admin pour le moment' : 'La clé owner est absente de cet ordinateur : impossible de nommer des admins ici';
      return;
    }
    box.replaceChildren(...list.map((a) => {
      const row = document.createElement('div');
      row.className = 'row';
      row.innerHTML = '<div class="row-text"><b></b><span></span></div><div class="row-actions"><button class="btn ghost sm" type="button">Copier la clé</button><button class="btn ghost sm" type="button">Retirer</button></div>';
      $('b', row).textContent = a.name;
      $('.row-text span', row).textContent = `${a.id} · ${a.exp < Date.now() ? 'expirée le' : 'jusqu’au'} ${day(a.exp)}`;
      const [cp, rm] = $$('button', row);
      cp.addEventListener('click', () => copy(a.code, `Clé de ${a.name} copiée`));
      rm.addEventListener('click', async () => {
        const r = await k.adminForget(a.id);
        if (r.error) toast(r.error, 'err');
        else renderAdmins(r);
      });
      return row;
    }));
  }
  async function loadReports() {
    const r = await k.reports();
    const box = $('#report-list');
    if (r.error) { box.innerHTML = '<p class="admin-note"></p>'; $('p', box).textContent = r.error; return; }
    $('#rp-count').hidden = !r.reports.length;
    $('#rp-count').textContent = r.reports.length;
    if (!r.reports.length) { box.innerHTML = '<p class="admin-note">Aucun signalement</p>'; return; }
    box.replaceChildren(...r.reports.map((it) => {
      const row = document.createElement('div');
      row.className = 'row report';
      row.innerHTML = `<div class="row-text"><b class="mono"></b><span></span></div><button class="icon-btn" type="button" title="Ouvrir le lien">${icon('link', 'ic sm')}</button><button class="icon-btn" type="button" title="Traité, retirer">${icon('check', 'ic sm')}</button>`;
      $('b', row).textContent = it.url;
      $('span', row).textContent = `${it.error || 'Sans message'} · ${it.pseudo ? `@${it.pseudo}` : 'anonyme'} · ${it.os} ${it.version} · ${it.at ? new Date(it.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : ''}`;
      const [open, done] = $$('button', row);
      open.addEventListener('click', () => k.openLink(it.url));
      done.addEventListener('click', async () => {
        const d = await k.reportDelete(it.id);
        if (d.error) return toast(d.error, 'err');
        loadReports();
      });
      return row;
    }));
  }
  $('#an-text').addEventListener('input', (e) => ($('#an-count').textContent = `${e.target.value.length} / 280`));
  const sendAnnounce = async (text) => {
    const r = await k.announceSet(text);
    if (r.error) return toast(r.error, 'err');
    toast(text ? 'Message envoyé à tous les utilisateurs' : 'Message retiré', 'ok');
    if (r.announce) k.setSettings({ seenAnnounce: r.announce.at });
  };
  $('#announce-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const t = $('#an-text').value.trim();
    if (t) sendAnnounce(t);
  });
  $('#an-clear').addEventListener('click', () => { $('#an-text').value = ''; $('#an-count').textContent = '0 / 280'; sendAnnounce(''); });

  // Le message de l'équipe, affiché une fois chez chacun
  let shownAnnounce = 0;
  async function checkAnnounce() {
    const a = await k.announceGet();
    if (!a?.at || a.at === shownAnnounce) return;
    const s = await k.getSettings();
    if (s.seenAnnounce === a.at) return;
    shownAnnounce = a.at;
    $('#announce-text').textContent = a.text;
    $('#announce').hidden = false;
  }
  $('#announce-close').addEventListener('click', async () => {
    $('#announce').hidden = true;
    k.setSettings({ seenAnnounce: shownAnnounce });
  });
  setTimeout(checkAnnounce, 2500);
  setInterval(checkAnnounce, 30 * 60 * 1000);

  async function loadAdmin() {
    const owner = profile.role === 'owner';
    $('#admin-people').hidden = !owner;
    loadStats();
    if (!owner) return;
    loadReports();
    k.announceGet().then((a) => { if (a && !$('#an-text').value) { $('#an-text').value = a.text; $('#an-count').textContent = `${a.text.length} / 280`; } });
    const r = await k.adminList();
    if (!r.error) renderAdmins(r);
  }
  $('#stats-refresh').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    await loadStats(true);
    btn.disabled = false;
  });
  $('#copy-id').addEventListener('click', () => copy($('#device-id').textContent, 'Identifiant copié'));
  $('#open-admins').addEventListener('click', () => showView('admin'));
  $('#grant-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#g-name').value.trim();
    const r = await k.adminGrant({ name, id: $('#g-id').value, days: $('#g-days').value });
    if (r.error) return toast(r.error, 'err');
    renderAdmins(r);
    $('#g-name').value = $('#g-id').value = '';
    copy(r.code, `Clé de ${name} créée et copiée`);
  });
  $('#activate-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await k.adminActivate($('#admin-code').value);
    if (r.error) return toast(r.error, 'err');
    $('#admin-code').value = '';
    profile = await k.profileGet();
    renderProfile();
    loadAccess();
    toast('Tu es maintenant admin', 'ok');
  });

  const openUpdate = () => k.openLink('https://github.com/Tib688/konvert/releases/latest');
  $('#update-pill').addEventListener('click', openUpdate);
  $('#check-update').addEventListener('click', async (e) => {
    if (version.newer) return openUpdate();
    const btn = e.currentTarget;
    btn.disabled = true;
    $('span', btn).textContent = 'Recherche…';
    const v = await checkVersion();
    btn.disabled = false;
    if (v.newer) toast(`Nouvelle mise à jour disponible : ${v.latest}`, 'ok');
    else if (v.latest) toast('Tu as la dernière version', 'ok');
    else toast('Impossible de vérifier. Regarde ta connexion internet.', 'err');
  });
  checkVersion();
  // Revérifié toutes les 5 minutes, et au retour dans l'app après 3 minutes
  setInterval(checkVersion, 5 * 60 * 1000);
  window.addEventListener('focus', () => { if (Date.now() - checkedAt > 3 * 60 * 1000) checkVersion(); });
  refreshBackup().then((b) => {
    if (b.startup.error) toast('La sauvegarde automatique n’a pas pu se faire', 'err');
    else if (b.startup.updated) toast(`Konvert ${b.startup.version} est installé. Tes données sont sauvegardées`, 'ok');
  });
  urlInput.focus();
})();
