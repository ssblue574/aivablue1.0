// 只做产品发现和来源统计。不得以销售市场、语言、装配地代替品牌归属。
const tidy = x => String(x ?? '').normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
const clean = x => tidy(x).replace(/[\s._-]/g,'');

// Discovery identity only. A shared photo cannot identify a SKU. Never infer
// the brand from the store or use a discovery date as a product revision.
export function productKey(row) {
  const brand = tidy(row.brand || row.evidence?.brand || row.evidence?.vendor);
  const model = tidy(row.model || row.evidence?.sku);
  if (!brand || !model || [brand,model].some(s=>/^(?:unknown|未核实|未知|n\/a|-)$/.test(s))) return '';
  return 'sku:' + JSON.stringify([brand, model, tidy(row.releaseVersion)]);
}
const regions = new Intl.DisplayNames('en',{type:'region',fallback:'none'});
function publicURL(s) {
  try {
    const u=new URL(s);
    if (u.protocol==='https:' && !u.port && !u.username && !u.password && u.hostname.includes('.')) return u;
  } catch {}
}
const brands=[
  ['荣耀|honor','CN','https://www.honor.com/global/brand/'],
  ['大疆|dji|大疆创新','CN','https://www.dji.com/company'],
  ['dfrobot','CN','https://www.dfrobot.com/about-us'],
  ['m5stack','CN','https://m5stack.com/about-us'],
  ['gmktec','CN','https://www.gmktec.com/pages/about-gmktec'],
  ['seeedstudio|seeed|矽递|矽递科技','CN','https://www.seeedstudio.com/about-us/'],
  ['sparkfun|sparkfunelectronics','US','https://www.sparkfun.com/about-sparkfun'],
  ['adafruit|adafruitindustries','US','https://www.adafruit.com/about'],
  ['apple|苹果|applenewsroom','US','https://www.apple.com/contact/'],
  ['华为|huawei','CN'],['小米|xiaomi|redmi|红米','CN'],['oppo|vivo|oneplus|一加','CN'],
  ['联想|lenovo|insta360|影石|anker|安克','CN']
];
const owners = new Map(brands.flatMap(([labels,code,url])=>labels.split('|').map(k=>[k,{code,url}])));
const matchHost=(host,domain)=>host===domain||host.endsWith('.'+domain);
const vendorHosts = brands.filter(x=>x[2]).map(([name,code,url])=>({
  host:new URL(url).hostname.replace(/^www\./,''),brand:name.split('|')[0],code,url
}));
export function originOf(item) {
  const explicit=[item.brand,item.evidence?.brand,item.vendor].find(x=>typeof x==='string' && x.trim());
  const source=publicURL(item.sourceUrl || item.primary)?.hostname ?? '';
  const site=vendorHosts.find(x=>matchHost(source,x.host));
  const brand=String(explicit || item.source || site?.brand || '').trim();
  const owner=owners.get(clean(brand));
  const link=publicURL(item.brandOriginUrl);
  const declared=String(item.brandCountry||'').trim().toUpperCase();
  if(owner) return {brand,code:owner.code,url:owner.url||null};
  // A shop carrying a third party's brand is not proof of that brand's origin.
  if(!explicit && site && (site.code==='CN' || tidy(item.name??item.title).startsWith(site.brand+' ') || site.brand==='apple'))
    return {brand:site.brand,code:site.code,url:site.url};
  if(explicit && link && /^[A-Z]{2}$/.test(declared) && !/^(?:ZZ|XX|EU|UN|UK)$/.test(declared) && regions.of(declared))
    return {brand,code:declared,url:link.href};
  return {brand,code:null,url:null};
}

