import { createHash } from 'node:crypto';
import { readFile, lstat, realpath } from 'node:fs/promises';
import path from 'node:path';

const officialHosts = JSON.parse(await readFile(new URL('../data/config/official-hosts.json', import.meta.url), 'utf8'))
  .map(vendor => ({ ...vendor, sourcePath: new RegExp(vendor.sourcePathPattern, 'u') }));
const statuses = new Set(['real', 'official-render', 'fallback']);
const INFORMAL_PHOTO = /(?:^|\.)(?:wikimedia\.org|wikipedia\.org)|commons\.wikimedia|upload\.wikimedia|Wikimedia Commons|维基共享/i;
const creditText = value => typeof value === 'string' && /[\p{L}\p{N}]/u.test(value) && !/[\p{C}<&>]/u.test(value) && value.trim().length <= 120;
const https = value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url : null;
  } catch { return null; }
};

function matchesCredit(value, aliases) {
  const normalized = value.normalize('NFKC').trim();
  // Match a vendor alias, optionally with an ordinary credit suffix, never a URL
  // or a free-form credit naming an unrelated publisher.
  return aliases.some(alias => {
    if (!normalized.toLowerCase().startsWith(alias.toLowerCase())) return false;
    const suffix = normalized.slice(alias.length).trim().replace(/^(?:·|:|—|-)\s*/u, '');
    return /^(?:\((?:官方渲染图|官方渲染|官方新闻稿|官网|官方商城)\)|官方渲染图|官方渲染|官方新闻稿|官方发布|官网|官方商城|Newsroom|Press Release|Official Store|Official Render)?$/iu.test(suffix);
  });
}

function claimsRealPhoto(value) {
  if (typeof value === 'object' && value !== null) return Object.values(value).some(claimsRealPhoto);
  if (typeof value !== 'string') return false;
  return /(?:实拍|实物照(?:片)?|真实(?:产品)?照片|\b(?:real|actual|genuine|live|hands[- ]on)\s+(?:product\s+)?photos?\b)/iu.test(
    value.replace(/(?:并非|不是|非|不属于)(?:真实产品照片|实物照(?:片)?|实拍(?:图|照片)?)/giu, '')
      .replace(/\bnot\s+(?:an?\s+)?(?:real|actual|genuine|live|hands[- ]on)\s+(?:product\s+)?photos?\b/giu, '')
      .replace(/(?:尚无|暂无|没有|未提供|不代表)(?:实拍(?:图|照片)?|实物照(?:片)?)/gu, ''),
  );
}

export function imagePolicyIssue(entry, { product = false, newProduct = entry.channel === 'product' } = {}) {
  if (Object.hasOwn(entry, 'imageStatus') && !statuses.has(entry.imageStatus)) {
    return 'imageStatus 只能为 real、official-render 或 fallback';
  }
  if (newProduct && !creditText(entry.imageCredit)) return '产品稿必须有可显示的 imageCredit';
  if (newProduct && INFORMAL_PHOTO.test(`${entry.imageSourceUrl ?? ''} ${entry.imageCredit ?? ''}`)) {
    return '产品卡不得使用维基共享等民间实拍图；请换厂商官方渲染图或官方新闻稿图，没有就留分类示意图';
  }
  if (entry.imageStatus !== 'official-render') return null;
  if (!product) return 'official-render 只允许产品卡使用';
  if (!creditText(entry.imageCredit)) return 'official-render 必须有可显示的 imageCredit';
  const source = https(entry.sourceUrl);
  const image = https(entry.imageSourceUrl);
  if (!source || !image || /%(?:2e|2f|5c)/iu.test(source.pathname)) return 'official-render 需有效的厂商 sourceUrl 与 imageSourceUrl';
  const vendors = officialHosts.filter(vendor => vendor.hosts.includes(source.hostname) &&
    vendor.sourcePath.test(source.pathname) && vendor.imageHosts.includes(image.hostname));
  if (!vendors.length) return 'official-render 来源页与图片必须为同一厂商的白名单官方新闻稿／商城产品页及图源';
  if (!vendors.some(vendor => matchesCredit(entry.imageCredit, vendor.aliases))) return 'imageCredit 与 sourceUrl 的厂商不一致';
  if (claimsRealPhoto([entry.name, entry.title, entry.gist, entry.body, entry.content, entry.description,
    entry.caption, entry.imageAlt, entry.imageCaption, entry.lead, entry.story, entry.specs, entry.risk, entry.gap, entry.locales])) {
    return 'official-render 不得将渲染图描述为实拍；请改成准确的图源说明';
  }
  return null;
}

// Apple Newsroom can publish a different bare YYYYMMDDHHmm cache key per edge.
// Require the exact first-party image path. A 404 may retry only the known timestamp or bare path.
export function publishedRender(entry, links) {
  if (entry?.channel !== 'product' || entry.imageStatus !== 'official-render' ||
      entry.coverMode !== 'runner' || entry.coverVersion !== 'publisher-timestamp' ||
      imagePolicyIssue(entry, {product:true})) return null;
  const expected=https(entry.imageSourceUrl);
  const apple = u => u && u.hostname === 'www.apple.com' &&
    /^\/newsroom\/images\/[^?#]+\.og\.jpg$/i.test(u.pathname) &&
    !u.hash && (!u.search || /^\?\d{12}$/.test(u.search));
  if (!apple(expected)) return null;
  for (const raw of links ?? []) {
    const url=https(raw);
    if (apple(url) && url.pathname===expected.pathname) return url.href;
  }
  return null;
}

// Compare file contents, not filenames or CDN URLs. Include previously ingested cards
// so a candidate cannot reuse an existing product image under a different name.
export async function imageDigest(root, image) {
  if (typeof image !== 'string' || !/^\/images\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.[a-z0-9]+$/i.test(image)) return null;
  if (/\/card-illustrations\/|(?:^|\/)generic\.svg$/i.test(image)) return null;
  const file = path.join(root, image.slice(1));
  try {
    const [images, actual, stat] = await Promise.all([realpath(path.join(root, 'images')), realpath(file), lstat(file)]);
    if (images !== path.join(await realpath(root), 'images') || !actual.startsWith(images + path.sep) || !stat.isFile() || !stat.size) return null;
    return createHash('sha256').update(await readFile(file)).digest('hex');
  } catch { return null; }
}

export async function productImageIndex(root, cards, existing = new Map()) {
  for (const card of cards ?? []) {
    if (!card?.id || card.kind === 'classic' || card.imageStatus === 'fallback') continue;
    const digest = await imageDigest(root, card.image);
    if (digest && !existing.has(digest)) existing.set(digest, card.id);
  }
  return existing;
}

export function duplicateProductImage(digest, entry, index) {
  const owner = digest && index?.get(digest);
  return owner && owner !== entry.id ? '产品图指纹重复，已用于 ' + owner : null;
}
