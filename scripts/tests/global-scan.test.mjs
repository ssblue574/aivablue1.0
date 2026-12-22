import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {merchantLinks,cnMap,djiOffer,sportHome,collectPrices,localStock,storeObservations} from '../merchant-prices.mjs';
import {storeNotes,retryShelves,sourceRoutes,claimedSources,unclaimedRows,lanes,sourceProblem,parseSource,classify,report,mainlandOffers,eventGroups,priceIndex} from '../global-scan.mjs';
import {alternatives,referrals} from '../source-fallbacks.mjs';

test('跨栏排除与收稿冲突的主来源，不剔除仅共享参考资料或同域的新事件',async t=>{
  const fs=await import('node:fs/promises'),path=await import('node:path'),os=await import('node:os');
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'aiva-claims-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const put=async(p,x)=>{
    const f=path.join(root,p);await fs.mkdir(path.dirname(f),{recursive:true});await fs.writeFile(f,JSON.stringify(x));
  };
  const base='https://editor.org/press/';
  const make=(n)=>({id:'entry-'+n,sourceUrl:base+n});
  const rt={cards:[make(1)],articles:[make(2)],classics:[make(3)]};
  await put('copy-of-hardwaremind-ai---global-decision-platform (3)/public/editorial-runtime.json',rt);
  await put('data/inbox/rejected/old.json',make(4));
  await put('data/library/x.json',[{id:'existing',primaryUrl:base+5}]);
  await put('data/queue/reserve/2026-12-17/ready.json',{...make(6),channel:'startup',verifiedSources:[base+6,base+7]});
  await put('data/inbox/reports/ignored.json',make(7));
  await put('data/queue/reserve/2026-12-01/broken.json',{id:'other',sourceUrl:'not a URL'});
  const linked='https://www.waveshare.net/shop/Sample.htm',directory='https://www.waveshare.net/left_column/AI-Board-Kit.htm';
  const release='https://github.com/luxonis/depthai-core/releases/tag/v3.13.0';
  await put('data/inbox/done/2026-12-01/old-product.json',{...make(1),kind:'product',
    purchaseLinks:[{url:linked},{url:directory}],verifiedSources:[base+7,release+'#new','https://github.com/luxonis/depthai-core'],chinaPrice:{sourceUrl:directory}});
  const supplemental='https://store.dji.com/cn/product/dji-romo-a-2-water-tank-version?set_region=CN';
  await put('copy-of-hardwaremind-ai---global-decision-platform (3)/public/editorial-supplements.json',
    {version:1,items:{'entry-1':{purchaseLinks:[{url:supplemental}]}}});
  const shops=new Set();
  const primary=await claimedSources(root,shops);
  assert.deepEqual([...shops].sort(),[base+1,linked,supplemental,release].sort());
  assert.deepEqual(unclaimedRows([{url:release}],primary),[{url:release}]);
  assert.deepEqual(unclaimedRows([{url:linked}],primary),[{url:linked}]);
  assert.equal(primary.size,6);
  const rows=Array.from({length:8},(_,i)=>({lanes:['intel','flash'],url:base+(i+1)+'/?utm_source=rss'}));
  assert.deepEqual(unclaimedRows(rows,primary),rows.slice(-2));
  assert.equal(rows.length,8);
  assert.deepEqual(unclaimedRows([{url:base+'4?event=other'}],primary),[{url:base+'4?event=other'}]);
});

