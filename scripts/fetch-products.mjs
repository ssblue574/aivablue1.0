#!/usr/bin/env node
/**
 * 产品卡候选：从厂商官网产品列表页抓「机型 → 官方图 → 产品页」，
 * 产出 data/queue/candidates/<日期>-products.json（channel: product）。
 *
 * 只负责「有没有这个机型、官图在哪、产品页在哪」；
 * gist / risk / gap / specs / story 由写稿方补，候选不猜参数。
 *
 * 用法：
 *   node scripts/fetch-products.mjs --limit 30 --dry
 *   node scripts/fetch-products.mjs --limit 30 --date 2026-12-13
 */

import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CANDS = path.join(ROOT, 'data', 'queue', 'candidates');

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

const SOURCES = [
  {
    name: '荣耀手机',
    list: 'https://www.honor.com/cn/phones/',
    linkPattern: /href="(\/cn\/phones\/[a-z0-9-]+\/)"/g,
    skip: ['/cn/phones/', '/cn/phones/comparison/', '/cn/phones/arri-look-download/'],
    host: 'https://www.honor.com',
    market: '中国大陆',
    suffix: 'cn',
    category: '手机',
    brand: '荣耀',
  },
];

const pad = (n) => String(n).padStart(2, '0');
const today = () => {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : fallback;
}

async function get(url) {
  const res = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'zh-CN,zh;q=0.9' }, signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

/** 产品页 → 机型名；标题形如「荣耀400-手机介绍-价格-多少钱-图片 | 荣耀官方网站」 */
function nameOf(html, slug, brand) {
  const t = (html.match(/<title>([^<]*)<\/title>/) ?? [])[1] ?? '';
  const head = t.split(/[-|｜]/)[0].trim();
  if (head && head.length <= 40) return head;
  return `${brand} ${slug}`;
}

/** 官图：优先同 slug 的产品列表正视图（官方渲染），否则退到页面里第一张官方域图 */
function imageOf(html, slug) {
  const esc = slug.replace(/-/g, '[-_]?');
  const re = new RegExp(`https://www-file\\.honor\\.com[^"'\\s)]*(?:${esc})[^"'\\s)]*\\.(?:png|jpg|jpeg|webp)`, 'i');
  const byslug = html.match(re);
  if (byslug) {
    const front = html.match(new RegExp(`https://www-file\\.honor\\.com[^"'\\s)]*(?:${esc})[^"'\\s)]*front[^"'\\s)]*\\.(?:png|jpg|jpeg|webp)`, 'i'));
    return (front ?? byslug)[0];
  }
  const any = html.match(/https:\/\/www-file\.honor\.com[^"'\s)]*\.(?:png|jpg|jpeg|webp)/i);
  return any?.[0] ?? '';
}

/** 有「立即购买 / 加入购物车 / 现货」字样就当在售，否则已发布 */
function stateOf(html) {
  if (/立即购买|加入购物车|马上抢购|现货/.test(html)) return '在售';
  return '已发布';
}

async function loadKnown() {
  const ids = new Set();
  for (const rel of ['public', 'copy-of-hardwaremind-ai---global-decision-platform (3)/public']) {
    try {
      const rt = JSON.parse(await fsp.readFile(path.join(ROOT, rel, 'editorial-runtime.json'), 'utf8'));
      for (const g of ['cards', 'articles', 'classics']) for (const x of rt[g] ?? []) if (x?.id) ids.add(x.id);
      break;
    } catch {}
  }
  const files = await fsp.readdir(CANDS).catch(() => []);
  for (const f of files) {
    if (!f.endsWith('.json')) continue;
    try {
      const arr = JSON.parse(await fsp.readFile(path.join(CANDS, f), 'utf8'));
      for (const x of Array.isArray(arr) ? arr : [arr]) if (x?.id) ids.add(x.id);
    } catch {}
  }
  return ids;
}

async function main() {
  const dry = process.argv.includes('--dry');
  const limit = Number(arg('--limit', 30));
  const day = arg('--date', today());
  const known = await loadKnown();
  const out = [];
  const missed = [];

  for (const src of SOURCES) {
    let listHtml;
    try {
      listHtml = await get(src.list);
    } catch (e) {
      missed.push({ source: src.name, reason: `列表页打不开：${e.message}` });
      continue;
    }
    const hrefs = [...new Set([...listHtml.matchAll(src.linkPattern)].map((m) => m[1]))];
    const slugs = hrefs.filter((h) => !src.skip.includes(h));
    for (const href of slugs) {
      if (out.length >= limit) break;
      const slug = href.replace(/^\/cn\/phones\//, '').replace(/\/$/, '');
      const id = `${slug}-${src.suffix}`;
      if (known.has(id)) continue;
      try {
        const html = await get(src.host + href);
        const name = nameOf(html, slug, src.brand);
        const imageSourceUrl = imageOf(html, slug);
        if (!imageSourceUrl) { missed.push({ id, reason: '页面里没有官方图' }); continue; }
        const sourceUrl = src.host + href;
        out.push({
          id,
          channel: 'product',
          kind: 'product',
          name,
          category: src.category,
          market: src.market,
          state: stateOf(html),
          source: src.brand,
          sourceUrl,
          sources: [sourceUrl],
          official: true,
          imageSourceUrl,
          imageStatus: 'real',
          occurredAt: day,
          occurredAtBasis: '官网产品页首次发现日（不是上市日期，写稿时需核对）',
          line: '国货自有',
        });
        console.log(`OK   ${id}  ${name}  ${out.at(-1).state}`);
      } catch (e) {
        missed.push({ id, reason: e.message });
        console.log(`MISS ${id}  ${e.message}`);
      }
    }
  }

  const file = path.join(CANDS, `${day}-products.json`);
  if (!dry) {
    await fsp.mkdir(CANDS, { recursive: true });
    const prev = await fsp.readFile(file, 'utf8').then(JSON.parse).catch(() => []);
    const merged = [...(Array.isArray(prev) ? prev : []), ...out];
    const uniq = [...new Map(merged.map((x) => [x.id, x])).values()];
    await fsp.writeFile(file, `${JSON.stringify(uniq, null, 1)}\n`);
    console.log(`产品候选：新增 ${out.length} 条，写 ${path.relative(ROOT, file)}（累计 ${uniq.length}）`);
  } else {
    console.log(`产品候选［试跑］：${out.length} 条`);
  }
  if (missed.length) console.log(`未取到 ${missed.length} 条：${missed.slice(0, 5).map((m) => `${m.id ?? m.source}(${m.reason})`).join('、')}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
