#!/usr/bin/env node
// Cover preflight and structural staging only. This never makes an approval or changes the runtime.
import { createHash, randomUUID } from 'node:crypto';
import { lstat, readFile, realpath, writeFile, rename, rm, link, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { probeCover } from './fetch-cover.mjs';
import { validateInbox } from './inbox-validation.mjs';

const APP = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
const usage = '用法：node scripts/stage-draft.mjs <候选稿.json> [--dry-run]';
const record = v => v && typeof v === 'object' && !Array.isArray(v);
const sha256 = raw => createHash('sha256').update(raw).digest('hex');
const pretty = val => JSON.stringify(val, null, 2) + '\n';
const beijingDay = now => new Date(now.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const validId = /^[a-z0-9][a-z0-9_-]*$/;
function commonsAsset(url) {
  if (!['upload.wikimedia.org', 'thumb.wikimedia.org'].includes(url.hostname)) return null;
  const parts = url.pathname.split('/').map(decodeURIComponent);
  if (parts[1] !== 'wikipedia' || parts[2] !== 'commons') return null;
  const i = parts[3] === 'thumb' ? 6 : 5;
  return parts[i] && /^[a-f0-9]$/i.test(parts[i-2]) && /^[a-f0-9]{2}$/i.test(parts[i-1])
    ? { filename:parts[i], key:parts.slice(i-2, i+1).join('/') } : null;
}

function publicUrl(value) {
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) {
    throw new Error('封面来源需要公开 HTTP(S) 网页或图片');
  }
  url.hash = '';
  return url;
}

async function inspectCover(item, probe) {
  if (item.channel !== 'classic') return probe(item);
  const fail = reason => ({status:'needs-image', imageSourceUrl:null, attempts:[{source:item.coverArchiveUrl, reason}]});
  let archive, nominated;
  try { archive = publicUrl(item.coverArchiveUrl); nominated = publicUrl(item.imageSourceUrl); }
  catch { return fail('经典回顾必须提供可核档案页 coverArchiveUrl 和对应的候选图 imageSourceUrl'); }
  if (archive.hostname === 'commons.wikimedia.org') {
    let title, known;
    try {
      title = decodeURIComponent(archive.pathname.replace(/^\/wiki\/File:/, '')).replace(/ /g, '_');
      known = commonsAsset(nominated)?.filename;
    } catch { return fail('Commons 档案页或候选图 URL 非法'); }
    if (!archive.pathname.startsWith('/wiki/File:') || !known || title !== known) {
      return fail('Commons 候选图必须与档案文件标题一致');
    }
  }
  const acceptCandidate = value => {
    try {
      const returned = publicUrl(value);
      const nominatedKey = commonsAsset(nominated)?.key;
      return returned.href === nominated.href ||
        (archive.hostname === 'commons.wikimedia.org' && !!nominatedKey && nominatedKey === commonsAsset(returned)?.key);
    } catch { return false; }
  };
  // Probe the nominated archive only; arbitrary OG images are ignored while
  // scanning both OG and Twitter metadata for the exact archival asset.
  const cover = await probe({...item, sourceUrl:archive.href, verifiedSources:[]}, {acceptCandidate});
  if (cover.status === 'found' && !acceptCandidate(cover.imageSourceUrl)) {
    return fail('来源返回的是不同图片，不使用该封面');
  }
  return cover;
}
const prohibitedImage = /(?:fallback|placeholder|dummy|generic|default|no[-_]?image|\.svg$)/i;

function checkOriginalPath(file, cwd) {
  const rel = path.relative(cwd, file);
  if (['approvals.json', 'editorial-runtime.json'].includes(path.basename(file).toLowerCase()) ||
      rel === 'data/inbox' || rel.startsWith('data/inbox' + path.sep) ||
      rel === 'data/backup' || rel.startsWith('data/backup' + path.sep) ||
      rel === 'data/review' || rel.startsWith('data/review' + path.sep)) {
    throw new Error('候选源文件不能是审批、运行库、备份或正式入箱文件');
  }
}

async function replaceSource(file, raw, mode) {
  const temp = path.join(path.dirname(file), '.stage-draft-' + randomUUID() + '.tmp');
  try {
    await writeFile(temp, raw, { mode, flag: 'wx' });
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
}

async function getExisting(file) {
  try {
    const st = await lstat(file);
    if (!st.isFile()) throw new Error('待送审文件不是常规文件：' + file);
    return await readFile(file, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

export async function main(args, { cwd = process.cwd(), now = new Date(), probe = probeCover } = {}) {
  const positionals = args.filter(a => a !== '--dry-run');
  if (positionals.length !== 1 || positionals[0].startsWith('--') ||
      args.filter(a => a === '--dry-run').length > 1) throw new Error(usage);
  const dryRun = args.includes('--dry-run');
  const root = await realpath(cwd);
  const candidate = path.resolve(root, positionals[0]);
  checkOriginalPath(candidate, root);
  const st = await lstat(candidate);
  if (!st.isFile() || st.size > 2 * 1024 * 1024) throw new Error('候选须为不超过 2 MiB 的常规 JSON 文件');
  const file = await realpath(candidate);
  checkOriginalPath(file, root);
  const original = JSON.parse(await readFile(file, 'utf8'));
  const isBatch = Array.isArray(original);
  const entries = isBatch ? original : [original];
  if (!entries.length || !entries.every(record)) throw new Error('需要候选对象或非空对象数组');
  const ids = new Set();
  for (const item of entries) {
    if (typeof item.id !== 'string' || !validId.test(item.id)) throw new Error('无效候选 ID');
    if (ids.has(item.id)) throw new Error('批次 ID 重复：' + item.id);
    ids.add(item.id);
  }

  const covers = [];
  for (const item of entries) covers.push(await inspectCover(item, probe));
  const ready = covers.map((cover, i) => {
    const item = entries[i];
    if (cover.status !== 'found' || !cover.imageSourceUrl || !Number.isInteger(cover.width) || !Number.isInteger(cover.height) || cover.width < 320 || cover.height < 180) {
      return { ...item, imageStatus: 'needs-image' };
    }
    const updated = { ...item, imageSourceUrl: cover.imageSourceUrl };
    if (item.channel === 'product' && cover.imageStatus) {
      updated.imageStatus = cover.imageStatus;
      updated.imageCredit = cover.imageCredit;
    }
    // A fetched photo is not evidence of any previously provided local artwork.
    if (['needs-image', 'fallback'].includes(updated.imageStatus)) delete updated.imageStatus;
    return updated;
  });
  const packed = pretty(isBatch ? ready : ready[0]);
  const result = { dryRun, approval: 'not-written', entries: [], status: 'validated', exitCode: 0 };
  if (ready.some(x => x.imageStatus === 'needs-image')) {
    if (!dryRun) await replaceSource(file, packed, st.mode & 0o777);
    return { ...result, status: 'needs-image', exitCode: 2,
      entries: ready.map((item, i) => ({ id: item.id, status: item.imageStatus === 'needs-image' ? 'needs-image' : 'not-staged', cover: covers[i] })) };
  }

  const publicDir = path.join(root, APP, 'public');
  const runtime = JSON.parse(await readFile(path.join(publicDir, 'editorial-runtime.json'), 'utf8'));
  const { cards = [], classics = [], articles = [] } = runtime;
  const seenIds = new Set([...cards, ...articles].map(x => x?.id).filter(Boolean));
  const seenUrls = new Set([...cards, ...articles].map(x => x?.sourceUrl).filter(x => typeof x === 'string')
    .map(x => {
      try { const url = new URL(x); url.hash = ''; return url.href; }
      catch { return x; }
    }));
  const inboxPath = path.join(root, 'data', 'inbox');
  const inboxRoot = await realpath(inboxPath);
  if (inboxRoot !== inboxPath || !((await lstat(inboxRoot)).isDirectory())) throw new Error('入箱目录不是仓库中的实际目录');
  const inbox = path.join(inboxRoot, 'pending-review');
  const verifyPending = async () => {
    const stat = await lstat(inbox).catch(e => { if (e.code === 'ENOENT') return null; throw e; });
    if (stat && (!stat.isDirectory() || await realpath(inbox) !== inbox)) throw new Error('候选目录不是仓库中的实际目录');
  };
  await verifyPending();
  const writes = [];
  for (const item of ready) {
    if (item.channel === 'classic') {
      if (typeof item.sourceUrl !== 'string' || !item.sourceUrl.trim() || !(item.story || item.specs)) {
        throw new Error('经典回顾必须填写史实链接及四章 story 或 4–8 条 specs：' + item.id);
      }
      if ((typeof item.image === 'string' && prohibitedImage.test(item.image)) ||
          (typeof item.imageSourceUrl === 'string' && prohibitedImage.test(new URL(item.imageSourceUrl).pathname))) {
        throw new Error('经典回顾不接受占位图片：' + item.id);
      }
    }
    if (['product','story','classic'].includes(item.channel) &&
        (typeof item.reviewVersion !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(item.reviewVersion))) {
      throw new Error('缺少 reviewVersion，无法对应人工审批：' + item.id);
    }
    const raw = pretty(item);
    const hash = sha256(raw);
    const target = item.channel === 'classic'
      ? classics.find(x => x?.id === item.id) || cards.find(x => x?.id === item.id && x?.kind === 'classic')
      : cards.find(x => x?.id === item.id);
    // In-memory only: run the existing structural checker without authorizing the downstream merge.
    const localValidatorOnly = [{ id:item.id, version:item.reviewVersion, candidateSha256:hash,
      approvedBy:'structural-preflight-only', approvedAt:'structural-preflight-only' }];
    await validateInbox(item, { raw, publicDir, approvals: localValidatorOnly, seenIds, seenUrls, target });
    if (!['story', 'classic'].includes(item.channel)) {
      seenIds.add(item.id);
      if (typeof item.sourceUrl === 'string') {
        const url = new URL(item.sourceUrl); url.hash = ''; seenUrls.add(url.href);
      }
    }
    const stem = ['product','story','classic'].includes(item.channel) ? item.id + '-' + item.reviewVersion : beijingDay(now) + '-' + item.id;
    const rel = 'data/inbox/pending-review/' + stem + '.json';
    const dest = path.join(root, rel);
    const existing = await getExisting(dest);
    if (existing !== null && existing !== raw) throw new Error('入箱存在不同稿件，不覆盖：' + rel);
    writes.push({ rel, dest, raw, hash, already: existing !== null, item });
  }

  if (!dryRun) {
    // Create each file atomically without replacing any existing file; remove our own
    // files if a later write fails. No unapproved file is considered a successful merge.
    const linked = [];
    await mkdir(inbox).catch(e => { if (e.code !== 'EEXIST') throw e; });
    await verifyPending();
    try {
      for (const w of writes.filter(x => !x.already)) {
        const tmp = path.join(inbox, '.stage-draft-' + randomUUID() + '.tmp');
        try {
          await writeFile(tmp, w.raw, { flag:'wx', mode:0o644 });
          await link(tmp, w.dest);
          linked.push(w);
        } finally { await rm(tmp, { force:true }); }
      }
      await replaceSource(file, packed, st.mode & 0o777);
    } catch (err) {
      for (const w of linked.reverse()) {
        if (await getExisting(w.dest) === w.raw) await rm(w.dest, { force:true });
      }
      throw err;
    }
  }
  result.status = dryRun ? 'validated' : 'staged';
  result.entries = writes.map((w, i) => ({ id:w.item.id, file:w.rel, sha256:w.hash,
    status:dryRun ? 'validated' : w.already ? 'already-staged' : 'staged', cover:covers[i] }));
  return result;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    const result = await main(process.argv.slice(2));
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.exitCode;
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
