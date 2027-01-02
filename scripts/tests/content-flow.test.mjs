import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { flashIntakeIssues, validateInbox } from '../inbox-validation.mjs';
import { runnerProductCoverIssue } from '../runner-product-cover.mjs';

const app='copy-of-hardwaremind-ai---global-decision-platform (3)';
const day='2026-12-13';
function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'aiva-flow-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  for(const dir of ['scripts','data/queue/candidates','data/inbox','data/config',app+'/public'])
    mkdirSync(join(root,dir),{recursive:true});
  for(const script of ['plan-queue','line-quota','product-discovery','product-visual-trial','product-visual-routing'])
    cpSync(new URL('../'+script+'.mjs',import.meta.url),join(root,'scripts',script+'.mjs'));
  const put=(p,d)=>writeFileSync(join(root,p),JSON.stringify(d));
  const run=(s,...args)=>execFileSync(process.execPath,['scripts/'+s+'.mjs',...args],{cwd:root,encoding:'utf8'});
  put('data/config/capacity.json',{lines:{'科技':2,'海外品牌':2,'国货自有':2,'精选':1,'资讯':1},
    daily:{product:6,startup:10},selection:{startup:2},limits:{minSources:{product:2,startup:2},maxAgeDays:{product:30,startup:45}}});
  return {root,put,run};
}

test('product-only origin limit also covers technology, reserves and residual phone snapshots',t=>{
  const {root,put,run}=fixture(t);
  put('data/config/capacity.json',{productDiscovery:{maxChinaShare:0.2,priorityPerBrand:4,priorityPerUse:3},
    lines:{'科技':10,'海外品牌':10,'资讯':10},daily:{product:20,intel:10},
    limits:{minSources:{product:2,intel:2},maxAgeDays:{product:30,intel:3},perHostMax:10}});
  put(app+'/public/editorial-runtime.json',{cards:[],articles:[]});
  const rows=Array.from({length:44},(_,i)=>({id:'p'+i,channel:'product',name:'Device '+i,
    category:'用途'+(i%5),source:i<12?'SparkFun':i<16?'Adafruit':'DFRobot',
    market:'美国',line:i<16?'海外品牌':'科技',official:true,occurredAt:day,
    sources:['https://brand.example/'+i]}));
  rows.push({...rows[0],id:'phone',source:'荣耀',category:'手机',sources:['https://brand.example/phone']},
    {...rows[1],id:'unknown',source:'new maker',sources:['https://brand.example/no']},
    {...rows[0],id:'headline',channel:'intel',title:'手机产业新闻',sources:['https://news.example/event']});
  put('data/queue/candidates/day.json',rows);
  run('plan-queue','--date',day);
  const out=JSON.parse(readFileSync(join(root,'data/queue/plan/'+day+'-plan.json')));
  for(const field of ['selected','alternates']){
    const group=out[field].filter(x=>x.channel==='product');
    assert.ok(group.length>=5);
    assert.ok(group.every(x=>x.brandCountry && x.brandOriginUrl && x.useCase && x.requiredSources===3));
    assert.ok(group.filter(x=>x.brandCountry==='CN').length/group.length<=0.2);
    assert.equal(out.productDiscovery[field].unknown,0);
    assert.equal(out.productDiscovery[field].common,0);
  }
  assert.ok(out.selected.some(x=>x.id==='headline'));
  assert.ok(out.rejected.some(x=>x.id==='phone'&&x.reason.includes('常见')));
  assert.ok(out.rejected.some(x=>x.id==='unknown'&&x.reason.includes('待核')));
  assert.equal(out.pool,out.selected.length+out.alternates.length+out.rejected.length);
});

test('daily startup research slots are independent of admissions, product distribution and URL dedupe',t=>{
  const {root,put,run}=fixture(t);
  const row=(id,line,source,channel='product')=>({id,channel,line,source,occurredAt:day,
    sources:['https://brand.example/'+id],official:true});
  const rows=['科技','海外品牌','国货自有'].flatMap((line,i)=>
    ['a','a','a','b'].map((s,j)=>row('item-'+i+'-'+j,line,s)));
  for(let k=0;k<4;k++) rows.push(row('yc-'+k,'资讯','yc','startup'));
  put('data/queue/candidates/day.json',rows);
  put('data/inbox/other.json',{id:'other',sourceUrl:'https://brand.example/item-0-0?utm_source=test'});
  put(app+'/public/editorial-runtime.json',{cards:[],articles:[{channel:'startup',admittedOn:day}]});
  run('plan-queue','--date',day);
  const {selected,alternates}=JSON.parse(readFileSync(join(root,'data/queue/plan/'+day+'-plan.json')));
  const products=selected.filter(x=>x.channel==='product');
  assert.equal(products.length,6);
  assert.equal(selected.length,8);
  assert.equal(products.filter(x=>x.id.endsWith('-3')).length,3);
  assert.ok(!products.find(x=>x.id==='item-0-0'));
  assert.ok(products.every(x=>x.sourceCount===1&&x.requiredSources===3));
  assert.ok(products.every(x=>x.title===null && x.sources.length===1 && x.priceSourceUrl===null));
  assert.equal(alternates.filter(x=>x.channel==='product').length,5);
  assert.equal(alternates.filter(x=>x.channel==='startup').length,2);
  assert.equal(new Set([...selected,...alternates].map(x=>x.id)).size,15);
  assert.ok(alternates.every(x=>x.id!=='item-0-0'));
  put('data/inbox/already-submitted.json',{id:products[0].id});
  run('plan-queue','--date',day);
  const dir=join(root,'data/queue/plan/history',day);
  const snapshots=readdirSync(dir);
  assert.equal(snapshots.length,1);
  const old=JSON.parse(readFileSync(join(dir,snapshots[0])));
  assert.deepEqual(old.selected.map(x=>x.id),selected.map(x=>x.id));
  assert.ok(!old.selected.some(x=>alternates.some(a=>a.id===x.id)));
});

