import test from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {beijing,checkOpenDemo,releaseDemo,recording,sourceFilmSize} from '../open-demo.mjs';
import {images,scanDemos,testProject} from '../demo-scan.mjs';
import {fullFirstFrame} from '../runner-product-cover.mjs';
test('only an explicit GitHub quota reset defers a 403, without another request',async()=>{
  const {networkHold}=await import('../verify-content.mjs');
  const reset=String(Math.floor(Date.now()/1000)+3600);
  for(const [left,stamp,redirect,temporary] of [
    ['0',reset,false,true],['1',reset,false,false],['0','0',false,false],
    ['0',reset,true,false],['0','invalid',false,false],['0',undefined,false,false],
  ]){
    let attempted=0;
    const run=checkOpenDemo(base,async()=>({text:img}),async(url,kind)=>{
      if(kind==='text')return {url,status:200,headers:{'content-type':'text/plain'},bytes:Buffer.from(license)};
      attempted++;
      return {url:redirect?'https://example.com/denied':url,status:403,
        headers:{'x-ratelimit-remaining':left,'x-ratelimit-reset':stamp}};
    });
    await assert.rejects(run,e=>{
      if(!temporary)return !e.demoProbe;
      assert.equal(e.demoProbe.status,403);
      assert.deepEqual(networkHold([e.demoProbe]),{temporary:true,retryAt:Number(stamp)*1000});
      return true;
    });
    assert.equal(attempted,1);
  }
});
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

test('recorded cases must link the examples, input, release still, dated report and real controls',async()=>{
  const {packagedDemo,verifyPackage}=await import('../demo-package.mjs');
  const event=url+'.2.0',file='views/replay.png';
  const assets=['work-1.2.0-examples.zip','work-1.2.0-linux.zip','SHA256SUMS.txt'].map((name,i)=>({
    name,state:'uploaded',content_type:i===2?'text/plain':'application/zip',
    size:1000000,digest:'sha256:'+String(i+1).repeat(64),created_at:when,updated_at:when,
    browser_download_url:event.replace('/tag/','/download/')+'/'+name
  }));
  const links=assets.map(a=>'[下载]('+a.browser_download_url+')').join(' ');
  const md=links+'\n[20 秒录屏](examples/garden) [复核记录](examples/garden/out/log.md) ![录屏时间定位]('+file+')';
  const rel={html_url:event,tag_name:'v1.2.0',published_at:when,draft:false,prerelease:false,assets,
    body:'首发版附模拟输入和离线交互网页。'+links};
  const identify=(patch={},doc=md)=>packagedDemo({...rel,...patch},doc,file,beijing);
  const proof=identify();
  assert.equal(proof.type,'recorded-case');
  assert.equal(proof.asset,assets[0].name);
  const htmlLinks=assets.slice(0,2).map(a=>'<a href="'+a.browser_download_url+'">archive</a>').join(' ');
  assert.deepEqual(identify({},md.replace(links,htmlLinks)),proof);
  assert.equal(identify({},md.replace(links,htmlLinks.replace('examples.zip','examples.zip.old'))),undefined);
  for(const patch of [{assets:assets.slice(0,2)},{prerelease:true},{assets:[{...assets[0],digest:assets[1].digest},...assets.slice(1)]},
    {assets:[{...assets[0],created_at:'2026-12-13T16:45:00Z'},...assets.slice(1)]},{body:rel.body+'预告'}])assert.equal(identify(patch),undefined);
  assert.equal(identify({},md.replace('garden/out/','garden/../')),undefined);
  assert.equal(identify({},md.replace('录屏时间定位','商标')),undefined);
  const guide='[输入视频](in.mp4) 20 秒 [记录](out/log.md) [离线结果](out/view.html) 拖动切换俯视和侧面';
  const html='<main><button>俯视</button><button>侧面</button><input type="range"></main>';
  const log='| 00:00 | one |\n| 00:08 | two |\n| 00:14 | three |';
  const content='20 秒模拟输入，到 8 秒点击俯视，再切换到侧面，离线重放。';
  const verify=({draft={},instructions=guide,timeline=log,result=html,old='',bytes=28000}={})=>
    verifyPackage({...base,content,...draft},proof,file,
      async p=>({'examples/garden/README.md':instructions,'examples/garden/out/log.md':timeline,'examples/garden/out/view.html':result})[p],
      async p=>p!==old,async p=>p==='examples/garden/in.mp4'?bytes:0);
  assert.equal(await verify(),proof.type);
  for(const delta of [{draft:{video:{url:event}}},{draft:{content:content.replace('模拟','真实')}},{bytes:0},
    {old:file},{old:'examples/garden/in.mp4'},{old:'examples/garden/out/log.md'},{old:'examples/garden/out/view.html'},
    {instructions:guide.replace('in.mp4','../in.mp4')},{timeline:log.replace('00:14','00:54')},
    {timeline:log.replace('00:08','00:07')},{result:'<script>'+html+'</script>'},{result:html.replace('侧面','透视')}]){
    await assert.rejects(verify(delta));
  }
});
test('offline CSV examples require the exact publisher bundle, current source, sample, controls and readings',async()=>{
  const {packagedDemo,verifyPackage}=await import('../demo-package.mjs');
  const html_url='https://github.com/group/chart/releases/tag/v1',day='2026-12-15T03:09:00Z';
  const asset='viewer.html',sample='data/trace.csv',file='demo-view.png';
  const csv='time,value\n'+Array.from({length:16},(_,i)=>i+','+i).join('\n')+'\n';
  const body='<link rel="stylesheet" href="style.css"><a href="'+sample+'" download>Sample</a>'+
    '<button>Open demo</button><select></select><button>Export CSV</button><script src="app.js"></script>';
  const script='const demo='+JSON.stringify('do not execute')+';/*\n'+csv+'trace.csv\n*/'+' '.repeat(11320);
  const parts={'index.html':body,[sample]:csv,'app.js':script,'style.css':'label {color:green}',LICENSE:'Terms\n'};
  const packed='<style>'+parts['style.css']+'</style><a href="data:text/csv;charset=utf-8,'+encodeURIComponent(csv)+
    '" download>Sample</a><button>Open demo</button><select></select><button>Export CSV</button>'+
    '<script>'+script+'\n</script>\n<!--\nTerms\n-->\n';
  const app={name:asset,created_at:day,updated_at:day,state:'uploaded',content_type:'text/html',
    size:Buffer.byteLength(packed),digest:'sha256:'+createHash('sha256').update(packed).digest('hex'),
    browser_download_url:'https://github.com/group/chart/releases/download/v1/viewer.html'};
  const release={html_url,published_at:day,tag_name:'v1',draft:false,prerelease:false,assets:[app],
    body:'Download viewer.html for the offline demo. Select a point to compare two CSV channels.'};
  const md='[offline](https://github.com/group/chart/releases/latest/download/viewer.html)\n'+
    '![demo result](demo-view.png)\n1. Open demo, click **Compare** at 250.\n2. Value reaches 140.\n3. Switch channels and export CSV.';
  const prove=(rel=release,guide=md)=>packagedDemo(rel,guide,file,beijing);
  const proof=prove();
  assert.equal(proof.type,'sample-viewer');
  for(const change of [{body:'Download viewer.html offline.'},{prerelease:true},{assets:[app,app]},
    {assets:[{...app,created_at:'2026-12-11T03:09:00Z'}]},{assets:[{...app,digest:''}]},
    {assets:[{...app,browser_download_url:'https://other.org/viewer.html'}]}])
    assert.equal(prove({...release,...change}),undefined);
  for(const bad of [md.replace('group/','other/'),md.replace('Compare',''),md.replace('250',''),md.replace('Switch','More')])
    assert.equal(prove(release,bad),undefined);
  const x={sourceUrl:html_url,eventSourceUrl:html_url,content:'在离线示例点击「Compare」，从 250 降至 140，可导出 CSV。'};
  const verify=(patch={},copy=x,old='',proofItem=proof)=>verifyPackage(copy,proofItem,file,
    async path=>({...parts,...patch})[path],async path=>path!==old);
  assert.equal(await verify(),'sample-viewer');
  for(const path of [file,'index.html',sample])await assert.rejects(verify({},x,path));
  for(const part of [{'app.js':script+' '},{LICENSE:'Changed'}, {[sample]:csv.replace('12','99')},
      {'index.html':body.replace('Export CSV','Preview')},{'index.html':body.replace('app.js','../other.js')}])
    await assert.rejects(verify(part));
  await assert.rejects(verify({},{...x,video:{}}));
  await assert.rejects(verify({},{...x,content:x.content.replace('140','146')}));
  await assert.rejects(verify({},x,'',{...proof,digest:'sha256:'+'0'.repeat(64)}));
});

