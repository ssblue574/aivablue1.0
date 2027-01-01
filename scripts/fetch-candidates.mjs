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
 *   - 产品只保留同一厂商白名单内的可选图片线索，无图不降分，不下载图片
 */

import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requestPublic } from './fetch-cover.mjs';
import { discover, discoveryOf } from './product-discovery.mjs';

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

/** 图片来源域名是否属于该源白名单域名的同一主域（允许 img./cdn. 子域）。 */
function hostIn(host, list) {
  if (!host) return false;
  const root = (h) => h.replace(/^www\./, '').split('.').slice(-2).join('.');
  return (list ?? []).some((h) => {
    const w = h.replace(/^www\./, '');
    return host === w || host.endsWith(`.${w}`) || root(host) === root(w);
  });
}

/** 交易帖、传闻、教程、合集、模组这类“非新品”标题，product 线一律不收。 */
const NOISE = /\b(?:deals?|discount|price (?:drop|cut|slash)|save\s+\$|how to|modder|modding|trailer|rumou?r|leak(?:ed)?|concept|mock ?up|game awards|best (?:buy|deals)|podcast|opinion|why i|i tested|hands-?on|review:)\b/i;

/** 财报、人事、法务、游戏内容这类不进科技/资讯线。 */
const INTEL_NOISE = /\b(?:revenue|yoy|mom|profit|earnings|shareholders?|stock|price target|acquire[sd]?|acquisition|lawsuit|sues|tariffs?|sanctions?|ceo|cfo|appoints?|resign\w*|open-world|racing game|esports|dlc|patch notes|season pass|remaster|sequel|franchise)\b|\bgames? announced\b/i;

/** 促销帖、预测、传闻、改装作业：科技线也不要。 */
const INTEL_NOISE2 = /\b(?:discount|cyber week|black friday|sale|forecast|reportedly|rumou?r|mod|subscription plan|free trial|giveaway|shipments?|market|slump|demand|outlook|industry|sees)\b/i;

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
    // 图片优先取订阅源自带的官方配图：Atom 的 <link rel="enclosure">、RSS 的 <enclosure>、media:content/thumbnail。
    const atomEnclosure = block.match(/<link[^>]+rel="enclosure"[^>]+href="([^"]+)"/i)
      || block.match(/<link[^>]+href="([^"]+)"[^>]+rel="enclosure"/i);
    const img = (atomEnclosure || [])[1] ||
      (block.match(/<enclosure[^>]+url="([^"]+)"/i) || [])[1] ||
      (block.match(/<media:content[^>]+url="([^"]+)"/i) || [])[1] ||
      (block.match(/<media:thumbnail[^>]+url="([^"]+)"/i) || [])[1] ||
      (body.match(/<img[^>]+src="([^"]+)"/i) || [])[1] || '';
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

/** 中文厂商官网多数没有 RSS，只能扒新闻列表页。用站点配置里的 linkPattern 圈出条目，再在相邻区块里取标题/图/日期。 */
function parseHtmlList(html, source) {
  const items = [];
  const cfg = source.html ?? {};
  const linkRe = new RegExp(`<a[^>]+href="(${cfg.linkPattern || '[^"]+'})"`, 'gi');
  const hits = [...html.matchAll(linkRe)];
  for (let i = 0; i < hits.length; i += 1) {
    const start = hits[i].index;
    const end = i + 1 < hits.length ? hits[i + 1].index : Math.min(html.length, start + 4000);
    const block = html.slice(start, end);
    let href = hits[i][1];
    if (!/^https?:/.test(href)) href = new URL(href, source.feed).toString();
    const rawTitle = (block.match(/<h[1-4][^>]*class="[^"]*(slogan_)?title[^"]*"[^>]*>([\s\S]*?)<\/h[1-4]>/i) || [])[2]
      || (block.match(/<h[1-4][^>]*>([\s\S]{12,}?)<\/h[1-4]>/i) || [])[1]
      || (block.match(/alt="([^"]{12,})"/i) || [])[1]
      || '';
    const title = decodeEntities(rawTitle.replace(/<[^>]+>/g, '')).trim();
    // 懒加载占位图不能当封面：优先 data-src / data-pc，其次不含 lazyload 字样的 src
    let img = (block.match(/data-src="([^"]+)"/i) || [])[1]
      || (block.match(/data-pc="([^"]+)"/i) || [])[1]
      || (block.match(/src="([^"]+\.(?:jpe?g|png|webp)[^"]*)"/i) || [])[1] || '';
    if (img && !/^https?:/.test(img)) img = new URL(img, cfg.imgBase || source.feed).toString();
    const dateText = (block.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/) || []);
    const at = dateText.length
      ? Date.UTC(Number(dateText[1]), Number(dateText[2]) - 1, Number(dateText[3]))
      : Date.now();
    if (!title || title.length < 12) continue;
    if (items.some((x) => x.link === href)) continue;
    items.push({ title, link: href, at, img: img.replace(/&amp;/g, '') });
  }
  return items.map((it) => ({ ...it, feedUrl: source.feed }));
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

