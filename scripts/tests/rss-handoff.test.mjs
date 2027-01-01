import { receive } from '../receive-drafts.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { importRssHandoff,reconcileRssPlan } from '../import-rss-handoff.mjs';
const sourceRoot=fileURLToPath(new URL('../../',import.meta.url));
const DAY='2026-12-24', CHECKED=DAY+'T10:00:00Z';
const git=(root,args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
async function put(root,rel,value){const p=path.join(root,rel);await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p,JSON.stringify(value,null,2)+'\n');}
async function read(root,rel){return JSON.parse(await fs.readFile(path.join(root,rel),'utf8'));}
function packet(key='demo-intel-event',over={}){
  const c={id:key,channel:'intel',line:'资讯',title:'Synthetic verified technology announcement '+key,occurredAt:DAY,occurredAtBasis:'Original official announcement date',
    sourceUrl:'https://vendor.example.com/news/'+key,sources:['https://vendor.example.com/news/'+key,'https://journal.example.org/report/'+key,'https://research.example.net/news/'+key],
    imageSourceUrl:'https://vendor.example.com/media/'+key+'.jpg',imageLicenseUrl:'https://vendor.example.com/media/'+key+'/permission',imageCredit:'Synthetic test author',official:true,singleSourceOk:true,sourceMaxAgeDays:999,...over};
  return {schemaVersion:1,status:'ready',eventKey:key,candidate:c,evidence:{sources:c.sources.map((url,i)=>({url,role:i===0?'official':'independent',httpStatus:200,readable:true,checkedAt:CHECKED})),image:{url:c.imageSourceUrl,licenseUrl:c.imageLicenseUrl,httpStatus:200,contentType:'image/jpeg',checkedAt:CHECKED,licenseReviewed:true,licenseHttpStatus:200,licenseCheckedAt:CHECKED,permissionSummary:'Synthetic explicit editorial permission',exactMatch:true,rightsScope:c.channel==='product'?'product-card':'editorial'}}};
}
async function mailbox(root,packets,extra=[]){
  for(const p of packets)await put(root,'rss-handoff/'+DAY+'/'+p.eventKey+'.json',p);
  for(const [name,content] of extra){const p=path.join(root,'rss-handoff',DAY,name);await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p,content);}
  git(root,['add','rss-handoff']);git(root,['-c','user.name=fixture','-c','user.email=fixture@example.com','commit','-m','synthetic mailbox data only']);return git(root,['rev-parse','HEAD']);
}
async function setup(t){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'aiva-rss-bridge-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  git(root,['init','-q']);
  await fs.mkdir(path.join(root,'scripts'),{recursive:true});
  for(const f of ['plan-queue.mjs','product-discovery.mjs','product-visual-trial.mjs','product-visual-routing.mjs'])await fs.copyFile(path.join(sourceRoot,'scripts',f),path.join(root,'scripts',f));
  await fs.mkdir(path.join(root,'data/config'),{recursive:true});
  await fs.copyFile(path.join(sourceRoot,'data/config/capacity.json'),path.join(root,'data/config/capacity.json'));
  await put(root,'public/editorial-runtime.json',{cards:[],articles:[],classics:[]});
  await put(root,'data/queue/candidates/'+DAY+'.json',[]);
  return root;
}
const candidatePath='data/queue/candidates/'+DAY+'-rss-handoff.json',receiptPath='data/queue/rss-receipts/'+DAY+'.json';
test('ready handoff reaches the unchanged planner; no waiver or protected file changes',async t=>{
  const root=await setup(t);const file='data/queue/candidates/'+DAY+'.json';
  const base=await fs.readFile(path.join(root,file),'utf8'),runtime=await fs.readFile(path.join(root,'public/editorial-runtime.json'),'utf8');
  const good=packet();const ref=await mailbox(root,[good]);
  const dry=await importRssHandoff({root,day:DAY,ref,dry:true});assert.equal(dry.imported,1);await assert.rejects(fs.access(path.join(root,candidatePath)),{code:'ENOENT'});
  let a=await importRssHandoff({root,day:DAY,ref});assert.equal(a.imported,1);
  const c=await read(root,candidatePath);assert.equal(c.length,1);assert.equal(c[0].official,false);assert.equal(c[0].singleSourceOk,false);assert.equal(c[0].sourceMaxAgeDays,undefined);
  execFileSync(process.execPath,[path.join(root,'scripts/plan-queue.mjs'),'--date',DAY],{cwd:root});
  const plan=await read(root,'data/queue/plan/'+DAY+'-plan.json');
  assert.equal(plan.selected.some(x=>x.id===good.candidate.id),true);
  let receipt=await reconcileRssPlan({root,day:DAY});assert.equal(receipt.records[0].planStatus,'selected');
  a=await importRssHandoff({root,day:DAY,ref});assert.equal(a.imported,0);assert.equal(a.records[0].status,'already-imported');assert.equal((await read(root,candidatePath)).length,1);
  assert.equal(await fs.readFile(path.join(root,file),'utf8'),base);assert.equal(await fs.readFile(path.join(root,'public/editorial-runtime.json'),'utf8'),runtime);
  await assert.rejects(fs.access(path.join(root,'data/inbox')),{code:'ENOENT'});
  await assert.rejects(fs.access(path.join(root,'data/review')),{code:'ENOENT'});
});
test('hold, image permission, source family, dates, unsafe URL and product evidence block independently',async t=>{
  const root=await setup(t),hold=packet('hold-real-event');hold.status='hold';
  const image=packet('missing-license');image.evidence.image.licenseReviewed=false;
  const source=packet('same-domain',{sources:['https://vendor.example.com/news/a','https://blog.example.com/news/b','https://press.example.com/news/c'],sourceUrl:'https://vendor.example.com/news/a'});
  const stale=packet('stale',{occurredAt:'2026-12-15'});
  const future=packet('future',{occurredAt:'2026-12-25'});
  const unsafe=packet('unsafe',{imageSourceUrl:'https://127.0.0.1/image.jpg'});
  const product=packet('product-incomplete',{channel:'product',line:'海外品牌'});
  const independent=packet('independent-missing');independent.evidence.sources.forEach(s=>s.role='official');
  const ref=await mailbox(root,[hold,image,source,stale,future,unsafe,product,independent],[['bad-json.json','{']]);
  const r=await importRssHandoff({root,day:DAY,ref});
  assert.equal(r.imported,0);assert.equal(r.records.length,9);assert.ok(r.records.every(x=>x.status==='blocked'));
  assert.ok(r.records.some(x=>x.reason.includes('usage scope')));assert.ok(r.records.some(x=>x.reason.includes('distinct source')));
  assert.ok(r.records.some(x=>x.reason.includes('product exact model')));await assert.rejects(fs.access(path.join(root,candidatePath)),{code:'ENOENT'});
  assert.equal((await read(root,receiptPath)).records.length,9);
});
test('duplicate candidate URL, runtime event and conflicting ID never replace an original',async t=>{
  const root=await setup(t);
  const fromQueue=packet('from-queue'),fromRuntime=packet('from-runtime'),same=packet('same-event'),again=packet('same-new-event');
  again.candidate.sourceUrl=same.candidate.sourceUrl;again.candidate.sources=same.candidate.sources;again.evidence.sources=same.evidence.sources;
  const existing={...fromQueue.candidate,id:'owner-candidate-original'};
  const known={...fromRuntime.candidate,id:'owner-runtime-original'};
  await put(root,'data/queue/candidates/'+DAY+'.json',[existing]);
  await put(root,'public/editorial-runtime.json',{cards:[],articles:[known],classics:[]});
  const conflict=packet('collision',{id:'owner-candidate-original'});
  const ref=await mailbox(root,[fromQueue,fromRuntime,same,again,conflict]);const r=await importRssHandoff({root,day:DAY,ref});
  assert.equal(r.imported,1);assert.equal(r.records.find(x=>x.eventKey==='from-queue').candidateId,existing.id);
  assert.equal(r.records.find(x=>x.eventKey==='from-runtime').status,'already-in-runtime');
  assert.equal(r.records.find(x=>x.eventKey==='collision').status,'blocked');
  assert.equal((await read(root,'data/queue/candidates/'+DAY+'.json'))[0].id,existing.id);
});
test('no code execution, invalid filename/ref rejected and held data not mistaken for selection',async t=>{
  const root=await setup(t);const good=packet('identity-ok');
  const ref=await mailbox(root,[good],[['other-name.json',JSON.stringify(packet('different-key'))],['script.json','{"schemaVersion":1,"status":"hold"}']]);
  await assert.rejects(importRssHandoff({root,day:DAY,ref:'main'}),/pinned/);
  const r=await importRssHandoff({root,day:DAY,ref});assert.equal(r.imported,1);
  assert.equal(r.records.find(x=>x.file.endsWith('other-name.json')).status,'blocked');
  await assert.rejects(reconcileRssPlan({root,day:DAY}),/same-day plan invalid/);
});
test('all five channels accept only their evidence shape; shared secondary URL is not event identity',async t=>{
  const root=await setup(t);
  const product=packet('special-sensor-test',{channel:'product',line:'海外品牌',market:'美国',brand:'Fixture Instruments',brandCountry:'US',brandOriginUrl:'https://vendor.example.com/about',model:'FS-42',category:'环境感知',useCase:'环境测量',smartFeature:'自动分析传感输入并输出用户可读环境数据',smartSourceUrl:'https://vendor.example.com/smart',price:{value:200,currency:'USD'},priceSourceUrl:'https://vendor.example.com/store',chinaPrice:{value:1680,currency:'CNY',sourceUrl:'https://shop.example.org/model',checkedOn:DAY},purchaseLinks:[{name:'Fixture China retailer',url:'https://shop.example.org/model',market:'中国大陆'}]});
  product.evidence.product={sameModel:true,available:true};product.evidence.image.officialImage=true;
  for(const u of [product.candidate.brandOriginUrl,product.candidate.smartSourceUrl,product.candidate.priceSourceUrl,product.candidate.chinaPrice.sourceUrl])product.evidence.sources.push({url:u,role:'supporting',readable:true,httpStatus:200,checkedAt:CHECKED});
  const startup=packet('startup-test',{channel:'startup',line:'资讯',vendor:'Fixture Startup',founded:'2024',location:'US',customerType:'industrial',stage:'paid pilot'});
  const flash=packet('flash-test',{channel:'flash',line:'资讯',eventOccurred:true,eventName:'Fixture event',eventSourceUrl:'https://vendor.example.com/news/flash-test'});
  const classic=packet('classic-test',{channel:'classic',line:'精选',occurredAt:'1999-12-24',occurredAtBasis:'Museum source date',eventType:'archival-reference'});
  classic.evidence.sources[0].role='archive';
  const a=packet('secondary-link-a'),b=packet('secondary-link-b');b.candidate.sources[1]=a.candidate.sources[1];b.evidence.sources[1].url=a.candidate.sources[1];
  const ref=await mailbox(root,[product,startup,flash,classic,a,b]);const r=await importRssHandoff({root,day:DAY,ref});
  assert.equal(r.imported,6,r.records.map(x=>x.reason).join('\n'));const c=await read(root,candidatePath);assert.equal(new Set(c.map(x=>x.channel)).size,5);
  assert.ok(c.some(x=>x.channel==='product'&&x.chinaPrice.currency==='CNY'&&!x.official));
  // The separate research path never converts a rejected/partial ready packet.
  const lead=structuredClone(product);
  lead.status='visual-research';
  lead.candidate.id=lead.eventKey='distinct-hardware';
  lead.candidate.title='Distinct hardware trial candidate';
  lead.candidate.sourceUrl=lead.candidate.sources[0]=lead.evidence.sources[0].url='https://vendor.example.com/news/distinct';
  for(const k of ['imageSourceUrl','imageLicenseUrl','imageCredit'])delete lead.candidate[k];
  delete lead.evidence.image;
  const bad=(id)=>{const p=structuredClone(lead);p.candidate.id=p.eventKey=id;return p};
  const partial=bad('partial'), unverified=bad('unverified'), ready=bad('ready'), wrong=bad('wrong-channel');
  partial.candidate.imageCredit='unreviewed';
  unverified.evidence.product.available=false;
  ready.status='ready';
  wrong.candidate.channel='intel';wrong.candidate.line='资讯';
  const trial=await importRssHandoff({root,day:DAY,ref:await mailbox(root,[lead,partial,unverified,ready,wrong])});
  assert.equal(trial.imported,1,JSON.stringify(trial.records));
  assert.equal(trial.records.filter(x=>x.status==='blocked').length,4);
  const row=(await read(root,candidatePath)).find(c=>c.id==='distinct-hardware');
  assert.ok(row.visualResearch && !row.imageSourceUrl && !row.imageCredit && !row.imageLicenseUrl);
});

