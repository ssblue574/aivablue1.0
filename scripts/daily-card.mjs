#!/usr/bin/env node
/**
 * 生成当天那张审批卡：上线了什么、机器退回几条、需要你拍板几条。
 *
 * 用法：node scripts/daily-card.mjs [--date 2026-12-07]
 *
 * 输入（都只读，不改任何内容）：
 *   data/review/daily/<日期>.json    日批发布回执（daily-release 写）
 *   data/inbox/last-run.json         闸门回执（gate-inbox 写）
 *   data/queue/plan/<日期>-plan.json 当天计划（plan-queue 写）
 *
 * 输出：data/review/daily/<日期>-card.md —— 一天只看这一张。
 */

import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const REVIEW = path.join(repo, 'data', 'review', 'daily');
const INBOX = path.join(repo, 'data', 'inbox');
const QUEUE = path.join(repo, 'data', 'queue');

const pad = (n) => String(n).padStart(2, '0');
const today = (() => {
  const i = process.argv.indexOf('--date');
  if (i > -1 && process.argv[i + 1]) return process.argv[i + 1];
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
})();

const readJson = async (file) => {
  try {
    return JSON.parse(await fsp.readFile(file, 'utf8'));
  } catch {
    return null;
  }
};

async function main() {
  const release = await readJson(path.join(REVIEW, `${today}.json`));
  const gate = await readJson(path.join(INBOX, 'last-run.json'));
  const plan = await readJson(path.join(QUEUE, 'plan', `${today}-plan.json`));

  const runs = release?.runs ?? [];
  const released = runs.filter((r) => r.action === 'trigger').length > 0;
  const verified = runs.filter((r) => r.stage === 'verify');
  const last = verified[verified.length - 1];
  const counts = release?.main?.counts;
  const liveOk = last?.match === true;

  const lines = [];
  lines.push(`# 日批卡片 ${today}`);
  lines.push('');
  lines.push('## 一、线上');
  if (!release) lines.push('- 今天还没有日批回执（21:00 之前属于正常）');
  else {
    lines.push(`- 发布动作：${released ? '触发过 1 次部署' : '没触发（主库与线上一致）'}`);
    if (counts) lines.push(`- 主库：卡 ${counts.cards} / 文 ${counts.articles} / 经典 ${counts.classics}`);
    if (last) lines.push(`- 线上核对：${liveOk ? '已跟上主库' : `尚未跟上（已等 ${last.seconds}s）`}`);
  }

  lines.push('');
  lines.push('## 二、入库闸门');
  if (!gate) lines.push('- 闸门今天没跑过');
  else if (!Number.isFinite(gate.total)) {
    lines.push(`- 回执是旧格式（${gate.at ?? '时间未知'}）：${gate.note ?? '无说明'}`);
  } else {
    lines.push(`- 通过 ${gate.passed} / 退回 ${gate.rejected}（共 ${gate.total}）`);
    const bad = (gate.items ?? []).filter((i) => !i.PASS);
    for (const item of bad.slice(0, 5)) {
      for (const reason of item.reasons ?? []) lines.push(`  - ${reason}`);
    }
    if (bad.length > 5) lines.push(`  - 另有 ${bad.length - 5} 条，见 data/inbox/rejected/`);
  }

  lines.push('');
  lines.push('## 三、今天写了什么');
  if (!plan) lines.push('- 还没有今天的计划（plan-queue 未跑）');
  else {
    lines.push(`- 候选 ${plan.pool} 条 → 计划写 ${plan.selected.length} 条`);
    for (const item of plan.selected) lines.push(`  - ${item.channel}｜${item.id}｜${item.why}`);
    const quota = plan.quota ?? {};
    const gap = Object.entries(quota)
      .filter(([, n]) => Number(n) >= 1)
      .map(([channel, n]) => {
        const got = plan.selected.filter((s) => s.channel === channel).length;
        return got >= Math.floor(n) ? null : `${channel} 差 ${Math.floor(n) - got}`;
      })
      .filter(Boolean);
    if (gap.length) lines.push(`- 配额缺口：${gap.join('、')}`);
  }

  lines.push('');
  lines.push('## 四、要你拍板');
  lines.push('- 新品候选：见当天 plan 里 product 项，逐条给「过」或「否」');
  lines.push('- 其余入库内容默认已过闸，不需要你逐条看');
  lines.push('');
  lines.push('（这张卡由 scripts/daily-card.mjs 生成，只读回执，不改内容）');

  await fsp.mkdir(REVIEW, { recursive: true });
  const file = path.join(REVIEW, `${today}-card.md`);
  await fsp.writeFile(file, lines.join('\n') + '\n');
  console.log(`卡片：${path.relative(repo, file)}`);
  console.log(lines.join('\n'));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
