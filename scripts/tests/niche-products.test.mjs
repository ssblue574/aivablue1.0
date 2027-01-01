import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { feeds, listings, run } from '../fetch-products.mjs';

const day='2025-03-15';
const [thanko,sanwa,elecom]=feeds;
const lamp='充電式伸縮LEDライト「じゃばらンタン」';
const lampURL='https://www.thanko.jp/view/item/000000004957';
const thankoRow=(id,title)=>'<a href="/view/item/'+id+'?category_page_id=ct112"><img src="https://makeshop-multi-images.akamaized.net/thankothanko/itemimages/'+id+'_abc.jpg" alt="'+title+'"></a>';
const item=(date,title,model)=>'<title>'+title+' | 公式</title><span data-original-code="'+model+'">'+model+'</span><th>発売日</th><td>'+date+'</td>';
const sanwaURL='https://www.sanwa.co.jp/info/news/202503/mm-wgs7t/index.html';
const sanwaImage='/static/images/info/news/202503/mm-wgs7t/product.jpg';
const sanwaRow='<a href="/info/news/202503/mm-wgs7t/index.html"><img src="'+sanwaImage+'" alt="ワイヤレスガイドシステムを発売"></a><span class="kokai">3月10日</span>';
const elecomURL='https://www.elecom.co.jp/news/new/20250312-01/';
const elecomRow='<li class="c-topics-item"><a href="/news/new/20250312-01/"><img src="/news/new/20250312-01/img/OGP.jpg"><time datetime="2025-03-12"></time><div class="c-topics-item__content">KVM切替器を新発売</div></a></li>';
function pages() {
  return new Map([
    [thanko.url,thankoRow('000000004957',lamp)+thankoRow('000000004901','ミルクフォーマーマグ')],
    [lampURL,item('2025/3/14',lamp,'JBRL26SWH')],
    ['https://www.thanko.jp/view/item/000000004901',item('2025/3/1','ミルクフォーマーマグ','MLKF').replace('>MLKF<','>仕様欄参照<')+
      '<th>型番/JAN</th><td>ミルクフォーマーマグ：MLKF26CWH/4580060605750<br>セット：MLKFZSPRSET/4580060607310</td>'],
    [sanwa.url,sanwaRow],
    [sanwaURL,'<dt>2025.03.10</dt><meta property="og:image" content="https://www.sanwa.co.jp'+sanwaImage+'"><a href="/product/syohin?code=MM-WGS7T">'],
    [elecom.url,elecomRow],
    [elecomURL,'2025.03.12 <meta content="'+elecomURL+'img/OGP.jpg"><a href="https://www.elecom.co.jp/products/KVM-CV2K20BEB.html">'],
  ]);
}
async function setup(t) {
  const cwd=await fs.mkdtemp(path.join(os.tmpdir(),'niche-discovery-'));
  t.after(()=>fs.rm(cwd,{recursive:true,force:true}));
  const catalog=pages(), calls=[];
  const request=async(url,opts)=>{
    assert.equal(opts.redirect,'error');
    calls.push(url);
    return new Response(catalog.get(url)??'',{status:catalog.has(url)?200:503,headers:{'content-type':'text/html; charset=utf-8'}});
  };
  const file=path.join(cwd,'data/queue/candidates',day+'-products.json');
  const runtime=path.join(cwd,'public/editorial-runtime.json');
  await fs.mkdir(path.dirname(runtime));
  await fs.writeFile(runtime,'{"cards":[]}');
  await fs.mkdir(path.dirname(file),{recursive:true});
  const collect=options=>run({cwd,day,request,report:()=>{},...options});
  return {catalog,collect,file,calls,runtime};
}