test('offline replays must match publisher bytes, UI, sample, original date, cover and copy',async()=>{
  const body='<!doctype html><title>v1</title><button>Next</button><button>Previous</button>Interactive demo · simulated input'+
    '<script>const sample={"steps":["Station North","Station East"]};next.onclick=()=>move();throw Error("never run this")</script>'+
    '<!--'+'a'.repeat(10500)+'-->';
  const target=url.replace('/tag/','/download/')+'/station-demo.html';
  const md=img.replace('panel','Sample replay')+'[Offline demo](demo/index.html) · Click to step through the sample in station-demo.html.';
  const copy='离线演示用模拟数据从「Station North」移到「Station East」。';
  const run=async({article={},markup=body,source=markup,text=md,notes='Open station-demo.html offline. Simulated station changes.',
    filename='demo/index.html',change={},other=[],stale=false,full=false,wrongFile=false,oldImage=false}={})=>{
    const doc={name:'station-demo.html',state:'uploaded',size:Buffer.byteLength(markup),content_type:'text/html; charset=utf-8',
      digest:'sha256:'+createHash('sha256').update(markup).digest('hex'),browser_download_url:target,created_at:when,updated_at:when,...change};
    const manifest={...rel,body:notes,assets:[doc,...other]};
    const get=async(u,kind)=>{
      const out=(s,ct='text/plain')=>({status:200,url:u,bytes:Buffer.from(s),headers:{'content-type':ct}});
      if(kind==='text'){
        if(u===raw+'LICENSE')return out(license);
        assert.equal(u,raw+filename);
        return {...out(source),url:wrongFile?u+'?redirect':u};
      }
      assert.equal(kind,'json');
      const commit=(old=false)=>({sha,commit:{committer:{date:old?'2026-12-13T12:00:00Z':when}}});
      const response=u.includes('/releases/tags/')?manifest:u.includes('/git/ref/')?{object:{type:'commit',sha}}:
        u.endsWith('per_page=2')?[commit(oldImage)]:full?Array.from({length:12},()=>commit()):[commit(),commit(stale)];
      return out(JSON.stringify(response),'application/json');
    };
    return checkOpenDemo({...base,content:copy,...article},async()=>({text}),get);
  };
  assert.equal(await run(),'offline-replay');
  assert.equal(await run({text:'<img alt="fictional dashboard" src="docs/ui.png"> [station-demo.html]('+target+') '+
    'Try offline. Choose one. The demo uses fictional records and disables changes.',notes:'See README for deployment.',filename:'station-demo.html'}),'offline-replay');
  for(const opts of [{article:{video:{url}}},{article:{content:copy.replace('North','West')}},{article:{content:copy.replace('模拟','真实')}},
    {article:{eventSourceUrl:root}},{change:{size:11004}},{change:{digest:'sha256:'+'a'.repeat(64)}},{source:body.replace('v1','v2')},
    {change:{updated_at:'2026-12-13T08:01:00Z'}},{change:{content_type:'application/octet-stream'}},
    {text:md.replace('Sample replay','logo')},{text:md.replace('demo/index.html','../demo/index.html')},
    {notes:'Planned demo coming soon.'},{stale:true},{full:true},{oldImage:true},{wrongFile:true},
    {markup:body.replace('.onclick','.unused')},{markup:body.replace('<script>','<script src="elsewhere">')},
    {markup:body.replace('v1','v2')},{markup:body.replace('simulated','actual')},{other:[{name:'station-demo.html'}]}])
    await assert.rejects(run(opts));
});
const sha='a'.repeat(40);
const raw='https://raw.githubusercontent.com/author/instrument/'+sha+'/';
const url='https://github.com/author/instrument/releases/tag/v1';
const root='https://author.github.io/instrument/';
const img='![panel](docs/ui.png)\n';
test('直链须同时匹配正式附件、站内字节、两段字幕、官方域名和可播放的 HEAD',async()=>{
  const {directFilms,verifyDirectFilm}=await import('../demo-package.mjs');
  const text=['点击进入界面','拖动分隔线','保留原来的栏目'].map((s,i)=>
    (i+1)+'\n00:00:0'+i+',000 --> 00:00:0'+(i+1)+',000\n'+s+'\n').join('\n');
  const bytes=Buffer.alloc(22000,5),src=root+'intro.mp4',day='2026-12-14T08:00:00Z';
  const file=(name,content_type,buf)=>({name,content_type,state:'uploaded',size:Buffer.byteLength(buf),
    created_at:day,updated_at:day,browser_download_url:url.replace('/tag/','/download/')+'/'+name,
    digest:'sha256:'+createHash('sha256').update(buf).digest('hex')});
  const md='[录像]('+src+')',r={tag_name:'v1',draft:false,prerelease:false,html_url:url,published_at:day,
    body:'Drag a divider. '+md,assets:[file('intro.mp4','video/mp4',bytes),file('intro.srt','text/plain',text)]};
  const find=(rel=r,doc=md)=>directFilms(rel,'author/instrument',doc,beijing);
  const [proof]=find();
  assert.equal(proof.url,src);
  for(const change of [{body:'Drag a divider.'},{prerelease:true},{assets:r.assets.slice(0,1)},
    {assets:[...r.assets,r.assets[0]]},{published_at:'2026-12-12T08:00:00Z'}])assert.equal(find({...r,...change}).length,0);
  assert.equal(find(r,md.replace('author.','other.')).length,0);
  const x={sourceUrl:url,eventSourceUrl:url,video:{url:src},verifiedSources:[src],content:'「点击进入界面」「拖动分隔线」'};
  const run=({copy=x.content,caption=text,local=bytes,redirect=false,mime='video/mp4',registered=true}={})=>
    verifyDirectFilm({...x,content:copy},proof,caption,async(u,k,o)=>{
      assert.equal(k,'video');assert.equal(o.method,'HEAD');
      return {status:200,url:redirect?u+'/other':u,headers:{'content-type':mime,'content-length':String(bytes.length)}};
    },async u=>u.pathname.endsWith('.json')?JSON.stringify(registered?{[src]:[{file:'intro',source:src}]}:{}):
      u.pathname.endsWith('.vtt')?'WEBVTT\n\n'+text.replaceAll(',000','.000'):local);
  assert.deepEqual(await run(),{type:'direct-film',url:src});
  for(const change of [{registered:false},{copy:'「拖动分隔线」'},{caption:text+' '},{mime:'text/html'},
    {redirect:true},{local:Buffer.alloc(bytes.length)}])await assert.rejects(run(change));
});

