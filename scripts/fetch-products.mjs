#!/usr/bin/env node
// Discovery only: an official listing is neither a publication approval nor
// evidence of licensed artwork, a price in China, or local availability.
// node scripts/fetch-products.mjs [--date YYYY-MM-DD] [--limit 30] [--dry]
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { productKey } from './product-discovery.mjs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const app = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
const today = () => new Date(Date.now()+28800000).toISOString().slice(0,10);
const valid = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d;
const recent = (d,day) => valid(d) && d <= day && Date.parse(day)-Date.parse(d) <= 30*86400000;
const plain = s => s.replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim();
const pad = n => n.padStart(2,'0');

// Country denotes the brand headquarters. Manufacturing and target sales markets
// are separate questions. The release feeds below cover Japan only.
export const feeds = [
  {brand:'THANKO',slug:'thanko',url:'https://www.thanko.jp/view/category/ct112',
    brandOriginUrl:'https://www.thanko.co.jp/view/company'},
  {brand:'Sanwa Supply',slug:'sanwa-supply',url:'https://www.sanwa.co.jp/info/news/',
    brandOriginUrl:'https://www.sanwa.co.jp/company/'},
  {brand:'ELECOM',slug:'elecom',url:'https://www.elecom.co.jp/news/new/index.html',
    brandOriginUrl:'https://www.elecom.co.jp/company/bases/index.html'},
];

// An allow-list avoids turning generic accessories and new colors into new products.
const classes = [
  [/伸縮LEDライト|ランタン|ヘッドランプ/,'户外照明'],
  [/トレイルカメラ|野鳥観察|フィールドスコープ/,'自然观察'],
  [/食洗機|食器洗い乾燥機/,'小型洗碗机'],
  [/ミルクフォーマー|コーヒーミル|コーヒーメーカー/,'咖啡冲调设备'],
  [/弁当箱炊飯器|調理ポット|パイメーカー|燻製器|低温調理器/,'便携料理设备'],
  [/ゲーミング手甲ヒーター|ネックヒーター|ウェアラブルヒーター/,'穿戴式保暖设备'],
  [/缶クーラー|車載冷蔵庫/,'便携制冷'],
  [/ガイドシステム|ワイヤレスガイド/,'无线导览'],
  [/テレワークブース|のぞき見防止できるPCバッグ/,'移动办公隔断'],
  [/KVM切替器|ドッキング一体型切替器/,'多机切换器'],
  [/曜日.{0,45}電源タップ|タイマー付き電源タップ/,'可编程插座'],
  [/光ファイバコネクタクリーナー|光コネクタ.{0,16}清掃/,'光纤维护工具'],
  [/産業用ギガビットハブ|産業用スイッチングハブ/,'工业网络设备'],
  [/左右部位別体組成計|部位別測定.{0,12}体組成計/,'分段体成分仪'],
  [/指紋認証リーダー/,'指纹识别终端'],
  [/拡大読書器|集音器|骨伝導イヤホン|点字ディスプレイ/,'辅助阅读与听力设备'],
  [/書画カメラ|フィルムスキャナー|デジタル顕微鏡/,'实物影像采集'],
  [/オーディオインターフェース|フィールドレコーダー|ミキサーを/,'录音与混音设备'],
];
function classify(title) {
  if (/スマートフォン|iPhone|Android|スマホ|携帯電話|開発ボード|保護フィルム|用ラック|交換用|専用ケース|ケーブルを発売|販売終了|リコール|お詫び/i.test(title)) return;
  return classes.find(([re])=>re.test(title))?.[1];
}

