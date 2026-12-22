import test from 'node:test';
import assert from 'node:assert/strict';
import {pageProduct, parseOffer, readOffer, productHtml, verifyEditorial, storeCandidate, sellerVerified, signalsFor,wavePrice} from '../editorial-policy.mjs';

test('树莓派原厂报价须与同一专页的芯片、内存、算力、单一在售报价和大陆型号匹配',async()=>{
  const day='2026-12-16',url='https://www.raspberrypi.com/products/ai-hat-plus-2/';
  const root='https://www.waveshare.net',path='/shop/Raspberry-Pi-AI-HAT-Plus-2.htm',shop=root+path,shelf=root+'/left_column/AI-Board-Kit.htm';
  const model='Raspberry Pi AI HAT+ 2';
  const row={channel:'product',name:'树莓派 AI 扩展板',model,brand:'Raspberry Pi',brandCountry:'GB',
    brandOriginUrl:'https://www.raspberrypi.com/terms-and-conditions/',category:'视觉推理',occurredAt:day,
    sourceUrl:url,smartSourceUrl:url,smartFeature:'将摄像头数据在本地进行推理并追踪目标位置',
    price:{currency:'USD',value:200},priceSourceUrl:url,specs:[{label:'微雪货号',value:'33785'}],
    chinaPrice:{currency:'CNY',value:1599,sourceUrl:shelf,checkedOn:day},
    purchaseLinks:[{url:shop,market:'中国大陆',name:'微雪大陆'}],verifiedSources:[url,shop,shelf]};
  const plain='型号 '+model+' SKU 33785 品牌 Raspberry Pi 价格参考 数量 加入购物车 立即购买';
  const html='<input type="hidden" id="goods_id" value="3281">'+
    '<a class="new-add-cart-btn" @click="add_cart">加入购物车</a><a class="new-buy-now" @click="buy_now">立即购买</a>'+
    '<textarea id="sku-attr-data">{"attr_ids":[],"skus":[],"current":{},"current_path":""}</textarea>';
  const line='<li><a href="'+path+'">详情</a><em>'+model+'</em><span class="price">¥1599</span></li>';
  const hero='With Hailo-10H and 8GB RAM, the Raspberry\u00a0Pi AI\u00a0HAT+\u00a02 brings generative AI capability to Raspberry Pi 5. Available now for $200. Buy now 40 TOPS (INT4)';
  const check=(text=hero,patch={})=>verifyEditorial({...row,...patch},day,async u=>({result:'pass',finalUrl:u,
    signals:u===shop?signalsFor(html,plain,u):u===shelf?signalsFor(line,'在售目录',u):{text}}),{editorialPolicy:{activeFrom:day}});
  await check();
  const page=hero+' Related products Raspberry Pi 5 Available from $45';
  await check(page);
  await assert.rejects(check(page,{price:{currency:'USD',value:45}}));
  await assert.rejects(check('Other boards. Related products '+hero));
  for(const text of [hero+' or $220',hero.replace('10H','8L'),hero.replace('40 TOPS','26 TOPS'),hero.replace('8GB','4GB'),
    hero.replace('HAT+\u00a02','HAT+\u00a02 Plus'),hero.replace('$200.','$200.50.'),hero.replace('$200','US$2000'),
    hero.replace('Buy now','Sold out'),hero.replace('Available now for','Previously from'),model+' $200'])
    await assert.rejects(check(text));
  await assert.rejects(check(hero,{price:{currency:'USD',value:130}}));
  const other=url+'other/';
  await assert.rejects(check(hero,{sourceUrl:other,priceSourceUrl:other,verifiedSources:[...row.verifiedSources,other]}));
});

