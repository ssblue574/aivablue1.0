#!/usr/bin/env node
/**
 * 日批发布：北京时间当天最多两次上线，且待上线件数需达到门槛（默认 6 件）。
 * --plan  写决策；--wait  检查读者实际看到的版本；--check-receipt  缺回执时失败。
 * action: trigger 必须由工作流先持久化再发请求，未知结果不重复触发。
 * 额度按当日回执里的 fire 记录和观测到的正式部署取大值；检查本身不花额度。
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const APP = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
export const RUNTIME = path.join(APP, 'public', 'editorial-runtime.json');
const LIVE = 'https://aivablue.netlify.app/editorial-runtime.json';
const NETLIFY_SITE_ID = 'a8ccd269-2e61-4be2-8a8d-3de338985b56';
const RECEIPT_DIR = 'data/review/daily';
const SLOTS = { '0 3 * * *': 'cron-03', '0 13 * * *': 'cron-13', '0 19 * * *': 'cron-19' };

export function beijingNow(now = Date.now()) {
  return new Date(now + 8 * 3600 * 1000).toISOString().replace('Z', '+08:00');
}

export function runContext(env = process.env, now = Date.now()) {
  const date = env.RELEASE_DATE || beijingNow(now).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date) throw new Error('非法的北京时间日期');
  const schedule = (env.RELEASE_SCHEDULE || '').trim().replace(/\s+/g, ' ');
  if (schedule && !Object.hasOwn(SLOTS, schedule)) throw new Error('未知日批时段');
  return {
    date, slot: schedule ? SLOTS[schedule] : 'manual',
    runId: env.GITHUB_RUN_ID || '', attempt: env.GITHUB_RUN_ATTEMPT || '',
    mainSha: env.RELEASE_MAIN_SHA || env.GITHUB_SHA || '',
    verifyOnly: env.RELEASE_VERIFY_ONLY === 'true',
    forcePublish: env.RELEASE_FORCE_PUBLISH === 'true',
  };
}

/** Sort object keys only; array order can change what readers see. */
function canonicalJson(value) {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalJson(value[key])]));
  }
  return value;
}

/** Compare complete reader-facing records, including updates which keep the same IDs. */
export function summarize(rt) {
  const collections = ['cards', 'articles', 'classics'];
  if (!rt || !collections.every((key) => Array.isArray(rt[key]))) {
    throw new Error('运行库缺少 cards、articles 或 classics');
  }
  const body = Object.fromEntries(collections.map((key) => [key, rt[key]]));
  return { counts: Object.fromEntries(collections.map((key) => [key, body[key].length])),
    fp: createHash('sha256').update(JSON.stringify(canonicalJson(body))).digest('hex').slice(0, 16) };
}
function receiptPath(date) {
  return path.join(RECEIPT_DIR, date + '.json');
}
/** Only provider-verified production publications, recorded separately from triggers. */
export function observedProductionDeploys(receipt, date) {
  if (receipt?.date !== date || !Array.isArray(receipt.observedProduction)) return [];
  return receipt.observedProduction.filter((r) => {
    if (r?.provider !== 'netlify' || r.siteId !== NETLIFY_SITE_ID || r.context !== 'production' ||
        r.state !== 'ready' || !/^[0-9a-f]{24}$/.test(r.deployId) || !/^[0-9a-f]{40}$/.test(r.commitRef) ||
        typeof r.publishedAt !== 'string' || !r.publishedAt.endsWith('Z')) return false;
    const at = Date.parse(r.publishedAt);
    return Number.isFinite(at) && beijingNow(at).slice(0, 10) === date;
  });
}
export function hasPlanningReceipt(receipt, context = {}) {
  if (!Array.isArray(receipt?.runs) || !(receipt.runs.some((r) => r.stage === 'plan') ||
      observedProductionDeploys(receipt, receipt.date).length)) return false;
  if (!context.runId) return true;
  return receipt.runs.some((r) => r.runId === context.runId && r.attempt === context.attempt);
}

async function readLocal() { return summarize(JSON.parse(await fsp.readFile(RUNTIME, 'utf8'))); }

