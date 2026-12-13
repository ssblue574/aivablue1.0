import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { stageReserve } from '../stage-reserve.mjs';
import { supply } from '../supply-report.mjs';
import { preview } from '../rehearse-reserve.mjs';

const day = '2025-01-08';
function draft(id, channel='intel') {
  const url = 'https://news.example.org/'+id;
  const x = {id,channel,kind:channel==='intel'?'headline':channel,line:'资讯',occurredAt:day,
    title:'测试',lead:'导语',content:'文'.repeat(500),insight:'解读',source:'研究所',
    sourceUrl:url,verifiedSources:[url,'https://press.example.org/'+id],
    imageStatus:'real',imageCredit:'研究所',imageLicenseUrl:'https://news.example.org/license',imageSourceUrl:url+'.jpg'};
  if (channel==='flash') x.coverMode='runner';
  if (channel==='classic' || channel==='product') {
    Object.assign(x,{line:'精选',name:'设备',gist:'说明',occurredAt:'1976-03-08',story:{
      brandLine:'设备',opening:'简介',chapters:Array.from({length:4},()=>({
        kicker:'章节',title:'内容',body:'字'.repeat(155),facts:[{label:'甲',value:'A'},{label:'乙',value:'B'}]
      }))}});
    if (channel==='product') {
      x.verifiedSources.push('https://shop.example.org/'+id);
      Object.assign(x,{line:'科技',market:'美国',state:'在售',occurredAt:day,category:'设备',risk:'注意',gap:'未测',
        price:{currency:'USD',value:30,type:'零售价'},priceSourceUrl:x.verifiedSources[2],features:['甲','乙','丙'],
        specs:Array.from({length:4},()=>({label:'参数',value:'A'}))});
    }
  }
  return x;
}
async function fixture(t,{quota=10,flash=1,cards=[],articles=[]}={}) {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'aiva-reserve-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const write=async (file,value)=>{
    const name=path.join(root,file);
    await fs.mkdir(path.dirname(name),{recursive:true});
    const raw=JSON.stringify(value,null,2)+'\r\n';
    await fs.writeFile(name,raw);
    return raw;
  };
  await write('data/config/capacity.json',{lines:{'资讯':quota,'精选':1,'科技':1},daily:{flash,startup:10,intel:10,product:10,classic:10}});
  await write('copy-of-hardwaremind-ai---global-decision-platform (3)/public/editorial-runtime.json',{cards,articles,classics:[]});
  const put=(x,d=day)=>write('data/queue/reserve/'+d+'/'+x.id+'.json',x);
  const run=(dry=false)=>stageReserve({root,day,dry});
  return {root,write,put,run,inbox:path.join(root,'data/inbox')};
}
test('overproduction cannot fill another line and unreadable live data remains unknown',async t=>{
  const {root,write}=await fixture(t,{quota:2,cards:[1,2,3].map(i=>({id:'tech-'+i,kind:'product',line:'科技',admittedOn:day}))});
  await write('data/review/holds/batch.json',{items:[{id:'held'},{id:'tech-1'}]});
  await write('data/queue/plan/'+day+'-plan.json',{date:day,selected:[{id:'tech-2'}],alternates:[{id:'tech-3'},{id:'tech-1'}]});
  await write('data/queue/plan/history/'+day+'/earlier.json',{date:day,selected:[{id:'tech-1'},{id:'tech-2'}]});
  await write('data/library/tech-1.json',{id:'tech-1',grade:'A'});
  const r=await supply({day,root,getLive:async()=>{throw Error('offline')}});
  assert.equal(r.totalAdmitted,3);assert.equal(r.policy,'quality-first');assert.equal(r.liveIds,null);
  assert.deepEqual(r.alternates,{available:1,admitted:1});
  assert.equal(r.lines['科技'].admitted,3);assert.equal(r.lines['资讯'].admitted,0);
  assert.deepEqual(r.heldProducts,['held']);
  assert.deepEqual([r.selectedIds,r.assignedDistinct,r.plannedInLibrary,r.plannedExplicitA],[1,2,1,1]);
  assert.deepEqual(r.batches.map(b=>b.admitted),[2,1]);
  const ok=await supply({day,root,getLive:async()=>new Set(['tech-2'])});
  assert.deepEqual(ok.liveIds,['tech-2']);assert.equal(ok.awaitingReleaseIds.length,2);
});
test('only eligible, unique next-day stock counts even above five, stuck submissions do not hide gaps', async t=>{
  const {root,put,write}=await fixture(t);
  const next='2025-01-09';
  const inFlight=draft('needs-cover','flash');
  await write('data/inbox/'+day+'-needs-cover.json',inFlight);
  await write('data/inbox/last-run.json',{pendingCoverDetail:[{id:inFlight.id}]});
  await write('data/inbox/rejected/'+day+'-old.json',draft('old'));
  await write('data/review/holds/test.json',{items:[{id:'held'}]});
  for(let i=0;i<7;i++)await put(draft('draft-'+i),next);
  await put({...draft('late'),occurredAt:'2024-12-01'},next);
  await put({...draft('too-short'),content:'短文'},next);
  await put(draft('old'),next);await put(draft('held'),next);
  const report=await supply({root,day,getLive:async()=>new Set()});
  assert.equal(report.channels.intel.nextDayDrafts,7);
  assert.equal(report.channels.intel.reserveGap,3);
  assert.equal(report.inventory.skipped.length,4);
  assert.deepEqual(report.inventory.stalledIds,['needs-cover']);
  assert.equal(report.channels.flash.writeNow,1);
  assert.equal(report.channels.flash.waiting,1);
  assert.equal(report.uniqueAdmitted,0);
  assert.deepEqual((await fs.readdir(path.join(root,'data/inbox'))).filter(n=>n.startsWith(next)),[]);
  await assert.rejects(stageReserve({root,day:next,previewAll:true}),/只读/);
});
test('次日预演独立于真实收件箱，只统计已合并且有实图的稿，失败后也清理临时副本',async t=>{
  const {root,put,write,inbox}=await fixture(t);
  const pub='copy-of-hardwaremind-ai---global-decision-platform (3)/public';
  const file=pub+'/editorial-runtime.json';
  const before=await fs.readFile(path.join(root,file),'utf8');
  await write('scripts/placeholder.json',{});
  await write(pub+'/images/cards/placeholder.json',{});
  await write('data/inbox/still-pending.json',draft('still-pending'));
  await put(draft('one'));await put(draft('two'));await put({...draft('short'),content:'短'});
  const calls=[];
  let temp;
  const execute=async(dir,step)=>{
    temp=dir;
    assert.notEqual(dir,root);
    calls.push(step);
    const tempInbox=path.join(dir,'data/inbox');
    const report=path.join(tempInbox,'last-run.json');
    if(step==='gate-inbox'){
      assert.equal((await fs.readdir(tempInbox)).length,2);
      return fs.writeFile(report,JSON.stringify({passed:1,items:[
        {file:day+'-one.json',PASS:true},{file:day+'-two.json',PASS:false,reasons:['来源不可读']}]}));
    }
    await fs.writeFile(report,JSON.stringify({acceptedIds:['one']}));
    await fs.writeFile(path.join(dir,file),JSON.stringify({cards:[],articles:[{id:'one',image:'/images/cards/one.webp'}]}));
    await fs.writeFile(path.join(dir,pub,'images/cards/one.webp'),'fixture');
  };
  const result=await preview({day,root,execute});
  assert.deepEqual(calls,['gate-inbox','merge-inbox']);
  assert.deepEqual(result.counts.intel,{eligible:2,passed:1});
  assert.deepEqual(result.passed,['one']);assert.equal(result.skipped.length,1);
  assert.equal(result.failed[0].reason,'来源不可读');
  await assert.rejects(fs.stat(temp),{code:'ENOENT'});
  await assert.rejects(preview({day,root,execute:async d=>{temp=d;throw Error('模拟中断')}}),/模拟中断/);
  await assert.rejects(fs.stat(temp),{code:'ENOENT'});
  assert.deepEqual(await fs.readdir(inbox),['still-pending.json']);
  assert.equal(await fs.readFile(path.join(root,file),'utf8'),before);
});
test('today only, dry run and exact bytes, idempotent, all supported channels',async t=>{
  const {put,run,inbox}=await fixture(t);
  await put(draft('yesterday'),'2025-01-07');
  await put(draft('next'),'2025-01-09');
  const raw=await put(draft('a'));
  await put({...draft('b','classic'),occurredAt:'1976'}); await put(draft('c-us','product')); await put(draft('d','flash'));
  const expected=['a','b','c-us','d'];
  assert.deepEqual((await run(true)).staged,expected);
  await assert.rejects(fs.stat(inbox),{code:'ENOENT'});
  assert.deepEqual((await run()).staged,expected);
  assert.equal(await fs.readFile(path.join(inbox,day+'-a.json'),'utf8'),raw);
  assert.deepEqual((await run()).staged,[]);
});
test('admitted and in-flight records affect priority without a flash cap',async t=>{
  const {put,run,write}=await fixture(t,{quota:4,flash:2,articles:[
    {...draft('old'),admittedOn:day},{...draft('oldflash','flash'),admittedOn:day}]});
  await write('data/inbox/'+day+'-sent.json',draft('sent'));
  await write('data/inbox/pending-review/'+day+'-pending.json',draft('pending'));
  await write('data/inbox/'+day+'-sentflash.json',draft('sentflash','flash'));
  await put(draft('flash','flash'));await put(draft('one'));await put(draft('two'));
  assert.deepEqual((await run()).staged,['one','flash','two']);
  assert.deepEqual((await run()).staged,[]);
});
test('after ten admissions qualified drafts still enter and quality gates still apply',async t=>{
  const articles=Array.from({length:10},(_,i)=>({...draft('prior-'+i),admittedOn:day}));
  const {put,run}=await fixture(t,{articles});
  await put({...draft('bad'),content:'文'.repeat(499)});
  await put(draft('extra-1')); await put(draft('extra-2'));
  assert.deepEqual((await run()).staged,['extra-1','extra-2']);
  assert.deepEqual((await run()).staged,[]);
});
test('rotate through short lines before taking extras even when filenames sort first',async t=>{
  const {put,run,write}=await fixture(t);
  await write('data/inbox/pending-review/'+day+'-held.json',draft('held','classic'));
  await put(draft('a-extra','classic'));
  for(let i=0;i<6;i++) await put(draft('b-'+i));
  await put(draft('z-us','product'));
  assert.deepEqual((await run()).staged,['b-0','z-us','b-1','b-2','b-3']);
  assert.deepEqual((await run()).staged,['b-4','b-5','a-extra']);
});
test('higher priority gets a shared cover and a duplicate does not waste a slot',async t=>{
  const {put,run}=await fixture(t,{quota:0});
  const short=draft('z-us','product');
  await put({...draft('a'),imageSourceUrl:short.imageSourceUrl});
  await put(draft('b')); await put(short);
  assert.deepEqual((await run()).staged,['z-us','b']);
});
test('flash and startups can exceed ten while still batching in fives',async t=>{
  const {put,run}=await fixture(t,{flash:10});
  const company=id=>({...draft(id,'startup'),founded:'2024',location:'東京',customerType:'企业',stage:'首次产品发布'});
  for(let i=0;i<11;i++){await put(draft('flash-'+i,'flash'));await put(company('firm-'+i));}
  await put({...company('bad-1'),stage:''});
  await put({...company('bad-2'),content:'文'.repeat(398)});
  const weak=company('bad-3');weak.verifiedSources=[weak.sourceUrl,weak.sourceUrl];await put(weak);
  const all=[];
  for(let i=0;i<5;i++){const {staged}=await run();assert.ok(staged.length<=5);all.push(...staged);}
  assert.equal(all.length,22);
  assert.equal(all.filter(id=>id.startsWith('firm-')).length,11);
  assert.ok(!all.some(id=>id.startsWith('bad-')));
  assert.deepEqual((await run()).staged,[]);
});
test('runtime, rejected, library and within-batch duplicate evidence cannot re-enter',async t=>{
  const {put,run,write}=await fixture(t,{cards:[draft('old')]});
  await write('data/inbox/rejected/2025-01-04-back.json',draft('back'));
  await write('data/library/reserved.json',draft('reserved'));
  for(const id of ['back','reserved','old','safe']) await put(draft(id));
  await put({...draft('new'),imageSourceUrl:draft('old').imageSourceUrl+'?w=700'});
  await put({...draft('newer'),sourceUrl:draft('back').sourceUrl,verifiedSources:draft('back').verifiedSources});
  await put({...draft('twin'),imageSourceUrl:draft('safe').imageSourceUrl});
  assert.deepEqual((await run()).staged,['safe']);
});
test('invalid dates, short body, unsupported channels, approval flags and missing rights or price fail closed',async t=>{
  const {put,run,inbox}=await fixture(t);
  const bad=[{occurredAt:'2025-01-04'},{occurredAt:'2025-01-09'},{occurredAt:'2024-02-30'},
    {official:false},{singleSourceOk:true},{approvedBy:'test'},{content:'文'.repeat(499)},
    {imageCredit:''},{imageLicenseUrl:null},{verifiedSources:[]},{channel:'story'}];
  for(const [i,patch] of bad.entries())await put({...draft('bad-'+i),...patch});
  await put({...draft('bad-us','product'),price:null});
  assert.deepEqual((await run()).staged,[]);
  await assert.rejects(fs.stat(inbox),{code:'ENOENT'});
});
test('five files at most per invocation',async t=>{
  const {put,run}=await fixture(t);
  for(let i=0;i<8;i++)await put(draft('item-'+i));
  assert.equal((await run()).staged.length,5);
  assert.equal((await run()).staged.length,3);
});
