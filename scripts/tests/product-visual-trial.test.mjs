import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readdir, copyFile, readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { productKey } from '../product-discovery.mjs';
import { reviewTemplate, visualTrial, planTrial, sevenDays } from '../product-visual-trial.mjs';
import { triage, triageBatch, originalDraft } from '../product-visual-routing.mjs';
import { checklist, deskData, renderDesk } from '../product-visual-desk.mjs';
import { snapshot } from '../product-visual-snapshot.mjs';

const day='2027-01-01';
const entry=(fields={})=>({
  id:'sample',channel:'product',title:'Acme controller',model:'SX-12',brand:'ACME',
  sources:['https://acme.example/news'],sourceUrl:'https://acme.example/news',
  imageSourceUrl:'https://assets.example/main.png',imageCredit:'Acme',
  imageLicenseUrl:'https://acme.example/license',...fields
});
const plan=(row=entry(),date=day)=>({date,selected:[row,{id:'flash',channel:'flash'}],alternates:[]});
const facts={verified:true,reviewRef:'test-record-1',gaps:[]};
const geometry={verified:true,sourceUrl:'https://acme.example/spec',dimensionsMm:[32,12.4,8]};
const photo={imageSourceUrl:'https://assets.example/main.png',imageCredit:'Acme',
  imageLicenseUrl:'https://acme.example/license',assetMatched:true,verified:true,
  validFrom:day,validThrough:day,grants:['online-display','product-card','edit']};
