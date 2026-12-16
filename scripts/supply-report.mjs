#!/usr/bin/env node
// Read-only reconciliation. Writing a receipt never modifies a draft or the site.
import {execFile} from 'node:child_process';
import {exposure} from '../copy-of-hardwaremind-ai---global-decision-platform (3)/data/editorialMix.mjs';
import {productMix,balance} from './product-discovery.mjs';
import {summarize,pendingDelta,slotState,publishBudget,beijingNow,MIN_PENDING_ITEMS} from './daily-release.mjs';
import {stageReserve} from './stage-reserve.mjs';
import {promisify,isDeepStrictEqual as equal} from 'node:util';
import {makeProof,holdSource} from './product-release.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const home=fileURLToPath(new URL('../',import.meta.url));
import {createHash} from 'node:crypto';
export function rehearsalStatus(result,day,id,bytes){
  if(result?.day!==day||!result.hashes||result.hashes[id]!==createHash('sha256').update(bytes).digest('hex'))return 'untested';
  if(result.failed?.some(x=>x.id===id))return 'failed';
  return result.passed?.includes(id)?'passed':'untested';
}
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
// The separate owner queue is read-only. A previously sealed manuscript
// does not change admissions, product balance or the release threshold.
export async function ownerQueue(root,day,all,live){
  const dir=path.join(root,'data/review');
  const waiting=[],check=[],seen=new Set(),approved=new Set();
  const addApproval=x=>{for(const a of Array.isArray(x)?x:[x])if(a?.id)approved.add(a.id)};
  addApproval(await get(path.join(dir,'approvals.json'),[]));
  for(const p of await files(path.join(dir,'approvals.d')))addApproval(await get(p));
  const groups=[];
  for(const file of await files(path.join(dir,'holds'))){
    if(!/^\d{4}-\d\d-\d\d-owner-approval(?:-late)?\.json$/.test(path.basename(file)))continue;
    const h=await get(file);
    for(const row of h?.items??[])if(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row?.id||'')){
      if(seen.has(row.id))check.push(row.id);
      seen.add(row.id);
      groups.push({hold:h,row,file:'data/review/holds/'+path.basename(file)});
    }
  }
  for(const {hold,row,file} of groups){
    const {id}=row;
    if(check.includes(id))continue;
    try{
      const sourceCommit=holdSource(hold,row);
      // Reconstruct all paths, never follow a path from a submission.
      if(!/^\d{4}-\d\d-\d\d$/.test(hold.day)||!sourceCommit||
        approved.has(id)||all.has(id)||live?.has(id))throw Error('conflict');
      const archive='data/inbox/done/'+hold.day.slice(0,7)+'/'+hold.day+'-'+id+'.json';
      const saved=await get(path.join(dir,'pending-products',id+'.json'));
      const proof=await get(path.join(dir,'product-gates',id+'.json'));
      if(row.archive!==archive||saved?.id!==id||saved.archive!==archive||saved.holdPath!==file||
        saved.day!==hold.day||saved.sourceCommit!==sourceCommit||saved.card?.admittedOn!==hold.day||
        saved.card.id!==id||!equal(proof,saved.proof)||proof?.id!==id)throw Error('no exact snapshot');
      const raw=await fs.readFile(path.join(root,archive));
      if(!equal(makeProof(saved.card,archive,raw,proof.imageBlob,proof.provenance),proof))throw Error('version mismatch');
      const {brandCountry,chinaPrice,purchaseLinks}=saved.card;
      waiting.push({id,day:hold.day,sourceCommit,archive,version:proof.candidateSha256,
        country:/^[A-Z]{2}$/.test(brandCountry)?brandCountry:null,
        cny:Number.isFinite(chinaPrice?.value)&&chinaPrice.currency==='CNY'?chinaPrice.value:null,
        links:Array.isArray(purchaseLinks)?purchaseLinks.length:0,live:live?false:null});
    }catch{check.push(id)}
  }
  waiting.sort((a,b)=>b.day.localeCompare(a.day)||a.id.localeCompare(b.id));
  return {today:waiting.filter(x=>x.day===day).length,waiting,check:unique(check)};
}

