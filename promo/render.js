// Rend promo.html image par image en MP4 (1920×1080, 30 i/s) avec Electron + ffmpeg.
//   npx electron promo/render.js                 → promo/konvert-promo-muet.mp4 (puis node promo/sfx.js pour le son)
//   npx electron promo/render.js --stills 5,10   → captures PNG aux secondes données
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const FFMPEG = require('ffmpeg-static');

const W = 1920, H = 1080, FPS = 30;
const args = process.argv.slice(2);
const stillsArg = args.includes('--stills') ? args[args.indexOf('--stills') + 1] : null;
const outDir = __dirname;

// La scène 3D a besoin de WebGL : rendu logiciel si aucun GPU n'est disponible
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: W, height: H, show: false, frame: false, useContentSize: true,
    webPreferences: { offscreen: true, backgroundThrottling: false },
  });
  win.webContents.setFrameRate(60);
  await win.loadFile(path.join(__dirname, 'promo.html'), { search: 'render' });
  // Attend que la scène 3D (module) et le logo soient prêts
  await win.webContents.executeJavaScript('new Promise(r => { const w = () => window.READY ? window.READY.then(r) : setTimeout(w, 50); w(); })');
  await new Promise((r) => setTimeout(r, 500));

  async function frameAt(t) {
    await win.webContents.executeJavaScript(
      `render(${t}); new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`
    );
    const img = await win.webContents.capturePage({ x: 0, y: 0, width: W, height: H });
    const size = img.getSize();
    return size.width === W ? img : img.resize({ width: W, height: H, quality: 'best' });
  }
  // La première capture hors écran peut sortir vide : on la jette
  await frameAt(0);
  await frameAt(0.1);

  if (stillsArg) {
    for (const s of stillsArg.split(',').map(Number)) {
      const file = path.join(outDir, 'stills', `t${String(s).padStart(5, '0')}.png`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, (await frameAt(s)).toPNG());
      console.log('still', file);
    }
    app.quit();
    return;
  }

  const duration = await win.webContents.executeJavaScript('DURATION');
  const out = path.join(outDir, 'konvert-promo-muet.mp4');
  const ff = spawn(FFMPEG, [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart', out,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });

  const total = Math.round(duration * FPS);
  for (let i = 0; i < total; i++) {
    const jpg = (await frameAt(i / FPS)).toJPEG(95);
    if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once('drain', r));
    if (i % 60 === 0) console.log(`image ${i}/${total}`);
  }
  ff.stdin.end();
  ff.on('close', (code) => {
    console.log(code === 0 ? `Vidéo écrite : ${out}` : `ffmpeg a échoué (${code})`);
    app.quit();
  });
});
