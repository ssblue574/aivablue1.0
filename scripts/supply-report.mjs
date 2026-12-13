#!/usr/bin/env node
// Read-only reconciliation. Writing a receipt never modifies a draft or the site.
import {execFile} from 'node:child_process';
import {productMix} from './product-discovery.mjs';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const home=fileURLToPath(new URL('../',import.meta.url));
const runtime='copy-of-hardwaremind-ai---global-decision-platform (3)/public/editorial-runtime.json';
const unique=a=>[...new Set(a)].sort();
const dayCN=()=>new Date(Date.now()+28800000).toISOString().slice(0,10);
const ids=rt=>new Set([...rt.cards,...rt.articles,...(rt.classics??[])].map(c=>c.id));
const get=async (p,missing=null)=>{
  try{return JSON.parse(await fs.readFile(p,'utf8'))}
  catch(e){if(e.code==='ENOENT')return missing;throw e}
};
async function files(dir){
  try {return (await fs.readdir(dir,{withFileTypes:true})).filter(d=>d.isFile()&&d.name.endsWith('.json')&&d.name!=='last-run.json').map(d=>path.join(dir,d.name)).sort()}
  catch(e){if(e.code==='ENOENT')return [];throw e}
}
async function online(){
  const r=await fetch('https://aivablue.netlify.app/editorial-runtime.json',{signal:AbortSignal.timeout(12000),cache:'no-store'});
  if(!r.ok)throw Error('site unavailable');
  return ids(await r.json());
}
export async function supply({root=home,day=dayCN(),getLive=online}={}){
  const data=path.join(root,'data'),inbox=path.join(data,'inbox');
  const r=await promisify(execFile)(process.execPath,[fileURLToPath(new URL('line-quota.mjs',import.meta.url)),day,'--json'],{cwd:root,windowsHide:true});
  const q=JSON.parse(r.stdout),rt=await get(path.join(root,runtime)),all=ids(rt);
  const cfg=await get(path.join(data,'config/capacity.json'));
  const live=await getLive().catch(()=>null);
  const held=[];
  for(const file of await files(path.join(data,'review/holds'))){
    const record=await get(file);
    for(const x of record?.items??[]) if(x?.id && !all.has(x.id)) held.push(x.id);
  }
  const plan=await get(path.join(data,'queue/plan',day+'-plan.json'));
  const versions=[];
  for(const p of await files(path.join(data,'queue/plan/history',day))){
    const old=await get(p);
    if(old?.date===day&&Array.isArray(old.selected))versions.push({version:path.basename(p,'.json'),rows:old.selected});
  }
  if(plan?.date===day&&Array.isArray(plan.selected))versions.push({version:'current',rows:plan.selected});
  const selected=versions.length?unique(versions.flatMap(p=>p.rows.map(x=>x.id)).filter(Boolean)):null;
  const alternates=plan?.date===day&&Array.isArray(plan.alternates)
    ?unique(plan.alternates.map(x=>x.id).filter(id=>id&&!selected?.includes(id))):[];
  const candidates=new Set();
  let present=false;
  for(const p of await files(path.join(data,'queue/candidates'))){
    if(!path.basename(p).startsWith(day))continue;
    const entries=await get(p);
    for(const row of Array.isArray(entries)?entries:[entries]) if(row?.id)candidates.add(row.id);
    present=true;
  }
  const lib=[],tierA=[],inFlight=[];
  for (const p of await files(path.join(data,'library'))){
    const doc=await get(p).catch(()=>null);
    if(!doc?.id||!selected?.includes(doc.id))continue;
    lib.push(doc.id);
    if((doc._library?.tier??doc.grade)==='A')tierA.push(doc.id);
  }
  for(const p of await files(inbox)){
    const doc=await get(p).catch(()=>null);
    for(const x of Array.isArray(doc)?doc:[doc])if(x?.id&&!all.has(x.id)&&x.channel!=='probe')inFlight.push(x.id);
  }
  const lines={};
  let totalAdmitted=0;
  for(const [line,goal] of Object.entries(cfg.lines)){
    const s=q.lines[line];
    lines[line]={admitted:s.in,waiting:s.inbox,reference:goal};
    totalAdmitted+=s.in;
  }
  const z=new Date(day+'T00:00Z');
  z.setUTCDate(z.getUTCDate()-(z.getUTCDay()+6)%7);
  const monday=z.toISOString().slice(0,10);
  const startups=unique(rt.articles.filter(a=>a.channel==='startup'&&a.admittedOn>=monday&&a.admittedOn<=day).map(a=>a.id));
  const actual=unique(q.ids);
  const since=new Date(Date.parse(day)-6*86400000).toISOString().slice(0,10);
  const products=rt.cards.filter(x=>x.kind==='product');
  const todayProducts=products.filter(x=>actual.includes(x.id));
  const trailing=productMix(products.filter(x=>actual.includes(x.id)||(x.admittedOn>=since&&x.admittedOn<=day)));
  const productDiscovery={since,through:day,today:productMix(todayProducts),lastSevenDays:trailing,
    maxChinaShare:cfg.productDiscovery?.maxChinaShare??null,
    prioritizeOverseas:trailing.shareKnown!=null&&cfg.productDiscovery!=null&&trailing.shareKnown>cfg.productDiscovery.maxChinaShare,
    note:'仅统计能按入库日核对的新增产品。品牌归属未知单列，不按销售市场推断。历史未标入库日的产品不计入近七天。'};
  const batches=versions.map(({version,rows})=>{
    const batch=unique(rows.map(x=>x.id).filter(Boolean));
    const matches=list=>batch.filter(id=>list.includes(id)).length;
    return {version,planned:batch.length,inLibrary:matches(lib),explicitA:matches(tierA),
      admitted:matches(actual),waiting:matches(inFlight),held:matches(held),
      live:live?batch.filter(id=>actual.includes(id)&&live.has(id)).length:null};
  });
  return {day,policy:'quality-first',totalAdmitted,lines,productDiscovery,
    flash:{admitted:q.supplementary.flash,target:cfg.daily.flash},
    startup:{since:monday,admitted:startups.length,target:cfg.weekly.startup},
    candidateIdsToday:present?candidates.size:null,selectedIds:plan?.selected?.length??null,
    assignedDistinct:selected?.length??null,batches,
    alternates:{available:alternates.length,admitted:alternates.filter(id=>actual.includes(id)).length},
    plannedInLibrary:selected?unique(lib).length:null,plannedExplicitA:selected?unique(tierA).length:null,
    admittedIds:actual,liveIds:live?actual.filter(id=>live.has(id)):null,
    awaitingReleaseIds:live?actual.filter(id=>!live.has(id)):null,
    waitingIds:unique(inFlight),heldProducts:unique(held),
    note:'五线按实计数，不设最低量或上限。reference 仅用于安排采编次序。快讯和初创另计。各版计划有重叠时不相加，备选与派稿分列。入库含计划外补稿。正式站读取失败为 null。'};
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  const report=await supply();
  const raw=JSON.stringify(report,null,2)+'\n';
  if(process.argv.includes('--write')){
    const dir=path.join(home,'data/inbox/reports');
    await fs.mkdir(dir,{recursive:true});
    if(!(await fs.lstat(dir)).isDirectory())throw Error('验收目录不是普通目录');
    const file=path.join(dir,report.day+'.json');
    if(await fs.lstat(file).then(x=>!x.isFile()).catch(e=>{if(e.code==='ENOENT')return false;throw e}))throw Error('验收文件异常');
    await fs.writeFile(file,raw);
  }
  console.log(raw);
  if(process.env.GITHUB_STEP_SUMMARY){
    const msg=['### '+report.day+' 五线实际入库 '+report.totalAdmitted+' 条',
      ...Object.entries(report.lines).map(([line,n])=>'- '+line+' 入库 '+n.admitted+'，待审 '+n.waiting),
      '- 另计快讯 '+report.flash.admitted+'，初创本周 '+report.startup.admitted,
      '- 近七日有入库记录的产品按品牌归属计，中国 '+report.productDiscovery.lastSevenDays.china+'，海外 '+report.productDiscovery.lastSevenDays.overseas+'，待核 '+report.productDiscovery.lastSevenDays.unknown,
      ...(report.productDiscovery.prioritizeOverseas?['- 中国品牌高于选题参考比例，优先查找海外细分产品']:[]),
      '- 运行库当日新增 '+report.admittedIds.length+'，线上可读 '+(report.liveIds?.length??'未核实')+'，产品待补证 '+report.heldProducts.length];
    await fs.appendFile(process.env.GITHUB_STEP_SUMMARY,msg.join('\n')+'\n');
  }
}