// Extract only known paths. Never fetch arbitrary URLs or follow redirects from a feed.
export function listings(feed,html,day) {
  const found = new Map();
  function add(href,title,date,imagePath,code) {
    const category = classify(plain(title));
    if (!category || (date !== null && !recent(date,day))) return;
    const url = new URL(href,feed.url).href;
    let image;
    if (imagePath) {
      const asset = new URL(imagePath,feed.url);
      const local = feed.slug === 'thanko' ? asset.origin === 'https://makeshop-multi-images.akamaized.net' &&
        asset.pathname.startsWith('/thankothanko/itemimages/'+code+'_') :
        asset.origin === new URL(feed.url).origin && asset.pathname.startsWith(
          feed.slug === 'elecom' ? href+'img/' : '/static/images'+href.slice(0,-'index.html'.length));
      if (local && !asset.username && !asset.password && /\.(?:jpg|jpeg|webp|png)$/i.test(asset.pathname)
        && !/placeholder|default|logo\./i.test(asset.pathname)) image = asset.href;
    }
    found.set(url,{url,title:plain(title),category,date,...(image?{image}:{}),code});
  }
  if (feed.slug==='thanko') {
    for (const [,href,id,body] of html.matchAll(/href="(\/view\/item\/(\d{12}))(?:\?category_page_id=ct112)?"[^>]*>\s*([\s\S]{1,800}?)<\/a>/gi)) {
      const title=body.match(/<img\b[^>]*\balt="([^"]+)"/i)?.[1] || plain(body);
      const img=body.match(/<img\b[^>]*\ssrc="(https:\/\/makeshop-multi-images\.akamaized\.net\/thankothanko\/itemimages\/[\w.-]+)"/i)?.[1];
      if (title) add(href,title,null,img,id);
    }
  } else if (feed.slug==='sanwa-supply') {
    for (const [,href,year,month,sku,body,mm,dd] of html.matchAll(/href="(\/info\/news\/(\d{4})(\d\d)\/([a-z0-9-]+)\/index\.html)"[^>]*>\s*((?:(?!<a\b)[\s\S]){1,800}?)class="kokai">(\d{1,2})月(\d{1,2})日/gi)) {
      const title=body.match(/<img\b[^>]*\balt="([^"]+)"/i)?.[1] || plain(body.split('</a>')[0]);
      const img=body.match(/<img\b[^>]*\ssrc="(\/static\/images\/info\/news\/[^"]+)"/i)?.[1];
      if (title && month===pad(mm)) add(href,title,year+'-'+month+'-'+pad(dd),img,sku.toUpperCase());
    }
  } else if (feed.slug==='elecom') {
    for (const [,item] of html.matchAll(/<li class="c-topics-item">([\s\S]*?)<\/li>/gi)) {
      const a=item.match(/href="(\/news\/new\/(\d{8})-\d+\/)"/);
      const img=item.match(/<img\s+src="(\/news\/new\/[^"]+)"/)?.[1];
      const date=item.match(/datetime="(\d{4}-\d\d-\d\d)"/)?.[1];
      const title=item.match(/class="c-topics-item__content">([\s\S]*?)<\/div>/)?.[1];
      if (a && title && date?.replaceAll('-','')===a[2]) add(a[1],title,date,img);
    }
  }
  return [...found.values()];
}

