#!/usr/bin/env node
/**
 * 日批发布：北京时间当天最多两次上线，且待上线件数需达到门槛（10 件）。
 * --plan  写决策；--wait  检查读者实际看到的版本；--check-receipt  缺回执时失败。
 * action: trigger 必须由工作流先持久化再发请求，未知结果不重复触发。
 * 额度按当日回执里的 触发预留和观测到的正式部署取大值；检查本身不花额度。
 */
import fsp from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { reviewProducts, isolateOwnerHolds } from './product-release.mjs';

const APP = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
export const RUNTIME = path.join(APP, 'public', 'editorial-runtime.json');
const LIVE = 'https://aivablue.netlify.app/editorial-runtime.json';
const NETLIFY_SITE_ID = 'a8ccd269-2e61-4be2-8a8d-3de338985b56';
const RECEIPT_DIR = 'data/review/daily';
const SLOTS = {
  '0 1 * * *': 'BJ-09', '0 13 * * *': 'BJ-21',
};
export function inWindow(ctx, now = Date.now()) {
  const bj = beijingNow(now);
  return !ctx.verifyOnly && ctx.date === bj.slice(0, 10) &&
    ['BJ-09', 'BJ-21'].includes(ctx.slot) && ctx.slot === 'BJ-' + bj.slice(11, 13);
}

export function beijingNow(now = Date.now()) {
  return new Date(now + 8 * 3600 * 1000).toISOString().replace('Z', '+08:00');
}

// A completed main inbox run is only a clock signal. Never use its checkout,
// artifacts, actor-supplied fields or code. Stale deliveries cannot change slots.
function upstreamSignal(env, date, now, payload) {
  if (env.GITHUB_EVENT_NAME !== 'workflow_run' || env.GITHUB_REF !== 'refs/heads/main' ||
      !env.GITHUB_REPOSITORY || env.RELEASE_SCHEDULE) return null;
  let event;
  try { event = payload ?? JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')); }
  catch { return null; }
  const w = event?.workflow_run;
  const inbox = w?.name === 'merge-inbox' && w.path === '.github/workflows/merge-inbox.yml';
  const scheduledPlan = w?.event === 'schedule' && ['plan-daily','queue-tick'].includes(w.name) &&
      w.path === '.github/workflows/' + w.name + '.yml';
  if (event?.action !== 'completed' || !(inbox || scheduledPlan) || w.head_branch !== 'main' ||
      w.head_repository?.full_name !== env.GITHUB_REPOSITORY ||
      event.repository?.full_name !== env.GITHUB_REPOSITORY ||
      (w.repository && w.repository.full_name !== env.GITHUB_REPOSITORY) || w.run_attempt !== 1 ||
      !['workflow_run','schedule'].includes(w.event) || w.status !== 'completed' ||
      w.conclusion !== 'success' || !Number.isSafeInteger(w.id) || w.id < 1 ||
      !/^\d{4}-\d\d-\d\dT(?:(?:01|13):[0-5]|(?:00|12):[2-5])\d:[0-5]\dZ$/.test(w.updated_at)) return null;
  const time = Date.parse(w.updated_at);
  if (!Number.isFinite(time) || time > now ||
      new Date(time).toISOString().replace('.000Z','Z') !== w.updated_at ||
      beijingNow(time).slice(0,10) !== date) return null;
  // Map only the 40 minutes immediately preceding each slot to that slot.
  // The original event fixes the date and slot. inWindow still gates the actual clock.
  const target = ['00', '12'].includes(w.updated_at.slice(11,13)) ? time + 40 * 60000 : time;
  return { slot: 'BJ-' + beijingNow(target).slice(11,13), upstreamId: w.id };
}

export function runContext(env = process.env, now = Date.now(), payload) {
  const date = env.RELEASE_DATE || beijingNow(now).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date) throw new Error('非法的北京时间日期');
  const schedule = (env.RELEASE_SCHEDULE || '').trim().replace(/\s+/g, ' ');
  const valid = Object.hasOwn(SLOTS, schedule) && env.GITHUB_EVENT_NAME === 'schedule';
  const signal = upstreamSignal(env, date, now, payload);
  return {
    date, slot: signal?.slot ?? (valid ? SLOTS[schedule] : (schedule ? 'expired' : 'manual')),
    ...(signal && { upstreamId: signal.upstreamId }),
    runId: env.GITHUB_RUN_ID || '', attempt: env.GITHUB_RUN_ATTEMPT || '',
    mainSha: env.RELEASE_MAIN_SHA || env.GITHUB_SHA || '',
    verifyOnly: (!valid && !signal) || env.GITHUB_RUN_ATTEMPT !== '1' ||
      !env.GITHUB_RUN_ID || env.RELEASE_VERIFY_ONLY === 'true' || env.RELEASE_FORCE_PUBLISH === 'true',
  };
}