test('大陆核价目录只认官方栏目和同页主规格，不能用推荐套餐或邻款的价格',async()=>{
  const base='https://store.dji.com/cn/product/',url=base+'dji-romo-p-2-water-tank-version';
  const meta={'@context':'https://schema.org/','@type':'Product',name:'DJI ROMO P2 扫拖机器人（水箱版）',url,
    brand:{'@type':'Brand',name:'DJI'},offers:{'@type':'Offer',price:'5999',priceCurrency:'CNY',
      availability:'https://schema.org/InStock',url}};
  const money=price=>'<div class="style__money-wrapper"><span class="normal-price">¥'+price+'</span></div>';
  const make=(m=meta)=>'<link rel="canonical" href="'+url+'"/><script type="application/ld+json">'+JSON.stringify(m)+'</script>'+
    '<h1>'+meta.name+'</h1>'+money(5999)+'<div data-test-locator="eventBenefitBlock">'+money(4299)+'</div>'+
    '<button id="gtm_ShopNow"><span>加入购物车</span></button>';
  assert.deepEqual(djiOffer(url,make()),{model:meta.name,value:5999});
  const page=make();
  const earlier=url.replace('-p-2-','-p-');
  const earlierName='DJI ROMO P 扫地机器人（水箱版）';
  const discounted='<div class="style__money-wrapper___abc"><div class="style__invisible___x style__block-price___+Ix">'+
    '<span class="style__price___x style__discount-price___7+UT style__left___x">¥5999</span>'+
    '<span class="style__price___x style__original-price___y style__right___x">¥6799</span></div></div>';
  const sale=page.replaceAll(url,earlier).replaceAll(meta.name,earlierName).replace(money(5999),discounted);
  assert.deepEqual(djiOffer(earlier,sale),{model:earlierName,value:5999});
  for(const invalid of [
    sale.replace('¥5999','¥5399'),sale.replace('¥6799','¥5599'),sale.replace('¥6799','¥5999'),
    sale.replace('discount-price','original-price'),sale.replace('original-price','unknown-price'),
    sale.replace('original-price','discount-price'),sale.replace('original-price','normal-price'),
    sale.replace('¥5999','会员 ¥5999'),sale.replace('¥5999','¥5999 ¥4999'),
    sale.replace('style__money-wrapper','style__coupon'),sale.replace('style__block-price','style__banner'),
    sale.replace(discounted,discounted+discounted),sale.replace(discounted,'领券'+discounted),
    sale.replaceAll('水箱版','上下水版'),sale.replaceAll('水箱版','水箱版套装'),
    sale.replaceAll('ROMO P ','ROMO S '),sale.replace('CNY','USD'),sale.replace('InStock','OutOfStock'),
    sale.replace('加入购物车','已售罄'),sale.replace('gtm_ShopNow','order'),sale.replace('<button','<button hidden')
  ])assert.equal(djiOffer(earlier,invalid),undefined);
  for(const invalid of [page.replace('¥5999','¥4299'),page.replace('¥5999','¥5999 ¥6599'),
    page.replace('gtm_ShopNow','FakeButton'),page.replace('<button','<button disabled'),
    page.replace('加入购物车','即将开售'),page.replace('InStock','OutOfStock'),page.replace('CNY','USD'),
    page.replace('ROMO P2','ROMO A2'),page.replace('水箱版','上下水版'),page.replace('price":"5999','price":"4299'),
    page.replace('/cn/product/','/us/product/'),make({...meta,offers:{...meta.offers,url:url+'-b'}}),
    page.replace(money(5999),''),page+page,'<!--'+page+'-->','<template>'+page+'</template>'])
    assert.equal(djiOffer(url,invalid),undefined);
  const map='<urlset>'+[url,url,url+'?discount=1',base+'dji-romo-filter',base+'dji-mic-charging-case',
    url.replace('dji.com','dji.com.invalid')].map(x=>'<url><loc>'+x+'</loc></url>').join('')+'</urlset>';
  assert.deepEqual(merchantLinks(cnMap,map),[url]);
  assert.deepEqual(merchantLinks(cnMap,map.slice(0,-9)),[]);
  assert.deepEqual(merchantLinks(cnMap+'?mirror=1',map),[]);
  const day='2026-12-16',now=Date.parse(day+'T04:08:11Z');
  const regional=url+'?set_region=CN',requested=[];
  const read=async(status=200,target=regional)=>collectPrices({source:cnMap,day,now,urls:[url,url],pause:async()=>{},
    get:async u=>{requested.push(u);return {url:target,status,headers:{'content-type':'text/html'},bytes:Buffer.from(page)}}});
  const res=await read();
  assert.equal(res.checked,1);assert.equal(res.rows[0].listedCNY,5999);
  assert.deepEqual(requested,[regional]);
  assert.equal(res.rows[0].published,null);
  assert.equal(res.rows[0].sourceUrl,regional);
  assert.equal(res.rows[0].url,regional);
  for(const target of [url,url+'?set_region=US',regional+'&vid=1',regional.replace('/cn/','/us/')])
    assert.equal((await read(200,target)).checks[0].status,'详情页重定向');
  for(const taken of [regional,url]){
    const noRequest=await collectPrices({source:cnMap,day,now,covered:new Set([taken]),
      urls:[url,regional,url+'?set_region=US',url+'?coupon=1'],pause:async()=>{},get:()=>assert.fail()});
    assert.equal(noRequest.checked,0);
  }
  assert.deepEqual(res.checks,[{url,status:'已核价'}]);
  assert.equal((await read(200,url+'?tracking=1')).checks[0].status,'详情页重定向');
  const probe=async sample=>collectPrices({source:cnMap,day,now,urls:[url],pause:async()=>{},
    get:async()=>{if(sample instanceof Error)throw sample;
      return {status:200,url:regional,headers:{'content-type':'text/html'},bytes:Buffer.from(sample)}}});
  for(const [value,status] of [[page.replace('InStock','OutOfStock'),'未确认现货'],
      [page.replace('¥5999','¥4299'),'明示价与结构化报价不符'],[page.replace('加入购物车','售罄'),'购买状态不明确'],
      [page.replaceAll('DJI ROMO P2','DJI ROMO R'),'主型号或版本不符'],
      ['<title>Access Denied</title>','页面要求验证'],[new Error('ETIMEDOUT ?private=foo'),'请求超时'],
      [new Error('未知 12345678'),'读取失败'],[new Error('响应体过大'),'响应体过大或编码不符']]){
    const r=await probe(value);
    assert.deepEqual(r.checks,[{url,status}]);assert.equal(r.rows.length,0);
  }
  assert.equal((await read(200,url+'?coupon=1')).rows.length,0);
  assert.equal((await read(429)).blocked,429);
});
test('运动商店核价仅走同地区公开报价，轮查可去重、限量、遇限停下且不沿用旧价',async()=>{
  const rel='/products/wearables/echo-10/',url=sportHome.slice(0,-1)+rel;
  const link='<a href="'+rel+'">产品</a>';
  assert.deepEqual(merchantLinks(sportHome,link+link+'<a href="//other.test'+rel+'">bad</a>'),[url]);
  assert.deepEqual(merchantLinks(sportHome,'<script>'+link+'</script>'),[]);
  const urls=[1,2,3,4,5,6,7].map(i=>url.replace('-10/','-'+i+'/'));
  const day='2026-12-16',now=Date.parse(day+'T04:00:00Z'),calls=[];
  const sample=async(status,clock=now,after)=>collectPrices({source:sportHome,day,now:clock,after,
    urls:urls.concat([urls[0],'https://example.com/','https://www.garmin.com.cn/products/test/x/']),
    pause:async()=>{},covered:new Set([urls[0]]),get:async u=>{calls.push(u);return {status,url:u}}});
  assert.equal((await sample(403)).checked,1);
  assert.equal((await sample(404)).checked,3);
  const first=calls.slice(-3);
  const next=await sample(404,now+7200000);
  assert.equal(new Set([...first,...calls.slice(-3)]).size,6);
  assert.ok(calls.every(u=>urls.includes(u)&&u!==urls[0]));
  assert.equal(next.rows.length,0);assert.equal(next.unverified,3);
  assert.equal(next.checks.length,3);assert.equal(next.checks[0].status,'详情页 HTTP 404');
  const again=await sample(404,now,first.at(-1));
  assert.deepEqual(again.checks,next.checks);
  assert.deepEqual((await sample(404,now,'https://untrusted.test/')).checks.map(x=>x.url),first);
  const stopped=await sample(429,now);
  assert.equal(stopped.checks.length,1);
  assert.equal(stopped.checks[0].status,'详情页 HTTP 429');
});

