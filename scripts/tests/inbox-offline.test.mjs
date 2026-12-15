import test from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, cpSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';

const app = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
const runtime = join(app, 'public/editorial-runtime.json');
const honorId = 'honor-earbuds-clip-mnc-t10-pearl-white-cn';
const picoId = 'pico-space-pro-tethered-compute-launch';
const image = id => join(app, 'public/images/cards', id + '.webp');
const inbox = 'data/inbox';
const pico = JSON.parse(readFileSync(join(inbox, 'done/2026-12', '2026-12-02-' + picoId + '.json')));
const approval = JSON.parse(readFileSync('data/review/approvals.json')).filter(x => x.id === honorId);
const get = (root, p) => JSON.parse(readFileSync(join(root, p), 'utf8'));

test('真实 PICO 稿与荣耀 v2、混合拒收、备份、归档及重跑不重复写', () => {
  assert.ok(process.env.AIVA_HONOR_V2, 'Provide the frozen approved Honor v2 JSON with AIVA_HONOR_V2');
  const frozen = readFileSync(process.env.AIVA_HONOR_V2, 'utf8');
  const honor = { ...JSON.parse(frozen), imageCredit: '荣耀官方商城' };
  const original = JSON.stringify(honor);
  const wd = mkdtempSync(join(tmpdir(), 'aiva-inbox-test-'));
  function put(p, data) {
    const abs = join(wd, p);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, typeof data === 'string' ? data : JSON.stringify(data));
  }
  const resultBaseline = JSON.parse(readFileSync(runtime,'utf8'));
  const base = {...resultBaseline,
    cards: resultBaseline.cards.filter(x => x.id !== honorId),
    articles: resultBaseline.articles.filter(x => x.id !== picoId),
  };
  try {
    for (const p of ['scripts/editorial-policy.mjs', 'scripts/product-image-policy.mjs', 'data/config/official-hosts.json', 'scripts/merge-inbox.mjs', 'scripts/editorial-image.mjs', 'scripts/inbox-validation.mjs', 'scripts/runner-product-cover.mjs', 'scripts/fetch-cover.mjs',
      join(app, 'scripts/check-editorial-runtime.mjs'), image(honorId)]) {
      mkdirSync(dirname(join(wd, p)), { recursive: true });
      copyFileSync(p, join(wd, p));
    }
    cpSync(join(app,'public/images'),join(wd,app,'public/images'),{recursive:true,force:true});
    rmSync(join(wd,image(picoId))); // Re-create it through the real conversion path.
    put(runtime, base);
    put('data/review/approvals.json', approval.map(a => a.id === honorId
      ? { ...a, candidateSha256: createHash('sha256').update(original).digest('hex') } : a));
    put(join(inbox, '00-honor.json'), original);
    put(join(inbox, '01-pico.json'), pico);
    let serial = 2;
    const rejected = [];
    function reject(id, patch, reason, base = honor) {
      const file = String(serial++).padStart(2, '0') + '-invalid.json';
      const sourceUrl = 'https://example.com/fixture/' + encodeURIComponent(id);
      const proof = base === honor && id !== honorId ? {sourceUrl, verifiedSources:[sourceUrl]} : {};
      put(join(inbox, file), { ...base, id, ...proof, ...patch });
      rejected.push([file, id, reason]);
    }
    reject('invalid-case-cn', {market:'美国'}, /地区后缀/);
    reject('Invalid-cn', {}, /id 必须/);
    reject(honorId, {}, /id 重复/);
    reject('bad-price-cn', {price:449}, /price/);
    reject('blank-type-cn', {price:{value:449,currency:'CNY',type:' '}}, /价格类型/);
    reject('bad-state-cn', {state:'可购'}, /state/);
    reject('bad-story-cn', {story:{...honor.story,chapters:honor.story.chapters.slice(1)}}, /story/);
    reject('bad-facts-cn', {story:{...honor.story,chapters:honor.story.chapters.map(c=>({...c,facts:[]}))}}, /facts/);
    reject('bad-specs-cn', {specs:honor.specs.slice(0, 3)}, /specs/);
    reject('no-image-cn', {image:'/images/cards/no-image-cn.webp'}, /不存在/);
    reject('bad-image-source-cn', {imageSourceUrl:'data:image/png,abc'}, /imageSourceUrl/);
    reject('bad-link-cn', {sourceUrl:'file:///test'}, /sourceUrl/);
    reject('wrong-link-cn', {sourceUrl:'https://example.com/unrelated'}, /verifiedSources/);
    reject('bad-date-cn', {launchDate:'2026-02-30'}, /launchDate/);
    reject('duplicate-pico', {}, /sourceUrl 已绑定/, pico);
    const failedUrl = 'https://example.com/fixture/image-fetch-fails';
    reject('bad-image-download', {sourceUrl:failedUrl, verifiedSources:[failedUrl,...pico.verifiedSources],
      imageSourceUrl:failedUrl}, /unexpected live fetch/, pico);
    reject('nonexistent-target-cn', {channel:'story'}, /目标卡不存在/);
    put(join(inbox, '99-probe.json'), {channel:'probe'});
    // Replay the actual stored PICO image in the isolated test to exercise image
    // conversion without calling anyone's network service.
    copyFileSync(image(picoId), join(wd, 'pico-original.webp'));
    put('fetch-fixture.mjs', "import { readFile } from 'node:fs/promises';\n" +
      "globalThis.fetch = async url => { if (url !== " + JSON.stringify(pico.imageSourceUrl) +
      ") throw new Error('unexpected live fetch'); return new Response(await readFile('pico-original.webp')); };");
    const run = script => execFileSync(process.execPath, ['--import', './fetch-fixture.mjs', script], {cwd:wd, encoding:'utf8'});
    run('scripts/merge-inbox.mjs');
    const output = get(wd, runtime);
    assert.deepEqual(output.cards.map(c => c.id), [honorId, ...base.cards.map(c => c.id)]);
    assert.equal(output.cards[0].price.value, 449);
    assert.equal(output.cards[0].price.type, '首发价');
    assert.deepEqual(output.articles.map(a => a.id), [picoId, ...base.articles.map(a => a.id)]);
    assert.deepEqual(output.cards.slice(1),base.cards);
    assert.deepEqual(output.articles.slice(1),base.articles);
    assert.ok(run(join(app, 'scripts/check-editorial-runtime.mjs')).includes(
      'schema valid: ' + resultBaseline.cards.length + ' cards, ' + resultBaseline.articles.length + ' articles'));
    const report = () => get(wd, join(inbox, 'last-run.json'));
    assert.equal(report().accepted, 2);
    assert.equal(report().rejected, rejected.length);
    assert.equal(report().skipped, 1);
    assert.ok(!existsSync(join(wd,image('bad-image-download'))));
    for (const [file,id,reason] of rejected) {
      assert.ok(existsSync(join(wd,inbox,file)));
      const row = report().rejectedDetail.find(r => r.file === file);
      assert.deepEqual(Object.keys(row).sort(), ['file','id','reason']);
      assert.equal(row.id,id);
      assert.match(row.reason,reason);
    }
    assert.ok(!existsSync(join(wd,inbox,'00-honor.json')));
    const done = join(wd,inbox,'done');
    assert.deepEqual(readdirSync(join(done,readdirSync(done)[0])).sort(), ['00-honor.json','01-pico.json']);
    const backup = join('data/backup',readdirSync(join(wd,'data/backup'))[0]);
    assert.deepEqual(get(wd,backup),base);

    put(join(inbox,'00-unapproved-patch.json'), {channel:'story',id:honorId,price:{value:1,currency:'CNY',type:'测试'}});
    run('scripts/merge-inbox.mjs');
    assert.match(report().rejectedDetail.find(r=>r.file==='00-unapproved-patch.json').reason,/人工批准/);
    const first = readFileSync(join(wd,inbox,'last-run.json'),'utf8');
    run('scripts/merge-inbox.mjs');
    assert.equal(readFileSync(join(wd,inbox,'last-run.json'),'utf8'),first);
    assert.deepEqual(get(wd,runtime),output);
  } finally { rmSync(wd, {recursive:true,force:true}); }
});