test('overflow is research only, with unchanged evidence, date, diversity, and URL safeguards',t=>{
  const {root,put,run}=fixture(t);
  put(app+'/public/editorial-runtime.json',{cards:[],articles:[]});
  put('data/config/capacity.json',{lines:{'科技':1,'资讯':1},daily:{product:1,intel:1},
    limits:{minSources:{product:2,intel:3},maxAgeDays:{product:30,intel:3},perHostMax:2,maxChinaShare:0.4}});
  const article=(id,host='news',extra={})=>({id,channel:'intel',title:id,occurredAt:day,
    sources:['https://'+host+'.example/'+id],official:true,...extra});
  const product=(id,extra={})=>article(id,'vendor',{channel:'product',line:'科技',source:'Vendor',...extra});
  const rows=[
    article('a'),article('b'),article('c'),article('d','china',{market:'中国大陆'}),
    article('e','china',{market:'中国大陆'}),article('f','press',{occurredAt:'2026-11-30'}),
    article('g','press',{occurredAt:'2026-12-14'}),article('h','press',{official:false}),
    article('i','press',{sources:['https://vendor.example/p1?utm_source=duplicate']}),
    // The earlier overflow article must not displace the next channel's priority product.
    product('p1',{imageSourceUrl:'https://vendor.example/p1.jpg'}),
    product('p2',{imageSourceUrl:'https://vendor.example/p2.jpg',
      imageCredit:'Vendor',imageLicenseUrl:'https://vendor.example/terms',priceSourceUrl:'https://vendor.example/store'}),
    product('p2'),product('p3',{line:'未归类'}),product('p4',{sources:['https://vendor.example/p2#dup']}),
    product('p5'),product('p6')
  ];
  put('data/inbox/pending.json',[{id:'p5'},{id:'existing',sourceUrl:'https://vendor.example/p6?ref=feed'}]);
  put('data/queue/candidates/day.json',rows);
  const read=()=>JSON.parse(readFileSync(join(root,'data/queue/plan/'+day+'-plan.json')));
  run('plan-queue','--date',day);
  const plan=read();
  assert.deepEqual(plan.selected.map(x=>x.id),['a','p1']);
  assert.deepEqual(plan.alternates.map(x=>x.id),['b','e','p2']);
  assert.equal(plan.pool,plan.selected.length+plan.alternates.length+plan.rejected.length);
  const extra=plan.alternates.at(-1);
  assert.deepEqual(Object.keys(extra),Object.keys(plan.selected.at(-1)));
  assert.equal(extra.sourceCount,1);
  assert.equal(extra.requiredSources,3);
  assert.equal(extra.imageLicenseUrl,'https://vendor.example/terms');
  assert.equal(extra.priceSourceUrl,'https://vendor.example/store');
  assert.equal(plan.alternates[0].requiredSources,2);
  assert.ok(plan.rejected.some(x=>x.id==='c' && /同源/.test(x.reason)));
  assert.ok(plan.rejected.some(x=>x.id==='d' && /占比/.test(x.reason)));
  assert.ok(plan.rejected.some(x=>x.id==='i' && /主来源/.test(x.reason)));
  // Changing only the optional pool is not a new assignment.
  put('data/queue/candidates/bonus.json',[product('p7')]);
  run('plan-queue','--date',day);
  assert.deepEqual(read().selected,plan.selected);
  assert.ok(read().alternates.some(x=>x.id==='p7'));
  assert.deepEqual(readdirSync(join(root,'data/queue/plan')),[day+'-plan.json']);
});

test('use date of admission, not archival date, and keep extra channels separate',t=>{
  const {put,run}=fixture(t);
  const c={id:'classic-old',kind:'classic',occurredAt:'1972-12-13',admittedOn:day};
  put(app+'/public/editorial-runtime.json',{cards:[c,{id:'p',kind:'product',line:'科技',admittedOn:day}],
    classics:[c],articles:[{id:'f',kind:'flash',admittedOn:day},{id:'s',channel:'startup',admittedOn:day},
    {id:'n',kind:'headline',admittedOn:day},{id:'old',occurredAt:day}]});
  const data=JSON.parse(run('line-quota',day,'--json'));
  assert.equal(data.lines.精选.in,1);
  assert.equal(data.lines.资讯.in,1);
  assert.equal(data.lines.科技.gap,1);
  assert.deepEqual(data.supplementary,{flash:1,startup:1});
});

