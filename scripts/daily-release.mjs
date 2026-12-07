#!/usr/bin/env node
/**
 * 日批发布：比对主库与线上，决定是否触发一次部署，并轮询确认线上已跟上。
 *
 * 只在 GitHub Actions 里跑。两种模式：
 *   --plan  出决策：no-change / wait-only / trigger（method = hook | push）
 *   --wait  轮询线上直到与主库一致，或超时；并把回执写进 data/review/daily/<日期>.json
 *
 * 规矩：
 *   一天最多触发一次。当天已触发过就只等待，不再触发（防止失败反复重试把额度烧完）。
 *   回执的提交消息带 [skip netlify]；触发部署的那次提交不带。
 */

import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

const APP = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
const RUNTIME = path.join(APP, 'public', 'editorial-runtime.json');
const LIVE = 'https://aivablue.netlify.app/editorial-runtime.json';
const RECEIPT_DIR = 'data/review/daily';

const mode = process.argv[2] || '--plan';

function beijingNow() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().replace('Z', '+08:00');
}
function beijingDate() {
  return beijingNow().slice(0, 10);
}

/** 只比对「读者能看到什么」：卡、文章、经典的 id 集合与正文有无 */
function summarize(rt) {
  const idsOf = (arr) => (Array.isArray(arr) ? arr : []).map((x) => (x && x.id) || '').filter(Boolean).sort();
  const classics = (Array.isArray(rt.classics) ? rt.classics : [])
    .filter((c) => c && c.id)
    .map((c) => `${c.id}:${c.story ? 's' : ''}${Array.isArray(c.specs) && c.specs.length ? 'p' : ''}`)
    .sort();
  const body = { cards: idsOf(rt.cards), articles: idsOf(rt.articles), classics };
  return {
    counts: { cards: body.cards.length, articles: body.articles.length, classics: body.classics.length },
    fp: createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0, 12),
  };
}

async function readLocal() {
  return summarize(JSON.parse(await fsp.readFile(RUNTIME, 'utf8')));
}

async function readLive() {
  const res = await fetch(`${LIVE}?t=${Date.now()}`, {
    headers: { 'cache-control': 'no-cache', pragma: 'no-cache' },
  });
  if (!res.ok) throw new Error(`线上运行库 HTTP ${res.status}`);
  return summarize(await res.json());
}

async function readReceipt(date) {
  try {
    return JSON.parse(await fsp.readFile(path.join(RECEIPT_DIR, `${date}.json`), 'utf8'));
  } catch {
    return null;
  }
}

async function writeReceipt(date, data) {
  await fsp.mkdir(RECEIPT_DIR, { recursive: true });
  await fsp.writeFile(path.join(RECEIPT_DIR, `${date}.json`), JSON.stringify(data, null, 2) + '\n');
}

function emit(kv) {
  const lines = Object.entries(kv).map(([k, v]) => `${k}=${v}`).join('\n');
  process.stdout.write(lines + '\n');
  if (process.env.GITHUB_OUTPUT) {
    return fsp.appendFile(process.env.GITHUB_OUTPUT, lines + '\n');
  }
}

async function plan() {
  const date = beijingDate();
  const local = await readLocal();
  const live = await readLive();
  const receipt = (await readReceipt(date)) || { date, runs: [] };

  const hookConfigured = Boolean(process.env.NETLIFY_BUILD_HOOK);
  const same = local.fp === live.fp;
  const triggeredToday = receipt.runs.some((r) => r.action === 'trigger');

  let action = 'skip';
  let method = 'none';
  let reason = '';
  if (same) {
    action = 'no-change';
    reason = '线上与主库一致，今天不需要发布';
  } else if (triggeredToday) {
    action = 'wait-only';
    reason = '今天已经触发过一次部署，本轮只核对结果，不再触发';
  } else {
    action = 'trigger';
    method = process.env.NETLIFY_BUILD_HOOK ? 'hook' : 'push';
    reason = method === 'hook' ? '触发 Netlify Build Hook' : '未配置 Hook，用一次不带 skip 的提交触发部署';
  }

  receipt.main = { counts: local.counts, fp: local.fp };
  receipt.mainSha = process.env.GITHUB_SHA || receipt.mainSha || '';
  receipt.runs = receipt.runs || [];
  receipt.runs.push({
    at: beijingNow(),
    stage: 'plan',
    action,
    method,
    reason,
    hookConfigured,
    live: live.counts,
    liveFp: live.fp,
  });
  await writeReceipt(date, receipt);

  console.log(`主库 ${JSON.stringify(local.counts)} fp=${local.fp}`);
  console.log(`线上 ${JSON.stringify(live.counts)} fp=${live.fp}`);
  console.log(`Hook 已配置：${hookConfigured ? 'yes' : 'no'}`);
  console.log(`决定 ${action} / ${method} —— ${reason}`);
  await emit({ action, method, same, date, hookConfigured });
}

async function waitForLive() {
  const date = beijingDate();
  const local = await readLocal();
  const before = await readLive();
  const started = Date.now();
  const limitMs = Number(process.env.WAIT_MINUTES || 20) * 60 * 1000;

  let after = before;
  let ok = before.fp === local.fp;
  let lastErr = '';

  while (!ok && Date.now() - started < limitMs) {
    await new Promise((r) => setTimeout(r, 30000));
    try {
      after = await readLive();
      ok = after.fp === local.fp;
      console.log(`${beijingNow()} 线上 ${JSON.stringify(after.counts)} fp=${after.fp}${ok ? ' ← 一致' : ''}`);
    } catch (e) {
      lastErr = String(e.message || e);
      console.log(`${beijingNow()} 读取失败：${lastErr}`);
    }
  }

  const seconds = Math.round((Date.now() - started) / 1000);
  const receipt = (await readReceipt(date)) || { date, runs: [] };
  receipt.runs.push({
    at: beijingNow(),
    stage: 'verify',
    before: before.counts,
    after: after.counts,
    main: local.counts,
    match: ok,
    seconds,
    error: ok ? '' : lastErr,
  });
  if (ok) {
    receipt.lastRelease = { at: beijingNow(), fp: local.fp, counts: local.counts };
  }
  await writeReceipt(date, receipt);

  console.log('');
  console.log(`结果 ${ok ? '线上已跟上主库' : '超时，线上还没跟上'}（${seconds}s）`);
  console.log(`  主库 ${JSON.stringify(local.counts)}`);
  console.log(`  线上 ${JSON.stringify(after.counts)}`);
  await emit({ match: ok, seconds });
  if (!ok) process.exitCode = 1;
}

async function main() {
  if (mode === '--plan') return plan();
  if (mode === '--wait') return waitForLive();
  console.error('用法：node scripts/daily-release.mjs --plan | --wait');
  process.exit(2);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
