import { featureGroups } from './features.js';
import { parseHlsMaster, levelVariant, suppliedVariant, matchVariants, describeVariants, resolutionLabel } from './playback-info.js?v=10';
import { rankSources, preferHighest, highestStartLevel } from './quality.js?v=10';
import { elapsed, httpsUrl, mediaItem, subtitleVtt } from './library.js';

const $ = selector => document.querySelector(selector);
const get = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem('stillframe.' + key)) ?? fallback; }
  catch { return fallback; }
};
const put = (key, value) => localStorage.setItem('stillframe.' + key, JSON.stringify(value));
const defaults = { rewind: 15, forward: 30, gestures: true, resume: true, thumb: true, theme: 'dark', columns: 3, metadata: true, subtitleSize: 24, subtitleColor: 'white', subtitleBackground: true };
const settings = { ...defaults, ...get('settings', {}) };
const art = new URL('sample-art.jpg', location.href).href;
let globalQuery = '';
let watchlist = get('watchlist', []);
if (!Array.isArray(watchlist)) watchlist = [];
const samples = [
  { id: 'dolby-2160', title: 'Dolby Vision showcase', url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/adv_dv_atmos/main.m3u8',
    poster: art, backdrop: art, kind: 'sample', label: 'Auto · up to 4K Dolby Vision',
    description: 'Experience Apple’s cinema trailer in 4K Dolby Vision, with compatible audio and multilingual subtitles. Quality adjusts automatically for your device.' },
  { id: 'dolby-atmos-30s', title: 'Dolby Vision + Atmos test', kind: 'sample',
    url: new URL('dolby-demo-30s.m3u8', location.href).href,
    label: 'Up to 4K UHD · 59.94 fps · 30 sec',
    description: 'A 30-second excerpt from Dolby’s original Profile 5 developer demo, with 10-bit Dolby Vision and Dolby Digital Plus Atmos audio. Streams the original unmodified video and audio segments. Requires a compatible device and player.' },
  { id: 'dolby-auto', title: 'Apple cinema trailer', kind: 'sample', poster: art, backdrop: art,
    url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/adv_dv_atmos/main.m3u8',
    label: 'Adaptive HLS · up to 4K', description: 'Apple’s original master playlist lets the device choose the best available video and audio rendition.' },
  { id: 'mp4-sample', title: 'Flowers', kind: 'sample', label: 'MP4 · H.264', poster: new URL('flower-art.jpg', location.href).href, backdrop: new URL('flower-art.jpg', location.href).href,
    url: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
    description: 'A short test clip for testing MP4 playback.' },
  { id: 'desktop-hls', title: 'Big Buck Bunny', kind: 'sample', label: 'HLS · H.264 · AAC', poster: new URL('bunny-art.jpg', location.href).href, backdrop: new URL('bunny-art.jpg', location.href).href,
    url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    description: 'An adaptive HLS sample for testing desktop playback, seeking and fullscreen.' }
];
let saved = get('library', []);
let sources = get('sources', []);
let progress = get('progress', {});
const files = new Map();
const main = $('#main');
const editor = $('#editor');
const form = $('#media-form');
const player = $('#player');
const video = $('#video');
const playerContent = $('#player-content');
let hlsEngine = null;
let playbackSession = null;
const seek = $('#seek');
const status = $('#player-status');
let editing;
let active;
let subtitleBlob;
let subtitleRequest;
let sourceBusy = false;
let sourceMessage = '';
let lastSaved = -1;
let gestureTimer;
let chromeTimer;
let playQueue = [];
let repeatStart = null;
let repeatEnd = null;
let sleepDeadline = 0;
let sleepInterval;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(label, handler, className) {
  const node = element('button', label, className);
  node.type = 'button';
  node.onclick = handler;
  return node;
}

function allMedia() {
  return [...saved, ...sources.flatMap(source => source.items), ...files.values()];
}

function metadata(item) {
  if (item.label) return item.label;
  if (item.kind !== 'episode') return item.year || 'Movie';
  return item.series + ' · S' + item.season + ' E' + item.episode;
}

function shelf(title, items, empty) {
  const section = element('section', '', 'shelf');
  const heading = element('div', '', 'shelf-heading');
  heading.append(element('h2', title));
  if (items.length > 1) {
    const controls = element('div', '', 'row-controls');
    for (const [name, direction] of [['left', -1], ['right', 1]]) {
      const control = button('', () => {
        const grid = section.querySelector('.grid');
        grid.scrollBy({ left: direction * grid.clientWidth * 0.8, behavior: 'smooth' });
      }, 'quiet row-scroll');
      control.setAttribute('aria-label', (direction < 0 ? 'Previous' : 'Next') + ' ' + title);
      control.append(icon(name));
      controls.append(control);
    }
    heading.append(controls);
  }
  if (title) section.append(heading);
  if (!items.length) {
    section.append(element('p', empty, 'empty'));
    return section;
  }
  const grid = element('div', '', 'grid');
  for (const item of items) {
    const card = $('#card').content.firstElementChild.cloneNode(true);
    const poster = card.querySelector('.poster');
    const image = poster.querySelector('img');
    const monogram = poster.querySelector('.monogram');
    monogram.textContent = item.title.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
    if (item.poster || item.backdrop) {
      image.src = item.poster || item.backdrop;
      image.hidden = false;
      image.onerror = () => { image.hidden = true; };
    }
    poster.setAttribute('aria-label', 'Details for ' + item.title);
    poster.onclick = () => showDetails(item);
    const watched = progress[item.id];
    if (watched?.time > 0 && watched.duration) {
      const bar = card.querySelector('.progress');
      bar.hidden = false;
      bar.firstElementChild.style.width = Math.min(100, watched.time / watched.duration * 100) + '%';
    }
    card.querySelector('h3').textContent = item.title;
    card.querySelector('p').textContent = item.year || metadata(item);
    card.classList.toggle('unwatched', !progress[item.id]?.time);
    const edit = card.querySelector('.edit');
    edit.hidden = Boolean(item.source || item.kind === 'sample');
    edit.setAttribute('aria-label', 'Edit ' + item.title);
    edit.onclick = () => openEditor(item);
    const quickPlay = button('', () => play(item), 'quick-play');
    quickPlay.setAttribute('aria-label', 'Play ' + item.title);
    quickPlay.append(icon('play'));
    card.querySelector('.card-play').remove();
    card.style.position = 'relative';
    card.append(quickPlay);
    const title = card.querySelector('h3');
    const detailsButton = button(item.title, () => showDetails(item), 'title-button');
    title.replaceChildren(detailsButton);
    edit.replaceChildren(icon('more'));
    grid.append(card);
  }
  section.append(grid);
  return section;
}