test('大陆经销商价须与原厂型号、品牌归属、目录、货号和有效下单控件同时吻合',async()=>{
  const day='2026-12-16',maker='https://www.nvidia.com/en-us/embedded/jetson-thor/';
  const price='https://developer.nvidia.com/embedded/faq',base='https://www.waveshare.net';
  const path='/shop/Jetson-AGX-Thor-Developer-Kit.htm',shop=base+path,shelf=base+'/left_column/AI-Board-Kit.htm';
  const model='Jetson AGX Thor Developer Kit',sku='32303';
  const row={channel:'product',name:'智能机器人开发套件',model,brand:'NVIDIA',brandCountry:'US',
    brandOriginUrl:'https://www.nvidia.com/en-us/contact/',category:'机器人',occurredAt:day,
    sourceUrl:maker,smartSourceUrl:maker,smartFeature:'根据摄像头画面执行模型推理并识别桌面物体',
    price:{currency:'USD',value:5499},priceSourceUrl:price,specs:[{label:'微雪货号',value:sku}],
    chinaPrice:{currency:'CNY',value:42155,sourceUrl:shelf,checkedOn:day},
    purchaseLinks:[{url:shop,market:'中国大陆',name:'微雪电子经销'}],verifiedSources:[maker,price,shop,shelf]};
  const plain='型号 '+model+' SKU '+sku+' 品牌 NVIDIA 价格参考 数量 加入购物车 立即购买';
  const data={attr_ids:[],skus:[],current:{},current_path:''};
  const html='<input type="hidden" id="goods_id" value="3205">'+
    '<a class="new-add-cart-btn" @click="add_cart">加入购物车</a><a class="new-buy-now" @click="buy_now">立即购买</a>'+
    '<textarea id="sku-attr-data">'+JSON.stringify(data)+'</textarea>';
  const line='<li><a href="'+path+'">详情</a><em>'+model+'</em><span class="price">¥42155</span></li>';
  const check=(x=row,{article=model+' runs AI applications',sale=plain,body=html,listing=line,redirect}={})=>
    verifyEditorial(x,day,async u=>({result:'pass',finalUrl:redirect===u?u+'?sku=1':u,
      signals:u===shop?signalsFor(body,sale,u):u===shelf?signalsFor(listing,'在售目录',u):
        {text:u===price?model+' $5499':article}}),{editorialPolicy:{activeFrom:day}});
  await check();
  const partner='https://www.iceasy.com/supply/detail/1234';
  const other={...row,verifiedSources:[...row.verifiedSources,partner],chinaPrice:{...row.chinaPrice,value:42399,sourceUrl:partner},
    purchaseLinks:[...row.purchaseLinks,{name:'独立经销商',url:partner,market:'中国大陆'}]};
  await check(other,{article:model+' AI 智能推理 价格 ￥42399 立即加购'});
  await assert.rejects(check(other),/人民币金额/);
  for(const patch of [{brandCountry:'CN'},{brand:'Waveshare'},{model:'Jetson AGX Thor'},{specs:[]},
    {specs:[{label:'微雪货号',value:'32302'}]},{specs:[...row.specs,...row.specs]},
    {brandOriginUrl:'https://www.nvidia.com.invalid/about'},{chinaPrice:{...row.chinaPrice,value:42399}},
    {priceSourceUrl:shelf},{sourceUrl:shop},{smartSourceUrl:shop,brand:'Raspberry Pi'},
    {price:{currency:'CNY',value:5499}},{price:{currency:'USD',value:3499}}])
    await assert.rejects(check({...row,...patch}));
  for(const params of [{sale:plain.replace(sku,'32304')},{sale:plain.replace('NVIDIA','Waveshare')},
    {sale:plain.replace('数量','停售')},{sale:plain.replace('价格参考','显存版本')},
    {listing:line+line},{listing:line.replace('详情','已售罄')},{listing:line.replace(model,model+' Plus')},
    {body:html.replace('new-add-cart-btn','add-cart')},{body:html.replace('buy_now','notify')},
    {body:html.replace('id="goods_id"','id="other"')},{body:html.replace('@click="buy_now"','disabled @click="buy_now"')},
    {body:html.replace('[]','[9]')},{body:'<!--'+html+'-->'},{body:'<script>'+html+'</script>'},
    {article:model+' Plus AI'},{redirect:maker},{redirect:shelf},{redirect:price},{redirect:shop}])await assert.rejects(check(row,params));
  const variant={attr_ids:[33],current_path:path,current:{33:2},skus:[{path_url:path,attrs:{33:2},sku_status_key:'normal'}]};
  const varied=html.replace(JSON.stringify(data),JSON.stringify(variant));
  await check(row,{body:varied});
  for(const body of [varied.replace('normal','stop_product'),varied.replace('"33":2','"33":4')])
    await assert.rejects(check(row,{body}));
});

