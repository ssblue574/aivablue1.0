import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const ID = /^[a-z0-9][a-z0-9-]{0,100}$/;
const VERSION = /^v[1-9][0-9]{0,5}$/;
const TEXT = v => typeof v === 'string' && v.trim().length > 0;
const REVIEW_PATH = (root, dirname, id, version) => {
  if (!ID.test(id) || !VERSION.test(version)) throw new Error('候选编号或版本不合规');
  return path.join(root, 'data', dirname, id, version + '.json');
};
const sorted = value => {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])]));
  return value;
};
export const candidateDigest = entry => createHash('sha256').update(JSON.stringify(sorted(entry)), 'utf8').digest('hex');
const date = value => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const shanghaiToday = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
function shiftDay(day, months) {
  const d = new Date(day), dayNumber = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(last, dayNumber));
  return d.toISOString().slice(0, 10);
}
const url = v => {
  try { const u = new URL(v); return u.protocol === 'https:' && !u.username && !u.password && u.hostname.includes('.'); }
  catch { return false; }
};
const sourceUrl = v => typeof v === 'string' ? v : v?.url;
const price = v => v && typeof v.value === 'number' && Number.isFinite(v.value) && v.value > 0 &&
  /^[A-Z]{3}$/.test(v.currency) && TEXT(v.type);
const usableStatement = v => TEXT(v) && !/^(?:(?:待(?:查|核|补|验证|证)|未(?:查|核|披露|验证)|不详|未知|无证据|暂无)|(?:无|n\/a|tbd|[—-])(?:[：:。\s]|$))/i.test(v.trim());
const proof = v => url(v?.url) && usableStatement(v?.detail);

export function evidenceProblems(entry, reviewDay = shanghaiToday()) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return ['非产品记录'];
  const errors = [];
  if (entry.channel !== 'product' || !ID.test(entry.id ?? '') || !VERSION.test(entry.reviewVersion ?? '')) errors.push('缺有效产品编号或 vN 版本');
  for (const f of ['name','gist','category','state','risk','gap','source','market']) if (!TEXT(entry[f])) errors.push('缺 ' + f);
  if (!url(entry.sourceUrl) || !url(entry.imageSourceUrl)) errors.push('缺 HTTPS 原始来源或正式产品图');
  if (!Array.isArray(entry.verifiedSources) || !entry.verifiedSources.some(s => url(sourceUrl(s)))) errors.push('缺可追溯验源链接');
  const e = entry.evidence;
  if (!date(e?.checkedAt) || e.checkedAt > reviewDay) errors.push('缺有效核验日期');
  const launch = e?.launch;
  if (!date(launch?.date) || !url(launch?.url) || !['firstSale','planned'].includes(launch?.status)) errors.push('缺正式上市／官方计划的明证');
  else if (launch.status === 'firstSale' ? (launch.date > reviewDay || launch.date < shiftDay(reviewDay, -3))
    : (launch.date <= reviewDay || launch.date > shiftDay(reviewDay, 3))) errors.push('不在当前正式送审三自然月窗口，保留待核');
  if (!price(entry.price) || !price(e?.offer?.price) ||
      JSON.stringify(sorted(entry.price)) !== JSON.stringify(sorted(e?.offer?.price)) ||
      !url(e?.offer?.url) || !usableStatement(e?.offer?.market) || e.offer.market !== entry.market ||
      !usableStatement(e?.offer?.fulfillment)) errors.push('缺同市场价格、官方或授权购买/预订入口、交付依据');
  if (!proof(e?.demand)) errors.push('缺同型号需求证据');
  if (!proof(e?.quality)) errors.push('缺质量/风险核验依据');
  const chapters = entry.story?.chapters;
  if (!TEXT(entry.story?.opening) || !Array.isArray(chapters) || chapters.length !== 4 ||
      chapters.some(c => !TEXT(c?.title) || !TEXT(c?.body) || !Array.isArray(c.facts) || c.facts.length !== 2 ||
        c.facts.some(f => !TEXT(f?.label) || !TEXT(f?.value)))) errors.push('缺完整产品故事（4 章，每章 2 项事实）');
  if (!Array.isArray(entry.channels) || !entry.channels.some(c => c?.url === e?.offer?.url && TEXT(c?.name) && TEXT(c?.kind))) errors.push('渠道缺失或未与已核报价对应');
  return errors;
}

