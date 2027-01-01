#!/usr/bin/env node
import { createHash, randomUUID } from 'node:crypto';
import { applies, assertEditorial, verifyEditorial, signalsFor, readOffer, productHtml, storeCandidate, waveCatalogue } from './editorial-policy.mjs';
import { lookup } from 'node:dns/promises';
import { readFileSync } from 'node:fs';
import { lstat, mkdir, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { get as httpGet } from 'node:http';
import { get as httpsGet } from 'node:https';
import { isIP } from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib';

import { metadata as coverMetadata } from './fetch-cover.mjs';
import { imagePolicyIssue, imageDigest, duplicateProductImage, productImageIndex, publishedRender } from './product-image-policy.mjs';
import { flashIntakeIssues } from './inbox-validation.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const exists = async p => lstat(p).then(() => true, error => {
  if (error.code === 'ENOENT') return false;
  throw error;
});
const object = v => !!v && typeof v === 'object' && !Array.isArray(v);
const text = v => typeof v === 'string' && Boolean(v.trim());
const fields = ['cards', 'articles', 'classics'];

// 选题配额不能降低正式成稿门槛。
const capacityLimits = (() => {
  try {
    return JSON.parse(readFileSync(path.join(repo, 'data', 'config', 'capacity.json'), 'utf8'))?.limits ?? {};
  } catch { return {}; }
})();
export const minSourcesFor = (channel) => {
  if (channel === 'product') return 3;
  if (channel === 'intel') return 2;
  if (channel === 'classic') return 1;
  if (channel === 'flash') return 1;
  const n = capacityLimits?.minSources?.[channel];
  return Number.isFinite(n) && n > 0 ? n : 3;
};

const markets = new Map([
  ['中国大陆', 'cn'], ['中国台湾', 'tw'], ['中国香港', 'hk'], ['美国', 'us'], ['英国', 'uk'],
  ['日本', 'jp'], ['澳大利亚', 'au'], ['加拿大', 'ca'], ['泰国', 'th'], ['欧盟', 'eu'], ['全球', 'global'], ['未核实', 'unknown'],
]);
const byteLimit = 2 * 1024 * 1024;
const timeLimit = 8000;
const dash = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});
const stamp = value => dash.format(value).replace(' ', '-').replace(':', '');

async function publicRoot() {
  for (const entry of ['public', 'copy-of-hardwaremind-ai---global-decision-platform (3)/public']) {
    const target = path.join(repo, entry);
    if (await exists(path.join(target, 'editorial-runtime.json'))) return target;
  }
  throw new Error('找不到 public/editorial-runtime.json');
}

async function inputs(args) {
  const files = [];
  let directory;
  for (let i = 0; i < args.length; i += 2) {
    const option = args[i], value = args[i + 1];
    if (!value || value.startsWith('--')) throw new Error(`缺少参数：${option}`);
    if (option === '--file') files.push(path.resolve(value));
    else if (option === '--dir' && !directory) directory = path.resolve(value);
    else throw new Error(`无效或重复参数：${option}`);
  }
  if (Boolean(files.length) === Boolean(directory)) throw new Error('用法：node scripts/verify-content.mjs --file <路径> [--file <路径>] 或 --dir data/inbox');
  if (directory) {
    // Only pending JSON files; done/ and rejected/ are historical, last-run.json is a receipt.
    const contents = await readdir(directory, { withFileTypes: true });
    files.push(...contents.filter(item => item.isFile() && /\.json$/i.test(item.name) && item.name !== 'last-run.json')
      .map(item => path.join(directory, item.name)).sort());
  }
  return [...new Set(files)];
}

function normalizeUrl(value) {
  if (!text(value)) return null;
  try {
    const u = new URL(value);
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.port) return null;
    u.hash = '';
    for (const name of [...u.searchParams.keys()]) {
      if (/^(utm_\w+|gclid|fbclid|msclkid)$/i.test(name)) u.searchParams.delete(name);
    }
    u.searchParams.sort();
    return u;
  } catch { return null; }
}

function isPublicIp(address) {
  if (isIP(address) === 4) {
    const [a, b, c] = address.split('.').map(Number);
    return a > 0 && a < 224 && a !== 10 && a !== 127 &&
      !(a === 100 && b >= 64 && b <= 127) && !(a === 169 && b === 254) &&
      !(a === 172 && b >= 16 && b <= 31) && !(a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)))) &&
      !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) && !(a === 203 && b === 0 && c === 113);
  }
  // Only IPv6 global unicast; no mapped, loopback, local or documentation addresses.
  return isIP(address) === 6 && /^[23][0-9a-f]{3}:/i.test(address) && !/^(2001:db8:|2002:)/i.test(address);
}

