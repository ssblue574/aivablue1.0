// Public syndication / publisher alternatives only. Never forward credentials.
// Index results are leads, not evidence. Authorised product and record lookups stay separate.
// Extract canonical public detail links already cited in newsrooms/RSS. Do not
// request a private account, cart, or redirect, or infer that a product is in stock.
export function referrals(body) {
  const found=new Map();
  const html=body.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/&(?:quot|#34);/g,'"').replace(/&amp;/g,'&');
  for(const m of html.matchAll(/\b(?:src|href)\s*=\s*["'](https:\/\/[^"'<>\s]{1,1024})["']/gi)){
    let u;
    try{u=new URL(m[1])}catch{continue}
    if(u.username||u.password||u.port)continue;
    const host=u.hostname,path=u.pathname,sku=u.searchParams.get('id'),watch=u.searchParams.get('v');
    const put=(platform,url)=>found.set(url,{platform,url});
    if(host==='item.jd.com'&&/^\/\d{5,20}\.html$/.test(path))put('京东',u.origin+path);
    if(['detail.tmall.com','detail.tmall.hk'].includes(host)&&path==='/item.htm'&&/^\d{5,20}$/.test(sku))put('天猫',u.origin+path+'?id='+sku);
    if(host==='www.kickstarter.com'&&/^\/projects\/[\w-]+\/[\w-]+\/?$/.test(path))put('Kickstarter',u.origin+path);
    if(host==='www.indiegogo.com'&&/^\/projects\/[\w-]+\/?$/.test(path))put('Indiegogo',u.origin+path);
    if(host==='www.bilibili.com'&&/^\/video\/BV\w{10}\/?$/.test(path))put('哔哩哔哩',u.origin+path);
    if(['www.youtube.com','youtube.com','www.youtube-nocookie.com','youtu.be'].includes(host)){
      const v=host==='youtu.be'?path.slice(1):path==='/watch'?watch:path.match(/^\/(?:embed|live)\/([\w-]{11})$/)?.[1];
      if(/^[\w-]{11}$/.test(v))put('YouTube','https://www.youtube.com/watch?v='+v);
    }
  }
  return [...found.values()];
}

const direct = {
  '工信部':['page','https://www.miit.gov.cn/'],
  'Kickstarter':['feed','https://updates.kickstarter.com/rss/'],
  'Indiegogo':['feed','https://go.indiegogo.com/blog/feed'],
  'BackerKit':['feed','https://www.backerkit.com/blog/feed/'],
  '小米':['page','https://www.mi.com/global/discover/'],
  'YC':['feed','https://www.ycombinator.com/blog/rss'],
  'Show HN':['feed','https://hnrss.org/show'],
  'Crunchbase':['feed','https://news.crunchbase.com/feed/'],
  'Dealroom':['page','https://dealroom.co/blog'],
  'NVIDIA':['feed','https://nvidianews.nvidia.com/releases.xml'],
  'Google AI':['feed','https://blog.google/technology/ai/rss/'],
  'Google I/O':['feed','https://blog.google/rss/'],
  'LG Newsroom':['page','https://www.lg.com/global/newsroom/news/home-appliance-solution/'],
  'Mozilla Hacks':['page','https://hacks.mozilla.org/'],
  'YourStory':['page','https://yourstory.com/'],
  'Microsoft Build':['feed','https://devblogs.microsoft.com/blog/feed/'],
  'SEC Form D':['feed','https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=D&owner=include&count=40&output=atom'],
  '快科技':['page','https://news.mydrivers.com/'],
  '雷峰网':['page','https://www.leiphone.com/'],
  'Nintendo Direct':['page','https://www.nintendo.com/us/whatsnew/'],
  '极客公园':['page','https://www.geekpark.net/'],
  '36氪':['page','https://36kr.com/'],
  'YouTube 官方频道':['feed','https://www.youtube.com/feeds/videos.xml?channel_id=UCVHFbqXqoYvEWM1Ddxl0QDg'],
  'IT桔子':['page','https://www.itjuzi.com/'],
  'Wareable':['page','https://www.wareable.com/'],
  'The Register':['page','https://www.theregister.com/'],
};
const lookups={
  '品牌官方渠道':'按型号从品牌产品目录进入大陆商城和新闻室',
  '京东自营':'品牌官网的京东自营直达链接，按 SKU 核实在售和地区',
  '天猫国际':'品牌官网旗舰店链接，区分跨境价与大陆在售价',
  FCC:'用厂商认证文件查 FCC ID，再核设备授权库',
  CCC:'核对厂商证书编号和认证委公开查询',
  'SEC Form D':'按公司法定名称查 EDGAR 的 Form D 原件',
  '欧盟 CE':'查制造商发布的对应型号符合性声明',
  '企查查':'查企业官方资料、登记公示和融资公告交叉核验',
  '天眼查':'查企业官方资料、登记公示和融资公告交叉核验',
  '企名片':'查投资方投资组合和公司融资公告',
};
const domains={'哔哩哔哩官方账号':'bilibili.com/video','X 官方账号':'x.com','小红书':'xiaohongshu.com','Reddit 硬件社区':'reddit.com/r/hardware','YouTube 官方频道':'youtube.com/watch'};
export function alternatives(s){
  const routes=[];
  if(s.mode==='check'&&s.search&&s.locale){
    const url='https://news.google.com/rss/search?q='+encodeURIComponent(s.search)+'&hl='+s.locale;
    return {routes:[{mode:'feed',url,via:'index'}],manual:'仅索引。按活动名称或商品型号找官方原文，不得用索引作为证据'};
  }
  if(direct[s.name]){
    const [mode,url]=direct[s.name];
    if(url!==s.url||s.mode==='check')routes.push({mode,url,via:'publisher'});
  }
  if(s.name==='Kickstarter')routes.push({mode:'feed',url:'https://www.kickstarter.com/blog.atom',via:'publisher'});
  if(s.url&&!lookups[s.name]){
    const domain=domains[s.name]||new URL(s.url).hostname.replace(/^(?:www|rss)\./,'');
    const zh=/\.cn$|36kr|bilibili|xiaohongshu|itjuzi|geekpark|mydrivers|leiphone|mi\.com/.test(domain);
    const q='site:'+domain+(domains[s.name]?(zh?' (技术发布会 OR 新品发布会 OR 技术演示)':' (launch event OR developer keynote OR AI demo)'):'')+' when:7d';
    const loc=zh?'zh-CN&gl=CN&ceid=CN:zh-Hans':'en-US&gl=US&ceid=US:en';
    routes.push({mode:'feed',url:'https://news.google.com/rss/search?q='+encodeURIComponent(q)+'&hl='+loc,via:'index'});
  }
  return {routes,manual:lookups[s.name]||'查主办方或厂商原文，授权平台仅使用可访问的正式接口'};
}