function render() {
  const page = location.hash.slice(1) || 'home';
  document.body.dataset.page = page;
  main.className = page === 'home' ? 'home-page' : 'inner-page';
  document.querySelectorAll('.navigation a').forEach(link => {
    const current = link.hash === '#' + page || (link.hash === '#movies' && page === 'shows');
    if (current) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  });
  $('#search-open').setAttribute('aria-pressed', String(page === 'search'));
  const items = allMedia();
  main.replaceChildren();
  if (page === 'search') return renderSearch();
  if (page === 'sources') return renderSources();
  if (['movies', 'shows', 'watchlist'].includes(page)) return renderCatalogue(page, items);
  const recent = [...items, ...samples].filter(item => progress[item.id]?.time > 0)
    .sort((a, b) => progress[b.id].updated - progress[a.id].updated);
  const featured = recent[0] || samples[0];
  const sectionHeading = element('div', '', 'section-heading');
  sectionHeading.append(element('h2', recent.length ? 'Continue watching' : 'Featured'));
  sectionHeading.append(element('span', recent.length ? recent.length + ' in progress' : 'From your playback samples', 'muted'));
  main.append(sectionHeading);
  const lead = element('div', '', 'home-lead');
  const hero = element('section', '', 'hero');
  if (featured.backdrop || featured.poster) {
    const backdrop = element('img');
    backdrop.alt = '';
    backdrop.src = featured.backdrop || featured.poster;
    backdrop.onerror = () => { backdrop.remove(); };
    hero.append(backdrop);
  }
  const copy = element('div', '', 'hero-copy');
  copy.append(element('p', recent.length ? 'Continue watching' : 'Featured', 'eyebrow'),
    element('h1', featured.title), element('p', metadata(featured), 'hero-facts'), element('p', featured.description || '', 'hero-description'),
    button(recent.length && settings.resume ? 'Resume' : 'Play', () => play(featured), 'accent'));
  if (recent.length && !settings.resume) copy.lastElementChild.textContent = 'Play';
  const heroActions = element('div', '', 'hero-actions');
  const playButton = copy.lastElementChild;
  playButton.prepend(icon('play'));
  heroActions.append(playButton, button('Details', () => showDetails(featured), 'quiet'), bookmarkButton(featured));
  copy.append(heroActions);
  if (recent.length && progress[featured.id]?.duration) {
    const watched = progress[featured.id];
    const remaining = Math.max(0, watched.duration - watched.time);
    const resume = element('div', '', 'resume-progress');
    const meter = element('div', '', 'resume-meter');
    const fill = element('span');
    fill.style.width = Math.min(100, watched.time / watched.duration * 100) + '%';
    meter.append(fill);
    resume.append(meter, element('span', elapsed(remaining) + ' left'));
    copy.insertBefore(resume, heroActions);
  }
  hero.append(copy);
  lead.append(hero);
  const queue = element('section', '', 'watch-list');
  queue.append(element('h2', recent.length > 1 ? 'Also in progress' : 'More to watch'));
  const others = recent.length > 1 ? recent.slice(1, 5) : samples.filter(item => item.id !== featured.id).slice(0, 3);
  for (const item of others) {
    const row = element('div', '', 'watch-row');
    const cover = button('', () => play(item), 'watch-cover');
    cover.setAttribute('aria-label', 'Play ' + item.title);
    if (item.backdrop || item.poster) {
      const image = element('img'); image.alt = ''; image.src = item.backdrop || item.poster;
      cover.append(image);
    }
    cover.append(icon('play'));
    const words = element('div');
    words.append(button(item.title, () => showDetails(item), 'title-button'), element('p', metadata(item), 'muted'));
    if (progress[item.id]?.time) words.append(element('p', elapsed(progress[item.id].time) + ' watched', 'watch-time'));
    row.append(cover, words);
    queue.append(row);
  }
  lead.append(queue);
  main.append(lead);
  if (items.length) main.append(shelf('Recently Added', items.slice().reverse().slice(0, 12)));
  main.append(shelf('Playback samples', samples));
  const favourites = [...items, ...samples].filter(item => watchlist.includes(item.id));
  if (favourites.length) main.append(shelf('Watchlist', favourites));
  const totals = element('footer', '', 'library-totals');
  totals.append(element('p', items.filter(item => item.kind === 'movie').length + ' movies · ' +
    items.filter(item => item.kind === 'episode').length + ' episodes · ' + sources.length + ' network sources'));
  totals.append(button('Manage sources', () => { location.hash = 'sources'; }, 'quiet'));
  main.append(totals);
}


function bookmarkButton(item) {
  const control = button('', () => {
    const next = watchlist.includes(item.id) ? watchlist.filter(id => id !== item.id) : [...watchlist, item.id];
    try { put('watchlist', next); watchlist = next; } catch { return; }
    refresh();
  }, 'glass circle bookmark-control');
  control.append(icon('bookmark'));
  function refresh() {
    const selected = watchlist.includes(item.id);
    control.setAttribute('aria-pressed', String(selected));
    control.setAttribute('aria-label', (selected ? 'Remove from' : 'Add to') + ' watchlist: ' + item.title);
    control.classList.toggle('selected', selected);
  }
  refresh(); return control;
}

function resumeShelf(items) {
  const section = element('section', '', 'shelf continue-shelf');
  section.append(element('h2', 'Continue Watching'));
  const rail = element('div', '', 'resume-rail');
  for (const item of items) {
    const control = button('', () => play(item), 'resume-card');
    control.setAttribute('aria-label', 'Resume ' + item.title);
    if (item.backdrop || item.poster) { const image = element('img'); image.src = item.backdrop || item.poster; image.alt = ''; control.append(image); }
    const words = element('span', '', 'resume-card-copy'); words.append(element('strong', item.title));
    const time = element('span', '', 'resume-card-time'); time.append(icon('play'));
    const meter = element('span', '', 'pill-meter'); const fill = element('span');
    const entry = progress[item.id]; fill.style.width = entry.duration ? Math.min(100, entry.time / entry.duration * 100) + '%' : '0%'; meter.append(fill);
    time.append(meter, element('span', entry.duration ? elapsed(Math.max(0, entry.duration - entry.time)) + ' left' : elapsed(entry.time)));
    words.append(time); control.append(words); rail.append(control);
  }
  section.append(rail); return section;
}

function renderCatalogue(page, items) {
  const heading = element('div', '', 'page-head');
  const back = button('', () => { location.hash = 'home'; }, 'glass circle'); back.setAttribute('aria-label', 'Back to Home'); back.append(icon('left'));
  heading.append(back, element('h1', page === 'shows' ? 'TV Shows' : page === 'watchlist' ? 'Watchlist' : 'Movies'));
  main.append(heading);
  const tabs = element('div', '', 'browse-tabs');
  if (page !== 'watchlist') {
    for (const [label, route] of [['Movies','movies'],['TV Shows','shows']]) {
      const tab = button(label, () => { location.hash = route; });
      tab.setAttribute('aria-pressed', String(page === route)); tabs.append(tab);
    }
  }
  const watch = button('Watchlist', () => { location.hash = 'watchlist'; });
  watch.setAttribute('aria-pressed', String(page === 'watchlist')); tabs.append(watch); main.append(tabs);
  const tools = element('div', '', 'toolbar');
  const search = element('input'); search.type = 'search'; search.placeholder = 'Search titles'; search.setAttribute('aria-label', 'Search your library');
  const sort = element('select'); sort.setAttribute('aria-label', 'Sort library');
  sort.append(new Option('Sort: Date Added', 'recent'), new Option('Sort: Title A–Z', 'title'), new Option('Sort: Year', 'year'));
  const watched = element('select'); watched.setAttribute('aria-label', 'Filter watch status');
  watched.append(new Option('Filter: All', 'all'), new Option('Unwatched', 'unwatched'), new Option('In progress', 'progress'));
  tools.append(sort, watched, search); main.append(tools);
  const results = element('div', '', 'catalogue-results'); main.append(results);
  const refresh = () => {
    const query = search.value.trim().toLowerCase();
    const pool = page === 'watchlist' ? [...items, ...samples].filter(item => watchlist.includes(item.id)) : items;
    const filtered = pool.filter(item => (page === 'watchlist' || item.kind === (page === 'movies' ? 'movie' : 'episode')) &&
      [item.title, item.series, item.year].some(value => String(value || '').toLowerCase().includes(query)) &&
      (watched.value === 'all' || (watched.value === 'progress' ? progress[item.id]?.time > 0 : !progress[item.id]?.time))).slice().reverse();
    if (sort.value === 'title') filtered.sort((a,b) => a.title.localeCompare(b.title));
    if (sort.value === 'year') filtered.sort((a,b) => Number(b.year || 0) - Number(a.year || 0));
    results.replaceChildren(shelf('', filtered, page === 'watchlist' ? 'Save a title with the bookmark button. You’ll find it here.' : 'Your library is ready. Add your first movie or connect a source.'));
    if (!filtered.length && page !== 'watchlist') results.append(button('Add media', () => openEditor(), 'play-pill'));
  };
  search.oninput = refresh; sort.onchange = watched.onchange = refresh; refresh();
}

function renderSources() {
  main.append(element('h1', 'Sources', 'page-title'));
  const direct = element('section', '', 'panel');
  direct.append(element('h2', 'Direct playback'),
    element('p', 'Add an HTTPS video or HLS URL, or choose a file from the device.', 'muted'),
    button('Add media', () => openEditor()));
  const panel = element('section', '', 'panel');
  panel.append(element('h2', 'Network libraries'),
    element('p', 'Connect an HTTPS JSON catalogue. The media plays directly from your server.', 'muted'));
  const sourceForm = element('form');
  const input = element('input');
  input.type = 'url';
  input.required = true;
  input.placeholder = 'https://media.example/library.json';
  const label = element('label', 'Catalogue URL');
  label.append(input);
  const submit = element('button', 'Connect source', 'accent');
  submit.disabled = sourceBusy;
  sourceForm.append(label, submit);
  sourceForm.onsubmit = event => {
    event.preventDefault();
    syncSource(input.value);
  };
  panel.append(sourceForm);
  const message = element('p', sourceMessage, 'muted');
  message.setAttribute('role', 'status');
  panel.append(message);
  if (sources.length) {
    const list = element('ul', '', 'source-list');
    for (const source of sources) {
      const row = element('li', source.name + ' · ' + source.items.length + ' titles');
      const refresh = button('Refresh', () => syncSource(source.url), 'quiet');
      const remove = button('Remove', () => {
        sources = sources.filter(entry => entry.url !== source.url);
        put('sources', sources);
        sourceMessage = 'Source removed.';
        render();
      }, 'quiet danger');
      refresh.disabled = remove.disabled = sourceBusy;
      row.append(refresh, remove);
      list.append(row);
    }
    panel.append(list);
  }
  const connections = element('div', '', 'connections');
  connections.append(direct, panel);
  main.append(connections);
}