test('商城轮查同时保留北京时间当日线索与本轮实价，复查失败、下架和跨日不带入价格',()=>{
  const day='2026-12-17',now=Date.parse('2026-12-16T16:02:00Z');
  const a='https://store.dji.com/cn/product/dji-mic-mini-2',b=a+'s';
  const source=cnMap,urls=[a,b],direct=a+'?set_region=CN';
  const price={model:'DJI Mic Mini 2',url:direct,sourceUrl:direct,observedOn:day,
    basis:'同款官方商城在售报价',indexUrl:source,listedCNY:599};
  const ok={url:a,status:'已核价'};
  const opts={day,now,source,urls,result:{checks:[ok],rows:[price]}};
  const previous=storeObservations(opts);
  assert.deepEqual(previous,[{url:a,at:'2026-12-16T16:02:00.000Z',model:price.model,listedCNY:599}]);
  const result={checks:[{url:b,status:'读取失败'}],rows:[]};
  const next={...opts,previous,now:now+3600000,result};
  const observations=storeObservations(next);
  assert.equal(observations.length,2);
  assert.equal(observations.find(x=>x.url===a).listedCNY,599);
  assert.equal(result.rows.length,0);
  const notes=storeNotes([{name:'大疆',observations,checks:result.checks}]).join('\n');
  assert.match(notes,/00:02 前轮，需复查.+set_region=CN.+¥599/);
  assert.match(notes,/01:02 本轮.+未核出报价/);
  const missed={checks:[{url:a,status:'未确认现货'}],rows:[]};
  const after=storeObservations({...next,result:missed});
  assert.equal(after.length,1);
  assert.equal(after[0].listedCNY,undefined);
  const changed=storeObservations({...next,result:{checks:[ok],rows:[{...price,listedCNY:499}]}});
  assert.equal(changed.length,1);assert.equal(changed[0].listedCNY,499);
  for(const changes of [{urls:[b]},{covered:new Set([direct])},{day:'2026-12-18',now:now+86400000},
    {now:now-1000},{source:'https://example.com/'},{previous:previous.concat(previous)}])
    assert.equal(storeObservations({...next,...changes}).some(x=>x.url===a),false);
  for(const rows of [[price,price],[{...price,url:a}],[{...price,indexUrl:sportHome}],
    [{...price,observedOn:'2026-12-16'}],[{...price,listedCNY:'599'}],[{...price,model:'<tag>'}]])
    assert.equal(storeObservations({...next,result:{checks:[ok],rows}})[0]?.listedCNY,undefined);
  const damaged=[{...previous[0],at:'x'},{...previous[0],url:a+'?redirect=somewhere'}];
  assert.deepEqual(storeObservations({...next,previous:damaged}),observations.filter(x=>x.url===b));
});
test('商城历史与当前品牌、在售地址交叉验证，清除未声明的属性',()=>{
  const url=sportHome+'products/sports-recreation/edge-222/',day='2026-12-17';
  const prior={url,at:'2026-12-16T23:59:00.000Z',model:'Edge [222]',listedCNY:3390};
  const observed=storeObservations({source:sportHome,urls:[url],day,now:Date.parse(day+'T00:00:00Z'),
    previous:[{...prior,redirect:'https://example.org/'}],result:{checks:[],rows:[]}});
  assert.deepEqual(observed,[prior]);
  const note=storeNotes([{name:'运动',observations:observed}]).join('\n');
  assert.ok(note.includes('Edge \\[222\\]'));assert.ok(!note.includes('set_region=CN'));
  assert.deepEqual(storeNotes(),[]);
});

test('不重复抓取创客商城。仅合并当天、唯一且明确有货的同货号官方标价',()=>{
  const day='2026-12-16',url='https://www.dfrobot.com.cn/goods-123.html';
  const price={value:169,currency:'CNY',basis:'商品页标价'};
  const native={price,sku:'SEN0001',availability:'in-stock',model:'Gravity: 智能姿势传感器'};
  const p={url,day,status:'ok',native};
  assert.deepEqual(localStock([p],day),[{url,model:native.model,sku:native.sku,listedCNY:169,sourceUrl:url,
    observedOn:day,published:null,basis:'同款官方商城在售报价'}]);
  for(const changes of [{availability:'unverified'},{availability:'out-of-stock'},{sku:undefined},{conflict:true},
      {price:{...price,currency:'USD'}},{price:{...price,basis:'折算'}},{price:{...price,value:1.763}}])
    assert.deepEqual(localStock([{...p,native:{...native,...changes}}],day),[]);
  for(const row of [{day:'2026-12-15'},{listing:{sku:'SEN0002'}},{listing:{value:99}},
      {status:'fail'},{apify:{status:'conflict'}},{url:url+'?x=1'},{url:url.replace('.cn','')}])
    assert.deepEqual(localStock([{...p,...row}],day),[]);
  assert.deepEqual(localStock([p,{...p,status:'fail'}],day),[]);
});

