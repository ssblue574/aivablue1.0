#!/usr/bin/env node
/**
 * 稿库 → 待审箱：把 data/library/ 里 A 级稿的四章正文拼成平台正文，写进 data/inbox/。
 *
 * 稿库评分（scripts/library.mjs）管“能不能算合格稿”，这里只做形态转换：
 * story.chapters 四段 → content 正文四段（平台正文按段落存，不带小标题）。
 *
 * 用法：
 *   node scripts/library-to-inbox.mjs            # 只转 A 级，写 data/inbox/
 *   node scripts/library-to-inbox.mjs --dry      # 只打印
 *   node scripts/library-to-inbox.mjs --id <id>  # 只转一条
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIB = path.join(ROOT, 'data/library');
const INBOX = path.join(ROOT, 'data/inbox');

const NAME_BY_HOST = {
  'techpowerup.com': 'TechPowerUp',
  'digitimes.com': 'DigiTimes',
  'jginyue.com': '精粤官网',
  'honor.com': '荣耀官网',
  'tomshardware.com': "Tom's Hardware",
  'hackaday.com': 'Hackaday',
  'gsmarena.com': 'GSMArena',
};

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : fallback;
}

function hostLabel(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return NAME_BY_HOST[host] ?? host;
  } catch { return '来源'; }
}

function chaptersOf(doc) {
  // 交付方有两种写法：story.chapters 数组，或 story 本身就是章节数组。两种都收。
  const ch = Array.isArray(doc?.story) ? doc.story : (doc?.story?.chapters ?? doc?.sections ?? []);
  return ch.map((c) => String(c?.body ?? c?.text ?? '').trim()).filter(Boolean);
}
function chaptersRaw(doc) {
  const ch = Array.isArray(doc?.story) ? doc.story : (doc?.story?.chapters ?? doc?.sections ?? []);
  return Array.isArray(ch) ? ch : [];
}

/** 运行库里已存在的 id（cards / articles / classics 三处都算） */
async function runtimeIds() {
  const ids = new Set();
  for (const rel of ['public', 'copy-of-hardwaremind-ai---global-decision-platform (3)/public']) {
    try {
      const rt = JSON.parse(await fsp.readFile(path.join(ROOT, rel, 'editorial-runtime.json'), 'utf8'));
      for (const g of ['cards', 'articles', 'classics']) {
        for (const x of rt[g] ?? []) if (x?.id) ids.add(String(x.id));
      }
      break;
    } catch (e) { if (e?.code !== 'ENOENT') continue; }
  }
  return ids;
}

/** 候选池里的放行标记：采集器判过「官方稿/一线专业站单源可放行」的，入库时继承下来 */
async function candidateFlags() {
  const map = new Map();
  const dir = path.join(ROOT, 'data', 'queue', 'candidates');
  let files = [];
  try { files = (await fsp.readdir(dir)).filter((f) => f.endsWith('.json')); } catch { return map; }
  for (const f of files) {
    try {
      const arr = JSON.parse(await fsp.readFile(path.join(dir, f), 'utf8'));
      for (const x of Array.isArray(arr) ? arr : [arr]) {
        if (!x?.id) continue;
        map.set(String(x.id), {
          official: x.official === true,
          singleSourceOk: x.singleSourceOk === true,
          sources: Array.isArray(x.sources) ? x.sources : [],
        });
      }
    } catch { /* 坏文件跳过 */ }
  }
  return map;
}

/** 交付方的 facts 常写成「标签：值」的字符串；平台要求 {label,value} 对象。这里只做机械拆分，不补内容。 */
function normalizeFacts(chapters) {
  return chapters.map((c) => {
    const facts = Array.isArray(c?.facts) ? c.facts : [];
    const norm = facts.map((f) => {
      if (f && typeof f === 'object' && !Array.isArray(f) && typeof f.label === 'string' && typeof f.value === 'string') return f;
      const raw = String(f ?? '').trim();
      const m = raw.match(/^([^：:]{1,20})[：:]\s*(.+)$/);
      return m ? { label: m[1].trim(), value: m[2].trim() } : { label: '要点', value: raw };
    }).filter((f) => f.label && f.value);
    return { ...c, facts: norm };
  });
}

