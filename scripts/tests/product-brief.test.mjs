import test from 'node:test';
import assert from 'node:assert/strict';
import {hardwareSignals,productBrief,productWorklist,observedOffers,groupProducts,productEvent,briefMarkdown} from '../product-brief.mjs';
import {nativeFields,productTarget,supplement,providerKeys} from '../product-pages.mjs';

const day='2026-12-16';
const url='https://item.lenovo.com.cn/product/1059036.html';
const name='来酷外骨骼机器人 行者ONE';
const title=name+'_价格_联想商城';
const story='https://www.ithome.com/1/031/160.htm';
const df='https://www.dfrobot.com.cn/goods-4379.html';
const jp='https://www.switch-science.com/products/11505';
const rows=[{url,title:name,firstSeen:day,source:'厂商',via:'direct'}];
const page={url,native:{title,model:name,sku:'QY21Y06862',specs:['15秒']}};
const body='<title>'+title+'</title><main>'+name+' 商品编号：QY21Y06862 3小时送达城市 待发布 '+'.'.repeat(60)+'</main>';
const response=(url,status=200,html=body)=>({url,status,bytes:Buffer.from(html),headers:{'content-type':'text/html'}});
const keys={firecrawl:'sample-one-no-access',apify:'sample-two-no-access'};
const apify=(p=url)=>({fetch:{loadedUrl:p,httpStatusCode:200},metadata:{title},markdown:name+' 商品编号 QY21Y06862 商城价 ¥ 6999'});
const firecrawl=(p=url)=>({success:true,data:{metadata:{url:p,statusCode:200,title,creditsUsed:1},
  markdown:name+' QY21Y06862 3小时送达 规格参数 1200mAh 1.7kg 3.3V 1.7kg 售后服务 24小时'}});
const noPause=async()=>{};
const get=async u=>response(u);

test('只从匹配货号的原厂主规格表按行取值，同值的不同参数分开，不采比较表和包装',async()=>{
  const url='https://shop.m5stack.com/products/atoms3r-ai-chatbot-kit-8mb-psram-v1b';
  const model='AtomS3R AI Chatbot Kit v1B',sku='K147-V1B';
  const quote={kind:'brand',model,url,sku,sourceUrl:'https://shop.m5stack.com/collections/all-products.atom',value:21,currency:'USD',observedOn:day};
  const offer={'@type':'Offer',sku,price:'21',priceCurrency:'USD',url:url+'?variant=567',availability:'https://schema.org/InStock'};
  const p={'@type':'Product',name:model,url,brand:{name:'M5Stack-Store'},sku,offers:[offer],
    image:'https://cdn.shopify.com/s/files/1/0056/7689/2250/files/test.webp',description:'Speech recognition. Custom wake words.'};
  const html='<title>'+model+'</title><script type="application/ld+json">'+JSON.stringify(p)+'</script>'+
    '<a href="https://docs.m5stack.com/en/products/sku/'+sku+'">Guide</a>'+'.'.repeat(70);
  const table='<h2 id="specifications" data-id="Specifications">Specifications</h2><div class="table-container"><table>'+
    '<tr><th>Specification</th><th>Parameter</th></tr>'+
    '<tr><td>Flash</td><td>8MB</td></tr><tr><td>PSRAM</td><td>8MB</td></tr>'+
    '<tr><td>SoC</td><td>ESP32-S3</td></tr><tr><td>Wi-Fi</td><td>2.4 GHz</td></tr>'+
    '<tr><td>Product Weight</td><td>6.6g</td></tr><tr><td>Package Size</td><td>40mm</td></tr>'+
    '<tr><td>Display</td><td>20</td><td>25</td></tr><tr><td>CPU</td><td>https://unsafe.test/</td></tr></table></div>';
  const page=html+'<script>'+table+'</script>'+table+'<table><tr><td>Flash</td><td>256GB</td></tr></table>';
  const input={day,rows:[{url,title:model,firstSeen:day,via:'direct',published:day,source:'M5Stack 官方商城上架记录'}],
    offers:[quote],get:async u=>response(u,200,page)};
  const b=await productBrief(input);
  assert.equal(b.counts.namedSpecPages,1);
  assert.equal(b.counts.withNamedFields,1);
  assert.equal(b.counts.nativeSpecs,0);
  const pairs=b.pages[0].native.specPairs;
  assert.deepEqual(pairs.map(p=>[p.label,p.value]),[['SoC','ESP32-S3'],['Flash','8MB'],['PSRAM','8MB'],['Wi-Fi','2.4 GHz'],['Product Weight','6.6g']]);
  assert.match(briefMarkdown(b),/Flash .8MB.、PSRAM .8MB./);
  assert.doesNotMatch(briefMarkdown(b),/256GB|unsafe\.test|40mm/);
  assert.deepEqual((await nativeFields(url,html+table+table,quote)).specPairs,[]);
  assert.deepEqual((await nativeFields(url,page,{...quote,sku:'other'})).specPairs,[]);
  const again=await productBrief({...input,previous:b,offers:[{...quote,value:99}]});
  assert.equal(again.counts.namedSpecPages,0);
  assert.equal(again.counts.withNamedFields,0);
  assert.doesNotMatch(briefMarkdown(again),/PSRAM .8MB./);
});

test('中文规格保留识别条件与范围，同名冲突、推荐品、隐藏区及非商品页不能提供参数',async()=>{
  const html='<title>FP01 传感器</title><h1>FP01 传感器</h1><div>货号</div><div class="content2">SEN0736</div>'+
    '<p>用户评价 简介 离线识别 相关数据</p>'+'-'.repeat(90);
  const list='<h3><strong>技术规格</strong></h3><ul><li>手势有效识别距离：良好光照条件下 0.1-1m，建议0.5m</li>'+
    '<li>手部关键点：21个关键点</li><li>人体骨架关键点：17个关键点</li><li>供电电压：3.3V–5V</li>'+
    '<li>尺寸：10cm</li><li>尺寸：33cm</li><li>价格：888元</li><li>显示：<a href="/">点击</a></li></ul>'+
    '<h3>配送清单</h3><ul><li>Flash：512GB</li></ul>';
  const q=await nativeFields(df,html+'<template>'+list+'</template>'+list);
  assert.deepEqual(q.specPairs.map(p=>p.value),['21个关键点','17个关键点','良好光照条件下 0.1-1m，建议0.5m','3.3V–5V']);
  assert.deepEqual((await nativeFields(df,html+list+list)).specPairs,[]);
  assert.equal((await nativeFields(df,html.replace('SEN0736','')+list)).specPairs,undefined);
  assert.equal((await nativeFields(story,html+list))?.specPairs,undefined);
});