test('品牌订阅源只接收原站硬件，必须有 published，单货号价格不受摘要或多规格报价影响',()=>{
  const base='https://shop.m5stack.com/collections/all-products.atom';
  const url='https://shop.m5stack.com/products/atoms3r-ai-chatbot-kit-8mb-psram-v1b';
  const s='M5Stack 官方商城上架记录';
  const variant='<s:variant><s:price currency="USD">21.00</s:price><s:sku>K147-V1B</s:sku></s:variant>';
  const entry='<entry><updated>2026-12-15T07:01:11Z</updated><published>2026-12-11T17:10:00Z</published>'+
    '<link rel="alternate" type="text/html" href="'+url+'"/><title>AtomS3R AI Chatbot Kit v1B</title>'+
    '<s:vendor>m5stack-store</s:vendor><summary><![CDATA['+variant.replace('21.00','2.11')+']]></summary>'+variant+'</entry>';
  const parse=body=>parseSource('<feed>'+body+'</feed>',base,'feed');
  const [row]=parse(entry);
  assert.equal(row.published,'2026-12-12');
  assert.equal(row.catalogueQuote.value,21);
  const image='https://cdn.shopify.com/s/files/1/0056/7689/2250/files/photo.webp?v=1797069129';
  const thumbnail=src=>entry.replace('<summary>','<summary><img width="200" src="'+src+'">');
  assert.equal(parse(thumbnail(image))[0].catalogueQuote.image,image);
  for(const other of [image+'#extra',image+'&token=untrusted',image.replace('0056','0057'),image.replace('cdn.shopify.com','example.org')])
    assert.equal(parse(thumbnail(other))[0].catalogueQuote.image,undefined);
  assert.deepEqual(classify({...row,source:s,via:'direct'}).lanes,['product']);
  assert.deepEqual(classify({...row,source:s,via:'index'}).lanes,[]);
  for(const changed of [entry+entry,entry.replace('shop.m5stack.com','example.org'),entry.replace('m5stack-store','reseller'),
    entry.replace(url,url+'?redirect=1'),entry.replace('2026-12-11','2026-11-31'),entry.replace(/<published>.*?<\/published>/,''),
    entry.replace('Chatbot Kit','Chatbot Repair Kit')])assert.deepEqual(parse(changed),[]);
  assert.equal(parse(entry.replace('</entry>',variant+'</entry>'))[0].catalogueQuote,undefined);
  assert.equal(parse(entry.replaceAll('USD','JPY'))[0].catalogueQuote,undefined);
});

test('华为云只取两种日期相符的原文卡片，Atom 以首次发布优先于更新',()=>{
  const home='https://www.huaweicloud.com/news.html',url='https://www.huaweicloud.com/news/2026/20261215104146222.html';
  const card='<a href="'+url+'"><div>15 12月 2026</div><div>2026 / 12 / 15</div>'+
    '<h3>华为云联合元汐发布 AI 硬件方案</h3><div>首款硬件“元力星星”在发布会上亮相。</div></a>';
  assert.deepEqual(parseSource(card+card,home,'page'),[{title:'华为云联合元汐发布 AI 硬件方案 · “元力星星”',url,published:'2026-12-15'}]);
  for(const bad of [card.replace('12 / 15','12 / 16'),card.replace('/2026/','/2025/'),
    card.replace('www.huaweicloud.com','other.example.org')])assert.equal(parseSource(bad,home,'page').length,0);
  const feed='<feed><entry><title>Smart cane with navigation</title><link href="'+url+'"/>'+
    '<updated>2026-12-16T00:00:00Z</updated><published>2026-10-09T17:00:00Z</published></entry></feed>';
  assert.equal(parseSource(feed,'https://news.example.org/feed','feed')[0].published,'2026-10-10');
});

test('新闻室只读同站新闻卡片，日期按日月年，拒绝错误着陆页和截断订阅',()=>{
  const home='https://www.lg.com/global/newsroom/',link='/global/newsroom/news/corporate/assistive-ai-robot/';
  const card='<li><a href="'+link+'"><strong>LG introduces assistive AI robot</strong></a>'+
    '<span class="cmp-date font">08/12/2026</span></li>';
  const page='<a href="/global/newsroom/news/corporate/">Corporate stories</a>'+card+
    card.replace('08/12/2026','32/12/2026').replace('assistive-ai','invalid')+
    card.replace(link,'https://news.example.org'+link);
  assert.deepEqual(parseSource(page,home,'page'),[
    {title:'LG introduces assistive AI robot',url:'https://www.lg.com'+link,published:'2026-12-08'}]);
  assert.equal(sourceProblem(page,home,'https://sport.example.org/','page'),'unexpected-destination');
  const tech='https://www.techradar.com/feeds.xml';
  assert.equal(sourceProblem('<rss></rss>',tech,'https://www.techradar.com/','feed'),'unexpected-destination');
  assert.equal(sourceProblem('<html>error</html>',tech,tech,'feed'),'not-feed');
  for(const bad of ['<rss><channel><item></item>','<feed><entry></feed>','<rdf:RDF><item></item>'])
    assert.equal(sourceProblem(bad,tech,tech,'feed'),'incomplete-feed');
  for(const good of ['<rss><channel><item><![CDATA[<item>]]></item></channel></rss>',
    '<?xml version="1.0"?><feed><entry></entry></feed>','<rdf:RDF><item></item></rdf:RDF>'])
    assert.equal(sourceProblem(good,tech,tech,'feed'),undefined);
  const fallback=alternatives({name:'LG Newsroom',mode:'page',url:home}).routes[0];
  assert.equal(fallback.url,home+'news/home-appliance-solution/');
});

