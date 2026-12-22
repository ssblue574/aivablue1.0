import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {repairCards,safeLink,checkSupplementEvidence} from '../repair-cards.mjs';
import {requestPublic} from '../fetch-cover.mjs';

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

test('已录用发布演示须同日、同发布主体、同场原文直链并能核到播放文件，只查视频响应头',async()=>{
  const source='https://prtimes.jp/main/html/rd/p/000000123.000143568.html';
  const target='https://jinbay.co.jp/gendrawer/usecase/check';
  const quote='技術デモ動画4本を公開しました。';
  const x={id:'flash-demo',kind:'flash',launch:true,eventSourceUrl:source,sourceUrl:source,
    occurredAt:day,source:'Jinbay',verifiedSources:[source,target]};
  const d=repair('video',{title:'図面のデモ',source:'Jinbay',url:target,occurredAt:day},x.id,source,quote);
  const release='<script type="application/ld+json">{"@type":"NewsArticle","datePublished":"'+day+' 09:00:00"}</script>'+
    '<article>ジンベイ株式会社 '+quote+' <a href="'+target+'">図面</a></article>';
  const body='<title>図面のデモ</title><button>デモを見る(2分)</button><dialog aria-label="図面のデモ"></dialog>'+
    '<script>"video":"$49","label":"デモを見る(2分)","position":"usecase_check"\\n49:I[65033,["/_next/static/chunks/video.js"],"DRAW_VIDEO"]</script>';
  const module='[65033,e=>{e.s(["DRAW_VIDEO",0,{src:"/videos/official.mp4"}])}]';
  const calls=[];
  const run=(opts={})=>checkSupplementEvidence(d,{...x,...opts.entry},day,async(url,kind,options)=>{
    calls.push(url);
    if(url===source)return response(url,opts.release??release);
    if(url===target)return response(url,opts.body??body);
    if(url==='https://jinbay.co.jp/_next/static/chunks/video.js')
      return {...response(url,opts.module??module),headers:{'content-type':'text/javascript; charset=utf-8'}};
    assert.equal(url,'https://jinbay.co.jp/videos/official.mp4');
    assert.equal(kind,'video');assert.equal(options.method,'HEAD');
    return {url,status:200,headers:{'content-type':opts.type??'video/mp4','content-length':'10743021'}};
  });
  await run();
  assert.equal(calls.length,4);
  for(const opts of [{release:release.replace(day,'2026-12-12')},{release:release.replace(target,target+'other')},
    {entry:{launch:false}},{entry:{verifiedSources:[source]}},{body:body.replace('図面のデモ','別の動画')},
    {body:body.replace('usecase_check','usecase_other')},{body:body.replace('/_next/static/chunks/video.js','//evil.invalid/video.js')},
    {module:module.replace('DRAW_VIDEO','OTHER_VIDEO')},{module:module.replace('65033','62011')},
    {type:'text/html'},{body:body.replace('aria-label','placeholder')}])await assert.rejects(run(opts));
  await assert.rejects(requestPublic('https://jinbay.co.jp/videos/official.mp4','video'),/响应头/);
});

