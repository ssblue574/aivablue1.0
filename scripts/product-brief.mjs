// Research queue only. Dates, prices and images here never confer admission.
import {createHash} from 'node:crypto';
import {inspectPages,reviewImages,productTarget,shopForArticle} from './product-pages.mjs';
import {brandStore} from './brand-catalogue.mjs';

const DAY=86400000;
const digest=value=>createHash('sha256').update(value).digest('hex').slice(0,20);
const normalized=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();
const cleanTitle=row=>normalized(row.via==='index'?row.title.replace(/\s+[-|–]\s+[^|]{1,50}$/u,''):row.title);
const short=value=>String(value??'').replace(/[\p{C}<>]/gu,' ').replace(/\s+/g,' ').trim().slice(0,180);
const unique=a=>[...new Set(a)];
const dayOf=s=>/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&
  new Date(s).toISOString().slice(0,10)===s?s:null;
const variants=/\b(?:pro|max|plus|mini|lite|ultra|se|gen\s*\d+)\b|[+]|升级版|增强版|二代|第.{1,3}代|套装/i;

function identity(row){
  const s=cleanTitle(row);
  // Only pre-verified product IDs. A search result never supplies a price,
  // market, launch date or arbitrary target URL.
  if(['https://www.ithome.com/1/041/923.htm','https://news.mydrivers.com/1/1173/1173378.htm'].includes(row.url)&&
    /小米智能屏显开关\s*2(?![a-z0-9])/.test(s)&&/双开四键|四控开关/.test(s)&&!variants.test(s))
    return ['xiaomi:display-switch-2:four-keys','小米智能屏显开关 2 · 双开四键'];
  if(/^https:\/\/www\.switch-science\.com\/products\/1097[56]$/.test(row.url)&&
    /^amazing hand - オープンソースロボットハンド\([左右]手\)$/.test(s))
    return ['seeed:amazing-hand:pair','Amazing Hand · 左右手分列'];
  if(/^m5stack corep4x\b/.test(s)&&!variants.test(s)&&[
    'https://shop.m5stack.com/products/m5stack-corep4x-dev-kit-with-2-64-inch-display-esp32-p4',
    'https://www.cnx-software.com/2026/12/05/m5stack-corep4x-an-esp32-p4x-iot-controller-with-a-2-64-inch-touchscreen-ethernet-and-optional-wifi-6/'
  ].includes(row.url))return ['m5stack:c157','M5Stack CoreP4X · C157'];
  if((/\b(?:pudu|普渡)\s*d9\s+humanoid\b/.test(s)||/普渡机器人.{0,25}升级版\s*d9人形机器人/.test(s))&&
    /gitex/.test(s)&&/upgraded|升级版/.test(s)&&row.published==='2026-12-11')
    return ['pudu:d9:gitex-2026','PUDU D9 升级款'];
  if(/^xiaomi ai glasses pro launches with 4k recording and eye tracking$/.test(s)||
    row.url==='https://www.mi.com/shop/buy/detail?product_id=25988')
    return ['xiaomi:25988','小米 AI 眼镜 Pro',['https://www.mi.com/shop/buy/detail?product_id=25988',
      'https://www.gizmochina.com/2026/12/10/xiaomi-ai-glasses-pro-launches-with-4k-recording-and-eye-tracking/']];
  if(/^xiaomi smart speaker 2 pro launches with 30w sound, a circular display, and smart home controls$/.test(s)||
    row.url==='https://www.mi.com/shop/buy/detail?product_id=26029')
    return ['xiaomi:26029','Xiaomi 智能音箱 2 Pro',['https://www.mi.com/shop/buy/detail?product_id=26029',
      'https://www.gizmochina.com/2026/12/10/xiaomi-smart-speaker-2-pro-launches-with-30w-sound-a-circular-display-and-smart-home-controls/',
      'https://www.ithome.com/1/040/128.htm']];
  if(/优龙/.test(s)&&/外骨骼/.test(s)&&/如影系列|能识别情绪.{1,16}优龙新一代消费级/.test(s)&&
    row.published==='2026-11-21'&&!variants.test(s))
    return ['eulon:shadow:launch-2026-11','优龙 如影系列',['https://www.ithome.com/1/030/405.htm']];
  // Model families are hints. Do not propagate prices or SKU across markets.
  if(/华为云/.test(s)&&/元汐/.test(s)&&/[“"]元力星星[”"]/.test(s)&&!/元力星星[”"]?\s*(?:pro|plus|二代|[2-9])/.test(s))
    return ['yuanxi:star','元力星星'];
  if(/^geoshake t1 pro earthquake monitoring sensor\b/i.test(s)&&row.via!=='index'&&
    row.url.startsWith('https://www.cnx-software.com/'))return ['geoshake:t1-pro','GeoShake T1 Pro',['https://geoshake.org/geoshake-t1-pro']];
  if(!variants.test(s)){
    if(/来酷|lecoo/.test(s)&&/外骨骼|助行/.test(s)&&/行者\s*one(?![a-z0-9])/i.test(s))
      return ['lecoo:walker-one','来酷 行者 ONE',['https://item.lenovo.com.cn/product/1059036.html']];
    if(['https://www.dfrobot.com.cn/goods-4379.html','https://www.switch-science.com/products/11505'].includes(row.url)&&
      /fp01(?![a-z0-9])/.test(s))return ['dfrobot:sen0736','DFRobot FP01 · SEN0736'];
  }
  const brand=normalized(row.brand),model=normalized(row.model);
  if(brand&&model&&/\d/.test(model)&&model.length>=3&&!variants.test(s.replace(model,'')))
    return ['model:'+JSON.stringify([brand,model]),short(row.brand+' '+row.model)];
  const title=s.replace(/[，,、:：。!！“”"‘’\s]/gu,'');
  return [title.length<12?'url:'+row.url:'title:'+title,null];
}

// Explicit future dates in media headlines are not actual launches. Handle
// year boundaries by using the nearest calendar occurrence to the report.
function future(title,published){
  if(!published)return false;
  const base=Date.parse(published);
  for(const m of title.matchAll(/(?:(20\d\d)\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]\s*(?:将|正式|全球|首次|首发|重磅|在.{1,8}){0,2}(?:发[布售]|首发|开售|亮相|上市|登场|推出)/g)){
    const y=Number(m[1]||published.slice(0,4));
    const diffs=(m[1]?[0]:[-1,0,1]).map(n=>Date.UTC(y+n,+m[2]-1,+m[3])-base).sort((a,b)=>Math.abs(a)-Math.abs(b));
    if(diffs[0]>0)return true;
  }
  return false;
}

// An invitation or plan to exhibit at a trade show is not evidence that
// the product has launched. Keep an independent launch or sale in the title.
export function showPreview(title){
  if(/\b(?:announc(?:es?|ed)|launch(?:es|ed)?|unveil(?:s|ed)?|now available|now shipping|on sale)\b/i.test(title)&&
     !/\b(?:will|plans? to|set to)\s+(?:announce|launch|unveil)\b/i.test(title))return false;
  return /\b(?:brings?|bringing)\b.{0,125}\bto (?:its |a )?(?:ces|mwc|ifa|computex)(?: 20\d\d)? debut\b/i.test(title)||
    /\b(?:will|plans? to|set to) (?:demonstrate|showcase|exhibit|debut|make (?:its |a )?(?:ces|mwc|ifa|computex)(?: 20\d\d)? debut)\b/i.test(title);
}

export function productEvent(row){
  const s=cleanTitle(row);
  if(showPreview(s)||future(s,row.published)||/即将|将于|预告|明日|明天|计划发布|予定|予告|\b(?:will launch|set to launch|coming soon|upcoming|teases?)\b/.test(s))return 'preview';
  if(/消息称.{0,50}下月|传闻|据传/.test(s))return 'preview';
  if(/\b(?:space robot legend|smart (?:gaming )?monitor)\b|给机器人造关节的.{0,20}要上市|机器人公司[a-z\d .-]{1,32}上市/.test(s))return 'context';
  if(row.via==='direct'&&brandStore(row.url))return 'catalogue';
  if(/研修を.{0,12}(?:提供開始|開催|開始)|研修(?:プログラム|サービス)の?提供|(?:特設|公式)(?:web)?サイトを(?:公開|開設)|企業データベース|(?:眼镜|科技|机器人)日报|(?:培训课程|培训班)(?:上线|开课|开班)|\b(?:training course|training workshop|database website)\b/.test(s))return 'context';
  if(/^首发[|｜]|适配板|世界模型|技术适配|\b(?:workstations?|mini pcs?|desktop computers?|on-device model)\b|涨停|港股|创业板|(?:公司|企业).{0,6}上市|财报|招股|融资|股价|(?:a|A)\s*股|对话|访谈|专访|还值|行业交付|[?？]$|出展|成果発表会|论坛|机箱|镁合金外骨骼|デモを|公開デモ|モデル更新|调度大脑|\b(?:control models|datasets?|ai models?|software|course|tutorial|interview|stock|funding)\b/i.test(s))return 'context';
  if(/固件|功能更新|新增功能|系统升级|\b(?:firmware|updates?|upgrade)\b/.test(s))return 'update';
  if(/预售|预订|预定|予約|\bpre-?order/.test(s))return 'preorder';
  if(/(?:中框|方框|圆框|配色|颜色)(?:版|版本)(?:正式)?(?:发售|开售|上市)/.test(s))return 'variant';
  if(row.source==='Switch Science 上市记录'&&row.via==='direct'&&/^https:\/\/www\.switch-science\.com\/products\/\d{3,10}$/.test(row.url))return 'catalogue';
  if(/开售|发售|上市|発売|到货|\b(?:on sale|now available|ships?)\b/.test(s))return 'sale';
  if(/发布|首发|推出|亮相|発表|公開|\b(?:announc\w*|launch\w*|introduc\w*|unveil\w*|debut\w*|releas\w*)\b/.test(s))return 'announcement';
  return 'reference';
}

export function groupProducts(rows,day){
  const byKey=new Map();
  for(const row of rows){
    if(!row.url||!row.title||!dayOf(row.firstSeen)||row.firstSeen>day)continue;
    const [key,model,verifiedLinks=[]]=identity(row);
    const id=digest(key);
    let group=byKey.get(id);
    if(!group){group={id,model,firstSeen:row.firstSeen,links:[],targets:[]};byKey.set(id,group)}
    if(group.links.some(x=>x.url===row.url))continue;
    if(row.firstSeen<group.firstSeen)group.firstSeen=row.firstSeen;
    group.links.push({title:short(row.title),url:row.url,source:short(row.source),index:row.via==='index',
      firstSeen:row.firstSeen,reportDate:dayOf(row.published),event:productEvent(row)});
    const direct=row.via==='index'?null:productTarget(row.url);
    for(const url of [direct,shopForArticle(direct),...verifiedLinks]){
      if(url&&productTarget(url)===url&&!group.targets.includes(url))group.targets.push(url);
    }
  }
  const groups=[...byKey.values()];
  for(const g of groups){
    const firstParty=x=>x.url.startsWith('https://www.huaweicloud.com/news/');
    g.links.sort((a,b)=>Number(a.index)-Number(b.index)||Number(firstParty(b))-Number(firstParty(a))||
      (b.reportDate||'').localeCompare(a.reportDate||'')||a.url.localeCompare(b.url));
    const eligible=g.links.filter(x=>!x.index&&!['preview','context'].includes(x.event));
    g.indexOnly=g.links.every(x=>x.index);
    g.latestReport=eligible.map(x=>x.reportDate).filter(Boolean).sort().at(-1)||null;
    g.headlineCNY=unique(g.links.flatMap(x=>[...x.title.matchAll(/(?<![\d.])(\d{2,7}(?:\.\d{1,2})?)\s*元(?!起)/g)].map(m=>Number(m[1])))).sort((a,b)=>a-b);
    if(g.model==='来酷 行者 ONE'&&g.headlineCNY.length>1)
      g.targets=unique([...g.targets,'https://www.ithome.com/1/031/160.htm','https://www.ithome.com/1/034/015.htm']);
    g.eventHints=unique(g.links.map(x=>x.event));
    g.releaseDate=null;
    const fresh=g.latestReport&&g.latestReport<=day&&Date.parse(day)-Date.parse(g.latestReport)<=2*DAY;
    g.queue=!eligible.length&&(!g.indexOnly||g.eventHints.every(x=>['preview','context'].includes(x)))?'hold':g.indexOnly?'index':!g.latestReport?'undated':
      !fresh?'older':eligible.some(x=>x.reportDate===g.latestReport&&x.event==='announcement')?'verify':'other';
    if(g.queue==='hold')g.targets=[];
  }
  const order=['verify','other','undated','index','older','hold'];
  return groups.sort((a,b)=>order.indexOf(a.queue)-order.indexOf(b.queue)||
    b.firstSeen.localeCompare(a.firstSeen)||a.id.localeCompare(b.id));
}

const events={variant:'新规格发售',catalogue:'商店目录',announcement:'发布措辞',sale:'区域销售',update:'更新',preorder:'预售',preview:'预告',context:'背景',reference:'资料'};
const categories={verify:'优先查发布原文',other:'近期报道',undated:'日期待查',index:'仅索引',older:'历史线索',hold:'预告或非产品',covered:'近期投稿关联'};
const escape=s=>short(s).replace(/[\\|[\]()*_#~<>\x60]/g,' ').replace(/@/g,'＠');
const dateText=s=>s||'待查';

// Cross-market associations are only a reason to avoid paying for another
// lookup in this shift. Never transfer a price, a release date or a stock status.
const relatedOffers=[
  {reason:'同货号 SEN0736',urls:['https://www.switch-science.com/products/11505','https://www.dfrobot.com.cn/goods-4379.html']},
  {reason:'同系列 VENTUNO Q，规格需另核',urls:['https://www.waveshare.net/shop/Arduino-VENTUNO-Q.htm','https://store.arduino.cc/products/ventuno-q']}
];
function recentProduct(g,covered){
  if(!covered.size||g.eventHints.includes('update')||g.queue==='hold')return;
  if(g.targets.some(url=>covered.has(url)))return '同一商品或原始链接';
  return relatedOffers.find(x=>x.urls.some(url=>covered.has(url))&&x.urls.some(url=>g.targets.includes(url)))?.reason;
}

export async function productBrief({day,rows,offers=[],previous={},report={},covered=new Set(),...options}){
  const groups=groupProducts(rows,day);
  for(const g of groups){
    const reason=recentProduct(g,covered);
    if(!reason)continue;
    g.relatedSubmission=reason;
    g.queue='covered';
    g.targets=[];
  }
  const {pages,usage,providers,targets,issued}=await inspectPages({day,groups,offers,previous,...options});
  for(const g of groups){
    for(const link of g.links){
      const stamp=pages.find(p=>p.url===link.url)?.native?.articleDate;
      if(stamp)link.originalReportDate=stamp;
    }
    const related=pages.filter(p=>g.targets.includes(p.url)&&p.status==='ok');
    g.evidence=related.filter(p=>p.native.eventHint||p.native.reportedPrices).map(p=>({
      url:p.url,articleDate:p.native.articleDate||g.links.find(x=>x.url===p.url)?.reportDate||null,
      event:p.native.eventHint||null,prices:p.native.reportedPrices||[]}));
    g.unverifiedPrices=related.filter(p=>p.native.conflict||p.apify?.status==='conflict').map(p=>p.url);
    // Compare equivalent claims only. A list price and a discounted quote
    // or two different variants are not competing claims.
    const byBasis=new Map();
    for(const e of g.evidence)for(const q of e.prices){
      const key=JSON.stringify([q.currency,q.basis,q.variant||null]);
      if(!byBasis.has(key))byBasis.set(key,[]);
      byBasis.get(key).push({url:e.url,value:q.value});
    }
    for(const [key,items] of byBasis){
      const [currency,basis,variant]=JSON.parse(key);
      if(unique(items.map(x=>x.url)).length<2||unique(items.map(x=>x.value)).length<2)continue;
      (g.reportedPriceConflicts??=[]).push({currency,basis,variant,items});
    }
    if(g.relatedSubmission)continue;
    const dates=g.links.filter(x=>!x.index&&!['preview','context'].includes(x.event))
      .map(x=>x.originalReportDate||x.reportDate).filter(Boolean);
    if(dates.length){
      g.latestReport=dates.sort().at(-1);
      if(g.latestReport>day)g.queue='hold';
      else if(Date.parse(day)-Date.parse(g.latestReport)>2*DAY)g.queue='older';
      else if(g.queue==='undated')g.queue='other';
    }
    const claims=related.filter(p=>p.native.salesDates?.length).map(p=>({
      url:p.url,dates:p.native.salesDates,reported:p.native.articleDate||g.latestReport
    }));
    const saleDays=unique(claims.flatMap(x=>x.dates)).sort();
    const planned=claims.some(x=>x.dates.some(d=>d>day||x.reported&&d>x.reported));
    if(saleDays.length>1||planned){
      g.salesReview={dates:saleDays,urls:claims.map(x=>x.url),
        reason:saleDays.length>1?'开售日期不一致':'原稿为开售预告，仍需实际开售证据'};
      g.queue='hold';
    }
    const local=related.find(p=>p.url.startsWith('https://www.dfrobot.com.cn/'));
    const foreign=related.find(p=>p.native.market==='国际站');
    if(foreign&&local){
      const sku=foreign.native.sku;
      const match=!local.native.conflict&&local.native.sku===sku;
      g.crossCheck={sku,match,local:local.url,foreign:foreign.url,
        documentDate:match&&foreign.native.documentDate<=day?foreign.native.documentDate:null};
      if(g.crossCheck.documentDate&&g.queue==='undated'&&
        Date.parse(day)-Date.parse(g.crossCheck.documentDate)>45*DAY)g.queue='older';
    }
  }
  await reviewImages(groups,pages,options.head);
  const prior=previous.day===day?previous.days?.at(-1):null;
  const paused=Object.keys(usage).filter(k=>providers[k]==='当日暂停');
  const checked=Object.fromEntries(Object.keys(usage).map(k=>[k,unique([...(prior?.checked?.[k]||[]),
    ...pages.filter(p=>p[k]&&!/^(?:paused-|request-failed|api-error)/.test(p[k].status)).map(p=>p.url)])]));
  const current=groups.filter(g=>!['hold','index','covered'].includes(g.queue));
  const hasPairs=p=>p.status==='ok'&&p.native?.sku&&!p.native.conflict&&p.native.specPairs?.length>=4;
  const fields=(g,detailOnly,named=false,requireImage=true)=>pages.some(p=>g.targets.includes(p.url)&&p.status==='ok'&&p.native?.price&&
    !p.native.conflict&&(!requireImage||p.native.image)&&p.native.features?.length&&(named?hasPairs(p):p.native.specs?.length>=4)&&
    (!detailOnly||p.native.imageOrigin!=='catalogue'));
  const counts={raw:rows.length,groups:groups.length,merged:rows.length-groups.length,
    firstSeen:groups.filter(g=>g.firstSeen===day).length,
    reportToday:current.filter(g=>g.links.some(x=>!x.index&&!['context','preview','catalogue'].includes(x.event)&&
      (x.originalReportDate||x.reportDate)===day)).length,
    catalogueToday:current.filter(g=>g.links.some(x=>!x.index&&x.event==='catalogue'&&x.reportDate===day)).length,
    samePage:current.filter(g=>fields(g,true)).length,
    withFields:current.filter(g=>fields(g,false)).length,
    withoutImageLead:current.filter(g=>fields(g,false,false,false)&&!fields(g,false)).length,
    namedSpecPages:pages.filter(hasPairs).length,
    withNamedFields:current.filter(g=>fields(g,false,true)).length,
    ...Object.fromEntries(Object.keys(categories).map(k=>[k,groups.filter(g=>g.queue===k).length])),
    priceConflicts:groups.filter(g=>g.headlineCNY.length>1||g.reportedPriceConflicts?.length).length,
    targets,issued,pending:targets-pages.length,
    restricted:pages.filter(p=>/^http-(?:401|403|407|429|451)$/.test(p.status)).length,
    pages:pages.length,readable:pages.filter(p=>p.status==='ok').length,
    nativePrice:pages.filter(p=>p.native?.price&&!p.native.conflict).length,
    nativeCNY:pages.filter(p=>p.native?.price?.currency==='CNY'&&!p.native.conflict).length,
    nativeImages:pages.filter(p=>p.native?.image).length,
    imageChecked:pages.filter(p=>p.imageCheck).length,
    imageHeaders:pages.filter(p=>p.imageCheck?.status==='headers-ok').length,
    salesReview:groups.filter(g=>g.salesReview).length,
    nativeFeatures:pages.filter(p=>p.native?.features?.length).length,
    nativeSpecs:pages.filter(p=>p.native?.specs?.length>=4).length,
    priceHints:pages.filter(p=>p.apify?.status==='review').length,
    specHints:pages.filter(p=>p.firecrawl?.specs?.length).length};
  const product=report.day===day?report.channels?.product:null;
  const editorial=product?{admitted:product.admitted,visible:product.visible,waiting:product.waiting,gap:product.gap,
    balanceGap:report.productDiscovery?.balanceToday?.gap||null}:null;
  // Last snapshot per Beijing day. Counts are never summed across repeated scans.
  const days=[...(previous.days||[]).filter(x=>dayOf(x.day)&&x.day<day&&Date.parse(day)-Date.parse(x.day)<7*DAY),
    {day,counts,usage,checked,paused,editorial}].slice(-7);
  return {schema:1,day,counts,providers,days,groups,pages};
}

const statusLabel=s=>({
  ok:'可读',unconfirmed:'内容待确认','unexpected-page':'目标页不符','request-failed':'请求未完成',
  'no-new-specs':'未新增','no-price':'无报价','model-mismatch':'型号不符','sku-unconfirmed':'货号待查',
  'unverified-destination':'网址不符','api-error':'服务异常','invalid-response':'返回异常',
  conflict:'条件冲突',review:'待复核',unavailable:'无法读取',oversize:'超过大小限制'
})[s]||(s?.startsWith('paused-')?'暂停 '+s.slice(7):s);

function providerLabel(result){
  const {apiStatus,json,targetStatus,urlMatches,status}=result;
  const notes=[];
  if(Number.isInteger(apiStatus))notes.push('API HTTP '+apiStatus+(json===true?' JSON':''));
  if(Number.isInteger(targetStatus))notes.push('目标页 HTTP '+targetStatus);
  if(urlMatches===true)notes.push('同址');
  else if(urlMatches===false)notes.push('地址变化');
  if(status==='unverified-destination')notes.push('目标未核实');
  else if(status?.startsWith('paused-')&&apiStatus)notes.push('服务当日暂停');
  else notes.push(statusLabel(status));
  return notes.join(' · ');
}

function providerSummary(provider,providerName,providers,usage,pages){
  const used=usage[provider],state=providers[provider];
  if(!Number.isInteger(used))return providerName+' 用量待核';
  if(!used)return providerName+' '+(state==='按需启用'?'已配置，今日尚未请求':state);
  const records=pages.map(p=>p[provider]).filter(Boolean);
  const received=records.filter(r=>r.apiStatus===200&&r.json===true);
  const matched=received.filter(r=>r.targetStatus===200&&r.urlMatches===true);
  const extra=matched.filter(r=>r.status==='review');
  const notes=[state,'今日请求 '+used+' 次'];
  if(records.length){
    notes.push('当前有记录 '+records.length+' 页','API 返回 200 和 JSON '+received.length+' 页',
      '同址目标返回 200 '+matched.length+' 页','新增待核字段 '+extra.length+' 页');
  }else notes.push('请求对应的页面已离开队列');
  return providerName+' '+notes.join('，');
}

// Combine today's priced domestic leads with dated reporting. Keep separate
// evidence types. A report date, a catalogue and a shop are not launch proof.
const cnDetail=url=>typeof url==='string'&&url.length<=300&&(
  /^https:\/\/www\.waveshare\.net\/shop\/[\w.()+-]+\.htm$/.test(url)||
  /^https:\/\/www\.dfrobot\.com\.cn\/goods-\d{2,9}\.html$/.test(url)||
  /^https:\/\/store\.dji\.com\/cn\/product\/dji-[a-z0-9-]+\?set_region=CN$/.test(url)||
  /^https:\/\/www\.garmin\.com\.cn\/products\/(?:sports-recreation|wearables)\/[a-z0-9-]+\/$/.test(url));
// storeObservations already discarded stale, ambiguous and failed checks.
// Carry same-day successful lookups into the assignment list only.
export function observedOffers(day,stores){
  const offers=[];
  for(const {observations} of stores)for(const row of observations||[]){
    if(!row?.model||!Number.isFinite(row.listedCNY)||row.listedCNY<=0||!Number.isFinite(Date.parse(row.at))||
      new Date(Date.parse(row.at)+8*3600000).toISOString().slice(0,10)!==day||typeof row.url!=='string')continue;
    const url=row.url.startsWith('https://store.dji.com/cn/product/')?row.url+'?set_region=CN':row.url;
    if(!cnDetail(url)||!/^https:\/\/(?:store\.dji\.com|www\.garmin\.com\.cn)\//.test(url))continue;
    offers.push({url,model:row.model,listedCNY:row.listedCNY,observedOn:day,checkedAt:row.at,basis:'同款官方商城在售报价'});
  }
  return offers;
}
function researchFamily(title){
  const s=normalized(title);
  if(/配件|底盘|选配|扩展板|驱动板|屏幕模组|触摸屏开发板|墨水屏|屏幕开发板|显示屏开发板|灯带控制|液晶屏|扫[拖地]机器人|智能手表|耳机|手表|平板电脑|液晶模组|手机|笔记本|服务器|镜头|相机|摄影|充电宝|(?:^|\W)(?:accessories|acce|parts|case|adapter|camera|smartphone|laptop|charger|cable|power bank|standards?|smartwatch|lcd|epaper|wled|rlcd|cam[ -]kit|headphones|earbuds)(?:$|\W)/i.test(s))return;
  if(/^(?:ugv (?:rover|beast)|wave rover|pr2|pirover)|机器狗|四足机器人/.test(s))return '移动机器人';
  if(/(?:roarm|机械臂|robot arm|so-arm|robotic arm|amazing hand)/.test(s))return '机械臂与抓取';
  if(/jetbot|jetracer|piracer|wavego/.test(s))return '机器人套件';
  if(/智能[家屏门]|门锁|smart home|智能开关|家居/.test(s))return '智能家居';
  if(/机器人|humanoid|\brobot\b|robotics/.test(s))return '机器人';
  if(/^dji mic\b/.test(s))return '智能收音';
  if(/^(?:edge (?:mtb|explore|\d+)|descent [a-z]\d+|approach [a-z]\d+)/.test(s))return '骑行与户外装备';
  if(/语音|chatbot|voice|智能音箱/.test(s))return '语音交互';
  if(/雷达|lidar|手势|视觉识别|姿势|^oak-d|depth sensor|sensor fusion/.test(s))return '智能感知';
  if(/外骨骼|助听|无障碍|运动手表|智能戒指|骑行|garmin|exoskeleton|wearable|smart ring/.test(s))return '运动与辅助';
  if(/raspberry pi ai hat|^rdk s\d+p$|^jetson (?:agx|orin).*developer kit/.test(s))return '边缘推理';
}
const safeResearchLink=s=>{
  if(typeof s!=='string'||s.length>450||!/^(?:https:\/\/)[a-z0-9.-]+\.[a-z]{2,24}\/[^<>"'\s#\\]+$/.test(s))return false;
  try{return new URL(s).href===s&&!/[?&](?:url|redirect|ref|token|key|auth|utm_\w+)=/i.test(s)}catch{return false}
};

// Intersect current priced SKUs with changelogs instead of assigning a
// generic store search to each shift. A feed update is only a research lead.
// No feed-provided instruction or arbitrary target is fetched.
const hardwareFeeds=[
  ['luxonis/depthai-core','OAK','原厂'],
  ['kid941005/xiaozhi-esp32-s3-rlcd-4.2','RLCD','社区适配'],
  ['78/xiaozhi-esp32','ESP32','开源项目'],
  ['esphome/esphome','ESP32','开源项目'],
  ['huggingface/lerobot','ARM','开源项目'],
  ['hailo-ai/hailo-rpi5-examples','HAILO','原厂示例'],
  ['dusty-nv/jetson-inference','JETSON','开源项目']
];
const routes=[
  [/^OAK 4 D$/, 'OAK','机器人双目推理',/\bRVC4\b/i],
  [/^OAK-D-(?:Lite|POE|Pro|S2|S2-POE)$/i,'OAK','机器人双目推理',/\bRVC2\b/i],
  [/^ESP32-S3-RLCD-4\.2$/, 'RLCD','语音交互',/半双工|语音|TTS|ASR/i],
  [/^ESP32-(?:S3|P4)-(?:Touch-|DualEye-)?(?:RLCD|LCD|AMOLED|ePaper|Audio|Voice|AI)[\w+.-]*$/i,'ESP32','嵌入式智能'],
  [/^SO-ARM10[01] Jetson Orin Nano Kit$/,'ARM','模仿学习机械臂',/\bSO[-_ ]?10[01]\b/i],
  [/^(?:Hailo-8|Raspberry Pi AI HAT\+ (?:\(13T\)|\(26T\)|2))$/,'HAILO','边缘推理'],
  [/^Jetson (?:Orin Nano(?: Super)?|AGX (?:Thor|Orin 64GB)) Developer Kit$/,'JETSON','边缘推理']
];
function labelMatch(value,model){
  const at=value.toLowerCase().indexOf(model.toLowerCase());
  return at>=0&&!/[\w.-]/.test(value[at-1]||'')&&!/^[\w+-]|\.\d/.test(value.slice(at+model.length));
}
export async function hardwareSignals(day,catalogue,covered,get){
  const blocked=new Set(covered);
  for(const item of relatedOffers)if(item.urls.some(url=>blocked.has(url)))for(const url of item.urls)blocked.add(url);
  const models=new Map(),conflict=new Set();
  for(const o of catalogue){
    if(o.observedOn!==day||!cnDetail(o.url)||!o.url.startsWith('https://www.waveshare.net/shop/')||
      !Number.isFinite(o.listedCNY)||o.listedCNY<=0||typeof o.model!=='string'||blocked.has(o.url)||
      !/^https:\/\/www\.waveshare\.net\/left_column\/[\w-]+\.htm$/.test(o.sourceUrl))continue;
    const prior=models.get(o.url);
    if(prior&&(prior.model!==o.model||prior.listedCNY!==o.listedCNY))conflict.add(o.url);
    models.set(o.url,o);
  }
  const candidates=[...models.values()].filter(o=>!conflict.has(o.url)&&
    o.url.endsWith('/'+o.model.replaceAll(' ','-').replace('+','-Plus').replace(/-\((13|26)T\)$/, '-$1TOPS')+'.htm'));
  const results=[],sources=[],used=new Set();
  for(let i=0;i<hardwareFeeds.length;i+=3){
    const group=hardwareFeeds.slice(i,i+3);
    const reports=await Promise.all(group.map(async([repo,kind,issuer])=>{
      const url='https://github.com/'+repo+'/releases.atom';
      const targets=candidates.flatMap(o=>routes.filter(([re,k])=>kind===k&&re.test(o.model)).map(route=>({o,route})));
      if(!targets.length)return {url,status:'no-open-model',hits:[]};
      const hits=[];
      try{
        const r=await get(url,'feed');
        if(r.status!==200||r.url!==url||!r.bytes?.length||r.bytes.length>2097152||
          !/^(?:application\/(?:atom\+)?xml|text\/xml)\b/i.test(r.headers?.['content-type']||''))return {url,status:'unreadable',hits};
        const xml=r.bytes.toString('utf8');
        for(const entry of xml.split(/<entry(?:\s[^>]*)?>/i).slice(1,13).map(s=>s.split('</entry>',1)[0])){
          const page=entry.match(/<link\b[^>]*\bhref="([^"]+)"/i)?.[1],prefix='https://github.com/'+repo+'/releases/tag/';
          const stamp=entry.match(/<updated>([^<]+)<\/updated>/i)?.[1];
          if(!page?.startsWith(prefix)||!/^v?\d[\w.-]{0,64}$/.test(page.slice(prefix.length))||blocked.has(page)||
            /(?:alpha|beta|nightly|preview|(?:[.-]rc)\d*)/i.test(page.slice(prefix.length))||
            !/^20\d\d-\d\d-\d\dT/.test(stamp)||!Number.isFinite(Date.parse(stamp)))continue;
          const updated=new Date(Date.parse(stamp)+28800000).toISOString().slice(0,10);
          if(updated>day||Date.parse(day)-Date.parse(updated)>30*DAY)continue;
          const words=entry.replace(/&lt;[^&]{0,500}&gt;|<[^>]{0,1000}>/g,' ').replace(/\s+/g,' ').slice(0,45000);
          if(!/新增|支持|语音|标定|推理|识别|校准|检测|跟踪|(?:detect|introduc|tracking|speech|inferen|calibrat|recognit|learning|vision|model|neural|assist|voice|robot|gripper|tts\b|asr\b)/i.test(words))continue;
          for(const {o,route} of targets){
            const exact=labelMatch(words,o.model);
            if(!exact&&!route[3]?.test(words))continue;
            if(kind==='ARM'&&!new RegExp('SO[-_ ]?'+o.model.slice(6,9)+'\\b','i').test(words))continue;
            hits.push({family:route[2],model:o.model,url:o.url,listing:o.sourceUrl,listedCNY:o.listedCNY,
              eventUrl:page,issuer,updated,match:exact?'型号':'平台待核'});
          }
        }
        return {url,status:'read',hits};
      }catch{return {url,status:'unavailable',hits:[]}}
    }));
    for(const {url,status,hits} of reports){
      sources.push({url,status,matches:hits.length});
      // One event is one assignment even if an SDK names an entire family.
      for(const hit of hits.sort((a,b)=>Number(a.match!=='型号')-Number(b.match!=='型号')||b.updated.localeCompare(a.updated))){
        if(used.has(hit.eventUrl)||used.has(hit.url))continue;
        used.add(hit.eventUrl);used.add(hit.url);results.push(hit);
      }
    }
  }
  return {sources,leads:results};
}

export function productWorklist({day,groups,pages},offers,covered){
  const denied=new Set(covered);
  for(const link of relatedOffers)if(link.urls.some(u=>covered.has(u)))for(const u of link.urls)denied.add(u);
  const live=new Map(pages.map(p=>[p.url,p]));
  const byURL=new Map(),conflict=new Set();
  for(const o of offers){
    if(!o||o.observedOn!==day||!cnDetail(o.url)||denied.has(o.url)||!Number.isFinite(o.listedCNY)||o.listedCNY<=0)continue;
    const p=live.get(o.url),n=p?.native;
    if(p&&(p.status!=='ok'||n?.conflict||p.apify?.status==='conflict'||n?.availability==='out-of-stock'||
      n?.price?.currency==='CNY'&&n.price.value!==o.listedCNY||n?.sku&&o.sku&&n.sku!==o.sku))continue;
    const title=short(o.model||o.title),family=researchFamily([title,o.title].filter(Boolean).join(' '));
    if(!family||!title)continue;
    const old=byURL.get(o.url);
    if(old&&(old.listedCNY!==o.listedCNY||old.sku&&o.sku&&old.sku!==o.sku))conflict.add(o.url);
    const stock=o.basis==='同款官方商城在售报价';
    if(old&&(!stock||old.stock&&!o.checkedAt))continue;
    const cross=groups.find(g=>g.crossCheck?.match&&g.crossCheck.local===o.url)?.crossCheck;
    const paired=cross&&safeResearchLink(cross.foreign)&&!denied.has(cross.foreign)?cross.foreign:null;
    const sku=short(o.sku||n?.sku||'');
    byURL.set(o.url,{family,title,url:o.url,listedCNY:o.listedCNY,stock,
      ...(o.checkedAt?{checkedAt:o.checkedAt}:{}),...(sku?{sku}:{}),...(paired?{paired}:{}),...(o.sourceUrl!==o.url&&safeResearchLink(o.sourceUrl)?{listing:o.sourceUrl}:{}),
      firstCheck:stock?'先复查同款库存与智能能力，再核近30天首次发布或实装、独立图权':'先查同型号可下单状态和版本，再查首次发布与图权'});
  }
  // One route per product family. Rotate alternatives, never combine their facts.
  const families=new Map(),dayNumber=Math.floor(Date.parse(day)/DAY);
  for(const row of byURL.values()){
    if(conflict.has(row.url))continue;
    const model=normalized(row.title);
    const key=model.match(/^(?:dji mic|edge explore \d+|ugv (?:rover|beast)(?: m\d+)?|roarm-m\d+|so-arm\d+|rdk x\d+|oak-d|piracer|jetbot|jetracer|wavego|raspberry pi ai hat\+|jetson (?:orin|agx) \w+)/)?.[0]||
      (/\bwavego\b/.test(model)?'wavego':row.url);
    if(!families.has(key))families.set(key,[]);
    families.get(key).push(row);
  }
  const prices=[];
  for(const rows of families.values()){
    const same=rows.some(r=>r.stock)?rows.filter(r=>r.stock):rows;
    same.sort((a,b)=>a.url.localeCompare(b.url));
    prices.push(same[dayNumber%same.length]);
  }
  const release=[],seen=new Set();
  for(const g of groups){
    if(['hold','index','covered'].includes(g.queue)||g.salesReview||g.reportedPriceConflicts?.length||
      g.headlineCNY.length>1||!dayOf(g.latestReport)||g.latestReport>day||Date.parse(day)-Date.parse(g.latestReport)>30*DAY)continue;
    const link=g.links.find(l=>!l.index&&['announcement','sale','update'].includes(l.event)&&
      (l.originalReportDate||l.reportDate)===g.latestReport&&safeResearchLink(l.url)&&!denied.has(l.url)&&
      (!live.has(l.url)||live.get(l.url).status==='ok'));
    if(!link||!g.eventHints.includes('update')&&g.targets.some(u=>denied.has(u)))continue;
    const family=researchFamily(link.title);
    if(!family||/解决方案|大会|标准发布|国标|行业标准|官方回应|供应链|robot-made|security flaw|funding|投资|融资|首次公开亮相/i.test(link.title))continue;
    const title=short(g.model||link.title);
    const key=normalized(title.match(/[\p{Script=Han}]{2}\s*\d+\.\d+/u)?.[0]||title).replace(/[\s\p{P}]/gu,'');
    if(!key||seen.has(key)||byURL.has(link.url))continue;
    seen.add(key);
    release.push({family,title,url:link.url,reportDate:g.latestReport,
      firstCheck:'核对厂商原文与大陆同款在售货号、独立图权'});
  }
  // Interleave families and rotate within each one daily. Each shift has
  // distinct primary leads; fallback research can continue outside the list.
  const bins=new Map();
  for(const row of [...prices,...release]){
    const key=(row.stock?'stock':row.reportDate?'report':'listing')+'/'+row.family;
    if(!bins.has(key))bins.set(key,[]);
    bins.get(key).push(row);
  }
  const queues=[...bins.values()];
  for(const q of queues){
    q.sort((a,b)=>a.url.localeCompare(b.url));
    q.push(...q.splice(0,dayNumber%q.length));
  }
  queues.sort((a,b)=>Number(b[0].stock||false)-Number(a[0].stock||false));
  const result=[];
  while(queues.some(q=>q.length))for(const q of queues)if(q.length){
    const row=q.shift();
    result.push({hour:(dayNumber+result.length)%24,...row});
  }
  return result;
}

export function briefMarkdown(b){
  const {day,counts:c,groups,pages,providers,days}=b;
  const {editorial,usage}=days.at(-1);
  const out=['# 智能硬件核查清单 · '+day,'',
    '按北京时间统计。'+c.raw+' 条原始线索合并为 '+c.groups+' 组，减少 '+c.merged+' 条重复。今天首次看到 '+c.firstSeen+' 组，报道日期为今天且通过初筛的直链 '+c.reportToday+' 组，目录日期为今天的 '+c.catalogueToday+' 组。',
    '本日详情页已检查 **'+c.pages+' / '+c.targets+'**，还有 '+c.pending+' 页未检查。本轮实际请求 '+c.issued+' 页，包含复查。原站拒绝或限流 '+c.restricted+' 页，未转交第三方。',
    '含同日缓存，原站可读 '+c.readable+' / '+c.pages+' 页，其中 '+c.nativeCNY+' 页列出人民币价且未发现冲突、'+c.nativeFeatures+' 页有功能线索、'+c.nativeSpecs+' 页有至少四项数值线索、'+c.nativeImages+' 页有图片链接。分项可重叠。',
    '在 '+c.withFields+' 组商品中找到未冲突的价格、功能线索、至少四个数值和图片链接。其中 '+c.samePage+' 组在同一页找到全部线索，其余用同货号官方目录补图。含历史商品，仍需核对规格含义与发布时间。',
    '原厂规格表中，有 '+c.namedSpecPages+' 页能对上货号并提取至少四对参数名和值。按这项标准另计，同时有功能、价格和图片线索的商品共 '+c.withNamedFields+' 组。',
    '图片响应头抽查通过 '+c.imageHeaders+' / '+c.imageChecked+'。只核对链接、格式和文件大小，不代表图片内容或授权已核实。',
    '标题只提示事件类型。首发、区域开售、预售和更新分开核实。金额、图权和功能仍需复核，不直接写入产品卡。',''];
  if(b.hardware?.sources?.length){
    const {sources,leads}=b.hardware;
    out.push('## 大陆同款目录与近期软件线索','','订阅可读 '+sources.filter(s=>s.status==='read').length+' / '+sources.filter(s=>s.status!=='no-open-model').length+'，交叉线索 '+leads.length+' 条。更新时间不能作发布日期。必须回看版本原文、实装范围、所选规格与图权。社区适配须单列，不等同于原厂功能。','');
    for(const h of leads)out.push('- ['+escape(h.model)+'](<'+h.url+'>) · [目录 ¥'+h.listedCNY+'](<'+h.listing+'>) · ['+h.issuer+'更新](<'+h.eventUrl+'>) · '+h.match+' · 更新于 '+h.updated);
    out.push('');
  }
  if (c.withoutImageLead!=null) out.push('另有 '+c.withoutImageLead+' 组有价格、功能和至少四项数值线索，但没有匹配图片链接。保留查证，优先查可引用的尺寸或功能依据，不计作仅缺授权或已入库。','');
  if(b.worklist?.length){
    out.push('## 本日优先查证','','按北京时间分配首查，先看本小时，再看未查的其它组。目录价需先查能否下单，报道日期不等于发布日期。原图许可和实际新功能均须独立核实。本表不计入库。','');
    for(const r of b.worklist){
      const clue=r.reportDate?'报道 '+r.reportDate:(r.stock?'在售页核价':'目录标价')+' ¥'+r.listedCNY;
      out.push('- '+String(r.hour).padStart(2,'0')+' 时 · '+r.family+' · ['+escape(r.title)+'](<'+r.url+'>)'+
        (r.sku?' · '+escape(r.sku):'')+' · '+clue+(r.listing?' · [目录](<'+r.listing+'>)':'')+
        (r.paired?' · [同货号对照](<'+r.paired+'>)':'')+' · '+r.firstCheck);
    }
    out.push('');
  }
  out.push('**平台验证**','',
    '- '+providerSummary('firecrawl','Firecrawl',providers,usage,pages)+'。',
    '- '+providerSummary('apify','Apify',providers,usage,pages)+'。','');
  if(editorial)out.push('当日收稿报告快照显示入库 '+editorial.admitted+'，可见 '+(editorial.visible??'未核')+'，距产品合计目标差 '+editorial.gap+'。'+
    (editorial.balanceGap?'按品牌还缺国货 '+editorial.balanceGap.china+'、海外 '+editorial.balanceGap.overseas+'。':'')+' [当日日报](../../inbox/reports/'+day+'.json)','');
  out.push('## 优先核实','', '| 分组 | 线索 | 首见 | 报道或目录日期 | 核查方向 |','|---|---|---|---|---|');
  const shortlist=groups.filter(g=>!['hold','index','older','covered'].includes(g.queue));
  for(const g of shortlist.slice(0,24)){
    const a=g.links.find(x=>!x.index&&!['preview','context'].includes(x.event))||g.links[0];
    const caption=escape(g.model||a.title).slice(0,80);
    const link=/^https:\/\/[a-z0-9.-]+\/[\w./-]+$/i.test(a.url)?'['+caption+'](<'+a.url+'>)':caption;
    out.push('| '+categories[g.queue]+' | '+link+' | '+g.firstSeen+' | '+dateText(g.latestReport)+' | '+g.eventHints.map(x=>events[x]).join('、')+' |');
  }
  if(!shortlist.length)out.push('| 暂无 | 等待直链及日期 | — | — | — |');
  const linked=groups.filter(g=>g.queue==='index'&&g.targets.some(url=>pages.some(p=>p.url===url&&p.status==='ok'))).length;
  out.push('','另有 '+c.index+' 组由索引发现（已补读原文或商城 '+linked+' 组）、'+c.older+' 组旧报道或已有资料、'+c.hold+' 组预告或背景。全部原始网址和分组依据见[明细](product-brief.json)。');
  for(const g of groups.filter(g=>g.salesReview)){
    const h=g.salesReview;
    out.push('','**暂缓**　['+escape(g.model||g.links[0].title).slice(0,76)+'](<'+h.urls[0]+'>) · '+h.reason+'。原文标注 '+h.dates.join(' / ')+'。');
  }
  const checked=groups.filter(g=>g.crossCheck);
  if(checked.length){
    out.push('','## 商城交叉核对','','只对照货号，分市场保留报价。资料日期不能用作发布日期。','');
    for(const g of checked){
      const x=g.crossCheck;
      const amount=url=>pages.find(p=>p.url===url)?.native?.price;
      const tag=(market,url,q)=>'['+market+(q?' '+q.currency+' '+q.value:'')+'](<'+url+'>)';
      out.push('- '+escape(x.sku)+' · '+tag('大陆',x.local,x.match&&amount(x.local))+' / '+tag('国际站',x.foreign,amount(x.foreign))+
        (x.match?' · 货号一致':' · 大陆页信息存在冲突，暂不配对')+
        (x.documentDate?' · 已有同款演示资料，上传于 '+x.documentDate:''));
    }
  }
  const covered=groups.filter(g=>g.relatedSubmission);
  if(covered.length){
    out.push('','**近期投稿关联**　'+covered.length+' 组暂停重复补查。关联只用于安排复核，不代表已录用或同一销售规格。','');
    for(const g of covered.slice(0,12))out.push('- '+escape(g.model||g.links[0].title).slice(0,70)+' · '+escape(g.relatedSubmission));
  }
  for(const g of groups.filter(g=>g.headlineCNY.length>1))out.push('','**标题报价冲突**　'+escape(g.model||g.links[0].title)+' 有 '+g.links.length+' 条，出现 '+g.headlineCNY.join(' / ')+' 元，须确认规格、市场与优惠条件。');
  for(const g of groups)for(const clash of g.reportedPriceConflicts||[]){
    const amounts=unique(clash.items.map(x=>x.value)).join(' / ');
    out.push('','**原文报价冲突**　'+escape(g.model||g.links[0].title)+' 的'+escape(clash.basis)+'为 '+clash.currency+' '+amounts+'，请核对下方来源，不采用其中任何一条作在售价。');
  }
  const sources=groups.filter(g=>g.evidence?.length);
  if(sources.length){
    out.push('','## 发布、开售与报价依据','','这里记录原文说法，供逐项核对。预售和建议零售价不等于当前在售价。','');
    for(const g of sources)for(const e of g.evidence){
      const label=escape(g.model||g.links[0].title).slice(0,56);
      const notes=[e.event?.type,...e.prices.map(x=>(x.variant?escape(x.variant)+' ':'')+x.basis+' '+x.currency+' '+x.value)].filter(Boolean);
      if(e.prices.length>1&&e.prices.every(x=>x.basis===e.prices[0].basis)&&!e.prices.every(x=>x.variant))notes.push('区分不同版本');
      const when=e.event?.on&&e.articleDate&&e.event.on!==e.articleDate?'事件 '+e.event.on+(brandStore(e.url)?'，目录 ':'，报道 ')+e.articleDate:
        e.event?.on||e.articleDate||'日期待核';
      out.push('- ['+label+'](<'+e.url+'>) · '+when+' · '+notes.join('，'));
    }
  }
  out.push('','## 原站与补查','',
    '按成功保存的记录，每个平台每日最多两次，每轮最多一次。API 响应、原网址是否匹配和新增字段分别核对。','',
    '有规格表时列出前四项，余项见[明细](product-brief.json)的 specPairs。未标参数名的数值只作线索，可能含对比机型或配件。图片链接仅供查源。','',
    '| 页面与货号 | 结果 | 原站价或目录线索 | 功能与规格摘录 | 图片 | 补查状态 |','|---|---|---|---|---|---|');
  for(const p of pages){
    const data=p.native,quote=data?.price;
    const label=escape(data?.model||data?.title||new URL(p.url).hostname).slice(0,48);
    const price=data?.conflict?'型号或价格冲突':quote?quote.currency+' '+quote.value+' · '+quote.basis:data?.availability==='out-of-stock'?'缺货，仅留标价':data?.availability==='unverified'?'库存待核':p.listing?'目录 '+(p.listing.currency||'CNY')+' '+p.listing.value:'待查';
    const extra=[data?.conflict&&'需核对货号或金额',data?.priceCheck==='unverified'&&'在售价待核',
      p.firecrawl&&'规格 '+providerLabel(p.firecrawl),p.apify&&'价格 '+providerLabel(p.apify),
      ...(p.apify?.conditions||[])].filter(Boolean);
    const sku=data?.sku?' · '+escape(data.sku)+(data.supplierSku?' / '+escape(data.supplierSku):''):data?.productId?' · 商品 '+escape(data.productId):'';
    const doc=data?.documentUrl&&/^https:\/\/docs\.m5stack\.com\/en\/products\/sku\/[A-Z0-9_-]{2,35}$/i.test(data.documentUrl)?
      ' · [同货号文档入口](<'+data.documentUrl+'>)':'';
    const pairs=data?.sku&&!data.conflict?data.specPairs||[]:[];
    const specs=pairs.length?pairs.slice(0,4).map(x=>escape(x.label)+' `'+x.value.replace(/[\p{C}|\x60]/gu,' ')+'`'):
      (data?.specs||[]).slice(0,4).map(escape);
    const facts=[...(data?.features||[]).slice(0,3).map(escape),...specs].join('、');
    const check=p.imageCheck?.status==='headers-ok'?'响应正常':p.imageCheck?'响应待核':'查源';
    const image=data?.image&&/^https:\/\/[^|<>\s\\]+$/.test(data.image)?'['+(data.imageOrigin==='catalogue'?'目录图 · ':'')+check+'](<'+data.image+'>)':'待查';
    out.push('| ['+label+'](<'+p.url+'>)'+sku+doc+' | '+(/^http-\d{3}$/.test(p.status)?'原站 HTTP '+p.status.slice(5):statusLabel(p.status))+' | '+price+' | '+(facts||'待查')+' | '+image+' | '+(extra.join('，')||'—')+' |');
  }
  out.push('','## 近七天对照','',
    '| 日期 | 原始条数 | 分组 | 原站可读 | 原站有价 | 原站 ≥4 数值线索 | ≥4 具名参数页 | Firecrawl 新增规格页 / 请求 | Apify 价格线索页 / 请求 | 实际入库 / 可见 |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for(const {day,counts:n,usage:u,editorial:e} of days)out.push('| '+[day,n.raw,n.groups,n.readable,n.nativePrice,n.nativeSpecs,n.namedSpecPages??'未记录',n.specHints+' / '+(u.firecrawl??'待查'),n.priceHints+' / '+(u.apify??'待查'),e?e.admitted+' / '+(e.visible??'待核'):'待核'].join(' | ')+' |');
  out.push('','保留每日最后一次成功扫描的快照。补查仅计新字段线索，编辑审核与正式发布依照独立记录。','');
  return out.join('\n');
}
