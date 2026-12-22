// Historical catalogue only. A retailer URL alone cannot establish a brand or variant.
const osmo='https://store.dji.com/cn/product/osmo-pocket-4p?set_region=CN';
const seller='美的（杭州）电子商务有限公司';
const rows=[
  {id:'400d8b3a6f05ec4d',name:'DJI Osmo Pocket 4P 国行经典黑标准套装',source:'大疆商城',
    sourceUrl:osmo+'&site=brandsite',url:osmo,market:'中国大陆（标准套装）',category:'影像器材',
    model:'Osmo Pocket 4P',brand:'DJI',title:'Osmo Pocket 4P 标准套装',shop:'大疆商城'},
  {id:'11dc32edc5d56fd4',name:'美的 MF-KZE6086PRO 浅杏色空气炸锅（中国大陆）',
    url:'https://www.midea.cn/113/10000000004007021585355.html',sku:1585355,
    color:'浅杏色',model:'MF-KZE6086PRO',title:'空气炸锅 无 MF-KZE6086PRO KZE6086PRO 1500 GB'},
  {id:'fd5ff5c328cd9a0b',name:'美的赤炎钛 3L IH 电饭煲 MB-CFB3066T',
    sourceUrl:'https://www.midea.cn/44/1000000000400702692141.html',
    url:'https://www.midea.cn/44/1000000000400702912127.html',sku:912127,
    color:'【赤炎钛系列3.0】线下同款',model:'MB-CFB3066T',title:'【赤炎钛系列】美的 IH智能电饭煲3L 立体双热源 MB-CFB3066T'},
].map(r=>({source:'midea.cn',market:'中国大陆（广州天河）',category:'家用智能',
  brand:'美的',shop:seller,sourceUrl:r.url,...r}));
function match(x,url){
  if(!x||x.kind!=='catalog'||x.price!=null||x.state!=null&&x.state!=='在售')return null;
  return rows.find(r=>r.url===url&&['id','name','source','sourceUrl','category','market'].every(k=>r[k]===x[k])&&
    (!x.model||x.model===r.model)&&(!x.brand||x.brand===r.brand));
}
export function merchantIdentity(x,url){
  const r=match(x,url);
  return r?{name:r.shop,market:'中国大陆'}:null;
}

