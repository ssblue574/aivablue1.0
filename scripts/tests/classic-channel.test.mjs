import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, cpSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const app = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
const rt = join(app, 'public/editorial-runtime.json');
const hp = 'milestone_1972_0';
const draft = {
  channel: 'classic', id: hp, name: 'HP-35',
  gist: '首款科学口袋计算器，把计算尺从工程师桌上请了下来',
  source: 'HP 官方历史资料', sourceUrl: 'https://www.hp.com/hpinfo/abouthp/histnfacts/',
  verifiedSources: ['https://www.hp.com/hpinfo/abouthp/histnfacts/'],
  occurredAt: '1972', image: '/images/card-illustrations/computing.svg',
  category: '计算器', gap: '首年产量与地区价差未核', reviewVersion: 'v1',
  specs: [{ label: '发布年份', value: '1972' }, { label: '显示', value: 'LED' },
    { label: '功能', value: '三角/对数/指数' }, { label: '供电', value: '专用电池组' }],
  story: { brandLine: 'HP 第一条掌上产品线', opening: '1972 年之前，工程师算一个超越函数要翻表、拉尺、再手算校验。',
    chapters: [1, 2, 3, 4].map((n) => ({ kicker: `0${n}｜小节`, title: `第 ${n} 章`,
      body: `第 ${n} 章正文，交代这件事的因果与边界。`,
      facts: [{ label: '事实', value: `值 ${n}A` }, { label: '来源', value: `来源 ${n}B` }] })) },
};

function world() {
  const wd = mkdtempSync(join(tmpdir(), 'aiva-classic-'));
  mkdirSync(join(wd, 'scripts'), { recursive: true });
  mkdirSync(join(wd, app, 'public/images/cards'), { recursive: true });
  mkdirSync(join(wd, 'data/inbox'), { recursive: true });
  mkdirSync(join(wd, 'data/review'), { recursive: true });
  mkdirSync(join(wd, 'data/config'), { recursive: true });
  copyFileSync('data/config/official-hosts.json', join(wd, 'data/config/official-hosts.json'));
  for (const f of ['editorial-policy.mjs', 'product-image-policy.mjs', 'merge-inbox.mjs', 'editorial-image.mjs', 'inbox-validation.mjs', 'runner-product-cover.mjs', 'fetch-cover.mjs']) copyFileSync(join('scripts', f), join(wd, 'scripts', f));
  cpSync(join(app, 'public/images/card-illustrations'), join(wd, app, 'public/images/card-illustrations'), { recursive: true });
  writeFileSync(join(wd, rt), readFileSync(rt, 'utf8'));
  writeFileSync(join(wd, 'data/review/approvals.json'), '[]');
  return wd;
}

function put(wd, entry, name = '00-classic.json', approve = true) {
  const payload = JSON.stringify(entry, null, 2);
  writeFileSync(join(wd, 'data/inbox', name), payload);
  if (approve) {
    const sha = createHash('sha256').update(payload).digest('hex');
    writeFileSync(join(wd, 'data/review/approvals.json'), JSON.stringify([{
      id: entry.id, version: entry.reviewVersion, candidateSha256: sha,
      approvedBy: 'ssblue574', approvedAt: '2026-12-05T10:00:00+08:00',
    }]));
  }
}

const merge = (wd) => execFileSync('node', ['scripts/merge-inbox.mjs'], { cwd: wd, encoding: 'utf8' });

test('classic 补丁同步写入两处、不新增卡、可归档', () => {
  const wd = world();
  const before = JSON.parse(readFileSync(rt, 'utf8'));
  put(wd, draft);
  const out = merge(wd);
  const after = JSON.parse(readFileSync(join(wd, rt), 'utf8'));
  assert.equal(after.cards.length, before.cards.length, '卡总数不变');
  assert.equal(after.articles.length, before.articles.length, '文章总数不变');
  assert.equal(after.classics.length, before.classics.length, '经典条数不变');
  for (const list of [after.cards, after.classics]) {
    const item = list.find((c) => c.id === hp);
    assert.equal(item.story.chapters.length, 4, '两处都拿到故事');
    assert.equal(item.specs.length, 4, '两处都拿到规格');
    assert.equal(item.sourceUrl, draft.sourceUrl, '两处都写入 sourceUrl');
    assert.equal(item.imageStatus, 'fallback', '示意图不得标 real');
  }
  const report = JSON.parse(readFileSync(join(wd, 'data/inbox/last-run.json'), 'utf8'));
  assert.equal(report.accepted, 1);
  assert.equal(report.classicPatches, 1);
  assert.equal(report.totals.classics, before.classics.length);
  assert.ok(existsSync(join(wd, `data/inbox/done/${report.at.slice(0, 7)}/00-classic.json`)));
  assert.match(out, /经典补丁 1 条/);
  assert.match(merge(wd), /无待审 JSON/, '重跑不重复写');
});

