#!/usr/bin/env node
/**
 * 三级稿库：草稿先入库，不达标只在库里躺着，达标才移交审批。
 *
 * 用法：
 *   node scripts/library.mjs --add <card.json>      把一张草稿收进 data/library/
 *   node scripts/library.mjs --grade                给库里所有稿重新打分（A/B/C）
 *   node scripts/library.mjs --promote <id>         A 级稿移交 data/inbox/，走正常审批
 *   node scripts/library.mjs --list [--md 路径]     打印库里清单
 *
 * 边界：只读写 data/library/ 与 data/inbox/，不碰 editorial-runtime.json、
 * 不写 approvals.json、不代用户批准、不推送。
 */

import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const LIB = path.join(repo, 'data', 'library');
const INBOX = path.join(repo, 'data', 'inbox');

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const CHECK_IMG = args.includes('--check-images');
const val = (n) => { const i = args.indexOf(n); return i > -1 ? args[i + 1] : undefined; };
const beijingToday = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const isHttps = (v) => typeof v === 'string' && /^https:\/\/[^\s]+$/.test(v);
const idOk = (v) => typeof v === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(v);

/** 把任意卡稿展平成纯文本，用于数字数与章节 */
function flatten(v, out = []) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => flatten(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => flatten(x, out));
  return out;
}

function bodyText(card) {
  const raw = card.content ?? card.body ?? card.story ?? card.article ?? '';
  return flatten(raw).join('\n');
}

