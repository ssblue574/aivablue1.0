#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { link, mkdtemp, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const isText = value => typeof value === 'string' && value.trim().length > 0;
const safeId = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;
const nonProductPolicy = 'non-product-editorial-v1';
const commercialFields = ['price', 'market', 'state', 'launchDate', 'marketDate', 'channels'];
const requiredChecks = ['facts', 'image', 'mobile', 'desktop'];
const inbox = 'data/inbox', pending = join(inbox, 'pending-review');
const now = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);

function approved(entry, digest, approvals) {
  return approvals.some(r => {
    if (!r || r.id !== entry.id || r.version !== entry.reviewVersion || r.candidateSha256 !== digest ||
        !isText(r.approvedBy) || !isText(r.approvedAt) ||
        (r.channel != null && r.channel !== entry.channel)) return false;
    if (['classic', 'story'].includes(entry.channel) || r.admissionMode === 'editorial-qa' ||
        r.admissionMode === 'manual-classic' || r.policy != null || Object.hasOwn(r, 'checks')) {
      if (r.policy !== nonProductPolicy || r.channel !== entry.channel ||
          !['classic', 'story'].includes(entry.channel) ||
          (r.admissionMode === 'manual-classic' && entry.channel !== 'classic') ||
          commercialFields.some(field => Object.hasOwn(entry, field))) return false;
      return requiredChecks.every(check => r.checks?.[check] === true);
    }
    return r.admissionMode == null || ['manual', 'manual-pilot', 'manual-story-patch'].includes(r.admissionMode);
  });
}

const files = await readdir(pending, { withFileTypes: true }).catch(e => {
  if (e.code === 'ENOENT') return [];
  throw e;
});
const candidates = files.filter(f => f.isFile() && f.name.endsWith('.json'))
  .sort((a, b) => a.name.localeCompare(b.name));
if (candidates.length) {
  const approvals = JSON.parse(await readFile('data/review/approvals.json', 'utf8'));
  if (!Array.isArray(approvals)) throw new Error('approvals.json 必须是数组；未移动待审稿');
  let staged = 0;
  for (const file of candidates) {
    const source = join(pending, file.name);
    const raw = await readFile(source);
    let entry;
    try { entry = JSON.parse(raw.toString('utf8')); }
    catch { console.log('保留待审（JSON 无效）: ' + JSON.stringify(file.name)); continue; }
    if (!entry || !safeId.test(entry.id ?? '') || typeof entry.id !== 'string' || !isText(entry.reviewVersion)) {
      console.log('保留待审（缺有效 id 或明确版本）: ' + JSON.stringify(file.name));
      continue;
    }
    const digest = createHash('sha256').update(raw).digest('hex');
    if (!approved(entry, digest, approvals)) {
      console.log('保留待审（未匹配完整审批与准确文件哈希）: ' + entry.id);
      continue;
    }
    const target = join(inbox, now + '-' + entry.id + '.json');
    const tmp = await mkdtemp(join(inbox, '.stage-pending-'));
    try {
      const next = join(tmp, 'payload.json');
      await writeFile(next, raw, { flag: 'wx' });
      try { await link(next, target); }
      catch (e) {
        if (e.code !== 'EEXIST') throw e;
        console.log('保留待审（入箱文件名已存在）: ' + entry.id);
        continue;
      }
      try {
        if (!(await readFile(source)).equals(raw)) {
          await unlink(target);
          console.log('保留待审（检查后待审稿发生变化）: ' + entry.id);
          continue;
        }
        await unlink(source);
      } catch (e) {
        // Roll back our own staged file if the pending file could not be removed.
        await rm(target, { force: true });
        throw e;
      }
      staged++;
      console.log('入箱: ' + entry.id);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }
  console.log('已入箱 ' + staged + ' 条；保留待审 ' + (candidates.length - staged) + ' 条');
}