test('分类目录只查价，跨目录同款冲突、重复行、未核验页面均不推荐',()=>{
  const day='2026-12-15',host='https://www.waveshare.net/',a=host+'left_column/AI-Board-Kit.htm',b=host+'left_column/AI-Display.htm';
  const one={url:host+'shop/AI-1.htm',model:'A',value:108};
  const index=(first,second)=>priceIndex([[b,second],[a,first]],day);
  assert.deepEqual(index([one],[one]),[{url:one.url,model:'A',listedCNY:108,sourceUrl:a,observedOn:day,published:null}]);
  for(const other of [{value:109},{model:'B'},{value:0}])assert.deepEqual(index([one],[{...one,...other}]),[]);
  assert.deepEqual(index([one,one],[]),[]);
  assert.deepEqual(priceIndex([[a+'?q=1',[one]]],day),[]);
  assert.deepEqual(mainlandOffers('<li><em>A</em></li>',a),[]);
});

test('图集、广告和直播预告不占快讯位，同场转载保留核查入口',()=>{
  for(const title of ['[포토] 모두의 AI 출시 행사 개최','카카오 부스에 선 방문객 모두의 AI 출시 행사',
    '[图片] 全民AI发布活动展台巡览','【AD】支援AIデモ動画','AI 플랫폼 베타 출시 행사 생중계'])
    assert.ok(!lanes(title).includes('flash'),title);
  const rows=['제2회 AI 서비스 시연회 개최… 새 기능 공개 - 국제뉴스',
    'AI 서비스 시연회 개최… 새 기능 공개 - 포털','제3회 AI 서비스 시연회 개최… 새 기능 공개 - 포털',
    'AI 서비스 시연회 개최… 새 로봇 공개 - 포털'].map((title,i)=>({title,published:'2026-12-15',url:'https://news.kr/'+i,via:'index'}));
  const groups=eventGroups(rows);
  assert.equal(groups.length,3);
  assert.equal(groups[0].related[0].url,rows[1].url);
  assert.equal(rows[0].related,undefined);
});

test('展前邀请不能进入已发生的演示，现场演示和实际硬件发布保留',()=>{
  const scheduled='Acme smart sensor will demonstrate a live demo at CES';
  assert.ok(!lanes(scheduled).includes('flash'));
  const day='2026-12-16';
  const future=classify({title:'X Square Robot Brings High-Speed Logistics Technology to CES Debut',published:day,via:'direct'});
  assert.ok(future.lanes.includes('intel'));
  assert.ok(!future.lanes.includes('flash'));
  assert.ok(lanes('Acme smart sensor live demo at CES').includes('flash'));
  assert.ok(lanes('Acme smart sensor X3 debuts at CES').includes('product'));
});

test('软件发布与产品筛选独立，排除预告与评论',()=>{
  for(const title of ['Software launch event for app developers','AI developers present live demo of new software','开发者大会现场演示大模型','로봇 시연회','ロボット実演','Robotik Live-Demo']){
    assert.ok(lanes(title).includes('flash'),title);
    assert.ok(!lanes(title).includes('product'),title);
  }
  for(const t of ['Software launch event coming soon','AI 软件融资发布会','Software release','로봇 시연회 예정'])assert.ok(!lanes(t).includes('flash'),t);
});

test('收录已发生的多语种发布演示，不接收邀请、预告、画廊与旧活动重发',()=>{
  for(const title of ['生成AIアプリ、デモ動画を公開','모두의 AI 출시 행사','AI product walkthrough','開源軟體現場展示',
    'Démonstration en direct du logiciel','Una demostración en vivo de robótica','Demonstração ao vivo de IA','Acara peluncuran perangkat AI']){
    assert.ok(lanes(title).includes('flash'),title);
  }
  for(const title of ['Raymond to run livestream demo of AI software','埃安Ray7新品发布会12月16日开启','机器人新品发布会亮相时间定了',
    '汉芯一号芯片发布会被曝造假','[Photo] developer keynote AI','软件演示会明天举办','AI lançamento ao vivo inscrição']){
    assert.ok(!lanes(title).some(k=>k==='product'||k==='flash'),title);
  }
  const day=(title,published='2026-12-15')=>classify({title,published}).lanes.includes('flash');
  assert.equal(day('AI新软件发布会12月16日开始'),false);
  assert.equal(day('AI新软件发布会现场，12月8日直播回放'),false);
  assert.equal(day('AI新软件发布会现场，12月14日直播回放'),true);
  assert.equal(day('AI新软件12月31日发布会现场','2027-01-01'),true);
  assert.equal(day('AI新软件2025年12月31日发布会现场','2027-01-01'),false);
});