test('同货号 Apple 配件须有大陆在售表单与一致的官方标价，不执行脚本或发起购买',async()=>{
  const url='https://www.apple.com.cn/shop/product/mx2d3ch/a';
  const x={id:'apple-pencil-pro-mx2d3-us',kind:'product',source:'Apple',name:'Apple Pencil Pro',market:'美国',
    sourceUrl:'https://www.apple.com/shop/product/mx2d3am/a/apple-pencil-pro'};
  const d=repair('chinaPrice',{value:999,currency:'CNY',sourceUrl:url,checkedOn:day},x.id,url,'Apple Pencil Pro RMB 999 添加到购物袋');
  const item={name:x.name,sku:'MX2D3',partNumber:'MX2D3CH/A',price:{fullPrice:999},category:'Accessories'};
  const data={node:'standard/product/ProductDetailsAppleBillboard',area:'shop',category:'Accessories',currency:'CNY',
    pageName:'AOS: Product Details - '+x.name,properties:{langAttribute:'zh-cn',storeSegmentVariable:'AOS: CN Consumer'},products:[item]};
  const form='<noscript><h1 data-autom="productTitle">Apple Pencil Pro</h1><div class="rf-pdp-currentprice">RMB 999</div>'+
    '<form method="post" action="/shop/pdpAddToBag/MX2D3CH/A" id="product-details-form" data-part-number="MX2D3CH/A" '+
    'data-eVar20="AOS: Product Details - Apple Pencil Pro | MX2D3 | Availability | 0 | 24 小时内">'+
    '<input type="hidden" name="product" value="MX2D3CH/A" />'+
    '<button type="submit" name="add-to-cart" data-autom="add-to-cart"> 添加到购物袋 </button></form></noscript>';
  const make=(model=data)=>'<title>购买 Apple Pencil Pro - Apple (中国大陆)</title><link rel="canonical" href="'+url+'">'+
    '<script type="application/json" id="metrics">'+JSON.stringify({data:model})+'</script>'+form;
  const verify=(raw,card=x,doc=d)=>checkSupplementEvidence(doc,card,day,async(u,kind)=>{
    assert.equal(u,url);assert.equal(kind,'page');return response(u,raw);
  });
  const valid=make();
  await verify(valid);
  for(const wrong of [make({...data,products:[item,item]}),make({...data,products:[{...item,sku:'MX9X2'}]}),
      make({...data,products:[{...item,price:{fullPrice:999,sale:799}}]}),
      valid.replace('application/json','text/javascript'),valid.replace('fullPrice":999','fullPrice":1999'),
      valid.replace('CNY','USD'),valid.replace('CN Consumer','HK Consumer'),valid.replace('mx2d3ch','mx2d3am'),
      valid.replace('RMB 999','RMB 899'),valid.replace('MX2D3CH/A','MX2D3AM/A'),valid.replace('24 小时内','暂无'),
      valid.replace('<button ','<button disabled '),valid.replace('button type','button hidden type'),
      valid.replace('添加到购物袋','已售罄'),valid.replace('name="product"','name="other"'),
      valid.replace('pdpAddToBag','other'),valid.replace(form,'<!--'+form+'-->'),valid+form,form,
      valid.replace('</form>','</form>暂不可用'),valid.replace('id="metrics"','id="tracking"')])
    await assert.rejects(verify(wrong));
  await assert.rejects(verify(valid,{...x,sourceUrl:x.sourceUrl.replace('mx2d3am','mx2d9am')}));
  await assert.rejects(verify(valid,{...x,name:'Apple Pencil'}));
  await assert.rejects(verify(valid,x,{...d,evidence:{url,quote:'RMB 999'}}));
  await assert.rejects(verify(valid,x,{...d,value:{...d.value,value:998}}));
  await assert.rejects(verify(valid,x,{...d,value:{...d.value,checkedOn:'2026-12-09'}}));
  await assert.rejects(verify(valid,x,repair('purchaseLinks',[{name:'官方商店',url,market:'中国大陆'}],x.id,url,d.evidence.quote)));
});

test('页面声明的非 UTF-8 字符集正确解码，禁止用损坏数据当引文',async()=>{
  const q='NASA held a keynote on '+day+' 日本';
  const data=Buffer.concat([Buffer.from('<body>NASA held a keynote on '+day+' '),Buffer.from([0x93,0xfa,0x96,0x7b]),Buffer.from('</body>')]);
  const run=charset=>checkSupplementEvidence(repair('launch',true,article.id,article.sourceUrl,q),
    article,day,async url=>({url,status:200,headers:{'content-type':'text/html; charset='+charset},bytes:data}));
  await run('Shift_JIS');
  await assert.rejects(run('utf-8'));
  await assert.rejects(run('utf-7'));
});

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

test('只在盘点中识别经同版发布和双语原文核过的中文播放页，补件入口不接受任意语言参数',async t=>{
  const release='https://github.com/Creator/Demo/releases/tag/v1.0',root='https://creator.github.io/Demo/';
  const raw='https://raw.githubusercontent.com/Creator/Demo/'+'c'.repeat(40)+'/';
  const clip={source:'Creator',title:'演示视频',occurredAt:day,url:root+'?lang=zh-CN'};
  const original={...article,kind:'flash',channel:'flash',launch:true,admittedOn:day,video:clip,
    sourceUrl:release,eventSourceUrl:release,verifiedSources:[release,clip.url,raw+'README.md',raw+'README.zh-CN.md']};
  assert.equal(safeLink(clip.url),false);
  const items=[{}, {admittedOn:undefined},{eventSourceUrl:root},{verifiedSources:[release,clip.url]},
    {video:{...clip,occurredAt:'2026-12-11'}},{video:{...clip,title:''}},
    ...[clip.url+'&next=a',root+'?lang=en',clip.url.replace('creator','elsewhere'),clip.url.replace('/Demo/','/Other/')]
      .map(url=>({video:{...clip,url},verifiedSources:[...original.verifiedSources,url]}))];
  const articles=items.map((patch,i)=>({...original,...patch,id:'replay-'+i}));
  const f=await fixture(t,{runtime:{articles,cards:[],classics:[]}});
  const r=await f.run({write:false});
  assert.equal(r.summary.missing.video,articles.length-1);
  assert.ok(!r.items.find(v=>v.id==='replay-0')?.missing.includes('video'));
  assert.equal(f.calls.length,0);
});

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