test('商城、货号和单个销售规格都吻合才能记美元价，版本日期、商城时间和发现日分开',async()=>{
  const url='https://shop.m5stack.com/products/atoms3r-ai-chatbot-kit-8mb-psram-v1b';
  const model='AtomS3R AI Chatbot Kit v1B',sku='K147-V1B';
  const offer={'@type':'Offer',sku,price:'21.00',priceCurrency:'USD',url:url+'?variant=567',availability:'https://schema.org/InStock'};
  const p={'@type':'Product',name:model,url,brand:{name:'M5Stack-Store'},sku,offers:[offer],image:'https://cdn.shopify.com/s/files/1/0056/7689/2250/files/test.webp',
    description:'Custom wake words. Speech recognition. Specifications Specification Parameter 240MHz 8MB 2.4 GHz 1W 5V Package Size 8kg. Product Change 2026.12.4 Released AtomS3R AI Chatbot v1B (SKU:K147-V1B)'};
  const quote={kind:'brand',url,sourceUrl:'https://shop.m5stack.com/collections/all-products.atom',model,sku,value:21,currency:'USD',observedOn:day};
  const html=data=>'<title>'+model+' | M5Stack-Store</title><script type="application/ld+json">'+JSON.stringify(data)+'</script>'+
    '<main>'+model+' '+'.'.repeat(75)+'<a href="https://docs.m5stack.com/en/products/sku/'+sku+'">Guide</a></main>';
  const get=async u=>response(u,200,html(p));
  const rows=[{url,title:model,firstSeen:day,source:'M5Stack 官方商城上架记录',via:'direct',published:'2026-12-12'}];
  let calls=0;
  const first=await productBrief({day,rows,offers:[quote],keys,get,post:async()=>{calls++}});
  const data=first.pages[0].native;
  assert.equal(data.price.currency,'USD');
  assert.equal(data.price.value,21);
  assert.deepEqual(data.features,['语音识别','唤醒词']);
  assert.deepEqual(data.specs,['240MHz','8MB','2.4GHz','1W','5V']);
  assert.equal(first.counts.nativeCNY,0);
  assert.equal(first.counts.samePage,1);
  assert.equal(calls,0);
  assert.equal(first.groups[0].releaseDate,null);
  assert.equal(first.groups[0].latestReport,'2026-12-12');
  assert.match(briefMarkdown(first),/事件 2026-12-04，目录 2026-12-12/);
  const photo='https://cdn.shopify.com/s/files/1/0056/7689/2250/files/edition.webp?v=1234567';
  const noImage=async u=>response(u,200,html({...p,image:null}));
  const cached=await productBrief({day,rows,offers:[quote],get:noImage});
  assert.equal(cached.counts.withoutImageLead,1);
  const improved=await productBrief({day,rows,offers:[{...quote,image:photo}],previous:cached,
    get:async()=>{throw Error('not needed')}});
  assert.equal(improved.pages[0].attempts,1);
  assert.equal(improved.counts.withFields,1);
  assert.equal(improved.counts.samePage,0);
  assert.match(briefMarkdown(improved),/目录图 · 查源/);
  const mismatched=await productBrief({day,rows,offers:[{...quote,sku:'K147',image:photo}],previous:cached});
  assert.equal(mismatched.counts.withFields,0);
  assert.equal(mismatched.counts.withoutImageLead,0);
  assert.equal(improved.counts.withoutImageLead,0);
  const original=await productBrief({day,rows,offers:[{...quote,image:photo}],get});
  assert.equal(original.pages[0].native.image,p.image);
  const fresh=await productBrief({day,rows,offers:[{...quote,image:photo}],get:noImage});
  assert.equal(fresh.pages[0].native.image,photo);
  const current=await productBrief({day,rows:[{...rows[0],published:day}],offers:[quote],get});
  assert.equal(current.counts.reportToday,0);
  assert.equal(current.counts.catalogueToday,1);
  const changed=await productBrief({day,rows,previous:first,offers:[{...quote,value:28}],get});
  assert.equal(changed.pages[0].native.conflict,true);
  assert.equal(changed.counts.nativePrice,0);
  assert.equal(changed.counts.samePage,0);
  assert.equal((await nativeFields(url,html({...p,description:p.description.replace(sku,'K147')}),quote)).eventHint,undefined);
  const stale=await productBrief({day,rows,offers:[{...quote,observedOn:'2026-12-15'}],get});
  assert.equal(stale.pages[0].native.price,undefined);
  for(const q of [{sku:'K147'},{model:model+' Plus'},{currency:'CAD'},{value:22},{sourceUrl:'https://malformed.invalid'}])
    assert.equal((await nativeFields(url,html(p),{...quote,...q})).price,undefined);
  for(const o of [[offer,offer],[{...offer,availability:'https://schema.org/PreOrder'}],[{...offer,sku:'K147'}],
    [{...offer,priceCurrency:'EUR'}],[{...offer,url:url+'-pro?variant=567'}]])
    assert.equal((await nativeFields(url,html({...p,offers:o}),quote)).price,undefined);
  assert.equal(await nativeFields(url,html(p).replace('href="https://docs.m5stack.com','href="https://wrong.example.org'),quote),undefined);
});

test('产品图库只允许该商店和已核验的关联空间，拒绝其他租户、令牌和非图片',async()=>{
  const {shopImage}=await import('../brand-catalogue.mjs');
  const url='https://us.shelly.com/products/shelly-blu-gateway-gen3';
  const src='https://us.shelly.com/cdn/shop/files/BLU-Gen3.webp?v=1';
  assert.equal(shopImage(src,url),src);
  assert.equal(shopImage('/cdn/shop/files/BLU-Gen3.webp?v=1',url),src);
  const cdn='https://cdn.shopify.com/s/files/1/0887/9941/2565/files/gateway.png?width=820';
  assert.equal(shopImage(cdn,url),cdn);
  for(const bad of [cdn.replace('0887','0056'),src+'&token=123',src.replace('https:','http:'),src.replace('webp','json'),
    src.replace('us.shelly.com','shop.m5stack.com'),src.replace('BLU-Gen3','logo'),src.replace('/files/','/files/../../')])
    assert.equal(shopImage(bad,url),undefined);
});

test('美区单规格网关核对卖方、库存和本体参数，排除相邻商品与多规格区间',async()=>{
  const url='https://us.shelly.com/products/shelly-blu-gateway-gen3',model='Shelly BLU Gateway Gen3',sku='3800235261934';
  const sourceUrl='https://us.shelly.com/collections/new-shelly-products.atom';
  const org={'@type':['Organization','Brand'],'@id':'https://us.shelly.com/#/org',name:'Shelly USA'};
  const link={'@id':org['@id']},quote={kind:'brand',url,sourceUrl,model,sku,value:24.99,currency:'USD',observedOn:day};
  const spec={'@type':'UnitPriceSpecification',price:24.99,priceCurrency:'USD'};
  const item={'@type':'Product',name:model,sku,offers:{'@type':'Offer',url,seller:link,
    availability:'https://schema.org/InStock',priceSpecification:[spec]}};
  const html=items=>'<title>'+model+' - Shelly USA</title><script type="application/ld+json">'+JSON.stringify({
    '@graph':[org,{'@type':'ProductGroup',name:model,url,brand:[link],hasVariant:items}]})+'</script>'+
    'Sensors 240V '+model+' Regular price $24.99 In stock Smart Bluetooth-to-Wi-Fi gateway. Years Warranty '+
    'Specifications Quantity Value Physical 60x27x11 mm 10 g 5 V 8 MB Firmware capabilities 1200W';
  const native=await nativeFields(url,html([item]),quote);
  assert.equal(native.price.value,24.99);
  const table='<h2 id="ShellyBLUGatewayGen3-Specifications"><span></span>Specifications</h2><div class="kb-tablewrap"><table>'+
    '<tr><th>Quantity</th><th>Value</th></tr><tr><td colspan="2">Physical</td></tr>'+
    '<tr><td><p>Flash:</p></td><td>8 MB</td></tr><tr><td>Power consumption:</td><td>&lt; 1 W (up to 5 W peak)</td></tr></table></div>';
  assert.deepEqual((await nativeFields(url,html([item])+table,quote)).specPairs.map(x=>x.value),['8 MB','< 1 W (up to 5 W peak)']);
  assert.deepEqual((await nativeFields(url,html([item])+table.replace('Gen3','Gen4'),quote)).specPairs,[]);
  assert.deepEqual(native.specs,['60x27x11mm','10g','5V','8MB']);
  assert.equal((await nativeFields(url,html([item]).replace('In stock','No stock'),quote)).price,undefined);
  assert.equal(await nativeFields(url,html([item,item]),quote),undefined);
  assert.equal(await nativeFields(url,html([item]).replace('Shelly USA"', 'Other"'),quote),undefined);
});

test('泛用显示器、航天纪念新闻、传闻和企业上市不算新产品',()=>{
  for(const title of ['27 inch IPS Smart Monitor with webOS','Space robot legend Voyager 1 is now more than 1 light-day away',
    '美国人形机器人公司Agility上市 机器人月租约8500美元','消息称小米AI眼镜2代下月中旬上市'])
    assert.ok(['context','preview'].includes(productEvent({title})),title);
});

test('归并型号保留全部原始出处、价格冲突与地区，系列名不吞掉 Pro 和无型号标题',()=>{
  const indexed=['联想来酷外骨骼机器人行者ONE开售 6999元 - 科技网','联想推出来酷外骨骼机器人行者 ONE 助行设备，7999 元 - 记者报',
    '不到2公斤 来酷发布行者ONE外骨骼机器人','联想来酷外骨骼机器人行者 ONE Pro 6999元','联想来酷推出穿戴式助行外骨骼']
    .map((title,i)=>({title,url:'https://news.google.com/rss/articles/'+i,source:'索引',via:'index',firstSeen:day,published:day}));
  const groups=groupProducts([...indexed,{...indexed[0],firstSeen:'2026-12-12',url:story,via:'direct'},
    {title:'FP01 离线AI视觉识别传感器',url:df,firstSeen:day},{title:'FP01オフライン認識センサ',url:jp,firstSeen:day}],day);
  assert.equal(groups.length,4);
  const item=groups.find(g=>g.model?.includes('ONE'));
  assert.equal(item.links.length,4);
  assert.equal(item.links[0].url,story);
  assert.equal(item.firstSeen,'2026-12-12');
  assert.equal(item.releaseDate,null);
  assert.deepEqual(item.headlineCNY,[6999,7999]);
  assert.deepEqual(groups.find(g=>g.model?.includes('FP01')).targets,[df,jp]);
});