test('细分产品可发现，普通大品类不入选',()=>{
  for(const title of ['外骨骼助行设备上市','佳明发布 Edge Explore 3 系列 GPS 智能碳骑迹码表','AI录音卡开售','Smart energy meters now available']){
    assert.ok(lanes(title).includes('product'),title);
  }
  for(const title of ['配备AI助听的手机开售','含AI传感器的智能手表发布','智能相机发布','AI智能眼镜降价促销']){
    assert.ok(!lanes(title).includes('product'),title);
  }
});

test('带限定词的设备与真实目录页可检索，活动、普通眼镜和搜索结果不享受目录例外',()=>{
  for(const title of ['小米智能屏显开关 2 开售','极米记得 AI 眼镜 MemoMind One 中框版本发售','全新AI翻译眼镜亮相'])
    assert.ok(lanes(title).includes('product'),title);
  for(const title of ['智能家居开关选购攻略','AI 眼镜将在明年发布','近视眼镜开售','AI 眼镜股份公司上市','智能触控开关新品限时优惠'])
    assert.ok(!lanes(title).includes('product'),title);
  const robot={title:'Amazing Hand - オープンソースロボットハンド（左手）',published:'2026-12-14',
    source:'Switch Science 上市记录',via:'direct',url:'https://www.switch-science.com/products/10975'};
  assert.ok(classify(robot).lanes.includes('product'));
  for(const change of [{via:'index'},{source:'其他'},{published:null},{url:'https://example.org/products/10975'},{title:robot.title+' 教程'}])
    assert.ok(!classify({...robot,...change}).lanes.includes('product'));
});

test('商品价格与链接必须来自同一新品区块，不能推算发布日期',()=>{
  const base='https://www.dfrobot.com.cn/category-217.html';
  const card=(n,price,title,flag=1)=>'<div class="goodsItemh productBlock" data-price="￥'+price+'" data-new="'+flag+'"><a class="goodImg" href="goods-'+n+'.html"><img alt="'+title+'"/></a></div>';
  const body=card(1,'129.00','离线识别传感器')+card(2,0,'姿态识别')+card(3,3,'普通充电线')+card(4,50,'智能手机')+card(5,280,'智能手套',0);
  assert.deepEqual(mainlandOffers(body,base),[{title:'离线识别传感器',url:'https://www.dfrobot.com.cn/goods-1.html',listedCNY:129,published:null}]);
  assert.deepEqual(mainlandOffers(body,'https://other.org'),[]);
});

test('微雪新品区块限定型号与唯一价格，不从邻居商品、促销或异站复制报价',()=>{
  const base='https://www.waveshare.net/left_column/new.htm';
  const item=(id,ref=id,price='¥59.23',title='六轴AI机器人')=>'<li><a href="/shop/'+id+'.htm">查看</a><span class="price">'+price+'</span><em>Kit '+id+'</em><h4><a href="/shop/'+ref+'.htm">'+title+'</a></h4></li>';
  const page=item(1)+item(2,3)+item(4,4,'')+item(5,5,'¥0')+item(6,6,'¥88','AI智能手机')+
    item(7,7,'¥90</span><span class="price">¥200')+item(8,8,'¥50','普通数据线');
  assert.deepEqual(mainlandOffers(page,base),[{title:'六轴AI机器人',model:'Kit 1',url:'https://www.waveshare.net/shop/1.htm',listedCNY:59.23,published:null}]);
  assert.deepEqual(mainlandOffers(page,'https://www.waveshare.net/shop/1.htm'),[]);
  assert.deepEqual(mainlandOffers(page,'https://www.waveshare.net.example.com/left_column/new.htm'),[]);
});

test('各地定向检索只作为索引，不冒充官方原文',()=>{
  const feeds=JSON.parse(readFileSync(new URL('../../data/config/official-feeds.json',import.meta.url),'utf8'));
  const search=feeds.filter(s=>s.search);
  assert.ok(search.length>=9);
  for(const s of search){
    assert.equal(s.mode,'check');
    const [r]=alternatives(s).routes;
    assert.equal(r.via,'index');
    assert.equal(new URL(r.url).searchParams.get('q'),s.search);
  }
});

test('发布词不能让体育新闻、普通演说或股市消息进入快讯或产品',()=>{
  for(const t of ['F1发布会赛后采访','Keynote speaker at the water conference','智能设备年度销量盘点','终止分拆海康机器人上市','How to Run AI on Local Devices 3','Emergent unveils AI marketing tools','Which smart glasses should you buy? G2 vs. Meta']){
    assert.ok(!lanes(t).some(k=>['flash','product'].includes(k)),t);
  }
  assert.ok(lanes('SenseNova Realita 开源发布，实时数字人技术演示').includes('flash'));
  assert.deepEqual(lanes('DEF 14A - AI Software','SEC Form D'),[]);
  assert.deepEqual(lanes('D - Smart Devices','SEC Form D'),['startup']);
});

test('社交索引里的评论和话题标签不等同于发布会或商品',()=>{
  const x=title=>classify({title,source:'X 官方账号',published:'2026-12-13',via:'index'}).lanes;
  assert.ok(!x('My most consulted advisor #AI #Keynote').includes('flash'));
  assert.ok(!x('10 best ways to make money with AI devices 2027').includes('product'));
  assert.ok(x('Official launch event for AI glasses').includes('flash'));
});

