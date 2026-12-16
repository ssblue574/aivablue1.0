// Use only trusted main content. A delayed cron or a completed intake workflow
// can wake a due check. The current Beijing date always determines its target.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';

const minutes={scan:Array.from({length:12},(_,i)=>120*i+3),
  reserve:[8*60+26,12*60+26,16*60+26,18*60+26,20*60+8,23*60+19]};
const stamp=ms=>new Date(ms+28800000).toISOString().slice(0,10);

// Concurrent GitHub runs can replace a pending push with an intake signal.
// Compare only trusted code/configuration, not the changing commit SHA.
export async function evidenceVersion(kind){
  if(!Object.hasOwn(minutes,kind))throw Error('unknown kind');
  const shared=['editorial-cadence','editorial-policy','open-demo','demo-package','fetch-cover'];
  const extra=kind==='scan'?['global-scan','demo-scan','source-fallbacks','product-brief','product-pages','brand-catalogue','merchant-prices']:
    ['rehearse-reserve','stage-reserve','gate-inbox','inbox-validation','merge-inbox',
      'editorial-image','verify-content','product-release','product-image-policy','runner-product-cover'];
  if(kind==='scan')extra.push('receive-drafts','stage-reserve','inbox-validation','../copy-of-hardwaremind-ai---global-decision-platform (3)/data/editorialMix');
  const config=kind==='scan'?['global-sources','official-feeds','queue-sources']:['capacity'];
  const h=createHash('sha256');
  for(const file of [...shared,...extra].map(s=>s+'.mjs').concat(config.map(s=>'../data/config/'+s+'.json'))){
    h.update(file).update('\0').update(await fs.readFile(new URL(file,import.meta.url))).update('\0');
  }
  return h.digest('hex');
}

// A fresh batch that could fill a shortfall gets another chance before the
// next window, at most once every 90 minutes. The rehearsal itself is full.
export function untestedReserve(last,paths){
  if(!last?.hashes||!last?.counts||!Array.isArray(paths))return false;
  const seen=new Set([...(last.skipped||[]).map(x=>x.file),...Object.keys(last.hashes).map(id=>id+'.json')]);
  return paths.some(({file,channel,target})=>/^[a-z0-9][a-z0-9_-]+\.json$/.test(file)&&!seen.has(file)&&
    ['flash','product','intel','classic','startup'].includes(channel)&&Number.isInteger(target)&&
    Number.isInteger(last.counts[channel]?.passed)&&last.counts[channel].passed<target);
}
async function reserveAdditions(root,day,last){
  if(!last?.hashes||last.day!==day)return [];
  const dir=path.join(root,'reserve',day);
  for(const p of [root,path.dirname(dir),dir]){
    const state=await fs.lstat(p).catch(e=>{if(e.code!=='ENOENT')throw e;return null});
    if(!state)return [];
    if(!state.isDirectory())throw Error('备稿目录异常');
  }
  const files=await fs.readdir(dir,{withFileTypes:true}).catch(e=>{if(e.code!=='ENOENT')throw e;return []});
  const cfg=JSON.parse(await fs.readFile(path.join(root,'../config/capacity.json'),'utf8'));
  const rows=[];
  for(const f of files){
    if(!f.isFile()||!/^[a-z0-9][a-z0-9_-]+\.json$/.test(f.name)||Object.hasOwn(last.hashes,f.name.slice(0,-5)))continue;
    const filename=path.join(dir,f.name);
    if((await fs.lstat(filename)).size>256*1024)continue;
    try{
      const {channel,id}=JSON.parse(await fs.readFile(filename,'utf8'));
      if(f.name!==id+'.json')continue;
      rows.push({file:f.name,channel,target:cfg.daily?.[channel]});
    }catch(e){if(!(e instanceof SyntaxError))throw e}
  }
  return rows;
}
export function dueWindow(kind,now,last={},reason='workflow_run',version,paths){
  if(!Object.hasOwn(minutes,kind)||!Number.isFinite(now))throw Error('unknown cadence or timestamp');
  const day=stamp(now),midnight=Date.parse(day+'T00:00:00+08:00');
  const target=kind==='scan'?day:stamp(now+86400000);
  const minute=minutes[kind].filter(x=>midnight+x*60000<=now).at(-1);
  const start=minute===undefined?null:midnight+minute*60000;
  const previous=Date.parse(last?.checkedAt);
  const verified=last?.day===target&&Number.isFinite(previous)&&previous<=now&&
    (kind==='scan'?last.parsed+last.publisher+last.index>0:!!(last.counts&&last.hashes));
  const changed=verified&&version&&last.evidenceVersion!==version;
  const arrival=kind==='reserve'&&verified&&reason==='workflow_run'&&now-previous>=90*60000&&
    untestedReserve(last,paths);
  const forced=reason==='push'||reason==='workflow_dispatch'||!!changed||arrival;
  // An off-schedule code check immediately before a slot also covers that slot,
  // so that newly validated images are not fetched again within minutes.
  const fresh=verified&&now-previous<30*60000;
  const due=start!==null&&(!verified||previous<start&&!fresh);
  return {kind,target,start:start===null?null:new Date(start).toISOString(),run:forced||due};
}

if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  const kind=process.argv[2],now=Date.now();
  const root=fileURLToPath(new URL('../data/queue/',import.meta.url));
  const {target}=dueWindow(kind,now);
  const file=path.join(root,kind==='scan'?'global/coverage.json':'rehearsals/'+target+'.json');
  let last;
  try{last=JSON.parse(await fs.readFile(file,'utf8'))}
  catch(error){if(error.code!=='ENOENT')throw error}
  const paths=kind==='reserve'?await reserveAdditions(root,target,last):[];
  const decision=dueWindow(kind,now,last,process.env.GITHUB_EVENT_NAME,await evidenceVersion(kind),paths);
  console.log(JSON.stringify(decision));
  if(process.env.GITHUB_OUTPUT)await fs.appendFile(process.env.GITHUB_OUTPUT,'run='+decision.run+'\n');
}
