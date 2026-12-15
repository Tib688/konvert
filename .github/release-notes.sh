#!/usr/bin/env bash
# Texte de la release : les nouveautés pour les utilisateurs (whats-new.md, à réécrire
# avant chaque tag), puis les téléchargements. Les tutos d'installation sont dans le README.
# Usage : .github/release-notes.sh v1.2.0 Tib688/konvert
TAG="$1"; REPO="$2"; V="${TAG#v}"
DL="https://github.com/$REPO/releases/download/$TAG"
cat "$(dirname "$0")/whats-new.md"
cat <<NOTES

---

## Télécharger

**[⬇️ Konvert $V pour Windows]($DL/Konvert-Setup-$V.exe)** <sub>ou [sans installation]($DL/Konvert-Portable-$V.exe)</sub>

### 🍎 Version Mac

- **[Mac récent (puce M1, M2, M3, M4…)]($DL/Konvert-$V-mac-arm64.dmg)**
- **[Mac plus ancien (Intel)]($DL/Konvert-$V-mac-x64.dmg)**

Première installation, ou ton ordinateur bloque l'app ? **[Suis le guide d'installation](https://github.com/$REPO#installer)**
NOTES