const review=(p=plan())=>({...reviewTemplate(p)[0],facts,geometry,photo});
const tmp=async t=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'aiva-visual-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const put=async (name,x)=>{
    const file=path.join(dir,'data',name);
    await mkdir(path.dirname(file),{recursive:true});
    await writeFile(file,typeof x==='string'?x:JSON.stringify(x));
  };
  return {dir,put};
};
test('a lead never signs its own evidence, even with valid-looking flags or official URLs',()=>{
  const p=plan(entry({facts,photo,geometry,verified:true,reviewRef:'x'}));
  p.alternates.push(entry(),entry({id:'other',imageSourceUrl:'https://user@images.example/a.jpg'}));
  const trial=visualTrial(p);
  assert.equal(trial.total,2);
  assert.equal(trial.withoutLink,1);
  assert.equal(trial.onlyPhotoRights,null);
  assert.equal(trial.factsVerified,0);
  assert.equal(trial.items.every(r=>r.card==='hold'&&r.detail==='hold'),true);
  assert.ok(!JSON.stringify(trial).includes('https://'));
  assert.deepEqual(triageBatch([review()],day).counts['cutout-review'],1);
});
test('independent records are bound to the day, SKU, facts, prices, source and asset',()=>{
  const p=plan(),record=review(p);
  assert.equal(visualTrial(p,[record]).items[0].card,'cutout');
  for(const field of ['model','brand','brandCountry','releaseVersion','title','market','occurredAt','sourceUrl',
    'smartFeature','smartSourceUrl','price','priceSourceUrl','chinaPrice','purchaseLinks','imageSourceUrl','imageCredit','imageLicenseUrl','specs']){
    const v=visualTrial(plan(entry({[field]:'new'})),[record]);
    assert.deepEqual(v.stale,['sample'],field);
    assert.equal(v.factsVerified,0);
  }
  assert.equal(visualTrial(p,[{...record,day:'2027-01-02'}]).onlyPhotoRights,null);
  assert.deepEqual(visualTrial(p,[{...record,id:'unplanned'}]).unmatched,['unplanned']);
  assert.throws(()=>visualTrial(p,[record,record]),/重复/);
  assert.throws(()=>visualTrial(plan(entry(),'2026-02-29')),/日期/);
});
test('fact gaps and unmatched photos do not inflate the rights-only count',()=>{
  for(const invalid of [{...facts,reviewRef:' '},{...facts,gaps:['大陆价格']},{...facts,gaps:[null]},{...facts,verified:'yes'}]){
    const r=visualTrial(plan(),[{...review(),facts:invalid}]);
    assert.equal(r.onlyPhotoRights,null);assert.equal(r.items[0].queue,'facts-gap');
  }
  const t=visualTrial(plan(),[{...review(),photo:null}]);
  assert.equal(t.onlyPhotoRights,0);
  assert.equal(t.items[0].queue,'source-gap');
  assert.equal(t.items[0].card,'parameter-diagram');
  assert.equal(t.items[0].detail,'parameter-3d');
  const noEdit=visualTrial(plan(),[{...review(),photo:{...photo,grants:['online-display','product-card']}}]);
  assert.equal(noEdit.onlyPhotoRights,1);
  assert.equal(noEdit.items[0].queue,'edit-gap');
});
test('revoked, expired, self-referential, partial and malformed grants fail closed',()=>{
  for(const patch of [{verified:false},{validThrough:'2026-12-31'},{validFrom:'2027-01-02'},
    {perpetual:true},{revoked:true},{revoked:'false'},{validThrough:'2027-02-29'},
    {grants:['edit','product-card']},{grants:['edit','online-display']},
    {imageLicenseUrl:photo.imageSourceUrl+'?license=1#foo'},{imageLicenseUrl:entry().sourceUrl+'/?reuse'},
    {imageLicenseUrl:'https://u@outside.example/'},
    {imageLicenseUrl:'https://localhost/rights'},{imageLicenseUrl:'https://acme.example:3000/rights'}]){
    const t=triage({...review(),photo:{...photo,...patch}},day);
    assert.equal(t.queue,'rights-gap',JSON.stringify(patch));
    assert.equal(t.card,'parameter-diagram');
  }
  assert.equal(triage({...review(),photo:{...photo,perpetual:true,validThrough:null}},day).card,'cutout');
});
test('parameters, photo use and model distribution have independent requirements',()=>{
  const r=review();
  assert.equal(triage(r,day).detail,'parameter-3d');
  for(const dimensionsMm of [[1,2],[2,3,-1],[0,12,8],['120',4,6],[1,Infinity,2]]){
    const t=triage({...r,photo:null,geometry:{...geometry,dimensionsMm}},day);
    assert.equal(t.card,'infographic');assert.equal(t.detail,'static');
  }
  const model={assetRef:'acme.glb',assetMatched:true,verified:true,validFrom:day,perpetual:true,
    licenseUrl:'https://acme.example/terms',credit:'Acme',grants:['product-detail','online-display','model-distribution']};
  const t=triage({...r,photo:null,model},day);
  assert.equal(t.card,'parameter-diagram');assert.equal(t.detail,'licensed-3d');
  assert.equal(triage({...r,model:{...model,grants:photo.grants}},day).detail,'parameter-3d');
});
test('different models using one press image stay distinct, even across catalogues',()=>{
  assert.equal(productKey(entry()),productKey(entry({brand:'ＡＣＭＥ',model:'sx-12 ',market:'JP'})));
  assert.notEqual(productKey(entry()),productKey(entry({releaseVersion:'2'})));
  assert.notEqual(productKey(entry()),productKey(entry({model:'SX-13'})));
  assert.equal(productKey(entry({brand:'',vendor:'store'})),'');
  assert.equal(productKey(entry({model:'未核实'})),'');
});
test('a draft exposes only verified dimensions or a short fact, with no image or attribution fields',()=>{
  const metric={label:'电池容量',value:'2.5 Ah',verified:true,sourceUrl:'https://acme.example/specs'};
  const item={...review(),geometry:null,metric};
  assert.deepEqual(originalDraft(item,day),{label:'电池容量',value:'2.5 Ah'});
  assert.deepEqual(originalDraft({...item,geometry},day),{dimensions:geometry.dimensionsMm});
  assert.equal(originalDraft({...item,facts:{...facts,verified:false}},day),null);
  for(const patch of [{verified:false},{value:'未知'},{sourceUrl:'file:///C:/'},{value:'https://acme.example/a.png'}]){
    assert.equal(originalDraft({...item,metric:{...metric,...patch}},day),null);
  }
  assert.deepEqual(visualTrial(plan(),[{...item,facts:null}]).stale,['sample']);
});
test('a broken review sidecar is local to the trial; no file is repaired or submitted',async t=>{
  const {dir,put}=await tmp(t);
  for(const x of ['[',{},[review(),review()]]){
    await put('review/product-visuals/'+day+'.json',x);
    const r=await planTrial(plan(),dir);assert.ok(r.reviewError);assert.equal(r.counts['facts-gap'],1);
  }
  assert.deepEqual(await readdir(path.join(dir,'data')),['review']);
  await assert.rejects(planTrial(plan(entry(),'../plan'),dir));
});
test('a seven-day replay distinguishes missing data from zero and deduplicates repeated assignments',async t=>{
  const {dir,put}=await tmp(t);
  await put('queue/plan/2026-12-26-plan.json',plan(entry(),'2026-12-26'));
  await put('queue/plan/'+day+'-plan.json',plan());
  await put('review/product-visuals/'+day+'.json',[{...review(),photo:{...photo,revoked:true}}]);
  await put('inbox/reports/'+day+'.json',{day,channels:{product:{admitted:2,visible:0}}});
  const h=await sevenDays(day,dir);
  assert.equal(h.days.length,7);
  assert.equal(h.unique,1);assert.equal(h.assignments,2);
  assert.equal(h.days[1].missing,true);assert.equal(h.days[0].admitted,null);
  assert.equal(h.onlyPhotoRights,1);assert.equal(h.days[6].admitted,2);assert.equal(h.days[6].visible,0);
});
test('offline desk treats candidate titles as inert text and keeps the worklist outside the plan',async t=>{
  const {dir,put}=await tmp(t);
  const attack='</script><img src=x onerror="bad()"> $&';
  await put('queue/plan/'+day+'-plan.json',plan(entry({title:attack})));
  await put('queue/global/product-brief.json',{day,worklist:[
    {title:attack,url:'https://news.example/item'}, {title:'hidden',url:'javascript:bad()'}]});
  const data=await deskData(day,dir);
  assert.equal(data.input.length,1);assert.equal(data.global.length,1);
  const html=await renderDesk(data);
  assert.ok(!html.includes(attack));assert.ok(html.includes('default-src \'none\''));
  assert.equal((html.match(/<\/script>/g)||[]).length,1);
  assert.equal(checklist(entry({sources:[]}),true).checks[2][1],false);
  await put('queue/global/product-brief.json',{day:'2026-12-31',worklist:data.global});
  assert.equal((await deskData(day,dir)).global.length,0);
});
test('a local desk can replay private drafts without passing them into scheduled planning',async t=>{
  const {dir,put}=await tmp(t);
  await put('queue/plan/'+day+'-plan.json',plan());
  await put('private/AIVA-'+day+'-visual-review.json',[review()]);
  const d=await deskData(day,dir,path.join(dir,'data/private'));
  assert.equal(d.history.factsVerified,1);
  assert.equal((await planTrial(plan(),dir)).factsVerified,0);
});
test('on-demand sync is locked to a public commit and only fetches approved JSON paths',async t=>{
  const {dir}=await tmp(t);
  const rev='1'.repeat(40),requested=[];
  const current=plan(entry({imageSourceUrl:'https://unrelated.example/not-for-download.png'}));
  const fetcher=async(raw,options)=>{
    assert.equal(options.credentials,'omit');
    assert.equal(options.redirect,'error');
    const u=new URL(raw);requested.push(raw);
    if(raw==='https://api.github.com/repos/ssblue574/aivablue1.0/commits/main')return new Response(rev);
    assert.equal(u.origin,'https://raw.githubusercontent.com');
    assert.ok(u.pathname.startsWith('/ssblue574/aivablue1.0/'+rev+'/data/'));
    assert.ok(u.pathname.endsWith('.json'));
    return raw.endsWith(day+'-plan.json')?Response.json(current):new Response(null,{status:404});
  };
  const {base,revision}=await snapshot(day,dir,fetcher);
  assert.equal(revision,rev);
  assert.equal((await deskData(day,base)).input.length,1);
  assert.equal(new Set(requested).size,requested.length);
  await assert.rejects(snapshot('bad',dir,fetcher));
  await assert.rejects(snapshot(day,dir,async()=>new Response('main')),/版本/);
});
test('real RSS collector keeps official text-only leads and never requests a product photo',async t=>{
  const {dir,put}=await tmp(t);
  const src=path.join(dir,'scripts');
  await mkdir(src,{recursive:true});
  for(const file of ['fetch-candidates.mjs','product-discovery.mjs']){
    await copyFile(new URL('../'+file,import.meta.url),path.join(src,file));
  }
  await writeFile(path.join(src,'fetch-extra-products.mjs'),'export const run=async()=>[];');
  await writeFile(path.join(src,'fetch-extra-editorial.mjs'),'export const collect=async()=>[];');
  await writeFile(path.join(src,'fetch-cover.mjs'),'export const requestPublic=async()=>({status:404});');
  await put('config/capacity.json',{limits:{minSources:{product:3},maxAgeDays:{product:30}}});
  await put('config/queue-sources.json',[{name:'Acme',channel:'product',role:'official',
    feed:'https://acme.co.jp/feed',hosts:['acme.co.jp']}]);
  const items=[
    ['Acme launches X100 warehouse robot','https://acme.co.jp/x',''],
    ['Acme introduces R200 security camera','https://acme.co.jp/r','https://img.acme.co.jp/r.png'],
    ['Acme releases S300 outdoor speaker','https://acme.co.jp/s','https://other.co.jp/x.png'],
    ['Acme announces B400 mechanical keyboard','https://other.co.jp/b','https://acme.co.jp/b.png']
  ];
  const xml='<rss><channel>'+items.map(([title,link,img])=>'<item><title>'+title+'</title><link>'+link+
    '</link><pubDate>Fri, 01 Jan 2027 01:00:00 GMT</pubDate>'+(img?'<description><img src="'+img+'"></description>':'')+
    '</item>').join('')+'</channel></rss>';
  await writeFile(path.join(dir,'fixtures.mjs'),'globalThis.fetch=async u=>{if(u!=="https://acme.co.jp/feed"){console.error(u);process.exit(42)}return new Response('+JSON.stringify(xml)+')};');
  const run=spawnSync(process.execPath,['--import','./fixtures.mjs','scripts/fetch-candidates.mjs','--date',day],
    {cwd:dir,encoding:'utf8'});
  assert.equal(run.status,0,run.stderr);
  const out=JSON.parse(await readFile(path.join(dir,'data/queue/candidates/'+day+'.json'),'utf8'));
  assert.equal(out.length,3,run.stdout);
  assert.equal(out.find(r=>r.sourceUrl.endsWith('/x')).imageSourceUrl,'');
  assert.equal(out.find(r=>r.sourceUrl.endsWith('/s')).imageSourceUrl,'');
  assert.equal(out.find(r=>r.sourceUrl.endsWith('/r')).imageSourceUrl,'https://img.acme.co.jp/r.png');
});