test('发布日期、开售、预售、固件、明年预告和评论分别处理，不将目录时间当首发',()=>{
  for(const [title,event] of [
    ['新款智能助行机器人 1 月 2 日发布','preview'],['12月17日首发上市智能助行机器人','preview'],
    ['发布机器人固件更新','update'],['智能眼镜今日开启预售','preorder'],['新款智能识别设备正式发售','sale'],
    ['AI 辅助工具首次亮相','announcement'],['对话具身智能机器人创始人','context'],['首发｜具身智能行业部署','context'],
    ['MolinX releases Neso robot-control models, dataset and code','context']
  ])assert.equal(productEvent({title,published:'2026-12-15'}),event,title);
  assert.equal(groupProducts(rows,day)[0].queue,'undated');
});

test('同日新见的旧原文明示旧日，保留检索时间、原报告时间和首发空值',async()=>{
  const url='https://www.aboutamazon.com/news/devices/echo-show-16-smart-display';
  const html='<title>Echo Show 16</title><meta property="article:published_time" content="2026-10-28T20:00:00Z">'+'.'.repeat(80);
  const b=await productBrief({day,rows:[{title:'Amazon introduces Echo Show 16',url,firstSeen:day,published:day}],
    get:async()=>response(url,200,html)});
  assert.equal(b.groups[0].queue,'older');
  assert.equal(b.groups[0].links[0].reportDate,day);
  assert.equal(b.groups[0].latestReport,'2026-10-29');
  assert.equal(b.groups[0].releaseDate,null);
  assert.equal(b.counts.reportToday,0);
  assert.equal(b.counts.firstSeen,1);
});

test('培训课程与专题网站留底，新镜框与新设备分开标注，索引不会意外提升背景稿',()=>{
  const titles=['Unitree G1 ロボットの実機で開発まで進む研修を国内で提供開始',
    'AI ロボット 関連企業データベースの特設サイトを公開','机器人培训课程上线'];
  const candidates=titles.flatMap((title,i)=>['direct','index'].map(via=>({
    firstSeen:day,published:day,source:'公开稿',via,title:title+' '+via,url:'https://example.org/'+i+'/'+via})));
  for(const g of groupProducts(candidates,day)){
    assert.equal(g.queue,'hold');
    assert.equal(g.targets.length,0);
  }
  assert.equal(productEvent({title:'体幹研修用ロボットを発表'}),'announcement');
  assert.equal(productEvent({title:'极米记得 AI 眼镜 MemoMind One 中框版本发售'}),'variant');
  assert.equal(productEvent({title:'AI 眼镜标准版开售'}),'sale');
});

test('商品页限定货号和正文，日元与人民币分离，不从导航、推荐商品或模糊币种造价',async()=>{
  const html='<title>FP01 传感器 - DFRobot</title><h1>FP01 传感器</h1><p>温湿度传感器 5G 24小时送达</p>'+
    '<div class="goodsMes" data-stock="3" data-price="129"></div><font id="ECS_SHOPPRICE">￥129.00 </font><div>货号</div><div class="content2">SEN0736</div>'+
    '<p>用户评价 简介 人脸识别 3.3V 3.3V 240ms -20°C 浏览历史 24小时</p>';
  const n=await nativeFields(df,html);
  assert.deepEqual(n.features,['人脸识别']);
  assert.deepEqual(n.specs,['3.3V','240ms','-20°C']);
  assert.equal(n.price.value,129);
  assert.equal(n.price.currency,'CNY');
  assert.equal(n.availability,'in-stock');
  const empty=await nativeFields(df,html.replace('data-stock="3"','data-stock="0"'));
  assert.equal(empty.price,undefined);
  assert.equal(empty.availability,'out-of-stock');
  assert.equal(empty.reportedPrices[0].value,129);
  const unknown=await nativeFields(df,html.replace('data-stock="3"',''));
  assert.equal(unknown.price,undefined);
  assert.equal(unknown.availability,'unverified');
  assert.equal((await nativeFields(df,html+'<span id="ECS_SHOPPRICE">￥5</span>')).price,undefined);
  assert.equal((await nativeFields(df,html,{value:139})).conflict,true);
  const product={'@type':'Product',name:'FP01',sku:'11505',offers:{'@type':'Offer',url:jp+'?variant=45',priceCurrency:'JPY',price:4411,availability:'https://schema.org/InStock'}};
  const store=p=>'<title>FP01 商品</title>'+'.'.repeat(80)+'<script type="application/ld+json">'+JSON.stringify(p)+'</script>';
  assert.equal((await nativeFields(jp,store(product))).price.currency,'JPY');
  assert.equal((await nativeFields(jp,store({...product,offers:[product.offers,product.offers]}))).price,undefined);
  assert.equal((await nativeFields(url,body)).specs.length,0);
});

test('左右手同组分货号，缺货、无库存信号或库存冲突时不列作可购价、不消耗补查额度',async()=>{
  const rows=['左手','右手'].map((side,i)=>({title:'Amazing Hand - オープンソースロボットハンド（'+side+'）',
    source:'Switch Science 上市记录',url:'https://www.switch-science.com/products/'+(10975+i),firstSeen:day,
    published:'2026-12-14',via:'direct'}));
  const markup=(row,availability,n=0)=>{
    const sku=row.url.split('/').at(-1);
    const p={'@type':'Product',sku,name:row.title,offers:{'@type':'Offer',price:20302,priceCurrency:'JPY',url:row.url,availability}};
    return '<title>'+row.title+'</title><script type="application/ld+json">'+JSON.stringify(p)+'</script>'+
      '商品コード: SEEED-'+sku+' 在庫数: '+n+' ステータス 差動制御 '+'.'.repeat(62);
  };
  let requests=0;
  const b=await productBrief({day,rows,keys,pause:noPause,post:async()=>{requests++},
    get:async u=>response(u,200,markup(rows.find(r=>r.url===u),'http://schema.org/OutOfStock'))});
  assert.equal(b.groups.length,1);
  assert.deepEqual(b.groups[0].eventHints,['catalogue']);
  assert.equal(b.counts.nativePrice,0);
  assert.equal(requests,0);
  assert.deepEqual(b.pages.map(p=>p.native.supplierSku),['SEEED-10975','SEEED-10976']);
  assert.deepEqual(b.pages.map(p=>p.native.reportedPrices[0].variant),['左手','右手']);
  assert.match(briefMarkdown(b),/左手 日本店标价（缺货） JPY 20302/);
  assert.equal((await nativeFields(rows[0].url,markup(rows[0],'https://schema.org/InStock'))).price,undefined);
  assert.equal((await nativeFields(rows[0].url,markup(rows[0],undefined,1))).availability,'unverified');
});

test('阻断外域、查询参数、索引、限制页和换型号跳转，不向平台转发非商品网址',async()=>{
  for(const u of [url+'?token=123',url+'#foo',url.replace('item.','user@item.'),url.replace('.cn/','.cn.evil.example/'),
    'https://127.0.0.1/goods-4379.html','https://news.google.com/rss/articles/abcd',url.replace('https:','http:')])
    assert.equal(productTarget(u),undefined);
  let calls=0;
  for(const r of [response(url,403),response(url,429),response(url+'1'),response(url,200,'<title>Access denied</title>')]){
    const b=await productBrief({day,rows,get:async()=>r,keys,post:async()=>{calls++}});
    assert.equal(b.counts.readable,0);
    assert.deepEqual(b.days[0].usage,{firecrawl:0,apify:0});
  }
  assert.equal(calls,0);
  const fake=apify();fake.metadata.title+=' Pro';
  assert.equal(supplement('apify',page,fake).status,'model-mismatch');
  assert.equal(supplement('firecrawl',page,firecrawl(url+'/')).status,'unverified-destination');
  const sku=apify();sku.markdown=sku.markdown.replace('QY21Y06862','OTHER');
  assert.equal(supplement('apify',page,sku).status,'sku-unconfirmed');
});

