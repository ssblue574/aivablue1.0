import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {repairCards,safeLink} from '../repair-cards.mjs';

const app='copy-of-hardwaremind-ai---global-decision-platform (3)/public/';
const runtime=app+'editorial-runtime.json',supplements=app+'editorial-supplements.json';
const report='data/review/card-gaps.json',day='2026-12-13';
const id='shure-mv360-us',cn='https://www.shure.com/zh-CN/products/microphones/mv360';
const product={kind:'product',id,source:'Shure',brand:'Shure',model:'MV360',market:'美国',
  name:'Shure MV360',sourceUrl:'https://www.shure.com/en-US/newsroom/mv360',occurredAt:day};
const article={id:'nasa-stories',channel:'intel',kind:'headline',source:'NASA',sourceUrl:'https://www.nasa.gov/story/',
  occurredAt:day,locales:{zh:{title:'A title',body:[{text:'数据'.repeat(270)}],lead:'A note'}}};
const title='Science on stage',video='https://www.youtube.com/watch?v=abcd_WX-123';
const quote='Shure MV360 人民币 1,999 元';
const price={value:1999,currency:'CNY',sourceUrl:cn,checkedOn:day};
const link={name:'官方商店',url:cn,market:'中国大陆'};
const clip={url:video,title,source:'NASA',occurredAt:day};
const event='NASA held a keynote on 2026-12-13';
const repair=(field,value,who=id,url=cn,q=quote)=>({version:1,id:who,field,value,evidence:{url,quote:q}});
const media=()=>repair('video',clip,article.id,article.sourceUrl,event);
const launch=()=>repair('launch',true,article.id,article.sourceUrl,event);
const html=(p={})=>'<body><h1>Shure MV360</h1><p>'+quote+'</p><script type="application/ld+json">'+
  JSON.stringify({'@type':'Product',name:'Shure MV360',brand:{name:'Shure'},model:'MV360',
    offers:{'@type':'Offer',priceCurrency:'CNY',price:'1999.00',availability:'https://schema.org/InStock',url:cn},...p})+'</script></body>';
const response=(url,body)=>({url,status:200,headers:{'content-type':'text/html; charset=UTF-8'},bytes:Buffer.from(body)});

async function fixture(t,opts={}){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'aiva-card-repair-'));
  t.after(async()=>{
    assert.equal(path.dirname(root),path.resolve(os.tmpdir()));
    assert.match(path.basename(root),/^aiva-card-repair-[a-zA-Z0-9]+$/);
    await fs.rm(root,{recursive:true,force:true,maxRetries:3});
  });
  const write=async(file,v)=>{
    const dest=path.join(root,file);
    await fs.mkdir(path.dirname(dest),{recursive:true});
    await fs.writeFile(dest,typeof v==='string'?v:JSON.stringify(v));
  };
  const read=async file=>JSON.parse(await fs.readFile(path.join(root,file),'utf8'));
  const git=(...args)=>execFileSync('git',['-c','core.autocrlf=false','-c','user.name=Test',
    '-c','user.email=test@example.org','-c','commit.gpgSign=false',...args],{cwd:root,windowsHide:true,encoding:'utf8'}).trim();
  git('init','--quiet','--object-format=sha1');
  const snapshot=opts.runtime??{cards:[product],articles:[article],classics:[]};
  await write(runtime,snapshot);
  const pathFor=(slug,who=id)=>'repairs/'+who+'/'+slug+'.json';
  const submit=async drafts=>{
    for(const [slug,d] of Object.entries(drafts))await write(pathFor(slug,d.id),d);
    git('add','repairs');
    const c=git('commit-tree',git('write-tree'),'-m','local fixtures');
    git('update-ref','refs/remotes/origin/codex/aiva-drafts',c);
  };
  const calls=[];
  const request=async url=>{
    calls.push(url);
    if(url===article.sourceUrl)return response(url,'<article>'+event+
      ' <iframe src="https://www.youtube-nocookie.com/embed/abcd_WX-123"></iframe></article>');
    if(url===video)return response(url,'<title>'+title+' - YouTube</title><meta property="og:type" content="video.other">');
    assert.equal(url,cn);
    return response(url,html());
  };
  const run=(overrides={})=>repairCards({root,day,write:true,request,...overrides});
  return {run,write,read,submit,root,calls,snapshot};
}

