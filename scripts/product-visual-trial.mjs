// Read-only editorial evidence. A plan, URL or a successful HEAD request can
// never authorize an edit. Only a separate, matching review is considered here.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { triageBatch, validReviewFields } from './product-visual-routing.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dayCN = () => new Date(Date.now() + 28800000).toISOString().slice(0, 10);
export const isHttps = raw => {
  if(typeof raw!=='string')return false;
  try {
    const u=new URL(raw);
    return u.protocol==='https:' && !u.username && !u.password && !u.port && u.hostname.includes('.');
  } catch { return false; }
};
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function load(file, fallback) {
  try { return JSON.parse((await readFile(file,'utf8')).replace(/^\uFEFF/,'')); }
  catch(e) { if(e.code==='ENOENT') return fallback; throw e; }
}
export function products(plan) {
  const items=new Map();
  for (const row of [...plan.selected,...(plan.alternates??[])]) {
    if (row.channel==='product' && !items.has(row.id)) items.set(row.id,row);
  }
  return [...items.values()];
}

// Copy across evidence hints only. A review from a different SKU, edition,
// source, day or revised candidate must never be accepted on ID alone.
export function reviewTemplate(plan) {
  triageBatch([],plan.date);
  return products(plan).map(row=>{
    const sourceUrl=row.sourceUrl || row.sources?.[0];
    const revision=digest([row.id,row.model,row.brand,row.title,sourceUrl,row.occurredAt,row.occurredAtBasis,
      row.brandCountry,row.brandOriginUrl,row.market,row.category,row.smartFeature,row.smartSourceUrl,row.excerpt,
      row.sources,row.imageSourceUrl,row.imageLicenseUrl,row.imageCredit,row.price,row.priceSourceUrl,
      row.chinaPrice,row.purchaseLinks,row.releaseVersion,row.specs,row.originalTitle]);
    return {id:row.id,day:plan.date,revision,title:row.title||row.id,sourceUrl,
      facts:{verified:false,reviewRef:'',gaps:[]},
      ...(isHttps(row.imageSourceUrl)?{photo:{assetMatched:false,verified:false,
        imageSourceUrl:row.imageSourceUrl,imageCredit:row.imageCredit||'',imageLicenseUrl:row.imageLicenseUrl||'',grants:[]}}:{})};
  });
}

export function matchReviews(plan, reviews=[]) {
  if(!Array.isArray(reviews)) throw Error('视觉复核文件须为数组');
  const templates=reviewTemplate(plan), known=new Map();
  for (const review of reviews) {
    if(!review?.id || known.has(review.id)) throw Error('视觉复核 ID 缺失或重复');
    known.set(review.id,review);
  }
  const stale=[];
  const input=templates.map(row=>{
    const review=known.get(row.id);
    if (!review) return row;
    known.delete(row.id);
    if (review.day!==plan.date || review.revision!==row.revision || review.sourceUrl!==row.sourceUrl ||
        review.title!==row.title || !validReviewFields(review)) {
      stale.push(row.id);
      return row;
    }
    return review;
  });
  return {templates, input, stale, unmatched:[...known.keys()]};
}
export function visualTrial(plan, reviews=[]) {
  const {templates,input,stale,unmatched}=matchReviews(plan,reviews);
  const {counts,items}=triageBatch(input,plan.date);
  const reviewed=items.length-counts['facts-gap'];
  const withLink=templates.filter(r=>r.photo).length;
  return {schema:1,mode:'shadow',day:plan.date,total:items.length,withLink,withoutLink:items.length-withLink,
    withLicenseLead:templates.filter(t=>isHttps(t.photo?.imageLicenseUrl)).length,
    factsVerified:reviewed, onlyPhotoRights:reviewed ? counts['rights-gap']+counts['edit-gap'] : null,
    counts, stale, unmatched,
    items:items.map(({id,queue,card,detail},i)=>({id,hasImageLead:!!templates[i].photo,queue,card,detail}))};
}
// An operator may retain exported desk files locally. The automated planner
// never reads these working copies and never uploads or commits their contents.
export async function reviewFile(day,base=root,privateDir) {
  triageBatch([],day);
  if (privateDir) {
    const draft=await load(path.join(privateDir,'AIVA-'+day+'-visual-review.json'),undefined);
    if(draft!==undefined)return draft;
  }
  return load(path.join(base,'data/review/product-visuals',day+'.json'),[]);
}
export async function planTrial(plan,base=root,privateDir) {
  triageBatch([],plan.date);
  try {
    const reviews=await reviewFile(plan.date,base,privateDir);
    return visualTrial(plan,reviews);
  } catch (error) {
    // A malformed sidecar must neither advance a product nor stop other
    // channels from planning. Do not publish raw file contents in logs.
    return {...visualTrial(plan),reviewError:error instanceof SyntaxError?'invalid-json':'invalid-review'};
  }
}

// History snapshots and repeated shifts must not inflate the unique-ID total.
// Never sum per-day figures and call that a measured increase in admissions.
export async function sevenDays(end,base=root,privateDir) {
  triageBatch([],end);
  const latest=new Map(),days=[];
  for(let n=6;n>=0;n--) {
    const day=new Date(Date.parse(end)-n*86400000).toISOString().slice(0,10);
    const plan=await load(path.join(base,'data/queue/plan',day+'-plan.json'),null);
    if(!plan){days.push({day,missing:true}); continue;}
    if (plan.date!==day) throw Error('计划日期不一致 '+day);
    const {items,...snapshot}=await planTrial(plan,base,privateDir);
    const report=await load(path.join(base,'data/inbox/reports',day+'.json'),null);
    const actual=report?.day===day?report.channels?.product:null;
    days.push({...snapshot,admitted:actual?.admitted??null,visible:actual?.visible??null});
    for(const row of items) latest.set(row.id,row);
  }
  const rows=[...latest.values()],verified=rows.filter(r=>r.queue!=='facts-gap');
  return {mode:'shadow',end,days,unique:rows.length,assignments:days.reduce((n,r)=>n+(r.total||0),0),
    factsVerified:verified.length,onlyPhotoRights:verified.length ?
      verified.filter(r=>['rights-gap','edit-gap'].includes(r.queue)).length:null};
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const {values}=parseArgs({options:{date:{type:'string',default:dayCN()},template:{type:'boolean'},reviews:{type:'string'}}});
  const day=values.date;
  triageBatch([],day);
  if(values.template&&values.reviews)throw Error('请选择导出核验表或读取复核结果');
  const plan=values.template||values.reviews ? await load(path.join(root,'data/queue/plan',day+'-plan.json')) : null;
  if ((values.template||values.reviews)&&plan?.date!==day) throw Error('找不到对应日期的选题计划');
  const result=values.template?reviewTemplate(plan):values.reviews?
    visualTrial(plan,await load(values.reviews,null)):await sevenDays(day);
  console.log(JSON.stringify(result,null,2));
}