function need(v){if(!v)throw Error('商城型号或当前在售证据不符')}
function one(s,re){
  const m=re.exec(s);
  need(m&&re.global&&!re.exec(s));
  return m;
}
const clean=s=>s.replace(/\s+/g,' ').trim();
const inert=/<(script|style|template|noscript|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;

function pocket(r,html,visible,header){
  const url=r.url.split('?')[0];
  const block=one(html,/<script\b[^>]{0,500}\stype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)[1];
  need(block.length<65536);
  const p=JSON.parse(block),o=p.offers;
  need(/^https:\/\/schema\.org\/?$/.test(p['@context'])&&p['@type']==='Product'&&p.name===r.title&&
    p.url===url&&p.brand?.['@type']==='Brand'&&p.brand.name==='DJI'&&
    o?.['@type']==='Offer'&&o.url===url&&o.priceCurrency==='CNY'&&
    o.availability==='https://schema.org/InStock'&&!o.priceValidUntil&&/^[1-9]\d{0,6}$/.test(String(o.price)));
  const canon=one(visible,/<link\b[^>]*\srel="canonical"[^>]*>/gi)[0];
  need(one(canon,/\shref="([^"]+)"/gi)[1]===url);
  const amount=visible.slice(header.index+header[0].length).split('data-test-locator="eventBenefitBlock"')[0];
  need(amount.length<850&&amount.includes('money-wrapper')&&!/起售|预售|订金|到手价|划线价|原价|售罄|缺货|到货通知/.test(amount));
  need(one(amount,/[¥￥]\s*(\d+)/g)[1]===String(o.price)&&
    one(amount,/<span class="[^"]*(?:style__|\s)normal-price[^"]*">\s*¥(\d+)\s*<\/span>/g)[1]===String(o.price));
  // Both label containers may use aria-checked=true. Only the selected radio identifies the colour.
  const selected=[...visible.matchAll(/<input\b[^>]*>/gi)].map(m=>m[0])
    .filter(s=>/\sname=["']颜色["']/i.test(s)&&/\schecked\b/i.test(s));
  need(selected.length===1&&/^<input type="radio" checked="" name="颜色" id="颜色-289" value="经典黑"(?: class="#252531")?\s*\/?>$/.test(selected[0]));
  const cart=one(visible,/<button\b([^>]*\sid="gtm_ShopNow"[^>]*)>([\s\S]*?)<\/button>/gi);
  const buy=one(visible,/<button\b([^>]*\sdata-test-locator="btnBuyNow"[^>]*)>立即购买<\/button>/gi);
  need(!/disabled|hidden|display\s*:\s*none|预售|缺货|售罄|到货通知/i.test(cart[0]+buy[0])&&/>\s*加入购物车\s*</.test(cart[2]));
  return {price:Number(o.price),quote:r.title+' ¥'+o.price};
}

function midea(r,html,visible){
  // Parse only the inert JSON initializers. Never evaluate page code.
  const scripts=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).join('\n');
  const req=JSON.parse(one(scripts,/\bvar oRealReqData = (\{[^\r\n]+\})\s*;/g)[1]);
  const info=JSON.parse(one(scripts,/\bvar oItemSkuInfo = (\{[^\r\n]+\})\s*;/g)[1]);
  const item=info.mapwxskuinfo[info.lDisSkuId];
  const [,cat,id]=r.url.match(/\/(\d+)\/(\d+)\.html$/);
  need(info.lDisSkuId===r.sku&&info.nState===2&&!info.buyStateText&&!info.addrStateText&&
    req.Fiid===id&&req.AddrText==='广东省,广州市,天河区'&&req.ProSecKillFlag===0&&
    item.strFiid===id&&item.lDistributorId===400702&&item.nDisShopId===50799571&&
    item.oWxoskubasic.strModel===r.model&&item.oWxoskubasic.strBrandName==='美的'&&
    clean(item.strDisSkuTitle)===r.title&&JSON.parse(item.strSpec).colorName===r.color);
  const idTag=one(visible,/\sdata-cate-id="(\d+)" data-sku="(\d+)"/g);
  need(idTag[1]===cat&&idTag[2]===id);
  const cents=item.nPcPrice;
  need(Number.isSafeInteger(cents)&&cents>0&&cents===item.nMobilePrice&&cents===item.lDisPrice);
  const amount=one(visible,/<span class="new_price">\s*<span class="currency_symbol">&yen;<\/span>\s*<b class="price">(\d+\.\d\d)<\/b>\s*<\/span>/g)[1];
  need(amount===(cents/100).toFixed(2));
  const stock=[...visible.matchAll(/<div class="stock_status">\s*库存\s*(\d+)\s*<\/div>/g)];
  need(Number.isSafeInteger(item.nCalStock)&&item.nCalStock>0&&stock.length>0&&
    stock.every(m=>Number(m[1])===item.nCalStock)&&stock.length===(visible.match(/class="stock_status"/g)||[]).length&&
    one(visible,/<span class="product_status">([^<]+)<\/span>/g)[1]==='有货');
  need(visible.includes('服务支持：由 '+seller+' 提供商品、发货开票及售后服务')&&
    visible.includes('美的集团官方商城')&&visible.includes('address_selected_area">天河区</span>'));
  const actions=one(visible,/<div class="floor_btn">([\s\S]{1,1800}?)<\/div>/g)[1];
  need(!/disabled|hidden|hide|display\s*:\s*none|预售|缺货|售罄|到货通知/i.test(actions)&&
    /<a [^>]*id="btnCart"[^>]*>加入购物车<\/a>/.test(actions)&&
    /<a [^>]*id="btnBuy"[^>]*>\s*<i class="alarm_icon"><\/i>\s*立即购买\s*<\/a>/.test(actions));
  return {price:cents/100,quote:r.title};
}

export function merchantQuote(x,url,html){
  const r=match(x,url);
  if(!r||typeof html!=='string'||html.length>2097152)return null;
  try{
    const raw=html.replace(/<!--[\s\S]*?-->|<(template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ');
    const visible=raw.replace(inert,' ');
    const h=one(visible,/<h1\b([^>]*)>([^<]+)<\/h1>/gi);
    need(clean(h[2])===r.title&&!/hidden|display\s*:\s*none/i.test(h[1]));
    const result=r.url===osmo?pocket(r,raw,visible,h):midea(r,raw,visible);
    return {name:r.shop,market:'中国大陆',...result};
  }catch{return null}
}
export function merchantPage(url,x){
  if(url)return rows.some(r=>r.url===url);
  return rows.find(r=>match(x,r.url))?.url;
}
