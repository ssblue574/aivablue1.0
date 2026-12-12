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
  const ch = doc?.story?.chapters ?? doc?.sections ?? [];
  return ch.map((c) => String(c?.body ?? c?.text ?? '').trim()).filter(Boolean);
}

async function main() {
  const dry = process.argv.includes('--dry');
  const onlyId = arg('--id');
  const files = (await fsp.readdir(LIB)).filter((f) => f.endsWith('.json'));
  const out = [];
  for (const file of files) {
    const doc = JSON.parse(await fsp.readFile(path.join(LIB, file), 'utf8'));
    const id = String(doc.id ?? file.replace(/\.json$/, ''));
    if (onlyId && id !== onlyId) continue;
    const grade = doc._library?.tier ?? doc.grade;
    if (grade !== 'A') { out.push({ id, skipped: `库内等级 ${grade ?? '未评分'}` }); continue; }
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
