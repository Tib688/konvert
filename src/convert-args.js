// Construit la ligne de commande ffmpeg pour chaque format de sortie
const { clean } = require('./formats');

function parseTime(t) {
  if (t === undefined || t === null || String(t).trim() === '') return null;
  const parts = String(t).trim().replace(',', '.').split(':').map(Number);
  if (parts.some(isNaN)) return null;
  return parts.reduce((acc, v) => acc * 60 + v, 0);
}

// Lit ce que ffmpeg dit d'un fichier (« ffmpeg -i ») : codecs, fréquence, canaux
function parseProbe(text) {
  const info = { vcodec: null, acodec: null, rate: 0, channels: 0, duration: 0, still: false };
  const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text);
  if (d) info.duration = +d[1] * 3600 + +d[2] * 60 + +d[3];
  // Une image fixe (photo, capture) plutôt qu'une vidéo
  info.still = /Input #0, (png_pipe|jpeg_pipe|webp_pipe|bmp_pipe|tiff_pipe|image2)/.test(text);
  for (const line of String(text).split(/\r?\n/)) {
    const v = /Stream #\S+.*?: Video: (\w+)/.exec(line);
    if (v && !info.vcodec && !/attached pic/.test(line)) info.vcodec = v[1];
    const a = /Stream #\S+.*?: Audio: (\w+).*?, (\d+) Hz, ([^,]+)/.exec(line);
    if (a && !info.acodec) {
      info.acodec = a[1];
      info.rate = +a[2];
      const lay = a[3].trim();
      info.channels = /^mono/.test(lay) ? 1 : /^stereo|^2 chan/.test(lay) ? 2 : /^(\d+) chan/.test(lay) ? +/^(\d+)/.exec(lay)[1] : 6;
    }
  }
  return info;
}

const CRF = {
  h264: { max: 16, high: 20, medium: 25, low: 31 },
  h265: { max: 18, high: 22, medium: 27, low: 33 },
  vp9: { max: 20, high: 28, medium: 33, low: 39 },
  av1: { max: 20, high: 28, medium: 35, low: 43 },
};
const PRESET = { fast: 'veryfast', balanced: 'medium', slow: 'slow' };

/* ---------- Son ---------- */

function audioArgs(fmt, o, src) {
  const a = [];
  const filters = [];
  let ch = o.channels === 'auto' ? 0 : +o.channels;
  let hz = !o.rate || o.rate === 'auto' ? 0 : +o.rate;
  const tempo = o.tempo && o.tempo !== 1 ? o.tempo : 0;
  const untouched = !ch && !hz && !o.normalize && !tempo;

  // Garder le son d'origine : simple copie si le codec est déjà le bon
  if (o.bitrate === 'source') {
    if (untouched && src.acodec === { m4a: 'aac', opus: 'opus' }[fmt]) return ['-c:a', 'copy'];
    o = { ...o, bitrate: fmt === 'opus' ? '256' : '320' };
  }

  if (tempo) filters.push(`atempo=${tempo}`);
  // loudnorm travaille en 192 kHz : on revient ensuite à une fréquence normale
  if (o.normalize) {
    filters.push('loudnorm=I=-14:TP=-1.5:LRA=11');
    if (!hz) hz = src.rate || 48000;
  }

  const lossy = ['mp3', 'm4a', 'opus', 'ogg'].includes(fmt) && o.bitrate !== 'alac';
  if (!ch && lossy && src.channels > 2) ch = 2;
  if (lossy && hz > 48000) hz = 48000;
  if (lossy && !hz && src.rate > 48000) hz = 48000;
  const n = parseInt(o.bitrate, 10) || 0;

  switch (fmt) {
    case 'mp3':
      a.push('-c:a', 'libmp3lame');
      if (o.bitrate === 'v0') a.push('-q:a', '0');
      else {
        a.push('-b:a', `${n}k`);
        // En dessous de 32 kHz, le MP3 est limité à 160 kbps
        if (n > 160 && (hz || src.rate || 48000) < 32000) hz = 44100;
      }
      break;
    case 'm4a':
      if (o.bitrate === 'alac') a.push('-c:a', 'alac');
      else {
        a.push('-c:a', 'aac', '-b:a', `${n}k`);
        // L'AAC limite le débit par canal et par fréquence
        if (n > 256 && !ch && src.channels === 1) ch = 2;
        if (n > 256 && (hz || src.rate || 48000) < 44100) hz = 48000;
      }
      break;
    case 'opus': {
      if (n > 256 && !ch && src.channels === 1) ch = 2;
      a.push('-c:a', 'libopus', '-b:a', `${ch === 1 ? Math.min(n, 256) : n}k`);
      if (n >= 448 && ch !== 1) a.push('-vbr', 'off');
      hz = 48000;
      break;
    }
    case 'ogg':
      a.push('-c:a', 'libvorbis', '-q:a', o.bitrate);
      break;
    case 'flac':
      a.push('-c:a', 'flac', '-compression_level', '8');
      if (o.depth === '24') a.push('-sample_fmt', 's32', '-bits_per_raw_sample', '24');
      else a.push('-sample_fmt', 's16');
      break;
    case 'wav':
      a.push('-c:a', { 16: 'pcm_s16le', 24: 'pcm_s24le', 32: 'pcm_f32le' }[o.depth]);
      break;
  }
  if (filters.length) a.push('-af', filters.join(','));
  if (hz) a.push('-ar', String(hz));
  if (ch) a.push('-ac', String(ch));
  return a;
}