async function publicAddress(url, signal) {
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host || (!host.includes('.') && !isIP(host)) || /(?:^|\.)(?:local|localhost|internal|home|test|example|invalid|onion)$/i.test(host)) {
    throw new Error('非公网主机');
  }
  const addresses = isIP(host) ? [{ address: host, family: isIP(host) }] : await new Promise((resolve, reject) => {
    const aborted = () => reject(signal.reason);
    if (signal.aborted) return aborted();
    signal.addEventListener('abort', aborted, { once: true });
    lookup(host, { all: true }).then(resolve, reject).finally(() => signal.removeEventListener('abort', aborted));
  });
  if (addresses.length === 0 || addresses.some(a => !isPublicIp(a.address))) throw new Error('DNS/IP 含非公网地址');
  return addresses.find(a => a.family === 4) ?? addresses[0];
}

async function getPublic(url, signal) {
  const resolved = await publicAddress(url, signal);
  return new Promise((resolve, reject) => {
    // Use the checked DNS result on this connection (including every redirect).
    const transport = url.protocol === 'https:' ? httpsGet : httpGet;
    const request = transport(url, {
      signal, agent: false, family: resolved.family, autoSelectFamily: false,
      lookup: (_host, _options, callback) => callback(null, resolved.address, resolved.family),
      headers: { 'User-Agent': 'AivaContentVerifierBot/1.1 (+https://aivablue.netlify.app/; https://github.com/ssblue574/aivablue1.0)', Accept: 'text/html,text/plain,application/xhtml+xml', 'Accept-Encoding': 'identity' },
    }, response => {
      const status = response.statusCode;
      if (status !== 200) { response.destroy(); resolve({ status, headers: response.headers }); return; }
      const chunks = [];
      let bytes = 0;
      response.on('data', chunk => {
        bytes += chunk.length;
        if (bytes > byteLimit) { reject(new Error('响应超过 2 MiB')); response.destroy(); return; }
        chunks.push(chunk);
      });
      response.on('error', reject);
      response.on('end', () => resolve({ status, headers: response.headers, bytes: Buffer.concat(chunks) }));
    });
    request.on('error', reject);
  });
}

function entityDecode(s) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ', middot: '·' };
  return s.replace(/&(?:#(x[0-9a-f]+|\d+)|([a-z]+));/gi, (match, number, name) => {
    if (name) return named[name.toLowerCase()] ?? match;
    const code = number[0].toLowerCase() === 'x' ? parseInt(number.slice(1), 16) : Number(number);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
}

function stripHtml(html) {
  const clean = html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|template|svg|nav|footer|aside)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
  const article = clean.match(/<article\b[^>]*>([\s\S]*?)<\/article\s*>/i)
    ?? clean.match(/<main\b[^>]*>([\s\S]*?)<\/main\s*>/i)
    ?? clean.match(/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i);
  return entityDecode((article?.[1] ?? clean.replace(/<head\b[^>]*>[\s\S]*?<\/head\s*>/i, ' ')).replace(/<[^>]+>/g, ' '))
    .replace(/[\s\u200b-\u200d\ufeff]+/gu, ' ').trim();
}

function decodeJsonString(raw) {
  try { return JSON.parse(`"${raw}"`); } catch { return ''; }
}

/**
 * 现代站点常把正文塞进 JSON-LD 或内嵌 JSON，纯 HTML 抽取只剩标题壳。
 * 内容在、但机器读不到时不该判成「不可读」，所以补一层结构化正文提取。
 */
