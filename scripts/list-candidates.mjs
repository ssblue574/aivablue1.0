#!/usr/bin/env node
/**
 * 新品候选清单
 *
 * 扫 data/candidates/*.json，生成一份人能直接勾选的待审清单，
 * 写到 data/review/{YYYY-MM-DD}.md。不发布、不移动任何文件。
 *
 * 用法：node scripts/list-candidates.mjs
 */

import fsp from 'node:fs/promises';
import path from 'node:path';

const DIR = 'data/candidates';
const OUT_DIR = 'data/review';

const pad = (n) => String(n).padStart(2, '0');
function today() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function priceText(p) {
  if (!p) return '未披露';
  if (typeof p === 'object' && Number.isFinite(Number(p.value))) {
    return `${p.currency || ''} ${p.value} ${p.type || ''}`.trim();
  }
  return String(p);
}

function storyCheck(story) {
  if (!story || !Array.isArray(story.chapters)) return '缺';
  const n = story.chapters.length;
  const factsOk = story.chapters.every((c) => Array.isArray(c.facts) && c.facts.length === 2);
  if (n !== 4) return `只有 ${n} 章`;
  if (!factsOk) return '有章节不是 2 条 facts';
  return '4 章 × 2 条';
}

async function main() {
  let files = [];
  try {
    files = (await fsp.readdir(DIR, { withFileTypes: true }))
      .filter((d) => d.isFile() && d.name.endsWith('.json'))
      .map((d) => d.name)
      .sort();
  } catch {
    console.log('data/candidates 不存在');
    return;
  }

  const date = today();
  await fsp.mkdir(OUT_DIR, { recursive: true });
  const out = path.join(OUT_DIR, `${date}.md`);

  if (!files.length) {
    await fsp.writeFile(out, `# ${date} 新品待审\n\n今日无新品候选。\n`);
    console.log(`今日无候选，已写 ${out}`);
    return;
  }

  const rows = [];
  const problems = [];

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    let e;
    try {
      e = JSON.parse(await fsp.readFile(path.join(DIR, f), 'utf8'));
    } catch (err) {
      problems.push(`${f}：JSON 解析失败（${err.message}）`);
      continue;
    }

    const id = e.id || '?',
      name = e.name || '?',
      price = priceText(e.price),
      state = e.state || '未填',
      src = e.sourceUrl ? '有' : '**无**',
      img = e.imageSourceUrl ? '有' : '**无**',
      story = storyCheck(e.story),
      ch = Array.isArray(e.channels) && e.channels.length ? `${e.channels.length} 个` : '**无**';

    if (!e.name) problems.push(`${f}：缺产品名`);
    if (!e.sourceUrl) problems.push(`${f}：缺 sourceUrl`);
    if (!e.imageSourceUrl) problems.push(`${f}：缺 imageSourceUrl，上线后无图`);
    if (story === '缺') problems.push(`${f}：缺 story`);
    else if (!story.startsWith('4 章')) problems.push(`${f}：story ${story}`);
    if (!Array.isArray(e.channels) || !e.channels.length) problems.push(`${f}：没有渠道`);

    rows.push(`| ${i + 1} | ${name} | ${price} | ${state} | ${src} | ${img} | ${story} | ${ch} | \`${id}\` |`);
  }

  const md = [
    `# ${date} 新品待审`,
    '',
    `候选 ${files.length} 条。回复编号即可，例如「发 1、3」。未被点中的不会上线。`,
    '',
    '| 编号 | 产品 | 价格 | 状态 | 来源 | 图 | story | 渠道 | id |',
    '|---|---|---|---|---|---|---|---|---|',
    ...rows,
    '',
    problems.length ? '## 需要先修' : '',
    ...problems.map((p) => `- ${p}`),
    '',
    '---',
    '批准后文件从 `data/candidates/` 移到 `data/inbox/`，约 2-4 分钟上线。',
  ].filter(Boolean).join('\n');

  await fsp.writeFile(out, md + '\n');
  console.log(`已写 ${out}，候选 ${files.length} 条，问题 ${problems.length} 条`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
