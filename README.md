<p align="center">
  <img src="assets/banner.png" alt="Konvert : télécharge et convertis tes vidéos, sans pub. Avec Konverto, le petit fantôme" width="100%">
</p>

<p align="center">
  Télécharge une vidéo depuis un lien (YouTube, TikTok, X, Instagram…) ou convertis un fichier en MP3, MP4, GIF…<br>
  Gratuit, sans pub, sans compte.
</p>

<p align="center">
  <a href="https://github.com/Tib688/konvert/releases/latest"><b>⬇️ Télécharger Konvert</b></a>
  &nbsp;·&nbsp;
  <a href="promo/konvert-promo.mp4"><b>▶️ Voir la vidéo</b></a>
</p>

## Installer

**1.** Ouvre la [dernière version](https://github.com/Tib688/konvert/releases/latest) et prends le fichier qui correspond à ton ordinateur :

| Ton ordinateur | Le fichier à prendre |
| --- | --- |
| Mac récent (puce M1, M2, M3, M4…) | `…-mac-arm64.dmg` |
| Mac plus ancien (Intel) | `…-mac-x64.dmg` |
| Windows | `Konvert-Setup-….exe` |
| Windows, sans rien installer | `Konvert-Portable-….exe` |

> Tu ne sais pas quel Mac tu as ? Menu Pomme (en haut à gauche) → **À propos de ce Mac** : si tu vois « Puce Apple », c'est `arm64`, sinon c'est `x64`.

**2.** Installe-le :

<details open>
<summary><b>Sur Mac</b></summary>

1. Ouvre le fichier `.dmg` et glisse **Konvert** dans **Applications**.
2. La première fois, macOS bloque l'app car elle n'est pas signée par Apple. Ouvre le **Terminal** et colle cette ligne :

   ```bash
   xattr -cr /Applications/Konvert.app
   ```

3. Lance Konvert depuis tes Applications. C'est tout.

</details>

<details open>
<summary><b>Sur Windows</b></summary>

1. Ouvre `Konvert-Setup-….exe`.
2. Si Windows affiche « Windows a protégé votre ordinateur », clique sur **Informations complémentaires** puis **Exécuter quand même**.
3. Konvert s'installe et s'ouvre tout seul.

</details>

## Mettre à jour

1. Prends la [dernière version](https://github.com/Tib688/konvert/releases/latest) et installe-la comme la première fois.
2. Sur Mac, accepte de **remplacer** l'ancienne app, puis recolle la ligne du Terminal.

Ton profil, tes réglages et ta bibliothèque sont gardés. Les nouveautés de chaque version sont sur la [page des versions](https://github.com/Tib688/konvert/releases).