async function syncSource(value) {
  if (sourceBusy) return;
  sourceBusy = true;
  sourceMessage = 'Connecting…';
  render();
  try {
    const url = httpsUrl(value.trim());
    const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error('The server returned HTTP ' + response.status + '.');
    const data = await response.json();
    if (!Array.isArray(data.items) || data.items.length > 10000) {
      throw new Error('The catalogue needs an items array with up to 10,000 entries.');
    }
    const seen = new Set();
    const items = data.items.map((input, index) => {
      try {
        const item = mediaItem(input, response.url || url);
        item.id = url + '|' + (String(input.id ?? '').trim() || item.url);
        if (seen.has(item.id)) throw new Error('Duplicate ID or video URL.');
        seen.add(item.id);
        return { ...item, source: url };
      } catch (error) {
        throw new Error('Catalogue item ' + (index + 1) + '. ' + error.message);
      }
    });
    const updated = { url, items, name: String(data.name || new URL(url).hostname).slice(0, 120) };
    const next = [...sources.filter(source => source.url !== url), updated];
    put('sources', next);
    sources = next;
    sourceMessage = items.length + ' titles synced.';
  } catch (error) {
    sourceMessage = error instanceof TypeError
      ? 'Could not reach the catalogue. Check HTTPS access and the server’s CORS configuration.'
      : error.message;
  } finally {
    sourceBusy = false;
    if (location.hash === '#sources') render();
  }
}

function openEditor(item) {
  editing = item;
  form.reset();
  $('#editor-title').textContent = item ? 'Edit media' : 'Add media';
  $('#remove').hidden = !item;
  $('#editor-error').hidden = true;
  for (const field of ['title', 'kind', 'year', 'url', 'poster', 'backdrop', 'subtitle', 'description', 'series', 'season', 'episode']) {
    if (item?.[field] != null) form.elements[field].value = item[field];
  }
  updateEpisodeFields();
  editor.showModal();
}

function updateEpisodeFields() {
  const episode = form.elements.kind.value === 'episode';
  $('#episode-fields').hidden = !episode;
  for (const key of ['series', 'season', 'episode']) form.elements[key].required = episode;
}

form.elements.kind.onchange = updateEpisodeFields;
form.elements.file.onchange = () => {
  const file = form.elements.file.files[0];
  if (file && !form.elements.title.value.trim()) form.elements.title.value = file.name.replace(/\.[^.]+$/, '');
};
form.onsubmit = event => {
  event.preventDefault();
  try {
    const input = Object.fromEntries(new FormData(form));
    if (editing?.url === input.url) input.sources = editing.sources;
    const id = editing?.id || crypto.randomUUID();
    const file = input.file?.size ? input.file : null;
    const existingFile = files.get(id)?.blob;
    input.local = Boolean(file || (!input.url.trim() && existingFile));
    const item = { ...mediaItem(input), id };
    const oldFile = files.get(id)?.blob;
    if (input.local) item.blob = file ? URL.createObjectURL(file) : oldFile;
    const next = saved.filter(entry => entry.id !== id);
    if (!input.local) next.push(item);
    try { put('library', next); }
    catch (error) {
      if (item.blob && item.blob !== oldFile) URL.revokeObjectURL(item.blob);
      throw error;
    }
    saved = next;
    if (oldFile && oldFile !== item.blob) URL.revokeObjectURL(oldFile);
    if (item.blob) files.set(id, item);
    else files.delete(id);
    editor.close();
    render();
  } catch (error) {
    const message = $('#editor-error');
    message.textContent = error.message;
    message.hidden = false;
  }
};
$('#remove').onclick = () => {
  if (!editing) return;
  const next = saved.filter(item => item.id !== editing.id);
  put('library', next);
  saved = next;
  const file = files.get(editing.id);
  if (file) URL.revokeObjectURL(file.blob);
  files.delete(editing.id);
  editor.close();
  render();
};

function nextEpisode(item) {
  if (item.kind !== 'episode') return null;
  return allMedia().filter(candidate => candidate.kind === 'episode' && candidate.series === item.series &&
    (candidate.season > item.season || candidate.season === item.season && candidate.episode > item.episode))
    .sort((a, b) => a.season - b.season || a.episode - b.episode)[0];
}

function cleanupSubtitle() {
  subtitleRequest?.abort();
  subtitleRequest = null;
  for (const track of video.querySelectorAll('track')) track.remove();
  if (subtitleBlob) URL.revokeObjectURL(subtitleBlob);
  subtitleBlob = null;
  $('#subtitle-file').value = '';
}

function installSubtitle(text, name) {
  const content = subtitleVtt(text);
  if (hlsEngine) hlsEngine.subtitleTrack = -1;
  for (const track of video.querySelectorAll('track')) track.remove();
  if (subtitleBlob) URL.revokeObjectURL(subtitleBlob);
  subtitleBlob = URL.createObjectURL(new Blob([content], { type: 'text/vtt' }));
  for (const track of Array.from(video.textTracks)) {
    if (track.kind === 'subtitles' || track.kind === 'captions') track.mode = 'disabled';
  }
  const track = document.createElement('track');
  track.kind = 'subtitles';
  track.label = name;
  track.src = subtitleBlob;
  track.default = true;
  track.addEventListener('load', renderTracks);
  track.addEventListener('error', () => { status.textContent = 'The subtitle track could not be loaded.'; });
  video.append(track);
  track.track.mode = 'showing';
  renderTracks();
}

async function loadRemoteSubtitle(url) {
  const request = new AbortController();
  subtitleRequest = request;
  try {
    const response = await fetch(url, { credentials: 'omit', signal: request.signal });
    if (!response.ok) throw new Error('Subtitle request failed.');
    const text = await response.text();
    if (!request.signal.aborted) installSubtitle(text, 'External subtitles');
  } catch {
    if (!request.signal.aborted) status.textContent = 'Could not load the subtitle URL. Check HTTPS and CORS, or choose a subtitle file.';
  }
}

function remember(force = false) {
  if (!playbackSession?.started || !active || active.blob || !Number.isFinite(video.duration) || !video.duration) return;
  if (!force && Math.abs(video.currentTime - lastSaved) < 5) return;
  if (!video.currentTime && lastSaved < 0) return;
  const time = video.ended ? 0 : video.currentTime;
  progress[active.id] = { time, duration: video.duration, updated: Date.now() };
  lastSaved = time;
  try { put('progress', progress); } catch { /* Keep progress available for this session. */ }
}

function tryPlay() {
  const session = playbackSession;
  video.play().catch(error => {
    if (error.name === 'NotAllowedError' && player.open && playbackSession === session) {
      clearAutoTimer(session);
      status.textContent = 'Tap Play to start.';
    }
  });
}

function play(item) {
  if (active) remember(true);
  resetRepeat();
  playbackSession?.manifestAbort?.abort();
  clearAutoTimer(playbackSession);
  closeInfo();
  $('#playback-options').hidden = true;
  destroyHls();
  active = item;
  lastSaved = -1;
  status.textContent = 'Loading video…';
  cleanupSubtitle();
  hidePreview();
  $('#tracks').hidden = true;
  $('#player-title').textContent = item.title;
  const next = nextEpisode(item);
  $('#next-episode').hidden = !next;
  $('#next-episode').onclick = () => { if (next) play(next); };
  if (!player.open) player.showModal();
  document.body.classList.add('playing');
  revealControls();
  seek.disabled = true;
  seek.value = '0';
  updateTimeline(0);
  video.playbackRate = Number($('#speed').value);
  preparePlayback(item);
  if (item.subtitle) loadRemoteSubtitle(item.subtitle);
}

function updateTimeline(time = video.currentTime) {
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
  seek.max = String(duration || 1);
  seek.value = String(time);
  seek.style.setProperty('--played', (duration ? time / duration * 100 : 0) + '%');
  $('#clock').textContent = elapsed(time);
  $('#duration').textContent = elapsed(duration);
  seek.setAttribute('aria-valuetext', elapsed(time) + ' of ' + elapsed(duration));
}

function updatePlayback() {
  const paused = video.paused || video.ended;
  $('#toggle').replaceChildren(icon(paused ? 'play' : 'pause'));
  $('#toggle').setAttribute('aria-label', paused ? 'Play' : 'Pause');
  $('#small-toggle').replaceChildren(icon(paused ? 'play' : 'pause'));
  $('#small-toggle').setAttribute('aria-label', paused ? 'Play playback' : 'Pause playback');
  revealControls();
}

function currentSource(session) {
  return session.override?.source || session.autoStart?.source || session.sources[session.index];
}

