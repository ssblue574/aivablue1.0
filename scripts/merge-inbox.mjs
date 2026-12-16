#!/usr/bin/env node
/**
 * Aiva 待审合并器
 *
 * 做四件事：
 *   1. 读 data/inbox/*.json（跳过 README 与 done/）
 *   2. 逐条校验 + 抓真实图转 webp 自托管
 *   3. 合并进 public/editorial-runtime.json（新条目置顶，id / sourceUrl 双去重）
 *   4. 处理完的文件移入 data/inbox/done/{YYYY-MM}/
 *
 * 原则：不合格就拒，拒了留在 inbox 等人工修，不静默丢弃、不写半成品。
 * 写盘顺序：先备份 → 再写临时文件 → parse 自校验 → 原子替换。
 */

import fs from 'node:fs';
import { imageDelivery, sourceForArticle } from './editorial-image.mjs';
import { applies, assertEditorial, assertReceipt, editorialFields } from './editorial-policy.mjs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { productImageIndex } from './product-image-policy.mjs';
import { boundedWebp, usesRunnerProductCover, prepareRunnerProductCover, storeRunnerProductCover } from './runner-product-cover.mjs';
import { validateInbox, runtimeState, urlKey, mdToBody, flashTextLength, FLASH_MIN_CHARS } from './inbox-validation.mjs';

const APP = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
const RUNTIME = path.join(APP, 'public', 'editorial-runtime.json');
const IMG_DIR = path.join(APP, 'public', 'images', 'cards');
const INBOX = 'data/inbox';
const BACKUP_DIR = 'data/backup';
const DONE_DIR = path.join(INBOX, 'done');
const REPORT = path.join(INBOX, 'last-run.json');
const PUBLIC_DIR = path.join(APP, 'public');
const APPROVALS = 'data/review/approvals.json';
const APPROVALS_DIR = 'data/review/approvals.d';

/** 审批记录 = 主文件 + approvals.d/*.json 追加分片；主文件只许追加，分片用来避免整份覆盖 */
async function readApprovals() {
  const base = await fsp.readFile(APPROVALS, 'utf8').then(JSON.parse).catch(() => []);
  if (!Array.isArray(base)) throw new Error('approvals.json 必须是数组');
  const names = await fsp.readdir(APPROVALS_DIR).catch((e) => { if (e.code === 'ENOENT') return []; throw e; });
  const extra = [];
  for (const name of names.filter((n) => n.endsWith('.json')).sort()) {
    const parsed = JSON.parse(await fsp.readFile(path.join(APPROVALS_DIR, name), 'utf8'));
    const records = Array.isArray(parsed) ? parsed : [parsed];
    for (const record of records) {
      if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error(`approvals.d/${name} 必须是审批对象或其数组`);
      extra.push(record);
    }
  }
  return [...base, ...extra];
}

const MAX_IMG_BYTES = 300 * 1024;
const MIN_IMG_BYTES = 3 * 1024;

const pad = (n) => String(n).padStart(2, '0');

/** Asia/Shanghai 当天 YYYY-MM-DD */
function today() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** 带 +08:00 的 ISO 时间 */
function nowISO() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.toISOString().replace('Z', '+08:00');
}

const missing = (o, keys) =>
  keys.filter((k) => o[k] === undefined || o[k] === null || String(o[k]).trim() === '');

