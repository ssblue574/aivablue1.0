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
export function djiOffer(url,html){
  const slug=url.match(/^https:\/\/store\.dji\.com\/cn\/product\/([a-z0-9-]+)$/)?.[1];
  if(!slug||!activeModel.test(slug))return;
  const raw=html.replace(/<!--[\s\S]*?-->|<(?:template|noscript)\b[^>]*>[\s\S]*?<\/(?:template|noscript)>/gi,' ');
  const blocks=[...raw.matchAll(/<script\b[^>]{0,500}\stype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  if(blocks.length!==1||blocks[0][1].length>65536)return;
  let item;
  try { item=JSON.parse(blocks[0][1]); } catch {return}
  const offer=item?.offers;
  if(!/^https:\/\/schema\.org\/?$/.test(item?.['@context'])||item['@type']!=='Product'||item.url!==url||
    item.brand?.['@type']!=='Brand'||item.brand.name!=='DJI'||!safeTitle(item.name)||!/^DJI (?:ROMO |Mic\b)/.test(item.name)||
    offer?.['@type']!=='Offer'||offer.url!==url||offer.availability!=='https://schema.org/InStock'||
    offer.priceCurrency!=='CNY'||!/^[1-9]\d{0,6}(?:\.\d{1,2})?$/.test(String(offer.price)))return;
  const key=s=>s.toLowerCase().replace(/[\s-]/g,'');
  const family=slug.replace(/-water-(?:tank|station|connection)-version$/,'');
  const model=item.name.split(/[（(]/)[0].replace(/扫拖机器人$/,'');
  if(key(family)!==key(model)||slug.endsWith('water-tank-version')&&!item.name.includes('水箱版'))return;
  const visible=strip(raw);
  const titles=[...visible.matchAll(/<h1\b[^>]*>([\s\S]{1,300}?)<\/h1>/gi)];
  const canon=[...visible.matchAll(/<link\b[^>]*\srel=["']canonical["'][^>]*>/gi)];
  if(titles.length!==1||titles[0][1].trim()!==item.name||canon.length!==1||
    canon[0][0].match(/\shref=["']([^"']+)["']/i)?.[1]!==url)return;
  // Alternative bundles have separate amounts later in the page.
  const main=visible.slice(titles[0].index+titles[0][0].length).split(/data-test-locator=["']eventBenefitBlock["']/i,1)[0].slice(0,850);
  if(!/class=["'][^"']*money-wrapper/i.test(main)||/起售|预售|订金|到手价|划线价|原价|售罄|缺货|到货通知/.test(main))return;
  const prices=[...main.matchAll(/<span\b[^>]{0,300}\sclass=["'][^"']*normal-price[^"']*["'][^>]*>\s*[¥￥]\s*(\d+(?:\.\d{1,2})?)\s*<\/span>/gi)];
  if(prices.length!==1||(main.match(/[¥￥]\s*\d/g)||[]).length!==1||prices.some(m=>Number(m[1])!==Number(offer.price)))return;
  const buttons=[...visible.matchAll(/<button\b([^>]{0,800}\sid=["']gtm_(?:ShopNow|AddtoCart)["'][^>]*)>([\s\S]{0,2500}?)<\/button>/gi)];
  if(!buttons.length||buttons.some(([,attrs,body])=>/disabled|hidden/i.test(attrs)||!/>\s*加入购物车\s*</.test(body)||
    /售罄|缺货|无货|到货通知|预售|下架/.test(body)))return;
  return {model:item.name,value:Number(offer.price)};
}

export async function collectPrices({source,urls,day,now=Date.now(),covered=new Set(),get=requestPublic,
  pause=()=>new Promise(resolve=>setTimeout(resolve,1200))}){
  const result={checked:0,unverified:0,rows:[]};
  if(![cnMap,sportHome].includes(source))return result;
  const pool=[...new Set(urls)].filter(u=>typeof u==='string'&&!covered.has(u)&&(source===cnMap?
    activeModel.test(u.match(/^https:\/\/store\.dji\.com\/cn\/product\/([a-z0-9-]+)$/)?.[1]||''):
    /^https:\/\/www\.garmin\.com\.cn\/products\/(?:wearables|sports-recreation)\/[a-z0-9-]+\/$/.test(u))).sort();
  const limit=3, start=Math.floor(now/7200000)*limit%Math.max(1,pool.length);
  const signal=AbortSignal.timeout(45000);
  const read=async (url,kind)=>{
    const r=await get(url,kind,{signal});
    if([401,403,429].includes(r.status))result.blocked=r.status;
    if(r.url!==url||r.status!==200||!r.bytes?.length)return;
    return r;
  };
  for(const url of pool.slice(start).concat(pool.slice(0,start)).slice(0,limit)){
    if(signal.aborted||result.blocked)break;
    await pause();
    if(signal.aborted)break;
    result.checked++;
    try{
      const r=await read(url,'feed');
      if(!r||!/^text\/html(?:;|$)/i.test(r.headers['content-type']))continue;
      const html=new TextDecoder('utf-8',{fatal:true}).decode(r.bytes);
      if(/<title[^>]*>[^<]*(?:captcha|access denied|just a moment|安全验证)/i.test(html))continue;
      const offer=source===cnMap?djiOffer(url,html):await readOffer(url,html,async ep=>read(ep.href,'json'),now);
      if(!offer||!safeTitle(offer.model)||offer.observedOn&&offer.observedOn!==day)continue;
      result.rows.push({model:offer.model,url,listedCNY:offer.value,sourceUrl:url,observedOn:day,published:null,
        indexUrl:source,...(offer.sku?{sku:offer.sku}:{}),basis:'同款官方商城在售报价'});
    }catch{ /* An unreadable page does not inherit a previous price. */ }
  }
  result.unverified=result.checked-result.rows.length;
  return result;
}