test('大陆水箱版目录补件须有完整国行身份、同款主价、在售结构与可用下单控件',async()=>{
  const url='https://store.dji.com/cn/product/dji-romo-a-2-water-tank-version?set_region=CN';
  const canonical=url.split('?')[0], name='DJI ROMO A2 扫拖机器人（水箱版）';
  const x={id:'legacy-robot',kind:'catalog',category:'机器人',market:'中国大陆（版本）',name:'大疆 DJI ROMO A2 扫拖机器人国行水箱版'};
  const q=name+' ¥5499';
  const d=repair('chinaPrice',{value:5499,currency:'CNY',sourceUrl:url,checkedOn:day},x.id,url,q);
  const buy=repair('purchaseLinks',[{name:'官方商店',market:'中国大陆',url}],x.id,url,q);
  const data={'@context':'https://schema.org','@type':'Product',url:canonical,name,brand:{'@type':'Brand',name:'DJI'},
    offers:{'@type':'Offer',url:canonical,price:5499,priceCurrency:'CNY',availability:'https://schema.org/InStock'}};
  const doc='<link rel="canonical" href="'+canonical+'"><script type="application/ld+json">'+JSON.stringify(data)+'</script>'+
    '<h1>'+name+'</h1><div class="money-wrapper"><span class="normal-price">¥5499</span></div>'+
    '<button id="gtm_AddtoCart"><span>加入购物车</span></button>';
  const run=(req,card=x,body=doc)=>checkSupplementEvidence(req,card,day,async (u,kind)=>{assert.equal(kind,'feed');return response(u,body)});
  assert.equal(safeLink(url),true);
  for(const u of [url+'&v=123',url.replace('CN','US'),url.replace('store.dji.com','www.dji.com')])
    assert.equal(safeLink(u),false);
  for(const req of [d,buy]){
    await run(req);
    for(const card of [{brand:'其他'},{market:'美国'},{name:x.name.replace('A2','A')},{model:'DJI ROMO P2'},
      {name:x.name.replace('水箱','上下水')},{sourceUrl:'https://store.dji.com/cn/product/unrelated'}])
      await assert.rejects(run(req,{...x,...card}));
    for(const bad of [doc.replace('InStock','OutOfStock'),doc.replace('¥5499','¥4999'),
      doc.replace('<button','<button disabled'),doc.replace('CNY','JPY')])
      await assert.rejects(run(req,x,bad));
  }
  await assert.rejects(run({...d,value:{...d.value,value:4499}}));
});

