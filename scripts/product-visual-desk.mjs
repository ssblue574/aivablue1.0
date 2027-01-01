// Generate a private, single-file working copy. No SDK, network requests,
// publishing credentials or write path to either editorial queue.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import path from 'node:path';
import { matchReviews, products, sevenDays, isHttps, reviewFile } from './product-visual-trial.mjs';
import { triageBatch } from './product-visual-routing.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const script = name => readFile(new URL(name,import.meta.url),'utf8');
async function json(file, fallback) {
  try {return JSON.parse((await readFile(file,'utf8')).replace(/^\uFEFF/,''));}
  catch(error){if(error.code==='ENOENT' && fallback!==undefined)return fallback;throw error;}
}
const collect = (urls=[]) => [...new Set(urls.filter(isHttps))];
const text = (str,max=160) => typeof str==='string'?str.trim().slice(0,max):'';
const money = p => Number.isFinite(p?.value) && p.value>0 && /^[A-Z]{3}$/.test(p.currency)
    ? p.currency+' '+p.value : '';

export function checklist(row,priority) {
  const sources=collect(Array.isArray(row.sources)?row.sources:[]);
  const links=Array.isArray(row.purchaseLinks)?row.purchaseLinks:[];
  const checks=[
    ['型号与品牌归属',!!(text(row.model)&&text(row.brand)&&text(row.brandCountry)&&isHttps(row.brandOriginUrl))],
    ['首次发布或功能实装时间',!!(text(row.occurredAt)&&text(row.occurredAtBasis)&&
      !/首次发现|采集日期|排期|非产品上市|未标明上市|目录|待核|first.?seen/i.test(row.occurredAtBasis))],
    ['三条独立来源',sources.length>=3],
    ['智能功能和依据',text(row.smartFeature).length>=12 && isHttps(row.smartSourceUrl)],
    ['原市场实价',!!money(row.price) && isHttps(row.priceSourceUrl)],
    ['同款大陆价和购买渠道',!!money(row.chinaPrice) && row.chinaPrice.currency==='CNY' &&
      isHttps(row.chinaPrice.sourceUrl) && links.some(l=>l?.market==='中国大陆' && isHttps(l.url))],
  ];
  return {priority,line:text(row.line),brand:text(row.brand),model:text(row.model),market:text(row.market),
    occurredAt:text(row.occurredAt),basis:text(row.occurredAtBasis),sources,checks,
    price:money(row.price),chinaPrice:money(row.chinaPrice),feature:text(row.smartFeature),
    more:collect([row.brandOriginUrl,row.smartSourceUrl,row.priceSourceUrl,row.chinaPrice?.sourceUrl,...links.map(l=>l?.url)])
      .filter(u=>!sources.includes(u))};
}

export async function deskData(day,base=root,privateDir) {
  triageBatch([],day);
  const file = (...parts) => path.join(base,'data',...parts);
  const plan=await json(file('queue','plan',day+'-plan.json'));
  if (plan.date!==day) throw Error('计划与请求日期不一致');
  const history=await sevenDays(day,base,privateDir);
  const bad=!!history.days.at(-1)?.reviewError;
  const reviews=bad?[]:await reviewFile(day,base,privateDir);
  const {templates,input,stale,unmatched}=matchReviews(plan,reviews);
  for(const row of input)if(row.photo)delete row.photo.localEditApproved;
  const selected=new Set(plan.selected.map(i=>i.id));
  const context=products(plan).map(r=>checklist(r,selected.has(r.id)));
  const brief=await json(file('queue','global','product-brief.json'),{});
  const global=brief.day===day && Array.isArray(brief.worklist) ?
    brief.worklist.filter(r=>r && isHttps(r.url)).map(r=>({
      family:text(r.family),sku:text(r.sku),title:text(r.title),url:r.url,hour:Number.isInteger(r.hour)?r.hour:null,
      price:money({value:r.listedCNY,currency:'CNY'}),links:collect([r.paired,r.listing]),firstCheck:text(r.firstCheck)
    })):[];
  return {day,context,templates,input,global,history,warning:bad?'复核文件无效，全部退回事实待核。':
    stale.length+unmatched.length ? '有 '+(stale.length+unmatched.length)+' 条日期、版本或编号不匹配，已跳过。':''};
}

export async function renderDesk(data) {
  const [template,routing,preview]=await Promise.all([script('product-visual-desk.html'),script('product-visual-routing.mjs'),
    script('product-visual-draft.mjs')]);
  // Treat every remote title, link and note as plain data, including '</script>'.
  const safe=JSON.stringify(data).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
  return template.replace('/* ROUTING */',()=>routing.replace(/^export function /gm,'function '))
    .replace('/* DRAFT */',()=>preview.replace(/^export function /gm,'function '))
    .replace('/* BOOT_DATA */',()=>safe);
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  const {values:{date,main}}=parseArgs({options:{main:{type:'boolean'},date:{type:'string',default:new Date(Date.now()+28800000).toISOString().slice(0,10)}}});
  const folder=path.join(root,'artifacts','product-visuals'), privateDir=path.join(folder,'reviews');
  const {base,revision}=main ? await (await import('./product-visual-snapshot.mjs')).snapshot(date,folder):{base:root};
  const data=await deskData(date,base,privateDir);
  data.revision=revision;
  const output=path.join(folder,date+'.html');
  await mkdir(privateDir,{recursive:true});
  await writeFile(output,await renderDesk(data),'utf8');
  console.log('本地复核工作台已生成，计划 '+data.input.length+' 条，独立查证清单 '+data.global.length+' 条。');
  console.log(output);
}
