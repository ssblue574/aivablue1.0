#!/usr/bin/env node
/**
 * 候选采集：把 queue-sources.json 里的订阅源抓一遍，按「同一事件多源」聚成候选，
 * 写出 data/queue/candidates/<北京日期>.json，交给 plan-queue.mjs 打分选片。
 *
 * 只写候选，不写运行库、不写 inbox、不碰审批。
 *
 * 用法：node scripts/fetch-candidates.mjs [--date 2026-12-11] [--dry] [--max-items 400]
 *
 * 关键规则（和 plan-queue 对齐）：
 *   - 每条候选必须有 >= minSources[channel] 个不同域名来源，否则不写（写了也会被打回）
 *   - occurredAt 用条目发布日期换算成北京日期，超出 maxAgeDays 的丢弃
 *   - 图片只取官方源图片、且 host 必须是该源白名单域名；取不到就留空，等 fallback 示意图
 */

import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const SOURCES = path.join(repo, 'data', 'config', 'queue-sources.json');
const CAPACITY = path.join(repo, 'data', 'config', 'capacity.json');
const QUEUE_CANDS = path.join(repo, 'data', 'queue', 'candidates');

const STOP = new Set(('a an the and or for with from that this these those you your our their its it is are was were ' +
  'be been being of to in on at by as into over under after before now new more most can will would should could ' +
  'has have had not but how why what when where who which while out up down off than then them they we i he she ' +
  'about across against all any because both each few here just like made make many may might much no nor only ' +
  'other own same so some such too very via vs per also first last next via').split(/\s+/));

const LAUNCH = /\b(?:introduc\w*|unveil\w*|launch\w*|announc\w*|release\w*|debut\w*|now available|begin\w* shipping|ships?|preorder|pre-order|opens? orders?)\b/i;
const MODEL = /\b([a-z]{1,8})[- ]?(\d{2,5})([a-z]{0,3})\b/gi;
const BRANDS = [['apple','Apple'],['iphone','Apple'],['ipad','Apple'],['macbook','Apple'],['airpods','Apple'],
  ['samsung','Samsung'],['galaxy','Samsung'],['google','Google'],['pixel','Google'],['sony','Sony'],['playstation','Sony'],
  ['nikon','Nikon'],['canon','Canon'],['panasonic','Panasonic'],['lumix','Panasonic'],['fujifilm','Fujifilm'],
  ['dji','DJI'],['insta360','Insta360'],['garmin','Garmin'],['nintendo','Nintendo'],['switch','Nintendo'],
  ['nvidia','NVIDIA'],['geforce','NVIDIA'],['amd','AMD'],['radeon','AMD'],['intel','Intel'],['qualcomm','Qualcomm'],
  ['snapdragon','Qualcomm'],['raspberry pi','Raspberry Pi'],['raspberrypi','Raspberry Pi'],['steam deck','Valve'],
  ['valve','Valve'],['xbox','Microsoft'],['microsoft','Microsoft'],['surface','Microsoft'],['huawei','Huawei'],
  ['xiaomi','Xiaomi'],['redmi','Xiaomi'],['oppo','OPPO'],['vivo','vivo'],['oneplus','OnePlus'],['honor','Honor'],
  ['lenovo','Lenovo'],['thinkpad','Lenovo'],['asus','ASUS'],['acer','Acer'],['dell','Dell'],['hp','HP'],
  ['meta','Meta'],['quest','Meta'],['bose','Bose'],['jbl','JBL'],['anker','Anker'],['logitech','Logitech'],
  ['kobo','Kobo'],['kindle','Amazon'],['amazon','Amazon'],['leica','Leica'],
  ['gopro','GoPro'],['tesla','Tesla'],['nothing','Nothing']];
