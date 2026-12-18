const UNKNOWN = 'Not reported';

export function parseAttributes(text = '') {
  const attrs = {};
  for (const match of text.matchAll(/([A-Z0-9-]+)=("[^"]*"|[^,]*)/g)) {
    const value = match[2].trim();
    attrs[match[1]] = value.startsWith('"') ? value.slice(1, -1) : value;
  }
  return attrs;
}

function videoFormat(codecs, range, supplemental = '') {
  const all = `${codecs},${supplemental}`;
  const dv = all.match(/(?:dvh1|dvhe|dva1|dvav|dav1)\.(\d+)/i);
  const videoCodec = /(?:dvh1|dvhe|hvc1|hev1)/i.test(codecs) ? 'HEVC (H.265)' :
    /(?:avc1|avc3)/i.test(codecs) ? 'AVC (H.264)' : /(?:av01|dav1)/i.test(codecs) ? 'AV1' :
    /(?:vp09|vp9)/i.test(codecs) ? 'VP9' : /(?:dva1|dvav)/i.test(codecs) ? 'AVC (H.264)' : '';
  const hdr = dv ? `Dolby Vision Profile ${Number(dv[1])}` :
    /(?:dvh1|dvhe|dva1|dvav|dav1)/i.test(all) ? 'Dolby Vision' :
    range === 'PQ' ? 'PQ HDR' : range === 'HLG' ? 'HLG HDR' : range === 'SDR' ? 'SDR' : '';
  return { videoCodec, hdr };
}

function audioFormat(codecs = '', channels = []) {
  if (/(?:^|[, ;"'])ec-3(?:[., ;"']|$)/i.test(codecs)) {
    const known = channels.filter(Boolean);
    const joc = known.some(value => /\/JOC(?:$|\/)/i.test(value));
    return joc ? (known.every(value => /\/JOC(?:$|\/)/i.test(value)) && known.length === channels.length ? 'Dolby Atmos (E-AC-3)' : 'E-AC-3; Atmos available') : 'Dolby Digital Plus (E-AC-3)';
  }
  if (/ac-3/i.test(codecs)) return 'Dolby Digital (AC-3)';
  if (/mp4a\.40/i.test(codecs)) return 'AAC';
  if (/opus/i.test(codecs)) return 'Opus';
  if (/flac/i.test(codecs)) return 'FLAC';
  if (/alac/i.test(codecs)) return 'ALAC';
  return '';
}

export function variantFromAttributes(attrs, media = []) {
  const [width, height] = (attrs.RESOLUTION || '').split('x').map(Number);
  const channels = media.filter(track => track.TYPE === 'AUDIO' && track['GROUP-ID'] === attrs.AUDIO)
    .map(track => track.CHANNELS || '');
  const codecs = attrs.CODECS || '';
  return { width: width || 0, height: height || 0, codecs, ...videoFormat(codecs, attrs['VIDEO-RANGE'], attrs['SUPPLEMENTAL-CODECS']),
    audio: audioFormat(codecs, channels), fps: Number(attrs['FRAME-RATE']) || 0,
    average: Number(attrs['AVERAGE-BANDWIDTH']) || 0, peak: Number(attrs.BANDWIDTH) || 0 };
}

export function parseHlsMaster(text) {
  if (!/^\s*#EXTM3U(?:\s|$)/.test(text)) return [];
  const lines = text.split(/\r?\n/);
  const media = lines.filter(line => line.startsWith('#EXT-X-MEDIA:')).map(line => parseAttributes(line.slice(13)));
  return lines.filter(line => line.startsWith('#EXT-X-STREAM-INF:'))
    .map(line => variantFromAttributes(parseAttributes(line.slice(18)), media));
}

export function levelVariant(level) {
  const attrs = level?.attrs || {};
  return variantFromAttributes({ ...attrs,
    RESOLUTION: `${level.width || 0}x${level.height || 0}`,
    CODECS: attrs.CODECS || [level.videoCodec, level.audioCodec].filter(Boolean).join(','),
    'FRAME-RATE': attrs['FRAME-RATE'] || level.frameRate || 0,
    'AVERAGE-BANDWIDTH': attrs['AVERAGE-BANDWIDTH'] || level.averageBitrate || 0,
    BANDWIDTH: attrs.BANDWIDTH || level.bitrate || 0 });
}

export function suppliedVariant(source) {
  if (!source?.video && !source?.audio) return null;
  const mime = source.video?.contentType || '';
  const codec = mime.match(/codecs\s*=\s*["']?([^"';]+)/i)?.[1] || '';
  const audioCodec = source.audio?.contentType?.match(/codecs\s*=\s*["']?([^"';]+)/i)?.[1] || '';
  return { width: source.video?.width || 0, height: source.video?.height || 0,
    codecs: codec, ...videoFormat(codec), audio: audioFormat(audioCodec), fps: source.video?.framerate || 0,
    average: source.video?.bitrate || 0, peak: 0 };
}

export function matchVariants(variants, width, height) {
  if (width && height) return variants.filter(v => v.width === width && v.height === height);
  return variants.length === 1 ? variants : [];
}

function consensus(variants, field) {
  if (!variants.length || variants.some(v => !v[field])) return UNKNOWN;
  const values = [...new Set(variants.map(v => v[field]))];
  return values.length === 1 ? values[0] : 'Multiple options';
}

function range(values, unit, decimals) {
  if (!values.length || values.some(v => !(v > 0))) return UNKNOWN;
  const fmt = n => Number(n.toFixed(decimals)).toString();
  const low = Math.min(...values), high = Math.max(...values);
  return fmt(low) + (high === low ? '' : '–' + fmt(high)) + ' ' + unit;
}

export function describeVariants(variants) {
  const average = variants.map(v => v.average / 1e6);
  const peak = variants.map(v => v.peak / 1e6);
  const avgLabel = range(average, 'Mb/s', 2);
  const peakLabel = range(peak, 'Mb/s', 2);
  return {
    codec: consensus(variants, 'videoCodec'), hdr: consensus(variants, 'hdr'), audio: consensus(variants, 'audio'),
    fps: range(variants.map(v => v.fps), 'fps', 3),
    bitrate: avgLabel !== UNKNOWN ? `${avgLabel} avg${peakLabel !== UNKNOWN ? ` · ${peakLabel} peak` : ''}` :
      peakLabel !== UNKNOWN ? `${peakLabel} peak` : UNKNOWN
  };
}

export function resolutionLabel(height, width = 0) {
  if (!height) return 'Unknown size';
  return height === 2160 && width >= 3840 ? '4K UHD' : `${height}p`;
}
