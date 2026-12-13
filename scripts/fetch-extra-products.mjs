#!/usr/bin/env node
// node scripts/fetch-extra-products.mjs --date YYYY-MM-DD [--dry]
// 只写候选。商品页、图源和卖方报价是编辑线索，不确认上市、供货、图权或审批。
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { randomUUID } from 'node:crypto';
import { discover } from './product-discovery.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const app = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
const dayCN = () => new Date(Date.now() + 28800000).toISOString().slice(0, 10);
export const feeds = [
  { name: 'DFRobot', line: '科技', url: 'https://www.dfrobot.com/new-products.html',
    imageHost: 'dfimg.dfrobot.com', category: '智能硬件' },
  { name: 'SparkFun', line: '海外品牌', url: 'https://www.sparkfun.com/special-categories/new-products.html',
    imageHost: 'www.sparkfun.com', category: '电子开发', us: true },
  { name: 'Adafruit', line: '海外品牌', url: 'https://www.adafruit.com/new',
    imageHost: 'cdn-shop.adafruit.com', category: '电子开发', us: true },
  { name: 'DJI', line: '国货自有', url: 'https://store.dji.com/cn',
    imageHost: 'se-cdn.djiits.com', category: '智能硬件' },
  { name: 'M5Stack', line: '科技', url: 'https://shop.m5stack.com/products.json?limit=10',
    imageHost: 'cdn.shopify.com', category: '电子开发' },
  { name: 'GMKtec', line: '国货自有', url: 'https://www.gmktec.com/products.json?limit=30',
    imageHost: 'cdn.shopify.com', category: '电脑' },
];
const tidy = s => String(s ?? '').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const isDay = x => /^\d{4}-\d{2}-\d{2}$/.test(x) && Number.isFinite(Date.parse(x)) &&
  new Date(x).toISOString().slice(0, 10) === x;
const key = x => {
  try {
    const u = new URL(x);
    return u.hostname.replace(/^www\./,'') + u.pathname.replace(/\/+$/, '');
  } catch { return ''; }
};
const keys = x => [x.id, key(x.sourceUrl), key(x.primaryUrl), key(x.imageSourceUrl),
  tidy(x.name).normalize('NFKC').toLowerCase()].filter(Boolean);