/** 图片能不能直接取到：GET 一次只看响应头，不落盘。返回空串表示可用。 */
async function checkImage(url) {
  try {
    const res = await fetch(url, { headers: { accept: 'image/*,*/*;q=0.8' }, signal: AbortSignal.timeout(15000), redirect: 'follow' });
    const ct = res.headers.get('content-type') ?? '';
    try { await res.body?.cancel(); } catch { /* ignore */ }
    if (!res.ok) return `HTTP ${res.status}`;
    if (!/^image\//i.test(ct)) return `非图片 ${ct || '-'}`;
    return '';
  } catch (e) {
    return String(e?.message || e).slice(0, 40);
  }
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
  if (source.kind === 'html') {
    const html = await res.text();
    return parseHtmlList(html, source);
  }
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
  // Both scheduled workflows already persist this day's combined file.
  // A failed feed does not discard today's successful collections.
  const extra = Promise.allSettled([
    import('./fetch-extra-products.mjs').then(m => m.run({ day:date, dry:true })),
    import('./fetch-extra-editorial.mjs').then(m => m.collect(date, maxAge)),
  ]);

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
      const isProduct = source.channel === 'product';
      const launch = LAUNCH.test(it.title);
      const gate = isMedia
        ? (PRODUCT_HINT.test(it.title) || launch || anchors(it.title).models.size > 0)
        : ((accept ? accept.test(it.title) : true) || PRODUCT_HINT.test(it.title));
      // 产品线只收“真的上新/发布”，博客随笔、研究公告、教程都不算
      if (!gate || (isProduct && !launch)) continue;
      if (!it.title || it.title.length < 12) continue;
      raw.push({ ...it, source, host: hostOf(it.link) || hostOf(source.feed) });
      n += 1;
      if (n >= 60) break;
    }
  });

  // 聚类：同一事件的多家报道合成一条候选，来源数就是不同域名数。
  // 判同只跟「簇代表标题」比，不允许链式漂移（否则会像 CarPlay 簇里混进 GTA6 模组帖）。
  const clusters = [];
  for (const item of raw) {
    const tk = new Set(tokens(item.title));
    if (!tk.size) continue;
    const an = anchors(item.title);
    let best = null;
    let bestScore = 0;
    for (const c of clusters) {
      const sameModel = [...an.models].some((m) => c.models.has(m));
      const simRep = similar(c.rep, tk);
      let score = 0;
      if (sameModel && simRep >= 0.25) score = 1;
      else if (simRep >= 0.6) score = 0.6 + simRep;
      else if (simRep >= 0.5 && [...an.brands].some((b) => c.brands.has(b))) score = 0.5;
      if (score > bestScore) { bestScore = score; best = c; }
    }
    if (best && bestScore > 0) {
      best.items.push(item);
      best.models = new Set([...best.models, ...an.models]);
      best.brands = new Set([...best.brands, ...an.brands]);
    } else {
      clusters.push({ rep: tk, models: an.models, brands: an.brands, items: [item] });
    }
  }

  const candidates = [];
  const rejected = [];
  for (const cluster of clusters) {
    // 只保留跟代表标题确实同一事件的成员，标题和来源才不会对不上。
    const memberOk = (i) => {
      if (i === cluster.items[0]) return true;
      if (similar(new Set(tokens(i.title)), cluster.rep) >= 0.35) return true;
      return [...anchors(i.title).models].some((m) => cluster.models.has(m));
    };
    const members = cluster.items.filter(memberOk);
    const head = members.slice().sort((a, b) => b.at - a.at)[0];
    const repTitle = head.title.trim();
    const hosts = [...new Set(members.map((i) => i.host))];
    const channels = members.map((i) => i.source.channel).filter(Boolean);
    const body = members.map((i) => i.title).join(' ');
    let channel = channels[0] ?? 'intel';
    if (channel === 'product' && !PRODUCT_HINT.test(body) && !LAUNCH.test(body)) channel = 'intel';
    if (channel === 'intel' && PRODUCT_HINT.test(body) && LAUNCH.test(body)) channel = 'product';

    const at = Math.max(...members.map((i) => i.at));
    const occurredAt = beijingDate(at);
    const ageDays = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${occurredAt}T00:00:00Z`)) / 86400000);
    const srcWindow = members.reduce((m, i) => (Number.isFinite(i.source.maxAgeDays) ? Math.max(m, i.source.maxAgeDays) : m), 0);
    const window = srcWindow || (Number.isFinite(maxAge[channel]) ? maxAge[channel] : 7);
    const needBase = Number.isFinite(minSources[channel]) ? minSources[channel] : 2;

    // 官方图：只认官方源里、图片来源域名属于该源白名单主域的图（含 img./cdn. 子域）
    const officialImage = members.find((i) => i.source.role === 'official' && i.img && /^https:\/\//.test(i.img) && hostIn(hostOf(i.img), i.source.hosts));
    // A manufacturer's article can be a lead without an image. Check its own
    // origin, not an image host or the publisher of another member's article.
    const manufacturerLink = (raw, hosts) => {
      try {
        const u=new URL(raw);
        return u.protocol==='https:' && !u.username && !u.password && !u.port &&
          (hosts??[]).some(s=>{
            const h=s.toLowerCase().replace(/^www\./,'');
            return h && (u.hostname===h || u.hostname.endsWith('.'+h));
          });
      } catch { return false; }
    };
    const official = channel !== 'product' ? officialImage :
      members.find(i => i.source.role==='official' && manufacturerLink(i.link,i.source.hosts));
    // 官方新闻稿单源放行：厂商自己发的就是一手来源，不必等第二家媒体转
    const officialSingle = !!official && channel !== 'classic';
    // 专业站单源放行：TechPowerUp/DigiTimes/Ars 这类跑一线的专业站，一家就够；聚合号、门户号不算
    const profHost = members.some((i) => i.source.professional && hosts.includes(i.host)) ? [...hosts].find((h) => members.some((i) => i.host === h && i.source.professional)) : null;
    const singleSourceOk = channel !== 'product' && hosts.length === 1 && !!profHost;
    const need = (officialSingle || singleSourceOk) ? 1 : needBase;

    if (ageDays < 0) { rejected.push({ title: repTitle, reason: '发布日期在未来' }); continue; }
    if (channel !== 'classic' && ageDays > window) { rejected.push({ title: repTitle, reason: `超时间窗 ${ageDays} 天 > ${window}` }); continue; }
    // 产品卡是“今天有什么新货”，不是补历史，超过一周就不当新品发
    if (channel === 'product' && ageDays > 7) { rejected.push({ title: repTitle, reason: `产品超出上新窗口 ${ageDays} 天 > 7` }); continue; }
    if (hosts.length < need) { rejected.push({ title: repTitle, reason: `来源 ${hosts.length} 个独立域名 < ${need}` }); continue; }
    if (channel === 'product' && NOISE.test(repTitle)) { rejected.push({ title: repTitle, reason: '交易/传闻/教程类噪声' }); continue; }
    if (channel === 'intel' && INTEL_NOISE.test(repTitle)) { rejected.push({ title: repTitle, reason: '财报/人事/游戏类噪声' }); continue; }
    if (channel === 'intel' && INTEL_NOISE2.test(repTitle)) { rejected.push({ title: repTitle, reason: '促销/预测/传闻类噪声' }); continue; }
    const anyImg = members.find((i) => i.img && /^https:\/\//.test(i.img));
    const img = channel === 'product'
      ? (official && manufacturerLink(official.img,official.source.hosts) ? official.img : '')
      : (official?.img ?? anyImg?.img ?? '');
    const slug = slugify([...cluster.rep].slice(0, 4)) || 'story';
    const id = `${channel}-${slug}-${occurredAt.replace(/-/g, '')}`;

    const vendor = [...anchors(body).brands].sort((a, b) => body.toLowerCase().indexOf(a.toLowerCase()) - body.toLowerCase().indexOf(b.toLowerCase()))[0]
      ?? [...cluster.brands][0] ?? '';
    const srcLine = members.map((i) => i.source.line).find(Boolean);
    const line = srcLine ?? (channel === 'product' ? (CN_BRANDS.has(vendor) ? '国货自有' : '海外品牌')
      : channel === 'classic' ? '精选' : '资讯');

    candidates.push({
      id,
      channel,
      line,
      title: official ? official.title.trim() : repTitle,
      occurredAt,
      sourceUrl: (channel==='product' && official ? official : members[0])?.link ?? '',
      sources: [...new Set((channel==='product' && official ? [official,...members] : members).map(i=>i.link))].slice(0, 4),
      imageSourceUrl: img,
      imageHost: img ? hostOf(img) : '',
      official: officialSingle,
      // 官方稿放宽时间窗（如荣耀 60 天），随候选下发，计划脚本按此判定
      ...(srcWindow ? { sourceMaxAgeDays: srcWindow } : {}),
      singleSourceOk,
      market: CN_BRANDS.has(vendor) ? '中国大陆' : '',
      vendor,
      scoreHint: { hosts: hosts.length, titles: members.length },
    });
  }

  // 产品线索只读页面。图片地址不授权下载，也不影响产品是否进入核验。
  const checked = [];
  await Promise.all(candidates.map(async (c) => {
    if (c.channel==='product') { checked.push(c); return; }
    if (!c.imageSourceUrl) { rejected.push({ title: c.title, reason: '无图' }); return; }
    const err = await checkImage(c.imageSourceUrl);
    if (err) { rejected.push({ title: c.title, reason: `图片不可取（${err}）` }); return; }
    checked.push(c);
  }));
  candidates.length = 0;
  for (const c of checked) candidates.push(c);

  // 首源正文摘要（最多 2600 字），给写稿方当素材；抓不到就留空，不影响候选成立
  const deadline = AbortSignal.timeout(60000);
  const excerptOf = async (url) => {
    if (!url) return '';
    try {
      const res = await requestPublic(url, 'page', { signal: deadline });
      if (res.status !== 200 || !/text\/html/i.test(res.headers?.['content-type'] ?? '')) return '';
      const html = res.bytes.toString('utf8');
      const body = html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<(br|\/p|\/div|\/li|\/h\d)[^>]*>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;|&#160;/g, ' ')
        .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
      return body.slice(0, 2600);
    } catch { return ''; }
  };
  let cursor = 0;
  const workers = Array.from({ length: 6 }, async () => {
    while (cursor < candidates.length && !deadline.aborted) {
      const c = candidates[cursor];
      cursor += 1;
      c.excerpt = await excerptOf(c.sourceUrl);
    }
  });
  await Promise.all(workers);

  const outPath = path.join(QUEUE_CANDS, `${date}.json`);
  const previous = await fsp.readFile(outPath,'utf8').then(JSON.parse).catch(e=>{
    if (e.code==='ENOENT') return [];
    throw e;
  });
  if (!Array.isArray(previous)) throw Error('当天候选格式异常，保留原件');
  const merged = new Map(previous.map(x=>[x.id,x]));
  for (const {scoreHint,...item} of candidates) merged.set(item.id,item);
  for (const [i,batch] of (await extra).entries()) {
    if (batch.status==='rejected') { failed.push(['补充产品','补充编辑'][i]+': '+batch.reason.message); continue; }
    for (const item of batch.value) {
      const old = merged.get(item.id);
      // A first publication read from the release itself supersedes a feed update.
      if (!old || (item.channel === 'flash' && item.publicationChecked === true &&
          old.channel === 'flash' && old.sourceUrl === item.sourceUrl)) merged.set(item.id,item);
    }
  }
  // Keep old snapshots intact. Apply the same product-only policy to the combined
  // new RSS + catalogue batch before writing any new product candidates.
  const existingIds = new Set(previous.map(x=>x.id));
  const incoming = [...merged.values()].filter(x=>x.channel==='product'&&!existingIds.has(x.id));
  if (capacity.productDiscovery) {
    for (const row of previous) if (row.channel==='product') merged.set(row.id,row);
    for (const x of incoming) merged.delete(x.id);
    for (const x of discover(incoming,capacity.productDiscovery,(row,reason)=>rejected.push({title:row.title??row.name,reason}))) {
      const {brand,brandCountry,brandOriginUrl}=discoveryOf(x);
      merged.set(x.id,{...x,brand,brandCountry,brandOriginUrl});
    }
  }
  const payload = [...merged.values()];
  if (!DRY) {
    await fsp.mkdir(QUEUE_CANDS, { recursive: true });
    await fsp.writeFile(outPath, JSON.stringify(payload, null, 2) + '\n');
  }

  const lines = {};
  for (const c of payload) lines[c.line] = (lines[c.line] ?? 0) + 1;
  console.log(`候选采集 ${date}：${raw.length} 条原始条目 → ${clusters.length} 个事件簇 → ${candidates.length} 条达标候选${DRY ? '（dry，未写盘）' : ''}`);
  console.log('合计研究线索（不含独立产品目录，非入库数）：' + JSON.stringify(lines));
  console.log('失败源：' + (failed.length ? failed.join('; ') : '无'));
  console.log('被丢弃原因（前 5）：' + JSON.stringify(rejected.slice(0, 5)));
  const reasonHist = {};
  for (const r of rejected) {
    const k = r.reason.replace(/\s*\d+.*$/, '').trim();
    reasonHist[k] = (reasonHist[k] ?? 0) + 1;
  }
  console.log('丢弃原因分布：' + JSON.stringify(reasonHist));
  if (process.env.GITHUB_OUTPUT) {
    const kv = `candidates=${payload.length}\nfailedSources=${failed.length}\nrawItems=${raw.length}\nclusters=${clusters.length}\n`;
    await fsp.appendFile(process.env.GITHUB_OUTPUT, kv);
  }
  if (!candidates.length) process.exitCode = 0;
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
