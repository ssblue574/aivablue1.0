import fs from 'node:fs/promises';
import {globalOrder} from '../copy-of-hardwaremind-ai---global-decision-platform (3)/data/editorialMix.mjs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import {requestPublic} from './fetch-cover.mjs';
import {alternatives,referrals} from './source-fallbacks.mjs';
import {indexFiles} from './receive-drafts.mjs';
import {key as sourceKey} from './stage-reserve.mjs';
import {scanDemos,coveredSources} from './demo-scan.mjs';
import {evidenceVersion} from './editorial-cadence.mjs';
import {hardwareSignals,productBrief,productWorklist,observedOffers,briefMarkdown,showPreview} from './product-brief.mjs';
import {puduContent,providerKeys} from './product-pages.mjs';
import {brandFeed,catalogueEntries,catalogueLanes} from './brand-catalogue.mjs';
import {merchantLinks,collectPrices,localStock,storeObservations} from './merchant-prices.mjs';
import {waveCatalogue,signalsFor} from './editorial-policy.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const file=f=>path.join(root,'data',f);
const read=f=>fs.readFile(file(f),'utf8').then(JSON.parse);
const write=(f,x)=>fs.writeFile(file('queue/global/'+f+'.json'),JSON.stringify(x,null,2)+'\n');
const html=s=>s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#(?:39|8217);|&apos;/g,"'").replace(/&#(x[\da-f]+|\d+);/gi,(_,n)=>{const v=parseInt(n.replace(/^x/i,''),/^x/i.test(n)?16:10);return v>31&&v<=0x10ffff?String.fromCodePoint(v):' '}).replace(/&nbsp;|&hellip;/g,' ').replace(/\s+/g,' ').trim();
const date=t=>{const time=Date.parse(t);return Number.isFinite(time)?new Date(time+28800000).toISOString().slice(0,10):null};
const focus=/智能|人工智能|机器[人狗]|物联网|自动化|助盲|仿生|感知|端侧|具身|边缘计算|人工知能|ロボット|スマート|\b(?:ai|llm|edge ai|intelligent|robot\w*|iot|autonomous|wearable|smart\w*|assistive|humanoid|sensor\w*|matter|automation|ia|ki|robótica|intelligen\w*)\b/i;
const launch=/发布会|发布活动|开发者大会|演示会|产品发布|新品发布|発表会|keynote|unpacked|launch event|live demo|developer conference|state of play|nintendo direct|livestream|launch presentation|world premiere|watch (?:the )?(?:launch|reveal)/i;
const noise=/优惠券|立减|折扣|传闻|爆料|谣言|价格战|优惠码|折起|\b(?:deal[s]?|save \$|rumou?rs?|leaks?|giveaway|coupon|black friday)\b/i;
const nav=/^(?:[^\p{L}\d]*)(?:articles?|events?|robotics|robotics & automation|technology|innovation|ai|artificial intelligence|iot(?: & ciot)?|smart home|livestream|(?:watch )?live|view all|show more|learn more|read more|see what's next.*|technical innovation contest|新闻中心|最新资讯|新品发布会|发布会直播|查看全部|观看直播|更多资讯|智能硬件|人工智能|智能家居|机器人|智能终端|智能设备|全部产品|产品中心|联系我们|公司简介|了解更多|产品发布|产品发布会|直播回放|新品发布|CSA-IOT Connectivity Standards Alliance)[\s→›»]*$|(?:有限公司|股份公司)$|\bHall \d+\.\d|(?:^|\s)(?:subscribe now|register now|press contacts|newsletter signup)\b/iu;
const common=/扫地机器人|扫拖机器人|手机|平板电脑|智能手表|耳机|蓝牙音箱|电视机|智能电视|笔记本|台式机|电脑主机|电脑新品|镜头|相机|摄影|滤镜|影像器材|カメラ|レンズ|スマホ|\b(?:robot(?:ic)? vacuums?|smartphones?|iphones?|ipads?|macbooks?|smartwatches|smartwatch|apple watch|airpods?|headphones?|earbuds?|tablets?|laptops?|computers?|smart tvs?|cameras?|dslrs?|mirrorless|lenses|lens|photograph\w*)\b/i;
const upcoming=/将于|即将|将(?:发布|推出|亮相|开售|正式)|定档|预计|有望|官宣时间|预告|预热|明年|敬请期待|前瞻|倒计时|予定|予告|まもなく|\b(?:coming soon|previews?|tease[ds]?|upcoming|tomorrow|next year|predictions?|will (?:launch|release|showcase|announce|unveil)|(?:set|plans?|scheduled) to|to (?:keynote|launch|unveil|announce)|save the date|register|what to expect|watch live|how to watch|join us|tickets?|call for speakers)\b/i;
const ads=/赞助内容|促销|限时优惠|导购|大促|红包|满减|降价|领券|超值|低至|特惠|特价|秒杀|返现|补贴价|セール|\b(?:sponsored|advertorial|discounts?|promo code|free trial|savings|buy now|shopping guide|gift guide|best deals|must-have|cyber monday|innovation award|save up to)\b|\d+\s*%\s*off\b/i;
const hardwareItem=/穿戴|硬件|家电|传感器|机械臂|机器(?:人|狗)|智能(?:锁|门铃|门窗|开关|眼镜|水表|灯|插座|工具|戒指|设备)|助盲|盲文|测量仪|控制器|热像仪|机器人|ロボット|センサー|\b(?:robots?|wearables?|devices?|glasses|sensors?|tools?|trackers?|humanoids?|appliances?|monitors?|controllers?|thermostats?|thermometers?|locks?|switches|plugs?|rings?|doorbells?|printers?|braille|displays?|photo frames?|detectors?|pumps?|translators?|deadbolt)\b/i;
const launchVerb=/发布|上市|推出|开售|首发|量产|交付|发售|亮相|上线|公布|発売|発表|公開|\b(?:unveils?|unveiled|announc(?:es?|ed)|launch(?:es|ed)?|rolls? out|introduc(?:es?|ed|ing)|debuts?|releases?|ships?|available (?:today|now)|now available|just revealed)\b/i;
const analysisOnly=/图灵测试|大模型|成本|均价|销量|行业趋势|市场份额|论坛|展会|展区|投融资|融资|峰会|专访|预测|发布计划|\b(?:raises?|funding|patents?|market share|robotaxi|software|programming|report|legal|predictions?|rumou?rs?|patent|survey|awards?|lawsuit|app launches|app updates?|apps|sold|gemini robotics|developers?|review)\b/i;
const useless=t=>!t||nav.test(t)||noise.test(t)||ads.test(t);
const technology=/人工智能|智能|机器人|传感|软件|硬件|芯片|开发者|操作系统|模型|计算|技术|半导体|终端|设备|眼镜|无人机|开源|新品|开发工具|电子|雷达|可穿戴|光刻|自动化|编程|数字人|游戏主机|\b(?:ai|software|hardware|chip|compute|gpu|devices?|developer|developers|robots?|robotics|llm|wearable|open source|smart|sensor|computing|glasses|ios|android|xbox|wwdc\d*|unpacked|nintendo direct|playstation|nvidia|openai|copilot|gpt|sdk|api)\b/i;
const commentary=/盘点|解说|吐槽|总结|爆料|揭秘|体育|赛事|赛后|赛前|联赛|锦标赛|记者会|回顾历届|reaction to|keynote speaker|keynote address|keynote remarks|survival outcomes|insights from|recap of|highlights from last year/i;
const notHardware=/终止分拆|创业板|证券|股价|融资|出货量|市占率|市场份额|销量|榜单|教程|对比|选购攻略|模拟实验|\b(?:how to|vs\.? |should you buy|shipments?|market share|rank(?:s|ed)?\s+(?:no\.?\s*\d+|first\b|#\d+)|ranking|marketing tools|ai tools|simulated|engine [0-9]|tutorial|benchmark|developer tools|gaming mouse|delivery runs)\b/i;
// A session about software, a model or an SDK can be a real demonstration.
// Hardware shopping filters must not suppress these event leads.
const eventNoise=/融资|市场份额|行业趋势|专访|发布计划|教程|往届|传闻|\b(?:funding|raises?|market share|awards?|lawsuit|rumou?rs?|review|tutorial|how to|forecast|interview|highlights from)\b/i;
const session=/技术演示|实机演示|开源发布|实测演示|现场演示|发布仪式|開発者会議|実演|시연회|발표회|제품 공개 행사|produktpräsentation|live[- ]demo(?:nstration)?|demo day|launch demo|technical demo|developer keynote|demonstrated .{1,80} (?:at|during) /i;
const sessionTech=/ソフトウェア|ロボット|センサー|人工知能|소프트웨어|로봇|인공지능|반도체|KI-Modell|Robotik|机器学习|智能体|算法|量子|开发套件|大模型|\b(?:robotic|quantum|processor|semiconductor|framework|artificial intelligence)\b/i;
// Indices surface sales announcements, invitations and image galleries alongside
// actual launch coverage. Filter those here, before journalists spend a slot on them.
const advanceNotice=/即日起报名|将亮相|将登场|时间定了|时间敲定|届时|观看指南|将举行|将召开|将举办|发布会官宣|明[日天晚]|[月日号点]\s*(?:正式)?(?:开启|举行|举办|开幕|召开|见)|[点时]见|開催決定|開催のお知らせ|ご案内|開催します|参加者募集|配信予定|앞두고|예고|개최한다|\b(?:will (?:be |host|hold|present|demonstrate)|to (?:run|host|hold|showcase|present|demonstrate|debut|take place)|announces plans|ahead of|pr[oó]xim[oa]|invitation|inscri[cç][aã]o|akan (?:digelar|meluncur))\b/i;
const offTopic=/图集|图赏|图说|现场图|组图|相册|被曝|造假|辟谣|传言|倒闭|涉嫌|招股|路演|概念股|股东|复盘|八卦|签约仪式|洽谈会|展台巡礼|证伪|年终盘点|\b(?:photo(?:s| gallery|s from)?|gallery|in pictures|file photos?|press invitation|projections|scandals?|lawsuits?|fraud|rumors?|trailer|fan made)\b/i;
const localizedSession=/發表會|技術展示|現場展示|成果演示|发布演示|实操演示|直播回放|全程回放|公開デモ|デモ(?:動画|映像|ンストレーション)|リリース.{0,30}実演|출시 행사|시연(?:했다|을)|공개 시연|발표 행사|teknologi diluncurkan|\b(?:demo (?:video|replay)|(?:launch|keynote|livestream) replay|product walkthrough|demonstrated live|demonstrated its|lan[çz]amento ao vivo|d[ée]monstration (?:en direct|publique)|demonstra[çc][aã]o ao vivo|demostraci[oó]n en vivo|evento de (?:lanzamiento|lançamento)|lancement en direct|peluncuran resmi|acara peluncuran|live-präsentation|trình diễn trực tiếp)\b/i;
const localizedTech=/機器人|軟體|智慧|晶片|生成AI|画像認識|音声認識|業務自動化|開発ツール|開発者|オープンソース|アプリ|機械学習|디바이스|플랫폼|스마트|인공지능|모두의 AI|\b(?:robotique|robotica|rob[oó]tica|rob[oô]s?|logiciel|sistemas?|teknologi|perangkat|intelig[êe]ncia artificial|intelligence artificielle|ia|ki|tecnolog[ií]a|tecnologia|technologie|technologies|platform|kecerdasan buatan|công nghệ)\b/i;
const specialDevice=/潜水(?:仪|电脑)|(?:GPS|骑行|智能).{0,8}码表|助行|助听|康复手套|外骨骼|智能(?:屏显|触控|墙壁|场景)开关|(?:^|[^a-z])ai\s*(?:显示|翻译|音频)?眼镜|智能(?:琴|吉他|拐杖|头盔|魔方|乐器|训练器|眼罩|跳绳|门磁|助理|录音|骑行|呼叫器|宠物|喂食|水质|气象|码表|测距仪)|传感|毫米波雷达|控制终端|录音[卡笔]|翻译[机笔]|点读笔|电子乐器|运动分析仪|水下机器人|气体检测|空气监测|盲人导航|工业网关|机器视觉模块|加速度センサ|認識センサ|測距センサ|姿勢検出|音声認識|距離センサ|ロボットハンド|プロセッサーモジュール|\b(?:exoskeletons?|hearing aids?|assistive devices?|weather stations?|occupancy sensors?|bike computers?|smart instruments?|recorders?|smart pedals?|water monitors?|energy meters?|hubs?|training aids?|lidar)\b/i;
const smartSignal=/(?:^|[^a-z])ai\s*(?:显示|翻译|音频)?眼镜|機械学習|姿勢検出|音声認識|ジェスチャー|姿态识别|语音识别|离线识别|ロボットハンド|生物识别|毫米波|脑机接口|助行|外骨骼|助听|自适应|联动控制|自动识别|离线翻译|空间感知|识别传感|\b(?:adaptive|connected|machine learning|lidar)\b/i;
const gallery=/\[图片\]|\[포토(?:뉴스)?\]|TF사진관|현장사진|포토뉴스|부스에 선|출시 행사(?:서 축사| 참석한)|부스투어|展台巡览|【(?:広告|AD|PR記事)】|사이언스게시판/i;
const liveNotice=/생중계(?!를 마쳤다)|생방송 예정|일 열릴|출시 행사 예고|실시간 중계 예정/i;
// The word "plug" in a company name, or "tool" in an AI service,
// does not by itself identify a physical device. Keep these as intel.
function productSubject(title){
  const subject=title.replace(/\b(?:plug[ -]and[ -]play|(?:ai|software|digital) tools?)\b/gi,' ');
  return hardwareItem.test(subject)||specialDevice.test(subject);
}
const handsOn=/\b(?:hands[ -]on (?:with|review)|i (?:used|tried|tested|spent|replaced|bought)|i['’]ve (?:used|tried|tested)|(?:with|and|using|on|replaced) my)\b/i;
export function lanes(t,src='',namedCatalogue=false){
  if(useless(t))return [];
  const out=[], concrete=hardwareItem.test(t)||specialDevice.test(t);
  const inScope=!advanceNotice.test(t)&&!offTopic.test(t);
  if(!upcoming.test(t)&&!common.test(t)&&!/荣耀(?:Magic|WIN|\d{3}系列)|小米\s*\d{2}\s*(?:Pro|系列)|Galaxy S\d+/i.test(t)){
    if(inScope&&!showPreview(t)&&!gallery.test(t)&&!liveNotice.test(t)&&!commentary.test(t)&&!eventNoise.test(t)&&(technology.test(t)||sessionTech.test(t)||localizedTech.test(t))&&
      (launch.test(t)||session.test(t)||localizedSession.test(t))&&!/開催予定|예정|wird .{0,60} vorstell/i.test(t))out.push('flash');
    if(inScope&&concrete&&productSubject(t)&&(focus.test(t)||smartSignal.test(t))&&!analysisOnly.test(t)&&!notHardware.test(t)&&
      !/\bIPO\b|港股|A股|回A|港交所|证监|(?:企业|公司|集团)上市|上市(?:计划|(?:最新)?进展|辅导|申请|前夕|后首)|募资|净利|市值|财报|季报|申报稿|开源|训练框架|算法模型|基础模型|具身大模型|RoboRSI|开源模型|open.source model/i.test(t)&&
      (namedCatalogue||launchVerb.test(t)||!handsOn.test(t)&&/certificate id:|\b[a-z]{1,12}[- ]?\d{1,5}[a-z]*\b/i.test(t.replace(/20\d\d/g,''))))out.push('product');
  }
  if(src==='SEC Form D')return /^D\s+-\s+/i.test(t)?['startup']:[];
  if(/初创|创业公司|种子轮|轮融资|天使轮|孵化|融资|\b(?:startup\w*|funding|raises?|venture capital|seed round|series [a-e]|accelerator|crowdfund\w*)\b/i.test(t) || /Kickstarter|Indiegogo|Product Hunt|BackerKit|Show HN|YC$/.test(src))out.push('startup');
  if(/历史|博物馆|诞生|发明|口述史|周年|vintage|museum|history of|retrospective|anniversary|retrocomputing/i.test(t))out.push('classic');
  if(focus.test(t)||launch.test(t)||concrete||/芯片|算法|新材料|大模型|半导体|量子|模型|神经|算力|研究成果|科研|\b(?:quantum|model|research|semiconductor|gpu|chip|compute|engineering|llms|innovation|machine learning|technology)\b/i.test(t))out.push('intel');
  return out;
}
const stampPattern=/(?:^|\s|[|·])((?:20\d{2}\s*(?:年|[-./])\s*\d{1,2}\s*(?:月|[-./])\s*\d{1,2}\s*日?)|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},\s+20\d{2})(?=$|\s|新闻|活动|发布|[|·])/i;
function extract(label,stamp){
  const raw=html(label),match=raw.match(stampPattern);
  let published=stamp&&/20\d{2}/.test(stamp)?date(stamp):null;
  if(!published&&match){
    const v=match[1].trim(),parts=v.match(/\d+/g);
    if(parts.length===3){
      const iso=parts.map(n=>n.padStart(2,'0')).join('-');
      if(date(iso)===iso)published=iso;
    }else published=date(v);
  }
  let title=raw;
  if(match?.index===0)title=title.slice(match[0].length).split(/\s+(?:20\d\d年)?\d{1,2}月\d{1,2}日[，,]/)[0];
  else if(match&&match.index+match[0].length===raw.length)
    title=raw.replace(match[0],' ').trim();
  title=title.trim().replace(/^(?:新闻|活动|资讯|快讯|Article)\s+/i,'').replace(/\s+(?:NEW|Read more|阅读更多)$/i,'').trim();
  return {title:title.slice(0,180),published};
}
export function classify(row){
  const {title,published}=extract(row.title,row.published);
  const catalogue=catalogueLanes({...row,title,published});
  if(catalogue)return {...row,title,published,lanes:catalogue};
  const social=row.via==='index'&&/X 官方账号|哔哩哔哩官方账号|YouTube 官方频道|Reddit 硬件社区|小红书/.test(row.source);
  // A named store listing can lack both a launch verb and a model number.
  // Keep the two variants as separate URLs, even inside a shared review group.
  const namedCatalogue=row.source==='Switch Science 上市记录'&&row.via==='direct'&&!!published&&
    /^https:\/\/www\.switch-science\.com\/products\/\d{3,10}$/.test(row.url)&&
    /^[a-z][a-z\d .-]{1,32}\s+[-–]\s+(?:オープンソース)?ロボットハンド[（(][左右]手[）)]$/i.test(title);
  const lanesForItem=lanes(title,row.source,namedCatalogue).filter(k=>{
    // A report or replay dated today may still explicitly advertise a future
    // session or refer to a much older one. Never infer a launch date from it.
    if(k==='flash'&&published){
      const today=Date.parse(published);
      for(const match of title.matchAll(/(?:(20\d\d)年)?(\d{1,2})月(\d{1,2})(?:日|号)/g)){
        const year=Number(match[1]||published.slice(0,4));
        const offsets=(match[1]?[0]:[-1,0,1]).map(d=>Date.UTC(year+d,+match[2]-1,+match[3])-today);
        if(!offsets.some(n=>n>=-2*86400000&&n<=0))return false;
      }
    }
    if(k==='flash')return published&&(!social||/官方直播|发布会回放|全程回顾|官方回放|技术演示|official launch|full keynote|product unveiling|official demo/i.test(title));
    if(k==='product')return !/full.stack development|how (we|does)|ways to make money|demos every month/i.test(title)&&
      (!social||/新款|新品|开售|首发|发售|preorder|pre-order|now shipping|now available|unveils? (?:the )?(?:new|first)/i.test(title));
    return true;
  });
  return {...row,title,published,lanes:lanesForItem};
}
// Only the newest scan feeds the catalogue. Distinguish historical leads
// explicitly so editors re-open the SKU, confirm stock and verify the price.
export function storeNotes(stores=[]){
  if(!stores.some(r=>r.observations?.length))return [];
  const lines=['## 当日商城轮查（北京时间）','',
    '按商品地址去重，展示本日最后一次核价记录。前轮价格仅供选题，写稿前重新打开详情页核实同款、现货及实价。当天复查失败即撤下旧价，跨日清空。',''];
  for(const {name,observations=[],checks=[]} of stores){
    if(!observations.length)continue;
    const fresh=new Set(checks.map(c=>c.url));
    lines.push('- '+name+' 已查 '+observations.length+' 款，最后一次核出报价 '+observations.filter(x=>x.listedCNY).length+' 款。');
    for(const {at,url,model,listedCNY} of observations){
      const hhmm=new Date(Date.parse(at)+28800000).toISOString().slice(11,16);
      const link=url.startsWith('https://store.dji.com/cn/product/')?url+'?set_region=CN':url;
      const label=(model||new URL(url).pathname.split('/').filter(Boolean).at(-1)).replace(/[\\*_[\]|!~]/g,c=>'\\'+c);
      lines.push('  - '+hhmm+(fresh.has(url)?' 本轮':' 前轮，需复查')+' ['+label+']('+link+') '+
        (listedCNY?'当时 ¥'+listedCNY:'未核出报价'));
    }
  }
  return [...lines,''];
}

export function report(summary,sources){
  const failed=sources.filter(s=>s.mode!=='check'&&s.status!=='parsed');
  const manual=sources.filter(s=>s.mode==='check');
  const retries=sources.filter(s=>s.attempts?.some(a=>a.retry==='timeout'));
  const list=arr=>arr.length?arr.map(s=>'- '+(s.url?'['+s.name+']('+s.url+')':s.name)+'（'+s.status+'）').join('\n'):'无';
  return ['# 全球扫源日报 · '+summary.day,'','共 '+sources.length+' 个入口，直采 '+summary.attempted+' 个，解析成功 '+summary.parsed+' 个，未解析 '+failed.length+' 个，另有 '+manual.length+' 个按需核验。','',
    '以下均为原始线索。同一事件可能出现在多个栏目，仍需核准原始日期、来源、价格、型号和图权。线索数量不计入已审核、已入库或已发布数量。无原始日期的线索按首次发现时间留档，不进入快讯清单。','',
    ...(Number.isInteger(summary.claimedPrimary)?['跨栏核重后，已从选题队列排除 '+summary.claimedPrimary+' 个已用主来源。原始线索保留，写稿前还须核对同一事件、图片、型号和未接收的投稿。','']:[]),
    ...Object.entries(summary.counts).map(([k,n])=>'- ['+k+']('+k+'.json) '+n+' 条'),'',
    ...(summary.productBrief?.status==='ok'?
      ['[智能硬件核查清单](product-brief.md) · '+summary.productBrief.groups+' 组，归并 '+summary.productBrief.merged+' 条，'+summary.productBrief.verify+' 组优先查证，'+summary.productBrief.priceConflicts+' 组标题报价冲突。仅供复核。','']:
      summary.productBrief?['智能硬件补查本轮未完成，原始队列独立保存。上一次核查清单须按日期使用。','']:[]),
    '产品、情报和初创线索先按来源轮换，再参考今日、近七日及次日预演的地区分布调整优先级。来源地区仅用于拓宽选题，不作品牌归属、总部或事件地点的证据。','',
    '## 公开替代路径','',
    '[发布演示待核清单](demo-evidence.json) '+(summary.demos?.candidates||0)+' 条，本次另排除已投稿的同一发布或同版同播放器演示 '+(summary.demos?.alreadySubmitted||0)+' 条。仅标记同版演示材料、原始日期、封面响应和许可入口。核实作者、实际演示步骤、配图权属和播放情况后才能投稿，二次报道与动图均不计视频。','',
    '[大陆商城新品标价线索](mainland-offers.json) '+(summary.mainlandOffers||0)+' 条，另有[规格核价目录](mainland-catalogue.json) '+(summary.catalogueSize||0)+' 个详情地址。目录只供查价，不能据此将旧款列为新品。按品牌型号、最近实质发布、智能功能和独立图权逐项核对。','',
    ...(retries.length?['规格目录超时后复查 '+retries.length+' 页，恢复 '+retries.filter(s=>s.status==='parsed').length+' 页。两次结果均保留在 [coverage.json](coverage.json)。','']:[]),
    ...(summary.localStock?['复用本日核查清单内 '+summary.localStock+' 款大陆商城同货号现货报价，已计入规格核价目录。','']:[]),
    ...(summary.storeChecks||[]).map(r=>r.name+'可查 '+r.found+' 款，本轮轮查 '+(r.checked||0)+' 款，同规格在售核价 '+r.verified+' 款。'+
      (r.blocked?'服务返回 HTTP '+r.blocked+'，已停止本轮查询。':'')+
      (r.checks||[]).filter(c=>c.status!=='已核价').map(c=>'\n- ['+new URL(c.url).pathname.split('/').filter(Boolean).at(-1)+']('+c.url+') '+c.status).join('')),'',
    ...storeNotes(summary.storeChecks),
    '从公开新闻页和订阅正文提取到 '+(summary.referrals||0)+' 条[商品、众筹项目和视频直达链接](referrals.json)。这些链接仍需确认型号、日期、官方账号、价格和在售状态。','',
    '原入口失败或按需查询时，另从发布方公开渠道解析到链接的有 '+(summary.publisher||0)+' 个，仅索引有线索的有 '+(summary.index||0)+' 个。索引和官方博客不能替代原始项目页或报价。','',
    ...sources.filter(s=>s.recovered).map(s=>'- ['+s.name+']('+s.recovered.url+') · '+(s.recovered.via==='publisher'?'发布方公开渠道':'搜索索引')+'，'+s.recovered.links+' 条链接'),'',
    '## 仍需按型号查证、授权或查找原文','',
    ...sources.filter(s=>s.status!=='parsed'&&!s.recovered).map(s=>'- '+s.name+' · '+s.manual),'',
    '## 直采失败或未解析到链接','',list(failed),'','## 按需核验（check）','',list(manual),'',
    '明细见 [coverage.json](coverage.json)，初筛线索见 [leads.json](leads.json)。',''].join('\n');
}
function clean(href,base){
  try{
    const u=new URL(href.replaceAll('&amp;','&'),base);
    if(u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.')||/^\d+\./.test(u.hostname)||/\.(local|test|invalid|internal|example|localhost)$/.test(u.hostname))return;
    if(/(?:^|\/)(login|signin|register|cart|account|search|privacy|terms|tags?|authors?|newsletter|subscribe|contact|about|topics?|sitemap|exhibitors)(?:\/|$)|\.(?:png|jpe?g|webp|css|js|pdf)$/i.test(u.pathname))return;
    if(/^\/categor(?:y|ies)(?:\/|$)/i.test(u.pathname)&&!/^\/categor(?:y|ies)\/[^/]+\/[^/]+\.html$/i.test(u.pathname))return;
    u.hash='';
    for(const k of [...u.searchParams.keys()])if(/^(utm_.+|ref|source|fbclid|gclid)$/i.test(k))u.searchParams.delete(k);
    if([...u.searchParams.keys()].some(k=>/token|key|secret|email|signature|session/i.test(k)))return;
    if(u.href.length<550&&u.href!==new URL(base).href)return u.href;
  }catch{}
}
// Keep full-line pricing out of the new-product feed. A product in more
// than one catalogue needs the same model and price on every appearance.
export function priceIndex(shelves,day){
  const byUrl=new Map(),conflicts=new Set();
  for(const [sourceUrl,rows] of [...shelves].sort(([a],[b])=>a.localeCompare(b))){
    if(!waveCatalogue(sourceUrl))continue;
    const seen=new Set();
    for(const {url,model,value} of rows){
      const prior=byUrl.get(url);
      if(seen.has(url)||!Number.isFinite(value)||value<=0||prior&&(model!==prior.model||value!==prior.listedCNY))
        conflicts.add(url);
      seen.add(url);
      if(!prior)byUrl.set(url,{model,url,listedCNY:value,sourceUrl,observedOn:day,published:null});
    }
  }
  return [...byUrl.values()].filter(row=>!conflicts.has(row.url)).sort((a,b)=>a.model.localeCompare(b.model));
}
export function mainlandOffers(body,base){
  const rows=new Map();
  if(base==='https://www.waveshare.net/left_column/new.htm'){
    const page=body.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ');
    for(const item of page.matchAll(/<li\b[^>]*>([\s\S]{1,7000}?)<\/li>/ig)){
      const block=item[1];
      const prices=[...block.matchAll(/<span\s+class=["']price["']>\s*[¥￥](\d+(?:\.\d{1,2})?)\s*<\/span>/ig)];
      const links=[...block.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["']/ig)].map(x=>x[1]);
      const model=html(block.match(/<em>([^<]+)<\/em>/i)?.[1]||'');
      const title=html(block.match(/<h4>([\s\S]+?)<\/h4>/i)?.[1]||'');
      if(prices.length!==1||!model||!links.length||new Set(links).size!==1||
         !/^\/shop\/[\w().+-]+\.htm$/i.test(links[0])||useless(title)||common.test(title)||
         !/识别|传感|机器人|语音|智能|边缘计算|雷达|联动控制|\bAI(?:oT)?\b/i.test(title))continue;
      const url=clean(links[0],base),value=Number(prices[0][1]);
      if(!url||!Number.isFinite(value)||value<=0)continue;
      rows.set(url,{title:title.slice(0,180),model:model.slice(0,86),url,listedCNY:value,published:null});
    }
    return [...rows.values()];
  }
  if(new URL(base).origin!=='https://www.dfrobot.com.cn')return [];
  const page=body.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ');
  for(const block of page.split(/<div\b[^>]*\bclass=["'][^"']*\bproductBlock\b[^"']*["']/i).slice(1)){
    const attrs=block.split('>',1)[0];
    if(!/\bdata-new=["']1["']/i.test(attrs))continue;
    const value=Number(attrs.match(/\bdata-price=["'][￥¥]\s*(\d+(?:\.\d{1,2})?)["']/i)?.[1]);
    if(!Number.isFinite(value)||value<=0)continue;
    const a=block.match(/<a\b[^>]*\bhref=["'](\/?goods-\d+\.html)["'][^>]*>\s*<img\b[^>]*\balt=["']([^"']+)["']/i);
    if(!a)continue;
    const url=clean(a[1],base),title=html(a[2]).slice(0,180);
    if(!url||useless(title)||common.test(title)||!/(?:智能|识别|离线|人工智能|物联网|传感器|感知|姿态|手势|雷达|机械臂|机器人|\bAI\b)/i.test(title))continue;
    rows.set(url,{title,url,listedCNY:value,published:null});
  }
  return [...rows.values()];
}
// These publishers advertise HTTPS feeds directly. Their retired aliases
// point to an HTTP destination, which the public reader must not follow.
const publisherFeeds=new Set(['www.tomshardware.com','www.windowscentral.com','www.tomsguide.com']
  .map(host=>'https://'+host+'/feeds.xml'));
// Reject truncated XML and unrelated destinations *before* captions, referrals or
// catalogue prices enter the queue. Other publishers can redirect to feed hosts.
export function sourceProblem(body,requested,final,mode){
  const start=new URL(requested),end=new URL(final);
  if(publisherFeeds.has(start.href)&&end.href!==start.href)return 'unexpected-destination';
  if(['https://www.huaweicloud.com/news.html','https://www.pudurobotics.com/en/news'].includes(start.href)&&start.href!==end.href)return 'unexpected-destination';
  if(start.origin==='https://www.lg.com'&&start.pathname.startsWith('/global/newsroom/')&&
      (start.origin!==end.origin||!end.pathname.startsWith('/global/newsroom/')))return 'unexpected-destination';
  if(start.hostname==='www.techradar.com'&&start.pathname==='/feeds.xml'&&
      (end.origin!==start.origin||end.pathname!==start.pathname))return 'unexpected-destination';
  if(mode==='feed'){
    const xml=body.replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/gi,'').trim();
    const root=xml.match(/^(?:<\?[^>]*>\s*)*(?:<!DOCTYPE[^>]*>\s*)?<(rss|feed|rdf:RDF)(?:\s|>)/i)?.[1];
    if(!root)return 'not-feed';
    if(!new RegExp('</'+root+'\\s*>$','i').test(xml))return 'incomplete-feed';
    const tags=root.toLowerCase()==='feed'?'entry':'item';
    const opened=xml.match(new RegExp('<'+tags+'(?:\\s|>)','ig'))?.length||0;
    const closed=xml.match(new RegExp('</'+tags+'\\s*>','ig'))?.length||0;
    if(opened!==closed)return 'incomplete-feed';
  }
}

function lgNews(page,add){
  for(const block of page.split(/<li\b[^>]*>/i).slice(1)){
    const card=block.split(/<\/li>/i,1)[0];
    const link=card.match(/<a\b[^>]*\bhref=["'](?:https:\/\/www\.lg\.com)?(\/global\/newsroom\/news\/[\w-]+\/[\w-]+\/?)["'][^>]*>\s*<strong\b[^>]*>([\s\S]{1,500}?)<\/strong>/i);
    const stamp=card.match(/class=["'][^"']*\bcmp-date\b[^"']*["'][^>]*>\s*(\d\d)\/(\d\d)\/(20\d\d)\s*</i);
    if(!link||!stamp)continue;
    const day=stamp[3]+'-'+stamp[2]+'-'+stamp[1];
    if(date(day)===day)add(link[2],link[1],day);
  }
}

export function parseSource(body,base,mode){
  if(mode==='feed'&&brandFeed(base))return catalogueEntries(body,base,html);
  const articleOrigin=mode==='feed'&&publisherFeeds.has(base)?new URL(base).origin:null;
  const found=new Map();
  function add(title,href,stamp){
    const {title:name,published}=extract(title,stamp),url=clean(href,base);
    if(!url||useless(name)||name.length<(/\p{Script=Han}/u.test(name)?4:6)||!/\p{L}/u.test(name)||found.has(url))return;
    if(articleOrigin&&new URL(url).origin!==articleOrigin)return;
    found.set(url,{title:name,url,published});
  }
  if(base==='https://www.pudurobotics.com/en/news'&&mode==='page'){
    const news=puduContent(body)?.serverNewsList;
    if(!Array.isArray(news))return [];
    for(const x of news.slice(0,40)){
      if(!x||x.type!=='news'||x.isOutUrl!==false||x.outUrl||typeof x.title!=='string'||
        !/^\/news\/[a-z0-9-]{3,160}$/.test(x.link)||!/^20\d\d\.\d\d\.\d\d$/.test(x.date))continue;
      const stamp=x.date.replaceAll('.','-');
      if(date(stamp)===stamp)add(x.title,'/en'+x.link,stamp);
    }
    return [...found.values()];
  }
  if(mode==='feed'){
    for(const item of body.split(/<(?:item|entry)\b[^>]*>/i).slice(1)){
      const part=item.split(/<\/(?:item|entry)>/i,1)[0];
      const title=part.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]||'';
      const link=part.match(/<link\b[^>]*>\s*(?:<!\[CDATA\[)?(https?:\/\/[^<\s\]]+)/i)?.[1]||
        [...part.matchAll(/<link\b[^>]*>/gi)].map(x=>x[0]).find(x=>!/rel=["'](?:self|enclosure)/i.test(x))?.match(/href=["']([^"']+)/i)?.[1];
      // Atom's updated stamp can precede published in the document.
      const stamp=part.match(/<(?:pubDate|published|dc:date)\b[^>]*>([^<]+)/i)?.[1]||
        part.match(/<updated\b[^>]*>([^<]+)/i)?.[1];
      if(link)add(title,link,stamp);
    }
  }else{
    const page=body.replace(/<(script|style|nav|footer|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,' ');
    if(new URL(base).origin==='https://www.lg.com'&&new URL(base).pathname.startsWith('/global/newsroom/')){
      lgNews(page,add);
      return [...found.values()];
    }
    if(base==='https://www.huaweicloud.com/news.html'){
      for(const a of page.matchAll(/<a\b[^>]*\bhref=["'](https:\/\/www\.huaweicloud\.com\/news\/(20\d\d)\/\d{12,20}\.html)["'][^>]*>([\s\S]{1,5500}?)<\/a>/gi)){
        const title=html(a[3].match(/<h3\b[^>]*>([\s\S]{1,240}?)<\/h3>/i)?.[1]||'');
        const label=html(a[3]);
        const parts=label.match(/(\d{1,2})\s+(\d{1,2})月\s+(20\d\d)\s+\3\s*\/\s*0?(\d{1,2})\s*\/\s*0?(\d{1,2})\b/);
        if(!title||!parts||parts[3]!==a[2]||+parts[1]!==+parts[5]||+parts[2]!==+parts[4])continue;
        const iso=parts[3]+'-'+parts[2].padStart(2,'0')+'-'+parts[1].padStart(2,'0');
        if(date(iso)!==iso)continue;
        const model=label.match(/(?:硬件|产品|终端)\s*“([^”]{2,26})”\s*(?:在.{0,15})?(?:亮相|发布|开售)/)?.[1];
        add(model&&!title.includes(model)?title+' · “'+model+'”':title,a[1],iso);
      }
      return [...found.values()];
    }
    if(new URL(base).hostname==='newsroom.snap.com'){
      for(const block of page.split(/<time\b/i).slice(1)){
        const stamp=block.match(/datetime=["'](\d{4}-\d\d-\d\d)["']/i)?.[1];
        const title=block.match(/<h[1-6]\b[^>]*>([\s\S]{1,900}?)<\/h[1-6]>/i)?.[1];
        const href=block.match(/<a\b[^>]*\bhref=["'](\/[a-z0-9-]+)["']/i)?.[1];
        if(stamp&&title&&href)add(title,href,stamp);
      }
    }
    for(const a of page.matchAll(/<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]{1,4500}?)<\/a>/gi)){
      const href=clean(a[1],base);
      if(href&&new URL(href).hostname.replace(/^www\./,'')===new URL(base).hostname.replace(/^www\./,'')){
        const label=a[2].match(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i)?.[1]||html(a[2])||a[0].match(/(?:aria-label|title|alt)=["']([^"']+)/i)?.[1]||'';
        add(label,href,a[2].match(/<time\b[^>]*datetime=["']([^"']+)/i)?.[1]||html(a[2]).match(stampPattern)?.[1]?.replace(/[年月]/g,'-').replace(/日/g,''));
      }
    }
  }
  return [...found.values()];
}
// Only collapse syndicated headlines in the working queue. Keep all original
// URLs in leads and the alternative reporting attached to the selected item.
export function eventGroups(rows) {
  const byTitle=new Map(), output=[];
  const clean=t=>t.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu,'');
  for(const row of rows) {
    const title=row.via==='index'?row.title.replace(/\s+[-|–]\s+[^|]{1,52}$/u,''):row.title;
    const ordinal=title.match(/제\s*(\d+)\s*회(?=\s)/)?.[1];
    const key=clean(title.replace(/제\s*\d+\s*회(?=\s)/,''));
    const group=byTitle.get(key);
    const prior=group?.title.match(/제\s*(\d+)\s*회(?=\s)/)?.[1];
    if(key.length>=12&&group&&(!ordinal||!prior||ordinal===prior)&&Math.abs(Date.parse(group.published)-Date.parse(row.published))<=86400000) {
      const links=group.related??=[];
      if(group.url!==row.url&&!links.some(x=>x.url===row.url))
        links.push({url:row.url,title:row.title,source:row.source,via:row.via});
    } else {
      const item={...row};byTitle.set(key,item);output.push(item);
    }
  }
  return output;
}
export function fair(rows){
  const bins=new Map(),seen=new Set(),result=[];
  for(const row of rows.toSorted((a,b)=>(b.published||b.firstSeen).localeCompare(a.published||a.firstSeen))){
    const key=row.source;
    if(!bins.has(key))bins.set(key,[]);
    bins.get(key).push(row);
  }
  for(let i=0;bins.size;i++)for(const [k,v] of bins){
    if(i>=v.length){bins.delete(k);continue}
    const item=v[i],id=item.title.toLowerCase().replace(/[\p{P}\s]+/gu,'');
    if(!seen.has(id)){seen.add(id);result.push(item)}
  }
  return result;
}
// Discovery and intake must agree on which primary URLs are already taken.
// Reusing a supporting reference alone is not a duplicate. Keep the raw
// feed intact for research, and suppress exact primary matches in all lanes.
export async function claimedSources(base=root,productLinks=new Set()){
  const primary=new Set();
  function record(x){
    // Purchase URLs only suppress another lookup in product research.
    // Never treat a shared catalogue or supporting reference as a primary.
    if(x?.kind==='product'||x?.channel==='product'||x?.kind==='catalog'){
      if(typeof x.sourceUrl==='string'&&x.sourceUrl.startsWith('https://'))productLinks.add(x.sourceUrl);
      // A release already cited by a product should not generate another
      // hardware assignment for the same SDK on a second board. Leave
      // general references and every other tag available for research.
      if(Array.isArray(x.verifiedSources))for(const ref of x.verifiedSources){
        if(typeof ref!=='string')continue;
        const event=ref.match(/^(https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\/tag\/v?\d[\w.-]{0,64})\/?(?:[?#].*)?$/);
        if(event)productLinks.add(event[1]);
      }
      for(const key of ['purchaseLinks','channels'])if(Array.isArray(x[key]))for(const link of x[key]){
        const u=link?.url;
        if(typeof u==='string'&&/^https:\/\/[^/]+\/[^?#\s]+/.test(u)&&u.length<=2048&&!waveCatalogue(u))productLinks.add(u);
      }
    }
    const url=x?.sourceUrl||x?.primaryUrl;
    if(!url)return;
    try{primary.add(sourceKey(url))}catch{ /* identical to receive-drafts */ }
  }
  const f=path.join(base,'copy-of-hardwaremind-ai---global-decision-platform (3)','public','editorial-runtime.json');
  const rt=await fs.readFile(f,'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return {};throw e});
  for(const k of ['cards','articles','classics'])for(const item of rt[k]??[])record(item);
  // Some historic catalogue cards have a verified shop only in the overlay.
  const extra=await fs.readFile(path.join(path.dirname(f),'editorial-supplements.json'),'utf8')
    .then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return {};throw e});
  for(const item of rt.cards??[]){
    const links=extra?.items?.[item.id]?.purchaseLinks;
    if(Array.isArray(links))record({kind:'catalog',purchaseLinks:links});
  }
  for(const folder of ['inbox','library','queue/reserve'])await indexFiles(path.join(base,'data',folder),record);
  return primary;
}
export function unclaimedRows(leads,primary){
  const rows=[];
  for(const row of leads){
    let taken=false;
    try{taken=primary.has(sourceKey(row.url))}catch{ /* leave validation to the normal checks */ }
    if(!taken)rows.push(row);
  }
  return rows;
}

export async function recentSubmissions(day,base=file('queue/reserve')){
  const entries=[];
  for(let offset=-2;offset<=1;offset++){
    const stamp=new Date(Date.parse(day)+offset*86400000).toISOString().slice(0,10);
    const dir=path.join(base,stamp);
    const files=await fs.readdir(dir,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e});
    for(const entry of files){
      if(!entry.isFile()||!/^[a-z0-9][a-z0-9_-]*\.json$/.test(entry.name))continue;
      const p=path.join(dir,entry.name);
      if((await fs.lstat(p)).size>256*1024)continue;
      let draft;
      try{draft=JSON.parse(await fs.readFile(p,'utf8'))}catch{continue}
      if(draft?.id+'.json'===entry.name)entries.push(draft);
    }
  }
  return coveredSources(entries);
}

// A price index has no search or mirror fallback. Only the configured public
// catalogue can provide prices for this run. Keep the first failure for audit.
export function sourceRoutes(s){
  const {routes,manual}=alternatives(s);
  const direct=s.mode==='check'?[]:[{url:s.url,mode:s.mode,via:'direct'}];
  const exact=['specifications','store-index'].includes(s.catalog)||brandFeed(s.url);
  return {manual,routes:exact?direct:[...direct,...routes]};
}
function readShelf(resp,url,shelves){
  if(resp.status!==200)return {status:'http-'+resp.status,links:0};
  if(resp.url!==url||!waveCatalogue(url))return {status:'unverified',links:0};
  const body=resp.bytes.toString('utf8');
  if(!/^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(resp.headers['content-type']||'')||
     /captcha|just a moment|access denied|verify you are human|sign[ -]?in|log[ -]?in|登录|安全验证|访问受限/i.test(body.match(/<title[^>]*>([^<]+)/i)?.[1]||''))
    return {status:'restricted',links:0};
  const rows=signalsFor(body,'',url).catalogue||[];
  if(!rows.length)return {status:'no-links',links:0};
  shelves.set(url,rows);
  return {status:'parsed',links:rows.length};
}
const failureCode=e=>e.name==='TimeoutError'||e.name==='AbortError'?'timeout':e.code||'unavailable';
export async function retryShelves(sources,shelves,get=requestPublic,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
  const blocked=status=>/^(?:http-(?:401|403|407|429|451)|restricted|unverified|AIVA_DNS_REFUSED)$/.test(status);
  const retried=new Set();
  if(sources.some(s=>s.url?.startsWith('https://www.waveshare.net/')&&blocked(s.status)))return;
  for(const s of sources){
    if(retried.size>=2)break;
    const a=s.attempts?.[0];
    if(s.mode!=='page'||s.catalog!=='specifications'||!waveCatalogue(s.url)||s.status!=='timeout'||
       s.attempts?.length!==1||a?.via!=='direct'||a.url!==s.url||a.status!=='timeout'||retried.has(s.url)||shelves.has(s.url))continue;
    retried.add(s.url);
    await pause(1200);
    const retry={url:s.url,via:'direct',mode:'page',retry:'timeout',links:0};
    s.attempts.push(retry);
    try{Object.assign(retry,readShelf(await get(s.url,'feed'),s.url,shelves))}
    catch(e){retry.status=failureCode(e)}
    s.status=retry.status;s.links=retry.links;
    if(blocked(retry.status))break;
  }
}

async function scan(){
  const {sources}=await read('config/global-sources.json');
  sources.push(...await read('config/official-feeds.json').catch(e=>{if(e.code==='ENOENT')return [];throw e}));
  const seen=new Set(sources.map(x=>x.url));
  for(const s of await read('config/queue-sources.json'))if(s.feed&&!seen.has(s.feed)){
    sources.push({name:s.name,region:'Global',mode:s.kind==='html'?'page':'feed',url:s.feed,platformRows:[],tracking:[]});seen.add(s.feed);
  }
  const day=date(new Date().toISOString()),dir=file('queue/global');
  await fs.mkdir(dir,{recursive:true});
  const previous=await read('queue/global/leads.json').catch(e=>{if(e.code==='ENOENT')return [];throw e});
  const keep=new Map(previous.map(classify).filter(x=>x.lanes.length&&(!x.published||x.published<=day)&&(Date.parse(day)-Date.parse(x.firstSeen))<=45*86400000).map(x=>[x.url,x]));
  const history=await read('queue/global/coverage.json').catch(()=>null);
  const shopLists=new Map();
  const coverage=[],todo=[...sources],hostTimes=new Map(),references=new Map(),offers=[],storeQuotes=[],shelves=new Map();
  async function worker(){
    while(todo.length){
      const s=todo.shift(),r={...s,status:'check',links:0,newLeads:0};
      coverage.push(r);
      const {routes,manual}=sourceRoutes(s);
      r.manual=manual;r.attempts=[];
      for(const route of routes){
       const attempt={...route,links:0};r.attempts.push(attempt);
       try{
        const host=new URL(route.url).hostname,now=Date.now(),time=Math.max(now,hostTimes.get(host)||0);
        hostTimes.set(host,time+(route.via==='index'?2500:1200));
        if(time>now)await new Promise(resolve=>setTimeout(resolve,time-now));
        const resp=await requestPublic(route.url,'feed');
        if(s.catalog==='specifications'){
          Object.assign(attempt,readShelf(resp,s.url,shelves));
          break;
        }
        if(resp.status!==200){attempt.status='http-'+resp.status;continue}
        const body=resp.bytes.toString('utf8');
        const problem=sourceProblem(body,route.url,resp.url,route.mode);
        if(problem){attempt.status=problem;continue}
        if(!/html|xml|rss|atom|text\/plain/i.test(resp.headers['content-type']||'')||/captcha|just a moment|access denied|verify you are human/i.test(body.match(/<title[^>]*>([^<]+)/i)?.[1]||'')){attempt.status='restricted';continue}
        if(s.catalog==='store-index'){
          if(route.via!=='direct'||resp.url!==s.url){attempt.status='unverified';continue}
          const urls=merchantLinks(s.url,body);
          if(!urls.length){attempt.status='no-links';continue}
          shopLists.set(s.url,urls);
          attempt.links=urls.length;attempt.status='parsed';
          break;
        }
        if(route.via==='direct'&&s.catalog==='mainland'&&resp.url===s.url)
          for(const offer of mainlandOffers(body,resp.url))offers.push({...offer,observedOn:day,sourceUrl:resp.url});
        if(brandFeed(s.url)&&(route.via!=='direct'||resp.url!==s.url)){attempt.status='unverified';continue}
        const items=parseSource(body,resp.url,route.mode).filter(it=>s.name!=='SEC Form D'||/^D\s+-\s+/i.test(it.title));
        if(route.via!=='index')for(const ref of referrals(body)){
          if(!references.has(ref.url))references.set(ref.url,{...ref,seenOn:day,source:s.name,sourceUrl:route.url});
        }
        attempt.links=items.length;attempt.status=items.length?'parsed':'no-links';
        if(!items.length)continue;
        if(route.via!=='direct')r.recovered=attempt;
        for(const {catalogueQuote,...it} of items){
          if(it.published&&it.published>day)continue;
          // Refresh prices independently. Keep the lead's original date.
          if(catalogueQuote&&route.via==='direct'&&catalogueQuote.sourceUrl===s.url)
            storeQuotes.push({...catalogueQuote,observedOn:day});
          // Keep the original discovery date. A dated primary feed can improve
          // a date-less listing, never refresh an old story to today.
          const earlier=keep.get(it.url);
          if(earlier&&(earlier.published||!it.published||route.via==='index'))continue;
          const tags=classify({...it,source:s.name,via:route.via}).lanes;
          if(!tags.length)continue;
          keep.set(it.url,{...it,source:s.name,region:s.region,via:route.via,firstSeen:earlier?.firstSeen||day,lanes:tags});
          if(!earlier)r.newLeads++;
        }
        break;
       }catch(e){attempt.status=failureCode(e)}
       finally{if(route.via==='direct'){r.status=attempt.status;r.links=attempt.links}}
      }
    }
  }
  const priorDemos=await read('queue/global/demo-evidence.json').catch(e=>{if(e.code==='ENOENT')return {};throw e});
  const productLinks=new Set();
  const [seenDrafts,primary]=await Promise.all([recentSubmissions(day),claimedSources(root,productLinks)]);
  for(const u of seenDrafts.product)productLinks.add(u);
  for(const url of primary)seenDrafts.flash.add(url);
  const [demos]=await Promise.all([scanDemos(day,priorDemos,requestPublic,Date.now(),seenDrafts),...Array.from({length:6},worker)]);
  await retryShelves(coverage,shelves);
  await write('demo-evidence',demos);
  const ok=coverage.some(x=>x.catalog!=='specifications'&&x.catalog!=='store-index'&&(x.status==='parsed'||x.recovered));
  const leads=[...keep.values()].sort((a,b)=>a.url.localeCompare(b.url)),counts={};
  const unused=unclaimedRows(leads,primary);
  let productRows=[];
  const daily=await read('inbox/reports/'+day+'.json').catch(()=>({}));
  const ages={product:30,flash:2,intel:3,startup:45,classic:45};
  for(const [k,n] of Object.entries(ages)){
    const eligible=unused.filter(x=>x.lanes.includes(k)&&!seenDrafts[k]?.has(x.url)&&Date.parse(day)-Date.parse(k==='classic'?x.firstSeen:x.published||x.firstSeen)<=n*86400000);
    const candidates=fair(k==='flash'?eventGroups(eligible.sort((a,b)=>Number(a.via==='index')-Number(b.via==='index'))):eligible);
    const mix=daily?.day===day?daily.regions?.[k]:null;
    const crowded=['today','lastSevenDays','next'].flatMap(window=>Array.isArray(mix?.[window]?.concentrated)?mix[window].concentrated:[]);
    const rows=globalOrder(candidates,k,true,crowded);
    if(k==='product')productRows=rows;
    counts[k]=rows.length;if(ok)await write(k,rows);
  }
  if(ok)await write('leads',leads);
  const summary={day,entries:coverage.length,attempted:coverage.filter(x=>x.mode!=='check').length,parsed:coverage.filter(x=>x.status==='parsed').length,checkOnly:coverage.filter(x=>x.status==='check').length,counts};
  for(const via of ['publisher','index'])summary[via]=coverage.filter(x=>x.recovered?.via===via).length;
  summary.claimedPrimary=leads.length-unused.length;
  summary.remaining=coverage.length-summary.parsed-summary.publisher-summary.index;
  summary.referrals=references.size;
  summary.mainlandOffers=offers.length;
  const quoted=await Promise.all([...shopLists].sort(([a],[b])=>a.localeCompare(b)).map(async([source,urls])=>{
    const last=Array.isArray(history?.sources)?history.sources.find(s=>s?.url===source)?.storeChecks:null;
    const prev=last?.checks;
    const after=Array.isArray(prev)?prev.at(-1)?.url:undefined;
    const result=await collectPrices({day,source,urls,after,covered:seenDrafts.product});
    const observations=storeObservations({day,source,urls,covered:seenDrafts.product,now:Date.now(),result,
      previous:history?.day===day?last?.observations:undefined});
    const row=coverage.find(s=>s.url===source);
    if(row)row.storeChecks={observations,checks:result.checks,checked:result.checked,verified:result.rows.length,unverified:result.unverified,
      ...(result.blocked?{blocked:result.blocked}:{})};
    return result.rows;
  }));
  const catalogue=[...priceIndex(shelves,day),...quoted.flat()];
  summary.storeChecks=coverage.filter(s=>s.catalog==='store-index').map(s=>({name:s.name,found:s.links,
    ...s.storeChecks,verified:s.storeChecks?.verified||0}));
  summary.demos={status:demos.status,candidates:demos.candidates.length,alreadySubmitted:demos.alreadySubmitted,examined:demos.examined,apiCalls:demos.apiCalls};
  if(ok)await write('mainland-offers',offers);
  if(ok){
    // Verify only after the original product queue is materialized. A provider
    // outage or unreadable ledger must never drop or promote a lead.
    try{
      const optional=key=>read(key).catch(error=>{if(error.code==='ENOENT')return {};throw error});
      const previous=await optional('queue/global/product-brief.json');
      const priorOffers=catalogue.filter(x=>!x.indexUrl).map(x=>({...x,kind:'catalogue'}));
      const unusedOffers=[...offers,...priorOffers,...storeQuotes].filter(item=>!productLinks.has(item.url));
      const brief=await productBrief({day,rows:productRows,offers:unusedOffers,previous,report:daily,covered:productLinks,
        head:requestPublic,
        keys:providerKeys(process.env)});
      brief.worklist=productWorklist(brief,[...localStock(brief.pages,day),...offers,...catalogue,
        ...observedOffers(day,summary.storeChecks)],productLinks);
      brief.counts.researchLeads=brief.worklist.length;
      // Supplemental discovery cannot suppress the normal shop and news queues.
      const failures=brief.pages.filter(p=>p.status!=='ok'||p.native?.conflict||p.apify?.status==='conflict'||
        p.native?.availability==='out-of-stock'||p.native?.price?.currency==='CNY'&&
        catalogue.some(c=>c.url===p.url&&c.listedCNY!==p.native.price.value)).map(p=>p.url);
      brief.hardware=await hardwareSignals(day,catalogue,new Set([...productLinks,...failures]),requestPublic)
        .catch(()=>({sources:[],leads:[],status:'unavailable'}));
      const markdown=[briefMarkdown(brief),...storeNotes(summary.storeChecks)].join('\n');
      await write('product-brief',brief);
      await fs.writeFile(path.join(dir,'product-brief.md'),markdown);
      const inStock=localStock(brief.pages,day).filter(o=>!catalogue.some(x=>x.url===o.url));
      catalogue.push(...inStock);
      summary.localStock=inStock.length;
      summary.productBrief={status:'ok',...brief.counts,providers:brief.providers,usage:brief.days.at(-1).usage};
    }catch{
      summary.productBrief={status:'unavailable'};
      console.warn('::warning::产品补查未完成，请核对 product-brief.json 与本次日期，原站队列继续保存');
    }
  }
  summary.catalogueSize=catalogue.length;
  if(ok)await write('mainland-catalogue',catalogue);
  if(ok)await write('referrals',[...references.values()].sort((a,b)=>a.url.localeCompare(b.url)));
  await write('coverage',{...summary,evidenceVersion:await evidenceVersion('scan'),checkedAt:ok?new Date().toISOString():null,sources:coverage});
  await fs.writeFile(path.join(dir,'README.md'),report(summary,coverage));
  if(!ok)throw Error('全部入口未解析到链接，保留上一次线索结果');
  console.log(JSON.stringify(summary));
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await scan();
