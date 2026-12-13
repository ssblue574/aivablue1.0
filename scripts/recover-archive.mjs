#!/usr/bin/env node
// Offline by default. Only an explicit reviewed digest can export the additive public file.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';

const home = fileURLToPath(new URL('../', import.meta.url));
const app = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
const pub = app + '/public';
const photoLedger = app + '/components/ProductsView.tsx';
const digest = raw => createHash('sha256').update(raw).digest('hex');
const text = x => typeof x === 'string' && !!x.trim();
const idOK = id => typeof id === 'string' && /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/.test(id);
const checked = (ok, message) => { if (!ok) throw new Error(message); };

function validURL(value) {
  if (!text(value) || !/^https:\/\//.test(value) || /[\s\\]/u.test(value)) return false;
  try {
    const u = new URL(value);
    return !u.username && !u.password && !u.port && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(u.hostname);
  } catch { return false; }
}

// Match the price-site rule used by verify-content, without claiming current availability.
function site(value) {
  const names = new URL(value).hostname.replace(/^www\./, '').split('.');
  return names.slice(/^(com|net|org|co|gov|edu)\.[a-z]{2}$/.test(names.slice(-2).join('.')) ? -3 : -2).join('.');
}

async function regular(root, rel, directory = false) {
  let file = root;
  const parts = rel.split('/');
  for (const [i, part] of parts.entries()) {
    checked(part && part !== '.' && part !== '..' && !/[\\:]/.test(part), '非法相对路径');
    file = path.join(file, part);
    const info = await fs.lstat(file);
    checked(i < parts.length - 1 || directory ? info.isDirectory() : info.isFile(), '拒绝符号链接或非常规文件 ' + rel);
  }
  return file;
}
async function read(root, rel) { return fs.readFile(await regular(root, rel)); }
async function optional(fn, fallback) {
  try { return await fn(); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}
const files = async (root, rel) => (await fs.readdir(await regular(root, rel, true))).sort();
const parse = bytes => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));

