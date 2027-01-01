// Import *evidence-qualified research candidates*, not drafts, approvals or publication.
// Only the default-branch plan workflow runs this code. The mailbox ref is data only.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { isIP } from 'node:net';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const CHANNELS=new Set(['product','intel','startup','flash','classic']);
const LINES=new Set(['科技','海外品牌','国货自有']);
const MAX_FILES=300, MAX_BYTES=128*1024;
const idOk=s=>typeof s==='string'&&s.length<=120&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);
const text=(x,n=1)=>typeof x==='string'&&x.trim().length>=n&&x.length<=2000;
const sha=s=>createHash('sha256').update(s).digest('hex');
function url(raw) {
  try {
    const u=new URL(raw);
    const h=u.hostname.toLowerCase();
    if(u.protocol!=='https:'||u.username||u.password||u.port||!h.includes('.')||isIP(h)||/\.(?:local|internal|localhost|test)$/.test(h))return '';
    u.hash='';
    for(const k of [...u.searchParams.keys()])if(/^(utm_|ref$|fbclid$|gclid$|msclkid$)/i.test(k))u.searchParams.delete(k);
    u.searchParams.sort();return u.href.replace(/\/$/,'');
  } catch{return '';}
}
function domain(raw){
  const host=new URL(raw).hostname.toLowerCase().split('.');
  // Conservative site-family grouping for common multi-part public suffixes.
  // This is a duplicate filter, not proof of independent reporting.
  const suffix=host.slice(-2).join('.');
  return host.slice(/^(?:co|com|org|net|gov|ac|edu)\.[a-z]{2}$/.test(suffix)?-3:-2).join('.');
}
function dayOk(s){return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;}
const age=(d,day)=>(Date.parse(day)-Date.parse(d))/86400000;
const shift=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
function checkedAt(s,day){
  if(typeof s!=='string'||!/(?:Z|[+-]\d\d:\d\d)$/.test(s)||!Number.isFinite(Date.parse(s)))return false;
  const d=new Date(Date.parse(s)+28800000).toISOString().slice(0,10);
  return age(d,day)>=0&&age(d,day)<=2;
}
const same=(a,b)=>url(a)&&url(a)===url(b);
const normalizedTitle=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\s]+/gu,'');
function fail(reason){return {ok:false,reason};}
function validate(packet,day,capacity){
  // Opt-in, research-only product packets must not carry a partial or rejected image.
  const research=packet?.status==='visual-research' && packet.candidate?.channel==='product';
  if(packet?.schemaVersion!==1||(!research&&packet?.status!=='ready'))return fail('not-ready: only schemaVersion=1/status=ready or product visual-research');
  const c=packet.candidate??{}, e=packet.evidence??{}, ch=c.channel;
  if(!idOk(c.id)||!idOk(packet.eventKey)||!CHANNELS.has(ch)||!text(c.title,6)||!dayOk(c.occurredAt)||!text(c.occurredAtBasis,6))return fail('invalid event identity or date basis');
  if(ch==='product'?!LINES.has(c.line):c.line!==(ch==='classic'?'精选':'资讯'))return fail('invalid channel/line');
  const days=age(c.occurredAt,day), max=capacity?.limits?.maxAgeDays?.[ch];
  if(days<0 || (ch==='classic'?(days===0||c.occurredAt.slice(5)!==day.slice(5)||c.eventType!=='archival-reference'):(!Number.isFinite(max)||days>max)))return fail('outside occurrence window');
  if(!url(c.sourceUrl)||!Array.isArray(c.sources)||c.sources.length>12)return fail('invalid sources');
  const sourceUrls=[...new Set(c.sources.map(url))];
  if(sourceUrls.includes('')||!sourceUrls.includes(url(c.sourceUrl)))return fail('primary not in sources');
  const min=Math.max((capacity?.limits?.minSources?.[ch]??2),({product:3,intel:2,startup:2,flash:1,classic:1})[ch]);
  if(new Set(sourceUrls.map(domain)).size<min)return fail('insufficient distinct source site families');
  if(!Array.isArray(e.sources)||e.sources.length>12)return fail('missing source evidence');
  const docs=e.sources.filter(s=>s?.readable===true&&s.httpStatus===200&&checkedAt(s.checkedAt,day)&&url(s.url)&&['official','independent','supporting','archive'].includes(s.role));
  if(!sourceUrls.every(u=>docs.some(s=>same(s.url,u))))return fail('unverified source URL');
  const officialDoc=docs.find(s=>same(s.url,c.sourceUrl)&&(s.role==='official'||(ch==='classic'&&s.role==='archive')));
  if(!officialDoc)return fail('missing official/archival primary evidence');
  if(['intel','startup','product'].includes(ch)&&!docs.some(s=>s.role==='independent'&&domain(url(s.url))!==domain(url(c.sourceUrl))&&sourceUrls.includes(url(s.url))))return fail('missing independent source evidence');
  const im=e.image??{};
  if(research){
    if(Object.hasOwn(e,'image')||Object.keys(c).some(k=>/^(image|cover|visual|model3d)/i.test(k)))
      return fail('visual-research must have no media or permission claims');
  }else{
    if(!url(c.imageSourceUrl)||!url(c.imageLicenseUrl)||!text(c.imageCredit,3)||same(c.imageSourceUrl,c.imageLicenseUrl)||sourceUrls.includes(url(c.imageSourceUrl)))return fail('missing exact image/credit/license trio');
    // AGENTS.md: permission is separate evidence, never a factual or price source.
    // Check before adding to the plan, not only after a writer submits a draft.
    const license=url(c.imageLicenseUrl);
    if(sourceUrls.includes(license)||(ch==='product'&&[c.priceSourceUrl,c.chinaPrice?.sourceUrl].some(u=>same(u,license))))
      return fail('image license must be independent of factual and price sources');
    if(im.url!==c.imageSourceUrl||im.licenseUrl!==c.imageLicenseUrl||im.httpStatus!==200||!/^image\/(?:jpeg|png|webp|gif|avif|tiff)$/i.test(im.contentType??'')||!checkedAt(im.checkedAt,day)||im.licenseReviewed!==true||im.licenseHttpStatus!==200||!checkedAt(im.licenseCheckedAt,day)||!text(im.permissionSummary,8)||im.exactMatch!==true||im.rightsScope!==(ch==='product'?'product-card':'editorial'))return fail('image evidence or usage scope not confirmed');
  }
  // Never trust or propagate flags that let the planner bypass its own source checks.
  const clean={id:c.id,channel:ch,line:c.line,title:c.title.trim(),occurredAt:c.occurredAt,
    occurredAtBasis:c.occurredAtBasis.trim(),sourceUrl:c.sourceUrl,sources:[...new Map(c.sources.map(s=>[url(s),s])).values()],
    ...(research?{visualResearch:true}:{imageSourceUrl:c.imageSourceUrl,imageLicenseUrl:c.imageLicenseUrl,imageCredit:c.imageCredit.trim()}),
    official:false,singleSourceOk:false,rssEventKey:packet.eventKey,
    market:text(c.market)?c.market.trim():'',...(text(c.excerpt)?{excerpt:c.excerpt.trim().slice(0,500)}:{})};
  if(ch==='startup'){
    if(!text(c.vendor)||!text(c.founded)||!text(c.location)||!text(c.customerType)||!text(c.stage))return fail('startup company/phase evidence missing');
    Object.assign(clean,{vendor:c.vendor,founded:c.founded,location:c.location,customerType:c.customerType,stage:c.stage,
      sourceRoles:sourceUrls.map(u=>docs.find(s=>same(s.url,u))?.role),independentConfirmation:true});
  }
  if(ch==='flash'){
    if(c.eventOccurred!==true||!text(c.eventName)||!same(c.eventSourceUrl,c.sourceUrl))return fail('flash event not proved held');
    if(/^https:\/\/prtimes\.jp\//i.test(c.sourceUrl)&&c.publicationChecked!==true)return fail('PR TIMES source publication date not checked');
    Object.assign(clean,{eventName:c.eventName,eventSourceUrl:c.eventSourceUrl,launch:true,publicationChecked:c.publicationChecked===true});
  }
  if(ch==='classic')clean.eventType='archival-reference';
  if(ch==='product'){
    let p=c.price, cp=c.chinaPrice, links=c.purchaseLinks;
    const priceOk=p=>p&&typeof p.value==='number'&&Number.isFinite(p.value)&&p.value>0&&/^[A-Z]{3}$/.test(p.currency??'');
    if(!text(c.brand)||!/^[A-Z]{2}$/.test(c.brandCountry??'')||!url(c.brandOriginUrl)||!text(c.model)||!text(c.category)||!text(c.market)||!text(c.smartFeature,12)||!url(c.smartSourceUrl)||!priceOk(p)||!url(c.priceSourceUrl)||!priceOk(cp)||cp.currency!=='CNY'||!url(cp.sourceUrl)||!dayOk(cp.checkedOn)||age(cp.checkedOn,day)<0||age(cp.checkedOn,day)>2||!Array.isArray(links)||links.length>20||!links.some(l=>l?.market==='中国大陆'&&url(l.url)&&text(l.name))||e.product?.sameModel!==true||e.product?.available!==true||(!research&&im.officialImage!==true))return fail('product exact model/official image/price/smart feature/Mainland availability evidence missing');
    if(![c.brandOriginUrl,c.smartSourceUrl,c.priceSourceUrl,cp.sourceUrl,...links.filter(l=>url(l?.url)).map(l=>l.url)].every(u=>docs.some(s=>same(s.url,u))))return fail('product commercial evidence URL unchecked');
    Object.assign(clean,{brand:c.brand,brandCountry:c.brandCountry,brandOriginUrl:c.brandOriginUrl,model:c.model,category:c.category,
      useCase:text(c.useCase)?c.useCase:c.category,smartFeature:c.smartFeature,smartSourceUrl:c.smartSourceUrl,
      price:{value:p.value,currency:p.currency},priceSourceUrl:c.priceSourceUrl,
      chinaPrice:{value:cp.value,currency:'CNY',sourceUrl:cp.sourceUrl,checkedOn:cp.checkedOn},
      purchaseLinks:links.filter(l=>url(l?.url)&&text(l.name)&&text(l.market)).map(l=>({name:l.name,url:l.url,market:l.market}))});
  }
  return {ok:true,clean};
}
async function json(file,missing){try{return JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code==='ENOENT')return missing;throw e;}}
async function list(dir){return fs.readdir(dir).catch(e=>{if(e.code==='ENOENT')return [];throw e;});}
async function save(file,obj){
  const body=JSON.stringify(obj,null,2)+'\n';
  let old;try{old=await fs.readFile(file,'utf8');}catch(e){if(e.code!=='ENOENT')throw e;}
  if(old===body)return;
  await fs.mkdir(path.dirname(file),{recursive:true});
  const tmp=file+'.tmp-'+process.pid;await fs.writeFile(tmp,body,{flag:'wx'});await fs.rename(tmp,file);
}
function git(root,args,options={}){return execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:8*1024*1024,...options});}
function mailboxFiles(root,ref,day){
  if(!/^[0-9a-f]{40}$/.test(ref??''))throw Error('mailbox must be pinned commit SHA');
  const pinned=git(root,['rev-parse','--verify',ref+'^{commit}']).trim();
  if(pinned!==ref)throw Error('mailbox ref mismatch');
  const days=[day,shift(day,-1),shift(day,-2)];
  const raw=git(root,['ls-tree','-r','-l','-z',ref,'--',...days.map(d=>'rss-handoff/'+d)]);
  return raw.split('\0').filter(Boolean).map(line=>{
    const [meta,file]=line.split('\t');const [mode,type,blob,size]=meta.trim().split(/\s+/);
    return {file,mode,type,blob,size:Number(size)};
  }).filter(x=>/^rss-handoff\/\d{4}-\d{2}-\d{2}\/[a-z0-9]+(?:-[a-z0-9]+)*\.json$/.test(x.file??'')).sort((a,b)=>b.file.localeCompare(a.file));
}
function indexRows(rows){const id=new Map(),urls=new Map(),events=new Map(),titles=new Map();function add(row,origin){
    if(!row||typeof row.id!=='string')return;
    const info={id:row.id,origin,row};if(!id.has(row.id))id.set(row.id,info);
    const primary=url(row.sourceUrl||row.primaryUrl||row.sources?.[0]);
    if(primary){const bucket=urls.get(primary)??[];bucket.push(info);urls.set(primary,bucket);}
    if(row.rssEventKey&&!events.has(row.rssEventKey))events.set(row.rssEventKey,info);
    const t=normalizedTitle(row.title??row.name);if(t){const bucket=titles.get(t)??[];bucket.push(info);titles.set(t,bucket);}
  }for(const [r,o] of rows)add(r,o);return {id,urls,events,titles,add};}