test('remote covers require explicit mode, matching vendor, attribution and use evidence',()=>{
  const doc={id:'a-us',channel:'product',coverMode:'runner',imageStatus:'official-render',
    sourceUrl:'https://www.apple.com/newsroom/2026/11/apple-launch/',imageSourceUrl:'https://www.apple.com/img/product.jpg',
    imageCredit:'Apple Newsroom',imageLicenseUrl:'https://www.apple.com/newsroom/'};
  assert.equal(runnerProductCoverIssue(doc),null);
  assert.ok(runnerProductCoverIssue({...doc,coverMode:null}));
  assert.ok(runnerProductCoverIssue({...doc,imageSourceUrl:'https://other.example/img/product.jpg'}));
  const flash={...doc,channel:'flash',kind:'flash',imageStatus:'real',title:'a',source:'Apple',lead:'a',insight:'x',
    content:'a'.repeat(100),occurredAt:'2026-01-03',verifiedSources:[doc.sourceUrl]};
  assert.deepEqual(flashIntakeIssues(flash),[]);
  assert.ok(flashIntakeIssues({...flash,imageLicenseUrl:null}).length);
  assert.ok(flashIntakeIssues({...flash,coverMode:null}).length);
});

import { boundedWebp, prepareRunnerProductCover } from '../runner-product-cover.mjs';

test('keep original WebP limits and retry small and large encodings in opposite directions',async()=>{
  for (const [sizes,want] of [[[3090],[82]],[[2892,4300],[82,94]],[[412000,350000,290000],[82,74,74]]]) {
    const attempts=[];
    const result=await boundedWebp(async(edge,q)=>{attempts.push(q);return Buffer.alloc(sizes.shift())});
    assert.ok(result.length>=3072 && result.length<=307200);
    assert.deepEqual(attempts,want);
  }
  for (const size of [2940,330000]) await assert.rejects(boundedWebp(async()=>Buffer.alloc(size)),/KiB/);
});

test('Apple retry is limited to the same verified path on 404, never a replacement photo or a 403',async()=>{
  const base='https://www.apple.com/newsroom/images/2026/11/apple-launch/tile/product.og.jpg';
  const doc={id:'sample-us',channel:'product',coverMode:'runner',imageStatus:'official-render',
    sourceUrl:'https://www.apple.com/newsroom/2026/11/apple-launch/',imageSourceUrl:base+'?202612010933',
    coverVersion:'publisher-timestamp',imageCredit:'Apple Newsroom',imageLicenseUrl:'https://www.apple.com/newsroom/'};
  const current=base+'?202612010935';
  for(const [link,status,expect] of [[current,404,[current,doc.imageSourceUrl,base]],[current,403,[current]],[current.replace('product','other'),404,[]]]) {
    const seen=[];
    const request=async (url,kind,opts)=>{
      if(kind==='page') return {status:200,url,bytes:Buffer.from('<meta property="og:image" content="'+link+'">')};
      seen.push([url,opts.method]);
      return {url,status};
    };
    await assert.rejects(prepareRunnerProductCover(doc,new Map(),{request}),/图片源 HEAD|没有声明/);
    assert.deepEqual(seen,expect.map(u=>[u,'HEAD']));
  }
});

test('transition receipt only supplements undated ids still present in runtime',t=>{
  const {root,put,run}=fixture(t);
  mkdirSync(join(root,'data/review/admissions'),{recursive:true});
  put('data/review/admissions/'+day+'.json',{day,before:'a'.repeat(40),through:'b'.repeat(40),
    ids:['legacy','legacy','missing','different-day','new']});
  put(app+'/public/editorial-runtime.json',{cards:[],articles:[{id:'legacy'},{id:'new',admittedOn:day},
    {id:'different-day',admittedOn:'2026-12-12'},{id:'unknown'}]});
  const data=JSON.parse(run('line-quota',day,'--json'));
  assert.deepEqual(data.ids,['legacy','new']);
  assert.equal(data.lines.资讯.in,2);
});

test('market date must reference evidence and cannot be a discovery date',async()=>{
  const url='https://publisher.example/item';
  const row={id:'demo-us',channel:'product',sourceUrl:url,verifiedSources:[url],imageCredit:'Manufacturer',
    name:'Item',gist:'Gist',category:'Board',risk:'n/a',gap:'n/a',source:'Publisher',imageStatus:'real',
    imageSourceUrl:url+'.jpg',imageLicenseUrl:url,market:'美国',state:'在售',price:null};
  for(const date of [{field:'discoveredAt',value:'2025-02-03',sourceUrl:url},
    {field:'firstSaleDate',value:'2025-02-30',sourceUrl:url},
    {field:'announcedDate',value:'2025-02-03',sourceUrl:url+'/other'}]){
    await assert.rejects(validateInbox({...row,marketDate:date},{seenIds:new Set(),seenUrls:new Set()}),/marketDate/);
  }
});
