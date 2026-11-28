export function httpsUrl(value, base) {
  if (!value) return '';
  const url = new URL(value, base);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Use an HTTPS URL without a username or password.');
  }
  return url.href;
}

export function mediaItem(input, base) {
  const title = typeof input.title === 'string' ? input.title.trim().slice(0, 200) : '';
  if (!title) throw new Error('Every item needs a title.');
  const sources = normaliseSources(input.sources, base);
  const url = httpsUrl(input.url, base) || sources[0]?.url || '';
  if (!url && !input.local) throw new Error('Every item needs a video URL or file.');
  const kind = input.kind === 'episode' ? 'episode' : 'movie';
  const series = String(input.series ?? '').trim().slice(0, 200);
  const season = input.season === '' || input.season == null ? null : Number(input.season);
  const episode = input.episode === '' || input.episode == null ? null : Number(input.episode);
  if (kind === 'episode' && (!series || !Number.isInteger(season) || season < 0 || season > 999 ||
      !Number.isInteger(episode) || episode < 1 || episode > 9999)) {
    throw new Error('TV episodes need a series, season and episode number.');
  }
  return {
    title, url, kind, series, season, episode, sources,
    year: String(input.year ?? '').slice(0, 4),
    poster: httpsUrl(input.poster, base),
    backdrop: httpsUrl(input.backdrop, base),
    subtitle: httpsUrl(input.subtitle, base),
    description: String(input.description ?? '').slice(0, 1500)
  };
}

export function subtitleVtt(source) {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (/^WEBVTT(?:\s|$)/.test(text)) return text + '\n';
  const timestamps = /^\d{2,}:\d{2}:\d{2}[,.]\d{3}\s+-->\s+\d{2,}:\d{2}:\d{2}[,.]\d{3}/gm;
  if (!text.match(timestamps)) throw new Error('Choose a valid SRT or WebVTT subtitle file.');
  return 'WEBVTT\n\n' + text.replace(timestamps, line => line.replaceAll(',', '.')) + '\n';
}

export function elapsed(seconds) {
  const total = Math.floor(Math.max(0, Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(total / 3600);
  const mins = Math.floor(total / 60) % 60;
  const secs = String(total % 60).padStart(2, '0');
  return hours ? hours + ':' + String(mins).padStart(2, '0') + ':' + secs : mins + ':' + secs;
}

export function normaliseSources(value, base) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 20) throw new Error('Use up to 20 playback versions.');
  return value.map(source => {
    if (!source || typeof source !== 'object') throw new Error('Each playback version needs a URL.');
    const url = httpsUrl(source.url, base);
    if (!url) throw new Error('Each playback version needs a URL.');
    const version = { url };
    if (source.video) {
      const { contentType, width, height, bitrate, framerate } = source.video;
      if (typeof contentType !== 'string' || ![width, height, bitrate, framerate].every(number =>
        typeof number === 'number' && Number.isFinite(number) && number > 0)) {
        throw new Error('Video capability metadata needs contentType, width, height, bitrate and framerate.');
      }
      version.video = { contentType, width, height, bitrate, framerate };
    }
    if (source.audio) {
      const { contentType, channels, bitrate, samplerate } = source.audio;
      if (typeof contentType !== 'string' || typeof channels !== 'string' ||
        ![bitrate, samplerate].every(number => typeof number === 'number' && Number.isFinite(number) && number > 0)) {
        throw new Error('Audio capability metadata needs contentType, channels, bitrate and samplerate.');
      }
      version.audio = { contentType, channels, bitrate, samplerate };
    }
    return version;
  });
}
