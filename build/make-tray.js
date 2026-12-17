// Génère les icônes de la barre des menus (Mac) et de la zone de notification (Windows).
//   npx electron build/make-tray.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const mark = (c) => `<path d="M126.1 181 A150 150 0 0 1 385.9 181M385.9 331 A150 150 0 0 1 126.1 331" fill="none" stroke="${c}" stroke-width="46"/>
  <path d="M411.9 226 417.1 163 354.7 199zM100.1 286 94.9 349 157.3 313zM226 192v128l104-64z" fill="${c}" stroke="${c}" stroke-width="10" stroke-linejoin="round"/>`;
// Mac : gabarit noir sur transparent, macOS le colore selon le thème
const mac = (s) => `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="40 40 432 432">${mark('#000')}</svg>`;
// Windows : le logo de l'app, blanc sur carré sombre
const winIco = (s) => `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 512 512"><rect x="8" y="8" width="496" height="496" rx="110" fill="#141415"/><g transform="translate(256 256) scale(1.12) translate(-256 -256)">${mark('#fff')}</g></svg>`;
const OUT = path.join(__dirname, '..', 'src', 'tray');
const jobs = [['trayTemplate.png', mac(16)], ['trayTemplate@2x.png', mac(32)], ['tray.png', winIco(16)], ['tray@2x.png', winIco(32)]];

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 64, height: 64, show: false, transparent: true, frame: false, webPreferences: { offscreen: true } });
  for (const [name, svg] of jobs) {
    const s = +/width="(\d+)"/.exec(svg)[1];
    await win.loadURL('data:text/html,' + encodeURIComponent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`));
    await new Promise((r) => setTimeout(r, 300));
    const img = await win.webContents.capturePage({ x: 0, y: 0, width: s, height: s });
    fs.writeFileSync(path.join(OUT, name), img.resize({ width: s, height: s }).toPNG());
    console.log(name, img.getSize());
  }
  app.quit();
});