test('按渠道处理名称在按钮外的卡片与文章分类路径',()=>{
  const snap='<time dateTime="2026-12-03">12.03.26</time><h2>AR Glasses Begin Shipping</h2><a href="/specs">Read more</a>';
  assert.deepEqual(parseSource(snap,'https://newsroom.snap.com/','page'),[{title:'AR Glasses Begin Shipping',url:'https://newsroom.snap.com/specs',published:'2026-12-03'}]);
  const page='<a href="/category/industrynews">最新行业资讯</a><a href="/category/industrynews/demo.html">首发智能传感器</a>';
  assert.equal(parseSource(page,'https://www.leiphone.com/','page').length,1);
  const routes=alternatives({name:'快科技',url:'https://rss.mydrivers.com/rss.aspx'}).routes;
  assert.deepEqual(routes.map(x=>x.via),['publisher','index']);
  assert.ok(routes[1].url.includes('mydrivers.com')&&!routes[1].url.includes('rss.mydrivers.com'));
});

test('只提取可复核的公开详情链接，去重和去跟踪，不采登录、搜索或跳转链接',()=>{
  const body='<a href="https://item.jd.com/1234567.html?utm_source=x"></a><a href="https://item.jd.com/1234567.html"></a>'+
    '<a href="https://detail.tmall.com/item.htm?spm=aa&amp;id=1234567"></a><a href="https://item.jd.com.bad.org/1234567.html"></a>'+
    '<a href="https://detail.tmall.com/login?id=1234567"></a><iframe src="https://www.youtube.com/embed/abcd_ef-123"></iframe>';
  assert.deepEqual(referrals(body).map(x=>x.url),['https://item.jd.com/1234567.html','https://detail.tmall.com/item.htm?id=1234567','https://www.youtube.com/watch?v=abcd_ef-123']);
  assert.deepEqual(alternatives({name:'京东自营',mode:'check',url:'https://www.jd.com/'}).routes,[]);
});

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
  for(const t of ['珞石机器人启动A股上市','智能机器人IPO终止：曾拟募资60亿','13家人形机器人企业上市最新进展','智能机器人港股上市5个月启动回A'])assert.ok(!lanes(t).includes('product'),t);
  assert.ok(lanes('新款智能传感器正式上市').includes('product'));
});

test('历史线索重新分类，首次发现时间无法冒充快讯日期',()=>{
  const row={title:'Acme smart sensor launch event',lanes:['flash'],firstSeen:'2026-12-13'};
  assert.ok(!classify(row).lanes.includes('flash'));
  assert.ok(classify({...row,published:'2026-12-12'}).lanes.includes('flash'));
  assert.deepEqual(classify({...row,title:'智能相机新品发布会',published:'2026-12-12'}).lanes,['intel']);
});

test('普渡新闻只保留厂商站内有原始日期的报道，排除外链、错日和广告跳转',()=>{
  const base='https://www.pudurobotics.com/en/news';
  const story={title:'Pudu Robotics Debuts Upgraded PUDU D9 Humanoid at GITEX GLOBAL 2026',type:'news',
    isOutUrl:false,outUrl:'',date:'2026.12.11',link:'/news/pudu-robotics-gitex-global-2026-d9-smart-mall-en'};
  const serverNewsList=[story,{...story,link:'https://other.example/news/demo'},
    {...story,link:'/news/redirect',isOutUrl:true},{...story,link:'/news/baddate',date:'2026.02.30'},
    {...story,link:'/news/wrong',outUrl:'https://example.org/'}];
  const html='<script id="__NEXT_DATA__" type="application/json">'+JSON.stringify({props:{pageProps:{serverNewsList}}})+'</script>';
  const result=parseSource(html,base,'page');
  assert.equal(result.length,1);
  assert.equal(result[0].url,'https://www.pudurobotics.com/en'+story.link);
  assert.equal(result[0].published,'2026-12-11');
  assert.ok(classify(result[0]).lanes.includes('product'));
  assert.equal(sourceProblem(html,base,'https://other.example/news','page'),'unexpected-destination');
  assert.equal(parseSource('invalid',base,'page').length,0);
});

test('日报逐项披露失败和按需核验入口并注明线索状态',()=>{
  const s=report({day:'2026-12-13',parsed:1,attempted:2,counts:{product:1}},[{name:'人工核实入口',mode:'check',url:null,status:'check'},{name:'RSS',mode:'feed',url:'https://example.org/rss',status:'http-503'}]);
  assert.match(s,/原始线索/);
  assert.match(s,/人工核实入口/);
  assert.match(s,/http-503/);
});

const waveRoot='https://www.waveshare.net/left_column/';
const timedOut=name=>{
  const url=waveRoot+name+'.htm';
  return {mode:'page',url,catalog:'specifications',status:'timeout',links:0,
    attempts:[{mode:'page',via:'direct',url,status:'timeout',links:0}]};
};
const shelfPage=(url,price='108')=>({url,headers:{'content-type':'text/html; charset=UTF-8'},status:200,
  bytes:Buffer.from('<li><a href="/shop/AI-1.htm"><em>AI-1</em></a><span class="price">￥'+price+'</span></li>')});