test('补查仅提供同页线索，冲突价格不自动选取，规格排除售后文字',()=>{
  const conflict=apify();conflict.markdown+=' ¥ 待发布 原价 ¥ 7999 看了又看 商城价 ¥ 199';
  assert.deepEqual(supplement('apify',page,conflict),{status:'conflict',prices:[6999,7999],currency:'CNY'});
  assert.deepEqual(supplement('firecrawl',page,firecrawl()),{status:'review',specs:['1200mAh','1.7kg','3.3V'],credits:1});
  assert.equal(page.native.price,undefined);
});

test('云端凭据只传给所属服务，贴反、带引号、截断或换行时不发出请求',async()=>{
  const a='apify_api_'+'a'.repeat(32),f='fc-'+'f'.repeat(32);
  const pair=(apify,firecrawl)=>providerKeys({APIFY_TOKEN:apify,FIRECRAWL_API_KEY:firecrawl});
  assert.deepEqual(pair(' '+a+' ',f+'\n'),{apify:a,firecrawl:f});
  assert.deepEqual(pair(),{apify:'',firecrawl:''});
  assert.deepEqual(pair(a,'bad'),{apify:a,firecrawl:null});
  for(const invalid of [pair(f,a),pair(a+'\n'+a,'"'+f+'"'),pair('apify_api_short','fc-short')]){
    let sent=0;
    const b=await productBrief({day,rows,keys:invalid,get:async u=>response(u),post:async()=>{sent++}});
    assert.equal(sent,0);
    assert.equal(b.providers.apify,'格式异常，未发送');
    assert.equal(b.providers.firecrawl,'格式异常，未发送');
    assert.deepEqual(b.days.at(-1).usage,{firecrawl:0,apify:0});
    assert.doesNotMatch(JSON.stringify(b)+briefMarkdown(b),/apify_api_|fc-ffff/);
  }
});

test('无密钥不调用，后续接入只填缺口，不重复计数，不把令牌或原始正文写入报告',async()=>{
  let hits=0,posts=[];
  const request=async u=>{hits++;return response(u)};
  const post=async(endpoint,options)=>{
    const input=options.method==='GET'?Object.fromEntries(new URL(endpoint).searchParams):JSON.parse(options.body);
    if(options.method==='GET'){
      assert.equal(options.body,undefined);
      assert.deepEqual(input,{url,formats:'markdown',wait:'2500'});
      assert.ok(!endpoint.includes(keys.apify));
    }else assert.equal(options.method,'POST');
    posts.push([endpoint,options.redirect,input.url,options.headers.Authorization]);
    const obj=endpoint.includes('firecrawl')?firecrawl(input.url):apify(input.url);
    return Response.json({...obj,unused:'private text'});
  };
  const base=await productBrief({day,rows,get:request,post});
  assert.equal(posts.length,0);
  const one=await productBrief({day,rows,keys,get:request,post,previous:base});
  const two=await productBrief({day,rows,keys,get:request,post,previous:one});
  assert.equal(hits,1);
  assert.equal(posts.length,2);
  assert.deepEqual(posts[0],['https://api.firecrawl.dev/v2/scrape','error',url,'Bearer '+keys.firecrawl]);
  assert.deepEqual(posts[1],['https://web-fetch.apify.actor/?url='+encodeURIComponent(url)+'&formats=markdown&wait=2500','error',url,'Bearer '+keys.apify]);
  assert.equal(two.days.length,1);
  assert.equal(two.counts.specHints,1);
  assert.equal(two.counts.issued,0);
  assert.match(briefMarkdown(two),/API 返回 200 和 JSON 1 页，同址目标返回 200 1 页，新增待核字段 1 页/);
  assert.equal(two.counts.priceHints,1);
  assert.equal(two.counts.nativePrice,0);
  assert.match(briefMarkdown(two),/规格 API HTTP 200 JSON · 目标页 HTTP 200 · 同址 · 待复核/);
  assert.match(briefMarkdown(two),/价格 API HTTP 200 JSON · 目标页 HTTP 200 · 同址 · 待复核/);
  assert.doesNotMatch(JSON.stringify(two)+briefMarkdown(two),/sample-one|sample-two|private text/);
  const tomorrow=await productBrief({day:'2026-12-17',rows,keys,get:request,post,previous:two});
  assert.equal(posts.length,2);
  assert.equal(tomorrow.days.length,2);
  assert.equal(tomorrow.counts.priceHints,0);
});

test('通用工作站、转接板及世界模型保留原始链接，不进入硬件优先核查',()=>{
  const examples=['MINIX Launches ER949-AI Ultra Mini Workstation with Integrated Hardware Monitoring Display',
    'Raspberry Pi Smart Display Module - CM5转英特尔SDM适配板','机器人世界模型 3.2 发布'];
  const grouped=groupProducts(examples.map((title,i)=>({title,url:story+'-'+i,firstSeen:day,published:day})),day);
  assert.ok(grouped.every(g=>g.queue==='hold'&&g.targets.length===0));
});

test('同一发布的新闻和原厂报道归在一起，厂商原文的事件类型不自动计首发',async()=>{
  const press='https://www.huaweicloud.com/news/2026/20261215104146222.html';
  const content='<title>华为云与元汐发布 AI 硬件方案</title><div class="news-detail-date"><span>2026-12-15</span></div>'+
    '[中国，上海，2026年12月15日] 今天，华为云与元汐联合发布多场景交互AI硬件解决方案，首款AI硬件“元力星星”在发布会上亮相。';
  const rows=[{url:story,title:'华为云联手任意门、元汐发布 AI 硬件方案，首款终端“元力星星”亮相'},
    {url:press,title:'华为云携手任意门、元汐发布多场景交互AI硬件解决方案 · “元力星星”'}].map(x=>({...x,firstSeen:day,published:'2026-12-15'}));
  const b=await productBrief({day,rows,get:async u=>response(u,200,content)});
  assert.equal(b.groups.length,1);
  assert.equal(b.groups[0].links[0].url,press);
  assert.equal(b.groups[0].releaseDate,null);
  assert.deepEqual(b.groups[0].evidence[0].event,{type:'厂商宣布亮相',on:'2026-12-15'});
  assert.match(briefMarkdown(b),/厂商宣布亮相/);
});

test('发售历史与实时价格分开，首发优惠、建议零售价和境外预售不充当在售价',async()=>{
  const original='<title>产品历史价格</title><span id="pubtime_baidu">2026/11/23 19:04:06</span>'+
    '<div id="paragraph">来酷行者 ONE 穿戴设备 将于 11 月 28 日发售，定价为 7999 元，首发价 6999 元。'+'.'.repeat(35)+'</div>';
  const a=await nativeFields(story,original);
  assert.equal(a.articleDate,'2026-11-23');
  assert.deepEqual(a.reportedPrices.map(p=>[p.basis,p.value]),[['定价',7999],['首发价',6999]]);
  assert.equal(a.price,undefined);
  const geo='https://geoshake.org/geoshake-t1-pro';
  const item={'@type':'Product',brand:{name:'GeoShake'},name:'GeoShake T1 Pro',offers:{
    '@type':'Offer',url:geo,priceCurrency:'USD',availability:'https://schema.org/PreOrder',price:'299.00'}};
  const markup=p=>'<title>GeoShake T1 Pro</title><script type="application/ld+json">'+JSON.stringify({'@graph':[p]})+
    '</script>Pre-order for $299 . Regular price $499. Ships from mid-January 2027.';
  const g=await nativeFields(geo,markup(item));
  assert.equal(g.price,undefined);
  assert.deepEqual(g.reportedPrices.map(p=>[p.currency,p.value]),[['USD',299],['USD',499]]);
  assert.equal((await nativeFields(geo,markup({...item,name:'GeoShake T1'}))),undefined);
});

test('相邻关联商品与组合价不污染当前 SKU 报价',()=>{
  const model='Raspberry Pi Smart Display Module',url='https://www.waveshare.net/shop/Raspberry-Pi-Smart-Display-Module.htm';
  const p={url,native:{model,title:model,sku:'35984',specs:[]}};
  const reply=apify(url);
  reply.metadata.title=model;
  reply.markdown=model+' 价格 ¥228_.00_ 型号 '+model+' SKU 35984 品牌 Raspberry Pi 关联商品 价格 ¥39.39 组合价 ¥230.28';
  assert.deepEqual(supplement('apify',p,reply),{status:'review',prices:[228],currency:'CNY'});
});