/** 抓真实图 → 转 webp → 落 public/images/cards/{id}.webp */
const backoffPath='data/review/image-delay.json';
let delivery;
async function localizeImage(url, id, license) {
  await fsp.mkdir(IMG_DIR, { recursive: true });
  const buf=await delivery.load(url,license);
  if (buf.length < MIN_IMG_BYTES) throw new Error(`图片过小 ${buf.length}B，疑似占位图或 logo`);
  if (buf.length > 12 * 1024 * 1024) throw new Error(`图片过大 ${buf.length}B`);

  const work = await fsp.mkdtemp(path.join(os.tmpdir(), 'aiva-image-'));
  const tmp = path.join(work, 'source');
  const staged = path.join(work, 'converted.webp');
  const dest = path.join(IMG_DIR, `${id}.webp`);
  const tryCmd = (cmd, args) => {
    try {
      execFileSync(cmd, args, { stdio: 'pipe' });
      return true;
    } catch { return false; }
  };
  try {
    await fsp.writeFile(tmp, buf);
    const image = await boundedWebp(async (edge,quality)=>{
      const args = [tmp, '-resize', edge+'x'+edge+'>', '-quality', String(quality), staged];
      const converted = tryCmd('magick',args) || tryCmd('convert',args) ||
        tryCmd('cwebp', ['-quiet', '-q', String(quality), '-resize', String(edge), '0', tmp, '-o', staged]);
      if (!converted) throw new Error('图片转 webp 失败');
      return fsp.readFile(staged);
    });
    if (image.length < MIN_IMG_BYTES || image.length > MAX_IMG_BYTES ||
        image.toString('ascii', 0, 4) !== 'RIFF' || image.toString('ascii', 8, 12) !== 'WEBP') {
      throw new Error(`转码后不是合规 WebP 或尺寸超限：${image.length}B`);
    }
    await fsp.copyFile(staged, dest, fs.constants.COPYFILE_EXCL);
    return `/images/cards/${id}.webp`;
  } finally {
    await fsp.rm(work, { recursive: true, force: true });
  }
}

// Purchase notes may be supplied as separate factual bullets; the product
// detail reads display strings. Normalize at admission to keep draft hashes intact.
function normalizeProductChannels(channels) {
  const note = (value) => Array.isArray(value)
    ? value.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim()).join('；')
    : typeof value === 'string' ? value : undefined;
  return channels.map(offer => ({ ...offer, pros: note(offer.pros), cons: note(offer.cons) }));
}