function qualityChoices(session) {
  const choices = [{ id: 'auto', label: 'Auto (recommended)' }];
  const file = session.item.id === 'dolby-atmos-30s' ? 'dolby-demo-fixed-' :
    ['dolby-2160', 'dolby-auto'].includes(session.item.id) ? 'apple-dolby-' : null;
  if (file) {
    for (const height of [2160, 1080]) choices.push({
      id: 'fixed:' + height,
      label: (height === 2160 ? '4K UHD' : '1080p') + ' · Dolby Vision / Atmos',
      source: { url: new URL(file + height + '.m3u8', location.href).href }
    });
    return choices;
  }
  if (session.sources.length > 1) {
    session.sources.forEach((source, index) => {
      const height = source.video?.height;
      choices.push({ id: 'source:' + index, label: height ? resolutionLabel(height, source.video?.width) + ' · Source ' + (index + 1) : 'Source ' + (index + 1), source });
    });
  }
  if (hlsEngine?.levels?.length > 1) {
    hlsEngine.levels.forEach((level, index) => {
      const v = levelVariant(level);
      choices.push({ id: 'level:' + index, label: resolutionLabel(v.height, v.width) +
        (v.peak ? ' · ' + (v.peak / 1e6).toFixed(1) + ' Mb/s' : '') + (v.hdr ? ' · ' + v.hdr : '') });
    });
  }
  return choices;
}

function clearAutoTimer(session) {
  if (!session) return;
  clearTimeout(session.autoTimer);
  session.autoTimer = null;
}

function chooseNativeStart(session) {
  // Safari does not expose a setter for the preferred initial HLS rendition.
  // For the built-in clips, the verified fixed master lets it start at 4K.
  // If that stalls or cannot decode, switch once to the original adaptive master.
  session.autoStart = null;
  if (session.selected !== 'auto' || session.adaptiveFallback ||
      !video.canPlayType('application/vnd.apple.mpegurl') ||
      !preferHighest(navigator.connection)) return;
  session.autoStart = qualityChoices(session).find(choice => choice.id === 'fixed:2160') || null;
}

function autoFallbackPossible(session) {
  return session?.selected === 'auto' && session.started && !session.failed &&
    (session.autoStart || (!hlsEngine && session.index + 1 < session.sources.length));
}

function armAutoTimer(session, delay) {
  if (!autoFallbackPossible(session) || session.autoTimer || video.paused || document.hidden) return;
  const startTime = video.currentTime;
  session.autoTimer = setTimeout(() => {
    session.autoTimer = null;
    if (playbackSession !== session || !player.open || !autoFallbackPossible(session) || video.paused || video.ended || document.hidden) return;
    // Seeking and transient stalls should not cause a quality switch.
    if (video.currentTime > startTime + 0.3 && video.readyState >= 3) return;
    if (video.readyState >= 3 && !video.seeking) return;
    nextSource(session, 'Playback could not keep up with the available quality.', 'Buffering persisted');
  }, delay);
}

function restartAutoSource(session, message) {
  if (Number.isFinite(video.currentTime) && (video.readyState >= 1 || video.currentTime > 0)) {
    session.resumeTime = video.currentTime;
    remember(true);
  }
  session.started = false;
  video.pause();
  destroyHls();
  video.removeAttribute('src');
  video.load();
  status.textContent = message;
  startPlayback(session);
}

function currentVariants(session) {
  const level = hlsEngine?.levels?.[hlsEngine.currentLevel];
  const width = !session.failed && video.readyState >= 1 ? video.videoWidth : 0;
  const height = !session.failed && video.readyState >= 1 ? video.videoHeight : 0;
  const matches = width && height ? matchVariants(session.variants || [], width, height) : (session.variants || []);
  if (level && width && width === level.width && height === level.height) {
    const v = levelVariant(level);
    const exact = matches.filter(x => x.peak === v.peak && (!v.codecs || x.codecs === v.codecs));
    return exact.length ? exact : matches.length ? matches : [v];
  }
  if (matches.length) return matches;
  const supplied = suppliedVariant(currentSource(session));
  return supplied ? [supplied] : [];
}

function renderPlaybackInfo() {
  const session = playbackSession;
  if (!session || !active) return;
  const choices = qualityChoices(session);
  if (!choices.some(c => c.id === session.selected)) choices.push({ id: session.selected, label: session.selectedLabel || 'Previously selected quality' });
  const select = $('#quality-select');
  const signature = JSON.stringify(choices.map(c => [c.id, c.label]));
  if (select.dataset.signature !== signature) {
    select.replaceChildren(...choices.map(c => new Option(c.label, c.id)));
    select.dataset.signature = signature;
  }
  select.value = session.selected;
  select.disabled = !session.sources.length || choices.length === 1;
  $('#quality-note').textContent = session.failed ? (session.selected === 'auto' ? 'Automatic playback could not start. Try another available quality or video.' : 'This quality could not play. Choose Auto or another quality.') :
    session.selected === 'auto' && session.autoStart ? 'Auto prioritises 4K first. If playback fails or keeps buffering, FramePlay will switch to adaptive quality.' :
    session.selected === 'auto' && session.adaptiveFallback ? 'Auto switched to a fallback source or adaptive startup. Adaptive streams can continue adjusting quality.' :
    choices.length > 1 ? 'Auto prefers the best available quality and adapts where supported. Manual quality remains locked.' :
    'Only automatic quality or a single source is available for this video.';
  const width = video.readyState >= 1 && !session.failed ? video.videoWidth : 0;
  const height = video.readyState >= 1 && !session.failed ? video.videoHeight : 0;
  $('#stat-resolution').textContent = width && height ? resolutionLabel(height, width) + ' · ' + width + ' × ' + height : 'Not reported yet';
  $('#stat-mode').textContent = session.selected === 'auto' ? (session.adaptiveFallback ? 'Auto (fallback)' : session.autoStart ? 'Auto (highest first)' : 'Auto') : (session.selectedLabel || 'Manual');
  const variants = currentVariants(session);
  const facts = describeVariants(variants);
  for (const key of ['codec', 'hdr', 'audio', 'fps', 'bitrate']) $('#stat-' + key).textContent = facts[key];
  $('#stat-evidence').textContent = variants.length > 1 ? (width && height ? 'Multiple advertised variants match this size. The exact rendition is not exposed by the browser.' : 'Available source variants. No playing rendition has been confirmed.') :
    variants.length ? 'Formats from the stream or supplied source metadata. Resolution reported by the video element.' :
    session.inspecting ? 'Reading stream information…' : 'Format information is unavailable for this source or browser.';
}

function playbackStatus() {
  if (!active || !playbackSession) return;
  renderPlaybackInfo();
  if (playbackSession.failed || !playbackSession.started || video.error || video.readyState < 1 || !video.videoWidth) return;
  const facts = describeVariants(currentVariants(playbackSession));
  const hdr = facts.hdr.startsWith('Dolby Vision') ? ' · DV (source)' :
    facts.hdr === 'PQ HDR' || facts.hdr === 'HLG HDR' ? ' · ' + facts.hdr + ' (source)' : '';
  status.textContent = (playbackSession.selected === 'auto' ? 'Auto' : 'Manual') + ' · ' +
    resolutionLabel(video.videoHeight, video.videoWidth) + hdr;
}

async function inspectManifest(session, url) {
  session.manifestAbort?.abort();
  session.variants = [];
  session.inspecting = true;
  const controller = new AbortController();
  session.manifestAbort = controller;
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(url, { signal: controller.signal, credentials: 'same-origin' });
    if (!response.ok) throw new Error('Manifest unavailable');
    const variants = parseHlsMaster(await response.text());
    if (playbackSession === session && session.manifestAbort === controller) session.variants = variants;
  } catch { /* A browser can play a manifest it cannot inspect. */ }
  finally {
    clearTimeout(timer);
    if (playbackSession === session && session.manifestAbort === controller) {
      session.inspecting = false;
      playbackStatus();
    }
  }
}

function closeInfo() {
  $('#playback-info').hidden = true;
  $('#info-toggle').setAttribute('aria-expanded', 'false');
}

function openInfo() {
  $('#tracks').hidden = true;
  $('#playback-options').hidden = true;
  $('#playback-info').hidden = false;
  $('#info-toggle').setAttribute('aria-expanded', 'true');
  renderPlaybackInfo();
  revealControls();
}

$('#quality-select').onchange = event => {
  const session = playbackSession;
  if (!session || !session.sources.length) return;
  const choice = qualityChoices(session).find(c => c.id === event.target.value);
  if (!choice || choice.id === session.selected) return;
  const previousSelection = session.selected;
  clearAutoTimer(session);
  session.selected = choice.id;
  session.selectedLabel = choice.label;
  if (choice.id.startsWith('level:') && hlsEngine && !session.failed) {
    session.autoStart = null;
    hlsEngine.currentLevel = Number(choice.id.slice(6));
    playbackStatus();
    return;
  }
  if (choice.id === 'auto' && previousSelection.startsWith('level:') && hlsEngine && !session.failed && !session.override) {
    session.adaptiveFallback = false;
    hlsEngine.currentLevel = -1;
    playbackStatus();
    return;
  }
  if (video.readyState >= 1 && !session.failed) {
    session.resumeTime = video.currentTime;
    session.keepPaused = video.paused;
    remember(true);
  }
  session.failed = false;
  session.started = false;
  session.override = choice.source ? choice : null;
  session.index = 0;
  session.autoStart = null;
  session.adaptiveFallback = false;
  session.hlsHighStart = false;
  chooseNativeStart(session);
  video.pause();
  destroyHls();
  video.removeAttribute('src');
  video.load();
  status.textContent = 'Switching quality…';
  startPlayback(session);
};

