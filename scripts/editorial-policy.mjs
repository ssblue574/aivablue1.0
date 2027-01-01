// Policy dates come from the scheduler / gate, never from draft metadata.
// Historical runtime checks and product proofs use the original admission day.
import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { createHash } from 'node:crypto';

function config() {
  try { return JSON.parse(readFileSync(new URL('../data/config/capacity.json', import.meta.url), 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return {}; throw e; }
}
const defaults = config();

// Read the same public first-party quotation as the product page. No evaluation
// of scripts, redirects, cookies, adding to the cart or buying a product.
const cn = 'https://www.garmin.com.cn';
const base = cn + '/_js/api_products-promotion/cn/product/?';
const normalize = s => String(s??'').normalize('NFKC').replace(/[®™]/g,'').trim().toLowerCase().replace(/\s+/gu,' ');
export function offerPage(url) {
  try {
    const u=new URL(url);
    return u.origin===cn&&!u.username&&!u.password&&/^\/products\/[a-z0-9-]+\/[a-z0-9-]+\/?$/.test(u.pathname);
  } catch { return false; }
}
export function pageProduct(url,html) {
  if (!offerPage(url)) return;
  const variable = name => {
    const values = [...html.matchAll(new RegExp('\\bvar\\s+'+name+'\\s*=\\s*"([^"<>\\\\]{1,170})"\\s*;', 'g'))];
    return values.length===1?values[0][1]:undefined;
  };
  const sku=variable('P_gpn'), model=variable('P_title');
  const title=html.match(/<title\b[^>]*>([^<>|]+)(?:\||<\/title>)/i)?.[1];
  const shown=[...html.matchAll(/<span\s+id=["']skuCode["']\s*>\s*([^<]+?)\s*<\/span>/gi)];
  if (!/^010-[0-9A-Z]{5}-[0-9A-Z]{2}$/.test(sku)||shown.length!==1||shown[0][1]!==sku||
      variable('G_locale')!=='zh_CN'||variable('G_api_promotion')!==base||
      !model||normalize(title)!==normalize('Garmin '+model)) return;
  return {sku,model};
}

// This store puts the actual product specification tabs inside an aside.
// Keep other sidebars, scripts and navigation out of the article extractor.
// COROS uses several <article> elements as feature panels inside one product
// <main>. A single panel may omit the model, ordering link, or list price.
function productPanels(raw,html){
  let url;
  try{url=new URL(raw)}catch{return}
  if(url.origin!=='https://coros.com'||url.username||url.password||
    !/^\/(?:[a-z]{2}\/)?(?:buy\/)?[a-z0-9-]*\d[a-z0-9-]*\/?$/.test(url.pathname))return;
  const body=html.replace(/<!--[\s\S]*?-->/g,' ').replace(/<(script|style|noscript|template|svg|nav|footer|aside|header)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ');
  const parts=[...body.matchAll(/<main\s+id=["']un-main["'][^>]*>([\s\S]*?)<\/main\s*>/gi)];
  if(parts.length===1)return parts[0][1];
}

// Only a candidate until the live first-party CTA, exact alias, product name,
// in-stock price and certified seller have all been checked. A marketplace
// result is never one of the three required independent sources.
export function storeCandidate(x){
  if(x?.channel!=='product'||x.brandCountry!=='CN'||normalize(x.brand)!=='coros'||
    x.market!=='中国大陆'||x.price?.currency!=='CNY'||x.chinaPrice?.currency!=='CNY'||
    !asCents(x.price.value)||x.price.value!==x.chinaPrice.value||
    x.chinaPrice.sourceUrl!==x.priceSourceUrl||x.sourceUrl!==x.smartSourceUrl||
    !Array.isArray(x.purchaseLinks)||!x.purchaseLinks.some(l=>l?.market==='中国大陆'&&l.url===x.priceSourceUrl))return;
  const slug=normalize(x.model).replace(/[\s-]+/g,'');
  if(!/^[a-z]+[a-z0-9]*\d[a-z0-9]*$/.test(slug)||x.sourceUrl!=='https://coros.com/cn/'+slug)return;
  return /^https:\/\/detail\.youzan\.com\/show\/goods\?alias=([a-z0-9]{11,20})(?:&from_source=gbox_seo)?$/.exec(x.priceSourceUrl)?.[1];
}
function manufacturerButton(raw,html){
  const panel=productPanels(raw,html);
  if(!panel)return;
  const aliases=[];
  for(const [_,link] of panel.matchAll(/<a\b[^>]{0,2048}\shref=["']([^"']+)["'][^>]{0,1024}>\s*立即购买\s*<\/a>/gi)){
    const match=link.match(/^https:\/\/shop41121337\.m\.youzan\.com\/wscgoods\/detail\/([a-z0-9]{11,20})(?:\?dc_ps=[\d.]+)?$/);
    if(!match)return;
    aliases.push(match[1]);
  }
  if(new Set(aliases).size===1)return aliases[0];
}
export function sellerVerified(x,official,listing){
  const alias=storeCandidate(x);
  if(!alias||official?.storeAlias!==alias||!official.text||!listing?.text)return false;
  const model=normalize(x.model);
  const offer=normalize(listing.text);
  if(!normalize(official.text).startsWith('coros '+model+' ')||
    !/coros 高驰\s*\(\s*微信(?:公众号)?认证\s*\)/.test(offer)||
    /无货|缺货|售罄|已售完|下架|暂不销售|停止销售|预售|预订/.test(offer))return false;
  const prices=[...offer.matchAll(/高驰\s*coros\s+([a-z0-9 -]+)[\u4e00-\u9fa5]{1,16}\s*¥\s*([\d,]+(?:\.\d{1,2})?)\s*(?:运费[^¥]{0,38})?立即购买/g)];
  return prices.length>0&&prices.every(([,sku,amount])=>normalize(sku)===model&&
    Number(amount.replaceAll(',',''))===x.price.value);
}
export function productHtml(url,html) {
  // The shop's first <article> is a help panel, not the main product.
  if(oakStores.has(String(url)))return html.replace(/<\/?article\b[^>]*>/ig,' ');
  const panels=productPanels(url,html);
  if(panels)return '<main>'+panels.replace(/<\/?article\b[^>]*>/ig,' ')+'</main>';
  if(!pageProduct(url,html)) return html;
  return html.replace(/<aside>\s*(<div id="product-info">[\s\S]*?)<\/aside>/i,'$1');
}

function asCents(value) {
  return typeof value==='number' && value>0 && Number.isSafeInteger(Math.round(value*100)) && Math.round(value*100)/100===value;
}

export function parseOffer(product, payload, now=Date.now()) {
  // Only the literal callback(JSON) envelope is accepted. No expressions.
  const raw=payload.trim().match(/^callback\((\{[\s\S]*\})\);?$/)?.[1];
  if(!raw) return;
  let data;
  try { data=JSON.parse(raw); } catch { return; }
  if(data?.environment!=='production_cn'||!Array.isArray(data.products)||data.products.length!==1) return;
  const dt=/^(\d\d)(\d\d)(\d\d)\|(\d\d)(\d\d)(\d\d)$/.exec(data.dataGenerationDate);
  if(!dt) return;
  const clock='20'+dt[1]+'-'+dt[2]+'-'+dt[3]+'T'+dt[4]+':'+dt[5]+':'+dt[6];
  const at=Date.parse(clock+'+08:00');
  if(!Number.isFinite(at)||new Date(at+28800000).toISOString().slice(0,19)!==clock||at>now+300000||at<now-86400000) return;
  const row=data.products[0], btn=row?.gecButton;
  if(row?.gpn!==product.sku||row.currencyFormat!=='¥'||!asCents(row.price)||
     btn?.buttonClass!=='btn-addtocart'||btn.buttonTitle!=='加入购物车'||
     btn.link!=='https://buy.garmin.com.cn/webstore/addProductToCartLink?gpn='+product.sku) return;
  const price=row.pricePromotion??row.price;
  if(!asCents(price)||price>row.price) return;
  return {...product,currency:'CNY',market:'中国大陆',value:price,observedOn:clock.slice(0,10)};
}

export async function readOffer(url, html, get, now=Date.now()) {
  const product=pageProduct(url,html);
  if (!product) return;
  const endpoint=new URL(base+'gpns='+product.sku+'&locale=zh_CN&callback=callback');
  const r=await get(endpoint);
  if(r?.status!==200 || !/^application\/json(?:;|$)/i.test(r.headers?.['content-type']??'') ||
     !Buffer.isBuffer(r.bytes)||r.bytes.length>32768) return;
  return parseOffer(product,new TextDecoder('utf-8',{fatal:true}).decode(r.bytes),now);
}

export function offerMatches(offer,x) {
  return !!offer && /^(?:garmin|佳明|garmin 佳明|佳明 garmin)$/i.test(normalize(x.brand)) &&
    normalize(offer.model)===normalize(x.model) && offer.market==='中国大陆' &&
    offer.currency==='CNY' && offer.value===x.chinaPrice?.value;
}

const ensure = (ok, why) => { if (!ok) throw Error(why); };
const date = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString().slice(0,10) === v;
const clean = (v, n = 2) => typeof v === 'string' && v.length <= 300 &&
  [...v.replace(/\s/gu,'')].length >= n && !/[\p{C}<>]|待补|待定|未知|占位|暂无|示例|TBD|placeholder/iu.test(v);
const exact = (v,keys) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every(k=>keys.includes(k));
const norm = v => v.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
export function applies(entry, day, cfg = defaults) {
  if (!['product','flash'].includes(entry?.channel) || !cfg?.editorialPolicy || !day) return false;
  ensure(date(cfg.editorialPolicy.activeFrom) && date(day), '新稿规则或入库日期无效');
  return day >= cfg.editorialPolicy.activeFrom;
}

function detail(raw) {
  ensure(typeof raw === 'string' && raw.length <= 2048 && /^https:\/\//i.test(raw) && !/[\s\\<>]/.test(raw), '需要 HTTPS 公开详情网址');
  const u = new URL(raw);
  const path = decodeURIComponent(u.pathname);
  ensure(!u.username && !u.password && !u.port && !u.hash && !isIP(u.hostname) &&
    /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(u.hostname) &&
    !/(^|\.)(?:local|internal|localhost|invalid|test|example|example\.com|t\.co|bit\.ly|tinyurl\.com|search|s\.taobao\.com|s\.jd\.com)$/i.test(u.hostname) &&
    path.replace(/\/+$/,'').length > 1 &&
    !/^\/(?:index(?:\.html?)?|home)\/?$/i.test(path) &&
    !/(^|\/)(?:search|results?|redirect|login|cart|checkout|products?|shop|store|category)\/?$/i.test(path) &&
    !/(?:^|\/)(?:search|redirect|login|results?|go)(?:[./]|$)|\.(?:png|jpe?g|gif|webp|avif|svg|ico|pdf)$/i.test(path) &&
    ![...u.searchParams].some(([k,v])=>/^(?:q|query|search|keyword|keywords|wd|url|redirect|target|returnurl)$/i.test(k) || /https?:\/\//i.test(v)),
    '不接受搜索、跳转、图片、首页或非公开详情网址');
  for (const key of [...u.searchParams.keys()]) if (/^(?:utm_|fbclid$|gclid$|spm$|ref$)/i.test(key)) u.searchParams.delete(key);
  u.searchParams.sort();
  return u.href.replace(/\/(?=\?|$)/,'');
}

const smart = /识别|监测|检测|推理|预测|判断|分析|自适应|追踪|跟踪|感知|避障|定位|翻译|转写|调节|校准|控制|规划|生成|分辨|诊断|学习|建模|降噪|分类/;
const capability = /识别|监测|检测|推理|预测|判断|分析|自适应|追踪|跟踪|感知|避障|翻译|转写|规划|诊断|学习|建模|降噪|分类|認識|検知|検出|解析|自動|推論|翻訳|\bAI\b|recogniz|recognis|detect|predict|inference|analys|analyz|adaptiv|tracking|machine learning|transcri|translat|automati|neural/i;
const ordinary = /摄影器材|摄影镜头|相机镜头|交换镜头|微单|单反|无反相机|数码相机|卡片机|三脚架|闪光灯|滤镜|相机包|补光灯|摄影灯|转接环|快装板|摄影配件|智能手机|平板电脑|笔记本电脑|台式电脑|蓝牙耳机|智能手表|\b(?:DSLR|mirrorless|tripod|smartphone|laptop|smartwatch|earbuds?)\b/i;
const event = /发布会|发布活动|发布仪式|首发活动|主题演讲|演示会|现场演示|公开演示|技术演示|实机演示|演示活动|正式演示|演示了|发表会|発表会|実演|デモンストレーション|keynote|launch event|unveil(?:ed|ing)|demonstrat(?:ed|ion)|live demo/i;
const tech = /硬件|软件|技术|系统|模型|芯片|设备|机器|处理器|智能|无人机|算法|计算|传感|终端|应用|功能|器件|引擎|智能体|机器人|AI|GPU|CPU|FPGA|SDK|SoC/i;
const future = /即将|预告|拟于|将(?:于|在|会|举行|举办|发布|演示)|计划(?:于|举行|举办)|敬请期待|预热|报名中|will (?:host|hold|unveil|showcase|demonstrate)|coming soon|開催予定/i;
const productFields = ['smartFeature','smartSourceUrl','chinaPrice','purchaseLinks'];
const flashFields = ['launch','eventName','eventSourceUrl','video'];

// Natural language often puts the object between the verb and "demo".
// A demo on a product page is evidence only when the publisher explicitly
// reports it as a completed public release, not a program or an invitation.
const recordedDemo = /(?:已|正式|首次|对外)?公开(?:了|发布了?)?[^。！？\n]{0,36}(?:软件|产品|功能|操作|实机|技术|系统)演示(?:视频|录像|实录)?|(?:演示视频|操作演示|实机演示)(?:已|正式)?(?:上线|公开|发布)/;
// “公开了某某的离线交互演示” is a completed event. A product name,
// an eventName field or the mere presence of a demo link is not one.
export function releasedInteractiveDemo(x,previousVersion=0) {
  const headline=[x.title,x.lead].join(' ');
  if(x.channel!=='flash'||x.launch!==true||
    /(?:尚未|并未|未曾|没有|未发布|未演示|计划|将要|预告|预览图|仅公布|报名|下周|明日|即将|拟发布|尚待|取消演示)/.test(headline))return false;
  if(previousVersion<3 &&
    /(?:公开了|发布了|已公开|已发布|上线了)[^。！？\n]{0,48}(?:离线|在线)?交互(?:式)?演示(?:[，。！？、：；\s]|$)/.test(headline))return true;
  // “发布 X v1.2，用两段模拟记录演示如何…” describes a release and a
  // concrete demonstration separately. Require the same published version
  // in the event, lead and source. checkOpenDemo still verifies the artifact.
  const release=/^https:\/\/github\.com\/([a-z0-9-]+\/[\w.-]+)\/releases\/tag\/(v?\d+(?:\.\d+){1,3})$/i.exec(x.sourceUrl);
  if(!release||x.eventSourceUrl!==x.sourceUrl||!Array.isArray(x.verifiedSources))return false;
  const root='https://raw.githubusercontent.com/'+release[1]+'/';
  if(!x.verifiedSources.some(u=>typeof u==='string'&&u.startsWith(root)&&
     /^[a-f0-9]{40}\/README(?:\.[\w-]+)?\.md$/.test(u.slice(root.length))))return false;
  const lead=/发布了?\s*[^。！？\n，,]{1,80}?\s+(v?\d+(?:\.\d+){1,3})[，,]\s*(?:用|通过|以)[^。！？\n，,]{2,48}演示如何[^。！？\n，,]{4,80}/i.exec(x.lead);
  return lead?.[1]===release[2] && String(x.eventName).split(/\s+/).includes(release[2]) &&
    /(?:软件|系统|工具|应用|技术)公开演示/.test(x.eventName);
}
export const publishedDemo = /(?:デモ動画|実演動画|操作デモ)[^。！？\n]{0,90}を(?:一般)?公開(?:しました|いたしました|した[。！\s]|したことを)|(?:released|published|premiered) (?:a |an |its |the |our )?(?:[a-z0-9-]+ ){0,5}(?:demo video|video demonstration|product walkthrough)\b/i;
const preview = /将(?:在|于|会|要|公开|举行|举办|发布|演示)|即将|计划公开|预计公开|拟公开|公开预告|尚未公开|将于|公開予定|公開します|実施予定|開催予告|近日公開|予告編|will (?:launch|present|release|premiere)|upcoming (?:keynote|launch event)/i;

export function editorialFields(entry, day, cfg) {
  if (!applies(entry,day,cfg)) return {};
  const keys = entry.channel === 'product' ? productFields : flashFields;
  return Object.fromEntries([...keys,'verifiedSources'].filter(k=>Object.hasOwn(entry,k)).map(k=>[k,entry[k]]));
}

export function assertEditorial(x, day, cfg = defaults) {
  if (!applies(x,day,cfg)) return;
  const product = x.channel === 'product';
  ensure(date(x.occurredAt) && x.occurredAt <= day && (Date.parse(day)-Date.parse(x.occurredAt))/86400000 <=
    (cfg.limits?.maxAgeDays?.[x.channel] ?? (product ? 30 : 2)), '事件尚未发生或已超时');
  ensure(Array.isArray(x.verifiedSources) && x.verifiedSources.length <= 24, '需要 verifiedSources 证据清单');
  const evidence = new Set(x.verifiedSources.map(detail));
  ensure(evidence.size === x.verifiedSources.length, 'verifiedSources 重复网址');
  const cited = url => { const key = detail(url); ensure(evidence.has(key), '新字段网址未列入 verifiedSources'); return key; };
  cited(x.sourceUrl);
  if (product) {
    ensure(!ordinary.test([x.category,x.name,x.model].join(' ')) && !/^(?:镜头|相机|摄影|手机|平板|耳机|手表|数码摄影|机械键盘|显示器)$/.test(x.category), '普通摄影器材或大众品类不收');
    ensure(clean(x.smartFeature,12) && smart.test(x.smartFeature) && !/无智能|不(?:具备|支持)|纯手动/.test(x.smartFeature), '需写明至少 12 字的具体智能能力');
    cited(x.smartSourceUrl);
    cited(x.priceSourceUrl);
    const p = x.chinaPrice;
    ensure(exact(p,['value','currency','sourceUrl','checkedOn','type']) && p.currency === 'CNY' &&
      Number.isFinite(p.value) && p.value > 0 && Number.isSafeInteger(Math.round(p.value*100)) && Math.round(p.value*100)/100 === p.value &&
      date(p.checkedOn) && p.checkedOn <= day && p.checkedOn >= x.occurredAt &&
      (p.type === undefined || ['首发价','建议零售价','在售价'].includes(p.type)), '缺中国大陆人民币实价、有效核价日或价格类型错误');
    cited(p.sourceUrl);
    ensure(Array.isArray(x.purchaseLinks) && x.purchaseLinks.length > 0 && x.purchaseLinks.length <= 8, '需要购买详情链接');
    const buys = new Set();
    for (const link of x.purchaseLinks) {
      ensure(exact(link,['name','url','market']) && clean(link.name) && clean(link.market), '购买渠道名称或市场不明确');
      buys.add(cited(link.url));
    }
    ensure(buys.size === x.purchaseLinks.length && x.purchaseLinks.some(l=>l.market === '中国大陆'), '购买网址重复或缺中国大陆购买详情');
    ensure(evidence.size >= 3, '产品至少需三条来源');
  } else {
    const headline = [x.title,x.lead].join(' ');
    ensure(x.launch === true && clean(x.eventName,4) && (event.test(headline)||recordedDemo.test(headline)||releasedInteractiveDemo(x)) &&
      tech.test(x.eventName+' '+headline) && !future.test(headline+' '+x.eventName) &&
      !preview.test(headline+' '+x.eventName), '快讯仅限已发生的技术发布会或演示');
    cited(x.eventSourceUrl);
    if (x.video !== undefined) {
      const v = x.video;
      ensure(exact(v,['url','title','source','occurredAt']) && clean(v.title) && clean(v.source) && v.occurredAt === x.occurredAt, '视频来源、标题或日期无效');
      cited(v.url);
    }
  }
}

export function assertReceipt(x, day, gate, file, raw, cfg) {
  if (!applies(x,day,cfg)) return;
  const row = gate?.items?.find(r=>r.file === file);
  ensure(gate?.dry === false && gate.policyDay === day && gate.at?.slice(0,10) === day &&
    row?.PASS === true && row.candidateSha256 === createHash('sha256').update(raw).digest('hex'), '缺当日同一原稿字节的联网核验回执');
}

// Read explicit public player metadata as JSON only. A thumbnail, a suggested
// video, a login challenge or an unrelated player is not a playable recording.
function publicPlayer(html,url) {
  const key=videoKey(url);
  if(!/^(yt:|bili:)/.test(key))return;
  const youtube=key.startsWith('yt:');
  const payload=youtube
    ? /(?:\bvar\s+|window\.)?ytInitialPlayerResponse\s*=\s*(\{[^\0]*?\})\s*;?\s*<\/script>/i
    : /window\.__playinfo__\s*=\s*(\{[^\0]*?\})\s*;?\s*<\/script>/i;
  const raw=html.match(payload)?.[1];
  if(!raw)return;
  try{
    const p=JSON.parse(raw);
    const stream=(rows,host)=>Array.isArray(rows)&&rows.some(r=>host.test(r?.url||r?.baseUrl||r?.base_url||''));
    if(youtube){
      const data=p.streamingData;
      const cdn=/^https:\/\/(?:[\w-]+\.)+googlevideo\.com\//i;
      return p.playabilityStatus?.status==='OK' && 'yt:'+p.videoDetails?.videoId===key &&
        !!p.videoDetails?.title && (stream(data?.formats,cdn)||stream(data?.adaptiveFormats,cdn)||cdn.test(data?.hlsManifestUrl));
    }
    const state=JSON.parse(html.match(/window\.__INITIAL_STATE__\s*=\s*(\{[^\0]*?\})\s*;(?:\s*!function|\s*<\/script>)/i)?.[1]);
    const cdn=/^https:\/\/(?:[\w-]+\.)+(?:bilivideo\.(?:com|cn)|bilibili\.com)\//i;
    return 'bili:'+state.videoData?.bvid===key && p.code===0 && (stream(p.data?.dash?.video,cdn)||stream(p.data?.durl,cdn));
  }catch{return false}
}

// In-memory probe evidence only. Never include a remote document in a gate receipt.
const waveStore='https://www.waveshare.net';
const waveShelves=new Set(['new','ESP32-Board-Kit','AI-Board-Kit','AI-Robotics','AI-Display','Arduino-Products']
  .map(name=>waveStore+'/left_column/'+name+'.htm'));
export const waveCatalogue=url=>waveShelves.has(url);
const waveShop=/^https:\/\/www\.waveshare\.net\/shop\/[\w.()+-]+\.htm$/;
const waveSeller=b=>/^(?:waveshare|微雪电子|微雪|waveshare 微雪电子)$/i.test(normalize(b));
// A reseller's brand and country never replace the maker's. Only accept
// product families with an independent, exact model on a first-party page.
const aiShelf=waveStore+'/left_column/AI-Board-Kit.htm';
// For this dual-memory product the store's order code, selected reseller
// path and manufacturer documentation must agree. An alternate seller's
// ex-tax price never substitutes for the quoted mainland SKU.
const unoShop='https://store.arduino.cc/products/uno-q-4gb';
const unoShelf=waveStore+'/left_column/Arduino-Products.htm';
const unoWave=waveStore+'/shop/Arduino-UNO-Q-04032.htm';
const unoRS='https://www.rsonline.cn/web/p/arduino/0708753';
function boardOffer(url,html,plain){
  if(url!==unoShop&&url!==unoRS)return;
  const items=[];
  const data=html.replace(/<!--[\s\S]*?-->|<(template|noscript)\b[^>]*>[\s\S]*?<\/\1>/ig,'');
  for(const m of data.matchAll(/<script\b[^>]{0,1024}\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/ig)){
    let p;
    try{p=JSON.parse(m[1])}catch{return}
    if(p?.['@type']==='Product')items.push(p);
  }
  if(items.length!==1)return;
  const [p]=items,o=p.offers,price=Number(o?.price);
  if(p.brand?.name!=='Arduino'||o?.['@type']!=='Offer'||!/^https?:\/\/schema\.org\/InStock$/.test(o.availability)||
    !asCents(price)||!plain.includes('ABX00173')||/已售罄|暂不可售|缺货/.test(plain))return;
  if(url===unoRS){
    if(p['@id']!==url||p.sku!=='708-753'||p.mpn!=='ABX00173'||!/^Arduino UNO Q 4GB,/.test(p.name)||
      o.priceCurrency!=='CNY'||o.seller?.name!=='RS'||!plain.includes('UNO Q 4GB')||
      !/添加到购物车\s*有库存/.test(plain)||!plain.includes('RMB'+price.toFixed(2)))return;
    return {sku:p.mpn,currency:'CNY',beforeTax:price};
  }
  const amount=price.toFixed(2).replace('.',',');
  if(p.sku!=='ABX00173'||p.name!=='Arduino® UNO™ Q 4GB'||p.mpn!=='7630049205727'||
    o.priceCurrency!=='EUR'||o.url!==url+'?variant=56485750473079'||
    !plain.includes('€'+amount)||!/VAT included[\s\S]{0,64}Add to cart/i.test(plain)||
    !data.includes('"sku":"ABX00173","requires_shipping":true,"taxable":true,"featured_image":null,"available":true,"name":"Arduino® UNO™ Q 4GB"'))return;
  return {sku:p.sku,currency:'EUR',price};
}
function boardMatch(x,manufacturer,quote,sale,link){
  const item=manufacturer.board,row=sale.variant;
  const prices=quote.catalogue?.filter(r=>r.url===unoWave);
  const spec=(label,value)=>x.specs?.filter(s=>s.label===label).length===1&&x.specs.some(s=>s.label===label&&s.value===value);
  return x.brand==='Arduino'&&x.brandCountry==='IT'&&x.market==='欧盟'&&x.model==='UNO Q 4GB'&&
    x.sourceUrl===unoShop&&x.priceSourceUrl===unoShop&&item?.sku==='ABX00173'&&item.currency==='EUR'&&
    x.price?.currency==='EUR'&&item.price===x.price.value&&x.purchaseLinks.some(l=>l.url===unoShop&&l.market==='欧盟')&&
    spec('原厂料号','ABX00173')&&spec('微雪货号','34607')&&link.url===unoWave&&link.market==='中国大陆'&&
    x.chinaPrice.sourceUrl===unoShelf&&quote.catalogueUrl===unoShelf&&prices?.length===1&&
    prices[0].model==='Arduino UNO Q 04032'&&prices[0].value===x.chinaPrice.value&&
    row?.url===unoWave&&row.sku==='34607'&&row.model===prices[0].model&&
    /品牌\s*Arduino\b/.test(sale.text)&&/4GB RAM\s*\+\s*32GB eMMC/.test(sale.text)&&
    !/缺货|预售|下架|已售罄/.test(sale.text);
}
// Bind the current RGB option to the visible SKU, variant and basket total.
const oakShop='https://shop.luxonis.com/products/oak-d-s2-poe';
const oakDocs='https://docs.luxonis.com/hardware/products/oak-d-s2-poe';
const oakSale=waveStore+'/shop/OAK-D-S2-POE.htm';
const oak4Shop='https://shop.luxonis.com/products/oak-4-d';
const oak4Docs='https://docs.luxonis.com/hardware/products/oak-4-d';
const oak4Sale=waveStore+'/shop/OAK-4-D.htm';
const oakStores=new Map([
  [oakShop,{label:'OAK-D S2 PoE',sku:'A00576',variant:'43146876551391',focus:'Auto-Focus',model:'OAK-D-S2-POE',docs:oakDocs}],
  [oak4Shop,{label:'OAK 4 D',sku:'OAK-4-D-AF',variant:'46428694446303',focus:'Auto Focus',model:'OAK 4 D',docs:oak4Docs}],
]);
function oakOffer(html,plain,store){
  const item=oakStores.get(store);
  const raw=html.replace(/<!--[\s\S]*?-->|<(template|noscript|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ');
  const scripts=[...raw.matchAll(/<script\b[^>]{0,500}\stype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  if(scripts.length!==1||scripts[0][1].length>65536)return;
  let p;
  try{p=JSON.parse(scripts[0][1])}catch{return}
  if(p?.['@context']!=='https://schema.org'||p['@type']!=='Product'||p.name!==item.label||
    p.brand?.name!=='Luxonis'||p.url!==store||!Array.isArray(p.offers))return;
  const chosen=p.offers.filter(o=>o?.sku===item.sku);
  if(chosen.length!==1)return;
  const o=chosen[0];
  if(o['@type']!=='Offer'||o.url!==store+'?variant='+item.variant||o.seller?.name!=='Luxonis'||
    o.priceCurrency!=='USD'||!/^[1-9]\d{0,5}\.00$/.test(o.price)||o.availability!=='https://schema.org/InStock'||
    o.itemCondition!=='https://schema.org/NewCondition'||o.priceValidUntil!=null)return;
  const visible=raw.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ');
  const canonical=[...visible.matchAll(/<link\b[^>]*\srel="canonical"[^>]*>/gi)];
  const active=[...visible.matchAll(/<button\b([^>]{1,1250})>\s*([^<]{0,48})\s*<\/button>/gi)]
    .filter(([,a])=>!/(?:\s(?:disabled|hidden)(?=\s|=|$)|\saria-(?:hidden|disabled)\s*=\s*["']?true|\sstyle\s*=|\bclass=["'][^"']*\s(?:hidden|invisible)(?=\s|["']))/i.test(a));
  const selected=active.filter(([,a])=>a.includes('data-option-name="RGB Camera"')&&a.includes('data-selected="true"'));
  if(canonical.length!==1||!canonical[0][0].includes(' href="'+store+'"')||selected.length!==1||
    !selected[0][1].includes('data-option-value="'+item.focus+'"')||selected[0][2]!==item.focus||
    !active.some(([,a,t])=>a.includes('data-testid="add-to-cart"')&&a.includes('type="submit"')&&t==='Add to Cart'))return;
  const amount=Number(o.price);
  if((plain.match(/\bsku:/gi)||[]).length!==1||!plain.includes('sku: '+item.sku+' '+item.label+' US $'+amount+' ')||
    !plain.includes('Total: $'+amount+' 1 Add to Cart')||/sold out|pre-order|out of stock|notify me/i.test(plain.split('You may also like')[0]))return;
  return {model:p.name,sku:o.sku,value:amount};
}
const makers=[
  {name:'Luxonis',country:'US',site:'luxonis.com',product:/^(?:OAK-D-S2-POE|OAK 4 D)$/},
  {name:'NVIDIA',country:'US',site:'nvidia.com',product:/^Jetson [A-Z0-9 ]{2,52} Developer Kit$/i},
  {name:'Raspberry Pi',country:'GB',site:'raspberrypi.com',product:/^Raspberry Pi AI HAT\+ (?:2|\((?:13|26)T\))$/i}
];
function resaleData(url,html,text){
  // This legacy reseller template omits a brand field. Only the unique
  // single-SKU path with an explicit current AF shipping note qualifies.
  const oak4=url===oak4Sale,oak=url===oakSale;
  if(oak4&&(!/默认出货为 AF 自动对焦版本，其他型号有需求可以联系销售咨询/.test(text)||
    (text.match(/默认出货/g)||[]).length!==1||!text.includes('RVC 4')||!text.includes('IP67')||
    !text.includes('48TOPS')||/品牌|售罄|缺货|暂停销售/.test(text)))return {};
  if(oak&&(!/AF[:：]\s*8cm\s*~\s*∞\s*[（(]当前发货版本[)）]\s*FF[:：]\s*50cm/.test(text)||
    !/IMX378\s+OV9282/.test(text)||!/\bIP65/.test(text)||!text.includes('802.3af')||
    (text.match(/当前发货版本/g)||[]).length!==1||/品牌|已售罄|缺货|暂停销售/.test(text)))return {};
  const rows=oak4?[...text.matchAll(/型号\s*(OAK 4 D)\s*SKU\s*(32731)(?=\s*价格参考)/g)]:oak?[...text.matchAll(/型号\s*(OAK-D-S2-POE)\s*SKU\s*(27827)(?=\s*价格参考)/g)]:
    [...text.matchAll(/型号\s*([a-z0-9 ._()+-]{2,96}?)\s*SKU\s*(\d{3,9})\s*品牌\s*(NVIDIA|Raspberry Pi)(?=\s|$)/ig)];
  if(rows.length!==1)return {};
  const [,model,sku,brand=oak||oak4?'Luxonis':'']=rows[0];
  if(!makers.some(m=>m.name===brand&&m.product.test(model)))return {};
  const visible=html.replace(/<!--[\s\S]*?-->|<(script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ');
  const state=[...visible.matchAll(/<textarea\b[^>]*\bid=["']sku-attr-data["'][^>]*>([^<]{1,65536})<\/textarea>/gi)];
  const goods=[...visible.matchAll(/<input\s+type="hidden"\s+id="goods_id"\s+value="([1-9]\d{1,8})"\s*\/?>/gi)];
  const active=(name,method,label)=>[...visible.matchAll(/<a\b([^>]{1,900})>\s*(立即购买|加入购物车)\s*<\/a>/gi)].some(([,attributes,s])=>
    s===label&&attributes.includes('class="'+name+'"')&&attributes.includes('@click="'+method+'"')&&
    !/\b(?:disabled|hidden|style|v-if|v-show|aria-disabled|aria-hidden)\b/i.test(attributes));
  if(state.length!==1||goods.length!==1||!active('new-add-cart-btn','add_cart','加入购物车')||
    !active('new-buy-now','buy_now','立即购买')||!/加入购物车\s*立即购买/.test(text)||
    /售罄|售完|缺货|当前无货|暂时无货|下架|预售|到货通知|停产|停售|补货中/.test(text.slice(rows[0].index).split('立即购买')[0]))return {};
  try{
    const d=JSON.parse(state[0][1]),path=new URL(url).pathname;
    if(!Array.isArray(d.attr_ids)||!Array.isArray(d.skus)||!d.current||Array.isArray(d.current)||typeof d.current!=='object')return {};
    if((oak||oak4)&&(d.attr_ids.length||goods[0][1]!==(oak?'2489':'3292')||(text.match(/型号\s*[a-z0-9 ._()+-]{2,96}?\s*SKU/ig)||[]).length!==1))return {};
    if(d.attr_ids.length){
      const current=d.skus.filter(r=>r.path_url===path);
      if(d.current_path!==path||current.length!==1||current[0].sku_status_key!=='normal'||
        new Set(d.attr_ids).size!==d.attr_ids.length||Object.keys(current[0].attrs).length!==d.attr_ids.length||
        Object.keys(d.current).length!==d.attr_ids.length||!d.attr_ids.every(k=>Number.isInteger(k)&&
          Number.isInteger(d.current[k])&&current[0].attrs[k]===d.current[k]))return {};
    }else{
      // On the single-SKU template the attributes must all be explicitly empty.
      const slug=model.replace(/\+/g,'-Plus').replaceAll(' ','-');
      if(d.current_path!==''||d.skus.length||Object.keys(d.current).length||path!=='/shop/'+slug+'.htm'||
        !/^价格参考/.test(text.slice(rows[0].index+rows[0][0].length).trim()))return {};
    }
    return {resale:{url,model,sku,brand}};
  }catch{return {}}
}
// The manufacturer's FAQ prices are immediately after the complete SKU.
// The Pi board instead has one dedicated product page and a prose offer.
// Bind the latter to the exact board, processor, memory and sole dollar amount before related products.
function officialDollarOffer(x,original){
  const item=oakStores.get(x.priceSourceUrl);
  if(normalize(x.brand)==='luxonis')return !!item&&x.sourceUrl===item.docs&&
    x.brandOriginUrl==='https://www.luxonis.com/terms-of-service'&&x.chinaPrice.sourceUrl===aiShelf&&
    original.oak?.value===x.price.value&&original.oak.sku===item.sku&&x.model===item.model&&
    x.purchaseLinks.some(l=>l.url===x.priceSourceUrl&&l.market==='美国')&&
    x.specs?.filter(s=>s.label==='原厂料号').length===1&&x.specs.some(s=>s.label==='原厂料号'&&s.value===item.sku);
  if(normalize(x.brand)==='raspberry pi'&&normalize(x.model)==='raspberry pi ai hat+ 2'){
    const text=normalize(original.text).split(/\brelated products\b/,1)[0];
    if(x.sourceUrl!=='https://www.raspberrypi.com/products/ai-hat-plus-2/'||x.priceSourceUrl!==x.sourceUrl||
      !/\bhailo[-‐‑]10h\b/.test(text)||!/\b40\s*tops\s*\(int4\)/.test(text)||!/\b8\s*gb\b/.test(text)||
      (text.match(/\$/g)||[]).length!==1)return false;
    const quote=text.match(/\braspberry pi ai hat\+ 2 brings generative ai capability to raspberry pi 5\.\s+available now for \$(\d{1,5}(?:\.\d{2})?)\.\s+buy now\b/);
    return !!quote&&Number(quote[1])===x.price.value;
  }
  return [...original.text.matchAll(/(?:US\s*)?\$\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)(?![\d,.])/gi)].some(m=>
    Number(m[1].replaceAll(',',''))===x.price.value&&
    normalize(original.text.slice(Math.max(0,m.index-140),m.index)).replace(/[\s:|—–-]+$/u,'').endsWith(normalize(x.model)));
}
function listedResale(x,link,sale,listing,manufacturer){
  const row=sale?.resale;
  if(!row||row.url!==link.url||link.market!=='中国大陆'||listing.catalogueUrl!==aiShelf)return false;
  const maker=makers.find(m=>m.name===row.brand&&normalize(m.name)===normalize(x.brand)&&m.country===x.brandCountry);
  if(row.brand==='Luxonis'){
    const doc=manufacturer.text;
    if(row.url===oak4Sale)return !!maker&&x.sourceUrl===oak4Docs&&x.priceSourceUrl===oak4Shop&&
      doc.includes('OAK 4 D')&&doc.includes('RVC4')&&doc.includes('Ethernet 2.5Gbps')&&
      doc.includes('OV9282')&&doc.includes('IMX586')&&doc.includes('Focus Auto')&&
      matchesListing(x,link,listing,row);
    return !!maker&&x.sourceUrl===oakDocs&&x.priceSourceUrl===oakShop&&link.url===oakSale&&
      doc.includes('OAK-D S2 PoE')&&doc.includes('RVC2')&&doc.includes('Ethernet 1Gbps')&&
      doc.includes('OV9282')&&doc.includes('IMX378')&&doc.includes('Focus Auto')&&
      matchesListing(x,link,listing,row);
  }
  if(!maker||![x.sourceUrl,x.priceSourceUrl,x.brandOriginUrl].every(u=>{
    try{const h=new URL(u);return h.protocol==='https:'&&[maker.site,'www.'+maker.site,'developer.'+maker.site,
      'marketplace.'+maker.site].includes(h.hostname)}catch{return false}
  }))return false;
  const name=normalize(row.model),doc=normalize(manufacturer.text);
  const exact=doc.split(name).slice(1).some(t=>!/^(?:[a-z0-9+]|[\s_-]+(?:pro|plus|max|ultra|super|lite)\b)/i.test(t));
  return exact&&matchesListing(x,link,listing,row);
}
function matchesListing(x,link,listing,row){
  const hits=listing.catalogue.filter(r=>r.url===link.url);
  const parts=x.specs?.filter(s=>s.label==='微雪货号')||[];
  return hits.length===1&&asCents(hits[0].value)&&normalize(hits[0].model)===normalize(row.model)&&
    normalize(x.model)===normalize(row.model)&&
    parts.length===1&&parts[0].value===row.sku&&
    (x.chinaPrice.sourceUrl!==aiShelf||hits[0].value===x.chinaPrice.value);
}
function catalogueData(url,html,text) {
  if(waveCatalogue(url)) {
    const catalogue=[];
    for(const li of html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').matchAll(/<li\b[^>]*>([\s\S]{1,7000}?)<\/li>/gi)){
      const line=li[1];
      const prices=[...line.matchAll(/<span\s+class=["']price["']>\s*[¥￥](\d+(?:\.\d{1,2})?)\s*<\/span>/gi)];
      const links=[...line.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["']/gi)].map(a=>a[1]);
      const models=[...line.matchAll(/<em>([^<]{1,96})<\/em>/gi)];
      if(prices.length!==1||models.length!==1||!links.length||new Set(links).size!==1||
        !waveShop.test(waveStore+links[0])||/起售|元起|[售卖]罄|暂时无货|缺货|预售|下架|定金|优惠券/.test(line))continue;
      catalogue.push({url:waveStore+links[0],value:Number(prices[0][1]),model:models[0][1].trim()});
    }
    return {catalogue,catalogueUrl:url};
  }
  if(!waveShop.test(url))return {};
  if(url===oakSale||url===oak4Sale)return resaleData(url,html,text);
  if(/品牌\s*(?:NVIDIA|Raspberry Pi)(?=\s|$)/i.test(text))return resaleData(url,html,text);
  const fields=url===unoWave?text.match(/型号\s*(Arduino UNO Q 04032)\s*SKU\s*(34607)\s*品牌\s*Arduino\b/):
    text.match(/型号\s*([a-z0-9 ._()+-]{2,96}?)\s*SKU\s*(\d{3,9})\s*品牌\s*Waveshare\b/i);
  const tags=[...html.matchAll(/<textarea\b[^>]*\bid=["']sku-attr-data["'][^>]*>([^<]{1,65536})<\/textarea>/gi)];
  if(!fields||tags.length!==1||!/加入购物车\s*立即购买/.test(text)||
    !/<a\b[^>]*class=["']new-buy-now["'][^>]*>\s*立即购买\s*<\/a>/i.test(html))return {};
  try{
    const data=JSON.parse(tags[0][1]),path=new URL(url).pathname;
    if(data.current_path!==path||!data.attr_ids?.length||!Array.isArray(data.skus))return {};
    const rows=data.skus.filter(r=>r.path_url===path);
    if(rows.length!==1||rows[0].sku_status_key!=='normal'||Object.keys(rows[0].attrs).length!==data.attr_ids.length||
      Object.keys(data.current).length!==data.attr_ids.length||!data.attr_ids.every(k=>Number.isInteger(data.current[k])&&
        data.current[k]===rows[0].attrs[k]))return {};
    return {variant:{model:fields[1].trim(),sku:fields[2],url}};
  }catch{return {}}
}
export function wavePrice(x,signals,listing){
  const row=signals?.variant;
  const matches=listing?.catalogue?.filter(r=>r.url===x.sourceUrl);
  return !!(row&&row.url===x.sourceUrl&&waveShop.test(row.url)&&waveSeller(x.brand)&&x.brandCountry==='CN'&&
    waveCatalogue(x.priceSourceUrl)&&listing?.catalogueUrl===x.priceSourceUrl&&
    x.chinaPrice?.sourceUrl===x.priceSourceUrl&&matches?.length===1&&
    normalize(matches[0].model)===normalize(x.model)&&normalize(row.model)===normalize(x.model)&&
    matches[0].value===x.chinaPrice.value&&x.price?.currency==='CNY'&&x.price.value===x.chinaPrice.value&&
    x.specs?.some(s=>/^(?:SKU|大陆料号|官方货号)$/i.test(s.label)&&s.value===row.sku)&&
    x.purchaseLinks?.some(l=>l.url===row.url&&l.market==='中国大陆'));
}

// The mainland store renders controls even when goods.js displays
// "temporarily out of stock". A price or a button alone is insufficient.
function dfListing(url){
  try {
    const u=new URL(url);
    return /^(?:www|mall)\.dfrobot\.com\.cn$/i.test(u.hostname)&&/^\/goods-\d{2,9}\.html\/?$/.test(u.pathname);
  }catch{return false}
}
export function dfAvailability(html){
  const clean=html.replace(/<!--[\s\S]*?-->|<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ');
  const panels=[...clean.matchAll(/<div\b[^>]{0,1000}>/gi)].map(x=>x[0]).filter(t=>/\sclass\s*=\s*["']goodsMes["']/i.test(t));
  const unknown={availability:'unverified'};
  if(panels.length!==1)return unknown;
  const stock=[...panels[0].matchAll(/\sdata-stock\s*=\s*["']([^"']*)["']/gi)];
  if(stock.length!==1)return unknown;
  const value=stock[0][1].trim();
  // Reject duplicate attributes even when only one is well-formed.
  if((panels[0].match(/\sdata-stock\s*=/gi)||[]).length!==1||
     (panels[0].match(/\sdata-price\s*=/gi)||[]).length!==1)return unknown;
  const claimed=clean.match(/<meta\b[^>]*name=["']keywords["'][^>]*content=["']([^"']+)["']/i)?.[1]?.match(/\b(?:DFR|SEN)\d{4,6}\b/i)?.[0];
  const actual=clean.match(/>货号<\/div>\s*<div\s+class=["']content2["']>\s*([A-Za-z0-9_-]{3,25})\s*<\/div>/)?.[1];
  if(claimed&&actual&&claimed.toUpperCase()!==actual.toUpperCase())return unknown;
  if(/^(?:0+|-\d+|缺货|无货|已售罄)$/.test(value))return {availability:'out-of-stock'};
  if(!/^(?:有货|[1-9]\d{0,7})$/.test(value))return unknown;
  const prices=[...panels[0].matchAll(/\sdata-price\s*=\s*["'](\d{1,8}(?:\.\d{1,2})?)["']/gi)];
  const labels=[...clean.matchAll(/\sid=["']ECS_SHOPPRICE["']\s*>\s*[¥￥]\s*(\d{1,8}(?:\.\d{1,2})?)\s*</gi)];
  if(prices.length!==1||labels.length!==1||+prices[0][1]!==+labels[0][1]||!asCents(+prices[0][1]))return unknown;
  return {availability:'in-stock',value:+prices[0][1]};
}
function requireDfStock(link,final,signals,price){
  if(!dfListing(link)&&!dfListing(final))return;
  ensure(link===final&&signals.dfOffer?.availability==='in-stock'&&
    (price===undefined||signals.dfOffer.value===price),'创客商城当前规格缺货、库存不明或页面实价不一致');
}

export function signalsFor(html, plain, url) {
  const links = [];
  // Bind a real player to its own source, never to an unrelated download link.
  const clips = [];
  for (const [video] of html.replace(/<!--[\s\S]*?-->|<(script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'')
    .matchAll(/<video\b(?=[^>]{0,4096}\scontrols\b)[^>]*>[\s\S]{0,12000}?<\/video\s*>/gi)) {
    for(const [,src] of video.matchAll(/<(?:video|source)\b[^>]{0,4096}?\ssrc\s*=\s*["']([^"']+)["']/gi)){
      try {
        const u = new URL(src,url);
        if(u.protocol==='https:'&&!u.username&&!u.password&&/\.mp4$/i.test(u.pathname)&&clips.length<12)clips.push(u.href);
      } catch {}
    }
  }
  let player = false;
  for (const [tag] of html.matchAll(/<(?:a|iframe|video|source)\b[^>]{0,4096}>/gi)) {
    const src = tag.match(/\s(?:href|src)\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!src) continue;
    let target;
    try { target = new URL(src.replace(/&amp;/g,'&'),url); } catch { continue; }
    if (target.protocol !== 'https:') continue;
    if (/^<(video|source)\b/i.test(tag) && /\.(?:mp4|webm|m3u8|mov)$/i.test(target.pathname) ||
        /^<iframe\b/i.test(tag) && /^https:\/\/(?:(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/|player\.(?:vimeo|bilibili)\.com\/)/i.test(target.href)) player = true;
    if (links.length < 1000) links.push(target.href);
  }
  if (/"@type"\s*:\s*"VideoObject"/i.test(html) && /"(?:contentUrl|embedUrl)"\s*:\s*"https:\/\/[^"]+(?:\.(?:mp4|webm|m3u8|mov)(?:[?"]|$)|\/embed\/)/i.test(html)) player = true;
  const storeAlias=manufacturerButton(url,html);
  const demoTitle=/<title\b[^>]*>[^<]{0,150}(?:公開デモ|操作デモ|体験デモ)[^<]{0,100}<\/title>/i.test(html);
  const board=boardOffer(String(url),html,plain);
  return { text:plain, ...(board?{board}:{}), ...(oakStores.has(String(url))?{oak:oakOffer(html,plain,String(url))}:{}), player:publicPlayer(html,url)??player, links, ...(clips.length?{clips}:{}), ...(storeAlias?{storeAlias}:{}),
    ...(demoTitle?{demoTitle:true}:{}),
    ...(dfListing(url)?{dfOffer:dfAvailability(html)}:{}),
    ...catalogueData(String(url),html,plain) };
}
function videoKey(raw) {
  const u = new URL(raw);
  const id = /^(?:(?:www|m)\.)?youtube(?:-nocookie)?\.com$/.test(u.hostname) ?
    (u.pathname === '/watch' ? u.searchParams.get('v') : u.pathname.match(/^\/(?:embed|live|shorts)\/([\w-]+)/)?.[1]) :
    u.hostname === 'youtu.be' ? u.pathname.slice(1) : null;
  if (id) return 'yt:'+id;
  if (/^(?:www\.|player\.)?bilibili\.com$/.test(u.hostname)) {
    const bv = u.pathname.match(/^\/video\/(BV\w+)/)?.[1] ?? u.searchParams.get('bvid');
    if (bv) return 'bili:'+bv;
  }
  return u.href;
}
function mainlandPrice(text,value) {
  const s = text.normalize('NFKC').replace(/,/g,'');
  return [...s.matchAll(/(?:人民币|CNY|RMB|¥)\s*([0-9]+(?:\.\d+)?)|(?<![\d.])(\d+(?:\.\d+)?)\s*(?:人民币|元)(?!旦)/gi)]
    .some(m => Number(m[1] ?? m[2]) === value && !/日元|日圓|JPY|円|新台币|美元|港元|港币|HKD|TWD|折合|约合|换算|估算|推测|预估|估价|折算|起售价|起步价|到手约|元起|优惠券|立减|定金|订金/i.test(s.slice(Math.max(m.index-15,0),m.index+m[0].length+10)) &&
      /人民币|CNY|RMB|中国大陆|售价|价格|购买|加购|\d\s*元/i.test(s));
}

// A worked demonstration accompanying the release of a specific version
// must identify the example, executed steps and its actual output. A generic
// "demo" link, planned session, user testimonial or release note is not enough.
export function completedShowcase(text){
  if(!text || /公開予定|実施予定|開催予定|予告編|デモ.{0,25}(?:開催します|実施します|中止|延期|実施せず)/i.test(text))return false;
  const released=/(?:正式版|新バージョン|バージョン)\s*v?\d+(?:\.\d+){1,3}[^。！？]{0,140}(?:公開|リリース)しました。/i.test(text);
  const record=/(?:デモの記録|実演の記録|操作の記録)/.test(text);
  const worked=/デモ[：:].{1,95}(?:構築|作成|実装|生成|変換).{1,1200}(?:完了させました|実装しました|生成しました|変換しました|構築しました)/.test(text);
  return released&&record&&worked;
}


// An interactive demo needs both an explicit announcement of publication
// and a functioning, publisher-linked sample workspace. A signup page,
// an invitation to an event or a product tour by itself is insufficient.
async function interactiveLaunch(x,eventPage,page) {
  const t=eventPage.text;
  if(x.video || x.eventSourceUrl!==x.sourceUrl || !/公開デモ|操作デモ|体験デモ/.test(t) ||
     !/(?:公開デモ|操作デモ|体験デモ)[^。！？]{0,85}公開(?:いたしました|しました|した[。！\s])/.test(t) ||
     !/サンプルデータ|架空のデータ/.test(t)||!/操作体験|実画面を操作/.test(t)||
     /公開予定|延期|公開を終了|予告編|近日公開|提供を停止|実施せず/.test(t))return false;
  const targets=x.verifiedSources.filter(link=>eventPage.links?.includes(link)&&
    /\/(?:demo|interactive|sample)\/(?:[\w-]+\/)?$/.test(new URL(link).pathname));
  for(const link of targets.slice(0,3)){
    const demo=await page(link);
    const parts=new Set((demo.links||[]).filter(v=>v.startsWith(link)&&v!==link)
      .map(v=>new URL(v)).filter(p=>!p.search&&!p.hash).map(p=>p.pathname));
    if(parts.size>=2 && (demo.demoTitle||/公開デモ|操作デモ|体験デモ/.test(demo.text)) &&
       /設定|入力|作成|編集/.test(demo.text) && /サンプル|デモ用|予約|記録/.test(demo.text)&&
       !/ログインが必要|アクセスできません|利用できません/.test(demo.text))return true;
  }
  return false;
}

export async function verifyEditorial(x, day, read, cfg) {
  if (!applies(x,day,cfg)) return;
  assertEditorial(x,day,cfg);
  const page = async url => {
    const result = await read(url);
    if(result?.result!=='pass'||!result.signals?.text)
      throw Object.assign(Error('新字段证据页未实际读到 '+url),{unreadableUrl:url});
    const final = detail(result.finalUrl);
    ensure(new URL(final).hostname.replace(/^www\./,'') === new URL(url).hostname.replace(/^www\./,''), '证据网址跨站重定向');
    return result.signals;
  };
  if (x.channel === 'product') {
    const model = norm(x.model ?? '');
    const matches = s => model.length >= 2 && norm(s).includes(model);
    const manufacturer=await page(x.sourceUrl);
    const smartText = (await page(x.smartSourceUrl)).text;
    ensure(matches(smartText) && capability.test(smartText), '智能能力依据未见对应型号和技术描述');
    if (/潜水电脑/.test(x.category)) ensure(/深度传感器|水深传感器/.test(smartText)&&
      /潜水记录|潜水日志|潜水模式/.test(smartText),'缺该型号专用水深感知及记录依据');
    const quote = await page(x.chinaPrice.sourceUrl);
    requireDfStock(x.chinaPrice.sourceUrl,(await read(x.chinaPrice.sourceUrl)).finalUrl,quote,x.chinaPrice.value);
    const resale=x.purchaseLinks.filter(l=>waveShop.test(l.url)&&l.url!==x.sourceUrl);
    const thirdParty=resale.length>0;
    const waves=waveShop.test(x.sourceUrl)||waveCatalogue(x.priceSourceUrl)||(!thirdParty&&waveCatalogue(x.chinaPrice.sourceUrl));
    const uno=thirdParty&&resale[0].url===unoWave;
    if(uno){
      ensure(!waves&&resale.length===1&&x.verifiedSources.includes(unoShelf)&&
        (await read(unoShop)).finalUrl===unoShop&&(await read(unoShelf)).finalUrl===unoShelf&&
        (await read(unoWave)).finalUrl===unoWave&&boardMatch(x,manufacturer,quote,await page(unoWave),resale[0]),
        '主板原厂货号、所选内存、商城价格、在售状态或大陆货号不符');
    }else if(thirdParty){
      ensure(!waves&&resale.length===1&&x.verifiedSources.includes(aiShelf)&&
        (!waveCatalogue(x.chinaPrice.sourceUrl)||x.chinaPrice.sourceUrl===aiShelf)&&
        !waveShop.test(x.chinaPrice.sourceUrl)&&
        (await read(x.sourceUrl)).finalUrl===x.sourceUrl,'第三方商城须保留原厂来源、官方报价和单一大陆规格目录');
      const shelf=await page(aiShelf),sale=await page(resale[0].url);
      const original=await page(x.priceSourceUrl);
      ensure((await read(x.priceSourceUrl)).finalUrl===x.priceSourceUrl&&
        asCents(x.price?.value)&&x.price.currency==='USD'&&
        officialDollarOffer(x,original),
        '经销商品未核到厂商同型号的官方美元报价');
      ensure((await read(aiShelf)).finalUrl===aiShelf&&(await read(resale[0].url)).finalUrl===resale[0].url&&
        listedResale(x,resale[0],sale,shelf,manufacturer),'经销渠道的原厂、品牌、型号、微雪货号、销售状态或目录价格不符');
    }
    if(waves)ensure((await read(x.sourceUrl)).finalUrl===x.sourceUrl&&
      (await read(x.chinaPrice.sourceUrl)).finalUrl===x.chinaPrice.sourceUrl&&wavePrice(x,manufacturer,quote),
      '大陆商城目录、当前规格、货号、在售状态和人民币价未能逐项对齐');
    if(storeCandidate(x)){
      ensure((await read(x.sourceUrl)).finalUrl===x.sourceUrl &&
        (await read(x.priceSourceUrl)).finalUrl===x.priceSourceUrl &&
        sellerVerified(x,manufacturer,quote),'官网购买按钮、认证店、商品编号、型号或人民币在售价不符');
    }
    const priceText = quote.text.normalize('NFKC');
    const dynamic = offerPage((await read(x.chinaPrice.sourceUrl)).finalUrl);
    let confirmed = uno || waves || (thirdParty&&x.chinaPrice.sourceUrl===aiShelf) || (dynamic && matches(priceText) && offerMatches(quote.offer,x));
    if (!dynamic&&!confirmed) for (const m of priceText.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
      if (Number(m[0].replace(/,/g,'')) !== x.chinaPrice.value) continue;
      const s = priceText.slice(Math.max(m.index-350,0),m.index+350);
      if (matches(s) && mainlandPrice(s,x.chinaPrice.value)) { confirmed=true; break; }
    }
    ensure(confirmed, '中国实价依据缺对应型号或人民币金额，禁止折算或估价');
    const seen = new Set();
    for (const link of x.purchaseLinks) {
      const purchase = await page(link.url), text = purchase.text;
      const final = detail((await read(link.url)).finalUrl);
      ensure(!seen.has(final), '购买渠道重定向后重复'); seen.add(final);
      requireDfStock(link.url,final,purchase,link.url===x.chinaPrice.sourceUrl?x.chinaPrice.value:undefined);
      if(final===unoRS||link.url===unoRS){
        ensure(uno&&link.url===final&&link.market==='中国大陆'&&purchase.board?.sku==='ABX00173'&&
          purchase.board.currency==='CNY','RS 大陆在售货号或订单入口不匹配');
        continue;
      }
      if(waveShop.test(final)){
        if(thirdParty&&final===resale[0].url&&link.url===final)continue;
        ensure(waves&&final===x.sourceUrl&&link.url===final&&link.market==='中国大陆'&&
          wavePrice(x,purchase,quote),'商城在售规格或购买地址不符');
        continue;
      }
      if (offerPage(final)) {
        ensure(link.market==='中国大陆'&&matches(text)&&offerMatches(purchase.offer,x),
          '厂商大陆商城的型号、在售价或下单状态无法确认');
        continue;
      }
      ensure(matches(text) && /立即购买|现在购买|直接购买|在线购买|购买(?:本品|商品)|加入购物车|立即下单|立即抢购|立即订购|立即预订|立即选购|加入购物袋|加购|add to (?:cart|bag)|buy now|カート/i.test(text), '购买链接未见对应型号或下单入口');
      if (link.market === '中国大陆') ensure(/中国大陆|人民币|CNY|RMB|[¥￥]\s*\d|\d\s*元/i.test(text) && /购买|购物|下单|选购|加购|订购|抢购|预订/.test(text), '购买链接无法确认大陆市场');
    }
  } else {
    const eventPage = await page(x.eventSourceUrl);
    await page(x.sourceUrl);
    const localizedDemo=/시연회.{0,35}(?:개최했다|열었다|마쳤다)|시연했다|(?:Live-Demo|Produktpräsentation).{0,45}(?:fand statt|wurde gezeigt)|(?:präsentierte|zeigte).{0,60}(?:Live-Demo|Produktpräsentation)|デモ動画を公開しました|公開デモを実施しました|presented a live demonstration/i;
    const planned=/개최 예정|열릴 예정|wird .{0,50}(?:präsentieren|stattfinden)|公開予定|開催予告|will (?:launch|present)|upcoming (?:keynote|launch event)/i;
    const intro=eventPage.text.slice(0,300);
    if(/^https:\/\/github\.com\/[^?#]+\/releases\/tag\//i.test(x.sourceUrl)){
      const {checkOpenDemo}=await import('./open-demo.mjs');
      const result=await checkOpenDemo(x,page,undefined,async url=>{
        // Player pages never count as articles. These signals are usable only
        // with the matching tag, films and independent proof in checkOpenDemo.
        const r=await read(url);
        if(r?.result==='too-short'&&r.status===200&&r.finalUrl===url&&
          r.signals?.player===true&&r.signals?.clips?.length>=1&&r.signals.clips.length<=6&&x.video?.url===url)return r.signals;
        return page(url);
      });
      if(['captioned-player','walkthrough-set','direct-film'].includes(result?.type)&&result.url===x.video?.url)return;
    }else ensure((event.test(eventPage.text)||localizedDemo.test(eventPage.text)||publishedDemo.test(eventPage.text)||
      completedShowcase(eventPage.text)||await interactiveLaunch(x,eventPage,page)) &&
      !future.test(intro)&&!planned.test(intro)&&!preview.test(intro), '原文未核实已举行的技术发布会或演示');
    if (x.video) {
      const video = await page(x.video.url);
      ensure(video.player && (videoKey(x.video.url) === videoKey(x.eventSourceUrl) ||
        eventPage.links?.some(link=>videoKey(link) === videoKey(x.video.url))), '发布会原文未指向已核验的视频播放器');
    }
  }
}
