// Read only exact public URLs. Never forward a search link, user query,
// arbitrary host, redirect, account page, or an access restriction to a provider.
import {requestPublic,metadata} from './fetch-cover.mjs';
import {pageProduct,readOffer,signalsFor,dfAvailability} from './editorial-policy.mjs';
import {brandStore,catalogueDetail,shopImage} from './brand-catalogue.mjs';

const shops=[
  [/^https:\/\/www\.mi\.com\/shop\/buy\/detail\?product_id=(?:25988|26029)$/,'xiaomi'],
  [/^https:\/\/www\.dfrobot\.com\.cn\/goods-\d{2,9}\.html$/,'dfrobot'],
  [/^https:\/\/www\.waveshare\.net\/shop\/[\w.()+-]{2,105}\.htm$/,'waveshare'],
  [/^https:\/\/www\.garmin\.com\.cn\/products\/[\w-]+\/[\w-]+\/$/,'garmin'],
  [/^https:\/\/item\.lenovo\.com\.cn\/product\/\d{4,15}\.html$/,'lenovo'],
  [/^https:\/\/www\.switch-science\.com\/products\/\d{3,10}$/,'switch-science'],
];
const news=/^https:\/\/(?:www\.pudurobotics\.com\/en\/news\/[a-z0-9-]{3,160}|www\.huaweicloud\.com\/news\/20\d\d\/\d{12,20}\.html|geoshake\.org\/geoshake-t1-pro|news\.mydrivers\.com\/\d+\/\d+\/\d+\.htm|www\.ithome\.com\/\d+\/\d+\/\d+\.htm|www\.aboutamazon\.com\/news\/devices\/[\w-]+|prtimes\.jp\/main\/html\/rd\/p\/\d+\.\d+\.html|www\.(?:cnx-software|gizmochina)\.com\/20\d\d\/\d\d\/\d\d\/[\w-]+\/|www\.lg\.com\/global\/newsroom\/news\/[\w-]+\/[\w-]+\/|www\.garmin\.com\.cn\/news\/garmin\/[\w-]+\/|www\.aqara\.com\/en\/[\w-]+\/)$/;
// Explicitly associated brand pages with separately verified paths. No fuzzy
// slug generation. If the page model changes, the old association is unusable.
const matching=new Map([
  ['https://www.garmin.com.cn/news/garmin/garmin-descent-x10/','https://www.garmin.com.cn/products/wearables/descent-x10/'],
  ['https://www.garmin.com.cn/news/garmin/garmin-edge-explore3/','https://www.garmin.com.cn/products/sports-recreation/edge-explore-3/']
]);
// Verified direct links, never a derived URL from a SKU. Compare the on-page
// SKU and amount with the product metadata. An overseas quote is never CNY.
const foreign=new Map([
  ['https://www.dfrobot.com.cn/goods-4361.html',{sku:'DFR1283',url:'https://www.dfrobot.com/product-3152.html'}],
  ['https://www.dfrobot.com.cn/goods-4346.html',{sku:'SEN0670',url:'https://www.dfrobot.com/product-3135.html'}],
  ['https://www.dfrobot.com.cn/goods-4356.html',{sku:'DFR1303',url:'https://www.dfrobot.com/product-3154.html'}]
]);
const catalogueByUrl=new Map([...foreign.values()].map(x=>[x.url,x.sku]));
function internationalItem(url,title,html,nodes){
  const sku=catalogueByUrl.get(url);
  const items=nodes.filter(x=>x['@type']==='Product');
  const item=items[0];
  if(items.length!==1||item.sku!==sku||item.brand?.name!=='DFRobot'||!item.name)return;
  const pair=html.match(/<div\b[^>]*class=["']product-prices[^"']*["'][^>]*>([\s\S]{1,600}?)<\/div>\s*<div\b[^>]*class=["']product-sku["'][^>]*>SKU:\s*([a-z0-9]+)\s*<\/div>/i);
  if(pair?.[2]!==sku)return;
  const amount=label(visible(pair[1])).match(/^\$\s*(\d+(?:\.\d{1,2})?)$/);
  const description=label(item.description).slice(0,1200);
  const result={title,model:label(item.name).slice(0,117),sku,articleDate:null,features:functionality(description),
    specs:measurements(description),specPairs:namedSpecs(html,'international'),image:null,market:'国际站'};
  const offer=item.offers;
  if(amount&&validMoney(+amount[1])&&offer?.['@type']==='Offer'&&offer.url===url&&offer.priceCurrency==='USD'&&
    offer.availability==='https://schema.org/InStock'&&Number(offer.price)===+amount[1]){
    result.price={value:+amount[1],currency:'USD',basis:'国际站同货号标价'};
  }
  // A document date can disprove novelty but cannot establish a launch date.
  const demo=nodes.find(x=>x['@type']==='VideoObject'&&compact(x.name)===compact(item.name));
  if(demo&&date(demo.uploadDate))result.documentDate=date(demo.uploadDate);
  return result;
}
const storeOf=url=>shops.find(([pattern])=>pattern.test(url))?.[1];
export function productTarget(url){
  if(typeof url!=='string'||url.length>300||/[\s\\]/.test(url))return;
  if((storeOf(url)||brandStore(url)||catalogueByUrl.has(url)||news.test(url))&&new URL(url).href===url)return url;
}
export const shopForArticle=url=>matching.get(url)||foreign.get(url)?.url;
const label=s=>String(s??'').normalize('NFKC').replace(/&amp;/g,'&').replace(/&nbsp;|&#160;/gi,' ')
  .replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/[\p{C}<>]/gu,' ').replace(/\s+/g,' ').trim();
const compact=s=>label(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const validMoney=n=>Number.isFinite(n)&&n>=0.01&&n<10_000_000&&Math.round(n*100)/100===n;
const visible=html=>html.replace(/<!--[\s\S]*?-->|<(script|style|nav|footer|header|noscript|template|svg|textarea|form)\b[^>]*>[\s\S]*?<\/\1\s*>/ig,' ')
  .split(/相关推荐|相关商品|猜你喜欢|热门推荐|You may also like|Customers also bought/i,1)[0]
  .replace(/<[^>]*>/g,' ');
const challenge=/captcha|access denied|request blocked|just a moment|verify you are human|人机验证|登录后查看|安全验证|访问受限|ページが見つかりません/i;
const distinct=a=>[...new Set(a)];
const date=s=>{
  if(!/^\d{4}-\d\d-\d\d/.test(s))return null;
  const day=s.slice(0,10);
  if(!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day)return null;
  if(!/(?:Z|[+-]\d\d:\d\d)$/.test(s))return day;
  return Number.isFinite(Date.parse(s))?new Date(Date.parse(s)+28800000).toISOString().slice(0,10):null;
};
function measurements(raw){
  const text=label(raw.replace(/https?:\/\/[^\s)]+/g,' ').replace(/\b(?:copyright|all rights reserved)\b.*/i,' ')).slice(0,42000);
  const re=/(?<![\w.])[-−]?\d+(?:\.\d+)?\s*(?:[x×*]\s*\d+(?:\.\d+)?\s*){0,2}(?:英寸|毫米|厘米|米(?!国)|千克|毫安时|小时|分钟|像素|克|毫秒|摄氏度|インチ|時間|分間|(?:mah|wh|mpa|kpa|ghz|mhz|khz|hz|mb|gb|tb|mm|cm|kg|g|mp|tops|fps|ms|lux|w|v|dpi|bits?|inches|hours?|minutes?)(?![a-z])|°C)/gi;
  return distinct([...text.matchAll(re)].filter(m=>!/^\d+G$/.test(m[0])&&
    !/[￥¥$]|原价|运费/.test(text.slice(Math.max(0,m.index-3),m.index))&&
    !/^(?:内|之内|送达|发货|退换|送货|退货)/.test(text.slice(m.index+m[0].length)))
    .map(m=>m[0].replace(/\s+/g,''))).slice(0,12);
}
function functionality(text){
  const hints=[
    ['动作感知',/姿(?:态|势)识别|手势识别|gesture recognition|ジェスチャー/i],
    ['人脸识别',/人脸识别|活体人脸检测|顔認識|face (?:detection and )?recognition/i],
    ['语音识别',/语音识别|音声認識|speech recognition/i],
    ['唤醒词',/custom wake words?/i],
    ['触控交互',/capacitive touch|multi-touch|touchscreen/i],
    ['气压测量',/barometric pressure sensor/i],
    ['温湿度测量',/temperature and humidity sensor/i],
    ['蓝牙网关',/bluetooth-to-wi-fi gateway/i],
    ['自动记录',/自动记录|自動記録|automatically records?/i],
    ['深度测量',/深度传感|深度感知|测量深度|depth sensor/i],
    ['本地推理',/本地推理|端侧推理|on-device inference/i],
    ['环境感应',/环境光传感|温湿度|环境监测|occupancy sensor/i],
    ['助力控制',/自适应助力|步态识别|步态检测|步态感知|动态匹配助力|gait detection/i],
    ['地形感知',/all-terrain perception|地形感知/i],
    ['仿生操作',/biomimetic manipulation|仿生操作/i],
    ['语音控制',/语音控制|voice control/i],
    ['离线识别',/离线.{0,12}识别|オフライン.{0,14}認識|offline recognition/i],
    ['眼动追踪',/eye tracking|眼动追踪/i],
    ['差动控制',/差動制御|差动控制/i],
    ['智能家居控制',/全屋控制|家居联动|智能家居自动化|smart home control/i],
    ['多传感器融合',/sensor fusion|多传感器融合/i],
    ['掌静脉识别',/掌静脉|静脉掌纹|手のひら静脈|palm vein/i],
    ['无线连接',/蓝牙|bluetooth|wi-?fi/i]
  ];
  return hints.filter(([,pattern])=>pattern.test(text)).map(([name])=>name);
}
// Keep names and values together, including ranges and conditions. Read only
// the dedicated technical section of a matched SKU, never a comparison table,
// an accessory, a marketing paragraph or a number found in another document.
const specPriority=[
  '手部关键点','人体骨架关键点','固定手势识别类型','手势有效识别距离','姿势有效识别距离','手势识别帧率','骨架识别帧率',
  'Hand Keypoints','Human Skeleton Keypoints','Fixed Gesture Types','Custom Gesture Capacity','Custom Pose Capacity',
  'AI性能','AI Performance','处理器','Processor','SoC','CPU','MCU','GPU','内存','Memory','Flash','PSRAM','RAM','存储','Storage',
  'Temperature and Humidity Sensor','Barometric Pressure Sensor','Temperature Measurement Range','Temperature Accuracy',
  'Humidity Measurement Range','Humidity Accuracy','Pressure Measurement Range','Pressure Accuracy',
  'LCD Screen','Display','显示','Color IPS Resolution','Ethernet','IMU','6-Axis IMU','Wi-Fi','Speaker','Microphone',
  '供电电压','Supply Voltage','工作电流','Operating Current','Power supply','Power consumption','Ambient working temperature',
  '通讯方式','通讯接口','Communication','冷启动识别速度','识别距离','存储容量','人脸识别角度','录入距离','工作温度范围',
  'Operating temperature range','Product Size','Product Weight','Size (HxWxD)','Weight','Dimensions','PCB尺寸','尺寸','重量(整机)'
];
const specNames=new Map(specPriority.map(s=>[s.toLowerCase(),s]));
function namedSpecs(html,kind,model){
  const clean=html.replace(/<!--[\s\S]*?-->|<(script|style|template|noscript|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ');
  const found=new Map();
  function add(name,raw){
    const key=specNames.get(label(name).replace(/:$/,'').trim().toLowerCase());
    if(!key)return;
    const value=String(raw).replace(/&nbsp;|&#160;/gi,' ').replace(/&quot;/g,'"').replace(/&amp;/g,'&')
      .replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/\s+/gu,' ').trim();
    if(found.has(key)||!value||value.length>140||/[\p{C}|\x60\\[\]]|https?:|www\.|[\w.-]+@[\w.-]+\.[a-z]{2,}|<[^>]+>|&(?:#\d+|\w+);|^(?:-|n\/a|unknown)$/iu.test(value))
      found.set(key,null);
    else found.set(key,value);
  }
  if(kind==='cn'||kind==='international'){
    const header=kind==='cn'?/<h3>\s*(?:<strong>)?\s*技术规格\s*(?:<\/strong>)?\s*<\/h3>/ig:
      /<h4>\s*Specification\s*<\/h4>/ig;
    const areas=clean.split(header);
    if(areas.length!==2)return [];
    const body=areas[1].slice(0,16000).split(/<h[1-6]\b|<\/section>|<\/article>/i,1)[0];
    for(const m of body.matchAll(/<li>\s*([^<:：]{1,50})[:：]\s*([^<]{1,200})<\/li>/ig))add(m[1],m[2]);
  }else{
    const headers=[...clean.matchAll(/<h2\b[^>]{0,160}?\sid=["']([\w-]*specifications)["'][^>]{0,100}>\s*(?:<span><\/span>)?\s*Specifications\s*<\/h2>/ig)];
    if(headers.length!==1)return [];
    const h=headers[0],m5=kind==='M5Stack-Store';
    if(m5?h[1]!=='specifications':compact(h[1])!==compact(model+' Specifications'))return [];
    const area=clean.slice(h.index+h[0].length,h.index+h[0].length+25000);
    const table=area.match(/^\s*<div class="(?:table-container|kb-tablewrap)">\s*<table\b[^>]*>([\s\S]*?)<\/table>/i)?.[1];
    if(!table||/<table\b/i.test(table))return [];
    const rows=[...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/ig)];
    const titles=rows.shift()?.[1].replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
    if(titles!==(m5?'Specification Parameter':'Quantity Value'))return [];
    for(const [,row] of rows){
      if(/(?:rowspan|colspan|<th\b|<a\b|<img\b)/i.test(row))continue;
      const cells=[...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/ig)].map(m=>m[1].replace(/<\/?(?:p|strong|span|br|b|em)\b[^>]*>/gi,' '));
      if(cells.length===2&&!cells.some(c=>/[<>]/.test(c)))add(...cells);
    }
  }
  return specPriority.filter(k=>found.get(k)).slice(0,8).map(k=>({label:k,value:found.get(k)}));
}

function jsonItems(html){
  const nodes=[];
  for(const block of html.matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
    if(block[1].length>128000)continue;
    try{
      const parsed=JSON.parse(block[1]);
      const arr=Array.isArray(parsed)?parsed:Array.isArray(parsed?.['@graph'])?parsed['@graph']:[parsed];
      for(const item of arr.slice(0,25))if(item?.['@type'])nodes.push(item);
    }catch{}
  }
  return nodes;
}
function checkedImage(raw,url){
  if(!raw||raw.length>450)return;
  try{
    if(brandStore(url)||storeOf(url)==='switch-science')return shopImage(raw,url);
    const u=new URL(raw,url);
    if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||
      !/(^|\.)(dfrobot\.com\.cn|waveshare\.net|garmin\.com\.cn|lg\.com|lefile\.cn|shopify\.com|aboutamazon\.com|ithome\.com|prtimes\.jp|geoshake\.org|prcdn\.freetls\.fastly\.net|gizmochina\.com|cnx-software\.com|aqara\.com|cdn\.pudutech\.com)$/i.test(u.hostname)||
      /\/(?:logo|default|favicon)[./_-]/i.test(u.pathname))return;
    if([...u.searchParams.keys()].some(k=>!/^(?:v|width|height|fit|format|auto|q|imageView2\/[\dwh/]+|x-bce-process)$/i.test(k)))return;
    if(/token|signature|session|secret|password|authorization|@/i.test(u.href))return;
    return u.href;
  }catch{}
}
function imageLink(html,url){
  const img=html.match(/<img\b[^>]{0,1100}\b(?:id=["']img_url["']|class=["']cloudzoom["'])[^>]*>/i)?.[0];
  const fallback=img?.match(/\ssrc=["']([^"']+)["']/i)?.[1]||html.match(/<img\b[^>]*\bdata-original=["'](https:\/\/img\.ithome\.com\/newsuploadfiles\/[^"']+)["']/i)?.[1];
  for(const raw of [...metadata(html,url),fallback]){
    const value=checkedImage(raw,url);
    if(value)return value;
  }
  return null;
}

// Only sample the response headers of selected public images. This neither
// checks the image content nor grants a license. Never log the response body.
export async function reviewImages(groups,pages,head){
  if(!head)return;
  const seen=new Set(),jobs=[];
  const candidates=new Set(groups.filter(g=>['verify','other','undated'].includes(g.queue)).flatMap(g=>g.targets));
  for(const p of pages){
    if(jobs.length===3)break;
    const src=p.native?.image;
    if(!src||(!candidates.has(p.url)&&!(p.listing?.kind==='brand'&&p.native.price))||p.status!=='ok'||p.imageCheck||p.native?.conflict||checkedImage(src,p.url)!==src)continue;
    const host=new URL(src).hostname;
    if(seen.has(host))continue;
    seen.add(host);
    jobs.push((async()=>{
      try{
        const r=await head(src,'image',{method:'HEAD',signal:AbortSignal.timeout(8500)});
        const mime=(r.headers?.['content-type']||'').split(';')[0].trim().toLowerCase();
        const bytes=Number(r.headers?.['content-length']||0);
        const ok=r.status===200&&r.url===src&&/^image\/(?:jpeg|png|gif|webp|avif)$/.test(mime)&&bytes>=10000&&bytes<=12582912;
        p.imageCheck=ok?{status:'headers-ok',mime,bytes}:{status:'unconfirmed'};
      }catch{p.imageCheck={status:'unconfirmed'}}
    })());
  }
  await Promise.all(jobs);
}

// Read the publisher's JSON embedded on the public news page. Ignore redirects,
// partner links and arbitrary URLs embedded in article bodies.
export function puduContent(html){
  const raw=html.match(/<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*\btype=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/i)?.[1];
  if(!raw||raw.length>1200000)return;
  try{return JSON.parse(raw)?.props?.pageProps}catch{return}
}

function puduArticle(html,url,title){
  const data=puduContent(html)?.data;
  if(!data||!data.docId||data.isOutUrl!==false||data.outUrl||data.jumpUrl!=='/news/'+data.docId||
     url!=='https://www.pudurobotics.com/en'+data.jumpUrl||!data.title||compact(data.title)!==compact(title)||
     !date(data.date)||typeof data.content!=='string')return;
  const detail=label(visible(data.content)).slice(0,55000);
  if(detail.length<100)return;
  const d9=/upgraded PUDU D9\b/i.test(title);
  const subject=d9?detail.match(/the upgraded PUDU D9 is\b[\s\S]*?(?=Besides showcasing|PUDU D5:|$)/i)?.[0]||'':detail;
  const result={title,articleDate:date(data.date),features:functionality(subject),specs:measurements(subject),
    image:/^https:\/\/cdn\.pudutech\.com\/[\w./-]+\.(?:png|jpe?g|webp)$/i.test(data.mediaUrl)?data.mediaUrl:null};
  const dateline=detail.match(/,\s*([A-Z][a-z]+ \d{1,2}, 20\d\d)\s*[-–—].{0,155}today unveiled its upgraded\b/i);
  if(dateline&&d9){
    const eventMs=Date.parse(dateline[1]+' UTC'),lag=Date.parse(result.articleDate)-eventMs;
    if(lag>=0&&lag<=7*86400000)result.eventHint={type:'厂商展示升级款',on:new Date(eventMs).toISOString().slice(0,10)};
  }
  return result;
}

// These public product IDs are models, not regional inventory or variant IDs.
const miModels=new Map([['25988','小米 AI 眼镜 Pro'],['26029','Xiaomi 智能音箱 2 Pro']]);
function miListing(html,url,title){
  const productId=new URL(url).searchParams.get('product_id');
  const model=miModels.get(productId);
  const matches=[...html.matchAll(/"product_info"\s*:\s*(\{[^{}]{1,1000}\})/g)];
  if(!model||matches.length!==1||compact(title)!==compact(model+'立即购买-小米商城'))return;
  let info;
  try{info=JSON.parse(matches[0][1])}catch{return}
  if(info?.product_id!==productId||compact(info.name)!==compact(model)||info.is_enable!==true)return;
  const result={title,model,productId,specs:[],features:[],image:null,articleDate:null};
  if(info.is_multi_price===false&&/^\d{1,7}(?:\.\d{1,2})?$/.test(info.price)&&validMoney(+info.price))
    result.reportedPrices=[{currency:'CNY',value:+info.price,basis:'商城目录标价，规格库存待核'}];
  return result;
}

// Explicit sales language only. Never use an article timestamp or a platform
// “last updated” date to infer availability, even if the listed day has passed.
function salesDates(text){
  return distinct([...text.matchAll(/\b(20\d\d)年\s*(\d{1,2})月\s*(\d{1,2})日\s*(?:\([日月火水木金土](?:・祝)?\))?\s*(?:より|から|起|に|正式|国内で|全国で|\s){0,5}(?:発売|販売(?:を)?開始|开售|发售|上市)/g)]
    .map(m=>date(m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0'))).filter(Boolean)).sort().slice(0,6);
}

export async function nativeFields(url,html,listing,get){
  const store=storeOf(url);
  const title=label(html.match(/<title\b[^>]*>([^<>]{1,500})<\/title>/i)?.[1]).slice(0,175);
  if(!title||challenge.test(title+' '+html.slice(0,600))||/^(?:404|forbidden|error|sign in|login|not found)\b/i.test(title))return;
  if(store==='xiaomi')return miListing(html,url,title);
  if(url.startsWith('https://www.pudurobotics.com/en/news/'))return puduArticle(html,url,title);
  const it=url.startsWith('https://www.ithome.com/'),drivers=url.startsWith('https://news.mydrivers.com/');
  const articlePart=it?
    html.split(/<div\b[^>]*\bid=["']paragraph["'][^>]*>/i)[1]
      ?.replace(/<div\b[^>]*class=["']tougao-user["'][^>]*>[\s\S]*?<\/div\s*>|<dir\b[^>]*>[\s\S]*?<\/dir\s*>/ig,' ')
      .split(/<p\b[^>]*class=["']ad-tips|<div\b[^>]*class=["']newserror|<\/div\s*>/i)[0]:
    drivers?html.match(/<div\b[^>]*class=["']news_info["'][^>]*>([\s\S]*?)<\/div\s*>/i)?.[1]:null;
  if((it||drivers)&&!articlePart?.trim())return;
  const post=url.startsWith('https://www.gizmochina.com/')?
    html.split(/<div\b[^>]*class=["']td-post-content[ "'\x09][^>]*>/i)[1]?.split(/<div\b[^>]*class=["']td-post-(?:source|next|related)/i)[0]:null;
  const press=url.startsWith('https://prtimes.jp/')?
    html.match(/<article\b[^>]*id=["']js-heatmap-subject-area["'][^>]*>([\s\S]*?)<\/article>/i)?.[1]:null;
  const plain=label(visible(articlePart||post||press||html)).slice(0,60000);
  if(plain.length<60)return;
  const nodes=jsonItems(html);
  if(brandStore(url)){
    const item=catalogueDetail(url,title,nodes,html,listing,plain);
    if(!item)return;
    return {...item.result,title,features:functionality(item.facts),specs:measurements(item.parameters),
      specPairs:item.result.conflict?[]:namedSpecs(html,brandStore(url).vendor,item.result.model),
      image:checkedImage(item.image,url)||null};
  }
  if(catalogueByUrl.has(url))return internationalItem(url,title,html,nodes);
  const article=nodes.find(n=>['Article','NewsArticle','BlogPosting'].includes(n['@type']));
  const stamp=drivers?html.match(/class=["']news_bt1_left["'][^>]*>\s*(20\d\d-\d\d-\d\d)\s+\d\d:\d\d:\d\d/i)?.[1]:
    html.match(/class=["']news-detail-date["'][^>]*>[\s\S]{0,80}?<span>(20\d\d-\d\d-\d\d)<\/span>/i)?.[1]||
    article?.datePublished||html.match(/<meta\b[^>]*property=["']article:published_time["'][^>]*content=["']([^"']+)["']/i)?.[1]||
    html.match(/id=["']pubtime_baidu["']>\s*(\d{4}\/\d\d\/\d\d)/)?.[1]?.replaceAll('/','-');
  let detail=plain;
  if(store==='dfrobot')detail=plain.split(/(?:用户评价|产品描述)\s*简介\s*/)[1]?.split(/浏览历史|售后服务|常见问题|更多商品/)[0]||'';
  if(store==='lenovo')detail='';
  if(store==='waveshare')detail=plain.split('产品参数').at(-1).split(/配置清单|常见问题|保修期/)[0];
  if(store==='switch-science')detail=plain.split('ステータス').at(-1).split(/商品レビュー|関連商品/)[0];
  const result={title,articleDate:store?null:date(stamp),specs:measurements(detail),features:functionality(detail),image:imageLink(html,url)};
  if(!store){
    // Never treat an announcement or media price as a live store offer.
    if(url.startsWith('https://prtimes.jp/'))result.salesDates=salesDates(plain);
    const headline=url.startsWith('https://www.huaweicloud.com/news/');
    if(headline&&result.articleDate){
      const stamp=plain.match(/(?:中国,|中国，)[^,，]{1,8}[,，](20\d\d)年(\d{1,2})月(\d{1,2})日\]\s*今天[,，]/);
      if(stamp&&stamp[1]+'-'+stamp[2].padStart(2,'0')+'-'+stamp[3].padStart(2,'0')===result.articleDate&&
        /联合发布.{0,90}硬件“[^”]{2,26}”在发布会上亮相/.test(plain))
        result.eventHint={type:'厂商宣布亮相',on:result.articleDate};
    }
    if(it||drivers||matching.has(url)){
      const prices=[];
      for(const match of plain.matchAll(/(官方建议零售价|建议零售价|到手价|定价|首发价|预售价|零售价|售价)\s*(?:为|是|:)?\s*(\d{1,3}(?:,\d{3})+|\d{2,7})(?:\.(\d{1,2}))?\s*元(?!起)/g)){
        const value=Number(match[2].replaceAll(',','')+'.'+(match[3]||'0'));
        const segment=plain.slice(Math.max(0,match.index-65),match.index);
        const variant=matching.has(url)?segment.match(/\b(Edge Explore 3(?: Plus)?|Descent X10)\s*(?:GPS\s*)?智能(?:碳骑迹码表|专业潜水电脑)[^,，。]{0,15}$/i)?.[1]:null;
        if(validMoney(value)&&!prices.some(x=>x.value===value&&x.basis===match[1]&&x.variant===(variant||undefined)))
          prices.push({value,currency:'CNY',basis:match[1],...(variant?{variant}:{})});
      }
      if(prices.length&&prices.length<=4)result.reportedPrices=prices;
      if(result.articleDate&&/今[日天](?:正式)?(?:现货)?开售/.test(plain))
        result.eventHint={type:'媒体报道开售',on:result.articleDate};
      const held=plain.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*日[,，][^。]{1,36}新品发布会[^。]{0,40}举行/);
      if(held&&result.articleDate&&/优龙机器人发布如影系列/.test(title)){
        const on=date(result.articleDate.slice(0,5)+held[1].padStart(2,'0')+'-'+held[2].padStart(2,'0'));
        const lag=Date.parse(result.articleDate)-Date.parse(on);
        if(on&&lag>=0&&lag<=7*86400000)result.eventHint={type:'媒体报道发布会',on};
      }
    }
    if(url.startsWith('https://www.gizmochina.com/')&&/^Baseus launches 200W\b/i.test(title)){
      const price=plain.match(/charging station in China, the EnerGeek Pro GD31\s*(?:\([^)]{1,90}\))?, priced at (\d{2,5}) yuan\b/i);
      if(price&&validMoney(+price[1]))result.reportedPrices=[{value:+price[1],currency:'CNY',basis:'媒体报道大陆标价'}];
    }
    if(url.startsWith('https://www.gizmochina.com/')&&/^Xiaomi (?:AI Glasses|Smart Speaker 2) Pro launches\b/i.test(title)){
      const price=plain.match(/Xiaomi (AI Glasses|Smart Speaker 2) Pro (?:retails|is priced) at (\d{1,3}(?:,\d{3})+|\d{2,6}) yuan\b/i);
      if(price&&title.includes(price[1])&&validMoney(+price[2].replaceAll(',','')))
        result.reportedPrices=[{value:+price[2].replaceAll(',',''),currency:'CNY',basis:'媒体报道大陆标价'}];
    }
    if(url==='https://geoshake.org/geoshake-t1-pro'){
      const products=nodes.filter(x=>x['@type']==='Product');
      const item=products[0],offer=item?.offers;
      if(products.length!==1||item?.name!=='GeoShake T1 Pro'||item.brand?.name!=='GeoShake'||
         offer?.url!==url||offer['@type']!=='Offer'||offer.priceCurrency!=='USD')return;
      result.model=item.name;
      const value=Number(offer.price);
      if(offer.availability==='https://schema.org/PreOrder'&&validMoney(value)&&
        plain.includes('Pre-order for $'+value+' ')){
        const regular=Number(plain.match(/Regular price \$(\d+)\./i)?.[1]);
        result.reportedPrices=[{value,currency:'USD',basis:'海外预售价'}];
        if(validMoney(regular)&&regular>value)result.reportedPrices.push({value:regular,currency:'USD',basis:'海外常规定价'});
        result.eventHint={type:'厂商预售',on:null};
      }
    }
    return result;
  }
  if(store==='garmin'){
    const product=pageProduct(url,html);
    if(!product||!compact(product.model).includes(compact(url.split('/').at(-2))))return;
    Object.assign(result,product);
    let offer;
    try{offer=await readOffer(url,html,async endpoint=>{
      const r=await get(endpoint.href);
      if(r.url===endpoint.href)return r;
    })}catch{}
    if(offer)result.price={value:offer.value,currency:'CNY',basis:'官方同料号在售报价',observedOn:offer.observedOn};
    else result.priceCheck='unverified';
  }else if(store==='dfrobot'){
    const name=label(html.match(/<h1\b[^>]*>([^<]{3,150})<\/h1>/i)?.[1]);
    const sku=html.match(/>货号<\/div>\s*<div\s+class=["']content2["']>\s*([A-Za-z0-9_-]{3,25})\s*<\/div>/)?.[1];
    const photo=html.match(/<img\b[^>]*\bid=["']img_url["'][^>]*\balt=["']([^"']+)["']/i)?.[1];
    const hint=html.match(/<meta\b[^>]*name=["']keywords["'][^>]*content=["']([^"']+)["']/i)?.[1]?.match(/\b(?:DFR|SEN)\d{4,6}\b/i)?.[0];
    const modelPrefix=name.match(/^[a-z]{2,10}\s*[a-z]{0,4}\d{2,5}[a-z]*/i)?.[0];
    const matched=sku&&modelPrefix&&compact(title).startsWith(compact(modelPrefix))&&
      compact(photo)===compact(name)&&html.includes('alt="'+sku+'-');
    if(!name||(!compact(title).includes(compact(name))&&!matched))return;
    if(hint&&sku&&hint.toUpperCase()!==sku.toUpperCase())result.conflict=true;
    result.model=name;
    if(sku)result.sku=sku;
    const prices=[...html.matchAll(/id=["']ECS_SHOPPRICE["']\s*>\s*[¥￥]\s*(\d+(?:\.\d{1,2})?)\s*</gi)];
    const stock=dfAvailability(html);
    result.availability=stock.availability;
    if(!result.conflict&&sku&&prices.length===1&&validMoney(+prices[0][1])){
      const quote={value:+prices[0][1],currency:'CNY',basis:'商品页标价'};
      if(stock.availability==='in-stock'&&stock.value===quote.value)result.price=quote;
      else result.reportedPrices=[{...quote,basis:stock.availability==='out-of-stock'?'商城标价（缺货）':'商城标价（库存待核）'}];
    }
  }else if(store==='switch-science'){
    const products=nodes.filter(x=>x['@type']==='Product');
    const p=products[0];
    if(products.length!==1||!p.name||!compact(title).includes(compact(p.name))||String(p.sku)!==url.split('/').at(-1))return;
    result.model=label(p.name).slice(0,115);
    result.sku=String(p.sku);
    result.image=checkedImage(p.image,url)||result.image||null;
    const supplier=plain.match(/商品コード\s*:\s*([A-Z0-9][A-Z0-9_-]{2,35})\b/i)?.[1];
    if(supplier)result.supplierSku=supplier;
    const offer=p.offers;
    const empty=/在庫数\s*:\s*0(?!\d)|売り切れ/.test(plain.slice(0,plain.indexOf('ステータス')>0?plain.indexOf('ステータス'):2000));
    result.availability=empty||/^https?:\/\/schema\.org\/(?:OutOfStock|SoldOut|Discontinued)$/.test(offer?.availability)?'out-of-stock':
      /^https?:\/\/schema\.org\/InStock$/.test(offer?.availability)?'in-stock':'unverified';
    if(offer?.['@type']==='Offer'&&offer.priceCurrency==='JPY'&&validMoney(Number(offer.price))&&
      (offer.url===url||String(offer.url).split('?')[0]===url&&/\?variant=\d+$/.test(offer.url))){
      const quote={value:Number(offer.price),currency:'JPY',basis:'日本店标价'};
      if(result.availability==='in-stock')result.price=quote;
      else{
        const variant=result.model.match(/[（(]([左右]手)[）)]$/)?.[1];
        result.reportedPrices=[{...quote,basis:result.availability==='out-of-stock'?'日本店标价（缺货）':'日本店标价（库存待核）',
          ...(variant?{variant}:{})}];
      }
    }
  }else if(store==='waveshare'){
    const variant=signalsFor(html,plain,url).variant;
    const model=plain.match(/型号\s*([a-z0-9 ._()+-]{2,96}?)\s*SKU\s*(\d{3,9})\s*品牌/i);
    if(variant){
      result.model=variant.model;result.sku=variant.sku;
      if(listing?.model===variant.model&&listing.kind==='catalogue')
        result.price={value:listing.value,currency:'CNY',basis:'目录与默认规格一致'};
    }else if(model&&compact(model[1])===compact(new URL(url).pathname.split('/').at(-1).slice(0,-4))){
      result.model=model[1];result.sku=model[2];
    }
  }else if(store==='lenovo'){
    if(url.endsWith('/1059036.html')&&!/来酷.*行者\s*one(?![a-z0-9]|\s*(?:pro|plus|max|mini|ultra|lite|\+))/i.test(title))return;
    result.model=title.split('_')[0];
    const sku=plain.match(/商品编号\s*[:：]\s*([A-Z0-9-]{7,25})\b/)?.[1];
    if(sku)result.sku=sku;
  }
  if(result.price&&listing&&result.price.currency==='CNY'&&result.price.value!==listing.value)
    result.conflict=true;
  if(store==='dfrobot'&&result.sku&&!result.conflict)result.specPairs=namedSpecs(html,'cn');
  return result;
}

// A pasted GitHub credential or a swapped pair must never leave this job.
// Empty strings are optional. null indicates a configured but rejected value.
export function providerKeys({FIRECRAWL_API_KEY,APIFY_TOKEN}){
  const check=(raw,pattern)=>{
    const key=String(raw??'').trim();
    return !key||pattern.test(key)?key:null;
  };
  return {firecrawl:check(FIRECRAWL_API_KEY,/^fc-[a-zA-Z0-9_-]{18,155}$/),
    apify:check(APIFY_TOKEN,/^apify_api_[a-zA-Z0-9_-]{20,140}$/)};
}

const endpoints={
  firecrawl:'https://api.firecrawl.dev/v2/scrape',
  apify:'https://web-fetch.apify.actor/'
};
const currencyOf=url=>storeOf(url)==='switch-science'?'JPY':'CNY';
const firecrawlBody=url=>({
  url,formats:['markdown'],onlyMainContent:false,proxy:'basic',maxAge:0,skipTlsVerification:false,
  location:currencyOf(url)==='JPY'?{country:'JP',languages:['ja-JP']}:{country:'CN',languages:['zh-CN']}
});

function destination(provider,reply){
  const fire=provider==='firecrawl';
  const data=fire?reply?.data:reply;
  return {data,status:fire?data?.metadata?.statusCode:data?.fetch?.httpStatusCode,
    final:fire?data?.metadata?.url:data?.fetch?.loadedUrl};
}

export function supplement(provider,page,reply){
  const {url,native}=page;
  if(!storeOf(url)||productTarget(url)!==url||!native?.model)return {status:'out-of-scope'};
  const fire=provider==='firecrawl';
  const {data,status,final}=destination(provider,reply);
  if((fire&&reply?.success!==true)||status!==200||final!==url)return {status:'unverified-destination'};
  const title=data?.metadata?.title,md=data?.markdown;
  if(typeof md!=='string'||typeof title!=='string'||challenge.test(title+' '+md.slice(0,300)))return {status:'unavailable'};
  if(!compact(native.model)||compact(native.title)!==compact(title)||!compact(md).includes(compact(native.model)))
    return {status:'model-mismatch'};
  if(storeOf(url)==='xiaomi'){
    const id=new URL(url).searchParams.get('product_id');
    if(native.productId!==id||miModels.get(id)!==native.model||!md.includes('https://www.mi.com/shop/comment/'+id+'.html'))
      return {status:'model-mismatch'};
    if(fire)return {status:'no-new-specs',specs:[]};
    const parts=md.split('## '+native.model);
    if(parts.length===1)return {status:'unavailable'};
    const detail=parts.at(-1).split('小米自营')[1];
    if(!detail)return {status:'no-price'};
    const text=label(detail).slice(0,500);
    const m=text.match(/^(\d{1,7}(?:\.\d\d)?)\s*元(?:\s*~{1,2}(\d{1,7}(?:\.\d\d)?)\s*元~{1,2})?/);
    const prices=distinct([m?.[1],m?.[2]].map(Number).filter(validMoney));
    const conditions=[['预约',/预约/],['缺货',/缺货|售罄|无货|下架/],['优惠',/优惠|补贴|折扣|满减/],
      ['多规格',/选择规格|选择颜色/],['多价',/元\s*~/]].filter(([,re])=>re.test(text)).map(([v])=>v);
    return {status:!prices.length?'no-price':prices.length>1||conditions.length?'conflict':'review',
      prices,currency:'CNY',conditions};
  }
  const start=md.indexOf(native.model);
  const region=(start<0?md:md.slice(start)).split(/相关推荐|关联商品|组合购买|更多推荐|猜你喜欢|看了又看|其他商品|相关商品|相关产品|関連商品|You may also like/i,1)[0]
    .replace(/!?\[[^\]]{0,280}\]\(https?:\/\/[^)]+\)/g,' ').slice(0,30000);
  if(native.sku&&!label(region).toLowerCase().split(/[^a-z0-9-]+/).includes(String(native.sku).toLowerCase()))return {status:'sku-unconfirmed'};
  if(fire){
    const clean=storeOf(url)==='lenovo'?region.match(/(?:商品参数|规格参数|技术规格)([\s\S]*?)(?:售后|商品评价|购买须知|$)/)?.[1]||'':
      region.split(/##\s*产品参数|##\s*技术规格/).at(-1);
    const specs=measurements(clean).filter(x=>!native.specs.some(y=>y.toLowerCase()===x.toLowerCase())).slice(0,8);
    const credits=data.metadata.creditsUsed;
    return {status:specs.length?'review':'no-new-specs',specs,
      ...(Number.isFinite(credits)&&credits>=0?{credits}:{})};
  }
  const text=label(region.replace(/[*_]/g,'').replace(/(\d)\s+\.(\d{2})(?!\d)/g,'$1.$2'));
  const currency=currencyOf(url);
  // Hints only, never choose between variants, a coupon and a list price.
  const money=currency==='JPY'?/(?:JPY|¥)\s*(\d[\d,]*(?:\.\d{1,2})?)(?![\d.,])/gi:
    /(?:商城价|商品价|售价|价格|现价|单价|市场价|原价|官方定价|销售价|到手价|人民币|CNY|RMB)\s*[:：]?\s*(?:¥|RMB|CNY|人民币)\s*(\d[\d,]*(?:\.\d{1,2})?)(?![\d.,])/gi;
  const prices=distinct([...text.matchAll(money)].map(m=>m[1]).filter(x=>/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(x))
    .map(x=>Number(x.replaceAll(',',''))).filter(validMoney)).slice(0,5);
  const ambiguous=prices.length>1||/待发布|待公布|预约|预售|缺货|售罄|无货|定金|下架|折后|券后|满减|优惠券|売り切れ|在庫切れ/i.test(text)||
    (currency==='CNY'&&page.listing&&prices.some(x=>page.listing.value!==x));
  return {status:!prices.length?'no-price':ambiguous?'conflict':'review',prices,currency};
}

async function ask(provider,key,page,post,signal){
  const url=page.url;
  if(!Object.hasOwn(endpoints,provider)||!key||!storeOf(url)||productTarget(url)!==url||page.status!=='ok')return {status:'skipped'};
  try{
    // Public URL and rendering options only. Authentication always travels in
    // the request header. Never add a token to a loggable URL.
    const apify=provider==='apify';
    const query=apify?'?'+new URLSearchParams({url,formats:'markdown',wait:'2500'}):'';
    const headers={Authorization:'Bearer '+key};
    if(!apify)headers['Content-Type']='application/json';
    const response=await post(endpoints[provider]+query,{method:apify?'GET':'POST',redirect:'error',headers,
      ...(apify?{}:{body:JSON.stringify(firecrawlBody(url))}),signal:AbortSignal.any([signal,AbortSignal.timeout(26000)])});
    // API HTTP status and the destination page status are independent. Keep
    // only bounded diagnostics, never the returned URL, error body or headers.
    const apiStatus=response.status;
    if(apiStatus!==200||response.redirected){
      await response.body?.cancel();
      return {apiStatus,status:[401,402,403,429].includes(apiStatus)?'paused-'+apiStatus:'api-error'};
    }
    if(!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||'')||Number(response.headers.get('content-length'))>1500000){
      await response.body?.cancel();
      return {apiStatus,status:'invalid-response'};
    }
    let bytes=0;
    const chunks=[];
    for await(const chunk of response.body){
      bytes+=chunk.length;
      if(bytes>1500000)return {apiStatus,status:'oversize'};
      chunks.push(chunk);
    }
    let reply;
    try{reply=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{return {apiStatus,status:'invalid-response'}}
    if(!reply||typeof reply!=='object'||Array.isArray(reply))return {apiStatus,status:'invalid-response'};
    const {status,final}=destination(provider,reply);
    const evidence={apiStatus,json:true};
    if(Number.isInteger(status)&&status>=100&&status<=599)evidence.targetStatus=status;
    if(typeof final==='string')evidence.urlMatches=final===url;
    const value=supplement(provider,page,reply);
    return JSON.stringify(value).includes(key)?{apiStatus,status:'invalid-response'}:{...value,...evidence};
  }catch{return {status:'request-failed'}}
}

function listingFor(url,offers,day){
  const s=brandStore(url);
  if(s){
    const rows=offers.filter(o=>o.kind==='brand'&&o.url===url&&o.observedOn===day&&o.currency==='USD'&&o.sourceUrl===s.feed&&validMoney(o.value));
    return rows.length===1?rows[0]:undefined;
  }
  if(!['dfrobot','waveshare'].includes(storeOf(url)))return;
  const all=offers.filter(x=>x.url===url&&x.observedOn===day&&validMoney(x.listedCNY)&&
    (x.sourceUrl==='https://www.dfrobot.com.cn/'||/^https:\/\/www\.dfrobot\.com\.cn\/[\w.-]*$/.test(x.sourceUrl)||
     /^https:\/\/www\.waveshare\.net\/left_column\/[\w.-]+\.htm$/.test(x.sourceUrl))&&
     new URL(x.sourceUrl).origin===new URL(url).origin);
  if(!all.length||distinct(all.map(x=>x.listedCNY)).length!==1||distinct(all.map(x=>x.model).filter(Boolean)).length>1)return;
  const best=all.find(x=>x.kind==='catalogue')||all[0];
  return {value:best.listedCNY,model:best.model||null,source:best.sourceUrl,kind:best.kind||'new-arrival'};
}

const isTransient=s=>['request-failed','http-500','http-502','http-503','http-504'].includes(s);
async function inspect(page,get){
  const {url}=page;
  try{
    const response=await get(url);
    if(response.status!==200)return {status:'http-'+Number(response.status)};
    if(response.url!==url||!/^text\/html(?:\s*;|$)/i.test(response.headers['content-type']??''))return {status:'unexpected-page'};
    const native=await nativeFields(url,response.bytes.toString('utf8'),page.listing,get);
    return native?{status:'ok',native}:{status:'unconfirmed'};
  }catch{return {status:'request-failed'}}
}

export async function inspectPages({day,groups,offers,previous,keys={},get=requestPublic,post=fetch,
  signal=AbortSignal.timeout(85000),pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
  // The clock and rolling ledger belong to main; an error never marks a page as completed.
  const prior=previous.schema===1&&previous.day===day?previous:null;
  const last=prior?.days?.at(-1);
  const usage={firecrawl:0,apify:0},providers={};
  const pages=[],queue=[];
  const accepted=new Set();
  const targets=groups.flatMap(g=>g.targets).filter(url=>url&&productTarget(url)===url);
  for(const url of targets){
    if(accepted.has(url))continue;
    accepted.add(url);
    const listing=listingFor(url,offers,day);
    let cache=prior?.pages?.find(x=>x.url===url&&x.day===day);
    // When the same feed item changes within the day, don't keep presenting
    // the earlier detail price as an uncontested match.
    if(listing?.kind==='brand'&&cache?.native?.price&&
      (cache.native.sku!==listing.sku||cache.native.price.value!==listing.value||cache.listing?.model!==listing.model))
      cache={...cache,listing,native:{...cache.native,conflict:true}};
    if(cache?.native?.image&&checkedImage(cache.native.image,url)!==cache.native.image)
      cache={...cache,native:{...cache.native,image:null},imageCheck:undefined};
    if(cache?.status==='ok'&&listing?.kind==='brand'&&cache.native?.price&&!cache.native.conflict&&
       cache.native.sku===listing.sku&&(!cache.native.image||cache.native.imageOrigin==='catalogue')){
      const image=shopImage(listing.image,url);
      if(image&&image!==cache.native.image)
        cache={...cache,listing,native:{...cache.native,image,imageOrigin:'catalogue'},imageCheck:undefined};
    }
    // Cached quotes from before stock checks cannot survive a failed
    // refresh or the per-host budget as verified in-stock offers.
    if(storeOf(url)==='dfrobot'&&cache?.native?.price&&!cache.native.availability){
      const {price,...rest}=cache.native;
      cache={...cache,native:{...rest,reportedPrices:[{...price,basis:'历史标价（库存待核）'}]}};
    }
    const update=cache?.status==='ok'&&((url.startsWith('https://prtimes.jp/')&&!cache.native?.salesDates)||
      (storeOf(url)==='dfrobot'&&!cache.native?.availability)||
      ((brandStore(url)||catalogueByUrl.has(url)||storeOf(url)==='dfrobot')&&cache.native?.sku&&
        !cache.native.conflict&&!cache.native.specPairs&&!cache.apify&&!cache.firecrawl)||
      (storeOf(url)==='switch-science'&&(!cache.native?.availability||!cache.native.image))||
      (url.includes('/baseus-energeek-pro-gd31-')&&!cache.native?.reportedPrices));
    const old=cache&&cache.attempts<2&&(update||isTransient(cache.status)||cache.native?.priceCheck==='unverified'&&!cache.apify&&!cache.firecrawl);
    if(cache&&!old){
      pages.push(cache);
      continue;
    }
    const page={url,day,attempts:(cache?.attempts||0)+1,...(listing?{listing}:{})};
    if(cache)page.previousStatus=cache.status;
    queue.push({page,cache});
  }
  // First fill missing coverage, then retry transient transport failures.
  queue.sort((a,b)=>a.page.attempts-b.page.attempts);
  const hosts=new Map();
  const recent=(previous.days||[]).filter(d=>d.day<day&&Date.parse(day)-Date.parse(d.day)<7*86400000);
  let issued=0;
  const worker=async()=>{
    while(queue.length&&issued<8&&!signal.aborted){
      const {page,cache}=queue.shift();
      const host=new URL(page.url).hostname;
      if((hosts.get(host)||0)>=2){if(cache)pages.push(cache);continue}
      issued++;
      const reserved=hosts.get(host)||0;
      hosts.set(host,reserved+1);
      if(reserved)await pause(1400);
      const result=await inspect(page,url=>get(url,'feed',{signal}));
      if(page.listing?.kind==='brand'&&result.native?.price&&!result.native.image&&!result.native.conflict){
        const image=shopImage(page.listing.image,page.url);
        if(image)Object.assign(result.native,{image,imageOrigin:'catalogue'});
      }
      if(cache?.status==='ok'&&result.status!=='ok'){
        pages.push({...cache,attempts:page.attempts,refreshStatus:result.status});
      }else pages.push({...page,...result});
    }
  };
  await Promise.all([worker(),worker()]);
  for(const {cache} of queue)if(cache)pages.push(cache);
  pages.sort((a,b)=>targets.indexOf(a.url)-targets.indexOf(b.url));
  // No third-party retries in the same scan. Charge the attempt even if a
  // timeout leaves billing uncertain. Authentication/quota errors pause a day.
  await Promise.all(Object.keys(usage).map(async provider=>{
    const used=prior?last?.usage?.[provider]:0;
    const valid=(!prior||last?.day===day)&&Number.isInteger(used)&&used>=0&&used<=2;
    usage[provider]=valid?used:null;
    const key=keys[provider]?.trim();
    const paused=last?.paused?.includes(provider)||prior?.pages?.some(p=>p[provider]?.status?.startsWith('paused-'));
    providers[provider]=!valid?'用量待查':paused?'当日暂停':keys[provider]===null?'格式异常，未发送':!key?'未配置':
      usage[provider]>=2?'已达当日上限':'按需启用';
    if(providers[provider]!=='按需启用'||signal.aborted)return;
    const p=pages.find(page=>{
      if(!storeOf(page.url)||page.status!=='ok'||page[provider]||!page.native?.model||page.native.conflict)return false;
      if(['dfrobot','switch-science'].includes(storeOf(page.url))&&page.native.availability!=='in-stock')return false;
      if(last?.checked?.[provider]?.includes(page.url)||recent.some(d=>d.checked?.[provider]?.includes(page.url)))return false;
      return provider==='firecrawl'?storeOf(page.url)!=='xiaomi'&&page.native.specs.length<4&&!(page.native.specPairs?.length>=4):!page.native.price;
    });
    if(!p)return;
    usage[provider]++;
    p[provider]=await ask(provider,key,p,post,signal);
    if(p[provider].status.startsWith('paused-'))providers[provider]='当日暂停';
    else if(usage[provider]===2)providers[provider]='已达当日上限';
  }));
  return {pages,usage,providers,targets:accepted.size,issued};
}
