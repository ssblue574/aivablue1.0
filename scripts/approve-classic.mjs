#!/usr/bin/env node
/**
 * 人工批准一份已送审的稿子。这一步必须由人执行，脚本不会替任何人点头。
 *
 * 用法：
 *   node scripts/approve-classic.mjs data/inbox/2026-12-05-milestone_1972_0.json --sha 2b8c65200d
 *
 * --sha 必填，填送审回执里的哈希前 10 位（至少 8 位）。这是防止手滑批错文件的一道闸：
 * 哈希对不上就拒绝，不写任何东西。
 *
 * 行为：
 *   - 只追加一条审批记录，不删除、不覆盖同 id 同版本的历史记录
 *   - 重复批准同一 id / 版本 / 哈希时不动文件，只提示已存在
 */

import fsp from 'node:fs/promises';
import { createHash } from 'node:crypto';

const APPROVALS = 'data/review/approvals.json';

function nowISO() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.toISOString().replace('Z', '+08:00');
}

function argOf(name) {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const file = process.argv[2];
  const shaArg = argOf('--sha');
  const by = argOf('--by') || 'ssblue574';

  if (!file || file.startsWith('--')) {
    console.error('用法：node scripts/approve-classic.mjs <data/inbox/里的稿子> --sha <哈希前10位>');
    process.exit(2);
  }
  if (!shaArg || shaArg.length < 8) {
    console.error('必须给出 --sha（至少 8 位），哈希取自送审回执；不提供就不批准');
    process.exit(2);
  }

  const raw = await fsp.readFile(file, 'utf8');
  let entry;
  try {
    entry = JSON.parse(raw);
  } catch (e) {
    console.error(`稿子不是合法 JSON：${e.message}`);
    process.exit(2);
  }
  if (!entry.id || !entry.reviewVersion) {
    console.error('稿子缺少 id 或 reviewVersion，无法记录审批');
    process.exit(2);
  }

  const sha = createHash('sha256').update(raw).digest('hex');
  if (!sha.startsWith(shaArg.toLowerCase())) {
    console.error(`哈希对不上，拒绝批准：\n  文件  ${sha}\n  你给  ${shaArg}`);
    process.exit(1);
  }

  const approvals = await fsp.readFile(APPROVALS, 'utf8').then(JSON.parse).catch(() => []);
  const list = Array.isArray(approvals) ? approvals : [];
  const same = list.find((a) => a && a.id === entry.id && a.version === entry.reviewVersion && a.candidateSha256 === sha);
  if (same) {
    console.log(`已存在同样的批准记录，未重复写入：${entry.id} / ${entry.reviewVersion} / ${sha.slice(0, 10)}`);
    return;
  }

  list.push({
    id: entry.id,
    version: entry.reviewVersion,
    candidateSha256: sha,
    approvedBy: by,
    approvedAt: nowISO(),
    approvedFile: file,
  });
  await fsp.writeFile(APPROVALS, JSON.stringify(list, null, 2) + '\n');

  const sameId = list.filter((a) => a && a.id === entry.id).length;
  console.log('\n已批准（仅记录审批，未发布）');
  console.log(`  id        ${entry.id}`);
  console.log(`  版本      ${entry.reviewVersion}`);
  console.log(`  哈希      ${sha}`);
  console.log(`  批准人    ${by} @ ${nowISO().slice(0, 16)}`);
  console.log(`  审批表    ${APPROVALS}（该 id 现有 ${sameId} 条历史记录，未删除任何旧记录）`);
  console.log('\n下一步：提交稿子与审批表，merge-inbox 会自动合并进运行库（带 [skip netlify]，不部署）');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
