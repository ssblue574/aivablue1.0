import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { plan, runContext, checkReceipt, summarize, observedProductionDeploys, confirmTrigger, pendingDelta, inWindow, slotState, queueDelay } from '../daily-release.mjs';

const day = '2026-12-09';
const baseContext = { date: day, slot: 'BJ-09', runId: '100', attempt: '1' };
const morning = Date.parse(day + 'T01:00:00Z');
const repo = new URL('../../', import.meta.url);
const yaml = await readFile(new URL('.github/workflows/daily-release.yml', repo), 'utf8');
const push = await readFile(new URL('scripts/daily-release-push.sh', repo), 'utf8');
const snapshot = ids => summarize({ cards: ids.map(id => ({ id, kind: 'classic' })), articles: [], classics: [] });
const previous = { stage: 'plan', action: 'no-change', slot: 'BJ-21', runId: '99', attempt: '1' };

const fired = (extra = {}) => ({ ...previous, stage: 'fire', action: 'hook', ...extra });

async function runPlan({ runs = [], liveFails = false, same = false, ctx = baseContext,
  observedProduction = [], items = 2, clock = morning, hookConfigured = true } = {}) {
  const receipt = { date: day, runs: [...runs], observedProduction };
  const local = snapshot(Array.from({ length: items }, (_, i) => 'c' + i));
  const live = same ? local : snapshot(['c0']);
  const decision = await plan({
    ctx, now: () => clock, getLocal: async () => local,
    getLive: async () => { if (liveFails) throw new Error('offline'); return live; },
    getReceipt: async () => receipt,
    save: async (date, actual) => { assert.equal(date, day); assert.equal(actual, receipt); },
    output: async () => {}, hookConfigured,
  });
  return { decision, receipt };
}

test('只有定时首轮、匹配当日北京时间 09 或 21 点才能发，旧时段与手动重跑仅核对', async () => {
  const env = { GITHUB_EVENT_NAME: 'schedule', GITHUB_RUN_ID: '1', GITHUB_RUN_ATTEMPT: '1',
    RELEASE_SCHEDULE: '0 1 * * *' };
  for (const [n, schedule] of [[0, env.RELEASE_SCHEDULE], [12, '0 13 * * *']]) {
    const start = morning + n * 3600000;
    const ctx = runContext({ ...env, RELEASE_SCHEDULE: schedule }, start);
    assert.equal(ctx.date, day);
    for (const [offset, valid] of [[-1, false], [0, true], [3599999, true], [3600000, false], [86400000, false]]) {
      const clock = start + offset;
      assert.equal(inWindow(ctx, clock), valid);
      assert.equal((await runPlan({ctx, clock, items: 11})).decision.action, valid ? 'trigger' : 'hold-window');
    }
  }
  for (const extra of [{ GITHUB_EVENT_NAME: 'workflow_dispatch' }, { GITHUB_RUN_ATTEMPT: '2' },
    { RELEASE_FORCE_PUBLISH: 'true' }, { RELEASE_SCHEDULE: '0 3 * * *' }, {RELEASE_SCHEDULE: ''}]) {
    const ctx = runContext({ ...env, ...extra }, morning);
    assert.equal((await runPlan({ctx, items: 11})).decision.action, 'verify-only');
  }
  assert.throws(() => runContext({ RELEASE_DATE: '2026-02-30' }), /非法/);
});

const identity = {full_name: 'team/repo'};
const signalEnv = { GITHUB_RUN_ID:'2', GITHUB_RUN_ATTEMPT:'1', GITHUB_EVENT_NAME:'workflow_run',
  GITHUB_REF:'refs/heads/main', GITHUB_REPOSITORY:identity.full_name };
const signal = { action:'completed', repository:identity, workflow_run:{name:'merge-inbox',id:45,
  status:'completed',conclusion:'success',head_branch:'main',head_repository:identity,repository:identity,
  run_attempt:1,path:'.github/workflows/merge-inbox.yml',event:'workflow_run',updated_at:day+'T01:01:09Z'} };

