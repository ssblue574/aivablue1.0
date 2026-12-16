import test from 'node:test';
import assert from 'node:assert/strict';
import {productBrief,groupProducts,productEvent,briefMarkdown} from '../product-brief.mjs';
import {nativeFields,productTarget,supplement} from '../product-pages.mjs';

const day='2026-12-16';
const url='https://item.lenovo.com.cn/product/1059036.html';
const name='来酷外骨骼机器人 行者ONE';
const title=name+'_价格_联想商城';
const story='https://www.ithome.com/1/031/160.htm';
const df='https://www.dfrobot.com.cn/goods-4379.html';
const jp='https://www.switch-science.com/products/11505';
const rows=[{url,title:name,firstSeen:day,source:'厂商',via:'direct'}];
const page={url,native:{title,model:name,sku:'QY21Y06862',specs:['15秒']}};
const body='<title>'+title+'</title><main>'+name+' 商品编号：QY21Y06862 3小时送达城市 待发布 '+'.'.repeat(60)+'</main>';
const response=(url,status=200,html=body)=>({url,status,bytes:Buffer.from(html),headers:{'content-type':'text/html'}});
const keys={firecrawl:'sample-one-no-access',apify:'sample-two-no-access'};
const apify=(p=url)=>({fetch:{loadedUrl:p,httpStatusCode:200},metadata:{title},markdown:name+' 商品编号 QY21Y06862 商城价 ¥ 6999'});
const firecrawl=(p=url)=>({success:true,data:{metadata:{url:p,statusCode:200,title,creditsUsed:1},
  markdown:name+' QY21Y06862 3小时送达 规格参数 1200mAh 1.7kg 3.3V 1.7kg 售后服务 24小时'}});
const noPause=async()=>{};
const get=async u=>response(u);

test('归并型号保留全部原始出处、价格冲突与地区，系列名不吞掉 Pro 和无型号标题',()=>{
  const indexed=['联想来酷外骨骼机器人行者ONE开售 6999元 - 科技网','联想推出来酷外骨骼机器人行者 ONE 助行设备，7999 元 - 记者报',
    '不到2公斤 来酷发布行者ONE外骨骼机器人','联想来酷外骨骼机器人行者 ONE Pro 6999元','联想来酷推出穿戴式助行外骨骼']
    .map((title,i)=>({title,url:'https://news.google.com/rss/articles/'+i,source:'索引',via:'index',firstSeen:day,published:day}));
  const groups=groupProducts([...indexed,{...indexed[0],firstSeen:'2026-12-12',url:story,via:'direct'},
    {title:'FP01 离线AI视觉识别传感器',url:df,firstSeen:day},{title:'FP01オフライン認識センサ',url:jp,firstSeen:day}],day);
  assert.equal(groups.length,4);
  const item=groups.find(g=>g.model?.includes('ONE'));
  assert.equal(item.links.length,4);
  assert.equal(item.links[0].url,story);
  assert.equal(item.firstSeen,'2026-12-12');
  assert.equal(item.releaseDate,null);
  assert.deepEqual(item.headlineCNY,[6999,7999]);
  assert.deepEqual(groups.find(g=>g.model?.includes('FP01')).targets,[df,jp]);
});

test('发布日期、开售、预售、固件、明年预告和评论分别处理，不将目录时间当首发',()=>{
  for(const [title,event] of [
    ['新款智能助行机器人 1 月 2 日发布','preview'],['12月17日首发上市智能助行机器人','preview'],
    ['发布机器人固件更新','update'],['智能眼镜今日开启预售','preorder'],['新款智能识别设备正式发售','sale'],
    ['AI 辅助工具首次亮相','announcement'],['对话具身智能机器人创始人','context'],['首发｜具身智能行业部署','context'],
    ['MolinX releases Neso robot-control models, dataset and code','context']
  ])assert.equal(productEvent({title,published:'2026-12-15'}),event,title);
  assert.equal(groupProducts(rows,day)[0].queue,'undated');
});

