<p align="center">
  <img src="assets/banner.svg" alt="Konvert : télécharge et convertis tes vidéos, sans pub" width="100%">
</p>

<p align="center">
  <a href="https://github.com/Tib688/konvert/releases/latest"><b>⬇️ Télécharger pour Mac ou Windows</b></a>
  &nbsp;·&nbsp;
  <a href="promo/konvert-promo.mp4"><b>▶️ Voir la vidéo de présentation (30 s)</b></a>
</p>

Convertisseur vidéo **sans pub, sans compte, 100 % local** pour Mac et Windows.

- **Télécharger depuis un lien** : YouTube, TikTok, X / Twitter, Instagram, Facebook, Reddit, Vimeo, SoundCloud, Twitch… (plus de 1 000 sites)
  - MP4 (jusqu’à 4K), MP3, M4A, WAV, FLAC
  - **TikTok sans filigrane** (quand la plateforme le propose)
  - Plusieurs liens d’un coup, playlists entières, titre + miniature intégrés
- **Convertir un fichier** : glisse une vidéo ou un audio dans la fenêtre
  - GIF (haute qualité, palette optimisée), WEBP animé
  - MP4, MOV, WEBM, MKV, AVI
  - MP3, M4A, WAV, FLAC, OGG, OPUS
  - JPG / PNG (capture d’une image)
  - Découpe début / fin, redimensionnement, images/s, retrait du son, compression

Konvert s’appuie sur [yt-dlp](https://github.com/yt-dlp/yt-dlp) (téléchargé et mis à jour automatiquement) et [FFmpeg](https://ffmpeg.org) (inclus).

## Installer

Va dans l’onglet **Releases** du dépôt GitHub et prends le fichier pour ton ordinateur :

| Système | Fichier |
| --- | --- |
| Mac Apple Silicon (M1, M2, M3, M4…) | `Konvert-x.y.z-mac-arm64.dmg` |
| Mac Intel | `Konvert-x.y.z-mac-x64.dmg` |
| Windows (installateur) | `Konvert-Setup-x.y.z.exe` |
| Windows (sans installation) | `Konvert-Portable-x.y.z.exe` |

### Premier lancement sur Mac

L’app n’est pas signée par Apple (ça coûte 99 $/an), donc macOS la bloque la première fois. Ouvre le `.dmg`, glisse Konvert dans **Applications**, puis dans le Terminal :

```bash
xattr -cr /Applications/Konvert.app
```

Ensuite, l’app s’ouvre normalement.

### Premier lancement sur Windows

Si SmartScreen affiche « Windows a protégé votre ordinateur », clique sur **Informations complémentaires** puis **Exécuter quand même**.

## Lancer depuis le code source

Il faut [Node.js](https://nodejs.org) 20 ou plus.

```bash
git clone https://github.com/Tib688/konvert.git
cd konvert
npm install
npm start
```

## Publier une nouvelle version

Les installateurs Mac et Windows sont construits automatiquement par GitHub Actions dès qu’un tag `v*` est poussé :

```bash
npm version patch
git push --follow-tags
```

La release apparaît dans l’onglet **Releases** une dizaine de minutes plus tard.

Pour construire en local : `npm run dist:mac` ou `npm run dist:win` (fichiers dans `dist/`).

## Astuces

- **Instagram / vidéo privée / limite d’âge** : dans Réglages, choisis ton navigateur dans « Utiliser les cookies du navigateur » (il faut y être connecté au site).
- **Un site ne marche plus** : Réglages → « Mettre à jour » le moteur. Il se met aussi à jour tout seul une fois par jour.
- Coller un lien n’importe où dans la fenêtre l’ajoute directement ; glisser un fichier n’importe où ouvre la conversion.

## Vidéo de présentation

La vidéo [promo/konvert-promo.mp4](promo/konvert-promo.mp4) est entièrement générée par le code (animation + sons), sans aucun fichier externe :

```bash
npx electron promo/render.js   # images → promo/konvert-promo-muet.mp4
node promo/sfx.js              # effets sonores + musique → promo/konvert-promo.mp4
```

## Légal

Télécharge uniquement des contenus que tu as le droit d’utiliser (les tiens, libres de droits, ou avec l’accord de l’auteur) et respecte les conditions des plateformes.

Licence MIT.