function product(feed,row,html,day) {
  let {date,code}=row;
  let detail, basis='厂商日本官网新品公告发布日期，非开售日';
  if (feed.slug==='thanko') {
    const release=html.match(/<th>\s*発売日\s*<\/th>\s*<td>\s*(\d{4})\/(\d{1,2})\/(\d{1,2})\s*<\/td>/);
    const title=html.match(/<title>([^|<]+)/i)?.[1];
    const field=html.match(/data-original-code="([a-z0-9-]{3,48})"[^>]*>([^<]+)</i);
    if (!release || !title || plain(title)!==row.title || !field) return;
    // A family code is not a SKU. For bundles, accept a base item only when
    // the first specification row names that model with its own JAN.
    const table=html.match(/<th>\s*型番[・/]JAN\s*<\/th>\s*<td>([\s\S]{1,400}?)<\/td>/i)?.[1];
    const base=table && plain(table.split(/<br\s*\/?>/i)[0]).match(/：([A-Z0-9-]+)\/\d{13}$/)?.[1];
    const model=plain(field[2])===field[1] ? field[1] : base;
    if (!model || !model.startsWith(field[1])) return;
    date=release[1]+'-'+pad(release[2])+'-'+pad(release[3]);
    code=model;
    basis='THANKO 日本官方商品规格表「発売日」，仅适用日本市场';
  } else {
    if (!html.includes(date.replaceAll('-','.'))) return;
    if (feed.slug==='sanwa-supply') {
      // The global navigation also contains unrelated product links.
      const p='/product/syohin?code='+code;
      if (!html.includes('href="'+p+'"')) return;
      detail=new URL(p,row.url).href;
    } else {
      const links=[...new Map([...html.matchAll(/href="(https:\/\/www\.elecom\.co\.jp\/products\/([A-Z0-9-]+)\.html)"/gi)].map(m=>[m[1],m[2]]))];
      if (links.length!==1) return; // Do not guess which SKU a multi-model release depicts.
      [[detail,code]]=links;
    }
  }
  if (!recent(date,day) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(code)) return;
  return {
    id:feed.slug+'-'+code.toLowerCase()+'-jp',channel:'product',kind:'product',line:'海外品牌',
    brand:feed.brand,brandCountry:'JP',brandOriginUrl:feed.brandOriginUrl,model:code,
    name:feed.brand+' '+code+' · '+row.category,category:row.category,
    market:'日本',state:'未核实',price:null,source:feed.brand,sourceUrl:row.url,
    sources:detail?[row.url,detail]:[row.url],official:true,
    ...(row.image && (feed.slug==='thanko'||html.includes(row.image))?{imageSourceUrl:row.image}:{}),
    occurredAt:date,occurredAtBasis:basis,
    evidence:{catalogUrl:feed.url,originalTitle:row.title,sku:code,...(detail?{productUrl:detail}:{})},
  };
}

async function getPage(url,request,budget) {
  const signal=AbortSignal.any([budget,AbortSignal.timeout(14000)]);
  const res=await request(url,{redirect:'error',signal,headers:{'user-agent':'AivaProductIndex/1.0'}});
  if (res.status!==200 || !/^text\/html/i.test(res.headers.get('content-type')??'')) throw Error('非 HTML 或 HTTP '+res.status);
  const chunks=[];
  let n=0;
  for await (const part of res.body) {
    if ((n+=part.length)>4_000_000) throw Error('页面过大');
    chunks.push(part);
  }
  const bytes=Buffer.concat(chunks);
  const shift=/shift[_-]?jis/i.test(res.headers.get('content-type')+bytes.subarray(0,1600).toString('ascii'));
  return new TextDecoder(shift?'shift_jis':'utf8').decode(bytes);
}

function key(raw) {
  try {
    const u=new URL(raw);
    // Code is part of Sanwa's product identity, tracking parameters are not.
    return u.hostname.replace(/^www\./,'')+u.pathname.replace(/\/+$/,'')+
      (u.searchParams.has('code')?'?code='+u.searchParams.get('code'):'');
  } catch { return ''; }
}
const keys = x => [x.id,key(x.sourceUrl),key(x.primaryUrl),key(x.evidence?.productUrl),
  productKey(x) || x.name?.normalize?.('NFKC').trim().toLowerCase()].filter(Boolean);
async function read(file) {
  try { return JSON.parse(await fs.readFile(file,'utf8')); }
  catch(e) { if(e.code!=='ENOENT') throw e; }
}

