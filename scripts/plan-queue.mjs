#!/usr/bin/env node
/**
 * 选题打分：把 data/queue/candidates/ 的候选过一遍硬条件，按容量配额吐出当天计划。
 *
 * 用法：node scripts/plan-queue.mjs [--date 2026-12-07] [--dry]
 *
 * 只做规则，不做创作判断：
 *   - 时间窗（config.limits.maxAgeDays）
 *   - 来源条数（config.limits.minSources）
 *   - 是否已在运行库（按 id）
 *   - 中国占比不超 config.limits.maxChinaShare
 *   - 按配额取分数最高的若干条
 *
 * 产出 data/queue/plan/<日期>-plan.json；写作线只认里面的 selected。
 */

import fsp from 'node:fs/promises';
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
  for (const name of files.filter((n) => n.endsWith('.json')).sort()) {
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
  if (!item.id || typeof item.id !== 'string') return { ok: false, reason: '缺 id' };
  if (!channel) return { ok: false, reason: `channel 不认识：${item.channel}` };
  if (known.has(item.id)) return { ok: false, reason: '运行库已有该 id（补内容请带 reviewVersion 走 inbox）' };
  if (seen.has(item.id)) return { ok: false, reason: '本批重复' };
  if (!item.occurredAt || !/^\d{4}-\d{2}-\d{2}$/.test(String(item.occurredAt))) return { ok: false, reason: '缺 occurredAt' };
  const age = daysBetween(item.occurredAt, today);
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

  const sources = Array.isArray(item.sources) ? item.sources.filter((s) => typeof s === 'string' && /^https?:\/\//.test(s)) : [];
  const uniq = [...new Set(sources.map((s) => s.replace(/[#?].*$/, '')))];
  const need = config.limits.minSources[channel] ?? 2;
  const officialSingle = (item.official === true || item.singleSourceOk === true) && uniq.length >= 1;
  if (uniq.length < need && !officialSingle) return { ok: false, reason: `来源 ${uniq.length} 条（需 ${need}）` };

  const hasImage = typeof item.imageSourceUrl === 'string' && /^https:\/\//.test(item.imageSourceUrl);
  const freshness = channel === 'classic' ? 1 : Math.max(0, 2 - age);
  const launch = /\b(?:launch|introduc|unveil|announc|debut|now available|releas)/i.test(String(item.title ?? '')) ? 1 : 0;
  const score = uniq.length * 2 + (hasImage ? 1 : 0) + freshness + launch;
  const why = `${uniq.length} 源可读${hasImage ? '、有官方图' : '、无图' }、${age} 天前`;
  return { ok: true, channel, score, why, sources: uniq.length, hasImage, china: CHINA.test(String(item.market ?? '')) };
}

async function main() {
  const today = arg('--date', dateOf(0));
  const dry = process.argv.includes('--dry');
  const config = JSON.parse(await fsp.readFile(CONFIG, 'utf8'));
  const runtime = JSON.parse(await fsp.readFile(path.join(await publicRoot(), 'editorial-runtime.json'), 'utf8'));
  const known = new Set(['cards', 'articles', 'classics'].flatMap((g) => (runtime[g] ?? []).map((x) => x?.id)).filter(Boolean));

  const pool = await loadCandidates();
  const seen = new Set();
  const pass = [];
  const rejected = [];
  for (const item of pool) {
    const verdict = judge(item, { config, known, today, seen });
    if (verdict.ok) {
      seen.add(item.id);
      pass.push({ ...item, ...verdict, sourceUrls: item.sources });
    } else {
      rejected.push({ id: item.id ?? item.file, channel: item.channel ?? null, reason: verdict.reason });
    }
  }

  const quota = { ...config.daily };
  const selected = [];
  const dropped = [];
  const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return '?'; }; };
  const perHostMax = Math.max(1, Number(config.limits.perHostMax ?? 5));
  for (const channel of CHANNELS) {
    const room = Math.max(0, Math.floor(quota[channel] ?? 0));
    if (!room) continue;
    // 同一家源最多占 perHostMax 条，避免一个站把整条线包了（太小会把整条线锁死在 来源家数×上限）
    const perHost = {};
    for (const x of pass.filter((y) => y.channel === channel).sort((a, b) => b.score - a.score)) {
      if (perHost._n >= room) {
        dropped.push({ id: x.id, channel, reason: `${channel} 线当日配额 ${room} 条已满` });
        continue;
      }
      const h = hostOf(x.sourceUrls?.[0] ?? '');
      // 产品线本质是单一厂商目录（一家官网几十个机型），同源上限对它不适用
      const hostCap = channel === 'product' ? room : perHostMax;
      if ((perHost[h] ?? 0) >= hostCap) {
        dropped.push({ id: x.id, channel, reason: `同源上限（${h} 已占 ${perHostMax} 条）` });
        continue;
      }
      perHost[h] = (perHost[h] ?? 0) + 1;
      perHost._n = (perHost._n ?? 0) + 1;
      selected.push(x);
    }
  }

  // 中国占比：超了就按分数从低砍
  const cap = Number(config.limits.maxChinaShare ?? 0.4);
  // 产品线就是国货自有目录，不参与「中国占比」配额（否则 30 张产品会被 40% 上限砍到个位数）
  let china = selected.filter((x) => x.china && x.channel !== 'product').length;
  const chinaDenom = selected.filter((x) => x.channel !== 'product').length;
  while (chinaDenom && china / chinaDenom > cap) {
    const victim = selected.filter((x) => x.china && x.channel !== 'product').sort((a, b) => a.score - b.score)[0];
    if (!victim) break;
    selected.splice(selected.indexOf(victim), 1);
    rejected.push({ id: victim.id, channel: victim.channel, reason: `中国占比超过 ${Math.round(cap * 100)}%，让位` });
    china -= 1;
  }

  // 被配额/同源上限挡下的候选，如实记账：以前这些条目在计划里没有痕迹，
  // 只剩同日重复副本被标成「本批重复」，看起来像池子里全是重复稿。
  for (const d of dropped) {
    if (!rejected.some((r) => r.id === d.id && r.reason === d.reason)) rejected.push(d);
  }

  const plan = {
    date: today,
    generatedAt: new Date(Date.now() + 8 * 3600 * 1000).toISOString().replace('Z', '+08:00'),
    quota,
    pool: pool.length,
    selected: selected.map((x) => ({
      id: x.id, channel: x.channel, score: x.score, why: x.why, market: x.market ?? null, file: x.file,
      // 写稿方直接按计划写，不用再回候选文件里翻：标题、首源链接、单源放行标记、首源正文摘要都给到
      title: x.title ?? null,
      sourceUrl: x.sourceUrl ?? (Array.isArray(x.sources) ? x.sources[0] : null),
      official: x.official === true,
      singleSourceOk: x.singleSourceOk === true,
      excerpt: typeof x.excerpt === 'string' && x.excerpt ? x.excerpt.slice(0, 1200) : null,
    })),
    rejected,
  };

  if (!dry) {
    await fsp.mkdir(PLANS, { recursive: true });
    await fsp.writeFile(path.join(PLANS, `${today}-plan.json`), JSON.stringify(plan, null, 2) + '\n');
  }

  console.log(`候选 ${pool.length} 条 → 选 ${selected.length} 条，拒 ${rejected.length} 条${dry ? '［试跑］' : ''}`);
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
