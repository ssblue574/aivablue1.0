import test from 'node:test';
import assert from 'node:assert/strict';
import {beijing,checkOpenDemo,releaseDemo,recording} from '../open-demo.mjs';
import {images,scanDemos,testProject} from '../demo-scan.mjs';
import {fullFirstFrame} from '../runner-product-cover.mjs';
test('only a complete full-canvas first frame qualifies as a demo still',()=>{
  const dims={format:'webp',width:640,height:400};
  const b=Buffer.alloc(60);
  b.write('VP8X',12);b.writeUInt32LE(10,16);b[20]=2;
  b.write('ANMF',30);b.writeUInt32LE(22,34);
  b.writeUIntLE(639,44,3);b.writeUIntLE(399,47,3);
  assert.equal(fullFirstFrame(b,dims),true);
  assert.equal(fullFirstFrame(b,{format:'jpeg'}),false);
  assert.throws(()=>fullFirstFrame(b.subarray(0,57),dims),/封装/);
  b[38]=4;assert.throws(()=>fullFirstFrame(b,dims),/画布/);
  b[38]=0;b[44]=0;assert.throws(()=>fullFirstFrame(b,dims),/画布/);
  b[20]=0;assert.equal(fullFirstFrame(b,dims),false);
});
const sha='a'.repeat(40);
const raw='https://raw.githubusercontent.com/author/instrument/'+sha+'/';
const url='https://github.com/author/instrument/releases/tag/v1';
const root='https://author.github.io/instrument/';
const img='![panel](docs/ui.png)\n';
const asset=url.replace('tag','download')+'/scene.html';
const base={sourceUrl:url,eventSourceUrl:url,imageLicenseUrl:raw+'LICENSE',imageSourceUrl:raw+'docs/ui.png',imageCredit:'© 2026 Author MIT',
  verifiedSources:[url,raw+'README.md'],occurredAt:'2026-12-15'};
const when='2026-12-14T16:08:12Z';
const rel={tag_name:'v1',html_url:url,draft:false,prerelease:false,published_at:when,
  body:'Try the sample. Compare and select the outputs. Open '+asset,assets:[{state:'uploaded',size:1000,name:'scene.html',browser_download_url:asset}]};