test('从商城的精确商品编号认款，排除导航价、优惠、缺货和无法确认的 SKU',async()=>{
  const store='https://www.mi.com/shop/buy/detail?product_id=26029';
  const model='Xiaomi 智能音箱 2 Pro',title=model+'立即购买-小米商城';
  const info={product_id:'26029',name:model,price:'',market_price:'',is_multi_price:false,is_enable:true};
  const markup=p=>'<title>'+title+'</title><nav>4K电视 3999元 12GB</nav><script>var data='+JSON.stringify({product_info:p})+'</script>';
  assert.equal(productTarget(store),store);
  for(const extra of ['&next=https://example.com','&product_id=25988','#cart','/','0'])assert.equal(productTarget(store+extra),undefined);
  const native=await nativeFields(store,markup(info));
  assert.equal(native.productId,info.product_id);
  assert.deepEqual(native.specs,[]);
  assert.equal(native.price,undefined);
  assert.equal((await nativeFields(store,markup({...info,price:'659'}))).price,undefined);
  assert.equal((await nativeFields(store,markup({...info,price:'659'}))).reportedPrices[0].value,659);
  assert.equal(await nativeFields(store,markup({...info,name:model+' Max'})),undefined);
  assert.equal(await nativeFields(store,markup({...info,product_id:'25988'})),undefined);
  const p={url:store,native};
  const a=apify(store);a.metadata.title=title;
  a.markdown='电视 3999 元 [用户评价](https://www.mi.com/shop/comment/26029.html)\n## '+model+
    '\n小米自营\n659 元~799 元~\n预约中_￥_659\n优惠券 60元 该地区暂时缺货\n选择颜色\n小米自营 维修 12 元';
  const r=supplement('apify',p,a);
  assert.equal(r.status,'conflict');
  assert.deepEqual(r.prices,[659,799]);
  assert.deepEqual(r.conditions,['预约','缺货','优惠','多规格','多价']);
  a.markdown=a.markdown.replace('26029','25988');
  assert.equal(supplement('apify',p,a).status,'model-mismatch');
});

test('原始事件和报道跨日时同时展示，外链、换稿与同场其他型号均不得串用',async()=>{
  const docId='pudu-robotics-gitex-global-2026-d9-smart-mall-en';
  const u='https://www.pudurobotics.com/en/news/'+docId;
  const title='Pudu Robotics Debuts Upgraded PUDU D9 Humanoid at GITEX GLOBAL 2026';
  const row={title,url:u,firstSeen:day,published:'2026-12-11'};
  const data={docId,title,jumpUrl:'/news/'+docId,isOutUrl:false,date:row.published,
    content:'Dubai, UAE, December 10, 2026 – Pudu Robotics today unveiled its upgraded PUDU D9. At GITEX the upgraded PUDU D9 is a bipedal robot using all-terrain perception. Besides showcasing D9, the PUDU D5: 20kg and 5V.'};
  const markup=data=>'<title>'+title+'</title><script id="__NEXT_DATA__" type="application/json">'+JSON.stringify({props:{pageProps:{data}}})+'</script>';
  const native=await nativeFields(u,markup(data));
  assert.equal(native.eventHint.on,'2026-12-10');
  assert.equal(native.articleDate,'2026-12-11');
  assert.deepEqual(native.features,['地形感知']);
  assert.deepEqual(native.specs,[]);
  assert.equal(await nativeFields(u,markup({...data,isOutUrl:true})),undefined);
  assert.equal(await nativeFields(u,markup({...data,docId:'another'})),undefined);
  const index={...row,title:'普渡机器人在GITEX发布升级版D9人形机器人及多机器人智慧商场方案 - QQ News',
    url:'https://news.google.com/rss/articles/story',via:'index'};
  const b=await productBrief({day,rows:[row,index],get:async()=>response(u,200,markup(data))});
  assert.equal(b.groups.length,1);
  assert.equal(b.groups[0].releaseDate,null);
  assert.match(briefMarkdown(b),/事件 2026-12-10，报道 2026-12-11/);
});

test('报价只在稿件正文提取，不采相邻新闻、上代价或商品广告',async()=>{
  const media='https://www.gizmochina.com/2026/12/10/xiaomi-ai-glasses-pro-launches-with-4k-recording-and-eye-tracking/';
  const html='<title>Xiaomi AI Glasses Pro launches with 4K recording</title><div class="td-post-content tagdiv-type">'+
    'The Xiaomi AI Glasses Pro retails at 2,799 yuan in China. Eye tracking is supported. Prior glasses launched at 1,999 yuan.</div>'+
    '<div class="td-post-source-tags">Smart home control, 30W, 3999 yuan</div>';
  const n=await nativeFields(media,html);
  assert.deepEqual(n.features,['眼动追踪']);
  assert.deepEqual(n.specs,[]);
  assert.deepEqual(n.reportedPrices.map(x=>x.value),[2799]);
  assert.equal(n.price,undefined);
  const chinese=await nativeFields(story,'<title>音箱开售</title><div class="post_content" id="paragraph"><p>智能音箱今日开售，到手价 599 元。支持全屋控制和无线连接，发布会同时展示一系列智能设备。'+'.'.repeat(55)+'</p><p class="ad-tips">其他商品售价 9,990 元</p></div>');
  assert.deepEqual(chinese.reportedPrices.map(x=>[x.value,x.basis]),[[599,'到手价']]);
  const framed=await nativeFields(story,'<title>AI 眼镜中框版本开售</title><div id="paragraph"><div class="tougao-user">感谢用户</div>'+
    '<p>中框版本零售价 2999 元。</p><dir>广告售价 100 元</dir>'+'.'.repeat(62)+'</div><p>推荐商品售价 999 元</p>');
  assert.deepEqual(framed.reportedPrices.map(x=>[x.value,x.basis]),[[2999,'零售价']]);
});

test('两篇稿件同款同口径价格有分歧时列原文，不用到手价或众筹价消除冲突',async()=>{
  const it='https://www.ithome.com/1/041/923.htm',news='https://news.mydrivers.com/1/1173/1173378.htm';
  const rows=[{title:'小米智能屏显开关 2（双开四键）开售',url:it},{title:'小米智能屏显开关2开售：四控开关',url:news}]
    .map(x=>({...x,firstSeen:day,via:'direct',published:'2026-12-15'}));
  const story='<title>小米智能屏显开关 2 开售</title><div id="paragraph">定价 198.8 元，到手价 178.92 元，控制智能家居自动化场景。'+'.'.repeat(62)+'</div>';
  const release='<title>小米智能屏显开关2开售</title><div class="news_bt1_left"> 2026-12-15 10:43:18</div>'+
    '<div class="news_info">今天正式现货开售，定价179元，相比众筹时的159元稍贵。'+'.'.repeat(60)+'</div><p>其他商品定价1999元</p>';
  const b=await productBrief({day,rows,get:async u=>response(u,200,u===it?story:release)});
  assert.equal(b.groups.length,1);
  assert.equal(b.groups[0].releaseDate,null);
  assert.equal(b.counts.nativeCNY,0);
  assert.equal(b.counts.priceConflicts,1);
  assert.deepEqual(b.groups[0].reportedPriceConflicts[0].items.map(x=>x.value).sort((a,b)=>a-b),[179,198.8]);
  assert.match(briefMarkdown(b),/原文报价冲突/);
  const n=b.pages.find(p=>p.url===news).native;
  assert.equal(n.eventHint.on,'2026-12-15');
  assert.deepEqual(n.reportedPrices.map(x=>x.value),[179]);
  assert.equal(await nativeFields(news,release.replace('news_info','nav')),undefined);
  assert.equal(productTarget(news+'?redirect=1'),undefined);
  assert.equal(groupProducts([rows[0],{...rows[1],title:'小米智能屏显开关2 Pro开售：四控开关'}],day).length,2);
});

test('近期投稿可减少同款跨站补查，保留出处，不把系列当同货号，不拦截独立更新',async()=>{
  const arduino='https://www.waveshare.net/shop/Arduino-VENTUNO-Q.htm';
  const covered=new Set([df,'https://store.arduino.cc/products/ventuno-q',url]);
  const inputs=[{url:jp,title:'FP01 日本店同货号传感器'},{url:arduino,title:'Arduino VENTUNO Q 开发板'},...rows]
    .map(x=>({...x,firstSeen:day,published:day}));
  let calls=0;
  const b=await productBrief({day,covered,rows:inputs,keys,get:async()=>{calls++},post:async()=>{calls++}});
  assert.equal(calls,0);
  assert.equal(b.counts.covered,3);
  assert.equal(b.counts.reportToday,0);
  assert.equal(b.counts.groups,3);
  assert.deepEqual(new Set(b.groups.flatMap(g=>g.links.map(x=>x.url))),new Set([jp,arduino,url]));
  assert.match(briefMarkdown(b),/同系列 VENTUNO Q，规格需另核/);
  const update=await productBrief({day,covered,rows:[{...rows[0],title:name+' 固件更新',published:day}],get});
  assert.equal(update.counts.covered,0);
  assert.equal(update.counts.readable,1);
});

