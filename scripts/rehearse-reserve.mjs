#!/usr/bin/env node
// Rehearse the real gate and binary download on a disposable copy only.
// No commit, no release hook and no credentials are needed.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {stageReserve} from './stage-reserve.mjs';
import {evidenceVersion} from './editorial-cadence.mjs';
import {createHash} from 'node:crypto';
const home=fileURLToPath(new URL('../',import.meta.url));
const read=async f=>JSON.parse(await fs.readFile(f,'utf8'));
const lanes={product:'产品',intel:'前沿资讯',startup:'初创雷达',flash:'发布快讯',classic:'精选'};
const app='copy-of-hardwaremind-ai---global-decision-platform (3)/public';
async function run(cwd,script){
  const result=await promisify(execFile)(process.execPath,['scripts/'+script+'.mjs'],{
    cwd,timeout:900000,maxBuffer:4*1024*1024,windowsHide:true,
    env:{PATH:process.env.PATH,LANG:'C.UTF-8',TZ:'Asia/Shanghai',
      AIVA_RECORD_PRODUCT_GATE:'1',GITHUB_RUN_ID:process.env.GITHUB_RUN_ID||'0'}
  });
  process.stdout.write(result.stdout);
}
export async function preview({root=home,day=new Date(Date.now()+32*3600000).toISOString().slice(0,10),execute=run}={}){
  const plan=await stageReserve({root,day,dry:true,previewAll:true});
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'aiva-rehearsal-'));
  const rows=[],hashes={};
  let mediaRetryAfter=0;
  try{
    const inbox=path.join(dir,'data/inbox');
    await fs.mkdir(inbox,{recursive:true});
    if(plan.staged.length){
      // Share only a host-level retry time with the isolated rehearsal. Never
      // accept a cached success or read images in lieu of the real checks.
      const state='data/review/image-delay.json';
      const delay=async(file,field)=>read(path.join(root,file)).then(x=>x[field]).catch(e=>{if(e.code!=='ENOENT')throw e});
      const prev=new Date(Date.parse(day)-86400000).toISOString().slice(0,10);
      mediaRetryAfter=Math.max(0,...[await delay(state,'until'),
        await delay('data/queue/rehearsals/'+prev+'.json','mediaRetryAfter'),
        await delay('data/queue/rehearsals/'+day+'.json','mediaRetryAfter')].filter(Number.isSafeInteger));
      if(mediaRetryAfter>Date.now()){
        await fs.mkdir(path.join(dir,'data/review'),{recursive:true});
        await fs.writeFile(path.join(dir,state),JSON.stringify({until:mediaRetryAfter}));
      }
      for(const sub of ['scripts','data/config',app+'/editorial-runtime.json',app+'/images/cards']){
        const source=path.join(root,sub),dest=path.join(dir,sub);
        await fs.mkdir(path.dirname(dest),{recursive:true});
        await fs.cp(source,dest,{recursive:true,filter:async file=>!(await fs.lstat(file)).isSymbolicLink()});
      }
      for(const id of plan.staged){
        const f=path.join(root,'data/queue/reserve',day,id+'.json');
        const file=day+'-'+id+'.json';
        const x=await read(f);
        hashes[id]=createHash('sha256').update(await fs.readFile(f)).digest('hex');
        rows.push({id,channel:x.channel,file});
        await fs.copyFile(f,path.join(inbox,file),fs.constants.COPYFILE_EXCL);
      }
      await execute(dir,'gate-inbox');
      const gate=await read(path.join(inbox,'last-run.json'));
      if(gate.passed)await execute(dir,'merge-inbox');
      mediaRetryAfter=await read(path.join(dir,state)).then(x=>x.until).catch(e=>{if(e.code!=='ENOENT')throw e;return 0});
      const merge=gate.passed?await read(path.join(inbox,'last-run.json')):{};
      const rt=await read(path.join(dir,app,'editorial-runtime.json'));
      const records=new Map([...rt.cards,...rt.articles].map(x=>[x.id,x]));
      for(const row of rows){
        const g=gate.items.find(x=>x.file===row.file);
        const r=records.get(row.id);
        const reason=[...(merge.rejectedDetail??[]),...(merge.pendingCoverDetail??[])].find(x=>x.id===row.id)?.reason;
        row.passed=g?.PASS===true&&merge.acceptedIds?.includes(row.id)===true&&r?.image==='/images/cards/'+row.id+'.webp';
        if(row.passed){
          const image=await fs.lstat(path.join(dir,app,r.image));
          row.passed=image.isFile()&&image.size>0;
          if(row.channel==='product')row.passed=row.passed&&
            (await read(path.join(dir,'data/review/product-gates',row.id+'.json'))).id===row.id;
        }
        if(!row.passed)row.reason=reason||g?.reasons?.join('，')||'未验证到成稿及实图';
      }
    }
    const counts=Object.fromEntries(Object.keys(lanes).map(k=>{
      const group=rows.filter(x=>x.channel===k);
      return [k,{eligible:group.length,passed:group.filter(x=>x.passed).length}];
    }));
    return {day,counts,hashes,...(mediaRetryAfter>Date.now()?{mediaRetryAfter}:{}),
      failed:rows.filter(x=>!x.passed),skipped:plan.skipped,
      passed:rows.filter(x=>x.passed).map(x=>x.id)};
  }finally{
    if(path.dirname(dir)===path.resolve(os.tmpdir())&&/^aiva-rehearsal-[\da-z]+$/i.test(path.basename(dir)))
      await fs.rm(dir,{recursive:true,force:true,maxRetries:3});
  }
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  const result=await preview();
  if(process.argv.includes('--report')){
    const dir=path.join(home,'data/queue/rehearsals');
    await fs.mkdir(dir,{recursive:true});
    await fs.writeFile(path.join(dir,result.day+'.json'),JSON.stringify({
      ...result,evidenceVersion:await evidenceVersion('reserve'),checkedAt:new Date().toISOString(),run:process.env.GITHUB_RUN_ID??null
    },null,2)+'\n');
  }
  console.log('rehearsal-result',JSON.stringify(result));
  const table=['### '+result.day+' 备稿预演（只登记核验结果，不计实际产出）',
    '| 栏目 | 可送审 | 通过实图及合并预演 |','|---|---:|---:|',
    ...Object.entries(result.counts).map(([k,c])=>'| '+lanes[k]+' | '+c.eligible+' | '+c.passed+' |'),
    '', '未通过 '+result.failed.length+'，静态预检跳过 '+result.skipped.length+'。请查日志逐项补替代稿。'];
  if(process.env.GITHUB_STEP_SUMMARY)await fs.appendFile(process.env.GITHUB_STEP_SUMMARY,table.join('\n')+'\n');
  if(result.failed.length||result.skipped.length)console.log('::warning::存在预演未通过的备稿，查看 rehearsal-result，入库时会重新审核');
}
