import test from 'node:test';
import assert from 'node:assert/strict';
import {merchantIdentity,merchantQuote} from '../repair-merchants.mjs';

const [camera,fryer,rice]=[
  {
    "id": "400d8b3a6f05ec4d",
    "name": "DJI Osmo Pocket 4P 国行经典黑标准套装",
    "source": "大疆商城",
    "sourceUrl": "https://store.dji.com/cn/product/osmo-pocket-4p?set_region=CN&site=brandsite",
    "market": "中国大陆（标准套装）",
    "price": null,
    "kind": "catalog",
    "category": "影像器材",
    "state": null,
    "url": "https://store.dji.com/cn/product/osmo-pocket-4p?set_region=CN"
  },
  {
    "id": "11dc32edc5d56fd4",
    "name": "美的 MF-KZE6086PRO 浅杏色空气炸锅（中国大陆）",
    "source": "midea.cn",
    "sourceUrl": "https://www.midea.cn/113/10000000004007021585355.html",
    "market": "中国大陆（广州天河）",
    "price": null,
    "kind": "catalog",
    "category": "家用智能",
    "state": "在售",
    "url": "https://www.midea.cn/113/10000000004007021585355.html"
  },
  {
    "id": "fd5ff5c328cd9a0b",
    "name": "美的赤炎钛 3L IH 电饭煲 MB-CFB3066T",
    "source": "midea.cn",
    "sourceUrl": "https://www.midea.cn/44/1000000000400702692141.html",
    "market": "中国大陆（广州天河）",
    "price": null,
    "kind": "catalog",
    "category": "家用智能",
    "state": "在售",
    "url": "https://www.midea.cn/44/1000000000400702912127.html"
  }
];
const stockist='美的（杭州）电子商务有限公司';
const market='中国大陆';
const title='Osmo Pocket 4P 标准套装';
const url=camera.url.split('?')[0];
const ld={'@context':'https://schema.org/','@type':'Product',url,name:title,brand:{'@type':'Brand',name:'DJI'},
  offers:{'@type':'Offer',url,priceCurrency:'CNY',price:'4099',availability:'https://schema.org/InStock'}};
const cameraPage=`<link rel="canonical" href="${url}">
  <script type="application/ld+json">${JSON.stringify(ld)}</script>
  <h1>${title}</h1>
  <div class="style__money-wrapper"><span class="style__normal-price___A">¥4099</span></div>
  <div data-test-locator="eventBenefitBlock">每期 ¥188</div>
  <input type="radio" name="颜色" id="颜色-478" value="珠光白"/>
  <input type="radio" checked="" name="颜色" id="颜色-289" value="经典黑"/>
  <button id="gtm_ShopNow"><p>加入购物车</p></button>
  <button data-test-locator="btnBuyNow">立即购买</button>`;
