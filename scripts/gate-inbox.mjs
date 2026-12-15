#!/usr/bin/env node
/**
 * 入库闸门：data/inbox 里的稿子先过五关，不合格的挪进 data/inbox/rejected/ 并写明原因。
 *
 * 用法：node scripts/gate-inbox.mjs [--dry]
 *
 * 五关复用 scripts/verify-content.mjs 的判定。
 *   快讯要求站内图片已准备；其他内容照原有 B 关规则，合并前可先检查 imageSourceUrl。
 *
 * 设计原则：闸门不代替人点头，也不改任何内容文件；它只决定这份稿子能不能进入合并。
 * 退出码永远是 0——单个稿子不合格不算流程失败，只有脚本自身出错才非 0。
 */

import fsp from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { assertEditorial } from './editorial-policy.mjs';
import { productPolicyIssue, heldIds } from './product-release.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { imagePolicyIssue, productImageIndex } from './product-image-policy.mjs';
import { usesRunnerProductCover, runnerProductCoverIssue } from './runner-product-cover.mjs';
import { sources, image, schema, dedupe, intelLength } from './verify-content.mjs';
import { FLASH_MIN_CHARS, flashTextLength, mdToBody } from './inbox-validation.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const INBOX = path.join(repo, 'data', 'inbox');
const REJECTED = path.join(INBOX, 'rejected');
const RECEIPT = path.join(INBOX, 'last-run.json');
const FIELDS = ['cards', 'articles', 'classics'];
const dry = process.argv.includes('--dry');

