#!/usr/bin/env node
/**
 * 把一份 classic（经典回顾）候选稿送审入箱。
 *
 * 用法：node scripts/stage-classic.mjs path/to/候选稿.json
 *
 * 做四件事：
 *   1. 用真实运行库跑一遍校验（目标 id 是否在库、必填字段、图是否合规）
 *   2. 算出稿子的 sha256，写进 data/review/approvals.json（approvedBy 固定 ssblue574）
 *   3. 把稿子原样拷进 data/inbox/，文件名 {YYYY-MM-DD}-{id}.json
 *   4. 打印回执：id / 版本 / 哈希 / 落点 / 下一步
 *
 * 只做“入箱”，不写运行库、不触发部署。入库由 merge-inbox 工作流完成（带 [skip netlify]）。
 */

import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { validateInbox } from './inbox-validation.mjs';

const APP = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
const RUNTIME = path.join(APP, 'public', 'editorial-runtime.json');
const PUBLIC_DIR = path.join(APP, 'public');
const INBOX = 'data/inbox';
const APPROVALS = 'data/review/approvals.json';
const APPROVER = 'ssblue574';

const pad = (n) => String(n).padStart(2, '0');

function today() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function nowISO() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.toISOString().replace('Z', '+08:00');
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
    console.error('候选稿缺少 reviewVersion（例如 "v1"），无法记录审批');
    process.exit(2);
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
    if (!item) continue;
    if (typeof item.sourceUrl === 'string') seenUrls.add(item.sourceUrl);
  }

  const sha = createHash('sha256').update(raw).digest('hex');
  const approvals = await fsp.readFile(APPROVALS, 'utf8').then(JSON.parse).catch(() => []);
  const list = Array.isArray(approvals) ? approvals : [];
  const record = {
    id: entry.id,
    version: entry.reviewVersion,
    candidateSha256: sha,
    approvedBy: APPROVER,
    approvedAt: nowISO(),
  };
  const next = [...list.filter((a) => !(a && a.id === entry.id && a.version === entry.reviewVersion)), record];

  // 审批记录先只在内存里挂上，校验全过才落盘：校验失败一个字节都不写
  try {
    await validateInbox(entry, { raw, publicDir: PUBLIC_DIR, approvals: next, seenIds, seenUrls, target });
  } catch (e) {
    console.error(`校验未通过，未入箱：${e.message}`);
    process.exit(1);
  }

  await fsp.writeFile(APPROVALS, JSON.stringify(next, null, 2) + '\n');

  const file = path.join(INBOX, `${today()}-${entry.id}.json`);
  await fsp.writeFile(file, raw);

  console.log('\n已入箱（未入库、未发布）');
  console.log(`  id        ${entry.id}`);
  console.log(`  版本      ${entry.reviewVersion}`);
  console.log(`  哈希      ${sha}`);
  console.log(`  稿件      ${file}`);
  console.log(`  审批      ${APPROVALS}（approvedBy ${APPROVER}）`);
  console.log(`  运行库    目标 ${target ? '已找到' : '缺失'}：cards ${cards.length} / classics ${classics.length}（未改动）`);
  console.log('\n下一步：提交这两个文件即可触发合并（合并提交带 [skip netlify]，不部署）');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
