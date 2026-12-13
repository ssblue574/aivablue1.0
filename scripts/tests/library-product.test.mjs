import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { transfer } from '../library-to-inbox.mjs';
import { productEvidenceIssues, schema, sources } from '../verify-content.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const now = Date.parse('2026-12-12T16:00:01Z'); // 北京时间 12 月 13 日
const sourceUrl = 'https://vendor.example/camera';
const other = 'https://press.example/review';
const chapters = Array.from({ length: 4 }, (_, i) => ({
  kicker: '第' + (i + 1) + '章', title: '样例' + i, body: '测试正文'.repeat(40),
  facts: [{ label: '品牌', value: '样例' }, { label: '型号', value: 'ABC' }],
}));
const product = {
  id: 'camera-cn', channel: 'product', _library: { tier: 'A', issues: [] },
  line: '国货自有', reviewVersion: 'v2', name: '相机', brand: '品牌', model: 'ABC',
  gist: '小型相机', category: '影像', market: '中国大陆', state: '在售',
  price: { value: 900, currency: 'CNY', type: '公开价' }, priceSourceUrl: 'https://vendor.example/store',
  source: '厂商资料', sourceUrl, verifiedSources: [sourceUrl, other],
  referenceUrls: [other + '#intro', 'https://retail.example/product'],
  risk: '保修地区限制', gap: '交付时间未核实', occurredAt: '2026-12-09',
  story: { chapters, opening: '开场', brandLine: '相机' },
  specs: Array.from({ length: 4 }, (_, i) => ({ label: '参数' + i, value: String(i) })),
  channels: [{ name: '官网', pros: ['原厂保修'] }], features: ['构图', '对焦', '连拍'],
  imageSourceUrl: 'https://vendor.example/camera.jpg', imageCredit: '品牌官网',
  imageLicenseUrl: 'https://vendor.example/terms', image: null,
};
test('国货自有需明确大陆市场，不能用全球在售价代替', () => {
  const global = {...product, id:'camera-global',market:'全球',price:{value:59.9,currency:'USD'}};
  assert.ok(productEvidenceIssues(global).some(x => x.includes('中国大陆在售')));
  assert.ok(!productEvidenceIssues(product).some(x => x.includes('中国大陆在售')));
  assert.ok(!productEvidenceIssues({...global,line:'海外品牌'}).some(x => x.includes('中国大陆在售')));
});
const article = {
  id: 'report', channel: 'intel', line: '资讯', title: '报道', lead: '导语',
  sourceUrl, source: '媒体署名', imageSourceUrl: product.imageSourceUrl,
  imageCredit: '厂商新闻中心', imageLicenseUrl: product.imageLicenseUrl,
  verifiedSources: [sourceUrl, other], referenceUrls: [other + '#source'],
  occurredAt: '2001-02-03T12:13:14Z', insight: '独立判断', story: { chapters },
};

