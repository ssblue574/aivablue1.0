#!/usr/bin/env node
/**
 * Extra leads for plan-queue, never drafts or approvals.
 * node scripts/fetch-extra-editorial.mjs [--date YYYY-MM-DD] [--dry]
 * Archive dates refer to the museum event or the original dated publication.
 * Images are HEAD-checked leads only. No rights or independent checks implied.
 */
import { createHash } from 'node:crypto';
import { lookup } from 'node:dns';
import { request } from 'node:https';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const archiveSites = [
  ['Arduino', 'blog.arduino.cc'],
  ['NVIDIA', 'blogs.nvidia.com'],
  ['Microsoft Research', 'www.microsoft.com/en-us/research'],
  ['NASA', 'www.nasa.gov'],
];
const feeds = [
  ['Samsung', 'https://news.samsung.com/global/category/press-resources/press-release/feed', 'img.global.news.samsung.com'],
  ['Google', 'https://blog.google/rss/', 'storage.googleapis.com/gweb-uniblog-publish-prod/'],
  ['Raspberry Pi', 'https://www.raspberrypi.com/feed/'],
  ['Microsoft Windows', 'https://blogs.windows.com/feed/', 'blogs.windows.com'],
  ['OpenAI', 'https://openai.com/news/rss.xml', 'cdn.openai.com'],
  ['NVIDIA', 'https://blogs.nvidia.com/feed/'],
  ['AWS', 'https://aws.amazon.com/blogs/aws/feed/', 'd2908q01vomqb2.cloudfront.net'],
  ['ESA', 'https://www.esa.int/rss/science.rss', 'media.esa.int'],
  ['ESA', 'https://www.esa.int/rss/latest-news-homepage.rss', 'media.esa.int'],
  ['PR TIMES', 'https://prtimes.jp/index.rdf'],
  ['NASA', 'https://www.nasa.gov/feed/', 'assets.science.nasa.gov'],
];
const yc = 'https://www.ycombinator.com/launches';
const months = 'january february march april may june july august september october november december'.split(' ');
const dayMs = 86400000;
const chinaDay = ms => new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
const idFor = url => createHash('sha256').update(url).digest('hex').slice(0, 16);

export const validDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
function publication(stamp, day, age) {
  if (!/(?:Z|GMT|UTC|[+-]\d{2}:?\d{2})$/i.test(stamp ?? '')) return;
  const parts = stamp.match(/^(?:\w{3}, )?(\d{1,2}) (\w{3}) (\d{4}) /);
  const month = parts && months.findIndex(m => m.startsWith(parts[2].toLowerCase())) + 1;
  const raw = parts ? [parts[3], String(month).padStart(2, '0'), parts[1].padStart(2, '0')].join('-') : stamp.slice(0, 10);
  if (!validDay(raw)) return;
  const at = Date.parse(stamp);
  if (!Number.isFinite(at) || at > Date.now()) return;
  const when = chinaDay(at);
  if (when <= day && Date.parse(day) - Date.parse(when) <= age * dayMs) return when;
}
function clean(s = '') {
  const named = { amp: '&', quot: '"', apos: "'", nbsp: ' ', lt: '<', gt: '>' };
  return String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1')
    .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, code) => {
      if (!code.startsWith('#')) return named[code] ?? all;
      const n = code[1] === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    }).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}
function allowed(url, hosts) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.port && !u.username && !u.password &&
      hosts.some(h => h && (h.includes('/') ? u.href.startsWith('https://' + h) : u.hostname === h));
  } catch { return false; }
}

