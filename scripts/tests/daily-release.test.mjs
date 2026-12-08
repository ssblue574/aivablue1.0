import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { plan, runContext, checkReceipt, summarize } from '../daily-release.mjs';

const day = '2026-12-09';
const baseContext = { date: day, slot: 'cron-03', runId: '100', attempt: '1' };
const repo = new URL('../../', import.meta.url);
const yaml = await readFile(new URL('.github/workflows/daily-release.yml', repo), 'utf8');
const push = await readFile(new URL('scripts/daily-release-push.sh', repo), 'utf8');
const snapshot = ids => summarize({ cards: ids.map(id => ({ id })), articles: [], classics: [] });
const previous = { stage: 'plan', action: 'no-change', slot: 'cron-19', runId: '99', attempt: '1' };

async function runPlan({ runs = [], liveFails = false, same = false, ctx = baseContext } = {}) {
  const receipt = { date: day, runs: [...runs] };
  const local = snapshot(['x', 'y']);
  const live = same ? local : snapshot(['x']);
  const decision = await plan({
    ctx, getLocal: async () => local,
    getLive: async () => { if (liveFails) throw new Error('offline'); return live; },
    getReceipt: async () => receipt,
    save: async (date, actual) => { assert.equal(date, day); assert.equal(actual, receipt); },
    output: async () => {}, hookConfigured: true,
  });
  return { decision, receipt };
}

test('北京跨日按 +08；三个 cron 和手动态正确落 slot', () => {
  const now = Date.parse('2026-12-08T19:00:00Z');
  const inputs = ['0 3 * * *', '0 13 * * *', '0 19 * * *', ''];
  const got = inputs.map(RELEASE_SCHEDULE => runContext({ RELEASE_SCHEDULE }, now));
  assert.deepEqual(got.map(r => r.slot), ['cron-03', 'cron-13', 'cron-19', 'manual']);
  assert.ok(got.every(r => r.date === day));
  assert.equal(runContext({ RELEASE_DATE: '2026-12-08' }, now).date, '2026-12-08');
  assert.throws(() => runContext({ RELEASE_DATE: '2026-02-30' }, now), /非法/);
});

test('早间 no-change 不关当天额度，发现差异时要 trigger', async () => {
  const { decision, receipt } = await runPlan({ runs: [previous] });
  assert.equal(decision.action, 'trigger');
  assert.equal(receipt.runs.at(-1).stage, 'plan');
  assert.equal(receipt.runs.at(-1).slot, 'cron-03');
  assert.deepEqual(receipt.runs.at(-1).live, { cards: 1, articles: 0, classics: 0 });
});

test('已有 trigger 时新差异、相同、或者线上临时不可达都只记 already-ran', async () => {
  const runs = [{ ...previous, action: 'trigger' }];
  for (const extra of [{}, { same: true }, { liveFails: true }]) {
    const { decision, receipt } = await runPlan({ runs, ...extra });
    assert.equal(decision.action, 'already-ran');
    assert.equal(decision.method, 'none');
    assert.equal(receipt.runs.at(-1).stage, 'verify');
    assert.equal(receipt.runs.at(-1).action, 'already-ran');
    assert.equal(receipt.runs.filter(r => r.action === 'trigger').length, 1);
  }
});

test('默认人工核对不会在差异时消费发布额度', async () => {
  const { decision, receipt } = await runPlan({
    runs: [previous], ctx: { ...baseContext, slot: 'manual', verifyOnly: true },
  });
  assert.equal(decision.action, 'verify-only');
  assert.ok(!receipt.runs.some(r => r.action === 'trigger'));
});

test('末尾检查拒绝回执不存在、没 plan、仅旧运行；接受当前 already-ran', async () => {
  for (const invalid of [null, { runs: [{ stage: 'verify' }] }, { runs: [previous] }]) {
    await assert.rejects(checkReceipt({ ctx: baseContext, getReceipt: async () => invalid }), /缺少/);
  }
  const { receipt } = await runPlan({ runs: [{ ...previous, action: 'trigger' }] });
  await checkReceipt({ ctx: baseContext, getReceipt: async () => receipt });
  await assert.rejects(checkReceipt({ ctx: baseContext, baseOnly: true, getReceipt: async () => null }), /缺少/);
});

