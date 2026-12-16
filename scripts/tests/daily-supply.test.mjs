import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {globalOrder} from '../../copy-of-hardwaremind-ai---global-decision-platform (3)/data/editorialMix.mjs';
import { reconcile,dashboard,flashVideos,regionCounts,regionReport,releaseSupply } from '../supply-report.mjs';

test('全库发布缺口按真实部署差异计算，已检查的空窗顺延，不能把昨日积压和内部时间戳算进今天产量',async()=>{
  const day='2026-12-16',at=hh=>Date.parse(day+'T'+hh+':15:00+08:00');
  const live={cards:[{id:'p',admittedOn:'2026-12-14'}],articles:[],classics:[]};
  const rt={cards:[{id:'a',kind:'classic'},{id:'p',admittedOn:day}],articles:[{id:'carry',admittedOn:'2026-12-15'}],classics:[{id:'a',kind:'classic'}]};
  const plan=(hr,over={})=>releaseSupply({day,rt,live,receipt:null,now:at(hr),...over});
  const seven=await plan('07');
  assert.equal(seven.pending,2);
  assert.equal(seven.needed,8);
  assert.equal(seven.nextCheck,day+'T09:00:00+08:00');
  assert.equal((await plan('12')).nextCheck,day+'T21:00:00+08:00');
  const receipt={date:day,runs:[{stage:'plan',slot:'BJ-09',at:day+'T09:14:00+08:00',action:'trigger',runId:'1'},
    {stage:'plan',slot:'BJ-21',at:day+'T21:10:00+08:00',action:'hold-thin'}]};
  const late=await plan('21',{receipt});
  assert.equal(late.targetDay,'2026-12-17');
  assert.equal(late.budget.used,1);
  assert.equal(late.nextCheck,'2026-12-17T09:00:00+08:00');
  assert.equal((await plan('09',{receipt:{...receipt,runs:receipt.runs.slice(0,1)}})).nextCheck,day+'T21:00:00+08:00');
  assert.equal((await plan('07',{live:null})).needed,null);
  assert.equal((await plan('07',{live:{}})).pending,null);
  assert.equal((await plan('07',{rt:live})).pending,0);
  const full=await plan('12',{rt:{...rt,articles:Array.from({length:12},(_,i)=>({id:'n'+i}))}});
  assert.equal(full.pending,13);
  assert.equal(full.needed,0);
  assert.equal((await plan('23')).nextCheck,'2026-12-17T09:00:00+08:00');
});

test('品牌国、销售市场、信息发布地区和公司所在地分开统计，一稿多种信号只记一次',()=>{
  const p={id:'cn',kind:'product',channel:'intel',market:'日本',sourceUrl:'https://prtimes.jp/a',
    brandCountry:'CN',brandOriginUrl:'https://maker.cn/',admittedOn:'2026-12-13'};
  const q={...p,id:'jp',brandCountry:'JP',market:'美国',brandOriginUrl:'https://company.co.jp/home',sourceUrl:'https://news.com/x'};
  const startup={id:'startup',channel:'startup',location:'韩国首尔，在日本落地',sourceUrl:'https://prtimes.jp/a'};
  const intel={id:'intel',channel:'intel',kind:'headline',sourceUrl:'https://example.jp/one'};
  const flash={...intel,id:'flash',kind:'flash'};
  const r=regionReport({cards:[p,p,q,{...p,kind:'catalog',id:'catalog'}],articles:[startup,intel,flash]},
    ['cn','startup','intel','flash','catalog'],'2026-12-10','2026-12-16',[{...p,id:'next',channel:'product'}]);
  assert.deepEqual(r.product.today.subjects,{CN:1});
  assert.equal(r.product.today.exposed.JP,1);
  assert.deepEqual(r.product.today.markets,{JP:1});
  assert.equal(r.product.lastSevenDays.total,2);
  assert.equal(r.product.lastSevenDays.subjects.JP,1);
  assert.equal(r.product.next.total,1);
  assert.deepEqual(r.startup.today.subjects,{KR:1});
  assert.deepEqual(r.startup.today.sources,{JP:1});
  assert.equal(r.intel.today.total,1);assert.deepEqual(r.intel.today.subjects,{});
  assert.equal(r.intel.today.subjectUnknown,null);
  assert.equal(regionCounts([{...p,brandOriginUrl:''}],'product').subjectUnknown,1);
  assert.equal(regionCounts([{...startup,location:'待核，投资方在日本'}],'startup').subjectUnknown,1);
});

test('连续来自同一市场时优先补其他来源，保留全部候选及原始优先顺序供回查',()=>{
  const day='2026-12-16';
  const candidates=Array.from({length:16},(_,i)=>({id:String(i),url:'https://p'+i+'.org/a',published:day,
    region:['JP','JP','JP','JP','JP','JP','JP','JP','CN','US','KR','SG','CA','DE','AU','IL'][i]}));
  const count=regionCounts(candidates.map(x=>({...x,channel:'intel',kind:'headline'})),'intel');
  assert.deepEqual(count.concentrated,['JP']);
  const sorted=globalOrder(candidates,'intel',true,count.concentrated);
  assert.ok(sorted.slice(0,10).filter(x=>x.region==='JP').length<=2);
  assert.equal(candidates[0].region,'JP');
  assert.equal(sorted.length,candidates.length);
  assert.deepEqual(new Set(sorted),new Set(candidates));
  assert.deepEqual(globalOrder(candidates,'flash',true,count.concentrated),candidates);
  assert.deepEqual(globalOrder(candidates,'classic',true,count.concentrated),candidates);
});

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
