import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

const APP = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
test('flash and explicit headline are distinct; regular intel and real-image gates still apply', () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'aiva-flash-headline-'));
  const rt = path.join(tmp, APP, 'public/editorial-runtime.json');
  const inbox = path.join(tmp, 'data/inbox');
  try {
    mkdirSync(path.join(tmp, APP, 'public/images/cards'), { recursive: true });
    mkdirSync(path.join(tmp, 'scripts'));
    mkdirSync(inbox, { recursive: true });
    for (const file of ['merge-inbox.mjs', 'inbox-validation.mjs']) cpSync(path.join('scripts', file), path.join(tmp, 'scripts', file));
    const fixture = { cards: [], articles: [], classics: [] };
    writeFileSync(rt, JSON.stringify(fixture));
    const make = (id, overrides = {}) => {
      const sourceUrl = `https://example.org/${id}/event`;
      const image = `/images/cards/${id}.webp`;
      // Minimal real WebP file; avoids both a network dependency and a fake extensions-only image.
      writeFileSync(path.join(tmp, APP, 'public', image.slice(1)), Buffer.from('UklGRiIAAABXRUJQVlA4TBYAAAAvAAAAAAcQ/f//AwAAAAAAAAD60gAA', 'base64'));
      return { channel:'flash', id, title:id, lead:'Lead', content:'Text', insight:'Insight', occurredAt:'2026-11-12', source:'Host', sourceUrl, verifiedSources:[sourceUrl], image, imageSourceUrl:`${sourceUrl}/image`, ...overrides };
    };
    const flash = make('sample-flash');
    const headline = make('sample-headline', { channel:'intel', kind:'headline', content:'事实'.repeat(360),
      verifiedSources:['https://example.org/sample-headline/event','https://example.net/news','https://example.com/analysis'] });
    const tooFew = make('bad-short-intel', { channel:'intel', kind:'headline' });
    const badKind = make('bad-intel-kind', { channel:'intel', kind:'flash' });
    const badFlashKind = make('bad-flash-kind', { kind:'headliner' });
    const badImage = make('bad-flash-image'); delete badImage.image;
    const future = make('bad-future-flash', {occurredAt:'9999-12-30'});
    const badSource = make('bad-flash-source', {verifiedSources:[]});
    const rows = [flash, headline, tooFew, badKind, badFlashKind, badImage, future, badSource];
    for (const [i, row] of rows.entries()) writeFileSync(path.join(inbox, `0${i}-${row.id}.json`), JSON.stringify(row));
    const run = () => execFileSync('node', ['scripts/merge-inbox.mjs'], { cwd:tmp, encoding:'utf8' });
    run();
    const report = JSON.parse(readFileSync(path.join(inbox,'last-run.json')));
    assert.equal(report.accepted, 2);
    assert.equal(report.rejected, 6);
    assert.match(report.rejectedDetail.find(x => x.id === tooFew.id).reason,/至少 3 条/);
    assert.match(report.rejectedDetail.find(x => x.id === badKind.id).reason,/kind 与频道不匹配/);
    assert.match(report.rejectedDetail.find(x => x.id === badFlashKind.id).reason,/kind 与频道不匹配/);
    assert.match(report.rejectedDetail.find(x => x.id === badImage.id).reason,/站内图/);
    assert.match(report.rejectedDetail.find(x => x.id === future.id).reason,/occurredAt/);
    assert.match(report.rejectedDetail.find(x => x.id === badSource.id).reason,/verifiedSources/);
    const state = JSON.parse(readFileSync(rt));
    assert.deepEqual(state.articles.map(({id,channel,kind})=>[id,channel,kind]).sort(), [
      [flash.id,'intel','flash'],[headline.id,'intel','headline'],
    ]);
    run();
    assert.deepEqual(JSON.parse(readFileSync(rt)), state);
  } finally { rmSync(tmp, {recursive:true, force:true}); }
});
