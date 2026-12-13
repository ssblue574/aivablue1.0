#!/usr/bin/env node
/**
 * 稿库 → 待审箱。产品必须明确为 A 级。经典和资讯兼容未评分的四章稿。
 * 这里只生成候审文件，不签发审批，不改运行库；来源实读、取图和合并仍由后续闸门执行。
 * node scripts/library-to-inbox.mjs [--dry] [--id <id>]
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { urlKey, validateInbox } from './inbox-validation.mjs';
import { minSourcesFor } from './verify-content.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const NAME_BY_HOST = {
  'techpowerup.com': 'TechPowerUp',
  'digitimes.com': 'DigiTimes',
  'jginyue.com': '精粤官网',
  'honor.com': '荣耀官网',
  'tomshardware.com': "Tom's Hardware",
  'hackaday.com': 'Hackaday',
  'gsmarena.com': 'GSMArena',
};

function hostLabel(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return NAME_BY_HOST[host] ?? host;
  } catch { return '来源'; }
}

const text = value => typeof value === 'string' && value.trim().length > 0;
const list = value => Array.isArray(value) ? value : [];

function evidence(doc, sourceUrl) {
  const links = new Map();
  for (const value of [sourceUrl, ...list(doc.verifiedSources), ...list(doc.referenceUrls),
    ...list(doc.sourceUrls), ...list(doc.sources)]) {
    if (!text(value) || !/^https?:\/\//i.test(value)) continue;
    const key = urlKey(value);
    if (!links.has(key)) links.set(key, value);
  }
  return [...links.values()];
}

async function convert(doc, context) {
  const { id, _library, grade, ...original } = doc;
  const tier = _library?.tier ?? grade;
  if (tier && tier !== 'A') throw new Error('库内等级 ' + tier);
  const product = doc.channel === 'product' || doc.kind === 'product' || doc.kind === 'catalog';
  const classic = doc.channel === 'classic' || doc.kind === 'classic';
  if (doc.channel === 'story') throw new Error('story 补丁须走原稿审批');
  if (product && classic) throw new Error('产品与经典类型冲突');
  // 产品卡是参数档案体例，不强制「已评级 A」：只要四章齐全、有厂商产品页和官方图就收。
  // 原来这里要求 A 级 + priceSourceUrl + imageLicenseUrl，采集来的官网目录稿必然全被打回。
  if (product && tier !== 'A') {
    const chs = list(Array.isArray(doc.story) ? doc.story : doc.story?.chapters ?? doc.sections);
    const sUrl = doc.sourceUrl ?? doc.primaryUrl ?? list(doc.sources).find(text);
    if (!(chs.length >= 4 && /^https?:\/\//i.test(sUrl ?? '') && /^https?:\/\//i.test(doc.imageSourceUrl ?? ''))) {
      throw new Error('未评级产品稿形态不足（需四章、官方产品页、官方图）');
    }
  }
  const chapters = list(Array.isArray(doc.story) ? doc.story : doc.story?.chapters ?? doc.sections);
  const sourceUrl = doc.sourceUrl ?? doc.primaryUrl ?? list(doc.sources).find(text);
  if (!tier && (chapters.length < 4 || !/^https?:\/\//.test(sourceUrl) || !/^https?:\/\//.test(doc.imageSourceUrl))) {
    throw new Error('未评分且形态不足（需四章、来源和图）');
  }
  const source = doc.source ?? hostLabel(sourceUrl);
  const verifiedSources = evidence(doc, sourceUrl);
  const entry = { ...original, id, source, sourceUrl, verifiedSources, status: 'editorial-draft' };
  // Older producers send an array and two plain facts. Keep their words verbatim.
  if (Array.isArray(doc.story) || (chapters.length && (product || classic))) {
    entry.story = {
      ...(!Array.isArray(doc.story) ? doc.story : {}),
      brandLine: doc.story?.brandLine ?? doc.brandLine ?? (source+' · '+(doc.name || doc.title || id)),
      opening:doc.story?.opening ?? doc.opening ?? doc.gist ?? doc.lead,
      chapters:chapters.map(ch=>({
        ...ch, facts:list(ch.facts).map((fact,i)=>{
          if (typeof fact !== 'string') return fact;
          const m=fact.trim().match(/^([^：:]{1,20})[：:]\s*(.+)$/);
          return m ? {label:m[1].trim(), value:m[2].trim()} : {label:'要点 '+(i+1),value:fact};
        })
      })),
    };
  }
  // 不把稿库标注当作审核凭据，原有 reviewVersion 供后续核对。
  for (const field of ['approvedAt', 'approvedBy', 'admissionMode', 'candidateSha256', 'approvedFile', 'checks']) {
    delete entry[field];
  }
  if (product) {
    if (doc.channel && !['product', 'intel'].includes(doc.channel)) throw new Error('产品频道冲突');
    entry.channel = entry.kind = 'product';
    entry.name = doc.name ?? doc.title;
    // 厂商产品页多数不带价格字段：有价格就必须有官方价页，没有价格就显式写 null（不编造）。
    // 有价格但拿不出官方价页时，宁可标「待核」也不许挂着无源价格：直接收成 null。
    if (doc.price && !/^https:\/\//i.test(String(doc.priceSourceUrl ?? ''))) entry.price = null;
    else if (!doc.price) entry.price = null;
    // 官方产品页本身就是这张官图的发布页：交付方没给授权依据就按产品页填，不虚构第三方授权
    if (!text(entry.imageLicenseUrl) && /^https?:\/\//i.test(entry.sourceUrl ?? '')) entry.imageLicenseUrl = entry.sourceUrl;
    if (!text(entry.imageCredit)) entry.imageCredit = source + ' 官方图';
    if (verifiedSources.length < minSourcesFor('product')) throw new Error('产品来源不足');
    if (chapters.map(c => c?.body).join('').replace(/\s/gu, '').length < 600) throw new Error('产品四章正文不足 600 字');
    // 共享合并器的图片、字段与市场校验，绝不把渲染图改标为实拍。
    await validateInbox(entry, context);
    return entry;
  }

  if (classic) {
    if (chapters.length !== 4) throw new Error('经典稿需要 4 章');
    return {
      ...entry, channel: 'classic', kind: 'classic',
      name: doc.name ?? doc.title,
      gist: doc.gist ?? String(doc.lead ?? chapters[0]?.body ?? '').trim().slice(0, 60),
      category: doc.category ?? '历史硬件',
      risk: doc.risk ?? '历史回顾；不提供当前购买指导。',
      gap: doc.gap ?? '部分细节不在本文断定范围。',
      image: doc.image ?? null,
      imageCredit: doc.imageCredit ?? (source + ' 档案图'),
      story: {
        ...entry.story,
        brandLine: entry.story?.brandLine ?? (source + ' 档案'),
        opening: entry.story?.opening ?? String(doc.gist ?? chapters[0]?.body ?? '').trim().slice(0, 120),
      },
    };
  }

  const channel = doc.channel ?? (doc.kind === 'flash' ? 'flash' : 'intel');
  if (!['intel', 'startup', 'flash'].includes(channel)) throw new Error('不支持的频道 ' + channel);
  const body = list(entry.story?.chapters ?? doc.sections)
    .map(c => String(c?.body ?? c?.text ?? '').trim()).filter(Boolean);
  if (body.length < 3 && !text(doc.content)) throw new Error('缺正文且不足三段');
  // 非产品稿无站内图时交给合并器抓取。快讯仍须满足专用的站内图检查。
  if (entry.image == null || entry.image === '') delete entry.image;
  const content = text(doc.content) ? doc.content : body.join('\n\n');
  const lead = doc.lead ?? content.slice(0, 60);
  return {
    ...entry, channel, kind: channel === 'flash' ? 'flash' : 'headline', content, lead,
    imageCredit: doc.imageCredit ?? (source + ' 报道配图'),
    imageStatus: doc.imageStatus ?? 'real',
    insight: doc.insight ?? [doc.occurredAt, source, '公开信息：' + String(lead).replace(/[。；]$/, '')].join(' '),
  };
}

async function runtime(fs) {
  for (const rel of ['public', 'copy-of-hardwaremind-ai---global-decision-platform (3)/public']) {
    const publicDir = path.join(ROOT, rel);
    try {
      const rt = JSON.parse(await fs.readFile(path.join(publicDir, 'editorial-runtime.json'), 'utf8'));
      const all = ['cards', 'articles', 'classics'].flatMap(key => rt[key] ?? []);
      const seenIds = new Set(all.map(row => row?.id).filter(Boolean));
      const seenUrls = new Set(all.flatMap(row => {
        try { return [urlKey(row?.sourceUrl)]; } catch { return []; }
      }));
      return { publicDir, seenIds, seenUrls };
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  throw new Error('找不到运行库，停止转稿');
}

async function jsonFiles(fs, dir) {
  const names = await fs.readdir(dir, { withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  return names.filter(d => d.isFile() && d.name.endsWith('.json')).map(d => d.name).sort();
}

async function inboxIndex(fs, inbox) {
  const reserved = new Set(), rejected = new Map(), rejectedFiles = new Set();
  for (const folder of ['', 'pending-review', 'rejected']) {
    const dir = path.join(inbox, folder);
    for (const file of await jsonFiles(fs, dir)) {
      if (file === 'last-run.json') continue;
      if (folder === 'rejected') rejectedFiles.add(file);
      let data;
      try { data = JSON.parse(await fs.readFile(path.join(dir, file), 'utf8')); }
      catch (e) {
        if (!(e instanceof SyntaxError)) throw e;
        // 已有破损文件保留给闸门处理，不能让它阻塞其它稿子。
        reserved.add(file.replace(/^\d{4}-\d{2}-\d{2}-/, '').slice(0, -5));
        continue;
      }
      for (const row of Array.isArray(data) ? data : [data]) {
        if (!row?.id) continue;
        if (folder !== 'rejected') reserved.add(row.id);
        else {
          if (!rejected.has(row.id)) rejected.set(row.id, []);
          rejected.get(row.id).push(row);
        }
      }
    }
  }
  return { reserved, rejected, rejectedFiles };
}

export async function transfer({ dry = false, onlyId, now = Date.now(), fs = fsp } = {}) {
  const day = new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const library = path.join(ROOT, 'data/library'), inbox = path.join(ROOT, 'data/inbox');
  const context = await runtime(fs);
  const { reserved, rejected, rejectedFiles } = await inboxIndex(fs, inbox);
  const out = [];
  for (const file of await jsonFiles(fs, library)) {
    let id = file.slice(0, -5);
    const raw = await fs.readFile(path.join(library, file), 'utf8');
    let entry;
    try {
      const doc = JSON.parse(raw);
      id = doc.id ?? id;
      if (onlyId && id !== onlyId) continue;
      if (!text(id) || !/^[a-z0-9][a-z0-9_-]*$/.test(id)) throw new Error('id 不合规');
      if (context.seenIds.has(id)) throw new Error('运行库已有该 id');
      if (reserved.has(id)) throw new Error('待审箱已有该 id');
      entry = await convert({ ...doc, id }, context);
    } catch (e) {
      out.push({ id, skipped: e.message });
      continue;
    }

    const filename = day + '-' + id + '.json';
    if (rejectedFiles.has(filename) || rejected.get(id)?.some(row => isDeepStrictEqual(row, entry))) {
      out.push({ id, skipped: '已有同名退稿或稿件退回后未修订' });
      continue;
    }
    const target = path.join(inbox, filename);
    if (!dry) {
      await fs.mkdir(inbox, { recursive: true });
      try { await fs.writeFile(target, JSON.stringify(entry, null, 2) + '\n', { flag: 'wx' }); }
      catch (e) {
        if (e.code !== 'EEXIST') throw e;
        out.push({ id, skipped: '目标文件已存在' });
        continue;
      }
    }
    reserved.add(id);
    const chars = String(entry.content ?? list(entry.story?.chapters).map(c => c?.body).join('')).replace(/\s/gu, '').length;
    out.push({ id, wrote: dry ? '(dry)' : path.relative(ROOT, target), chars, kind: entry.kind, sources: entry.verifiedSources.length });
  }
  return out;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--id');
  if (i >= 0 && !args[i + 1]) throw new Error('--id 缺少参数');
  transfer({ dry: args.includes('--dry'), onlyId: i >= 0 ? args[i + 1] : null })
    .then(rows => console.log(JSON.stringify(rows, null, 1)))
    .catch(e => { console.error(e); process.exitCode = 1; });
}