test('仅接受正式版本直链且同日、同字幕、同一播放器的实际操作演示',async t=>{
  const project='Maker/Reader',tag='v1.0.0',rev='1'.repeat(40);
  const api='https://api.github.com/repos/'+project,sourceUrl='https://github.com/'+project+'/releases/tag/'+tag;
  const raw='https://raw.githubusercontent.com/'+project+'/'+rev+'/';
  const base='https://maker.github.io/Reader/watch/',url=base+'?film=demo&lang=zh',title='识别前后版本的演示';
  const x={...article,source:'Maker · Reader',channel:'flash',kind:'flash',admittedOn:day,launch:true,sourceUrl,eventSourceUrl:sourceUrl,
    verifiedSources:[sourceUrl,raw+'README.md',raw+'README.zh-CN.md',raw+'docs/watch/demo-zh.vtt']};
  const d=repair('video',{source:x.source,occurredAt:day,title,url},x.id,sourceUrl,title);
  const instant=day+'T05:43:21Z',name='Reader-Demo.zh-CN.mp4';
  const asset={name,state:'uploaded',content_type:'video/mp4',size:18001,digest:'sha256:'+'b'.repeat(64),
    browser_download_url:'https://github.com/'+project+'/releases/download/'+tag+'/'+name,created_at:instant,updated_at:instant};
  const rel={tag_name:tag,draft:false,prerelease:false,author:{login:'Maker'},html_url:sourceUrl,
    body:'['+title+']('+url+')',published_at:instant,assets:[asset]};
  const code="params.get('film') === 'demo'; params.get('lang') === 'zh'; const file = film + '-' + lang; video.src = file + '.mp4'; '"+title+"'";
  const doc='<script defer src="player.js?v=1.0.0"></script><video id="video" controls></video><a href="'+sourceUrl+'"></a><a href="demo-zh.mp4"></a>';
  const captions='WEBVTT\n\n00:00:01.000 --> 00:00:07.000\n'+title+'\n00:00:07.000 --> 00:00:12.000\n操作\n00:00:12.000 --> 00:00:15.000\n完成';
  const files=[[url,'index.html','text/html',doc],[base+'player.js?v=1.0.0','player.js','application/javascript',code],
    [base+'demo-zh.vtt','demo-zh.vtt','text/vtt',captions],[base+'demo-zh.mp4','demo-zh.mp4','video/mp4','']];
  const tree=files.map(([,file,,data])=>{
    const size=data?Buffer.byteLength(data):15001;
    return {path:'docs/watch/'+file,size,type:'blob',mode:'100644',sha:createHash('sha1').update('blob '+size+'\0'+data).digest('hex')};
  });
  const mock=(patch={},corrupt='')=>async(u,kind,opt)=>{
    const reply=(type,body)=>({...response(u,body),headers:{'content-type':type,'content-length':corrupt==='length'?'12567':'15001'}});
    if(u===api+'/releases/tags/'+tag)return reply('application/json',JSON.stringify({...rel,...patch}));
    if(u===api+'/git/ref/tags/'+tag)return reply('application/json',JSON.stringify({object:{type:'commit',sha:rev}}));
    if(u===api+'/git/trees/'+rev+'?recursive=1')return reply('application/json',JSON.stringify({sha:rev,truncated:false,tree}));
    const [,file,type,body]=files.find(([link])=>link===u);
    if(file.endsWith('.mp4')){assert.equal(kind,'video');assert.equal(opt.method,'HEAD')}
    return reply(type,file===corrupt?'!'+body.slice(1):body);
  };
  const assetsUrl=sourceUrl.replace('/tag/','/expanded_assets/');
  const annotated={...d,evidence:{...d.evidence,assetsUrl,digest:asset.digest}};
  const web=(alter='')=>async(u,k,opt)=>{
    if(u===sourceUrl)return response(u,'<a href="/Maker">Maker</a> released this <relative-time datetime="'+instant+'"></relative-time>'+
      '<a href="/Maker/Reader/tree/v1.0.0"></a><a href="/Maker/Reader/commit/'+rev+'"></a>'+
      '<a href="'+url.replace('&','&amp;')+'">'+title+'</a><include-fragment src="'+assetsUrl+'"></include-fragment>');
    if(u===assetsUrl)return response(u,'<li><a href="/Maker/Reader/releases/download/v1.0.0/'+name+'"></a><span>'+asset.digest+'</span>'+
      '<button value="'+asset.digest+'"></button><span>24 MB</span><relative-time datetime="'+instant+'"></relative-time></li>');
    if(u.startsWith(raw+'docs/watch/')){
      const file=u.split('/').at(-1);
      if(file==='demo-zh.mp4'){
        assert.equal(opt.method,'HEAD');
        return {status:200,url:u,headers:{'content-type':'application/octet-stream','content-length':'15001'}};
      }
      return {...response(u,files.find(row=>row[1]===file)[3]+(file===alter?'!':'')),headers:{'content-type':'text/plain'}};
    }
    assert.ok(u.startsWith(base));
    return mock()(u,k,opt);
  };
  const f2=await fixture(t,{runtime:{cards:[],articles:[x],classics:[]}});
  await f2.submit({release:annotated});
  const run=await f2.run({request:web()});
  assert.equal(run.repairs[0].status,'applied',run.repairs[0].reason);
  for(const patch of [{assetsUrl:cn},{digest:'sha256:'+'1'.repeat(64)}])
    await assert.rejects(checkSupplementEvidence({...annotated,evidence:{...annotated.evidence,...patch}},x,day,web()));
  await assert.rejects(checkSupplementEvidence(annotated,x,day,web('player.js')));
  const f=await fixture(t,{runtime:{cards:[],articles:[x],classics:[]}});
  assert.equal(safeLink(url),false);
  assert.equal((await f.run()).worklist[0].links[1],url);
  await f.submit({movie:d});
  const r=await f.run({request:mock()});
  assert.equal(r.repairs[0].status,'applied',r.repairs[0].reason);
  assert.deepEqual((await f.read(supplements)).items[x.id].video,d.value);
  assert.equal(r.summary.missing.video,undefined);
  assert.deepEqual(r.worklist,[]);
  for(const patch of [{draft:true},{prerelease:true},{published_at:'2026-12-12T00:00:00Z'},{body:title},{assets:[{...asset,digest:null}]},
    {author:{login:'Other'}},{assets:[asset,asset]}])await assert.rejects(checkSupplementEvidence(d,x,day,mock(patch)));
  for(const file of ['index.html','demo-zh.vtt','player.js','length'])await assert.rejects(checkSupplementEvidence(d,x,day,mock({},file)));
  for(const patch of [{admittedOn:null},{verifiedSources:[sourceUrl]},{launch:false},{eventSourceUrl:url}])
    await assert.rejects(checkSupplementEvidence(d,{...x,...patch},day,mock()));
  for(const target of [url+'&next=1',url.replace('demo','trailer'),url.replace('maker.','other.')])
    await assert.rejects(checkSupplementEvidence({...d,value:{...d.value,url:target}},x,day,mock()));
});

