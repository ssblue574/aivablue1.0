// Public syndication / publisher alternatives only. Never forward credentials.
// Index results are leads, not evidence. Authorised product and record lookups stay separate.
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
  'LG Newsroom':['page','https://www.lgnewsroom.com/'],
  'Mozilla Hacks':['page','https://hacks.mozilla.org/'],
  'YourStory':['page','https://yourstory.com/'],
  'Microsoft Build':['feed','https://blogs.microsoft.com/blog/feed/'],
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
  if(direct[s.name]){
    const [mode,url]=direct[s.name];
    if(url!==s.url||s.mode==='check')routes.push({mode,url,via:'publisher'});
  }
  if(s.url&&!lookups[s.name]){
    const domain=domains[s.name]||new URL(s.url).hostname.replace(/^www\./,'');
    const zh=/\.cn$|36kr|bilibili|xiaohongshu|itjuzi|geekpark|mi\.com/.test(domain);
    const q='site:'+domain+(domains[s.name]?(zh?' 发布会':' keynote'):'')+' when:7d';
    const loc=zh?'zh-CN&gl=CN&ceid=CN:zh-Hans':'en-US&gl=US&ceid=US:en';
    routes.push({mode:'feed',url:'https://news.google.com/rss/search?q='+encodeURIComponent(q)+'&hl='+loc,via:'index'});
  }
  return {routes,manual:lookups[s.name]||'查主办方或厂商原文，授权平台仅使用可访问的正式接口'};
}
