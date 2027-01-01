#!/usr/bin/env node
/**
 * 选题打分：把 data/queue/candidates/ 的候选过一遍硬条件，按优先顺序生成当天计划。
 *
 * 用法：node scripts/plan-queue.mjs [--date 2026-12-07] [--dry]
 *
 * 只做规则，不做创作判断：
 *   - 时间窗（config.limits.maxAgeDays）
 *   - 来源条数（config.limits.minSources）
 *   - 是否已在运行库（按 id）
 *   - 产品按三条线分配；非产品线中国占比不超 config.limits.maxChinaShare
 *   - 同源上限 config.limits.perHostMax（产品线不适用：一家官网几十个机型）
 *   - 各线参考数量内优先安排，其余合适选题仍可研究
 *
 * selected 为优先选题，alternates 为可继续研究的备选。两组都要另过正式审核。
 */

import fsp from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { planTrial } from './product-visual-trial.mjs';
import { discover, discoveryOf, productMix, productCap, productKey } from './product-discovery.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const QUEUE = path.join(repo, 'data', 'queue');
const CANDS = path.join(QUEUE, 'candidates');
const PLANS = path.join(QUEUE, 'plan');
const CONFIG = path.join(repo, 'data', 'config', 'capacity.json');
const CHANNELS = ['intel', 'flash', 'classic', 'startup', 'product'];
const CHINA = /中国大陆|中国香港|中国台湾|中国澳门/;

