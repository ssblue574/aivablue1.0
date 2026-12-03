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
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { alreadyReleased, approvedProduct } from './product-approval.mjs';

const APP = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
const RUNTIME = path.join(APP, 'public', 'editorial-runtime.json');
const IMG_DIR = path.join(APP, 'public', 'images', 'cards');
const INBOX = 'data/inbox';
const BACKUP_DIR = 'data/backup';
const DONE_DIR = path.join(INBOX, 'done');
const REPORT = path.join(INBOX, 'last-run.json');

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

/** Markdown 正文 → runtime 的 body 块数组（只产出 paragraph，与现有 schema 保持一致） */
function mdToBody(md) {
  const blocks = [];
  const buf = [];
  const flush = () => {
    if (!buf.length) return;
    const text = buf.join(' ').replace(/\s+/g, ' ').trim();
    if (text) blocks.push({ kind: 'paragraph', text });
    buf.length = 0;
  };
  for (const raw of String(md).replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    if (/^#{1,6}\s+/.test(line)) {
      flush();
      blocks.push({ kind: 'paragraph', text: line.replace(/^#{1,6}\s+/, '') });
      continue;
    }
    if (/^[-*]\s+/.test(line)) { buf.push('· ' + line.replace(/^[-*]\s+/, '')); continue; }
    buf.push(line);
  }
  flush();
  return blocks;
}

/** 抓真实图 → 转 webp → 落 public/images/cards/{id}.webp */
async function localizeImage(url, id) {
  await fsp.mkdir(IMG_DIR, { recursive: true });
  const res = await fetch(url, {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; AivaBot/1.0)' },
    signal: AbortSignal.timeout(30000),
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`图片源 HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < MIN_IMG_BYTES) throw new Error(`图片过小 ${buf.length}B，疑似占位图或 logo`);
  if (buf.length > 12 * 1024 * 1024) throw new Error(`图片过大 ${buf.length}B`);

  const tmp = path.join(os.tmpdir(), `aiva-${id}-${Date.now()}`);
  await fsp.writeFile(tmp, buf);
  const dest = path.join(IMG_DIR, `${id}.webp`);

  const tryCmd = (cmd, args) => {
    try {
      execFileSync(cmd, args, { stdio: 'pipe' });
      return true;
    } catch {
      return false;
    }
  };

  // ImageMagick 7 用 magick，Ubuntu 默认装的是 v6，命令叫 convert；再兜底 cwebp
  const converted =
    tryCmd('magick', [tmp, '-resize', '1200x1200>', '-quality', '82', dest]) ||
    tryCmd('convert', [tmp, '-resize', '1200x1200>', '-quality', '82', dest]) ||
    tryCmd('cwebp', ['-quiet', '-q', '82', '-resize', '1200', '0', tmp, '-o', dest]);

  if (!converted) {
    await fsp.unlink(tmp).catch(() => {});
    throw new Error('图片转 webp 失败（magick / convert / cwebp 均不可用）');
  }

  const size = (await fsp.stat(dest)).size;
  await fsp.unlink(tmp).catch(() => {});
  if (size > MAX_IMG_BYTES) throw new Error(`转码后仍过大 ${size}B > ${MAX_IMG_BYTES}B`);
  return `/images/cards/${id}.webp`;
}

/**
 * 价格统一成运行时结构 { value, currency, type } | null
 * 前端 displayPrice() 直接读 price.value，拿到裸数字会抛异常把首页整块渲染打挂，
 * 所以这里必须始终输出对象或 null，绝不输出数字。
 * - 对象：沿用原字段
 * - 裸数字/数字串：只保留金额，币种与类型留空
 * - 「未披露」「待核」「—」等文字：视为 null，不算错误
 */
function normalizePrice(raw) {
  const UNKNOWN = /^(未披露|未公开|待核|未知|暂无|无|—|-|n\/a|na|tbd)$/i;
  if (raw === null || raw === undefined) return null;

  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const value = Number(raw.value);
    if (!Number.isFinite(value) || value <= 0) return null;
    const currency = typeof raw.currency === 'string' && /^[A-Z]{3}$/.test(raw.currency.trim())
      ? raw.currency.trim()
      : null;
    const type = typeof raw.type === 'string' && raw.type.trim() ? raw.type.trim() : null;
    return { value, currency, type };
  }

  if (typeof raw === 'string' && UNKNOWN.test(raw.trim())) return null;
  if (typeof raw === 'string' && !raw.trim()) return null;

  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`price 非法：${JSON.stringify(raw)}`);
  }
  return { value, currency: null, type: null };
}

/** 单条 inbox 记录 → runtime 条目 */
async function build(entry) {
  const id = String(entry.id || '').trim();
  if (!id) throw new Error('缺 id');
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error(`id 不合规（需 kebab-case）：${id}`);
  if (!entry.sourceUrl) throw new Error('缺 sourceUrl');
  if (!entry.imageSourceUrl) throw new Error('缺 imageSourceUrl（无图不合并）');

  const image = await localizeImage(entry.imageSourceUrl, id);
  const ch = entry.channel;

  if (ch === 'product') {
    const miss = missing(entry, ['name', 'gist', 'category', 'state', 'risk', 'gap', 'source', 'market']);
    if (miss.length) throw new Error(`产品卡缺字段：${miss.join(', ')}`);
    const vs = Array.isArray(entry.verifiedSources) ? entry.verifiedSources.filter(Boolean) : [];
    if (vs.length < 1) throw new Error('产品卡至少需要 1 条 verifiedSources');
    const price = normalizePrice(entry.price);

    return {
      id,
      name: entry.name,
      gist: entry.gist,
      source: entry.source,
      sourceUrl: entry.sourceUrl,
      occurredAt: entry.occurredAt || today(),
      image,
      market: entry.market,
      price,
      // 现有产品卡在运行时里是 channel=intel + kind=product，前端按 kind 分流，保持一致
      channel: 'intel',
      kind: 'product',
      category: entry.category,
      state: entry.state,
      risk: entry.risk,
      gap: entry.gap,
      imageStatus: 'real',
      ...(entry.story ? { story: entry.story } : {}),
      ...(entry.specs ? { specs: entry.specs } : {}),
      ...(entry.channels ? { channels: entry.channels } : {}),
    };
  }

  if (ch === 'intel' || ch === 'startup') {
    const miss = missing(entry, ['title', 'lead', 'content', 'insight', 'source']);
    if (miss.length) throw new Error(`文章缺字段：${miss.join(', ')}`);

    const body = mdToBody(entry.content);
    if (!body.length) throw new Error('正文为空');

    const vs = Array.isArray(entry.verifiedSources) ? entry.verifiedSources.filter(Boolean) : [];
    const plainLen = body.map((b) => b.text).join('').length;

    if (ch === 'intel') {
      if (vs.length < 3) throw new Error(`情报来源仅 ${vs.length} 条，要求至少 3 条`);
      if (plainLen < 600) throw new Error(`正文仅 ${plainLen} 字，不足 700 字门槛`);
    } else {
      const miss2 = missing(entry, ['founded', 'location', 'customerType', 'stage']);
      if (miss2.length) throw new Error(`初创四格事实缺：${miss2.join(', ')}`);
      if (vs.length < 2) throw new Error(`初创来源仅 ${vs.length} 条，要求至少 2 条`);
      if (plainLen < 400) throw new Error(`正文仅 ${plainLen} 字，过短`);
    }

    const occurredAt = entry.occurredAt || nowISO();
    const item = {
      id,
      channel: ch,
      occurredAt,
      displayDate: String(occurredAt).slice(0, 10),
      source: entry.source,
      sourceUrl: entry.sourceUrl,
      locales: {
        zh: { title: entry.title, lead: entry.lead, body, insight: entry.insight },
      },
      image,
      imageStatus: 'real',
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

  const raw = await fsp.readFile(RUNTIME, 'utf8');
  const rt = JSON.parse(raw);
  rt.cards = Array.isArray(rt.cards) ? rt.cards : [];
  rt.articles = Array.isArray(rt.articles) ? rt.articles : [];

  const seenIds = new Set([...rt.cards, ...rt.articles].map((x) => x && x.id).filter(Boolean));
  const seenUrls = new Set([...rt.cards, ...rt.articles].map((x) => x && x.sourceUrl).filter(Boolean));

  for (const file of files.sort()) {
    const p = path.join(INBOX, file);
    let entry;
    try {
      entry = JSON.parse(await fsp.readFile(p, 'utf8'));
    } catch (e) {
      rejected.push({ file, reason: `JSON 解析失败：${e.message}` });
      continue;
    }

    // 探针只验证写入通道，不参与发布，也不占用拒绝队列
    if (entry.channel === 'probe') {
      skipped.push(file);
      continue;
    }

    // story：不新增卡，只给已有卡补故事章节 / 规格 / 价格
    if (entry.channel === 'story') {
      const target = rt.cards.find((c) => c && c.id === entry.id);
      if (!target) {
        rejected.push({ file, reason: `story 目标卡不存在：${entry.id}` });
        console.log(`REJ  ${file} :: story 目标卡不存在`);
        continue;
      }
      const patch = {};
      for (const key of ['story', 'specs', 'channels', 'price', 'gist']) {
        if (entry[key] !== undefined && entry[key] !== null) patch[key] = entry[key];
      }
      if (!Object.keys(patch).length) {
        rejected.push({ file, reason: 'story 条目没有任何可写字段' });
        console.log(`REJ  ${file} :: 无可写字段`);
        continue;
      }
      accepted.push({ file, kind: 'story', id: entry.id, patch });
      console.log(`OK   ${file} -> patch ${entry.id} (${Object.keys(patch).join('/')})`);
      continue;
    }

    try {
      if (entry.channel === 'product') {
        await approvedProduct(process.cwd(), entry, today());
        if (alreadyReleased(rt, entry.id, entry.sourceUrl) || seenIds.has(entry.id) || seenUrls.has(entry.sourceUrl))
          throw new Error('已存在相同产品编号或来源，不重复写入');
      }
      const item = await build(entry);
      if (seenIds.has(item.id)) throw new Error(`id 重复：${item.id}`);
      if (item.sourceUrl && seenUrls.has(item.sourceUrl)) throw new Error(`sourceUrl 重复：${item.sourceUrl}`);
      accepted.push({ file, item });
      seenIds.add(item.id);
      if (item.sourceUrl) seenUrls.add(item.sourceUrl);
      console.log(`OK   ${file} -> ${item.id}`);
    } catch (e) {
      rejected.push({ file, reason: e.message });
      console.log(`REJ  ${file} :: ${e.message}`);
    }
  }

  if (!accepted.length) {
    console.log('本轮 0 条通过，不写库');
    await fsp.writeFile(
      REPORT,
      JSON.stringify({ at: nowISO(), accepted: 0, rejected: rejected.length, skipped: skipped.length, rejectedDetail: rejected }, null, 2),
    );
    return;
  }

  // 备份
  await fsp.mkdir(BACKUP_DIR, { recursive: true });
  await fsp.copyFile(RUNTIME, path.join(BACKUP_DIR, `${today()}-editorial-runtime.json`));

  // 先给已有卡打 story / specs / price 补丁，再前置新卡
  const storyPatches = accepted.filter((a) => a.kind === 'story');
  for (const sp of storyPatches) {
    const target = rt.cards.find((c) => c && c.id === sp.id);
    if (target) Object.assign(target, sp.patch);
  }

  const newCards = accepted.filter((a) => a.item && a.item.kind === 'product').map((a) => a.item);
  const newArticles = accepted.filter((a) => a.item && a.item.kind !== 'product').map((a) => a.item);

  rt.cards = [...newCards, ...rt.cards];
  rt.articles = [...newArticles, ...rt.articles];

  const out = JSON.stringify(rt, null, 2);
  JSON.parse(out); // 自校验：解析不过就不写盘

  const tmpOut = `${RUNTIME}.tmp`;
  await fsp.writeFile(tmpOut, out, 'utf8');
  await fsp.rename(tmpOut, RUNTIME);

  // 归档已处理的 inbox 文件
  const doneDir = path.join(DONE_DIR, today().slice(0, 7));
  await fsp.mkdir(doneDir, { recursive: true });
  for (const a of accepted) {
    await fsp.rename(path.join(INBOX, a.file), path.join(doneDir, a.file));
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
    rejectedDetail: rejected,
    totals: { cards: rt.cards.length, articles: rt.articles.length, classics: (rt.classics || []).length },
  };
  await fsp.writeFile(REPORT, JSON.stringify(report, null, 2));

  console.log(
    `\n合并完成：产品 ${newCards.length} 条 / 文章 ${newArticles.length} 条 / 故事补丁 ${storyPatches.length} 条 / 拒绝 ${rejected.length} 条 / 探针跳过 ${skipped.length} 条` +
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
