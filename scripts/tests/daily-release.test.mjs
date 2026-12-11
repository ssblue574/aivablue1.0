import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { plan, runContext, checkReceipt, summarize, observedProductionDeploys, pendingContent, MIN_PENDING } from '../daily-release.mjs';

const day = '2026-12-09';
const baseContext = { date: day, slot: 'cron-13', runId: '100', attempt: '1' };
const repo = new URL('../../', import.meta.url);
const yaml = await readFile(new URL('.github/workflows/daily-release.yml', repo), 'utf8');
const push = await readFile(new URL('scripts/daily-release-push.sh', repo), 'utf8');
const snapshot = ids => summarize({ cards: ids.map(id => ({ id })), articles: [], classics: [] });
const previous = { stage: 'plan', action: 'no-change', slot: 'cron-19', runId: '99', attempt: '1' };

async function runPlan({ runs = [], liveFails = false, same = false, ctx = baseContext, observedProduction = [], hookConfigured = true } = {}) {
  const receipt = { date: day, runs: [...runs], observedProduction };
  const localIds = ['x', ...Array.from({ length: MIN_PENDING }, (_, i) => `new-${i}`)];
  const local = snapshot(localIds);
  const live = same ? local : snapshot(['x']);
  const decision = await plan({
    ctx, getLocal: async () => local,
    getLive: async () => { if (liveFails) throw new Error('offline'); return live; },
    getReceipt: async () => receipt,
    save: async (date, actual) => { assert.equal(date, day); assert.equal(actual, receipt); },
    output: async () => {}, hookConfigured,
  });
  return { decision, receipt };
}

test('北京跨日按 +08；各 cron 和手动态正确落 slot', () => {
  const now = Date.parse('2026-12-08T19:00:00Z');
  const inputs = ['0 1 * * *', '0 3 * * *', '0 13 * * *', '0 19 * * *', ''];
  const got = inputs.map(RELEASE_SCHEDULE => runContext({ RELEASE_SCHEDULE }, now));
  assert.deepEqual(got.map(r => r.slot), ['cron-01', 'cron-03', 'cron-13', 'cron-19', 'manual']);
  assert.deepEqual(got.map(r => r.verifyOnly), [false, true, false, true, true]);
  assert.ok(got.every(r => r.date === day));
  assert.equal(runContext({ RELEASE_DATE: '2026-12-08' }, now).date, '2026-12-08');
  assert.throws(() => runContext({ RELEASE_DATE: '2026-02-30' }, now), /非法/);
});

