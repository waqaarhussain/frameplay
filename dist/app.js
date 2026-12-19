import {requestJSON,secureURL,addonManifest,addonResource,supportsResource,addonStreams,introSegments,findSubtitles,subtitleText,offlineList,offlineSave,offlineRemove,downloadFile} from './media-services.js';
import { forgeArt } from './artwork.js';
import { extras, groupSeries, matches, fileMetadata, mdbRequest, mdbMetadata } from './catalog.js';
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
const defaults = { rewind: 15, forward: 30, gestures: true, resume: true, thumb: true, theme: 'dark', columns: 3, metadata: true, subtitleSize: 24, subtitleColor: 'white', subtitleBackground: true, autoNext: false };
const settings = { ...defaults, ...get('settings', {}) };
const servicePrefs={hold:true,brightness:true,volume:true,intro:true,continueWatching:true,preferred:'browser',...get('servicePrefs',{})};
let addons=get('mediaAddons',[]), savedCatalog=get('savedCatalog',[]), offlineRecords=[], transfer=null, segments=null, playerBoost=false, boostTimer, playerBrightness=1, holdStart=null;
let subdlKey=get('subdlKey',''),subdlLanguage=get('subdlLanguage','EN'),tmdbKey=get('tmdbKey',''),tmdbFeatured=[],tmdbLoading=false,tmdbError='',catalogItems=[],searchRequest=0,searchDebounce;
const art = new URL('sample-art.jpg', location.href).href;
let globalQuery = '';
let collections = get('collections', []);
let overrides = get('metadataOverrides', {});
let heroIndex = 0;
let libraryView = get('libraryView', 'grid');
let collectionOpen = '';
let metadataKey = get('mdbKey', '');
let metadataCache = get('mdbCache', {});
let watchlist = get('watchlist', []);
if (!Array.isArray(watchlist)) watchlist = [];
const samples = [
  { id: 'dolby-2160', title: 'Dolby Vision showcase', url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/adv_dv_atmos/main.m3u8',
    poster: art, backdrop: art, kind: 'sample', label: 'Auto · up to 4K Dolby Vision',
    description: 'Experience Apple’s cinema trailer in 4K Dolby Vision, with compatible audio and multilingual subtitles. Quality adjusts automatically for your device.' },
  { id: 'dolby-atmos-30s', title: 'Dolby Vision + Atmos test', kind: 'sample', poster: forgeArt, backdrop: forgeArt,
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
  return [...saved, ...sources.flatMap(source => source.items), ...files.values()].map(item => ({...item, ...overrides[item.id]}));
}

function metadata(item) {
  if (item.label) return item.label;
  if (item.kind === 'movie') return [item.year, item.runtime ? item.runtime+' min' : '', item.genres?.[0]].filter(Boolean).join(' · ') || 'Movie';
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
    const watched = progress[playable(item).id];
    if (watched?.time > 0 && watched.duration) {
      const bar = card.querySelector('.progress');
      bar.hidden = false;
      bar.firstElementChild.style.width = Math.min(100, watched.time / watched.duration * 100) + '%';
    }
    card.querySelector('h3').textContent = item.title;
    card.querySelector('p').textContent = metadata(item);
    card.classList.toggle('unwatched', !isWatched(item));
    if (isWatched(item)) poster.append(element('span','✓','watched-chip'));
    if (item.kind === 'series') card.querySelector('p').textContent = item.label;
    const edit = card.querySelector('.edit');
    edit.hidden = Boolean(item.catalogOnly || item.source || item.kind === 'sample' || item.kind === 'series');
    edit.setAttribute('aria-label', 'Edit ' + item.title);
    edit.onclick = () => openEditor(item);
    const quickPlay = button('', () => item.catalogOnly?chooseCatalogStream(item):play(playable(item)), 'quick-play');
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

function isWatched(item) {
  return item.kind === 'series' ? item.seriesItems.every(x=>progress[x.id]?.completed) : Boolean(progress[item.id]?.completed);
}
function inProgress(item) { return item.kind==='series' ? item.seriesItems.some(inProgress) : Boolean(progress[item.id]?.time>0 && !progress[item.id]?.completed); }
function playable(item) {
  if(item.kind!=='series') return item;
  return item.seriesItems.find(inProgress)||item.seriesItems.find(x=>!isWatched(x))||item.seriesItems[0];
}
function updateProgress(item, completed) {
  for(const target of item.seriesItems||[item]) {
    if(completed) progress[target.id]={time:0,duration:progress[target.id]?.duration||0,updated:Date.now(),completed:true};
    else delete progress[target.id];
  }
  put('progress',progress); render();
}
function render() {
  const page = location.hash.slice(1) || 'home';
  document.body.dataset.page = page;
  main.className = page === 'home' ? 'home-page' : 'inner-page';
  document.querySelectorAll('.navigation a').forEach(link => {
    const current = link.hash === '#' + page || (link.hash==='#watchlist' && ['collections','history','downloads'].includes(page));
    if (current) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  });
  $('#search-open').setAttribute('aria-pressed', String(page === 'search'));
  const items = allMedia(), grouped=groupSeries(items);
  main.replaceChildren();
  if (page === 'search') return renderSearch();
  if (page === 'sources') return renderSources();
  if (page === 'downloads') return renderDownloads();
  if (page === 'collections') return renderCollections(grouped);
  if (['movies','shows','watchlist','history'].includes(page)) return renderCatalogue(page, items);
  const recent=[...items,...samples].filter(inProgress).sort((a,b)=>progress[b.id].updated-progress[a.id].updated);
  const featuredPool = grouped.length ? [...grouped.filter(x=>x.backdrop||x.poster),...grouped].filter((x,i,arr)=>arr.findIndex(y=>y.id===x.id)===i).slice(0,5) : [samples[1],samples[4],samples[0]];
  heroIndex%=featuredPool.length;
  const featured=featuredPool[heroIndex], hero=element('section','','cinema-hero');
  if(featured.backdrop||featured.poster) {
    const img=element('img'); img.alt=''; img.src=featured.backdrop||featured.poster;
    img.onerror=()=>img.remove(); hero.append(img);
  }
  const copy=element('div','','cinema-hero-copy');
  copy.append(element('p', featured.kind==='sample'?'SCREENING ROOM':featured.kind==='series'?'TV SHOW':'MOVIE','cinema-kicker'),
    element('h1',featured.title),element('p',metadata(featured),'cinema-facts'),
    element('p',featured.description||'Ready to play from your library.','cinema-description'));
  const actions=element('div','','cinema-actions');
  const playBtn=button(inProgress(featured)&&settings.resume?'Resume':'Play',()=>play(playable(featured)),'cinema-primary'); playBtn.prepend(icon('play'));
  actions.append(playBtn,button('Details',()=>showDetails(featured),'cinema-secondary'),bookmarkButton(featured));
  copy.append(actions);hero.append(copy);
  const carousel=element('div','','cinema-pagination');
  featuredPool.forEach((x,i)=>{const dot=button('',()=>{heroIndex=i;render();},'cinema-dot');dot.setAttribute('aria-label','Feature '+x.title);dot.setAttribute('aria-pressed',String(i===heroIndex));carousel.append(dot);});
  hero.append(carousel);main.append(hero);
  const content=element('div','','cinema-content');main.append(content);
  if(servicePrefs.continueWatching&&recent.length) content.append(resumeShelf(recent.slice(0,15)));
  if(grouped.length) {
    content.append(shelf('Recently added',grouped.slice().sort((a,b)=>(b.added||0)-(a.added||0)).slice(0,16)));
    const films=grouped.filter(x=>x.kind==='movie'), shows=grouped.filter(x=>x.kind==='series');
    if(films.length) content.append(shelf('Movies',films.slice(0,16)));
    if(shows.length) content.append(shelf('TV shows',shows.slice(0,16)));
    const genres=[...new Set(grouped.flatMap(x=>x.genres||[]))].slice(0,8);
    for(const genre of genres) content.append(shelf(genre,grouped.filter(x=>x.genres?.includes(genre)).slice(0,16)));
  } else {
    const start=element('section','','library-start');
    const words=element('div');words.append(element('h2','Make it your library'),element('p','Connect your own media collection or import a video from this device.','muted'));
    start.append(words,button('Connect source',()=>{location.hash='sources';},'cinema-primary'),button('Import files',()=>$('#bulk-files').click(),'cinema-secondary'));
    content.append(start);
  }
  const favourites=[...grouped,...items.filter(x=>x.kind==='episode'),...samples].filter(x=>watchlist.includes(x.id));
  if(favourites.length) content.append(shelf('My list',favourites));
  const history=[...items,...samples].filter(isWatched).sort((a,b)=>progress[b.id].updated-progress[a.id].updated);
  if(history.length) content.append(shelf('Recently watched',history.slice(0,12)));
  const demos=shelf('Screening room',samples);demos.classList.add('screening-shelf');content.append(demos);
  if(savedCatalog.length)content.append(shelf('Saved discoveries',savedCatalog));
  for(const catalogue of catalogItems)if(catalogue.items.length)content.append(shelf(catalogue.title,catalogue.items));
  if(tmdbFeatured.length)content.append(shelf('Discover with TMDB',tmdbFeatured));
  else if(tmdbKey){const panel=element('section','','shelf');panel.append(element('h2','Discover with TMDB'),element('p',tmdbLoading?'Loading…':tmdbError||'Browse popular titles.','muted'),button('Refresh',()=>loadTmdbFeatured(true),'quiet'));content.append(panel);}

}


function bookmarkButton(item) {
  const control = button('', () => {
    const next = watchlist.includes(item.id) ? watchlist.filter(id => id !== item.id) : [...watchlist, item.id];
    try { put('watchlist', next); watchlist = next; } catch { return; }
    refresh();
    render();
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
  const grouped=groupSeries(items), pool=page==='shows'?grouped.filter(x=>x.kind==='series'):page==='movies'?grouped.filter(x=>x.kind==='movie'):page==='history'?[...items,...samples].filter(isWatched):[...grouped,...items.filter(x=>x.kind==='episode'),...samples].filter(x=>watchlist.includes(x.id));
  const names={movies:'Movies',shows:'TV shows',watchlist:'My list',history:'Watch history'};
  main.append(element('h1',names[page],'page-title'));
  if(['watchlist','history'].includes(page)) main.append(listTabs(page));
  const tools=element('div','','toolbar cinema-toolbar');
  const search=element('input');search.type='search';search.placeholder='Search '+names[page].toLowerCase();search.setAttribute('aria-label','Search library');
  const sort=element('select');sort.setAttribute('aria-label','Sort library');sort.append(new Option('Date added','recent'),new Option('Title A–Z','title'),new Option('Year (newest)','year'),new Option('Last watched','watched'));
  const view=element('select');view.setAttribute('aria-label','Library view');view.append(new Option('Poster grid','grid'),new Option('List view','list'));view.value=libraryView;
  const watched=element('select');watched.setAttribute('aria-label','Watch status');watched.append(new Option('All statuses','all'),new Option('Unwatched','unwatched'),new Option('In progress','progress'),new Option('Watched','watched'));
  const genre=element('select');genre.setAttribute('aria-label','Genre');genre.append(new Option('All genres',''),...[...new Set(pool.flatMap(x=>x.genres||[]))].sort().map(x=>new Option(x,x)));
  tools.append(search,sort,watched,genre,view);main.append(tools);
  const count=element('p','','catalogue-count muted'),results=element('div','','catalogue-results');main.append(count,results);
  const refresh=()=>{
    const filtered=pool.filter(x=>matches(x,search.value)&&(!genre.value||x.genres?.includes(genre.value))&&(watched.value==='all'||(watched.value==='progress'?inProgress(x):watched.value==='watched'?isWatched(x):!isWatched(x)&&!inProgress(x)))).reverse();
    if(sort.value==='title')filtered.sort((a,b)=>a.title.localeCompare(b.title));
    else if(sort.value==='year')filtered.sort((a,b)=>Number(b.year||0)-Number(a.year||0));
    else if(sort.value==='watched'||page==='history')filtered.sort((a,b)=>(progress[playable(b).id]?.updated||0)-(progress[playable(a).id]?.updated||0));
    else filtered.sort((a,b)=>(b.added||0)-(a.added||0));
    count.textContent=filtered.length+' '+(page==='shows'?'shows':'titles');
    results.classList.toggle('list-view',view.value==='list');
    results.replaceChildren(shelf('',filtered,pool.length?'No matching titles.':page==='watchlist'?'Save your favourite titles from the details screen.':page==='history'?'Completed titles will appear here.':'No media yet. Connect a source or import files.'));
    if(!pool.length&&['movies','shows'].includes(page))results.append(button('Connect source',()=>{location.hash='sources';},'cinema-primary'),button('Import files',()=>$('#bulk-files').click(),'quiet'));
  };
  search.oninput=refresh;sort.onchange=watched.onchange=genre.onchange=refresh;view.onchange=()=>{libraryView=view.value;put('libraryView',libraryView);refresh();};refresh();
}
function listTabs(page){
  const tabs=element('div','','browse-tabs');
  for(const [route,label] of [['watchlist','Watchlist'],['collections','Collections'],['history','History'],['downloads','Downloads']]){
    const b=button(label,()=>{location.hash=route;});b.setAttribute('aria-pressed',String(page===route));tabs.append(b);
  }
  return tabs;
}
function renderCollections(grouped){
  main.append(element('h1','Collections','page-title'),listTabs('collections'));
  const entry=element('form','','collection-form');const input=element('input');input.required=true;input.maxLength=80;input.placeholder='New collection name';input.setAttribute('aria-label','New collection name');
  const submit=element('button','Create','cinema-primary');entry.append(input,submit);main.append(entry);
  entry.onsubmit=e=>{e.preventDefault();const name=input.value.trim();if(!name)return;collections.push({id:crypto.randomUUID(),name,items:[]});put('collections',collections);render();};
  const pool=[...grouped,...allMedia().filter(x=>x.kind==='episode'),...samples];
  if(!collections.length)main.append(element('p','Create a collection, then add titles from their details screen.','empty'));
  for(const c of collections){
    const panel=element('section','','collection-panel'),head=element('div','','collection-head');
    const open=button(c.name+' · '+c.items.length,()=>{collectionOpen=collectionOpen===c.id?'':c.id;render();},'title-button');
    const rename=button('Rename',()=>{const n=prompt('Collection name',c.name)?.trim();if(n){c.name=n.slice(0,80);put('collections',collections);render();}},'quiet');
    const remove=button('Delete',()=>{if(confirm('Delete this collection? Your media will not be deleted.')){collections=collections.filter(x=>x.id!==c.id);put('collections',collections);render();}},'quiet danger');head.append(open,rename,remove);panel.append(head);
    if(collectionOpen===c.id){const selected=pool.filter(x=>c.items.includes(x.id));panel.append(shelf('',selected,'No titles in this collection.'));for(const x of selected)panel.append(button('Remove '+x.title,()=>{c.items=c.items.filter(id=>id!==x.id);put('collections',collections);render();},'quiet'));}
    main.append(panel);
  }
}
function renderSources() {
  main.append(element('h1', 'Sources', 'page-title'));
  const direct = element('section', '', 'panel');
  direct.append(element('h2', 'Direct playback'),
    element('p', 'Add an HTTPS video or HLS URL, or choose a file from the device.', 'muted'),
    button('Add media', () => openEditor()), button('Import videos',()=>$('#bulk-files').click()), button('Import folder',()=>$('#bulk-folder').click()));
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
      const row = element('li', source.name + ' · ' + source.items.length + ' titles' + (source.synced ? ' · '+new Date(source.synced).toLocaleDateString() : ''));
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
        const item = { ...mediaItem(input, response.url || url), ...extras(input), added: Number(input.added)||0 };
        item.id = url + '|' + (String(input.id ?? '').trim() || item.url);
        if (seen.has(item.id)) throw new Error('Duplicate ID or video URL.');
        seen.add(item.id);
        return { ...item, source: url };
      } catch (error) {
        throw new Error('Catalogue item ' + (index + 1) + '. ' + error.message);
      }
    });
    const updated = { url, items, synced:Date.now(), name: String(data.name || new URL(url).hostname).slice(0, 120) };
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
  for (const field of ['title', 'kind', 'year', 'url', 'poster', 'backdrop', 'subtitle', 'description', 'series', 'season', 'episode', 'runtime', 'certification', 'rating', 'imdbid']) {
    if (item?.[field] != null) form.elements[field].value = item[field];
  }
  form.elements.genres.value = (item?.genres||[]).join(', ');
  form.elements.cast.value = (item?.cast||[]).map(x=>x.name).join(', ');
  $('#metadata-results').replaceChildren();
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
  if (file && !form.elements.title.value.trim()) { const meta=fileMetadata(file.name); for(const [k,v] of Object.entries(meta))if(form.elements[k])form.elements[k].value=v; updateEpisodeFields(); }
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
    const item = { ...mediaItem(input), ...extras({...editing,...input, cast:input.cast===(editing?.cast||[]).map(x=>x.name).join(', ')?editing?.cast:input.cast, added:editing?.added||Date.now()}), id };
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
    if(overrides[id]) {delete overrides[id];put('metadataOverrides',overrides);}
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
  delete overrides[editing.id];put('metadataOverrides',overrides);
  editor.close();
  render();
};

function nextEpisode(item) {
  if (!item || item.kind !== 'episode') return null;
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
  if (!playbackSession?.started || !active || !Number.isFinite(video.duration) || !video.duration) return;
  if (!force && Math.abs(video.currentTime - lastSaved) < 5) return;
  if (!video.currentTime && lastSaved < 0) return;
  const finished=video.ended || video.currentTime>=video.duration-0.25;
  const time = finished ? 0 : video.currentTime;
  progress[active.id] = { time, duration: video.duration, updated: Date.now(), completed: finished || (!!progress[active.id]?.completed && time===0) };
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
  item=playable(item);
  if(!item)return;
  if(item.catalogOnly){chooseCatalogStream(item);return;}
  endBoost();holdStart=null;segments=null;playerBrightness=1;video.style.filter='';$('#player-failure').hidden=true;
  const offline=offlineRecords.find(x=>x.id===item.id);if(offline?.objectURL)item={...item,blob:offline.objectURL};
  if (active) remember(true);
  resetRepeat();
  playbackSession?.manifestAbort?.abort();
  clearAutoTimer(playbackSession);
  closeInfo();
  $('#playback-options').hidden = true;
  destroyHls();
  active = item;
  renderChapters(item);
  lastSaved = -1;
  status.textContent = 'Loading video…';
  cleanupSubtitle();
  hidePreview();
  $('#tracks').hidden = true;
  $('#player-title').textContent = item.title;
  $('#skip-segment').hidden=true;$('#post-credits').hidden=true;
  if(servicePrefs.intro)introSegments(item).then(x=>{if(active===item)segments=x;}).catch(()=>{});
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
  updateMilestones();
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
video.onended = () => { clearAutoTimer(playbackSession); updatePlayback(); remember(true); if (playQueue.length) playNextQueued(); else if(settings.autoNext&&nextEpisode(active)) play(nextEpisode(active)); };
video.onerror = () => {
  if (!active || hlsEngine || !playbackSession?.started) return;
  nextSource(playbackSession, 'This device could not play the available versions. A compatible version is needed from your media server.');
};
player.onclose = () => {
  holdStart=null;endBoost();segments=null;video.style.filter='';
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
let previousTap;
function endBoost(){clearTimeout(boostTimer);if(playerBoost){playerBoost=false;video.playbackRate=Number($('#speed').value);$('#boost-indicator').hidden=true;revealControls();}}
screen.onpointerdown=e=>{
  if(e.button!==0||seek.disabled||!settings.gestures)return;
  holdStart={x:e.clientX,y:e.clientY,side:e.clientX<screen.getBoundingClientRect().left+screen.clientWidth/2?'left':'right',brightness:playerBrightness,volume:video.volume,moved:false,adjusted:false,pointer:e.pointerId};
  screen.setPointerCapture(e.pointerId);
  if(servicePrefs.hold&&!video.paused)boostTimer=setTimeout(()=>{if(holdStart&&!holdStart.moved&&!video.paused){playerBoost=true;video.playbackRate=2;$('#boost-indicator').hidden=false;clearTimeout(chromeTimer);}},350);
};
screen.onpointermove=e=>{
  if(!holdStart||e.pointerId!==holdStart.pointer)return;
  const dx=e.clientX-holdStart.x,dy=e.clientY-holdStart.y;
  if(Math.abs(dx)>15||Math.abs(dy)>15){holdStart.moved=true;clearTimeout(boostTimer);}
  if(playerBoost||Math.abs(dy)<22||Math.abs(dy)<Math.abs(dx))return;
  const fraction=-dy/Math.max(180,screen.clientHeight*.65);
  if(holdStart.side==='left'&&servicePrefs.brightness){playerBrightness=Math.max(.2,Math.min(1.5,holdStart.brightness+fraction));video.style.filter='brightness('+playerBrightness+')';showGesture('Brightness '+Math.round(playerBrightness*100)+'%');holdStart.adjusted=true;}
  else if(holdStart.side==='right'&&servicePrefs.volume){const val=Math.max(0,Math.min(1,holdStart.volume+fraction));try{video.volume=val;video.muted=val===0;}catch{}showGesture(Math.abs(video.volume-val)>.04?'Use device volume buttons':'Volume '+Math.round(video.volume*100)+'%');holdStart.adjusted=true;}
};
screen.onpointerup=e=>{const h=holdStart;holdStart=null;const boosted=playerBoost;endBoost();if(!h||boosted||h.adjusted){previousTap=null;return;}if(h.moved){const dx=e.clientX-h.x;if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(e.clientY-h.y)*1.5){const change=Math.round(dx/screen.clientWidth*100);moveBy(change);showGesture((change>0?'+':'−')+Math.abs(change)+'s');}previousTap=null;return;}
  if(e.pointerType==='touch'){const now=performance.now();if(previousTap?.side===h.side&&now-previousTap.time<320){const change=h.side==='left'?-settings.rewind:settings.forward;moveBy(change);showGesture((change>0?'+':'−')+Math.abs(change)+'s');previousTap=null;}else previousTap={time:now,side:h.side};}revealControls();
};
screen.onpointercancel=()=>{holdStart=null;endBoost();};screen.onlostpointercapture=()=>{holdStart=null;endBoost();};
screen.ondblclick=e=>{if(settings.gestures&&!seek.disabled&&e.sourceCapabilities?.firesTouchEvents!==true){moveBy(e.clientX<screen.getBoundingClientRect().left+screen.clientWidth/2?-settings.rewind:settings.forward);revealControls();}};
document.addEventListener('visibilitychange',()=>{if(document.hidden){holdStart=null;endBoost();}});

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
  if(item.catalogOnly){showCatalogDetails(item);return;}
  $('#details-title').textContent = item.title;
  $('#details-facts').textContent = [metadata(item),item.certification,item.rating].filter(Boolean).join(' · ');
  $('#details-kind').textContent = item.kind === 'series' ? 'TV show' : item.kind === 'episode' ? 'TV episode' : item.kind === 'sample' ? 'Playback sample' : 'Movie';
  const poster = $('#details-poster');
  poster.hidden = !(item.poster || item.backdrop);
  if(!poster.hidden) poster.src = item.poster || item.backdrop; else poster.removeAttribute('src');
  poster.onerror = () => { poster.hidden = true; };
  $('#details-description').textContent = item.description || 'No description available.';
  const image = $('#details-art');
  image.hidden = !(item.backdrop || item.poster);
  if(!image.hidden) image.src = item.backdrop || item.poster; else image.removeAttribute('src');
  image.onerror = () => { image.hidden = true; };
  const control = $('#details-play');
  control.replaceChildren(icon('play'), element('span', inProgress(item)&&settings.resume?'Resume':'Play'));
  control.onclick = () => { $('#details').close(); const selected=playable(item); if(servicePrefs.preferred!=='browser'&&selected.url&&!selected.blob)externalPlayer(selected,servicePrefs.preferred);else play(selected); };
  const tmdbButton=$('#details-tmdb');
  tmdbButton.hidden=!tmdbKey||item.kind==='sample';
  tmdbButton.onclick=()=>{$('#details').close();showLocalTMDB(item);};
  $('#details-streams').onclick=()=>{$('#details').close();chooseStream(playable(item));};
  $('#details-download').onclick=()=>{$('#details').close();chooseStream(playable(item),true);};
  const bookmark = bookmarkButton(item);
  bookmark.id = 'details-bookmark';
  $('#details-bookmark').replaceWith(bookmark);
  $('#details-queue').onclick = () => enqueue(playable(item));
  $('#details-queue').textContent = playQueue.some(entry => entry.id === playable(item).id) ? 'Queued' : 'Add to queue';
  renderDetailsExtras(item);
  if(!$('#details').open) $('#details').showModal();
  $('#details').scrollTop=0;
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
    showPlaybackFailure(message);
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
  const items = [...groupSeries(allMedia()), ...allMedia().filter(x=>x.kind==='episode'), ...samples].filter(item=>matches(item,query));
  results.replaceChildren(shelf(query ? 'Results' : 'All titles', items, 'No matching local titles.'));
  const token=++searchRequest;clearTimeout(searchDebounce);
  if(query&&tmdbKey){const remote=element('div');remote.append(element('p','Searching TMDB…','muted'));results.append(remote);searchDebounce=setTimeout(async()=>{try{const data=await tmdbRequest('search/multi',{query,include_adult:'false'});if(token!==searchRequest||!remote.isConnected)return;const matches=(data.results||[]).filter(x=>['movie','tv'].includes(x.media_type)).map(x=>tmdbItem(x,x.media_type));remote.replaceChildren(shelf('TMDB results',matches,'No remote titles found.'));}catch(e){if(token===searchRequest&&remote.isConnected)remote.textContent=e.message;}},300);}

}

function revealControls() {
  clearTimeout(chromeTimer);
  playerContent.classList.remove('controls-hidden');
  if (player.open && !video.paused && !playerBoost) {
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
  const payload = { format: 'frameplay-library', version: 1, library: saved, sources, progress, settings, watchlist, collections, metadataOverrides:overrides };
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
    const imported = data.library.map(input => ({ ...mediaItem(input), ...extras(input), id: String(input.id || crypto.randomUUID()) }));
    const next = new Map(saved.map(item => [item.id, item])); imported.forEach(item => next.set(item.id, item));
    const merged = [...next.values()]; put('library', merged); saved = merged;
    if(Array.isArray(data.watchlist)){watchlist=[...new Set([...watchlist,...data.watchlist.filter(x=>typeof x==='string')])];put('watchlist',watchlist);}
    if(data.progress&&typeof data.progress==='object'&&!Array.isArray(data.progress)){
      const mergedProgress={...progress}; for(const [id,p] of Object.entries(data.progress)){if(id==='__proto__'||id==='constructor'||!p||typeof p!=='object'||!Number.isFinite(p.time)||p.time<0||!Number.isFinite(p.duration)||p.duration<0)continue;if(!mergedProgress[id]||Number(p.updated)>Number(mergedProgress[id].updated))mergedProgress[id]={time:p.time,duration:p.duration,updated:Number(p.updated)||0,completed:p.completed===true};}progress=mergedProgress;put('progress',progress);
    }
    if(Array.isArray(data.collections)){for(const c of data.collections){if(typeof c?.id==='string'&&typeof c.name==='string'&&Array.isArray(c.items)&&!collections.some(x=>x.id===c.id))collections.push({id:c.id,name:c.name.slice(0,80),items:c.items.filter(x=>typeof x==='string')});}put('collections',collections);}
    $('#library-message').textContent = imported.length + ' media links imported. Watchlist, collections and newer watch history merged. Reconnect network sources separately.'; render();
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

// Local library management and optional title lookup.
function renderDetailsExtras(item) {
  const target=$('#details-extras');target.replaceChildren();
  const controls=element('div','','detail-controls');
  controls.append(button(isWatched(item)?'Mark unwatched':'Mark watched',()=>{updateProgress(item,!isWatched(item));showDetails(item);},'quiet'),
    button('Play from beginning',()=>{updateProgress(playable(item),false);$('#details').close();play(playable(item));},'quiet'));
  if(item.kind!=='sample')controls.append(button('Match metadata',()=>{showMetadataMatch(item);},'quiet'));
  if(!item.source&&item.kind!=='sample'&&item.kind!=='series')controls.append(button('Edit media',()=>{ $('#details').close();openEditor(item); },'quiet'));
  target.append(controls);
  if(collections.length){
    const row=element('div','','collection-picker');const select=element('select');select.setAttribute('aria-label','Add to collection');
    select.append(new Option('Choose collection',''),...collections.map(c=>new Option(c.name+(c.items.includes(item.id)?' (added)':''),c.id)));
    const add=button('Add',()=>{const c=collections.find(x=>x.id===select.value);if(c&&!c.items.includes(item.id)){c.items.push(item.id);put('collections',collections);showDetails(item);}},'quiet');
    row.append(select,add);target.append(row);
  }else target.append(button('Create a collection',()=>{$('#details').close();location.hash='collections';},'quiet'));
  if(item.metadataProvider==='MDBList'){const credit=element('a','Data via MDBList','metadata-credit');credit.href='https://mdblist.com/';credit.target='_blank';credit.rel='noopener noreferrer';target.append(credit);}
  if(item.genres?.length){const tags=element('div','','genre-tags');for(const g of item.genres)tags.append(element('span',g));target.append(tags);}
  if(item.kind==='series'){
    const section=element('section','','episode-section');section.append(element('h2','Episodes'));
    const season=element('select');season.setAttribute('aria-label','Season');season.append(...[...new Set(item.seriesItems.map(x=>x.season))].map(n=>new Option(n===0?'Specials':'Season '+n,n)));
    const list=element('div','','episode-list');const refresh=()=>{list.replaceChildren();for(const ep of item.seriesItems.filter(x=>x.season===Number(season.value))){
      const row=element('div','','episode-row');const playButton=button('',()=>{$('#details').close();play(ep);},'episode-play');playButton.append(icon('play'));playButton.setAttribute('aria-label','Play '+ep.title);
      const copy=element('div');copy.append(element('strong',ep.episode+'. '+ep.title),element('p',isWatched(ep)?'Watched':inProgress(ep)?elapsed(progress[ep.id].time)+' watched':ep.runtime?ep.runtime+' min':'','muted'));
      row.append(playButton,copy,button('Details',()=>showDetails(ep),'quiet'));list.append(row);}
    };season.onchange=refresh;season.value=String(playable(item).season);refresh();section.append(season,list);target.append(section);
  }
  if(item.cast?.length){const section=element('section','','cast-section');section.append(element('h2','Cast'));const rail=element('div','','cast-rail');for(const person of item.cast){const card=element('div','','cast-person');const avatar=element('span',person.name.split(/\s+/).slice(0,2).map(x=>x[0]).join(''),'cast-avatar');if(person.photo){const img=element('img');img.alt='';img.src=person.photo;img.onerror=()=>img.remove();avatar.append(img);}card.append(avatar,element('strong',person.name),element('p',person.role,'muted'));rail.append(card);}section.append(rail);target.append(section);}
  if(item.chapters?.length){const section=element('section','','chapter-detail');section.append(element('h2','Chapters'));for(const c of item.chapters)section.append(element('p',elapsed(c.time)+' · '+c.title,'muted'));target.append(section);}
  const related=groupSeries(allMedia()).filter(x=>x.id!==item.id&&(x.genres||[]).some(g=>item.genres?.includes(g))).slice(0,8);
  if(related.length)target.append(shelf('More like this',related));
  const match=element('div');match.id='detail-match';target.append(match);
}
function renderChapters(item){
  const section=$('#chapter-options'),list=$('#chapter-list');list.replaceChildren();section.hidden=!item.chapters?.length;
  for(const c of item.chapters||[]){list.append(button(elapsed(c.time)+' · '+c.title,()=>{if(Number.isFinite(video.duration)&&c.time<=video.duration){video.currentTime=c.time;$('#playback-options').hidden=true;revealControls();}},'quiet'));}
}
function showMetadataMatch(item){
  const box=$('#detail-match');box.replaceChildren(element('h2','Match title'));
  if(!metadataKey){box.append(element('p','Enter your personal MDBList API key in Settings > Library, then return here.','muted'));return;}
  const input=element('input');input.value=item.kind==='episode'?item.series:item.title;input.setAttribute('aria-label','Title to match');
  const results=element('div','','metadata-results');const search=button('Search MDBList',()=>lookupMetadata(input.value,item.kind,results,async data=>{
    for(const x of item.seriesItems||[item]){
      const {title,...patch}=data;delete patch.chapters;delete patch.added;if(x.kind==='episode'){delete patch.runtime;}
      overrides[x.id]={...(overrides[x.id]||{}),...Object.fromEntries(Object.entries(patch).filter(([k,v])=>v!==''&&v!==0&&(!Array.isArray(v)||v.length)))};
    }
    put('metadataOverrides',overrides);render();
    const refreshed=[...groupSeries(allMedia()),...allMedia()].find(x=>x.id===item.id)||item;showDetails(refreshed);
  }), 'cinema-primary');box.append(input,search,results);box.scrollIntoView({behavior:'smooth',block:'nearest'});
}
async function lookupMetadata(title,kind,results,apply) {
  if(!metadataKey){results.textContent='Add a personal MDBList API key in Settings > Library first.';return;}
  if(!title.trim()){results.textContent='Enter a title to search.';return;}
  results.textContent='Searching MDBList…';
  try{
    const cacheKey=kind+':'+title.trim().toLowerCase(), cache=metadataCache[cacheKey];
    let data=cache&&Date.now()-cache.time<172800000?cache.data:await mdbRequest(metadataKey,{s:title.trim()});
    if(!cache||Date.now()-cache.time>=172800000){metadataCache[cacheKey]={time:Date.now(),data};saveMetadataCache();}
    const found=(Array.isArray(data.search)?data.search:[]).filter(x=> (kind==='series'||kind==='episode') ? ['show','tv'].includes(x.type) : x.type==='movie'||!x.type).slice(0,12);
    results.replaceChildren();if(!found.length){results.textContent='No matching results. Try a shorter title.';return;}
    for(const hit of found){
      const id=hit.imdbid||hit.ids?.imdb;if(!/^tt\d+$/.test(id||''))continue;
      const row=button([hit.title,hit.year].filter(Boolean).join(' · '),async()=>{
        row.disabled=true;try{
          const existing=metadataCache[id];const raw=existing&&Date.now()-existing.time<172800000?existing.data:await mdbRequest(metadataKey,{i:id});
          if(!existing||Date.now()-existing.time>=172800000){metadataCache[id]={time:Date.now(),data:raw};saveMetadataCache();}
          await apply(mdbMetadata(raw));results.textContent='Metadata matched. Confirm the title and save.';
        }catch(error){results.append(element('p',error.message,'error'));row.disabled=false;}
      },'metadata-match');results.append(row);
    }
    if(!results.children.length)results.textContent='No result with a usable IMDb ID.';
  }catch(error){results.textContent=error.message;}
}
function saveMetadataCache(){
  const keys=Object.keys(metadataCache).sort((a,b)=>metadataCache[b].time-metadataCache[a].time);
  for(const key of keys.slice(100))delete metadataCache[key];
  try{put('mdbCache',metadataCache);}catch{}
}
$('#metadata-key').value=metadataKey;
$('#save-metadata-key').onclick=()=>{metadataKey=$('#metadata-key').value.trim();put('mdbKey',metadataKey);$('#metadata-message').textContent=metadataKey?'API key stored on this browser.':'API key removed.';};
$('#lookup-metadata').onclick=()=>lookupMetadata(form.elements.kind.value==='episode'?form.elements.series.value:form.elements.title.value,form.elements.kind.value,$('#metadata-results'),data=>{
  for(const key of ['year','poster','backdrop','description','runtime','certification','rating','imdbid']) if(data[key]&&form.elements[key])form.elements[key].value=data[key];
  if(data.genres.length) form.elements.genres.value=data.genres.join(', ');
  if(data.cast.length) form.elements.cast.value=data.cast.map(x=>x.name).join(', ');
  if(form.elements.kind.value==='movie'&&data.title)form.elements.title.value=data.title;
  editing={...editing,metadataProvider:'MDBList',metadataUpdated:data.metadataUpdated,cast:data.cast,tmdbid:data.tmdbid};
  if(!editing.id)delete editing.id;
});
function importVideoFiles(fileList){
  let added=0;
  for(const file of fileList){
    if(!file.type.startsWith('video/')&&!/\.(mp4|m4v|mov|mkv|webm|avi|ts|mpg|mpeg)$/i.test(file.name))continue;
    const id='file:'+file.name+'|'+file.size+'|'+file.lastModified;
    if(files.has(id))continue;
    const meta=fileMetadata(file.name);
    try{files.set(id,{...mediaItem({...meta,local:true}),...extras({added:Date.now()}),id,blob:URL.createObjectURL(file)});added++;}catch{}
  }
  if(added){location.hash='home';render();}
  else alert('No new video files were found.');
}
for(const id of ['bulk-files','bulk-folder'])$('#'+id).onchange=e=>{importVideoFiles(e.target.files);e.target.value='';};
$('#airplay').hidden=typeof video.webkitShowPlaybackTargetPicker!=='function';
$('#airplay').onclick=()=>{try{video.webkitShowPlaybackTargetPicker();}catch{status.textContent='AirPlay is unavailable on this device.';}};

function serviceDialog(title){
  const old=$('#service-dialog');if(old){if(old.open)old.close();old.remove();}
  const dialog=element('dialog','','service-dialog');dialog.id='service-dialog';dialog.setAttribute('aria-label',title);
  const head=element('div','','dialog-head');const close=button('×',()=>{dialog.close();},'quiet circle');close.setAttribute('aria-label','Close');head.append(element('h2',title),close);
  const body=element('div','','service-dialog-body');dialog.append(head,body);document.body.append(dialog);dialog.showModal();return {dialog,body};
}
async function tmdbRequest(path,params={}){
  if(!tmdbKey)throw new Error('Add a TMDB API key in Settings.');
  const url=new URL('https://api.themoviedb.org/3/'+path);
  url.search=new URLSearchParams({...params,language:'en-GB'});
  const options={credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)};
  if(tmdbKey.length>50)options.headers={Authorization:'Bearer '+tmdbKey};else url.searchParams.set('api_key',tmdbKey);
  const response=await fetch(url,options);if(!response.ok)throw new Error('TMDB returned HTTP '+response.status+'. Check your key and connection.');return response.json();
}
function tmdbItem(data,type){
  const image=(path,size)=>path&&path.startsWith('/')?'https://image.tmdb.org/t/p/'+size+path:'';
  return {id:'tmdb:'+type+':'+data.id,kind:'catalog',mediaType:type,catalogOnly:true,title:data.title||data.name||'Untitled',year:(data.release_date||data.first_air_date||'').slice(0,4),description:data.overview||'',poster:image(data.poster_path,'w500'),backdrop:image(data.backdrop_path,'w1280'),rating:data.vote_average?Number(data.vote_average).toFixed(1)+'/10':'',tmdbid:String(data.id)};
}
async function loadTmdbFeatured(force=false){
  if(!tmdbKey||tmdbLoading)return;tmdbLoading=true;tmdbError='';if(force)render();
  const key=tmdbKey;
  try{const [movies,series]=await Promise.all([tmdbRequest('movie/popular'),tmdbRequest('tv/popular')]);if(tmdbKey!==key)return;tmdbFeatured=[...movies.results.slice(0,10).map(x=>tmdbItem(x,'movie')),...series.results.slice(0,10).map(x=>tmdbItem(x,'tv'))].filter(x=>x.poster);}
  catch(e){if(key===tmdbKey)tmdbError=e.message;}finally{tmdbLoading=false;if(document.body.dataset.page==='home')render();}
}
function showTmdbSettings(){
  const d=serviceDialog('TMDB');d.body.append(element('p','Add a personal TMDB API key or read access token to browse artwork and search for movies and series. TMDB does not provide video streams.','muted'));
  const label=element('label','API key or read access token');const input=element('input');input.type='password';input.autocomplete='off';input.value=tmdbKey;label.append(input);
  const msg=element('p','','muted');const save=button('Save and verify',async()=>{const old=tmdbKey;tmdbKey=input.value.trim();if(!tmdbKey){put('tmdbKey','');tmdbFeatured=[];tmdbError='';msg.textContent='TMDB disconnected.';render();return;}save.disabled=true;msg.textContent='Checking TMDB…';try{await tmdbRequest('configuration');put('tmdbKey',tmdbKey);tmdbFeatured=[];tmdbError='';msg.textContent='Connection verified.';loadTmdbFeatured();}catch(e){tmdbKey=old;msg.textContent=e.message;}finally{save.disabled=false;}},'accent');
  d.body.append(label,save,msg);
  const link=element('a','Get a TMDB API key');link.href='https://www.themoviedb.org/settings/api';link.target='_blank';link.rel='noopener noreferrer';d.body.append(link,element('p','This product uses the TMDB API but is not endorsed or certified by TMDB.','service-attribution'));
}
function addCatalogMedia(item){
  const d=$('#service-dialog');if(d?.open)d.close();
  openEditor();
  for(const key of ['title','year','poster','backdrop','description','rating'])if(form.elements[key])form.elements[key].value=item[key]||'';
  if(item.imdbid)form.elements.imdbid.value=item.imdbid;editing={...editing,tmdbid:item.tmdbid};if(!editing.id)delete editing.id;
  if(item.mediaType==='tv'){form.elements.kind.value='episode';form.elements.series.value=item.title;form.elements.title.value='';updateEpisodeFields();}
  form.elements.url.focus();
}
async function showLocalTMDB(item){
  const d=serviceDialog(item.title+' · Metadata');
  const message=element('p','Finding title on TMDB…','muted');d.body.append(message);
  const type=item.kind==='episode'||item.kind==='series'?'tv':'movie';
  try{
    let id=item.tmdbid;
    if(!id&&item.imdbid){const found=await tmdbRequest('find/'+item.imdbid,{external_source:'imdb_id'});id=found[type==='tv'?'tv_results':'movie_results']?.[0]?.id;}
    if(!id){const name=item.series||item.title;const found=await tmdbRequest('search/'+type,{query:name,...(item.year?{[type==='tv'?'first_air_date_year':'year']:item.year}:{})});
      const matches=(found.results||[]).filter(x=>(x.title||x.name||'').trim().toLowerCase()===name.trim().toLowerCase());
      if(matches.length!==1)throw new Error('No unique metadata match; set the IMDb ID in Edit Media.');
      id=matches[0].id;}
    if(!d.dialog.isConnected||!d.dialog.open)return;
    const result=await tmdbRequest(type+'/'+id);
    if(!d.dialog.isConnected||!d.dialog.open)return;
    message.textContent=result.overview||'Metadata supplied by TMDB.';
    await enrichCatalogDetails({...tmdbItem(result,type),imdbid:item.imdbid},d);
  }catch(e){if(d.dialog.isConnected)message.textContent=e.message;}
}
function showCatalogDetails(item){
  const local=groupSeries(allMedia()).find(x=>x.title.trim().toLowerCase()===item.title.trim().toLowerCase()&&(!x.year||!item.year||String(x.year)===item.year));
  if(local){showDetails(local);return;}
  const d=serviceDialog(item.title);const image=element('img');image.src=item.poster||item.backdrop;image.alt='';image.className='service-catalog-poster';
  const actions=element('div','','service-source-actions');const watch=button(savedCatalog.some(x=>x.id===item.id)?'Remove from library':'Add to library',()=>{if(savedCatalog.some(x=>x.id===item.id))savedCatalog=savedCatalog.filter(x=>x.id!==item.id);else savedCatalog.push(item);put('savedCatalog',savedCatalog);watch.textContent=savedCatalog.some(x=>x.id===item.id)?'Remove from library':'Add to library';},'accent');actions.append(button('Play',()=>chooseCatalogStream(item),'accent'),watch,button('Add media',()=>addCatalogMedia(item),'accent'));
  d.body.append(image,element('p',[item.year,item.rating,item.mediaType==='tv'?'Series':'Movie'].filter(Boolean).join(' · '),'muted'),actions,element('p',item.description||'No description available.'));
  if(item.tmdbid&&tmdbKey)enrichCatalogDetails(item,d);
}

function prefToggle(label,key,container){
  const row=element('label','','check');const input=element('input');input.type='checkbox';input.checked=!!servicePrefs[key];input.onchange=()=>{servicePrefs[key]=input.checked;put('servicePrefs',servicePrefs);if(key==='continueWatching')render();};row.append(element('span',label),input);container.append(row);
}
function showHomePrefs(){
  const d=serviceDialog('Home');prefToggle('Continue Watching','continueWatching',d.body);
  d.body.append(button('Appearance',()=>{d.dialog.close();document.querySelector('[data-settings="appearance"]').click();$('#settings').showModal();},'accent'));
}
function showPlayerPrefs(){
  const d=serviceDialog('Video Player');
  const label=element('label','Preferred player');const picker=element('select');picker.append(new Option('Built-in Player','browser'),new Option('VLC (installed app)','vlc'),new Option('Infuse (installed app)','infuse'));picker.value=servicePrefs.preferred;picker.onchange=()=>{servicePrefs.preferred=picker.value;put('servicePrefs',servicePrefs);};label.append(picker);d.body.append(label,element('h3','Gestures'));
  prefToggle('Hold for 2×','hold',d.body);prefToggle('Brightness swipe (left side)','brightness',d.body);prefToggle('Volume swipe (right side)','volume',d.body);
  d.body.append(element('p','Brightness adjusts the video image. On iOS, use the hardware buttons if Safari blocks volume adjustments.','muted'),element('h3','Intro Skipping'));
  prefToggle('Show Skip Intro and Recap','intro',d.body);
  d.body.append(element('p','IntroDB supplies timings for titles with an IMDb ID, where available. Scene timing may differ by release. Contains data from IntroDB (introdb.app), available under the ODbL.','muted'),button('More playback preferences',()=>{d.dialog.close();document.querySelector('[data-settings="playback"]').click();$('#settings').showModal();},'accent'));
}
function externalPlayer(item,app){
  if(!item?.url||item.blob){alert('External playback needs an HTTPS source URL.');return;}
  let url;try{url=secureURL(item.url).href;}catch{alert('This source cannot be opened externally.');return;}
  const schemes={vlc:'vlc-x-callback://x-callback-url/stream?url=',infuse:'infuse://x-callback-url/play?url='};
  if(!schemes[app])return;
  if(confirm('Open this media URL in '+(app==='vlc'?'VLC':'Infuse')+'? The app must be installed.'))location.href=schemes[app]+encodeURIComponent(url);
}
function updateMilestones(){
  if(!active||!player.open)return;
  const now=video.currentTime,valid=Number.isFinite(video.duration)&&video.duration>0;
  const skip=servicePrefs.intro&&valid&&!scrubbing&&[segments?.recap,segments?.intro].find(x=>x&&Number.isFinite(x.start_sec)&&Number.isFinite(x.end_sec)&&now>=x.start_sec&&now<x.end_sec&&x.end_sec<video.duration);
  const btn=$('#skip-segment');if(skip&&btn.hidden)revealControls();btn.hidden=!skip;
  if(skip){btn.textContent=skip===segments.recap?'Skip Recap':'Skip Intro';btn.onclick=()=>{video.currentTime=skip.end_sec;btn.hidden=true;revealControls();};}
  const next=nextEpisode(active),outro=segments?.outro;
  const offers=next&&valid&&(video.ended||(Number.isFinite(outro?.start_sec)&&now>=outro.start_sec)||video.duration-now<=Math.min(30,video.duration*.05));
  if(offers&&$('#next-episode').hidden)revealControls();$('#next-episode').hidden=!next;$('#next-episode').textContent=offers?'Up Next':'Next episode';
  $('#post-credits').hidden=!(segments?.post_credits&&valid&&outro?.start_sec<=now&&now<segments.post_credits.start_sec);
}
function showPlaybackFailure(msg){
  $('#failure-message').textContent=msg;$('#player-failure').hidden=false;revealControls();
}
$('#retry-playback').onclick=()=>{const item=active;if(!item)return;$('#player-failure').hidden=true;play(item);};
$('#change-stream').onclick=()=>{const item=active;player.close();if(item)setTimeout(()=>chooseStream(item),0);};
function showTrackingPrefs(){const d=serviceDialog('Tracking');d.body.append(button('Watch history',()=>{d.dialog.close();$('#settings').close();location.hash='history';},'quiet'),button('Watchlist',()=>{d.dialog.close();$('#settings').close();location.hash='watchlist';},'quiet'),element('h3','External tracking'),element('p','Trakt and SIMKL account synchronization require authorized OAuth applications and are not connected in this web preview. Watch progress is saved locally.','muted'));}
function showAddons(){
  const d=serviceDialog('Add-ons');d.body.append(element('p','Connect your own authorized HTTPS add-on manifest. Only direct browser-compatible streams are supported. No torrents or content are bundled.','muted'));
  const label=element('label','Manifest URL');const input=element('input');input.type='url';input.placeholder='https://your-provider/manifest.json';label.append(input);
  const msg=element('p','','muted');const preview=button('Preview',async()=>{preview.disabled=true;msg.textContent='Reading add-on manifest…';try{const addon=await addonManifest(input.value);const area=element('div','','service-source-card');area.append(element('h3',addon.name),element('p',addon.description),element('p','Version '+addon.version+' · '+addon.types.join(', ')));const install=button('Install add-on',()=>{addons=addons.filter(x=>x.id!==addon.id);addons.push(addon);put('mediaAddons',addons);loadAddonCatalogs();showAddons();},'accent');area.append(install);msg.replaceChildren(area);}catch(e){msg.textContent=e.message+' Check the URL and CORS support.';}finally{preview.disabled=false;}},'accent');
  d.body.append(label,preview,msg,element('h3','Installed · '+addons.length));
  for(const addon of addons){const row=element('div','','service-source-card');row.append(element('h3',addon.name),element('p',addon.description),element('p','Version '+addon.version),button('Remove',()=>{if(confirm('Remove '+addon.name+'?')){addons=addons.filter(x=>x.id!==addon.id);put('mediaAddons',addons);loadAddonCatalogs();showAddons();}},'quiet'));d.body.append(row);}
  if(!addons.length)d.body.append(element('p','No add-ons installed.','muted'));
}
async function loadAddonCatalogs(){
  const snapshot=addons.slice();
  const results=await Promise.allSettled(snapshot.flatMap(a=>a.catalogs.filter(c=>c.type&&c.id&&(!Array.isArray(c.extra)||!c.extra.some(x=>x.isRequired))).slice(0,5).map(async c=>{
    const response=await requestJSON(addonResource(a,'catalog',c.type,c.id));const items=(response.metas||[]).slice(0,24).map(m=>{
      let poster='',backdrop='';try{poster=secureURL(m.poster).href;}catch{}try{backdrop=secureURL(m.background).href;}catch{}
      return {id:'addon:'+a.id+':'+m.id,addonID:m.id,kind:'catalog',mediaType:m.type==='series'?'tv':'movie',catalogOnly:true,title:String(m.name||'Untitled'),description:String(m.description||''),poster,backdrop,imdbid:/^tt\d+$/.test(m.id)?m.id:'',year:String(m.releaseInfo||'').slice(0,4)};
    });return {title:c.name||a.name,items};
  })));
  if(JSON.stringify(snapshot)!==JSON.stringify(addons))return;
  catalogItems=results.filter(x=>x.status==='fulfilled').map(x=>x.value);if(document.body.dataset.page==='home')render();
}
function streamID(item){return (item.addonID&&item.kind==='episode'&&!String(item.addonID).endsWith(':'+item.season+':'+item.episode)?item.addonID+':'+item.season+':'+item.episode:item.addonID)||(item.imdbid?(item.kind==='episode'?item.imdbid+':'+item.season+':'+item.episode:item.imdbid):'');}
function sourceCard(container,source,item,downloadOnly){
  const row=element('div','','service-source-card');row.append(element('h3',source.title||item.title),element('p',source.description||source.provider||'Direct media'));
  const actions=element('div','','service-source-actions');
  const resolved={...item,catalogOnly:false,kind:item.kind==='catalog'?'movie':item.kind,url:source.url,sources:source.adaptive?item.sources:[],subtitle:source.subtitles?.[0]?.url||item.subtitle};
  if(!downloadOnly)actions.append(button('Play',()=>{const d=$('#service-dialog');d?.close();if(servicePrefs.preferred!=='browser'&&!resolved.blob){externalPlayer(resolved,servicePrefs.preferred);}else {if(item.catalogOnly&&!saved.some(x=>x.id===resolved.id)){saved.push({...resolved,added:Date.now()});put('library',saved);}play(resolved);}},'accent'));
  if(!resolved.blob&&!/\.m3u8(?:$|\?)/i.test(source.url||''))actions.append(button('Download',()=>{startDownload(resolved).catch(()=>{});},'accent'));
  else if(downloadOnly)actions.append(element('p','HLS or session-only files are not supported for this offline download.','muted'));
  if(!downloadOnly&&!resolved.blob)actions.append(button('VLC',()=>externalPlayer(resolved,'vlc'),'quiet'));
  row.append(actions);container.append(row);
}
async function chooseCatalogStream(item){
  if(item.mediaType==='tv'&&item.kind!=='episode'){const d=serviceDialog(item.title);const s=element('input'),e=element('input');s.type=e.type='number';s.min='1';e.min='1';s.value='1';e.value='1';const sl=element('label','Season');sl.append(s);const el=element('label','Episode');el.append(e);d.body.append(sl,el,button('Choose a stream',()=>{const season=Number(s.value),episode=Number(e.value);if(!Number.isInteger(season)||season<1||!Number.isInteger(episode)||episode<1)return;chooseStream({...item,kind:'episode',series:item.title,title:'Episode '+episode,season,episode,id:item.id+':'+season+':'+episode,addonID:item.addonID?item.addonID+':'+season+':'+episode:undefined});},'accent'));return;}
  chooseStream(item);
}
async function chooseStream(item,downloadOnly=false){
  const d=serviceDialog(downloadOnly?'Choose a download':'Choose a stream');d.body.append(element('h3',item.series?item.series+' · S'+item.season+' E'+item.episode:item.title));
  const search=element('input');search.type='search';search.placeholder='Filter sources';search.setAttribute('aria-label','Filter sources');d.body.append(search);
  const list=element('div','','service-source-list');const message=element('p','','muted');d.body.append(message,list);
  const local=[];if(!item.catalogOnly&&(item.url||item.blob))local.push({url:item.url||item.blob,title:'Auto · Best available quality',description:metadata(item),adaptive:true});
  if(!item.catalogOnly)for(const [i,s] of (item.sources||[]).entries())if(s.url&&s.url!==item.url)local.push({url:s.url,title:'Source '+(i+1),description:s.video?.height?resolutionLabel(s.video.height,s.video.width):'Direct media'});
  let results=local.slice();
  const renderList=()=>{list.replaceChildren();const q=search.value.toLowerCase();results.filter(x=>(x.title+' '+x.description+' '+(x.provider||'')).toLowerCase().includes(q)).forEach(x=>sourceCard(list,x,item,downloadOnly));};search.oninput=renderList;renderList();
  let cid=streamID(item);
  if(!cid&&item.tmdbid&&tmdbKey){try{const details=await tmdbRequest((item.mediaType==='tv'||item.kind==='episode'?'tv':'movie')+'/'+item.tmdbid+'/external_ids');if(details.imdb_id){item={...item,imdbid:details.imdb_id};cid=streamID(item);}}catch{}}
  if(!d.dialog.open||!d.dialog.isConnected)return;
  const type=item.kind==='episode'||item.mediaType==='tv'?'series':'movie';
  const providers=cid?addons.filter(a=>supportsResource(a,'stream',type,cid)):[];
  if(providers.length){message.textContent='Searching installed add-ons…';const settled=await Promise.allSettled(providers.map(a=>addonStreams(a,type,cid)));if(!d.dialog.open||!d.dialog.isConnected)return;results.push(...settled.filter(x=>x.status==='fulfilled').flatMap(x=>x.value));message.textContent=settled.some(x=>x.status==='rejected')?'Some add-ons could not be reached. Direct HTTPS sources are shown.':'';renderList();}
  if(!results.length){message.textContent='No compatible sources. Connect your authorized add-on or add a direct media URL.';d.body.append(button('Add media',()=>addCatalogMedia(item),'accent'),button('Manage add-ons',showAddons,'quiet'));}
}
async function enrichCatalogDetails(item,d){
  try{
    const result=await tmdbRequest(item.mediaType+'/'+item.tmdbid,{append_to_response:'credits,recommendations,external_ids'});
    if(!d.dialog.isConnected||!d.dialog.open)return;
    item.imdbid=result.imdb_id||result.external_ids?.imdb_id||item.imdbid;
    if(result.genres?.length)d.body.append(element('p',result.genres.map(x=>x.name).join(' · '),'muted'));
    if(result.credits?.cast?.length){d.body.append(element('h3','Cast'));const rail=element('div','','cast-rail');for(const c of result.credits.cast.slice(0,15)){const b=button('' ,()=>showPerson(c.id,c.name),'cast-person');const avatar=element('span',c.name[0],'cast-avatar');if(c.profile_path){const img=element('img');img.src='https://image.tmdb.org/t/p/w185'+c.profile_path;img.alt='';avatar.append(img);}b.append(avatar,element('strong',c.name),element('p',c.character||'','muted'));rail.append(b);}d.body.append(rail);}
    if(item.mediaType==='tv'&&result.seasons?.length){d.body.append(element('h3','Episodes'));const season=element('select');for(const a of result.seasons.filter(x=>x.season_number>0))season.append(new Option(a.name,a.season_number));const episodes=element('div','','service-source-list');const refresh=async()=>{episodes.textContent='Loading episodes…';const n=Number(season.value);try{const data=await tmdbRequest('tv/'+item.tmdbid+'/season/'+n);if(!episodes.isConnected||Number(season.value)!==n)return;episodes.replaceChildren();for(const ep of data.episodes||[]){const b=button('',()=>chooseStream({...item,kind:'episode',series:item.title,title:ep.name,season:n,episode:ep.episode_number,id:item.id+':'+n+':'+ep.episode_number}),'service-episode');if(ep.still_path){const img=element('img');img.src='https://image.tmdb.org/t/p/w300'+ep.still_path;img.alt='';b.append(img);}b.append(element('span',ep.episode_number+'. '+ep.name),icon('play'));episodes.append(b);}}catch(e){episodes.textContent=e.message;}};season.onchange=refresh;d.body.append(season,episodes);refresh();}
    if(result.recommendations?.results?.length){d.body.append(shelf('Related titles',result.recommendations.results.slice(0,12).map(x=>tmdbItem(x,item.mediaType))));}
  }catch(e){if(d.dialog.isConnected)d.body.append(element('p','Additional metadata unavailable: '+e.message,'muted'));}
}
async function showPerson(id,name){const d=serviceDialog(name);d.body.append(element('p','Loading filmography…','muted'));try{const p=await tmdbRequest('person/'+id,{append_to_response:'combined_credits'});if(!d.dialog.isConnected)return;d.body.replaceChildren(element('p',p.biography||''));const works=(p.combined_credits?.cast||[]).filter(x=>x.poster_path&&['movie','tv'].includes(x.media_type)).sort((a,b)=>(b.popularity||0)-(a.popularity||0)).slice(0,30);d.body.append(shelf('Filmography',works.map(x=>tmdbItem(x,x.media_type)),'No titles found.'));}catch(e){d.body.textContent=e.message;}}
function showSubdlSettings(){
  const d=serviceDialog('SubDL');const label=element('label','API key');const input=element('input');input.type='password';input.value=subdlKey;input.autocomplete='off';label.append(input);const lang=languagePicker();const msg=element('p','','muted');d.body.append(element('p','Search and fetch subtitles directly from SubDL using your own key.','muted'),label,lang,button('Save',()=>{subdlKey=input.value.trim();put('subdlKey',subdlKey);msg.textContent=subdlKey?'Key saved on this device.':'Key removed.';},'accent'),msg);
}
function languagePicker(){const label=element('label','Subtitle language');const select=element('select');for(const [code,name] of [['EN','English'],['AR','Arabic'],['UR','Urdu'],['HI','Hindi'],['ES','Spanish'],['FR','French'],['DE','German'],['NL','Dutch'],['IT','Italian'],['PT','Portuguese'],['TR','Turkish'],['FA','Persian'],['ZH','Chinese'],['JA','Japanese'],['KO','Korean']])select.append(new Option(name,code));select.value=subdlLanguage;select.onchange=()=>{subdlLanguage=select.value;put('subdlLanguage',subdlLanguage);};label.append(select);return label;}
function showSubdlSearch(){
  const item=active;if(!item)return;const d=serviceDialog('SubDL');
  if(!subdlKey){d.body.append(element('p','Add your SubDL API key first.','muted'),button('Configure SubDL',showSubdlSettings,'accent'));return;}
  const lang=languagePicker();const results=element('div','','service-source-list');const run=async()=>{results.textContent='Searching…';try{const list=await findSubtitles(subdlKey,item,subdlLanguage);if(!d.dialog.isConnected||!d.dialog.open)return;results.replaceChildren();if(!list.length)results.textContent='No subtitles found.';for(const entry of list){const row=element('div','','service-source-card');row.append(element('h3',entry.release_name||entry.name||'Subtitle'),element('p',subdlLanguage+' · SubDL'));row.append(button('Load subtitle',async()=>{try{const text=await subtitleText(entry,item);if(active!==item)return;installSubtitle(text,entry.release_name||'SubDL');d.dialog.close();$('#playback-options').hidden=true;$('#tracks').hidden=true;revealControls();}catch(e){row.append(element('p',e.message,'error'));}},'accent'));results.append(row);}}catch(e){results.textContent=e.message+' Check the key and CORS support.';}};d.body.append(element('h3',item.title),lang,button('Search',run,'accent'),results);run();
}
$('#fetch-subtitles').onclick=showSubdlSearch;
async function refreshDownloads(){
  try{const list=await offlineList();for(const r of offlineRecords)if(r.objectURL)URL.revokeObjectURL(r.objectURL);offlineRecords=list.map(r=>({...r,objectURL:URL.createObjectURL(r.blob)}));}catch{}
  if(document.body.dataset.page==='downloads')render();
}
function renderDownloads(){
  const head=element('div','','service-page-head');head.append(element('h1','Downloads','page-title'),button('Import video',()=>$('#bulk-files').click(),'quiet'));main.append(head,listTabs('downloads'));
  if(transfer){const row=element('section','','service-download-row');row.append(element('strong',transfer.item.title),element('p',transfer.message,'muted'));const bar=element('progress');bar.max=100;if(transfer.total)bar.value=transfer.loaded/transfer.total*100;row.append(bar,button('Cancel',()=>transfer?.controller.abort(),'quiet'));main.append(row);}
  if(!offlineRecords.length)main.append(element('p','No offline videos. Use Download from a title’s source picker.','muted'));
  for(const rec of offlineRecords){const row=element('section','','service-download-row');row.append(element('strong',rec.item.title),element('p',(rec.blob.size/1024/1024).toFixed(1)+' MB · On device','muted'));const controls=element('div','','service-source-actions');controls.append(button('Play',()=>play({...rec.item,blob:rec.objectURL}),'accent'),button('Remove download',async()=>{if(confirm('Remove this offline copy?')){await offlineRemove(rec.id);await refreshDownloads();}},'quiet'));row.append(controls);main.append(row);}
  main.append(element('p','Downloads store direct video files locally in this browser, subject to storage limits. Keep this page open while downloading. HLS and Usenet downloads require different handling.','muted'));
}
async function startDownload(item){
  if(transfer){alert('A download is already running.');return;}
  if(offlineRecords.some(x=>x.id===item.id)){alert('Already downloaded.');return;}
  if(!item.url||/\.m3u8(?:$|\?)/i.test(item.url)){alert('Choose a direct video file, not HLS.');return;}
  const d=$('#service-dialog');d?.close();if($('#settings').open)$('#settings').close();const controller=new AbortController();transfer={item,controller,message:'Preparing download…',loaded:0,total:0,lastRender:0};location.hash='downloads';render();
  let failure='';try{
    await navigator.storage?.persist?.().catch(()=>false);
    const blob=await downloadFile(item.url,controller.signal,(loaded,total)=>{if(!transfer)return;transfer.loaded=loaded;transfer.total=total;transfer.message=(loaded/1024/1024).toFixed(1)+' MB'+(total?' / '+(total/1024/1024).toFixed(1)+' MB':'');if(document.body.dataset.page==='downloads'&&Date.now()-transfer.lastRender>=250){transfer.lastRender=Date.now();render();}});
    if(controller.signal.aborted)return;
    const {blob:ignored,...meta}=item;await offlineSave({id:item.id,item:meta,blob});await refreshDownloads();
  }catch(e){failure=controller.signal.aborted?'Download cancelled.':e.message+' Check CORS and available storage.';}finally{transfer=null;if(document.body.dataset.page==='downloads')render();if(failure)alert(failure);}
}
refreshDownloads();
if(addons.length)loadAddonCatalogs();

for(const [id,fn] of [['manage-addons',showAddons],['manage-tmdb',showTmdbSettings],['manage-subdl',showSubdlSettings],['manage-gestures',showPlayerPrefs],['manage-home',showHomePrefs],['manage-tracking',showTrackingPrefs]])$('#'+id).onclick=fn;
$('#manage-downloads').onclick=()=>{$('#settings').close();location.hash='downloads';};
$('#choose-stream').onclick=()=>{const item=active;player.close();if(item)setTimeout(()=>chooseStream(item),0);};
$('#open-vlc').onclick=()=>externalPlayer(active,'vlc');
$('#open-infuse').onclick=()=>externalPlayer(active,'infuse');
$('#discover-tmdb').onclick=()=>{if(tmdbKey){$('#settings').close();location.hash='home';loadTmdbFeatured(true);}else showTmdbSettings();};
if(tmdbKey)loadTmdbFeatured();
