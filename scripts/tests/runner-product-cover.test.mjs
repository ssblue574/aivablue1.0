import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { cwd } from 'node:process';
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
const approved = (x, raw = exact(x)) => ({id:x.id,version:x.reviewVersion,approvedBy:'Fixture reviewer',
  approvedAt:'2026-12-09T00:00:00+08:00',candidateSha256:createHash('sha256').update(raw).digest('hex')});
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

test('real merge job: approved bare draft downloads and stores WebP without editing archived JSON; failures remain isolated',async t=>{
  const root=await mkdtemp(join(tmpdir(),'cover-merge-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const put=async(p,v)=>{ const f=join(root,p);await mkdir(dirname(f),{recursive:true});await writeFile(f,v); };
  const ok=card('ready-cn'), blocked=card('blocked-cn'), forbidden={...card('forbidden-cn'),image:null}, corrupted={...card('corrupted-cn'),image:''};
  const compressed=card('compressed-cn');
  const digestMismatch={...card('changed-cn'),price:{...originalPrice,value:9999}};
  const refusedUpdate=card('changed-cn');
  await put(runtime,JSON.stringify({cards:[],articles:[],classics:[]}));
  await put('data/review/approvals.json',JSON.stringify([approved(ok),approved(forbidden),approved(corrupted),approved(compressed),approved(refusedUpdate)]));
  for(const [n,item] of [forbidden,corrupted,blocked,digestMismatch,compressed,ok].entries())
    await put('data/inbox/'+(n+1)+'.json',exact(item));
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
  const result=spawnSync(process.execPath,['--import',injected,join(repo,'scripts','merge-inbox.mjs')],{cwd:root,encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  const [published]=JSON.parse(await readFile(join(root,runtime),'utf8')).cards;
  assert.equal(published.id,ok.id,result.stdout);
  assert.equal(published.image,'/images/cards/ready-cn.webp');
  assert.equal(published.imageCredit,ok.imageCredit);
  assert.equal(published.imageStatus,'real');
  assert.equal(published.imageSourceUrl,ok.imageSourceUrl);
  assert.equal(published.imageLicenseUrl,licenseUrl);
  assert.deepEqual(published.price,originalPrice);
  assert.deepEqual(await readdir(join(root,imageDir)),['ready-cn.webp']);
  const report=JSON.parse(await readFile(join(root,'data/inbox/last-run.json'),'utf8'));
  assert.deepEqual([report.accepted,report.rejected,report.pendingCovers],[1,2,3]);
  assert.ok(report.pendingCoverDetail.some(x=>x.id===forbidden.id && /403/.test(x.reason)));
  assert.ok(report.pendingCoverDetail.some(x=>x.id===corrupted.id && /合规静态照片/.test(x.reason)));
  assert.ok(report.rejectedDetail.some(x=>x.id===blocked.id && /人工批准/.test(x.reason)));
  assert.ok(report.rejectedDetail.some(x=>x.id===digestMismatch.id && /人工批准/.test(x.reason)));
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
