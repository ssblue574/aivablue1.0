#!/usr/bin/env node
// Copy today's fully written reserve drafts into the ordinary inbox. All source,
// image and admission checks downstream still run. This command never publishes.
import fs from 'node:fs/promises';
import { assertEditorial } from './editorial-policy.mjs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { validateInbox, urlKey, flashTextLength, FLASH_MIN_CHARS, mdToBody } from './inbox-validation.mjs';

const home = fileURLToPath(new URL('../', import.meta.url));
const quotaScript = fileURLToPath(new URL('./line-quota.mjs', import.meta.url));
const publicPath = 'copy-of-hardwaremind-ai---global-decision-platform (3)/public';
const dayMs = 86400000;
const beijingDay = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const text = v => typeof v === 'string' && !!v.trim();
const validDate = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d;
const json = async file => JSON.parse(await fs.readFile(file,'utf8'));
const kinds = new Map([['product','product'],['classic','classic'],['intel','headline'],['flash','flash'],['startup','startup']]);

export function key(value, image = false) {
  const u = new URL(urlKey(value));
  for (const k of [...u.searchParams.keys()]) {
    if (/^(utm_|fbclid$|gclid$)/i.test(k) ||
        (image && /^(w|h|width|height|fit|quality|format|v|\d{12})$/i.test(k))) u.searchParams.delete(k);
  }
  u.searchParams.sort();
  return u.href.replace(/\/(?=\?|$)/, '');
}
function https(value) {
  const u = new URL(urlKey(value));
  if (u.protocol !== 'https:' || !u.hostname.includes('.') || u.port) throw Error('须提供 HTTPS 公开链接');
  return key(value);
}
export function checkDraft(x, day, cfg) {
  if (!kinds.has(x.channel) || (x.kind !== kinds.get(x.channel) && !(x.channel==='startup' && x.kind==null))) throw Error('仅接收五类完整新稿');
  if (Object.keys(x).some(k => /^(official|singleSourceOk|checks|admissionMode|candidateSha256|admittedOn|publishedAt|reviewedBy|reviewedAt|approval.*|approved.*)$/i.test(k)) ||
      (x.status != null && x.status !== 'editorial-draft')) throw Error('禁止夹带豁免、审批或发布标记');
  const product = x.channel === 'product', classic = x.channel === 'classic', flash = x.channel === 'flash';
  if (product ? !['科技','海外品牌','国货自有'].includes(x.line) : x.line !== (classic ? '精选' : '资讯')) {
    throw Error('频道与产线不符');
  }
  assertEditorial(x,day,cfg);
  const yearOnly = classic && typeof x.occurredAt === 'string' && /^[1-9]\d{3}$/.test(x.occurredAt);
  if ((!yearOnly && !validDate(x.occurredAt)) || x.occurredAt > day) throw Error('事件日期无效或尚未发生');
  const limit = cfg.limits?.maxAgeDays?.[x.channel] ?? { product:30, intel:3, flash:2, startup:45 }[x.channel];
  if (!classic && (!Number.isInteger(limit) || (Date.parse(day)-Date.parse(x.occurredAt))/dayMs > limit)) {
    throw Error('超出事件时间窗');
  }
  if (!Array.isArray(x.verifiedSources)) throw Error('缺 verifiedSources');
  const evidence = new Set(x.verifiedSources.map(https));
  const main = https(x.sourceUrl);
  if (!evidence.has(main) || evidence.size < (product ? 3 : ['startup','intel'].includes(x.channel) ? 2 : 1)) {
    throw Error('主来源未核对或独立来源不足');
  }
  const image = https(x.imageSourceUrl), license = https(x.imageLicenseUrl);
  if (license === main || license === image || image === main || !text(x.imageCredit) ||
      /[\p{C}<>]/u.test(x.imageCredit) || x.image != null ||
      !(x.imageStatus === 'real' || (classic && x.imageStatus == null) ||
        (product && x.imageStatus === 'official-render' && x.coverMode === 'runner'))) {
    throw Error('要求独立许可依据、图源及署名，不接受占位图');
  }
  if (product) {
    if ((x.grade != null && x.grade !== 'A') || (x._library && x._library.tier !== 'A')) throw Error('产品等级不合格');
    if (!x.price?.value || !evidence.has(https(x.priceSourceUrl))) throw Error('缺价格或可核对的官方价格依据');
    if (!Array.isArray(x.features) || new Set(x.features.filter(text).map(s=>s.trim())).size < 3) throw Error('产品功能不足三条');
  }
  if (product || classic) {
    const chars = x.story.chapters.map(c=>c.body).join('').replace(/\s/gu,'').length;
    if (chars < (product ? 600 : 300)) throw Error('四章正文不足');
  } else {
    const chars = flashTextLength(mdToBody(x.content),x.lead);
    if (chars < (flash ? FLASH_MIN_CHARS : x.channel==='startup'?400:500)) throw Error('有效正文不足');
  }
}

