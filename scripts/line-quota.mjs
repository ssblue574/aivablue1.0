#!/usr/bin/env node
/**
 * 五条线日报：每条线每天该出 10 张，现在入库几张、待审几张、被退几张。
 * 用法：node scripts/line-quota.mjs [YYYY-MM-DD]（默认北京今天）
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const APP = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
const RUNTIME = path.join(APP, 'public', 'editorial-runtime.json');
const INBOX = 'data/inbox';
const CONFIG = 'data/config/capacity.json';

const pad = (n) => String(n).padStart(2, '0');
const today = () => {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

/** 卡自己写了 line 就用它；没写的按市场兜底归类，并在末尾注明 */
const lineOf = (entry) => {
  if (entry?.line) return { line: entry.line, sure: true };
  if (entry?.kind === 'classic') return { line: '精选', sure: true };
  if (entry?.kind === 'product') {
    return /^中国/.test(String(entry.market ?? ''))
      ? { line: '国货自有', sure: false }
      : { line: '海外品牌', sure: false };
  }
  if (entry?.kind === 'catalog') return { line: '科技', sure: false };
  if (['flash', 'headline'].includes(entry?.kind) || ['intel', 'startup'].includes(entry?.channel)) {
    return { line: '资讯', sure: true };
  }
  return { line: '科技', sure: false };
};

const day = process.argv[2] ?? today();
const cfg = JSON.parse(await fs.readFile(CONFIG, 'utf8'));
const rt = JSON.parse(await fs.readFile(RUNTIME, 'utf8'));
const targets = Object.entries(cfg.lines ?? {});
const seen = Object.fromEntries(targets.map(([k]) => [k, { in: 0, inbox: 0, rejected: 0 }]));
const guess = [];


const ls = async (dir) => {
  try {
    return (await fs.readdir(dir)).filter((n) => n.startsWith(day) && n.endsWith('.json'));
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
};

const doneDir = path.join(INBOX, 'done', day.slice(0, 7));
for (const name of await ls(doneDir)) {
  const entry = JSON.parse(await fs.readFile(path.join(doneDir, name), 'utf8').catch(() => '{}'));
  const card = { ...entry, ...(rt.cards ?? []).find((c) => c?.id === entry.id) };
  const { line, sure } = lineOf(card);
  if (!seen[line]) continue;
  seen[line].in += 1;
  if (!sure) guess.push(`${line}←${name}`);
}

for (const name of await ls(INBOX)) {
  const entry = JSON.parse(await fs.readFile(path.join(INBOX, name), 'utf8').catch(() => '{}'));
  const { line, sure } = lineOf(entry);
  if (!seen[line]) continue;
  seen[line].inbox += 1;
  if (!sure) guess.push(`${line}←${name}`);
}

for (const name of await ls(path.join(INBOX, 'rejected'))) {
  const entry = JSON.parse(await fs.readFile(path.join(INBOX, 'rejected', name), 'utf8').catch(() => '{}'));
  const { line, sure } = lineOf(entry);
  if (!seen[line]) continue;
  seen[line].rejected += 1;
  if (!sure) guess.push(`${line}←rejected/${name}`);
}

console.log(`五条线 ${day}（每线目标 ${targets.map(([, v]) => v).join('/')} 张）`);
for (const [line, target] of targets) {
  const s = seen[line];
  const gap = Math.max(0, target - s.in);
  console.log(`${line.padEnd(4, '　')} 目标 ${String(target).padStart(2)} | 入库 ${String(s.in).padStart(2)} | 待审 ${String(s.inbox).padStart(2)} | 已退 ${String(s.rejected).padStart(2)} | 缺口 ${String(gap).padStart(2)}`);
}
const total = Object.values(seen).reduce((a, s) => a + s.in, 0);
console.log(`合计入库 ${total} 张（目标 ${targets.reduce((a, [, v]) => a + v, 0)}）`);
if (guess.length) console.log(`按市场兜底归类的 ${guess.length} 条：${guess.slice(0, 20).join('、')}${guess.length > 20 ? ' …' : ''}`);
