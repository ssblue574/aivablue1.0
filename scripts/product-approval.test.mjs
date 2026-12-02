import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { candidateDigest, runtimePath } from './product-approval.mjs';
import { fileURLToPath } from 'node:url';

const scripts = dirname(fileURLToPath(import.meta.url));
const source='https://maker.example/new';
const day=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
const price={value:529,currency:'GBP',type:'官方售价'};
const entry = (id='fixture-alpha') => ({id,reviewVersion:'v1',channel:'product',name:id,gist:'test',category:'音频设备',
  state:'可购',risk:'资料已核对',gap:'没有已知缺口',source:'Maker',sourceUrl:source,market:'英国',imageSourceUrl:source+'/image',
  price,verifiedSources:[source],story:{opening:'intro',chapters:Array.from({length:4},()=>({title:'title',body:'body',facts:[{label:'label',value:'known'},{label:'label 2',value:'known'}]}))},
  channels:[{name:'Maker',kind:'官方直营',url:source}],
  evidence:{checkedAt:day,launch:{status:'firstSale',date:day,url:source},offer:{url:source,market:'英国',price,fulfillment:'2 days'},
    demand:{url:'https://buyer.example/review',detail:'Named verified buyer'},quality:{url:'https://tester.example/notes',detail:'Independent product validation'}}});
const run=(command,root,args=[],more={})=>spawnSync(process.execPath,[resolve(scripts,command),...args],{cwd:root,encoding:'utf8',...more});
async function fixture(t) {
  const root=await mkdtemp(join(tmpdir(),'aiva-approval-test-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  async function json(file,val) {await mkdir(dirname(file),{recursive:true}); await writeFile(file,JSON.stringify(val));}
  await mkdir(join(root,'data','inbox'),{recursive:true}); await json(runtimePath(root),{cards:[],articles:[]});
  return {
    root,
    add:(name,val)=>json(join(root,'data','candidates',name),val),
    queue:(name,val)=>json(join(root,'data','inbox',name),val),
    register:(val)=>json(join(root,'data','review-versions',val.id,val.reviewVersion+'.json'),
      {id:val.id,reviewVersion:val.reviewVersion,candidateSha256:candidateDigest(val)}),
    approve:(val,extra={})=>json(join(root,'data','approvals',val.id,val.reviewVersion+'.json'),
      {id:val.id,reviewVersion:val.reviewVersion,candidateSha256:candidateDigest(val),decision:'approve',
       sourceMessageId:'Sentinel_'+'1'.repeat(32),approvedAt:new Date(Date.now()-1000).toISOString(),...extra}),
  };
}

test('stable v1 IDs under reordering, only eligible locked rows listed',async t=>{
  const ctx=await fixture(t), a=entry(), bad=entry('fixture-bad');
  delete bad.evidence.demand;
  await ctx.add('z.json',a); await ctx.register(a); await ctx.add('a.json',bad);
  await ctx.add('b.json',entry('fixture-unregistered'));
  const list=()=>{ const r=run('list-candidates.mjs',ctx.root,['--json']);assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);};
  const first=list();
  assert.deepEqual(first.pending.map(x=>[x.id,x.reviewVersion,x.candidateSha256]),[['fixture-alpha','v1',candidateDigest(a)]]);
  assert.equal(first.blocked.length,2);
  assert.deepEqual(await readdir(join(ctx.root,'data')),['candidates','inbox','review-versions']);
  await ctx.add('z.json',Object.fromEntries(Object.entries(a).reverse()));
  assert.equal(list().pending[0].candidateSha256,first.pending[0].candidateSha256);
  await ctx.add('z.json',{...a,name:'new name'});
  assert.equal(list().pending.length,0);
});

test('missing approval and mismatched approval do not stage or merge a product, other lanes preserved',async t=>{
  const ctx=await fixture(t), a=entry();
  await ctx.add('a.json',a);await ctx.register(a);
  assert.equal(run('promote-approved-product.mjs',ctx.root,[a.id,'v1']).status,1);
  await ctx.approve(a,{reviewVersion:'v2'});
  assert.equal(run('promote-approved-product.mjs',ctx.root,[a.id,'v1']).status,1);
  await ctx.queue('manual-bypass.json',{...a,approved:true});
  await ctx.queue('same-no-approval.json',a);
  await ctx.queue('probe.json',{channel:'probe'});
  await ctx.approve(a,{candidateSha256:'0'.repeat(64)});
  const merger=run('merge-inbox.mjs',ctx.root);
  assert.equal(merger.status,0,merger.stderr);
  assert.ok(merger.stdout.includes('未获此产品及精确版本的有效人工批准'));
  assert.deepEqual(JSON.parse(await readFile(runtimePath(ctx.root),'utf8')),{cards:[],articles:[]});
  const report=JSON.parse(await readFile(join(ctx.root,'data','inbox','last-run.json'),'utf8'));
  assert.equal(report.rejected,2);assert.equal(report.skipped,1);
});

test('positive exact receipt; idempotent promotion and release in isolated fixture',async t=>{
  const ctx=await fixture(t), a=entry();
  await ctx.add('a.json',a);await ctx.register(a);await ctx.approve(a);
  const promote=()=>run('promote-approved-product.mjs',ctx.root,[a.id,'v1']);
  assert.equal(promote().status,0);assert.match(promote().stdout,/不重复写入/);
  const boot=join(ctx.root,'mock.mjs');
  await writeFile(boot,'globalThis.fetch = async () => new Response(new Uint8Array(4000));');
  const tools=join(ctx.root,'fake-tools');await mkdir(tools);
  await writeFile(join(tools,'magick'),'#!/bin/sh\nfor v; do dest="$v"; done\nprintf mock-image > "$dest"\n',{mode:0o700});
  const merge=()=>run('merge-inbox.mjs',ctx.root,[],{env:{...process.env,PATH:tools+':'+process.env.PATH,NODE_OPTIONS:'--import='+boot}});
  const result=merge();assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/产品 1 条/);
  const rt=()=>readFile(runtimePath(ctx.root),'utf8').then(JSON.parse);
  assert.equal((await rt()).cards[0].id,a.id);
  assert.match(promote().stdout,/不重复写入/);
  await ctx.queue('restage.json',a);
  assert.match(merge().stdout,/不重复写入/);
  assert.equal((await rt()).cards.length,1);
});