/** 单条 inbox 记录 → runtime 条目 */
async function build(entry) {
  const id = String(entry.id || '').trim();
  if (!id) throw new Error('缺 id');
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error(`id 不合规（需 kebab-case）：${id}`);
  if (!entry.sourceUrl) throw new Error('缺 sourceUrl');
  if (!entry.imageSourceUrl) throw new Error('缺 imageSourceUrl（无图不合并）');

  const ch = entry.channel;

  if (ch === 'product') {
    const miss = missing(entry, ['name', 'gist', 'category', 'state', 'risk', 'gap', 'source', 'market']);
    if (miss.length) throw new Error(`产品卡缺字段：${miss.join(', ')}`);
    const vs = Array.isArray(entry.verifiedSources) ? entry.verifiedSources.filter(Boolean) : [];
    if (vs.length < 1) throw new Error('产品卡至少需要 1 条 verifiedSources');
    const price = entry.price;
    const image = entry.image;

    return {
      id,
      name: entry.name,
      gist: entry.gist,
      source: entry.source,
      sourceUrl: entry.sourceUrl,
      occurredAt: entry.occurredAt || entry.launchDate || today(),
      ...(entry.marketDate ? { marketDate: entry.marketDate } : {}),
      ...(entry.priceSourceUrl ? { priceSourceUrl: entry.priceSourceUrl } : {}),
      ...(typeof entry.brand === 'string' && entry.brand.trim() ? { brand: entry.brand.trim() } : {}),
      ...(/^[A-Z]{2}$/.test(entry.brandCountry) && typeof entry.brandOriginUrl==='string' &&
        /^https:\/\/[^\s/@]+\.[^\s/@]+\//i.test(entry.brandOriginUrl) ?
        {brandCountry:entry.brandCountry,brandOriginUrl:entry.brandOriginUrl}:{}),
      ...(typeof entry.model === 'string' && entry.model.trim() ? { model: entry.model.trim() } : {}),
      ...(Array.isArray(entry.features) && entry.features.every(v => typeof v === 'string' && v.trim())
        ? { features: entry.features } : {}),
      image,
      market: entry.market,
      price,
      // 现有产品卡在运行时里是 channel=intel + kind=product，前端按 kind 分流，保持一致
      channel: 'intel',
      kind: 'product',
      category: entry.category,
      state: runtimeState.get(entry.state),
      risk: entry.risk,
      gap: entry.gap,
      imageStatus: entry.imageStatus ?? 'real',
      imageSourceUrl: entry.imageSourceUrl,
      ...(entry.imageCredit ? { imageCredit: entry.imageCredit.trim() } : {}),
      ...(entry.imageLicenseUrl ? { imageLicenseUrl: entry.imageLicenseUrl.trim() } : {}),
      ...(entry.story ? { story: entry.story } : {}),
      ...(entry.specs ? { specs: entry.specs } : {}),
      ...(entry.channels ? { channels: normalizeProductChannels(entry.channels) } : {}),
      ...(entry.line ? { line: entry.line } : {}),
    };
  }

  if (ch === 'intel' || ch === 'startup' || ch === 'flash') {
    entry={...entry,imageSourceUrl:sourceForArticle(entry.imageSourceUrl,entry.imageLicenseUrl)};
    const miss = missing(entry, ['title', 'lead', 'content', 'insight', 'source']);
    if (miss.length) throw new Error(`文章缺字段：${miss.join(', ')}`);

    const body = mdToBody(entry.content);
    if (!body.length) throw new Error('正文为空');

    const vs = Array.isArray(entry.verifiedSources) ? entry.verifiedSources.filter(Boolean) : [];
    const plainLen = body.map((b) => b.text).join('').length;

    if (ch === 'flash') {
      const chars = flashTextLength(body, entry.lead);
      if (chars < FLASH_MIN_CHARS) throw new Error(`快讯正文 ${chars} 字，少于 ${FLASH_MIN_CHARS}`);
    } else if (ch === 'intel') {
      const sourceCount = new Set(vs.map(url => urlKey(url))).size;
      if (sourceCount < 2) throw new Error(`情报独立链接仅 ${sourceCount} 条，要求至少 2 条，其中 1 条为官方口径`);
      if (plainLen < 500) throw new Error(`正文仅 ${plainLen} 字，不足 500 字门槛`);
    } else if (ch === 'startup') {
      const miss2 = missing(entry, ['founded', 'location', 'customerType', 'stage']);
      if (miss2.length) throw new Error(`初创四格事实缺：${miss2.join(', ')}`);
      if (vs.length < 2) throw new Error(`初创来源仅 ${vs.length} 条，要求至少 2 条`);
      if (plainLen < 400) throw new Error(`正文仅 ${plainLen} 字，过短`);
    }

    const occurredAt = entry.occurredAt || nowISO();
    const image = entry.image ?? await localizeImage(entry.imageSourceUrl, id, entry.imageLicenseUrl);
    const item = {
      id,
      channel: ch === 'flash' ? 'intel' : ch,
      ...(ch === 'flash' ? { kind: 'flash' } : ch === 'intel' && entry.kind === 'headline' ? { kind: 'headline' } : {}),
      occurredAt,
      displayDate: String(occurredAt).slice(0, 10),
      ...(entry.line ? { line: entry.line } : {}),
      source: entry.source,
      sourceUrl: entry.sourceUrl,
      locales: {
        zh: { title: entry.title, lead: entry.lead, body, insight: entry.insight },
      },
      image,
      imageStatus: entry.imageStatus ?? 'real',
      imageSourceUrl: entry.imageSourceUrl,
      ...(entry.imageCredit ? { imageCredit: entry.imageCredit.trim() } : {}),
      ...(entry.imageLicenseUrl ? { imageLicenseUrl: entry.imageLicenseUrl } : {}),
    };
    if (ch === 'startup') {
      item.founded = entry.founded;
      item.location = entry.location;
      item.customerType = entry.customerType;
      item.stage = entry.stage;
      item.gap = entry.gap || '无';
    } else if (entry.gap) {
      item.gap = entry.gap;
    }
    return item;
  }

  throw new Error(`未知 channel：${ch}`);
}

