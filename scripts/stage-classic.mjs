#!/usr/bin/env node
/**
 * 经典回顾候选稿「送审」：只入箱，不写任何审批。
 *
 * 用法：node scripts/stage-classic.mjs path/to/候选稿.json
 *
 * 做的事：
 *   1. 用真实运行库跑结构校验（目标 id 是否在库、必填字段、图是否合规）——
 *      审批这一关用内存里的临时记录代为放行，只为把结构检查跑完，不落盘
 *   2. 稿子原样拷进 data/inbox/，文件名 {YYYY-MM-DD}-{id}.json
 *   3. 打印回执：哈希、落点、以及「未批准」
 *
 * 不写 data/review/approvals.json。批准走 scripts/approve-classic.mjs，必须由人执行。
 * 入箱会触发 merge-inbox 自动合并（提交带 [skip netlify]，合并进运行库但不部署）。
 */

import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { validateInbox } from './inbox-validation.mjs';

const APP = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
const RUNTIME = path.join(APP, 'public', 'editorial-runtime.json');
const PUBLIC_DIR = path.join(APP, 'public');
const INBOX = 'data/inbox';

const pad = (n) => String(n).padStart(2, '0');

function today() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

async function main() {
  const src = process.argv[2];
  if (!src) {
    console.error('用法：node scripts/stage-classic.mjs path/to/候选稿.json');
    process.exit(2);
  }
  const raw = await fsp.readFile(src, 'utf8');
  let entry;
  try {
    entry = JSON.parse(raw);
  } catch (e) {
    console.error(`候选稿不是合法 JSON：${e.message}`);
    process.exit(2);
  }
  if (entry.channel !== 'classic') {
    console.error(`这份稿子的 channel 是 ${entry.channel ?? '空'}，本脚本只送 classic`);
    process.exit(2);
  }
  if (!entry.reviewVersion) {
    console.error('候选稿缺少 reviewVersion（例如 "v1"），无法对应审批');
    process.exit(2);
  }

  const sha = createHash('sha256').update(raw).digest('hex');
  const dest = path.join(INBOX, `${today()}-${entry.id}.json`);
  const existing = await fsp.readFile(dest, 'utf8').catch(() => null);
  if (existing !== null && existing !== raw) {
    console.error(`inbox 里已有同一天的 ${path.basename(dest)} 且内容不同，请先处理那份：${dest}`);
    process.exit(1);
  }

  const runtime = JSON.parse(await fsp.readFile(RUNTIME, 'utf8'));
  const cards = Array.isArray(runtime.cards) ? runtime.cards : [];
  const classics = Array.isArray(runtime.classics) ? runtime.classics : [];
  const target = classics.find((c) => c && c.id === entry.id)
    || cards.find((c) => c && c.id === entry.id && c.kind === 'classic')
    || null;
  const seenIds = new Set([...cards, ...(runtime.articles ?? [])].map((x) => x && x.id).filter(Boolean));
  const seenUrls = new Set();
  for (const item of [...cards, ...(runtime.articles ?? [])]) {
    if (item && typeof item.sourceUrl === 'string') seenUrls.add(item.sourceUrl);
  }

  // 只为跑完结构校验：临时记录放行审批关，绝不写盘
  const dryRunApproval = [{ id: entry.id, version: entry.reviewVersion, candidateSha256: sha, approvedBy: 'dry-run', approvedAt: 'dry-run' }];
  try {
    await validateInbox(entry, { raw, publicDir: PUBLIC_DIR, approvals: dryRunApproval, seenIds, seenUrls, target });
  } catch (e) {
    console.error(`结构校验未通过，未入箱：${e.message}`);
    process.exit(1);
  }

  if (existing === null) await fsp.writeFile(dest, raw);

  console.log('\n已送审入箱（未批准、未发布；入箱后会被自动合并进运行库，但不触发部署）');
  console.log(`  id        ${entry.id}`);
  console.log(`  版本      ${entry.reviewVersion}`);
  console.log(`  哈希      ${sha}`);
  console.log(`  稿件      ${dest}`);
  console.log(`  运行库    目标 ${target ? '已找到' : '缺失'}：cards ${cards.length} / classics ${classics.length}（未改动）`);
  console.log('  审批      data/review/approvals.json 未改动');
  console.log(`\n人工批准：node scripts/approve-classic.mjs ${dest} --sha ${sha.slice(0, 10)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