test('收稿首轮成功只提供北京时间同日同一窗口信号，沿用原门槛和二次校验', async () => {
  for (const [event,h] of [['workflow_run',1],['schedule',13]]) {
    const clock = morning+(h-1)*3600000+85000;
    const ctx = runContext(signalEnv,clock,{...signal,workflow_run:{...signal.workflow_run,event,
      updated_at:new Date(clock-10000).toISOString().replace('.000Z','Z')}});
    assert.equal(ctx.upstreamId,45);
    assert.equal(ctx.verifyOnly,false);
    assert.equal(ctx.slot, h===1?'BJ-09':'BJ-21');
    const {receipt,decision}=await runPlan({ctx,clock,items:11});
    assert.equal(decision.action,'trigger');
    assert.equal(receipt.runs.at(-1).upstreamId,45);
    await confirmTrigger({ctx,now:()=>clock,getReceipt:async()=>receipt,
      getLocal:async()=>snapshot(Array.from({length:11},(_,i)=>'c'+i)),getLive:async()=>snapshot(['c0'])});
    assert.equal((await runPlan({ctx,clock,items:10})).decision.action,'hold-thin');
    assert.equal((await runPlan({ctx,clock:clock+3600000,items:11})).decision.action,'hold-window');
    assert.equal((await runPlan({ctx,clock,items:15,runs:receipt.runs})).decision.action,'slot-used');
  }
});
test('临近整点的收稿只提前排队，按原窗口去重，越过窗口也不得补发', async () => {
  for (const offset of [0, 12 * 3600000]) {
    const start = morning + offset;
    const make = (at, now = at, env = signalEnv) => runContext(env, now, { ...signal,
      workflow_run: { ...signal.workflow_run, updated_at: new Date(at).toISOString().replace('.000Z','Z') } });
    assert.equal(make(start-2401000, start).verifyOnly, true);
    for (const lead of [2400000, 1800000, 1200000, 679000, 361000, 60000, 1000]) {
      const time = start - lead;
      const early = make(time);
      assert.equal(early.slot, offset ? 'BJ-21' : 'BJ-09');
      assert.equal(early.upstreamId, 45);
      assert.equal(queueDelay(early, time), lead);
      assert.equal(queueDelay(early, start-5), 5);
      assert.equal(queueDelay(early, start), 0);
      assert.equal((await runPlan({ctx:early, clock:start-1, items:11})).decision.action, 'hold-window');
      const ctx = make(time, start);
      const { receipt, decision } = await runPlan({ctx, clock:start, items:11});
      assert.equal(decision.action, 'trigger');
      const next = make(time, start+30000);
      assert.ok((await slotState({ctx:next, now:()=>start+30000, event:'workflow_run',
        getReceipt:async()=>receipt})).skip);
      assert.equal((await runPlan({ctx, clock:start, items:10})).decision.action, 'hold-thin');
      assert.equal((await runPlan({ctx, clock:start+3600000, items:11})).decision.action, 'hold-window');
      assert.equal(queueDelay(make(time,time,{...signalEnv,GITHUB_RUN_ATTEMPT:'2'}), time),0);
      assert.ok(make(time, start+86400000).verifyOnly);
    }
  }
  assert.equal(queueDelay(baseContext, morning-420000), 420000);
  assert.equal(queueDelay(baseContext, morning-420001), 0);
  assert.equal(queueDelay({...baseContext,verifyOnly:true}, morning-100), 0);
  for (const prefix of ['T00:2','T00:3','T12:2','T12:3','T00:4','T00:5','T12:4','T12:5']) {
    assert.ok(yaml.includes("contains(github.event.workflow_run.updated_at, '" + prefix + "')"));
  }
  assert.match(yaml, /--queue-until-slot[\s\S]*git pull --ff-only origin main[\s\S]*--slot-state[\s\S]*--plan/);
});