function checkFailures(x,page,edits){
  for(const [token,other] of edits){
    const modified=page.replace(token,other);
    assert.notEqual(modified,page,token);
    assert.equal(merchantQuote(x,x.url,modified),null,token);
  }
}
test('历史商家仅认匹配原卡、型号、来源、市场与商店的产品',()=>{
  for(const x of [camera,fryer,rice]){
    assert.deepEqual(merchantIdentity(x,x.url),{name:x===camera?'大疆商城':stockist,market});
    assert.equal(merchantIdentity(x,x.url+'&from=other'),null);
    assert.equal(merchantIdentity(x,x.url.replace('https:','http:')),null);
    for(const key of ['id','name','source','sourceUrl','market','category','kind','brand','model','state'])
      assert.equal(merchantIdentity({...x,[key]:'other'},x.url),null,key);
  }
  assert.equal(merchantIdentity(rice,rice.sourceUrl),null);
});
test('大疆必须经典黑标准套装，核对主价、在售报价、颜色和购物按钮',()=>{
  assert.deepEqual(merchantQuote(camera,camera.url,cameraPage),
    {name:'大疆商城',market,price:4099,quote:title+' ¥4099'});
  checkFailures(camera,cameraPage,[
    ['InStock','SoldOut'],['CNY','USD'],['经典黑','珠光白'],[' checked=""',''],
    ['type="radio" name','type="radio" checked="" name'],['¥4099','¥409'],
    ['"4099"','"4909"'],['标准套装','全能套装'],['"DJI"','"Other"'],[url,url+'-vlog-combo'],
    ['<button id','<button disabled id'],['立即购买','预售'],['加入购物车','到货通知'],
    ['<input type="radio" checked','<input type="radio" disabled checked'],
    ['<h1>','<h1 hidden>'],['<h1>','<h1>Other</h1><h1>']
  ]);
  for(const page of [cameraPage+cameraPage,'<template>'+cameraPage+'</template>','<!--'+cameraPage+'-->'])
    assert.equal(merchantQuote(camera,camera.url,page),null);
});
function fixture(x){
  const simple=x===fryer;
  const id=simple?1585355:912127;
  const [category,fiid]=x.url.slice('https://www.midea.cn/'.length,-5).split('/');
  const title=simple?'空气炸锅 无 MF-KZE6086PRO KZE6086PRO 1500 GB':'【赤炎钛系列】美的 IH智能电饭煲3L 立体双热源 MB-CFB3066T';
  const model=simple?'MF-KZE6086PRO':'MB-CFB3066T';
  const cents=simple?22900:109900;
  const req={Fiid:fiid,AddrText:'广东省,广州市,天河区',ProSecKillFlag:0};
  const item={strFiid:fiid,lDistributorId:400702,nDisShopId:50799571,
    oWxoskubasic:{strModel:model,strBrandName:'美的'},strDisSkuTitle:title,
    strSpec:JSON.stringify({colorName:simple?'浅杏色':'【赤炎钛系列3.0】线下同款'}),
    nPcPrice:cents,nMobilePrice:cents,lDisPrice:cents,nCalStock:60};
  const info={lDisSkuId:id,nState:2,mapwxskuinfo:{[id]:item}};
  const page=`<script>
    var oRealReqData = ${JSON.stringify(req)};
    var oItemSkuInfo = ${JSON.stringify(info)};
  </script>
  <span data-cate-id="${category}" data-sku="${fiid}"></span>
  <h1>${title}</h1>
  <span class="new_price"><span class="currency_symbol">&yen;</span><b class="price">${(cents/100).toFixed(2)}</b></span>
  <div class="stock_status">库存 60</div><span class="product_status">有货</span>
  <span class="address_option address_selected_area">天河区</span>
  <div class="floor_btn"><a id="btnCart">加入购物车</a><a id="btnBuy"><i class="alarm_icon"></i> 立即购买</a></div>
  美的集团官方商城 服务支持：由 ${stockist} 提供商品、发货开票及售后服务`;
  return {page,title,cents};
}
test('美的仅核对当前选中货号的明价、地区、供货方和库存',()=>{
  for(const x of [fryer,rice]){
    const {page,title,cents}=fixture(x);
    assert.deepEqual(merchantQuote(x,x.url,page),{name:stockist,market,price:cents/100,quote:title});
    assert.equal(merchantQuote(x,x.url,fixture(x===fryer?rice:fryer).page),null);
    checkFailures(x,page,[
      ['"strFiid":"','"strFiid":"1'],['"Fiid":"','"Fiid":"1'],['"lDisSkuId":','"lDisSkuId":1'],
      ['"nPcPrice":','"nPcPrice":1'],['"lDisPrice":','"lDisPrice":1'],['.00</b>','.01</b>'],
      ['"nState":2','"nState":1'],['天河区','越秀区'],['库存 60','库存 0'],
      ['"nCalStock":60','"nCalStock":0'],['有货','无货'],['"strModel":"','"strModel":"X'],
      ['美的（杭州）','其他（杭州）'],['btnCart','btnHidden'],['加入购物车','提前预约'],
      [x===fryer?'浅杏色':'线下同款','其他'],['var oItemSkuInfo = ','var oItemSkuInfo = other || ']
    ]);
  }
});
