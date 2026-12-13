import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveRows, collect, flashRows, historyRows, isPublicIPv4, startupLead, validDay } from '../fetch-extra-editorial.mjs';

const day = '2024-12-13';
const feed = ['Example Press', 'https://press.example/rss', 'media.example'];
const rss = (date, title = 'Company launches new camera', url = 'https://press.example/camera') =>
  '<item><title><![CDATA[' + title + ']]></title><link>' + url + '</link><pubDate>' + date +
  '</pubDate><media:content url="https://media.example/camera.jpg"/></item>';
const when = 'Thu, 12 Dec 2024 17:00:00 +0000';

test('flash requires dated announcement on publisher host; keeps dated event across reruns', () => {
  const xml = rss(when) + rss('') + rss('invalid') + rss('Tue, 10 Dec 2024 14:00:00 +0000') +
    rss('Sat, 14 Dec 2024 12:00:00 +0000') + rss(when, 'Company to launch a camera') +
    rss(when, 'Company unveils device', 'https://press.example.evil.com/report');
  const list = flashRows(xml, day, 2, feed);
  assert.equal(list.length, 1);
  const row = list[0];
  assert.deepEqual([row.channel, row.line, row.occurredAt, row.sourceUrl, row.imageSourceUrl],
    ['flash', '资讯', day, 'https://press.example/camera', 'https://media.example/camera.jpg']);
  assert.equal(row.id, flashRows(xml, '2024-12-14', 2, feed)[0].id);
  assert.ok(row.official && !row.imageCredit && !row.imageLicenseUrl);
});

test('museum anniversary uses the date in the event, not current year or article text', () => {
  const museum = '<div id="x" class="chm-exhibit-timeline-decade-row"><span class="chm-tdih-entry-date">december 13, 1991</span>' +
    '<span class="chm-tdih-entry-title">Web server opens</span><p>Updated in 2022</p></div>';
  const [x] = historyRows(museum, day);
  assert.equal(x.occurredAt, '1991-12-13');
  assert.equal(x.eventType, 'archival-reference');
  assert.equal(x.line, '精选');
  assert.deepEqual(historyRows(museum, '2024-12-12'), []);
  assert.deepEqual(historyRows(museum.replace('1991', '2024'), day), []);
  assert.equal(validDay('2023-02-29'), false);
});

test('publication date is exact and identified as an archive publication', () => {
  const post = { date: '2014-12-13T22:10:00', title: { rendered: 'A new GPU &amp; sensor' }, link: 'https://museum.example/page' };
  const items = archiveRows([post, { ...post, date: '2024-12-13' }, { ...post, date: null },
    { ...post, link: 'https://other.example/page' }], '2014-12-13', ['Museum', 'museum.example']);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'A new GPU & sensor');
  assert.equal(items[0].dateBasis, 'publisher-archive-publication');
  assert.equal(items[0].occurredAt, '2014-12-13');
});

test('Launch YC requires the matching company and product page, without claiming independent proof', () => {
  const hit = { slug: 'example-sensor', id: 4, title: 'Example sensor', created_at: '2024-12-02T10:00:00Z',
    company: { id: 1, name: 'Example', url: 'https://example.test' } };
  const post = { ...hit, body: 'Example sensor at https://example.test' };
  const site = '<title>Example</title><p>A website describing a sensor built by an engineering team.</p>';
  const x = startupLead(hit, post, site, day, 45);
  assert.deepEqual(x.sources, ['https://www.ycombinator.com/launches/example-sensor', 'https://example.test']);
  assert.equal(x.official, false);
  assert.equal(x.independentConfirmation, false);
  assert.equal(x.occurredAt, '2024-12-02');
  assert.equal(startupLead(hit, { ...post, id: 6 }, site, day, 45), undefined);
  assert.equal(startupLead(hit, post, site, day, 7), undefined);
  assert.equal(startupLead(hit, post, '<title>no company</title>', day, 45), undefined);
  assert.equal(startupLead(hit, post, site.replace('Example', 'Another'), day, 45), undefined);
});

test('forbid private addresses and bad dates before IO', async () => {
  for (const ip of ['127.0.0.1', '10.2.0.4', '169.254.169.254', '172.21.5.1', '192.168.0.4', '100.99.1.1'])
    assert.equal(isPublicIPv4(ip), false);
  assert.equal(isPublicIPv4('192.0.66.108'), true);
  assert.equal(isPublicIPv4('192.0.0.3'), false);
  assert.deepEqual(flashRows(rss('Fri, 30 Feb 2024 15:00:00 +0000'), '2024-03-01', 2, feed), []);
  let calls = 0;
  await assert.rejects(collect('2024-02-30', {}, () => calls++), /日期/);
  assert.equal(calls, 0);
});

test('duplicate announcements coalesce, broken image never becomes verified evidence', async () => {
  const get = async (url, type) => {
    if (type === 'feed') return url.startsWith('https://blog.google/') ?
      rss(when).replace('press.example', 'blog.google').replace('media.example', 'blog.google').repeat(2) : '';
    if (type === 'image') throw Error('not an image');
    if (type === 'json') return url.endsWith('/launches') ? '{"hits":[]}' : '[]';
    if (type === 'html') return '<main>' + 'content'.repeat(100) + '</main>';
  };
  const list = await collect(day, { flash: 2, startup: 45 }, get);
  assert.equal(list.length, 1);
  assert.equal(list[0].imageSourceUrl, '');
  assert.deepEqual(list[0].sources, ['https://blog.google/camera']);
});

test('an unusable RSS image can fall back to the publisher page, never arbitrary hosts', async () => {
  const attempts = [];
  const get = async (url, type) => {
    if (type === 'feed') return url.startsWith('https://blog.google/') ?
      rss(when).replace('press.example', 'blog.google').replace('media.example', 'blog.google') : '';
    if (type === 'image') {
      attempts.push(url);
      if (url.endsWith('/camera.jpg')) throw Error('HTTP 200 application/octet-stream');
      return true;
    }
    if (type === 'json') return url.endsWith('/launches') ? '{"hits":[]}' : '[]';
    return '<meta property="og:image" content="https://storage.googleapis.com/gweb-uniblog-publish-prod/images/camera.png"/>' +
      '<main>' + 'content'.repeat(100) + '</main>';
  };
  const [lead] = await collect(day, { flash: 2, startup: 45 }, get);
  assert.deepEqual(attempts, ['https://blog.google/camera.jpg',
    'https://storage.googleapis.com/gweb-uniblog-publish-prod/images/camera.png']);
  assert.equal(lead.imageSourceUrl, attempts[1]);
  assert.equal(lead.imageCredit, undefined);
  assert.equal(lead.imageLicenseUrl, undefined);
});