test('大陆商城目录须与当前在售款、属性、型号、SKU 和价款逐项相符',()=>{
  const store='https://www.waveshare.net',path='/shop/AI-Kit-1.htm',url=store+path,shelf=store+'/left_column/new.htm';
  const item={sourceUrl:url,model:'AI-Kit-1',priceSourceUrl:shelf,brand:'Waveshare',brandCountry:'CN',
    price:{value:199,currency:'CNY'},chinaPrice:{value:199,sourceUrl:shelf},specs:[{label:'SKU',value:'33211'}],purchaseLinks:[{market:'中国大陆',url}]};
  const text='型号 AI-Kit-1 SKU 33211 品牌 Waveshare 版本选择 加入购物车 立即购买';
  const variant={attr_ids:[33],skus:[{path_url:path,attrs:{33:2},sku_status_key:'normal'}],current:{33:2},current_path:path};
  const detail='<textarea id="sku-attr-data">'+JSON.stringify(variant)+'</textarea><a class="new-buy-now">立即购买</a>';
  const line='<li><a href="'+path+'">选购</a><em>AI-Kit-1</em><span class="price">￥199.00</span></li>';
  const confirm=(x=item,html=detail,block=line,plain=text)=>wavePrice(x,signalsFor(html,plain,url),signalsFor(block,'',shelf));
  assert.ok(confirm());
  const second=store+'/left_column/ESP32-Board-Kit.htm';
  const row={...item,priceSourceUrl:second,chinaPrice:{value:199,sourceUrl:second}};
  const testPage=(p,x=row)=>wavePrice(x,signalsFor(detail,text,url),signalsFor(line,'',p));
  assert.ok(testPage(second));
  assert.ok(!testPage(shelf));
  assert.ok(!testPage(second,item));
  assert.ok(!testPage(second,{...row,chinaPrice:item.chinaPrice}));
  for(const alt of [second+'?sort=price',second.replace('.net/','.net.invalid/'),second.replace('ESP32','SEARCH')])
    assert.ok(!testPage(alt,{...row,priceSourceUrl:alt,chinaPrice:{value:199,sourceUrl:alt}}));
  for(const patch of [{brand:'Other'},{specs:[{label:'SKU',value:'33212'}]},{price:{value:188,currency:'CNY'}},{model:'AI-Kit-1A'},{purchaseLinks:[]}])
    assert.ok(!confirm({...item,...patch}));
  for(const body of [detail.replace('normal','short_count'),detail.replace('"33":2','"33":1'),detail.replace('1.htm','2.htm'),detail+detail])
    assert.ok(!confirm(item,body));
  for(const block of [line+line,line.replace('1.htm','1-EN.htm'),line.replace('199','198'),line.replace('选购','预售'),line.replace('1</em>','1-EN</em>')])
    assert.ok(!confirm(item,detail,block));
  assert.ok(!confirm(item,detail,line,text.replace('立即购买','')));
});

const storefront='https://coros.com/cn/vertix4',alias='abcd987654321';
const shop='https://detail.youzan.com/show/goods?alias='+alias;
const order={channel:'product',market:'中国大陆',brandCountry:'CN',brand:'COROS',model:'VERTIX 4',
  sourceUrl:storefront,smartSourceUrl:storefront,price:{currency:'CNY',value:5499},priceSourceUrl:shop,
  chinaPrice:{sourceUrl:shop,currency:'CNY',value:5499},purchaseLinks:[{url:shop,market:'中国大陆'}]};