/** 运行库 */
async function main() {
  const dry = process.argv.includes('--dry');
  const onlyId = arg('--id');
  const files = (await fsp.readdir(LIB)).filter((f) => f.endsWith('.json'));
  const out = [];
  // 已经在运行库里的 id 不再重复转：否则每一轮都把老稿重新丢进待审箱，
  // 闸门按「重复 id」退回，制造一堆 .reason.txt 噪音（12-12 起每天几十条）。
  const liveIds = await runtimeIds();
  const flags = await candidateFlags();
  for (const file of files) {
    const doc = JSON.parse(await fsp.readFile(path.join(LIB, file), 'utf8'));
    const id = String(doc.id ?? file.replace(/\.json$/, ''));
    if (onlyId && id !== onlyId) continue;
    if (liveIds.has(id)) { out.push({ id, skipped: '运行库已有该 id' }); continue; }
    const grade = doc._library?.tier ?? doc.grade ?? null;
    // 未评分（tier 缺失）不再直接丢弃：交付方常常只推文件、不跑评分。
    // 形态够（四章、有源、有图）就按 A 级放行，形态不够仍跳过。
    const untiered = grade === null || grade === undefined || grade === '';
    const chaptersAll = chaptersRaw(doc);
    const hasSource = /^https?:\/\//.test(String(doc.sourceUrl ?? ''));
    const hasImage = /^https?:\/\//.test(String(doc.imageSourceUrl ?? ''));
    const isProductDoc = doc.channel === 'product' || doc.kind === 'product';
    // 产品卡是参数卡体例，不要求四章；只要有名字、gist、官方图、一条来源就算形态完整
    const shapeOk = isProductDoc
      ? Boolean(String(doc.name ?? doc.title ?? '').trim()) && Boolean(String(doc.gist ?? '').trim()) && hasImage && (hasSource || (Array.isArray(doc.sources) && doc.sources.length > 0))
      : chaptersAll.length >= 4 && hasSource && hasImage;
    if (!untiered && grade !== 'A') { out.push({ id, skipped: `库内等级 ${grade}` }); continue; }
    if (untiered && !shapeOk) {
      out.push({ id, skipped: `未评分且形态不足（章节 ${chaptersAll.length}、来源 ${hasSource ? '有' : '无'}、图 ${hasImage ? '有' : '无'}）` });
      continue;
    }

    // 产品线：产品卡走卡片通道（不是文章），字段按合并器要求给全；
    // 图片用候选里的厂商官方渲染图，由合并运行器下载转 webp 自托管。
    if (doc.channel === 'product' || doc.kind === 'product') {
      const chapters = chaptersRaw(doc);
      const srcList = [...new Set([
        String(doc.sourceUrl ?? ''),
        ...(Array.isArray(doc.sources) ? doc.sources : []),
        ...(Array.isArray(doc.referenceUrls) ? doc.referenceUrls : []),
        ...(Array.isArray(doc.verifiedSources) ? doc.verifiedSources : []),
      ].filter((u) => /^https?:\/\//.test(String(u))))];
      const sourceUrlP = String(doc.sourceUrl ?? srcList[0] ?? '');
      const product = {
        id,
        channel: 'product',
        kind: 'product',
        name: String(doc.name ?? doc.title ?? '').trim(),
        gist: String(doc.gist ?? '').trim(),
        category: String(doc.category ?? '').trim(),
        state: String(doc.state ?? '已发布').trim(),
        market: String(doc.market ?? '中国大陆').trim(),
        source: String(doc.source ?? hostLabel(sourceUrlP)).trim(),
        sourceUrl: sourceUrlP,
        verifiedSources: srcList,
        imageSourceUrl: String(doc.imageSourceUrl ?? ''),
        imageCredit: String(doc.imageCredit ?? `${hostLabel(sourceUrlP)} 官方图`).trim(),
        imageStatus: 'real',
        occurredAt: String(doc.occurredAt ?? '').slice(0, 10),
        risk: String(doc.risk ?? '').trim(),
        gap: String(doc.gap ?? '').trim(),
        ...(doc.price ? { price: doc.price } : {}),
        ...(Array.isArray(doc.specs) && doc.specs.length ? { specs: doc.specs } : {}),
        // 平台产品卡 story 必须带 brandLine/opening；这两行按来源与 gist 补齐，四章正文一字不动
        ...(chapters.length ? { story: {
          brandLine: String(doc.story?.brandLine ?? `${String(doc.source ?? hostLabel(sourceUrlP)).trim()} 产品档案`).trim(),
          opening: String(doc.story?.opening ?? doc.gist ?? chapters[0]?.body ?? '').trim().slice(0, 120),
          chapters: normalizeFacts(chapters),
        } } : {}),
        ...(doc.line ? { line: doc.line } : {}),
        // 合并运行器抓官方图时要有「授权依据」链接：厂商官网产品页本身就是这张图的发布页，
        // 交付方没给就按产品页填，不虚构第三方授权。
        imageLicenseUrl: String(doc.imageLicenseUrl ?? sourceUrlP).trim(),
        ...((doc.official === true || flags.get(id)?.official === true) ? { official: true } : {}),
        ...((doc.singleSourceOk === true || flags.get(id)?.singleSourceOk === true) ? { singleSourceOk: true } : {}),
        status: 'editorial-draft',
      };
      const targetP = path.join(INBOX, `${product.occurredAt}-${id}.json`);
      if (!dry) await fsp.writeFile(targetP, `${JSON.stringify(product, null, 2)}\n`);
      const charsP = chapters.map((c) => String(c?.body ?? '')).join('').replace(/\s/gu, '').length;
      out.push({ id, wrote: dry ? '(dry)' : path.relative(ROOT, targetP), chars: charsP, kind: 'product' });
      continue;
    }

    // 经典线：稿库四章 story 原样带过去，平台按经典卡入库（2026-12-12 起支持新建）
    if (doc.channel === 'classic' || doc.kind === 'classic') {
      const chapters = chaptersRaw(doc);
      if (chapters.length !== 4) { out.push({ id, skipped: `经典稿 ${chapters.length} 章（需 4 章）` }); continue; }
      const sourceUrl0 = String(doc.sourceUrl ?? '');
      const refs0 = Array.isArray(doc.referenceUrls) ? doc.referenceUrls : [];
      const occurred0 = String(doc.occurredAt ?? '').slice(0, 10);
      const classic = {
        id,
        channel: 'classic',
        kind: 'classic',
        name: String(doc.name ?? doc.title ?? '').trim(),
        gist: String(doc.gist ?? doc.lead ?? chapters[0]?.body ?? '').trim().slice(0, 60),
        source: hostLabel(sourceUrl0),
        sourceUrl: sourceUrl0,
        occurredAt: occurred0,
        category: String(doc.category ?? '历史硬件').trim(),
        risk: String(doc.risk ?? '历史回顾；不提供当前购买指导。').trim(),
        gap: String(doc.gap ?? '部分细节不在本文断定范围。').trim(),
        image: doc.image ?? null,
        imageSourceUrl: String(doc.imageSourceUrl ?? ''),
        imageCredit: String(doc.imageCredit ?? `${hostLabel(sourceUrl0)} 档案图`).trim(),
        verifiedSources: [...new Set([sourceUrl0, ...refs0].filter((u) => /^https?:\/\//.test(String(u))))],
        // 平台经典卡的 story 必须有 brandLine 与 opening（合并器硬校验）。
        // 交付方常只给四章，这里按来源与 gist 补齐这两行，不改四章正文。
        story: {
          brandLine: String(doc.story?.brandLine ?? `${hostLabel(sourceUrl0)} 档案`).trim(),
          opening: String(doc.story?.opening ?? doc.gist ?? chapters[0]?.body ?? '').trim().slice(0, 120),
          chapters: doc.story.chapters,
        },
        ...(doc.specs ? { specs: doc.specs } : {}),
        status: 'editorial-draft',
      };
      const target0 = path.join(INBOX, `${occurred0}-${id}.json`);
      if (!dry) await fsp.writeFile(target0, `${JSON.stringify(classic, null, 2)}\n`);
      const chars0 = chapters.map((c) => String(c?.body ?? '')).join('').replace(/\s/gu, '').length;
      out.push({ id, wrote: dry ? '(dry)' : path.relative(ROOT, target0), chars: chars0, kind: 'classic' });
      continue;
    }

    const body = chaptersOf(doc);
    if (body.length < 3) { out.push({ id, skipped: `只有 ${body.length} 段` }); continue; }
    const sourceUrl = String(doc.sourceUrl ?? '');
    const refs = Array.isArray(doc.referenceUrls) ? doc.referenceUrls : [];
    const verified = [...new Set([sourceUrl, ...refs].filter((u) => /^https?:\/\//.test(String(u))))];
    const inbox = {
      id,
      channel: doc.channel ?? 'intel',
      kind: 'headline',
      title: String(doc.title ?? '').trim(),
      lead: String(doc.lead ?? body[0].slice(0, 60)).trim(),
      occurredAt: doc.occurredAt,
      source: hostLabel(sourceUrl),
      sourceUrl,
      verifiedSources: verified,
      // 采集器已经确认过「官方稿 / 一线专业站单源可放行」的，把标记带进入库稿，
      // 否则闸门按 2 条卡，采集器筛过的稿子全部白写。
      ...((doc.official === true || flags.get(id)?.official === true) ? { official: true } : {}),
      ...((doc.singleSourceOk === true || flags.get(id)?.singleSourceOk === true) ? { singleSourceOk: true } : {}),
      ...(Array.isArray(doc.sources) && doc.sources.length ? { sources: doc.sources } : (flags.get(id)?.sources?.length ? { sources: flags.get(id).sources } : {})),
      imageSourceUrl: doc.imageSourceUrl ?? '',
      imageCredit: `${hostLabel(sourceUrl)} 报道配图`,
      imageStatus: 'real',
      // insight 写事实边界：谁在哪天说了什么、哪部分没确认（平台正文页要显示这一行）
      insight: `${doc.occurredAt} ${hostLabel(sourceUrl)} 公开信息：${String(doc.lead ?? '').replace(/[。；]$/, '')}`,
      content: body.join('\n\n'),
      status: 'editorial-draft',
    };
    const target = path.join(INBOX, `${inbox.occurredAt}-${id}.json`);
    if (!dry) await fsp.writeFile(target, `${JSON.stringify(inbox, null, 2)}\n`);
    out.push({ id, wrote: dry ? '(dry)' : path.relative(ROOT, target), chars: inbox.content.replace(/\s/gu, '').length, sources: verified.length });
  }
  console.log(JSON.stringify(out, null, 1));
}

main().catch((e) => { console.error(e); process.exit(1); });