test('发布附件需有完整分段、固定直链、同场封面和本站可播放原片',async()=>{
  const {directFilms,verifyDirectFilm,releasedSubtitles}=await import('../demo-package.mjs');
  const when='2026-12-14T08:00:00Z',prefix=url.replace('/tag/','/download/')+'/';
  const bytes=Buffer.alloc(23000);bytes.write('ftyp',4);
  const text='\uFEFF'+['点击引脚','拖动滑块','撤销上一步'].map((s,i)=>
    (i+1)+'\r\n00:00:0'+i+',000 --> 00:00:0'+(i+1)+',000\r\n'+s+'\r\n').join('\r\n');
  const asset=(name,content_type,data)=>({name,content_type,browser_download_url:prefix+name,
    state:'uploaded',size:Buffer.byteLength(data),digest:'sha256:'+createHash('sha256').update(data).digest('hex'),
    created_at:when,updated_at:when});
  const film=asset('intro.mp4','video/mp4',bytes),sub=asset('intro.zh.srt','application/octet-stream',text);
  const poster=asset('cover.jpg','image/jpeg',Buffer.alloc(4000));
  const src=film.browser_download_url,srt=sub.browser_download_url;
  const origin='https://release-assets.githubusercontent.com/github-production-release-asset/42/file';
  const md='原片：'+src+'\n字幕：'+srt;
  const body='真机演示视频 \x60intro.mp4\x60 \x60intro.zh.srt\x60 \x60cover.jpg\x60\n'+
    '| 00:00 | 点击引脚 |\n| 00:01 | 拖动滑块 |\n| 00:02 | 撤销上一步 |';
  const rel={tag_name:'v1',html_url:url,published_at:when,draft:false,prerelease:false,assets:[film,sub,poster],body};
  const find=(c={},doc=md)=>directFilms({...rel,...c},'author/instrument',doc,beijing);
  const [proof]=find();
  assert.deepEqual(proof.chapters,[0,1,2]);
  assert.equal(find({},md.replace('/download/v1/','/latest/download/')).length,0);
  for(const change of [{body:body.replace('00:02','00:01')},{body:body.replace('intro.mp4','other.mp4')},
    {assets:[film,sub]},{assets:[film,{...sub,updated_at:'2026-12-15T00:00:00Z'},poster]}])assert.equal(find(change).length,0);
  const response={url:origin,status:200,headers:{'content-type':'application/octet-stream'},bytes:Buffer.from(text)};
  assert.equal(await releasedSubtitles(sub,async()=>response),text);
  for(const diff of [{bytes:Buffer.alloc(text.length)},{url:origin.replace('githubusercontent.com','example.com')}])
    await assert.rejects(releasedSubtitles(sub,async()=>({...response,...diff})));
  const x={sourceUrl:url,eventSourceUrl:url,video:{url:src},verifiedSources:[src,srt],content:'「点击引脚」再「撤销上一步」'};
  const run=({target=origin,name=film.name,entry=x,p=proof}={})=>verifyDirectFilm(entry,p,text,async(u,k,opt)=>{
    assert.equal(opt.method,'HEAD');assert.equal(u,src);
    return {url:target,status:200,headers:{'content-type':'application/octet-stream','content-length':String(bytes.length),
      'content-disposition':'attachment; filename='+name}};
  },async u=>u.pathname.endsWith('.json')?JSON.stringify({[src]:[{file:'play',source:src}]}):
    u.pathname.endsWith('.vtt')?'WEBVTT\n\n'+text.slice(1).replaceAll('\r\n','\n').replaceAll(',000','.000'):bytes);
  assert.equal((await run()).url,src);
  for(const c of [{name:'other.mp4'},{target:'https://files.example.org/demo'},{entry:{...x,verifiedSources:[src]}},
    {p:{...proof,chapters:[0,1,10]}}])await assert.rejects(run(c));

  const scan=async link=>scanDemos('2026-12-15',{},async(u,kind)=>{
    const readme=md+'\n'+img+'![设置](docs/edit.png)\n![历史](docs/log.png)\n[![演示](docs/cover.jpg)]('+link+')';
    const data=kind==='json'?JSON.stringify(u.includes('/search/')?{items:[item]}:
      u.endsWith('/releases/latest')?rel:{object:{type:'commit',sha}}):
      u.endsWith('/README.md')?readme:license;
    const mime=kind==='json'?'application/json':kind==='image'?'image/jpeg':'text/plain';
    return {url:u,status:200,headers:{'content-type':mime,'content-length':'4000'},bytes:Buffer.from(data)};
  },7200000*7);
  const [lead]=(await scan(url)).candidates;
  assert.deepEqual(lead.art.map(a=>a.url),[raw+'docs/cover.jpg']);
  assert.deepEqual(lead.recordingsToCheck,[{url:src,subtitles:srt,digest:film.digest}]);
  assert.equal((await scan(url.replace('/v1','/v2'))).candidates.length,0);
});

test('离线操作原件、示例文件和输出相互印证，中文一键演示可被扫描',async()=>{
  const {packagedDemo,verifyPackage,exerciseText}=await import('../demo-package.mjs');
  const day='2026-12-14T08:00:00Z',file='docs/ui.png',download=url.replace('/tag/','/download/')+'/app.html';
  const html='<!doctype html><button>一键演示</button><button>退出</button>v1 虚构：旧文案包含七天，新文案包含三十天 a.md b.md'+
    '<script>button.onclick=go</script>'+' '.repeat(11000);
  const a={name:'app.html',content_type:'text/html',state:'uploaded',size:Buffer.byteLength(html),created_at:day,updated_at:day,
    browser_download_url:download,digest:'sha256:'+createHash('sha256').update(html).digest('hex')};
  const r={tag_name:'v1',draft:false,prerelease:false,html_url:url,published_at:day,assets:[a],
    body:'[离线演示]('+download+') 点击「一键演示」，虚构示例，刷新清空。'};
  const doc='[离线演示]('+download+') 点击 **一键演示** 虚构示例，刷新清空。\n![操作对照]('+file+')';
  const x={sourceUrl:url,eventSourceUrl:url,imageSourceUrl:raw+file,content:'离线虚构示例，刷新清空。点击「一键演示」，从「旧文案包含七天」到「新文案包含三十天」。',
    verifiedSources:['a','b'].map(f=>raw+'examples/'+f+'.md')};
  const proof=packagedDemo(r,doc,file,beijing);
  const distributed=packagedDemo(r,doc.replace('/download/v1/','/latest/download/'),file,beijing);
  const run=({entry=x,p=proof,b=html,current=true,second='新文案包含三十天',otherHost=false}={})=>
    verifyPackage(entry,p,file,async f=>f==='app.html'?b:f==='examples/a.md'?'旧文案包含七天':second,
      async()=>current,undefined,q=>exerciseText(q,async()=>({url:otherHost?'https://other.example/demo':download,
      status:200,headers:{'content-type':'application/octet-stream'},bytes:Buffer.from(b)})));
  assert.equal(await run(),'offline-exercise');
  assert.equal(await run({p:distributed}),'offline-exercise');
  for(const change of [{entry:{...x,video:{}}},{entry:{...x,verifiedSources:[raw+'examples/a.md']}},{current:false},
    {b:html+' '},{second:'不同输出'},{p:distributed,otherHost:true},{p:distributed,b:html.replace('三十','十九')}])
    await assert.rejects(run(change));
  const result=await scanDemos('2026-12-14',{},async(u,k,opt)=>{
    const item={full_name:'author/instrument',license:{spdx_id:'MIT'},default_branch:'main',pushed_at:day};
    const body=k==='json'?JSON.stringify(u.includes('/search/')?{items:[item]}:u.includes('releases/latest')?r:
      {object:{type:'commit',sha}}):u.endsWith('README.md')?doc:'MIT License\nCopyright 2026 A\nPermission is hereby granted';
    if(k==='image')assert.equal(opt.method,'HEAD');
    return {url:u,bytes:Buffer.from(body),status:200,headers:{'content-type':k==='json'?'application/json':
      k==='image'?'image/png':'text/plain','content-length':'12000'}};
  });
  assert.equal(result.candidates[0]?.type,'offline-exercise');
  assert.equal(result.candidates[0].control,'一键演示');
  assert.ok(result.apiCalls<=24);
});
const asset=url.replace('tag','download')+'/scene.html';
const base={sourceUrl:url,eventSourceUrl:url,imageLicenseUrl:raw+'LICENSE',imageSourceUrl:raw+'docs/ui.png',imageCredit:'© 2026 Author MIT',
  verifiedSources:[url,raw+'README.md'],occurredAt:'2026-12-15'};