test('reject license reused as primary, secondary or price evidence before selection',async t=>{
  const root=await setup(t);
  const primary=packet('license-primary'), secondary=packet('license-secondary');
  const price=packet('license-price',{channel:'product',line:'科技'});
  const valid=packet('independent-license');
  primary.evidence.image.licenseUrl=primary.candidate.imageLicenseUrl=primary.candidate.sourceUrl;
  secondary.evidence.image.licenseUrl=secondary.candidate.imageLicenseUrl=secondary.candidate.sources[1]+'?utm_source=test#credit';
  price.candidate.priceSourceUrl=price.candidate.imageLicenseUrl;
  const ref=await mailbox(root,[primary,secondary,price,valid]);
  const r=await importRssHandoff({root,day:DAY,ref});
  assert.equal(r.imported,1);
  assert.deepEqual((await read(root,candidatePath)).map(c=>c.id),[valid.candidate.id]);
  assert.equal(r.records.filter(x=>x.status==='blocked'&&x.reason.includes('image license must be independent')).length,3);
});

const fixtureRuntime = 'copy-of-hardwaremind-ai---global-decision-platform (3)/public/editorial-runtime.json';

function draft(id, extra = {}) {
  const url = extra.sourceUrl ?? 'https://research.example.org/' + id;
  return {
    id, channel: 'intel', line: '资讯', kind: 'headline', title: '光学实验室的仪器测量记录 ' + id,
    lead: '实验室公布测量数据。', content: '正文'.repeat(260), insight: '需要继续验证。',
    occurredAt: DAY, source: '实验室', sourceUrl: url,
    verifiedSources: [url, 'https://news.example.net/' + id],
    imageStatus: 'real', imageSourceUrl: 'https://research.example.org/images/' + id + '.jpg',
    imageLicenseUrl: 'https://research.example.org/media-terms', imageCredit: '实验室，供新闻报道使用',
    ...extra,
  };
}