test('工作流无 push 触发，先入库触发回执，末尾 always 缺失检查和告警', () => {
  const [triggers] = yaml.split('\nconcurrency:');
  assert.doesNotMatch(triggers, /^  push:/m);
  assert.match(triggers, /0 3 \* \* \*[\s\S]*0 13 \* \* \*[\s\S]*0 19 \* \* \*/);
  assert.match(yaml, /commit_release_receipt "chore: 日批触发回执 [^\n]+\n\s*push_main_with_retry[\s\S]*curl --silent/);
  assert.match(yaml, /id: receipt_after\n\s+if: always\(\)\n\s+run: node scripts\/daily-release.mjs --check-receipt/);
  assert.match(yaml, /alert:\n\s+needs: release\n\s+if: failure\(\)/);
});

test('git push helper 第三次成功、三次失败；冲突会 abort，不强推', () => {
  const exec = (limit, rebaseOk) => execFileSync('bash', ['-c', push + '\n' + [
    'count=0', 'git() {', '  echo "git $*"', '  case "$1" in',
    '    push) count=$((count+1)); [[ $count == ' + limit + ' ]] ;;',
    '    pull) [[ ' + (rebaseOk ? 'yes' : 'no') + ' == yes ]] ;;',
    '    rebase) return 0 ;;', '  esac', '}',
    'sleep() { true; }', 'push_main_with_retry', 'echo "return=$?"',
  ].join('\n')], { encoding: 'utf8' });
  const success = exec(3, true);
  assert.equal((success.match(/^git push /gm) || []).length, 3);
  assert.match(success, /return=0/);
  assert.doesNotMatch(success, /--force/);
  const fail = exec(4, true);
  assert.equal((fail.match(/^git push /gm) || []).length, 3);
  assert.match(fail, /return=1/);
  assert.match(exec(4, false), /git rebase --abort[\s\S]*return=1/);
});

test('缺回执告警演练：模拟无回执时创建 issue，同日已经有则只评论', async () => {
  const script = yaml.split('          script: |\n')[1].replace(/^ {12}/gm, '');
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const actions = [];
  const getContent = async ({ path }) => {
    if (path.startsWith('data/review/daily/')) throw Object.assign(new Error('missing'), { status: 404 });
    return { data: JSON.stringify({ cards: [], articles: [{}], classics: [] }) };
  };
  const listJobsForWorkflowRunAttempt = Symbol('jobs');
  const listForRepo = Symbol('issues');
  const github = {
    paginate: async fn => fn === listJobsForWorkflowRunAttempt
      ? [{ name: 'release', steps: [{ conclusion: 'failure', name: '回执缺失检查' }] }]
      : actions.length ? [{ title: '[日批失败] ' + day, number: 121 }] : [],
    rest: {
      actions: { listJobsForWorkflowRunAttempt }, repos: { getContent },
      issues: {
        listForRepo, create: async (o) => actions.push(['create', o]),
        createComment: async (o) => actions.push(['comment', o]),
      },
    },
  };
  const context = { repo: { owner: 'test', repo: 'test' }, runId: 100, serverUrl: 'https://github.com' };
  const fn = new AsyncFunction('github', 'context', 'core', 'process', 'fetch', script);
  const simulate = () => fn(github, context, { warning: assert.fail },
    { env: { RELEASE_DATE: day } }, async () => ({
      ok: true, json: async () => ({ cards: [], articles: [], classics: [] }),
    }));
  await simulate(); await simulate();
  assert.deepEqual(actions.map(a => a[0]), ['create', 'comment']);
  assert.equal(actions[0][1].title, '[日批失败] ' + day);
  assert.match(actions[0][1].body, /失败步骤：回执缺失检查[\s\S]*文件不存在[\s\S]*线上 counts：[^\n]+[\s\S]*主库 counts：[^\n]+/);
  assert.equal(actions[1][1].issue_number, 121);
});
