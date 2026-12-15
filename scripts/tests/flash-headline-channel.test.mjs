import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { schema } from '../verify-content.mjs';
import { flashTextLength, mdToBody } from '../inbox-validation.mjs';

const APP = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
test('flash and explicit headline are distinct; regular intel and real-image gates still apply', () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'aiva-flash-headline-'));
  const rt = path.join(tmp, APP, 'public/editorial-runtime.json');
  const inbox = path.join(tmp, 'data/inbox');
  try {
    mkdirSync(path.join(tmp, APP, 'public/images/cards'), { recursive: true });
    mkdirSync(path.join(tmp, 'scripts'));
    mkdirSync(inbox, { recursive: true });
    mkdirSync(path.join(tmp, 'data/config'));
    cpSync('data/config/official-hosts.json', path.join(tmp, 'data/config/official-hosts.json'));
    for (const file of ['editorial-policy.mjs', 'product-image-policy.mjs', 'runner-product-cover.mjs', 'merge-inbox.mjs', 'editorial-image.mjs', 'inbox-validation.mjs', 'product-release.mjs', 'product-discovery.mjs', 'gate-inbox.mjs', 'verify-content.mjs', 'fetch-cover.mjs']) cpSync(path.join('scripts', file), path.join(tmp, 'scripts', file));
    const fixture = { cards: [], articles: [], classics: [] };
    writeFileSync(rt, JSON.stringify(fixture));
    const make = (id, overrides = {}) => {
      const sourceUrl = `https://example.org/${id}/event`;
      const image = `/images/cards/${id}.webp`;
      // Minimal real WebP file; avoids both a network dependency and a fake extensions-only image.
      writeFileSync(path.join(tmp, APP, 'public', image.slice(1)), Buffer.from('UklGRiIAAABXRUJQVlA4TBYAAAAvAAAAAAcQ/f//AwAAAAAAAAD60gAA', 'base64'));
      return { channel:'flash', id, title:id, lead:'Lead', content:'Text', insight:'Insight', occurredAt:'2026-11-12', source:'Host', sourceUrl, verifiedSources:[sourceUrl], image, imageSourceUrl:`${sourceUrl}/image`, ...overrides };
    };
    const flash = make('sample-flash', { imageLicenseUrl: 'https://example.org/license#image', imageCredit: 'Evidence Photographer', content: '# ' + '实'.repeat(40) + '\n\n' + '据'.repeat(40) });
    const tooShortFlash = make('short-flash', { content: '# ' + '实'.repeat(40) + '\n\n' + '据'.repeat(39) });
    const headline = make('sample-headline', { channel:'intel', kind:'headline', content:'事实'.repeat(360),
      verifiedSources:['https://example.org/sample-headline/event','https://example.net/news','https://example.com/analysis'] });
    const tooFew = make('bad-short-intel', { channel:'intel', kind:'headline' });
    const badKind = make('bad-intel-kind', { channel:'intel', kind:'flash' });
    const badFlashKind = make('bad-flash-kind', { kind:'headliner' });
    const badImage = make('bad-flash-image'); delete badImage.image;
    const future = make('bad-future-flash', {occurredAt:'9999-12-30'});
    const badSource = make('bad-flash-source', {verifiedSources:[]});
    assert.equal(schema(flash, 'flash').pass, true);
    const { content, ...withoutContent } = flash;
    assert.equal(schema({ ...withoutContent, event: content }, 'flash').pass, false);
    assert.equal(schema(badSource, 'flash').pass, false);
    const rows = [flash, headline, tooFew, badKind, badFlashKind, badImage, future, badSource, tooShortFlash];
    for (const [i, row] of rows.entries()) writeFileSync(path.join(inbox, `0${i}-${row.id}.json`), JSON.stringify(row));
    const run = () => execFileSync('node', ['scripts/merge-inbox.mjs'], { cwd:tmp, encoding:'utf8' });
    run();
    const report = JSON.parse(readFileSync(path.join(inbox,'last-run.json')));
    assert.equal(report.accepted, 2);
    assert.equal(report.rejected, 7);
    assert.match(report.rejectedDetail.find(x => x.id === tooShortFlash.id).reason, /79 字，少于 80/);
    assert.match(report.rejectedDetail.find(x => x.id === tooFew.id).reason,/至少 2 条/);
    assert.match(report.rejectedDetail.find(x => x.id === badKind.id).reason,/kind 与频道不匹配/);
    assert.match(report.rejectedDetail.find(x => x.id === badFlashKind.id).reason,/kind 与频道不匹配/);
    assert.match(report.rejectedDetail.find(x => x.id === badImage.id).reason,/站内图/);
    assert.match(report.rejectedDetail.find(x => x.id === future.id).reason,/occurredAt/);
    assert.match(report.rejectedDetail.find(x => x.id === badSource.id).reason,/verifiedSources/);
    const state = JSON.parse(readFileSync(rt));
    assert.equal(state.articles.find(x => x.id === flash.id).imageLicenseUrl, flash.imageLicenseUrl);
    assert.equal(state.articles.find(x => x.id === flash.id).imageCredit, flash.imageCredit);
    assert.deepEqual(state.articles.map(({id,channel,kind})=>[id,channel,kind]).sort(), [
      [flash.id,'intel','flash'],[headline.id,'intel','headline'],
    ]);
    const duplicate = make('same-source-flash', { sourceUrl: flash.sourceUrl, verifiedSources: [flash.sourceUrl], content: flash.content });
    writeFileSync(path.join(inbox, 'duplicate.json'), JSON.stringify(duplicate));
    run();
    assert.deepEqual(JSON.parse(readFileSync(rt)), state);
    const rerun = JSON.parse(readFileSync(path.join(inbox,'last-run.json')));
    assert.match(rerun.rejectedDetail.find(x => x.id === duplicate.id).reason, /sourceUrl 已绑定/);
  } finally { rmSync(tmp, {recursive:true, force:true}); }
});

