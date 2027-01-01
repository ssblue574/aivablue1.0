import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { run, feeds } from '../fetch-extra-products.mjs';

const day = '2026-12-13';
const feed = name => feeds.find(x => x.name === name);
const dji = feed('DJI');
const variant = slug => ({
  title: 'DJI ' + slug, slug, status: { code: 'on_sale', text: '立即购买' },
  url: dji.url + '/product/' + slug, price: 2300, currencyName: 'RMB',
  image: '//se-cdn.djiits.com/images/' + slug + '.jpg',
});
const page = (...variants) => new Response('<script>window.__PRELOADED_STATE__ = ' +
  JSON.stringify({products:{variants}}) + ';\nwindow.other = false;</script>');
async function fixture(t) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'aiva-extra-'));
  t.after(() => fs.rm(cwd, {recursive:true,force:true}));
  const dir = path.join(cwd, 'data/queue/candidates');
  await fs.mkdir(dir, {recursive:true});
  await fs.mkdir(path.join(cwd, 'public'));
  await fs.writeFile(path.join(cwd, 'public/editorial-runtime.json'), JSON.stringify({
    cards:[{id:'dji-old-cn'}, {id:'other',sourceUrl:variant('known').url + '?variant=3'}]
  }));
  const file = path.join(dir, day + '-extra-products.json');
  const logs = [];
  return { cwd, file, logs, collect: args => run({day,cwd,report:m=>logs.push(m),...args}) };
}

test('deduplicates across runtime, inbox and reruns, preserves distinct SKUs even with shared or unusable images', async t => {
  const {cwd, file, collect} = await fixture(t);
  await fs.mkdir(path.join(cwd,'data/inbox'));
  await fs.writeFile(path.join(cwd,'data/inbox/other.json'), '{"id":"dji-staged-cn"}');
  await fs.writeFile(path.join(path.dirname(file),'yesterday.json'), '[{"id":"dji-previous-cn"}]');
  const old = {id:'dji-existing-cn', note:'编辑已有的内容'};
  await fs.writeFile(file, JSON.stringify([old]));
  const opts = {sources:[dji], request:async()=>page(...['old','known','previous','staged','existing','fresh','fresh'].map(variant),
    {...variant('another'), image:variant('fresh').image+'?v=2'},
    {...variant('invalid'), image:'https://unrelated.invalid/m.jpg'},
    {...variant('no-image'), image:null},
    {...variant('outside'), url:'https://unrelated.invalid/product/outside'})};
  const result = await collect(opts);
  assert.deepEqual(result.map(o=>o.id),['dji-fresh-cn','dji-another-cn','dji-invalid-cn','dji-no-image-cn']);
  assert.equal(result[2].imageSourceUrl,undefined);
  assert.equal(result[3].imageSourceUrl,undefined);
  const before = await fs.readFile(file,'utf8');
  assert.deepEqual(JSON.parse(before)[0],old);
  assert.equal(JSON.parse(before).length,5);
  assert.deepEqual(await collect(opts),[]);
  assert.equal(await fs.readFile(file,'utf8'),before);
  const [row] = result;
  assert.equal(row.line,'国货自有');
  assert.equal(row.evidence.listedPrice,2300);
  assert.equal(row.state,'未核实');
  assert.equal(row.price,null);
  assert.match(row.occurredAtBasis,/排期日/);
  for (const k of ['launchDate','image','imageCredit','imageStatus','imageLicenseUrl','approvedAt']) assert.ok(!(k in row));
});

test('per-source and per-detail failures are isolated, authoritative item identity is checked, dry run never writes', async t => {
  const {file, logs, collect} = await fixture(t);
  const df=feed('DFRobot'), sp=feed('SparkFun'), ad=feed('Adafruit');
  const good = 'https://www.sparkfun.com/sparkfun-test.html';
  const dfLink = 'https://www.dfrobot.com/product-403.html';
  const pages = new Map([
    [sp.url,'<a class="product-item-link" href="'+good+'">SparkFun test</a>'],
    [df.url,'<a href="/product-403.html" class="name">AI Sensor</a><a href="/product-404.html" class="name">AI Sensor 2</a>'],
    [ad.url,'<a data-pid="92" data-name="Adafruit Widget">'],
  ]);
  const metadata = p => '<script type="application/ld+json">'+JSON.stringify({'@type':'Product',...p})+'</script>';
  pages.set(good,metadata({name:'SparkFun test',sku:'SEN-42',image:'https://www.sparkfun.com/device.jpg',
    offers:[{url:good,priceCurrency:'USD',price:12}]}));
  pages.set(dfLink,metadata({name:'AI Sensor',sku:'DF-44',image:[{contentUrl:'https://dfimg.dfrobot.com/robot.jpg'}],
    offers:{url:dfLink,priceCurrency:'USD',price:30}}));
  pages.set('https://www.adafruit.com/product/92',metadata({name:'Adafruit Widget',sku:'92',
    image:'https://cdn-shop.adafruit.com/w.jpg',offers:{url:'https://adafruit.com/product/99'}}));
  const result=await collect({sources:[df,ad,sp,dji],dry:true,request:async (url, opts)=>{
    assert.equal(opts.redirect,'error');
    assert.ok(opts.signal instanceof AbortSignal);
    if(url===dji.url) throw new Error('timeout');
    return pages.has(url) ? new Response(pages.get(url)) : new Response('',{status:404});
  }});
  assert.deepEqual(result.map(x=>[x.id,x.line]),[['dfrobot-df-44-unknown','科技'],['sparkfun-sen-42-us','海外品牌']]);
  assert.equal(result[1].evidence.currency,'USD');
  assert.ok(logs.some(m=>m.includes('timeout')));
  assert.ok(logs.some(m=>m.includes('HTTP 404')));
  await assert.rejects(fs.access(file),{code:'ENOENT'});
});

test('uses catalog date only within product time window, keeps variant price as raw evidence', async t => {
  const {collect} = await fixture(t);
  const products=['2026-12-07','2026-12-14','2026-10-30'].map((day,i)=>({
    title:'AI Module '+i, vendor:'M5Stack', handle:'kit-'+i, id:i+1,
    published_at:day+'T12:45:00+08:00',images:[{src:'https://cdn.shopify.com/p'+i+'.png'}],
    variants:[{sku:'A1',price:'27.50'}],
  }));
  const result=await collect({sources:[feed('M5Stack')], request:async()=>Response.json({products})});
  assert.equal(result.length,1);
  assert.equal(result[0].occurredAt,'2026-12-07');
  assert.match(result[0].occurredAtBasis,/非产品上市日期/);
  assert.equal(result[0].evidence.variants[0].listedPrice,'27.50');
});

test('invalid day, all feeds down and corrupt output cannot replace the queue', async t => {
  const {file,collect}=await fixture(t);
  await fs.writeFile(file,'[]');
  const opts={sources:[dji],request:async()=>new Response('',{status:429})};
  await assert.rejects(collect({...opts,day:'2026-02-31'}),/日期/);
  await assert.rejects(collect(opts),/所有补充来源失败/);
  assert.equal(await fs.readFile(file,'utf8'),'[]');
  await fs.writeFile(file,'{"x":1}');
  await assert.rejects(collect(opts),/不是候选数组/);
  assert.equal(await fs.readFile(file,'utf8'),'{"x":1}');
});
