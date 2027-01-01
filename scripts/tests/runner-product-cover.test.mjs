import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { cwd } from 'node:process';
import { pathToFileURL } from 'node:url';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { dimensions } from '../fetch-cover.mjs';
import { prepareRunnerProductCover, runnerProductCoverIssue, storeRunnerProductCover } from '../runner-product-cover.mjs';

const app = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
const imageDir = join(app, 'public','images','cards');
const runtime = join(app, 'public','editorial-runtime.json');
const repo = cwd();
const licenseUrl='https://manufacturer.com/media/terms#photos';
const imageSource = (id) => 'https://manufacturer.com/media/'+id+'.png';
const originalPrice = {value:1299,currency:'CNY',type:'官方售价'};
const card = id => {
  const sourceUrl='https://manufacturer.com/products/'+id;
  return { channel:'product',id,reviewVersion:'v1',name:'Fixture '+id,gist:'Offline fixture product',source:'Fixture',
    sourceUrl,verifiedSources:[sourceUrl,'https://second-source.com/review','https://third-source.com/notice'],
    priceSourceUrl:sourceUrl,features:['图像采集','数据导出','触控操作'],
    imageSourceUrl:imageSource(id),imageCredit:'Fixture manufacturer',imageLicenseUrl:licenseUrl,
    category:'智能穿戴',state:'在售',market:'中国大陆',price:originalPrice,risk:'Test only',gap:'Test only',
    story:{brandLine:'Fixture manufacturer',opening:'Test only',chapters:Array.from({length:4},(_,i)=>({
      kicker:String(i),title:'Chapter',body:'Feature note',facts:[{label:'A',value:'X'},{label:'B',value:'Y'}]}))},
    specs:Array.from({length:4},(_,i)=>({label:'Spec '+i,value:'Known'})) };
};
const exact = x => JSON.stringify(x,null,2)+'\n';
const imageFixture = target => {
  try { execFileSync('magick',['-size','640x480','plasma:','-colorspace','sRGB',target]); }
  catch(e) {
    if(e.code!=='ENOENT') throw e;
    execFileSync('convert',['-size','640x480','plasma:','-colorspace','sRGB',target]);
  }
};

