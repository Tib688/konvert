// Rend la bannière du README et l'aperçu social avec la mascotte.
//   npx electron build/make-banner.js   (après build/make-art.js)
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const art = fs.readFileSync(path.join(root, 'src/renderer/img/download.webp')).toString('base64');
const html = `<meta charset="utf-8"><style>
  body { margin: 0; width: 1280px; height: 640px; overflow: hidden; position: relative; background: #ff7a4d; color: #16130f; font-family: -apple-system, 'Segoe UI', sans-serif; }
  h1 { position: absolute; left: 72px; top: 178px; margin: 0; font-size: 128px; line-height: 128px; font-weight: 700; letter-spacing: -4px; }
  p { position: absolute; left: 78px; top: 326px; margin: 0; width: 460px; font-size: 34px; line-height: 44px; }
  small { position: absolute; left: 78px; top: 436px; font-size: 24px; }
  img { position: absolute; right: 16px; top: 34px; width: 730px; }
</style><h1>Konvert</h1><p>Télécharge et convertis tes vidéos et tes sons</p><small>Gratuit, sans pub. Mac et Windows</small><img src="data:image/webp;base64,${art}">`;
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1280, height: 640, useContentSize: true, show: false, webPreferences: { offscreen: true } });
  const tmp = path.join(app.getPath('temp'), 'konvert-banner.html');
  fs.writeFileSync(tmp, html);
  await win.loadFile(tmp);
  await new Promise((r) => setTimeout(r, 600));
  const img = (await win.webContents.capturePage()).resize({ width: 1280, height: 640, quality: 'best' }).toPNG();
  for (const f of ['banner.png', 'social-preview.png']) fs.writeFileSync(path.join(root, 'assets', f), img);
  fs.unlinkSync(tmp);
  app.quit();
});
