// FramePlay browser service adapters. No third-party credentials leave the browser
// except in requests to the service selected by the user.
export async function requestJSON(url, options = {}) {
  const r = await fetch(url, { credentials:'omit', referrerPolicy:'no-referrer', signal:AbortSignal.timeout(15000), ...options });
  if (!r.ok) throw new Error('Service returned HTTP '+r.status);
  return r.json();
}
export function secureURL(value, base) {
  const u = new URL(value, base);
  if (u.protocol !== 'https:' || u.username || u.password) throw new Error('Use an HTTPS URL without embedded credentials.');
  return u;
}
export async function addonManifest(value) {
  const url = secureURL(value.trim().replace(/^stremio:\/\//i,'https://'));
  if (!url.pathname.endsWith('/manifest.json')) throw new Error('Enter the complete manifest.json address.');
  const data = await requestJSON(url);
  if (typeof data.id !== 'string' || typeof data.name !== 'string' || !Array.isArray(data.resources)) throw new Error('Invalid add-on manifest.');
  return {url:url.href,id:data.id,name:data.name.slice(0,120),version:String(data.version||''),description:String(data.description||'').slice(0,500),resources:data.resources,types:data.types||[],idPrefixes:data.idPrefixes||[],catalogs:Array.isArray(data.catalogs)?data.catalogs.slice(0,30):[]};
}
export function addonResource(addon,resource,type,id){
  const url = secureURL(addon.url);
  url.pathname=url.pathname.slice(0,-'manifest.json'.length)+resource+'/'+encodeURIComponent(type)+'/'+encodeURIComponent(id)+'.json';
  return url.href;
}
export function supportsResource(addon,resource,type,id=''){
  if(addon.types?.length&&!addon.types.includes(type))return false;
  return addon.resources.some(r=>{if(typeof r==='string')return r===resource&&(!id||!addon.idPrefixes?.length||addon.idPrefixes.some(p=>id.startsWith(p)));
    return r.name===resource&&(!r.types?.length||r.types.includes(type))&&(!id||!(r.idPrefixes||addon.idPrefixes)?.length||(r.idPrefixes||addon.idPrefixes).some(p=>id.startsWith(p)));});
}
export async function addonStreams(addon,type,id) {
  const data=await requestJSON(addonResource(addon,'stream',type,id));
  return (Array.isArray(data.streams)?data.streams:[]).slice(0,80).flatMap(s=>{
    try {if(!s.url||s.infoHash||s.behaviorHints?.notWebReady||s.behaviorHints?.proxyHeaders)return [];
      const url=secureURL(s.url).href;return [{url,title:String(s.name||s.title||addon.name),description:String(s.description||s.title||'Direct HTTPS stream').slice(0,600),provider:addon.name,subtitles:Array.isArray(s.subtitles)?s.subtitles.filter(x=>x.url).slice(0,20):[]}];}
    catch{return [];}
  });
}
export async function introSegments(item){
  if (!/^tt\d+$/.test(item.imdbid||'')) return null;
  const u=new URL('https://api.introdb.app/segments');
  u.searchParams.set('imdb_id',item.imdbid);
  if(item.kind==='episode'){u.searchParams.set('season',item.season);u.searchParams.set('episode',item.episode);}
  else u.searchParams.set('is_movie','true');
  return requestJSON(u);
}
export async function findSubtitles(key,item,language){
  const url=new URL('https://api.subdl.com/api/v1/subtitles');
  url.search=new URLSearchParams({api_key:key,type:item.kind==='episode'?'tv':'movie',languages:language,unpack:'1'});
  if(item.imdbid)url.searchParams.set('imdb_id',item.imdbid);
  else if(item.tmdbid)url.searchParams.set('tmdb_id',item.tmdbid);
  else url.searchParams.set('film_name',item.series||item.title);
  if(item.kind==='episode'){url.searchParams.set('season_number',item.season);url.searchParams.set('episode_number',item.episode);}
  const data=await requestJSON(url);
  if(data.status===false)throw new Error('SubDL could not complete the search. Check your API key.');
  return (data.subtitles||[]).slice(0,60);
}
export async function subtitleText(entry,item){
  const url=secureURL(entry.url,'https://dl.subdl.com');
  if(!['dl.subdl.com','api.subdl.com','subdl.com'].includes(url.hostname))throw new Error('Unrecognized subtitle download host.');
  const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw new Error('Subtitle download failed.');
  const buffer=await response.arrayBuffer();
  if(buffer.byteLength>8*1024*1024)throw new Error('Subtitle archive too large.');
  const bytes=new Uint8Array(buffer),dv=new DataView(buffer);
  if(bytes[0]!==80||bytes[1]!==75)return new TextDecoder().decode(buffer);
  // Use the ZIP central directory (supports archives using data descriptors).
  let eocd=-1;for(let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--){if(dv.getUint32(p,true)===0x06054b50){eocd=p;break;}}
  if(eocd<0)throw new Error('Invalid subtitle archive.');
  let pos=dv.getUint32(eocd+16,true),count=dv.getUint16(eocd+10,true);
  const candidates=[];
  for(let i=0;i<count&&pos+46<=bytes.length;i++){
    if(dv.getUint32(pos,true)!==0x02014b50)break;
    const method=dv.getUint16(pos+10,true),size=dv.getUint32(pos+20,true),unpacked=dv.getUint32(pos+24,true),n=dv.getUint16(pos+28,true),extra=dv.getUint16(pos+30,true),comment=dv.getUint16(pos+32,true),offset=dv.getUint32(pos+42,true);
    const name=new TextDecoder().decode(bytes.slice(pos+46,pos+46+n));pos+=46+n+extra+comment;
    if(!/\.(srt|vtt)$/i.test(name)||unpacked>5*1024*1024||offset+30>bytes.length)continue;
    const start=offset+30+dv.getUint16(offset+26,true)+dv.getUint16(offset+28,true);
    if(start+size>bytes.length)continue;
    if(method===0||method===8)candidates.push({name,start,size,method});
  }
  if(!candidates.length)throw new Error('No supported SRT or VTT file in the archive.');
  let chosen=candidates[0];
  if(candidates.length>1){
    const pattern=item?.kind==='episode'?new RegExp('s0*'+item.season+'e0*'+item.episode+'(?![0-9])','i'):null;
    const exact=pattern?candidates.filter(x=>pattern.test(x.name)):[];
    if(exact.length!==1)throw new Error('Multiple subtitle files. Open the archive in Files and load the matching subtitle manually.');
    chosen=exact[0];
  }
  let data=bytes.slice(chosen.start,chosen.start+chosen.size);
  if(chosen.method===8){
    if(!('DecompressionStream' in self))throw new Error('ZIP extraction is unsupported in this browser. Open the archive in Files.');
    const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const chunks=[];let length=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>5*1024*1024)throw new Error('Subtitle too large.');chunks.push(value);}}
    finally{await reader.cancel().catch(()=>{});}
    data=new Uint8Array(await new Blob(chunks).arrayBuffer());
  }
  if(data.length>5*1024*1024)throw new Error('Subtitle too large.');
  return new TextDecoder().decode(data);
}
let database;
function db(){return database||=new Promise((resolve,reject)=>{const r=indexedDB.open('frameplay-offline',1);r.onupgradeneeded=()=>r.result.createObjectStore('videos',{keyPath:'id'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function transact(mode,work){const d=await db();return new Promise((resolve,reject)=>{const t=d.transaction('videos',mode),r=work(t.objectStore('videos'));t.oncomplete=()=>resolve(r.result);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||new Error('Storage transaction cancelled'));});}
export const offlineList=()=>transact('readonly',s=>s.getAll());
export const offlineSave=record=>transact('readwrite',s=>s.put(record));
export const offlineRemove=id=>transact('readwrite',s=>s.delete(id));
export async function downloadFile(url,signal,progress,maxBytes=512*1024*1024){
  const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal});
  if(!r.ok)throw new Error('Download returned HTTP '+r.status);
  const type=(r.headers.get('content-type')||'').split(';')[0];
  if(!type.startsWith('video/')&&!['application/octet-stream','application/mp4',''].includes(type))throw new Error('This download is not a direct video file.');
  const total=Number(r.headers.get('content-length'))||0;
  if(total>maxBytes)throw new Error('This video exceeds the browser download limit.');
  const reader=r.body.getReader(),chunks=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes)throw new Error('Browser download limit reached. Use the native app for large files.');chunks.push(value);progress(size,total);}}
  finally{await reader.cancel().catch(()=>{});}
  return new Blob(chunks,{type:type.startsWith('video/')?type:'video/mp4'});
}
