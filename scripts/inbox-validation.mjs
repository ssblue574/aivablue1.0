import { createHash } from 'node:crypto';
import { lstat, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';

const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const markets = new Map([
  ['中国大陆', 'cn'], ['中国台湾', 'tw'], ['中国香港', 'hk'], ['美国', 'us'],
  ['英国', 'uk'], ['日本', 'jp'], ['澳大利亚', 'au'], ['加拿大', 'ca'],
  ['泰国', 'th'], ['欧盟', 'eu'], ['全球', 'global'], ['未核实', 'unknown'],
]);
// Intake has a richer vocabulary than the existing runtime. Keep that contract unchanged.
export const runtimeState = new Map([
  ['在售', '在售'], ['已发布', null], ['预售', '可订'], ['众筹', '可订'],
  ['停产', '停产'], ['未核实', null],
]);
const nonempty = value => typeof value === 'string' && Boolean(value.trim());
const record = value => value && typeof value === 'object' && !Array.isArray(value);
const hasKeys = (value, keys) => record(value) &&
  Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
const strictDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

export function urlKey(value, label = 'URL') {
  let url;
  try { if (nonempty(value)) url = new URL(value); } catch { /* not absolute */ }
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error(`${label} 必须是有效的 http(s) 链接`);
  }
  url.hash = '';
  return url.href;
}

async function checkImage(value, id, publicDir) {
  if (value !== `/images/cards/${id}.webp`) {
    throw new Error(`image 必须是该 id 的站内图 /images/cards/${id}.webp`);
  }
  const file = path.join(publicDir, value.slice(1));
  try {
    const [root, full, stat] = await Promise.all([realpath(publicDir), realpath(file), lstat(file)]);
    if (!full.startsWith(root + path.sep) || !stat.isFile()) throw new Error();
    const bytes = await readFile(file);
    if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') {
      throw new Error();
    }
  } catch {
    throw new Error(`image 在 public 下不存在或不是有效的站内 WebP：${value}`);
  }
}