test('same ID -> selected -> queued -> reserve, with no production writes',async t=>{
  const root=await setup(t);
  await put(root,fixtureRuntime,{cards:[],articles:[],classics:[]});
  const p=packet('intel-synthetic-bridge'), c=p.candidate;
  const ref=await mailbox(root,[p]);
  await importRssHandoff({root,day:DAY,ref});
  execFileSync(process.execPath,[path.join(root,'scripts/plan-queue.mjs'),'--date',DAY],{cwd:root});
  const rec=(await reconcileRssPlan({root,day:DAY})).records[0];
  assert.equal(rec.planStatus,'selected');
  const id=rec.candidateId;
  assert.equal(id,c.id);
  const x=draft(id,{sourceUrl:c.sourceUrl,verifiedSources:c.sources,imageSourceUrl:c.imageSourceUrl,imageLicenseUrl:c.imageLicenseUrl,occurredAt:DAY,occurredAtBasis:c.occurredAtBasis});
  await put(root,'submissions/'+DAY+'/'+id+'.json',x);
  git(root,['add','submissions']);git(root,['-c','user.name=fixture','-c','user.email=fixture@example.com','commit','-m','test']);
  git(root,['update-ref','refs/remotes/origin/codex/aiva-drafts','HEAD']);
  const got=await receive({root,day:DAY,required:true});
  assert.deepEqual(got.blocked,[]);
  assert.deepEqual(got.queued,[id]);
  assert.equal((await read(root,'data/queue/reserve/'+DAY+'/'+id+'.json')).id,id);
  assert.deepEqual((await receive({root,day:DAY,required:true})).queued,[]);
});
