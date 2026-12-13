#!/usr/bin/env node
// Read-only reconciliation. Writing a receipt never modifies a draft or the site.
import {execFile} from 'node:child_process';
import {productMix,balance} from './product-discovery.mjs';
import {stageReserve} from './stage-reserve.mjs';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const home=fileURLToPath(new URL('../',import.meta.url));
const runtime='copy-of-hardwaremind-ai---global-decision-platform (3)/public/editorial-runtime.json';
const unique=a=>[...new Set(a)].sort();
const lanes={product:'产品',intel:'前沿资讯',startup:'初创雷达',flash:'发布快讯',classic:'精选'};
function laneOf(x) {
  if (!x || x.channel==='story')return null;
  for (const key of ['product','classic','flash','startup']) {
    if (x.channel===key || x.kind===key) return key;
  }
  return x.channel==='intel'||x.kind==='headline'?'intel':null;
}
// Compare distinct IDs, including direct submissions. A plan, a reserved draft
// or a waiting file must never be counted as a completed article.
export function reconcile({cfg,today,pending,topics,next,live,stalled=new Set()}) {
  const channels={};
  const count=(rows,key)=>new Set(rows.filter(x=>x?.id && laneOf(x)===key).map(x=>x.id)).size;
  for(const [key,label] of Object.entries(lanes)){
    const target=cfg.daily?.[key]??10;
    if(!Number.isInteger(target)||target<0)throw Error('daily 配置无效 '+key);
    const admitted=count(today,key),gap=Math.max(0,target-admitted),waiting=count(pending,key);
    const visible=live?count(today.filter(x=>live.has(x.id)),key):null;
    const retry=count(pending.filter(x=>stalled.has(x.id)),key);
    const nextDayDrafts=count(next,key);
    channels[key]={label,target,admitted,gap,waiting,stalled:retry,visible,
      pendingRelease:visible===null?null:admitted-visible,
      openTopics:count(topics,key),nextDayDrafts,
      reserveGap:Math.max(0,target-nextDayDrafts),
      writeNow:Math.max(0,gap-(waiting-retry)),met:gap===0};
  }
  const priority=Object.keys(lanes).filter(k=>channels[k].gap>0)
    .sort((a,b)=>channels[b].writeNow-channels[a].writeNow||channels[b].gap-channels[a].gap);
  return {channels,priority,coreMet:['product','intel','startup','flash'].every(k=>channels[k].met),
    allMet:priority.length===0};
}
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
  const lib=[],tierA=[],inFlight=[],pending=[],next=[];
  for (const p of await files(path.join(data,'library'))){
    const doc=await get(p).catch(()=>null);
    if(!doc?.id||!selected?.includes(doc.id))continue;
    lib.push(doc.id);
    if((doc._library?.tier??doc.grade)==='A')tierA.push(doc.id);
  }
  const last=await get(path.join(inbox,'last-run.json'));
  const stalled=new Set([...(last?.pendingCoverDetail??[]),...(last?.rejectedDetail??[])].map(x=>x.id));
  for(const p of [...await files(inbox),...await files(path.join(inbox,'pending-review'))]){
    const doc=await get(p).catch(()=>null);
    for(const x of Array.isArray(doc)?doc:[doc])if(x?.id&&!all.has(x.id)&&laneOf(x)){
      pending.push(x);inFlight.push(x.id);
      if (held.includes(x.id)||path.dirname(p)!==inbox||!path.basename(p).startsWith(day+'-')) stalled.add(x.id);
    }
  }
  const tomorrow=new Date(Date.parse(day)+86400000).toISOString().slice(0,10);
  const preview=await stageReserve({root,day:tomorrow,dry:true,previewAll:true});
  const available=new Set(preview.staged);
  for (const p of await files(path.join(data,'queue/reserve',tomorrow))) {
    const x=await get(p).catch(()=>null);
    if(available.has(x?.id) && !all.has(x.id) && !inFlight.includes(x.id) && !held.includes(x.id))next.push(x);
  }
  const lines={};
  let totalAdmitted=0;
  for(const [line,goal] of Object.entries(cfg.lines)){
    const s=q.lines[line];
    lines[line]={admitted:s.in,waiting:s.inbox,reference:goal};
    totalAdmitted+=s.in;
  }
  const actual=unique(q.ids);
  const excluded=new Set([...all,...held,...inFlight,...next.map(x=>x.id)]);
  for(const file of await files(path.join(inbox,'rejected'))){
    const x=await get(file).catch(()=>null);
    if(x?.id)excluded.add(x.id);
  }
  const topics=plan?.date===day?[...(plan.selected??[]),...(plan.alternates??[])].filter(x=>!excluded.has(x.id)):[];
  const progress=reconcile({cfg,live,pending,topics,next,stalled,
    today:[...rt.cards,...rt.articles,...(rt.classics??[])].filter(x=>actual.includes(x.id))});
  const since=new Date(Date.parse(day)-6*86400000).toISOString().slice(0,10);
  const products=rt.cards.filter(x=>x.kind==='product');
  const todayProducts=products.filter(x=>actual.includes(x.id));
  const trailing=productMix(products.filter(x=>actual.includes(x.id)||(x.admittedOn>=since&&x.admittedOn<=day)));
  const productDiscovery={since,through:day,today:productMix(todayProducts),lastSevenDays:trailing,
    maxChinaShare:cfg.productDiscovery?.maxChinaShare??null,
    prioritizeOverseas:trailing.shareKnown!=null&&cfg.productDiscovery!=null&&trailing.shareKnown>cfg.productDiscovery.maxChinaShare,
    note:'仅统计能按入库日核对的新增产品。品牌归属未知单列，不按销售市场推断。历史未标入库日的产品不计入近七天。'};
  if(cfg.productDiscovery){
    const target=progress.channels.product.target;
    productDiscovery.nextDay=productMix(next.filter(x=>laneOf(x)==='product'));
    productDiscovery.balanceToday=balance(productDiscovery.today,target,cfg.productDiscovery);
    productDiscovery.balanceNext=balance(productDiscovery.nextDay,target,cfg.productDiscovery);
  }
  const batches=versions.map(({version,rows})=>{
    const batch=unique(rows.map(x=>x.id).filter(Boolean));
    const matches=list=>batch.filter(id=>list.includes(id)).length;
    return {version,planned:batch.length,inLibrary:matches(lib),explicitA:matches(tierA),
      admitted:matches(actual),waiting:matches(inFlight),held:matches(held),
      live:live?batch.filter(id=>actual.includes(id)&&live.has(id)).length:null};
  });
  const inventory={day:tomorrow,eligibleIds:unique(next.map(x=>x.id)),skipped:preview.skipped,
    stalledIds:unique(inFlight.filter(id=>stalled.has(id)))};
  return {day,policy:'quality-first',...progress,inventory,uniqueAdmitted:actual.length,totalAdmitted,lines,productDiscovery,
    flash:{admitted:q.supplementary.flash,target:cfg.daily.flash},
    startup:{since:day,admitted:q.supplementary.startup,target:cfg.daily.startup},
    candidateIdsToday:present?candidates.size:null,selectedIds:plan?.selected?.length??null,
    assignedDistinct:selected?.length??null,batches,
    alternates:{available:alternates.length,admitted:alternates.filter(id=>actual.includes(id)).length},
    plannedInLibrary:selected?unique(lib).length:null,plannedExplicitA:selected?unique(tierA).length:null,
    admittedIds:actual,liveIds:live?actual.filter(id=>live.has(id)):null,
    awaitingReleaseIds:live?actual.filter(id=>!live.has(id)):null,
    waitingIds:unique(inFlight),heldProducts:unique(held),
    note:'channels 按北京日统计，产品三线合计，其余栏目互不抵数。gap 只扣实际入库，writeNow 另扣在途，待审超时须查原因并补替代稿。openTopics 是未占用的计划 ID，nextDayDrafts 是待审备稿数，均不等于合格成稿。历史 totalAdmitted 不含初创和快讯，uniqueAdmitted 才是全部去重数。线上读取失败显示 null。'};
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
    const msg=['### '+report.day+' 当日入库 '+report.uniqueAdmitted+' 条',
      '| 栏目 | 目标 | 入库 | 缺口 | 在途 | 滞留 | 应补 | 已上线 | 次日备稿 | 次日待补 |',
      '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
      ...Object.values(report.channels).map(n=>'| '+[n.label,n.target,n.admitted,n.gap,n.waiting,n.stalled,n.writeNow,n.visible??'未核实',n.nextDayDrafts,n.reserveGap].join(' | ')+' |'),
      '', '- 优先补稿 '+(report.priority.map(k=>report.channels[k].label).join('、')||'各栏已达目标，合格继续'),
      ...['balanceToday','balanceNext'].flatMap((key,i)=>{
        const b=report.productDiscovery[key];
        return b?['- '+(i?'明日备稿':'今日入库')+'按品牌归属还需国货 '+b.gap.china+'，海外 '+b.gap.overseas]:[];
      }),
      '- 近七日有入库记录的产品按品牌归属计，中国 '+report.productDiscovery.lastSevenDays.china+'，海外 '+report.productDiscovery.lastSevenDays.overseas+'，待核 '+report.productDiscovery.lastSevenDays.unknown,
      ...(report.productDiscovery.prioritizeOverseas?['- 中国品牌高于选题参考比例，优先查找海外细分产品']:[]),
      '- 运行库当日新增 '+report.admittedIds.length+'，线上可读 '+(report.liveIds?.length??'未核实')+'，产品待补证 '+report.heldProducts.length];
    await fs.appendFile(process.env.GITHUB_STEP_SUMMARY,msg.join('\n')+'\n');
  }
}