// YC founders supply their own website URLs. Resolve once per connection and
// refuse private/loopback addresses and redirects, even for a public hostname.
export function isPublicIPv4(ip) {
  const [a, b, c] = ip.split('.').map(Number);
  return a > 0 && a < 224 && ![10, 127].includes(a) && !(a === 100 && b >= 64 && b <= 127) &&
    !(a === 169 && b === 254) && !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && (b === 168 || (b === 0 && [0, 2].includes(c)))) &&
    !(a === 198 && ([18, 19].includes(b) || (b === 51 && c === 100))) &&
    !(a === 203 && b === 0 && c === 113);
}
function publicLookup(host, opts, done) {
  lookup(host, { family: 4 }, (err, ip) => {
    if (err || !isPublicIPv4(ip)) return done(err || Error('非公网地址'));
    done(null, opts.all ? [{ address: ip, family: 4 }] : ip, 4);
  });
}
async function read(url, type = 'html') {
  try { return await requestOnce(url, type); }
  catch (error) {
    if (type === 'company' || type === 'image') throw error;
    if (!['ABORT_ERR', 'ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN'].includes(error.code) &&
        !/^HTTP (502|503|504)\b/.test(error.message)) throw error;
    await new Promise(resolve => setTimeout(resolve, 650));
    return requestOnce(url, type);
  }
}
async function requestOnce(url, type, redirects = 1) {
  const u = new URL(url);
  if (!allowed(url, [u.hostname]) || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname)) throw Error('无效链接');
  return new Promise((resolve, reject) => {
    const req = request(u, {
      method: type === 'image' ? 'HEAD' : 'GET',
      ...(['company', 'image'].includes(type) ? { lookup: publicLookup, family: 4 } : {}),
      headers: { 'User-Agent': 'AivaQueueBot/1.0 (+https://aivablue.netlify.app)', Accept: type === 'json' ? 'application/json' : '*/*' },
      signal: AbortSignal.timeout(['company', 'image'].includes(type) ? 6000 : 10000),
    }, res => {
      const mime = res.headers['content-type'] ?? '';
      const status = res.statusCode;
      if (redirects && [301, 302, 307, 308].includes(status) && res.headers.location) {
        res.destroy();
        try {
          const next = new URL(res.headers.location, u);
          if (next.hostname.replace(/^www\./, '') !== u.hostname.replace(/^www\./, '')) throw Error('跨站重定向');
          return resolve(requestOnce(next.href, type, redirects - 1));
        } catch (e) { return reject(e); }
      }
      const expected = { image: /^image\//i, html: /html/i, company: /html/i, json: /json/i, feed: /xml|rss|atom/i }[type];
      if (status !== 200 || !expected.test(mime)) {
        res.destroy();
        return reject(Error('HTTP ' + status + ' ' + mime.slice(0, 60)));
      }
      if (type === 'image') { res.resume(); return resolve(true); }
      let body = '';
      res.setEncoding('utf8').on('data', chunk => {
        body += chunk;
        if (body.length > 4000000) res.destroy(Error('响应过大'));
      }).once('error', reject).once('end', () => resolve(body));
    });
    req.once('error', reject);
    req.end();
  });
}

function lead(channel, title, occurredAt, source, sourceUrl, dateBasis, imageSourceUrl = '') {
  return {
    id: channel + '-' + idFor(sourceUrl), channel, line: channel === 'classic' ? '精选' : '资讯',
    title, occurredAt, dateBasis, source, sourceUrl, sources: [sourceUrl], imageSourceUrl,
    official: channel !== 'startup', market: '',
    ...(channel === 'classic' ? { eventType: 'archival-reference' } : {}),
  };
}

export function historyRows(html, day) {
  const [, m, d] = day.split('-').map(Number);
  const path = 'https://www.computerhistory.org/tdih/' + months[m - 1] + '/' + d + '/';
  const rows = [];
  for (const block of html.split(/<div id="[^"]+" class="chm-exhibit-timeline-decade-row\b/).slice(1)) {
    const date = block.match(/class="chm-tdih-entry-date">(\w+)\s+(\d+),\s+(\d{4})</i);
    const title = clean(block.match(/class="chm-tdih-entry-title">([\s\S]+?)<\/span>/)?.[1]);
    if (!date || date[1].toLowerCase() !== months[m - 1] || +date[2] !== d ||
      date[3] >= day.slice(0, 4) || !title || /\b(born|dies|died|birthday)\b/i.test(title)) continue;
    const stamp = date[3] + day.slice(4);
    if (!validDay(stamp)) continue;
    const img = block.match(/<img[^>]* src="((?:https:)?\/\/images\.computerhistory\.org\/tdih\/[^"]+)"/)?.[1];
    rows.push(lead('classic', title, stamp, 'Computer History Museum', path, 'museum-event',
      img ? new URL(clean(img), path).href : ''));
  }
  // One page is one primary URL, even when it contains several events.
  return rows.slice(0, 1);
}

