/** Rank supplied versions. HLS masters perform their own rendition selection. */
export async function rankSources(sources, capabilities) {
  const seen = new Set();
  const unique = sources.filter(source => {
    if (seen.has(source.url)) return false;
    seen.add(source.url);
    return true;
  });
  const checked = await Promise.all(unique.map(async (source, index) => {
    const adaptive = new URL(source.url).pathname.toLowerCase().endsWith('.m3u8');
    let result = null;
    if (!adaptive && source.video && capabilities?.decodingInfo) {
      let timer;
      try {
        result = await Promise.race([
          capabilities.decodingInfo({
            type: 'file', video: source.video,
            ...(source.audio ? { audio: source.audio } : {})
          }),
          new Promise(resolve => { timer = setTimeout(() => resolve(null), 1500); })
        ]);
      } catch { /* A missing or inconclusive capability result permits a playback attempt. */ }
      finally { clearTimeout(timer); }
    }
    return { source, index, result, adaptive };
  }));
  return checked.filter(entry => entry.result?.supported !== false)
    .sort((a, b) => {
      const priority = entry => entry.adaptive ? 3 : entry.result?.smooth === true ? 2 :
        entry.result?.smooth === false ? 0 : 1;
      return priority(b) - priority(a) ||
        (b.source.video?.height || 0) - (a.source.video?.height || 0) ||
        (b.source.video?.width || 0) - (a.source.video?.width || 0) ||
        (b.source.video?.bitrate || 0) - (a.source.video?.bitrate || 0) ||
        a.index - b.index;
    }).map(entry => entry.source);
}


// An absent network hint is not a reason to cap the initial quality.
export function preferHighest(connection) {
  return !connection?.saveData && !['slow-2g', '2g', '3g'].includes(connection?.effectiveType);
}

// HLS.js already filters unusable codecs. Choose its highest permitted
// resolution for the first fragment only, without locking the ABR controller.
export function highestStartLevel(levels, min, max, connection) {
  if (!preferHighest(connection) || !levels?.length) return -1;
  min = Math.max(0, Number.isInteger(min) ? min : 0);
  max = Math.min(levels.length - 1, Number.isInteger(max) && max >= 0 ? max : levels.length - 1);
  let best = -1;
  for (let i = min; i <= max; i++) {
    const level = levels[i];
    if (!level) continue;
    const bitrate = Number(level.bitrate) || 0;
    // If the platform exposes a connection estimate, leave bandwidth headroom.
    if (connection?.downlink > 0 && bitrate > connection.downlink * 1e6 * 0.8) continue;
    const score = (Number(level.height) || 0) * (Number(level.width) || 0);
    const previous = best >= 0 ? levels[best] : null;
    const previousScore = (Number(previous?.height) || 0) * (Number(previous?.width) || 0);
    if (best < 0 || score > previousScore || (score === previousScore && bitrate > (Number(previous.bitrate) || 0))) best = i;
  }
  return best;
}
