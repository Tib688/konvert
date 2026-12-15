// Catalogue des formats : la seule source pour l'interface (fiches, réglages, explications)
// et pour l'encodage (valeurs par défaut). Chargé par le renderer et par le processus principal.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KonvertFormats = api;
})(typeof self !== 'undefined' ? self : this, () => {
  // Un réglage : { id, label, type, def, options: [valeur, libellé, explication], on: 'dl' | 'cv', when }
  const select = (id, label, def, options, extra = {}) => ({ id, label, type: 'select', def, options, ...extra });
  const toggle = (id, label, def, hint, extra = {}) => ({ id, label, type: 'switch', def, hint, ...extra });

  /* ---------- Réglages partagés ---------- */

  const kbps = (n, hint) => [String(n), `${n} kbps`, hint];
  const rate = (max) => select('rate', 'Fréquence', 'auto', [
    ['auto', 'D’origine', 'Garde la fréquence du fichier de départ'],
    ['44100', '44,1 kHz', 'Celle des CD et de la musique en ligne'],
    ['48000', '48 kHz', 'Celle des vidéos'],
    ...(max >= 96000 ? [['96000', '96 kHz', 'Studio. Fichier deux fois plus lourd']] : []),
    ...(max >= 192000 ? [['192000', '192 kHz', 'Studio. Fichier quatre fois plus lourd']] : []),
  ]);
  const channels = select('channels', 'Canaux', 'auto', [
    ['auto', 'D’origine', 'Ne change rien'],
    ['2', 'Stéréo', 'Gauche et droite'],
    ['1', 'Mono', 'Un seul canal, suffisant pour une voix'],
  ]);
  const normalize = toggle('normalize', 'Égaliser le volume', false, 'Remonte un son trop faible et calme un son trop fort');

  const resolution = select('res', 'Définition', 'best', [
    ['best', 'La meilleure', 'La plus haute proposée par le site'],
    ['4320', '8K · 4320p', 'Très rare et très lourd'],
    ['2160', '4K · 2160p', 'Pour un grand écran, si le site la propose'],
    ['1440', '1440p', 'Entre Full HD et 4K'],
    ['1080', '1080p', 'Full HD, le meilleur compromis'],
    ['720', '720p', 'HD, fichier léger'],
    ['480', '480p', 'Pour économiser de la place'],
    ['360', '360p', 'Le plus léger'],
  ], { on: 'dl' });
  const maxFps = select('fps', 'Fluidité', 'auto', [
    ['auto', 'La meilleure', 'Jusqu’à 60 images par seconde si le site les propose'],
    ['30', '30 i/s maximum', 'Fichier plus léger'],
  ], { on: 'dl' });
  const subs = select('subs', 'Sous-titres', 'none', [
    ['none', 'Aucun', 'Vidéo seule'],
    ['fr', 'Français', 'Intégrés à la vidéo s’ils existent, à activer dans le lecteur'],
    ['en', 'Anglais', 'Intégrés à la vidéo s’ils existent, à activer dans le lecteur'],
    ['fr,en', 'Français et anglais', 'Les deux, à choisir dans le lecteur'],
    ['all', 'Toutes les langues', 'Tout ce que le site propose'],
  ], { on: 'dl' });
  const noWatermark = toggle('nowm', 'Sans filigrane', true, 'Pour TikTok, quand le site propose cette version', { on: 'dl' });

  const reencoded = (o) => o.codec !== 'copy';
  const size = select('height', 'Définition', 'auto', [
    ['auto', 'D’origine', 'Ne change pas la taille de l’image'],
    ['2160', '4K · 2160p', 'Réduit seulement : une petite vidéo n’est jamais agrandie'],
    ['1440', '1440p', 'Réduit seulement : une petite vidéo n’est jamais agrandie'],
    ['1080', '1080p', 'Full HD, le meilleur compromis'],
    ['720', '720p', 'HD, fichier léger'],
    ['480', '480p', 'Pour envoyer par message'],
  ], { on: 'cv', when: reencoded });
  const frames = select('cvfps', 'Fluidité', 'auto', [
    ['auto', 'D’origine', 'Garde le nombre d’images du fichier'],
    ['60', '60 i/s', 'Pour le sport et les jeux'],
    ['30', '30 i/s', 'Standard du web'],
    ['24', '24 i/s', 'Aspect cinéma'],
  ], { on: 'cv', when: reencoded });
  const quality = select('quality', 'Qualité de l’image', 'high', [
    ['max', 'Maximale', 'Aucune différence visible, fichier lourd'],
    ['high', 'Haute', 'Très proche de l’original'],
    ['medium', 'Équilibrée', 'Bon compromis entre image et poids'],
    ['low', 'Légère', 'Pour envoyer vite, l’image perd du détail'],
  ], { on: 'cv', when: (o) => reencoded(o) && !/^prores/.test(o.codec || '') });
  const speed = select('speed', 'Temps de calcul', 'fast', [
    ['fast', 'Rapide', 'Le plus pratique au quotidien'],
    ['balanced', 'Normal', 'Un peu plus long, fichier un peu plus petit'],
    ['slow', 'Lent', 'Le plus petit fichier pour la même image'],
  ], { on: 'cv', when: (o) => ['h264', 'h265'].includes(o.codec) });
  const sound = (top, name) => select('sound', 'Son de la vidéo', '192', [
    ...top.map((n) => [String(n), `${n} kbps`, `Son ${name} en haute qualité`]),
    ['192', '192 kbps', `Son ${name}, suffisant pour la plupart des vidéos`],
    ['128', '128 kbps', `Son ${name} léger`],
    ['none', 'Sans le son', 'Retire complètement le son'],
  ], { on: 'cv', when: reencoded });

  const width = (def) => ({ id: 'width', label: 'Largeur', type: 'number', def, unit: 'px', min: 16, max: 7680, hint: 'La hauteur suit automatiquement. Vide : taille d’origine', on: 'cv' });
  const animFps = { id: 'cvfps', label: 'Images par seconde', type: 'number', def: '15', unit: 'i/s', min: 1, max: 50, hint: '10 pour un petit fichier, 25 pour un mouvement fluide', on: 'cv' };
  const loop = select('loop', 'Lecture', 'forever', [
    ['forever', 'En boucle', 'Recommence sans fin'],
    ['once', 'Une seule fois', 'S’arrête sur la dernière image'],
  ], { on: 'cv' });

  /* ---------- Formats ---------- */

  const FORMATS = {
    mp4: {
      kind: 'video', short: 'Partout',
      title: 'Vidéo lisible partout',
      about: 'Le choix sûr : téléphone, ordinateur, télé, réseaux sociaux. Si tu hésites, prends celui-ci.',
      facts: [['Lisible sur', 'Tous les appareils'], ['Idéal pour', 'Regarder et partager'], ['Poids', 'Moyen']],
      fields: [
        resolution,
        select('dlcodec', 'Type d’image', 'h264', [
          ['h264', 'Compatible · H.264', 'S’ouvre partout. Au-delà de 1080p, beaucoup de sites n’ont que des versions plus récentes : Konvert prend alors celle-là'],
          ['best', 'Meilleure image · AV1, VP9', 'Plus nette, mais un vieil appareil peut ne pas la lire'],
        ], { on: 'dl' }),
        maxFps, subs, noWatermark,
        select('codec', 'Type d’image', 'h264', [
          ['h264', 'Compatible · H.264', 'S’ouvre partout, même sur un vieil appareil'],
          ['h265', 'Plus léger · H.265', 'iPhone, Mac et PC récents. Plus long à créer'],
          ['copy', 'Sans y toucher', 'Change seulement le format du fichier : instantané, zéro perte. Échoue si le contenu ne va pas dans un .mp4'],
        ], { on: 'cv' }),
        quality, size, frames, speed, sound([320, 256], 'AAC'),
      ],
    },
    mov: {
      kind: 'video', short: 'Montage',
      title: 'Vidéo pour le montage',
      about: 'Le format d’Apple. Pratique pour Final Cut, iMovie, Premiere ou DaVinci.',
      facts: [['Lisible sur', 'Mac, iPhone, logiciels de montage'], ['Idéal pour', 'Monter une vidéo'], ['Poids', 'Moyen à énorme']],
      fields: [
        resolution, maxFps, noWatermark,
        select('codec', 'Type d’image', 'h264', [
          ['h264', 'Léger · H.264', 'Pour regarder ou faire un montage simple'],
          ['h265', 'Plus léger · H.265', 'iPhone et Mac récents. Plus long à créer'],
          ['prores', 'Montage · ProRes 422', 'Très fluide dans un logiciel de montage. Environ 1 Go par minute en 1080p'],
          ['prores_hq', 'Montage pro · ProRes 422 HQ', 'La qualité la plus haute. Environ 1,6 Go par minute en 1080p'],
        ]),
        quality, size, frames, speed, sound([320, 256], 'AAC'),
      ],
    },
    mkv: {
      kind: 'video', short: 'Tout garder',
      title: 'Vidéo d’origine, sans rien perdre',
      about: 'Une boîte qui accepte tout : image, son et sous-titres d’origine. À ouvrir avec VLC.',
      facts: [['Lisible sur', 'VLC, PC, certaines télés'], ['Idéal pour', 'Archiver en 4K'], ['Poids', 'Celui du site']],
      fields: [
        resolution, maxFps, subs, noWatermark,
        select('codec', 'Type d’image', 'h264', [
          ['copy', 'Sans y toucher', 'Garde l’image et le son d’origine : instantané, zéro perte'],
          ['h264', 'Compatible · H.264', 'Se lit facilement partout où le .mkv est accepté'],
          ['h265', 'Plus léger · H.265', 'Pour archiver. Plus long à créer'],
        ], { on: 'cv' }),
        quality, size, frames, speed, sound([320, 256], 'AAC'),
      ],
    },
    webm: {
      kind: 'video', short: 'Web',
      title: 'Vidéo pour les sites web',
      about: 'Léger et net dans un navigateur. Évite-le pour un iPhone ou un logiciel de montage.',
      facts: [['Lisible sur', 'Navigateurs, Android, PC'], ['Idéal pour', 'Mettre sur un site'], ['Poids', 'Léger']],
      fields: [
        resolution, maxFps, noWatermark,
        select('codec', 'Type d’image', 'vp9', [
          ['vp9', 'Standard · VP9', 'Lu par tous les navigateurs. Si la vidéo n’existe pas déjà ainsi, la conversion peut être longue'],
          ['av1', 'Le plus léger · AV1', 'Navigateurs récents. Le plus long à créer'],
        ]),
        quality, size, frames, sound([320, 256], 'Opus'),
      ],
    },
    avi: {
      kind: 'video', short: 'Ancien', cvOnly: true,
      title: 'Vidéo pour vieux appareils',
      about: 'Utile pour un vieux lecteur DVD, un autoradio ou un vieux PC. Sinon, prends .mp4.',
      facts: [['Lisible sur', 'Vieux lecteurs, PC'], ['Idéal pour', 'Un appareil qui refuse le .mp4'], ['Poids', 'Lourd']],
      fields: [quality, size, frames, sound([320, 256], 'MP3')],
    },

    mp3: {
      kind: 'audio', group: 'lossy', short: 'Partout',
      title: 'Son lisible partout',
      about: 'Le format le plus compatible : voiture, vieux lecteur, montre. Il s’arrête à 320 kbps, c’est sa limite. Pour aller plus haut : .m4a, .opus, .flac ou .wav.',
      facts: [['Lisible sur', 'Tous les appareils'], ['Idéal pour', 'Voiture, clé USB'], ['Maximum', '320 kbps']],
      fields: [
        select('bitrate', 'Débit', '320', [
          kbps(320, 'Le maximum possible en MP3'),
          kbps(256, 'Très bon, un peu plus léger'),
          ['v0', 'Variable · environ 245 kbps', 'S’adapte au son : presque le maximum, en plus petit'],
          kbps(192, 'Bon pour une écoute normale'),
          kbps(160, 'Correct, fichier léger'),
          kbps(128, 'Léger, la différence s’entend'),
          kbps(96, 'Pour une voix ou un podcast'),
        ]),
        rate(48000), channels, normalize,
      ],
    },
    m4a: {
      kind: 'audio', group: 'lossy', short: 'Apple',
      title: 'Son pour iPhone et Mac',
      about: 'Plus précis que le MP3 au même poids, et il monte jusqu’à 512 kbps. Parfait dans Musique et sur iPhone.',
      facts: [['Lisible sur', 'Apple, Android, PC récents'], ['Idéal pour', 'iPhone, app Musique'], ['Maximum', '512 kbps, ou sans perte']],
      fields: [
        select('bitrate', 'Débit', '320', [
          ['alac', 'Sans perte · ALAC', 'Copie exacte du son, environ 900 kbps. Surtout pour les appareils Apple'],
          kbps(512, 'Le maximum du M4A'),
          kbps(448, 'Très haute qualité'),
          kbps(384, 'Très haute qualité, un peu plus léger'),
          kbps(320, 'Excellent : difficile à distinguer de l’original'),
          kbps(256, 'La qualité vendue par Apple'),
          kbps(192, 'Bon pour une écoute normale'),
          kbps(128, 'Léger et encore propre'),
          ['source', 'Garder le son d’origine', 'Aucune conversion si le son est déjà en AAC. Sinon Konvert passe à 320 kbps'],
        ]),
        rate(48000), channels, normalize,
      ],
    },
    opus: {
      kind: 'audio', group: 'lossy', short: 'Moderne',
      title: 'Son moderne, le plus efficace',
      about: 'La meilleure qualité pour un petit fichier, et il monte jusqu’à 510 kbps. C’est aussi le son d’origine de beaucoup de vidéos YouTube.',
      facts: [['Lisible sur', 'Android, PC, VLC, navigateurs'], ['Idéal pour', 'Qualité et petit poids'], ['Maximum', '510 kbps']],
      fields: [
        select('bitrate', 'Débit', 'source', [
          ['source', 'Garder le son d’origine', 'Aucune conversion si le son est déjà en Opus, la vraie qualité du site. Sinon Konvert passe à 256 kbps'],
          kbps(510, 'Le maximum de l’Opus'),
          kbps(448, 'Très haute qualité'),
          kbps(384, 'Très haute qualité, un peu plus léger'),
          kbps(320, 'Au-delà de ce que l’oreille distingue'),
          kbps(256, 'Excellent'),
          kbps(192, 'Très bon, fichier léger'),
          kbps(128, 'Bon et très léger'),
          kbps(64, 'Pour une voix'),
        ]),
        channels, normalize,
      ],
    },
    ogg: {
      kind: 'audio', group: 'lossy', short: 'Jeux',
      title: 'Son pour les jeux et projets libres',
      about: 'Utilisé dans les jeux vidéo, Minecraft, Godot ou Audacity. Le débit s’adapte au son et monte jusqu’à environ 500 kbps.',
      facts: [['Lisible sur', 'PC, Android, jeux'], ['Idéal pour', 'Mods, jeux'], ['Maximum', 'Environ 500 kbps']],
      fields: [
        select('bitrate', 'Débit moyen', '8', [
          ['10', 'Environ 500 kbps', 'Le maximum de l’Ogg Vorbis'],
          ['9', 'Environ 320 kbps', 'Excellent'],
          ['8', 'Environ 256 kbps', 'Très bon'],
          ['6', 'Environ 192 kbps', 'Bon pour une écoute normale'],
          ['4', 'Environ 128 kbps', 'Léger'],
        ]),
        rate(48000), channels, normalize,
      ],
    },
    flac: {
      kind: 'audio', group: 'lossless', short: 'Archive',
      title: 'Son sans perte, compressé',
      about: 'Copie exacte du son, environ deux fois plus petite qu’un .wav. Pour une bonne chaîne hi-fi ou pour archiver.',
      facts: [['Lisible sur', 'PC, Android, hi-fi, iPhone récent'], ['Idéal pour', 'Archiver sa musique'], ['Débit', 'Environ 700 à 4600 kbps']],
      fields: [
        select('depth', 'Précision', '16', [
          ['16', '16 bits · qualité CD', 'Largement suffisant pour écouter'],
          ['24', '24 bits · studio', 'Pour retravailler le son ensuite. Fichier plus lourd'],
        ]),
        rate(192000), channels, normalize,
      ],
    },
    wav: {
      kind: 'audio', group: 'lossless', short: 'Studio',
      title: 'Son brut, sans compression',
      about: 'Aucune compression : le débit le plus élevé, accepté par tous les logiciels de musique et de montage.',
      facts: [['Lisible sur', 'Tous les ordinateurs, logiciels audio'], ['Idéal pour', 'Montage, musique'], ['Débit', '1411 à 12288 kbps']],
      fields: [
        select('depth', 'Précision', '16', [
          ['16', '16 bits · qualité CD', 'Accepté partout'],
          ['24', '24 bits · studio', 'Le standard des studios'],
          ['32', '32 bits flottants · mixage', 'Pour un logiciel de mixage'],
        ]),
        rate(192000), channels, normalize,
      ],
    },

    gif: {
      kind: 'image', group: 'anim', short: 'Partout', cvOnly: true,
      title: 'Image animée, lisible partout',
      about: 'Se lance tout seul dans les messages et sur les forums. Sans son et vite lourd : garde un passage court.',
      facts: [['Lisible sur', 'Partout'], ['Idéal pour', 'Messages, réactions'], ['Limite', '256 couleurs']],
      fields: [
        width('480'), animFps,
        select('colors', 'Couleurs', '256', [
          ['256', '256', 'Le maximum du GIF'],
          ['128', '128', 'Plus léger, presque pareil'],
          ['64', '64', 'Léger, pour un dessin ou un écran'],
          ['32', '32', 'Très léger, effet rétro'],
        ]),
        select('dither', 'Dégradés', 'bayer', [
          ['bayer', 'Réguliers', 'Trame discrète, fichier plus léger'],
          ['sierra2_4a', 'Doux', 'Plus naturel pour un visage ou un ciel, fichier plus lourd'],
          ['none', 'Aplats', 'Net pour un dessin ou du texte'],
        ]),
        loop,
      ],
    },
    webp: {
      kind: 'image', group: 'anim', short: 'Léger', cvOnly: true,
      title: 'Image animée, bien plus légère',
      about: 'Toutes les couleurs et beaucoup plus petit qu’un GIF. Pour le web et les stickers.',
      facts: [['Lisible sur', 'Navigateurs, messageries récentes'], ['Idéal pour', 'Sites, stickers'], ['Couleurs', 'Toutes']],
      fields: [
        width('480'), animFps,
        select('imgq', 'Qualité', '85', [
          ['lossless', 'Sans perte', 'Image exacte, fichier lourd'],
          ['95', 'Maximale', 'Aucune différence visible'],
          ['85', 'Haute', 'Très proche de l’original'],
          ['70', 'Équilibrée', 'Bon compromis'],
          ['50', 'Légère', 'Le plus petit fichier'],
        ]),
        loop,
      ],
    },
    jpg: {
      kind: 'image', group: 'still', short: 'Photo', cvOnly: true,
      title: 'Une photo tirée de la vidéo',
      about: 'Capture l’instant que tu choisis. Léger et lisible partout.',
      facts: [['Lisible sur', 'Partout'], ['Idéal pour', 'Photos, miniatures'], ['Poids', 'Léger']],
      fields: [
        width(''),
        select('imgq', 'Qualité', '2', [
          ['1', 'Maximale', 'Le plus de détails'],
          ['2', 'Haute', 'Très proche de l’original'],
          ['5', 'Équilibrée', 'Bon compromis'],
          ['12', 'Légère', 'Le plus petit fichier'],
        ]),
      ],
    },
    png: {
      kind: 'image', group: 'still', short: 'Net', cvOnly: true,
      title: 'Une image nette, sans perte',
      about: 'Capture l’instant que tu choisis, au pixel près. Idéal pour du texte ou un écran.',
      facts: [['Lisible sur', 'Partout'], ['Idéal pour', 'Captures, retouche'], ['Poids', 'Lourd']],
      fields: [width('')],
    },
  };

  const fieldsFor = (fmt, ctx) => (FORMATS[fmt]?.fields || []).filter((f) => !f.on || f.on === ctx);

  // Ne garde que des valeurs connues : ce qui vient de l'interface ou d'une sauvegarde est vérifié ici
  function clean(fmt, ctx, given = {}) {
    const out = {};
    for (const f of fieldsFor(fmt, ctx)) {
      const v = given?.[f.id];
      if (f.type === 'switch') out[f.id] = typeof v === 'boolean' ? v : f.def;
      else if (f.type === 'number') {
        const n = parseInt(v, 10);
        out[f.id] = v === '' ? '' : n >= f.min ? String(Math.min(n, f.max)) : f.def;
      } else out[f.id] = f.options.some(([val]) => val === String(v)) ? String(v) : f.def;
    }
    return out;
  }

  // Débit attendu en kbps pour un son en stéréo, ou null s'il dépend du fichier
  function estimateKbps(fmt, o) {
    const hz = o.rate && o.rate !== 'auto' ? +o.rate : 48000;
    const ch = o.channels === '1' ? 1 : 2;
    if (fmt === 'wav') return Math.round((hz * +o.depth * ch) / 1000);
    if (fmt === 'flac') return Math.round((hz * +o.depth * ch * 0.58) / 1000);
    if (fmt === 'ogg') return { 10: 500, 9: 320, 8: 256, 6: 192, 4: 128 }[o.bitrate];
    if (o.bitrate === 'alac') return 900;
    if (o.bitrate === 'v0') return 245;
    const n = parseInt(o.bitrate, 10);
    if (!n) return null;
    return fmt === 'opus' && ch === 1 ? Math.min(n, 256) : n;
  }

  return { FORMATS, fieldsFor, clean, estimateKbps };
});
