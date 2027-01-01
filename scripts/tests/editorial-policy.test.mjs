import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { assertEditorial, assertReceipt, editorialFields, signalsFor, completedShowcase } from '../editorial-policy.mjs';
import { checkDraft } from '../stage-reserve.mjs';
import { sources,networkHold } from '../verify-content.mjs';

const day = '2026-12-14', old = '2026-12-13';
const cfg = {editorialPolicy:{activeFrom:day}};
test('软件发布实作记录须同时有正式版本、具体演示记录与已完成的输出，排除单独更新或预告',()=>{
  const contents=['正式版1.0をオープンソースで公開しました。','デモ：サンプルを構築する','デモの記録から','設定の生成を完了させました。'];
  assert.ok(completedShowcase(contents.join(' ')));
  for(const skip of contents)assert.ok(!completedShowcase(contents.filter(c=>c!==skip).join(' ')));
  for(const suffix of ['デモは実施予定','延期したデモは開催予定','デモを開催します','予告編'])
    assert.ok(!completedShowcase(contents.join(' ')+suffix));
});
const price = 'https://store.fixture.cn/buy/ax12', official = 'https://maker.fixture.org/products/ax12';
const event = 'https://maker.fixture.org/events/winter', watch = 'https://www.youtube.com/watch?v=abcdefghijk';
const press = 'https://journal.fixture.net/ax12', review = 'https://reports.fixture.cn/ax12';
const product = () => ({
  kind:'product', line:'科技', channel:'product', name:'AX-12 便携光谱仪', category:'光谱分析仪', model:'AX-12',
  occurredAt:old, priceSourceUrl:official, sourceUrl:official, imageLicenseUrl:'https://maker.fixture.org/press/terms',
  verifiedSources:[official,press,review,price], smartFeature:'借助本地识别模型自动判断样品类型', smartSourceUrl:official,
  chinaPrice:{value:1299,currency:'CNY',type:'在售价',checkedOn:old,sourceUrl:price},
  purchaseLinks:[{name:'官方商城',market:'中国大陆',url:price}],
});
const flash = () => ({
  kind:'flash', channel:'flash', title:'研究团队现场演示新型光谱分析技术', lead:'现场完成识别演示',
  line:'资讯', launch:true, occurredAt:old, eventName:'光谱仪技术演示会', eventSourceUrl:event,
  sourceUrl:event, verifiedSources:[event,watch], video:{url:watch,title:'光谱仪操作演示',source:'研发团队',occurredAt:old},
});
const validate = draft => assertEditorial(draft,day,cfg);
test('交互演示须明确已经发布，有活动名、链接或未来安排均不足',()=>{
  const x={...flash(),title:'逐项选择表格变更',eventName:'表格软件公开演示',video:undefined};
  for(const lead of ['发布者公开了这一版的离线交互演示。','开发者已发布软件的交互式演示，附有样例。'])
    validate({...x,lead});
  for(const lead of ['下周将发布交互演示。','尚未公开离线交互演示。','报名参加演示。','公开了交互演示预告。',
    '公布了开发计划，包含交互演示。','宣传稿称已公开交互演示，实际是预告。'])
    assert.throws(()=>validate({...x,lead}),/快讯/);
});
test('正式发布版本加实例操作须匹配演示名称、版本号与固定说明',()=>{
  const sourceUrl='https://github.com/example/test/releases/tag/v0.4.0';
  const doc='https://raw.githubusercontent.com/example/test/'+'a'.repeat(40)+'/README.md';
  const x={...flash(),title:'开发者演示跨会话用量核对',video:undefined,sourceUrl,
    lead:'开发者发布 Example v0.4.0，用两段模拟的会话演示如何继续统计用量。',
    eventName:'Example v0.4.0 用量核对软件公开演示',eventSourceUrl:sourceUrl,verifiedSources:[sourceUrl,doc]};
  validate(x);
  for(const change of [{eventName:'Example v0.4.01 软件公开演示'},{verifiedSources:[sourceUrl]},
    {verifiedSources:[sourceUrl,doc.replace('/test/','/other/')]},{lead:x.lead.replace('v0.4.0','v0.3.9')},
    {lead:x.lead.replace('发布','尚未发布')},{lead:x.lead.replace('用','下周用')},
    {lead:'开发者发布 Example v0.4.0，有一份使用说明。'},{lead:'一份计划用两段会话演示如何统计用量。'}])
    assert.throws(()=>validate({...x,...change}),/快讯/);
});
const probe = (draft,overrides={}) => sources(draft,{policyDay:day,policyConfig:cfg,newProduct:draft.channel==='product',
  probeSource:async u=>{
    if(overrides[u.href]?.result)return {...overrides[u.href],finalUrl:u.href};
    const text = overrides[u.href] ?? ({
      [official]:'AX-12 模型识别样品并自动分析光谱', [price]:'AX-12 中国大陆售价 1,299 元 加入购物车',
      [event]:'团队在技术演示会上现场演示了新设备', [watch]:'光谱仪技术演示回顾'
    })[u.href] ?? '其它独立证据';
    const html = overrides['html'+u.href] ?? (u.href===event?'<iframe src="https://www.youtube.com/embed/abcdefghijk"></iframe>':
      u.href===watch?'<video src="https://media.fixture.net/demo.mp4"></video>':'');
    return {result:text?'pass':'blocked',finalUrl:u.href,status:200,normalized:text+u.href,hash:u.href,signals:signalsFor(html,text,u.href)};
  }});
