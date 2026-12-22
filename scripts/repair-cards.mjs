#!/usr/bin/env node
// Reads inert blobs only. Never import, merge, check out or execute the submission branch.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash, randomUUID } from 'node:crypto';
import { requestPublic } from './fetch-cover.mjs';
import { beijing, publicJson, releaseUrl, tagCommit } from './open-demo.mjs';
import { djiOffer } from './merchant-prices.mjs';
import { merchantIdentity, merchantQuote, merchantPage } from './repair-merchants.mjs';
import { heldIds } from './product-release.mjs';
import { publishedDemo } from './editorial-policy.mjs';

const home = fileURLToPath(new URL('../',import.meta.url));
const app = 'copy-of-hardwaremind-ai---global-decision-platform (3)/public';
const inbox = 'refs/remotes/origin/codex/aiva-drafts';
const idPattern = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;
const fields = new Set(['chinaPrice','purchaseLinks','video','launch','request','sourceUrl']);
const commerce = new Set(['chinaPrice','purchaseLinks']);
const today = () => new Date(Date.now()+28800000).toISOString().slice(0,10);
const date = s => typeof s==='string' && /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
const record = x => !!x && typeof x==='object' && !Array.isArray(x);
const text = s => typeof s==='string' && !!s.trim();
const label = (s,max=140) => text(s) && s.trim()===s && s.length<=max && !/[\p{C}<>]/u.test(s);
const exact = (x,...keys) => record(x) && Object.keys(x).length===keys.length && keys.every(k=>Object.hasOwn(x,k));
const list = x => Array.isArray(x) ? x : [];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const encode = v => JSON.stringify(v,null,2)+'\n';
const check = (value,message) => { if(!value)throw new Error(message); };
const fold = s => String(s??'').normalize('NFKC').toLowerCase().replace(/[\s\p{Pd}]/gu,'');
const known = f => fields.has(f) && f!=='request';
const parse = raw => JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw),(k,v)=>{
  check(!['__proto__','prototype','constructor'].includes(k),'非法字段');
  return v;
});
async function stat(file){
  try {return await fs.lstat(file)} catch(e){ if(e.code!=='ENOENT') throw e; }
}
async function read(file,optional=false){
  const s=await stat(file);
  if(!s && optional)return;
  check(s?.isFile(),'非普通文件或文件不存在 '+path.basename(file));
  return parse(await fs.readFile(file));
}
async function directory(root,sub,create=false){
  let dir=root;
  for(const part of sub.split('/')){
    dir=path.join(dir,part);
    if(create)await fs.mkdir(dir).catch(e=>{if(e.code!=='EEXIST')throw e});
    const s=await stat(dir);
    if(s)check(s.isDirectory(),'禁止穿过符号链接 '+sub);
  }
  return dir;
}
async function put(file,value){
  const data=encode(value),s=await stat(file);
  if(s){
    check(s.isFile(),'禁止覆盖非常规文件');
    if(await fs.readFile(file,'utf8')===data)return;
  }
  const tmp=file+'.'+randomUUID()+'.tmp';
  await fs.writeFile(tmp,data,{flag:'wx'});
  try {await fs.rename(tmp,file)} finally {await fs.rm(tmp,{force:true})}
}