video.onresize = playbackStatus;
video.onloadedmetadata = () => {
  if (!active) return;
  seek.disabled = !Number.isFinite(video.duration) || video.duration <= 0;
  const previous = playbackSession?.resumeTime ?? (settings.resume ? progress[active.id]?.time : 0);
  if (previous > 0 && Number.isFinite(video.duration)) {
    if (playbackSession?.resumeTime !== null && playbackSession?.resumeTime !== undefined) video.currentTime = Math.min(previous, Math.max(0, video.duration - 0.1));
    else if (previous < video.duration - 2) video.currentTime = previous;
  }
  video.playbackRate = Number($('#speed').value);
  if (playbackSession) playbackSession.resumeTime = null;
  updateTimeline();
  playbackStatus();
  renderTracks();
};
video.ondurationchange = () => {
  seek.disabled = !Number.isFinite(video.duration) || video.duration <= 0;
  updateTimeline();
};
video.ontimeupdate = () => {
  if (repeatEnd !== null && video.currentTime >= repeatEnd && !scrubbing) video.currentTime = repeatStart;
  checkSleepTimer();
  if (!scrubbing) updateTimeline();
  remember();
};
video.onpause = () => { clearAutoTimer(playbackSession); updatePlayback(); remember(true); };
video.onplay = () => {
  updatePlayback();
  armAutoTimer(playbackSession, 8000);
};
video.onplaying = () => {
  clearAutoTimer(playbackSession);
  playbackStatus();
};
video.onwaiting = () => armAutoTimer(playbackSession, video.readyState === 0 ? 8000 : 4500);
video.onstalled = () => { if (video.readyState < 3) armAutoTimer(playbackSession, 4500); };
video.onended = () => { clearAutoTimer(playbackSession); updatePlayback(); remember(true); if (playQueue.length) playNextQueued(); };
video.onerror = () => {
  if (!active || hlsEngine || !playbackSession?.started) return;
  nextSource(playbackSession, 'This device could not play the available versions. A compatible version is needed from your media server.');
};
player.onclose = () => {
  clearTimeout(chromeTimer);
  stopSleepTimer();
  resetRepeat();
  document.body.classList.remove('playing');
  if (document.pictureInPictureElement === video) document.exitPictureInPicture().catch(() => {});
  if (video.webkitPresentationMode === 'picture-in-picture') video.webkitSetPresentationMode('inline');
  remember(true);
  active = null;
  playbackSession?.manifestAbort?.abort();
  clearAutoTimer(playbackSession);
  playbackSession = null;
  closeInfo();
  destroyHls();
  playerContent.classList.remove('expanded');
  updateFullscreenButton();
  if (document.fullscreenElement === playerContent) document.exitFullscreen().catch(() => {});
  scrubbing = false;
  hidePreview();
  video.pause();
  video.removeAttribute('src');
  video.load();
  cleanupSubtitle();
  render();
};
addEventListener('pagehide', () => remember(true));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { clearAutoTimer(playbackSession); remember(true); }
  else if (video.readyState < 3) armAutoTimer(playbackSession, 4500);
});

function moveBy(seconds) {
  if (!seek.disabled) video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + seconds));
}
function showGesture(message) {
  const hint = $('#gesture-note');
  hint.textContent = message;
  clearTimeout(gestureTimer);
  gestureTimer = setTimeout(() => { hint.textContent = ''; }, 650);
}
function togglePlay() {
  if (video.paused) tryPlay();
  else video.pause();
}

$('#toggle').onclick = togglePlay;
$('#small-toggle').onclick = togglePlay;
$('#back').onclick = () => moveBy(-settings.rewind);
$('#forward').onclick = () => moveBy(settings.forward);
$('#speed').onchange = event => { video.playbackRate = Number(event.target.value); };
async function toggleFullscreen() {
  try {
    if (playerContent.classList.contains('expanded')) {
      playerContent.classList.remove('expanded');
      updateFullscreenButton();
    } else if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.fullscreenEnabled && playerContent.requestFullscreen) {
      await playerContent.requestFullscreen();
    } else if (video.webkitSupportsFullscreen && video.webkitEnterFullscreen) {
      video.controls = true;
      video.webkitEnterFullscreen();
    } else status.textContent = 'This browser does not allow fullscreen. Open FramePlay directly in a browser tab.';
  } catch (error) {
    playerContent.classList.add('expanded');
    updateFullscreenButton();
    status.textContent = 'Your browser denied fullscreen. The player has expanded to fill the browser window.';
  }
}
$('#fullscreen').onclick = toggleFullscreen;
function updateFullscreenButton() {
  const full = document.fullscreenElement === playerContent || playerContent.classList.contains('expanded');
  $('#fullscreen').setAttribute('aria-label', full ? 'Exit full screen' : 'Full screen');
  $('#fullscreen').title = full ? 'Exit full screen' : 'Full screen';
}
document.addEventListener('fullscreenchange', updateFullscreenButton);
player.addEventListener('cancel', event => {
  if (playerContent.classList.contains('expanded')) {
    event.preventDefault();
    playerContent.classList.remove('expanded');
    updateFullscreenButton();
  }
});
player.addEventListener('keydown', event => {
  if (event.target.closest('input, textarea, select, button') || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key.toLowerCase() === 'f') {
    event.preventDefault();
    toggleFullscreen();
  } else if (event.code === 'Space') {
    event.preventDefault();
    togglePlay();
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    moveBy(event.key === 'ArrowLeft' ? -settings.rewind : settings.forward);
  }
});
video.addEventListener('webkitendfullscreen', () => { video.controls = false; });

function captionTracks() {
  return Array.from(video.textTracks).filter(track => ['subtitles', 'captions'].includes(track.kind));
}
function renderTracks() {
  const captions = captionTracks();
  if (hlsEngine) {
    $('#captions').replaceChildren(new Option('Off', '-1'),
      ...hlsEngine.subtitleTracks.map((track, index) => new Option(
        track.name || track.lang || 'Track ' + (index + 1), String(index), false,
        hlsEngine.subtitleTrack === index && !subtitleBlob)));
    if (subtitleBlob) {
      $('#captions').append(new Option('External subtitles', 'external', false, captions.some(track => track.mode === 'showing')));
    }
    const audio = hlsEngine.audioTracks;
    $('#audio-wrap').hidden = audio.length < 2;
    $('#audio').replaceChildren(...audio.map((track, index) => new Option(
      track.name || track.lang || 'Track ' + (index + 1), String(index), false, hlsEngine.audioTrack === index)));
    return;
  }
  $('#captions').replaceChildren(new Option('Off', '-1'), ...captions.map((track, index) =>
    new Option(track.label || track.language || 'Track ' + (index + 1), String(index), false, track.mode === 'showing')));
  const audio = Array.from(video.audioTracks || []);
  $('#audio-wrap').hidden = audio.length < 2;
  $('#audio').replaceChildren(...audio.map((track, index) =>
    new Option(track.label || track.language || 'Track ' + (index + 1), String(index), false, track.enabled)));
}
for (const list of [video.textTracks, video.audioTracks]) {
  for (const name of ['addtrack', 'removetrack', 'change']) list?.addEventListener(name, renderTracks);
}
$('#track-toggle').onclick = () => {
  const panel = $('#tracks');
  panel.hidden = !panel.hidden;
  if (!panel.hidden) renderTracks();
};
$('#captions').onchange = event => {
  const value = event.target.value;
  if (hlsEngine) {
    hlsEngine.subtitleTrack = value === 'external' ? -1 : Number(value);
    captionTracks().forEach(track => { track.mode = value === 'external' ? 'showing' : 'disabled'; });
    return;
  }
  const choice = Number(value);
  captionTracks().forEach((track, index) => { track.mode = index === choice ? 'showing' : 'disabled'; });
};
$('#audio').onchange = event => {
  const choice = Number(event.target.value);
  if (hlsEngine) {
    hlsEngine.audioTrack = choice;
    return;
  }
  Array.from(video.audioTracks || []).forEach((track, index) => { track.enabled = index === choice; });
};
$('#subtitle-file').onchange = async event => {
  const file = event.target.files[0];
  const item = active;
  if (!file) return;
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error('Choose a subtitle file smaller than 5 MB.');
    subtitleRequest?.abort();
    const text = await file.text();
    if (player.open && active === item) {
      installSubtitle(text, file.name);
      $('#tracks').hidden = false;
    }
  } catch (error) { status.textContent = error.message; }
};