const anchor='<a href="https://shop41121337.m.youzan.com/wscgoods/detail/'+alias+'?dc_ps=981.231">立即购买</a>';
const panel=body=>'<main id="un-main"><article>地图</article><article>自动转写</article>'+body+'</main>';
const official=body=>signalsFor(panel(body),'COROS VERTIX 4 概览 自动转写',storefront);
const listing={text:'COROS 高驰 （ 微信认证 ） 高驰COROS VERTIX 4旗舰探险表 ￥ 5499.00 运费： 免运费 立即购买'};
test('仅在厂商正文明确绑定认证店同一货号时认大陆售价，拒绝脚本、推荐、换店或换款',()=>{
  assert.equal(storeCandidate(order),alias);
  assert.ok(sellerVerified(order,official(anchor+anchor),listing));
  assert.equal(productHtml(storefront,panel('')),'<main> 地图  自动转写 </main>');
  assert.equal(productHtml('https://test.org/',panel('')),panel(''));
  for(const body of ['',anchor.replace(alias,'aaaa987654321'),anchor.replace('41121337','41121339'),
    anchor.replace('立即购买','猜你喜欢'),'<script>'+anchor+'</script>','<!--'+anchor+'-->','<nav>'+anchor+'</nav>',
    '<aside>'+anchor+'</aside>',anchor+anchor.replace(alias,'bbbb987654321')]){
    assert.equal(sellerVerified(order,official(body),listing),false,body);
  }
  for(const text of [listing.text+' 已售罄',listing.text.replace('5499','4999'),listing.text.replace('微信认证','个人店'),
    listing.text.replace('VERTIX 4','VERTIX 4S'),listing.text.replace('VERTIX 4','VERTIX 4 Pro'),listing.text.replace('￥','美元')])
    assert.equal(sellerVerified(order,official(anchor),{text}),false,text);
  for(const change of [{priceSourceUrl:shop+'&alias=other'},{sourceUrl:storefront+'.invalid'},
    {model:'VERTIX 3'},{purchaseLinks:[]},{brand:'other'},{price:{currency:'CNY',value:4999}}])
    assert.equal(storeCandidate({...order,...change}),undefined);
});

const url='https://www.garmin.com.cn/products/sports-recreation/edge-explore-3/';
const sku='010-04661-04', model='Edge Explore 3';
const html='<title>Garmin Edge Explore 3 | 导航</title><span id="skuCode">010-04661-04</span>'+
  '<script>var P_title = "Edge Explore 3"; var P_gpn = "010-04661-04"; var G_locale = "zh_CN"; '+
  'var G_api_promotion = "https://www.garmin.com.cn/_js/api_products-promotion/cn/product/?";</script>';
const now=Date.parse('2026-12-15T02:23:34Z');
const buy={buttonClass:'btn-addtocart',buttonTitle:'加入购物车',
  link:'https://buy.garmin.com.cn/webstore/addProductToCartLink?gpn='+sku};
const row={gpn:sku,currencyFormat:'¥',price:3190,pricePromotion:null,gecButton:buy};
function payload(change={},override={}){
  return 'callback('+JSON.stringify({environment:'production_cn',dataGenerationDate:'261215|102315',products:[{...row,...change}],...override})+')';
}
const p={model,sku};
const offer=parseOffer(p,payload(),now);

