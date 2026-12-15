import test from 'node:test';
import assert from 'node:assert/strict';
import {pageProduct, parseOffer, readOffer, productHtml, verifyEditorial, storeCandidate, sellerVerified, signalsFor,wavePrice} from '../editorial-policy.mjs';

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
