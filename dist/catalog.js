import { httpsUrl } from './library.js';
const str = (value, max=200) => String(value ?? '').trim().slice(0,max);
const list = value => Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
const safeImage = value => { try { return httpsUrl(value); } catch { return ''; } };
export function extras(input) {
  const genres = [...new Set(list(input.genres).map(g => str(g?.name ?? g,80)).filter(Boolean))].slice(0,20);
  const cast = list(input.cast).map(person => typeof person === 'string' ? {name:str(person), role:'',photo:''} :
    {name:str(person?.name),role:str(person?.role ?? person?.character),photo:safeImage(person?.photo)}).filter(x=>x.name).slice(0,40);
  const chapters = Array.isArray(input.chapters) ? input.chapters.map(c=>({time:Number(c?.time),title:str(c?.title)})).filter(c=>Number.isFinite(c.time)&&c.time>=0&&c.title).sort((a,b)=>a.time-b.time).slice(0,100) : [];
  return {genres,cast,chapters,runtime:Math.max(0, Math.min(10000, Number(input.runtime)||0)),
    certification:str(input.certification,30), rating:str(input.rating,60), imdbid:/^tt\d+$/.test(input.imdbid) ? input.imdbid : '',
    tmdbid:str(input.tmdbid,20), metadataProvider:str(input.metadataProvider,40), metadataUpdated:Number(input.metadataUpdated)||0, added:Number(input.added)||0};
}
export function groupSeries(items) {
  const groups=new Map(), movies=[];
  for (const x of items) {
    if(x.kind!=='episode') { movies.push(x); continue; }
    const key=(x.series||x.title).trim().toLowerCase();
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(x);
  }
  return [...movies,...Array.from(groups,([key, episodes])=>{
    episodes.sort((a,b)=>a.season-b.season||a.episode-b.episode);
    const first=episodes.find(x=>x.poster)||episodes[0];
    return {...first,id:'series:'+key,kind:'series',title:first.series,seriesItems:episodes,
      added:Math.max(...episodes.map(x=>x.added||0)),genres:[...new Set(episodes.flatMap(x=>x.genres||[]))],
      label:new Set(episodes.map(x=>x.season)).size+' seasons · '+episodes.length+' episodes'};
  })];
}
export function matches(item, query) {
  const text=[item.title,item.series,item.year,item.description,...(item.genres||[]),...(item.cast||[]).map(x=>x.name),...(item.seriesItems||[]).map(x=>x.title)].join(' ').toLowerCase();
  return query.trim().toLowerCase().split(/\s+/).every(word=>text.includes(word));
}
export function fileMetadata(name) {
  const cleaned=name.replace(/\.[^.]+$/,'').replace(/[._]+/g,' ').trim();
  const episode=cleaned.match(/^(.*?)\s+S(\d{1,3})E(\d{1,4})\b\s*(.*)/i);
  const trimQuality=s=>s.replace(/\b(?:2160p|1080p|720p|480p|4k|web[ -]?dl|bluray|hdr10|hevc|x264|x265)\b.*$/i,'').replace(/[ -]+$/,'').trim();
  if(episode) return {kind:'episode',series:episode[1].trim(),season:Number(episode[2]),episode:Number(episode[3]),title:trimQuality(episode[4])||'Episode '+Number(episode[3])};
  const match=cleaned.match(/^(.*?)\s*\(?((?:19|20)\d{2})\)?(?:\s|$)/);
  return {kind:'movie',title:match?match[1].trim()||cleaned:trimQuality(cleaned)||cleaned,year:match?.[2]||''};
}
export async function mdbRequest(key, params) {
  const url=new URL('https://mdblist.com/api/');
  url.search=new URLSearchParams({apikey:key,...params});
  let response;
  try { response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)}); } catch { throw new Error('Cannot reach MDBList. Check the connection and browser cross-origin access.'); }
  if(!response.ok) throw new Error('MDBList returned HTTP '+response.status+'. Check your key or request limit.');
  const data=await response.json();
  if(data.response===false || data.error) throw new Error('MDBList could not find this title or validate the API key.');
  return data;
}
export function mdbMetadata(data) {
  const rating=Array.isArray(data.ratings) ? data.ratings.find(r=>r.source==='imdb' && typeof r.value==='number') : null;
  return {title:str(data.title),year:str(data.year,4),poster:safeImage(data.poster),backdrop:safeImage(data.backdrop),description:str(data.description,1500),
    ...extras({...data,rating:rating?'IMDb '+rating.value+'/10':'',metadataProvider:'MDBList',metadataUpdated:Date.now()})};
}