export function archiveRows(posts, target, [publisher, host]) {
  const result = [];
  for (const post of posts) {
    const title = clean(post.title?.rendered);
    const stamp = post.date?.slice(0, 10);
    if (!validDay(stamp) || stamp !== target || !allowed(post.link, [host]) || /\/podcast\//i.test(post.link)) continue;
    if (title.length < 10 || /\b(?:podcast|award|roundup|recap|interview|interns?|hiring|events?|celebrates?|to host|invites?|preview|webinar|in review|most popular|opinion|signatories|highlights|summary|case you missed it|forrester report|to launch|prepares for)\b/i.test(title)) continue;
    if (!/\b(?:arduino|led|robot\w*|sensor\w*|chip\w*|gpu\w*|computer\w*|computing|AI|device\w*|programm\w*|tool\w*|digital|wireless|mobile|network\w*|memory|hardware|machine|open.source|camera\w*|satellite\w*|rover\w*|spacecraft|telescope\w*|probe\w*|lander\w*|aircraft|jet|flight|simulat\w*|technology|technologies|virtual|reality|quantum|system\w*|launch\w*|3d|engine\w*|station)\b/i.test(title)) continue;
    const img = post._embedded?.['wp:featuredmedia']?.[0]?.source_url;
    result.push(lead('classic', title, stamp, publisher, post.link, 'publisher-archive-publication',
      allowed(img, [host, 'blogs.nvidia.com', 'www.nasa.gov', 'assets.science.nasa.gov']) ? img : ''));
  }
  return result;
}

// The PR TIMES RDF timestamp can be the last edit. Confirm the first publication
// on the article page. Japanese timestamps without an offset are local to Tokyo.
export function pressPublication(html, day, age) {
  const stamp = html.match(/"datePublished"\s*:\s*"([^"]+)"/i)?.[1]
    ?? html.match(/<time\b[^>]*\bdatetime=["']([^"']+)["']/i)?.[1];
  if (!stamp || !/^\d{4}-\d\d-\d\d[ T](?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:?\d\d)?$/.test(stamp)) return;
  const iso = stamp.replace(' ', 'T');
  return publication(/(?:Z|[+-]\d\d:?\d\d)$/.test(iso) ? iso : iso + '+09:00', day, age);
}