export async function run({day=today(),limit=30,dry=false,cwd=root,request=fetch,report=console.log}={}) {
  if (!valid(day) || day>today()) throw Error('--date 应为有效的北京时间日期，不能晚于今天');
  if (!Number.isSafeInteger(limit) || limit<1) throw Error('--limit 必须是正整数');
  const dir=path.join(cwd,'data/queue/candidates'),file=path.join(dir,day+'-products.json');
  const previous=await read(file);
  if (previous!==undefined && !Array.isArray(previous)) throw Error('已存候选非数组，保留原件');
  const runtime=await read(path.join(cwd,app,'public/editorial-runtime.json')) ??
    await read(path.join(cwd,'public/editorial-runtime.json'));
  if(!Array.isArray(runtime?.cards)) throw Error('无法读取运行库，停止采集');
  const known=new Set();
  const remember=x=>{ if(x?.id) for(const k of keys(x)) known.add(k); };
  for(const x of [...runtime.cards,...(runtime.articles??[]),...(runtime.classics??[])]) remember(x);
  for(const folder of [dir,...['inbox','inbox/pending-review','inbox/rejected','library'].map(p=>path.join(cwd,'data',p))]){
    const files=await fs.readdir(folder,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT') return []; throw e;});
    for(const f of files.filter(f=>f.isFile() && f.name.endsWith('.json'))){
      const data=await read(path.join(folder,f.name));
      for(const x of [data].flat()) remember(x);
    }
  }
  const budget=AbortSignal.timeout(55000);
  const batches=await Promise.allSettled(feeds.map(async feed=>{
    const html=await getPage(feed.url,request,budget);
    const rows=listings(feed,html,day).filter(r=>!known.has(key(r.url))).slice(0,16);
    const items=[];
    for(const row of rows){
      if(items.length>=limit || budget.aborted) break;
      try {
        const item=product(feed,row,await getPage(row.url,request,budget),day);
        if(item && !keys(item).some(k=>known.has(k))) items.push(item);
      } catch(e){ report('详情未取到 '+row.url+' '+e.message); }
    }
    report(feed.brand+' 匹配 '+rows.length+' 条，核对日期及型号后 '+items.length+' 条');
    return items.sort((a,b)=>b.occurredAt.localeCompare(a.occurredAt));
  }));
  const queues=[];
  for(const [i,b] of batches.entries()){
    if(b.status==='fulfilled') queues.push(b.value);
    else report('来源失败 '+feeds[i].brand+' '+b.reason.message);
  }
  if(!queues.length) throw Error('所有细分新品来源失败，保留历史');
  const out=[];
  // Start with the least represented brand in today's existing batch.
  const count=q=>(previous??[]).filter(x=>x?.brand===q[0]?.brand).length;
  queues.sort((a,b)=>count(a)-count(b));
  while(out.length<limit && queues.some(q=>q.length)){
    for(const queue of queues){
      if(out.length>=limit) break;
      while(queue.length){
        const x=queue.shift();
        if(keys(x).some(k=>known.has(k))) continue;
        remember(x); out.push(x); break;
      }
    }
  }
  if (!dry && out.length) {
    await fs.mkdir(dir,{recursive:true});
    const temp=file+'.'+randomUUID()+'.tmp';
    try {
      await fs.writeFile(temp,JSON.stringify([...(previous??[]),...out],null,2)+'\n',{flag:'wx'});
      if (JSON.stringify(await read(file))!==JSON.stringify(previous)) throw Error('候选在采集期间被修改，保留原件，请重跑');
      await fs.rename(temp,file);
    } finally { await fs.rm(temp,{force:true}); }
  }
  for (const item of out) report(item.occurredAt+' '+item.name+' '+item.sourceUrl);
  report((dry?'试跑 ':'')+day+' 海外细分产品新增线索 '+out.length+' 条，价格、授权及多源证据仍待审查');
  return out;
}

if(process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  const {values}=parseArgs({options:{date:{type:'string'},limit:{type:'string'},dry:{type:'boolean'}}});
  run({day:values.date,limit:Number(values.limit??30),dry:values.dry}).catch(e=>{console.error(e.message); process.exitCode=1;});
}