// Read only the literal credit rows, never evaluate a JS/TS file or follow its links.
function credits(source) {
  const map = new Map();
  const block = /const classicPhotoCredits:[^\n]*= \{\r?\n([\s\S]*?)\r?\n\};/.exec(source)?.[1] ?? '';
  for (const line of block.split(/\r?\n/)) {
    const id = line.trim().match(/^(milestone_\d+_\d+):\s*\{/)?.[1];
    if (!id) continue;
    const row = Object.fromEntries([...line.matchAll(/["']?(author|source|license|licenseUrl)["']?\s*:\s*["']([^"'\\]+)["']/g)]
      .map(m => [m[1], m[2]]));
    checked(!map.has(id), '图权表内 ID 重复 ' + id);
    map.set(id, { ...row, lineHash: digest(line.trim()) });
  }
  return map;
}

async function localPhoto(root, item) {
  if (item.imageStatus !== 'real' || item.image !== '/images/cards/' + item.id + '.webp') return;
  const data = await optional(() => read(root, pub + item.image));
  if (data?.length > 24 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP'
      && data.readUInt32LE(4) + 8 === data.length && /^VP8[ LX]$/.test(data.toString('ascii', 12, 16))) {
    return { path: pub + item.image, sha256: digest(data) };
  }
}

export async function recoverArchive(root = home) {
  const original = await read(root, pub + '/editorial-runtime.json');
  const rt = parse(original);
  const overlay = await optional(async () => parse(await read(root, pub + '/editorial-supplements.json')), { version: 1, items: {} });
  checked(overlay.version === 1 && overlay.items && !Array.isArray(overlay.items) && typeof overlay.items === 'object', '补充记录异常');
  const known = new Map(), holds = new Set(), approvals = [], archives = new Map();
  for (const group of ['cards', 'classics', 'articles']) {
    for (const x of rt[group]) {
      if (!known.has(x.id)) known.set(x.id, []);
      known.get(x.id).push({ group, x });
    }
  }
  const review = 'data/review/';
  for (const name of await files(root, review + 'holds')) {
    if (name.endsWith('.json')) for (const item of parse(await read(root, review + 'holds/' + name)).items) holds.add(item.id);
  }
  const shards = await optional(() => files(root, review + 'approvals.d'), []);
  for (const file of [review + 'approvals.json', ...shards.filter(n => n.endsWith('.json')).map(n => review + 'approvals.d/' + n)]) {
    const source = await read(root, file);
    for (const row of [parse(source)].flat()) approvals.push({ row, file, fileSha256: digest(source) });
  }
  const ledger = credits(await optional(async () => (await read(root, photoLedger)).toString('utf8'), ''));
  let scanned = 0;
  for (const month of await files(root, 'data/inbox/done')) {
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    const dir = 'data/inbox/done/' + month;
    for (const name of await files(root, dir)) {
      if (!/^[a-z0-9._-]+\.json$/i.test(name)) continue;
      const file = dir + '/' + name, bytes = await read(root, file), a = parse(bytes);
      scanned++;
      if (!idOK(a.id) || !known.has(a.id) || holds.has(a.id)) continue;
      if (!archives.has(a.id)) archives.set(a.id, []);
      archives.get(a.id).push({ a, file, name, sha256: digest(bytes) });
    }
  }
  const proposals = [], reviewOnly = [], counts = {};
  for (const [id, entries] of archives) {
    if (entries.length !== 1) continue;
    const [{ a, file, name, sha256 }] = entries;
    const matches = known.get(id), x = matches[0].x;
    if (matches.length > 1 && !(a.channel === 'classic' && matches.length === 2 &&
        matches[1].group !== matches[0].group && equal(x, matches[1].x))) continue;
    if (!validURL(a.sourceUrl) || a.sourceUrl !== x.sourceUrl || !text(a.source) || a.source !== x.source) continue;
    const extra = Object.hasOwn(overlay.items, id) ? overlay.items[id] : {};
    checked(extra && typeof extra === 'object' && !Array.isArray(extra), '补充字段存在格式错误');
    const vacant = field => !Object.hasOwn(x, field) && !Object.hasOwn(extra, field);
    const evidence = { file, sha256, targetSha256: digest(JSON.stringify(x)), groups: matches.map(m => m.group) };
    const fields = {};
    if (a.channel === 'intel' && matches[0].group === 'articles' && x.kind === 'headline' &&
        vacant('imageLicenseUrl') && validURL(a.imageLicenseUrl) && ![a.sourceUrl, a.imageSourceUrl].includes(a.imageLicenseUrl) &&
        a.occurredAt === x.occurredAt && a.title === x.locales?.zh?.title && a.lead === x.locales?.zh?.lead &&
        validURL(a.imageSourceUrl) && a.imageSourceUrl === x.imageSourceUrl && text(a.imageCredit) && a.imageCredit === x.imageCredit) {
      const photo = await localPhoto(root, x);
      if (photo) reviewOnly.push({ id, reason: '历史资讯须核对图权审批', licenseEvidence: a.imageLicenseUrl, evidence, photo });
      continue;
    }
    const receipts = approvals.filter(({ row: r }) => r.id === id && r.channel === a.channel &&
      r.version === a.reviewVersion && text(r.version) && text(r.approvedBy) && Number.isFinite(Date.parse(r.approvedAt)) &&
      r.approvedFile === 'data/inbox/' + name && r.candidateSha256 === sha256);
    if (receipts.length !== 1 || x.name !== a.name || !text(a.name) || !equal(x.specs, a.specs) ||
        !equal(x.story, a.story) || !equal(x.gist, a.gist)) continue;
    const { row: receipt, file: receiptFile, fileSha256 } = receipts[0];
    evidence.receipt = { file: receiptFile, fileSha256, version: receipt.version, approvedAt: receipt.approvedAt,
      mode: receipt.admissionMode };
    if (a.channel === 'product' && x.kind === 'product' && receipt.admissionMode === 'manual-pilot') {
      if (matches[0].group !== 'cards' || a.market !== x.market || !text(a.market) ||
          (a.occurredAt || a.launchDate || name.slice(0, 10)) !== x.occurredAt ||
          !equal(a.price, x.price) || !Number.isFinite(x.price?.value) || !(x.price.value > 0) ||
          !/^[A-Z]{3}$/.test(x.price.currency) || ['brand', 'model', 'priceSourceUrl'].some(k =>
            [x, extra].some(item => Object.hasOwn(item, k) && item[k] !== a[k]))) continue;
      if (text(a.brand) && text(a.model)) {
        for (const k of ['brand', 'model']) if (vacant(k)) fields[k] = a[k];
      }
      if (vacant('priceSourceUrl') && validURL(a.priceSourceUrl) && Array.isArray(a.verifiedSources) &&
          a.verifiedSources.includes(a.priceSourceUrl)) {
        if (site(a.sourceUrl) === site(a.priceSourceUrl)) fields.priceSourceUrl = a.priceSourceUrl;
        else reviewOnly.push({ id, reason: '历史标价与主来源跨站', priceEvidence: a.priceSourceUrl, evidence });
      }
    } else if (a.channel === 'classic' && x.kind === 'classic' && receipt.admissionMode === 'editorial-qa' &&
        receipt.checks?.image === true && receipt.checks?.facts === true && a.image === x.image && a.occurredAt === x.occurredAt) {
      const meta = ledger.get(id);
      if (!text(meta?.author) || !text(meta.source) || !text(meta.license) ||
          a.imageSourceUrl !== 'https://commons.wikimedia.org/wiki/File:' + meta.source) continue;
      const filePage = a.imageSourceUrl;
      const license = meta.license === '公有领域' ? filePage : meta.licenseUrl;
      if (!validURL(license) || (license !== filePage && !/^https:\/\/creativecommons\.org\/licenses\/by(?:-sa)?\/\d\.\d\/$/.test(license))) continue;
      const photo = await localPhoto(root, x);
      if (!photo || !vacant('imageCredit') || !vacant('imageLicenseUrl') || (x.imageSourceUrl && x.imageSourceUrl !== filePage)) continue;
      fields.imageCredit = meta.author + ' / Wikimedia Commons · ' + meta.license + ' · 已缩放并转为 WebP';
      fields.imageLicenseUrl = license;
      // A Commons file page is evidence of attribution, not an image download URL.
      evidence.photo = { ...photo, filePage, ledger: photoLedger, ledgerRowSha256: meta.lineHash };
    }
    if (Object.keys(fields).length) {
      proposals.push({ id, channel: a.channel, fields, evidence });
      for (const k of Object.keys(fields)) counts[k] = (counts[k] ?? 0) + 1;
    }
  }
  return { version: 1, mode: 'archive-review-only', runtimeSha256: digest(original),
    summary: { scanned, proposedIds: proposals.length, counts, reviewOnly: reviewOnly.length }, proposals, reviewOnly };
}

// No user-selected paths and no overwrite. The preview cannot enter the live inbox or public directory.
export async function stagePreview(root, result) {
  const bytes = JSON.stringify(result, null, 2) + '\n';
  const output = 'archive-preview/' + digest(bytes) + '.json';
  await fs.mkdir(path.join(root, 'archive-preview')).catch(e => { if (e.code !== 'EEXIST') throw e; });
  await regular(root, 'archive-preview', true);
  return writeExclusive(root, output, bytes);
}

async function writeExclusive(root, output, bytes) {
  try { await fs.writeFile(path.join(root, output), bytes, { flag: 'wx' }); }
  catch (e) {
    if (e.code !== 'EEXIST') throw e;
    checked((await read(root, output)).equals(Buffer.from(bytes)), '同名文件内容不同，拒绝覆盖');
  }
  return output;
}

export async function exportApproved(root, reviewedHash) {
  checked(/^[a-f0-9]{64}$/.test(reviewedHash), '缺少有效审阅摘要');
  const result = await recoverArchive(root);
  checked(digest(JSON.stringify(result, null, 2) + '\n') === reviewedHash, '原件或审核依据变化，请重新审阅');
  checked(digest(await read(root, 'archive-preview/' + reviewedHash + '.json')) === reviewedHash, '暂存文件与审阅摘要不符');
  const raw = await read(root, pub + '/editorial-runtime.json');
  checked(digest(raw) === result.runtimeSha256, '运行库在复核后发生变化');
  const rt = parse(raw);
  const cards = new Map([...rt.cards, ...rt.classics].map(x => [x.id, x]));
  const items = {}, proofs = {};
  for (const { id, channel, fields, evidence } of result.proposals) {
    const card = cards.get(id);
    const allowed = channel === 'product' ? ['brand', 'model', 'priceSourceUrl'] : ['imageCredit', 'imageLicenseUrl'];
    checked(card && card.kind === channel && digest(JSON.stringify(card)) === evidence.targetSha256 &&
      Object.keys(fields).every(key => allowed.includes(key) && !Object.hasOwn(card, key)), '目标卡不匹配 ' + id);
    items[id] = fields;
    proofs[id] = {
      channel, name: card.name, sourceUrl: card.sourceUrl,
      ...(channel === 'product' ? { market: card.market, price: card.price } :
        { image: card.image, filePage: evidence.photo.filePage }),
      archiveSha256: evidence.sha256, targetSha256: evidence.targetSha256, fieldsSha256: digest(JSON.stringify(fields)),
    };
  }
  return writeExclusive(root, pub + '/editorial-archive.json', JSON.stringify({ version: 1, items, proofs }, null, 2) + '\n');
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2);
  if (args.length === 2 && args[0] === '--export') {
    console.log(await exportApproved(home, args[1]));
  } else {
    checked(!args.length || (args.length === 1 && ['--stage','--json'].includes(args[0])),
      '用法 node scripts/recover-archive.mjs [--stage|--json|--export 审阅摘要]');
    const result = await recoverArchive();
    const output = args[0] === '--stage' ? await stagePreview(home, result) : undefined;
    console.log(JSON.stringify(args[0] === '--json' ? result : { ...result.summary, output }, null, 2));
  }
}