test('新品仍不接受编辑记录，仍可凭原站长审批入库', async () => {
  const { validateInbox } = await import('../inbox-validation.mjs');
  const file = process.env.AIVA_HONOR_V2;
  assert.ok(file, 'Provide the frozen approved Honor v2 JSON with AIVA_HONOR_V2');
  const entry = { ...JSON.parse(readFileSync(file, 'utf8')), imageCredit: '荣耀官方商城' };
  const raw = JSON.stringify(entry);
  const existing = JSON.parse(readFileSync('data/review/approvals.json','utf8'));
  const receipt = { id: entry.id, version: entry.reviewVersion, candidateSha256: createHash('sha256').update(raw).digest('hex'),
    approvedBy: 'Aiva editorial QA', approvedAt: '2026-12-07T00:00:00+08:00', admissionMode: 'editorial-qa',
    policy: 'non-product-editorial-v1', channel: 'product', checks: {facts:true,image:true,mobile:true,desktop:true} };
  const context = { raw, publicDir: join(app,'public'), seenIds: new Set(), seenUrls: new Set() };
  await assert.rejects(validateInbox(entry,{...context, approvals: [receipt]}), /人工批准或适用的编辑验收/);
  const reissued = existing.filter(a => a.id === entry.id && a.version === entry.reviewVersion)
    .map(a => ({ ...a, candidateSha256: receipt.candidateSha256 }));
  await validateInbox(entry,{...context, approvals: reissued});
});
