import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync, gzipSync } from 'node:zlib';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { feedBytes, dimensions, metadata, probeCover, requestPublic, main } from '../fetch-cover.mjs';

const one='https://news.acme.com/story', two='https://press.acme.net/release';
const home1='https://news.acme.com/', home2='https://press.acme.net/';
const j='https://cdn.acme.com/product-42.png', k='https://cdn.acme.com/product-43.png';
const hp='https://cdn.acme.com/front.png', foreign='https://cdn.acme.com/front-alias.png';
const og=u=>'<meta content="'+u+'" property="og:image">';
const tw=u=>"<meta name='twitter:image' content='"+u+"'>";
const html=(url,s='',status=200)=>({url,status,headers:{'content-type':'text/html; charset=utf-8'},bytes:Buffer.from('<head>'+s+'</head>')});
const image=(url,bytes,status=200,type='image/png')=>({url,status,headers:{'content-type':type},bytes});
function crc32(bytes) {
  let crc=0xffffffff;
  for (const octet of bytes) {
    crc^=octet;
    for(let i=0;i<8;i++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  return (crc^0xffffffff)>>>0;
}
function png(width=640,height=360,color=0x26) {
  const chunk=(label,b)=>{
    const n=Buffer.alloc(4), check=Buffer.alloc(4), id=Buffer.from(label);
    n.writeUInt32BE(b.length);
    check.writeUInt32BE(crc32(Buffer.concat([id,b])));
    return Buffer.concat([n,id,b,check]);
  };
  const hdr=Buffer.alloc(13);
  hdr.writeUInt32BE(width,0); hdr.writeUInt32BE(height,4); hdr[8]=8; hdr[9]=2;
  const stride=width*3+1, pixels=Buffer.alloc(stride*height,color);
  for(let row=0;row<height;row++) pixels[row*stride]=0;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',hdr),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}
function replay(map,trace=[]) {
  return async (url,kind)=>{
    trace.push([url,kind]);
    if (!map.has(url)) throw new Error('network unavailable');
    return map.get(url);
  };
}

test('feed decompression only accepts complete public HTML/XML within the same byte limit',()=>{
  const headers={'content-encoding':'gzip','content-type':'text/html; charset=UTF-8'};
  const text=Buffer.from('<html>同款含税标价 3999 元</html>');
  const wire=gzipSync(text);
  assert.deepEqual(feedBytes(wire,headers),text);
  assert.deepEqual(feedBytes(text,{}),text);
  assert.throws(()=>feedBytes(wire.subarray(0,-2),headers));
  assert.throws(()=>feedBytes(wire,{...headers,'content-type':'image/png'}));
  assert.throws(()=>feedBytes(wire,{...headers,'content-encoding':'gzip, gzip'}));
  const large=Buffer.alloc(2097153);
  assert.throws(()=>feedBytes(gzipSync(large),headers));
  assert.throws(()=>feedBytes(large,{}));
});

test('head metadata: relative, escaped, duplicate, comments, scripts, OG priority',()=>{
  assert.deepEqual(metadata('<head>'+tw(k)+'<!--'+og(hp)+'--><script>'+og(hp)+'</script>'+
    og('/photos/a.png?one=1&amp;two=2')+og('/photos/a.png?one=1&amp;two=2')+'</head>'+og(hp),one),[
    'https://news.acme.com/photos/a.png?one=1&two=2',k,
  ]);
});
test('raster magic and real dimensions, not HTML, truncated or SVG',()=>{
  const good=png(); assert.deepEqual(dimensions(good),{format:'png',width:640,height:360});
  assert.equal(dimensions(good.subarray(0,45)),null);
  assert.equal(dimensions(Buffer.from('<svg width="600" height="400"></svg>')),null);
  assert.equal(dimensions(html(one,'not an image').bytes),null);
});
test('HTML sourceUrl first, reject its OG 403 and accept its valid Twitter image before other sources',async()=>{
  const trace=[];
  const res=await probeCover({sourceUrl:one,verifiedSources:[two]}, {request:replay(new Map([
    [one,html(one,tw(k)+og(j))],[j,image(j,png(),403)],[k,image(k,png())],[home1,html(home1)],
  ]),trace)});
  assert.equal(res.imageSourceUrl,k); assert.equal(res.width,640); assert.equal(res.siteDefaultCheck,'compared');
  assert.match(res.attempts[0].reason,/403/); assert.deepEqual(trace.map(x=>x[0]),[one,j,k,home1]);
});
test('reject site-default identical bytes even when image URL differs, check second source',async()=>{
  const bytes=png();
  const res=await probeCover({sourceUrl:one,verifiedSources:[{url:two}]},{request:replay(new Map([
    [one,html(one,og(foreign))],[foreign,image(foreign,bytes)],[home1,html(home1,og(hp))],[hp,image(hp,bytes)],
    [two,html(two,og(k))],[k,image(k,png(640,360,0x9b))],[home2,html(home2)],
  ]))});
  assert.equal(res.source,two); assert.match(res.attempts[0].reason,/通用分享图相同/);
});
test('reject defaults, tiny images, fake bytes, invalid response type, and missing homepage comparison',async()=>{
  const u='https://cdn.acme.com/a.png',v='https://cdn.acme.com/b.png',z='https://cdn.acme.com/c.png';
  const res=await probeCover({sourceUrl:one},{request:replay(new Map([
    [one,html(one,og('https://cdn.acme.com/default-share.png')+og(u)+og(v)+og(z)+tw(k))],
    [u,image(u,png(1,1))],[v,image(v,Buffer.from('not a personal photo or production image'))],
    [z,image(z,png(),200,'image/jpeg')],[k,image(k,png())],
  ]))});
  assert.equal(res.status,'needs-image'); assert.equal(res.imageSourceUrl,null);
  assert.deepEqual(res.attempts.map(x=>x.reason),['疑似默认分享图或占位图','图片文件头或尺寸不合格',
    '图片文件头或尺寸不合格','图片响应类型与文件头不符','未能排除站点通用分享图：首页基准不可读']);
});
test('network validation rejects non-public requests before opening a connection',async()=>{
  await assert.rejects(requestPublic('http://localhost/a','html'),/非公网/);
  await assert.rejects(requestPublic('https://192.168.1.1/a','html'),/非公网/);
  await assert.rejects(requestPublic('https://user:pass@news.acme.com/a','html'),/非公开/);
});
test('CLI stages one draft in place, can dry-run, and exits 2 on no image',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'aiva-cover-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=path.join(dir,'draft.json');
  const draft={id:'unpublished',sourceUrl:one,imageStatus:'needs-image'};
  const before=JSON.stringify([draft]);
  await writeFile(file,before);
  const r=replay(new Map([[one,html(one,og(j))],[j,image(j,png())],[home1,html(home1)]]));
  assert.equal((await main(['--file',file,'--dry-run'],{request:r})).status,'found');
  assert.equal(await readFile(file,'utf8'),before);
  await main([file],{request:r});
  assert.deepEqual(JSON.parse(await readFile(file,'utf8')),[{id:draft.id,sourceUrl:one,imageSourceUrl:j}]);
  await writeFile(file,JSON.stringify({id:draft.id,imageSourceUrl:j}));
  const cli=fileURLToPath(new URL('../fetch-cover.mjs',import.meta.url));
  const child=spawnSync(process.execPath,[cli,file],{encoding:'utf8'});
  assert.equal(child.status,2,child.stderr);
  assert.deepEqual(JSON.parse(child.stdout),{status:'needs-image',imageSourceUrl:null,attempts:[]});
  assert.deepEqual(JSON.parse(await readFile(file,'utf8')),{id:draft.id,imageSourceUrl:null,imageStatus:'needs-image'});
});

test('for product cover, exact sourced photo outranks an earlier qualifying official render', async()=>{
  const evidence=[
    {sourceUrl:one,imageSourceUrl:j,imageStatus:'official-render',imageCredit:'Acme official'},
    {sourceUrl:two,imageSourceUrl:k,imageStatus:'real',imageCredit:'Acme archive photo'},
  ];
  const site=replay(new Map([
    [one,html(one,og(j))],[j,image(j,png())],[home1,html(home1)],
    [two,html(two,og(k))],[k,image(k,png(800,500))],[home2,html(home2)],
  ]));
  const actual=await probeCover({channel:'product',sourceUrl:one,verifiedSources:[two],coverEvidence:evidence}, {request:site});
  assert.equal(actual.status,'found');
  assert.equal(actual.imageSourceUrl,k);
  assert.equal(actual.imageStatus,'real');
  assert.equal(actual.imageCredit,'Acme archive photo');
});

test('for product cover, size or name alone never passes a photo classification; keep labeled render fallback', async()=>{
  const render={sourceUrl:one,imageSourceUrl:j,imageStatus:'official-render',imageCredit:'Acme official'};
  const site=replay(new Map([
    [one,html(one,og(j))],[j,image(j,png())],[home1,html(home1)],
    [two,html(two,og(k))],[k,image(k,png(900,600))],[home2,html(home2)],
  ]));
  const actual=await probeCover({channel:'product',...render,verifiedSources:[two]}, {request:site});
  assert.equal(actual.imageSourceUrl,j);
  assert.equal(actual.imageStatus,'official-render');
  assert.match(actual.attempts.at(-1).reason,/缺少这张图/);
  const unknown=await probeCover({channel:'product',sourceUrl:one,verifiedSources:[two]}, {request:site});
  assert.equal(unknown.status,'needs-image');
});