test('three official sources rotate by brand; announcement != sale; no image fetch or dry writes',async t=>{
  const {collect,file,calls}=await setup(t);
  const out=await collect({limit:3,dry:true});
  assert.deepEqual(out.map(x=>x.brand),['THANKO','Sanwa Supply','ELECOM']);
  assert.deepEqual(out.map(x=>x.occurredAt),['2025-03-14','2025-03-10','2025-03-12']);
  assert.match(out[0].occurredAtBasis,/発売日/);
  assert.match(out[1].occurredAtBasis,/非开售日/);
  assert.equal(out[1].sources[1],'https://www.sanwa.co.jp/product/syohin?code=MM-WGS7T');
  for(const row of out){
    assert.equal(row.line,'海外品牌');
    assert.equal(row.brandCountry,'JP');
    assert.match(row.brandOriginUrl,/^https:\/\//);
    assert.equal(row.price,null);
    assert.equal(row.state,'未核实');
    assert.match(row.id,/^[a-z0-9-]+-jp$/);
    assert.ok(!row.imageLicenseUrl && !row.imageStatus && !row.verifiedSources);
  }
  assert.ok(calls.every(url=>pages().has(url)));
  await assert.rejects(fs.access(file),{code:'ENOENT'});
});
test('append without deleting historical phones; dedupe runtime, previous batches, repeat calls',async t=>{
  const {collect,file,runtime}=await setup(t);
  const old={id:'honor-700-pro-cn',name:'手机',other:'keep'};
  await fs.writeFile(file,JSON.stringify([old]));
  await fs.writeFile(runtime,JSON.stringify({cards:[{id:'other',sourceUrl:lampURL+'?ref=foo'}]}));
  const out=await collect();
  assert.equal(out.length,3);
  assert.equal(out[0].model,'MLKF26CWH');
  const after=await fs.readFile(file,'utf8');
  assert.deepEqual(JSON.parse(after),[old,...out]);
  assert.deepEqual(await collect(),[]);
  assert.equal(await fs.readFile(file,'utf8'),after);
});
test('reject stale, future, invalid dates, model mismatch, inaccessible shops and ambiguous releases',async t=>{
  const {catalog,collect,file}=await setup(t);
  catalog.delete(elecom.url);
  catalog.set(sanwaURL,catalog.get(sanwaURL).replace('MM-WGS7T','OTHER'));
  catalog.set(thanko.url,thankoRow('000000004957',lamp));
  for(const date of ['2025/2/12','2025/3/16','2025/2/29','']){
    catalog.set(lampURL,item(date,lamp,'JBRL26SWH'));
    assert.deepEqual(await collect(),[]);
  }
  catalog.set(lampURL,item('2025/2/13',lamp,'JBRL26SWH'));
  assert.equal((await collect({dry:true})).length,1);
  await assert.rejects(fs.access(file),{code:'ENOENT'});
  await assert.rejects(collect({day:'2025-02-29'}));
  await assert.rejects(collect({limit:0}));
});
test('exclude phones, general accessories and inconsistent dates, discard impostor image links',()=>{
  for(const title of ['スマートフォン','iPhone用KVM切替器','Type-Cケーブル','USBメモリ']){
    assert.deepEqual(listings(thanko,thankoRow('000000004957',title),day),[]);
  }
  const [lead]=listings(thanko,thankoRow('000000004957',lamp).replace('.net/','.net.example/'),day);
  assert.equal(lead.url,lampURL);
  assert.equal(lead.image,undefined);
  assert.deepEqual(listings(sanwa,sanwaRow.replace('3月','2月'),day),[]);
  assert.deepEqual(listings(elecom,elecomRow.replace('03-12','03-11'),day),[]);
});
test('text-only leads keep date, exact model and manufacturer checks without fetching a photo',async t=>{
  const {catalog,collect}=await setup(t);
  catalog.set(thanko.url,'<a href="/view/item/000000004957">'+lamp+'</a>');
  catalog.set(sanwa.url,sanwaRow.replace(/<img[^>]+>/,'ワイヤレスガイドシステムを発売'));
  catalog.set(elecom.url,elecomRow.replace(/<img[^>]+>/,''));
  const leads=await collect({dry:true});
  assert.equal(leads.length,3);
  assert.ok(leads.every(x=>x.model && !x.imageSourceUrl && !x.imageLicenseUrl));
});
test('an invalid existing file or complete network failure never clobbers history',async t=>{
  const {collect,file,catalog}=await setup(t);
  await fs.writeFile(file,'{}');
  await assert.rejects(collect(),/非数组/);
  assert.equal(await fs.readFile(file,'utf8'),'{}');
  await fs.writeFile(file,'[]');
  catalog.clear();
  await assert.rejects(collect(),/来源失败/);
  assert.equal(await fs.readFile(file,'utf8'),'[]');
});
