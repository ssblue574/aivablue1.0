import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { reconcile,dashboard,flashVideos } from '../supply-report.mjs';

test('视频按同场同日的今日快讯 ID 计数，原稿与补证只算一次，其他栏和旧文不凑数',()=>{
  const day='2026-12-15',video={url:'https://event.org/demo',title:'软件发布',source:'主办方',occurredAt:day};
  const x={kind:'flash',id:'a',launch:true,occurredAt:day,video};
  const rt={articles:[x,{...x,id:'b',video:null},{...x,id:'c',kind:'headline'},{...x,id:'d'},
    {...x,id:'e',launch:false},{...x,id:'f',occurredAt:'2026-12-14'}]};
  const extra={items:{a:{video},b:{video},c:{video},g:{video}}};
  const ids=['a','b','c','e','f','g'];
  assert.deepEqual(flashVideos(rt,extra,ids),['a','b']);
  assert.deepEqual(flashVideos(rt,null,ids),['a']);
});
import {rehearsalStatus} from '../supply-report.mjs';
import {createHash} from 'node:crypto';
test('预演结论只用于同日、同一ID、相同字节的备稿，缺记录不算通过',()=>{
 const day='2026-12-14',x=Buffer.from('test'),hash=createHash('sha256').update(x).digest('hex');
 const r={day,hashes:{a:hash,b:hash},passed:['a'],failed:[{id:'b'}]};
 assert.equal(rehearsalStatus(r,day,'a',x),'passed');
 assert.equal(rehearsalStatus(r,day,'b',x),'failed');
 assert.equal(rehearsalStatus(r,day,'b',Buffer.from('changed')),'untested');
 assert.equal(rehearsalStatus(r,'2026-12-15','a',x),'untested');
 assert.equal(rehearsalStatus(null,day,'a',x),'untested');
});
import { probeWithRetry } from '../verify-content.mjs';
import { runnerProductCoverIssue } from '../runner-product-cover.mjs';
const cfg=JSON.parse(await readFile(new URL('../../data/config/capacity.json',import.meta.url),'utf8'));
const items=(channel,n,fields={})=>Array.from({length:n},(_,i)=>({id:channel+'-'+i,channel,...fields}));

test('daily board shows every channel, unknown live data and a single shortage',()=>{
  const today=Object.keys(cfg.daily).flatMap(k=>items(k,k==='startup'?7:10));
  const d=reconcile({cfg,today,pending:[],topics:[],next:[],live:null});
  const board=dashboard({...d,day:'2026-12-13',uniqueAdmitted:47,liveIds:null,awaitingReleaseIds:null,
    productDiscovery:{},inventory:{day:'2026-12-14',eligibleIds:[],skipped:[]}});
  for(const c of Object.values(d.channels))assert.ok(board.includes('| '+c.label+' |'));
  assert.ok(board.includes('| 初创雷达 | 10 | 7 | 未核实 | 未核实 | 3 |'));
  assert.ok(board.includes('优先补稿顺序为 初创雷达'));
});
test('only a slow source gets a longer second deadline, using the original URL',async()=>{
  const limits=[];
  const request=async (url,ms)=>{
    assert.equal(url,'original');limits.push(ms);
    return {result:ms>8000?'pass':'timeout'};
  };
  assert.equal((await probeWithRetry('original',request,async()=>{})).result,'pass');
  assert.deepEqual(limits,[8000,16000]);
});
test('only transient network failures retry once, explicit denials are never retried',async()=>{
  for (const [result,status,reason,expected] of [['timeout',null,'',2],['http-error',503,'',2],
    ['network-error',null,'ECONNRESET',2],['network-error',null,'invalid destination',1],
    ['http-error',404,'',1],['blocked',403,'',1],['blocked',429,'',1],['unreadable',200,'',1]]){
    let n=0;
    const r=await probeWithRetry('fixed',async url=>{n++;assert.equal(url,'fixed');return {result,status,reason}},async()=>{});
    assert.equal(n,expected);assert.equal(r.result,result);
  }
});

test('all four daily goals are ten or more, each keeps its own shortfall',()=>{
  for(const k of ['product','intel','startup','flash']) assert.equal(cfg.daily[k],10);
  const cards=items('p',11,{kind:'product',channel:'intel',line:'科技'});
  const classic=items('c',11,{kind:'classic'});
  const today=[...cards,...items('intel',8),...items('s',4,{channel:'startup'}),
    ...items('f',10,{channel:'intel',kind:'flash'}),...classic,...classic];
  const pending=[{id:'due',channel:'startup'},{id:'due',channel:'startup'}];
  const {channels:c,priority,coreMet}=reconcile({cfg,today,pending,
    live:new Set(['p-0','f-0']),topics:items('startup',24),next:items('flash',3)});
  assert.equal(coreMet,false);assert.deepEqual(priority,['startup','intel']);
  assert.equal(c.product.admitted,11);assert.equal(c.product.visible,1);
  assert.equal(c.intel.admitted,8);assert.equal(c.intel.gap,2);
  assert.equal(c.startup.gap,6);assert.equal(c.startup.writeNow,5);assert.equal(c.startup.openTopics,24);
  assert.equal(c.flash.admitted,10);assert.equal(c.flash.pendingRelease,9);assert.equal(c.flash.nextDayDrafts,3);
  assert.equal(c.classic.admitted,11);
});
test('above-goal items stay visible and an unreachable site is not zero',()=>{
  const input={cfg,today:Object.keys(cfg.daily).flatMap(k=>items(k,12)),pending:[],topics:[],next:[],live:null};
  const r=reconcile(input);
  assert.ok(r.allMet && r.coreMet);
  for(const c of Object.values(r.channels)){
    assert.equal(c.admitted,12);assert.equal(c.gap,0);assert.equal(c.visible,null);assert.equal(c.pendingRelease,null);
  }
});
test('Drupal site folders do not mask placeholder or logo filenames',()=>{
  const valid=path=>runnerProductCoverIssue({channel:'product',imageStatus:'real',imageCredit:'Photographer',
    imageSourceUrl:'https://example.org/'+path,imageLicenseUrl:'https://example.org/media'});
  assert.equal(valid('sites/default/files/styles/large/public/assets/kit-35.jpg.webp'),null);
  for(const p of ['default/photo.jpg','sites/default/files/placeholder.png','sites/default/files/default/image.png',
    'sites/default/files/logo.jpg','sites/default/files/%6cogo.jpg','sites/default/files/'])assert.ok(valid(p));
});