const CN_BRANDS = new Set(['Huawei','Xiaomi','OPPO','vivo','OnePlus','Honor','DJI','Insta360','Lenovo']);
const PRODUCT_HINT = /\b(?:phone|tablet|laptop|notebook|watch|buds|earbuds|headphones|speaker|camera|lens|drone|gpu|cpu|chip|soc|controller|console|keyboard|mouse|monitor|ssd|router|dock|charger|powerbank|printer|scanner|projector|tv|display|robot|vacuum|clock|gimbal|insta360|airpods|iphone|ipad|macbook|pixel|galaxy|thinkpad|surface|steam deck|raspberry pi)\b/i;

const pad = (n) => String(n).padStart(2, '0');
const beijingDate = (ms) => {
  const d = new Date(ms + 8 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
const today = () => beijingDate(Date.now());

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const DRY = process.argv.includes('--dry');

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

/** 极简 RSS/Atom 解析：够用即可，不引第三方依赖。 */
function decodeEntities(text) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-', rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', hellip: '...' };
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&([a-z]+);/gi, (m, n) => named[n] ?? m);
}

function stripCdata(s) {
  const open = '<![CDATA[';
  const i = s.indexOf(open);
  if (i < 0) return s;
  const j = s.indexOf(']]>', i);
  return s.slice(i + open.length, j < 0 ? s.length : j);
}

function parseFeed(xml, feedUrl) {
  const items = [];
  const blocks = xml.split(/<item[\s>]/i).slice(1).concat(xml.split(/<entry[\s>]/i).slice(1));
  for (const block of blocks) {
    const pick = (tag) => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
      return m ? m[1] : '';
    };
    const cdata = (s) => stripCdata(s).trim();
    const title = decodeEntities(cdata(pick('title')).replace(/<[^>]+>/g, '')).trim();
    let link = cdata(pick('link'));
    if (!link) {
      const href = block.match(/<link[^>]*href="([^"]+)"/i);
      link = href ? href[1] : '';
    }
    link = link.replace(/&amp;/g, '&').trim();
    const dateRaw = cdata(pick('pubDate')) || cdata(pick('published')) || cdata(pick('updated')) || '';
    const at = Date.parse(dateRaw);
    const body = `${cdata(pick('description'))} ${cdata(pick('content:encoded'))} ${cdata(pick('content'))}`;
    const img = (body.match(/<img[^>]+src="([^"]+)"/i) || [])[1] ||
      (block.match(/<media:content[^>]+url="([^"]+)"/i) || [])[1] ||
      (block.match(/<enclosure[^>]+url="([^"]+)"/i) || [])[1] || '';
    if (!title || !/^https?:/.test(link)) continue;
    items.push({ title, link, at: Number.isFinite(at) ? at : Date.now(), img: img.replace(/&amp;/g, '') });
  }
  if (!items.length) {
    // 有些源返回 JSON Feed
    try {
      const json = JSON.parse(xml);
      for (const it of json.items ?? []) {
        if (it?.title && it?.url) items.push({ title: it.title, link: it.url, at: Date.parse(it.date_published) || Date.now(), img: it.image ?? '' });
      }
    } catch { /* 不是 JSON */ }
  }
  return items.map((it) => ({ ...it, feedUrl }));
}

/** 标题 → 判别 token（型号、品牌、名词），用于把同一事件的不同报道聚到一起。 */
function tokens(title) {
  const out = new Set();
  const latin = title.toLowerCase().match(/[a-z0-9][a-z0-9.\-+]*/g) ?? [];
  for (const raw of latin) {
    const t = raw.replace(/^[.\-+]+|[.\-+]+$/g, '');
    if (t.length < 2 || STOP.has(t)) continue;
    if (/^https?$/.test(t)) continue;
    out.add(t.replace(/\s+/g, ''));
  }
  // 型号类：字母+数字组合，权重高，单独保留
  for (const m of title.match(/\b[a-z]{1,6}[- ]?\d{2,5}[a-z]{0,3}\b/gi) ?? []) {
    out.add(m.toLowerCase().replace(/\s+/g, ''));
  }
  return [...out].slice(0, 12);
}