const when='2026-12-14T16:08:12Z';
test('首发多段录屏须在作者原版用户手册、发布演示、播放器和同日素材之间逐项对应',async()=>{
  const {walkthroughSet,manualPictures}=await import('../open-demo.mjs');
  const guide='docs/USER_GUIDE.zh-CN.md',file='docs/assets/manual/control-panel.png';
  const desc='- **Place a title** — select the title and drag it into the center.\n- **Output a copy** — open the export panel and export a JPG file.';
  const body='First public release. Watch two clips at [site]('+root+')\n'+desc;
  const readme='Real-screen clips at [site]('+root+') [用户手册]('+guide+')\n'+desc;
  const manual='![程序编辑界面](assets/manual/control-panel.png)';
  const paths=['assets/videos/select.mp4','assets/videos/export.mp4'],clips=paths.map(s=>root+s);
  const html=paths.map(s=>'<video controls><source src="'+s+'" type="video/mp4"></video>').join('');
  const orig=[file,guide,...paths.map(p=>'docs/'+p)].map((path,i)=>({path,type:'blob',mode:'100644',sha:String(i+1).repeat(40),size:40000+i}));
  const item={...base,imageSourceUrl:raw+file,verifiedSources:[...base.verifiedSources,raw+guide,root],video:{url:root}};
  const run=async({x={},notes=body,md=readme,handbook=manual,document=html,art=orig,tag=sha,stale=false,
    old=false,clipList=clips,redirect=false,wrongMime=false,wrongSize=false,pre=false,player=true}={})=>{
    const page=async u=>({text:u===raw+guide?handbook:md});
    const get=async(u,kind,opt)=>{
      const out=(text,ct='text/plain')=>({status:200,url:u,bytes:Buffer.from(text),headers:{'content-type':ct}});
      if(kind==='text')return out(u===raw+'LICENSE'?license:document);
      if(kind==='video'){
        assert.equal(opt.method,'HEAD');
        return {url:redirect?u+'?source=alt':u,status:200,headers:{'content-type':wrongMime?'text/html':'video/mp4',
          'content-length':String(wrongSize?12345:40002+clips.indexOf(u))}};
      }
      assert.equal(kind,'json');
      const j=u.includes('/releases/')?{...rel,body:notes,prerelease:pre}:
        u.includes('/git/ref/')?{object:{type:'commit',sha:tag}}:
        u.includes('/git/trees/')?{sha,truncated:stale,tree:art}:
        [{sha,commit:{committer:{date:old?'2026-12-01T00:00:00Z':when}}}];
      return out(JSON.stringify(j),'application/json');
    };
    return checkOpenDemo({...item,...x},page,get,async()=>({text:'watch',player,clips:clipList}));
  };
  assert.equal(walkthroughSet({...rel,body},'author/instrument',readme).total,2);
  assert.deepEqual(manualPictures(manual),[file]);
  assert.equal((await run()).url,root);
  for(const opts of [{x:{video:null}},{pre:true},{x:{eventSourceUrl:root}},{x:{verifiedSources:base.verifiedSources}},
    {x:{video:{url:root+'other'}}},{notes:body.replace('two','three')},{notes:body.replace('First public','Regular')},
    {md:readme.replace('export a JPG','export a PNG')},{md:readme+' Images not licensed'},
    {handbook:manual+' assets excluded'},{handbook:manual.replace('control-panel','logo')},
    {tag:'b'.repeat(40)},{player:false},{document:html.replace(' controls','')},{document:html.replace('assets/','../')},
    {clipList:[clips[0],clips[0]]},{clipList:[...clips].reverse()},{stale:true},{art:orig.slice(1)},
    {art:orig.map((v,i)=>i===3?{...v,sha:orig[2].sha}:v)},{old:true},{redirect:true},{wrongSize:true},{wrongMime:true}])
    await assert.rejects(run(opts));
});
const rel={tag_name:'v1',html_url:url,draft:false,prerelease:false,published_at:when,
  body:'Try the sample. Compare and select the outputs. Open '+asset,assets:[{state:'uploaded',size:1000,name:'scene.html',browser_download_url:asset}]};