test('目录只请求可作证的原地址，新闻入口仍可用公开替代来源',()=>{
  for(const row of [timedOut('AI-Display'),{mode:'page',catalog:'store-index',url:'https://www.garmin.com.cn/'},
    {mode:'feed',url:'https://shop.m5stack.com/collections/all-products.atom'}]){
    assert.deepEqual(sourceRoutes(row).routes,[{url:row.url,mode:row.mode,via:'direct'}]);
  }
  const news={mode:'page',url:'https://example.org/press/'};
  assert.deepEqual(sourceRoutes(news).routes.map(r=>r.via),['direct','index']);
  assert.deepEqual(sourceRoutes({...news,mode:'check',catalog:'store-index'}).routes,[]);
});
test('微雪原站超时仅复查两个不同目录，保留两次状态，同款冲突仍然隔离',async()=>{
  const a=timedOut('AI-Board-Kit'),b=timedOut('AI-Display'),c=timedOut('AI-Robotics');
  const sources=[a,structuredClone(a),b,c],shelves=new Map(),calls=[],pauses=[];
  await retryShelves(sources,shelves,async(url,kind)=>{
    calls.push([url,kind]);return shelfPage(url,url===a.url?'108':'109');
  },async ms=>pauses.push(ms));
  assert.deepEqual(calls,[[a.url,'feed'],[b.url,'feed']]);
  assert.deepEqual(pauses,[1200,1200]);
  assert.equal(shelves.size,2);
  for(const s of [a,b]){
    assert.equal(s.status,'parsed');assert.equal(s.links,1);
    assert.deepEqual(s.attempts.map(x=>x.status),['timeout','parsed']);
    assert.equal(s.attempts[1].retry,'timeout');
  }
  assert.equal(c.attempts.length,1);
  assert.deepEqual(priceIndex(shelves,'2026-12-17'),[]);
});
test('拒绝响应、错页、无效格式、重复重试和非目录都不能补入价格',async()=>{
  const noop=async()=>{};
  let calls=0;
  const bad=[{mode:'check'},{catalog:'store-index'},{status:'http-429'},{status:'http-403'},
    {status:'AIVA_DNS_REFUSED'},{url:waveRoot+'AI-Display.htm?a=1'},
    {attempts:[]},{attempts:[{via:'index',status:'timeout'}]}].map(p=>({...timedOut('AI-Display'),...p}));
  await retryShelves(bad,new Map(),async()=>{calls++},noop);
  assert.equal(calls,0);
  for(const status of ['http-429','http-403','restricted','AIVA_DNS_REFUSED']){
    await retryShelves([{...timedOut('AI-Robotics'),status},timedOut('AI-Display')],new Map(),async()=>{calls++},noop);
    assert.equal(calls,0);
  }
  for(const patch of [{url:'https://www.waveshare.net/'},{status:403},{status:429},{headers:{'content-type':'application/json'}},
    {bytes:Buffer.from('<title>安全验证</title>'+shelfPage('unused').bytes)}]){
    const a=timedOut('AI-Board-Kit'),b=timedOut('AI-Display'),shelves=new Map();
    await retryShelves([a,b],shelves,async url=>({...shelfPage(url),...patch}),noop);
    assert.equal(shelves.size,0);
    assert.equal(a.attempts.length,2);
    assert.equal(b.attempts.length,1);
  }
  const a=timedOut('AI-Board-Kit');
  for(let i=0;i<2;i++)await retryShelves([a],new Map(),async()=>{calls++;throw new DOMException('expired','TimeoutError')},noop);
  assert.equal(a.attempts.length,2);
  assert.equal(calls,1);
});

test('三处已迁移的出版方订阅用声明的 HTTPS 地址，只接收同站报道，拒绝降级、错页和截断',()=>{
  const feeds=JSON.parse(readFileSync(new URL('../../data/config/queue-sources.json',import.meta.url),'utf8'));
  for(const [name,host] of [["Tom's Hardware",'www.tomshardware.com'],['Windows Central','www.windowscentral.com'],["Tom's Guide",'www.tomsguide.com']]){
    const origin='https://'+host,feed=origin+'/feeds.xml';
    assert.deepEqual(feeds.filter(s=>s.name===name).map(s=>s.feed),[feed]);
    const item=url=>'<item><title>New smart lighting system launched</title><link>'+url+'</link><pubDate>Wed, 16 Dec 2026 10:30:00 GMT</pubDate></item>';
    const xml='<rss><channel>'+item(origin+'/a')+item('https://other.org/a')+item('http://'+host+'/a')+'</channel></rss>';
    assert.equal(sourceProblem(xml,feed,feed,'feed'),undefined);
    for(const to of [origin+'/',feed.replace('https:','http:'),'https://other.org/feeds.xml',feed+'?src=home'])
      assert.equal(sourceProblem(xml,feed,to,'feed'),'unexpected-destination');
    assert.equal(sourceProblem(xml.slice(0,-6),feed,feed,'feed'),'incomplete-feed');
    assert.deepEqual(parseSource(xml,feed,'feed').map(x=>x.url),[origin+'/a']);
  }
});

test('软件工具、机构名称和个人体验不冒充新品，明确的实物发布仍保留',()=>{
  for(const title of ['AI tool patched after writing 287GB to a drive in 3.5 hours',
    'Plug and Play and tech2b partner on an AI center',
    'Testing smart glasses and my tiny Galaxy Z Flip 7',
    'I used the smart display X3 for a month']){
    const tags=lanes(title);
    assert.equal(tags.includes('product'),false,title);
    assert.ok(tags.includes('intel'),title);
  }
  for(const title of ['Acme unveils a plug-and-play smart sensor',
    'New smart plug X2 with energy monitoring','Acme launches smart glasses with my prescription',
    'Smart sensor X3 with Find My support','Robotic controller X2 with an integrated AI tool'])
    assert.ok(lanes(title).includes('product'),title);
});
