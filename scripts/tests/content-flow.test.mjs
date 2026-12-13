import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { flashIntakeIssues, validateInbox } from '../inbox-validation.mjs';
import { runnerProductCoverIssue } from '../runner-product-cover.mjs';

const app='copy-of-hardwaremind-ai---global-decision-platform (3)';
const day='2026-12-13';
function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'aiva-flow-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  for(const dir of ['scripts','data/queue/candidates','data/inbox','data/config',app+'/public'])
    mkdirSync(join(root,dir),{recursive:true});
  for(const script of ['plan-queue','line-quota'])
    cpSync(new URL('../'+script+'.mjs',import.meta.url),join(root,'scripts',script+'.mjs'));
  const put=(p,d)=>writeFileSync(join(root,p),JSON.stringify(d));
  const run=(s,...args)=>execFileSync(process.execPath,['scripts/'+s+'.mjs',...args],{cwd:root,encoding:'utf8'});
  put('data/config/capacity.json',{lines:{'科技':2,'海外品牌':2,'国货自有':2,'精选':1,'资讯':1},
    daily:{product:6,startup:0.4},weekly:{startup:3},limits:{minSources:{product:2,startup:2},maxAgeDays:{product:30,startup:45}}});
  return {root,put,run};
}

test('distribute products by line and brand, skip duplicate article URLs, recover weekly startup capacity',t=>{
  const {root,put,run}=fixture(t);
  const row=(id,line,source,channel='product')=>({id,channel,line,source,occurredAt:day,
    sources:['https://brand.example/'+id],official:true});
  const rows=['科技','海外品牌','国货自有'].flatMap((line,i)=>
    ['a','a','a','b'].map((s,j)=>row('item-'+i+'-'+j,line,s)));
  for(let k=0;k<4;k++) rows.push(row('yc-'+k,'资讯','yc','startup'));
  put('data/queue/candidates/day.json',rows);
  put('data/inbox/other.json',{id:'other',sourceUrl:'https://brand.example/item-0-0?utm_source=test'});
  put(app+'/public/editorial-runtime.json',{cards:[],articles:[{channel:'startup',admittedOn:day}]});
  run('plan-queue','--date',day);
  const {selected}=JSON.parse(readFileSync(join(root,'data/queue/plan/'+day+'-plan.json')));
  const products=selected.filter(x=>x.channel==='product');
  assert.equal(products.length,6);
  assert.equal(selected.length,8);
  assert.equal(products.filter(x=>x.id.endsWith('-3')).length,3);
  assert.ok(!products.find(x=>x.id==='item-0-0'));
  assert.ok(products.every(x=>x.sourceCount===1&&x.requiredSources===2));
});

test('use date of admission, not archival date, and keep extra channels separate',t=>{
  const {put,run}=fixture(t);
  const c={id:'classic-old',kind:'classic',occurredAt:'1972-12-13',admittedOn:day};
  put(app+'/public/editorial-runtime.json',{cards:[c,{id:'p',kind:'product',line:'科技',admittedOn:day}],
    classics:[c],articles:[{id:'f',kind:'flash',admittedOn:day},{id:'s',channel:'startup',admittedOn:day},
    {id:'n',kind:'headline',admittedOn:day},{id:'old',occurredAt:day}]});
  const data=JSON.parse(run('line-quota',day,'--json'));
  assert.equal(data.lines.精选.in,1);
  assert.equal(data.lines.资讯.in,1);
  assert.equal(data.lines.科技.gap,1);
  assert.deepEqual(data.supplementary,{flash:1,startup:1});
});

test('remote covers require explicit mode, matching vendor, attribution and use evidence',()=>{
  const doc={id:'a-us',channel:'product',coverMode:'runner',imageStatus:'official-render',
    sourceUrl:'https://www.apple.com/newsroom/2026/11/apple-launch/',imageSourceUrl:'https://www.apple.com/img/product.jpg',
    imageCredit:'Apple Newsroom',imageLicenseUrl:'https://www.apple.com/newsroom/'};
  assert.equal(runnerProductCoverIssue(doc),null);
  assert.ok(runnerProductCoverIssue({...doc,coverMode:null}));
  assert.ok(runnerProductCoverIssue({...doc,imageSourceUrl:'https://other.example/img/product.jpg'}));
  const flash={...doc,channel:'flash',kind:'flash',imageStatus:'real',title:'a',source:'Apple',lead:'a',insight:'x',
    content:'a'.repeat(100),occurredAt:'2026-01-03',verifiedSources:[doc.sourceUrl]};
  assert.deepEqual(flashIntakeIssues(flash),[]);
  assert.ok(flashIntakeIssues({...flash,imageLicenseUrl:null}).length);
  assert.ok(flashIntakeIssues({...flash,coverMode:null}).length);
});

test('market date must reference evidence and cannot be a discovery date',async()=>{
  const url='https://publisher.example/item';
  const row={id:'demo-us',channel:'product',sourceUrl:url,verifiedSources:[url],imageCredit:'Manufacturer',
    name:'Item',gist:'Gist',category:'Board',risk:'n/a',gap:'n/a',source:'Publisher',imageStatus:'real',
    imageSourceUrl:url+'.jpg',imageLicenseUrl:url,market:'美国',state:'在售',price:null};
  for(const date of [{field:'discoveredAt',value:'2025-02-03',sourceUrl:url},
    {field:'firstSaleDate',value:'2025-02-30',sourceUrl:url},
    {field:'announcedDate',value:'2025-02-03',sourceUrl:url+'/other'}]){
    await assert.rejects(validateInbox({...row,marketDate:date},{seenIds:new Set(),seenUrls:new Set()}),/marketDate/);
  }
});
