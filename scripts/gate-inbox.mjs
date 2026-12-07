#!/usr/bin/env node
/**
 * 入库闸门：data/inbox 里的稿子先过五关，不合格的挪进 data/inbox/rejected/ 并写明原因。
 *
 * 用法：node scripts/gate-inbox.mjs [--dry]
 *
 * 五关复用 scripts/verify-content.mjs 的判定，只有一处不同：
 *   B 关在「合并前」判——此时图还没下载，所以站内图要真实存在，外链图要求 imageSourceUrl 是 https。
 *   （合并后图会被下载成 /images/cards/{id}.webp，那一步由合并器自己保证）
 *
 * 设计原则：闸门不代替人点头，也不改任何内容文件；它只决定这份稿子能不能进入合并。
 * 退出码永远是 0——单个稿子不合格不算流程失败，只有脚本自身出错才非 0。
 */

import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sources, image, schema, dedupe } from './verify-content.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const INBOX = path.join(repo, 'data', 'inbox');
const REJECTED = path.join(INBOX, 'rejected');
const RECEIPT = path.join(INBOX, 'last-run.json');
const FIELDS = ['cards', 'articles', 'classics'];
const dry = process.argv.includes('--dry');

const pad = (n) => String(n).padStart(2, '0');
const beijingNow = () => {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}+08:00`;
};
const text = (v) => typeof v === 'string' && Boolean(v.trim());
const object = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

async function publicRoot() {
  for (const entry of ['public', 'copy-of-hardwaremind-ai---global-decision-platform (3)/public']) {
    const target = path.join(repo, entry);
    try {
      await fsp.access(path.join(target, 'editorial-runtime.json'));
      return target;
    } catch {}
  }
  throw new Error('找不到 public/editorial-runtime.json');
}

/** 合并前的图检查：站内图要真的在，外链图要有下载地址 */
async function imageBeforeMerge(entry, root) {
  const value = entry.image;
  if (entry.imageStatus === 'fallback') return { pass: false, reason: 'imageStatus=fallback' };
  if (text(value) && value.startsWith('/images/')) return image(entry, root);
  const src = entry.imageSourceUrl;
  if (text(src) && /^https:\/\//i.test(src)) return { pass: true, mode: 'download', source: src };
  return { pass: false, reason: '既没有站内图，也没有 imageSourceUrl（合并会因无图拒绝）' };
}

async function listInbox() {
  const entries = await fsp.readdir(INBOX, { withFileTypes: true }).catch(() => []);
  return entries
    .filter((e) => e.isFile() && /\.json$/i.test(e.name) && e.name !== 'last-run.json')
    .map((e) => path.join(INBOX, e.name))
    .sort();
}

async function quarantine(file, reasons) {
  if (dry) return;
  await fsp.mkdir(REJECTED, { recursive: true });
  const base = path.basename(file);
  await fsp.rename(file, path.join(REJECTED, base));
  await fsp.writeFile(
    path.join(REJECTED, base.replace(/\.json$/i, '.reason.txt')),
    `${beijingNow()}\n${reasons.map((r) => `- ${r}`).join('\n')}\n`,
  );
}

function explain(gates) {
  const out = [];
  if (!gates.A.pass) {
    const bad = (gates.A.urls || []).filter((u) => u.result !== 'pass');
    out.push(`A 来源只有 ${gates.A.distinctReadable ?? 0} 条可读（需 3 条）；不合格：${bad.map((u) => `${u.input} → ${u.result}${u.reason ? '（' + u.reason + '）' : ''}`).join('；') || '无'}`);
  }
  if (!gates.B.pass) out.push(`B 图：${gates.B.reason}`);
  if (!gates.C.pass) out.push(`C 字段：${gates.C.issues.join('；')}`);
  if (!gates.D.pass) out.push(`D 去重：${gates.D.reason}`);
  if (!gates.E.pass) out.push(`E 正文：${gates.E.reason}`);
  return out;
}

async function main() {
  const root = await publicRoot();
  const runtime = JSON.parse(await fsp.readFile(path.join(root, 'editorial-runtime.json'), 'utf8'));
  const targets = new Map(
    FIELDS.flatMap((group) =>
      (runtime[group] ?? []).filter((x) => text(x?.id)).map((entry) => [entry.id, { entry, card: group !== 'articles' }]),
    ),
  );

  const files = await listInbox();
  const seen = new Set();
  const cache = new Map();
  const items = [];

  for (const file of files) {
    let data;
    try {
      data = JSON.parse(await fsp.readFile(file, 'utf8'));
    } catch (error) {
      await quarantine(file, [`稿子不是合法 JSON：${error.message}`]);
      items.push({ file: path.basename(file), id: null, PASS: false, reasons: [`不是合法 JSON：${error.message}`] });
      continue;
    }
    const list = Array.isArray(data) ? data : [data];
    const reasons = [];
    for (const entry of list) {
      if (!object(entry)) {
        reasons.push('候选必须是对象');
        continue;
      }
      const target = targets.get(entry.id)?.entry;
      const effective = entry.channel === 'story' && target ? { ...target, ...entry } : entry;
      const type = schemaType(entry, target);
      // 文章（情报/初创）允许无图：合并器也不强制；产品、经典、快讯必须有图。
      const imageRequired = type !== 'article';
      const [A, rawB] = await Promise.all([sources(effective, { cache }), imageBeforeMerge(effective, root)]);
      const B = !imageRequired && !rawB.pass && /既没有站内图/.test(String(rawB.reason))
        ? { pass: true, mode: 'none', note: '文章允许无图' }
        : rawB;
      const C = schema(effective, type);
      const D = dedupe(entry, targets, seen);
      const E = lengthGate(effective, type);
      if (text(entry.id)) seen.add(entry.id);
      const gates = { A, B, C, D, E };
      if (!Object.values(gates).every((g) => g.pass)) reasons.push(...explain(gates).map((r) => `${entry.id || '(无 id)'} ${r}`));
    }

    if (reasons.length) {
      await quarantine(file, reasons);
      console.log(`REJ ${path.basename(file)}`);
      for (const r of reasons) console.log(`    ${r}`);
      items.push({ file: path.basename(file), PASS: false, reasons });
    } else {
      console.log(`PASS ${path.basename(file)}`);
      items.push({ file: path.basename(file), PASS: true, reasons: [] });
    }
  }

  const passed = items.filter((i) => i.PASS).length;
  const rejected = items.length - passed;
  const receipt = {
    at: beijingNow(),
    dry,
    total: items.length,
    passed,
    rejected,
    note: rejected ? '不合格稿已挪到 data/inbox/rejected/，原因见同名 .reason.txt' : '全部通过，可以合并',
    items,
  };
  if (!dry) await fsp.writeFile(RECEIPT, JSON.stringify(receipt, null, 2) + '\n');
  console.log(`\n闸门：${passed} 通过 / ${rejected} 退回（共 ${items.length}）${dry ? '［试跑，未移动文件］' : ''}`);
  if (process.env.GITHUB_OUTPUT) await fsp.appendFile(process.env.GITHUB_OUTPUT, `left=${passed}\n`);
}

/**
 * 正文长度：把合并器那边的门槛前移，避免稿子进去才被拒。
 * intel 合并器要求 700 字，闸门取 600 留一点余量；startup 合并器 400，闸门取 350。
 */
function lengthGate(entry, type) {
  if (type === 'product' || type === 'classic') {
    const chapters = Array.isArray(entry.story?.chapters) ? entry.story.chapters : [];
    const chars = chapters.map((c) => String(c?.body ?? '')).join('').replace(/\s/gu, '').length;
    return chars >= 600 ? { pass: true, chars } : { pass: false, chars, reason: `四章正文合计 ${chars} 字，少于 600` };
  }
  if (type === 'article') {
    const raw = String(entry.content ?? '').replace(/[#>*`\-\[\]()]/g, '').replace(/\s/gu, '');
    const pick = entry.channel === 'startup' ? 350 : 600;
    return raw.length >= pick ? { pass: true, chars: raw.length } : { pass: false, chars: raw.length, reason: `正文 ${raw.length} 字，少于 ${pick}` };
  }
  if (type === 'flash') {
    const raw = String(entry.content ?? entry.event ?? '').replace(/\s/gu, '');
    return raw.length >= 80 ? { pass: true, chars: raw.length } : { pass: false, chars: raw.length, reason: `快讯正文 ${raw.length} 字，少于 80` };
  }
  return { pass: true, chars: null };
}

/** 与 verify-content 的 category 保持一致的最小实现（避免重复 import 内部函数） */
function schemaType(entry, target) {
  if (entry.kind === 'classic' || entry.channel === 'classic') return 'classic';
  if (entry.kind === 'flash' || entry.channel === 'flash') return 'flash';
  if (entry.channel === 'story' && target) return target.kind === 'classic' ? 'classic' : 'product';
  if (entry.kind === 'product' || entry.kind === 'catalog' || entry.channel === 'product' || entry.channel === 'story') return 'product';
  if (['intel', 'startup', 'headline'].includes(entry.channel) || entry.kind === 'headline') {
    if (!entry.locales && !entry.title && !entry.content && entry.market) return 'product';
    return 'article';
  }
  return 'unknown';
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