test('公开报价只读取固定同站接口，料号、标题、内页及人民币下单动作四项相符',async()=>{
  const requests=[];
  const get=async u=>{requests.push(u.href);return {status:200,headers:{'content-type':'application/json; charset=utf-8'},bytes:Buffer.from(payload())};};
  assert.deepEqual(pageProduct(url,html),p);
  assert.deepEqual(pageProduct(url.slice(0,-1),html),p);
  const body=html+'<aside>广告</aside><aside> <div id="product-info">规格</div></aside>';
  assert.equal(productHtml(url,body),html+'<aside>广告</aside><div id="product-info">规格</div>');
  assert.equal(productHtml('https://example.org/',body),body);
  assert.deepEqual(await readOffer(url,html,get,now),
    {...p,market:'中国大陆',currency:'CNY',value:3190,observedOn:'2026-12-15'});
  for (const u of [url.replace('www.', 'foo.'),url.replace('.cn/','.cn.evil.org/'),url.replace('https','http'),url.replace('products/','news/')])
    assert.equal(await readOffer(u,html,get,now),undefined);
  for (const page of [html+html,html.replace('010-04661-04','010-04661-05'),html.replace('zh_CN','zh_TW'),
    html.replace('Garmin Edge Explore 3','Garmin Edge Explore 3 Plus'),html.replace('https://www.', 'https://elsewhere.')])
    assert.equal(await readOffer(url,page,get,now),undefined);
  assert.deepEqual(requests,['https://www.garmin.com.cn/_js/api_products-promotion/cn/product/?gpns='+sku+'&locale=zh_CN&callback=callback']);
});
test('报价不执行代码，拒绝跨型号、撤柜、错币、多款、过期、未来和非官方结算入口',()=>{
  assert.equal(parseOffer(p,payload({pricePromotion:2888}),now)?.value,2888);
  for(const change of [{currencyFormat:'$'},{price:0},{price:3190.135},{pricePromotion:-1},{pricePromotion:4000},
    {gpn:'010-04661-05'},{gecButton:null},{gecButton:{...buy,buttonTitle:'到货通知'}},
    {gecButton:{...buy,link:buy.link+'7'}},{gecButton:{...buy,link:buy.link.replace('buy.', 'malicious.')}}])
    assert.equal(parseOffer(p,payload(change),now),undefined);
  for(const v of [{products:[]},{products:[row,row]},{environment:'demo'},{dataGenerationDate:'261213|102015'},
    {dataGenerationDate:'261215|202315'},{dataGenerationDate:'261115|xy'}])
    assert.equal(parseOffer(p,payload({},v),now),undefined);
  assert.equal(parseOffer(p,payload()+';process.exit(1)',now),undefined);
});
test('已核实的动态商城必须严格匹配稿件型号、品牌和实价，通用文字不可兜底',async()=>{
  const day='2026-12-15';
  const item={name:'骑行码表',brand:'Garmin',channel:'product',category:'骑行工具',model,occurredAt:day,
    sourceUrl:url,priceSourceUrl:url,smartSourceUrl:url,smartFeature:'依据路段、爬升高度和车辆类型自动规划骑行路线',
    chinaPrice:{value:3190,currency:'CNY',sourceUrl:url,checkedOn:day},
    purchaseLinks:[{market:'中国大陆',name:'品牌直营',url}],verifiedSources:[url,'https://example.org/a','https://example.org/b']};
  const check=(entry,o,text='Edge Explore 3、Edge Explore 3 Plus 自动规划骑行路线')=>verifyEditorial(entry,day,async()=>({result:'pass',finalUrl:url,
    signals:{text,offer:o}}),
    {editorialPolicy:{activeFrom:day}});
  await check(item,offer);
  await assert.rejects(check(item,null,'Edge Explore 3 和 Edge Explore 3 Plus 自动规划，售价 3190 元或 3990 元，加入购物车'),/实价/);
  await assert.rejects(check(item,null),/实价/);
  for(const extra of [{brand:'其他'},{model:model+' Plus'},{chinaPrice:{...item.chinaPrice,value:3990}}])
    await assert.rejects(check({...item,...extra},offer),/实价/);
});