function sections(card) {
  const text = bodyText(card);
  const heads = text.split('\n').filter((l) => /^\s*(#{1,4}\s+|第[一二三四五六七八九十]章|\d{2}｜)/u.test(l));
  const keys = ['what', 'why', 'how', 'watch', '背景', '变化', '影响', '看点']
    .filter((k) => Object.hasOwn(card, k) && card[k]);
  return Math.max(heads.length, keys.length);
}

/** 打分：A 可交接，B 补一补，C 退回重写或其重要性不够 */
export function grade(card) {
  const issues = [];
  const chars = bodyText(card).replace(/\s+/g, '').length;
  const sec = sections(card);
  const sources = Array.isArray(card.sources) ? card.sources.filter(isHttps) : [];
  const verified = Array.isArray(card.verifiedSources) ? card.verifiedSources.filter(isHttps) : [];
  const official = card.official === true || card.singleSourceOk === true;

  if (!idOk(card.id)) issues.push('id 不合规（小写连字符）');
  if (!card.title) issues.push('缺标题');
  if (!card.channel) issues.push('缺频道');
  if (chars < 300) issues.push(`正文字数 ${chars}（需 ≥300）`);
  if (sec < 4) issues.push(`四章结构只有 ${sec} 段`);
  if (!isHttps(card.imageSourceUrl ?? card.image)) issues.push('缺 https 图');
  if (!sources.length && !verified.length) issues.push('缺来源链接');
  if (sources.length < 2 && !official && card.channel !== 'classic') issues.push(`独立来源 ${sources.length} 家（非官方稿需 2 家）`);

  const hard = issues.filter((x) => /id 不合规|缺标题|缺频道|缺 https 图|缺来源链接/.test(x));
  const tier = hard.length ? 'C' : issues.length ? 'B' : 'A';
  return { tier, chars, sections: sec, sources: sources.length, issues };
}

/** 图片到底取不取得到：GET 一次只看响应类型，不落盘。返回空串表示可用。 */
const imgCache = new Map();
async function imageIssue(url) {
  if (!isHttps(url)) return '';
  if (imgCache.has(url)) return imgCache.get(url);
  let out = '';
  try {
    const res = await fetch(url, { headers: { accept: 'image/*,*/*;q=0.8' }, signal: AbortSignal.timeout(15000), redirect: 'follow' });
    const ct = res.headers.get('content-type') ?? '';
    try { await res.body?.cancel(); } catch { /* ignore */ }
    if (!res.ok) out = `图不可取（HTTP ${res.status}）`;
    else if (!/^image\//i.test(ct)) out = `图不可取（非图片 ${ct || '-'}）`;
  } catch (e) {
    out = `图不可取（${String(e?.message || e).slice(0, 30)}）`;
  }
  imgCache.set(url, out);
  return out;
}

async function loadAll() {
  let names = [];
  try { names = (await fsp.readdir(LIB)).filter((n) => n.endsWith('.json')); } catch { return []; }
  const out = [];
  for (const n of names) {
    const file = path.join(LIB, n);
    const card = JSON.parse(await fsp.readFile(file, 'utf8'));
    out.push({ file, card });
  }
  return out;
}

async function add() {
  const src = val('--add');
  if (!src) throw new Error('需要 --add <card.json>');
  const card = JSON.parse(await fsp.readFile(path.resolve(src), 'utf8'));
  const g = grade(card);
  if (CHECK_IMG) { const e = await imageIssue(card.imageSourceUrl ?? card.image); if (e) { g.issues.push(e); if (g.tier === 'A') g.tier = 'B'; } }
  await fsp.mkdir(LIB, { recursive: true });
  const out = path.join(LIB, `${card.id ?? 'unnamed'}.json`);
  const payload = { ...card, _library: { tier: g.tier, chars: g.chars, sections: g.sections, sources: g.sources, issues: g.issues, addedAt: new Date().toISOString() } };
  await fsp.writeFile(out, JSON.stringify(payload, null, 2) + '\n');
  console.log(`入库 ${card.id}: ${g.tier} 级${g.issues.length ? ' / ' + g.issues.join('；') : ' / 无问题'}`);
}

async function gradeAll() {
  const all = await loadAll();
  const counts = { A: 0, B: 0, C: 0 };
  for (const { file, card } of all) {
    const g = grade(card);
    if (CHECK_IMG) { const e = await imageIssue(card.imageSourceUrl ?? card.image); if (e) { g.issues.push(e); if (g.tier === 'A') g.tier = 'B'; } }
    counts[g.tier] += 1;
    await fsp.writeFile(file, JSON.stringify({ ...card, _library: { tier: g.tier, chars: g.chars, sections: g.sections, sources: g.sources, issues: g.issues, gradedAt: new Date().toISOString() } }, null, 2) + '\n');
  }
  console.log(`库里 ${all.length} 张：A ${counts.A} / B ${counts.B} / C ${counts.C}`);
}

async function promote() {
  const id = val('--promote');
  if (!id) throw new Error('需要 --promote <id>');
  const file = path.join(LIB, `${id}.json`);
  const card = JSON.parse(await fsp.readFile(file, 'utf8'));
  const g = grade(card);
  if (g.tier !== 'A') throw new Error(`${id} 只有 ${g.tier} 级，不能交接：${g.issues.join('；')}`);
  const { _library, ...clean } = card;
  const target = path.join(INBOX, `${beijingToday()}-${id}.json`);
  await fsp.writeFile(target, JSON.stringify(clean, null, 2) + '\n');
  console.log(`已移交审批：${path.relative(repo, target)}`);
}

async function list() {
  const all = await loadAll();
  const rows = all.sort((a, b) => (a.card._library?.tier ?? 'C').localeCompare(b.card._library?.tier ?? 'C'))
    .map(({ card }) => {
      const l = card._library ?? {};
      return `| ${l.tier ?? '?'} | ${card.line ?? '-'} | ${card.id} | ${l.chars ?? 0} 字 / ${l.sections ?? 0} 段 / ${l.sources ?? 0} 源 | ${(l.issues ?? []).join('；') || '无'} |`;
    });
  const md = `# 稿库清单 ${beijingToday()}\n\n| 级 | 线 | id | 体量 | 待补 |\n|---|---|---|---|---|\n${rows.join('\n')}\n`;
  const out = val('--md');
  if (out) await fsp.writeFile(path.resolve(out), md);
  console.log(md);
}

const mode = args.find((a) => ['--add', '--grade', '--promote', '--list'].includes(a));
try {
  if (mode === '--add') await add();
  else if (mode === '--grade') await gradeAll();
  else if (mode === '--promote') await promote();
  else if (mode === '--list') await list();
  else console.error('用法：--add <json> | --grade | --promote <id> | --list [--md 路径]');
} catch (e) {
  console.error(String(e.message || e));
  process.exitCode = 1;
}