async function readLive() {
  const res = await fetch(LIVE + '?t=' + Date.now(), {
    headers: { 'cache-control': 'no-cache', pragma: 'no-cache' }, signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error('线上运行库 HTTP ' + res.status);
  return summarize(await res.json());
}

async function readReceipt(date) {
  let data;
  try { data = await fsp.readFile(receiptPath(date), 'utf8'); }
  catch (err) { if (err.code === 'ENOENT') return null; throw err; }
  const receipt = JSON.parse(data);
  if (!receipt || receipt.date !== date || !Array.isArray(receipt.runs)) {
    throw new Error('回执日期或 runs 格式不正确：' + receiptPath(date));
  }
  return receipt;
}

async function writeReceipt(date, data) {
  await fsp.mkdir(RECEIPT_DIR, { recursive: true });
  const filename = receiptPath(date);
  const tmp = filename + '.' + process.pid + '.tmp';
  try {
    await fsp.writeFile(tmp, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
    await fsp.rename(tmp, filename);
  } catch (err) {
    await fsp.unlink(tmp).catch(() => {});
    throw err;
  }
}

async function emit(kv) {
  const lines = Object.entries(kv).map(([k, v]) => k + '=' + v).join('\n') + '\n';
  process.stdout.write(lines);
  if (process.env.GITHUB_OUTPUT) await fsp.appendFile(process.env.GITHUB_OUTPUT, lines);
}
function stamp(ctx) {
  return { at: beijingNow(), slot: ctx.slot, runId: ctx.runId, attempt: ctx.attempt };
}

/** 每天最多上线两次；额度按北京时间当日回执计，不跨日结转。 */
export const MAX_PUBLISHES_PER_DAY = 2;
/** 「大量内容待上线」门槛：净新增读者可见件数（卡 + 文 + 经典）。 */
export const MIN_PENDING_ITEMS = 6;

const PUBLISH_FIRE_ACTIONS = ['hook', 'push-fallback', 'dispatch-unknown'];

/** 当日已用掉几次发布额度：钩子触发记录与实际观测到的正式部署取大值，不重复计。 */
export function publishBudget(receipt, date) {
  const observed = observedProductionDeploys(receipt, date).length;
  const fires = (Array.isArray(receipt?.runs) ? receipt.runs : [])
    .filter((r) => r?.stage === 'fire' && PUBLISH_FIRE_ACTIONS.includes(r.action)).length;
  const used = Math.max(observed, fires);
  return { used, limit: MAX_PUBLISHES_PER_DAY, left: Math.max(0, MAX_PUBLISHES_PER_DAY - used) };
}

/** 主库相对线上净新增的读者可见件数；线上少于多的差额不计负。 */
export function pendingDelta(main, live) {
  const collections = ['cards', 'articles', 'classics'];
  const per = {};
  let total = 0;
  for (const key of collections) {
    const a = main?.[key];
    const b = live?.[key];
    per[key] = Number.isFinite(a) && Number.isFinite(b) ? a - b : null;
    if (per[key] > 0) total += per[key];
  }
  return { per, total };
}

export async function plan({
  ctx = runContext(), getLocal = readLocal, getLive = readLive,
  getReceipt = readReceipt, save = writeReceipt, output = emit,
  hookConfigured = Boolean(process.env.NETLIFY_BUILD_HOOK),
} = {}) {
  const receipt = (await getReceipt(ctx.date)) || { date: ctx.date, runs: [] };
  const budget = publishBudget(receipt, ctx.date);
  const observed = observedProductionDeploys(receipt, ctx.date);
  // 线上读不到不再算致命错误：能读就比对，读不到就按额度与已用次数判断。
  const [loc, remote] = await Promise.allSettled([getLocal(), getLive()]);
  if (loc.status === 'rejected') throw loc.reason;
  const local = loc.value;
  const live = remote.status === 'fulfilled' ? remote.value : null;
  const err = remote.status === 'rejected' ? String(remote.reason?.message || remote.reason) : '';
  const same = live ? local.fp === live.fp : null;
  const pending = live ? pendingDelta(local.counts, live.counts) : null;

  let action, method = 'none', reason;
  if (budget.left <= 0) {
    action = 'budget-exhausted';
    reason = `当日已发布 ${budget.used} 次，达到上限 ${budget.limit}，剩余时段只核对`;
  } else if (!live) {
    if (budget.used > 0) {
      action = 'hold-unreadable';
      reason = '线上运行库读不到，且当天已发过，先等下一个时段，避免重复消耗额度';
    } else if (ctx.verifyOnly) {
      action = 'verify-only'; reason = '手动只核对模式：线上不可读，不部署';
    } else {
      action = 'trigger'; method = hookConfigured ? 'hook' : 'push';
      reason = '线上运行库不可读（站点停摆或未发布），先发一次恢复可见性';
    }
  } else if (same === true) {
    action = 'no-change'; reason = '线上与主库一致，不消耗额度；后续槽位仍可重新判断';
  } else if (ctx.verifyOnly && !ctx.forcePublish) {
    action = 'verify-only'; reason = '手动只核对模式：发现差异但不部署';
  } else if (ctx.forcePublish) {
    action = 'trigger'; method = hookConfigured ? 'hook' : 'push';
    reason = '手动强制发布：跳过件数门槛，但仍受每日 ' + budget.limit + ' 次上限约束';
  } else if (pending && pending.total >= MIN_PENDING_ITEMS) {
    action = 'trigger'; method = hookConfigured ? 'hook' : 'push';
    reason = `待上线 ${pending.total} 件，达到门槛 ${MIN_PENDING_ITEMS} 件`;
  } else if (pending && pending.total === 0) {
    action = 'trigger'; method = hookConfigured ? 'hook' : 'push';
    reason = '件数未变但已有正文/图片修订，发一次让线上跟上';
  } else {
    action = 'hold-thin';
    reason = `待上线仅 ${pending?.total ?? 0} 件，未到 ${MIN_PENDING_ITEMS} 件门槛，攒够再发`;
  }

  receipt.main = { counts: local.counts, fp: local.fp };
  if (ctx.mainSha) receipt.mainSha = ctx.mainSha;
  receipt.runs.push({
    ...stamp(ctx), stage: action === 'verify-only' ? 'verify' : 'plan', action, method, reason,
    hookConfigured, budget, pending: pending?.per ?? null,
    live: live?.counts ?? null, liveFp: live?.fp ?? null, ...(err ? { error: err } : {}),
    ...(observed.length ? { observedDeployIds: observed.map(({ deployId }) => deployId) } : {}),
  });
  await save(ctx.date, receipt);
  console.log('决定 ' + action + ' / ' + method + ' / ' + ctx.slot + '：' + reason);
  const result = { action, method, same: same ?? 'unknown', date: ctx.date, slot: ctx.slot, hookConfigured,
    mainCounts: JSON.stringify(local?.counts ?? null), liveCounts: JSON.stringify(live?.counts ?? null),
    publishedToday: budget.used, publishLimit: budget.limit,
    pendingItems: pending ? pending.total : 'unknown' };
  await output(result);
  return result;
}

export async function checkReceipt({
  ctx = runContext(), getReceipt = readReceipt, baseOnly = false,
} = {}) {
  const receipt = await getReceipt(ctx.date);
  if (!hasPlanningReceipt(receipt, baseOnly ? {} : ctx)) {
    throw new Error('缺少当日有效 plan 或本次运行回执：' + receiptPath(ctx.date));
  }
  console.log('当日规划回执存在：' + receiptPath(ctx.date));
}

async function recordFire(action) {
  const ctx = runContext();
  if (!['hook', 'push-fallback', 'dispatch-unknown'].includes(action)) throw new Error('非法触发结果');
  const receipt = await readReceipt(ctx.date);
  if (!hasPlanningReceipt(receipt, ctx)) throw new Error('未记规划回执，禁止写触发结果');
  receipt.runs.push({ ...stamp(ctx), stage: 'fire', action });
  await writeReceipt(ctx.date, receipt);
}

async function waitForLive() {
  const ctx = runContext();
  const local = await readLocal();
  const started = Date.now();
  const limitMs = Number(process.env.WAIT_MINUTES || 20) * 60 * 1000;
  let before, after, ok = false, lastErr = '';

  do {
    try {
      after = await readLive();
      before ||= after;
      ok = after.fp === local.fp;
      console.log(beijingNow() + ' 线上 ' + JSON.stringify(after.counts) + (ok ? '，已一致' : '，未一致'));
    } catch (e) {
      lastErr = String(e.message || e);
      console.log(beijingNow() + ' 读取失败：' + lastErr);
    }
    if (ok || Date.now() - started >= limitMs) break;
    await new Promise((resolve) => setTimeout(resolve, Math.min(30000, limitMs - (Date.now() - started))));
  } while (Date.now() - started < limitMs);

  const seconds = Math.round((Date.now() - started) / 1000);
  const receipt = await readReceipt(ctx.date);
  if (!hasPlanningReceipt(receipt, ctx)) throw new Error('缺少本轮规划回执，不能写发布核对结果');
  receipt.runs.push({
    ...stamp(ctx), stage: 'verify', action: ok ? 'live-confirmed' : 'live-unconfirmed',
    before: before?.counts ?? null, after: after?.counts ?? null, main: local.counts,
    match: ok, seconds, error: ok ? '' : (lastErr || '线上版本不一致'),
  });
  if (ok) receipt.lastRelease = { at: beijingNow(), fp: local.fp, counts: local.counts };
  await writeReceipt(ctx.date, receipt);
  await emit({ match: ok, seconds });
  if (!ok) process.exitCode = 1;
}

async function main() {
  const mode = process.argv[2] || '--plan';
  if (mode === '--plan') return plan();
  if (mode === '--wait') return waitForLive();
  if (mode === '--check-receipt') return checkReceipt();
  if (mode === '--check-existing') return checkReceipt({ baseOnly: true });
  if (mode === '--record-fire') return recordFire(process.argv[3]);
  console.error('用法：node scripts/daily-release.mjs --plan | --wait | --check-receipt | --check-existing | --record-fire');
  process.exitCode = 2;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch((e) => { console.error(e); process.exitCode = 1; });
}