test('同稿开售日冲突和单个未来销售日均隔离，稿件日期不得充当开售日',async()=>{
  const u='https://prtimes.jp/main/html/rd/p/000000003.000196044.html';
  const title='Tradeisland AIロボット 日本発売';
  const article=dates=>'<title>'+title+'</title><meta property="article:published_time" content="'+day+'">'+
    '<article id="js-heatmap-subject-area"><h1>'+title+'</h1>'+dates+' 専用ソフトウェアと技術支援付き。'.repeat(6)+'</article><aside>2028年2月1日発売</aside>';
  const run=dates=>productBrief({day,rows:[{title,url:u,firstSeen:day,published:day}],get:async()=>response(u,200,article(dates))});
  const b=await run('2027年12月21日（火）発売。2026年12月21日（月）より販売を開始いたします。');
  assert.equal(b.counts.hold,1);
  assert.equal(b.counts.reportToday,0);
  assert.equal(b.counts.salesReview,1);
  assert.deepEqual(b.groups[0].salesReview.dates,['2026-12-21','2027-12-21']);
  assert.equal(b.groups[0].releaseDate,null);
  assert.match(briefMarkdown(b),/开售日期不一致/);
  assert.equal((await run('2026年12月17日に発売')).groups[0].queue,'hold');
  assert.equal((await run('2026年12月16日発売 2026年2月30日発売')).counts.other,1);
  assert.equal((await run('2026年12月15日に発売。2026年12月15日より販売開始')).counts.salesReview,0);
});

test('图链只对优先候选检查响应头，限同域、二进制大小和图片类型，不记重定向响应',async()=>{
  const rows=['a','b','c','d','e','f','g'].map((id,i)=>({title:'智能控制器 '+i,firstSeen:day,published:day,
    url:'https://www.gizmochina.com/2026/12/16/device-'+id+'/'}));
  const urls=['https://www.dfrobot.com.cn/1.png','https://www.dfrobot.com.cn/2.png','https://www.ithome.com/3.png',
    'https://www.gizmochina.com/4.jpg','https://www.lg.com/5.png','https://www.ithome.com/6.png?token=abc','https://unsafe.invalid/7.png'];
  const pages=rows.map(({url},i)=>({url,day,status:'ok',attempts:1,native:{title:'智能设备',specs:[],image:urls[i]}}));
  const seen=[];
  const head=async(url,kind,o)=>{
    seen.push([url,kind,o.method]);
    return {status:200,url:url.includes('3.png')?url+'/changed':url,
      headers:{'content-type':url.includes('4.jpg')?'text/html':'image/png','content-length':56000}};
  };
  const b=await productBrief({day,rows,head,previous:{day,schema:1,pages,days:[{day,usage:{firecrawl:0,apify:0}}]}});
  assert.equal(seen.length,3);
  assert.equal(new Set(seen.map(v=>new URL(v[0]).hostname)).size,3);
  assert.ok(seen.every(v=>urls.slice(0,5).includes(v[0])&&v[1]==='image'&&v[2]==='HEAD'));
  assert.equal(b.counts.imageChecked,3);
  assert.equal(b.counts.imageHeaders,b.pages.filter(p=>p.imageCheck&&![urls[2],urls[3]].includes(p.native.image)).length);
  const after=await productBrief({day,rows,head,previous:b});
  assert.equal(new Set(seen.map(v=>v[0])).size,seen.length);
  assert.equal(after.counts.imageChecked,5);
  assert.equal(after.counts.imageHeaders,3);
  assert.doesNotMatch(briefMarkdown(after),/changed|unsafe\.invalid|token=abc/);
});

test('国际商店只认可 JSON、正文与供应商货号一致的明价，演示上传只用来排除旧产品',async()=>{
  const home='https://www.dfrobot.com.cn/goods-4346.html',global='https://www.dfrobot.com/product-3135.html';
  const model='Gravity AI Pose Detection Sensor',sku='SEN0670';
  const offer={'@type':'Offer',url:global,price:29.9,priceCurrency:'USD',availability:'https://schema.org/InStock'};
  const make=(offers,code=sku)=>'<title>'+model+'</title><script type="application/ld+json">'+JSON.stringify([
    {'@type':'Product',name:model,sku:code,brand:{name:'DFRobot'},offers},
    {'@type':'VideoObject',name:model,uploadDate:'2026-08-19T16:00:00Z'}])+'</script>'+
    '<div class="product-prices d-flex">$29.90</div> <div class="product-sku">SKU: '+code+'</div>'+'-'.repeat(80);
  const cn='<title>AI姿态传感器</title><h1>AI姿态传感器</h1><div class="goodsMes" data-stock="有货" data-price="169.00"></div><font id="ECS_SHOPPRICE">￥169</font>'+
    '<div>货号</div><div class="content2">'+sku+'</div><p>用户评价 简介 姿态识别 3.3V 240ms -20°C 浏览历史</p>';
  const inputs={day,rows:[{url:home,title:'AI 传感器',firstSeen:day}],get:async u=>response(u,200,u===home?cn:make(offer))};
  const b=await productBrief(inputs);
  assert.equal(b.counts.nativePrice,2);
  assert.equal(b.counts.nativeCNY,1);
  assert.equal(b.groups[0].crossCheck.match,true);
  assert.equal(b.groups[0].queue,'older');
  assert.equal(b.groups[0].latestReport,null);
  assert.equal(b.groups[0].releaseDate,null);
  assert.match(briefMarkdown(b),/国际站 USD 29.9/);
  const spec='<h4>Specification </h4><div><li>Hand Keypoints: 21 keypoints</li><li>Supply Voltage: 3.3V–5V</li></div>'+
    '<h4>Shipping List</h4><li>Weight: 2kg</li>';
  const same=await nativeFields(global,make(offer)+spec);
  assert.deepEqual(same.specPairs.map(p=>p.value),['21 keypoints','3.3V–5V']);
  assert.equal(await nativeFields(global,make(offer,'DFR1303')+spec),undefined);
  assert.equal((await nativeFields(global,make({...offer,price:100}))).price,undefined);
  assert.equal((await nativeFields(global,make({...offer,url:home}))).price,undefined);
  assert.equal((await nativeFields(global,make({...offer,availability:'https://schema.org/OutOfStock'}))).price,undefined);
  assert.equal(await nativeFields(global,make(offer,'DFR1303')),undefined);
});

test('原站拒绝、服务 HTTP 拒绝、服务返回目标页拒绝三种情况分开，不留响应正文',async()=>{
  const blocked=await productBrief({day,rows,keys,get:async()=>response(url,403),post:()=>assert.fail('blocked origin')});
  assert.match(briefMarkdown(blocked),/原站 HTTP 403/);
  assert.equal(blocked.counts.restricted,1);
  assert.match(briefMarkdown(blocked),/已配置，今日尚未请求/);
  assert.deepEqual(blocked.days.at(-1).usage,{firecrawl:0,apify:0});
  const post=async endpoint=>{
    if(endpoint.includes('firecrawl'))return Response.json({error:'private error text'},{status:403});
    return Response.json({...apify(),fetch:{loadedUrl:url,httpStatusCode:403},details:'private error text'});
  };
  const b=await productBrief({day,rows,keys,get,post});
  assert.equal(b.pages[0].status,'ok');
  assert.deepEqual(b.pages[0].firecrawl,{apiStatus:403,status:'paused-403'});
  assert.deepEqual(b.pages[0].apify,{apiStatus:200,json:true,targetStatus:403,urlMatches:true,status:'unverified-destination'});
  assert.deepEqual(b.days.at(-1).paused,['firecrawl']);
  assert.equal(b.counts.priceHints,0);
  const text=briefMarkdown(b);
  assert.match(text,/规格 API HTTP 403 · 服务当日暂停/);
  assert.match(text,/API 返回 200 和 JSON 1 页，同址目标返回 200 0 页，新增待核字段 0 页/);
  assert.match(text,/价格 API HTTP 200 JSON · 目标页 HTTP 403 · 同址 · 目标未核实/);
  assert.doesNotMatch(text+JSON.stringify(b),/private error text|sample-one|sample-two/);
});