test('优先表排除已补项，区分待原审和未查项，保留原始缺项',async t=>{
  const f=await fixture(t);
  const initial=await f.run();
  assert.deepEqual(initial.worklist.map(x=>x.field),['chinaPrice','purchaseLinks']);
  await f.submit({note:repair('request',{field:'chinaPrice',note:'原厂报价待复核'})});
  const r=await f.run();
  assert.deepEqual(r.worklist.map(x=>[x.field,x.needsNewEvidence]),[['purchaseLinks',false],['chinaPrice',true]]);
  assert.equal(r.summary.missing.chinaPrice,1);
});

test('史料直补核对名称、年份和原文，经典卡两处同名时只算一次，旧请求仍待审',async t=>{
  const card={kind:'classic',name:'iPod',id:'sample-2001',source:'Apple',sourceUrl:null,occurredAt:'2001'};
  const url='https://www.apple.com/newsroom/2001/10/23Apple-Presents-iPod/';
  const quote='Apple® today introduced iPod™';
  const draft={version:1,id:card.id,field:'sourceUrl',value:url,evidence:{url,quote}};
  const request=async u=>response(u,'<p>October 23, 2001 Apple&reg; today introduced iPod&trade;</p>');
  const f=await fixture(t,{runtime:{cards:[card],classics:[card],articles:[]}});
  const pending={...draft,field:'request',value:{field:'sourceUrl',note:'找到原文，待复核'}};
  await f.submit({pending});
  const initial=await f.run({request});
  assert.equal(initial.repairs[0].status,'review');
  assert.ok(initial.worklist.some(r=>r.id===card.id&&r.field==='sourceUrl'&&!r.needsNewEvidence));
  await f.submit({proof:draft});
  const r=await f.run({request});
  assert.equal(r.summary.repairStatus.applied,1);
  assert.equal(r.summary.repairStatus.review,1);
  assert.equal(r.summary.missing.sourceUrl,undefined);
  assert.equal((await f.read(supplements)).items[card.id].classicSource.url,url);
  assert.equal((await f.read(runtime)).classics[0].sourceUrl,null);
  assert.deepEqual(await f.run({request:()=>assert.fail()}),r);
  for(const change of [{name:'iPod mini'},{occurredAt:'2002'},{source:'Someone'},{sourceUrl:url},{kind:'product'}])
    await assert.rejects(checkSupplementEvidence(draft,{...card,...change},day,request));
  for(const body of ['October 23, 2002 '+quote,'2001 <script>'+quote+'</script>','2001 a different product'])
    await assert.rejects(checkSupplementEvidence(draft,card,day,async u=>response(u,body)));
  await assert.rejects(checkSupplementEvidence({...draft,value:url+'wrong'},card,day,request));
  const g=await fixture(t,{runtime:{cards:[{...card,name:'iPod Pro'}],classics:[card],articles:[]}});
  await g.submit({proof:draft});
  assert.equal((await g.run({request})).summary.repairStatus.applied,0);
});
test('博物馆年表与官方沿革不能借用其他年份或相邻产品的型号',async()=>{
  const verify=(name,source,year,url,quote,body)=>{
    const d={id:'event',field:'sourceUrl',value:url,evidence:{url,quote}};
    return checkSupplementEvidence(d,{kind:'classic',id:d.id,name,source,occurredAt:year},day,async u=>response(u,body));
  };
  const text='家庭用テレビゲーム機「Wii」を発売。';
  const args=['Wii','Nintendo','2006','https://www.nintendo.co.jp/corporate/history/index.html',text];
  await verify(...args,'2006年 '+text);
  await assert.rejects(verify(...args,'2006年 装置 2008年 '+text));
  const a=['Altair 8800','MITS','1975','https://www.computerhistory.org/timeline/1975/','MITS Altair 8800 kit'];
  await verify(...a,'<title>1975 | Timeline of Computer History</title> MITS Altair 8800 kit');
  await assert.rejects(verify(...a,'<title>1974 | Timeline of Computer History</title> MITS Altair 8800 kit'));
});