const pad = (n) => String(n).padStart(2, '0');
const beijingNow = () => {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}+08:00`;
};
const text = (v) => typeof v === 'string' && Boolean(v.trim());
const object = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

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

/** 合并前的图检查：有下载地址就以合并时下载为准，否则只能验站内文件 */
async function imageBeforeMerge(entry, root) {
  const value = entry.image;
  const issue = imagePolicyIssue(entry);
  if (issue) return { pass: false, reason: issue };
  if (entry.imageStatus === 'fallback') return { pass: false, reason: 'imageStatus=fallback' };
  const src = entry.imageSourceUrl;
  if (text(src) && /^https:\/\//i.test(src)) return { pass: true, mode: 'download', source: src };
  if (text(value) && value.startsWith('/images/')) return image(entry, root);
  return { pass: false, reason: '既没有站内图，也没有 imageSourceUrl（合并会因无图拒绝）' };
}

async function listInbox() {
  const entries = await fsp.readdir(INBOX, { withFileTypes: true }).catch(() => []);
  return entries
    .filter((e) => e.isFile() && /\.json$/i.test(e.name) && e.name !== 'last-run.json')
    .map((e) => path.join(INBOX, e.name))
    .sort();
}

async function quarantine(file, reasons) {
  if (dry) return;
  await fsp.mkdir(REJECTED, { recursive: true });
  const base = path.basename(file);
  await fsp.rename(file, path.join(REJECTED, base));
  await fsp.writeFile(
    path.join(REJECTED, base.replace(/\.json$/i, '.reason.txt')),
    `${beijingNow()}\n${reasons.map((r) => `- ${r}`).join('\n')}\n`,
  );
}

function explain(gates) {
  const out = [];
  if (!gates.A.pass) {
    const bad = (gates.A.urls || []).filter((u) => u.result !== 'pass');
    out.push(gates.A.reason ?? `A 来源只有 ${gates.A.distinctReadable ?? 0} 条可读（需 ${gates.A.required} 条）；不合格：${bad.map((u) => `${u.input} → ${u.result}${u.reason ? '（' + u.reason + '）' : ''}`).join('；') || '无'}`);
  }
  if (!gates.B.pass) out.push(`B 图：${gates.B.reason}`);
  if (!gates.C.pass) out.push(`C 字段：${gates.C.issues.join('；')}`);
  if (!gates.D.pass) out.push(`D 去重：${gates.D.reason}`);
  if (!gates.E.pass) out.push(`E 正文：${gates.E.reason}`);
  return out;
}

async function main() {
  const policyDay = beijingNow().slice(0,10);
  const root = await publicRoot();
  const runtime = JSON.parse(await fsp.readFile(path.join(root, 'editorial-runtime.json'), 'utf8'));
  const targets = new Map(
    FIELDS.flatMap((group) =>
      (runtime[group] ?? []).filter((x) => text(x?.id)).map((entry) => [entry.id, { entry, card: group !== 'articles' }]),
    ),
  );

  const files = await listInbox();
  const held = await heldIds(repo);
  const seen = new Set();
  const productImages = await productImageIndex(root, runtime.cards);
  const cache = new Map();
  const items = [];
  const previous=await fsp.readFile(RECEIPT,'utf8').then(JSON.parse).catch(e=>{if(e.code!=='ENOENT')throw e;return {}});
  const pendingSourceDetail=[];

  for (const file of files) {
    let data, bytes;
    try {
      bytes = await fsp.readFile(file);
      data = JSON.parse(bytes);
    } catch (error) {
      await quarantine(file, [`稿子不是合法 JSON：${error.message}`]);
      items.push({ file: path.basename(file), id: null, PASS: false, reasons: [`不是合法 JSON：${error.message}`] });
      continue;
    }
    const list = Array.isArray(data) ? data : [data];
    const filename=path.basename(file);
    const digest=createHash('sha256').update(bytes).digest('hex');
    const delay=previous.pendingSourceDetail?.find(r=>r.file===filename&&r.candidateSha256===digest);
    if(delay&&delay.retryAt>Date.now()){
      pendingSourceDetail.push(delay);
      items.push({file:filename,id:delay.id,PASS:false,waiting:true,reasons:[delay.reason]});
      console.log('WAIT '+filename+' :: 按证据站点退避时间暂缓，未计入通过');
      continue;
    }
    let network;
    const reasons = [];
    for (const entry of list) {
      if (!object(entry)) {
        reasons.push('候选必须是对象');
        continue;
      }
      const target = targets.get(entry.id)?.entry;
      if (held.has(entry.id)) {
        reasons.push('该 ID 暂缓发布，先核实补证并解除暂缓');
        continue;
      }
      if (entry.channel === 'product') {
        const issue = productPolicyIssue(entry);
        if (issue) { reasons.push(issue); continue; }
      }
      try { assertEditorial(entry,policyDay); }
      catch (err) { reasons.push(err.message); continue; }
      const effective = entry.channel === 'story' && target ? { ...target, ...entry } : entry;
      const type = schemaType(entry, target);
      // 所有类别都要有图：合并器 build() 对任何渠道都要求 imageSourceUrl，「无图不合并」
      const deferredCoverIssue = imagePolicyIssue(entry,{product:entry.channel==='product'}) || runnerProductCoverIssue(entry);
      const deferredCover = usesRunnerProductCover(entry)
        ? deferredCoverIssue ? {pass:false,reason:deferredCoverIssue}
          : {pass:true,mode:'runner-fetch-pending'}
        : null;
      const newProduct = type === 'product' && !target;
      const newIntel = type === 'article' && effective.channel === 'intel' && !target;
      const [A, B] = await Promise.all([sources(effective, { cache, newProduct, policyDay }),
        deferredCover ?? (entry.channel === 'product' || entry.channel === 'flash' || effective.imageStatus === 'official-render'
          ? image(effective, root, { product: entry.channel === 'product' || (entry.channel === 'story' && target?.kind === 'product' && !Object.hasOwn(entry, 'imageStatus')), productImages })
          : imageBeforeMerge(effective, root))]);
      // 经典卡在库里只有示意插图，正文补进来时图要靠 imageSourceUrl 下载；
      // schema 只拦「连下载地址都没有」的情况，所以这里给一个站内占位路径让它过字段关。
      const forSchema = type === 'classic' && !text(effective.image) && text(effective.imageSourceUrl)
        ? { ...effective, image: `/images/cards/${effective.id}.webp` }
        : effective;
      const C = schema(forSchema, type, { newProduct, newIntel });
      const D = dedupe(entry, targets, seen);
      const E = lengthGate(effective, type);
      if (text(entry.id)) seen.add(entry.id);
      const gates = { A, B, C, D, E };
      if(list.length===1&&!A.pass&&A.temporary===true&&Number.isFinite(A.retryAt)&&B.pass&&C.pass&&D.pass&&E.pass)
        network={file:filename,id:entry.id,candidateSha256:digest,retryAt:A.retryAt};
      if (Object.values(gates).every(g => g.pass) && B.sha256 && !productImages.has(B.sha256)) productImages.set(B.sha256, entry.id);
      if (!Object.values(gates).every((g) => g.pass)) reasons.push(...explain(gates).map((r) => `${entry.id || '(无 id)'} ${r}`));
    }

    if(network&&reasons.length){
      network.reason=reasons.join('；');
      pendingSourceDetail.push(network);
      items.push({file:filename,id:network.id,PASS:false,waiting:true,reasons});
      console.log('WAIT '+filename+' :: 原文暂不可读，稍后重新核验 '+network.reason);
    }else if (reasons.length) {
      await quarantine(file, reasons);
      console.log(`REJ ${path.basename(file)}`);
      for (const r of reasons) console.log(`    ${r}`);
      items.push({ file: path.basename(file), PASS: false, reasons });
    } else {
      const imagePending = list.some(usesRunnerProductCover);
      console.log(`PASS ${path.basename(file)}${imagePending ? ' :: 图源资料合格，尚待合并运行器实取 WebP' : ''}`);
      items.push({ file: path.basename(file), PASS: true, reasons: [],
        candidateSha256: createHash('sha256').update(bytes).digest('hex'),
        ...(imagePending ? { imageVerification: 'runner-fetch-pending' } : {}) });
    }
  }

  const passed = items.filter((i) => i.PASS).length;
  const rejected = items.length - passed - pendingSourceDetail.length;
  const receipt = {
    policyDay,
    at: beijingNow(),
    dry,
    total: items.length,
    passed,
    rejected,
    ...(pendingSourceDetail.length?{pendingSourceDetail}:{}),
    note: rejected ? '不合格稿已挪到 data/inbox/rejected/，原因见同名 .reason.txt'
      : pendingSourceDetail.length ? '部分来源暂不可读，原件保留待重新审核，不计入通过'
      : items.some(item => item.imageVerification === 'runner-fetch-pending')
        ? '编辑闸门通过；产品或快讯配图尚待运行器取图、转码，结果请查合并回执' : '全部通过，可以合并',
    items,
  };
  const unchanged=!passed&&!rejected&&pendingSourceDetail.length&&previous.policyDay===policyDay&&
    JSON.stringify(pendingSourceDetail)===JSON.stringify(previous.pendingSourceDetail)&&
    JSON.stringify(items)===JSON.stringify(previous.items);
  if (!dry&&!unchanged) await fsp.writeFile(RECEIPT, JSON.stringify(receipt, null, 2) + '\n');
  console.log(`\n闸门：${passed} 通过 / ${rejected} 退回（共 ${items.length}）${dry ? '［试跑，未移动文件］' : ''}`);
  if (process.env.GITHUB_OUTPUT) await fsp.appendFile(process.env.GITHUB_OUTPUT, `left=${passed}\n`);
}

/**
 * 正文长度：把合并器那边的门槛前移，避免稿子进去才被拒。
 * intel 正文不少于 500 字，startup 不少于 400 字。
 * 经典是短章体例（库里已上线 8 张都在 210–390 字），门槛按 150；产品卡仍 600。
 */
function lengthGate(entry, type) {
  if (type === 'product' || type === 'classic') {
    const chapters = Array.isArray(entry.story?.chapters) ? entry.story.chapters : [];
    const chars = chapters.map((c) => String(c?.body ?? '')).join('').replace(/\s/gu, '').length;
    const needChars = type === 'classic' ? 150 : 600;
    return chars >= needChars ? { pass: true, chars } : { pass: false, chars, reason: `四章正文合计 ${chars} 字，少于 ${needChars}` };
  }
  if (type === 'article') {
    if (entry.channel === 'intel') {
      const chars = intelLength(entry.content);
      return chars >= 500 ? { pass: true, chars } : { pass: false, chars, reason: '正文不足 500 字' };
    }
    const raw = String(entry.content ?? '').replace(/[#>*`\-\[\]()]/g, '').replace(/\s/gu, '');
    const pick = entry.channel === 'startup' ? 400 : 600;
    return raw.length >= pick ? { pass: true, chars: raw.length } : { pass: false, chars: raw.length, reason: `正文 ${raw.length} 字，少于 ${pick}` };
  }
  if (type === 'flash') {
    const chars = flashTextLength(mdToBody(entry.content ?? ''), entry.lead);
    return chars >= FLASH_MIN_CHARS ? { pass: true, chars }
      : { pass: false, chars, reason: `快讯正文 ${chars} 字，少于 ${FLASH_MIN_CHARS}` };
  }
  return { pass: true, chars: null };
}

/** 与 verify-content 的 category 保持一致的最小实现（避免重复 import 内部函数） */
function schemaType(entry, target) {
  if (entry.channel === 'flash') return 'flash';
  if (entry.kind === 'classic' || entry.channel === 'classic') return 'classic';
  if (entry.kind === 'flash') return 'flash';
  if (entry.channel === 'story' && target) return target.kind === 'classic' ? 'classic' : 'product';
  if (entry.kind === 'product' || entry.kind === 'catalog' || entry.channel === 'product' || entry.channel === 'story') return 'product';
  if (['intel', 'startup', 'headline'].includes(entry.channel) || entry.kind === 'headline') {
    if (!entry.locales && !entry.title && !entry.content && entry.market) return 'product';
    return 'article';
  }
  return 'unknown';
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
