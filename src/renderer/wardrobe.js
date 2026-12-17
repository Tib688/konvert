// Succès du Hall of Fame et garde-robe de Konverto
(() => {
  const RARITY = {
    basic: { name: 'Basique', xp: 10 },
    rare: { name: 'Rare', xp: 25 },
    epic: { name: 'Épique', xp: 50 },
    mythic: { name: 'Mythique', xp: 100 },
  };
  const SLOTS = [
    { id: 'head', name: 'Tête' },
    { id: 'face', name: 'Visage' },
    { id: 'neck', name: 'Cou' },
    { id: 'back', name: 'Dos' },
    { id: 'ears', name: 'Oreilles' },
    { id: 'fx', name: 'Effet' },
  ];
  // Habits : chacun se gagne avec un succès (ou à une période de l'année)
  const ITEMS = {
    cap: { name: 'Casquette', slot: 'head', rarity: 'basic' },
    bowtie: { name: 'Nœud papillon', slot: 'neck', rarity: 'basic' },
    glasses: { name: 'Lunettes rondes', slot: 'face', rarity: 'basic' },
    beret: { name: 'Béret', slot: 'head', rarity: 'basic' },
    scarf: { name: 'Écharpe', slot: 'neck', rarity: 'basic' },
    headband: { name: 'Bandeau de sport', slot: 'head', rarity: 'basic' },
    party: { name: 'Chapeau de fête', slot: 'head', rarity: 'rare' },
    sunglasses: { name: 'Lunettes de soleil', slot: 'face', rarity: 'rare' },
    flowers: { name: 'Couronne de fleurs', slot: 'head', rarity: 'rare' },
    dj: { name: 'Casque de DJ', slot: 'ears', rarity: 'rare' },
    sparkles: { name: 'Paillettes', slot: 'fx', rarity: 'rare' },
    hearts: { name: 'Lunettes cœur', slot: 'face', rarity: 'rare' },
    headbow: { name: 'Nœud rose', slot: 'head', rarity: 'rare' },
    santa: { name: 'Bonnet de Noël', slot: 'head', rarity: 'rare', season: 11 },
    witch: { name: 'Chapeau de sorcière', slot: 'head', rarity: 'rare', season: 9 },
    wizard: { name: 'Chapeau de magicien', slot: 'head', rarity: 'epic' },
    cape: { name: 'Cape de héros', slot: 'back', rarity: 'epic' },
    nightcap: { name: 'Bonnet de nuit', slot: 'head', rarity: 'epic' },
    halo: { name: 'Auréole', slot: 'fx', rarity: 'epic' },
    wings: { name: 'Ailes d’ange', slot: 'back', rarity: 'epic' },
    crown: { name: 'Couronne', slot: 'head', rarity: 'mythic' },
    aura: { name: 'Aura arc-en-ciel', slot: 'fx', rarity: 'mythic' },
    goldwings: { name: 'Ailes dorées', slot: 'back', rarity: 'mythic' },
    // Habits des défis de la semaine
    tophat: { name: 'Haut-de-forme', slot: 'head', rarity: 'epic', weekly: true },
    propeller: { name: 'Casquette à hélice', slot: 'head', rarity: 'epic', weekly: true },
    monocle: { name: 'Monocle', slot: 'face', rarity: 'epic', weekly: true },
    medal: { name: 'Médaille d’or', slot: 'neck', rarity: 'epic', weekly: true },
    bandana: { name: 'Bandana', slot: 'neck', rarity: 'epic', weekly: true },
    snow: { name: 'Flocons', slot: 'fx', rarity: 'epic', weekly: true },
  };
  const n = (s, k) => s[k] || 0;
  const files = (s) => n(s, 'downloads') + n(s, 'conversions');
  const GB = 1024 ** 3;
  // Les succès : un défi, une progression, une récompense
  const TROPHIES = [
    { id: 'first-dl', name: 'Premier pas', desc: 'Faire ton premier téléchargement', icon: 'download', rarity: 'basic', reward: 'cap', goal: 1, value: (s) => n(s, 'downloads') },
    { id: 'dl-2', name: 'Ça s’enchaîne', desc: 'Faire 2 téléchargements', icon: 'download', rarity: 'basic', reward: 'bowtie', goal: 2, value: (s) => n(s, 'downloads') },
    { id: 'first-cv', name: 'Transformiste', desc: 'Convertir un premier fichier', icon: 'convert', rarity: 'basic', reward: 'glasses', goal: 1, value: (s) => n(s, 'conversions') },
    { id: 'photo', name: 'Photographe', desc: 'Convertir une photo', icon: 'image', rarity: 'basic', reward: 'beret', goal: 1, value: (s) => n(s, 'photos') },
    { id: 'keep', name: 'Collectionneur', desc: 'Garder un fichier dans ta bibliothèque', icon: 'bookmark', rarity: 'basic', reward: 'scarf', goal: 1, value: (s) => n(s, 'keeps') },
    { id: 'dress', name: 'Coquet', desc: 'Changer 3 fois la tenue de Konverto', icon: 'spark', rarity: 'basic', reward: 'headband', goal: 3, value: (s) => n(s, 'outfits') },
    { id: 'dl-10', name: 'Habitué', desc: 'Faire 10 téléchargements', icon: 'download', rarity: 'rare', reward: 'party', goal: 10, value: (s) => n(s, 'downloads') },
    { id: 'cv-10', name: 'Alchimiste', desc: 'Faire 10 conversions', icon: 'convert', rarity: 'rare', reward: 'sunglasses', goal: 10, value: (s) => n(s, 'conversions') },
    { id: 'gif-3', name: 'Roi du GIF', desc: 'Créer 3 GIF', icon: 'image', rarity: 'rare', reward: 'flowers', goal: 3, value: (s) => n(s, 'gifs') },
    { id: 'sound-5', name: 'Mélomane', desc: 'Enregistrer 5 sons (mp3, m4a…)', icon: 'music', rarity: 'rare', reward: 'dj', goal: 5, value: (s) => n(s, 'sounds') },
    { id: 'playlist', name: 'Playlist party', desc: 'Télécharger une playlist', icon: 'grid', rarity: 'rare', reward: 'sparkles', goal: 1, value: (s) => n(s, 'playlists') },
    { id: 'share', name: 'Star du quartier', desc: 'Partager ton Konverto', icon: 'spark', rarity: 'rare', reward: 'hearts', goal: 1, value: (s) => n(s, 'shares') },
    { id: 'fav-3', name: 'Coup de cœur', desc: 'Mettre 3 fichiers en favoris', icon: 'star', rarity: 'rare', reward: 'headbow', goal: 3, value: (s) => n(s, 'favs') },
    { id: 'dl-50', name: 'Accro', desc: 'Faire 50 téléchargements', icon: 'download', rarity: 'epic', reward: 'wizard', goal: 50, value: (s) => n(s, 'downloads') },
    { id: 'cv-50', name: 'Grand alchimiste', desc: 'Faire 50 conversions', icon: 'convert', rarity: 'epic', reward: 'cape', goal: 50, value: (s) => n(s, 'conversions') },
    { id: 'night', name: 'Noctambule', desc: 'Télécharger entre minuit et 5 h', icon: 'clock', rarity: 'epic', reward: 'nightcap', goal: 1, value: (s) => n(s, 'night') },
    { id: 'days-7', name: 'Fidèle', desc: 'Utiliser Konvert 7 jours différents', icon: 'check', rarity: 'epic', reward: 'halo', goal: 7, value: (s) => (s.days || []).length },
    { id: 'gb-1', name: 'Poids lourd', desc: 'Enregistrer 1 Go de fichiers', icon: 'folder', rarity: 'epic', reward: 'wings', goal: 1, value: (s) => Math.floor((n(s, 'bytes') / GB) * 10) / 10 },
    { id: 'files-250', name: 'Légende', desc: 'Atteindre 250 fichiers', icon: 'trophy', rarity: 'mythic', reward: 'crown', goal: 250, value: files },
    { id: 'formats-10', name: 'Touche-à-tout', desc: 'Utiliser 10 formats différents', icon: 'grid', rarity: 'mythic', reward: 'aura', goal: 10, value: (s) => Object.keys(s.formats || {}).length },
    { id: 'gb-10', name: 'Titan', desc: 'Enregistrer 10 Go de fichiers', icon: 'folder', rarity: 'mythic', reward: 'goldwings', goal: 10, value: (s) => Math.floor((n(s, 'bytes') / GB) * 10) / 10 },
    { id: 'all', name: 'Hall of Fame', desc: 'Débloquer tous les autres succès', icon: 'trophy', rarity: 'mythic', reward: 'color:gold', goal: 21, value: (s, done) => done.filter((id) => id !== 'all').length },
  ];
  // Défis de la semaine : 3 défis qui changent chaque lundi, les mêmes pour tout le monde.
  // Réussir les 3 donne l'habit de la semaine (il revient toutes les 6 semaines).
  const WEEKLY_ITEMS = ['tophat', 'propeller', 'monocle', 'medal', 'bandana', 'snow'];
  const WEEKLY_XP = 15;
  const delta = (key) => (s, base) => Math.max(0, n(s, key) - n(base, key));
  const WEEKLY_POOL = {
    easy: [
      { id: 'w-dl-3', desc: 'Faire 3 téléchargements', icon: 'download', goal: 3, value: delta('downloads') },
      { id: 'w-cv-3', desc: 'Faire 3 conversions', icon: 'convert', goal: 3, value: delta('conversions') },
      { id: 'w-keep-2', desc: 'Garder 2 fichiers dans ta bibliothèque', icon: 'bookmark', goal: 2, value: delta('keeps') },
      { id: 'w-fav-2', desc: 'Mettre 2 fichiers en favoris', icon: 'star', goal: 2, value: delta('favs') },
      { id: 'w-dress-2', desc: 'Changer 2 fois la tenue de Konverto', icon: 'ghost', goal: 2, value: delta('outfits') },
      { id: 'w-gif-1', desc: 'Créer un GIF', icon: 'image', goal: 1, value: delta('gifs') },
    ],
    medium: [
      { id: 'w-sound-3', desc: 'Enregistrer 3 sons', icon: 'music', goal: 3, value: delta('sounds') },
      { id: 'w-photo-2', desc: 'Convertir 2 photos', icon: 'image', goal: 2, value: delta('photos') },
      { id: 'w-share-1', desc: 'Partager ton Konverto', icon: 'share', goal: 1, value: delta('shares') },
      { id: 'w-days-3', desc: 'Utiliser Konvert 3 jours cette semaine', icon: 'clock', goal: 3, value: (s, base, start) => (s.days || []).filter((d) => d >= start).length },
      { id: 'w-playlist-1', desc: 'Télécharger une playlist', icon: 'grid', goal: 1, value: delta('playlists') },
    ],
    hard: [
      { id: 'w-dl-8', desc: 'Faire 8 téléchargements', icon: 'download', goal: 8, value: delta('downloads') },
      { id: 'w-cv-6', desc: 'Faire 6 conversions', icon: 'convert', goal: 6, value: delta('conversions') },
      { id: 'w-formats-3', desc: 'Utiliser 3 formats différents', icon: 'grid', goal: 3, value: (s, base) => Object.keys(s.formats || {}).filter((f) => (s.formats[f] || 0) > ((base.formats || {})[f] || 0)).length },
      { id: 'w-files-10', desc: 'Enregistrer 10 fichiers', icon: 'folder', goal: 10, value: (s, base) => Math.max(0, files(s) - files(base)) },
    ],
  };
  // Lundi de la semaine, à minuit (heure de l'ordinateur)
  function weekStart(d = new Date()) {
    const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
    return m;
  }
  const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  // Numéro de semaine depuis un lundi de référence : le même partout
  const weekIndex = (d = new Date()) => Math.round((weekStart(d) - new Date(2024, 0, 1)) / (7 * 864e5));
  const hash = (x) => { x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); return (x ^ (x >>> 16)) >>> 0; };
  function weekly(d = new Date()) {
    const i = weekIndex(d);
    const start = weekStart(d);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    const pick = (list, salt) => list[hash(i * 31 + salt) % list.length];
    return {
      key: isoDay(start),
      start: isoDay(start),
      ends: end.getTime(),
      item: WEEKLY_ITEMS[((i % WEEKLY_ITEMS.length) + WEEKLY_ITEMS.length) % WEEKLY_ITEMS.length],
      challenges: [pick(WEEKLY_POOL.easy, 1), pick(WEEKLY_POOL.medium, 2), pick(WEEKLY_POOL.hard, 3)],
    };
  }
  // Ce qu'il faut garder au début d'une semaine pour compter ses progrès
  const baseOf = (s) => ({ ...s, formats: { ...(s.formats || {}) }, days: undefined });
  // Couleurs : débloquées en montant de niveau
  const BODY = [
    { id: 'white', name: 'Blanc', level: 1 }, { id: 'cream', name: 'Crème', level: 2 }, { id: 'mint', name: 'Menthe', level: 3 },
    { id: 'sky', name: 'Ciel', level: 4 }, { id: 'lavender', name: 'Lavande', level: 5 }, { id: 'pink', name: 'Rose', level: 6 },
    { id: 'peach', name: 'Pêche', level: 7 }, { id: 'night', name: 'Nuit', level: 8 }, { id: 'gold', name: 'Or', trophy: 'all' },
  ];
  const ACCENT = [
    { id: 'orange', name: 'Orange', level: 1 }, { id: 'blue', name: 'Bleu', level: 2 }, { id: 'green', name: 'Vert', level: 3 },
    { id: 'pink', name: 'Rose', level: 4 }, { id: 'violet', name: 'Violet', level: 5 }, { id: 'gold', name: 'Or', level: 7 },
  ];
  const LEVELS = [0, 30, 80, 150, 250, 400, 600, 850, 1150, 1500];
  function levelOf(xp) {
    let lv = 1;
    LEVELS.forEach((need, i) => { if (xp >= need) lv = i + 1; });
    const cur = LEVELS[lv - 1], next = LEVELS[lv] ?? null;
    return { level: lv, xp, cur, next, pct: next ? (xp - cur) / (next - cur) : 1 };
  }
  // Succès gagnés à partir des statistiques (une fois gagné, il le reste)
  function evaluate(stats, earned = {}) {
    const done = Object.keys(earned).filter((id) => TROPHIES.some((t) => t.id === id));
    const fresh = [];
    for (let pass = 0; pass < 2; pass++) {
      for (const t of TROPHIES) {
        if (done.includes(t.id)) continue;
        if (t.value(stats, done) >= t.goal) { done.push(t.id); fresh.push(t); }
      }
    }
    const xp = done.reduce((sum, id) => sum + RARITY[TROPHIES.find((t) => t.id === id).rarity].xp, 0);
    return { done, fresh, xp, level: levelOf(xp) };
  }
  function owned(done, seasonal = []) {
    const month = new Date().getMonth();
    const items = new Set();
    TROPHIES.forEach((t) => { if (done.includes(t.id) && ITEMS[t.reward]) items.add(t.reward); });
    Object.entries(ITEMS).forEach(([id, it]) => { if (it.season === month || seasonal.includes(id)) items.add(id); });
    return items;
  }
  const trophyFor = (itemId) => TROPHIES.find((t) => t.reward === itemId);
  window.KWardrobe = { RARITY, SLOTS, ITEMS, TROPHIES, BODY, ACCENT, levelOf, evaluate, owned, trophyFor, weekly, baseOf, WEEKLY_XP, WEEKLY_ITEMS };
})();