// Never traverse a symlink for reserve or inbox directories.
async function entries(dir) {
  try {
    if (!(await fs.lstat(dir)).isDirectory()) throw Error('非普通目录：'+dir);
    return (await fs.readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name,'en'));
  } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
}
export async function stageReserve({ root = home, day = beijingDay(), dry = false, previewAll = false } = {}) {
  if (previewAll && !dry) throw Error('完整库存检查只能只读执行');
  if (!validDate(day)) throw Error('日期无效');
  const data = path.join(root,'data'), inbox = path.join(data,'inbox');
  const reserve = path.join(data,'queue','reserve',day);
  const staged = [], skipped = [];
  const result = {day,dry,staged,skipped};
  const files = (await entries(reserve)).filter(f=>f.isFile() && f.name.endsWith('.json'));
  if (!files.length) return result;
  for (const dir of [data,path.join(data,'queue'),path.dirname(reserve)]) {
    if (!(await fs.lstat(dir)).isDirectory()) throw Error('队列路径异常');
  }
  const publicDir = path.join(root,publicPath);
  const rt = await json(path.join(publicDir,'editorial-runtime.json'));
  const cfg = await json(path.join(data,'config/capacity.json'));
  const {stdout} = await promisify(execFile)(process.execPath,[quotaScript,day,'--json'],{cwd:root,windowsHide:true});
  const report = JSON.parse(stdout);
  if (report.day !== day) throw Error('配额日期不一致');
  // A positive balance is a scheduling preference, never a reason to discard
  // additional reporting. Flash and startup are distinct daily channels.
  const room = new Map(Object.entries(report.lines).map(([line,s])=>[line,
    s.gap-s.inbox-Math.max(0,s.in-cfg.lines[line])]));
  for(const lane of ['flash','startup']) room.set(lane,(cfg.daily[lane]??10)-report.supplementary[lane]);
  const admitted = new Set(report.ids);
  const {heldIds,productPolicyIssue}=await import('./product-release.mjs');
  const seenIds = await heldIds(root), seenUrls = new Set(), images = new Set();
  function remember(x) {
    if (x?.id) seenIds.add(x.id);
    for (const [value,set] of [[x?.sourceUrl ?? x?.primaryUrl,seenUrls],[x?.imageSourceUrl,images]]) {
      if (!text(value)) continue;
      try { set.add(key(value,set === images)); } catch { /* legacy relative path */ }
    }
  }
  for (const x of [...rt.cards,...rt.articles,...(rt.classics??[])]) remember(x);
  const pending = new Set();
  async function index(dir, mode) {
    for (const f of await entries(dir)) {
      const file = path.join(dir,f.name);
      if (f.isDirectory()) {
        const next = mode === 'inbox' ? (f.name === 'pending-review' ? 'pending' : 'archive') : mode;
        await index(file,next);
        continue;
      }
      if (!f.isFile() || !f.name.endsWith('.json') || f.name === 'last-run.json') continue;
      seenIds.add(f.name.slice(0,-5).replace(/^\d{4}-\d\d-\d\d-/,''));
      let obj;
      try { obj = await json(file); } catch (e) { if (e instanceof SyntaxError) continue; throw e; }
      for (const x of Array.isArray(obj) ? obj : [obj]) {
        remember(x);
        if (!x?.id || !f.name.startsWith(day+'-') || admitted.has(x.id) || pending.has(x.id) ||
            !['pending','inbox'].includes(mode) || !kinds.has(x.channel)) continue;
        pending.add(x.id);
        if (mode === 'inbox' && !['flash','startup'].includes(x.channel)) continue;
        const line = ['flash','startup'].includes(x.channel) ? x.channel : x.line ?? (x.channel === 'classic' ? '精选' : '资讯');
        if (room.has(line)) room.set(line,room.get(line)-1);
      }
    }
  }
  await index(inbox,'inbox');
  await index(path.join(data,'library'),'library');
  const queues = new Map();
  for (const f of files) {
    const bytes = await fs.readFile(path.join(reserve,f.name));
    let draft, line;
    try {
      const raw = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
      draft = JSON.parse(raw);
      if (!text(draft?.id) || f.name !== draft.id+'.json') throw Error('文件名与 id 不一致');
      line = ['flash','startup'].includes(draft.channel) ? draft.channel : draft.line;
      if (!room.has(line)) throw Error('未配置的产线');
      await validateInbox(draft,{raw,publicDir,seenIds,seenUrls,approvals:[]});
      checkDraft(draft,day,cfg);
      if (cfg.productDiscovery && draft.channel==='product') {
        const issue=productPolicyIssue(draft);
        if(issue) throw Error(issue);
      }
      if (seenUrls.has(key(draft.sourceUrl)) || images.has(key(draft.imageSourceUrl,true))) throw Error('来源或图源已被使用');
    } catch (e) {
      skipped.push({file:f.name,reason:e.message}); continue;
    }
    if (!queues.has(line)) queues.set(line,{line,turns:0,items:[],cursor:0});
    queues.get(line).items.push({draft,bytes,file:f.name});
  }
  // Rotate among lines that are still short. Once none of those have stock,
  // rotate through eligible extra drafts until the five-file batch is full.
  while ((previewAll || staged.length < 5) && queues.size) {
    const [queue] = [...queues.values()].sort((a,b) => {
      const left = room.get(a.line), right = room.get(b.line);
      return Number(right > 0)-Number(left > 0) || a.turns-b.turns || right-left;
    });
    const {line,items} = queue;
    const {draft,bytes,file} = items[queue.cursor++];
    if (queue.cursor === items.length) queues.delete(line);
    // Earlier winners may have used this source or image since validation.
    if (seenIds.has(draft.id) || seenUrls.has(key(draft.sourceUrl)) || images.has(key(draft.imageSourceUrl,true))) {
      skipped.push({file,reason:'同批 id、来源或图源重复'}); continue;
    }
    const dest = path.join(inbox,day+'-'+file);
    if (!dry) {
      await fs.mkdir(inbox,{recursive:true});
      try { await fs.writeFile(dest,bytes,{flag:'wx'}); }
      catch (e) {
        if (e.code !== 'EEXIST') throw e;
        skipped.push({file,reason:'目标已存在'}); continue;
      }
    }
    staged.push(draft.id);
    remember(draft);
    queue.turns++;
    room.set(line,room.get(line)-1);
  }
  return result;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== '--dry')) throw Error('用法：node scripts/stage-reserve.mjs [--dry]');
  console.log(JSON.stringify(await stageReserve({dry:args.length===1}),null,2));
}
