// Au démarrage, met à la corbeille les anciennes versions de Konvert :
//  - Mac : les copies de Konvert.app plus anciennes (ex. « Konvert 2.app » gardée à côté)
//  - Windows : les anciens Konvert-Portable-x.y.z.exe
//  - partout : les anciens fichiers d'installation (Konvert-x.y.z-mac-*.dmg, Konvert-Setup-x.y.z.exe)
// Tout part à la corbeille (récupérable), jamais supprimé définitivement.
// L'installateur Windows retire déjà lui-même l'ancienne version installée.
const fs = require('fs');
const path = require('path');

function cmpVersion(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

function readPlist(appPath) {
  try {
    const xml = fs.readFileSync(path.join(appPath, 'Contents', 'Info.plist'), 'utf8');
    const get = (key) => (xml.match(new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`)) || [])[1];
    return { id: get('CFBundleIdentifier'), version: get('CFBundleShortVersionString') };
  } catch {
    return null;
  }
}

function listDir(dir) {
  try {
    return fs.readdirSync(dir).map((n) => path.join(dir, n));
  } catch {
    return [];
  }
}

// Renvoie la liste des chemins à mettre à la corbeille
function findOldVersions({ version, appId, platform, currentPath, dirs }) {
  const current = currentPath ? path.resolve(currentPath) : '';
  const old = new Set();
  for (const dir of dirs) {
    for (const p of listDir(dir)) {
      if (path.resolve(p) === current) continue;
      const name = path.basename(p);
      // Fichiers d'installation et versions portables, d'après leur nom
      const m = name.match(/^Konvert-(?:Setup-|Portable-)?(\d+\.\d+\.\d+)(?:-mac-(?:arm64|x64|universal))?\.(dmg|exe)$/i);
      if (m && cmpVersion(m[1], version) < 0) {
        old.add(p);
        continue;
      }
      // Copies de l'app sur Mac, d'après leur Info.plist
      if (platform === 'darwin' && /^Konvert.*\.app$/i.test(name)) {
        const info = readPlist(p);
        if (info && info.id === appId && info.version && cmpVersion(info.version, version) < 0) old.add(p);
      }
    }
  }
  return [...old];
}

async function cleanOldVersions({ app, shell, appId }) {
  if (!app.isPackaged) return [];
  const platform = process.platform;
  const home = app.getPath('home');
  let currentPath = '';
  const dirs = [app.getPath('downloads'), app.getPath('desktop')];
  if (platform === 'darwin') {
    currentPath = path.resolve(process.execPath, '..', '..', '..'); // …/Konvert.app
    // Lancée depuis le .dmg : on ne touche à rien, l'app n'est pas encore installée
    if (currentPath.startsWith('/Volumes/')) return [];
    dirs.push('/Applications', path.join(home, 'Applications'));
  } else if (platform === 'win32') {
    currentPath = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
    if (process.env.PORTABLE_EXECUTABLE_DIR) dirs.push(process.env.PORTABLE_EXECUTABLE_DIR);
  }
  const found = findOldVersions({ version: app.getVersion(), appId, platform, currentPath, dirs: [...new Set(dirs)] });
  const done = [];
  for (const p of found) {
    try {
      await shell.trashItem(p);
      done.push(path.basename(p));
    } catch {
      // Fichier verrouillé ou sans droits : on laisse tomber sans gêner le démarrage
    }
  }
  return done;
}

module.exports = { cleanOldVersions, findOldVersions, cmpVersion };