test('缺货商城仍显示购买按钮，仅放行可核实的同页在售库存和金额，附加链接同查',async()=>{
  const url='https://www.dfrobot.com.cn/goods-4040.html',other='https://mall.dfrobot.com.cn/goods-4041.html';
  const x=product(); x.verifiedSources.push(url);x.chinaPrice.sourceUrl=url;x.purchaseLinks[0].url=url;
  const text='AX-12 中国大陆 ￥1299.00 加入购物车 立即购买';
  const panel='<div class="goodsMes" data-price="1299.00" data-stock="2"></div>';
  const tag='<font id="ECS_SHOPPRICE">￥1299.00 </font>';
  const check=html=>probe(x,{[url]:text,['html'+url]:html});
  for(const state of ['2','有货','1'])assert.equal((await check(panel.replace('"2"','"'+state+'"')+tag)).pass,true);
  for(const bad of [tag,panel,panel+panel+tag,panel+tag+tag,panel.replace('1299','1200')+tag,
    '<!--'+panel+'-->'+tag,'<script>'+panel+'</script>'+tag,
    panel.replace('data-price','data-price="bad" data-price')+tag,
    panel+tag+'<meta name="keywords" content="DFR1234"><div>货号</div><div class="content2">DFR2345</div>',
    ...['0','-1','缺货','无货','预定','8-9','1件',''].map(s=>panel.replace('"2"','"'+s+'"')+tag)]){
    const r=await check(bad);
    assert.equal(r.pass,false);
    assert.match(r.reason,/库存/);
  }
  x.verifiedSources.push(other);x.purchaseLinks.push({name:'另一个选项',market:'中国大陆',url:other});
  const alt=await probe(x,{[url]:text,['html'+url]:panel+tag,[other]:text,['html'+other]:panel.replace('"2"','"0"')+tag});
  assert.equal(alt.pass,false);assert.match(alt.reason,/库存/);
});
test('已开放的交互演示须在原稿明确宣布并且能读到链接的实际样例操作区',async()=>{
  const x=flash(),demo='https://app.fixture.org/demo/';
  delete x.video;
  x.verifiedSources=[event,demo];
  const news='新しい公開デモを一般に公開いたしました。サンプルデータで実画面を操作体験。';
  const html='<a href="'+demo+'">demo</a>';
  const targets='<a href="/demo/edit/">Edit</a><a href="/demo/view/">View</a>';
  const info={[event]:news,['html'+event]:html,[demo]:'操作デモ 記録の編集と設定',['html'+demo]:targets};
  assert.equal((await probe(x,info)).pass,true);
  assert.equal((await probe(x,{...info,[demo]:'記録の編集と設定',['html'+demo]:'<title>公開デモ</title>'+targets})).pass,true);
  for(const edit of [{[event]:news+'公開予定'},{[event]:news.replace('いたしました','します')},{['html'+event]:''},
    {[demo]:'公開デモ 登録が必要'},{['html'+demo]:'<a href="https://ad.fixture.org/">外部</a>'}])
    assert.equal((await probe(x,{...info,...edit})).pass,false);
});
test('同页下载链接、注释、隐藏模板和无控件的媒体不算对应的原始播放器',()=>{
  const film='<video controls preload="none"><source src="assets/test.mp4"></video>';
  assert.deepEqual(signalsFor(film,'',event).clips,['https://maker.fixture.org/events/assets/test.mp4']);
  assert.deepEqual(signalsFor('<video controls src="../a.mp4"></video>','',event).clips,['https://maker.fixture.org/a.mp4']);
  for(const html of ['<!--'+film+'-->','<template>'+film+'</template>','<script>'+film+'</script>',
    '<a href="a.mp4">file</a>',film.replace(' controls',''),'<source src="a.mp4">'])assert.equal(signalsFor(html,'',event).clips,undefined);
});
test('仅来源超时或限流暂缓，未核实不能入库，拒绝、缺字段和错误明价仍拒稿',async()=>{
  const retryAt=Date.now()+90*60000;
  for(const url of [price,product().imageLicenseUrl,official]){
    for(const response of [{result:'timeout'},{result:'blocked',status:429,retryAt},{result:'http-error',status:503},{result:'network-error',reason:'read ECONNRESET'}]){
      const r=await probe(product(),{[url]:response});
      assert.equal(r.pass,false);
      assert.equal(r.temporary,true,JSON.stringify(r));
      if(response.retryAt)assert.equal(r.retryAt,retryAt);
      else assert.ok(r.retryAt>Date.now());
    }
    for(const response of [{result:'blocked',status:403},{result:'http-error',status:404},{result:'network-error',reason:'non-public IP'}]){
      const r=await probe(product(),{[url]:response});
      assert.equal(r.pass,false);
      assert.ok(!r.temporary);
    }
  }
  assert.deepEqual(networkHold([{result:'timeout'}],2),{});
  assert.deepEqual(networkHold([{result:'timeout'}],0),{});
  const r=await probe(product(),{[price]:'AX-12 中国大陆售价 1,299 美元', [press]:{result:'timeout'}});
  assert.equal(r.pass,false);
  assert.ok(!r.temporary);
});
test('以北京投递日启用，历史记录和其它栏目不追溯',()=>{
  const x = product(); delete x.smartFeature;
  assert.deepEqual(editorialFields(x,old,cfg),{});
  assert.doesNotThrow(()=>assertEditorial(x,old,cfg));
  assert.doesNotThrow(()=>assertEditorial({channel:'startup'},day,cfg));
  assert.doesNotThrow(()=>assertEditorial(x,day,{}));
  assert.throws(()=>validate(x),/智能能力/);
  assert.throws(()=>checkDraft({...x,id:'test-product'},day,cfg),/智能能力/);
  assert.throws(()=>checkDraft({...flash(),id:'test-flash',launch:false},day,cfg),/演示/);
  assert.deepEqual(Object.keys(editorialFields(product(),day,cfg)).sort(),['chinaPrice','purchaseLinks','smartFeature','smartSourceUrl','verifiedSources']);
  assert.deepEqual(Object.keys(editorialFields(flash(),day,cfg)).sort(),['eventName','eventSourceUrl','launch','verifiedSources','video']);
});
test('产品拒绝普通摄影、虚价、搜索、重复、不可核验和伪造市场',()=>{
  validate(product());
  for(const partial of [
    {category:'摄影镜头'}, {smartFeature:'人工智能智能智能超强智能产品'},
    {smartSourceUrl:watch}, {verifiedSources:[official,price]},
    ...[{value:0},{value:12.101},{currency:'JPY'},{type:'折算价'},{checkedOn:'2026-12-15'},{checkedOn:'2026-02-30'}]
      .map(p=>({chinaPrice:{...product().chinaPrice,...p}})),
    {purchaseLinks:[{...product().purchaseLinks[0],market:'日本'}]},
    {purchaseLinks:[...product().purchaseLinks,{...product().purchaseLinks[0],url:price+'?utm_source=ads'}]}
  ]) assert.throws(()=>validate({...product(),...partial}));
  for(const url of ['http://store.fixture.cn/item','https://127.0.0.1/item','https://localhost/item',
    'https://www.fixture.net/search?q=ax12','https://user@store.fixture.net/item','https://store.fixture.net/',
    'https://store.fixture.net/products','https://shop.fixture.net/product?redirect=https%3A%2F%2Fexample.org']){
    const p=product(); p.purchaseLinks[0].url=url; p.verifiedSources.push(url); assert.throws(()=>validate(p));
  }
});
test('原价格与独立来源仍须保留，实名型号、人民币实价和购买入口逐项实读',async()=>{
  const draft=product(), result=await probe(draft);
  assert.equal(result.pass,true,result.reason); assert.equal(result.distinctReadable,3);
  assert.ok(!JSON.stringify(result).includes('识别样品'));
  for (const failure of [{[official]:'普通 AX-12 产品说明书'},{[official]:'其他型号智能识别系统'},
    {[price]:'AX-12 人民币 1999 元 立即购买'},{[price]:'AX-12 JPY 1299 日元 立即购买'},
    {[price]:'AX-12 售价 1299 元 暂无购买链接'},{[price]:'AX-12 折算人民币 1299 元 立即购买'},
    {[price]:'AX-12 中国大陆预估售价 1299 元 加入购物车'}, {[price]:''},{[review]:''},{[draft.imageLicenseUrl]:''}])
    assert.equal((await probe(draft,failure)).pass,false,JSON.stringify(failure));
});
test('快讯拒绝预告、普通新闻和无关联视频，允许已发生的公开演示无视频',async()=>{
  const x=flash(); validate(x);
  const bare=flash(); delete bare.video; bare.verifiedSources=[event];
  assert.equal((await probe(bare)).pass,true);
  for(const change of [{launch:false},{title:'即将召开新技术发布会'},{title:'公司获得融资',lead:'融资到账',eventName:'年度财务通报'},
    {occurredAt:'2026-12-15'},{occurredAt:'2026-12-09'},{video:{...x.video,occurredAt:day}},
    {verifiedSources:[event]},{video:{...x.video,url:event+'.png'},verifiedSources:[event,event+'.png']}])
    assert.throws(()=>validate({...x,...change}));
  assert.equal((await probe(x)).pass,true);
  for(const overrides of [{[event]:'技术发布会预告，将于下月举行'},{[event]:'公司获得融资'}, {['html'+event]:'<a href="/another">演示</a>'},
    {['html'+watch]:'<img src="/cover.jpg">'},{[watch]:''}]) assert.equal((await probe(x,overrides)).pass,false);
});
test('外文公开技术演示须有完成表述，预告不能过审',async()=>{
  const x=flash();delete x.video;x.verifiedSources=[event];
  for(const s of ['연구소는 로봇 시연회를 개최했다','Das Team zeigte eine Live-Demo','ソフトウェアの公開デモを実施しました'])
    assert.equal((await probe(x,{[event]:s})).pass,true);
  for(const s of ['시연회 개최 예정','Das Team wird eine Live-Demo präsentieren','開発ツールの公開デモを公開予定','Upcoming launch event'])
    assert.equal((await probe(x,{[event]:s})).pass,false);
});
test('厂商发布实机操作演示可核验，预告、普通产品说明和已存在的视频列表不行',async()=>{
  const x={...flash(),title:'智能排版软件展示操作步骤',lead:'开发者公开了四段在应用内的操作演示，附上可复核的输入样例。',eventName:'智能排版软件公开演示'};
  delete x.video; x.verifiedSources=[event];
  for(const s of ['企業は、デモ動画4本と、入力サンプル・出力例を公開しました。','The vendor published its new product demo video.'])
    assert.equal((await probe(x,{[event]:s})).pass,true);
  for(const s of ['デモ動画4本を近日公開予定','動画一覧と製品の紹介','The vendor will release a demo video.','デモ動画を公開します'])
    assert.equal((await probe(x,{[event]:s})).pass,false);
  assert.throws(()=>validate({...x,lead:'开发者将公开四段操作演示'}));
});
test('公开播放器核对页面编号与可播放状态，拒绝登录墙、串片和空壳',async()=>{
  const yt=(id,status,formats)=>'<script>var ytInitialPlayerResponse = '+JSON.stringify({playabilityStatus:{status},videoDetails:{videoId:id,title:'demo'},streamingData:{formats}})+';</script>';
  const play=html=>signalsFor(html,'demo',watch).player;
  const media=[{url:'https://example.googlevideo.com/videoplayback'}];
  assert.equal(play(yt('abcdefghijk','OK',media)),true);
  assert.equal(play(yt('abcdefghijk','OK',[{}])),false);
  assert.equal(play(yt('abcdefghijk','LOGIN_REQUIRED',media)+'<video src="https://video.example.org/ad.mp4">'),false);
  assert.equal(play(yt('abcdefghijk','OK',[])),false);
  assert.equal(play(yt('wrongclip01','OK',media)),false);
  const bili=(id,code)=>'<script>window.__INITIAL_STATE__={"videoData":{"bvid":"'+id+'"}};</script><script>window.__playinfo__={"code":'+code+',"data":{"dash":{"video":[{"baseUrl":"https://example.bilivideo.com/video"}]}}}</script>';
  const check=html=>signalsFor(html,'demo','https://www.bilibili.com/video/BV1234567890/').player;
  assert.equal(check(bili('BV1234567890',0)),true);
  assert.equal(check(bili('BV1234567890',-403)),false);
  assert.equal(check(bili('BVwrong',0)),false);
});
test('合并凭据绑定审核日期、原稿 SHA256，试跑及仅改换行均不通过',()=>{
  const x=flash(), file='news.json', raw=JSON.stringify(x);
  const gate={at:day+'T07:00:00+08:00',policyDay:day,dry:false,items:[{file,PASS:true,candidateSha256:createHash('sha256').update(raw).digest('hex')}]};
  assertReceipt(x,day,gate,file,raw,cfg);
  for(const change of [{dry:true},{policyDay:old},{items:[]},{at:old}])
    assert.throws(()=>assertReceipt(x,day,{...gate,...change},file,raw,cfg));
  assert.throws(()=>assertReceipt(x,day,gate,file,raw+'\n',cfg));
});