function embeddedArticle(html) {
  const pools = [];
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) pools.push(m[1]);
  for (const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    if (m[1].length > 2000 && /articleBody|"text"\s*:/.test(m[1])) pools.push(m[1]);
  }
  let best = '';
  // ARC XP（Arc Publishing）一类站点把正文放在 content_elements 里：{"type":"text","content":"..."}
  const parts = [];
  for (const m of html.matchAll(/"type"\s*:\s*"text"/g)) {
    const found = html.slice(m.index).match(/"content"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    if (found) parts.push(decodeJsonString(found[1]));
  }
  if (parts.length) best = parts.join(' ');
  for (const pool of pools) {
    for (const key of ['articleBody', 'text']) {
      for (const m of pool.matchAll(new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`, 'g'))) {
        const value = decodeJsonString(m[1]);
        if (value.length > best.length) best = value;
      }
    }
  }
  return best;
}

function canonicalFrom(html, url) {
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = tag.match(/\brel\s*=\s*["']canonical["']/i);
    const href = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (!rel || !href) continue;
    try { return normalizeUrl(new URL(entityDecode(href[1]), url).href)?.href ?? null; } catch { return null; }
  }
  return null;
}

async function probe(input, budget = timeLimit) {
  const signal = AbortSignal.timeout(budget);
  let url = input;
  const failed = (result, status, reason) => ({ result, status, chars: 0, finalUrl: url.href, reason });
  try {
    for (let i = 0; i <= 4; i++) {
      const response = await getPublic(url, signal);
      const status = response.status;
      if (status === 403 || status === 429) {
        const result=failed('blocked', status, '来源访问受限');
        const raw=response.headers['retry-after'];
        if(status===429&&raw){
          const ms=/^[0-9]+$/.test(raw)?Date.now()+1000*Number(raw):Date.parse(raw);
          if(Number.isFinite(ms))result.retryAt=ms;
        }
        return result;
      }
      if ([301, 302, 303, 307, 308].includes(status) && response.headers.location) {
        const next = normalizeUrl(new URL(response.headers.location, url).href);
        if (!next || i === 4) return failed('redirect-error', status, '无效链接或重定向过多');
        url = next;
        continue;
      }
      if (status !== 200) return failed('http-error', status, '未返回 HTTP 200');
      let bytes = response.bytes;
      const options = { maxOutputLength: byteLimit };
      const encoding = response.headers['content-encoding'];
      if (encoding === 'gzip') bytes = gunzipSync(bytes, options);
      else if (encoding === 'deflate') bytes = inflateSync(bytes, options);
      else if (encoding === 'br') bytes = brotliDecompressSync(bytes, options);
      else if (encoding && encoding !== 'identity') return failed('unreadable', status, '不支持该压缩格式');
      const ct = String(response.headers['content-type'] ?? '');
      // 许可条款可能是 PDF。只确认文件可取，不能把它算成已读的新闻来源。
      if (/^application\/pdf(?:;|$)/i.test(ct) && bytes.subarray(0, 5).toString() === '%PDF-') {
        return { ...failed('unreadable', status, 'PDF 需单独核阅许可条款'), pdf: true };
      }
      if (!/^(?:text\/(?:html|plain)|application\/xhtml\+xml)(?:;|$)/i.test(ct)) {
        return failed('unreadable', status, `不能在纯 Node 验证此响应正文：${ct || '无 Content-Type'}`);
      }
      const charset = (ct.match(/charset\s*=\s*["']?([\w-]+)/i) ?? bytes.toString('latin1', 0, 8192).match(/<meta\b[^>]*charset\s*=\s*["']?([\w-]+)/i))?.[1] ?? 'utf-8';
      const html = new TextDecoder(charset).decode(bytes);
      let plain = /^text\/plain/i.test(ct) ? html.trim() : stripHtml(productHtml(url,html));
      let chars = [...plain.replace(/\s+/gu, '')].length;
      if (chars < 200) {
        const embedded = embeddedArticle(html);
        const embeddedChars = [...embedded.replace(/\s+/gu, '')].length;
        if (embeddedChars > chars) { plain = embedded; chars = embeddedChars; }
      }
      const title = (html.match(/<title\b[^>]*>([^<]*)<\/title>/i) ?? [])[1] ?? '';
      if (/just a moment|attention required|access denied|verify.*human|captcha|robot or human/i.test(title)) {
        return failed('blocked', status, '页面返回拦截或验证界面，不计为正文');
      }
      const normalized = plain.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
      const signals = signalsFor(html,plain,url);
      const offer = await readOffer(url,html,target=>getPublic(target,signal));
      if(offer) signals.offer=offer;
      return { result: chars >= 200 ? 'pass' : 'too-short', status, chars, finalUrl: url.href,
        signals,
        assetLinks: coverMetadata(html, url.href), canonical: canonicalFrom(html, url), hash: createHash('sha256').update(normalized).digest('hex'), normalized };
    }
    return failed('redirect-error', null, '重定向过多');
  } catch (error) {
    return failed(signal.aborted ? 'timeout' : 'network-error', null, error.message);
  }
}

function sameSite(a, b) {
  const collapse = value => {
    const names = new URL(value).hostname.replace(/^www\./, '').split('.');
    const suffix = names.slice(-2).join('.');
    return names.slice(/^(?:com|net|org|co|gov|edu)\.[a-z]{2}$/.test(suffix) ? -3 : -2).join('.');
  };
  return collapse(a) === collapse(b);
}

function nearCopy(left, right) {
  const short = Math.min(left.length, right.length);
  if (short < 150 || short / Math.max(left.length, right.length) < 0.75) return false;
  const grams = s => {
    const result = new Set();
    // Use overlapping character shingles so CJK and Latin are handled alike.
    for (let i = 0; i + 12 <= Math.min(s.length, 30000); i++) result.add(s.slice(i, i + 12));
    return result;
  };
  const a = grams(left), b = grams(right);
  let shared = 0;
  for (const g of a) if (b.has(g)) shared++;
  return shared / (a.size + b.size - shared) >= 0.86 ||
    shared / Math.min(a.size, b.size) >= 0.95;
}

const stringsFrom = value => Array.isArray(value)
  ? value.map(item => text(item) ? item : object(item) ? item.url : null).filter(text) : [];

const sourceLinks = entry => [entry.sourceUrl, entry.primaryUrl, ...stringsFrom(entry.verifiedSources),
  ...stringsFrom(entry.referenceUrls), ...stringsFrom(entry.sourceUrls), ...stringsFrom(entry.sources)].filter(text);

// One bounded retry against the same URL and with identical content checks.
// Rate limits, access refusals, non-public URLs and short pages are final.
export function temporarySource(first){
  return first.result==='timeout' ||
    (first.result==='http-error'&&[502,503,504].includes(first.status)) ||
    (first.result==='network-error'&&/ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up/i.test(first.reason??''));
}
export function networkHold(rows,needed=1){
  // This only schedules an independent future gate. probeWithRetry must
  // never make a second attempt following a refusal in this job.
  const later=rows.filter(p=>temporarySource(p)||(p.result==='blocked'&&p.status===429)||
    (p.result==='rate-limited'&&p.status===403&&p.provider==='api.github.com'&&Number.isSafeInteger(p.retryAt)&&p.retryAt>Date.now())||
    (p.result==='dns-refused'&&['api.github.com','raw.githubusercontent.com'].includes(p.provider)));
  if(needed<1||later.length<needed)return {};
  return {temporary:true,retryAt:Math.max(Date.now()+30*60000,...later.map(p=>p.retryAt||0))};
}
export async function probeWithRetry(input,request=probe,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))) {
  const first=await request(input,timeLimit);
  if(!temporarySource(first))return first;
  await pause(900);
  // A distant publisher may respond slowly. Allow extra time only after a timeout.
  return request(input,first.result==='timeout'?timeLimit*2:timeLimit);
}

// Preserve the runner's observation in the receipt without forwarding remote error
// text, private addresses or response bodies. A readable primary shop does not
// excuse a broken additional purchase link.
function evidenceFailure(entry, url, row) {
  if (!row || !url || entry.channel !== 'product') return '';
  const role = url === entry.chinaPrice?.sourceUrl ? '大陆报价页' :
    url === entry.smartSourceUrl ? '智能功能原文' :
    entry.purchaseLinks?.some(link=>link.url===url) ? '购买页' : '产品证据页';
  const status = Number.isInteger(row.status) ? ' HTTP '+row.status : '';
  const reason = ({
    'too-short': '可读正文不足200字',
    'timeout': '超时',
    'blocked': row.status===429 ? '限流' : '访问受限',
    'network-error': '连接失败',
    'http-error': '响应异常',
    'redirect-error': '重定向异常',
    'unreadable': '正文格式不可读',
  })[row.result] ?? '缺少可核验正文';
  return '（'+role+'，'+reason+status+'）';
}

export async function sources(entry, { probeSource = probeWithRetry, cache = new Map(), min = minSourcesFor(entry.channel),
  newProduct = false, policyDay, policyConfig } = {}) {
  const active = applies(entry,policyDay,policyConfig);
  if (storeCandidate(entry) && (!active || !newProduct))
    return {pass:false,distinctReadable:0,required:3,urls:[],reason:'认证店价必须逐稿实时查证官网与交易页'};
  if (active) {
    try { assertEditorial(entry,policyDay,policyConfig); }
    catch (e) { return { pass:false, distinctReadable:0, required:min, urls:[], reason:e.message }; }
  }
  if (newProduct || entry.channel === 'product') min = Math.max(3, min);
  else if (entry.channel === 'intel') min = Math.max(2, min);
  const candidates = sourceLinks(entry);
  const unique = new Map();
  const results = [];
  for (const source of new Set(candidates)) {
    // Direct media is checked with HEAD, tag history, captions and a local
    // digest during editorial verification. It cannot count as a text source.
    if(active&&entry.channel==='flash'&&source===entry.video?.url&&
       /^https:\/\/github\.com\/[^?#]+\/releases\/tag\//i.test(entry.sourceUrl)&&source.endsWith('.mp4'))continue;
    const parsed = normalizeUrl(source);
    if (!parsed) { results.push({ input: source, result: 'invalid-url' }); continue; }
    if (!unique.has(parsed.href)) unique.set(parsed.href, parsed);
  }
  const urls = [...unique.values()];
  const accepted = [];
  for (let offset = 0; offset < urls.length; offset += 6) {
    const group = urls.slice(offset, offset + 6);
    const checked = await Promise.all(group.map(url => {
      if (!cache.has(url.href)) cache.set(url.href, probeSource(url));
      return cache.get(url.href);
    }));
    for (let i = 0; i < checked.length; i++) {
      const { normalized, hash, assetLinks, signals, ...details } = checked[i];
      const input = group[i].href;
      let duplicateOf;
      if (details.result === 'pass') {
        duplicateOf = accepted.find(a => a.finalUrl === details.finalUrl || (a.canonical ?? a.finalUrl) === (details.canonical ?? details.finalUrl) ||
          a.hash === hash || (sameSite(a.finalUrl, details.finalUrl) && nearCopy(a.normalized, normalized)))?.input;
        if (!duplicateOf) accepted.push({ ...details, input, normalized, hash, assetLinks });
      }
      results.push({ input, ...details, ...(duplicateOf ? { result: 'same-article', duplicateOf } : {}) });
    }
  }
  if (newProduct) {
    // 额外读取价格与授权依据，不能用两者凑齐三篇来源。
    for (const key of ['priceSourceUrl', 'imageLicenseUrl']) {
      const u = normalizeUrl(entry[key]);
      const fail = reason => ({ pass: false, distinctReadable: accepted.length, required: min, urls: results, reason: key + ' ' + reason });
      if (u?.protocol !== 'https:') return fail('必须为 HTTPS 链接');
      if (!cache.has(u.href)) cache.set(u.href, probeSource(u));
      const page = await cache.get(u.href);
      const final = normalizeUrl(page.finalUrl);
      if (page.result !== 'pass' && !(key === 'imageLicenseUrl' && page.pdf))
        return {...fail('依据不可读（'+page.result+(page.status?' HTTP '+page.status:'')+'）'),...networkHold([page])};
      if (final?.protocol !== 'https:' || !sameSite(u, final)) return fail('未能确认跳转后的依据站点');
      if (key === 'imageLicenseUrl' && accepted.some(a => a.finalUrl === final.href || a.canonical === final.href))
        return fail('不可用产品来源页代替授权页');
    }
  }
  if (entry.imageStatus === 'official-render') {
    const primary = normalizeUrl(entry.sourceUrl)?.href;
    const verified = accepted.find(result => result.input === primary);
    if (!verified || imagePolicyIssue({ ...entry, sourceUrl: verified.finalUrl }, { product: true })) {
      return { pass: false, distinctReadable: accepted.length, required: min, urls: results,
        reason: '官方渲染图的厂商原页未实际读到，或跳转离开了合规厂商原页' };
    }
    const expectedImage = normalizeUrl(entry.imageSourceUrl)?.href;
    const selected = entry.coverVersion === 'publisher-timestamp'
      ? publishedRender(entry, verified.assetLinks) : entry.imageSourceUrl;
    if (!expectedImage || !selected || !verified.assetLinks?.some(asset => normalizeUrl(asset)?.href === normalizeUrl(selected)?.href)) {
      const observed = (verified.assetLinks ?? []).slice(0,3).map(link => {
        const u=normalizeUrl(link);
        return u ? u.hostname + u.pathname : '无效网址';
      });
      return { pass: false, distinctReadable: accepted.length, required: min, urls: results,
        reason: '官方渲染图未与厂商原页公开的分享图匹配。原页资源：'+(observed.join('、')||'无') };
    }
  }
  let count = accepted.length;
  if (active) {
    if (entry.channel === 'product') {
      // Supplemental shop and mainland price pages cannot replace independent reporting.
      const skip = new Set([entry.chinaPrice.sourceUrl,...entry.purchaseLinks.map(link=>link.url),
        ...entry.verifiedSources.filter(waveCatalogue)].map(s=>normalizeUrl(s)?.href));
      const extraQuote=storeCandidate(entry)||waveCatalogue(entry.priceSourceUrl);
      for (const url of extraQuote?[entry.sourceUrl]:[entry.sourceUrl,entry.priceSourceUrl]) skip.delete(normalizeUrl(url)?.href);
      count = accepted.filter(row=>!skip.has(row.input)).length;
    }
    try { await verifyEditorial(entry,policyDay,url=>cache.get(normalizeUrl(url)?.href),policyConfig); }
    catch (e) {
      const unavailable=results.filter(p=>p.input===normalizeUrl(e.unreadableUrl)?.href);
      if(entry.channel==='flash' && e.demoProbe)unavailable.push(e.demoProbe);
      return { pass:false,distinctReadable:count,required:min,urls:results,
        reason:e.message+evidenceFailure(entry,e.unreadableUrl,unavailable[0]),...networkHold(unavailable) };
    }
  }
  return { pass: count >= min, distinctReadable: count, required: min, urls: results,
    ...networkHold(results,min-count) };
}

export async function image(entry, root, { product = category(entry) === 'product', productImages } = {}) {
  const value = entry.image;
  const issue = imagePolicyIssue(entry, { product });
  if (issue) return { pass: false, path: value ?? null, reason: issue };
  if (entry.imageStatus === 'fallback') return { pass: false, path: value ?? null, reason: 'imageStatus=fallback' };
  if (!text(value) || !/^\/images\/(?:[^/?#\\:]+\/)*[^/?#\\:]+$/u.test(value) || /%(?:2e|2f|5c)/i.test(value) ||
    value.split('/').some(segment => segment === '.' || segment === '..')) {
    return { pass: false, path: value ?? null, reason: '必须是 /images/ 下的自托管图片路径' };
  }
  if (/\/card-illustrations\/|(?:^|\/)generic\.svg$/i.test(value)) return { pass: false, path: value, reason: '路径指向通用示意图' };
  try {
    const file = path.resolve(root, value.slice(1));
    const [home, imageRoot, actual, status] = await Promise.all([realpath(root), realpath(path.join(root, 'images')), realpath(file), lstat(file)]);
    if (!imageRoot.startsWith(home + path.sep) || !actual.startsWith(imageRoot + path.sep) || !status.isFile() || status.size === 0) {
      return { pass: false, path: value, reason: '不是 public/images/ 内的非空文件' };
    }
    const digest = product && productImages ? await imageDigest(root, value) : null;
    if (product && productImages && !digest) return { pass: false, path: value, reason: '产品站内图无法计算指纹' };
    const duplicate = duplicateProductImage(digest, entry, productImages);
    if (duplicate) return { pass: false, path: value, reason: duplicate };
    return { pass: true, path: value, bytes: status.size, ...(digest ? { sha256: digest } : {}) };
  } catch {
    return { pass: false, path: value, reason: '站内图片文件不存在或不可读' };
  }
}

export function category(entry, target) {
  if (entry.channel === 'flash') return 'flash';
  if (entry.kind === 'classic' || entry.channel === 'classic') return 'classic';
  if (entry.kind === 'flash') return 'flash';
  if (entry.channel === 'story' && target) return target.kind === 'classic' ? 'classic' : 'product';
  if (entry.kind === 'product' || entry.kind === 'catalog' || entry.channel === 'product' || entry.channel === 'story') return 'product';
  if (['intel', 'startup', 'headline'].includes(entry.channel) || entry.kind === 'headline') {
    if (!entry.locales && !entry.title && !entry.content && entry.market) return 'product';
    return 'article';
  }
  return 'unknown';
}

function hasChapters(entry, factCount) {
  const chapters = entry.story?.chapters;
  return Array.isArray(chapters) && chapters.length === 4 &&
    chapters.every(chapter => object(chapter) && text(chapter.title) && text(chapter.body) &&
      (!factCount || (Array.isArray(chapter.facts) && chapter.facts.length === factCount &&
        chapter.facts.every(fact => object(fact) && text(fact.label) && text(fact.value)))));
}
const hasSpecs = entry => Array.isArray(entry.specs) && entry.specs.length >= 4 && entry.specs.length <= 8 &&
  entry.specs.every(spec => object(spec) && text(spec.label) && text(spec.value));

const evidenceKey = url => normalizeUrl(url)?.href.replace(/\/$/, '');
const distinctLinks = entry => new Set(sourceLinks(entry).map(evidenceKey).filter(Boolean));
const charCount = s => [...s.replace(/[\s\p{Cf}]/gu, '')].length;
export const intelLength = content => charCount(String(content ?? '').replace(/[#>*\x60\-\[\]()]/g, ''));

/** 只检查新产品的字段，不发请求、不推定授权或判级。实读与审核另行执行。 */
export function productEvidenceIssues(entry) {
  if (!object(entry)) return ['产品稿必须为对象'];
  const issues = [];
  if (entry.line === '国货自有' && entry.market !== '中国大陆')
    issues.push('国货自有须核实同款中国大陆在售，国际站价格不能代替大陆在售证据');
  for (const field of ['name', 'gist', 'source', 'imageCredit']) {
    if (!text(entry[field])) issues.push('缺少 ' + field);
  }
  const features = Array.isArray(entry.features) ? entry.features.filter(text).map(s => s.trim()) : [];
  if (new Set(features).size < 3) issues.push('features：至少三条不同的功能说明');
  if (!hasSpecs(entry)) issues.push('specs：4–8 条非空规格');
  if (!hasChapters(entry, 2)) issues.push('story：四章，每章恰有两条非空 facts');
  else if (charCount(entry.story.chapters.map(ch => ch.body).join('')) < 600) issues.push('产品四章正文不足 600 字');
  const p = entry.price;
  if (!object(p) || !Number.isFinite(p.value) || p.value <= 0 || typeof p.currency !== 'string' ||
      !/^[A-Z]{3}$/.test(p.currency)) issues.push('price：必须有正数 value 和三位 currency');
  const primary = normalizeUrl(entry.sourceUrl);
  const price = normalizeUrl(entry.priceSourceUrl);
  if (!primary) issues.push('缺少有效 sourceUrl');
  if (price?.protocol !== 'https:' || !primary || (!sameSite(primary, price) && !storeCandidate(entry)))
    issues.push('priceSourceUrl：需与厂商主来源同站的 HTTPS 官方价页');
  const links = distinctLinks(entry);
  if (links.size < minSourcesFor('product')) issues.push('产品来源不足 3 条');
  if (normalizeUrl(entry.imageSourceUrl)?.protocol !== 'https:') issues.push('缺少 HTTPS imageSourceUrl');
  const license = evidenceKey(entry.imageLicenseUrl);
  if (normalizeUrl(entry.imageLicenseUrl)?.protocol !== 'https:' || links.has(license) ||
      license === evidenceKey(entry.imageSourceUrl) || license === evidenceKey(entry.priceSourceUrl))
    issues.push('imageLicenseUrl：需独立授权页，不能以产品、价格或图片链接代替');
  return issues;
}

export function intelEvidenceIssues(entry) {
  const issues = [];
  if (intelLength(entry.content) < 500) issues.push('情报正文不足 500 字');
  if (distinctLinks(entry).size < minSourcesFor('intel')) issues.push('情报独立来源不足 2 条');
  return issues;
}

export function schema(entry, type, { newProduct = type === 'product' && entry.channel === 'product',
  newIntel = type === 'article' && entry.channel === 'intel' && !entry.locales } = {}) {
  const missing = [];
  if (type === 'product') {
    if (newProduct) missing.push(...productEvidenceIssues(entry));
    else {
      // 历史卡补文不追溯要求补齐价格与授权字段。
      if (!hasChapters(entry, 2)) missing.push('story：四章，每章恰有两条非空 facts');
      if (!hasSpecs(entry)) missing.push('specs：4–8 条非空规格');
      const p = entry.price;
      if (!(Object.hasOwn(entry, 'price') && (p === null || (object(p) && Number.isFinite(p.value) &&
        /^[A-Z]{3}$/.test(typeof p.currency === 'string' ? p.currency : ''))))) missing.push('price：显式 null 或含数字 value、三位 currency');
    }
    const region = markets.get(entry.market);
    if (!region || !text(entry.id) || !entry.id.endsWith('-' + region)) missing.push(`market 与 id 地区后缀不一致（market=${entry.market ?? '缺失'}；期望=${region ?? '未知'}）`);
  } else if (type === 'classic') {
    if (!hasChapters(entry) && !hasSpecs(entry)) missing.push('story：四章齐全，或 specs：4–8 条（至少满足一项）');
    if (!text(entry.image)) missing.push('缺少 image');
    if (!normalizeUrl(entry.sourceUrl)) missing.push('缺少有效 sourceUrl');
  } else if (type === 'flash' && entry.channel === 'flash') {
    missing.push(...flashIntakeIssues(entry));
  } else if (type === 'flash' || type === 'article') {
    if (newIntel) missing.push(...intelEvidenceIssues(entry));
    const locale = entry.locales?.zh ?? entry.locales?.en;
    const event = text(entry.content) || text(entry.event) || (Array.isArray(locale?.body) && locale.body.some(block => text(block?.text)));
    const day = entry.occurredAt;
    if (!text(entry.title) && !text(locale?.title)) missing.push('缺少标题');
    if (!text(day) || !/^\d{4}-\d{2}-\d{2}(?:T.+)?$/.test(day) || !Number.isFinite(Date.parse(day)) ||
      new Date(day.slice(0, 10)).toISOString().slice(0, 10) !== day.slice(0, 10)) missing.push('缺少有效时间');
    if (!event) missing.push('缺少事件正文');
    if (!normalizeUrl(entry.sourceUrl) || !text(entry.source)) missing.push('缺少来源或有效来源 URL');
    if (type === 'flash' && !text(entry.image)) missing.push('缺少图片');
  } else missing.push('未识别的内容类别');
  return { pass: missing.length === 0, type, issues: missing };
}

export function dedupe(entry, targets, seen) {
  if (!text(entry.id)) return { pass: false, reason: '缺少 id' };
  if (seen.has(entry.id)) return { pass: false, reason: '同批重复 id' };
  const existsInRuntime = targets.has(entry.id);
  if (entry.channel === 'story' && !existsInRuntime) return { pass: false, reason: 'story 的目标卡不存在' };
  if (existsInRuntime && (!targets.get(entry.id).card || !(text(entry.reviewVersion) || (Number.isInteger(entry.reviewVersion) && entry.reviewVersion > 0)))) {
    return { pass: false, reason: '运行库已有该 id；只允许带 reviewVersion 的已有卡补齐' };
  }
  return { pass: true, existsInRuntime, ...(existsInRuntime ? { reviewVersion: entry.reviewVersion } : {}) };
}

async function main() {
  const policyDay = new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  const files = await inputs(process.argv.slice(2));
  const root = await publicRoot();
  const runtime = JSON.parse(await readFile(path.join(root, 'editorial-runtime.json'), 'utf8'));
  const targets = new Map(fields.flatMap(group => (runtime[group] ?? []).filter(x => text(x?.id))
    .map(entry => [entry.id, { entry, card: group !== 'articles' }])));
  const seen = new Set();
  const productImages = await productImageIndex(root, runtime.cards);
  const cache = new Map();
  const items = [];
  async function verify(entry, sourceFile, index) {
    if (!object(entry)) { items.push({ sourceFile, index, id: null, PASS: false, error: '候选必须是对象' }); return; }
    const target = targets.get(entry.id)?.entry;
    // A story is a patch against an existing card. Evaluate its effective fields, but never
    // copy a reviewVersion (or extra sources) from another file or approval.
    const effective = entry.channel === 'story' && target ? { ...target, ...entry } : entry;
    const type = category(entry, target);
    const product = type === 'product' && (entry.channel === 'product' || target?.kind === 'product' ||
      (entry.channel === 'intel' && entry.kind === 'product' && !entry.title && !entry.content));
    const newProduct = type === 'product' && !target;
    const newIntel = type === 'article' && effective.channel === 'intel' && !target;
    const [A, B] = await Promise.all([sources(effective, { cache, newProduct, policyDay }), image(effective, root, { product, productImages })]);
    const C = schema(effective, type, { newProduct, newIntel });
    const D = dedupe(entry, targets, seen);
    if (text(entry.id)) seen.add(entry.id);
    const gates = { A, B, C, D };
    if (Object.values(gates).every(gate => gate.pass) && B.sha256 && !productImages.has(B.sha256)) productImages.set(B.sha256, entry.id);
    items.push({ sourceFile, index, id: entry.id ?? null, PASS: Object.values(gates).every(gate => gate.pass), gates });
  }
  for (const file of files) {
    let data;
    try { data = JSON.parse(await readFile(file, 'utf8')); }
    catch (error) { items.push({ sourceFile: file, id: null, PASS: false, error: error.message }); continue; }
    const list = Array.isArray(data) ? data
      : (object(data) && !data.id && fields.some(key => Array.isArray(data[key]))) ? fields.flatMap(key => data[key] ?? []) : [data];
    if (!list.length) items.push({ sourceFile: file, id: null, PASS: false, error: '没有候选记录' });
    for (let i = 0; i < list.length; i++) await verify(list[i], file, i + 1);
  }

  const createdAt = new Date();
  const summary = { total: items.length, passed: items.filter(item => item.PASS).length, failed: items.filter(item => !item.PASS).length };
  const artifacts = path.join(repo, 'artifacts', 'verify');
  await mkdir(artifacts, { recursive: true });
  const safeRoot = await realpath(repo);
  if (!(await realpath(artifacts)).startsWith(safeRoot + path.sep)) throw new Error('报告目录不可指向仓库外');
  const receipt = path.join(artifacts, stamp(createdAt) + '.json');
  const tmp = path.join(artifacts, '.' + randomUUID() + '.tmp');
  try {
    await writeFile(tmp, JSON.stringify({ createdAt: createdAt.toISOString(), timeZone: 'Asia/Shanghai', summary, items }, null, 2) + '\n', { flag: 'wx' });
    await rename(tmp, receipt);
  } finally { await rm(tmp, { force: true }); }
  for (const item of items) console.log(JSON.stringify(item));
  console.log(`验收 ${summary.passed}/${summary.total} 通过｜报告：${path.relative(repo, receipt)}`);
  if (summary.failed) process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 2;
  });
}