const commodity=/普通手机|智能手机|折叠屏手机|手机新品|\b(?:smartphones?|mobile phones?|cell phones?|iphone\s?\d*|galaxy (?:s\d+|z (?:fold|flip))|pixel \d+(?: pro)?|ipad(?:s)?|macbook\w*|airpods\w*|smartwatch(?:es)?|earbuds|headphones|laptops?|tablet[s]?|smart tvs?|robot vacuum[s]?)\b|无线耳机|蓝牙耳机|扫地机器人|扫拖机器人|智能手表|笔记本电脑|平板电脑|智能电视/i;
const commonCategory=/^(?:(?:智能|普通|折叠屏|游戏|安卓|拍照|移动|旗舰|5G|双屏|蓝牙|无线|头戴式|真无线|入耳式|轻薄|家用|消费级|日常|便携式|便携|大屏|超薄)*)(?:手机|耳机|平板(?:电脑)?|笔记本(?:电脑)?|电视(?:机)?|手表|移动电源|充电宝|手机壳|充电器|phone[s]?|smartphones?|tablets?|laptops?|tvs?|smartwatches|earbuds|headphones)$/i;
const specialist=/显微镜|热像|读屏|盲文|助听|低视力|无障碍|辅助沟通|手机(?:稳定器|支架|配件|镜头|云台)|控制器|测量仪|记录仪|\b(?:microscope|braille|gimbal|phone mount|phone stand|thermal imaging|assistive|hearing aid|accessibility|screen reader|adaptive controller|spectrometer|stethoscope)\b/i;
const computers=/^(?:台式(?:电脑|机)?|微型电脑|电脑|计算机|家用电脑|一体机|迷你主机|游戏本|轻薄本|笔记本电脑|办公电脑|桌面电脑|家用主机|个人电脑|pc|computers?|notebooks?|desktops?|mini ?pc|gaming pc|desktop pc|laptop computers?)$|(?:台式电脑|台式机|电脑一体机|迷你主机|迷你电脑|游戏本|轻薄本|家用电脑|办公电脑|个人电脑)$|\b(?:desktop (?:pc|computer)|all.in.one pc|gaming (?:pc|notebook)|mini ?pc|mac mini|imac|thinkpad)\b/i;
const uses=[
  ['无障碍',/助听|盲文|无障碍|低视力|braille|assistive|adaptive controller|hearing aid/i],
  ['自然观察',/观鸟|生态|野生动物|bird|wildlife|nature camera/i],
  ['环境检测',/空气质量|气体|gas sensor|co2 sensor|air quality|humidity|moisture/i],
  ['空间测距',/lidar|time.of.flight|测距|depth sensor|distance sensor/i],
  ['光谱与色彩',/spectro|color sensor|light sensor|光谱|色度/i],
  ['运动测量',/accelerometer|gyroscope|tracking module|惯性|加速度/i],
  ['音乐与声音',/麦克风|录音|合成器|音频|audio|synthesizer|music|midi|recorder|microphone|speaker|\bmic\b/i],
  ['创意制作',/绘图|版画|缝纫|印刷|纸艺|craft|cutting|weaving|printmaking|drawing|tool kit/i],
  ['影像辅助',/gimbal|osmo|camera|镜头|云台|三脚架|tripod/i],
  ['电子显示',/display|tft|newxie|e-?paper|显示屏/i],
  ['信号转换',/converter|gpio|interface|串口|转换器/i],
  ['计时',/clock|timer|计时/i],
  ['嵌入式开发',/development kit|microcontroller|redboard|esp32|lattepanda|breakout|开发板/i],
  ['机械控制',/motor|pump|泵|电机|servo/i],
  ['电源管理',/power|电源|充电/i]
];
function family(title) {
  for (const [re,key] of [
    [/\bgas sensor\b.*\bgm-\d/i,'gm-gas'],[/newxie nine/i,'newxie-nine'],
    [/time.of.flight distance 8x8/i,'tof-8x8'],[/\bredboard.+esp32-p4/i,'redboard-p4'],
    [/lattepanda mu ultra/i,'lattepanda-mu-ultra'],[/\bn20 micro metal gear motor/i,'n20-motor']
  ]) if(re.test(title))return key;
  return tidy(title).replace(/\s*[(（].*$/,'').replace(/\s+(?:us|uk|eu) plug$/,'')
    .replace(/\b\d+\s?(?:gb|tb)\b/gi,'').replace(/\s+/g,' ').trim();
}
// A specialist dive computer is a depth/time instrument. A generic wearable,
// phone, PC or a name alone does not qualify, even with a sports suffix.
export function depthInstrument(x) {
  const category=tidy(x.category),name=tidy(x.name);
  return /^(?:智能)?(?:专业)?(?:水肺)?潜水电脑(?:表)?$/.test(category) &&
    /潜水电脑(?:表)?$/.test(name) && !commodity.test(name) && !computers.test(name) &&
    !/手机|手表|平板|台式机|笔记本|\bpc\b/i.test(name) &&
    /深度传感器|水深传感器/.test(x.smartFeature) && /水深|潜水时间|潜水记录/.test(x.smartFeature);
}
export function discoveryOf(x) {
  const o=originOf(x);
  const title=tidy(x.name || x.title || x.model);
  const category=tidy(x.category);
  const subject=category+' '+title;
  const pathname=publicURL(x.sourceUrl || x.primary)?.pathname??'';
  const regular=commonCategory.test(category) || computers.test(category) || /\/(?:phones|smartphones|laptops|desktops)\/[^/]+\/?$/i.test(pathname)
    || (!specialist.test(subject) && (commodity.test(subject) || computers.test(title) ||
      /(?:手机|电脑)$/.test(title)&&!depthInstrument(x)));
  const use=uses.find(([,re])=>re.test(subject))?.[0] || category || '其他专用工具';
  const series=family(title) || x.id;
  const reason=regular?'常见消费品，退出自动派稿':!o.code?'品牌来源待核，未计海外':
    /outofstock|discontinued|已停售|无货/i.test(String(x.evidence?.sellerStatus??''))?'目录标记缺货或停售，暂不派稿':null;
  return {brand:o.brand,brandCountry:o.code,brandOriginUrl:o.url,use,series,reason,regular};
}
export function productMix(rows) {
  let china=0,overseas=0,unknown=0,common=0;
  for(const x of new Map(rows.filter(x=>x?.id).map(x=>[x.id,x])).values()){
    const d=discoveryOf(x);
    if(d.regular)common++;
    if(!d.brandCountry)unknown++;
    else if(d.brandCountry==='CN')china++;
    else overseas++;
  }
  return {china,overseas,unknown,common,shareKnown:china+overseas?china/(china+overseas):null};
}
export function productCap(cfg) {
  const cap=cfg?.maxChinaShare;
  if(!Number.isFinite(cap)||cap<0||cap>=1)throw Error('产品来源比例配置无效');
  return cap;
}
// The target scales with production. Never remove good work to repair the ratio.
export function balance(mix,target,policy) {
  // Anchor on the more numerous side of the desired ratio. Round only once.
  // In particular 10 overseas need 7 CN. Recomputing 7 CN must not demand
  // an 11th overseas product and start a never-ending series of top-ups.
  const share=productCap(policy);
  const floorCN=Math.round(target*share),floorOther=target-floorCN;
  let china=Math.max(floorCN,mix.china),overseas=Math.max(floorOther,mix.overseas);
  if(share>0){
    const nearest=n=>Math.round(n+1e-9);
    if(share<=0.5){
      const wanted=nearest(overseas*share/(1-share));
      if(wanted<china)overseas=Math.max(overseas,nearest(china*(1-share)/share));
      else china=wanted;
    }else{
      const wanted=nearest(china*(1-share)/share);
      if(wanted<overseas)china=Math.max(china,nearest(overseas*share/(1-share)));
      else overseas=wanted;
    }
  }
  return {target:{china,overseas},gap:{china:Math.max(0,china-mix.china),
    overseas:Math.max(0,overseas-mix.overseas)},
    met:mix.unknown===0&&(share>0||mix.china===0)&&mix.china===china&&mix.overseas===overseas};
}
// Rank by fewest prior appearances of a use and brand, breaking ties by evidence.
// Keep the best documented representative of a series, not every colour or plug.
export function discover(rows, cfg, reject=()=>{}) {
  const ceiling=productCap(cfg);
  const families=new Set(), uses=new Map(), brands=new Map();
  const kept=[], pending=[], markets=new Map(), hosts=new Map(), countries=new Map();
  for(const x of [...rows].sort((a,b)=>(b.score??0)-(a.score??0)||
    String(b.occurredAt).localeCompare(String(a.occurredAt))||a.id.localeCompare(b.id))){
    const d=discoveryOf(x),brand=clean(d.brand),key=brand+'|'+d.series;
    if(d.reason){reject(x,d.reason);continue;}
    if(families.has(key)){reject(x,'同系列优先保留一个代表选题');continue;}
    families.add(key);
    const label=[x.title,x.name,x.category,x.smartFeature].filter(Boolean).join(' ');
    if(cfg?.editorialPolicy && /单反|镜头|微单|摄影器材|无反相机|滤镜|一眼レフ|\b(?:mirrorless|dslr|lens|tripod)\b/i.test([x.title,x.name,x.category].join(' '))){
      reject(x,'常规摄影器材不进入智能硬件优先队列');continue;
    }
    const market=x.market||x.evidence?.market||x.price?.currency||'unknown';
    const host=publicURL(x.sourceUrl||x.primary)?.hostname.replace(/^www\./,'')||x.source||'unknown';
    const smart=/智能|感知|自动化|助盲|机器人|识别|传感|推理|避障|\b(?:ai|smart\w*|robot\w*|sensor\w*|autonomous)\b/i.test(label);
    pending.push({x,d,brand,market,host,smart});
  }
  let china=0;
  while(pending.length){
    let best=-1,rank=Infinity;
    const preferChina=china+1<=(kept.length+1)*ceiling+1e-9 &&
      pending.some(r=>r.d.brandCountry==='CN');
    for(let i=0;i<pending.length;i++){
      const {d,brand,market,host,smart}=pending[i];
      const local=d.brandCountry==='CN';
      if(preferChina&&!local)continue;
      if(local && china+1>(kept.length+1)*ceiling+1e-9)continue;
      const weight=(uses.get(d.use)??0)*2+(brands.get(brand)??0)+(cfg?.editorialPolicy?
        (smart?0:20)+(markets.get(market)??0)*2+(hosts.get(host)??0)*3+(countries.get(d.brandCountry)??0):0);
      if(weight<rank){best=i;rank=weight;}
    }
    if(best<0)break;
    const [{x,d,brand,market,host}]=pending.splice(best,1);
    for(const [m,key] of [[markets,market],[hosts,host],[countries,d.brandCountry]])m.set(key,(m.get(key)??0)+1);
    if(d.brandCountry==='CN')china++;
    uses.set(d.use,(uses.get(d.use)??0)+1);
    brands.set(brand,(brands.get(brand)??0)+1);
    kept.push(x);
  }
  for(const {x} of pending)reject(x,'中国品牌超过产品选题比例，保留原线索');
  return kept;
}