let scrubbing = false;
function hidePreview() { $('#preview').hidden = true; }
function showPreview(time) {
  if (!active || !settings.thumb || seek.disabled) return;
  const preview = $('#preview');
  const frame = $('#preview-image');
  const isSample = active.id === 'dolby-2160' || active.id === 'dolby-auto';
  const artwork = active.backdrop || active.poster;
  frame.hidden = !isSample && !artwork;
  if (isSample) {
    const index = Math.min(35, Math.floor(time / 4));
    frame.style.backgroundImage = 'url("seek.jpg")';
    frame.style.backgroundSize = '960px 540px';
    frame.style.backgroundPosition = -(index % 6 * 160) + 'px ' + -(Math.floor(index / 6) * 90) + 'px';
  } else if (artwork) {
    frame.style.backgroundImage = 'url(' + JSON.stringify(artwork) + ')';
    frame.style.backgroundSize = 'cover';
    frame.style.backgroundPosition = 'center';
  }
  $('#preview-time').textContent = elapsed(time);
  preview.hidden = false;
  const width = seek.clientWidth;
  const centered = time / video.duration * width - preview.offsetWidth / 2;
  preview.style.left = Math.max(0, Math.min(width - preview.offsetWidth, centered)) + 'px';
}
seek.onpointerdown = event => {
  if (seek.disabled) return;
  scrubbing = true;
  seek.setPointerCapture(event.pointerId);
};
seek.onpointermove = event => {
  const bounds = seek.getBoundingClientRect();
  if (scrubbing || event.pointerType === 'mouse') {
    showPreview(Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)) * video.duration);
  }
};
seek.onpointerleave = () => { if (!scrubbing) hidePreview(); };
seek.onpointerup = () => {
  scrubbing = false;
  hidePreview();
};
seek.onpointercancel = () => {
  scrubbing = false;
  hidePreview();
  updateTimeline();
};
seek.oninput = () => {
  const time = Number(seek.value);
  updateTimeline(time);
  showPreview(time);
  if (!scrubbing) video.currentTime = time;
};
seek.onchange = () => {
  video.currentTime = Number(seek.value);
  hidePreview();
};

const screen = $('.screen');
let start;
let previousTap;
screen.onpointerdown = event => {
  if (event.pointerType !== 'touch' || !settings.gestures || seek.disabled) return;
  start = { x: event.clientX, y: event.clientY };
  screen.setPointerCapture(event.pointerId);
};
screen.onpointercancel = () => { start = null; };
screen.onpointerup = event => {
  if (!start) return;
  const dx = event.clientX - start.x;
  const dy = event.clientY - start.y;
  start = null;
  if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) {
    const change = Math.round(dx / screen.clientWidth * 100);
    moveBy(change);
    showGesture((change > 0 ? '+' : '−') + Math.abs(change) + 's');
    previousTap = null;
    return;
  }
  if (Math.abs(dx) > 20 || Math.abs(dy) > 20) return;
  const now = performance.now();
  const side = event.clientX < screen.getBoundingClientRect().left + screen.clientWidth / 2 ? 'left' : 'right';
  if (previousTap?.side === side && now - previousTap.time < 320) {
    const change = side === 'left' ? -settings.rewind : settings.forward;
    moveBy(change);
    showGesture((change > 0 ? '+' : '−') + Math.abs(change) + 's');
    previousTap = null;
  } else previousTap = { time: now, side };
};
screen.ondblclick = event => {
  if (settings.gestures && !seek.disabled && event.sourceCapabilities?.firesTouchEvents !== true) {
    const left = event.clientX < screen.getBoundingClientRect().left + screen.clientWidth / 2;
    moveBy(left ? -settings.rewind : settings.forward);
  }
};

function updateSettings() {
  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.style.setProperty('--poster-columns', settings.columns);
  document.body.classList.toggle('hide-metadata', !settings.metadata);
  document.documentElement.style.setProperty('--subtitle-size', settings.subtitleSize + 'px');
  document.documentElement.style.setProperty('--subtitle-color', settings.subtitleColor);
  document.documentElement.style.setProperty('--subtitle-background', settings.subtitleBackground ? '#000b' : 'transparent');
  $('#back').replaceChildren(icon('rewind'), element('span', settings.rewind + 's'));
  $('#forward').replaceChildren(icon('forward'), element('span', settings.forward + 's'));
}
for (const key of Object.keys(defaults)) {
  const input = $('#' + key + '-setting');
  if (typeof defaults[key] === 'boolean') input.checked = settings[key];
  else input.value = String(settings[key]);
  input.onchange = () => {
    settings[key] = input.type === 'checkbox' ? input.checked : typeof defaults[key] === 'number' ? Number(input.value) : input.value;
    put('settings', settings);
    updateSettings();
    render();
  };
}
decorateChrome();
updateSettings();
$('#settings-open').onclick = () => $('#settings').showModal();
$('#add').onclick = () => openEditor();
for (const control of document.querySelectorAll('[data-close]')) {
  control.onclick = () => document.getElementById(control.dataset.close).close();
}
$('#search-open').onclick = () => {
  location.hash = 'search';
  render();
  main.querySelector('input[type="search"]')?.focus();
};
$('#global-search').oninput = event => {
  globalQuery = event.target.value;
  if (location.hash !== '#search') location.hash = 'search';
  renderSearchResults();
};
addEventListener('hashchange', render);
render();
if ('serviceWorker' in navigator) {
  let refreshing = false;
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !refreshing && !player.open && !editor.open) { refreshing = true; location.reload(); }
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(registration => registration.update()).catch(() => {});
}

function icon(name) {
  const paths = {
    play: 'M8 5v14l11-7z',
    pause: 'M8 5v14M16 5v14',
    home: 'm3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
    movies: 'M4 3h16v18H4zM8 3v18M16 3v18M4 8h4M4 16h4M16 8h4M16 16h4',
    shows: 'M3 5h18v14H3zM8 22h8',
    bookmark: 'M6 3h12v18l-6-4-6 4z',
    info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 11v6M12 7v.1',
    sources: 'M3 4h7l2 3h9v13H3z',
    settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1z',
    search: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14m5 12 6 6',
    plus: 'M12 5v14M5 12h14',
    close: 'm6 6 12 12M6 18 18 6',
    rewind: 'M3 9V3m0 6h6M3 9a9 9 0 1 1 0 6',
    forward: 'M21 9V3m0 6h-6m6 0a9 9 0 1 0 0 6',
    fullscreen: 'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5',
    captions: 'M3 5h18v14H3zM10 9H7v6h3m7-6h-3v6h3',
    left: 'm15 5-7 7 7 7',
    right: 'm9 5 7 7-7 7',
    more: 'M5 12h.01M12 12h.01M19 12h.01',
    info: 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20M12 11v6M12 7h.01',
    pip: 'M3 4h18v16H3zM12 11h7v7h-7z',
    volume: 'M11 4 6 8H3v8h3l5 4zM15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
    muted: 'M11 4 6 8H3v8h3l5 4zM16 9l6 6m0-6-6 6'
  };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', name === 'play' ? 'currentColor' : 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', paths[name] || paths.play);
  svg.append(path);
  return svg;
}

function decorateChrome() {
  $('.mark').replaceChildren(icon('play'));
  document.querySelectorAll('.navigation a').forEach(link => {
    link.setAttribute('aria-label', link.textContent);
    link.title = link.textContent;
    const label = element('span', link.textContent);
    link.replaceChildren(icon(link.dataset.icon), label);
  });
  for (const [selector, name] of [
    ['#settings-open', 'settings'], ['#search-open', 'search'],
    ['#info-toggle', 'info'], ['#info-close', 'close'], ['#pip', 'pip'], ['#mute', 'volume'], ['#small-toggle', 'play'], ['#tracks-close', 'close'],
    ['#toggle', 'play'], ['#track-toggle', 'captions'], ['#fullscreen', 'fullscreen']
  ]) $(selector).replaceChildren(icon(name));
  $('#add').replaceChildren(icon('plus'));
  document.querySelectorAll('[data-close]').forEach(control => control.replaceChildren(icon('close')));
}

function showDetails(item) {
  $('#details-title').textContent = item.title;
  $('#details-facts').textContent = metadata(item);
  $('#details-kind').textContent = item.kind === 'episode' ? 'TV episode' : item.kind === 'sample' ? 'Playback sample' : 'Movie';
  const poster = $('#details-poster');
  poster.hidden = !(item.poster || item.backdrop);
  poster.src = item.poster || item.backdrop || '';
  poster.onerror = () => { poster.hidden = true; };
  $('#details-description').textContent = item.description || 'No description available.';
  const image = $('#details-art');
  image.hidden = !(item.backdrop || item.poster);
  image.src = item.backdrop || item.poster || '';
  image.onerror = () => { image.hidden = true; };
  const control = $('#details-play');
  control.replaceChildren(icon('play'), element('span', 'Play'));
  control.onclick = () => { $('#details').close(); play(item); };
  const bookmark = bookmarkButton(item);
  bookmark.id = 'details-bookmark';
  $('#details-bookmark').replaceWith(bookmark);
  $('#details-queue').onclick = () => enqueue(item);
  $('#details-queue').textContent = playQueue.some(entry => entry.id === item.id) ? 'Queued' : 'Add to queue';
  $('#details').showModal();
}