test('scan both content views, deduplicate mirrored classics, report real missing assets; dry means no writes',async t=>{
  const classic={id:'archive_1961',kind:'classic',name:'Clock',occurredAt:'1961',image:'/images/cards/old.webp',imageStatus:'real',
    imageSourceUrl:'https://www.nasa.gov/photo/档案.jpg?w=1024&h=512'};
  const f=await fixture(t,{runtime:{cards:[classic,product,{...article,kind:'catalog'}],classics:[classic],
    articles:[article,{...article,id:'start',channel:'startup',kind:undefined},{...article,id:'now',kind:'flash'}]}});
  const r=await f.run({write:false});
  assert.equal(r.summary.total,6);assert.equal(r.summary.uniqueIds,5);
  for(const k of ['classic','product','catalog','intel','startup','flash'])assert.equal(r.byChannel[k].total,1);
  assert.equal(r.byChannel.classic.missing.image,1);assert.equal(r.byChannel.classic.missing.occurredAt,undefined);
  assert.equal(r.byChannel.classic.missing.imageSourceUrl,undefined);
  assert.equal(r.byChannel.intel.missing.content,undefined);assert.equal(r.byChannel.startup.missing.founded,1);
  assert.equal(r.summary.missing.purchaseLinks,2);assert.deepEqual(f.calls,[]);
  await assert.rejects(f.read(report),{code:'ENOENT'});await assert.rejects(f.read(supplements),{code:'ENOENT'});
});

test('verified independent fields apply once, preserving prior files, standalone videos and gate receipts',async t=>{
  const f=await fixture(t),older={url:'https://www.youtube.com/watch?v=123456789ab',title:'The show'};
  const gate='data/review/product-gates/'+id+'.json';
  await f.write(gate,{original:true});await f.write(supplements,{version:1,items:{},standaloneVideos:[older]});
  await f.submit({price:repair('chinaPrice',price),buy:repair('purchaseLinks',[link]),clip:media(),event:launch()});
  const r=await f.run();
  assert.deepEqual(r.repairs.map(x=>x.status),Array(4).fill('applied'));
  assert.equal(f.calls.length,3);
  assert.deepEqual(await f.read(supplements),{version:1,standaloneVideos:[older],items:{
    [id]:{chinaPrice:price,purchaseLinks:[link]},[article.id]:{video:clip,launch:true}
  }});
  assert.equal(r.summary.missing.chinaPrice,undefined);
  assert.equal(r.summary.missing.video,undefined);
  assert.deepEqual(await f.read(runtime),f.snapshot);assert.deepEqual(await f.read(gate),{original:true});
  assert.deepEqual(await f.run(),r);assert.equal(f.calls.length,3);
  assert.deepEqual(await f.read(report),r);
  await f.submit({price:repair('chinaPrice',{...price,value:99})});
  const changed=await f.run();assert.equal(changed.summary.repairStatus.blocked,1);
  assert.deepEqual((await f.read(supplements)).items[id].chinaPrice,price);
  assert.equal((await f.read('data/review/card-repairs/'+id+'/price.json')).value.value,1999);
});

test('editorial repairs are requests only; unverified changes, poison keys, holds and bad blobs remain isolated',async t=>{
  const f=await fixture(t);
  await f.write('data/review/holds/test.json',{items:[{id:article.id}]});
  await f.submit({
    image:repair('request',{field:'image',note:'请核对摄影师、照片许可和对应型号。'}),
    invalid:'{',poison:'{"__proto__":{}}',
    held:media(),override:{...repair('chinaPrice',price),approved:true},
    inject:repair('standaloneVideos',[]),ok:repair('purchaseLinks',[link]),unknown:repair('chinaPrice',price,'unknown-id')
  });
  const r=await f.run();
  assert.deepEqual(r.summary.repairStatus,{applied:1,review:1,blocked:6,deferred:0});
  const q=r.repairs.find(x=>x.field==='request');
  assert.equal(q.request.field,'image');assert.equal(q.evidence.quote,quote);
  assert.equal(r.byChannel.product.missing.image,1);
  assert.deepEqual((await f.read(supplements)),{version:1,items:{[id]:{purchaseLinks:[link]}}});
  assert.deepEqual(f.calls,[cn]);
});

