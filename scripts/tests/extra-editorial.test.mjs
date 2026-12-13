import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveRows, collect, flashRows, historyRows, isPublicIPv4, pressPublication, startupLead, startupRows, validDay } from '../fetch-extra-editorial.mjs';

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

test('YC reads at most three pages, once per company, and checks only same-site images', async () => {
  const hits = Array.from({length: 60}, (_, i) => ({slug:'lens-' + i, id:i+1,
    title:'Lens device ' + i, created_at:'2024-12-02T20:00:00Z',
    company:{id:i+1, name:'Lens'+i, url:'https://lens'+i+'.test'}}));
  hits[20].company = hits[0].company;
  hits[21].company.url = 'https://www.lens1.test';
  hits[22].created_at = '2024-10-28T00:00:00Z';
  hits[23].company.url = 'https://127.0.0.1';
  let active=0, peak=0;
  const pages=[], images=[];
  const rows = await startupRows(day, 90, async (url, type) => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    const u = new URL(url);
    if (u.pathname === '/launches') {
      const page = Number(u.searchParams.get('page') || 0);
      pages.push(page);
      return JSON.stringify({page,nbPages:20,hits:hits.slice(page*20,page*20+20)});
    }
    if(type==='json') {
      const hit=hits[Number(url.split('-').at(-1))];
      return JSON.stringify({...hit,body:hit.company.name+' at '+hit.company.url});
    }
    if(type==='image') {
      images.push(url);
      if(u.hostname==='lens2.test') throw Error('404');
      return true;
    }
    return '<meta content="'+(u.hostname==='lens1.test'?'https://evil.test/logo.jpg':'/hero.jpg')+
      '" property="og:image"><p>'+u.hostname+' has a new optical device built by an engineering team.</p>';
  });
  assert.deepEqual(pages,[0,1,2]);
  assert.equal(rows.length,56);
  assert.ok(peak<=4);
  assert.equal(rows[0].imageSourceUrl,'https://lens0.test/hero.jpg');
  assert.equal(rows[1].imageSourceUrl,'');
  assert.equal(rows[2].imageSourceUrl,'');
  assert.ok(!images.some(s=>s.includes('evil.test')));
  assert.ok(rows.every(x=>!x.official && !x.independentConfirmation && !x.imageLicenseUrl && !x.imageCredit));
});

test('PR TIMES rejects missing, stale and invalid first publication dates even when edited today', () => {
  for (const s of ['', '"dateModified":"2024-12-13 12:00:00"', '"datePublished":"2024-12-10 13:00:00"', '"datePublished":"2024-12-11 25:30:00"'])
    assert.equal(pressPublication(s, day, 2), undefined);
  assert.equal(pressPublication('<time dateTime="2024-12-13 00:45:03">',day,2),'2024-12-12');
  assert.equal(pressPublication('"datePublished":"2024-12-11T18:00:00Z"',day,2),'2024-12-12');
});

test('PR TIMES uses publisher identity and Beijing publication time, excluding previews and promos', async () => {
  const rdf=(id,corp,title='生成AIを活用した翻訳機能を公開',date='2024-12-14T00:15:00+09:00')=>{
    const link='https://prtimes.jp/main/html/rd/p/000000040.00012649'+id+'.html';
    return '<item rdf:about="'+link+'"><title>'+title+'</title><link>'+link+
      '</link><dc:corp>'+corp+'</dc:corp><dc:date>'+date+'</dc:date><date>2024-12-14</date></item>';
  };
  const xml=rdf(4,'MetAI')+rdf(4,'MetAI 株式会社')+rdf(5,'MetAI')+rdf(6,'BigAI','ロボットを公開予定')+
    rdf(7,'Small','生成AIのセールを発表')+rdf(8,'Units','新しいメニューを発表')+
    rdf(9,'NoTime',undefined,'2024-12-13')+rdf(1,'Hardware','ドローンの実証実験を開始')+
    rdf(2,'Jobs','AI求人サイトを公開')+rdf(3,'Billing','生成AIの料金プランを提供開始');
  const cdn='https://prcdn.freetls.fastly.net/release_image/126494/40/photo.jpg';
  const images=[];
  const rows=await collect(day,{flash:2,startup:45},async(url,type)=>{
    if(type==='feed')return url==='https://prtimes.jp/index.rdf'?xml:'';
    if(type==='json')return url.endsWith('launches')?'{"hits":[]}':'[]';
    if(type==='image'){ images.push(url); return true; }
    return '<script>{"datePublished":"2024-12-11 16:00:00","dateModified":"2024-12-14 00:15:00"}</script>'+
      '<meta property="og:image" content="'+cdn+'"><main>'+'content'.repeat(100)+'</main>';
  });
  assert.equal(rows.length,2);
  assert.deepEqual(images,[cdn]);
  assert.equal(rows[0].occurredAt,'2024-12-11');
  assert.equal(rows[0].dateBasis,'company-press-release-publication');
  assert.equal(rows[0].vendor,'MetAI');
  assert.ok(!rows[0].independentConfirmation && !rows[0].imageLicenseUrl);
  assert.equal(rows[1].imageSourceUrl,'');
});

test('ESA parses description images on its media domain and skips future mission stages',()=>{
  const esa=['ESA','https://www.esa.int/rss/latest-news-homepage.rss','media.esa.int'];
  const xml=rss(when,'Hera’s asteroids glimpsed in alignment','https://www.esa.int/articles/hera')
    .replace(/<media:content[^>]+>/,'<description><![CDATA[<img src="https://media.esa.int/hera.webp">A mission]]></description>');
  const rows=flashRows(xml+xml.replace('glimpsed','scheduled to launch'),day,2,esa);
  assert.equal(rows.length,1);
  assert.equal(rows[0].imageSourceUrl,'https://media.esa.int/hera.webp');
});