const pad = (n) => String(n).padStart(2, '0');
const dateOf = (offsetDays = 0) => {
  const d = new Date(Date.now() + 8 * 3600 * 1000 + offsetDays * 86400000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

async function publicRoot() {
  for (const entry of ['public', 'copy-of-hardwaremind-ai---global-decision-platform (3)/public']) {
    const target = path.join(repo, entry);
    try {
      await fsp.access(path.join(target, 'editorial-runtime.json'));
      return target;
    } catch {}
  }
  throw new Error('找不到 public/editorial-runtime.json');
}

async function loadCandidates() {
  const files = await fsp.readdir(CANDS).catch(() => []);
  const out = [];
  for (const name of files.filter((n) => n.endsWith('.json')).sort().reverse()) {
    let data;
    try {
      data = JSON.parse(await fsp.readFile(path.join(CANDS, name), 'utf8'));
    } catch (error) {
      out.push({ file: name, bad: `JSON 读不出来：${error.message}` });
      continue;
    }
    const list = Array.isArray(data) ? data : [data];
    for (const item of list) out.push({ ...item, file: name });
  }
  return out;
}

const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

function judge(item, { config, known, today, seen }) {
  const channel = CHANNELS.includes(item.channel) ? item.channel : null;
  if (item.bad) return { ok: false, reason: item.bad };
  if (!item.id || typeof item.id !== 'string' || item.id!==item.id.trim()) return { ok: false, reason: '缺 id 或含首尾空白' };
  if (!channel) return { ok: false, reason: `channel 不认识：${item.channel}` };
  const primary = item.sourceUrl || item.primaryUrl || item.sources?.[0];
  if (typeof primary !== 'string' || !keyOf(primary)) return { ok: false, reason: '无效主来源' };
  if (known.has(item.id)) return { ok: false, reason: '运行库已有该 id（补内容请带 reviewVersion 走 inbox）' };
  if (seen.has(item.id)) return { ok: false, reason: '本批重复' };
  // Historical RDF snapshots can reflect an edit rather than a new release.
  if (channel === 'flash' && /^https:\/\/prtimes\.jp\/main\/html\/rd\/p\//i.test(primary) &&
      item.publicationChecked !== true)
    return { ok: false, reason: 'PR TIMES 旧候选尚未核对原文首发时间' };
  if (!item.occurredAt || !/^\d{4}-\d{2}-\d{2}$/.test(String(item.occurredAt))) return { ok: false, reason: '缺 occurredAt' };
  const age = daysBetween(item.occurredAt, today);
  if (!Number.isFinite(age) || new Date(item.occurredAt).toISOString().slice(0,10) !== item.occurredAt || age < 0)
    return { ok: false, reason: '无效日期或尚未发生' };
  const maxAge = Number.isFinite(item.sourceMaxAgeDays) ? item.sourceMaxAgeDays : (config.limits.maxAgeDays[channel] ?? 7);
  // Dated snapshots are retained. Only an explicit archive candidate whose
  // historical anniversary matches today belongs to the "on this day" queue.
  if (channel === 'classic' && item.eventType === 'archival-reference') {
    const event = String(item.occurredAt);
    if (!Number.isFinite(age) || new Date(event).toISOString().slice(0, 10) !== event
        || event.slice(0, 4) >= today.slice(0, 4) || event.slice(5) !== today.slice(5)) {
      return { ok: false, reason: '档案史实日期不对应今日' };
    }
  }
  if (channel !== 'classic' && (age < 0 || age > maxAge)) return { ok: false, reason: `超出时间窗（${age} 天，上限 ${maxAge}）` };

  const sources = Array.isArray(item.sources) ? item.sources.filter(s => typeof s === 'string' && keyOf(s)) : [];
  const uniq = [...new Set(sources.map(s => keyOf(s).replace(/\?.*$/, '')))];
  const need = config.limits.minSources[channel] ?? 2;
  const officialSingle = (item.official === true || item.singleSourceOk === true) && uniq.length >= 1;
  if (uniq.length < need && !officialSingle) return { ok: false, reason: `来源 ${uniq.length} 条（需 ${need}）` };

  const hasImage = typeof item.imageSourceUrl === 'string' && /^https:\/\//.test(item.imageSourceUrl);
  // Discovery dates keep undated leads in the research window, without a release bonus.
  const discoveryOnly = channel === 'product' && (!String(item.occurredAtBasis ?? '').trim() ||
    /候选排期|首次发现|初次发现|采集日期|非产品上市|未标明上市|目录.{0,20}(?:上架|published_at)|未确认发布|first.?seen/i.test(item.occurredAtBasis));
  const freshness = discoveryOnly ? 0 : channel === 'classic' ? 1 : Math.max(0, 2 - age);
  const launch = !discoveryOnly && /\b(?:launch|introduc|unveil|announc|debut|now available|releas)/i.test(String(item.title ?? '')) ? 1 : 0;
  const score = uniq.length * 2 + (channel !== 'product' && hasImage ? 1 : 0) + freshness + launch;
  const timing = discoveryOnly ? '发现或目录记录，首发日期待核' : age + ' 天前';
  const why = `${uniq.length} 条候选链接${hasImage ? '、有图链' : '、无图' }、${timing}`;
  return { ok: true, channel, score, why, sources: uniq.length, hasImage, china: CHINA.test(String(item.market ?? '')) };
}

const productLines = ['科技','海外品牌','国货自有'];
const lineOf = x => x.channel === 'product' ? x.line : x.channel === 'classic' ? '精选' : '资讯';
const keyOf = raw => {
  try {
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return '';
    url.hash = '';
    for (const k of [...url.searchParams.keys()]) if (/^(utm_|ref$|fbclid$|gclid$|msclkid$)/i.test(k)) url.searchParams.delete(k);
    url.searchParams.sort();
    return url.href.replace(/\/$/, '');
  } catch { return ''; }
};

// At the same evidence score rotate across manufacturers before filling
// another slot from the same catalogue. The line limits remain independent.
function ordered(items,channel) {
  const rounds=new Map();
  const sorted=items.filter(x=>x.channel===channel).sort((a,b)=>
    b.score-a.score || b.occurredAt.localeCompare(a.occurredAt) || a.id.localeCompare(b.id));
  if (channel!=='product') return sorted;
  for (const x of sorted) {
    const key = JSON.stringify([x.line,x.score,x.source || x.vendor || x.primary]);
    x.turn = rounds.get(key) ?? 0;
    rounds.set(key,x.turn+1);
  }
  return sorted.sort((a,b)=>b.score-a.score || a.turn-b.turn);
}

async function main() {
  const today = arg('--date', dateOf(0));
  const dry = process.argv.includes('--dry');
  const config = JSON.parse(await fsp.readFile(CONFIG, 'utf8'));
  const runtime = JSON.parse(await fsp.readFile(path.join(await publicRoot(), 'editorial-runtime.json'), 'utf8'));
  const known = new Set(['cards', 'articles', 'classics'].flatMap((g) => (runtime[g] ?? []).map((x) => x?.id)).filter(Boolean));
  const urls = new Set(['cards','articles','classics'].flatMap(g => (runtime[g] ?? []).map(x=>keyOf(x?.sourceUrl))).filter(Boolean));
  for (const dir of ['inbox','inbox/pending-review','library']) {
    const base = path.join(repo,'data',dir);
    const names = await fsp.readdir(base).catch(e=>{if(e.code==='ENOENT')return []; throw e;});
    for (const f of names.filter(f=>f.endsWith('.json') && f!=='last-run.json')) {
      const raw = await fsp.readFile(path.join(base,f),'utf8');
      let item;
      try { item = JSON.parse(raw); } catch { console.warn('待修复 JSON：'+dir+'/'+f); continue; }
      for (const row of Array.isArray(item) ? item : [item]) {
        if (row?.id) known.add(row.id);
        const url = keyOf(row?.sourceUrl || row?.primaryUrl || row?.sources?.[0]);
        if (url) urls.add(url);
      }
    }
  }

  const pool = await loadCandidates();
  const seen = new Set();
  const models = new Set(runtime.cards?.filter(x=>x.kind==='product').map(productKey).filter(Boolean));
  const pass = [];
  const rejected = [];
  for (const item of pool) {
    // 旧经典条目的 sources 可能只有共用索引；新档案用事件原页去重。
    const legacyIndex = item.channel==='classic' && !item.eventType;
    const primary = keyOf(item.sourceUrl || item.primaryUrl || (legacyIndex ? '' : item.sources?.[0]));
    const sku = item.channel==='product' && productKey(item);
    const verdict = sku && models.has(sku)
      ? {ok:false,reason:'品牌、型号及版本已在库或本批重复'}
      : primary && urls.has(primary)
      ? {ok:false,reason:'主来源已在库或已交稿'}
      : judge(item, { config, known, today, seen });
    if (verdict.ok) {
      seen.add(item.id);
      pass.push({ ...item, ...verdict, sourceUrls: item.sources, primary });
    } else {
      rejected.push({ id: item.id ?? item.file, channel: item.channel ?? null, reason: verdict.reason });
    }
  }

  const quota = { ...config.daily, ...config.selection };
  const byLine = Object.fromEntries(Object.keys(config.lines ?? {}).map(line=>[line,0]));
  const assigned = new Set();
  const selected = [];
  const overflow = [];
  const alternates = [];
  const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return '?'; }; };
  const perHostMax = Math.max(1, Number(config.limits.perHostMax ?? 5));
  const perHost = new Map();
  const reject = (x, reason) => rejected.push({id:x.id, channel:x.channel, reason});
  const policy=config.productDiscovery;
  const priorities={brand:new Map(),use:new Map()};
  function discoveryOrder(){
    const rows=[];
    for (const x of pass) {
      if (x.channel!=='product') continue;
      if (!productLines.includes(lineOf(x))) reject(x,'产品缺明确归属线');
      else rows.push(x);
    }
    return discover(rows,policy,reject);
  }
  function assign(x, group) {
    // Only claim identity after the priority sort. An older weak lead in a
    // different export must not hide a better sourced version of the same SKU.
    const sku=x.channel==='product' && productKey(x);
    if (sku && models.has(sku)) {
      reject(x, '品牌、型号及版本已在库或本批重复');
      return false;
    }
    if (x.primary && assigned.has(x.primary)) {
      reject(x, '本批主来源已使用');
      return false;
    }
    if (x.channel !== 'product') {
      const host = hostOf(x.primary || x.sourceUrls?.[0]);
      // A launch directory lists different companies. Limit by the verified
      // company URL, not the shared directory host. Both URLs are only leads.
      const company=x.channel==='startup' && host==='ycombinator.com' && x.sourceRoles?.[1]==='company-background';
      const key = x.channel + ':' + (company?hostOf(x.sourceUrls?.[1]):host);
      const count = perHost.get(key) ?? 0;
      if (count >= (company?1:perHostMax)) {
        reject(x, '同源上限（' + host + ' 已占 ' + perHostMax + ' 条）');
        return false;
      }
      perHost.set(key, count + 1);
    }
    if (x.primary) assigned.add(x.primary);
    if (sku) models.add(sku);
    group.push(x);
    return true;
  }
  for (const channel of CHANNELS) {
    const room = Math.max(0, Math.floor(quota[channel] ?? 0));
    let count = 0;
    const mix=channel==='product' && policy;
    for (const x of mix ? discoveryOrder() : ordered(pass,channel)) {
      const line = lineOf(x);
      if (channel === 'product' && !productLines.includes(line)) {
        reject(x,'产品缺明确归属线');
        continue;
      }
      if (!(config.daily[channel] > 0 || room > 0)) {
        reject(x, '该频道未启用');
        continue;
      }
      const d=mix ? discoveryOf(x) : null;
      const crowded=d && ((priorities.brand.get(d.brand.toLowerCase())??0)>=policy.priorityPerBrand ||
        (priorities.use.get(d.use)??0)>=policy.priorityPerUse);
      if (count >= room || crowded || (channel === 'product' && byLine[line] >= config.lines?.[line])) {
        overflow.push(x);
        continue;
      }
      if (!assign(x,selected)) continue;
      if (d) for (const [key,value] of [['brand',d.brand.toLowerCase()],['use',d.use]])
        priorities[key].set(value,1+(priorities[key].get(value)??0));
      count++;
      if (channel === 'product') byLine[line]=(byLine[line]??0)+1;
    }
  }

  // 先分完各频道的优先选题，再让备选共用同一份来源去重表和同源上限。
  for (const x of overflow) assign(x, alternates);
  const cap = Number(config.limits.maxChinaShare ?? 0.4);
  function enforceShare(group, prior = []) {
    const editorial = [...prior, ...group].filter(x => x.channel !== 'product');
    let total = editorial.length, china = editorial.filter(x => x.china).length;
    const domestic = group.filter(x => x.channel !== 'product' && x.china).sort((a,b) => a.score - b.score);
    for (const x of domestic) {
      if (china / total <= cap) break;
      group.splice(group.indexOf(x),1);
      reject(x, `中国占比超过 ${Math.round(cap * 100)}%，让位`);
      china--;
      total--;
    }
  }
  enforceShare(selected);
  enforceShare(alternates, selected);
  // Duplicate URLs, brand rotation and line budgets can change the denominator.
  // Each list must still respect the product-only ceiling on its own.
  if (policy) for (const group of [selected,alternates]) {
    const rows=group.filter(x=>x.channel==='product');
    const domestic=rows.filter(x=>discoveryOf(x).brandCountry==='CN');
    const capProduct=productCap(policy);
    let n=rows.length;
    while(domestic.length>n*capProduct+1e-9){
      const x=domestic.pop();
      group.splice(group.indexOf(x),1);
      reject(x,'去重或分流后中国品牌占比超过产品上限');
      n--;
    }
  }

  const topic = x => {
    const d=policy && x.channel==='product'?discoveryOf(x):null;
    return {
      id:x.id, channel:x.channel, line:lineOf(x), score:x.score, why:x.why,
      sourceCount:x.sources, requiredSources:x.channel==='product'?3:x.channel==='intel'?2:config.limits.minSources[x.channel] ?? 2,
      sources:x.sourceUrls ?? [], occurredAt:x.occurredAt, occurredAtBasis:x.occurredAtBasis ?? null,
      ...(x.channel==='startup'?{company:x.vendor??null,sourceRoles:x.sourceRoles??null,
        independentConfirmation:x.independentConfirmation===true}:{}),
      imageSourceUrl:x.imageSourceUrl ?? null, imageCredit:x.imageCredit ?? null,
      imageLicenseUrl:x.imageLicenseUrl ?? null,
      ...(x.channel==='product'?{price:x.price ?? null,priceSourceUrl:x.priceSourceUrl ?? null,
        ...(x.smartFeature?{smartFeature:x.smartFeature,smartSourceUrl:x.smartSourceUrl}:{}),
        ...(!d?{brand:x.brand??null,model:x.model??x.evidence?.sku??null}:{}),
        ...(x.visualResearch===true?{visualResearch:true}:{}),
        ...(x.releaseVersion?{releaseVersion:x.releaseVersion}:{}),
        ...(x.chinaPrice?{chinaPrice:x.chinaPrice,purchaseLinks:x.purchaseLinks}:{}),
      }:{}),
      ...(d?{
        brand:d.brand,brandCountry:d.brandCountry,
        brandOriginUrl:d.brandOriginUrl,category:x.category??null,
        useCase:d.use,series:d.series,model:x.model??x.evidence?.sku??null,
        originalTitle:x.evidence?.originalTitle??null
      }:{}),
      market:x.market ?? null, file:x.file, title:x.title ?? x.name ?? null,
      sourceUrl:x.sourceUrl || x.primaryUrl || x.sourceUrls?.[0] || null,
      official:x.official === true, singleSourceOk:x.singleSourceOk === true,
      excerpt:typeof x.excerpt === 'string' && x.excerpt ? x.excerpt.slice(0,1200) : null
    };
  };
  const plan = {
    date: today,
    generatedAt: new Date(Date.now() + 8 * 3600 * 1000).toISOString().replace('Z', '+08:00'),
    quota, dailyGoals:config.daily,
    pool: pool.length,
    ...(policy?{productDiscovery:{...policy,
      selected:productMix(selected.filter(x=>x.channel==='product')),
      alternates:productMix(alternates.filter(x=>x.channel==='product'))}}:{}),
    selected: selected.map(topic),
    alternates: alternates.map(topic),
    // A plan is a research assignment, never an admission receipt.
    gaps: Object.fromEntries(Object.entries(config.lines ?? {}).map(([line,n])=>[line,
      Math.max(0,n-selected.filter(x=>lineOf(x)===line && ['product','intel','classic'].includes(x.channel)).length)
    ])),
    rejected,
  };
  // The existing planning job persists this shadow summary alongside the plan.
  // It is never an admission, an upload permission or a review receipt.
  plan.productVisuals=await planTrial(plan);
  const visual=plan.productVisuals;
  console.log('产品视觉试算：'+visual.total+' 条，缺图链 '+visual.withoutLink+
    ' 条，事实已复核 '+visual.factsVerified+' 条，仅缺图权或编辑权 '+(visual.onlyPhotoRights??'待核'));
  if(visual.reviewError)console.warn('复核记录无法使用，已退回事实待核。');
  if(!dry && process.env.GITHUB_STEP_SUMMARY) {
    const status = visual.reviewError ? '复核文件格式有误，全部回到事实待核。' :
      '过期或不匹配的复核 '+(visual.stale.length+visual.unmatched.length)+' 条。';
    await fsp.appendFile(process.env.GITHUB_STEP_SUMMARY,
      '### 产品视觉试算 · '+today+'\n\n'+
      '优先和备选共 '+visual.total+' 条，其中无图片链接 '+visual.withoutLink+' 条。'+
      '事实已核 '+visual.factsVerified+' 条，仅缺图权或编辑权 '+(visual.onlyPhotoRights??'待核')+'。'+status+'\n\n'+
      '仅供选题。生成本地复核工作台可运行 `node scripts/product-visual-desk.mjs --date '+today+'`。\n');
  }

  if (!dry) {
    await fsp.mkdir(PLANS, { recursive: true });
    const target=path.join(PLANS, today+'-plan.json');
    const old=await fsp.readFile(target,'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
    if(old){
      if(old.date!==today || !Array.isArray(old.selected))throw Error('原计划不完整，拒绝覆盖');
      const compact=rows=>rows.map(({id,channel,file})=>({id,channel,file}));
      const previous=compact(old.selected);
      if(JSON.stringify(previous)!==JSON.stringify(compact(plan.selected))){
        const history=path.join(PLANS,'history',today);
        await fsp.mkdir(history,{recursive:true});
        const key=createHash('sha256').update(JSON.stringify(previous)).digest('hex');
        const snapshot={date:today,generatedAt:old.generatedAt,selected:previous};
        await fsp.writeFile(path.join(history,key+'.json'),JSON.stringify(snapshot,null,2)+'\n',{flag:'wx'})
          .catch(e=>{if(e.code!=='EEXIST')throw e;});
      }
    }
    await fsp.writeFile(target, JSON.stringify(plan, null, 2) + '\n');
  }

  console.log(`候选 ${pool.length} 条 → 优先 ${selected.length} 条，备选 ${alternates.length} 条，拒 ${rejected.length} 条（均未判定入库）${dry ? '［试跑］' : ''}`);
  for (const x of plan.selected) console.log(`  写 ${x.channel.padEnd(7)} ${x.id}  (${x.score}) ${x.why}`);
  const top = rejected.slice(0, 6);
  for (const x of top) console.log(`  拒 ${String(x.channel ?? '-').padEnd(7)} ${x.id}  ${x.reason}`);
  if (rejected.length > top.length) console.log(`  拒 …另有 ${rejected.length - top.length} 条`);
  console.log(`计划文件：data/queue/plan/${today}-plan.json`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
