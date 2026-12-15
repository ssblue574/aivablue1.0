import test from 'node:test';
import assert from 'node:assert/strict';
import { discoveryOf, discover, productMix, originOf, balance } from '../product-discovery.mjs';
import {readFile} from 'node:fs/promises';

const cfg={maxChinaShare:0.2};
const lead=(n,brand='SparkFun',more={})=>({id:'p'+n,brand,name:'Device '+n,category:'专用工具',...more});

test('当前配置国货四成、海外六成，海量海外高分选题也留出国货位，超产同步扩展', async ()=>{
  const {productDiscovery:policy,lines}=JSON.parse(await readFile(new URL('../../data/config/capacity.json',import.meta.url)));
  assert.equal(policy.maxChinaShare,0.4);
  for(const k of ['科技','海外品牌','国货自有','精选','资讯'])assert.ok(lines[k]>0);
  const pool=[...Array.from({length:55},(_,i)=>lead(i,'Adafruit',{score:100,category:'工具'+i})),
    ...Array.from({length:24},(_,i)=>lead(i+100,'DFRobot',{score:1,line:'科技'}))];
  const sorted=discover(pool,policy);
  for(const n of [5,10,20,30]){
    const mix=productMix(sorted.slice(0,n));
    assert.equal(mix.china,2*n/5);assert.equal(mix.overseas,3*n/5);
    assert.equal(balance(mix,n,policy).met,true);
  }
  assert.deepEqual(balance(productMix(pool.slice(0,10)),10,policy).gap,{china:7,overseas:0});
  assert.deepEqual(balance(productMix(sorted.slice(0,15)),10,policy).target,{china:6,overseas:9});
  for(const s of ['台式电脑','轻薄本','家用电脑','电脑','ThinkPad X1','Mac mini','游戏本','迷你主机','Desktop PC','笔记本电脑','智能手机'])
    assert.equal(discoveryOf(lead(1,'DJI',{name:s})).regular,true,s);
  assert.equal(discoveryOf(lead(1,'DJI',{name:'电脑双屏切换器'})).regular,false);
});

test('水深记录仪按功能识别，电脑、普通穿戴或只在名称上冒用不能放行',()=>{
  const device={name:'品牌 X10 智能潜水电脑',category:'智能潜水电脑',smartFeature:'深度传感器自动跟踪水深并保存潜水记录'};
  assert.equal(discoveryOf(device).regular,false);
  for(const change of [{smartFeature:''},{category:'电脑'},{name:'家用电脑'},{name:'手机专用潜水电脑'},
    {sourceUrl:'https://shop.example.org/laptops/computer/'},{name:'智能手表 潜水电脑'},{category:'智能手表'}]){
    assert.equal(discoveryOf({...device,...change}).regular,true);
  }
});

test('top up the missing origin only and never deduct or oscillate after rounding',()=>{
  const plan=(china,overseas,unknown=0)=>balance({china,overseas,unknown},10,{maxChinaShare:0.4});
  assert.deepEqual(plan(0,0).target,{china:4,overseas:6});
  assert.deepEqual(plan(4,10).gap,{china:3,overseas:0});
  assert.deepEqual(plan(7,10).gap,{china:0,overseas:0});
  assert.deepEqual(plan(0,12).gap,{china:8,overseas:0});
  assert.deepEqual(plan(10,0).gap,{china:0,overseas:15});
  assert.equal(plan(7,10,2).met,false);
  for(let i=0;i<=60;i++)for(let j=0;j<=60;j++){
    const b=plan(i,j),{china,overseas}=b.target;
    assert.ok(china>=i&&overseas>=j&&china+overseas>=10);
    assert.equal(plan(china,overseas).met,true);
    assert.ok(Math.abs(china-2*overseas/3)<=0.5);
  }
});
test('country belongs to the brand, not the language or sales market',()=>{
  assert.equal(originOf(lead(1,'Seeed Studio',{market:'美国',line:'科技'})).code,'CN');
  assert.equal(originOf(lead(2,'Adafruit',{market:'中国大陆',line:'科技'})).code,'US');
  assert.equal(originOf(lead(3,'未知公司',{market:'美国',line:'海外品牌',brandCountry:'US'})).code,null);
  assert.equal(originOf(lead(4,'未知公司',{brandCountry:'JP',brandOriginUrl:'https://maker.example/company'})).code,'JP');
  assert.equal(originOf(lead(4,'未知公司',{brandCountry:'AA',brandOriginUrl:'https://maker.example/company'})).code,null);
  assert.equal(originOf(lead(5,'DJI',{brandCountry:'US',brandOriginUrl:'https://maker.example/company'})).code,'CN');
  assert.equal(originOf(lead(6,'Independent',{source:'Adafruit',sourceUrl:'https://www.adafruit.com/product/1'})).code,null);
});

test('ordinary phones and familiar products yield to specialist tools, not accessories',()=>{
  for(const [name,category] of [['荣耀 90','手机'],['iPhone 20 Pro','电子设备'],['Android Smartphone',''],['AirPods Pro','音频'],['普通换代','平板电脑'],['Apple Watch','智能手表']])
    assert.ok(discoveryOf(lead(1,'Apple',{name,category})).regular,name);
  for(const name of ['手机热像仪','Osmo Mobile 手持云台','Braille screen reader for iPhone','智能手机显微镜','Smartphone gimbal','水下测距传感器','专用读屏控制器'])
    assert.ok(!discoveryOf(lead(1,'Adafruit',{name})).regular,name);
  assert.ok(discoveryOf(lead(2,'荣耀',{sourceUrl:'https://www.honor.com/cn/phones/70/'})).regular);
});

test('unknown origin never creates room, CN limited for each batch and split between brands',()=>{
  const sample=[...Array.from({length:20},(_,i)=>lead(i,'DFRobot',{score:90})),
    ...Array.from({length:50},(_,i)=>lead(80+i,'unknown')),
    ...Array.from({length:8},(_,i)=>lead(40+i,i%2?'SparkFun':'Adafruit'))];
  const filtered=discover(sample,cfg);
  assert.deepEqual(productMix(filtered),{china:2,overseas:8,unknown:0,common:0,shareKnown:0.2});
  for(let i=1;i<=filtered.length;i++) assert.ok(productMix(filtered.slice(0,i)).shareKnown<=.2);
  assert.notEqual(filtered[0].brand,filtered[1].brand);
  assert.equal(discover(sample.slice(0,73),cfg).length,3);
  assert.throws(()=>discover([], {maxChinaShare:2}));
  assert.deepEqual(productMix([sample[0],sample[0],sample[55]]),{china:1,overseas:0,unknown:1,common:0,shareKnown:1});
});

test('one representative per family, prefer a documented working product to an unavailable variant',()=>{
  const a=discover([lead(1,'SparkFun',{name:'CO Gas Sensor - GM-123B (Qwiic)'}),
    lead(2,'SparkFun',{name:'Air Gas Sensor - GM-922B (Qwiic)',score:9}),
    lead(3,'Adafruit',{evidence:{sellerStatus:'http://schema.org/OutOfStock'}}),
    lead(4,'Adafruit',{name:'X-4 microscope 32GB'}),lead(5,'Adafruit',{name:'X-4 microscope 64GB'})],cfg);
  assert.deepEqual(a.map(x=>x.id),['p2','p4']);
});