test('classic 拒收：目标不存在、缺 occurredAt、无审批、图不存在', () => {
  const cases = [
    [{ ...draft, id: 'milestone_9999_0' }, /目标不存在/],
    [{ ...draft, occurredAt: undefined }, /occurredAt/],
    [{ ...draft, image: '/images/card-illustrations/none.svg' }, /示意图在 public 下不存在/],
  ];
  for (const [entry, expect] of cases) {
    const wd = world();
    put(wd, entry);
    merge(wd);
    const report = JSON.parse(readFileSync(join(wd, 'data/inbox/last-run.json'), 'utf8'));
    assert.equal(report.accepted, 0, `应拒收 ${entry.id}`);
    assert.match(report.rejectedDetail[0].reason, expect);
  }
  const wd = world();
  put(wd, draft, '00-classic.json', false);
  try { merge(wd); } catch { /* 非零退出也算拒收 */ }
  const report = JSON.parse(readFileSync(join(wd, 'data/inbox/last-run.json'), 'utf8'));
  assert.equal(report.accepted, 0);
  assert.match(report.rejectedDetail[0].reason, /人工批准/);
});

const editorialReceipt = (entry, changed = {}) => {
  const payload = JSON.stringify(entry, null, 2);
  return {
    id: entry.id, version: entry.reviewVersion,
    candidateSha256: createHash('sha256').update(payload).digest('hex'),
    approvedBy: 'Aiva editorial QA', approvedAt: '2026-12-07T00:00:00+08:00',
    admissionMode: 'editorial-qa', policy: 'non-product-editorial-v1', channel: entry.channel,
    checks: { facts: true, image: true, mobile: true, desktop: true }, ...changed,
  };
};

test('编辑记录只供非商业补齐；缺验收、改价、错版本均拒收', () => {
  const cases = [
    [draft, {}, 1],
    [draft, { checks: { facts: true, image: true, mobile: true } }, 0],
    [draft, { admissionMode: 'manual-classic', checks: { facts: true, image: false, mobile: false, desktop: false } }, 0],
    [draft, { admissionMode: 'manual-classic' }, 1],
    [draft, { candidateSha256: '0'.repeat(64) }, 0],
    [{ ...draft, price: null }, {}, 0],
    [draft, { channel: 'product' }, 0],
  ];
  for (const [entry, changes, accepted] of cases) {
    const wd = world();
    put(wd, entry, '00-classic.json', false);
    writeFileSync(join(wd, 'data/review/approvals.json'), JSON.stringify([editorialReceipt(entry, changes)]));
    try { merge(wd); } catch {}
    const report = JSON.parse(readFileSync(join(wd, 'data/inbox/last-run.json'), 'utf8'));
    assert.equal(report.accepted, accepted);
    if (!accepted) assert.match(report.rejectedDetail[0].reason, /人工批准或适用的编辑验收/);
  }
});

const hp35Attribution = {
  imageSourceUrl: 'https://commons.wikimedia.org/wiki/File:Hp-35_1972.jpg',
  imageCredit: 'Holger Weihe',
  imageLicenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
};

test('classic 原图、署名、许可同步回填两处，未提供时保留', () => {
  const wd = world();
  const image = `/images/cards/${hp}.webp`;
  copyFileSync(join(app, 'public', image), join(wd, app, 'public', image));
  const runtimePath = join(wd, rt);
  const entry = { ...draft, image, ...hp35Attribution };
  put(wd, entry);
  merge(wd);
  const first = JSON.parse(readFileSync(runtimePath, 'utf8'));
  for (const list of [first.cards, first.classics]) {
    const item = list.find(c => c.id === hp);
    for (const [key, value] of Object.entries(hp35Attribution)) assert.equal(item[key], value, key);
    assert.equal(item.image, image);
    assert.equal(item.imageStatus, 'real');
  }
  const { image: _unused, ...withoutImage } = draft;
  put(wd, { ...withoutImage, imageCredit: null }, '01-classic-without-metadata.json');
  merge(wd);
  assert.deepEqual(JSON.parse(readFileSync(runtimePath, 'utf8')), first, '旧稿省略字段时不能覆写已有署名');
});

test('classic 拒收无效图源、非 http(s) 许可和无效署名，不改库', () => {
  for (const [key, value] of [
    ['imageSourceUrl', 'not-a-url'], ['imageLicenseUrl', 'javascript:alert(1)'],
    ['imageCredit', 42], ['imageCredit', '  '], ['imageCredit', '<b>name</b>'],
  ]) {
    const wd = world();
    const runtimePath = join(wd, rt);
    const before = readFileSync(runtimePath, 'utf8');
    put(wd, { ...draft, ...hp35Attribution, [key]: value });
    try { merge(wd); } catch {}
    const report = JSON.parse(readFileSync(join(wd, 'data/inbox/last-run.json'), 'utf8'));
    assert.equal(report.accepted, 0);
    assert.match(report.rejectedDetail[0].reason, new RegExp(key));
    assert.equal(readFileSync(runtimePath, 'utf8'), before);
  }
});