test('existing prices and sales channels, including native runtime values, are never replaced',async t=>{
  const x={...product,price,market:'中国大陆',channels:[link]};
  const f=await fixture(t,{runtime:{cards:[x],articles:[article],classics:[]}});
  await f.write(supplements,{version:1,items:{[article.id]:{launch:false}}});
  await f.submit({price:repair('chinaPrice',price),buy:repair('purchaseLinks',[link]),launch:launch()});
  const r=await f.run();
  assert.equal(r.summary.repairStatus.blocked,3);assert.deepEqual(f.calls,[]);
  assert.equal((await f.read(supplements)).items[article.id].launch,false);
});

test('reject untrusted hosts, unsafe URL forms, redirected content, unavailable offers and unverifiable evidence',async t=>{
  for(const url of ['http://www.shure.com/','https://localhost/','https://127.0.0.1/a','https://[::1]/',
    'https://www.shure.com@evil.com/','https://www.shure.com:8443/','https://www.shure.com/%2Ffoo',
    'https://www.shure.com/path?url=https://evil.com/','https://www.shure.com/go/path','javascript:void(0)'])
    assert.equal(safeLink(url),false,url);
  const f=await fixture(t);
  const bad='https://www.shure.com.elsewhere.net/cn/product/1234';
  await f.submit({evil:repair('chinaPrice',{...price,sourceUrl:bad},id,bad),
    stale:repair('chinaPrice',{...price,checkedOn:'2026-11-01'}),
    future:repair('chinaPrice',{...price,checkedOn:'2026-12-14'}),
    redirect:repair('chinaPrice',price),wrong:repair('purchaseLinks',[link])});
  const calls=[];
  const r=await f.run({request:async url=>{calls.push(url);return response('https://www.shure.com/login',html())}});
  assert.equal(r.summary.repairStatus.applied,0);assert.deepEqual(calls,[cn]);
  assert.deepEqual((await f.read(supplements)).items,{});
  for(const [i,body] of [html({model:'MV360X'}),html({offers:{price:1999}}),'<p>'+quote+'</p>',
    html().replace('InStock','SoldOut'),html().replace('1999.00','199.99'),html().replace('CNY','JPY')].entries()){
    await f.submit({['next-'+i]:repair('chinaPrice',price)});
    const out=await f.run({request:async url=>response(url,body)});
    assert.equal(out.summary.repairStatus.applied,0);
  }
});

test('a video needs both the official backlink and a live matching page; generic news is not a launch',async t=>{
  const f=await fixture(t);
  await f.submit({event:launch(),video:media()});
  const r=await f.run({request:async url=>response(url,'<body>News about an unrelated event</body>')});
  assert.equal(r.summary.repairStatus.applied,0);
  await f.submit({video2:media(),video3:repair('video',{...clip,title:'Wrong title'},article.id,article.sourceUrl,event)});
  const bad=await f.run({request:async url=>response(url,url===video?'<title>Wrong page</title>':
    '<article>'+event+'<a href="'+video+'">Link</a></article>')});
  assert.equal(bad.summary.repairStatus.applied,0);
});

test('oversized requests, existing standalone video IDs, and scheduled events do not appear as repairs',async t=>{
  const f=await fixture(t);
  await f.write(supplements,{version:1,items:{},standaloneVideos:[{url:'https://youtu.be/abcd_WX-123'}]});
  const q='NASA announced a keynote scheduled for 2026-12-13';
  await f.submit({big:' '.repeat(12289),dup:media(),future:repair('launch',true,article.id,article.sourceUrl,q)});
  const r=await f.run({request:async url=>response(url,'<article>'+q+'</article>')});
  assert.equal(r.summary.repairStatus.applied,0);
  assert.equal(r.summary.repairStatus.blocked,2);
  assert.deepEqual((await f.read(supplements)).items,{});
});

test('per-run budget advances past immutable receipts, without resending or touching inventory',async t=>{
  const f=await fixture(t);
  await f.submit(Object.fromEntries(Array.from({length:9},(_,i)=>['missing-'+i,repair('request',{field:'story',note:'人工核实正文依据 '+i})])));
  const first=await f.run();
  assert.equal(first.summary.repairStatus.deferred,1);
  const second=await f.run();
  assert.equal(second.summary.repairStatus.review,9);
  assert.deepEqual(await f.run(),second);assert.deepEqual(await f.read(runtime),f.snapshot);
  assert.deepEqual(f.calls,[]);
});