function destroyHls() {
  const previous = hlsEngine;
  hlsEngine = null;
  previous?.destroy();
}

function startPlayback(session) {
  if (playbackSession !== session || !player.open) return;
  clearAutoTimer(session);
  session.started = false;
  destroyHls();
  const item = session.item;
  const url = currentSource(session).url;
  const isHls = !item.blob && new URL(url).pathname.toLowerCase().endsWith('.m3u8');
  session.manifestAbort?.abort();
  session.manifestAbort = null;
  session.variants = [];
  session.inspecting = false;
  if (isHls) inspectManifest(session, url);
  renderPlaybackInfo();
  const Hls = window.Hls;
  const nativeHls = video.canPlayType('application/vnd.apple.mpegurl');
  const preferNative = Boolean(nativeHls);
  if (!isHls || preferNative) {
    session.started = true;
    video.src = url;
    if (!session.keepPaused) tryPlay();
    return;
  }
  if (!Hls?.isSupported()) {
    nextSource(session, 'This browser cannot play the available streams. Provide a compatible MP4 version.');
    return;
  }
  video.removeAttribute('src');
  video.load();
  const engine = new Hls({ enableWorker: true, useMediaCapabilities: true, capLevelToPlayerSize: false, autoStartLoad: false });
  session.hlsHighStart = false;
  hlsEngine = engine;
  let mediaRecoveryAttempted = false;
  engine.on(Hls.Events.MEDIA_ATTACHED, () => {
    if (hlsEngine === engine) engine.loadSource(url);
  });
  engine.on(Hls.Events.MANIFEST_PARSED, () => {
    if (hlsEngine !== engine) return;
    // One first-fragment preference, not a manual quality lock. ABR remains enabled.
    if (session.selected === 'auto' && !session.adaptiveFallback) {
      const first = highestStartLevel(engine.levels, engine.minAutoLevel, engine.maxAutoLevel, navigator.connection);
      if (first >= 0) {
        engine.startLevel = first;
        session.hlsHighStart = true;
      }
    }
    engine.startLoad(-1);
    renderTracks();
    renderPlaybackInfo();
    if (!session.keepPaused) tryPlay();
  });
  engine.on(Hls.Events.LEVEL_SWITCHED, () => { if (hlsEngine === engine) playbackStatus(); });
  for (const event of [
    Hls.Events.AUDIO_TRACKS_UPDATED, Hls.Events.AUDIO_TRACK_SWITCHED,
    Hls.Events.SUBTITLE_TRACKS_UPDATED, Hls.Events.SUBTITLE_TRACK_SWITCH
  ]) engine.on(event, () => { if (hlsEngine === engine) renderTracks(); });
  engine.on(Hls.Events.ERROR, (_, data) => {
    if (hlsEngine !== engine || !data.fatal) return;
    if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !mediaRecoveryAttempted) {
      mediaRecoveryAttempted = true;
      engine.recoverMediaError();
      return;
    }
    const message = data.type === Hls.ErrorTypes.NETWORK_ERROR
      ? 'The stream could not be loaded (' + data.details + '). Check the connection and cross-origin access to playlists and segments.'
      : 'This device could not decode the available stream. A compatible version is needed from your media server.';
    nextSource(session, message);
  });
  session.started = true;
  engine.attachMedia(video);
}

async function preparePlayback(item) {
  const session = { item, sources: [], index: 0, resumeTime: null, started: false, selected: 'auto', variants: [], override: null, failed: false, keepPaused: false, autoStart: null, adaptiveFallback: false, hlsHighStart: false, autoTimer: null };
  playbackSession = session;
  video.pause();
  video.removeAttribute('src');
  video.load();
  status.textContent = 'Checking playback support…';
  renderPlaybackInfo();
  const candidates = item.blob ? [{ url: item.blob }] : [
    ...(item.sources || []), { url: item.url }
  ];
  // Older saved showcase entries used a fixed rendition. Upgrade them to the master.
  if (item.id === 'dolby-2160') {
    candidates.splice(0, candidates.length, {
      url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/adv_dv_atmos/main.m3u8'
    });
  }
  try {
    session.sources = item.blob ? candidates : await rankSources(candidates, navigator.mediaCapabilities);
    if (playbackSession !== session || !player.open) return;
    if (!session.sources.length) {
      status.textContent = 'This device reports no compatible version. Your media server needs to provide a supported format.';
      return;
    }
    chooseNativeStart(session);
    status.textContent = session.autoStart ? 'Auto quality · trying 4K first…' : 'Auto quality · loading the best available version…';
    startPlayback(session);
  } catch {
    if (playbackSession === session) status.textContent = 'Could not check playback support. Check the media source.';
  }
}

function nextSource(session, message, reason = 'Playback failed') {
  if (playbackSession !== session || !player.open) return;
  clearAutoTimer(session);
  if (session.selected !== 'auto') {
    session.started = false;
    session.failed = true;
    destroyHls();
    video.pause();
    status.textContent = 'Selected quality could not play. Choose Auto or another quality.';
    renderPlaybackInfo();
    return;
  }
  if (session.autoStart || (session.hlsHighStart && !session.adaptiveFallback)) {
    session.autoStart = null;
    session.adaptiveFallback = true;
    session.hlsHighStart = false;
    restartAutoSource(session, reason + ' · switching to adaptive quality…');
    return;
  }
  if (session.index + 1 < session.sources.length) {
    session.index++;
    session.adaptiveFallback = true;
    restartAutoSource(session, reason + ' · switching to a compatible version…');
  } else {
    session.started = false;
    destroyHls();
    video.pause();
    session.failed = true;
    status.textContent = message;
    renderPlaybackInfo();
  }
}

function renderSearch() {
  main.replaceChildren(element('h1', 'Search', 'page-title'));
  const search = element('input');
  search.type = 'search';
  search.value = globalQuery;
  search.placeholder = 'Movies, shows and episodes';
  search.setAttribute('aria-label', 'Search all titles');
  search.className = 'search-field';
  search.oninput = () => {
    globalQuery = search.value;
    $('#global-search').value = globalQuery;
    renderSearchResults();
  };
  main.append(search);
  const results = element('div');
  results.id = 'search-results';
  results.className = 'catalogue-results';
  main.append(results);
  renderSearchResults();
}

function renderSearchResults() {
  const results = $('#search-results');
  if (!results) return;
  const query = globalQuery.trim().toLowerCase();
  const items = [...allMedia(), ...samples].filter(item =>
    [item.title, item.series].some(value => String(value || '').toLowerCase().includes(query)));
  results.replaceChildren(shelf(query ? 'Results' : 'All titles', items, 'No matching titles.'));
}

function revealControls() {
  clearTimeout(chromeTimer);
  playerContent.classList.remove('controls-hidden');
  if (player.open && !video.paused) {
    chromeTimer = setTimeout(() => {
      if (!scrubbing && $('#tracks').hidden && $('#playback-options').hidden && $('#playback-info').hidden && !playerContent.querySelector(':focus-visible')) {
        playerContent.classList.add('controls-hidden');
      }
    }, 3500);
  }
}