test('只记录可验证的 JSON 响应及有限目标信息，不接受登录 HTML、错误格式、重定向或异址',async()=>{
  for(const reply of [
    new Response('<html>sign in</html>',{headers:{'Content-Type':'text/html'}}),
    new Response('invalid',{headers:{'Content-Type':'application/json'}}),
    new Response(JSON.stringify(apify()),{headers:{'Content-Type':'application/jsonp'}}),
    Response.json([apify()]),Response.json(null),
    {...Response.json(apify()),status:200,redirected:true,body:null},
    Response.json(apify(),{status:202})
  ]){
    const b=await productBrief({day,rows,keys:{apify:keys.apify},get,post:async()=>reply});
    assert.equal(b.pages[0].apify.apiStatus,reply.status);
    assert.equal(b.pages[0].apify.json,undefined);
    assert.equal(b.counts.priceHints,0);
  }
  const fake='https://example.org/sign-in?token=do-not-persist';
  const b=await productBrief({day,rows,keys,get,post:async e=>Response.json(e.includes('firecrawl')?firecrawl(fake):apify(fake))});
  for(const k of Object.keys(keys)){
    assert.deepEqual(b.pages[0][k],{apiStatus:200,json:true,targetStatus:200,urlMatches:false,status:'unverified-destination'});
  }
  assert.doesNotMatch(briefMarkdown(b)+JSON.stringify(b),/do-not-persist/);
  assert.equal(b.counts.specHints+b.counts.priceHints,0);
});

test('参展计划保留为预告，真实首发和独立发售不受影响',async()=>{
  const items=['1,911 Parcels an Hour: X Square Robot Brings High-Speed Logistics Technology to CES Debut',
    'Acme will make its CES debut','X3 smart robot will demonstrate navigation at MWC',
    'Acme smart sensor set to exhibit at IFA'];
  const b=await productBrief({day,rows:items.map((title,i)=>({title,firstSeen:day,published:day,url:story+'-'+i}))});
  assert.equal(b.counts.hold,items.length);
  assert.equal(b.counts.reportToday,0);
  assert.ok(b.groups.every(g=>g.eventHints.includes('preview')&&g.targets.length===0));
  for(const title of ['Acme launches a smart robot ahead of CES','Sensor debuts at CES',
    'Company unveils smart robot today and will demonstrate it at CES'])
    assert.equal(productEvent({title}),'announcement',title);
  assert.equal(productEvent({title:'Robot now available and will showcase skills at CES'}),'sale');
});

test('服务错误保持原站可读，按次计入配额，每轮各一次、每日各二次，限流后当日停用',async()=>{
  let calls=0,previous={};
  const post=async(endpoint)=>{
    calls++;
    if(endpoint.includes('apify'))return Response.json({error:'do not persist'},{status:429});
    throw Error('do not persist');
  };
  const many=[1,2,3].map(i=>({...rows[0],title:'测试传感器 '+i,url:'https://item.lenovo.com.cn/product/105903'+i+'.html'}));
  for(let i=0;i<4;i++){
    previous=await productBrief({day,rows:many,keys,get,post,previous,pause:noPause});
    if(!i)assert.equal(calls,2);
  }
  assert.deepEqual(previous.days[0].usage,{firecrawl:2,apify:1});
  assert.equal(calls,3);
  assert.equal(previous.counts.readable,3);
  assert.doesNotMatch(JSON.stringify(previous),/do not persist/);
});

