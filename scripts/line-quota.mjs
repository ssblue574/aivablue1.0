#!/usr/bin/env node
/**
 * 五条线日报按真实新增计数，参考数量只用于选题排序。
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

const day = process.argv.slice(2).find(x=>!x.startsWith('--')) ?? today();
if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || new Date(day).toISOString().slice(0,10)!==day) throw Error('日期无效');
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

// The filename can be a historical event date. Count only newly admitted ids,
// never updates, submissions, the second copy in classics or old undated records.
const counted = new Set();
// Transition day only: the two pre-migration admissions were verified by
// comparing the last main before midnight with the cutover commit.
const prior = await fs.readFile(path.join('data','review','admissions',day+'.json'),'utf8')
  .then(JSON.parse).catch(e=>{if(e.code==='ENOENT') return null; throw e;});
if (prior && (prior.day!==day || !Array.isArray(prior.ids) ||
    ![prior.before,prior.through].every(sha=>/^[0-9a-f]{40}$/.test(sha)))) throw Error('入库日补录凭据不完整');
const beforeCutover = new Set(prior?.ids ?? []);
const supplementary = { flash:0, startup:0 };
for (const card of [...rt.cards,...rt.articles,...(rt.classics??[])]) {
  if (!card.id || counted.has(card.id)) continue;
  if (card.admittedOn ? card.admittedOn!==day : !beforeCutover.has(card.id)) continue;
  counted.add(card.id);
  if (card.kind==='flash') { supplementary.flash++; continue; }
  if (card.channel==='startup') { supplementary.startup++; continue; }
  const line = card.kind==='classic' ? '精选' : card.kind==='product' ? card.line : '资讯';
  if (!Object.hasOwn(seen,line)) { guess.push(card.id); continue; }
  seen[line].in++;
}

async function readDraft(file) {
  // A malformed file belongs in quarantine. It must not stop the count or
  // prevent the gate from inspecting the other files in this batch.
  try { return JSON.parse(await fs.readFile(file,'utf8')) ?? {}; }
  catch(e) { if (e instanceof SyntaxError) return {}; throw e; }
}
for (const name of await ls(INBOX)) {
  const entry = await readDraft(path.join(INBOX, name));
  if (['story','flash','startup'].includes(entry.channel) || counted.has(entry.id)) continue;
  const { line, sure } = lineOf(entry);
  if (!seen[line]) continue;
  seen[line].inbox += 1;
  if (!sure) guess.push(`${line}←${name}`);
}

for (const name of await ls(path.join(INBOX, 'rejected'))) {
  const entry = await readDraft(path.join(INBOX, 'rejected', name));
  if (['story','flash','startup'].includes(entry.channel) || counted.has(entry.id)) continue;
  const { line, sure } = lineOf(entry);
  if (!seen[line]) continue;
  seen[line].rejected += 1;
  if (!sure) guess.push(`${line}←rejected/${name}`);
}

for (const [line,target] of targets) seen[line].gap = Math.max(0,target-seen[line].in);
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({day,lines:seen,supplementary,review:guess,ids:[...counted],basis:prior?'admittedOn + verified main diff':'admittedOn'}));
  process.exit(0);
}
console.log(`五条线 ${day}（按入库日和有据可查的改版前新增统计，快讯 ${supplementary.flash}、初创 ${supplementary.startup} 另计）`);
for (const [line] of targets) {
  const s = seen[line];
  console.log(`${line.padEnd(4, '　')} 入库 ${String(s.in).padStart(2)} | 待审 ${String(s.inbox).padStart(2)} | 已退 ${String(s.rejected).padStart(2)}`);
}
const total = Object.values(seen).reduce((a, s) => a + s.in, 0);
console.log(`五线合计入库 ${total} 条`);
if (guess.length) console.log('归属需核对：'+guess.join('、'));