playerContent.addEventListener('pointermove', revealControls);
playerContent.addEventListener('pointerdown', revealControls);
playerContent.addEventListener('keydown', revealControls);
video.addEventListener('playing', revealControls);
video.addEventListener('pause', revealControls);
$('#tracks-close').onclick = () => { $('#tracks').hidden = true; revealControls(); };
$('#mute').onclick = () => { video.muted = !video.muted; updateVolume(); };
$('#volume').oninput = event => {
  video.volume = Number(event.target.value);
  video.muted = video.volume === 0;
  updateVolume();
};
function updateVolume() {
  const muted = video.muted || video.volume === 0;
  $('#mute').replaceChildren(icon(muted ? 'muted' : 'volume'));
  $('#mute').setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
  $('#volume').value = video.muted ? '0' : String(video.volume);
}
video.addEventListener('volumechange', updateVolume);
$('#pip').hidden = !document.pictureInPictureEnabled && !video.webkitSetPresentationMode;
$('#pip').onclick = async () => {
  try {
    if (document.pictureInPictureElement) await document.exitPictureInPicture();
    else if (video.requestPictureInPicture) await video.requestPictureInPicture();
    else if (video.webkitSetPresentationMode) {
      video.webkitSetPresentationMode(video.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture');
    }
  } catch { status.textContent = 'Picture in picture is unavailable for this video.'; }
};

// Settings pages retain the existing playback state and saved-library keys.
for (const control of document.querySelectorAll('[data-settings]')) {
  control.onclick = () => {
    document.querySelectorAll('[data-settings]').forEach(tab => {
      if (tab === control) tab.setAttribute('aria-current', 'page'); else tab.removeAttribute('aria-current');
    });
    document.querySelectorAll('[data-setting-page]').forEach(page => { page.hidden = page.dataset.settingPage !== control.dataset.settings; });
  };
}
for (const [id, route] of [['manage-sources', 'sources'], ['manage-watchlist', 'watchlist']]) {
  $('#' + id).onclick = () => { $('#settings').close(); location.hash = route; };
}
$('#export-library').onclick = () => {
  const payload = { format: 'frameplay-library', version: 1, library: saved, sources, progress, settings, watchlist };
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
  const link = element('a'); link.href = url; link.download = 'frameplay-library.json'; document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  $('#library-message').textContent = 'Library export downloaded.';
};
$('#import-library').onchange = async event => {
  const file = event.target.files[0]; if (!file) return;
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error('Choose a library smaller than 5 MB.');
    const data = JSON.parse(await file.text());
    if (data.format !== 'frameplay-library' || data.version !== 1 || !Array.isArray(data.library)) throw new Error('Choose a FramePlay library export.');
    const imported = data.library.map(input => ({ ...mediaItem(input), id: String(input.id || crypto.randomUUID()) }));
    const next = new Map(saved.map(item => [item.id, item])); imported.forEach(item => next.set(item.id, item));
    const merged = [...next.values()]; put('library', merged); saved = merged;
    $('#library-message').textContent = imported.length + ' media links imported. Existing progress and settings kept.'; render();
  } catch (error) { $('#library-message').textContent = error.message; }
  finally { event.target.value = ''; }
};

function resetRepeat() {
  repeatStart = null; repeatEnd = null;
  $('#repeat-status').textContent = 'Choose the start and end of a scene.';
  $('#repeat-a').disabled = seek.disabled;
  $('#repeat-b').disabled = true;
}
function updateRepeatControls() {
  $('#repeat-a').disabled = seek.disabled;
  $('#repeat-b').disabled = seek.disabled || repeatStart === null;
}
video.addEventListener('loadedmetadata', updateRepeatControls);
$('#repeat-a').onclick = () => {
  if (seek.disabled) return;
  repeatStart = video.currentTime; repeatEnd = null;
  $('#repeat-status').textContent = 'A: ' + elapsed(repeatStart) + '. Choose the end of the scene.';
  updateRepeatControls();
};
$('#repeat-b').onclick = () => {
  if (seek.disabled || repeatStart === null) return;
  if (video.currentTime <= repeatStart + 0.25) {
    $('#repeat-status').textContent = 'Choose B after ' + elapsed(repeatStart) + '.'; return;
  }
  repeatEnd = video.currentTime;
  $('#repeat-status').textContent = 'Repeating ' + elapsed(repeatStart) + ' to ' + elapsed(repeatEnd) + '.';
  video.currentTime = repeatStart;
};
$('#repeat-clear').onclick = resetRepeat;
function enqueue(item) {
  if (!playQueue.some(entry => entry.id === item.id)) {
    if (playQueue.length >= 100) { $('#queue-status').textContent = 'The queue is full (100 titles).'; return; }
    playQueue.push(item);
  }
  $('#details-queue').textContent = 'Queued'; renderQueue();
}
function playNextQueued() {
  const item = playQueue.shift(); renderQueue();
  if (item) play(item);
}
function renderQueue() {
  const list = $('#queue-list'); list.replaceChildren();
  $('#queue-status').textContent = playQueue.length ? playQueue.length + ' title' + (playQueue.length === 1 ? '' : 's') + ' queued for this session.' : 'Add titles from their Details screen.';
  $('#queue-next').disabled = !playQueue.length;
  playQueue.forEach((item, index) => {
    const row = element('div', '', 'queue-entry');
    const title = button(item.title, () => { playQueue.splice(index, 1); renderQueue(); play(item); }, 'queue-title');
    title.setAttribute('aria-label', 'Play queued ' + item.title);
    const earlier = button('↑', () => { [playQueue[index - 1], playQueue[index]] = [playQueue[index], playQueue[index - 1]]; renderQueue(); });
    earlier.setAttribute('aria-label', 'Move earlier: ' + item.title); earlier.disabled = index === 0;
    const remove = button('', () => { playQueue.splice(index, 1); renderQueue(); }); remove.append(icon('close'));
    remove.setAttribute('aria-label', 'Remove queued ' + item.title); row.append(title, earlier, remove); list.append(row);
  });
}
$('#queue-next').onclick = playNextQueued;
$('#options-toggle').replaceChildren(icon('more'));
$('#options-toggle').onclick = () => {
  $('#playback-options').hidden = !$('#playback-options').hidden;
  if (!$('#playback-options').hidden) { closeInfo(); $('#tracks').hidden = true; renderQueue(); updateRepeatControls(); }
  revealControls();
};
$('#options-close').replaceChildren(icon('close'));
$('#options-close').onclick = () => { $('#playback-options').hidden = true; revealControls(); };
$('#track-toggle').addEventListener('click', () => { closeInfo(); $('#playback-options').hidden = true; });
$('#info-toggle').onclick = () => { if ($('#playback-info').hidden) openInfo(); else { closeInfo(); revealControls(); } };
$('#info-close').onclick = () => { closeInfo(); revealControls(); };
$('#info-from-options').onclick = openInfo;
const fitModes = ['contain', 'cover', 'fill'];
const storedFit = get('pictureFit', 'contain');
$('#picture-fit').value = fitModes.includes(storedFit) ? storedFit : 'contain';
video.style.objectFit = $('#picture-fit').value;
$('#picture-fit').onchange = event => { video.style.objectFit = event.target.value; put('pictureFit', event.target.value); };
function stopSleepTimer() {
  sleepDeadline = 0; clearInterval(sleepInterval); sleepInterval = null;
  $('#sleep-timer').value = '0'; $('#sleep-status').textContent = '';
}
function checkSleepTimer() {
  if (!sleepDeadline) return;
  if (Date.now() >= sleepDeadline) {
    stopSleepTimer(); video.pause(); $('#sleep-status').textContent = 'Sleep timer finished. Playback paused.';
    status.textContent = 'Sleep timer finished.';
  } else $('#sleep-status').textContent = 'Pauses playback in ' + elapsed(Math.ceil((sleepDeadline - Date.now()) / 1000)) + '.';
}
$('#sleep-timer').onchange = event => {
  const minutes = Number(event.target.value); stopSleepTimer();
  if (minutes > 0) {
    $('#sleep-timer').value = String(minutes); sleepDeadline = Date.now() + minutes * 60000;
    checkSleepTimer(); sleepInterval = setInterval(checkSleepTimer, 1000);
  }
};
document.addEventListener('visibilitychange', checkSleepTimer);

// Media Session hooks are optional browser integrations, not a native feature claim.
if ('mediaSession' in navigator) {
  for (const [action, callback] of [
    ['play', () => { if (player.open) tryPlay(); }], ['pause', () => video.pause()],
    ['seekbackward', data => moveBy(-(data.seekOffset || settings.rewind))],
    ['seekforward', data => moveBy(data.seekOffset || settings.forward)],
    ['nexttrack', () => { if (player.open) playNextQueued(); }]
  ]) { try { navigator.mediaSession.setActionHandler(action, callback); } catch {} }
  video.addEventListener('playing', () => {
    if (active && window.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({ title: active.title, artist: 'FramePlay', artwork: active.poster ? [{ src: active.poster }] : [] });
    navigator.mediaSession.playbackState = 'playing';
  });
  video.addEventListener('pause', () => { navigator.mediaSession.playbackState = 'paused'; });
}

const featureLabels = { web: 'Web player', native: 'Native source', apple: 'Apple setup', service: 'Service setup' };
function renderFeatures() {
  const query = $('#feature-search').value.trim().toLowerCase();
  const list = $('#feature-list'); list.replaceChildren(); let shown = 0; let total = 0;
  for (const [name, scope, features] of featureGroups) {
    total += features.length;
    const filtered = features.filter(text => (name + ' ' + text + ' ' + featureLabels[scope]).toLowerCase().includes(query));
    if (!filtered.length) continue;
    shown += filtered.length;
    const group = element('section', '', 'feature-group'); group.append(element('h3', name));
    filtered.forEach(text => { const row = element('div', '', 'feature-row'); row.append(element('span', text), element('span', featureLabels[scope], 'feature-badge ' + scope)); group.append(row); });
    list.append(group);
  }
  $('#feature-count').textContent = shown + ' of ' + total + ' features. Native entries still require setup or device verification.';
  if (!shown) list.append(element('p', 'No matching features.', 'muted'));
}
$('#feature-search').oninput = renderFeatures;
renderFeatures(); renderQueue();
