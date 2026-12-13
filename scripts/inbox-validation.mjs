import { createHash } from 'node:crypto';
import { lstat, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { imagePolicyIssue, imageDigest, duplicateProductImage } from './product-image-policy.mjs';
import { usesRunnerProductCover, runnerProductCoverIssue } from './runner-product-cover.mjs';

const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// 经典回顾沿用历史 id（如 milestone_1972_0），允许下划线分段
const classicIdPattern = /^[a-z0-9][a-z0-9_-]*$/;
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


export const FLASH_MIN_CHARS = 80;

/** Markdown 正文 → runtime 的 body 块数组（只产出 paragraph，与现有 schema 保持一致） */
export function mdToBody(md) {
  const blocks = [];
  const buf = [];
  const flush = () => {
    if (!buf.length) return;
    const text = buf.join(' ').replace(/\s+/g, ' ').trim();
    if (text) blocks.push({ kind: 'paragraph', text });
    buf.length = 0;
  };
  for (const raw of String(md).replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    if (/^#{1,6}\s+/.test(line)) {
      flush();
      blocks.push({ kind: 'paragraph', text: line.replace(/^#{1,6}\s+/, '') });
      continue;
    }
    if (/^[-*]\s+/.test(line)) { buf.push('· ' + line.replace(/^[-*]\s+/, '')); continue; }
    buf.push(line);
  }
  flush();
  return blocks;
}

/** Count paragraph text visible in NewsDetailView (the browser check measures the same .detail-story > p nodes). */
export function flashTextLength(body, lead) {
  const first = body[0]?.text?.trim() ?? '';
  const summary = typeof lead === 'string' ? lead.trim() : '';
  const firstIsSummary = Boolean(summary) && first.startsWith(summary) && first.length <= 360;
  const plainLinks = value => value.replace(
    /\[([^\[\]\r\n]+)\]\(((?:[^()\s<>]|\([^()\s<>]*\))+)\)/gu,
    (match, label, href, index, whole) => {
      if (whole[index - 1] === '!' || whole[index - 1] === '\\' || !/^https?:\/\//i.test(href) ||
          /[\\\u0000-\u0020\u007f]/u.test(href)) return match;
      try {
        urlKey(href);
        return label;
      } catch { return match; }
    },
  );
  const paragraphs = body.flatMap(({ text }, index) => {
    const trimmed = text.trim();
    return !trimmed || (index === 0 && firstIsSummary) || /^\d{2}｜\s*.+$/u.test(trimmed)
      ? [] : [plainLinks(text)];
  });
  return Array.from(paragraphs.join('').replace(/\s/gu, '')).length;
}

/** Shared field contract for raw inbox flash entries, not legacy runtime entries. */
export function flashIntakeIssues(entry, now = Date.now()) {
  const issues = [];
  if (!idPattern.test(typeof entry.id === 'string' ? entry.id : '')) issues.push('id 须为小写连字符分段');
  if (entry.kind !== undefined && entry.kind !== 'flash') issues.push('kind 与频道不匹配：flash');
  for (const key of ['title', 'lead', 'content', 'insight', 'source']) {
    if (!nonempty(entry[key])) issues.push(`缺少非空 ${key}`);
  }
  const today = new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10);
  if (!strictDate(entry.occurredAt) || entry.occurredAt > today) {
    issues.push('快讯 occurredAt 必须是已举行活动的有效日期 YYYY-MM-DD');
  }
  let source;
  try { source = urlKey(entry.sourceUrl, 'sourceUrl'); } catch (error) { issues.push(error.message); }
  try { urlKey(entry.imageSourceUrl, 'imageSourceUrl'); } catch (error) { issues.push(error.message); }
  try {
    if (!Array.isArray(entry.verifiedSources) || !entry.verifiedSources.length ||
        !entry.verifiedSources.map(url => urlKey(url, 'verifiedSources')).includes(source)) {
      issues.push('sourceUrl 未出现在该 id 的 verifiedSources 中');
    }
  } catch (error) { issues.push(error.message); }
  if (usesRunnerProductCover(entry) && entry.channel === 'flash') {
    const issue = runnerProductCoverIssue(entry);
    if (issue) issues.push(issue);
  } else if (entry.image !== `/images/cards/${entry.id}.webp` || entry.imageStatus === 'fallback') {
    issues.push('快讯 image 必须是该 id 的站内图，不能是示意图');
  }
  return issues;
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

/** 经典回顾的图：要么是站内已有的示意图 SVG，要么是该 id 的合规 WebP */
async function checkClassicImage(value, id, publicDir) {
  if (value === `/images/cards/${id}.webp`) return checkImage(value, id, publicDir);
  if (!/^\/images\/card-illustrations\/[a-z0-9-]+\.svg$/.test(value)) {
    throw new Error('经典回顾的 image 只能是 /images/cards/{id}.webp 或既有的 /images/card-illustrations/*.svg');
  }
  const file = path.join(publicDir, value.slice(1));
  try {
    const [root, full, stat] = await Promise.all([realpath(publicDir), realpath(file), lstat(file)]);
    if (!full.startsWith(root + path.sep) || !stat.isFile() || stat.size < 200) throw new Error();
  } catch {
    throw new Error(`示意图在 public 下不存在或为空：${value}`);
  }
}

export async function validateInbox(entry, { raw, publicDir, approvals, seenIds, seenUrls, target, productImages }) {
  if (!record(entry)) throw new Error('JSON 顶层必须是单个对象');
  const { id, channel } = entry;
  if (channel === 'product' && entry.kind !== undefined && entry.kind !== 'product')
    throw new Error('产品稿 kind 与频道不匹配');
  if (!['product', 'intel', 'startup', 'story', 'classic', 'flash'].includes(channel)) throw new Error(`未知 channel：${channel}`);
  const issue = imagePolicyIssue(entry, { product: channel === 'product' });
  if (issue) throw new Error(issue);
  const deferredCoverIssue = runnerProductCoverIssue(entry);
  if (deferredCoverIssue) throw new Error(deferredCoverIssue);
  if (channel === 'product' && entry.imageStatus === 'fallback') throw new Error('产品入库不允许 imageStatus=fallback');
  if (channel === 'story' && target?.imageStatus === 'official-render') {
    const inheritedIssue = imagePolicyIssue({ ...target, ...entry, imageStatus: target.imageStatus }, { product: true });
    if (inheritedIssue) throw new Error(inheritedIssue);
  }
  if (typeof id !== 'string' || !(channel === 'classic' ? classicIdPattern : idPattern).test(id)) {
    throw new Error(channel === 'classic'
      ? 'id 必须为小写字母数字，可用连字符或下划线分段（经典回顾沿用历史 id）'
      : 'id 必须为小写字母数字、以单个连字符分段');
  }
  if (channel === 'story' && !target) throw new Error(`story 目标卡不存在：${id}`);
  // 经典回顾：有目标就是补丁；没有目标则按「新建经典」处理，要求四章齐全并给出来源与图。
  if (channel === 'classic' && !target) {
    const chapters = Array.isArray(entry.story?.chapters) ? entry.story.chapters : [];
    if (chapters.length !== 4) throw new Error(`新建经典必须带完整四章 story（现有 ${chapters.length} 章）：${id}`);
    if (!nonempty(entry.sourceUrl)) throw new Error(`新建经典必须给 sourceUrl：${id}`);
    if (!nonempty(entry.image) && !nonempty(entry.imageSourceUrl)) throw new Error(`新建经典必须给 image 或 imageSourceUrl：${id}`);
    if (seenIds.has(id)) throw new Error(`id 重复：${id}`);
    if (seenUrls.has(urlKey(entry.sourceUrl, 'sourceUrl'))) throw new Error(`sourceUrl 已绑定其他条目：${entry.sourceUrl}`);
  }
  if (channel !== 'story' && channel !== 'classic' && seenIds.has(id)) throw new Error(`id 重复：${id}`);

  if (channel === 'story') {
    if (Object.hasOwn(entry, 'sourceUrl') && urlKey(entry.sourceUrl, 'sourceUrl') !== urlKey(target.sourceUrl)) {
      throw new Error('story 的 sourceUrl 与该 id 在库来源不一致');
    }
    if (Object.hasOwn(entry, 'imageSourceUrl')) urlKey(entry.imageSourceUrl, 'imageSourceUrl');
    if (entry.image == null && Object.hasOwn(entry, 'imageSourceUrl')) {
      const coverIssue = runnerProductCoverIssue({ ...entry, channel: 'product' });
      if (coverIssue) throw new Error(`story 补图：${coverIssue}`);
    }
    if (Object.hasOwn(entry, 'gist') && !nonempty(entry.gist)) throw new Error('gist 必须为非空文字');
    if (Object.hasOwn(entry, 'channels') && !(Array.isArray(entry.channels) && entry.channels.length &&
      entry.channels.every(c => record(c) && nonempty(c.name)))) throw new Error('channels 必须含非空渠道名');
  } else if (channel === 'classic') {
    // 经典回顾只允许更新已存在条目：不新建卡、不占新产品位
    if (entry.sourceUrl !== undefined && entry.sourceUrl !== null) urlKey(entry.sourceUrl, 'sourceUrl');
    if (entry.imageSourceUrl != null) urlKey(entry.imageSourceUrl, 'imageSourceUrl');
    if (entry.imageLicenseUrl != null) urlKey(entry.imageLicenseUrl, 'imageLicenseUrl');
    if (entry.imageCredit != null && (!nonempty(entry.imageCredit) || /[\p{C}<>]/u.test(entry.imageCredit))) {
      throw new Error('imageCredit 若提供须为非空纯文本');
    }
    const evidence = new Set((Array.isArray(entry.verifiedSources) ? entry.verifiedSources : [])
      .map(url => urlKey(url, 'verifiedSources')));
    if (nonempty(entry.sourceUrl) && evidence.size && !evidence.has(urlKey(entry.sourceUrl))) {
      throw new Error('sourceUrl 未出现在该 id 的 verifiedSources 中');
    }
    const needed = ['name', 'gist', 'source'].filter(key => !nonempty(entry[key]));
    if (needed.length) throw new Error(`经典回顾必填文字为空：${needed.join(', ')}`);
    if (!nonempty(entry.occurredAt)) throw new Error('经典回顾必须写明 occurredAt（年代或确切日期）');
  } else {
    // A product URL may use a numeric SKU rather than the internal slug. Require it
    // to be linked to the entry evidence, and never bind the same URL to another ID.
    const source = urlKey(entry.sourceUrl, 'sourceUrl');
    const evidence = new Set((Array.isArray(entry.verifiedSources) ? entry.verifiedSources : [])
      .map(url => urlKey(url, 'verifiedSources')));
    if (!evidence.has(source)) throw new Error('sourceUrl 未出现在该 id 的 verifiedSources 中');
    if (seenUrls.has(source)) throw new Error(`sourceUrl 已绑定其他条目：${entry.sourceUrl}`);
    urlKey(entry.imageSourceUrl, 'imageSourceUrl');
    if (channel === 'product' && entry.imageLicenseUrl != null) urlKey(entry.imageLicenseUrl, 'imageLicenseUrl');
  }

  if (channel === 'intel' && Object.hasOwn(entry, 'kind') && entry.kind !== 'headline') {
    throw new Error(`kind 与频道不匹配：${channel}`);
  }
  if (channel === 'flash') {
    if (entry.imageLicenseUrl != null) urlKey(entry.imageLicenseUrl, 'imageLicenseUrl');
    if (entry.imageCredit != null && (!nonempty(entry.imageCredit) || /[\p{C}<>]/u.test(entry.imageCredit))) {
      throw new Error('imageCredit 若提供须为非空纯文本');
    }
    const issues = flashIntakeIssues(entry);
    if (issues.length) throw new Error(issues.join('；'));
  }
  if (Object.hasOwn(entry, 'launchDate') && !strictDate(entry.launchDate)) {
    throw new Error('launchDate 必须为真实日期 YYYY-MM-DD');
  }
  const fields = channel === 'product' ? ['name', 'gist', 'category', 'risk', 'gap', 'source']
    : channel === 'classic' ? ['name', 'gist', 'source']
    : channel === 'story' ? [] : ['title', 'lead', 'content', 'insight', 'source',
      ...(channel === 'startup' ? ['founded', 'location', 'customerType', 'stage'] : [])];
  const missing = fields.filter(key => !nonempty(entry[key]));
  if (missing.length) throw new Error(`必填文字字段为空或类型不符：${missing.join(', ')}`);
  if ((channel === 'startup' || channel === 'intel' || channel === 'flash') && Object.hasOwn(entry, 'gap') && !nonempty(entry.gap)) {
    throw new Error('gap 若提供须为非空文字');
  }
  if ((channel === 'product' || channel === 'classic') && Object.hasOwn(entry, 'channels') &&
      !(Array.isArray(entry.channels) && entry.channels.length && entry.channels.every(c => record(c) && nonempty(c.name)))) {
    throw new Error('channels 必须含非空渠道名');
  }
  if (channel === 'product') {
    if (entry.marketDate != null) {
      const d = entry.marketDate;
      if (!['firstSaleDate','announcedDate'].includes(d.field) || !strictDate(d.value) ||
          d.value > new Date(Date.now()+8*3600000).toISOString().slice(0,10) ||
          !entry.verifiedSources.some(x=>urlKey(x)===urlKey(d.sourceUrl,'marketDate.sourceUrl'))) {
        throw new Error('marketDate 需要已发生的真实开售或公告日期和对应的已核来源');
      }
    }
    if (entry.priceSourceUrl != null) urlKey(entry.priceSourceUrl,'priceSourceUrl');
    const suffix = markets.get(entry.market);
    if (!suffix || !id.endsWith('-' + suffix)) throw new Error(`id 地区后缀与 market 不一致：${entry.market ?? '缺失'}`);
    if (!runtimeState.has(entry.state)) throw new Error('state 必须是：在售 / 已发布 / 预售 / 众筹 / 停产 / 未核实');
  }
  if (channel === 'product' || ((channel === 'story' || channel === 'classic') && Object.hasOwn(entry, 'price'))) {
    const p = entry.price;
    if (p !== null && !(hasKeys(p, ['value', 'currency', 'type']) &&
      typeof p.value === 'number' && Number.isFinite(p.value) && p.value > 0 &&
      typeof p.currency === 'string' && /^[A-Z]{3}$/.test(p.currency) && nonempty(p.type))) {
      throw new Error('price 必须为 null 或 {value:number, currency, type}；币种和价格类型不能为空');
    }
  }
  if (channel === 'product' || ((channel === 'story' || channel === 'classic') && Object.hasOwn(entry, 'story'))) {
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
  if (channel === 'product' || ((channel === 'story' || channel === 'classic') && Object.hasOwn(entry, 'specs'))) {
    if (!(Array.isArray(entry.specs) && entry.specs.length >= 4 && entry.specs.length <= 8 &&
      entry.specs.every(s => hasKeys(s, ['label', 'value']) && [s.label, s.value].every(nonempty)))) {
      throw new Error('specs 必须有 4–8 条非空规格');
    }
  }
  if (channel === 'classic' && Object.hasOwn(entry, 'image') && entry.image !== null) {
    await checkClassicImage(entry.image, id, publicDir);
  } else if (!usesRunnerProductCover(entry) && channel !== 'classic' &&
      (channel === 'product' || channel === 'flash' || Object.hasOwn(entry, 'image'))) {
    await checkImage(entry.image, id, publicDir);
    if (channel === 'product') {
      const digest = await imageDigest(publicDir, entry.image);
      if (!digest) throw new Error('产品站内图无法计算指纹');
      const duplicate = duplicateProductImage(digest, entry, productImages);
      if (duplicate) throw new Error(duplicate);
    }
  }
  // 审批口径（2026-12-12 用户决定）：产品卡与经典卡走「自动入箱 + 抽样复核」，
  // 不再要求逐条人工批准；story 补丁仍必须有人工批准记录。
  if (channel === 'story') {
    const hash = createHash('sha256').update(raw).digest('hex');
    const eligibleForEditorialIntake = (channel === 'classic' || channel === 'story') &&
      !['price', 'market', 'state', 'launchDate', 'marketDate', 'channels'].some(key => Object.hasOwn(entry, key));
    const validReceipt = approvals.some(a => {
      if (!a || a.id !== id || a.version !== entry.reviewVersion || a.candidateSha256 !== hash ||
        !nonempty(a.approvedBy) || !nonempty(a.approvedAt)) return false;
      if (a.admissionMode !== 'editorial-qa' && a.admissionMode !== 'manual-classic' && a.policy !== 'non-product-editorial-v1') return true;
      if (a.admissionMode === 'manual-classic' && channel !== 'classic') return false;
      return eligibleForEditorialIntake && a.policy === 'non-product-editorial-v1' &&
        a.channel === channel && a.checks?.facts === true && a.checks?.image === true &&
        a.checks?.mobile === true && a.checks?.desktop === true;
    });
    if (!validReceipt) {
      throw new Error('没有此 id、版本和文件内容的明确人工批准或适用的编辑验收记录');
    }
  }
}