function pressRows(xml, day, age) {
  const companies = new Set(), rows = [];
  for (const [, about, item] of xml.matchAll(/<item\b[^>]*\brdf:about=["']([^"']+)["'][^>]*>([\s\S]*?)<\/item>/gi)) {
    const url = clean(item.match(/<link>([\s\S]*?)<\/link>/i)?.[1]);
    const match = url.match(/^https:\/\/prtimes\.jp\/main\/html\/rd\/p\/(\d{9})\.(\d{9})\.html$/);
    const title = clean(item.match(/<title>([\s\S]*?)<\/title>/i)?.[1]);
    const corp = clean(item.match(/<dc:corp>([\s\S]*?)<\/dc:corp>/i)?.[1]);
    const when = publication(clean(item.match(/<dc:date>(.*?)<\/dc:date>/i)?.[1]), day, age);
    if (!match || url !== about || !when || !corp || companies.has(corp) || companies.has(match[2])) continue;
    const headline = title.normalize('NFKC');
    if (/(?:事例|求人|入会|加盟|料金プラン|新メニュー|価格改定|ランキング|ホワイトペーパー|レポート|調査結果)/.test(headline) ||
        !/(?:人工知能|生成AI|(?<![a-z])AI(?![a-z])|ロボット|センサー?|ドローン|半導体|量子|人工衛星|宇宙探査|3Dプリンタ|自動運転|ソフトウェア|ウェアラブル|IoT|テクノロジー|機械学習|クラウド|デバイス|API\b)/i.test(headline) ||
        !/(?:を公開|正式公開|を発表|をリリース|提供を?開始|販売を?開始|新発売|実証(?:実験)?を?開始|実証に成功|開発に成功|機能を追加|開催しました|開催報告|登壇しました)/.test(headline) ||
        /(?:予定|予告|今後|近日|まもなく|先行予約|募集|申込|招待|セール|割引|値引|クーポン|キャンペーン|ランキング|受賞|調査|アンケート|ウェビナー|投資|ファンド|セミナー|説明会|採用|記念|決算|[0-9]+月[0-9]+日(?:より|から|に))/.test(headline)) continue;
    companies.add(match[2]); companies.add(corp);
    rows.push({
      ...lead('flash', title, when, corp + '（PR TIMES）', url, 'company-press-release-publication'),
      vendor: corp, sourceRoles: ['company-press-release'], independentConfirmation: false,
    });
    if (rows.length === 10) break;
  }
  return rows;
}

export function flashRows(xml, day, age, [publisher, feed, media]) {
  if (feed === 'https://prtimes.jp/index.rdf') return pressRows(xml, day, age);
  const host = new URL(feed).hostname;
  const result = [];
  for (const [, item] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const title = clean(item.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]);
    const url = clean(item.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1]);
    const when = publication(clean(item.match(/<pubDate>(.*?)<\/pubDate>/i)?.[1]), day, age);
    const mission = publisher === 'ESA' && /\b(?:glimpsed|reveals|captures|enters orbit|reaches|touches down|docks|discovers|detects|returns images|begins operations|becomes first)\b/i.test(title);
    if (!when || !allowed(url, [host]) || title.length < 10 ||
      /\b(?:prepares? for|scheduled|set to|to (?:release|separate|arrive|reveal|deploy)|upcoming|next week|planning to)\b/i.test(title) ||
      /\b(?:will|coming soon|invitation|earnings|awards?|to unveil|to announce|to launch|trends|gifts?|sale|games?|rumou?r|preview event|watch live|roundup|week in review|leadership)\b/i.test(title) ||
      !mission && !/\b(?:debut[s]?|introduc(?:ing|es|ed)|announc(?:ing|es|ed)|launch(?:es|ed|ing)?|releas(?:es|ed|ing)|unveil(?:s|ed)|now available|generally available|expands|adds|first images|now supports|completes|arrival)\b/i.test(title)) continue;
    const img = clean(item.match(/<(?:media:content|media:thumbnail|enclosure)\b[^>]*\burl="([^"]+)"/i)?.[1] ??
      (publisher === 'ESA' ? item.match(/<description>\s*(?:<!\[CDATA\[)?<img\b[^>]*\bsrc="([^"]+)"/i)?.[1] : ''));
    result.push(lead('flash', title, when, publisher, url, 'official-announcement-publication',
      allowed(img, [host, media]) ? img : ''));
  }
  return result.slice(0, 5);
}