const imageURL = (feed, input) => {
  try {
    const url = new URL(String(input).replace(/^\/\//, 'https://'));
    if (url.origin !== 'https://' + feed.imageHost || url.username || url.password ||
        !/\.(?:jpg|jpeg|png|webp)$/i.test(url.pathname) ||
        /(?:placeholder|generic|fallback|default|no[-_]?image|logo|lazy)\./i.test(url.pathname)) return;
    return url.href;
  } catch { return; }
};

async function readSource(url, request, budget) {
  const signal = AbortSignal.any([budget, AbortSignal.timeout(16000)]);
  const res = await request(url, { signal, redirect: 'error', headers: { 'user-agent': 'AivaProductIndex/1.0' } });
  if (res.status !== 200) throw new Error('HTTP ' + res.status);
  if (Number(res.headers.get('content-length')) > 8_000_000) throw new Error('响应体过大');
  let length = 0;
  const chunks = [];
  for await (const chunk of res.body) {
    length += chunk.byteLength;
    if (length > 8_000_000) throw new Error('响应体过大');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

// Only request links on the same fixed official site. Never evaluate vendor JavaScript.
function details(feed, html) {
  const paths = new Set();
  if (feed.name === 'DFRobot') {
    for (const [, href, name] of html.matchAll(/<a href="(\/product-\d+\.html)"[^>]*class="name"[^>]*>([^<]+)/gi)) {
      if (/sensor|lidar|vision|tracking|develop|controller|AI |compute|robot|server|modbus|digital|PWM/i.test(name)
          && !/case for|cooler for|power adapter/i.test(name)) paths.add(href);
    }
  } else if (feed.name === 'Adafruit') {
    for (const [, id, name] of html.matchAll(/data-pid="(\d+)"\s+data-name="([^"]+)"/gi)) {
      if (/^Adafruit /i.test(name) && !/poster|cable|sticker|enclosure/i.test(name)) paths.add('/product/' + id);
    }
  } else {
    for (const [, href] of html.matchAll(/<a class="product-item-link"\s+href="(https:\/\/www\.sparkfun\.com\/sparkfun-[a-z0-9-]+\.html)"/gi)) paths.add(href);
  }
  return [...paths].map(href => new URL(href, feed.url).href);
}

function detailRow(feed, url, html) {
  for (const [, data] of html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    let p;
    try { p = JSON.parse(data); } catch { continue; }
    if (p?.['@type'] !== 'Product') continue;
    const offer = [p.offers].flat()[0];
    if (key(offer?.url ?? p.url) !== key(url) || !p.sku || !(Number(offer?.price) > 0) ||
        !/^[A-Z]{3}$/.test(offer?.priceCurrency)) continue;
    if (feed.us && !tidy(p.name).toLowerCase().startsWith(feed.name.toLowerCase() + ' ')) continue;
    const image = [p.image].flat()[0];
    return {
      url, slug: String(p.sku), name: p.name, image: image?.contentUrl ?? image,
      evidence: { sku: p.sku, brand: p.brand?.name, listedPrice: offer?.price, currency: offer?.priceCurrency,
        sellerStatus: offer?.availability, imageCreator: image?.creator?.name, imageTerms: image?.license },
    };
  }
  throw new Error('未匹配到本机型的 Product JSON-LD');
}

function catalogRows(feed, html) {
  if (feed.name === 'DJI') {
    const json = html.match(/window\.__PRELOADED_STATE__\s*=\s*(\{[^\r\n]+\});\s*(?:window\.|<\/script>)/)?.[1];
    if (!json) throw new Error('缺少大疆商城目录');
    return JSON.parse(json).products.variants
      .filter(p => p && Number(p.price) > 0 && /^[a-z0-9-]+$/.test(p.slug) && p.url === feed.url + '/product/' + p.slug &&
        /^(?:DJI |Osmo )/.test(p.title) && p.status?.code === 'on_sale')
      .map(p => ({ url: p.url, slug: p.slug.replace(/^dji-/, ''), name: p.title,
        image: p.carousels?.[0]?.large ?? p.coverImage ?? p.image,
        evidence: { variant: p.id, ean: p.ean, listedPrice: p.price, currency: p.currencyName,
          sellerStatus: p.status?.text } }));
  }
  return JSON.parse(html).products.filter(p => p && /^\d+$/.test(p.id) && /^[a-z0-9-]+$/.test(p.handle) &&
    tidy(p.vendor).toLowerCase().startsWith(feed.name.toLowerCase()) &&
    (feed.name === 'GMKtec' ? /mini pc|gaming pc/i : /kit|module|sensor|esp32|controller|robot/i).test(p.title))
    .map(p => ({ url: new URL('/products/' + p.handle, feed.url).href, slug: String(p.id),
      name: p.title, image: p.images?.[0]?.src, catalogDay: p.published_at?.slice(0, 10),
      evidence: { catalogPublishedAt: p.published_at, vendor: p.vendor, productId: p.id,
        variants: p.variants?.slice(0, 8).map(v => ({ sku: v.sku, listedPrice: v.price, title: v.title })) } }));
}

function candidate(feed, row, day) {
  const imageSourceUrl = imageURL(feed, row.image);
  const name = tidy(row.name);
  const slug = row.slug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!imageSourceUrl || !name || !slug || slug === 'undefined') return;
  if (row.catalogDay && (!isDay(row.catalogDay) || row.catalogDay > day ||
    Date.parse(day) - Date.parse(row.catalogDay) > 30 * 86400000)) return;
  const [market, suffix] = feed.name === 'DJI' ? ['中国大陆','cn'] : feed.us ? ['美国','us'] : ['未核实','unknown'];
  return {
    id: [feed.name.toLowerCase(), slug, suffix].join('-'), channel: 'product', kind: 'product',
    line: feed.line, name, category: feed.category, market, state: '未核实',
    source: feed.name, sourceUrl: row.url, sources: [row.url], official: true,
    imageSourceUrl, price: null,
    occurredAt: row.catalogDay || day,
    occurredAtBasis: row.catalogDay ? '官方商店目录 published_at，非产品上市日期' : '候选排期日，官网目录未标明上市日期',
    evidence: { catalogUrl: feed.url, collectedAt: new Date().toISOString(), ...row.evidence },
  };
}

async function collect(feed, day, known, request, report) {
  const budget = AbortSignal.timeout(80000);
  const fetchText = url => readSource(url, request, budget);
  const text = await fetchText(feed.url);
  if (feed.name === 'DJI' || feed.imageHost === 'cdn.shopify.com') {
    const rows = catalogRows(feed, text);
    if (!rows.length) throw new Error('目录无匹配商品');
    return rows.map(x => candidate(feed, x, day)).filter(Boolean);
  }
  const urls = details(feed, text);
  if (!urls.length) throw new Error('目录无匹配商品链接');
  const pending = urls.filter(url => !known.has(key(url))).slice(0, 20);
  const results = [];
  let cursor = 0;
  await Promise.all([1, 2].map(async () => {
    while (cursor < pending.length && !budget.aborted) {
      const i = cursor++, url = pending[i];
      try {
        results[i] = candidate(feed, detailRow(feed, url, await fetchText(url)), day);
      } catch (err) { report('跳过 ' + url + ' ' + err.message); }
    }
  }));
  if (pending.length && !results.some(Boolean)) throw new Error('未获得有效详情或产品图链接');
  return results.filter(Boolean);
}

async function readJSON(file) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
}

export async function run({ day = dayCN(), dry = false, cwd = root, sources = feeds, request = fetch, report = console.log } = {}) {
  if (!isDay(day)) throw new Error('日期应为有效 YYYY-MM-DD');
  const dir = path.join(cwd, 'data/queue/candidates');
  const file = path.join(dir, day + '-extra-products.json');
  const runtime = await readJSON(path.join(cwd, app, 'public/editorial-runtime.json')) ??
    await readJSON(path.join(cwd, 'public/editorial-runtime.json'));
  if (!Array.isArray(runtime?.cards)) throw new Error('无法读取运行库，停止采集');
  const known = new Set([runtime.cards, runtime.articles, runtime.classics].flat().filter(Boolean).flatMap(keys));
  for (const folder of [dir, path.join(cwd, 'data/inbox')]) {
    let files;
    try { files = await fs.readdir(folder); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
    for (const name of files.filter(n => n.endsWith('.json'))) {
      const entries = await readJSON(path.join(folder, name));
      for (const item of [entries].flat()) if (item?.id) keys(item).forEach(k => known.add(k));
    }
  }
  const old = await readJSON(file);
  if (old !== undefined && !Array.isArray(old)) throw new Error('当天文件不是候选数组，保留原件');
  const batches = await Promise.allSettled(sources.map(feed => collect(feed, day, known, request, report)));
  let out = [];
  for (const [i, batch] of batches.entries()) {
    const feed = sources[i];
    if (batch.status === 'rejected') { report('来源失败 ' + feed.name + ' ' + batch.reason.message); continue; }
    let added = 0;
    for (const item of batch.value) {
      const ids = keys(item);
      if (ids.some(k => known.has(k))) continue;
      ids.forEach(k => known.add(k));
      out.push(item);
      if (++added >= 15) break;
    }
    report(feed.line + ' ' + feed.name + ' 新增候选 ' + added + ' 条');
  }
  if (batches.every(b => b.status === 'rejected')) throw new Error('所有补充来源失败，未写入');
  // When imported by fetch-candidates the dry result is balanced together with RSS.
  const policy = (await readJSON(path.join(cwd,'data/config/capacity.json')))?.productDiscovery;
  if (!dry && policy) out=discover(out,policy,(x,reason)=>report(x.id+' '+reason));
  if (!dry && out.length) {
    await fs.mkdir(dir, { recursive: true });
    const temp = file + '.' + randomUUID() + '.tmp';
    try {
      const current = await readJSON(file);
      if (JSON.stringify(old) !== JSON.stringify(current)) throw new Error('当天文件已变更，请重跑');
      await fs.writeFile(temp, JSON.stringify([...(old ?? []), ...out], null, 2) + '\n', { flag: 'wx' });
      await fs.rename(temp, file);
    } finally { await fs.rm(temp, { force: true }); }
  }
  report((dry ? '试跑 ' : '') + day + ' 新增产品候选 ' + out.length + ' 条，不计合格入库');
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { date: { type: 'string' }, dry: { type: 'boolean' } } });
  run({ day: values.date, dry: values.dry }).catch(e => { console.error(e.message); process.exitCode = 1; });
}
