// Use only trusted main content. A delayed cron or a completed intake workflow
// can wake a due check. The current Beijing date always determines its target.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const minutes={scan:Array.from({length:12},(_,i)=>120*i+3),
  reserve:[8*60+26,12*60+26,16*60+26,18*60+26,20*60+8,23*60+19]};
const stamp=ms=>new Date(ms+28800000).toISOString().slice(0,10);

export function dueWindow(kind,now,last={},reason='workflow_run'){
  if(!Object.hasOwn(minutes,kind)||!Number.isFinite(now))throw Error('unknown cadence or timestamp');
  const day=stamp(now),midnight=Date.parse(day+'T00:00:00+08:00');
  const target=kind==='scan'?day:stamp(now+86400000);
  const minute=minutes[kind].filter(x=>midnight+x*60000<=now).at(-1);
  const start=minute===undefined?null:midnight+minute*60000;
  const previous=Date.parse(last?.checkedAt);
  const verified=last?.day===target&&Number.isFinite(previous)&&previous<=now&&
    (kind==='scan'?last.parsed+last.publisher+last.index>0:!!(last.counts&&last.hashes));
  const forced=reason==='push'||reason==='workflow_dispatch';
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
  const decision=dueWindow(kind,now,last,process.env.GITHUB_EVENT_NAME);
  console.log(JSON.stringify(decision));
  if(process.env.GITHUB_OUTPUT)await fs.appendFile(process.env.GITHUB_OUTPUT,'run='+decision.run+'\n');
}
