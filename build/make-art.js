// Rend les illustrations de l'app (promo/art.js) dans src/renderer/img, en WebP transparent.
//   npx electron build/make-art.js            → toutes
//   npx electron build/make-art.js sleep f-gif → seulement celles-ci
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');
const FFMPEG = require('ffmpeg-static');
const OUT = path.join(__dirname, '..', 'src', 'renderer', 'img');

app.commandLine.appendSwitch('enable-unsafe-swiftshader');
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  win.webContents.on('console-message', (e) => console.log(e.message));
  await win.loadFile(path.join(__dirname, '..', 'promo', 'art.html'));
  const all = await win.webContents.executeJavaScript('new Promise(r => { const w = () => window.ART ? r(window.ART) : setTimeout(w, 50); w(); })');
  const asked = process.argv.slice(2).filter((a) => all.includes(a));
  fs.mkdirSync(OUT, { recursive: true });
  for (const name of asked.length ? asked : all) {
    const { url, w } = await win.webContents.executeJavaScript(`draw(${JSON.stringify(name)})`);
    const out = path.join(OUT, `${name}.webp`);
    // Les petits objets s'affichent à 100 px au plus, les scènes sont gardées en double densité
    const width = name.startsWith('f-') ? 240 : name === 'cover' ? w : Math.round(w * 1.6);
    const r = spawnSync(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-i', '-', '-vf', `scale=${width}:-2:flags=lanczos`, '-c:v', 'libwebp', '-q:v', '88', out],
      { input: Buffer.from(url.split(',')[1], 'base64') });
    console.log(name, r.status === 0 ? `${Math.round(fs.statSync(out).size / 1024)} Ko` : r.stderr.toString());
  }
  app.quit();
});
