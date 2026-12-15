#!/usr/bin/env bash
# Texte de la release : Windows en premier, puis la version Mac avec des liens directs.
# Usage : .github/release-notes.sh v1.2.0 Tib688/konvert
TAG="$1"; REPO="$2"; V="${TAG#v}"
DL="https://github.com/$REPO/releases/download/$TAG"
cat <<NOTES
## Windows

**[⬇️ Télécharger Konvert $V pour Windows]($DL/Konvert-Setup-$V.exe)**

Si Windows affiche « Windows a protégé votre ordinateur » : **Informations complémentaires** → **Exécuter quand même**.

<sub>Sans installation : [Konvert-Portable-$V.exe]($DL/Konvert-Portable-$V.exe)</sub>

---

## 🍎 Version Mac

Konvert $V existe aussi pour Mac :

- **[Mac récent (puce M1, M2, M3, M4…)]($DL/Konvert-$V-mac-arm64.dmg)**
- **[Mac plus ancien (Intel)]($DL/Konvert-$V-mac-x64.dmg)**

<sub>Pas sûr ? Menu Pomme → À propos de ce Mac : « Puce Apple » = Mac récent, sinon Intel.</sub>

Après avoir glissé Konvert dans **Applications**, ouvre le **Terminal** une seule fois et colle :

\`\`\`bash
xattr -cr /Applications/Konvert.app
\`\`\`
NOTES

# Nouveautés de la version, à mettre à jour avant chaque tag
NEWS="$(dirname "$0")/whats-new.md"
if [ -f "$NEWS" ]; then printf '\n---\n\n'; cat "$NEWS"; fi