export function startupLead(hit, post, companyPage, day, age) {
  const company = hit.company;
  const date = publication(post.created_at, day, age);
  const page = company?.url;
  if (!date || !company?.name || !company.id || hit.id !== post.id || hit.slug !== post.slug ||
    hit.created_at !== post.created_at || company.id !== post.company?.id || page !== post.company.url ||
    !/^[a-zA-Z0-9-]+$/.test(hit.slug) || !page?.startsWith('https://')) return;
  const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const brand = norm(company.name.replace(/\s+(inc\.?|ltd\.?|llc)$/i, ''));
  const title = clean(post.title);
  const text = clean(companyPage.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' '));
  const site = new URL(page);
  if (/\b(?:tax|investing|trading|loan|gambling|casino|crypto|betting)\b/i.test(title)) return;
  if (brand.length < 3 || !norm(site.hostname.split('.').slice(0, -1).join('')).includes(brand) ||
    !norm(text).includes(brand) || !norm(post.body ?? '').includes(brand) || title.length < 8 ||
    !allowed(page, [site.hostname]) || text.length < 50 || !post.body.includes(site.hostname.replace(/^www\./, ''))) return;
  // Team post plus its related product site, never two independent confirmations.
  const sourceUrl = yc + '/' + hit.slug;
  return {
    ...lead('startup', title, date, 'Launch YC', sourceUrl, 'yc-launch-post-created'),
    sources: [sourceUrl, page], vendor: company.name,
    sourceRoles: ['founder-post', 'company-background'], independentConfirmation: false,
  };
}

async function mapLimit(list, size, fn) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (i < list.length) {
      const n = i++;
      const x = list[n];
      try { out[n] = await fn(x); }
      catch (err) { console.warn(String(x.url ?? x.title ?? x.slug).slice(0, 130), err.message); }
    }
  }));
  return out.flat().filter(Boolean);
}