export async function validateInbox(entry, { raw, publicDir, approvals, seenIds, seenUrls, target }) {
  if (!record(entry)) throw new Error('JSON 顶层必须是单个对象');
  const { id, channel } = entry;
  if (typeof id !== 'string' || !idPattern.test(id)) throw new Error('id 必须为小写字母数字、以单个连字符分段');
  if (!['product', 'intel', 'startup', 'story'].includes(channel)) throw new Error(`未知 channel：${channel}`);
  if (channel === 'story' && !target) throw new Error(`story 目标卡不存在：${id}`);
  if (channel !== 'story' && seenIds.has(id)) throw new Error(`id 重复：${id}`);

  if (channel === 'story') {
    if (Object.hasOwn(entry, 'sourceUrl') && urlKey(entry.sourceUrl, 'sourceUrl') !== urlKey(target.sourceUrl)) {
      throw new Error('story 的 sourceUrl 与该 id 在库来源不一致');
    }
    if (Object.hasOwn(entry, 'imageSourceUrl')) urlKey(entry.imageSourceUrl, 'imageSourceUrl');
    if (Object.hasOwn(entry, 'gist') && !nonempty(entry.gist)) throw new Error('gist 必须为非空文字');
    if (Object.hasOwn(entry, 'channels') && !(Array.isArray(entry.channels) && entry.channels.length &&
      entry.channels.every(c => record(c) && nonempty(c.name)))) throw new Error('channels 必须含非空渠道名');
  } else {
    // A product URL may use a numeric SKU rather than the internal slug. Require it
    // to be linked to the entry evidence, and never bind the same URL to another ID.
    const source = urlKey(entry.sourceUrl, 'sourceUrl');
    const evidence = new Set((Array.isArray(entry.verifiedSources) ? entry.verifiedSources : [])
      .map(url => urlKey(url, 'verifiedSources')));
    if (!evidence.has(source)) throw new Error('sourceUrl 未出现在该 id 的 verifiedSources 中');
    if (seenUrls.has(source)) throw new Error(`sourceUrl 已绑定其他条目：${entry.sourceUrl}`);
    urlKey(entry.imageSourceUrl, 'imageSourceUrl');
  }

  if (Object.hasOwn(entry, 'launchDate') && !strictDate(entry.launchDate)) {
    throw new Error('launchDate 必须为真实日期 YYYY-MM-DD');
  }
  const fields = channel === 'product' ? ['name', 'gist', 'category', 'risk', 'gap', 'source']
    : channel === 'story' ? [] : ['title', 'lead', 'content', 'insight', 'source',
      ...(channel === 'startup' ? ['founded', 'location', 'customerType', 'stage'] : [])];
  const missing = fields.filter(key => !nonempty(entry[key]));
  if (missing.length) throw new Error(`必填文字字段为空或类型不符：${missing.join(', ')}`);
  if ((channel === 'startup' || channel === 'intel') && Object.hasOwn(entry, 'gap') && !nonempty(entry.gap)) {
    throw new Error('gap 若提供须为非空文字');
  }
  if (channel === 'product' && Object.hasOwn(entry, 'channels') &&
      !(Array.isArray(entry.channels) && entry.channels.length && entry.channels.every(c => record(c) && nonempty(c.name)))) {
    throw new Error('channels 必须含非空渠道名');
  }
  if (channel === 'product') {
    const suffix = markets.get(entry.market);
    if (!suffix || !id.endsWith('-' + suffix)) throw new Error(`id 地区后缀与 market 不一致：${entry.market ?? '缺失'}`);
    if (!runtimeState.has(entry.state)) throw new Error('state 必须是：在售 / 已发布 / 预售 / 众筹 / 停产 / 未核实');
  }
  if (channel === 'product' || (channel === 'story' && Object.hasOwn(entry, 'price'))) {
    const p = entry.price;
    if (p !== null && !(hasKeys(p, ['value', 'currency', 'type']) &&
      typeof p.value === 'number' && Number.isFinite(p.value) && p.value > 0 &&
      typeof p.currency === 'string' && /^[A-Z]{3}$/.test(p.currency) && nonempty(p.type))) {
      throw new Error('price 必须为 null 或 {value:number, currency, type}；币种和价格类型不能为空');
    }
  }
  if (channel === 'product' || (channel === 'story' && Object.hasOwn(entry, 'story'))) {
    const story = entry.story;
    if (!(hasKeys(story, ['brandLine', 'opening', 'chapters']) &&
      [story.brandLine, story.opening].every(nonempty) && Array.isArray(story.chapters) &&
      story.chapters.length === 4 && story.chapters.every(ch =>
        hasKeys(ch, ['kicker', 'title', 'body', 'facts']) && [ch.kicker, ch.title, ch.body].every(nonempty) &&
        Array.isArray(ch.facts) && ch.facts.length === 2 && ch.facts.every(f =>
          hasKeys(f, ['label', 'value']) && [f.label, f.value].every(nonempty))))) {
      throw new Error('story 必须恰好 4 章，每章恰好 2 条非空 facts');
    }
  }
  if (channel === 'product' || (channel === 'story' && Object.hasOwn(entry, 'specs'))) {
    if (!(Array.isArray(entry.specs) && entry.specs.length >= 4 && entry.specs.length <= 8 &&
      entry.specs.every(s => hasKeys(s, ['label', 'value']) && [s.label, s.value].every(nonempty)))) {
      throw new Error('specs 必须有 4–8 条非空规格');
    }
  }
  if (channel === 'product' || Object.hasOwn(entry, 'image')) await checkImage(entry.image, id, publicDir);
  if (channel === 'product' || channel === 'story') {
    const hash = createHash('sha256').update(raw).digest('hex');
    if (!approvals.some(a => a.id === id && a.version === entry.reviewVersion && a.candidateSha256 === hash &&
      nonempty(a.approvedBy) && nonempty(a.approvedAt))) {
      throw new Error('没有此 id、版本和文件内容的明确人工批准');
    }
  }
}