test('历史 no-change 不关当天额度，21 点发现差异时要 trigger', async () => {
  const { decision, receipt } = await runPlan({ runs: [previous] });
  assert.equal(decision.action, 'trigger');
  assert.equal(receipt.runs.at(-1).stage, 'plan');
  assert.equal(receipt.runs.at(-1).slot, 'cron-13');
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

test('人工传 false 或废弃时段有差异时也不读写发布回执或请求钩子', async () => {
  const manual = runContext({ RELEASE_DATE: day, RELEASE_VERIFY_ONLY: 'false' });
  assert.equal(manual.verifyOnly, true);
  for (const slot of ['manual', 'cron-03', 'cron-19']) {
    const result = await plan({
      ctx: { ...baseContext, slot, verifyOnly: false },
      getLocal: async () => snapshot(['new']), getLive: async () => snapshot(['old']),
      getReceipt: async () => assert.fail('不可读取或改写生产回执'),
      save: async () => assert.fail('不可读取或改写生产回执'),
      output: async () => {}, hookConfigured: true,
    });
    assert.equal(result.action, 'verify-only');
    assert.equal(result.method, 'none');
    assert.equal(result.same, false);
  }
  assert.doesNotMatch(yaml, /inputs\.verify_only/);
  assert.match(yaml, /id: fire\n\s+if: github.event_name == 'schedule' && steps.plan.outputs.action == 'trigger'/);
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
  assert.deepEqual([...triggers.matchAll(/cron: '([^']+)'/g)].map(m => m[1]), ['0 1 * * *', '0 13 * * *']);
  assert.match(yaml, /commit_release_receipt "chore: 日批触发回执 [^\n]+\n\s*push_main_with_retry[\s\S]*curl --silent/);
  assert.match(yaml, /id: receipt_after\n\s+if: always\(\) && github.event_name == 'schedule'\n\s+run: node scripts\/daily-release.mjs --check-receipt/);
  assert.match(yaml, /alert:\n\s+needs: release\n\s+if: failure\(\) && github.event_name == 'schedule'/);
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

test('完整运行库比对识别同 ID 的正文、图片、价格与署名更新', () => {
  const base = {
    cards: [{ id: 'same-card', price: { value: 7 }, story: { chapters: [{ body: 'original' }] } }],
    articles: [{ id: 'same-article', image: '/old.webp', locales: { zh: { summary: 'before' } } }],
    classics: [{ id: 'same-classic', story: { body: 'original' }, specs: [{ value: 'before' }] }],
  };
  const expected = summarize(base);
  for (const change of [
    rt => { rt.cards[0].price.value = 8; },
    rt => { rt.cards[0].story.chapters[0].body = 'edited'; },
    rt => { rt.articles[0].image = '/new.webp'; },
    rt => { rt.articles[0].locales.zh.summary = 'edited'; },
    rt => { rt.classics[0].imageCredit = 'Author'; },
    rt => { rt.classics[0].story.body = 'edited'; },
    rt => { rt.classics[0].specs[0].value = 'after'; },
  ]) {
    const updated = structuredClone(base);
    change(updated);
    const actual = summarize(updated);
    assert.deepEqual(actual.counts, expected.counts);
    assert.notEqual(actual.fp, expected.fp);
  }
});

test('JSON 字段顺序和空白不会误触发；内容数组顺序变化会计入', () => {
  const before = { cards: [{ id: 'a', story: { title: 't', body: 'b' } }, { id: 'b' }], articles: [], classics: [] };
  const after = JSON.parse(' { "classics": [], "articles": [], "cards": [{"story": {"body":"b", "title":"t"}, "id":"a"}, {"id":"b"}]} ');
  assert.equal(summarize(before).fp, summarize(after).fp);
  after.cards.reverse();
  assert.notEqual(summarize(before).fp, summarize(after).fp);
});

test('日批对同一 ID 的实质变更贡献 1 条但不足门槛，完全相同无动作，已有触发不重复', async () => {
  const local = summarize({ cards: [{ id: 'same', image: '/new.webp' }], articles: [], classics: [] });
  const changed = summarize({ cards: [{ id: 'same', image: '/old.webp' }], articles: [], classics: [] });
  for (const [live, runs, expected] of [
    [changed, [], 'below-threshold'], [local, [], 'no-change'],
    [changed, [{ ...previous, action: 'trigger' }], 'already-ran'],
  ]) {
    const decision = await plan({
      ctx: baseContext, getLocal: async () => local, getLive: async () => live,
      getReceipt: async () => ({ date: day, runs: [...runs] }), save: async () => {},
      output: async () => {}, hookConfigured: true,
    });
    assert.equal(decision.action, expected);
  }
});

test('候选队列保留 06:00，06:37 只补缺，手动保存需显式选择', async () => {
  const queueYaml = await readFile(new URL('.github/workflows/queue-tick.yml', repo), 'utf8');
  assert.match(queueYaml, /0 22 \* \* \*[\s\S]*37 22 \* \* \*/);
  assert.match(queueYaml, /persist_today:[\s\S]*type: boolean\n        default: false/);
  assert.match(queueYaml, /PERSIST_QUEUE: \$\{\{ github\.event_name == 'schedule' \|\| inputs\.persist_today \}\}/);
  assert.match(queueYaml, /Save queue files \(no deploy\)\n        if: steps\.queue\.outputs\.needed == 'true' && env\.PERSIST_QUEUE == 'true' && github\.ref == format\('refs\/heads\/\{0\}', github\.event\.repository\.default_branch\)/);
  assert.match(queueYaml, /git add -- "data\/queue\/candidates\/\$DAY\.json" "data\/queue\/plan\/\$DAY-plan\.json"/);
  assert.match(queueYaml, /git commit -m ".+\[skip netlify\]"/);
  assert.doesNotMatch(queueYaml, /--force|NETLIFY_BUILD_HOOK/);
});

test('候选预检：两份文件齐全跳过；单份缺失补写；已有损坏拒绝覆盖', async () => {
  const queueYaml = await readFile(new URL('.github/workflows/queue-tick.yml', repo), 'utf8');
  const source = queueYaml.split(" <<'JS'\n")[1].split('\n          JS\n')[0].replace(/^ {10}/gm, '');
  const evaluate = new Function('existsSync', 'readFileSync', 'appendFileSync', 'process', source.replace(/^import .*\n/, ''));
  const candidates = 'data/queue/candidates/' + day + '.json';
  const plan = 'data/queue/plan/' + day + '-plan.json';
  const execute = (entries) => {
    const calls = [];
    evaluate(file => Object.hasOwn(entries, file), file => entries[file],
      (file, content) => calls.push([file, content]), { argv: ['', '', day], env: { GITHUB_OUTPUT: 'out' } });
    return calls;
  };
  assert.deepEqual(execute({ [candidates]: '[]', [plan]: JSON.stringify({ date: day }) }), [['out', 'needed=false\n']]);
  assert.deepEqual(execute({ [candidates]: '[]' }), [['out', 'needed=true\n']]);
  assert.deepEqual(execute({ [plan]: JSON.stringify({ date: day }) }), [['out', 'needed=true\n']]);
  assert.deepEqual(execute({}), [['out', 'needed=true\n']]);
  assert.throws(() => execute({ [candidates]: '{}' }), /not overwriting/);
  assert.throws(() => execute({ [plan]: '{"date":"1970-01-01"}' }), /not overwriting/);
});

const observed = { provider: 'netlify', deployId: 'a'.repeat(24), siteId: 'a8ccd269-2e61-4be2-8a8d-3de338985b56', commitRef: 'b'.repeat(40), context: 'production', state: 'ready', publishedAt: '2026-12-09T06:03:34.654Z' };

test('存在真实当日线上部署：不生成 trigger，且首次只核对也有有效回执', async () => {
  for (const liveFails of [false, true]) {
    const { decision, receipt } = await runPlan({ observedProduction: [observed], liveFails });
    assert.equal(decision.action, 'already-ran');
    assert.equal(decision.method, 'none');
    assert.deepEqual(receipt.runs.at(-1).observedDeployIds, [observed.deployId]);
    assert.ok(!receipt.runs.some((r) => r.action === 'trigger'));
    await checkReceipt({ ctx: baseContext, getReceipt: async () => receipt });
  }
});

test('昨天、预览、失败、其他站和伪造格式均不消费当日额度', async () => {
  for (const change of [{ publishedAt: '2026-12-08T15:59:59Z' }, { context: 'deploy-preview' }, { state: 'error' }, { siteId: 'other' }, { deployId: 'fake' }, { publishedAt: 'invalidZ' }]) {
    const { decision, receipt } = await runPlan({ observedProduction: [{ ...observed, ...change }] });
    assert.equal(decision.action, 'trigger');
    assert.equal(observedProductionDeploys(receipt, day).length, 0);
  }
});

test('经典配图工作流提交自托管图和运行库，不触发 Netlify', async () => {
  const classic = await readFile(new URL('.github/workflows/fix-classic-image.yml', repo), 'utf8');
  assert.match(classic, /if: github.ref == 'refs\/heads\/main'/);
  assert.doesNotMatch(classic, /git add -A|\bNETLIFY_BUILD_HOOK\b|入库即部署/);
  assert.match(classic, /git commit -m "[^\n]+\[skip netlify\]"/);
  assert.match(classic, /public\/editorial-runtime\.json/);
});


test('常规入箱只合并不直发，连拒收回执也不触发 Netlify', async () => {
  const inbox = await readFile(new URL('.github/workflows/merge-inbox.yml', repo), 'utf8');
  assert.doesNotMatch(inbox, /入库即部署|NETLIFY_BUILD_HOOK/);
  const commits = inbox.match(/^\s*git commit -m .*$/gm) ?? [];
  assert.equal(commits.length, 1);
  assert.match(commits[0], /\[skip netlify\]/);
  assert.match(inbox, /github.ref == 'refs\/heads\/main'/);
});


test('缺发布钩子且有变更时，缺失回执不占用每日发布机会', async () => {
  const { decision, receipt } = await runPlan({ hookConfigured: false });
  assert.equal(decision.action, 'hook-missing');
  assert.equal(decision.method, 'none');
  assert.equal(receipt.runs.filter(r => r.action === 'trigger').length, 0);
  const next = await runPlan({ runs: receipt.runs });
  assert.equal(next.decision.method, 'hook');
});

test('生产普通推送忽略构建，发布钩子拒绝时没有 Git 触发回退', async () => {
  const toml = await readFile(new URL('netlify.toml', repo), 'utf8');
  assert.match(toml, /^\[context\.production\]\s*\nignore\s*=\s*"exit 0"/m);
  assert.doesNotMatch(yaml, /push-fallback|git commit --allow-empty|curl[^\n]*--retry/);
  assert.match(yaml, /--record-fire hook-rejected[\s\S]*exit 1/);
  assert.match(yaml, /--record-fire dispatch-unknown[\s\S]*exit 1/);
});

test('待上线按记录实质变动去重：同一经典两份镜像只算一次，删除或排序不凑数', () => {
  const live = summarize({ cards: [{ id: 'z' }, { id: 'a' }, { id: 'c', story: 'old' }, { id: 'removed' }], articles: [], classics: [{ id: 'c', story: 'old' }] });
  const main = summarize({ cards: [{ id: 'a' }, { id: 'z' }, { id: 'c', story: 'new' }], articles: [{ id: 'n' }], classics: [{ id: 'c', story: 'new' }] });
  assert.equal(pendingContent(main, live), 2);
});

test('少于十条不占额度，十条才触发一次', async () => {
  for (const n of [MIN_PENDING - 1, MIN_PENDING, MIN_PENDING + 1]) {
    const receipt = { date: day, runs: [] };
    const result = await plan({ ctx: baseContext, getReceipt: async () => receipt,
      getLocal: async () => snapshot(Array.from({length: n}, (_, i) => 'id-' + i)),
      getLive: async () => snapshot([]), save: async () => {}, output: async () => {}, hookConfigured: true });
    assert.equal(result.pending, n);
    assert.equal(result.action, n < MIN_PENDING ? 'below-threshold' : 'trigger');
  }
});

test('09:00 确认上线后，21:00 可以发新的一批；同窗重跑或前次未确认则跳过', async () => {
  const trigger = { at: day + 'T09:02:00+08:00', slot: 'cron-01', runId: '99', attempt: '1', stage: 'plan', action: 'trigger' };
  const confirmation = { ...trigger, at: day + 'T09:05:00+08:00', stage: 'verify', action: 'live-confirmed', match: true };
  assert.equal((await runPlan({ runs: [trigger] })).decision.action, 'already-ran');
  assert.equal((await runPlan({ runs: [trigger, confirmation], ctx: { ...baseContext, slot: 'cron-01' } })).decision.action, 'already-ran');
  const deploy = { ...observed, publishedAt: day + 'T01:04:00Z' };
  assert.equal((await runPlan({ runs: [trigger, confirmation], observedProduction: [deploy] })).decision.action, 'trigger');
  const evening = { ...trigger, slot: 'cron-13', runId: '100' };
  assert.equal((await runPlan({ runs: [trigger, confirmation, evening] })).decision.action, 'already-ran');
  assert.equal((await runPlan({ runs: [trigger, confirmation], observedProduction: [deploy, { ...deploy, deployId: 'd'.repeat(24) }] })).decision.action, 'already-ran');
});