test('the actual content gate measures 79 and 80 after paragraph rendering, not markdown or spaces', () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'aiva-flash-gate-length-'));
  const publicDir = path.join(tmp, APP, 'public');
  const inbox = path.join(tmp, 'data/inbox');
  try {
    mkdirSync(path.join(publicDir, 'images/cards'), { recursive: true });
    mkdirSync(path.join(tmp, 'scripts'));
    mkdirSync(inbox, { recursive: true });
    mkdirSync(path.join(tmp, 'data/config'));
    cpSync('data/config/official-hosts.json', path.join(tmp, 'data/config/official-hosts.json'));
    for (const file of ['editorial-policy.mjs', 'product-image-policy.mjs', 'runner-product-cover.mjs', 'product-release.mjs', 'product-discovery.mjs', 'gate-inbox.mjs', 'verify-content.mjs', 'fetch-cover.mjs', 'inbox-validation.mjs']) {
      cpSync(path.join('scripts', file), path.join(tmp, 'scripts', file));
    }
    writeFileSync(path.join(publicDir, 'editorial-runtime.json'), JSON.stringify({ cards: [], articles: [], classics: [] }));
    for (const n of [79, 80]) {
      const id = `gate-flash-${n}`;
      // A deliberately non-public test URL exercises Gate A independently without any network.
      const sourceUrl = `https://127.0.0.1/${id}`;
      const image = `/images/cards/${id}.webp`;
      writeFileSync(path.join(publicDir, image.slice(1)), Buffer.from('UklGRiIAAABXRUJQVlA4TBYAAAAvAAAAAAcQ/f//AwAAAAAAAAD60gAA', 'base64'));
      writeFileSync(path.join(inbox, `${id}.json`), JSON.stringify({
        id, channel: 'flash', title: '测试活动', lead: '摘要不计字数', insight: '结论不计字数',
        content: '# ' + ' 字 '.repeat(n), occurredAt: '2026-11-12',
        source: '测试来源', sourceUrl, verifiedSources: [sourceUrl], image, imageSourceUrl: sourceUrl,
      }));
    }
    const out = execFileSync('node', ['scripts/gate-inbox.mjs'], { cwd: tmp, encoding: 'utf8' });
    assert.match(out, /0 通过 \/ 2 退回/);
    const receipt = JSON.parse(readFileSync(path.join(inbox, 'last-run.json')));
    assert.match(receipt.items[0].reasons.join(' '), /E 正文.*79 字，少于 80/);
    assert.doesNotMatch(receipt.items[1].reasons.join(' '), /E 正文/);
    assert.ok(receipt.items.every(item => item.reasons.some(reason => reason.includes('A 来源'))));
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

for (const active of [false,true]) test('one 80-character flash passes the full gate and merge with three distinct fixture sources, launch policy '+active, () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'aiva-flash-full-'));
  const publicDir = path.join(tmp, APP, 'public');
  const inbox = path.join(tmp, 'data/inbox');
  const sourceNames = ['organizer.alpha-fixture.com', 'desk.beta-fixture.net', 'journal.gamma-fixture.org'];
  const day = new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  try {
    mkdirSync(path.join(publicDir, 'images/cards'), { recursive: true });
    mkdirSync(path.join(tmp, 'scripts'));
    mkdirSync(inbox, { recursive: true });
    mkdirSync(path.join(tmp, 'data/config'));
    cpSync('data/config/official-hosts.json', path.join(tmp, 'data/config/official-hosts.json'));
    for (const file of ['editorial-policy.mjs', 'product-image-policy.mjs', 'runner-product-cover.mjs', 'product-release.mjs', 'product-discovery.mjs', 'gate-inbox.mjs', 'verify-content.mjs', 'fetch-cover.mjs', 'inbox-validation.mjs', 'merge-inbox.mjs', 'editorial-image.mjs']) {
      cpSync(path.join('scripts', file), path.join(tmp, 'scripts', file));
    }
    writeFileSync(path.join(publicDir, 'editorial-runtime.json'), '{"cards":[],"articles":[],"classics":[]}');
    if (active) writeFileSync(path.join(tmp,'data/config/capacity.json'),JSON.stringify({editorialPolicy:{activeFrom:day}}));
    writeFileSync(path.join(tmp, 'fixture-net.cjs'), [
      "const dns = require('node:dns/promises'), https = require('node:https');",
      "const {EventEmitter} = require('node:events'), {Readable} = require('node:stream');",
      "const {syncBuiltinESMExports} = require('node:module');",
      "const hosts = " + JSON.stringify(sourceNames) + ";",
      "const stories = [",
      "'设备开发团队在专题发布会上现场演示了机器设备，主办运营团队登记会场议程工作记录及参与者安排',",
      "'报道编辑实地观察新的测试设备结构标签启动流程登记处和场内使用情况',",
      "'独立期刊围绕标准演进梳理工业协议测量方法历史来源验证限制条件以及兼容范围'",
      "];",
      "dns.lookup = async host => { if (!hosts.includes(host)) throw Error('unexpected fixture host'); return [{address:'8.8.8.8',family:4}]; };",
      "https.get = (url, options, callback) => {",
      "  const i = hosts.indexOf(url.hostname); if (i < 0) throw Error('unexpected request');",
      "  const player = '<video src=\"https://organizer.alpha-fixture.com/talk.mp4\"></video>';",
      "  const res = Readable.from([Buffer.from('<article>' + stories[i].repeat(10) + player + '</article>')]);",
      "  res.statusCode = 200; res.headers = {'content-type':'text/html; charset=utf-8'};",
      "  if (i === 0 && process.env.AIVA_FIXTURE_BUSY === '1') { res.statusCode=429;res.headers['retry-after']='3600'; }",
      "  callback(res); return new EventEmitter();",
      "};",
      "syncBuiltinESMExports();",
    ].join('\n'));
    const urls = sourceNames.map(host => 'https://' + host + '/actual-event');
    const id = 'flash-end-to-end';
    const image = '/images/cards/' + id + '.webp';
    writeFileSync(path.join(publicDir, image.slice(1)), Buffer.from('UklGRiIAAABXRUJQVlA4TBYAAAAvAAAAAAcQ/f//AwAAAAAAAAD60gAA', 'base64'));
    const body = '场内公开展出第一批试用设备并介绍了标准接口与演示安排，相关说明由组织团队发布。'.repeat(3).slice(0, 80);
    const draft = {
      channel:'flash', id, title:'模拟活动样稿', lead:'这是用于回归测试的摘要', insight:'仅作测试，不代表实际新闻',
      occurredAt:'2026-11-12', source:'模拟主办方', sourceUrl:urls[0], verifiedSources:urls, content:body,
      image, imageSourceUrl:urls[0] + '/cover.webp',
    };
    if (active) Object.assign(draft,{occurredAt:day,title:'新型机器设备技术发布会现场演示',eventName:'机器设备技术发布会',
      launch:true,eventSourceUrl:urls[0],video:{url:urls[0],source:'组织方',title:'实机演示',occurredAt:day}});
    writeFileSync(path.join(inbox, id+'.json'), JSON.stringify(draft));
    if(active){
      const rerun=()=>execFileSync(process.execPath,['--require','./fixture-net.cjs','scripts/gate-inbox.mjs'],
        {cwd:tmp,encoding:'utf8',env:{...process.env,AIVA_FIXTURE_BUSY:'1'}});
      assert.match(rerun(),/WAIT /);
      const report=path.join(inbox,'last-run.json'),before=JSON.parse(readFileSync(report));
      assert.equal(before.passed,0);
      assert.equal(before.rejected,0);
      assert.equal(before.items[0].PASS,false);
      assert.ok(before.pendingSourceDetail[0].retryAt>Date.now()+3500000);
      assert.match(rerun(),/退避/);
      assert.equal(readFileSync(path.join(inbox,id+'.json'),'utf8'),JSON.stringify(draft));
      before.pendingSourceDetail[0].retryAt=0;
      writeFileSync(report,JSON.stringify(before));
    }
    const gate = execFileSync(process.execPath, ['--require', './fixture-net.cjs', 'scripts/gate-inbox.mjs'], {cwd:tmp,encoding:'utf8'});
    assert.match(gate, /1 通过 \/ 0 退回/);
    execFileSync(process.execPath, ['scripts/merge-inbox.mjs'], {cwd:tmp,encoding:'utf8'});
    const receipt = JSON.parse(readFileSync(path.join(inbox, 'last-run.json')));
    assert.equal(receipt.accepted, 1);
    const runtime = JSON.parse(readFileSync(path.join(publicDir, 'editorial-runtime.json')));
    assert.equal(runtime.cards.length, 0);
    assert.deepEqual(runtime.articles.map(a => [a.id,a.kind,a.locales.zh.body[0].text]), [[id,'flash',body]]);
    if (active) {
      for (const key of ['launch','eventName','eventSourceUrl','verifiedSources','video'])
        assert.deepEqual(runtime.articles[0][key],draft[key]);
      const checker = path.join(APP,'scripts/check-editorial-runtime.mjs');
      cpSync(checker,path.join(tmp,checker));
      execFileSync(process.execPath,[checker],{cwd:tmp});
      delete runtime.articles[0].launch;
      writeFileSync(path.join(publicDir,'editorial-runtime.json'),JSON.stringify(runtime));
      assert.throws(()=>execFileSync(process.execPath,[checker],{cwd:tmp,stdio:'pipe'}));
    }
  } finally { rmSync(tmp, { recursive:true, force:true }); }
});

test('flash length excludes the conclusion, numbered heading and a link URL that the page does not display', () => {
  const lead = '摘要';
  const content = lead + '被提到结论位' + '\n\n' + '01｜标题' + '\n\n'
    + '文'.repeat(78) + '[出处](https://example.org/name-not-shown-in-the-article)';
  assert.equal(flashTextLength(mdToBody(content), lead), 80);
});