async function main() {
  const rejected = [];
  const pendingCovers = [];
  const accepted = [];
  const skipped = [];

  let files = [];
  try {
    files = (await fsp.readdir(INBOX, { withFileTypes: true }))
      .filter((d) => d.isFile() && d.name.endsWith('.json') && d.name !== 'last-run.json')
      .map((d) => d.name);
  } catch {
    console.log('data/inbox 不存在，无事可做');
    return;
  }

  if (!files.length) {
    // 空跑不落文件，避免每轮都产生一次无意义提交
    console.log('data/inbox 无待审 JSON，本轮空跑');
    return;
  }

  const prior=await fsp.readFile(backoffPath,'utf8').then(JSON.parse).catch(e=>{if(e.code!=='ENOENT')throw e;return {}});
  const tomorrow=new Date(Date.now()+32*3600000).toISOString().slice(0,10);
  const hold=async d=>fsp.readFile('data/queue/rehearsals/'+d+'.json','utf8').then(t=>JSON.parse(t).mediaRetryAfter).catch(e=>{if(e.code!=='ENOENT')throw e});
  const last=Math.max(0,...[prior.until,await hold(today()),await hold(tomorrow)].filter(Number.isSafeInteger));
  delivery=imageDelivery({blockedUntil:last,timeouts:prior.timeouts});
  const raw = await fsp.readFile(RUNTIME, 'utf8');
  const rt = JSON.parse(raw);
  rt.cards = Array.isArray(rt.cards) ? rt.cards : [];
  rt.articles = Array.isArray(rt.articles) ? rt.articles : [];
  rt.classics = Array.isArray(rt.classics) ? rt.classics : [];

  const seenIds = new Set([...rt.cards, ...rt.articles].map((x) => x && x.id).filter(Boolean));
  const seenUrls = new Set([...rt.cards, ...rt.articles].flatMap(x => {
    try { return [urlKey(x?.sourceUrl)]; } catch { return []; }
  }));
  const productImages = await productImageIndex(PUBLIC_DIR, rt.cards);
  const approvals = await readApprovals();
  // The gate and merge share last-run.json. Keep the current run's PASS bytes
  // in memory before replacing that file with the final merge report.
  const gate = process.env.AIVA_RECORD_PRODUCT_GATE === '1'
    ? JSON.parse(await fsp.readFile(REPORT,'utf8')) : null;
  const admittedOn=today();
  let receipt=gate;
  const pendingSourceDetail=gate?.pendingSourceDetail??[];

  for (const file of files.sort()) {
    const p = path.join(INBOX, file);
    let entry, payload;
    try {
      payload = await fsp.readFile(p, 'utf8');
      entry = JSON.parse(payload);
    } catch (e) {
      rejected.push({ file, id: null, reason: `JSON 解析失败：${e.message}` });
      continue;
    }

    if(gate?.items?.some(row=>row.file===file&&row.waiting===true&&row.PASS===false)){
      console.log('WAIT '+file+' :: 原文待重新核验');
      continue;
    }
    // 探针只验证写入通道，不参与发布，也不占用拒绝队列
    if (entry?.channel === 'probe') {
      skipped.push(file);
      continue;
    }

    try {
      assertEditorial(entry,admittedOn);
      if (applies(entry,admittedOn)) {
        if (entry.channel === 'product' && (!gate || !/^\d+$/.test(process.env.GITHUB_RUN_ID ?? '')))
          throw Error('新产品必须记录自动审核凭据');
        receipt ??= JSON.parse(await fsp.readFile(REPORT,'utf8'));
        assertReceipt(entry,admittedOn,receipt,file,payload);
      }
      if (entry?.channel === 'product') {
        const {productEvidenceIssues} = await import('./verify-content.mjs');
        const issues = productEvidenceIssues(entry);
        if (issues.length) throw new Error(issues.join('；'));
      }
      await validateInbox(entry, { raw: payload, publicDir: PUBLIC_DIR,
        approvals: Array.isArray(approvals) ? approvals : [], seenIds, seenUrls, productImages,
        target: entry?.channel === 'story' ? rt.cards.find(c => c?.id === entry.id)
          : entry?.channel === 'classic' ? (rt.classics.find(c => c?.id === entry.id) ||
            rt.cards.find(c => c?.id === entry.id && c?.kind === 'classic') || null)
          : null });
    } catch (e) {
      rejected.push({ file, id: typeof entry?.id === 'string' ? entry.id : null, reason: e.message });
      console.log(`REJ  ${file} :: ${e.message}`);
      continue;
    }

    // story：不新增卡，只给已有卡补故事章节 / 规格 / 价格（带 imageSourceUrl 时顺带给原卡补一张真图）
    if (entry.channel === 'story') {
      const target = rt.cards.find((c) => c && c.id === entry.id);
      if (!target) {
        rejected.push({ file, id: entry.id, reason: `story 目标卡不存在：${entry.id}` });
        console.log(`REJ  ${file} :: story 目标卡不存在`);
        continue;
      }
      const patch = {};
      for (const key of ['story', 'specs', 'channels', 'price', 'gist',
        'imageCredit', 'imageSourceUrl', 'imageLicenseUrl']) {
        if (entry[key] !== undefined && entry[key] !== null) patch[key] = entry[key];
      }
      let cover = null;
      if (entry.image == null && entry.imageSourceUrl) {
        try {
          cover = await prepareRunnerProductCover({ ...entry, channel: 'product' }, productImages);
          cover.dest = await storeRunnerProductCover(PUBLIC_DIR, cover.image, cover.bytes);
          patch.image = cover.image;
          patch.imageStatus = 'real';
          productImages.set(cover.digest, entry.id);
        } catch (e) {
          pendingCovers.push({ file, id: entry.id, reason: `story 补图失败：${e.message}` });
          console.log(`WAIT ${file} :: story 补图失败 ${e.message}`);
          continue;
        }
      }
      if (!Object.keys(patch).length) {
        rejected.push({ file, id: entry.id, reason: 'story 条目没有任何可写字段' });
        console.log(`REJ  ${file} :: 无可写字段`);
        continue;
      }
      accepted.push({ file, kind: 'story', id: entry.id, patch, runnerCover: cover?.dest });
      console.log(`OK   ${file} -> patch ${entry.id} (${Object.keys(patch).join('/')})`);
      continue;
    }

    // classic：有目标 → 两处记录（cards 内 kind=classic 与顶层 classics）同步打补丁；
    // 没有目标 → 新建一张经典卡（2026-12-12 起允许，图由本机转 webp 自托管）
    if (entry.channel === 'classic') {
      const targetClassic = rt.classics.find((c) => c && c.id === entry.id);
      const targetCard = rt.cards.find((c) => c && c.id === entry.id && c.kind === 'classic');
      if (!targetClassic && !targetCard) {
        let image = entry.image ?? null;
        if (!image) {
          try {
            image = await localizeImage(entry.imageSourceUrl, entry.id, entry.imageLicenseUrl);
          } catch (e) {
            (e.temporary?pendingCovers:rejected).push({ file, id: entry.id, reason: `经典新建取图失败：${e.message}` });
            console.log((e.temporary?'WAIT ':'REJ  ')+file+' :: 经典新建取图失败 '+e.message);
            continue;
          }
        }
        const item = {
          id: entry.id,
          name: entry.name,
          gist: entry.gist,
          source: entry.source,
          sourceUrl: entry.sourceUrl,
          occurredAt: String(entry.occurredAt),
          image,
          market: null,
          price: entry.price ?? null,
          channel: 'intel',
          kind: 'classic',
          category: entry.category ?? '历史硬件',
          state: null,
          risk: entry.risk ?? '历史回顾；不提供当前购买指导。',
          gap: entry.gap ?? '部分细节不在本文断定范围。',
          imageStatus: /^\/images\/cards\//.test(image) ? 'real' : 'fallback',
          ...(entry.imageSourceUrl ? { imageSourceUrl: entry.imageSourceUrl } : {}),
          ...(entry.imageCredit ? { imageCredit: entry.imageCredit } : {}),
          ...(entry.imageLicenseUrl ? { imageLicenseUrl: entry.imageLicenseUrl } : {}),
          line: '精选',
          ...(entry.story ? { story: entry.story } : {}),
          ...(entry.specs ? { specs: entry.specs } : {}),
        };
        accepted.push({ file, kind: 'classic-new', id: entry.id, item });
        seenIds.add(entry.id);
        seenUrls.add(urlKey(entry.sourceUrl));
        console.log(`OK   ${file} -> new classic ${entry.id}`);
        continue;
      }
      const allowed = ['name', 'gist', 'source', 'sourceUrl', 'occurredAt', 'image', 'imageStatus',
        'category', 'price', 'risk', 'gap', 'story', 'specs', 'channels',
        'imageSourceUrl', 'imageCredit', 'imageLicenseUrl'];
      const patch = {};
      for (const key of allowed) {
        if (entry[key] !== undefined && entry[key] !== null) patch[key] = entry[key];
      }
      if (!Object.keys(patch).length) {
        rejected.push({ file, id: entry.id, reason: 'classic 条目没有任何可写字段' });
        console.log(`REJ  ${file} :: 无可写字段`);
        continue;
      }
      if (patch.image) {
        patch.imageStatus = /^\/images\/cards\//.test(patch.image) ? 'real' : 'fallback';
      }
      accepted.push({ file, kind: 'classic', id: entry.id, patch });
      console.log(`OK   ${file} -> classic patch ${entry.id} (${Object.keys(patch).join('/')})`);
      continue;
    }

    try {
      // Do not alter the exact approved draft bytes. Only derive the runtime image path after validation.
      const cover = usesRunnerProductCover(entry)
        ? await prepareRunnerProductCover(entry, productImages).catch(e => { throw new Error('合并运行器抓图失败：' + e.message); })
        : null;
      const item = await build(cover ? { ...entry, image: cover.image, imageSourceUrl:cover.imageSourceUrl,
        imageStatus: entry.imageStatus ?? 'real' } : entry);
      Object.assign(item,editorialFields(entry,admittedOn));
      if (cover) {
        cover.dest = await storeRunnerProductCover(PUBLIC_DIR, cover.image, cover.bytes)
          .catch(e => { throw new Error('合并运行器保存图片失败：' + e.message); });
        productImages.set(cover.digest, entry.id);
      } else if (entry.channel === 'product') await productImageIndex(PUBLIC_DIR, [item], productImages);
      accepted.push({ file, item, runnerCover: cover?.dest });
      seenIds.add(item.id);
      if (item.sourceUrl) seenUrls.add(urlKey(item.sourceUrl));
      console.log(`OK   ${file} -> ${item.id}`);
    } catch (e) {
      const deferred = e.temporary===true || usesRunnerProductCover(entry) && /^合并运行器(?:抓图|保存图片)失败：/.test(e.message);
      (deferred ? pendingCovers : rejected).push({ file, id: entry.id, reason: e.message });
      console.log(`${deferred ? 'WAIT' : 'REJ '} ${file} :: ${e.message}`);
    }
  }

  const timeouts=delivery.timeouts();
  if(delivery.until()>last||JSON.stringify(timeouts)!==JSON.stringify(prior.timeouts??[])){
    await fsp.mkdir(path.dirname(backoffPath),{recursive:true});
    await fsp.writeFile(backoffPath,JSON.stringify({host:'upload.wikimedia.org',until:delivery.until(),...(timeouts.length?{timeouts}:{})})+'\n');
  }
  if (!accepted.length) {
    console.log('本轮 0 条通过，不写库');
    if (!rejected.length && !pendingCovers.length) return;
    const previous = await fsp.readFile(REPORT, 'utf8').then(JSON.parse).catch(() => null);
    if (previous?.accepted === 0 && JSON.stringify(previous.rejectedDetail) === JSON.stringify(rejected) &&
      JSON.stringify(previous.pendingCoverDetail ?? []) === JSON.stringify(pendingCovers)) return;
    await fsp.writeFile(
      REPORT,
      JSON.stringify({ at: nowISO(), accepted: 0, rejected: rejected.length, skipped: skipped.length, rejectedDetail: rejected, pendingCovers: pendingCovers.length, pendingCoverDetail: pendingCovers, ...(pendingSourceDetail.length?{pendingSourceDetail}:{}) }, null, 2),
    );
    return;
  }

  // 先给已有卡打 story / specs / price 补丁，再前置新卡
  const storyPatches = accepted.filter((a) => a.kind === 'story');
  for (const sp of storyPatches) {
    const target = rt.cards.find((c) => c && c.id === sp.id);
    if (target) Object.assign(target, sp.patch);
  }

  const classicPatches = accepted.filter((a) => a.kind === 'classic');
  const classicMissed = [];
  for (const cp of classicPatches) {
    const inClassics = rt.classics.find((c) => c && c.id === cp.id);
    const inCards = rt.cards.find((c) => c && c.id === cp.id);
    if (!inClassics && !inCards) { classicMissed.push(cp.id); continue; }
    if (inClassics) Object.assign(inClassics, cp.patch);
    if (inCards) Object.assign(inCards, cp.patch);
  }
  if (classicMissed.length) {
    console.log(`WARN 经典回顾补丁找不到目标：${classicMissed.join(', ')}`);
  }

  const newCards = accepted.filter((a) => a.item && a.item.kind === 'product').map((a) => a.item);
  const newArticles = accepted.filter((a) => a.item && a.kind !== 'classic-new' && a.item.kind !== 'product').map((a) => a.item);
  const newClassics = accepted.filter((a) => a.kind === 'classic-new').map((a) => a.item);

  // Keep the original event date. Count new records once on the actual Beijing admission day.
  for (const item of [...newCards,...newArticles,...newClassics]) item.admittedOn=admittedOn;
  rt.cards = [...newCards, ...newClassics, ...rt.cards];
  rt.articles = [...newArticles, ...rt.articles];
  if (newClassics.length) rt.classics = [...newClassics, ...rt.classics];

  // Roll back only our new product binaries if the runtime write aborts.
  let runtimeWritten = false;
  try {
    // 备份
    await fsp.mkdir(BACKUP_DIR, { recursive: true });
    const backup = path.join(BACKUP_DIR, `${today()}-editorial-runtime.json`);
    try {
      await fsp.copyFile(RUNTIME, backup, fs.constants.COPYFILE_EXCL);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const timestamp = nowISO().slice(11, 23).replace(/[:.]/g, '');
      await fsp.copyFile(RUNTIME, path.join(BACKUP_DIR, `${today()}-${timestamp}-editorial-runtime.json`), fs.constants.COPYFILE_EXCL);
    }

    const out = JSON.stringify(rt, null, 2);
    JSON.parse(out); // 自校验：解析不过就不写盘

    const tmpOut = `${RUNTIME}.tmp`;
    await fsp.writeFile(tmpOut, out, 'utf8');
    await fsp.rename(tmpOut, RUNTIME);
    runtimeWritten = true;
  } finally {
    if (!runtimeWritten) {
      await Promise.all(accepted.filter(a => a.runnerCover).map(a => fsp.unlink(a.runnerCover)));
    }
  }

  // 归档已处理的 inbox 文件
  const doneDir = path.join(DONE_DIR, today().slice(0, 7));
  await fsp.mkdir(doneDir, { recursive: true });
  for (const a of accepted) {
    // A corrected re-submission on the same day must not overwrite the first draft.
    const source = path.join(INBOX,a.file);
    let version = 1;
    while (true) {
      const filename = version === 1 ? a.file : a.file.replace(/\.json$/, '-r'+version+'.json');
      try { await fsp.link(source,path.join(doneDir,filename)); }
      catch (error) { if (error.code !== 'EEXIST' || ++version > 500) throw error; continue; }
      if (gate && a.item?.kind === 'product') {
        const {recordProduct} = await import('./product-release.mjs');
        await recordProduct(a.item,path.join(doneDir,filename).split(path.sep).join('/'),
          gate,a.file,process.env.GITHUB_RUN_ID);
      }
      break;
    }
    await fsp.unlink(source);
  }

  const report = {
    at: nowISO(),
    accepted: accepted.length,
    cards: newCards.length,
    articles: newArticles.length,
    rejected: rejected.length,
    skipped: skipped.length,
    acceptedIds: accepted.map((a) => (a.item ? a.item.id : a.id)),
    storyPatches: storyPatches.length,
    classicPatches: classicPatches.length,
    rejectedDetail: rejected,
    pendingCovers: pendingCovers.length,
    pendingCoverDetail: pendingCovers,
    ...(pendingSourceDetail.length?{pendingSourceDetail}:{}),
    totals: { cards: rt.cards.length, articles: rt.articles.length, classics: (rt.classics || []).length },
  };
  await fsp.writeFile(REPORT, JSON.stringify(report, null, 2));

  console.log(
    `\n合并完成：产品 ${newCards.length} 条 / 文章 ${newArticles.length} 条 / 故事补丁 ${storyPatches.length} 条 / 经典补丁 ${classicPatches.length} 条 / 拒绝 ${rejected.length} 条 / 图片流水线待重试 ${pendingCovers.length} 条 / 探针跳过 ${skipped.length} 条` +
      `\n入库后总量：cards ${rt.cards.length}，articles ${rt.articles.length}`,
  );
  if (rejected.length) {
    console.log('被拒条目仍留在 inbox，修好会自动重试：');
    for (const r of rejected) console.log(`  - ${r.file}: ${r.reason}`);
  }
}

main().catch((e) => {
  console.error('合并失败，未写库：', e);
  process.exit(1);
});