// No IP literals, Unicode hostnames, affiliate parameters, arbitrary query payloads,
// shortened storefront redirects or credentials. Network requests also require a trusted origin.
// Only the manufacturer's explicit mainland selector, never arbitrary query strings.
const tankStore=/^https:\/\/store\.dji\.com\/cn\/product\/dji-romo-[a-z]\d?(?:-\d)?-water-tank-version\?set_region=CN$/;
function mainlandTank(x,url){
  const m=/^大疆 (DJI ROMO [A-Z]\d? 扫[地拖]机器人)国行水箱版$/.exec(x.name);
  if(!m||x.kind!=='catalog'||x.category!=='机器人'||!['中国大陆','中国大陆（版本）'].includes(x.market)||
    x.brand&&!['DJI','大疆'].includes(x.brand)||x.source&&!['DJI','大疆','大疆商城'].includes(x.source)||
    x.sourceUrl&&x.sourceUrl!==url&&x.sourceUrl!==url.split('?')[0]||
    x.model&&x.model!==m[1].split(' 扫')[0]||x.price&&x.price.currency!=='CNY')return;
  return m[1]+'（水箱版）';
}
export function safeLink(s){
  if(!label(s,768)||!/^https:\/\/[a-z0-9.-]+(?:\/|$)/.test(s)||/[\s\\#"'<>]|%(?:0[0-9a-f]|1[0-9a-f]|25|2e|2f|3a|40|5c|7f)/i.test(s))return false;
  try{
    const u=new URL(s);
    if(u.username||u.password||u.port||u.hash||u.href!==s||u.hostname.includes('xn--')||
       !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(u.hostname)||
       /\.(?:test|local|localhost|internal|invalid|example|onion|home|lan|arpa)$/.test(u.hostname)||
       /\/\/|(?:^|\/)(?:redirect|out|go|login|account|checkout|cart|search|affiliate)(?:\/|$)/i.test(u.pathname))return false;
    if(/[\p{C}\\]/u.test(decodeURIComponent(s)))return false;
    if(tankStore.test(s)||s==='https://store.dji.com/cn/product/osmo-pocket-4p?set_region=CN')return true;
    const params=[...u.searchParams];
    return params.length<=1 && params.every(([k,v])=>/^(?:id|code|sku|variant|v|p|product_id)$/.test(k)&&/^[\w-]{1,90}$/.test(v));
  }catch{return false}
}
const mainland = x => x?.currency==='CNY' && Number.isFinite(x.value) && x.value>0;
const product = c => ['product','catalog'].includes(c);
// Historic fields are audited for presence, never fetched. A legitimate image
// transform query or non-ASCII filename shouldn't be counted as a missing URL.
function existingUrl(s){
  if(!label(s,4096)||!s.startsWith('https://')||/[\s\\]/u.test(s))return false;
  try{
    const u=new URL(s);
    return !u.username&&!u.password&&!u.port&&safeLink(u.origin+'/');
  }catch{return false}
}
// Inventory only: preserve a published language selector that was verified
// against the signed-off release. This never broadens repair or fetch URLs.
function releasedPlayer(x,v){
  if(x.kind!=='flash'||x.launch!==true||!v||v!==x.video||v.occurredAt!==x.occurredAt||
    !date(x.admittedOn)||x.admittedOn<x.occurredAt||x.sourceUrl!==x.eventSourceUrl)return false;
  const release=/^https:\/\/github\.com\/([a-z0-9-]+)\/([a-z0-9][\w.-]{0,95})\/releases\/tag\/[\w.+-]{1,96}$/i.exec(x.sourceUrl);
  if(!release)return false;
  const root='https://'+release[1].toLowerCase()+'.github.io/'+release[2]+'/';
  const evidence=list(x.verifiedSources);
  if(!safeLink(root)||v.url!==root+'?lang=zh-CN'||!evidence.includes(v.url)||!evidence.includes(x.sourceUrl))return false;
  const prefix='https://raw.githubusercontent.com/'+release[1]+'/'+release[2]+'/';
  return evidence.some(u=>typeof u==='string'&&u.startsWith(prefix)&&/^[a-f0-9]{40}\/README\.zh-CN\.md$/.test(u.slice(prefix.length))&&
    evidence.includes(u.replace(/README\.zh-CN\.md$/,'README.md')));
}
const validLink = x => text(x?.name) && existingUrl(x?.url);
const hasCny = x => mainland(x.chinaPrice) || (x.market==='中国大陆' && mainland(x.price));
const hasBuy = x => [...list(x.channels),...list(x.purchaseLinks)].some(validLink);
const recorded = (x,f) => f==='chinaPrice' ? hasCny(x) : f==='purchaseLinks' ? hasBuy(x) :
  f==='sourceUrl' ? x.sourceUrl!=null : f==='video' ? !!x.video||!!x.videoUrl : typeof x.launch==='boolean';
function inventory(runtime){
  for(const group of ['cards','articles','classics'])check(Array.isArray(runtime[group]),'运行库格式不完整 '+group);
  const rows=[],seen=new Set(),byId=new Map();
  function add(x,channel){
    check(text(x.id)&&idPattern.test(x.id)&&x.id.length<=155,'运行库 ID 不合法');
    const key=channel+'/'+x.id;
    if(seen.has(key))return;
    seen.add(key);
    const row={x,channel};rows.push(row);
    if(!byId.has(x.id))byId.set(x.id,[]);
    byId.get(x.id).push(row);
  }
  for(const x of runtime.classics)add(x,'classic');
  for(const x of runtime.cards)add(x,x.kind==='classic'?'classic':x.kind==='product'?'product':'catalog');
  for(const x of runtime.articles)add(x,x.kind==='flash'?'flash':x.channel==='startup'?'startup':'intel');
  return {rows,byId};
}
async function localImage(dir,x){
  if(!['real','official-render'].includes(x.imageStatus) ||
     !/^\/images\/(?:[a-zA-Z0-9_-]+\/)*[\w.-]+\.(?:webp|png|jpe?g|avif)$/i.test(x.image??'')||
     /illustrations|fallback|placeholder|generic\./i.test(x.image))return false;
  const folder=await directory(dir,path.posix.dirname(x.image).slice(1));
  const s=await stat(path.join(folder,path.posix.basename(x.image)));
  return s?.isFile() && s.size>0;
}
const compactLength = s=>String(s??'').replace(/\s/gu,'').length;
async function inspect(dir,{x,channel},extra,held){
  const missing=[], need=(field,ok)=>{if(!ok)missing.push(field)};
  const isCard=product(channel)||channel==='classic';
  const zh=x.locales?.zh;
  need('source',text(x.source));
  need('sourceUrl',existingUrl(x.sourceUrl)||channel==='classic'&&!missingHistory(x,extra));
  need('occurredAt',date(x.occurredAt)||(channel==='classic'&&/^[1-9]\d{3}$/.test(x.occurredAt)));
  need('image',await localImage(dir,x));
  need('imageSourceUrl',existingUrl(x.imageSourceUrl));
  need('imageCredit',text(x.imageCredit));
  need('imageLicenseUrl',existingUrl(x.imageLicenseUrl)&&x.imageLicenseUrl!==x.imageSourceUrl&&x.imageLicenseUrl!==x.sourceUrl);
  if(isCard){
    need('name',text(x.name));need('gist',text(x.gist));
    const chapters=list(x.story?.chapters);
    need('story',chapters.length===4 && chapters.every(c=>text(c?.body)&&text(c.title)&&text(c.kicker)&&
      list(c.facts).length===2&&c.facts.every(f=>text(f?.label)&&text(f.value)))&&
      compactLength(chapters.map(c=>c.body).join(''))>=(product(channel)?600:300));
    if(product(channel))need('specs',list(x.specs).length>=4&&x.specs.length<=8&&x.specs.every(s=>text(s?.label)&&text(s.value)));
  }else{
    need('title',text(zh?.title??x.title));need('lead',text(zh?.lead??x.lead));
    const body=zh?list(zh.body).map(b=>b?.text||'').join(''):x.content;
    need('content',compactLength(body)>=(channel==='flash'?80:channel==='startup'?400:500));
    if(channel==='startup')for(const k of ['founded','location','customerType','stage'])need(k,text(x[k])||k==='founded'&&Number.isInteger(x[k]));
  }
  if(product(channel)){
    for(const f of ['brand','model','category'])need(f,text(x[f]));
    need('brandCountry',/^[A-Z]{2}$/.test(x.brandCountry??'')&&existingUrl(x.brandOriginUrl));
    need('features',new Set(list(x.features).filter(text)).size>=3);
    need('price',Number.isFinite(x.price?.value)&&x.price.value>0&&/^[A-Z]{3}$/.test(x.price.currency));
    need('priceSourceUrl',existingUrl(x.priceSourceUrl));
    need('chinaPrice',hasCny(x)||mainland(extra.chinaPrice)&&safeLink(extra.chinaPrice.sourceUrl)&&date(extra.chinaPrice.checkedOn));
    need('purchaseLinks',hasBuy(x)||list(extra.purchaseLinks).some(validLink));
  }
  const video=x.video??extra.video;
  if((extra.launch??x.launch)===true)need('video',safeLink(x.videoUrl)||(safeLink(video?.url)||releasedPlayer(x,video)||video&&video===extra.video&&watchIdentity(x)?.url===video.url&&watchUrl.test(video.url))&&text(video.title)&&text(video.source)&&date(video.occurredAt));
  // A launch is a positive classification, not a universal requirement.
  return {id:x.id,channel,title:x.name||zh?.title||x.title||x.id,missing,...(held?{held:true}:{})};
}


// Reviewed exact hosts only. A matching suffix, a retailer, a PR account and an
// arbitrary user-selected domain are not proof of a manufacturer's shop.
const vendors = new Map([
  ['apple','www.apple.com|www.apple.com.cn'],
  ['huawei','consumer.huawei.com|www.vmall.com'],
  ['honor','www.honor.com|www.honor.cn'],
  ['xiaomi','www.mi.com|m.mi.com'],['ezviz','www.ezviz.com|www.ys7.com'],
  ['petkit','petkit.com|www.petkit.com|www.petkit.cn'],['xtool','www.xtool.com|www.xtool.cn'],
  ['shure','www.shure.com'],['teenageengineering','teenage.engineering'],
  ['leica','leica-camera.com'],['kenko','www.kenko-tokina.co.jp'],
  ['sanwasupply','www.sanwa.co.jp|direct.sanwa.co.jp'],['thanko','www.thanko.jp'],
  ['thypoch','thypoch.com|store.thypoch.com'],['sgimage','www.sg-image.com'],
  ['switchbot','www.switch-bot.com|www.switchbot.jp|www.onerobot.com'],
  ['sony','www.sony.com|www.sonystyle.com.cn'],['canon','www.usa.canon.com|www.canon.com.cn'],
  ['samsung','www.samsung.com'],['dji','www.dji.com|store.dji.com'],
  ['insta360','store.insta360.com|www.insta360.com'],['anker','www.anker.com|www.ankerjapan.com'],
]);
const press = new Set(('www.nasa.gov science.nasa.gov www.esa.int business.esa.int www.noaa.gov '+
 'www.usgs.gov volcanoes.usgs.gov www.gov.uk www.cas.cn news.ustc.edu.cn actu.epfl.ch '+
 'www.apple.com news.samsung.com blogs.nvidia.com blog.google www.aboutamazon.com '+
 'openai.com www.anthropic.com www.meta.com www.khronos.org www.nagoya-u.ac.jp '+
 'www.isas.jaxa.jp rubinobservatory.org www.venturekick.ch').split(' '));
const currency = {'中国大陆':'CNY','日本':'JPY','美国':'USD','英国':'GBP','欧盟':'EUR','加拿大':'CAD','澳大利亚':'AUD','中国香港':'HKD','中国台湾':'TWD'};
function vendor(x){
  const slug=fold(x.brand||x.id.split('-')[0]);
  return (vendors.get(slug)||'').split('|').filter(Boolean);
}
function officialSource(x,url){
  if(x.sourceUrl!==url.href)return false;
  return press.has(url.hostname)||vendor(x).includes(url.hostname)||
    (url.hostname==='prtimes.jp'&&/^\/main\/html\/rd\/p\/\d+\.\d+\.html$/.test(url.pathname));
}
const cnSite = u=> /(?:\.cn)$/.test(u.hostname)||['www.vmall.com','www.ys7.com','www.mi.com','m.mi.com'].includes(u.hostname)||
  /^\/(?:cn|zh-cn)(?:\/|$)/i.test(u.pathname);
function clean(s){
  return s.replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&nbsp;/gi,' ').replace(/\s+/gu,' ').trim();
}
// Apple accessory pages can expose a single consumer SKU in an inert
// product manifest and a complete server-rendered purchase form. Read only.
// The US and mainland part numbers must differ solely by the regional suffix.
function accessoryPrice(raw,x,url,quote,expected){
  const sku=url.match(/^https:\/\/www\.apple\.com\.cn\/shop\/product\/([a-z0-9]{5})ch\/a$/)?.[1];
  const us=x.sourceUrl?.match(/^https:\/\/www\.apple\.com\/shop\/product\/([a-z0-9]{5})am\/a\/([a-z0-9-]+)$/);
  if(!sku||us?.[1]!==sku||x.kind!=='product'||x.source!=='Apple'||x.market!=='美国'||
    x.brand&&x.brand!=='Apple'||x.model&&x.model.toLowerCase()!==sku||
    !/^Apple [a-z0-9 ]{2,68}$/i.test(x.name)||x.name.toLowerCase().replaceAll(' ','-')!==us[2]||
    x.id!==us[2]+'-'+sku+'-us')return false;
  const only=(input,re)=>{const items=[...input.matchAll(re)];return items.length===1?items[0]:null};
  const html=raw.replace(/<!--[\s\S]*?-->|<(template|style|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ');
  const script=only(html,/<script\b[^>]*\sid="metrics"[^>]*>([\s\S]*?)<\/script>/gi);
  if(!script||!script[0].startsWith('<script type="application/json" id="metrics">')||script[1].length>16384)return false;
  let info;
  try{info=JSON.parse(script[1]).data}catch{return false}
  const part=sku.toUpperCase()+'CH/A',item=info?.products?.[0];
  if(info?.node!=='standard/product/ProductDetailsAppleBillboard'||info.area!=='shop'||info.category!=='Accessories'||
     info.pageName!=='AOS: Product Details - '+x.name||info.currency!=='CNY'||
     info.properties?.storeSegmentVariable!=='AOS: CN Consumer'||info.properties?.langAttribute!=='zh-cn'||
     !Array.isArray(info.products)||info.products.length!==1||item?.name!==x.name||item.sku!==sku.toUpperCase()||
     item.category!=='Accessories'||item.partNumber!==part||!exact(item.price,'fullPrice')||
     item.price.fullPrice!==expected||!Number.isSafeInteger(expected)||expected<=0)return false;
  const doc=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ');
  const canonical=only(doc,/<link\b[^>]*\srel="canonical"[^>]*>/gi);
  if(canonical?.[0].match(/\shref="([^"]+)"/)?.[1]!==url||
    clean(only(doc,/<title\b[^>]*>([^<]+)<\/title>/gi)?.[1]||'')!=='购买 '+x.name+' - Apple (中国大陆)')return false;
  const blocks=[...doc.matchAll(/<noscript\b[^>]*>([\s\S]*?)<\/noscript>/gi)].map(m=>m[1])
    .filter(b=>b.includes('product-details-form')||b.includes('rf-pdp-currentprice'));
  const block=blocks[0]||'';
  if(blocks.length!==1||block.length>65536||/售罄|缺货|预订|无货|暂不|预售|到货通知|已下架|disabled|aria-hidden="true"[^>]*>[^<]*添加到购物袋/i.test(block))return false;
  const heading=only(block,/<h1\b[^>]*>([^<]+)<\/h1>/gi);
  const price=only(block,/<div class="rf-pdp-currentprice">([^<]+)<\/div>/gi);
  const form=only(block,/<form\b([^>]+)>([\s\S]*?)<\/form>/gi);
  if(!heading?.[0].includes('data-autom="productTitle"')||clean(heading[1])!==x.name||
    !price||!form||!(heading.index<price.index&&price.index<form.index))return false;
  const amount=clean(price[1]);
  const attrs=form[1],inside=form[2];
  const input=only(inside,/<input\b[^>]*\sname="product"[^>]*>/gi);
  const buy=only(inside,/<button\b([^>]+)>([^<]*)<\/button>/gi);
  const surface=clean(block.replace(/<[^>]*>/g,' '));
  return amount==='RMB '+expected.toLocaleString('en-US')&&(surface.match(/RMB|¥|￥/g)||[]).length===1&&
    attrs.includes(' method="post"')&&attrs.includes(' action="/shop/pdpAddToBag/'+part+'"')&&
    attrs.includes(' id="product-details-form"')&&attrs.includes(' data-part-number="'+part+'"')&&
    attrs.includes(' data-eVar20="'+info.pageName+' | '+item.sku+' | Availability | 0 | 24 小时内"')&&
    input?.[0].includes(' value="'+part+'"')&&!!buy&&!/hidden|display\s*:\s*none|formaction/i.test(buy[1]+attrs)&&
    buy[1].includes(' type="submit"')&&buy[1].includes(' name="add-to-cart"')&&
    buy[1].includes(' data-autom="add-to-cart"')&&clean(buy[2])==='添加到购物袋'&&
    quote===x.name+' '+amount+' 添加到购物袋'&&surface.includes(quote);
}
function readPage(html){
  const withoutComments=html.replace(/<!--[\s\S]*?-->/g,' ');
  const data=[];
  for(const m of withoutComments.matchAll(/<script\b[^>]{0,1024}\btype\s*=\s*['"]application\/ld\+json['"][^>]*>([\s\S]*?)<\/script\s*>/gi)){
    let d;
    try{d=JSON.parse(m[1])}catch{continue}
    for(const o of Array.isArray(d)?d:[d])if(record(o))data.push(o,...list(o['@graph']).filter(record));
  }
  const plain=withoutComments.replace(/<(script|template|style|noscript|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ');
  const title=clean(plain.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]??'');
  const body=clean(plain.replace(/<head\b[^>]*>[\s\S]*?<\/head\s*>/i,' ').replace(/<[^>]*>/g,' '));
  check(!/captcha|just a moment|access denied|verify.*human|error 404|找不到该页面/i.test(title),'页面需要人工核查');
  return {body,title,plain,data};
}
function videoKey(url){
  if(!safeLink(url))return;
  const u=new URL(url);
  if(['www.youtube.com','youtube.com','www.youtube-nocookie.com','youtu.be'].includes(u.hostname)){
    const id=u.hostname==='youtu.be'?u.pathname.slice(1):u.pathname==='/watch'?u.searchParams.get('v'):
      u.pathname.match(/^\/(?:embed|live|shorts)\/([\w-]{11})$/)?.[1];
    if(/^[\w-]{11}$/.test(id??''))return 'yt:'+id;
  }
  if(u.hostname==='www.bilibili.com'){
    const id=u.pathname.match(/^\/video\/(BV[a-zA-Z0-9]{10})\/?$/)?.[1];
    if(id)return 'bili:'+id;
  }
}
function attributed(page,url,source){
  const key=videoKey(url);
  const targets=page.data.filter(o=>o['@type']==='VideoObject').flatMap(o=>[o.url,o.embedUrl,o.contentUrl]);
  for(const m of page.plain.matchAll(/<(?:a|iframe|video|source)\b[^>]{0,2048}?\s(?:href|src)=["']([^"']+)["']/gi)){
    try{targets.push(new URL(clean(m[1]),source).href)}catch{}
  }
  return targets.some(s=>s===url||(key&&videoKey(s)===key));
}
function proofOfVideo(page,v){
  const structured=page.data.some(o=>o['@type']==='VideoObject'&&o.name===v.title&&
    [o.url,o.embedUrl,o.contentUrl].some(s=>s===v.url||videoKey(v.url)&&videoKey(s)===videoKey(v.url)));
  if(structured)return true;
  const title=page.title.replace(/\s*(?:- YouTube|_哔哩哔哩_bilibili)$/i,'');
  return title===v.title && (/<video\b[^>]*>/i.test(page.plain)||
    /<meta\b[^>]*property=["']og:type["'][^>]*content=["']video(?:\.[\w.]+)?["']/i.test(page.plain));
}
function productOffer(page,x,url,market){
  const brand=fold(x.brand||x.id.split('-')[0]);
  const items=page.data.filter(p=>{
    if(p['@type']!=='Product'||fold(p.brand?.name??p.brand)!==brand||!text(p.name))return false;
    if(!text(x.model))return text(x.name)&&fold(x.name)===fold(p.name);
    if(text(p.model))return fold(p.model)===fold(x.model);
    return [p.sku,p.mpn].some(m=>text(m)&&fold(m)===fold(x.model))||
      [fold(p.name),brand+fold(p.name)].includes(fold(x.name));
  });
  check(items.length===1,'未找到唯一的厂商同型号 Product 数据');
  const p=items[0];
  check((!p.url||p.url===url)&&text(p.name)&&fold(page.body).includes(fold(p.name)),'型号与商品页不一致');
  const offers=Array.isArray(p.offers)?p.offers:[p.offers];
  check(offers.length===1&&offers[0]?.['@type']==='Offer','未能唯一确认报价');
  const offer=offers[0];
  check(!offer.url||offer.url===url,'报价跳转到其他商品');
  check(offer.priceCurrency===currency[market]&&/^[1-9]\d{0,8}(?:\.\d{1,2})?$|^0\.\d{1,2}$/.test(String(offer.price))&&Number(offer.price)>0,'市场与金额不符');
  check(/^https?:\/\/schema\.org\/InStock$/.test(offer.availability),'缺同款在售证据');
  return offer;
}
// The article must explicitly link the already verified issuer's demo. Only a
// registered publication/host pair is allowed to cross from a wire to a vendor.
function issuerDemo(x,url,target,quote,page){
  return x.kind==='flash'&&x.launch===true&&x.eventSourceUrl===url&&
    list(x.verifiedSources).includes(url)&&list(x.verifiedSources).includes(target)&&
    /^https:\/\/prtimes\.jp\/main\/html\/rd\/p\/\d{9}\.000143568\.html$/.test(url)&&
    /^https:\/\/jinbay\.co\.jp\/gendrawer\/usecase\/[a-z0-9-]+$/.test(target)&&
    /Jinbay|ジンベイ/i.test(x.source)&&page.body.includes('ジンベイ株式会社')&&
    publishedDemo.test(quote)&&!/予定|予告|中止|未公開|今後|近日/.test(quote)&&
    page.data.some(o=>o['@type']==='NewsArticle'&&String(o.datePublished).slice(0,10)===x.occurredAt)&&
    attributed(page,target,url);
}

// The official site inserts the video into a dialog only after a click.
// Bind that button to its named media declaration. Never evaluate fetched code.
async function demoPlayer(url,html,request){
  const u=new URL(url);
  if(u.origin!=='https://jinbay.co.jp'||!/^\/gendrawer\/usecase\/[a-z0-9-]+$/.test(u.pathname)||
    !/<dialog\b[^>]{0,500}aria-label="[^"]*デモ[^"]*"/.test(html)||!/>デモを見る[^<]{0,20}<\/button>/.test(html))return false;
  const raw=html.replace(/\\"/g,'"');
  const buttons=[...raw.matchAll(/"video":"\$([0-9a-f]{1,6})","label":"デモを見る[^"]{0,20}","position":"usecase_([a-z0-9-]+)"/g)]
    .filter(m=>m[2]===u.pathname.split('/').at(-1));
  if(buttons.length!==1)return false;
  const declarations=[...raw.matchAll(/(?:\\n|\n)([0-9a-f]{1,6}):I\[(\d{1,10}),(\["\/_next\/static\/chunks\/[^\]\n]{1,1400}\]),"([A-Z0-9_]{1,60}_VIDEO)"\]/g)]
    .filter(m=>m[1]===buttons[0][1]);
  if(declarations.length!==1)return false;
  const [, , moduleId, paths, label]=declarations[0];
  const chunks=JSON.parse(paths);
  if(!Array.isArray(chunks)||!chunks.length||chunks.length>14||
    !chunks.every(p=>typeof p==='string'&&/^\/_next\/static\/chunks\/[\w-]{1,100}\.js$/.test(p)))return false;
  const file=u.origin+chunks.at(-1);
  const r=await request(file,'page');
  if(r.status!==200||r.url!==file||!r.bytes?.length||r.bytes.length>524288||
     !/^(?:application|text)\/javascript\b/i.test(r.headers['content-type']))return false;
  const text=new TextDecoder('utf-8',{fatal:true}).decode(r.bytes);
  const start=[...text.matchAll(/(?:^|[\[,])(\d+),\w+=>\{/g)].find(m=>m[1]===moduleId);
  if(!start)return false;
  const module=text.slice(start.index,start.index+12000).split(/\},\d+,\w+=>\{/)[0];
  const refs=[...module.matchAll(/"([A-Z0-9_]+_VIDEO)",0,\{src:"(\/videos\/[a-z0-9-]+\.mp4)"/g)].filter(m=>m[1]===label);
  if(refs.length!==1)return false;
  const media=u.origin+refs[0][2];
  const head=await request(media,'video',{method:'HEAD'});
  return head.status===200&&head.url===media&&/^video\/mp4\b/i.test(head.headers['content-type'])&&
    Number(head.headers['content-length'])>1024;
}

// An existing launch may have an official language-specific walkthrough.
// Keep query exceptions local to the player, never to evidence or storefront URLs.
const watchUrl=/^https:\/\/[a-z0-9-]+\.github\.io\/[a-zA-Z0-9][\w.-]{0,95}\/watch\/\?film=demo&lang=zh$/;
function watchIdentity(x){
  const m=releaseUrl.exec(x.sourceUrl);
  if(!m||x.kind!=='flash'||x.launch!==true||x.eventSourceUrl!==x.sourceUrl||
     !date(x.admittedOn)||!date(x.occurredAt)||x.admittedOn<x.occurredAt||!/^v\d+\.\d+\.\d+$/.test(m[2]))return;
  const [,project,tag]=m,[owner,repo]=project.split('/'),refs=list(x.verifiedSources);
  const player='https://'+owner.toLowerCase()+'.github.io/'+repo+'/watch/';
  if(!watchUrl.test(player+'?film=demo&lang=zh')||!safeLink(player)||!refs.includes(x.sourceUrl)||
    x.source!==owner+' · '+repo)return;
  const prefix='https://raw.githubusercontent.com/'+project+'/';
  const ids=refs.filter(r=>typeof r==='string'&&r.startsWith(prefix)&&/^[a-f0-9]{40}\/docs\/watch\/demo-zh\.vtt$/.test(r.slice(prefix.length)));
  if(ids.length!==1)return;
  const rev=ids[0].slice(prefix.length,prefix.length+40);
  if(!['README.md','README.zh-CN.md'].every(f=>refs.includes(prefix+rev+'/'+f)))return;
  return {project,owner,repo,tag,rev,player,url:player+'?film=demo&lang=zh'};
}
// The release HTML and its expanded asset list are public, independent of
// REST quotas. Require the exact trusted release, pinned source files and
// corresponding MP4. A failed proof never falls back to a less strict route.
async function publicRelease(d,x,a,request){
  const {project,tag,rev,owner,repo}=a;
  const url=x.sourceUrl,assets=url.replace('/tag/','/expanded_assets/');
  const digest=d.evidence.digest;
  check(assets===d.evidence.assetsUrl&&/^sha256:[a-f0-9]{64}$/.test(digest),'未核实附件清单或摘要');
  async function page(link){
    const r=await request(link,'feed');
    check(r.status===200&&r.url===link&&/^text\/html\b/.test(r.headers['content-type'])&&r.bytes?.length<=2097152,'发布原文或附件页不可读');
    return readPage(new TextDecoder('utf8',{fatal:true}).decode(r.bytes)).plain;
  }
  const html=await page(url);
  const author=html.match(/href="\/([a-z0-9-]+)">\1<\/a>\s*released this\s*<relative-time\b[^>]*datetime="([^"]+)"/i);
  const direct=[...html.matchAll(/<a href="([^"]+)"[^>]*>([^<>]+)<\/a>/g)].filter(m=>
    m[1].replaceAll('&amp;','&')===d.value.url&&m[2]===d.evidence.quote);
  check(author?.[1]===owner&&beijing(author[2])===x.occurredAt&&direct.length===1&&
    !/>\s*(Pre-release|Draft)\s*</i.test(html)&&html.includes('href="/'+project+'/tree/'+tag+'"')&&
    html.includes('href="/'+project+'/commit/'+rev+'"')&&html.includes('src="'+assets+'"'),
    '正式版本、原文、直链或发布日期不匹配');
  const path='/'+project+'/releases/download/'+tag+'/'+repo+'-Demo.zh-CN.mp4';
  const rows=(await page(assets)).split('</li>').filter(s=>s.includes('href="'+path+'"'));
  const item=rows[0]||'';
  check(rows.length===1&&item.includes('>'+digest+'</span>')&&item.includes('value="'+digest+'"')&&
    beijing(item.match(/<relative-time\b[^>]*datetime="([^"]+)"/)?.[1])===x.occurredAt&&
    />(?:[1-9]\d*(?:\.\d+)? MB|[1-9]\d{2,} KB)<\/span>/.test(item),'正式附件摘要、发布日期或大小不匹配');
}
const gitBlob=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
async function releaseTree(x,a,v,request){
  const {project,owner,repo,tag,rev}=a;
  const api='https://api.github.com/repos/'+project;
  const rel=await publicJson(api+'/releases/tags/'+tag,request);
  const asset=repo+'-Demo.zh-CN.mp4';
  const files=list(rel.assets).filter(o=>o.name===asset),f=files[0];
  check(rel.draft===false&&rel.prerelease===false&&rel.author?.login===owner&&rel.html_url===x.sourceUrl&&
    rel.tag_name===tag&&beijing(rel.published_at)===x.occurredAt&&
    rel.body?.includes('['+v.title+']('+v.url+')')&&files.length===1&&f.state==='uploaded'&&
    f.browser_download_url==='https://github.com/'+project+'/releases/download/'+tag+'/'+asset&&
    f.content_type==='video/mp4'&&f.size>10000&&/^sha256:[a-f0-9]{64}$/.test(f.digest)&&
    beijing(f.created_at)===x.occurredAt&&beijing(f.updated_at)===x.occurredAt,'发布原文、日期或演示附件不符');
  check(await tagCommit(api,tag,request)===rev,'演示版本与已录用原稿不符');
  const tree=await publicJson(api+'/git/trees/'+rev+'?recursive=1',request);
  check(tree.sha===rev&&tree.truncated===false,'无法核实播放器版本');
  return tree;
}
async function checkWatch(d,x,day,request){
  const a=watchIdentity(x),v=d.value;
  check(a&&d.evidence.url===x.sourceUrl&&v.url===a.url&&exact(v,'url','title','source','occurredAt')&&
    v.source===x.source&&v.occurredAt===x.occurredAt&&x.admittedOn<=day&&
    label(v.title)&&v.title===d.evidence.quote,'未匹配已入库发布、中文播放器、署名或字幕依据');
  const {player,project,rev,tag}=a;
  const useManifest=Object.hasOwn(d.evidence,'assetsUrl');
  const tree=useManifest?await publicRelease(d,x,a,request):await releaseTree(x,a,v,request);
  async function read(file,url,type,head=false){
    const path='docs/watch/'+file;
    let size,sha;
    if(useManifest){
      const raw='https://raw.githubusercontent.com/'+project+'/'+rev+'/'+path;
      const pinned=head?await request(raw,'video',{method:'HEAD'}):await request(raw,'text');
      const mime=pinned.headers?.['content-type']||'';
      check(pinned.status===200&&pinned.url===raw&&(head?/^(?:video\/mp4|application\/octet-stream)\b/i.test(mime):
        /^text\/plain\b/i.test(mime)&&pinned.bytes?.length<=524288),'固定版本文件不可核对');
      size=head?Number(pinned.headers['content-length']):pinned.bytes.length;
      if(!head)sha=gitBlob(pinned.bytes);
    }else{
      const paths=list(tree.tree).filter(o=>o.path===path),b=paths[0];
      check(paths.length===1&&b.type==='blob'&&b.mode==='100644','版本缺原始媒体记录');
      ({size,sha}=b);
    }
    check(Number.isSafeInteger(size)&&size>0,'版本缺原始文件大小');
    const r=head?await request(url,'video',{method:'HEAD'}):await request(url,'page');
    check(r.status===200&&r.url===url&&type.test(r.headers['content-type']||''),'播放器资源不可读或发生跳转');
    if(head){
      check(size>10000&&Number(r.headers['content-length'])===size,'播放文件与原版大小不符');
      return;
    }
    check(size<=524288&&r.bytes.length===size&&gitBlob(r.bytes)===sha,'在线文件与正式版本不符');
    return new TextDecoder('utf-8',{fatal:true}).decode(r.bytes);
  }
  const js='player.js?v='+tag.slice(1);
  const html=await read('index.html',v.url,/^text\/html\b/i);
  check(/<video id="video"[^>]*\bcontrols\b/.test(html)&&html.includes('<script defer src="'+js+'"></script>')&&
    html.includes('href="demo-zh.mp4"')&&html.includes('href="'+x.sourceUrl+'"'),'官方页面缺同版播放器');
  const code=await read('player.js',player+js,/^(?:application|text)\/javascript\b/i);
  const captions=await read('demo-zh.vtt',player+'demo-zh.vtt',/^text\/vtt\b/i);
  check(code.includes("params.get('film') === 'demo'")&&code.includes("params.get('lang') === 'zh'")&&
    code.includes("const file = film + '-' + lang;")&&code.includes("video.src = file + '.mp4';")&&
    code.includes("'"+v.title+"'")&&captions.startsWith('WEBVTT')&&captions.split(/\r?\n/).includes(v.title)&&
    (captions.match(/ --> /g)||[]).length>=3,'演示选择、标题或字幕不符');
  await read('demo-zh.mp4',player+'demo-zh.mp4',/^video\/mp4\b/i,true);
}

// This list binds a vetted institution and one specific archival page to
// the historical subject. The applicant cannot select a host, year or alias.
const historyIndex = [
  ["Altair 8800","MITS","1975","https://www.computerhistory.org/timeline/1975/","Altair 8800"],
  ["Apple I","Apple","1976","https://www.computerhistory.org/timeline/1976/","Apple-1"],
  ["Commodore 64","Commodore","1982","https://www.computerhistory.org/timeline/1982/","Commodore 64"],
  ["CDP-101","Sony","1982","https://www.sony.com/en/SonyInfo/CorporateInfo/History/SonyHistory/2-07.html","CDP-101"],
  ["Windows 1.0","Microsoft","1985","https://news.microsoft.com/de-de/30jahrewindows/","Windows 1.0"],
  ["NeXT Computer","NeXT","1988","https://www.computerhistory.org/timeline/1988/","NeXT Cube"],
  ["World Wide Web","CERN","1990","https://home.cern/science/computing/the-birth-of-the-web/short-history-web/","first Web server and browser"],
  ["Mosaic","NCSA","1993","https://www.computerhistory.org/timeline/1993/","Mosaic"],
  ["Palm Pilot","Palm","1996","https://www.computerhistory.org/timeline/1996/","Palm Pilot"],
  ["Nintendo 64","Nintendo","1996","https://www.nintendo.co.jp/corporate/history/index.html","NINTENDO64"],
  ["iMac G3","Apple","1998","https://www.computerhistory.org/timeline/1998/","Bondi Blue iMac"],
  ["iPod","Apple","2001","https://www.apple.com/newsroom/2001/10/23Apple-Presents-iPod/","iPod"],
  ["iTunes Store","Apple","2003","https://www.apple.com/newsroom/2003/04/28Apple-Launches-the-iTunes-Music-Store/","iTunes® Music Store"],
  ["Nintendo DS","Nintendo","2004","https://www.nintendo.co.jp/corporate/history/index.html","ニンテンドーDS"],
  ["Wii","Nintendo","2006","https://www.nintendo.co.jp/corporate/history/index.html","Wii"],
  ["App Store","Apple","2008","https://www.apple.com/newsroom/2018/07/app-store-turns-10/","App Store"],
  ["MacBook Air","Apple","2008","https://www.apple.com/newsroom/2008/01/15Apple-Introduces-MacBook-Air-The-Worlds-Thinnest-Notebook/","MacBook® Air"],
  ["Siri","Apple","2011","https://www.apple.com/sg/newsroom/2011/10/04Apple-Launches-iPhone-4S-iOS-5-iCloud/","Siri"],
  ["Apple Watch","Apple","2015","https://www.apple.com/newsroom/2015/03/09Apple-Watch-Available-in-Nine-Countries-on-April-24/","Apple Watch"],
  ["Vision Pro","Apple","2024","https://www.apple.com/newsroom/2024/01/apple-vision-pro-available-in-the-us-on-february-2/","Apple Vision Pro"],
];
function historyRecord(x){
  if(x.kind!=='classic'||x.sourceUrl!=null)return;
  return historyIndex.find(([name,source,year])=>name===x.name&&source===x.source&&year===x.occurredAt);
}
function missingHistory(x,extra){
  const binding=historyRecord(x),v=extra.classicSource;
  return !binding||!v||v.name!==x.name||v.year!==x.occurredAt||v.source!==x.source||
    v.url!==binding[3]||!safeLink(v.url);
}
function historyText(s){
  return clean(s.replace(/&reg;|&#174;|&#x0*ae;/gi,'®').replace(/&trade;|&#8482;|&#x2122;/gi,'™'))
    .normalize('NFKC').replace(/\s+/gu,' ').trim();
}
async function verifyHistory(d,x,fetchPage){
  const row=historyRecord(x);
  const {url,quote}=d.evidence;
  check(row&&url===row[3]&&d.value===url&&safeLink(url),'经典卡名称、年份、署名或档案页不匹配');
  const page=await fetchPage(url),body=historyText(page.body);
  const q=historyText(quote);
  check(q.includes(historyText(row[4]))&&body.includes(q),'引文需包含确切历史对象且见于原文');
  const year=row[2];
  if(url.startsWith('https://www.computerhistory.org/timeline/')){
    check(url.endsWith('/'+year+'/')&&historyText(page.title).includes(year+' | Timeline of Computer History'),'博物馆年表标题或年份不符');
  }else if(x.source==='Nintendo'){
    const start=body.indexOf(q);
    const years=[...body.slice(0,start).matchAll(/(\d{4})年/g)];
    check(years.at(-1)?.[1]===year&&start-years.at(-1).index<140,'年表条目与原卡年份不一致');
  }else{
    const pos=body.indexOf(q);
    check(new RegExp('(?:^|[^0-9])'+year+'(?![0-9])').test(body.slice(Math.max(0,pos-650),pos+q.length+350)),
      '史料引文附近未见对应年份');
  }
}

async function verify(d,x,day,fetchPage,request){
  if(d.field==='sourceUrl')return verifyHistory(d,x,fetchPage);
  const {field:f,value:v,evidence:{url,quote}}=d;
  const u=new URL(url);
  if(commerce.has(f)){
    const shop=merchantIdentity(x,url);
    const tank=tankStore.test(url);
    const tankName=tank&&mainlandTank(x,url);
    check(shop||(tank?tankName:vendor(x).includes(u.hostname)),'非已核准的该品牌官方商店');
    const market=f==='chinaPrice'?'中国大陆':v[0].market;
    check((!shop||shop.market===market)&&Object.hasOwn(currency,market)&&(market==='中国大陆'?cnSite(u):market===x.market&&!cnSite(u)),'不能确认销售地区');
    if(f==='chinaPrice'){
      check(exact(v,'value','currency','sourceUrl','checkedOn')&&mainland(v)&&v.sourceUrl===url&&date(v.checkedOn)&&
        v.checkedOn<=day&&Date.parse(day)-Date.parse(v.checkedOn)<=2*86400000,'人民币报价须在三日内核实');
    }else{
      check(exact(v[0],'name','url','market')&&v[0].url===url&&
        (shop?shop.name===v[0].name:[x.brand,x.source,'品牌官网','官方商店',x.brand&&x.brand+' 官方商店'].filter(text).includes(v[0].name)),'仅接收署名匹配的单个官方购买页');
    }
    const page=await fetchPage(url);
    if(shop){
      const item=page.merchant(x);
      check(item&&item.name===shop.name&&item.quote===quote&&
        (f!=='chinaPrice'||item.price===v.value),'商城型号、库存、明价或选中版本不符');
      return;
    }
    if(tank){
      const offer=page.tank();
      check(market==='中国大陆'&&offer&&offer.model===tankName&&
        (f!=='chinaPrice'||offer.value===v.value)&&
        quote===tankName+' ¥'+offer.value&&page.body.includes(quote),
        '大陆水箱版、商城在售型号、人民币实价或原文不符');
      return;
    }
    if(f==='chinaPrice'&&u.hostname==='www.apple.com.cn'&&u.pathname.startsWith('/shop/product/')){
      check(!page.data.some(item=>item['@type']==='Product')&&page.accessory(x,quote,v.value),
        '无法确认同货号配件的大陆官方在售价或供货状态');
      return;
    }
    check(page.body.includes(quote),'官网未找到所引原文');
    const o=productOffer(page,x,url,market);
    check(!o.priceValidUntil||date(o.priceValidUntil)&&o.priceValidUntil>=day,'页面报价已过期');
    if(f==='chinaPrice'){
      check(Number(o.price)===v.value,'人民币标价不匹配');
      const amounts=[...quote.matchAll(/(?:人民币|￥|¥|CNY\s*)\s*([\d,]+(?:\.\d{1,2})?)(?![\d.])/gi)];
      check(amounts.length===1&&Number(amounts[0][1].replaceAll(',',''))===v.value,'引文中缺少一致的人民币金额');
    }
    return;
  }
  if(f==='video'&&watchUrl.test(v.url))return checkWatch(d,x,day,request);
  check(officialSource(x,u),'视频和发布会证据须为本卡已登记的官方原文');
  const page=await fetchPage(url);
  check(page.body.includes(quote),'官方原文不含引文');
  const demo=f==='video'&&issuerDemo(x,url,v.url,quote,page);
  if(f==='launch'||(f==='video'&&!demo)){
    check((f==='video'||v===true) && date(x.occurredAt)&&x.occurredAt<=day,'发布会日期无效');
    check(/发布会|發表會|発表会|keynote|launch event|product unveiling/i.test(quote)&&
      !/预告|即将|将于|予定|upcoming|will |register|save the date|scheduled|cancell?ed|取消|未举办|未举行/i.test(quote)&&
      /举行了|举办了|召开了|已举行|在.{0,24}发布会上|開催した|held |unveiled .+ at |announced .+ at |took place/i.test(quote),'缺少已实际举办发布会的原文');
    check(quote.includes(x.occurredAt)||page.data.some(o=>['Event','BusinessEvent'].includes(o['@type'])&&
       String(o.startDate).slice(0,10)===x.occurredAt&&text(o.name)&&quote.includes(o.name)),'缺发布会同日依据');
    if(f==='launch')return;
  }
  check(exact(v,'url','title','source','occurredAt')&&label(v.title)&&label(v.source)&&v.source===x.source&&
    date(v.occurredAt)&&v.occurredAt===x.occurredAt&&v.occurredAt<=day&&safeLink(v.url),'视频署名、标题、日期或链接无效');
  const target=new URL(v.url);
  check(demo||target.hostname===u.hostname||videoKey(v.url),'仅限官网或已支持的视频平台');
  check((v.url===url||attributed(page,v.url,url)),'原文未明确链接该视频');
  const clip=await fetchPage(v.url);
  if(demo){
    check(clip.title===v.title&&await clip.verifyDemo(),'演示页标题、播放器或视频资源与原文不符');
    return;
  }
  check(proofOfVideo(clip,v),'视频页缺对应播放器或准确标题');
}


const git=async(root,...args)=>(await promisify(execFile)('git',args,{
  cwd:root,encoding:'buffer',maxBuffer:4*1024*1024,windowsHide:true,
})).stdout;
async function submissions(root){
  if(!await stat(path.join(root,'.git')))return [];
  const ref=(await git(root,'for-each-ref','--format=%(objectname) %(refname)',inbox))
    .toString().split('\n').find(s=>s.endsWith(' '+inbox))?.split(' ')[0];
  if(!ref)return [];
  check(/^[a-f0-9]{40}$/.test(ref),'无效投稿分支');
  const tree=await git(root,'ls-tree','-rlz',ref,'--','repairs/');
  return tree.toString().split('\0').filter(Boolean).map(line=>{
    const at=line.indexOf('\t'),file=line.slice(at+1);
    const [mode,type,blob,bytes]=line.slice(0,at).trim().split(/\s+/);
    const match=/^repairs\/([a-z0-9_-]{1,155})\/([a-z0-9-]{1,72})\.json$/.exec(file);
    if(!match||!idPattern.test(match[1])||!idPattern.test(match[2])||['constructor','prototype'].includes(match[1]))return null;
    return {ref,file,blob,mode,type,size:Number(bytes),id:match[1],slug:match[2]};
  });
}
async function proposal(root,meta){
  check(meta.type==='blob'&&meta.mode==='100644'&&meta.size>1&&meta.size<=12288,'只接收 12 KiB 以内的普通 JSON 原件');
  const raw=await git(root,'cat-file','blob',meta.blob);
  check(createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex')===meta.blob,'原件摘要不符');
  const d=parse(raw);
  check(exact(d,'version','id','field','value','evidence')&&d.version===1&&d.id===meta.id&&fields.has(d.field),'补录字段、版本或路径不合规');
  const manifest=d.field==='video'&&watchUrl.test(d.value?.url)&&exact(d.evidence,'url','quote','assetsUrl','digest')&&
    safeLink(d.evidence.assetsUrl)&&/^sha256:[a-f0-9]{64}$/.test(d.evidence.digest);
  check((manifest||exact(d.evidence,'url','quote'))&&safeLink(d.evidence.url)&&label(d.evidence.quote,450)&&d.evidence.quote.length>=6,'缺少安全证据链接或可核对原文');
  if(d.field==='request'){
    check(exact(d.value,'field','note')&&/^[a-zA-Z][a-zA-Z0-9]{0,39}$/.test(d.value.field)&&label(d.value.note,500),'待审补证格式有误');
  }else if(d.field==='purchaseLinks'){
    check(Array.isArray(d.value)&&d.value.length===1&&safeLink(d.value[0]?.url),'一次只能核验一条购买链接');
  }else if(d.field==='video')check(safeLink(d.value?.url)||watchUrl.test(d.value?.url),'视频链接不安全');
  else if(d.field==='chinaPrice')check(safeLink(d.value?.sourceUrl),'报价链接不安全');
  return d;
}
function pageReader(request){
  const cache=new Map();
  return url=>{
    if(!cache.has(url))cache.set(url,(async()=>{
      let r;
      // Merchant snapshots can be gzip encoded. Reuse the bounded catalogue reader.
      try {r=await request(url,tankStore.test(url)||merchantPage(url)?'feed':'page')}catch{throw Error('联网不可用，请重新核验来源')}
      check(r.status===200&&r.url===url&&/^text\/html\b|^application\/xhtml\+xml\b/i.test(r.headers['content-type']??''),'官方页不可读或重定向');
      check(r.bytes?.length>0&&r.bytes.length<=2097152,'官方页过大或无正文');
      const charset=(r.headers['content-type'].match(/charset\s*=\s*["']?([\w-]+)/i)??
        r.bytes.toString('latin1',0,8192).match(/<meta\b[^>]*charset\s*=\s*["']?([\w-]+)/i))?.[1]??'utf-8';
      check(/^(?:utf-?8|shift[_-]jis|windows-31j|euc-jp|gbk|gb2312|gb18030|big5|euc-kr)$/i.test(charset),'官方页编码无法核实');
      const html=new TextDecoder(charset,{fatal:true}).decode(r.bytes);
      return {...readPage(html),merchant:x=>merchantQuote(x,url,html),tank:()=>djiOffer(url.split('?')[0],html),accessory:(x,quote,amount)=>accessoryPrice(html,x,url,quote,amount),verifyDemo:()=>demoPlayer(url,html,request)};
    })());
    return cache.get(url);
  };
}
// Same evidence check for the offline tests and a read-only source preflight.
export async function checkSupplementEvidence(d,x,day,request=requestPublic){
  check(date(day)&&d.id===x.id&&safeLink(d.evidence.url),'不匹配的补录或来源');
  return verify(d,x,day,pageReader(request),request);
}

// This is a research queue, never an approval. Suppress duplicate manual
// requests and ambiguous IDs. A missing field is not proof a shop sells it.
function repairWorklist(items,byId,repairs){
  const attempts=new Set(repairs.filter(r=>r.status==='review'||r.status==='blocked')
    .filter(r=>r.request?.field!=='sourceUrl').map(r=>r.id+'/'+(r.request?.field||r.field)));
  const jobs=[];
  for(const it of items){
    const matches=byId.get(it.id);
    if(it.held||matches.length!==1)continue;
    const {x}=matches[0];
    for(const field of it.missing){
      if(recorded(x,field))continue;
      let route,links;
      if(field==='sourceUrl'&&it.channel==='classic'&&historyRecord(x)){
        route='经典史料原文、年份和名称';links=[historyRecord(x)[3]];
      }else if(field==='video'&&x.launch===true&&safeLink(x.sourceUrl)&&date(x.occurredAt)){
        const watch=watchIdentity(x);
        if(watch){route='发布原文与同版中文字幕';links=[x.sourceUrl,watch.url]}
        else if(officialSource(x,new URL(x.sourceUrl))){
          const clips=list(x.verifiedSources).filter(u=>safeLink(u)&&(videoKey(u)||/^https:\/\/jinbay\.co\.jp\/gendrawer\/usecase\/[a-z0-9-]+$/.test(u)));
          if(new URL(x.sourceUrl).hostname==='prtimes.jp'&&!clips.length)continue;
          route='同场演示与官方播放器';links=[x.sourceUrl,...clips];
        }
      }else if(commerce.has(field)&&merchantPage(null,x)){
        route='直营店选中货号、标价与库存';links=[merchantPage(null,x)];
      }else if(commerce.has(field)){
        const hosts=vendor(x);
        if(!hosts.length||!text(x.name))continue;
        links=[x.priceSourceUrl,x.sourceUrl,...list(x.verifiedSources)].filter(u=>safeLink(u)&&hosts.includes(new URL(u).hostname));
        if(!links.length)continue;
        route='同规格、市场与在售报价';
      }
      if(route)jobs.push({id:it.id,title:it.title,field,route,links:[...new Set(links)].slice(0,4),
        lastGap:it.missing.length===1,needsNewEvidence:attempts.has(it.id+'/'+field)});
    }
  }
  return jobs.sort((a,b)=>Number(a.needsNewEvidence)-Number(b.needsNewEvidence)||Number(b.lastGap)-Number(a.lastGap));
}

export async function repairCards({root=home,day=today(),write=false,request=requestPublic}={}){
  check(date(day),'无效日期');
  const dir=await directory(root,app),review=await directory(root,'data/review',write);
  await directory(root,'data/review/holds');
  const spec=path.join(dir,'editorial-supplements.json');
  const runtime=await read(path.join(dir,'editorial-runtime.json'));
  const {rows,byId}=inventory(runtime);
  const archive=await read(path.join(dir,'editorial-archive.json'),true);
  if(archive?.version===1)for(const r of rows){
    const {id}=r.x,p=archive.proofs?.[id],a=archive.items?.[id];
    if(!a||!p||p.channel!==r.channel||p.targetSha256!==hash(JSON.stringify(r.x))||
      p.fieldsSha256!==hash(JSON.stringify(a))||p.name!==r.x.name||p.sourceUrl!==r.x.sourceUrl||
      (p.image&&p.image!==r.x.image)||(p.price&&
       (p.price.currency!==r.x.price?.currency||p.price.value!==r.x.price?.value)))continue;
    r.x={...r.x};
    for(const field of ['brand','model','priceSourceUrl','imageCredit','imageLicenseUrl']){
      if(!text(r.x[field])&&text(a[field]))r.x[field]=a[field];
    }
  }
  const original=await read(spec,true);
  const overlay=original??{version:1,items:{}};
  check(overlay.version===1&&record(overlay.items)&&Object.values(overlay.items).every(record),'补充文件损坏，停止写入');
  const held=await heldIds(root),fetchPage=pageReader(request);
  const repairs=[],receipts=[];
  let attempts=0;
  for(const meta of await submissions(root)){
    if(!meta){repairs.push({status:'blocked',reason:'路径无效'});continue}
    const {id,slug,file,blob,ref}=meta;
    const parent=await directory(root,'data/review/card-repairs/'+id);
    const filename=path.join(parent,slug+'.json');
    const old=await read(filename,true);
    if(old){
      repairs.push(old.blob!==blob ? {file,status:'blocked',reason:'不可覆盖已登记的原件'} : old);
      continue;
    }
    if(attempts>=8){repairs.push({file,status:'deferred',reason:'留待下次逐件核验'});continue}
    attempts++;
    const row={id,file,blob,ref,day,status:'blocked'};
    try{
      const d=await proposal(root,meta);
      const {field:f,value:v}=d;
      const matches=byId.get(id)??[];
      check(matches.length,'运行库中没有该 ID');
      check(!held.has(id),'暂缓中的内容不可补录');
      row.field=f;
      const current=Object.hasOwn(overlay.items,id)?overlay.items[id]:{};
      const target=commerce.has(f)?matches.find(r=>product(r.channel)):matches.find(r=>r.x.sourceUrl===d.evidence.url)??matches[0];
      check(target,'该分类不适用此字段');
      if(f==='request'){
        const audits=await Promise.all(matches.map(r=>inspect(dir,r,current,false)));
        check(audits.some(r=>r.missing.includes(v.field))||
          (v.field==='launch'&&!Object.hasOwn(current,'launch')&&!matches.some(r=>recorded(r.x,'launch'))),'只能请求核验缺项');
        row.status='review';row.reason='原图、正文等补证须经原审核流程';row.request=v;row.evidence=d.evidence;
      }else{
        check(known(f)&&(f==='purchaseLinks'||!Object.hasOwn(current,f)&&!matches.some(r=>recorded(r.x,f))),'已有值，不可覆盖');
        if(matches.length>1)check(matches.every(r=>r.x.sourceUrl===target.x.sourceUrl),'同 ID 对应多处不同来源，需人工核对');
        if(f==='sourceUrl'){
          check(matches.length===1&&target.channel==='classic'&&!Object.hasOwn(current,'classicSource')&&
            [...runtime.cards,...runtime.classics].filter(c=>c.id===id).every(c=>historyRecord(c)&&
              c.name===target.x.name&&c.occurredAt===target.x.occurredAt&&c.source===target.x.source),
            '只能补录唯一且一致的经典档案');
        }
        if(f==='video'||f==='purchaseLinks'){
          const url=f==='video'?v.url:v[0].url;
          const used=o=>f==='video'?(o.video?.url===url||o.videoUrl===url||
            (videoKey(url)&&videoKey(url)===videoKey(o.video?.url??o.videoUrl))):
            [...list(o.purchaseLinks),...list(o.channels)].some(a=>a?.url===url);
          check(!rows.some(r=>used(r.x))&&!Object.values(overlay.items).some(used)&&
            !(f==='video'&&list(overlay.standaloneVideos).some(a=>used({video:a}))), '已有相同链接');
        }
        row.status='review';row.evidence=d.evidence;
        row.targetHash=hash(JSON.stringify(target.x));
        await verify(d,target.x,day,fetchPage,request);
        overlay.items[id]=f==='sourceUrl'?{...current,classicSource:{
          url:v,name:target.x.name,year:target.x.occurredAt,source:target.x.source
        }}:{...current,[f]:f==='purchaseLinks'?[...list(current.purchaseLinks),...v]:v};
        row.status='applied';row.value=v;
      }
    }catch(err){
      row.reason=err instanceof SyntaxError?'JSON 无效':String(err.message).replace(/[\p{C}]/gu,' ').slice(0,150);
    }
    receipts.push({filename,row});repairs.push(row);
  }
  const items=[],byChannel={},counts={};
  const optional=new Set(['video','chinaPrice','purchaseLinks']);
  let withCoreGaps=0;
  for(const r of rows){
    const {x,channel}=r;
    const result=await inspect(dir,r,overlay.items[x.id]??{},held.has(x.id));
    const c=byChannel[channel]??={total:0,withGaps:0,withCoreGaps:0,missing:{}};
    c.total++;
    if(result.missing.length){c.withGaps++;items.push(result)}
    if(result.missing.some(field=>!optional.has(field))){c.withCoreGaps++;withCoreGaps++}
    for(const field of result.missing){
      c.missing[field]=(c.missing[field]??0)+1;
      counts[field]=(counts[field]??0)+1;
    }
  }
  const summary={total:rows.length,uniqueIds:byId.size,withGaps:items.length,withCoreGaps,missing:counts,
    repairStatus:Object.fromEntries(['applied','review','blocked','deferred'].map(s=>[s,repairs.filter(r=>r.status===s).length]))};
  const report={version:1,day,summary,byChannel,worklist:repairWorklist(items,byId,repairs),items,repairs};
  if(write){
    if(!original||receipts.some(e=>e.row.status==='applied'))await put(spec,overlay);
    for(const {filename,row} of receipts){
      await directory(root,'data/review/card-repairs/'+row.id,true);
      await fs.writeFile(filename,encode(row),{flag:'wx'});
    }
    await put(path.join(review,'card-gaps.json'),report);
  }
  return report;
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  const args=process.argv.slice(2);
  check(!args.length||(args.length===1&&args[0]==='--write'),'用法：node scripts/repair-cards.mjs [--write]');
  const report=await repairCards({write:args.includes('--write')});
  console.log('card-repairs',JSON.stringify(report.summary));
}
