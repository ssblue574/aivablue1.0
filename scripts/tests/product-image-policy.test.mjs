import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { imagePolicyIssue, productImageIndex, publishedRender } from '../product-image-policy.mjs';
import { image, sources } from '../verify-content.mjs';
import { validateInbox } from '../inbox-validation.mjs';

const draft = {
  channel: 'product', id: 'fixture-render-us',
  image: '/images/cards/fixture-render-us.webp', imageStatus: 'official-render',
  sourceUrl: 'https://www.apple.com/newsroom/2026/12/fixture-render/',
  imageSourceUrl: 'https://www.apple.com/newsroom/images/fixture.webp', imageCredit: 'Apple Newsroom',
};

test('official renders require exact paired official source and image hosts and legible vendor credit', () => {
  assert.equal(imagePolicyIssue(draft, { product: true }), null);
  const negatives = [
    { sourceUrl: 'https://www.apple.com/newsroom/' },
    { sourceUrl: 'https://www.apple.com/newsroom/2026/12/' },
    { sourceUrl: 'https://www.apple.com.evil.example/newsroom/2026/12/fixture-render/' },
    { sourceUrl: 'https://example.com/resale-page' },
    { imageSourceUrl: 'https://aka.doubaocdn.com/image.webp' },
    { imageSourceUrl: 'https://images.samsung.com/image.webp' },
    { imageSourceUrl: 'https://www.apple.com@reseller.example/image.webp' },
    { imageCredit: 'Samsung Newsroom' },
    { imageCredit: 'Apple via reseller.example' },
    { imageCredit: ' ' },
    { imageCredit: '\u200d\u200b' },
    { imageStatus: 'render' },
    { story: { chapters: [{ body: '这是一张产品的实拍图。' }] } },
  ];
  for (const patch of negatives) assert.ok(imagePolicyIssue({ ...draft, ...patch }, { product: true }), JSON.stringify(patch));
  assert.equal(imagePolicyIssue({ ...draft, story: { opening: '官方渲染图，非实拍。' } }, { product: true }), null);
  assert.match(imagePolicyIssue({ ...draft, channel: 'flash' }), /只允许产品卡/);
  assert.match(imagePolicyIssue({ ...draft, imageStatus: 'real', imageCredit: undefined }), /imageCredit/);
  assert.equal(imagePolicyIssue({ channel: 'intel', kind: 'product', imageStatus: 'real' }, { product: true }), null);
});

test('the image gate rejects a new and byte-identical image of a pre-existing official render', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aiva-image-digest-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'images/cards'), { recursive: true });
  const buf = Buffer.from('UklGRiIAAABXRUJQVlA4TBYAAAAvAAAAAAcQ/f//AwAAAAAAAAD60gAA', 'base64');
  const old = { ...draft, id: 'old-render-us', image: '/images/cards/old-render-us.webp' };
  await writeFile(path.join(root, draft.image.slice(1)), buf);
  await writeFile(path.join(root, old.image.slice(1)), buf);
  const productImages = await productImageIndex(root, [old]);
  assert.match((await image(draft, root, { productImages })).reason, /指纹重复.*old-render-us/);
  assert.equal((await image(old, root, { productImages })).pass, true);
  assert.match((await image({ ...draft, imageStatus: 'real' }, root, { productImages })).reason, /指纹重复/);
  assert.equal((await image({ ...draft, imageStatus: 'fallback' }, root)).pass, false);
  await assert.rejects(validateInbox({ ...draft, channel: 'flash' }, {}), /只允许产品卡/);
});

test('timestamp pinning downloads the publisher link, never a different asset or query',()=>{
  const base='https://www.apple.com/newsroom/images/2026/11/product/tile/hero.jpg.og.jpg';
  const input={...draft,coverMode:'runner',coverVersion:'publisher-timestamp',image:null,imageSourceUrl:base+'?202611301800'};
  const canonical=base+'?202612010930';
  assert.equal(publishedRender(input,[canonical]),canonical);
  assert.equal(publishedRender({...input,coverVersion:null},[canonical]),null);
  for(const invalid of [base+'?url=other',base+'?202612010930&v=2',base.replace('hero','different'),base.replace('www.apple.com','example.com')])
    assert.equal(publishedRender(input,[invalid]),null);
});

test('gate requires the exact render asset to be declared on the approved first-party page', async () => {
  const urls = ['https://independent-a.org/report', 'https://independent-b.org/report'];
  const draftWithSources = {...draft,verifiedSources:urls};
  const run = asset => sources(draftWithSources, {probeSource: async url => ({
    result:'pass',status:200,chars:500,finalUrl:url.href,hash:url.href,normalized:url.href,
    assetLinks:url.href === draft.sourceUrl ? [asset] : [],
  })});
  assert.equal((await run(draft.imageSourceUrl+'?utm_source=test')).pass,true);
  assert.match((await run('https://www.apple.com/newsroom/images/other-matching-host.webp')).reason,/未与厂商原页/);
});