// 用内存目录模拟真正的文件名冲突；不操作运行库、审批记录、图片或网络。
function fixture(docs, extra = {}) {
  const data = { 'public/editorial-runtime.json': { cards: [], articles: [], classics: [] } };
  docs.forEach((doc, i) => { data['data/library/input-' + i + '.json'] = doc; });
  const files = new Map(Object.entries({ ...data, ...extra }).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  const relative = file => path.relative(root, file).split(path.sep).join('/');
  const writes = [];
  const fs = {
    async readFile(file) {
      const name = relative(file);
      if (files.has(name)) return files.get(name);
      throw Object.assign(new Error(name), { code: 'ENOENT' });
    },
    async readdir(dir) {
      return [...files.keys()].filter(k => path.posix.dirname(k) === relative(dir))
        .map(k => ({ name: path.posix.basename(k), isFile: () => true }));
    },
    async mkdir(dir) { assert.equal(relative(dir), 'data/inbox'); },
    async writeFile(file, bytes, opts) {
      assert.equal(opts.flag, 'wx');
      const name = relative(file);
      assert.match(name, /^data\/inbox\/\d{4}-\d\d-\d\d-[a-z0-9_-]+\.json$/);
      if (files.has(name)) throw Object.assign(new Error(name), { code: 'EEXIST' });
      files.set(name, bytes);
      writes.push({ name, entry: JSON.parse(bytes) });
    },
  };
  return { run: options => transfer({ now, fs, ...options }), writes, files };
}

test('旧版四章数组保留事实，不替缺少授权的产品放行',async()=>{
  const legacy={...product,story:chapters.map(c=>({...c,facts:['事实一','事实二']}))};
  const f=fixture([legacy]);
  await f.run();
  assert.equal(f.writes[0].entry.story.chapters[0].facts[1].value,'事实二');
  const bad=fixture([{...legacy,imageLicenseUrl:undefined}]);
  assert.ok((await bad.run())[0].skipped);
  assert.equal(bad.writes.length,0);
});

test('A 级产品保留字段并交给正式闸门，北京入箱日与发生日期独立，重跑幂等', async () => {
  const f = fixture([{ ...product, approvedBy: 'not-an-approval', admissionMode: 'manual' }, product]);
  const dry = await f.run({ dry: true });
  assert.equal(dry[0].wrote, '(dry)');
  assert.match(dry[1].skipped, /已有/);
  assert.equal(f.writes.length, 0);
  const rows = await f.run();
  assert.equal(rows[0].sources, 3);
  assert.equal(rows[0].kind, 'product');
  assert.equal(f.writes[0].name, 'data/inbox/2026-12-13-camera-cn.json');
  const { _library, ...fields } = product;
  assert.deepEqual(f.writes[0].entry, { ...fields, kind: 'product', status: 'editorial-draft',
    verifiedSources: [...fields.verifiedSources, 'https://retail.example/product'] });
  await f.run({ now: now + 86400000 });
  assert.equal(f.writes.length, 1);
});

test('未评分、低等级、错误栏目、未通过来源图像或字段规则的产品不能入箱', async () => {
  for (const change of [
    { _library: undefined }, { _library: { tier: 'B' }, grade: 'A' },
    { kind: 'product', channel: 'intel', _library: undefined },
    { kind: 'classic' }, { kind: 'product', channel: 'story' },
    { imageStatus: 'fallback' }, { imageStatus: 'official-render' }, { imageLicenseUrl: null },
    { imageSourceUrl: 'https://upload.wikimedia.org/example.jpg' }, { imageCredit: '' },
    { price: null }, { priceSourceUrl: '' }, { verifiedSources: [sourceUrl + '#a'], referenceUrls: [] },
    { imageLicenseUrl: sourceUrl + '#copyright' }, { priceSourceUrl: other },
    { features: ['功能', '功能', '功能'] }, { imageLicenseUrl: product.imageSourceUrl },
    { referenceUrls: [], official: true, singleSourceOk: true },
    { specs: [] }, { market: '美国' }, { story: { ...product.story, chapters: chapters.slice(1) } },
    { id: '../unsafe' },
  ]) {
    const f = fixture([{ ...product, ...change }]);
    const [row] = await f.run();
    assert.ok(row.skipped, JSON.stringify(change));
    assert.deepEqual(f.writes, []);
  }
});

test('正式新产品检查不改变原稿，既有卡补文仍能保留历史缺价', () => {
  assert.deepEqual(productEvidenceIssues(product), []);
  const incomplete = { ...product, price: null, imageLicenseUrl: sourceUrl };
  assert.equal(schema(incomplete, 'product').pass, false);
  assert.equal(schema({ ...incomplete, channel: 'story' }, 'product').pass, true);
  assert.match(productEvidenceIssues(incomplete).join(), /price.*imageLicenseUrl/);
  assert.equal(incomplete.price, null);
});

test('情报须有 500 字、两条不同链接，官方标记不能绕过产品或情报来源实读', async () => {
  const flags = { official: true, singleSourceOk: true };
  for (const [n, pass] of [[499, false], [500, true]]) {
    const f = fixture([{ ...article, ...flags, content: '字 '.repeat(n) }]);
    assert.equal(!!(await f.run())[0].wrote, pass);
  }
  const probeSource = async u => ({ result: 'pass', finalUrl: u.href, hash: u.href, normalized: u.href });
  for (const doc of [product, article]) {
    const record = { ...doc, ...flags, verifiedSources: [sourceUrl + '?utm_source=copy'], referenceUrls: [] };
    assert.ok((await fixture([record]).run())[0].skipped);
    const gate = await sources(record, { min: 1, probeSource });
    assert.equal(gate.pass, false);
    assert.equal(gate.required, doc.channel === 'product' ? 3 : 2);
  }
});

test('三条可读来源不替代独立的官方价格和授权依据', async () => {
  for (const block of [null, product.imageLicenseUrl, product.priceSourceUrl]) {
    const probeSource = async u => ({ result: u.href === block ? 'blocked' : 'pass',
      finalUrl: u.href, hash: u.href, normalized: u.href });
    const gate = await sources(product, { probeSource, newProduct: true });
    assert.equal(gate.pass, !block);
    assert.equal(gate.distinctReadable, 3);
  }
});

test('兼容既有四章资讯与经典，保留图证、来源、四格事实、原文与真实事件日期', async () => {
  const classic = { ...article, id: 'milestone_2001_1', line: '精选', channel: 'classic',
    name: '经典', gist: '经典简介', occurredAt: '2001', story: product.story, specs: product.specs };
  const startup = { ...article, channel: 'startup', id: 'start', stage: '种子轮', founded: '2000',
    location: '北京', customerType: '个人', gap: '交付未知', content: '作者原文' };
  const f = fixture([classic, article, startup]);
  await f.run();
  assert.equal(f.writes.length, 3);
  for (const [i, doc] of [classic, article, startup].entries()) {
    const { entry, name } = f.writes[i];
    assert.equal(name, 'data/inbox/2026-12-13-' + doc.id + '.json');
    for (const key of Object.keys(doc)) assert.deepEqual(entry[key], doc[key], key);
  }
  assert.equal(f.writes[0].entry.kind, 'classic');
  assert.equal(f.writes[1].entry.content, chapters.map(c => c.body).join('\n\n'));
  assert.equal(f.writes[1].entry.kind, 'headline');
});

test('运行库、待审原稿、已有文件、未修订退稿均不得重新投递', async () => {
  const collision = 'data/inbox/2026-12-13-camera-cn.json';
  for (const extra of [
    { 'public/editorial-runtime.json': { articles: [{ id: product.id }] } },
    { 'public/editorial-runtime.json': { classics: [{ id: product.id }] } },
    { 'public/editorial-runtime.json': { cards: [{ id: 'another', sourceUrl }] } },
    { 'data/inbox/2026-12-11-older.json': [product] },
    { 'data/inbox/pending-review/old.json': product },
    { [collision]: { id: 'another' } },
    { ['data/inbox/rejected/' + path.posix.basename(collision)]: { id: 'another' } },
  ]) {
    const f = fixture([product], extra);
    const [row] = await f.run();
    assert.ok(row.skipped);
    assert.equal(f.writes.length, 0);
  }
  const f = fixture([product]);
  await f.run();
  f.files.set('data/inbox/rejected/2026-12-12-camera-cn.json', f.files.get(collision));
  f.files.delete(collision);
  assert.match((await f.run())[0].skipped, /退稿/);
  assert.equal(f.writes.length, 1);
});

test('运行库损坏时不写，单篇坏稿不阻塞其它稿，--id 限定目标', async () => {
  const invalid = fixture([product], { 'public/editorial-runtime.json': 'not-json' });
  await assert.rejects(invalid.run(), SyntaxError);
  assert.deepEqual(invalid.writes, []);
  const f = fixture(['not-json', product, article]);
  const rows = await f.run({ onlyId: article.id });
  assert.ok(rows.some(row => row.skipped));
  assert.deepEqual(f.writes.map(item => item.entry.id), [article.id]);
});