test('外仓、手动、重跑、未来、跨日与错误时段信号不可作为时钟', async () => {
  const now=morning+120000;
  for(const info of [{event:'push'},{event:'workflow_dispatch'},{run_attempt:2},{name:'merge'},
    {path:'.github/workflows/fake.yml'},{id:0},{conclusion:'failure'},{status:'queued'},
    {head_branch:'codex/aiva-drafts'},{head_repository:{full_name:'fork/repo'}},{repository:{full_name:'fork/repo'}},
    {updated_at:day+'T00:10:20Z'},{updated_at:day+'T01:11:00Z'},{updated_at:'2026-12-08T01:02:00Z'}]){
    const ctx=runContext(signalEnv,now,{...signal,workflow_run:{...signal.workflow_run,...info}});
    assert.equal(ctx.verifyOnly,true);
    await assert.rejects(slotState({ctx,event:'workflow_run'}),/无效/);
  }
  for(const env of [{GITHUB_RUN_ATTEMPT:'2'},{RELEASE_FORCE_PUBLISH:'true'},
    {GITHUB_REF:'refs/heads/fork'},{GITHUB_EVENT_NAME:'workflow_dispatch'},{RELEASE_SCHEDULE:'0 1 * * *'}]){
    assert.ok(runContext({...signalEnv,...env},now,signal).verifyOnly);
  }
});
test('每个时段仅一次有效决策，先到的不足十件也等下一窗口，越时和人工核对不占用',async()=>{
  const ctx = runContext(signalEnv,morning+120000,signal);
  const skip=async runs=>(await slotState({ctx,now:()=>morning+120000,getReceipt:async()=>({runs,date:day}),event:'workflow_run'})).skip;
  for(const opts of [{items:3},{same:true},{items:14},{items:11,hookConfigured:false},{liveFails:true}]){
    const {receipt}=await runPlan(opts);
    assert.equal(await skip(receipt.runs),true);
    assert.equal((await runPlan({ctx,clock:morning+120000,runs:receipt.runs,items:30})).decision.action,'slot-used');
  }
  assert.equal(await skip([{...previous,slot:'BJ-09',at:day+'T09:00:00+08:00',action:'hold-window'},
    {...previous,stage:'verify',slot:'BJ-09',at:day+'T09:00:00+08:00',action:'verify-only'}]),false);
});
test('发布演示和实价变更属于读者可见更新，复核日期不计新增',()=>{
  const item=fields=>summarize({cards:[{id:'a',...fields}],articles:[],classics:[]});
  const price={currency:'CNY',value:128,sourceUrl:'https://example.org/a'};
  const a=item({chinaPrice:price});
  assert.equal(pendingDelta(item({chinaPrice:{...price,checkedOn:day}}),a).total,0);
  for(const f of [{chinaPrice:{...price,value:129}},{video:{url:'https://example.org/demo'}},
    {purchaseLinks:[{url:'https://example.org/shop'}]},{smartFeature:'控制器按湿度改变送风'}]){
    assert.equal(pendingDelta(item({chinaPrice:price,...f}),a).total,1);
  }
});
test('满 10 个 ID 才发，未满、缺 Hook、线上不可读不发布', async () => {
  for (const [params, expected] of [[{items: 10},'hold-thin'],[{items: 11},'trigger'],
     [{items: 11,hookConfigured:false},'hold-no-hook'],[{items: 11, liveFails:true},'hold-unreadable']]) {
    const { decision } = await runPlan(params);
    assert.equal(decision.action, expected);
    assert.equal(decision.method, expected === 'trigger' ? 'hook' : 'none');
    assert.equal(decision.pendingItems, params.liveFails ? 'unknown' : params.items - 1);
  }
});

test('预留后中断或响应未知，本时段不可再次发布，跨时段前二次校验', async () => {
  const { receipt } = await runPlan({items: 11});
  const opts = {ctx: baseContext, getReceipt: async () => receipt,
    getLocal: async () => snapshot(Array.from({length:11},(_,i)=>'c'+i)),getLive:async()=>snapshot(['c0'])};
  await confirmTrigger({...opts, now: () => morning});
  await assert.rejects(confirmTrigger({...opts, now:()=>morning,
    getLive:async()=>snapshot(['other'])}),/线上版本已变化/);
  await assert.rejects(confirmTrigger({...opts, now:()=>morning,
    review:async()=>({checked:[],blocked:[{id:'changed'}]})}),/二次复核/);
  await assert.rejects(confirmTrigger({...opts, now: () => morning+3600000}), /禁止/);
  for (const runs of [receipt.runs, [fired({ slot:'BJ-09', action:'dispatch-unknown' })]]) {
    assert.equal((await runPlan({runs, items: 11})).decision.action, 'slot-used');
  }
  const observedProduction = [{...observed, publishedAt: new Date(morning).toISOString()}];
  assert.equal((await runPlan({observedProduction, items: 11})).decision.action, 'slot-used');
});

test('经典跨栏目只计一次，同 ID 的实质变更计入，删除、重排和入库日期不计', () => {
  const a = { id:'classic', name:'old' }, b = { ...a, name:'new' };
  const live = summarize({cards:[a,{id:'old'}, {id:'same'}], articles:[], classics:[a]});
  const main = summarize({cards:[{id:'same', admittedOn:day},b], articles:[{id:'story'}], classics:[b]});
  assert.deepEqual(pendingDelta(main, live), {per:{cards:0, articles:1, classics:1},total:2});
  assert.throws(() => snapshot(['']), /无 ID/);
});