test('同日新见的旧原文明示旧日，保留检索时间、原报告时间和首发空值',async()=>{
  const url='https://www.aboutamazon.com/news/devices/echo-show-16-smart-display';
  const html='<title>Echo Show 16</title><meta property="article:published_time" content="2026-10-28T20:00:00Z">'+'.'.repeat(80);
  const b=await productBrief({day,rows:[{title:'Amazon introduces Echo Show 16',url,firstSeen:day,published:day}],
    get:async()=>response(url,200,html)});
  assert.equal(b.groups[0].queue,'older');
  assert.equal(b.groups[0].links[0].reportDate,day);
  assert.equal(b.groups[0].latestReport,'2026-10-29');
  assert.equal(b.groups[0].releaseDate,null);
  assert.equal(b.counts.reportToday,0);
  assert.equal(b.counts.firstSeen,1);
});

test('商品页限定货号和正文，日元与人民币分离，不从导航、推荐商品或模糊币种造价',async()=>{
  const html='<title>FP01 传感器 - DFRobot</title><h1>FP01 传感器</h1><p>温湿度传感器 5G 24小时送达</p>'+
    '<font id="ECS_SHOPPRICE">￥129.00 </font><div>货号</div><div class="content2">SEN0736</div>'+
    '<p>用户评价 简介 人脸识别 3.3V 3.3V 240ms -20°C 浏览历史 24小时</p>';
  const n=await nativeFields(df,html);
  assert.deepEqual(n.features,['人脸识别']);
  assert.deepEqual(n.specs,['3.3V','240ms','-20°C']);
  assert.equal(n.price.value,129);
  assert.equal(n.price.currency,'CNY');
  assert.equal((await nativeFields(df,html+'<span id="ECS_SHOPPRICE">￥5</span>')).price,undefined);
  assert.equal((await nativeFields(df,html,{value:139})).conflict,true);
  const product={'@type':'Product',name:'FP01',sku:'11505',offers:{'@type':'Offer',url:jp+'?variant=45',priceCurrency:'JPY',price:4411}};
  const store=p=>'<title>FP01 商品</title>'+'.'.repeat(80)+'<script type="application/ld+json">'+JSON.stringify(p)+'</script>';
  assert.equal((await nativeFields(jp,store(product))).price.currency,'JPY');
  assert.equal((await nativeFields(jp,store({...product,offers:[product.offers,product.offers]}))).price,undefined);
  assert.equal((await nativeFields(url,body)).specs.length,0);
});

test('阻断外域、查询参数、索引、限制页和换型号跳转，不向平台转发非商品网址',async()=>{
  for(const u of [url+'?token=123',url+'#foo',url.replace('item.','user@item.'),url.replace('.cn/','.cn.evil.example/'),
    'https://127.0.0.1/goods-4379.html','https://news.google.com/rss/articles/abcd',url.replace('https:','http:')])
    assert.equal(productTarget(u),undefined);
  let calls=0;
  for(const r of [response(url,403),response(url,429),response(url+'1'),response(url,200,'<title>Access denied</title>')]){
    const b=await productBrief({day,rows,get:async()=>r,keys,post:async()=>{calls++}});
    assert.equal(b.counts.readable,0);
    assert.deepEqual(b.days[0].usage,{firecrawl:0,apify:0});
  }
  assert.equal(calls,0);
  const fake=apify();fake.metadata.title+=' Pro';
  assert.equal(supplement('apify',page,fake).status,'model-mismatch');
  assert.equal(supplement('firecrawl',page,firecrawl(url+'/')).status,'unverified-destination');
  const sku=apify();sku.markdown=sku.markdown.replace('QY21Y06862','OTHER');
  assert.equal(supplement('apify',page,sku).status,'sku-unconfirmed');
});

