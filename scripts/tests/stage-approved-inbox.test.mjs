import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const program = fileURLToPath(new URL('../stage-approved-inbox.mjs', import.meta.url));
const full = { facts: true, image: true, mobile: true, desktop: true };
const at = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
const classic = { channel: 'classic', id: 'milestone_1981_7', reviewVersion: 'v1', source: '资料',
  imageSourceUrl: 'https://thumb.wikimedia.org/example.webp' };
const payload = (candidate = classic) => Buffer.from(JSON.stringify(candidate, null, 2) + '\r\n', 'utf8');
const receipt = (entry = classic, raw = payload(entry), overrides = {}) => ({
  id: entry.id, version: entry.reviewVersion, candidateSha256: createHash('sha256').update(raw).digest('hex'),
  approvedBy: 'Fixture QA', approvedAt: '2026-12-09T00:00:00+08:00',
  admissionMode: 'editorial-qa', channel: entry.channel, policy: 'non-product-editorial-v1', checks: full, ...overrides,
});
function world(t, raw, receipts, candidateId = classic.id) {
  const wd = mkdtempSync(join(tmpdir(), 'aiva-stage-'));
  t.after(() => rmSync(wd, { recursive: true, force: true }));
  const inbox = join(wd, 'data/inbox');
  mkdirSync(join(inbox, 'pending-review'), { recursive: true });
  mkdirSync(join(wd, 'data/review'), { recursive: true });
  const source = join(inbox, 'pending-review', 'candidate.json');
  writeFileSync(source, raw);
  writeFileSync(join(wd, 'data/review', 'approvals.json'), JSON.stringify(receipts));
  return { inbox, source, target: join(inbox, at + '-' + candidateId + '.json'),
    run: () => execFileSync(process.execPath, [program], { cwd: wd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) };
}

test('complete identical receipt stages original bytes, including hostname and CRLF', t => {
  const raw = payload(), w = world(t, raw, [receipt()]);
  assert.match(w.run(), /已入箱 1/);
  assert.deepEqual(readFileSync(w.target), raw);
  assert.throws(() => readFileSync(w.source), { code: 'ENOENT' });
  assert.equal(w.run(), '');
});

test('case mismatch, stale SHA, partial QA, lack of explicit version, and unsafe ids stay pending', t => {
  const noVersion = { ...classic, reviewVersion: undefined };
  const invalidId = { ...classic, id: '../escaped' };
  const monetized = { ...classic, price: null };
  const cases = [
    [payload(), [receipt(classic, payload(), { version: 'V1' })]],
    [Buffer.from(payload().toString().replace('thumb.', 'upload.')), [receipt()]],
    [payload(), [receipt(classic, payload(), { checks: { ...full, desktop: false } })]],
    [payload(), [receipt(classic, payload(), { admissionMode: 'manual-classic',
      checks: { facts: true, image: false, mobile: false, desktop: false } })]],
    [payload(), [receipt(classic, payload(), { channel: 'product' })]],
    [payload(), [receipt(classic, payload(), { admissionMode: 'manual', policy: undefined, checks: undefined })]],
    [payload(noVersion), [receipt(noVersion)]],
    [payload(invalidId), [receipt(invalidId)]],
    [payload(monetized), [receipt(monetized)]],
  ];
  for (const [raw, receipts] of cases) {
    const w = world(t, raw, receipts);
    assert.match(w.run(), /保留待审 1/);
    assert.deepEqual(readFileSync(w.source), raw);
    assert.deepEqual(readdirSync(w.inbox), ['pending-review']);
  }
});

test('legacy manual product approval still requires the precise digest', t => {
  const product = { channel: 'product', id: 'product-test-uk', reviewVersion: 'v3' };
  const raw = payload(product);
  const manual = receipt(product, raw, { admissionMode: 'manual-pilot', policy: undefined, checks: undefined });
  const w = world(t, raw, [manual], product.id);
  assert.match(w.run(), /已入箱 1/);
  assert.deepEqual(readFileSync(w.target), raw);
  const wrong = world(t, Buffer.concat([raw, Buffer.from(' ')]), [manual], product.id);
  assert.match(wrong.run(), /保留待审 1/);
});

test('existing destination is never overwritten; malformed approvals fail closed', t => {
  const raw = payload(), w = world(t, raw, [receipt()]);
  writeFileSync(w.target, 'already here');
  assert.match(w.run(), /入箱文件名已存在/);
  assert.equal(readFileSync(w.target, 'utf8'), 'already here');
  assert.deepEqual(readFileSync(w.source), raw);
  const invalid = world(t, raw, { invalid: true });
  assert.throws(() => invalid.run());
  assert.deepEqual(readFileSync(invalid.source), raw);
});