async function existing(root,target,prior){
  const pairs=[];
  async function scan(rel,depth){
    const d=path.join(root,rel);
    const entries=await fs.readdir(d,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
    for(const entry of entries){
      if(entry.isDirectory()&&depth>0){await scan(rel+'/'+entry.name,depth-1);continue;}
      if(!entry.isFile()||!entry.name.endsWith('.json')||entry.name==='last-run.json')continue;
      const f=path.join(d,entry.name);if(f===target)continue;
      const rows=await json(f,[]);for(const item of Array.isArray(rows)?rows:[rows])pairs.push([item,rel]);
    }
  }
  for(const [rel,depth] of [['data/queue/candidates',0],['data/inbox',0],['data/inbox/pending-review',0],
    ['data/inbox/rejected',2],['data/inbox/done',1],['data/library',0],['data/queue/reserve',1]])await scan(rel,depth);
  // Runtime wins over a duplicated candidate. The existing planner performs
  // its own independent read of the runtime and existing drafts afterwards.
  for(const rel of ['public/editorial-runtime.json','copy-of-hardwaremind-ai---global-decision-platform (3)/public/editorial-runtime.json']){
    const rt=await json(path.join(root,rel),null);if(rt){for(const g of ['cards','articles','classics'])for(const item of rt[g]??[])pairs.unshift([item,'runtime']);break;}
  }
  for(const r of prior)pairs.push([r,'rss-handoff']);
  return indexRows(pairs);
}
export async function importRssHandoff({root=ROOT,day,ref,dry=false}={}){
  if(!dayOk(day))throw Error('invalid Beijing day');
  const capacity=await json(path.join(root,'data/config/capacity.json'),null);
  if(!capacity?.limits)throw Error('capacity config unavailable');
  const target=path.join(root,'data/queue/candidates',day+'-rss-handoff.json');
  const receiptFile=path.join(root,'data/queue/rss-receipts',day+'.json');
  const prior=await json(target,[]);if(!Array.isArray(prior))throw Error('existing RSS candidate file invalid');
  const idx=await existing(root,target,prior);
  const old=await json(receiptFile,{records:[]});if(!Array.isArray(old.records))throw Error('existing RSS receipt invalid');
  const records=new Map(old.records.map(r=>[r.file,r]));let files=mailboxFiles(root,ref,day);
  // Prioritize never-processed files if a batch exceeds the bounded run budget.
  files.sort((a,b)=>Number(records.get(a.file)?.blob===a.blob)-Number(records.get(b.file)?.blob===b.blob)||b.file.localeCompare(a.file));
  const out=[...prior];let imported=0;
  for(const f of files.slice(0,MAX_FILES)){
    const row={file:f.file,blob:f.blob,mailboxCommit:ref,status:'blocked'};
    if(f.mode!=='100644'||f.type!=='blob'||!Number.isSafeInteger(f.size)||f.size>MAX_BYTES){row.reason='not a bounded regular JSON blob';records.set(f.file,row);continue;}
    let p;
    try{const raw=git(root,['show',ref+':'+f.file],{encoding:'buffer',maxBuffer:MAX_BYTES+1024});row.packetSha256=sha(raw);const decoded=new TextDecoder('utf-8',{fatal:true}).decode(raw);p=JSON.parse(decoded);}
    catch{row.reason='invalid JSON packet';records.set(f.file,row);continue;}
    row.eventKey=idOk(p?.eventKey)?p.eventKey:null;row.requestedId=idOk(p?.candidate?.id)?p.candidate.id:null;
    if(!row.eventKey||path.basename(f.file)!==row.eventKey+'.json'){row.reason='packet filename/event key mismatch';records.set(f.file,row);continue;}
    const check=validate(p,day,capacity);
    if(!check.ok){row.reason=check.reason;records.set(f.file,row);continue;}
    const c=check.clean;
    const byId=idx.id.get(c.id);
    const dateMarketMatch=d=>d.row.occurredAt===c.occurredAt&&(d.row.channel===c.channel||(!d.row.channel&&d.origin==='runtime'))&&(c.channel!=='product'||String(d.row.market??'')===c.market);
    const titleMatch=d=>normalizedTitle(d.row.title??d.row.name)===normalizedTitle(c.title);
    const matching=idx.events.get(c.rssEventKey)||(idx.urls.get(url(c.sourceUrl))??[]).find(d=>dateMarketMatch(d)||(titleMatch(d)&&(d.row.channel===c.channel||(!d.row.channel&&d.origin==='runtime'))&&(c.channel!=='product'||String(d.row.market??'')===c.market)))||(idx.titles.get(normalizedTitle(c.title))??[]).find(dateMarketMatch);
    if(byId&&!matching){row.reason='id conflict: existing different event';records.set(f.file,row);continue;}
    const d=matching||byId;
    if(byId&&matching&&byId.id!==matching.id){row.reason='id conflict: source event mapped to another ID';records.set(f.file,row);continue;}
    if(d){
      row.status=d.origin==='runtime'?'already-in-runtime':d.origin==='rss-handoff'?'already-imported':'existing-candidate-or-draft';
      row.candidateId=d.id;row.origin=d.origin;row.reason='deduplication: existing event/source/title; not a new import';
    }else{
      out.push(c);idx.add(c,'rss-handoff');row.status='imported';row.candidateId=c.id;row.origin='rss-handoff';imported++;
    }
    records.set(f.file,row);
  }
  const result={date:day,mailboxCommit:ref,mailboxFiles:files.length,processed:Math.min(files.length,MAX_FILES),
    deferred:Math.max(0,files.length-MAX_FILES),imported,records:[...records.values()].sort((a,b)=>a.file.localeCompare(b.file))};
  if(!dry){if(out.length)await save(target,out);await save(receiptFile,result);}
  return result;
}
export async function reconcileRssPlan({root=ROOT,day,dry=false}={}){
  if(!dayOk(day))throw Error('invalid Beijing day');
  const file=path.join(root,'data/queue/rss-receipts',day+'.json');
  const r=await json(file,null);if(!r)return null;
  const p=await json(path.join(root,'data/queue/plan',day+'-plan.json'),null);
  if(!p||p.date!==day||!Array.isArray(p.selected)||!Array.isArray(p.alternates))throw Error('same-day plan invalid');
  const selected=new Set(p.selected.map(x=>x.id)),alternate=new Set(p.alternates.map(x=>x.id));
  const rejected=new Map((p.rejected??[]).map(x=>[x.id,x.reason]));
  const next={...r,planGeneratedAt:p.generatedAt??null,records:r.records.map(x=>{
    if(!x.candidateId||!['imported','already-imported','existing-candidate-or-draft'].includes(x.status))return x;
    return {...x,planStatus:selected.has(x.candidateId)?'selected':alternate.has(x.candidateId)?'alternate':rejected.has(x.candidateId)?'not-selected':'not-in-plan',...(rejected.has(x.candidateId)?{planReason:rejected.get(x.candidateId)}:{})};
  })};
  if(!dry)await save(file,next);return next;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const arg=k=>{const i=process.argv.indexOf(k);return i<0?undefined:process.argv[i+1];};
  try{let r=process.argv.includes('--reconcile')?await reconcileRssPlan({day:arg('--date'),dry:process.argv.includes('--dry')}):await importRssHandoff({day:arg('--date'),ref:arg('--ref'),dry:process.argv.includes('--dry')});console.log(JSON.stringify(r));}
  catch(e){console.error('RSS handoff failed:',e.message);process.exitCode=1;}
}