test('补查仅提供同页线索，冲突价格不自动选取，规格排除售后文字',()=>{
  const conflict=apify();conflict.markdown+=' ¥ 待发布 原价 ¥ 7999 看了又看 商城价 ¥ 199';
  assert.deepEqual(supplement('apify',page,conflict),{status:'conflict',prices:[6999,7999],currency:'CNY'});
  assert.deepEqual(supplement('firecrawl',page,firecrawl()),{status:'review',specs:['1200mAh','1.7kg','3.3V'],credits:1});
  assert.equal(page.native.price,undefined);
});

test('无密钥不调用，后续接入只填缺口，不重复计数，不把令牌或原始正文写入报告',async()=>{
  let hits=0,posts=[];
  const request=async u=>{hits++;return response(u)};
  const post=async(endpoint,options)=>{
    const input=JSON.parse(options.body);
    posts.push([endpoint,options.redirect,input.url,options.headers.Authorization]);
    const obj=endpoint.includes('firecrawl')?firecrawl(input.url):apify(input.url);
    return Response.json({...obj,unused:'private text'});
  };
  const base=await productBrief({day,rows,get:request,post});
  assert.equal(posts.length,0);
  const one=await productBrief({day,rows,keys,get:request,post,previous:base});
  const two=await productBrief({day,rows,keys,get:request,post,previous:one});
  assert.equal(hits,1);
  assert.equal(posts.length,2);
  assert.deepEqual(posts[0],['https://api.firecrawl.dev/v2/scrape','error',url,'Bearer '+keys.firecrawl]);
  assert.deepEqual(posts[1],['https://web-fetch.apify.actor/','error',url,'Bearer '+keys.apify]);
  assert.equal(two.days.length,1);
  assert.equal(two.counts.specHints,1);
  assert.equal(two.counts.priceHints,1);
  assert.equal(two.counts.nativePrice,0);
  assert.doesNotMatch(JSON.stringify(two)+briefMarkdown(two),/sample-one|sample-two|private text/);
  const tomorrow=await productBrief({day:'2026-12-17',rows,keys,get:request,post,previous:two});
  assert.equal(posts.length,2);
  assert.equal(tomorrow.days.length,2);
  assert.equal(tomorrow.counts.priceHints,0);
});

test('服务错误保持原站可读，按次计入配额，每轮各一次、每日各二次，限流后当日停用',async()=>{
  let calls=0,previous={};
  const post=async(endpoint)=>{
    calls++;
    if(endpoint.includes('apify'))return Response.json({error:'do not persist'},{status:429});
    throw Error('do not persist');
  };
  const many=[1,2,3].map(i=>({...rows[0],title:'测试传感器 '+i,url:'https://item.lenovo.com.cn/product/105903'+i+'.html'}));
  for(let i=0;i<4;i++){
    previous=await productBrief({day,rows:many,keys,get,post,previous,pause:noPause});
    if(!i)assert.equal(calls,2);
  }
  assert.deepEqual(previous.days[0].usage,{firecrawl:2,apify:1});
  assert.equal(calls,3);
  assert.equal(previous.counts.readable,3);
  assert.doesNotMatch(JSON.stringify(previous),/do not persist/);
});

test('临时错误下次有限重试，成功后同日不重复；两天内不复用昨天的价格',async()=>{
  let calls=0;
  const request=async u=>response(u,++calls===1?503:200);
  const previous=await productBrief({day,rows,get:request});
  assert.equal(previous.pages[0].status,'http-503');
  let after=await productBrief({day,rows,get:request,previous});
  assert.equal(after.pages[0].status,'ok');
  assert.equal(after.pages[0].attempts,2);
  after=await productBrief({day,rows,get:request,previous:after});
  assert.equal(calls,2);
  const b=await productBrief({day:'2026-12-25',rows,get:request,previous:after});
  assert.equal(b.days.length,1);
  assert.equal(calls,3);
});