test('当天发过一次后仍可发第二次；发满两次或发过但线上读不到都不再发', async () => {
  const once = [{ ...previous, action: 'trigger' }, fired()];
  const second = await runPlan({ runs: once, items: 11 });
  assert.equal(second.decision.action, 'trigger');
  assert.equal(second.decision.publishedToday, 1);
  assert.equal(second.decision.publishLimit, 2);

  const twice = [...once, { ...previous, action: 'trigger' }, fired({ runId: '101' })];
  for (const extra of [{ items: 11 }, { same: true }, { liveFails: true }]) {
    const { decision, receipt } = await runPlan({ runs: twice, ...extra });
    assert.equal(decision.action, 'budget-exhausted');
    assert.equal(decision.method, 'none');
    assert.equal(receipt.runs.at(-1).action, 'budget-exhausted');
    assert.equal(receipt.runs.filter(r => r.action === 'trigger').length, 2);
  }

  const blind = await runPlan({ runs: once, liveFails: true, items: 9 });
  assert.equal(blind.decision.action, 'hold-unreadable');
  assert.equal(blind.decision.method, 'none');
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
  assert.match(triggers, /0 1 \* \* \*[\s\S]*0 13 \* \* \*/);
  assert.match(yaml, /push_main_with_retry[\s\S]*--confirm-trigger[\s\S]*curl --silent/);
  assert.match(yaml, /commit_release_receipt "chore: 日批触发回执 [^\n]+\n\s*push_main_with_retry[\s\S]*curl --silent/);
  assert.match(yaml, /id: receipt_after\n\s+if: always\(\) && steps.slot.outputs.skip != 'true'\n\s+run: node scripts\/daily-release.mjs --check-receipt/);
  assert.match(triggers,/workflow_run:\s+workflows: \[merge-inbox, plan-daily, queue-tick\]\s+branches: \[main\]\s+types: \[completed\]/);
  assert.match(yaml,/github.event.workflow_run.head_repository.full_name == github.repository/);
  assert.match(yaml,/--slot-state[\s\S]*github.event_name == 'workflow_run' && github.run_attempt == 1 && steps.slot.outputs.skip == 'false'[\s\S]*steps.plan.outputs.action == 'trigger'/);
  assert.doesNotMatch(yaml,/ref:.*workflow_run/);
  assert.match(yaml, /alert:\n\s+needs: release\n\s+if: failure\(\)/);
});

test('git push helper 第三次成功、三次失败；冲突会 abort，不强推', () => {
  const exec = (limit, rebaseOk) => execFileSync(process.env.AIVA_TEST_BASH || 'bash', ['-c', push + '\n' + [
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

test('仅一条图片修订不发，完全相同不发，额度用完不发', async () => {
  const local = summarize({ cards: [{ id: 'same', image: '/new.webp' }], articles: [], classics: [] });
  const changed = summarize({ cards: [{ id: 'same', image: '/old.webp' }], articles: [], classics: [] });
  for (const [live, runs, expected] of [
    [changed, [], 'hold-thin'], [local, [], 'no-change'],
    [changed, [{ ...previous, action: 'trigger' }, fired(), fired({ runId: '101' })], 'budget-exhausted'],
  ]) {
    const decision = await plan({
      ctx: baseContext, now: () => morning, getLocal: async () => local, getLive: async () => live,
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
  const empty = JSON.stringify({ date: day, selected: [] });
  const full = JSON.stringify({ date: day, selected: [{id: 'a'}] });
  assert.deepEqual(execute({ [candidates]: '[{"id":"a"}]', [plan]: full }), [['out', 'needed=false\n']]);
  assert.deepEqual(execute({ [candidates]: '[{"id":"a"}]', [plan]: empty }), [['out', 'needed=true\n']]);
  assert.deepEqual(execute({ [candidates]: '[]', [plan]: full }), [['out', 'needed=true\n']]);
  assert.deepEqual(execute({ [candidates]: '[]', [plan]: empty }), [['out', 'needed=true\n']]);
  assert.deepEqual(execute({ [candidates]: '[]' }), [['out', 'needed=true\n']]);
  assert.deepEqual(execute({ [plan]: full }), [['out', 'needed=true\n']]);
  assert.throws(() => execute({ [plan]: JSON.stringify({ date: day }) }), /not overwriting/);
  assert.deepEqual(execute({}), [['out', 'needed=true\n']]);
  assert.throws(() => execute({ [candidates]: '{}' }), /not overwriting/);
  assert.throws(() => execute({ [plan]: '{"date":"1970-01-01"}' }), /not overwriting/);
});

const observed = { provider: 'netlify', deployId: 'a'.repeat(24), siteId: 'a8ccd269-2e61-4be2-8a8d-3de338985b56', commitRef: 'b'.repeat(40), context: 'production', state: 'ready', publishedAt: '2026-12-09T06:03:34.654Z' };

test('真实当日线上部署计入当日额度，只核对也有有效回执', async () => {
  for (const liveFails of [false, true]) {
    const { decision, receipt } = await runPlan({ observedProduction: [observed], liveFails });
    assert.equal(decision.publishedToday, 1);
    assert.equal(decision.publishLimit, 2);
    assert.equal(decision.method, 'none');
    assert.deepEqual(receipt.runs.at(-1).observedDeployIds, [observed.deployId]);
    assert.ok(!receipt.runs.some((r) => r.action === 'trigger'));
    await checkReceipt({ ctx: baseContext, getReceipt: async () => receipt });
  }
});

test('昨天、预览、失败、其他站和伪造格式均不消费当日额度', async () => {
  for (const change of [{ publishedAt: '2026-12-08T15:59:59Z' }, { context: 'deploy-preview' }, { state: 'error' }, { siteId: 'other' }, { deployId: 'fake' }, { publishedAt: 'invalidZ' }]) {
    const { decision, receipt } = await runPlan({ observedProduction: [{ ...observed, ...change }], items: 11 });
    assert.equal(decision.action, 'trigger');
    assert.equal(decision.publishedToday, 0);
    assert.equal(observedProductionDeploys(receipt, day).length, 0);
  }
});

test('工作流没有手动强发和推送绕行入口，定时首轮和可信自动时钟共用同一 Hook', () => {
  assert.doesNotMatch(yaml, /\[publish\]|--allow-empty|force_publish|RELEASE_FORCE_PUBLISH|push-fallback/);
  assert.match(yaml, /github.event_name == 'schedule' && github.run_attempt == 1/);
  assert.match(yaml, /--record-fire dispatch-unknown/);
  assert.equal((yaml.match(/-X POST/g) || []).length, 1);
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

test('提前执行共用原时段预留，正常及迟到的原时段任务不再检查，手动和其他时段无影响', async () => {
  const entry = { ...previous, action: 'trigger', at: day+'T16:00:00+08:00',
    rescheduledFrom: day+'T21:00:00+08:00' };
  const check = async (hour, overrides = {}, record = entry) => (await slotState({
    ctx: { date: day, slot: 'BJ-21', verifyOnly: false, ...overrides },
    event: 'schedule', now: () => Date.parse(day+'T'+hour+':30:00+08:00'),
    getReceipt: async () => ({ date: day, runs: [record] }),
  })).skip;
  assert.equal(await check('21'), true);
  assert.equal(await check('22'), true);
  assert.equal(await check('22', { verifyOnly: true }), false);
  assert.equal(await check('22', { slot: 'BJ-09' }), false);
  assert.equal(await check('22', {}, { ...entry, action: 'hold-window' }), false);
  assert.equal(await check('22', {}, { ...entry, rescheduledFrom: undefined }), false);
});

test('定时计划仅提供同一窗口的时钟，迟到的晚班不得转为次日晨班', async () => {
  for (const name of ['queue-tick','plan-daily']) {
    const at = morning - 35 * 60000;
    const make = (now, overrides={}) => runContext(signalEnv,now,{...signal,workflow_run:{
      ...signal.workflow_run, name, path:'.github/workflows/'+name+'.yml', event:'schedule',
      updated_at:new Date(at).toISOString().replace('.000Z','Z'), ...overrides
    }});
    const ctx = make(at);
    assert.equal(queueDelay(ctx,at),35*60000);
    assert.equal(inWindow(ctx,at),false);
    assert.equal(inWindow(ctx,morning),true);
    assert.equal(inWindow(ctx,morning+3600000),false);
    for (const bad of [{event:'workflow_run'},{path:signal.workflow_run.path},{run_attempt:2},
      {event:'workflow_dispatch'},{conclusion:'failure'},{head_branch:'test'}])
      assert.ok(make(at,bad).verifyOnly);
    assert.ok(make(morning,{updated_at:'2026-12-08T13:05:00Z'}).verifyOnly);
    const receipt=(await runPlan({ctx,clock:morning,items:11})).receipt;
    assert.ok((await slotState({ctx:baseContext,now:()=>morning+1000,getReceipt:async()=>receipt})).skip);
  }
});