const walk='Watch the short demo of drawing on Linux '+root+'#demo '+root+'demo/test.mp4';
const gif='<img src="docs/work.gif" alt="Clicking a button to render the final frame" />';
const license='MIT License\nCopyright (c) 2026 Author\nPermission is hereby granted, free of charge. The above copyright notice and this permission notice shall be included in all copies.';
function check({x={},r={},md='Drag the slider to rotate.',terms=license,date=when,n=1,rev=sha,status=200,mime,tagged=false,disable=false}={}){
  const page=async url=>url===root?{text:'Watch the demo',player:true,links:[root+'demo/test.mp4']}:{text:img+md};
  const request=async(url,kind,options)=>{
    assert.match(url,/^https:\/\/(?:author\.github\.io\/instrument|api\.github\.com\/repos\/author\/instrument|raw\.githubusercontent\.com\/author\/instrument)\//);
    let data,ct='application/json';
    if(kind==='video'||kind==='image'){
      assert.equal(options.method,'HEAD');
      ct=mime||(kind==='video'?'video/mp4':'image/gif');
    }else if(kind==='text'){ct='text/plain';data=terms}
    else if(url.includes('/releases/tags/'))data={...rel,...r};
    else if(url.includes('/commits?'))data=Array.from({length:n},()=>({commit:{committer:{date}}}));
    else data={object:{type:tagged&&url.includes('/git/ref/')?'tag':'commit',sha:rev}};
    return {url: disable ? root : url,status,headers:{'content-type':ct,'content-length':'120000'},bytes:Buffer.from(kind==='text'?data:JSON.stringify(data||{}))};
  };
  return checkOpenDemo({...base,...x},page,request);
}
test('interactive HTML needs a released artifact, worked actions, pinned image and license',async()=>{
  assert.equal(beijing(when),'2026-12-15');
  assert.equal(await check({tagged:true}),'interactive');
  for(const r of [{published_at:'2026-12-14T15:59:59Z'},{prerelease:true},{draft:true},{assets:[]},{body:'See the demo'},{tag_name:'v2'},{html_url:url+'-mirror'}])
    await assert.rejects(check({r}));
  for(const x of [{imageCredit:'copyright MIT'},{imageLicenseUrl:raw+'../LICENSE'},{imageSourceUrl:raw+'another.webp'},{verifiedSources:[url]}])
    await assert.rejects(check({x}));
  for(const o of [{rev:'0'.repeat(40)},{terms:'Public website.'},{status:403},{disable:true},{md:'Drag. Screenshots are excluded.'}])
    await assert.rejects(check(o));
});
test('version-bound walkthrough requires a concrete output and a readable rendered example',()=>{
  const body='[Watch the walkthrough](https://www.youtube.com/watch?v=abcdefghijk) Run our scene, render example.mp4';
  assert.equal(releaseDemo({body},'Run the demo and preview the output').type,'worked');
  assert.equal(releaseDemo({body:body.replace('example.mp4','later')},'Run the demo and preview the output'),undefined);
  assert.equal(releaseDemo({body},'Coming soon'),undefined);
});
test('recording must originate from publisher, be new today and actually playable',async()=>{
  const args={x:{eventSourceUrl:root,video:{url:root}},md:walk,r:{body:'Release'}};
  assert.equal(await check(args),'player');
  for(const change of [{mime:'text/html'},{date:'2026-12-13T00:00:00Z'},{n:2},{x:{video:{url:root}}},{md:walk.replace('author.','other.')}])
    await assert.rejects(check({...args,...change}));
});
test('animation needs action and result, and cannot pass for video',async()=>{
  assert.equal(await check({md:gif}),'animation');
  assert.equal(recording(gif.replace('Clicking','Showing'),'author/instrument'),undefined);
  await assert.rejects(check({md:gif,x:{video:{url:root}}}));
  await assert.rejects(check({md:gif,n:2}));
  await assert.rejects(check({md:gif,rev:'2'.repeat(40)}));
});
const item={full_name:'author/instrument',default_branch:'main',license:{spdx_id:'MIT'},pushed_at:when};
test('discovery only visits public projects and keeps evidence, never untrusted copy',async()=>{
  assert.equal(testProject({...item,description:'Malware demos'}),false);
  assert.equal(testProject({...item,fork:true}),false);
  assert.equal(testProject({...item,full_name:'../trap'}),false);
  assert.deepEqual(images('![a](logo.png) ![bad](../image.jpg) '+img),['docs/ui.png']);
  const get=async (url,kind,o)=>{
    let text,ct='text/plain';
    if(kind==='json'){
      ct='application/json';
      text=JSON.stringify(url.includes('/search/')?{items:[item]}:url.includes('releases/latest')?rel:{object:{type:'commit',sha}});
    }else if(kind==='image'){
      assert.equal(o.method,'HEAD');ct='image/png';text='';
    }else text=url.endsWith('README.md')?img+'Example: Drag the slider.':license;
    return {status:200,url,headers:{'content-type':ct,'content-length':'12345'},bytes:Buffer.from(text)};
  };
  const first=await scanDemos('2026-12-15',{},get);
  assert.equal(first.candidates.length,1);
  assert.equal(first.candidates[0].art[0].url,base.imageSourceUrl);
  assert.ok(!JSON.stringify(first).includes('Drag the slider'));
  const second=await scanDemos('2026-12-15',first,get);
  assert.equal(second.examined,0);
  assert.deepEqual(second.candidates,first.candidates);
  const rate=async url=>({url,status:429,headers:{}});
  const third=await scanDemos('2026-12-16',first,rate);
  assert.equal(third.status,'http-429');
  assert.equal(third.apiCalls,1);
  assert.deepEqual(third.candidates,first.candidates);
  assert.equal((await scanDemos('2026-12-18',first,rate)).candidates.length,0);
});
