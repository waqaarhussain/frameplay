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