/** 型号码与品牌：跨站同一事件最可靠的锚点。 */
function anchors(title) {
  const models = new Set();
  for (const m of title.matchAll(MODEL)) {
    const code = `${m[1]}${m[2]}${m[3]}`.toLowerCase();
    if (STOP.has(m[1].toLowerCase())) continue;
    models.add(code);
  }
  const brands = new Set();
  const t = title.toLowerCase();
  for (const [k, v] of BRANDS) if (t.includes(k)) brands.add(v);
  return { models, brands };
}

function similar(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter += 1;
  return inter / (a.size + b.size - inter);
}

function slugify(tokensList) {
  return tokensList.join('-').replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
}

async function fetchOne(source) {
  const res = await fetch(source.feed, {
    headers: {
      'user-agent': 'Mozilla/5.0 (compatible; AivaQueueBot/1.0; +https://aivablue.netlify.app)',
      accept: 'application/rss+xml, application/xml, application/atom+xml, application/json, text/xml;q=0.9, */*;q=0.5',
      'accept-language': 'en-US,en;q=0.9,zh-CN;q=0.8',
    },
    signal: AbortSignal.timeout(20000), redirect: 'follow',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();
  return parseFeed(xml, source.feed);
}

async function main() {
  const date = arg('--date', today());
  const maxItems = Number(arg('--max-items', 400));
  const [sources, capacity] = await Promise.all([
    fsp.readFile(SOURCES, 'utf8').then(JSON.parse),
    fsp.readFile(CAPACITY, 'utf8').then(JSON.parse),
  ]);
  const minSources = capacity.limits?.minSources ?? {};
  const maxAge = capacity.limits?.maxAgeDays ?? {};

  const results = await Promise.allSettled(sources.map((s) => fetchOne(s)));
  const failed = [];
  const raw = [];
  results.forEach((r, i) => {
    const source = sources[i];
    if (r.status === 'rejected') {
      failed.push(`${source.name}: ${String(r.reason?.message || r.reason)}`);
      return;
    }
    let n = 0;
    for (const it of r.value) {
      const accept = source.accept ? new RegExp(source.accept, 'i') : null;
      const isMedia = source.role === 'media';
      const gate = isMedia ? (PRODUCT_HINT.test(it.title) || LAUNCH.test(it.title) || anchors(it.title).models.size > 0)
        : (accept ? accept.test(it.title) || PRODUCT_HINT.test(it.title) : true);
      if (!gate) continue;
      if (!it.title || it.title.length < 12) continue;
      raw.push({ ...it, source, host: hostOf(it.link) || hostOf(source.feed) });
      n += 1;
      if (n >= 60) break;
    }
  });

  // 聚类：同一事件的多家报道合成一条候选，来源数就是不同域名数。
  // 判同的锚点有三级：同型号码 > 标题词重合 > 同品牌 + 部分词重合。
  const clusters = [];
  for (const item of raw) {
    const tk = new Set(tokens(item.title));
    if (!tk.size) continue;
    const an = anchors(item.title);
    let best = null;
    let bestScore = 0;
    for (const c of clusters) {
      let sameModel = false;
      for (const m of an.models) if (c.models.has(m)) { sameModel = true; break; }
      let sharedBrand = false;
      for (const b of an.brands) if (c.brands.has(b)) { sharedBrand = true; break; }
      const sim = similar(c.tokens, tk);
      const score = sameModel ? 1 : (sim >= 0.55 ? sim : (sharedBrand && sim >= 0.3 ? sim : 0));
      if (score > bestScore) { bestScore = score; best = c; }
    }
    if (best && bestScore > 0) {
      best.items.push(item);
      best.tokens = new Set([...best.tokens, ...tk]);
      best.models = new Set([...best.models, ...an.models]);
      best.brands = new Set([...best.brands, ...an.brands]);
    } else {
      clusters.push({ tokens: tk, models: an.models, brands: an.brands, items: [item] });
    }
  }

  const candidates = [];
  const rejected = [];
  for (const cluster of clusters) {
    const hosts = [...new Set(cluster.items.map((i) => i.host))];
    const channels = cluster.items.map((i) => i.source.channel).filter(Boolean);
    const body = cluster.items.map((i) => i.title).join(' ');
    let channel = channels[0] ?? 'intel';
    if (channel === 'product' && !PRODUCT_HINT.test(body) && !LAUNCH.test(body)) channel = 'intel';
    if (channel === 'intel' && PRODUCT_HINT.test(body) && LAUNCH.test(body)) channel = 'product';

    const at = Math.max(...cluster.items.map((i) => i.at));
    const occurredAt = beijingDate(at);
    const ageDays = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${occurredAt}T00:00:00Z`)) / 86400000);
    const need = Number.isFinite(minSources[channel]) ? minSources[channel] : 2;
    const window = Number.isFinite(maxAge[channel]) ? maxAge[channel] : 7;

    if (ageDays < 0) { rejected.push({ title: cluster.items[0].title, reason: '发布日期在未来' }); continue; }
    if (channel !== 'classic' && ageDays > window) { rejected.push({ title: cluster.items[0].title, reason: `超时间窗 ${ageDays} 天 > ${window}` }); continue; }
    if (hosts.length < need) { rejected.push({ title: cluster.items[0].title, reason: `来源 ${hosts.length} 域名 < ${need}` }); continue; }

    // 官方图：只认官方源里、host 在该源白名单的图
    const official = cluster.items.find((i) => i.img && /^https:\/\//.test(i.img) &&
      (i.source.hosts ?? []).some((h) => hostOf(i.img) === h.replace(/^www\./, '')));
    const slug = slugify([...cluster.tokens].slice(0, 4)) || 'story';
    const id = `${channel}-${slug}-${occurredAt.replace(/-/g, '')}`;

    const vendor = [...anchors(body).brands].sort((a, b) => body.toLowerCase().indexOf(a.toLowerCase()) - body.toLowerCase().indexOf(b.toLowerCase()))[0]
      ?? [...cluster.brands][0] ?? '';
    const line = channel === 'product' ? (CN_BRANDS.has(vendor) ? '国货自有' : '海外品牌') : '资讯';

    candidates.push({
      id,
      channel,
      line,
      title: cluster.items.slice().sort((a, b) => b.at - a.at)[0].title.trim(),
      occurredAt,
      sources: [...new Set(cluster.items.map((i) => i.link))].slice(0, 4),
      imageSourceUrl: official?.img ?? '',
      imageHost: official ? hostOf(official.img) : '',
      market: CN_BRANDS.has(vendor) ? '中国大陆' : '',
      vendor,
      scoreHint: { hosts: hosts.length, titles: cluster.items.length },
    });
  }

  const outPath = path.join(QUEUE_CANDS, `${date}.json`);
  const payload = candidates.map(({ scoreHint, ...rest }) => rest);
  if (!DRY) {
    await fsp.mkdir(QUEUE_CANDS, { recursive: true });
    await fsp.writeFile(outPath, JSON.stringify(payload, null, 2) + '\n');
  }

  const lines = {};
  for (const c of candidates) lines[c.line] = (lines[c.line] ?? 0) + 1;
  console.log(`候选采集 ${date}：${raw.length} 条原始条目 → ${clusters.length} 个事件簇 → ${candidates.length} 条达标候选${DRY ? '（dry，未写盘）' : ''}`);
  console.log('按线：' + JSON.stringify(lines));
  console.log('失败源：' + (failed.length ? failed.join('; ') : '无'));
  console.log('被丢弃原因（前 5）：' + JSON.stringify(rejected.slice(0, 5)));
  if (process.env.GITHUB_OUTPUT) {
    const kv = `candidates=${candidates.length}\nfailedSources=${failed.length}\nrawItems=${raw.length}\nclusters=${clusters.length}\n`;
    await fsp.appendFile(process.env.GITHUB_OUTPUT, kv);
  }
  if (!candidates.length) process.exitCode = 0;
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