test('public cover manifest must be explicitly real and credited; conversion rejects duplicate original and never overwrites',async t=>{
  const root=await mkdtemp(join(tmpdir(),'cover-unit-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const id='direct-proof-cn', item=card(id);
  assert.match(runnerProductCoverIssue({...item,imageStatus:'fallback'}),/示意图/);
  assert.match(runnerProductCoverIssue({...item,imageLicenseUrl:null}),/imageLicenseUrl/);
  assert.match(runnerProductCoverIssue({...item,imageSourceUrl:'https://manufacturer.com/media/logo.png'}),/默认图/);
  const asset=join(root,'fixture.png');
  imageFixture(asset);
  const bytes=await readFile(asset);
  const request=async url=>({status:200,url,bytes,headers:{'content-type':'image/png'}});
  const output=await prepareRunnerProductCover(item,new Map(),{request});
  assert.equal(dimensions(output.bytes).format,'webp');
  assert.match(output.image,/direct-proof-cn.webp$/);
  const saved=await storeRunnerProductCover(root,output.image,output.bytes);
  await assert.rejects(storeRunnerProductCover(root,output.image,Buffer.from('bad')), {code:'EEXIST'});
  assert.deepEqual(await readFile(saved), output.bytes);
  const concurrent = await Promise.allSettled(Array.from({length:3},()=>
    storeRunnerProductCover(root,'/images/cards/concurrent-cn.webp',output.bytes)));
  assert.equal(concurrent.filter(x=>x.status==='fulfilled').length,1);
  assert.ok(concurrent.filter(x=>x.status==='rejected').every(x=>x.reason.code==='EEXIST'));
  assert.deepEqual((await readdir(join(root,'images','cards'))).sort(),['concurrent-cn.webp','direct-proof-cn.webp']);
  await assert.rejects(prepareRunnerProductCover(item,new Map(),{request:async url=>({
    status:200,url,bytes,headers:{'content-type':'text/html'}})}),/合规静态照片/);
  await assert.rejects(prepareRunnerProductCover(item,new Map(),{request:async url=>({
    status:200,url,bytes:Buffer.alloc(13*1024*1024),headers:{'content-type':'image/png'}})}),/合规静态照片/);
  await assert.rejects(prepareRunnerProductCover({...item,id:'another-cn'},new Map([[output.digest,id]]),{request}),/产品图指纹重复/);
  await assert.rejects(prepareRunnerProductCover({...item,imageSourceUrl:'https://127.0.0.1/cover.png'},new Map()),/DNS 指向非公网地址/);
});

test('same-version Arduino docs JPEG is decoded and re-encoded only after exact file and credit checks', async t => {
  const root=await mkdtemp(join(tmpdir(),'board-mime-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const fixture=join(root,'sample.jpg');
  imageFixture(fixture);
  const bytes=await readFile(fixture);
  const sha=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  const ref='a'.repeat(40), dir='content/hardware/mega/boards/mega-2560/datasheet/assets';
  const docs='https://raw.githubusercontent.com/arduino/docs-content/'+ref;
  const asset=docs+'/'+dir+'/ArduinoFeatureImage.png';
  const url='https://api.github.com/repos/arduino/docs-content/contents/'+dir+'?ref='+ref;
  const item={...card('sample-cn'),brand:'Arduino',model:'Mega 2560',imageStatus:'real',coverMode:'runner',
    imageCredit:'Arduino Documentation CC BY-SA 4.0',imageSourceUrl:asset,imageLicenseUrl:docs+'/LICENSE.md',
    verifiedSources:['https://docs.arduino.cc/hardware/mega-2560/',docs+'/content/hardware/mega/boards/mega-2560/datasheet/en-datasheet.md']};
  const file={type:'file',path:dir+'/ArduinoFeatureImage.png',size:bytes.length,sha,download_url:asset};
  const mock=(change={},dest=asset,headers='image/png')=>async (requestUrl,kind)=>{
    if (kind==='image') return {status:200,url:dest,bytes,headers:{'content-type':headers}};
    assert.equal(kind,'json');
    assert.equal(requestUrl,url);
    return {status:200,url,headers:{'content-type':'application/json; charset=utf-8'},
      bytes:Buffer.from(JSON.stringify([{...file,...change}]))};
  };
  assert.equal(dimensions(bytes).format,'jpeg');
  const ok=await prepareRunnerProductCover(item,new Map(),{request:mock()});
  assert.equal(dimensions(ok.bytes).format,'webp');
  assert.equal(ok.imageSourceUrl,asset);
  for(const request of [mock({sha:'0'.repeat(40)}),mock({size:0}),mock({type:'symlink'}),mock({path:'different'}),
    mock({download_url:asset+'?x'}),mock({},asset+'?redirect'),mock({},asset,'text/html')]) {
    await assert.rejects(prepareRunnerProductCover(item,new Map(),{request}), /MIME/);
  }
  for(const change of [{channel:'flash'},{brand:'Other'},{model:'Mega 2561'},{verifiedSources:[]},
    {imageCredit:'Arduino'},{imageLicenseUrl:docs+'/README.md'},{imageSourceUrl:asset.replace(ref,'main')},
    {imageSourceUrl:asset.replace('arduino/','lookalike/')}]) {
    const edited={...item,...change};
    await assert.rejects(prepareRunnerProductCover(edited,new Map(),{request:mock({},edited.imageSourceUrl)}),/MIME/);
  }
  // An unrelated image served under the previously checked manufacturer's path never matches.
  const pinned=JSON.parse(JSON.stringify(item).replaceAll(ref,'35a348a5c24b00d6e41bd9d2e762e6a8b9302f38'));
  await assert.rejects(prepareRunnerProductCover(pinned,new Map(),{request:mock({},pinned.imageSourceUrl)}),/MIME/);
});

test('Waveshare JPEG under a WebP filename needs exact model, manual, license, Git blob and matching responses',async t=>{
  const root=await mkdtemp(join(tmpdir(),'wave-mime-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const fixture=join(root,'sample.jpg');
  imageFixture(fixture);
  const bytes=await readFile(fixture);
  const sha=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  const ref='b'.repeat(40), model='ESP32-S3-Touch-LCD-5';
  const docs='https://raw.githubusercontent.com/waveshareteam/'+model+'/'+ref;
  const asset=docs+'/assets/Product-1.webp';
  const item={...card('sample-cn'),brand:'Waveshare',model,imageStatus:'real',coverMode:'runner',
    sourceUrl:'https://www.waveshare.net/shop/'+model+'.htm',
    imageCredit:'Waveshare Apache License 2.0',imageSourceUrl:asset,imageLicenseUrl:docs+'/LICENSE',
    verifiedSources:['https://docs.waveshare.net/'+model+'/',docs+'/README_ZH.md']};
  const manual='Waveshare '+model+' 产品工程示例程序\n![主图](./assets/Product-1.webp)\n本仓库遵循 Apache License 许可。';
  const mock=({text=manual,hash=sha,type='image/webp'}={})=>async(url,kind,opt)=>{
    if (kind==='image') return {status:200,url,bytes,headers:{'content-type':opt.method==='HEAD'?type:'image/webp'}};
    if (kind==='text') {
      assert.equal(url,docs+'/README_ZH.md');
      return {status:200,url,bytes:Buffer.from(text),headers:{'content-type':'text/plain'}};
    }
    assert.equal(url,'https://api.github.com/repos/waveshareteam/'+model+'/contents/assets?ref='+ref);
    const file={type:'file',path:'assets/Product-1.webp',size:bytes.length,sha:hash,download_url:asset};
    return {status:200,url,headers:{'content-type':'application/json'},bytes:Buffer.from(JSON.stringify([file]))};
  };
  const run=(data={},options={})=>prepareRunnerProductCover({...item,...data},new Map(),{request:mock(options)});
  assert.equal(dimensions((await run()).bytes).format,'webp');
  for(const args of [{hash:'a'.repeat(40)},{type:'image/png'},{text:manual.replace('主图','附图')},
    {text:manual+' 图片除外'},{text:manual.replace('Apache','Other')}])await assert.rejects(run({},args),/MIME/);
  for(const change of [{model:model+'B'},{sourceUrl:item.sourceUrl+'?fake'},{imageLicenseUrl:item.sourceUrl},
    {imageCredit:'Waveshare'},{verifiedSources:[]},{imageSourceUrl:asset.replace('/waveshareteam/','/other/')}])
    await assert.rejects(run(change),/MIME/);
});

test('real merge job: byte-matched current gate draft downloads and stores WebP without editing archived JSON; failures remain isolated',async t=>{
  const root=await mkdtemp(join(tmpdir(),'cover-merge-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const put=async(p,v)=>{ const f=join(root,p);await mkdir(dirname(f),{recursive:true});await writeFile(f,v); };
  const day = new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  const current = id => {
    const c = card(id);
    c.story.chapters.forEach(ch => { ch.body = '隔离样例核验设备的实际状态、亮度感知和反馈控制变化。'.repeat(8); });
    return {...c, brand:'Fixture',model:'PT-35',brandCountry:'CN',brandOriginUrl:'https://manufacturer.com/about',
      line:'国货自有',occurredAt:day,smartFeature:'通过环境光传感器判断亮度变化并自动调节照明',smartSourceUrl:c.sourceUrl,
      chinaPrice:{value:originalPrice.value,currency:'CNY',checkedOn:day,sourceUrl:c.sourceUrl},
      purchaseLinks:[{name:'官方商城',market:'中国大陆',url:c.sourceUrl}]};
  };
  const ok=current('ready-cn'), blocked=current('blocked-cn'), forbidden={...current('forbidden-cn'),image:null},
    corrupted={...current('corrupted-cn'),image:''}, compressed=current('compressed-cn');
  const digestMismatch={...current('changed-cn'),price:{...originalPrice,value:9999}};
  const gate={dry:false,at:day+'T00:00:00+08:00',policyDay:day,items:[]};
  await put(runtime,JSON.stringify({cards:[],articles:[],classics:[]}));
  await put('data/review/approvals.json','[]');
  for(const [n,item] of [forbidden,corrupted,blocked,digestMismatch,compressed,ok].entries()){
    const file=(n+1)+'.json';
    await put('data/inbox/'+file,exact(item));
    if (item!==blocked) gate.items.push({file,PASS:true,
      candidateSha256:createHash('sha256').update(exact(item===digestMismatch?current('changed-cn'):item)).digest('hex')});
  }
  await put('data/inbox/last-run.json',exact(gate));
  const fixture=join(root,'original.png');imageFixture(fixture);
  const httpTrace=join(root,'http-trace.log');
  // Stub only DNS and HTTP transport. The production downloader, merger, approval, conversion and writes are unchanged.
  const injected=join(root,'inject.mjs');
  await writeFile(injected,`
import dns from 'node:dns/promises';
import https from 'node:https';
import { syncBuiltinESMExports } from 'node:module';
import { PassThrough } from 'node:stream';
import { EventEmitter } from 'node:events';
import { appendFileSync, readFileSync } from 'node:fs';
dns.lookup = async () => [{ address:'8.8.8.8',family:4 }];
https.get = (url, opts, callback) => {
  const key = new URL(url).pathname;
  appendFileSync(${JSON.stringify(httpTrace)},opts.method+' '+key+'\\n');
  if (/blocked|changed/.test(key)) throw new Error('unapproved draft reached fetch');
  const stream=new PassThrough();
  stream.statusCode=/forbidden/.test(key) ? 403 : 200;
  stream.headers={'content-type':'image/png',...(/compressed/.test(key) ? {'content-encoding':'gzip'}:{})};
  queueMicrotask(()=>{
    callback(stream);
    const body=/corrupted/.test(key) ? Buffer.from('<html>not an image</html>') : readFileSync(${JSON.stringify(fixture)});
    if (!stream.destroyed) stream.end(opts.method==='HEAD' ? undefined : body);
  });
  return new EventEmitter();
};
syncBuiltinESMExports();
`);
  const result=spawnSync(process.execPath,['--import',pathToFileURL(injected).href,join(repo,'scripts','merge-inbox.mjs')],
    {cwd:root,encoding:'utf8',env:{...process.env,AIVA_RECORD_PRODUCT_GATE:'1',GITHUB_RUN_ID:'42'}});
  assert.equal(result.status,0,result.stderr);
  const [published]=JSON.parse(await readFile(join(root,runtime),'utf8')).cards;
  assert.ok(published,result.stdout+' '+await readFile(join(root,'data/inbox/last-run.json'),'utf8'));
  assert.equal(published.id,ok.id,result.stdout);
  assert.equal(published.image,'/images/cards/ready-cn.webp');
  assert.equal(published.imageCredit,ok.imageCredit);
  assert.equal(published.imageStatus,'real');
  assert.equal(published.imageSourceUrl,ok.imageSourceUrl);
  assert.equal(published.imageLicenseUrl,licenseUrl);
  assert.deepEqual(published.price,originalPrice);
  assert.deepEqual(await readdir(join(root,imageDir)),['ready-cn.webp']);
  const proof=JSON.parse(await readFile(join(root,'data/review/product-gates/ready-cn.json'),'utf8'));
  assert.equal(proof.candidateSha256,gate.items.at(-1).candidateSha256);
  assert.equal(proof.provenance.runId,'42');
  const report=JSON.parse(await readFile(join(root,'data/inbox/last-run.json'),'utf8'));
  assert.deepEqual([report.accepted,report.rejected,report.pendingCovers],[1,2,3]);
  assert.ok(report.pendingCoverDetail.some(x=>x.id===forbidden.id && /403/.test(x.reason)));
  assert.ok(report.pendingCoverDetail.some(x=>x.id===corrupted.id && /合规静态照片/.test(x.reason)));
  assert.ok(report.rejectedDetail.some(x=>x.id===blocked.id && /同一原稿字节/.test(x.reason)));
  assert.ok(report.rejectedDetail.some(x=>x.id===digestMismatch.id && /同一原稿字节/.test(x.reason)));
  assert.ok(report.pendingCoverDetail.some(x=>x.id===compressed.id && /编码限制/.test(x.reason)));
  const done=join(root,'data/inbox/done'), [month]=await readdir(done);
  assert.equal(await readFile(join(done,month,'6.json'),'utf8'),exact(ok));
  assert.deepEqual((await readFile(httpTrace,'utf8')).trim().split('\n'),
    ['HEAD /media/forbidden-cn.png','HEAD /media/corrupted-cn.png','GET /media/corrupted-cn.png','HEAD /media/compressed-cn.png','HEAD /media/ready-cn.png','GET /media/ready-cn.png']);
});

test('actual editorial CLI accepts complete image metadata as pending runner fetch, not as a verified binary',async t=>{
  const root=await mkdtemp(join(tmpdir(),'cover-gate-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const put=async(p,v)=>{ const f=join(root,p);await mkdir(dirname(f),{recursive:true});await writeFile(f,v); };
  for(const f of ['editorial-policy', 'product-image-policy','runner-product-cover','fetch-cover','product-release','product-discovery','gate-inbox','verify-content','inbox-validation']) {
    const p='scripts/'+f+'.mjs'; await put(p,await readFile(join(repo,p)));
  }
  const officialHosts='data/config/official-hosts.json';await put(officialHosts,await readFile(join(repo,officialHosts)));
  await put(runtime,JSON.stringify({cards:[],articles:[],classics:[]}));
  const identity={brand:'Fixture',model:'PT-35',brandCountry:'CN',brandOriginUrl:'https://manufacturer.com/about'};
  const positive={...card('gate-pending-cn'),...identity};
  positive.story.chapters.forEach(c=>{c.body='公开的样例设备记录接口、尺寸、出货、显示与控制操作。'.repeat(8);});
  const negative={...card('gate-missing-rights-cn'),...identity,story:positive.story,imageLicenseUrl:null};
  await put('data/inbox/ready.json',exact(positive));
  await put('data/inbox/rights-missing.json',exact(negative));
  await put('editorial-mock.mjs',`
import dns from 'node:dns/promises'; import https from 'node:https';
import {syncBuiltinESMExports} from 'node:module';
import {Readable} from 'node:stream'; import {EventEmitter} from 'node:events';
const stems={
  'manufacturer.com':'制造公司的公开设备记录叙述接口尺寸与按键功能，提供明确产品名称与使用环境。',
  'second-source.com':'评论编辑介绍现场体验过程、观察范围和实际效果，比较产品结构以及优缺点。',
  'third-source.com':'技术测量团队提供独立实验分析，解释有效负荷、标准指标、结果限制与条件。'
};
dns.lookup=async host => { if(!stems[host]) throw Error('unexpected source '+host); return [{address:'8.8.8.8',family:4}]; };
https.get=(url,opts,cb)=>{ if(!stems[url.hostname] || (url.pathname.startsWith('/media/') && url.pathname!=='/media/terms')) throw Error('unexpected image download');
 const stream=Readable.from([Buffer.from('<article>'+stems[url.hostname].repeat(15)+url.pathname+'</article>')]);
 stream.statusCode=200;stream.headers={'content-type':'text/html; charset=utf-8'};cb(stream);return new EventEmitter(); };
syncBuiltinESMExports();
`);
  const result=spawnSync(process.execPath,['--import','./editorial-mock.mjs','scripts/gate-inbox.mjs'],{cwd:root,encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  const receipt=JSON.parse(await readFile(join(root,'data/inbox/last-run.json'),'utf8'));
  assert.match(result.stdout,/尚待合并运行器实取 WebP/);
  assert.deepEqual(receipt.items.find(x=>x.file==='ready.json'),{file:'ready.json',PASS:true,reasons:[],
    candidateSha256:createHash('sha256').update(exact(positive)).digest('hex'),imageVerification:'runner-fetch-pending'});
  assert.match(receipt.items.find(x=>x.file==='rights-missing.json').reasons.join(''),/imageLicenseUrl/);
  assert.deepEqual(JSON.parse(await readFile(join(root,runtime),'utf8')),{cards:[],articles:[],classics:[]});
});