test('跨市场机器视觉版本须有原厂选中项、商品总价、大陆当前发货版本和同货号目录',async()=>{
  const day='2026-12-20', shop='https://shop.luxonis.com/products/oak-d-s2-poe';
  const maker='https://docs.luxonis.com/hardware/products/oak-d-s2-poe';
  const root='https://www.waveshare.net',path='/shop/OAK-D-S2-POE.htm';
  const sale=root+path, shelf=root+'/left_column/AI-Board-Kit.htm';
  const row={channel:'product',name:'双目感知套件',model:'OAK-D-S2-POE',brand:'Luxonis',brandCountry:'US',
    brandOriginUrl:'https://www.luxonis.com/terms-of-service',category:'机器人视觉',occurredAt:day,
    sourceUrl:maker,smartSourceUrl:maker,smartFeature:'通过双目摄像头判断物体到设备的距离',
    price:{currency:'USD',value:479},priceSourceUrl:shop,specs:[{label:'微雪货号',value:'27827'},{label:'原厂料号',value:'A00576'}],
    chinaPrice:{currency:'CNY',value:4190,sourceUrl:shelf,checkedOn:day},
    purchaseLinks:[{url:sale,market:'中国大陆',name:'微雪电子'},{url:shop,market:'美国',name:'Luxonis'}],verifiedSources:[maker,shop,sale,shelf]};
  const offer={'@type':'Offer',url:shop+'?variant=43146876551391',seller:{name:'Luxonis'},sku:'A00576',price:'479.00',
    availability:'https://schema.org/InStock',priceCurrency:'USD',itemCondition:'https://schema.org/NewCondition'};
  const raw='<link rel="canonical" href="'+shop+'"><script type="application/ld+json">'+JSON.stringify({
    '@type':'Product','@context':'https://schema.org',url:shop,brand:{name:'Luxonis'},name:'OAK-D S2 PoE',
    offers:[offer,{...offer,sku:'A00585',url:shop+'?variant=48794637861087'}]})+'</script>'+
    '<button data-option-name="RGB Camera" data-option-value="Auto-Focus" data-selected="true">Auto-Focus</button>'+
    '<button class="w-full disabled:bg-gray" data-testid="add-to-cart" type="submit">Add to Cart</button>';
  const visible='sku: A00576 OAK-D S2 PoE US $479 Total: $479 1 Add to Cart';
  const plain='型号 OAK-D-S2-POE SKU 27827 价格参考 数量 加入购物车 立即购买 IP65 802.3af IMX378 OV9282 AF：8cm ~ ∞ (当前发货版本） FF: 50cm';
  const html='<input type="hidden" id="goods_id" value="2489">'+
    '<a class="new-add-cart-btn" @click="add_cart">加入购物车</a><a class="new-buy-now" @click="buy_now">立即购买</a>'+
    '<textarea id="sku-attr-data">{"attr_ids":[],"skus":[],"current":{},"current_path":""}</textarea>';
  const line='<li><a href="'+path+'">详情</a><em>OAK-D-S2-POE</em><span class="price">¥4190</span></li>';
  const desc='OAK-D S2 PoE RVC2 Ethernet 1Gbps OV9282 IMX378 Focus Auto AI';
  const run=(patch={},a=raw,b=visible,c=plain,d=html,e=line,f=desc)=>verifyEditorial({...row,...patch},day,async u=>({
    result:'pass',finalUrl:u,signals:u===shop?signalsFor(a,b,u):u===sale?signalsFor(d,c,u):u===shelf?signalsFor(e,'目录',u):{text:f}
  }),{editorialPolicy:{activeFrom:day}});
  await run();
  for(const patch of [{brandCountry:'CN'},{model:'OAK-D-S2'},{price:{currency:'USD',value:420}},
    {specs:row.specs.slice(0,1)},{purchaseLinks:row.purchaseLinks.slice(0,1)},
    {brandOriginUrl:'https://www.waveshare.net/about'},{chinaPrice:{...row.chinaPrice,value:1599}}])
    await assert.rejects(run(patch));
  for(const bad of [raw.replace('InStock','OutOfStock'),raw.replace('479.00','299.00'),raw.replace('USD','CNY'),
    raw.replace('A00576','A00585'),raw.replace('data-selected="true"','data-selected="false"'),
    raw.replace('type="submit"','type="submit" disabled'),raw+raw])await assert.rejects(run({},bad));
  for(const bad of [visible.replace('Total: $479','Total: $349'),visible.replace('A00576','A00585')])
    await assert.rejects(run({},raw,bad));
  for(const bad of [plain.replace('AF：','FF：'),plain.replace('当前发货版本','历史版本'),plain.replace('27827','27828'),
    plain.replace('IMX378','IMX586'),plain+' 缺货'])await assert.rejects(run({},raw,visible,bad));
  await assert.rejects(run({},raw,visible,plain,html.replace('2489','2511')));
  await assert.rejects(run({},raw,visible,plain,html,line+line));
  await assert.rejects(run({},raw,visible,plain,html,line,desc.replace('RVC2','RVC4')));
});