const walk='Watch the short demo of drawing on Linux '+root+'#demo '+root+'demo/test.mp4';
const gif='<img src="docs/work.gif" alt="Clicking a button to render the final frame" />';
const license='MIT License\nCopyright (c) 2026 Author\nPermission is hereby granted, free of charge. The above copyright notice and this permission notice shall be included in all copies.';
function check({x={},r={},md='Drag the slider to rotate.',terms=license,date=when,n=1,rev=sha,status=200,mime,tagged=false,disable=false,localized='',embedded,size='120000'}={}){
  const page=async u=>u===root?{text:'Watch the demo',player:true,links:[root+'demo/test.mp4']}:
    u===raw+'README.zh-CN.md'?{text:localized}:u.startsWith('https://github.com/')?embedded:{text:img+md};
  const request=async(url,kind,options)=>{
    if(url.startsWith('https://private-user-images.githubusercontent.com/')){
      assert.equal(kind,'video');assert.equal(options.method,'HEAD');
      return {url,status,headers:{'content-type':'video/mp4','content-length':size}};
    }
    assert.match(url,/^https:\/\/(?:author\.github\.io\/instrument|api\.github\.com\/repos\/author\/instrument|raw\.githubusercontent\.com\/author\/instrument)\//);
    let data,ct='application/json';
    if(kind==='video'||kind==='image'){
      assert.equal(options.method,'HEAD');
      ct=mime||(kind==='video'?'video/mp4':'image/gif');
    }else if(kind==='text'){ct='text/plain';data=terms}
    else if(url.includes('/releases/tags/'))data={...rel,...r};
    else if(url.includes('/commits?'))data=Array.from({length:n},()=>({sha,commit:{committer:{date}}}));
    else data={object:{type:tagged&&url.includes('/git/ref/')?'tag':'commit',sha:rev}};
    return {url: disable ? root : url,status,headers:{'content-type':ct,'content-length':'120000'},bytes:Buffer.from(kind==='text'?data:JSON.stringify(data||{}))};
  };
  return checkOpenDemo({...base,...x},page,request);
}
test('a public walkthrough needs matching controls, an exact tag and newly added art, with no fake player',async()=>{
  const file='docs/ui.png',p='Viewer.html',pose=root+'#blur',q='Select clip → Fill shape → View output';
  const title='[Try the example]('+pose+') Choose **'+q+'** to see a sample result.';
  const guide='[![Panel]('+file+')]('+pose+') '+q+' [Try]('+url.replace('tag','download')+'/'+p+')';
  const still={status:'added',filename:file,sha},edition={filename:p,status:'modified',sha};
  const doc=q.split(' → ').map(s=>'<button>'+s+'</button>').join('')+' #blur';
  const a={name:p,state:'uploaded',size:40000,digest:'sha256:'+'f'.repeat(64),content_type:'text/html',
    created_at:when,updated_at:when,browser_download_url:url.replace('tag','download')+'/'+p};
  const run=({body=title,md=guide,source=doc,asset=a,cover=still,work=edition,count=1,video,content='',old=false}={})=>
    checkOpenDemo({...base,video,content},async()=>({text:md}),async(u,kind,opt)=>{
      let data,mime='application/json';
      if(kind==='text'){mime='text/plain';data=u===base.imageLicenseUrl?license:source}
      else if(kind==='video'){assert.equal(opt.method,'HEAD');mime='video/mp4'}
      else if(u.includes('/releases/tags/'))data={...rel,body,assets:[asset]};
      else if(u.includes('/git/ref/'))data={object:{type:'commit',sha}};
      else if(u.includes('/commits?'))data=Array.from({length:count},()=>({sha:old?'c'.repeat(40):sha,commit:{committer:{date:when}}}));
      else if(u.endsWith('/commits/'+sha))data={sha,files:[cover,work]};
      else throw Error('unexpected URL '+u);
      return {status:200,url:u,headers:{'content-type':mime,'content-length':'41000'},bytes:Buffer.from(kind==='text'?data:JSON.stringify(data||{}))};
    });
  assert.equal(await run(),'guided-example');
  for(const edit of [{md:guide.replace('Select','Ignore')},{body:title.replace('#blur','#fake')},
    {source:'<script>'+doc+'</script>'},{source:doc.replace('Fill shape','Other')},{asset:{...a,digest:''}},
    {cover:{...still,status:'modified'}},{count:2},{old:true},{work:{...edition,filename:'other'}},{video:{url:root}}])
    await assert.rejects(run(edit));
  const tour={body:'Adds demo modes, regenerated demo video. Demonstrates the live red → blue → green. The tour injects events.',
    md:'![Panel blue](docs/ui.png) scripted UI tour red → blue → green <a href="clip.mp4">demo</a> [Watch the 12-second demo](clip.mp4)',
    work:{...edition,filename:'clip.mp4'},content:'脚本模拟操作，切到 blue'};
  assert.equal(await run(tour),'recorded-tour');
  for(const edit of [{content:'切到 blue'},{old:true},{md:tour.md.replace('blue →','yellow →')},{body:tour.body.replace('demo video','guide')},
    {work:{...edition,filename:'old.mp4'}},{cover:{...still,status:'modified'}},{video:{url:root}}])
    await assert.rejects(run({...tour,...edit}));
});
test('fixed demo provider DNS refusal never passes or retries in this run, only the exact direct provider waits',async()=>{
  const {networkHold,probeWithRetry}=await import('../verify-content.mjs');
  for(const provider of ['api.github.com','raw.githubusercontent.com']){
    let denied=0;
    const fake=async url=>{
      if(new URL(url).hostname!==provider)return {url,status:200,headers:{'content-type':'text/plain'},bytes:Buffer.from(license)};
      denied++;
      throw Object.assign(Error('DNS 指向非公网地址'),{code:'AIVA_DNS_REFUSED',direct:true,lookupHost:provider});
    };
    let failure;
    await assert.rejects(checkOpenDemo(base,async()=>({text:img}),fake),e=>{
      failure=e.demoProbe;
      return e.message.includes(provider)&&failure?.result==='dns-refused'&&failure.provider===provider;
    });
    assert.equal(denied,1);
    const start=Date.now(),hold=networkHold([failure]);
    assert.ok(hold.temporary&&hold.retryAt>=start+30*60000);
    let probes=0;
    await probeWithRetry('same',async()=>{probes++;return failure},()=>assert.fail('no retry allowed'));
    assert.equal(probes,1);
  }
  const fields={code:'AIVA_DNS_REFUSED',direct:true,lookupHost:'raw.githubusercontent.com'};
  for(const change of [{direct:false},{lookupHost:'api.github.com'},{lookupHost:'elsewhere.invalid'},{code:'other'}]){
    await assert.rejects(checkOpenDemo(base,async()=>({text:img}),async()=>{
      throw Object.assign(Error('DNS 指向非公网地址'),fields,change);
    }),e=>!e.demoProbe);
  }
  assert.deepEqual(networkHold([{result:'dns-refused',provider:'elsewhere.invalid'}]),{});
});
test('secondary demo outages defer only transient probes, never an invalid license, denied URL or broken proof',async()=>{
  const run=fn=>checkOpenDemo(base,async()=>({text:img}),fn);
  for(const status of [429,502,503,504]){
    await assert.rejects(run(async()=>({status,headers:{'retry-after':'3600'}})),
      e=>e.demoProbe?.status===status && e.demoProbe.retryAt>Date.now()+3500000);
  }
  for(const code of ['ABORT_ERR','ETIMEDOUT','ECONNRESET'])
    await assert.rejects(run(async()=>{throw Object.assign(Error('request interrupted'),{code})}),e=>e.demoProbe?.result==='timeout');
  await assert.rejects(run(async()=>{throw new DOMException('aborted','AbortError')}),e=>e.demoProbe?.result==='timeout');
  for(const status of [200,403,404])await assert.rejects(run(async url=>({url,status,bytes:Buffer.from('wrong'),
    headers:{'content-type':'text/plain'}})),e=>!e.demoProbe);
  await assert.rejects(run(async()=>{throw Error('bad URL')}),e=>!e.demoProbe);
});
test('同版录制样片需同日附件摘要、同版操作页、播放器、视频报告和源文件同时吻合',async()=>{
  const digest='f'.repeat(64),source=root+'assets/example.mp4',report=root+'assets/example.report.json';
  const watch=root+'app/render.html';
  const a={name:'example.mp4',state:'uploaded',browser_download_url:url.replace('/tag/','/download/')+'/example.mp4',
    created_at:when,updated_at:when,digest:'sha256:'+digest,content_type:'video/mp4',size:45000};
  const body='Live demo: '+root+'\nexample.mp4 | example render | '+digest;
  const md=img+'Live demo '+root+' render the example at \x60app/render.html\x60';
  const video={file:'example.mp4',bytes:a.size,frames:240,duration:8,fps:30,sha256:digest};
  function run({assetChange={},text=body,readme=md,change={},version='1',clips=[source],links=[source,report],
    type='video/mp4',size=a.size,date=when,target=watch}={}){
    const x={...base,eventSourceUrl:target,video:{url:target},verifiedSources:[...base.verifiedSources,target]};
    const request=async(u,k,opt)=>{
      let data,mime='application/json';
      if(k==='video'){assert.equal(opt.method,'HEAD');mime=u===source?type:'video/mp4'}
      else if(k==='text'){data=license;mime='text/plain'}
      else if(u===report)data={tool:{version},generatedAt:when,output:{video:{...video,...change}}};
      else if(u.includes('/releases/tags/'))data={...rel,body:text,assets:[{...a,...assetChange}]};
      else if(u.includes('/commits?'))data=[{commit:{committer:{date}}}];
      else if(u.includes('/git/ref/'))data={object:{type:'commit',sha}};
      else throw Error('unexpected request '+u);
      return {url:u,status:200,headers:{'content-type':mime,'content-length':String(u===source?size:a.size)},
        bytes:Buffer.from(k==='text'?data:JSON.stringify(data||{}))};
    };
    return checkOpenDemo(x,async u=>u===watch?{player:true,clips,links}:{text:readme},request);
  }
  assert.equal(await run(),'reported-film');
  for(const changes of [{target:'https://other.github.io/instrument/app/render.html'}, {change:{sha256:'a'.repeat(64)}},
    {change:{frames:239}},{version:'2'},{type:'application/octet-stream'},{links:[source]},{clips:[]},{size:45999},
    {assetChange:{digest:'sha256:'+'a'.repeat(64)}},{date:'2026-12-01T00:00:00Z'},{assetChange:{created_at:'2026-11-01T00:00:00Z'}},
    {readme:md.replace('app/render','elsewhere')},{text:body+' coming soon'}])await assert.rejects(run(changes));
});
test('generic download headers require an exact, full publisher tree match and never establish playability',async()=>{
  const path='docs/clip.mp4',row={path,sha:'b'.repeat(40),type:'blob',mode:'100644',size:6800000};
  const run=(change={},file={},mime='application/octet-stream',target=path)=>sourceFilmSize('author/instrument',sha,target,async(u,kind,opt)=>{
    if(kind==='video'){
      assert.equal(u,raw+path);assert.equal(opt.method,'HEAD');
      return {url:u,status:200,headers:{'content-length':String(row.size),'content-type':mime}};
    }
    assert.equal(u,'https://api.github.com/repos/author/instrument/git/trees/'+sha+'?recursive=1');
    return {url:u,status:200,headers:{'content-type':'application/json'},
      bytes:Buffer.from(JSON.stringify({sha,truncated:false,tree:[{...row,...file}],...change}))};
  });
  assert.equal(await run(),row.size);
  for(const h of [{truncated:true},{sha:'b'.repeat(40)},{tree:[row,row]},{tree:[]}])assert.equal(await run(h),undefined);
  for(const f of [{type:'tree'},{mode:'120000'},{size:10201},{path:'demo.mp4'},{sha:'not-a-hash'}])assert.equal(await run({},f),undefined);
  assert.equal(await run({},{} , 'text/html'),undefined);
  assert.equal(await run({},{} , 'video/mp4','../clip.mp4'),undefined);
});
test('a first demonstration of a source preview must disclose simulation, match the tag, and stay a still',async()=>{
  const body='Hold the key to open the panel. [Watch the 41-second demo](https://github.com/author/instrument/blob/v1/docs/demo.mp4) Recorded with replayed touches.';
  const md='<a href="docs/demo.mp4">In the clip, tapping the panel types the numbers.</a>';
  const r={prerelease:true,name:'v1 source preview',body};
  const x={title:'源码预览版技术演示',lead:'发布输入面板',content:'使用回放触控，画面仅作演示。'};
  assert.equal(await check({md,r,x,n:3}),'release-film');
  const revised=body.replace('Watch the 41-second demo','Full\u00a0demo\u00a0·\u00a041s');
  assert.equal(await check({md,r:{...r,body:revised},x,n:3}),'release-film');
  await assert.rejects(check({md,r:{...r,body:revised.replace('v1','main')},x,n:3}));
  for(const change of [{date:'2026-12-13T20:00:00Z'},{date:'2026-12-16T00:00:00Z'},{mime:'audio/mp4'},{n:6},{rev:'b'.repeat(40)},
     {x:{...x,title:'正式版'}},{x:{...x,video:{url}}},{x:{...x,content:'它的操作很快'}},{r:{...r,body:body.replace('v1','v2')}},
     {r:{...r,body:body.replace('replayed','actual')}},{r:{...r,name:'coming soon'}},{md:'An image gallery.'}])
    await assert.rejects(check({md,r,x,...change}));
});
test('localized walkthrough requires a live matching publisher player and same-day source file',async()=>{
  const id='01234567-abcd-4321-9876-123456789abc';
  const event='https://github.com/author/instrument/blob/'+sha+'/README.zh-CN.md';
  const src='https://private-user-images.githubusercontent.com/12/42-'+id+'.mp4';
  const md='[中文](README.zh-CN.md) Video Walkthrough. Subtitles generated live via the editor.';
  const localized='https://github.com/user-attachments/assets/'+id+'\n[直接打开 MP4](docs/video.mp4) 现场生成配音并导出字幕。';
  const x={eventSourceUrl:event,video:{url:event},verifiedSources:[...base.verifiedSources,event,raw+'README.zh-CN.md']};
  const embedded={player:true,links:[src]};
  const r={body:'First release'};
  assert.equal(await check({md,r,x,embedded,localized,n:2}),'localized-film');
  for(const change of [{x:{...x,eventSourceUrl:url}},{date:'2026-12-13T21:00:00Z'},{size:'120001'},
    {embedded:{player:false,links:[src]}},{embedded:{player:true,links:[src.replace('1234','6789')]}},
    {embedded:{player:true,links:[src.replace('.com/','.com.invalid/')]}},{mime:'text/html'},{localized:localized.replace('docs/','../')},{md:'Just a gallery'}])
    await assert.rejects(check({md,r,x,embedded,localized,...change}));
});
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
test('signed manifest does not infer a demonstration from a download alone',async()=>{
  const html={state:'uploaded',size:120000,name:'scene.html',browser_download_url:asset,
    content_type:'text/html; charset=utf-8',created_at:when,updated_at:when,digest:'sha256:'+'2'.repeat(64)};
  const video={...html,name:'scene.mp4',browser_download_url:asset.replace('.html','.mp4'),content_type:'video/mp4'};
  const md='In this demo of synthetic tones, hear the pitch in playback.';
  const body='Open the interactive example **scene.html**. Compare the generated tones and listen for the change in pitch.';
  const r={assets:[html],body};
  assert.equal(await check({r,md}),'interactive');
  for(const patch of [{digest:undefined},{content_type:'application/zip'},{updated_at:'2026-12-11T10:00:00Z'},
    {created_at:'2025-12-14T20:00:00Z'},{browser_download_url:asset+'?x'}, {state:'pending'}, {size:50}])
    await assert.rejects(check({md,r:{...r,assets:[{...html,...patch}]}}));
  await assert.rejects(check({md,r:{...r,body:body.replace('scene','myscene')}}));
  await assert.rejects(check({md:'Demo forthcoming.',r}));
  const example={r:{assets:[html,video],body:'In the recorded demo, 36 characters fit. Open scene.html offline to test, watch scene.mp4.'},
    md:'Example: Press the key. With 36 characters, the text fits.'};
  assert.equal(await check(example),'interactive');
  await assert.rejects(check({...example,md:example.md.replace('36','35')}));
  const clip={r:{assets:[video],body:'Turn an image into an animated file. The attached scene.mp4 is a 52-second walkthrough.'},
    md:'Watch the 52-second demo and see presets. [video](demo/scene.mp4)'};
  assert.equal(await check(clip),'attachment');
  for(const patch of [{md:clip.md.replace('52','23')},{md:clip.md.replace('demo/','../')},{mime:'text/html'},
    {date:'2026-12-10T20:00:00Z'},{n:2},{x:{video:{url}}},{r:{...clip.r,assets:[{...video,size:130000}]}}])
    await assert.rejects(check({...clip,...patch}));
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
test('first public sample exports need all authors, matching output, media, same-day proof and release checksum',async()=>{
  const marks='<img src="docs/demo.gif" alt="Loading sample data, editing the list and exporting to PDF">' +
    '\n![Export to a PDF](docs/ui.png)\n![Sample input data](docs/sample.png)\nAll screenshots use sample data.';
  const both=license.replace('Permission','Copyright (c) 2025 Other team\nPermission');
  const x={content:'示例数据导出 PDF',imageCredit:'© 2026 Author，© 2025 Other team，MIT'};
  const digest='e'.repeat(64);
  const pkg={name:'tool-v1.dmg',size:15000,digest:'sha256:'+digest,state:'uploaded',created_at:when,updated_at:when,
    browser_download_url:url.replace('tag','download')+'/tool-v1.dmg'};
  const r={body:'First public release. tool-v1.dmg '+digest,assets:[pkg]};
  const run=(opts={})=>check({md:marks,x,r,terms:both,...opts});
  assert.equal(await run(),'recorded-export');
  for(const opts of [{x:{...x,imageCredit:'© 2026 Author，MIT'}},{terms:both+'\nCopyright (c) Additional author'},
    {r:{...r,body:r.body.replace(digest,'f'.repeat(64))}},{r:{...r,body:r.body.replace('First public','Next')}},
    {md:marks.replace('sample.png','ui.png')},{md:marks.replace('Export to a PDF','A PDF logo')},
    {md:marks.replace('editing','showing')},{x:{...x,video:{url:root}}},{x:{...x,content:'导出 PDF'}},
    {date:'2026-12-10T04:00:00Z'},{mime:'text/html'},{n:2},{rev:'0'.repeat(40)}])await assert.rejects(run(opts));
});
test('an editable offline example needs actual embedded demo rows, a named archive and matching draft',async()=>{
  const text='![虚构记录示例](docs/ui.png)\n[预览](examples/demo.html) 修改草稿，跳过，导出，均为虚构。';
  const inner='<textarea></textarea><button>跳过</button><button>导出</button>'+
    '<script type="application/json">{"demo":true,"items":[{"author":"station","draft":"第二站发车时间"},{}]}</script>'+
    '<script>throw Error("never execute"); a.addEventListener("input",f); b.addEventListener("click",f);'+
    'const url=URL.createObjectURL(new Blob([json]));link.download="file.json";</script>';
  const copy='样例是虚构的，station 的草稿写着「第二站发车时间」，可以跳过或导出 JSON，不会发布。';
  const notes='解压 tool-v1.zip 后打开 examples/demo.html，使用虚构数据，无需登录。';
  const archive={name:'tool-v1.zip',content_type:'application/zip',size:30000,digest:'sha256:'+'a'.repeat(64),
    state:'uploaded',created_at:when,updated_at:when,browser_download_url:url.replace('tag','download')+'/tool-v1.zip'};
  const run=({content=copy,body=inner,md=text,description=notes,zip=archive,old=false,video}={})=>checkOpenDemo(
    {...base,content,video},async()=>({text:md}),async(u,k)=>{
      const res=(s,ct='text/plain')=>({status:200,url:u,bytes:Buffer.from(s),headers:{'content-type':ct}});
      if(k==='text')return res(u===raw+'LICENSE'?license:body);
      const data=u.includes('/releases/tags/')?{...rel,body:description,assets:[zip]}:u.includes('/git/ref/')?
        {object:{type:'commit',sha}}:[{sha,commit:{committer:{date:old&&u.includes('.html')?'2026-11-02T10:00:00Z':when}}}];
      return res(JSON.stringify(data),'application/json');
    });
  assert.equal(await run(),'interactive-snapshot');
  for(const opts of [{content:copy.replace('第二站','第三站')},{content:copy.replace('不会发布','已发布')},
    {body:inner.replace('true','false')},{body:inner.replace('createObjectURL','print')},{body:inner+'<script src="external.js"></script>'},
    {md:text.replace('虚构记录','图片')},{description:notes.replace('无需登录','需要登录')},{zip:{...archive,digest:null}},
    {body:inner.replace('跳过','购买')},{body:inner.replace('station','driver')},{old:true},{video:{url:root}}])await assert.rejects(run(opts));
});
test('animation needs action and result, and cannot pass for video',async()=>{
  assert.equal(await check({md:gif}),'animation');
  assert.equal(recording(gif.replace('Clicking','Showing'),'author/instrument'),undefined);
  await assert.rejects(check({md:gif,x:{video:{url:root}}}));
  await assert.rejects(check({md:gif,n:2}));
  await assert.rejects(check({md:gif,rev:'2'.repeat(40)}));
});
const item={full_name:'author/instrument',default_branch:'main',license:{spdx_id:'MIT'},pushed_at:when};
test('scan needs a recent publisher recording before surfacing a source demonstration',async()=>{
  const run=async (published=when,mime='video/mp4',sim='replayed touches')=>scanDemos('2026-12-15',{},async (u,kind)=>{
    const body='Hold a key and return to the pointer. [Watch the 41-second demo](https://github.com/author/instrument/blob/v1/docs/demo.mp4) Recorded with '+sim;
    let data='',ct='text/plain',status=200;
    if(kind==='json'){
      ct='application/json';
      if(u.includes('/releases/latest'))status=404;
      else if(u.includes('/releases?'))data=JSON.stringify([{...rel,prerelease:true,name:'source preview',body}]);
      else if(u.includes('/commits?'))data=JSON.stringify([{commit:{committer:{date:published}}}]);
      else data=JSON.stringify(u.includes('/search/')?{items:[item]}:{object:{type:'commit',sha}});
    }else if(kind==='image')ct='image/png';
    else if(kind==='video')ct=mime;
    else data=u.endsWith('README.md')?img+'<a href="docs/demo.mp4">Demo. In the clip, tapping a key enters a number.</a>':license;
    return {url:u,status,headers:{'content-type':ct,'content-length':'15000'},bytes:Buffer.from(data)};
  });
  const [lead]=(await run()).candidates;
  assert.equal(lead.type,'release-film');
  assert.equal(lead.replayedInput,true);
  assert.equal(lead.player,undefined);
  assert.equal((await run('2026-12-14T00:00:00Z')).candidates.length,0);
  assert.equal((await run(when,'video/webm')).candidates.length,0);
  assert.equal((await run(when,'video/mp4','planned')).candidates.length,0);
});
test('discovery alternates freshly created projects and recent updates without equating either to a launch',async()=>{
  const queries=[];
  const search=async u=>{
    queries.push(new URL(u).searchParams.get('q'));
    return {url:u,status:200,headers:{'content-type':'application/json'},bytes:Buffer.from('{"items":[]}')};
  };
  for(let i=0;i<8;i++)await scanDemos('2026-12-15',{},search,7200000*i);
  assert.equal(queries.length,16);
  assert.ok(queries.some(q=>q.includes('offline demo')));
  assert.ok(queries.some(q=>q.includes('demo.html')));
  assert.ok(queries.some(q=>q.includes('pushed:>=')));
  assert.ok(queries.some(q=>q.includes('created:>=')&&!q.includes('stars:')));
  assert.ok(queries.some(q=>q.includes('演示视频')));
  assert.ok(queries.some(q=>q.includes('pushed:>=')&&q.includes('真机演示')&&q.includes('字幕')));
  assert.ok(queries.every(q=>q.includes('license:mit')&&q.includes('is:public')));
});
test('rotate two searches fairly under the public budget and recheck late releases without a push',async()=>{
  const data=(url,obj,status=200)=>({status,url,headers:{'content-type':'application/json'},bytes:Buffer.from(JSON.stringify(obj))});
  const start=7200000*10,seen=[],first=Array.from({length:50},(_,i)=>({...item,full_name:'first/tool'+i}));
  let late=false,queries=0;
  const get=async(url,kind)=>{
    if(url.includes('/search/'))return data(url,{items:++queries%2===0?[first[0],item]:first});
    if(kind==='text'&&url.endsWith('README.md')){
      seen.push(url);
      return {url,status:200,headers:{'content-type':'text/plain'},bytes:Buffer.from(img+'Example: Drag the slider.')};
    }
    if(url.includes('/releases/latest'))return late&&url.includes(item.full_name)?data(url,rel):data(url,{},404);
    if(kind==='image')return {status:200,url,headers:{'content-type':'image/png','content-length':'12345'}};
    if(kind==='json')return data(url,{object:{type:'commit',sha}});
    return {status:200,url,headers:{'content-type':'text/plain'},bytes:Buffer.from(license)};
  };
  const before=await scanDemos('2026-12-15',{},get,start);
  assert.equal(before.searches.length,2);
  assert.ok(before.apiCalls<=24&&before.examined<=21);
  assert.equal(new Set(seen).size,seen.length);
  assert.equal(seen.filter(u=>u.includes(item.full_name)).length,1);
  assert.ok(seen.findIndex(u=>u.includes(item.full_name))<4);
  assert.equal(before.candidates.length,0);
  late=true;
  const after=await scanDemos('2026-12-15',before,get,start+6*3600000);
  assert.equal(after.candidates.length,1);
  assert.equal(after.inspected.filter(p=>p.name===item.full_name).length,1);
  assert.equal(after.candidates[0].url,rel.html_url);
  assert.ok(after.apiCalls<=24&&after.examined<=21);
});
test('a failed companion search keeps the other lane, a denied request ends all collection',async()=>{
  let n=0;
  const one=await scanDemos('2026-12-15',{},async u=>({status:++n===2?503:200,url:u,headers:{'content-type':'application/json'},bytes:Buffer.from('{"items":[]}')}));
  assert.equal(one.status,'partial');
  assert.equal(one.searches.length,2);
  assert.equal(one.searches[1].unavailable,true);
  const stopped=await scanDemos('2026-12-15',{},async url=>({url,status:403,headers:{}}));
  assert.equal(stopped.status,'http-403');
  assert.equal(stopped.apiCalls,1);
});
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
test('only a submitted event or same revision and player leaves the discovery queue',async()=>{
  const {recentSubmissions}=await import('../global-scan.mjs');
  const fs=await import('node:fs/promises');
  const os=await import('node:os');
  const path=await import('node:path');
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'aiva-submitted-'));
  const put=async(day,id,x)=>{
    await fs.mkdir(path.join(root,day),{recursive:true});
    await fs.writeFile(path.join(root,day,id+'.json'),JSON.stringify({id,...x}));
  };
  try{
    const player='https://example.org/film',shop='https://example.org/shop',catalogue='https://example.org/list';
    await put('2026-12-14','one',{channel:'flash',sourceUrl:url,imageSourceUrl:raw+'a.png',eventSourceUrl:player});
    await put('2026-12-16','two',{channel:'product',sourceUrl:shop,priceSourceUrl:catalogue,purchaseLinks:[{url:shop+'/cn'}]});
    await put('2026-12-12','old',{channel:'flash',sourceUrl:url+'b'});
    await put('2026-12-15','other',{channel:'intel',sourceUrl:url+'b'});
    await put('2026-12-15','wrong',{channel:'flash',id:'else',sourceUrl:url+'b'});
    const known=await recentSubmissions('2026-12-15',root);
    assert.deepEqual([...known.product],[shop,shop+'/cn']);
    const repeat={published:'2026-12-14',url,player,readme:raw+'README.md'};
    const leads=[repeat,{...repeat,url:url+'a'},{...repeat,url:url+'b',player:player+'/different'},
      {...repeat,url:url+'c',readme:raw.replace(sha,'b'.repeat(40))+'README.md'}];
    const result=await scanDemos('2026-12-15',{candidates:leads},async()=>({status:429}),Date.now(),known);
    assert.equal(result.alreadySubmitted,2);
    assert.deepEqual(result.candidates,leads.slice(2));
  }finally{await fs.rm(root,{recursive:true,force:true})}
});
test('a browser walkthrough requires a verified export, matching files and consecutive controls',async()=>{
  const {packagedDemo,verifyPackage}=await import('../demo-package.mjs');
  const published=(name,type)=>({name,state:'uploaded',created_at:when,updated_at:when,
    size:53983,digest:'sha256:'+sha.padEnd(64,'a'),content_type:type,
    browser_download_url:url.replace('/tag/','/download/')+'/'+name});
  const dist=published('demo-browser.zip','application/zip');
  const r={...rel,body:'First public release. Download demo-browser.zip and SHA256SUMS.txt. Walkthrough: docs/tour.html. Import, undo and PNG export verified.',
    assets:[dist,published('SHA256SUMS.txt','text/plain')]};
  const md='[Walkthrough](docs/tour.html) [input](files/before.svg) [actual export](files/finish.png)';
  const prove=(m=md,f=dist)=>packagedDemo({...r,assets:[f,r.assets[1]]},m,'files/finish.png',beijing);
  const proof=prove();
  assert.equal(proof.type,'worked-export');
  assert.equal(prove(md.replace('before.svg','../before.svg')),undefined);
  assert.equal(prove(md,{...dist,digest:''}),undefined);
  assert.equal(prove(md,{...dist,updated_at:'2026-12-05T00:00:00Z'}),undefined);
  assert.equal(prove(md,{...dist,browser_download_url:'https://elsewhere.test/demo-browser.zip'}),undefined);
  const html='<button data-step="0">导入</button><button data-step="1">编辑</button><button data-step="2">导出</button> 真实导出 "before.svg" "finish.png"';
  const run=(body=html,input='<svg/>',draft={},history=true)=>verifyPackage({...base,content:'图解中导入和导出',...draft},
    proof,'files/finish.png',async p=>p===proof.path?body:input,async()=>history);
  assert.equal(await run(),proof.type);
  await assert.rejects(run(html.replace('"1"','"3"')),/连续/);
  await assert.rejects(run(html.replace('finish.png','other.png')),/连续/);
  await assert.rejects(run(html,'<svg><image href="file"/></svg>'),/独立原图/);
  await assert.rejects(run(html,undefined,{video:{}}),/视频/);
  await assert.rejects(run(html,undefined,{},false),/首次/);
});
test('offline simulator ties the controls and before/after values to the signed release',async()=>{
  const {packagedDemo,verifyPackage}=await import('../demo-package.mjs');
  const file='docs/result.png',html={...rel.assets[0],content_type:'text/html',size:54356,
    digest:'sha256:'+'f'.repeat(64),created_at:when,updated_at:when};
  const r={...rel,body:'scene.html 交互演示，点「模拟换号」从 A2 变为 C8。',assets:[html]};
  const md='[下载]('+asset+') [预览](app/preview.html) [data](app/demo-data.js) 模拟「模拟换号」 A2 到 C8 ![C8](docs/result.png)';
  const proof=packagedDemo(r,md,file,beijing);
  assert.equal(proof.type,'offline-sample');
  assert.equal(packagedDemo({...r,prerelease:true},md,file,beijing),undefined);
  assert.equal(packagedDemo(r,md.replace('到 C8','到 C4'),file,beijing),undefined);
  const run=(sample,content='模拟换号 A2 到 C8',ui='<button>模拟换号</button>')=>
    verifyPackage({...base,content},proof,file,async path=>path===proof.sample?sample:ui,async()=>true);
  assert.equal(await run('模拟换号 A2 C8'),proof.type);
  await assert.rejects(run('模拟换号 A2 C9'),/示例数据/);
  await assert.rejects(run('模拟换号 A2 C8','模拟换号 A2 C6'),/示例数据/);
  await assert.rejects(run('模拟换号 A2 C8',undefined,'<!-- <button>模拟换号</button> -->'),/示例数据/);
});
test('localized player needs original tag, captions, both digests, selector, live clip and simulation disclosure',async()=>{
  const {captionedPair,verifyPair}=await import('../demo-package.mjs');
  const zh=root+'?lang=zh-CN',en=root+'?lang=en';
  const video=(suffix,ch)=>({name:'Demo-'+suffix+'.mp4',content_type:'video/mp4',state:'uploaded',created_at:when,updated_at:when,
    size:435789,digest:'sha256:'+ch.repeat(64),browser_download_url:url.replace('/tag/','/download/')+'/Demo-'+suffix+'.mp4'});
  const a=video('en','a'),b=video('zh-CN','b');
  const r={...rel,body:'[Watch the 60-second demo]('+en+') [中文字幕]('+zh+'). Fictional account with captions.',assets:[a,b]};
  const docs=en+' Simulated AI responses. [Download]('+a.browser_download_url+')';
  const proof=captionedPair(r,'author/instrument',docs,beijing);
  assert.equal(proof.zh,zh);
  assert.equal(captionedPair({...r,assets:[a]},'author/instrument',docs,beijing),undefined);
  assert.equal(captionedPair({...r,body:r.body.replace(zh,'https://other.test/')},'author/instrument',docs,beijing),undefined);
  assert.equal(captionedPair({...r,assets:[a,{...b,digest:a.digest}]},'author/instrument',docs,beijing),undefined);
  const text=zh+' [下载]('+b.browser_download_url+')';
  const digest=[a,b].map(i=>i.digest.slice(7)+'  '+i.name).join('\n');
  const code="const flag = new URLSearchParams(location.search).get('lang') === 'zh-CN'; const lang = flag ? 'zh-CN' : 'en'; const base = 'Demo-' + lang; player.src = base + '.mp4'; selectVideo();";
  const player={player:true,clips:[root+a.name],links:[zh,a.browser_download_url]};
  const run=({media=b.size,sums=digest,js=code,info=player,copy='虚构账户和模拟 AI 回复',format='video/mp4',target=zh}={})=>
    verifyPair({...base,video:{url:target},content:copy},proof,text,sums,code,info,async(u,kind,options)=>{
      if(kind==='video'){
        assert.equal(u,root+b.name);assert.equal(options.method,'HEAD');
        return {status:200,url:u,headers:{'content-length':String(media),'content-type':format}};
      }
      const script=u===root+'player.js?v=4';
      return {url:u,status:200,headers:{'content-type':script?'application/javascript':'text/html'},
        bytes:Buffer.from(script?js:'<script src="player.js?v=4"></script><video controls></video>')};
    });
  assert.equal((await run()).url,zh);
  await assert.rejects(run({media:b.size+4}),/字节/);
  await assert.rejects(run({format:'application/octet-stream'}),/中文影片/);
  await assert.rejects(run({sums:digest.replace('bbb','baa')}),/摘要/);
  await assert.rejects(run({copy:'真实账号'}),/模拟/);
  await assert.rejects(run({js:'another.js'}),/切换/);
  await assert.rejects(run({target:en}),/双语/);
  await assert.rejects(run({info:{...player,clips:[]}}),/双语/);
});
test('discovery switches only on interruption, reading exact publisher text with a Git blob checksum',async()=>{
  const run=async (mutation={},mode='timeout')=>{
    const calls=[];
    const request=async (u,kind)=>{
      const json=value=>({url:u,status:200,headers:{'content-type':'application/json'},bytes:Buffer.from(JSON.stringify(value))});
      if(u.includes('/search/'))return json({items:[item,item]});
      if(kind==='text'){
        if(mode==='blocked')return {url:u,status:403,headers:{}};
        if(mode==='missing')return {url:u,status:404,headers:{}};
        throw Object.assign(Error('connection closed'),{code:'ECONNRESET'});
      }
      calls.push(u);
      const body=Buffer.from('Non-demo project');
      return json({type:'file',path:'README.md',size:body.length,encoding:'base64',content:body.toString('base64'),
        sha:createHash('sha1').update('blob '+body.length+'\0').update(body).digest('hex'),
        download_url:'https://raw.githubusercontent.com/author/instrument/main/README.md',...mutation});
    };
    return [await scanDemos('2026-12-15',{},request),calls];
  };
  const [good,calls]=await run();
  assert.equal(good.readme,1);
  assert.equal(good.transportErrors,1);
  assert.equal(good.apiTexts,1);
  assert.equal(good.status,'partial');
  assert.deepEqual(calls,['https://api.github.com/repos/author/instrument/contents/README.md?ref=main']);
  for(const changed of [{type:'symlink'},{size:99},{path:'other'},{sha:'0'.repeat(40)},
    {download_url:'https://raw.githubusercontent.com/author/instrument/other/README.md'}]){
    const [bad]=await run(changed);
    assert.equal(bad.readme,0);
    assert.equal(bad.status,'no-readable-docs');
  }
  for(const mode of ['blocked','missing']){
    const [stopped,extra]=await run({},mode);
    assert.equal(stopped.status,mode==='blocked'?'http-403':'no-readable-docs');
    assert.equal(extra.length,0);
  }
});
test('a raw transport failure cannot exceed the shared 24-call discovery limit',async()=>{
  let json=0,timeouts=0;
  const result=await scanDemos('2026-12-15',{},async(url,kind)=>{
    if(kind==='text'){timeouts++;throw Object.assign(Error('timeout'),{name:'AbortError'})}
    json++;
    const projects=Array.from({length:40},(_,i)=>({...item,full_name:'maker/demo'+i}));
    return {status:200,url,headers:{'content-type':'application/json'},bytes:Buffer.from(JSON.stringify({items:projects}))};
  });
  assert.equal(timeouts,2);
  assert.ok(json<=24&&result.apiCalls===json&&result.examined<=21);
  assert.equal(result.status,'no-readable-docs');
});