/* ---------- Image ---------- */

function videoArgs(codec, o, env) {
  const q = o.quality || 'high';
  switch (codec) {
    case 'copy':
      return ['-c:v', 'copy'];
    case 'h265':
      return ['-c:v', 'libx265', '-preset', PRESET[o.speed] || 'veryfast', '-crf', String(CRF.h265[q]), '-pix_fmt', 'yuv420p', '-x265-params', 'log-level=error'];
    case 'prores':
    case 'prores_hq':
      return ['-c:v', 'prores_ks', '-profile:v', codec === 'prores' ? '2' : '3', '-vendor', 'apl0', '-pix_fmt', 'yuv422p10le'];
    case 'vp9':
      return ['-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', String(CRF.vp9[q]), '-row-mt', '1', '-deadline', 'good', '-cpu-used', '4', '-pix_fmt', 'yuv420p'];
    case 'av1':
      return env.svtav1 === false
        ? ['-c:v', 'libaom-av1', '-b:v', '0', '-crf', String(CRF.av1[q]), '-cpu-used', '8', '-row-mt', '1', '-pix_fmt', 'yuv420p']
        : ['-c:v', 'libsvtav1', '-preset', '8', '-crf', String(CRF.av1[q]), '-pix_fmt', 'yuv420p'];
    default:
      return ['-c:v', 'libx264', '-preset', PRESET[o.speed] || 'veryfast', '-crf', String(CRF.h264[q]), '-pix_fmt', 'yuv420p'];
  }
}

const FFNAME = { h264: 'h264', h265: 'hevc', vp9: 'vp9', av1: 'av1' };

/**
 * o : { input, format, start, end, options, cover }
 * src : résultat de parseProbe ; env : { svtav1 }
 * ctx : 'cv' (conversion) ou 'dl' (mise au format d'un téléchargement)
 */
