import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lanes,parseSource,classify,report} from '../global-scan.mjs';

test('平台 73 行及 S01 至 S25 均可追踪，额外媒体不冒领来源编号',()=>{
  const {sources}=JSON.parse(readFileSync(new URL('../../data/config/global-sources.json',import.meta.url),'utf8'));
  assert.deepEqual(new Set(sources.flatMap(x=>x.platformRows)),new Set(Array.from({length:73},(_,i)=>i+5)));
  assert.deepEqual(new Set(sources.flatMap(x=>x.tracking)),new Set(Array.from({length:25},(_,i)=>'S'+String(i+1).padStart(2,'0'))));
  for(const name of ['YourStory','TechAU','TechCabal']){
    const row=sources.find(x=>x.name===name);
    assert.deepEqual(row.tracking,[]);
    assert.deepEqual(row.platformRows,[]);
  }
});

test('中文日期从标题剥离，保留短标题并按北京时间解析时间标签',()=>{
  const page='<nav><a href="/links">导航智能新品</a></nav><a href="/story?id=2&amp;utm_source=foo">2026年10月21日 新闻 荣耀新品发布会 NEW</a><a href="/sensor"><time datetime="2026-12-12T17:00:00Z"></time><h3>首发智能传感器</h3></a><a href="/about">了解智能科技</a>';
  const a=parseSource(page,'https://news.example.org/','page');
  assert.deepEqual(a.map(x=>[x.title,x.published]),[['荣耀新品发布会','2026-10-21'],['首发智能传感器','2026-12-13']]);
  assert.equal(a[0].url,'https://news.example.org/story?id=2');
});

test('导航、促销、大类、相机及预告无法混作产品或已发生的快讯',()=>{
  for(const title of ['Robotics','Livestream','智能硬件','智能传感器限时优惠'])assert.deepEqual(lanes(title),[]);
  for(const t of ['智能相机新品发布会','扫地机器人新品发布会','AI 智能手表新品发布会','机器人新品发布会将于周五举行','Acme smart sensor launch event coming soon']){
    const v=lanes(t);
    assert.ok(!v.includes('product')&&!v.includes('flash'),t);
    assert.ok(v.includes('intel'),t);
  }
  assert.ok(lanes('厂商发布新型智能传感器').includes('product'));
});

test('历史线索重新分类，首次发现时间无法冒充快讯日期',()=>{
  const row={title:'Acme smart sensor launch event',lanes:['flash'],firstSeen:'2026-12-13'};
  assert.ok(!classify(row).lanes.includes('flash'));
  assert.ok(classify({...row,published:'2026-12-12'}).lanes.includes('flash'));
  assert.deepEqual(classify({...row,title:'智能相机新品发布会',published:'2026-12-12'}).lanes,['intel']);
});

test('日报逐项披露失败和按需核验入口并注明线索状态',()=>{
  const s=report({day:'2026-12-13',parsed:1,attempted:2,counts:{product:1}},[{name:'人工核实入口',mode:'check',url:null,status:'check'},{name:'RSS',mode:'feed',url:'https://example.org/rss',status:'http-503'}]);
  assert.match(s,/原始线索/);
  assert.match(s,/人工核实入口/);
  assert.match(s,/http-503/);
});