test('额外购买入口不可读时写明云端失败类别，保留全部核验，不回显对方正文',async()=>{
  const url='https://second.fixture.cn/products/ax12';
  const x=product();
  x.verifiedSources.push(url);
  x.purchaseLinks.push({name:'另一家授权商店',market:'中国大陆',url});
  for (const [result,status,expected,retry] of [
    ['blocked',403,'访问受限 HTTP 403',false],
    ['blocked',200,'访问受限 HTTP 200',false],
    ['blocked',429,'限流 HTTP 429',true],
    ['too-short',200,'可读正文不足200字 HTTP 200',false],
    ['timeout',null,'超时',true],
    ['http-error',503,'响应异常 HTTP 503',true],
    ['network-error',null,'连接失败',false],
  ]) {
    const r=await probe(x,{[url]:{result,status,reason:'private-data'}});
    assert.equal(r.pass,false);
    assert.equal(!!r.temporary,retry);
    assert.ok(r.reason.includes(url+'（购买页，'+expected+'）'),r.reason);
    assert.ok(!r.reason.includes('private-data'));
  }
  const q=await probe(x,{[price]:{result:'blocked',status:403}});
  assert.ok(q.reason.includes('大陆报价页，访问受限 HTTP 403'));
  assert.equal(q.pass,false);
});