function buildConvertArgs(o, output, src = {}, env = {}, ctx = 'cv') {
  const opt = clean(o.format, ctx, o.options);
  const start = parseTime(o.start);
  const end = parseTime(o.end);
  const args = ['-hide_banner', '-y', '-nostats', '-progress', 'pipe:1'];
  if (start) args.push('-ss', String(start));
  // La durée du passage se compte dans le fichier de départ, avant tout changement de vitesse
  if (end && end > (start || 0)) args.push('-t', String(end - (start || 0)));
  args.push('-i', o.input);
  if (o.cover) args.push('-i', o.cover);
  // Vitesse : 0,5 (ralenti) à 2 (deux fois plus vite)
  const tempo = Math.min(2, Math.max(0.5, parseFloat(o.tempo) || 1));
  const sped = tempo !== 1;
  const setpts = sped ? `setpts=PTS/${tempo}` : null;
  // Rotation et miroir, avant le cadrage
  const turn = { cw: 'transpose=1', ccw: 'transpose=2', '180': 'hflip,vflip', hflip: 'hflip', vflip: 'vflip' }[o.rotate] || null;

  // Cadrage : on garde le centre de l'image au format voulu
  const CROPS = {
    '1:1': "crop='min(iw,ih)':'min(iw,ih)'",
    '9:16': "crop='min(iw,trunc(ih*9/16))':'min(ih,trunc(iw*16/9))'",
    '16:9': "crop='min(iw,trunc(ih*16/9))':'min(ih,trunc(iw*9/16))'",
    '4:5': "crop='min(iw,trunc(ih*4/5))':'min(ih,trunc(iw*5/4))'",
  };
  const crop = [turn, CROPS[o.crop]].filter(Boolean).join(',') || null;
  const width = parseInt(opt.width, 10);
  const byWidth = width > 0 ? `scale=${width}:-2:flags=lanczos` : null;
  const byHeight = opt.height && opt.height !== 'auto' ? `scale=-2:'min(ih,${opt.height})':flags=lanczos` : null;
  // Certains encodeurs refusent une image de dimensions impaires
  const even = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';

  switch (o.format) {
    case 'gif': {
      const chain = [setpts, `fps=${opt.cvfps || 15}`, crop, byWidth].filter(Boolean).join(',');
      const dither = opt.dither === 'bayer' ? 'bayer:bayer_scale=5' : opt.dither;
      args.push('-filter_complex',
        `[0:v]${chain},split[a][b];[a]palettegen=max_colors=${opt.colors}:stats_mode=diff[p];[b][p]paletteuse=dither=${dither}:diff_mode=rectangle`,
        '-loop', opt.loop === 'once' ? '-1' : '0', '-an');
      break;
    }
    case 'webp':
      // Photo : une seule image .webp, pas une animation
      if (src.still) {
        args.push('-frames:v', '1');
        // 480 px est la largeur prévue pour les animations : une photo garde sa taille
        const f = [crop, width && width !== 480 ? byWidth : null].filter(Boolean);
        if (f.length) args.push('-vf', f.join(','));
        args.push('-c:v', 'libwebp');
        if (opt.imgq === 'lossless') args.push('-lossless', '1');
        else args.push('-q:v', opt.imgq);
        break;
      }
      args.push('-vf', [setpts, `fps=${opt.cvfps || 15}`, crop, byWidth].filter(Boolean).join(','), '-c:v', 'libwebp_anim');
      if (opt.imgq === 'lossless') args.push('-lossless', '1');
      else args.push('-q:v', opt.imgq);
      args.push('-loop', opt.loop === 'once' ? '1' : '0', '-an');
      break;
    case 'mp4':
    case 'mov':
    case 'mkv':
    case 'webm':
    case 'avi': {
      const target = parseFloat(o.targetMB) > 0 && src.duration > 0 ? parseFloat(o.targetMB) : 0;
      // Taille maximale ou cadrage : il faut réencoder l'image
      const mute = o.mute || opt.sound === 'none';
      const codec = o.format === 'avi' ? 'mpeg4' : (target || crop || sped) && (opt.codec === 'copy' || /^prores/.test(opt.codec)) ? 'h264' : opt.codec;
      // Téléchargement déjà au bon codec : on copie l'image au lieu de la réencoder
      const copyVideo = !crop && !target && !sped && (codec === 'copy' || (ctx === 'dl' && src.vcodec && FFNAME[codec] === src.vcodec));
      args.push('-map', '0:v:0', '-map', '0:a:0?');
      if (copyVideo) args.push('-c:v', 'copy');
      else if (codec === 'mpeg4') args.push('-c:v', 'mpeg4', '-q:v', String({ max: 2, high: 3, medium: 5, low: 9 }[opt.quality]), '-pix_fmt', 'yuv420p');
      else if (target) {
        // Débit calculé pour tenir dans la taille voulue (avec une petite marge)
        const audioKb = mute ? 0 : 96;
        const videoKb = Math.max(80, Math.floor((target * 8192 * 0.92) / src.duration - audioKb));
        const va = videoArgs(codec, opt, env);
        const i = va.indexOf('-crf');
        if (i >= 0) va.splice(i, 2);
        const b = va.indexOf('-b:v');
        if (b >= 0) va.splice(b, 2);
        args.push(...va, '-b:v', `${videoKb}k`, '-maxrate', `${Math.round(videoKb * 1.3)}k`, '-bufsize', `${videoKb * 2}k`);
        o.forceAudioKb = audioKb;
      } else args.push(...videoArgs(codec, opt, env));
      if (codec === 'h265' || (copyVideo && src.vcodec === 'hevc')) if (o.format !== 'mkv') args.push('-tag:v', 'hvc1');
      if (!copyVideo) {
        const f = [setpts, opt.cvfps && opt.cvfps !== 'auto' ? `fps=${opt.cvfps}` : null, crop, byHeight, even].filter(Boolean);
        args.push('-vf', f.join(','));
      }
      const okAudio = { webm: ['opus', 'vorbis'], mov: ['aac', 'alac', 'mp3'] }[o.format] || [];
      const kb = `${o.forceAudioKb || parseInt(opt.sound, 10) || 192}k`;
      if (mute) args.push('-an');
      else if (codec === 'copy' && !sped) args.push('-c:a', 'copy');
      else if (ctx === 'dl' && !sped && okAudio.includes(src.acodec)) args.push('-c:a', 'copy');
      else if (/^prores/.test(codec)) args.push('-c:a', 'pcm_s16le');
      else if (o.format === 'webm') args.push('-c:a', 'libopus', '-b:a', kb, '-ac', '2');
      else if (o.format === 'avi') args.push('-c:a', 'libmp3lame', '-b:a', kb, '-ac', '2');
      else args.push('-c:a', 'aac', '-b:a', kb);
      if (sped && !mute) args.push('-af', `atempo=${tempo}`);
      if (['mp4', 'mov'].includes(o.format)) args.push('-movflags', '+faststart');
      break;
    }
    case 'mp3':
    case 'm4a':
    case 'opus':
    case 'ogg':
    case 'flac':
    case 'wav':
      args.push('-map', '0:a:0');
      if (o.cover && ['mp3', 'm4a', 'flac'].includes(o.format)) args.push('-map', '1:v:0', '-c:v', 'mjpeg', '-disposition:v:0', 'attached_pic');
      args.push(...audioArgs(o.format, { ...opt, tempo: sped ? tempo : 0 }, src));
      if (o.format === 'mp3') args.push('-id3v2_version', '3');
      break;
    case 'jpg':
    case 'png':
      args.push('-frames:v', '1', '-update', '1');
      if (crop || byWidth) args.push('-vf', [crop, byWidth].filter(Boolean).join(','));
      if (o.format === 'jpg') args.push('-q:v', opt.imgq, '-qmin', '1');
      break;
    default:
      throw new Error(`Format non pris en charge : ${o.format}`);
  }
  args.push(output);
  return { args, start, end, tempo };
}

module.exports = { buildConvertArgs, parseTime, parseProbe };