export async function readJson(file) { return JSON.parse(await fs.readFile(file, 'utf8')); }
export async function readCandidateRows(root = '.') {
  const dir = path.join(root, 'data', 'candidates');
  let files;
  try { files = await fs.readdir(dir, { withFileTypes:true }); }
  catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const rows = [];
  for (const file of files.filter(f => f.isFile() && f.name.endsWith('.json')).map(f => f.name).sort()) {
    let entry;
    try { entry = await readJson(path.join(dir,file)); }
    catch (e) { rows.push({file,entry:null,issues:['JSON 读取失败：' + e.message]}); continue; }
    rows.push({file,entry,issues:[]});
  }
  const counts = new Map();
  for (const row of rows) if (row.entry?.id) counts.set(row.entry.id, (counts.get(row.entry.id) || 0) + 1);
  for (const row of rows) if (counts.get(row.entry?.id) > 1) row.issues.push('候选编号重复，所有副本暂停送审');
  return rows;
}
export async function checkRegistration(root, entry) {
  const hash = candidateDigest(entry);
  const registry = REVIEW_PATH(root,'review-versions',entry.id,entry.reviewVersion);
  const snapshot = await readJson(registry).catch(() => null);
  if (!snapshot || snapshot.id !== entry.id || snapshot.reviewVersion !== entry.reviewVersion ||
      snapshot.candidateSha256 !== hash) throw new Error('送审版本无已锁定快照，或同版本内容已变；不得沿用旧编号版本');
  return hash;
}
export async function approvedProduct(root, entry, day) {
  const issues = evidenceProblems(entry, day);
  if (issues.length) throw new Error(issues.join('；'));
  const found = (await readCandidateRows(root)).filter(r => r.entry?.id === entry.id);
  const hash = candidateDigest(entry);
  if (found.length !== 1 || candidateDigest(found[0].entry) !== hash)
    throw new Error('发布内容与唯一的现有候选不一致');
  if (await checkRegistration(root, entry) !== hash) throw new Error('送审快照不一致');
  if (await approvalStatus(root, entry, hash) !== 'approved')
    throw new Error('未获此产品及精确版本的有效人工批准');
}

export async function approvalStatus(root, entry, hash = candidateDigest(entry)) {
  const p = REVIEW_PATH(root,'approvals',entry.id,entry.reviewVersion);
  let receipt;
  try { receipt = await readJson(p); }
  catch (e) { return e.code === 'ENOENT' ? 'missing' : 'invalid'; }
  if (!receipt || receipt.id !== entry.id || receipt.reviewVersion !== entry.reviewVersion ||
      receipt.candidateSha256 !== hash ||
      typeof receipt.sourceMessageId !== 'string' || !/^Sentinel_[a-f0-9]{32}$/i.test(receipt.sourceMessageId) ||
      typeof receipt.approvedAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(receipt.approvedAt) ||
      !Number.isFinite(Date.parse(receipt.approvedAt)) || Date.parse(receipt.approvedAt) > Date.now()) return 'invalid';
  return receipt.decision === 'approve' ? 'approved' : receipt.decision === 'withdraw' ? 'withdrawn' : 'invalid';
}

export const runtimePath = root => path.join(root,'copy-of-hardwaremind-ai---global-decision-platform (3)','public','editorial-runtime.json');
export const alreadyReleased = (rt, id, source) =>
  [...(rt.cards ?? []), ...(rt.articles ?? []), ...(rt.classics ?? [])]
    .some(x => x?.id === id || (source && x?.sourceUrl === source));