function ogImage(html, page) {
  const tag = html.match(/<meta\b[^>]*\bproperty=["']og:image["'][^>]*>/i)?.[0];
  const raw = clean(tag?.match(/\bcontent=["']([^"']+)["']/i)?.[1]);
  if (!raw) return '';
  try { return new URL(raw, page).href; } catch { return ''; }
}

export async function startupRows(day, maxAge, get = read) {
  const age = Math.min(45, maxAge ?? 45);
  const deadline = Date.now() + 95000;
  const fresh = [], ids = new Set(), hosts = new Set();
  for (let page = 0; page < 3 && Date.now() < deadline; page++) {
    try {
      const data = JSON.parse(await get(page ? yc + '?page=' + page : yc, 'json'));
      if (!Array.isArray(data.hits) || (data.page != null && data.page !== page)) break;
      for (const hit of data.hits.slice(0, 20)) {
        const company = hit?.company;
        if (!company?.id || !company.name || ids.has(company.id) || !/^[A-Za-z0-9-]+$/.test(hit.slug ?? '') ||
            !publication(hit.created_at, day, age) || !URL.canParse(company.url)) continue;
        const site = new URL(company.url), host = site.hostname.replace(/^www\./, '');
        if (!allowed(company.url, [site.hostname]) || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host) || hosts.has(host)) continue;
        ids.add(company.id); hosts.add(host); fresh.push(hit);
      }
      if (!Number.isInteger(data.nbPages) || page + 1 >= data.nbPages || !data.hits.length) break;
    } catch (err) { console.warn('Launch YC page', page, err.message); }
  }
  return mapLimit(fresh, 4, async hit => {
    if (Date.now() >= deadline) return;
    const post = JSON.parse(await get(yc + '/' + hit.slug, 'json'));
    if (hit.company.url !== post.company?.url || hit.company.id !== post.company.id ||
        hit.id !== post.id || hit.slug !== post.slug || hit.created_at !== post.created_at || Date.now() >= deadline) return;
    const page = post.company.url;
    const home = await get(page, 'company');
    const row = startupLead(hit, post, home, day, age);
    if (!row) return;
    const host = new URL(page).hostname.replace(/^www\./, '');
    const image = ogImage(home, page);
    if (Date.now() < deadline && allowed(image, [host, 'www.' + host])) {
      try {
        await get(image, 'image');
        row.imageSourceUrl = image;
        row.imageHost = new URL(image).hostname;
      } catch { /* The lead remains useful without a verified image. */ }
    }
    return row;
  });
}

export async function collect(day, limits, get = read) {
  if (!validDay(day)) throw Error('日期必须为 YYYY-MM-DD');
  const [year, month, date] = day.split('-').map(Number);
  const jobs = [{
    url: 'https://www.computerhistory.org/tdih/' + months[month - 1] + '/' + date + '/',
    parse: html => historyRows(html, day), type: 'html',
  }];
  for (const f of feeds) jobs.push({ url: f[1], type: 'feed', parse: xml => flashRows(xml, day, limits.flash, f) });
  // Exact publication day in each archive, not a launch or invention date.
  for (const offset of [10, 5, 15, 8, 12, 6, 7, 9, 11, 13, 14]) {
    const target = (year - offset) + day.slice(4);
    if (!validDay(target)) continue;
    const after = new Date(Date.parse(target) - 1000).toISOString().slice(0, 19);
    const before = new Date(Date.parse(target) + dayMs).toISOString().slice(0, 19);
    for (const pair of archiveSites) jobs.push({
      url: 'https://' + pair[1] + '/wp-json/wp/v2/posts?after=' + after + '&before=' + before +
        '&_fields=link,date,title,_links,_embedded&_embed=wp:featuredmedia',
      type: 'json', parse: raw => archiveRows(JSON.parse(raw), target, pair),
    });
  }
  const [base, startups] = await Promise.all([
    mapLimit(jobs, 6, async j => j.parse(await get(j.url, j.type))),
    startupRows(day, limits.startup, get),
  ]);
  const unique = [...new Map(base.map(x => [x.sourceUrl, x])).values()];
  const checked = await mapLimit(unique, 6, async row => {
    const html = await get(row.sourceUrl, 'html');
    if (html.length < 400 || /<title>\s*(?:access denied|just a moment|page not found|forbidden)/i.test(html)) return;
    const og = ogImage(html, row.sourceUrl);
    const urls = new Set([row.imageSourceUrl]);
    const press = row.sourceUrl.match(/^https:\/\/prtimes\.jp\/main\/html\/rd\/p\/(\d+)\.(\d+)\.html$/);
    if (press) {
      const firstPublished = pressPublication(html, day, limits.flash);
      if (!firstPublished) return;
      row.occurredAt = firstPublished;
      row.publicationChecked = true;
      row.occurredAtBasis = 'PR TIMES article publication, Beijing date';
      const path = 'prcdn.freetls.fastly.net/release_image/' + Number(press[2]) + '/' + Number(press[1]) + '/';
      if (allowed(og, [path])) urls.add(og);
    } else if (row.dateBasis !== 'museum-event' && allowed(og, [
      new URL(row.sourceUrl).hostname, feeds.find(f => f[0] === row.source)?.[2],
    ])) urls.add(og);
    row.imageSourceUrl = '';
    for (const next of urls) {
      if (!next) continue;
      try { await get(next, 'image'); row.imageSourceUrl = next; break; }
      catch { /* Invalid feed thumbnails may have an authoritative og:image alternative. */ }
    }
    if (row.imageSourceUrl) row.imageHost = new URL(row.imageSourceUrl).hostname;
    return row;
  });
  return [...checked, ...startups];
}

async function main() {
  const args = process.argv.slice(2);
  const day = args.includes('--date') ? args[args.indexOf('--date') + 1] : chinaDay(Date.now());
  const config = JSON.parse(await readFile(new URL('data/config/capacity.json', root), 'utf8'));
  const items = await collect(day, config.limits.maxAgeDays);
  for (const channel of ['flash', 'classic', 'startup']) {
    const group = items.filter(x => x.channel === channel);
    console.log(day, channel, '候选', group.length, '可达图片', group.filter(x => x.imageSourceUrl).length);
    if (args.includes('--dry')) for (const x of group) console.log(x.id, x.occurredAt, x.source, x.title);
  }
  if (!items.length) throw Error('未取得候选，保留已有文件');
  if (!args.includes('--dry')) {
    const dir = new URL('data/queue/candidates/', root);
    await mkdir(dir, { recursive: true });
    const file = new URL(day + '-extra-editorial.json', dir);
    await writeFile(file, JSON.stringify(items, null, 2) + '\n');
    console.log('仅写候选，不计入库', fileURLToPath(file));
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(err => { console.error(err.message); process.exitCode = 1; });
