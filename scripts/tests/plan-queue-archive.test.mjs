import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

test('archive snapshots only qualify on their historical anniversary', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'aiva-archive-plan-'));
  try {
    for (const folder of ['scripts', 'data/config', 'data/queue/candidates', 'public']) {
      await mkdir(path.join(dir, folder), { recursive: true });
    }
    const json = (filename, value) =>
      writeFile(path.join(dir, filename), JSON.stringify(value));
    await copyFile(new URL('../plan-queue.mjs', import.meta.url), path.join(dir, 'scripts/plan-queue.mjs'));
    await copyFile(new URL('../product-discovery.mjs', import.meta.url), path.join(dir, 'scripts/product-discovery.mjs'));
    await json('data/config/capacity.json', {
      daily: { classic: 5 },
      limits: { maxAgeDays: { classic: 0 }, minSources: { classic: 1 } },
    });
    await json('public/editorial-runtime.json', {});
    const row = { channel: 'classic', sources: ['https://museum.example/record'] };
    await json('data/queue/candidates/2026-12-07.json', [
      { ...row, id: 'yesterday', occurredAt: '1977-12-07', eventType: 'archival-reference' },
      { ...row, id: 'historic', occurredAt: '1981-12-08', eventType: 'archival-reference' },
      { ...row, id: 'same-year', occurredAt: '2026-12-08', eventType: 'archival-reference' },
      { ...row, id: 'legacy', occurredAt: '1970-04-20' },
    ]);
    const result = spawnSync(process.execPath, ['scripts/plan-queue.mjs', '--date', '2026-12-08'], {
      cwd: dir, encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    const plan = JSON.parse(await readFile(path.join(dir, 'data/queue/plan/2026-12-08-plan.json'), 'utf8'));
    assert.deepEqual(plan.selected.map(({ id }) => id).sort(), ['historic', 'legacy']);
    assert.deepEqual(plan.rejected.map(({ reason }) => reason), [
      '档案史实日期不对应今日', '档案史实日期不对应今日',
    ]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
