#!/usr/bin/env node
/**
 * 日批发布：北京 09:00/21:00 每窗至多一次，只发布达到门槛的正式库变动。
 * --plan  写决策；--wait  检查读者实际看到的版本；--check-receipt  缺回执时失败。
 * action: trigger 必须由工作流先持久化再发请求，未知结果不重复触发。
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
const PUBLISH_SLOTS = new Set(['cron-01', 'cron-13']);
export const MIN_PENDING = 10;
const SLOTS = { '0 1 * * *': 'cron-01', '0 3 * * *': 'cron-03', '0 13 * * *': 'cron-13', '0 19 * * *': 'cron-19' };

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
    verifyOnly: !PUBLISH_SLOTS.has(SLOTS[schedule]) || env.RELEASE_VERIFY_ONLY === 'true',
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
  const records = Object.fromEntries(collections.map((key) => [key, new Map(body[key]
    .filter((row) => typeof row?.id === 'string' && row.id.trim())
    .map((row) => [row.id, JSON.stringify(canonicalJson(row))]))]));
  return { records, counts: Object.fromEntries(collections.map((key) => [key, body[key].length])),
    fp: createHash('sha256').update(JSON.stringify(canonicalJson(body))).digest('hex').slice(0, 16) };
}
export function pendingContent(main, live) {
  const ids = new Set();
  for (const [key, rows] of Object.entries(main.records)) {
    for (const [id, value] of rows) {
      if (live.records[key].get(id) !== value) ids.add(id);
    }
  }
  return ids.size;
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
  return receipt.runs.some((r) => r.runId === context.runId && r.attempt === context.attempt &&
    (r.stage === 'plan' || (r.stage === 'verify' && r.action === 'already-ran')));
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

export async function plan({
  ctx = runContext(), getLocal = readLocal, getLive = readLive,
  getReceipt = readReceipt, save = writeReceipt, output = emit,
  hookConfigured = Boolean(process.env.NETLIFY_BUILD_HOOK),
} = {}) {
  if (!PUBLISH_SLOTS.has(ctx.slot) || ctx.verifyOnly) {
    const [local, live] = await Promise.allSettled([getLocal(), getLive()]);
    const main = local.status === 'fulfilled' ? local.value : null;
    const remote = live.status === 'fulfilled' ? live.value : null;
    const same = main && remote ? main.fp === remote.fp : 'unknown';
    const result = { action: 'verify-only', method: 'none', same, date: ctx.date, slot: ctx.slot,
      hookConfigured: false, mainCounts: JSON.stringify(main?.counts ?? null), liveCounts: JSON.stringify(remote?.counts ?? null) };
    console.log('只读核对，未写回执、未请求部署；线上一致：' + same);
    for (const read of [local, live]) if (read.status === 'rejected') console.log(String(read.reason?.message || read.reason));
    await output(result);
    return result;
  }
  const receipt = (await getReceipt(ctx.date)) || { date: ctx.date, runs: [] };
  const observed = observedProductionDeploys(receipt, ctx.date);
  const triggers = receipt.runs.filter((r) => r.action === 'trigger');
  const confirmed = (trigger) => receipt.runs.find((r) =>
    r.stage === 'verify' && r.action === 'live-confirmed' && r.match === true &&
    r.runId === trigger.runId && r.attempt === trigger.attempt && r.slot === trigger.slot);
  // Reconcile conservatively. One observed publication may be the morning workflow's own,
  // but only when its provider timestamp is inside that run's confirmed interval.
  const knownDeploy = (deploy) => triggers.some((trigger) => {
    const confirmation = confirmed(trigger);
    const at = Date.parse(deploy.publishedAt);
    return confirmation && at >= Date.parse(trigger.at) && at <= Date.parse(confirmation.at);
  });
  const uniqueObserved = [...new Map(observed.map((r) => [r.deployId, r])).values()];
  const unexplained = uniqueObserved.filter((r) => !knownDeploy(r));
  const already = uniqueObserved.length >= 2 || unexplained.length > 0 || triggers.length >= 2 ||
    triggers.some((r) => r.slot === ctx.slot || !PUBLISH_SLOTS.has(r.slot) || !confirmed(r));
  let local, live, err;
  if (already) {
    const [loc, remote] = await Promise.allSettled([getLocal(), getLive()]);
    if (loc.status === 'fulfilled') local = loc.value;
    if (remote.status === 'fulfilled') live = remote.value;
    err = [loc, remote].filter((r) => r.status === 'rejected')
      .map((r) => String(r.reason?.message || r.reason)).join('; ');
  } else {
    [local, live] = await Promise.all([getLocal(), getLive()]);
  }
  const same = local && live ? local.fp === live.fp : null;
  const pending = local && live ? pendingContent(local, live) : null;
  let action, method = 'none', reason;
  if (already) {
    action = 'already-ran'; reason = observed.length
      ? '已有当日正式发布或额度不可安全确认，只核对'
      : '本时段已有触发、当天已达上限或前次尚未确认，只核对';
  } else if (same === true) {
    action = 'no-change'; reason = '线上与主库一致；本次不部署';
  } else if (pending < MIN_PENDING) {
    action = 'below-threshold'; reason = '正式库待上线内容 ' + pending + ' 条，未达到 ' + MIN_PENDING + ' 条';
  } else if (!hookConfigured) {
    action = 'hook-missing'; reason = '缺生产发布钩子；不借普通提交触发，不占用当天发布机会';
  } else {
    action = 'trigger'; method = 'hook';
    reason = '达到待上线内容门槛；先保存时段回执，再请求一次';
  }

  if (local) receipt.main = { counts: local.counts, fp: local.fp };
  if (ctx.mainSha) receipt.mainSha = ctx.mainSha;
  receipt.runs.push({
    ...stamp(ctx), stage: already ? 'verify' : 'plan', action, method, reason, hookConfigured, pending,
    live: live?.counts ?? null, liveFp: live?.fp ?? null, ...(err ? { error: err } : {}),
    ...(observed.length ? { observedDeployIds: observed.map(({ deployId }) => deployId) } : {}),
  });
  await save(ctx.date, receipt);
  console.log('决定 ' + action + ' / ' + method + ' / ' + ctx.slot + '：' + reason);
  const result = { action, method, same: same ?? 'unknown', date: ctx.date, slot: ctx.slot, hookConfigured, pending: pending ?? 'unknown',
    mainCounts: JSON.stringify(local?.counts ?? null), liveCounts: JSON.stringify(live?.counts ?? null) };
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
  if (!['hook', 'hook-rejected', 'dispatch-unknown'].includes(action)) throw new Error('非法触发结果');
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
