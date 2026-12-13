import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { recoverArchive, stagePreview, exportApproved } from '../recover-archive.mjs';

const app = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
const runtime = app + '/public/editorial-runtime.json';
const photo = '/images/cards/milestone_1972_0.webp';
const webp = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA','base64');
const product = {
  id: 'sample-1', channel: 'product', reviewVersion: 'v1', name: 'Example', source: 'Manufacturer',
  sourceUrl: 'https://www.example.org/sample', market: '日本', occurredAt: '2026-10-01',
  brand: 'Sample', model: 'S1', price: { value: 299, currency: 'JPY', type: '首发价' },
  priceSourceUrl: 'https://shop.example.org/s1', verifiedSources: ['https://shop.example.org/s1'],
  specs: [{ label: '接口', value: 'USB' }], imageSourceUrl: 'https://example.org/front.png',
};
const classic = {
  id: 'milestone_1972_0', channel: 'classic', reviewVersion: 'v1', name: 'Example', source: 'Museum',
  sourceUrl: 'https://museum.example.org/history', occurredAt: '1972', image: photo,
  imageSourceUrl: 'https://commons.wikimedia.org/wiki/File:Sample.jpg',
};
const news = {
  id: 'sample-intel', channel: 'intel', source: 'University', sourceUrl: 'https://university.example.org/news',
  occurredAt: '2026-10-01', title: '研究', lead: '进展', imageCredit: 'J. Smith',
  imageSourceUrl: 'https://example.org/photo.jpg', imageLicenseUrl: 'https://example.org/rights',
};

async function fixture(t, archive = product, mutate = () => {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'recover-archive-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const put = async (file, contents) => {
    const full = path.join(root, file);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, typeof contents === 'string' || Buffer.isBuffer(contents) ? contents : JSON.stringify(contents));
  };
  const name = '2026-12-09-' + archive.id + '.json';
  const done = 'data/inbox/done/2026-12/' + name, raw = JSON.stringify(archive, null, 2) + '\n';
  const receipt = { id: archive.id, channel: archive.channel, approvedBy: 'QA', approvedFile: 'data/inbox/' + name,
    version: 'v1', approvedAt: '2026-12-09T00:00:00Z', checks: { facts: true, image: true },
    admissionMode: archive.channel === 'classic' ? 'editorial-qa' : 'manual-pilot',
    candidateSha256: createHash('sha256').update(raw).digest('hex') };
  const item = { ...archive, kind: archive.channel };
  const data = { cards: [], classics: [], articles: [] };
  if (archive.channel === 'intel') {
    Object.assign(item, { kind: 'headline', imageStatus: 'real', image: '/images/cards/sample-intel.webp',
      locales: { zh: { title: archive.title, lead: archive.lead } } });
    delete item.imageLicenseUrl;
    data.articles.push(item);
    await put(app + '/public' + item.image, webp);
  } else if (archive.channel === 'classic') {
    item.imageStatus = 'real';
    delete item.imageSourceUrl;
    data.classics.push(item);
    data.cards.push({ ...item });
    await put(app + '/public' + photo, webp);
    await put(app + '/components/ProductsView.tsx', [
      'const classicPhotoCredits: Record<string, object> = {',
      "    milestone_1972_0: { author: 'A. Author', source: 'Sample.jpg', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' },",
      '};',
    ].join('\n'));
  } else {
    for (const field of ['brand', 'model', 'priceSourceUrl', 'verifiedSources', 'imageSourceUrl']) delete item[field];
    item.imageStatus = 'fallback';
    data.cards.push(item);
  }
  mutate(item, data, receipt);
  await put(runtime, data);
  await put(done, raw);
  await put('data/review/approvals.json', archive.channel === 'intel' ? [] : [receipt]);
  await put('data/review/holds/test.json', { items: [] });
  return { root, put, done, raw };
}

test('recovers only absent approved product metadata, leaving source files and existing fields intact', async t => {
  const { root, done, raw } = await fixture(t, product, item => { item.brand = product.brand; });
  const before = await fs.readFile(path.join(root, runtime));
  const result = await recoverArchive(root);
  assert.deepEqual(result.proposals[0].fields, { model: 'S1', priceSourceUrl: product.priceSourceUrl });
  assert.equal(result.proposals[0].evidence.file, done);
  assert.equal(result.proposals[0].evidence.sha256, createHash('sha256').update(raw).digest('hex'));
  assert.deepEqual(await fs.readFile(path.join(root, runtime)), before);
  assert.equal(await fs.readFile(path.join(root, done), 'utf8'), raw);
  assert.deepEqual(await fs.readdir(path.join(root, app, 'public')), ['editorial-runtime.json']);
});

test('approval must cover the exact original bytes, filename, version and channel', async t => {
  const { root, put, done, raw } = await fixture(t);
  await put(done, raw.trim());
  assert.equal((await recoverArchive(root)).proposals.length, 0);
  for (const bad of [{ approvedFile: 'other' }, { version: 'v2' }, { channel: 'story' }]) {
    const x = await fixture(t, product, (_item, _data, receipt) => Object.assign(receipt, bad));
    assert.equal((await recoverArchive(x.root)).proposals.length, 0);
  }
});

