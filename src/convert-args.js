// Construit la ligne de commande ffmpeg pour chaque format de sortie

function parseTime(t) {
  if (t === undefined || t === null || String(t).trim() === '') return null;
  const parts = String(t).trim().replace(',', '.').split(':').map(Number);
  if (parts.some(isNaN)) return null;
  return parts.reduce((acc, v) => acc * 60 + v, 0);
}

const CRF = { high: 20, medium: 25, low: 31 };

function buildConvertArgs(o, output) {
  const start = parseTime(o.start);
  const end = parseTime(o.end);
  const args = ['-hide_banner', '-y', '-nostats', '-progress', 'pipe:1'];
  if (start) args.push('-ss', String(start));
  args.push('-i', o.input);
  if (end && end > (start || 0)) args.push('-t', String(end - (start || 0)));

  const width = parseInt(o.width, 10);
  const scale = width > 0 ? `scale=${width}:-2:flags=lanczos` : null;
  const fps = parseInt(o.fps, 10) || 15;
  const q = o.quality || 'medium';
  const vf = (...f) => f.filter(Boolean).join(',');

  switch (o.format) {
    case 'gif': {
      const colors = { high: 256, medium: 192, low: 96 }[q];
      const s = scale || 'scale=480:-2:flags=lanczos';
      args.push('-filter_complex',
        `[0:v]fps=${fps},${s},split[a][b];[a]palettegen=max_colors=${colors}:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`,
        '-loop', '0', '-an');
      break;
    }
    case 'webp':
      args.push('-vf', vf(`fps=${fps}`, scale || 'scale=480:-2:flags=lanczos'),
        '-q:v', String({ high: 85, medium: 70, low: 50 }[q]), '-loop', '0', '-an');
      break;
    case 'mp4':
    case 'mov':
    case 'mkv':
      if (scale) args.push('-vf', scale);
      args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(CRF[q]), '-pix_fmt', 'yuv420p');
      if (o.mute) args.push('-an');
      else args.push('-c:a', 'aac', '-b:a', '192k');
      if (o.format !== 'mkv') args.push('-movflags', '+faststart');
      break;
    case 'webm':
      if (scale) args.push('-vf', scale);
      args.push('-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', String(CRF[q] + 8), '-row-mt', '1', '-deadline', 'good', '-cpu-used', '4');
      if (o.mute) args.push('-an');
      else args.push('-c:a', 'libopus', '-b:a', '160k');
      break;
    case 'avi':
      if (scale) args.push('-vf', scale);
      args.push('-c:v', 'mpeg4', '-q:v', String({ high: 3, medium: 5, low: 9 }[q]));
      if (o.mute) args.push('-an');
      else args.push('-c:a', 'libmp3lame', '-b:a', '192k');
      break;
    case 'mp3':
      args.push('-vn', '-c:a', 'libmp3lame', '-b:a', { high: '320k', medium: '192k', low: '128k' }[q]);
      break;
    case 'm4a':
      args.push('-vn', '-c:a', 'aac', '-b:a', { high: '256k', medium: '192k', low: '128k' }[q]);
      break;
    case 'wav':
      args.push('-vn', '-c:a', 'pcm_s16le');
      break;
    case 'flac':
      args.push('-vn', '-c:a', 'flac');
      break;
    case 'ogg':
      args.push('-vn', '-c:a', 'libvorbis', '-q:a', { high: '8', medium: '5', low: '3' }[q]);
      break;
    case 'opus':
      args.push('-vn', '-c:a', 'libopus', '-b:a', { high: '192k', medium: '128k', low: '96k' }[q]);
      break;
    case 'jpg':
    case 'png':
      args.push('-frames:v', '1');
      if (scale) args.push('-vf', scale);
      if (o.format === 'jpg') args.push('-q:v', '2');
      break;
    default:
      throw new Error(`Format non pris en charge : ${o.format}`);
  }
  args.push(output);
  return { args, start, end };
}

module.exports = { buildConvertArgs, parseTime };