/** Only a verified main workflow signal or an early scheduled run may wait for its own slot. */
export function queueDelay(ctx, now = Date.now()) {
  if (ctx.verifyOnly || !['BJ-09','BJ-21'].includes(ctx.slot)) return 0;
  const until = Date.parse(ctx.date + 'T' + ctx.slot.slice(3) + ':00:00+08:00') - now;
  const limit = (ctx.upstreamId ? 40 : 7) * 60000;
  return until > 0 && until <= limit ? until : 0;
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
  // 经典可能同时出现在 cards 和 classics。每个 ID 只认一份，以专栏版本为准。
  // 白名单排除入库时间、更新戳等内部元数据，避免重排、回填日期触发发布。
  const items = new Map();
  const fields = ['name','gist','source','sourceUrl','occurredAt','image','market','price','category',
    'state','risk','gap','imageCredit','imageSourceUrl','imageLicenseUrl','story','specs','priceSourceUrl',
    'brand','model','features','marketDate','channels','locales','founded','location','customerType','stage',
    'brandCountry','smartFeature','smartSourceUrl','purchaseLinks','launch','eventName','eventSourceUrl','video','videoUrl'];
  for (const key of collections) {
    for (const item of rt[key]) {
      if (typeof item?.id !== 'string' || !item.id.trim()) throw new Error('运行库中存在无 ID 条目');
      const content = Object.fromEntries(fields.map(field => [field, item[field]]));
      if (item.chinaPrice) {
        const { value, currency, sourceUrl } = item.chinaPrice;
        content.chinaPrice = { value, currency, sourceUrl };
      }
      items.set(item.id.trim(), { key, value: JSON.stringify(canonicalJson(content)) });
    }
  }
  return { items, cards: body.cards, counts: Object.fromEntries(collections.map((key) => [key, body[key].length])),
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
function stamp(ctx, at = Date.now()) {
  return { at: beijingNow(at), slot: ctx.slot, runId: ctx.runId, attempt: ctx.attempt,
    ...(ctx.upstreamId && { upstreamId: ctx.upstreamId }) };
}

/** 每天最多上线两次；额度按北京时间当日回执计，不跨日结转。 */
export const MAX_PUBLISHES_PER_DAY = 2;
/** 「大量内容待上线」门槛：新增或实质更新的唯一 ID（卡 + 文 + 经典）。 */
export const MIN_PENDING_ITEMS = 10;

const PUBLISH_FIRE_ACTIONS = ['hook', 'push-fallback', 'dispatch-unknown'];

/** 当日已用掉几次发布额度：钩子触发记录与实际观测到的正式部署取大值，不重复计。 */
export function publishBudget(receipt, date) {
  const observed = observedProductionDeploys(receipt, date).length;
  const reservations = new Set((receipt?.runs ?? [])
    .filter(isReserved).map(r => r.runId ? r.runId + '/' + r.attempt : r));
  const used = Math.max(observed, reservations.size);
  return { used, limit: MAX_PUBLISHES_PER_DAY, left: Math.max(0, MAX_PUBLISHES_PER_DAY - used) };
}

function isReserved(r) {
  return (r?.stage === 'plan' && r.action === 'trigger') ||
    (r?.stage === 'fire' && PUBLISH_FIRE_ACTIONS.includes(r.action));
}
function sameHour(at, ctx) {
  const time = Date.parse(at);
  return Number.isFinite(time) && inWindow(ctx, time);
}
function occupied(receipt, ctx) {
  return receipt.runs.some(r => (isReserved(r) && (r.slot === ctx.slot || sameHour(r.at, ctx))) ||
    (r.stage === 'plan' && r.slot === ctx.slot && sameHour(r.at, ctx) &&
      ['no-change','hold-thin','hold-products','hold-unreadable','hold-no-hook','budget-exhausted'].includes(r.action))) ||
    observedProductionDeploys(receipt, ctx.date).some(r => sameHour(r.publishedAt, ctx));
}

export async function slotState({ ctx = runContext(), now = Date.now, getReceipt = readReceipt,
  event = process.env.GITHUB_EVENT_NAME } = {}) {
  if (event === 'workflow_run' && (ctx.verifyOnly || !ctx.upstreamId)) {
    throw new Error('无效的主库收稿完成信号');
  }
  if (!inWindow(ctx, now())) {
    // 已提前执行的时段，即使定时任务延迟到该小时之后，也不再检查。手动核对照常。
    if (ctx.verifyOnly || !['BJ-09', 'BJ-21'].includes(ctx.slot)) return { skip: false };
    const booked = await getReceipt(ctx.date);
    const original = ctx.date + 'T' + ctx.slot.slice(3) + ':00:00+08:00';
    return { skip: Boolean(booked?.runs.some(r => isReserved(r) &&
      r.slot === ctx.slot && r.rescheduledFrom === original)) };
  }
  const receipt = await getReceipt(ctx.date);
  return { skip: Boolean(receipt && occupied(receipt, ctx)) };
}

/** 只计主库新增及实质更新，移除、重排、同 ID 跨栏目镜像不计。 */
export function pendingDelta(main, live) {
  const per = { cards: 0, articles: 0, classics: 0 };
  let total = 0;
  for (const [id, item] of main.items) {
    if (live.items.get(id)?.value === item.value) continue;
    per[item.key]++;
    total++;
  }
  return { per, total };
}

export async function plan({
  ctx = runContext(), now = Date.now, getLocal = readLocal, getLive = readLive,
  getReceipt = readReceipt, save = writeReceipt, output = emit, review = reviewProducts,
  hookConfigured = Boolean(process.env.NETLIFY_BUILD_HOOK),
} = {}) {
  const receipt = (await getReceipt(ctx.date)) || { date: ctx.date, runs: [] };
  const budget = publishBudget(receipt, ctx.date);
  const observed = observedProductionDeploys(receipt, ctx.date);
  const [loc, remote] = await Promise.allSettled([getLocal(), getLive()]);
  if (loc.status === 'rejected') throw loc.reason;
  const local = loc.value;
  const live = remote.status === 'fulfilled' ? remote.value : null;
  const err = remote.status === 'rejected' ? String(remote.reason?.message || remote.reason) : '';
  const same = live ? local.fp === live.fp : null;
  const pending = live ? pendingDelta(local, live) : null;
  const products = live ? await review(local.cards, live.cards) : null;

  let action, method = 'none', reason;
  if (budget.left <= 0) {
    action = 'budget-exhausted';
    reason = `当日已发布 ${budget.used} 次，达到上限 ${budget.limit}，剩余时段只核对`;
  } else if (ctx.verifyOnly || ctx.slot === 'manual' || ctx.forcePublish) {
    action = 'verify-only'; reason = '非有效定时首轮，只核对不部署';
  } else if (!inWindow(ctx, now())) {
    action = 'hold-window'; reason = '已错过北京时间本次发布时段，顺延到下一时段';
  } else if (occupied(receipt, ctx)) {
    action = 'slot-used'; reason = '本时段已有有效决策或正式部署';
  } else if (!live) {
    action = 'hold-unreadable'; reason = '无法读取线上版本，不能确认待发件数';
  } else if (same) {
    action = 'no-change'; reason = '线上与主库一致';
  } else if (pending.total < MIN_PENDING_ITEMS) {
    action = 'hold-thin'; reason = '未达到 ' + MIN_PENDING_ITEMS + ' 条，继续累积';
  } else if (products.blocked.length) {
    action = 'hold-products';
    reason = '产品发布复核失败，暂缓整批：' + products.blocked.map(b=>b.id+' '+b.reason).join('，');
  } else if (!hookConfigured) {
    action = 'hold-no-hook'; reason = '缺少部署 Hook，禁止推送绕行';
  } else {
    action = 'trigger'; method = 'hook';
    reason = '新增或实质更新 ' + pending.total + ' 条';
  }

  receipt.main = { counts: local.counts, fp: local.fp };
  if (ctx.mainSha) receipt.mainSha = ctx.mainSha;
  receipt.runs.push({
    ...stamp(ctx, now()), stage: action === 'verify-only' ? 'verify' : 'plan', action, method, reason,
    hookConfigured, budget, pending: pending?.per ?? null,
    products,
    live: live?.counts ?? null, liveFp: live?.fp ?? null, ...(err ? { error: err } : {}),
    ...(observed.length ? { observedDeployIds: observed.map(({ deployId }) => deployId) } : {}),
  });
  await save(ctx.date, receipt);
  console.log('决定 ' + action + ' / ' + method + ' / ' + ctx.slot + '：' + reason);
  const result = { action, method, same: same ?? 'unknown', date: ctx.date, slot: ctx.slot, hookConfigured,
    mainCounts: JSON.stringify(local?.counts ?? null), liveCounts: JSON.stringify(live?.counts ?? null),
    publishedToday: budget.used, publishLimit: budget.limit, minPending: MIN_PENDING_ITEMS,
    productsChecked: products?.checked.length ?? 'unknown', productsBlocked: products?.blocked.length ?? 'unknown',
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

/** 必须在预留回执已推送后、调用 Hook 前再次校验时间和本轮资格。 */
export async function confirmTrigger({ ctx = runContext(), getReceipt = readReceipt, now = Date.now,
  getLocal = readLocal, getLive = readLive, review = reviewProducts } = {}) {
  const receipt = await getReceipt(ctx.date);
  const last = receipt?.runs.at(-1);
  if (!inWindow(ctx, now()) || !ctx.runId || last?.runId !== ctx.runId ||
      last.attempt !== ctx.attempt || last.slot !== ctx.slot || last.stage !== 'plan' ||
      last.action !== 'trigger' || last.method !== 'hook' || !last.hookConfigured ||
      Object.values(last.pending ?? {}).reduce((n, x) => n + x, 0) < MIN_PENDING_ITEMS ||
      occupied({ ...receipt, runs: receipt.runs.slice(0, -1) }, ctx) ||
      publishBudget(receipt, ctx.date).used > MAX_PUBLISHES_PER_DAY) {
    throw new Error('发布时段已过或缺少本轮有效预留，禁止触发');
  }
  const [local,live] = await Promise.all([getLocal(),getLive()]);
  if (local.fp !== receipt.main?.fp || live.fp !== last.liveFp ||
      pendingDelta(local,live).total < MIN_PENDING_ITEMS) throw new Error('主库或线上版本已变化，禁止触发');
  const products = await review(local.cards,live.cards);
  if (!last.products || last.products.blocked.length || products.blocked.length ||
      JSON.stringify(last.products.checked) !== JSON.stringify(products.checked) || !inWindow(ctx,now()))
    throw new Error('产品二次复核未通过或已错过时段，禁止触发');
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
  if (mode === '--queue-until-slot') {
    const ctx = runContext();
    const delay = queueDelay(ctx);
    if (delay) {
      console.log('等待本次时段', ctx.date, ctx.slot, Math.ceil(delay / 1000), '秒');
      await new Promise(resolve => setTimeout(resolve, delay));
    }
    return;
  }
  if (mode === '--slot-state') return emit(await slotState());
  if (mode === '--plan') return plan();
  if (mode === '--isolate-owner-holds') {
    const moved = await isolateOwnerHolds(RUNTIME,readLive);
    console.log('已单独暂存的未上线待审批产品',JSON.stringify(moved));
    return;
  }
  if (mode === '--check-products') {
    const [local,live] = await Promise.all([readLocal(),readLive()]);
    const review = await reviewProducts(local.cards,live.cards);
    console.log('product-release-check',JSON.stringify(review));
    if (review.blocked.length) throw new Error('产品发布复核未通过，请按清单补证或暂缓');
    return;
  }
  if (mode === '--confirm-trigger') return confirmTrigger();
  if (mode === '--wait') return waitForLive();
  if (mode === '--check-receipt') return checkReceipt();
  if (mode === '--check-existing') return checkReceipt({ baseOnly: true });
  if (mode === '--record-fire') return recordFire(process.argv[3]);
  console.error('用法：node scripts/daily-release.mjs --queue-until-slot | --slot-state | --plan | --isolate-owner-holds | --check-products | --confirm-trigger | --wait | --check-receipt | --check-existing | --record-fire');
  process.exitCode = 2;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch((e) => { console.error(e); process.exitCode = 1; });
}