test('holds, conflicting data, duplicate originals and mismatched targets prevent recovery', async t => {
  const { root, put } = await fixture(t);
  await put('data/review/holds/test.json', { items: [{ id: product.id }] });
  assert.equal((await recoverArchive(root)).proposals.length, 0);
  const dup = await fixture(t);
  await dup.put('data/inbox/done/2026-12/other.json', product);
  assert.equal((await recoverArchive(dup.root)).proposals.length, 0);
  for (const diff of [{ brand: 'Other' }, { model: null }, { price: null }, { specs: [] }, { market: '中国大陆' }]) {
    const x = await fixture(t, product, item => Object.assign(item, diff));
    assert.equal((await recoverArchive(x.root)).proposals.length, 0);
  }
  const override = await fixture(t);
  await override.put(app + '/public/editorial-supplements.json', { version: 1, items: { 'sample-1': { model: 'S2' } } });
  assert.equal((await recoverArchive(override.root)).proposals.length, 0);
});

test('an approved historical price on a different site only produces a manual evidence note', async t => {
  const url = 'https://other.org/s1';
  const { root } = await fixture(t, { ...product, priceSourceUrl: url, verifiedSources: [url] });
  const result = await recoverArchive(root);
  assert.deepEqual(result.proposals[0].fields, { brand: product.brand, model: product.model });
  assert.equal(result.reviewOnly[0].priceEvidence, url);
});

test('two synchronized classic copies yield one proposal with local WebP and ledger evidence', async t => {
  const { root, put } = await fixture(t, classic);
  const { proposals } = await recoverArchive(root);
  assert.equal(proposals.length, 1);
  assert.deepEqual(proposals[0].evidence.groups, ['cards', 'classics']);
  assert.match(proposals[0].fields.imageCredit, /A\. Author.+CC BY 4.0/);
  assert.equal(proposals[0].fields.imageLicenseUrl, 'https://creativecommons.org/licenses/by/4.0/');
  assert.equal(proposals[0].fields.imageSourceUrl, undefined);
  await put(app + '/public' + photo, 'not a WebP');
  assert.equal((await recoverArchive(root)).proposals.length, 0);
  const mismatch = await fixture(t, classic, item => { item.gist = 'Changed'; });
  assert.equal((await recoverArchive(mismatch.root)).proposals.length, 0);
  const altered = await fixture(t, { ...classic, imageSourceUrl: 'https://commons.wikimedia.org/wiki/File:Other.jpg' });
  assert.equal((await recoverArchive(altered.root)).proposals.length, 0);
});

test('an archived article with matching credit lacks approval and stays out of automatic proposals', async t => {
  const { root } = await fixture(t, news);
  const result = await recoverArchive(root);
  assert.equal(result.proposals.length, 0);
  assert.equal(result.reviewOnly[0].licenseEvidence, news.imageLicenseUrl);
});

test('staging is deterministic and exclusive, never replacing altered audit files', async t => {
  const { root, put } = await fixture(t);
  const result = await recoverArchive(root);
  const output = await stagePreview(root, result);
  assert.match(output, /^archive-preview\/[a-f0-9]{64}\.json$/);
  assert.equal(await stagePreview(root, await recoverArchive(root)), output);
  await put(output, 'keep');
  await assert.rejects(stagePreview(root, result), /拒绝覆盖/);
  assert.equal(await fs.readFile(path.join(root, output), 'utf8'), 'keep');
});

test('export revalidates archived bytes, holds and reviewed preview before creating any public file', async t => {
  const { root, put, done, raw } = await fixture(t);
  const staged = await stagePreview(root, await recoverArchive(root));
  const digest = path.basename(staged, '.json');
  await assert.rejects(exportApproved(root, 'bad'), /摘要/);
  await put(done, raw.trim());
  await assert.rejects(exportApproved(root, digest), /重新审阅/);
  await put(done, raw);
  await put('data/review/holds/test.json', { items: [{ id: product.id }] });
  await assert.rejects(exportApproved(root, digest), /重新审阅/);
  await put('data/review/holds/test.json', { items: [] });
  await put(staged, '{}');
  await assert.rejects(exportApproved(root, digest), /暂存文件/);
  assert.deepEqual(await fs.readdir(path.join(root, app, 'public')), ['editorial-runtime.json']);
});

test('public file omits internal review notes, leaves original files intact and refuses overwrite', async t => {
  const url = 'https://other.org/s1';
  const { root, put, done, raw } = await fixture(t, { ...product, priceSourceUrl: url, verifiedSources: [url] });
  const staged = await stagePreview(root, await recoverArchive(root));
  const digest = path.basename(staged, '.json');
  const file = await exportApproved(root, digest);
  assert.equal(file, app + '/public/editorial-archive.json');
  assert.equal(await exportApproved(root, digest), file);
  const exported = await fs.readFile(path.join(root, file), 'utf8');
  const { items, proofs } = JSON.parse(exported);
  assert.deepEqual(items[product.id], { brand: product.brand, model: product.model });
  assert.equal(proofs[product.id].fieldsSha256, createHash('sha256').update(JSON.stringify(items[product.id])).digest('hex'));
  assert.doesNotMatch(exported, /other\.org|receipt|approval|reviewOnly|data\/inbox/);
  assert.equal(await fs.readFile(path.join(root, done), 'utf8'), raw);
  await put(file, 'preserve');
  await assert.rejects(exportApproved(root, digest), /拒绝覆盖/);
  assert.equal(await fs.readFile(path.join(root, file), 'utf8'), 'preserve');
});
