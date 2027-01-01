// Optional, user-initiated refresh of the PUBLIC AIVA project only.
// The list of requests is fixed. URLs from articles or license records are
// never dereferenced. No local reviews, tokens, photos or device data are sent.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { triageBatch } from './product-visual-routing.mjs';

const project='ssblue574/aivablue1.0';
async function get(fetcher,url,sha=false) {
  const response=await fetcher(url,{redirect:'error',credentials:'omit',
    signal:AbortSignal.timeout(22000),headers:{Accept:sha?'application/vnd.github.sha':'*/*'}});
  if(response.status===404 && !sha)return null;
  if(!response.ok)throw Error('主库读取失败 HTTP '+response.status);
  const cap=sha?128:8*1024*1024;
  if(Number(response.headers.get('content-length'))>cap)throw Error('主库记录过大');
  const body=[];let total=0;
  for await(const part of response.body){
    total+=part.length;
    if(total>cap)throw Error('主库记录过大');
    body.push(part);
  }
  return Buffer.concat(body).toString('utf8').replace(/^\uFEFF/,'').trim();
}

export async function snapshot(day,folder,fetcher=fetch) {
  triageBatch([],day);
  const revision=await get(fetcher,'https://api.github.com/repos/'+project+'/commits/main',true);
  if(!/^[a-f0-9]{40}$/.test(revision))throw Error('未能确认同一主库版本，保留原工作台。');
  const base=path.join(folder,'snapshots',revision);
  const read=async file=>{
    const text=await get(fetcher,'https://raw.githubusercontent.com/'+project+'/'+revision+'/data/'+file);
    if(text==null)return null;
    const record=JSON.parse(text);
    const target=path.join(base,'data',file);
    await mkdir(path.dirname(target),{recursive:true});
    await writeFile(target,text,'utf8');
    return record;
  };
  const current=await read('queue/plan/'+day+'-plan.json');
  if(current?.date!==day)throw Error('当日排期尚未生成。请等本日排期完成后重试。');
  const jobs=['queue/global/product-brief.json'];
  for(let n=0;n<7;n++){
    const date=new Date(Date.parse(day)-n*86400000).toISOString().slice(0,10);
    if(n!==0)jobs.push('queue/plan/'+date+'-plan.json');
    jobs.push('inbox/reports/'+date+'.json','review/product-visuals/'+date+'.json');
  }
  await Promise.all(Array.from({length:4},async()=>{
    while(jobs.length)await read(jobs.shift());
  }));
  return {base,revision};
}
