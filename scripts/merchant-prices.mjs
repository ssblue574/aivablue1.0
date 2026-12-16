// Reference prices only. Discovery of a commercial listing is not a release
// date, evidence of intelligent functions or permission to reuse its images.
import {offerPage,readOffer} from './editorial-policy.mjs';
import {requestPublic} from './fetch-cover.mjs';

export const cnMap='https://assets.djicdn.com/sitemap/store/store-cn.xml';
export const sportHome='https://www.garmin.com.cn/';
const activeModel=/^dji-(?:romo-[a-z]\d?(?:-\d)?-water-tank-version|mic(?:-[0-9]s?|-mini(?:-\ds?)?)?)$/;
const safeTitle=s=>typeof s==='string'&&s.length>=3&&s.length<=110&&!/[\p{C}<>]/u.test(s);
const strip=html=>html.replace(/<!--[\s\S]*?-->|<(script|template|noscript|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ');

export function merchantLinks(source,body){
  const found=new Set();
  if(source===cnMap){
    const xml=body.replace(/<!--[\s\S]*?-->/g,'');
    if(!/<urlset\b/.test(xml)||!/<\/urlset>\s*$/.test(xml))return [];
    for(const [,url,slug] of xml.matchAll(/<loc>\s*(https:\/\/store\.dji\.com\/cn\/product\/([a-z0-9-]{3,95}))\s*<\/loc>/g)){
      if(activeModel.test(slug))found.add(url);
    }
  }
  if(source===sportHome){
    for(const [,path] of strip(body).matchAll(/<a\b[^>]{0,500}?\shref=["'](?:https:\/\/www\.garmin\.com\.cn)?(\/products\/(?:sports-recreation|wearables)\/[a-z0-9-]{2,80}\/)["']/gi)){
      const url=new URL(path,source).href;
      if(offerPage(url))found.add(url);
    }
  }
  return [...found].sort();
}

// The JSON-LD offer, canonical URL, visible model, main prices and working
// add-to-cart control must agree. A sidebar offer or selected variant is unsafe.
export function djiOffer(url,html,fail=()=>{}){
  const slug=url.match(/^https:\/\/store\.dji\.com\/cn\/product\/([a-z0-9-]+)$/)?.[1];
  if(!slug||!activeModel.test(slug))return fail('型号地址不符');
  const raw=html.replace(/<!--[\s\S]*?-->|<(?:template|noscript)\b[^>]*>[\s\S]*?<\/(?:template|noscript)>/gi,' ');
  const blocks=[...raw.matchAll(/<script\b[^>]{0,500}\stype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  if(blocks.length!==1||blocks[0][1].length>65536)return fail('结构化报价缺失或不唯一');
  let item;
  try { item=JSON.parse(blocks[0][1]); } catch {return fail('结构化报价无法解析')}
  const offer=item?.offers;
  if(!/^https:\/\/schema\.org\/?$/.test(item?.['@context'])||item['@type']!=='Product'||item.url!==url||
    item.brand?.['@type']!=='Brand'||item.brand.name!=='DJI'||!safeTitle(item.name)||!/^DJI (?:ROMO |Mic\b)/.test(item.name))return fail('型号或品牌不符');
  if(offer?.['@type']!=='Offer'||offer.url!==url||offer.availability!=='https://schema.org/InStock')return fail('未确认现货');
  if(offer.priceCurrency!=='CNY'||!/^[1-9]\d{0,6}(?:\.\d{1,2})?$/.test(String(offer.price)))return fail('币种或价格不符');
  const key=s=>s.toLowerCase().replace(/[\s-]/g,'');
  const family=slug.replace(/-water-(?:tank|station|connection)-version$/,'');
  const model=item.name.split(/[（(]/)[0].replace(/扫[地拖]机器人$/,'');
  if(key(family)!==key(model)||slug.endsWith('water-tank-version')&&!/^DJI ROMO [A-Z]\d? 扫[地拖]机器人（水箱版）$/.test(item.name))return fail('主型号或版本不符');
  const visible=strip(raw);
  const titles=[...visible.matchAll(/<h1\b[^>]*>([\s\S]{1,300}?)<\/h1>/gi)];
  const canon=[...visible.matchAll(/<link\b[^>]*\srel=["']canonical["'][^>]*>/gi)];
  if(titles.length!==1||titles[0][1].trim()!==item.name||canon.length!==1||
    canon[0][0].match(/\shref=["']([^"']+)["']/i)?.[1]!==url)return fail('主标题或规范地址不符');
  // Alternative bundles have separate amounts later in the page.
  const main=visible.slice(titles[0].index+titles[0][0].length).split(/data-test-locator=["']eventBenefitBlock["']/i,1)[0].slice(0,850);
  if(!/class=["'][^"']*money-wrapper/i.test(main)||/起售|预售|订金|到手价|划线价|原价|售罄|缺货|到货通知/.test(main))return fail('主价不明确');
  // Older ROMO units show the selling price followed by a crossed-out
  // catalogue price. Both spans must be adjacent in one main price group.
  // No coupons, offers from a side panel, extra amounts or reversed order.
  const amounts=(main.match(/[¥￥]\s*\d/g)||[]).length;
  const normal=[...main.matchAll(/<span\b[^>]{0,300}\sclass=["'][^"']*normal-price[^"']*["'][^>]*>\s*[¥￥]\s*(\d+(?:\.\d{1,2})?)\s*<\/span>/gi)];
  if(amounts===1&&normal.length===1){
    if(Number(normal[0][1])!==Number(offer.price))return fail('明示价与结构化报价不符');
  }else{
    const group=main.match(/<div class="[^"<>]{0,120}\bstyle__block-price___[\w+-]+">\s*((?:<span class="[^"<>]{1,180}">\s*[¥￥]\s*\d{1,7}(?:\.\d{1,2})?\s*<\/span>\s*){2})<\/div>/);
    const spans=[...(group?.[1]||'').matchAll(/<span class="([^"]+)">\s*[¥￥]\s*([\d.]+)/g)];
    const roles=spans.map(([,css])=>css.split(/\s+/).filter(c=>c.includes('-price')).join(' '));
    if(spans.length!==2||amounts!==2||normal.length||!slug.startsWith('dji-romo-')||
      !/^style__discount-price___[\w+-]+$/.test(roles[0])||!/^style__original-price___[\w+-]+$/.test(roles[1])||
      (main.match(/money-wrapper/g)||[]).length!==1||/优惠券|领券|满减|国补|补贴|秒杀|限时|预约|会员/.test(main)||
      Number(spans[0][2])!==Number(offer.price)||Number(spans[1][2])<=Number(spans[0][2]))return fail('明示价与结构化报价不符');
  }
  const buttons=[...visible.matchAll(/<button\b([^>]{0,800}\sid=["']gtm_(?:ShopNow|AddtoCart)["'][^>]*)>([\s\S]{0,2500}?)<\/button>/gi)];
  if(!buttons.length||buttons.some(([,attrs,body])=>/disabled|hidden/i.test(attrs)||!/>\s*加入购物车\s*</.test(body)||
    /售罄|缺货|无货|到货通知|预售|下架/.test(body)))return fail('购买状态不明确');
  return {model:item.name,value:Number(offer.price)};
}

// Both the rotation and the research history must use the same allowlist.
const storeDetail=(source,url)=>source===cnMap?url+'?set_region=CN':url;
function eligibleStorePages(source,urls,covered=new Set()){
  if(![cnMap,sportHome].includes(source))return [];
  return [...new Set(urls)].filter(u=>typeof u==='string'&&u.length<200&&!/[\s<>]/.test(u)&&!covered.has(u)&&!covered.has(storeDetail(source,u))&&(source===cnMap?
    activeModel.test(u.match(/^https:\/\/store\.dji\.com\/cn\/product\/([a-z0-9-]+)$/)?.[1]||''):
    /^https:\/\/www\.garmin\.com\.cn\/products\/(?:wearables|sports-recreation)\/[a-z0-9-]+\/$/.test(u))).sort();
}

// A time-stamped research aid, kept out of mainland-catalogue and every gate.
// Count each eligible SKU URL once. A later failed check removes its price.
// History can never supply a URL for a request or restore a disappeared listing.
export function storeObservations({source,urls,covered,day,now,previous=[],result}){
  const eligible=new Set(eligibleStorePages(source,urls,covered));
  const rows=new Map(),repeats=new Set();
  const time=ms=>new Date(ms+8*3600000).toISOString().slice(0,10);
  const validTime=stamp=>typeof stamp==='string'&&Number.isFinite(Date.parse(stamp))&&
    new Date(stamp).toISOString()===stamp&&Date.parse(stamp)<=now&&time(Date.parse(stamp))===day;
  const record=(url,at,price)=>{
    const row={url,at};
    if(safeTitle(price?.model)&&typeof price.listedCNY==='number'&&
       /^[1-9]\d{0,6}(?:\.\d{1,2})?$/.test(String(price.listedCNY))){
      row.model=price.model;
      row.listedCNY=price.listedCNY;
    }
    rows.set(url,row);
  };
  if(Array.isArray(previous))for(const p of previous){
    if(!eligible.has(p?.url)||!validTime(p.at))continue;
    if(rows.has(p.url))repeats.add(p.url);
    record(p.url,p.at,p);
  }
  for(const url of repeats)rows.delete(url);
  if(time(now)===day)for(const {url,status} of result.checks){
    if(!eligible.has(url))continue;
    const direct=storeDetail(source,url);
    const offer=result.rows.filter(o=>o.observedOn===day&&o.indexUrl===source&&o.url===direct&&
      o.sourceUrl===direct&&o.basis==='同款官方商城在售报价');
    record(url,new Date(now).toISOString(),status==='已核价'&&offer.length===1?offer[0]:null);
  }
  return [...rows.values()].sort((a,b)=>a.url.localeCompare(b.url));
}

// Restrict diagnostics to validated catalogue URLs and fixed reason codes.
// Never persist a redirected target, quote payload, cookie or error message.
export async function collectPrices({source,urls,day,now=Date.now(),covered=new Set(),get=requestPublic,after,
  pause=()=>new Promise(resolve=>setTimeout(resolve,1200))}){
  const result={checked:0,unverified:0,rows:[],checks:[]};
  if(![cnMap,sportHome].includes(source))return result;
  // The global store may route a /cn/ path to the runner's local shop.
  // Only use the merchant's explicit mainland selector, never a supplied
  // query or redirect. Keep SKU, JSON-LD and canonical checks on the map URL.
  const pool=eligibleStorePages(source,urls,covered);
  const limit=3,last=pool.indexOf(after);
  const start=last<0?Math.floor(now/7200000)*limit%Math.max(1,pool.length):last+1;
  const signal=AbortSignal.timeout(45000);
  for(const url of pool.slice(start).concat(pool.slice(0,start)).slice(0,limit)){
    if(signal.aborted||result.blocked)break;
    await pause();
    if(signal.aborted)break;
    result.checked++;
    const entry={url,status:'未能核价'};
    result.checks.push(entry);
    const fail=reason=>{entry.status=reason};
    const read=async (target,kind)=>{
      const r=await get(target,kind,{signal});
      const prefix=kind==='json'?'报价接口':'详情页';
      if([401,403,429].includes(r.status))result.blocked=r.status;
      if(r.status!==200)return fail(prefix+(/^[1-5]\d\d$/.test(String(r.status))?' HTTP '+r.status:'不可读'));
      if(r.url!==target)return fail(prefix+'重定向');
      if(!r.bytes?.length)return fail(prefix+'无正文');
      fail(kind==='json'?'报价型号、时效或在售状态不符':'页面型号或地区不符');
      return r;
    };
    try{
      const pageUrl=storeDetail(source,url);
      const r=await read(pageUrl,'feed');
      if(!r)continue;
      if(!/^text\/html(?:;|$)/i.test(r.headers?.['content-type'])){fail('详情页非 HTML');continue}
      const html=new TextDecoder('utf-8',{fatal:true}).decode(r.bytes);
      if(/<title[^>]*>[^<]*(?:captcha|access denied|just a moment|安全验证)/i.test(html)){
        fail('页面要求验证');break;
      }
      const offer=source===cnMap?djiOffer(url,html,fail):await readOffer(url,html,async ep=>read(ep.href,'json'),now);
      if(!offer)continue;
      if(!safeTitle(offer.model)){fail('商品名不符');continue}
      if(offer.observedOn&&offer.observedOn!==day){fail('非当日报价');continue}
      result.rows.push({model:offer.model,url:pageUrl,listedCNY:offer.value,sourceUrl:pageUrl,observedOn:day,published:null,
        indexUrl:source,...(offer.sku?{sku:offer.sku}:{}),basis:'同款官方商城在售报价'});
      entry.status='已核价';
    }catch(e){
      fail(signal.aborted||/Timeout|Abort|timed out|ETIMEDOUT/i.test(e?.name+' '+e?.message)?'请求超时':
        /编码|响应体|decode|encoded data/i.test(e?.message)?'响应体过大或编码不符':'读取失败');
    }
  }
  result.unverified=result.checked-result.rows.length;
  return result;
}

// Reuse only a current, in-stock domestic page checked by product-pages.
// Never infer currency, price or availability from the matched overseas SKU.
export function localStock(pages,day){
  const valid=Array.isArray(pages)?pages.filter(x=>/^https:\/\/www\.dfrobot\.com\.cn\/goods-\d{2,9}\.html$/.test(x?.url)):[];
  const unique=new Set(),duplicates=new Set(),out=[];
  for(const p of valid){
    const {url,native:d}=p;
    if(unique.has(url))duplicates.add(url);
    unique.add(url);
    if(p.status!=='ok'||p.day!==day||!safeTitle(d?.model)||typeof d.sku!=='string'||!/^[A-Za-z0-9_-]{3,25}$/.test(d.sku)||
      d.availability!=='in-stock'||d.conflict||p.apify?.status==='conflict'||d.price?.currency!=='CNY'||
      d.price.basis!=='商品页标价'||typeof d.price.value!=='number'||!/^[1-9]\d{0,6}(?:\.\d{1,2})?$/.test(String(d.price.value))||
      p.listing&&(p.listing.sku&&p.listing.sku!==d.sku||p.listing.value!=null&&p.listing.value!==d.price.value))continue;
    out.push({model:d.model,sku:d.sku,url,listedCNY:d.price.value,sourceUrl:url,observedOn:day,published:null,basis:'同款官方商城在售报价'});
  }
  return out.filter(row=>!duplicates.has(row.url));
}