test('Arduino 4GB 同时验证出厂料号、微雪所选行、含税欧元价及 RS 大陆同一货号库存',async()=>{
  const day='2026-12-20',shop='https://store.arduino.cc/products/uno-q-4gb',root='https://www.waveshare.net';
  const path='/shop/Arduino-UNO-Q-04032.htm',sale=root+path,shelf=root+'/left_column/Arduino-Products.htm';
  const rs='https://www.rsonline.cn/web/p/arduino/0708753';
  const x={channel:'product',brand:'Arduino',name:'视觉开发板',brandCountry:'IT',model:'UNO Q 4GB',market:'欧盟',
    brandOriginUrl:'https://blog.arduino.cc/2013/03/15/a-visit-to-the-arduino-factory/',category:'边缘智能',occurredAt:day,
    sourceUrl:shop,smartSourceUrl:shop,smartFeature:'让视觉模型识别图中物体并按问题生成文字描述',
    price:{value:82.9,currency:'EUR'},priceSourceUrl:shop,chinaPrice:{value:479,currency:'CNY',sourceUrl:shelf,checkedOn:day},
    specs:[{label:'原厂料号',value:'ABX00173'},{label:'微雪货号',value:'34607'}],
    purchaseLinks:[{market:'欧盟',name:'Arduino',url:shop},{market:'中国大陆',name:'微雪',url:sale},{market:'中国大陆',name:'RS',url:rs}],
    verifiedSources:[shop,shelf,sale,rs]};
  const ld=p=>'<script type="application/ld+json">'+JSON.stringify({'@type':'Product',brand:{name:'Arduino'},...p})+'</script>';
  const offer={'@type':'Offer',availability:'https://schema.org/InStock'};
  const board={sku:'ABX00173',requires_shipping:true,taxable:true,featured_image:null,available:true,name:'Arduino® UNO™ Q 4GB'};
  const eur=ld({...board,mpn:'7630049205727',offers:{...offer,url:shop+'?variant=56485750473079',price:82.9,priceCurrency:'EUR'}});
  const cn=ld({'@id':rs,sku:'708-753',mpn:'ABX00173',name:'Arduino UNO Q 4GB, STM32U585处理器',
    offers:{...offer,price:'607.81',priceCurrency:'CNY',seller:{name:'RS'}}});
  const item='<li><a href="'+path+'">商品</a><span class="price">¥479.00</span><em>Arduino UNO Q 04032</em></li>';
  const option='<a class="new-buy-now">立即购买</a><textarea id="sku-attr-data">'+JSON.stringify({
    attr_ids:[674],skus:[{path_url:path,sku_status_key:'normal',attrs:{674:1685}}],current:{674:1685},current_path:path})+'</textarea>';
  const plain='型号 Arduino UNO Q 04032 SKU 34607 品牌 Arduino 4GB RAM + 32GB eMMC 加入购物车 立即购买';
  const run=(patch={},e=eur,r=cn,o=option,q=item,body=plain)=>verifyEditorial({...x,...patch},day,async u=>({
    result:'pass',finalUrl:u,signals:u===shop?signalsFor(e,'UNO Q 4GB ABX00173 AI €82,90 VAT included Quantity Add to cart',u):
      u===rs?signalsFor(r,'UNO Q 4GB ABX00173 RMB607.81 添加到购物车 有库存',u):
      u===sale?signalsFor(o,body,u):signalsFor(q,'目录',u)
  }),{editorialPolicy:{activeFrom:day}});
  await run();
  for(const patch of [{brandCountry:'CN'},{model:'UNO Q 2GB'},{price:{currency:'USD',value:82.9}},
    {chinaPrice:{...x.chinaPrice,value:350}},{specs:x.specs.slice(1)}])await assert.rejects(run(patch));
  for(const s of [eur.replace('InStock','OutOfStock'),eur.replace('ABX00173','ABX00162'),eur+eur,eur.replace('82.9','88.9')])
    await assert.rejects(run({},s));
  for(const s of [cn.replace('InStock','OutOfStock'),cn.replace('173','162'),cn.replace('607.81','620.00')])
    await assert.rejects(run({},eur,s));
  await assert.rejects(run({},eur,cn,option.replace('normal','soldout')));
  await assert.rejects(run({},eur,cn,option.replace('1685','1684')));
  await assert.rejects(run({},eur,cn,option,item+item));
  await assert.rejects(run({},eur,cn,option,item,plain.replace('34607','34608')));
});