function ownerLines(board){
  if(!board||!board.waiting.length&&!board.check.length)return [];
  const lines=['## 产品待站长逐版确认','',
    '今日暂存 '+board.today+' 款，累计待确认 '+board.waiting.length+' 款。原稿与自动审核记录一致，仍未获得上线批准。下表不计入入库、待发或可见数。','',
    '| 暂存日 | 对应版本原稿 | 品牌归属 | 大陆核价（元） | 购买入口数 | 稿件指纹前 12 位 |',
    '|---|---|---|---:|---:|---|'];
  for(const item of board.waiting){
    const url='https://github.com/ssblue574/aivablue1.0/blob/'+item.sourceCommit+'/'+item.archive;
    lines.push('| '+[item.day,'['+item.id+']('+url+')',item.country??'待核',item.cny??'待核',item.links,item.version.slice(0,12)].join(' | ')+' |');
  }
  if(board.check.length)lines.push('','另有 '+board.check.length+' 款暂缓记录需要复核，原稿、凭据或审批状态存在冲突。详见逐项数据。');
  return [...lines,''];
}

export function flashVideos(runtime,supplements,admitted){
  const approved=new Set(admitted),result=new Set();
  for(const x of runtime?.articles??[]){
    if(!approved.has(x.id)||laneOf(x)!=='flash'||x.launch!==true)continue;
    const v=x.video??supplements?.items?.[x.id]?.video;
    if(v&&v.source&&v.title&&v.occurredAt===x.occurredAt&&/^https:\/\/[^/]+\/[^?#\s]+/i.test(v.url))result.add(x.id);
  }
  return [...result].sort();
}
async function online(){
  const read=async file=>{
    const r=await fetch('https://aivablue.netlify.app/'+file+'.json',{signal:AbortSignal.timeout(12000),cache:'no-store'});
    if(!r.ok)throw Error('site unavailable');
    return r.json();
  };
  const [site,extra]=await Promise.all([read('editorial-runtime'),read('editorial-supplements').catch(()=>null)]);
  return {ids:ids(site),site,extra};
}
// Planning only. Compare the complete runtime to the public copy using the
// actual deployment accounting (including yesterday's carry-over). A quota
// shortfall is a separate question from the amount the reader would see change.
export async function releaseSupply({day,rt,live,receipt,now=Date.now()}) {
  const budget=publishBudget(receipt,day);
  const validDay=beijingNow(now).slice(0,10)===day;
  const hour=validDay?Number(beijingNow(now).slice(11,13)):null;
  let nextCheck=null;
  if(validDay){
    for(const hh of ['09','21']){
      if(hour>Number(hh)||!budget.left)continue;
      const at=day+'T'+hh+':00:00+08:00';
      // Reuse the read-only slot check. A thin batch has used the check,
      // even though no deployment was charged against the daily budget.
      const {skip}=await slotState({ctx:{date:day,slot:'BJ-'+hh,verifyOnly:false},
        event:'schedule',now:()=>Date.parse(at),getReceipt:async()=>receipt});
      if(!skip){nextCheck=at;break}
    }
    nextCheck??=new Date(Date.parse(day)+86400000).toISOString().slice(0,10)+'T09:00:00+08:00';
  }
  const threshold=MIN_PENDING_ITEMS;
  let pending=null;
  if(live){
    try{pending=pendingDelta(summarize(rt),summarize(live)).total}
    catch{ /* Partial or invalid public snapshot. Never report zero for an outage. */ }
  }
  const needed=pending===null?null:Math.max(0,threshold-pending);
  return {nextCheck,threshold,pending,needed,budget,
    targetDay:nextCheck?.slice(0,10)??null};
}
function releaseLines(info){
  if(!info)return [];
  const next=info.nextCheck?.slice(0,16).replace('T',' ')??'待核实';
  const parts=['下一次发布检查预计在北京时间 '+next+'。'];
  if(info.pending===null)parts.push('未能比对完整运行库，实际待发量待查。');
  else{
    parts.push('按全库与正式站的差异去重，待发布 '+info.pending+' 条。');
    parts.push(info.needed?'离 '+info.threshold+' 条还差 '+info.needed+' 条。':'数量达标，仍须通过正式发布复核。');
  }
  parts.push('当日已用发布额度 '+info.budget.used+'/'+info.budget.limit+'。');
  return ['',parts.join(''),'全库计入跨日积压和实质更新。下表只计当天新入库，备稿、移除和重排均不补发布数量。',''];
}

export async function supply({root=home,day=dayCN(),getLive=online}={}){
  const data=path.join(root,'data'),inbox=path.join(data,'inbox');
  const r=await promisify(execFile)(process.execPath,[fileURLToPath(new URL('line-quota.mjs',import.meta.url)),day,'--json'],{cwd:root,windowsHide:true});
  const q=JSON.parse(r.stdout),rt=await get(path.join(root,runtime)),all=ids(rt);
  const cfg=await get(path.join(data,'config/capacity.json'));
  const site=await getLive().catch(()=>null);
  const live=site instanceof Set?site:(site?.ids??null);
  const receipt=await get(path.join(data,'review/daily',day+'.json'));
  const publication=await releaseSupply({day,rt,live:site?.site,receipt});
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
  const stalled=new Set([...(last?.pendingCoverDetail??[]),...(last?.pendingSourceDetail??[]),...(last?.rejectedDetail??[])].map(x=>x.id));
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
  const rehearsal=await get(path.join(data,'queue/rehearsals',tomorrow+'.json'));
  const outcomes={passed:[],failed:[],untested:[]};
  for (const p of await files(path.join(data,'queue/reserve',tomorrow))) {
    const x=await get(p).catch(()=>null);
    if(available.has(x?.id) && !all.has(x.id) && !inFlight.includes(x.id) && !held.includes(x.id)){
      const state=rehearsalStatus(rehearsal,tomorrow,x.id,await fs.readFile(p));
      outcomes[state].push(x.id);
      if(state!=='failed')next.push(x);
    }
  }
  const lines={};
  let totalAdmitted=0;
  for(const [line,goal] of Object.entries(cfg.lines)){
    const s=q.lines[line];
    lines[line]={admitted:s.in,waiting:s.inbox,reference:goal};
    totalAdmitted+=s.in;
  }
  const actual=unique(q.ids);
  const extra=await get(path.join(root,path.dirname(runtime),'editorial-supplements.json'));
  const videos=flashVideos(rt,extra,actual);
  const visibleVideos=site?.site&&site.extra?flashVideos(site.site,site.extra,actual):null;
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
    productDiscovery.rehearsedNext=productMix(next.filter(x=>laneOf(x)==='product'&&outcomes.passed.includes(x.id)));
    productDiscovery.balanceNext=balance(productDiscovery.rehearsedNext,target,cfg.productDiscovery);
  }
  const batches=versions.map(({version,rows})=>{
    const batch=unique(rows.map(x=>x.id).filter(Boolean));
    const matches=list=>batch.filter(id=>list.includes(id)).length;
    return {version,planned:batch.length,inLibrary:matches(lib),explicitA:matches(tierA),
      admitted:matches(actual),waiting:matches(inFlight),held:matches(held),
      live:live?batch.filter(id=>actual.includes(id)&&live.has(id)).length:null};
  });
  for(const [k,c] of Object.entries(progress.channels)){
    c.rehearsed=next.filter(x=>laneOf(x)===k&&outcomes.passed.includes(x.id)).length;
    c.verifiedReserveGap=Math.max(0,c.target-c.rehearsed);
  }
  const inventory={day:tomorrow,rehearsal:outcomes,checkedAt:rehearsal?.checkedAt??null,eligibleIds:unique(next.map(x=>x.id)),skipped:preview.skipped,
    stalledIds:unique(inFlight.filter(id=>stalled.has(id)))};
  const ownerReview=await ownerQueue(root,day,all,live);
  const gaps=await get(path.join(data,'review/card-gaps.json'));
  const repairSummary=gaps?.day===day&&gaps.summary?.repairStatus?{
    withGaps:gaps.summary.withGaps,core:gaps.summary.withCoreGaps,...gaps.summary.repairStatus}:null;
  return {day,policy:'quality-first',...progress,inventory,publication,uniqueAdmitted:actual.length,totalAdmitted,lines,productDiscovery,ownerReview,repairSummary,
    regions:regionReport(rt,actual,since,day,next.filter(x=>outcomes.passed.includes(x.id))),
    flash:{admitted:q.supplementary.flash,target:cfg.daily.flash,videoIds:videos,
      withVideo:videos.length,liveVideoIds:visibleVideos,videoGap:Math.max(0,1-videos.length)},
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

// Subject, market and source territory are independent observations. A
// Japanese distribution page never changes a product's brand country.
export function regionCounts(items,lane) {
  const seen=new Set(),subjects={},markets={},sources={},exposed={},hosts=new Map();
  const count=(obj,key)=>{if(key)obj[key]=(obj[key]||0)+1};
  for(const x of items){
    if(!x?.id||seen.has(x.id)||laneOf(x)!==lane||x.kind==='catalog')continue;
    seen.add(x.id);
    const profile=exposure(x,lane);
    count(subjects,profile.subject);count(markets,profile.market);count(sources,profile.sourceRegion);
    for(const region of profile.regions)count(exposed,region);
    if(profile.host)hosts.set(profile.host,1+(hosts.get(profile.host)||0));
  }
  const total=seen.size,known=Object.values(subjects).reduce((a,b)=>a+b,0);
  const concentrated=total>=4?Object.keys(exposed).filter(region=>exposed[region]*5>total*
    (region==='CN'&&lane==='product'?2:1)).sort():[];
  return {total,subjects,subjectUnknown:lane==='intel'?null:total-known,markets,sources,exposed,concentrated,
    topSources:[...hosts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,5)};
}
export function regionReport(rt,todayIds,from,through,passed){
  const rows=[...rt.cards.filter(x=>x.kind==='product'),...rt.articles];
  const today=rows.filter(x=>todayIds.includes(x.id));
  const week=rows.filter(x=>todayIds.includes(x.id)||x.admittedOn>=from&&x.admittedOn<=through);
  return Object.fromEntries(['product','intel','startup'].map(lane=>[lane,{
    today:regionCounts(today,lane),lastSevenDays:regionCounts(week,lane),next:regionCounts(passed,lane)
  }]));
}
function regionLines(data){
  if(!data)return [];
  const out=['## 地区与来源分布','',
    '| 栏目 | 范围 | 总数 | 日本品牌或总部 | 日本销售市场 | 日本来源 | 涉及日本的不同条目 | 来源最多的网站 |',
    '|---|---|---:|---:|---:|---:|---:|---|'];
  for(const lane of ['product','intel','startup'])for(const [key,label] of [
    ['today','今日入库'],['lastSevenDays','近七日入库'],['next','次日预演通过']]){
    const v=data[lane][key],top=v.topSources[0];
    const source=top&&/^[a-z0-9.-]+$/.test(top[0])?top[0]+' × '+top[1]:'—';
    out.push('| '+[lanes[lane],label,v.total,lane==='intel'?'—':v.subjects.JP||0,lane==='product'?v.markets.JP||0:'—',
      v.sources.JP||0,v.exposed.JP||0,source].join(' | ')+' |');
  }
  out.push('','产品品牌只认已记录的归属依据，销售市场另算。初创按所在地的明确国家或地区统计。来源按主链接地区域名估计，通用域名归属未知。情报的来源地不能代表研发机构国别。跨列同一条只计一次。','',
    '若同一地区反复出现，优先补充其他地区的独立题材。所有合格稿保留，调整顺序不计新增。','');
  return out;
}
export function dashboard(r) {
  const mix=r.productDiscovery;
  const out=['# Aiva 五栏产出日报','',
    r.day+' 北京时间 · 已入库 **'+r.uniqueAdmitted+'** · 正式站可见 **'+(r.liveIds?.length??'未核实')+
      '** · 待发布 **'+(r.awaitingReleaseIds?.length??'未核实')+'**','',
    ...releaseLines(r.publication),
    '| 栏目 | 今日目标 | 入库 | 可见 | 待发 | 缺口 | 在途 | 其中滞留 | 现在需补 | 次日预演通过 | 次日待补 |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...Object.values(r.channels).map(c=>'| '+[c.label,c.target,c.admitted,c.visible??'未核实',
      c.pendingRelease??'未核实',c.gap,c.waiting,c.stalled,c.writeNow,c.rehearsed??0,c.verifiedReserveGap??c.target].join(' | ')+' |'),
    '',r.priority.length?'优先补稿顺序为 '+r.priority.map(k=>r.channels[k].label).join('、')+'。':'五栏入库数量均已达标，优质稿继续接收。',
    '',r.inventory.day+' 备稿中，'+(r.inventory.rehearsal?.passed.length??0)+' 篇通过实图和来源预演，'+(r.inventory.rehearsal?.failed.length??0)+' 篇预演失败，'+(r.inventory.rehearsal?.untested.length??0)+' 篇尚待预演，另有 '+r.inventory.skipped.length+' 篇未通过静态预检。失败稿不抵扣缺口。','',
    '按实际预演通过量还需准备 '+Object.values(r.channels).map(c=>c.label+' '+(c.verifiedReserveGap??'待查')).join('、')+'。','',
    '同一 ID 只计一次。投稿、备稿和在途均未计入实际入库。滞留稿保留重试，采编同步找替补。各栏缺口分别统计。',''];
  if(mix.balanceToday){
    out.push('## 产品选题','',
      '按品牌归属计算，国货目标 '+Math.round(100*mix.maxChinaShare)+'%，海外目标 '+Math.round(100*(1-mix.maxChinaShare))+'%。科技线包含在内，常规手机电脑等不参与自动选题。','',
      '| 范围 | 国货 | 海外 | 未核实 | 国货待补 | 海外待补 |','|---|---:|---:|---:|---:|---:|');
    for(const [label,m,b] of [['今日入库',mix.today,mix.balanceToday],['次日预演通过',mix.rehearsedNext,mix.balanceNext]])
      out.push('| '+[label,m.china,m.overseas,m.unknown,b.gap.china,b.gap.overseas].join(' | ')+' |');
    out.push('','配比按实际数量加稿。已合格的全部保留，达到每日数量后继续补缺少的一方。','');
    for (const [label,b] of [['今天',mix.balanceToday],['次日',mix.balanceNext]]) {
      out.push('- '+label+'按配比还需国货 '+b.gap.china+' 条、海外 '+b.gap.overseas+
        ' 条，补齐后为 '+b.target.china+' 条国货和 '+b.target.overseas+' 条海外。');
    }
    out.push('','配比缺口和栏目数量缺口有重叠，两者不相加。品牌归属待核的产品单列。','');
  }
  out.push(...regionLines(r.regions),...ownerLines(r.ownerReview));
  if(r.repairSummary){
    const s=r.repairSummary;
    out.push('## 存量卡片补证','',
      '按栏目和 ID 盘点，仍有 '+s.withGaps+' 项记录待补，其中 '+s.core+' 项涉及核心字段。累计已应用 '+s.applied+' 项，待复核 '+s.review+' 项，拦截 '+s.blocked+' 项，顺延 '+s.deferred+' 项。补证不计新增。','',
      '[查看缺项及逐件回执](/data/review/card-gaps.json)','');
  }
  if(r.flash?.withVideo!=null)out.push('## 发布快讯视频','',
    '今日入库快讯中有 '+r.flash.withVideo+' 条已附核验视频。正式站带视频的快讯数为 '+(r.flash.liveVideoIds?.length??'未核实')+'。视频补证与原稿只计一次。','');
  out.push('## 查验记录','',
    '[逐项数据](/data/inbox/reports/'+r.day+'.json) · [收稿回执](/data/queue/receipts) · [备稿库存](/data/queue/reserve) · [暂缓清单](/data/review/holds)',
    '', '北京时间 09:00 和 21:00 各检查一次，满足审核并积累至少 10 个不同内容 ID 才能触发。一天最多两次，错过时段顺延。正式站数字以生成本报时的实际查询为准。',
    '', '[收稿流水线](https://github.com/ssblue574/aivablue1.0/actions/workflows/merge-inbox.yml) · [次日实图预演](https://github.com/ssblue574/aivablue1.0/actions/workflows/reserve-check.yml) · [日批发布](https://github.com/ssblue574/aivablue1.0/actions/workflows/daily-release.yml)','');
  return out.join('\n');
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
    const board=path.join(dir,'README.md');
    if(await fs.lstat(board).then(x=>!x.isFile()).catch(e=>{if(e.code==='ENOENT')return false;throw e}))throw Error('日报路径异常');
    await fs.writeFile(board,dashboard(report));
  }
  console.log(raw);
  if(process.env.GITHUB_STEP_SUMMARY){
    const msg=['### '+report.day+' 当日入库 '+report.uniqueAdmitted+' 条',
      '| 栏目 | 目标 | 入库 | 缺口 | 在途 | 滞留 | 应补 | 已上线 | 次日预演通过 | 次日待补 |',
      '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
      ...Object.values(report.channels).map(n=>'| '+[n.label,n.target,n.admitted,n.gap,n.waiting,n.stalled,n.writeNow,n.visible??'未核实',n.rehearsed,n.verifiedReserveGap].join(' | ')+' |'),
      '', '- 优先补稿 '+(report.priority.map(k=>report.channels[k].label).join('、')||'各栏已达目标，合格继续'),
      ...['balanceToday','balanceNext'].flatMap((key,i)=>{
        const b=report.productDiscovery[key];
        return b?['- '+(i?'明日备稿':'今日入库')+'按品牌归属还需国货 '+b.gap.china+'，海外 '+b.gap.overseas]:[];
      }),
      '- 近七日有入库记录的产品按品牌归属计，中国 '+report.productDiscovery.lastSevenDays.china+'，海外 '+report.productDiscovery.lastSevenDays.overseas+'，待核 '+report.productDiscovery.lastSevenDays.unknown,
      ...(report.productDiscovery.prioritizeOverseas?['- 中国品牌高于选题参考比例，优先查找海外细分产品']:[]),
      '- 运行库当日新增 '+report.admittedIds.length+'，线上可读 '+(report.liveIds?.length??'未核实')+'，暂缓产品 '+report.heldProducts.length,'',
      ...releaseLines(report.publication),...ownerLines(report.ownerReview)];
    await fs.appendFile(process.env.GITHUB_STEP_SUMMARY,msg.join('\n')+'\n');
  }
}