test('absence of evidence cannot be made actionable by a receipt',async t=>{
  const ctx=await fixture(t), a=entry();
  delete a.evidence.quality;
  await ctx.add('a.json',a);await ctx.register(a);await ctx.approve(a);
  const result=run('promote-approved-product.mjs',ctx.root,[a.id,'v1']);
  assert.equal(result.status,1);
  assert.match(result.stderr,/缺质量/);
});

test('listing excludes an exact approval and abnormal receipts without pretending the card is released',async t=>{
  const ctx=await fixture(t), a=entry();
  await ctx.add('a.json',a); await ctx.register(a);
  const list=()=>{const r=run('list-candidates.mjs',ctx.root,['--json']);assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);};
  assert.equal(list().pending.length,1);
  await ctx.approve(a);
  assert.equal(list().pending.length,0);
  assert.equal(list().approved[0].id,a.id);
  const md=run('list-candidates.mjs',ctx.root,['--stdout']);
  assert.match(md.stdout,/已批待执行（未发布，无需重复审批）/);
  assert.deepEqual(JSON.parse(await readFile(runtimePath(ctx.root),'utf8')).cards,[]);
  await ctx.approve(a,{reviewVersion:'v2'});
  assert.equal(list().pending.length,0);
  assert.equal(list().approved.length,0);
  assert.match(list().blocked[0].issues.join(' '),/回执异常/);
  await ctx.approve(a,{decision:'withdraw'});
  assert.equal(list().pending.length,0);
  assert.match(list().blocked[0].issues.join(' '),/已撤回/);
});
