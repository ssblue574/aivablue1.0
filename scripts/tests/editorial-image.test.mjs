import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {commonsPreview,imageDelivery,retryTime,sourceForArticle} from '../editorial-image.mjs';
const image=n=>{
  const prefix=createHash('md5').update(n).digest('hex');
  return ['https://upload.wikimedia.org/wikipedia/commons/'+prefix[0]+'/'+prefix.slice(0,2)+'/'+encodeURIComponent(n),
    'https://commons.wikimedia.org/wiki/File%3A'+encodeURIComponent(n)];
};
const [src,license]=image('车站_大楼.jpg');
test('图片地址尾随的查看器标记仅可从授权页和散列均匹配的原件剥离',()=>{
  const suffix=')\n【turn1234view0】<<ImageDisplayed>>';
  assert.equal(sourceForArticle(src,license),src);
  assert.equal(sourceForArticle(src+suffix,license),src);
  assert.throws(()=>sourceForArticle(src+suffix,license+'2'));
  assert.throws(()=>sourceForArticle(src+suffix+'more',license));
  assert.throws(()=>sourceForArticle('https://example.org/cover.jpg'+suffix,license));
  assert.throws(()=>sourceForArticle(src.replace('.jpg','s.jpg')+suffix,license));
});
const mock=url=>({url,status:200,headers:{'content-type':'image/jpeg'},bytes:Buffer.from('test')});

test('只取同名同路径的标准图，原图权和文件名都要正确',()=>{
  const text=commonsPreview(src,license);
  assert.equal(text,src.replace('/commons/','/commons/thumb/')+'/1280px-'+src.split('/').at(-1));
  assert.throws(()=>commonsPreview(src,license+'copy'),/授权页/);
  assert.throws(()=>commonsPreview(src.replace('.jpg','2.jpg'),license),/路径/);
  assert.equal(commonsPreview(src,'https://example.org/license'),undefined);
  assert.equal(commonsPreview('https://x.org/a.jpg',license),undefined);
  assert.equal(commonsPreview(...image('drawing.svg')),undefined);
});
test('降速串行读取。只有缺失的派生图可以读取原件，不得重试访问拒绝或限流',async()=>{
  let clock=1000,calls=[];
  const delivery=imageDelivery({now:()=>clock,wait:async ms=>{clock+=ms},read:async url=>{
    calls.push([url,clock]);return url===src?mock(url):{status:404};
  }});
  assert.deepEqual(await delivery.load(src,license),Buffer.from('test'));
  assert.equal(calls.length,2);
  assert.deepEqual(calls[1],[src,6000]);
  for(const status of [403,429]){
    let n=0;
    const task=imageDelivery({now:()=>1234,read:async()=>{n++;return {status,headers:{'retry-after':'60'}}}});
    await assert.rejects(task.load(src,license),new RegExp('HTTP '+status));
    if(status===429){
      await assert.rejects(task.load(...image('new.jpg')),e=>e.temporary&&e.blockedUntil===61234);
      assert.equal(task.until(),61234);
    }
    assert.equal(n,1);
  }
});
test('图库限流跨轮尊重 Retry-After，不影响无关图源，拒绝非图片和跳转伪装',async()=>{
  const read=async url=>{if(url.includes('wikimedia'))throw Error('不得请求');return mock(url)};
  const task=imageDelivery({now:()=>1000,blockedUntil:20000,read});
  await assert.rejects(task.load(src,license),/429/);
  assert.deepEqual(await task.load('https://other.org/brand.jpg',license),Buffer.from('test'));
  assert.equal(retryTime('invalid',0),900000);
  assert.equal(retryTime(new Date(52000).toUTCString(),500),52000);
  for(const change of [{url:'https://other.org/brand.jpg'},{headers:{'content-type':'text/html'}}]){
    await assert.rejects(imageDelivery({read:async url=>({...mock(url),...change})}).load(src,license),/响应/);
  }
});
test('原图超时独立退避，续跑不重抓，不误伤同域其他稿，恢复后重新验证并清空',async()=>{
  let clock=Date.parse('2026-12-17T01:00:00+08:00'),calls=0;
  const now=()=>clock,url='https://media.example.org/shot.jpg?signature=private';
  const fail=async()=>{calls++;throw Object.assign(Error('The operation was aborted '+url),{name:'AbortError',code:'ABORT_ERR'})};
  const first=imageDelivery({now,read:fail});
  await assert.rejects(first.load(url,license),e=>e.temporary&&!e.message.includes('private')&&e.blockedUntil===now()+1200000);
  assert.equal(first.until(),0);
  assert.equal(first.timeouts().length,1);
  assert.equal(JSON.stringify(first.timeouts()).includes('private'),false);
  const second=imageDelivery({now,read:u=>u===url?fail():mock(u),timeouts:JSON.parse(JSON.stringify(first.timeouts()))});
  await assert.rejects(second.load(url,license),/原图读取超时/);
  assert.equal(calls,1);
  assert.deepEqual(await second.load('https://media.example.org/other.jpg',license),Buffer.from('test'));
  clock+=1200000;
  for(const minutes of [60,120,240,240]){
    await assert.rejects(second.load(url,license),e=>e.temporary&&e.blockedUntil===clock+minutes*60000);
    clock+=minutes*60000;
  }
  const third=imageDelivery({now,read:u=>{calls++;return mock(u)},timeouts:second.timeouts()});
  assert.deepEqual(await third.load(url,license),Buffer.from('test'));
  assert.equal(calls,6);assert.deepEqual(third.timeouts(),[]);
});
test('超时信息不接受伪造期限，禁止重试授权失败或把格式错误当网络超时',async()=>{
  const now=()=>10000;
  const key=createHash('sha256').update(src).digest('hex');
  const timeouts=[{key,until:now()+5*3600000,attempt:4},{key,until:now()+1000,attempt:999},null];
  const task=imageDelivery({now,timeouts,read:async()=>({status:403})});
  assert.deepEqual(task.timeouts(),[]);
  await assert.rejects(task.load(src,license),e=>!e.temporary&&e.message.includes('403'));
  const malformed=imageDelivery({read:async()=>{throw Error('not an image')}});
  await assert.rejects(malformed.load(src,license),e=>!e.temporary);
  assert.deepEqual(malformed.timeouts(),[]);
  const invalid=imageDelivery({now,timeouts:[{key,until:now()+1000,attempt:1}]});
  await assert.rejects(invalid.load(src,license+'copy'),/授权页/);
});