test('官方两个版本的建议零售价各归其型，商城报价与目录冲突不计清晰人民币价',async()=>{
  const u='https://www.garmin.com.cn/news/garmin/garmin-edge-explore3/';
  const html='<title>Edge Explore 3 系列</title>Edge Explore 3 GPS 智能碳骑迹码表官方建议零售价 3,190 元，Edge Explore 3 Plus GPS 智能碳骑迹码表官方建议零售价 3,990 元。';
  const n=await nativeFields(u,html);
  assert.deepEqual(n.reportedPrices.map(x=>[x.variant,x.value]),[['Edge Explore 3',3190],['Edge Explore 3 Plus',3990]]);
  const detail='<title>FP01 传感器</title><h1>FP01 传感器</h1><meta property="og:image" content="https://ws.dfrobot.com.cn/FP01.jpg">'+
    '<div class="goodsMes" data-stock="3" data-price="129"></div><font id="ECS_SHOPPRICE">￥129.00 </font><div>货号</div><div class="content2">SEN0736</div>'+
    '<p>用户评价 简介 人脸识别 3.3V 240ms -20°C 浏览历史 24小时</p>';
  const item={url:df,title:'FP01 传感器',firstSeen:day};
  const b=await productBrief({day,rows:[item],offers:[{url:df,listedCNY:199,observedOn:day,sourceUrl:'https://www.dfrobot.com.cn/'}],
    get:async()=>response(df,200,detail)});
  assert.equal(b.counts.nativePrice,0);
  assert.equal(b.counts.nativeCNY,0);
  assert.equal(b.counts.nativeFeatures,1);
  assert.equal(b.counts.nativeImages,1);
  const md=briefMarkdown(b);
  for(const line of ['SEN0736','人脸识别','240ms','型号或价格冲突','[查源](<https://ws.dfrobot.com.cn/FP01.jpg>)'])assert.ok(md.includes(line),line);
  assert.doesNotMatch(md,/!\[|24小时|CNY 129/);
});

test('SKU 必须出现在本体区域，不能拿同前缀货号或配件货号过关',()=>{
  const reply=apify();
  reply.markdown=reply.markdown.replace('QY21Y06862','QY21Y068621')+' 关联商品 QY21Y06862';
  assert.equal(supplement('apify',page,reply).status,'sku-unconfirmed');
});

test('读通率与队列完成度分开统计，限额待查、缓存、队列缩小和跨日不会重复累计',async()=>{
  const many=[1,2,3,4].map(i=>({...rows[0],title:'设备 '+i,url:'https://item.lenovo.com.cn/product/105903'+i+'.html'}));
  const check=async(previous={},items=many,time=day)=>productBrief({day:time,rows:items,previous,get,pause:noPause});
  const a=await check(),b=await check(a),c=await check(b);
  assert.equal(a.counts.readable,2);
  assert.equal(a.counts.targets,4);
  assert.equal(a.counts.pending,2);
  assert.equal(a.counts.issued,2);
  assert.match(briefMarkdown(a),/已检查 \*\*2 \/ 4\*\*，还有 2 页未检查/);
  assert.equal(b.counts.pending,0);
  assert.equal(b.counts.issued,2);
  assert.equal(c.counts.issued,0);
  const small=await check(c,many.slice(0,1));
  assert.equal(small.counts.targets,1);
  assert.equal(small.counts.pending,0);
  assert.equal(small.counts.issued,0);
  const tomorrow=await check(small,many,'2026-12-17');
  assert.equal(tomorrow.counts.pending,2);
  assert.equal(tomorrow.days[0].counts.targets,1);
});

test('并行抓取时同域最多两页，当日暂停不会因旧页面离开队列而失效',async()=>{
  const many=[1,2,3,4].map(i=>({...rows[0],title:'设备 '+i,url:'https://item.lenovo.com.cn/product/105903'+i+'.html'}));
  let hits=0,calls=0;
  const input={keys,get:async u=>{hits++;return response(u)},pause:async()=>new Promise(r=>setTimeout(r,15)),
    post:async()=>{calls++;return Response.json({}, {status:402})}};
  const previous=await productBrief({day,rows:many,...input});
  assert.equal(hits,2);
  assert.equal(calls,2);
  const empty=await productBrief({day,rows:[],previous,...input});
  const after=await productBrief({day,rows,previous:empty,...input});
  assert.equal(calls,2);
  assert.equal(after.providers.firecrawl,'当日暂停');
  assert.equal(after.providers.apify,'当日暂停');
  const damaged=await productBrief({day,rows,previous:{day,schema:1,days:[{day}]},...input});
  assert.equal(calls,2);
  assert.equal(damaged.providers.firecrawl,'用量待查');
});

test('临时错误下次有限重试，成功后同日不重复；两天内不复用昨天的价格',async()=>{
  let calls=0;
  const request=async u=>response(u,++calls===1?503:200);
  const previous=await productBrief({day,rows,get:request});
  assert.equal(previous.pages[0].status,'http-503');
  let after=await productBrief({day,rows,get:request,previous});
  assert.equal(after.pages[0].status,'ok');
  assert.equal(after.pages[0].attempts,2);
  after=await productBrief({day,rows,get:request,previous:after});
  assert.equal(calls,2);
  const b=await productBrief({day:'2026-12-25',rows,get:request,previous:after});
  assert.equal(b.days.length,1);
  assert.equal(calls,3);
});

test('已缓存的大陆货号只补一次缺失的具名规格，缺货和货号冲突不提升为可购',async()=>{
  const html='<title>FP01 传感器 - DFRobot</title><h1>FP01 传感器</h1>'+
    '<div class="goodsMes" data-stock="0" data-price="129"></div><font id="ECS_SHOPPRICE">￥129.00 </font>'+
    '<div>货号</div><div class="content2">SEN0736</div><h3>技术规格</h3><ul><li>供电电压：3.3V</li></ul>';
  const native=await nativeFields(df,html);
  const old={...native};delete old.specPairs;
  let reads=0,paid=0;
  const input={day,rows:[{url:df,title:'FP01 传感器',source:'商店',firstSeen:day,via:'direct'}],keys,
    get:async u=>{reads++;return {status:200,url:u,headers:{'content-type':'text/html'},bytes:Buffer.from(html)}},
    post:async()=>{paid++;throw Error('no paid calls')}};
  const previous={day,schema:1,days:[{day,usage:{firecrawl:0,apify:0}}],pages:[{url:df,day,attempts:1,status:'ok',native:old}]};
  const first=await productBrief({...input,previous});
  assert.equal(first.pages[0].native.specPairs[0].label,'供电电压');
  const second=await productBrief({...input,previous:first});
  assert.equal(second.counts.nativePrice,0);
  const mismatch=structuredClone(previous);
  mismatch.pages[0].native.conflict=true;
  const third=await productBrief({...input,previous:mismatch});
  assert.equal(third.pages[0].native.specPairs,undefined);
  assert.equal(reads,1);
  assert.equal(paid,0);
});

test('大陆查价与事件按班分配，历史成交入口不重复，冲突和缺货不排优先',async()=>{
  const base='https://www.waveshare.net/shop/',listing='https://www.waveshare.net/left_column/AI-Board-Kit.htm';
  const offer=(model,value=88)=>({url:base+model+'.htm',model,observedOn:day,listedCNY:value,sourceUrl:listing});
  const rover=offer('UGV-Rover');
  rover.model='UGV Rover AI Kit';
  const old=offer('OAK-D-Lite'),bad=offer('RoArm-M3'),unavailable=offer('OAK-D-S2');
  const fresh={...offer('SEN0670'),model:'AI视觉手势传感器',url:df,sku:'SEN0670',basis:'同款官方商城在售报价'};
  const covered=new Set([old.url,'https://store.arduino.cc/products/ventuno-q']);
  const inputs=[old,rover,fresh,bad,{...bad,listedCNY:95},unavailable,offer('SO-ARM100-Parts'),offer('Camera'),
    {...offer('RoArm-Old'),observedOn:'2026-12-15'},{...offer('RoArm-X'),url:'https://untrusted.test/store/123'}];
  const pages=[{url:unavailable.url,status:'ok',native:{availability:'out-of-stock'}}];
  const recent={links:[{title:'智能家居机器人正式发布',url:story,event:'announcement',reportDate:day}],
    targets:[story],eventHints:['announcement'],queue:'verify',headlineCNY:[],latestReport:day};
  const groups=[recent,{...recent,queue:'hold'},{...recent,queue:'index'}];
  const b={groups,pages,day};
  const variants=[offer('RoArm-M3-Pro'),offer('RoArm-M3-S'),offer('RoArm-M3-Pro-AI-Kit')];
  assert.equal(productWorklist(b,variants,covered).filter(x=>x.listedCNY).length,1);
  assert.deepEqual(productWorklist({...b,groups:[]},[offer('SO-ARM100-CAM-Kit'),offer('ESP32-LCD-Kit'),offer('普通数码相机')],covered),[]);
  const jobs=productWorklist(b,inputs,covered);
  assert.deepEqual(jobs.map(x=>x.url),[df,rover.url,story]);
  assert.deepEqual(jobs.map(x=>x.stock),[true,false,undefined]);
  assert.equal(jobs[0].reportDate,undefined);
  assert.equal(jobs[2].reportDate,day);
  assert.equal(jobs[2].listedCNY,undefined);
  assert.equal(new Set(jobs.map(x=>x.hour)).size,3);
  assert.deepEqual(productWorklist(b,inputs,covered),jobs);
  const prior=await productBrief({day,rows:[]});
  assert.match(briefMarkdown({...prior,worklist:jobs}),/同型号可下单状态/);
  assert.equal(productWorklist({...b,groups:[{...recent,latestReport:'2026-11-01'}]},[],covered).length,0);
});

test('跨轮次核过的官方报价可回查，跨日、失效、跨区及已入库页不占班',()=>{
  const mic='https://store.dji.com/cn/product/dji-mic-3',edge='https://www.garmin.com.cn/products/sports-recreation/edge-550/';
  const a={url:mic,at:'2026-12-15T17:00:00.000Z',model:'DJI Mic 3（两发一收，含充电盒）',listedCNY:2299};
  const b={url:edge,at:a.at,model:'Edge 550',listedCNY:3290};
  const offers=observedOffers(day,[{observations:[a,b,{...a,listedCNY:undefined},{...b,at:'2026-12-15T15:59:59Z'},
    {...a,url:'https://store.dji.com/us/product/dji-mic-3'}]}]);
  const url=mic+'?set_region=CN';
  assert.deepEqual(offers.map(x=>x.url),[url,edge]);
  const brief={day,groups:[],pages:[]};
  const jobs=productWorklist(brief,offers,new Set());
  assert.deepEqual(jobs.map(x=>x.family),['智能收音','骑行与户外装备']);
  assert.ok(jobs.every(x=>x.checkedAt===a.at&&x.stock&&!x.reportDate));
  assert.deepEqual(productWorklist(brief,offers,new Set([url,edge])),[]);
});

test('大陆当天型号交叉技术发布，普通屏幕、错版本、陈旧报价、旧稿和非发布链接不进入线索',async()=>{
  const offer=model=>({model,observedOn:day,listedCNY:200,
    sourceUrl:'https://www.waveshare.net/left_column/AI-Board-Kit.htm',
    url:'https://www.waveshare.net/shop/'+model.replaceAll(' ','-')+'.htm'});
  const oak=offer('OAK 4 D'),board=offer('ESP32-S3-RLCD-4.2');
  const uri='https://github.com/luxonis/depthai-core/releases/tag/v3.13.0';
  const probe=async (offers=[oak],message='New RVC4 dynamic calibration',tag=uri,skip=[],stamp='2026-12-15T17:00:00Z')=>
    hardwareSignals(day,offers,new Set(skip),async url=>({
      headers:{'content-type':'application/atom+xml'},url,status:200,
      bytes:Buffer.from('<feed><entry><link href="'+tag+'"/><updated>'+stamp+'</updated><title>'+message+'</title></entry></feed>')
    }));
  const s=await probe();
  assert.equal(s.leads.length,1);
  assert.equal(s.leads[0].updated,day);
  assert.equal(s.leads[0].match,'平台待核');
  assert.equal(s.leads[0].stock,undefined);
  const esp=await probe([board],'新增半双工，ESP32-S3-RLCD-4.2','https://github.com/kid941005/xiaozhi-esp32-s3-rlcd-4.2/releases/tag/v2.7.7');
  assert.equal(esp.leads[0].match,'型号');
  assert.equal(esp.leads[0].issuer,'社区适配');
  for(const pending of [
    probe([offer('LCD-1.54')]),probe([oak,{...oak,listedCNY:199}]),probe([{...oak,observedOn:'2026-12-15'}]),
    probe([oak],'RVC2 dynamic calibration'),probe([oak],'RVC4 changelog'),probe([oak],undefined,uri+'-beta'),
    probe([oak],undefined,uri.replace('github.com','github.com.evil.invalid')),probe([oak],undefined,uri,[oak.url]),
    probe([oak],undefined,uri,[uri]),probe([oak],undefined,uri,[],'2026-12-16T17:00:00Z'),
    probe([oak],undefined,uri,[],'2026-10-16T17:00:00Z'),probe([board],'语音 ESP32-S3-RLCD-4.2B','https://github.com/78/xiaozhi-esp32/releases/tag/v1')])
    assert.equal((await pending).leads.length,0);
  const failed=await hardwareSignals(day,[oak],new Set(),async()=>{throw Error('refused')});
  assert.equal(failed.sources[0].status,'unavailable');
  assert.deepEqual(failed.leads,[]);
});