test('RVC4 默认 AF 与其他机型、固定对焦或广角版本不可混用',async()=>{
  const day='2026-12-20', shop='https://shop.luxonis.com/products/oak-4-d';
  const maker='https://docs.luxonis.com/hardware/products/oak-4-d';
  const root='https://www.waveshare.net',path='/shop/OAK-4-D.htm';
  const sale=root+path, shelf=root+'/left_column/AI-Board-Kit.htm';
  const row={channel:'product',name:'双目感知套件',model:'OAK 4 D',brand:'Luxonis',brandCountry:'US',
    brandOriginUrl:'https://www.luxonis.com/terms-of-service',category:'机器人视觉',occurredAt:day,
    sourceUrl:maker,smartSourceUrl:maker,smartFeature:'通过双目摄像头判断物体到设备的距离',
    price:{currency:'USD',value:1049},priceSourceUrl:shop,specs:[{label:'微雪货号',value:'32731'},{label:'原厂料号',value:'OAK-4-D-AF'}],
    chinaPrice:{currency:'CNY',value:8690,sourceUrl:shelf,checkedOn:day},
    purchaseLinks:[{url:sale,market:'中国大陆',name:'微雪电子'},{url:shop,market:'美国',name:'Luxonis'}],verifiedSources:[maker,shop,sale,shelf]};
  const offer={'@type':'Offer',url:shop+'?variant=46428694446303',seller:{name:'Luxonis'},sku:'OAK-4-D-AF',price:'1049.00',
    availability:'https://schema.org/InStock',priceCurrency:'USD',itemCondition:'https://schema.org/NewCondition'};
  const raw='<link rel="canonical" href="'+shop+'"><script type="application/ld+json">'+JSON.stringify({
    '@type':'Product','@context':'https://schema.org',url:shop,brand:{name:'Luxonis'},name:'OAK 4 D',
    offers:[offer,{...offer,sku:'A00585',url:shop+'?variant=48794637861087'}]})+'</script>'+
    '<button data-option-name="RGB Camera" data-option-value="Auto Focus" data-selected="true">Auto Focus</button>'+
    '<button class="w-full disabled:bg-gray" data-testid="add-to-cart" type="submit">Add to Cart</button>';
  const visible='sku: OAK-4-D-AF OAK 4 D US $1049 Total: $1049 1 Add to Cart';
  const plain='型号 OAK 4 D SKU 32731 价格参考 数量 加入购物车 立即购买 IP67 RVC 4 48TOPS 备注：默认出货为 AF 自动对焦版本，其他型号有需求可以联系销售咨询。';
  const html='<input type="hidden" id="goods_id" value="3292">'+
    '<a class="new-add-cart-btn" @click="add_cart">加入购物车</a><a class="new-buy-now" @click="buy_now">立即购买</a>'+
    '<textarea id="sku-attr-data">{"attr_ids":[],"skus":[],"current":{},"current_path":""}</textarea>';
  const line='<li><a href="'+path+'">详情</a><em>OAK 4 D</em><span class="price">¥8690</span></li>';
  const desc='OAK 4 D RVC4 Ethernet 2.5Gbps OV9282 IMX586 Focus Auto AI';
  const run=(patch={},a=raw,b=visible,c=plain,d=html,e=line,f=desc)=>verifyEditorial({...row,...patch},day,async u=>({
    result:'pass',finalUrl:u,signals:u===shop?signalsFor(a,b,u):u===sale?signalsFor(d,c,u):u===shelf?signalsFor(e,'目录',u):{text:f}
  }),{editorialPolicy:{activeFrom:day}});
  await run();
  for(const patch of [{brandCountry:'CN'},{model:'OAK-D-S2'},{price:{currency:'USD',value:420}},
    {specs:row.specs.slice(0,1)},{purchaseLinks:row.purchaseLinks.slice(0,1)},
    {brandOriginUrl:'https://www.waveshare.net/about'},{chinaPrice:{...row.chinaPrice,value:1599}}])
    await assert.rejects(run(patch));
  for(const bad of [raw.replace('InStock','OutOfStock'),raw.replace('1049.00','299.00'),raw.replace('USD','CNY'),
    raw.replace('OAK-4-D-AF','A00585'),raw.replace('data-selected="true"','data-selected="false"'),
    raw.replace('type="submit"','type="submit" disabled'),raw+raw])await assert.rejects(run({},bad));
  for(const bad of [visible.replace('Total: $1049','Total: $349'),visible.replace('OAK-4-D-AF','A00585')])
    await assert.rejects(run({},raw,bad));
  for(const bad of [plain.replace('AF','FF'),plain.replace('默认出货','历史版本'),plain.replace('32731','27828'),
    plain.replace('IP67','IP68'),plain+' 缺货'])await assert.rejects(run({},raw,visible,bad));
  await assert.rejects(run({},raw,visible,plain,html.replace('3292','2511')));
  await assert.rejects(run({},raw,visible,plain,html,line+line));
  await assert.rejects(run({},raw,visible,plain,html,line,desc.replace('RVC4','RVC2')));
});
