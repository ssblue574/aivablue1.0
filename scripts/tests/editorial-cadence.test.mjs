import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dueWindow,evidenceVersion} from '../editorial-cadence.mjs';

const time=t=>Date.parse('2026-12-15T'+t+':00+08:00');
const scan=t=>({day:'2026-12-15',checkedAt:new Date(time(t)).toISOString(),parsed:81,publisher:6,index:42});
const reserve=t=>({day:'2026-12-16',checkedAt:new Date(time(t)).toISOString(),counts:{},hashes:{}});

test('抓取只有一次有效结果时去重，旧记录、失败、未来记录不会挡补跑',()=>{
  assert.equal(dueWindow('scan',time('00:02')).run,false);
  const t=time('10:03');
  assert.equal(dueWindow('scan',t,scan('08:08')).run,true);
  assert.equal(dueWindow('scan',t,scan('10:03'),'schedule').run,false);
  assert.equal(dueWindow('scan',t,scan('11:23')).run,true);
  assert.equal(dueWindow('scan',t,{...scan('10:03'),parsed:0,publisher:0,index:0}).run,true);
  assert.equal(dueWindow('scan',t,{day:'2026-12-15'}).run,true);
  assert.equal(dueWindow('scan',t,scan('10:03'),'push').run,true);
  assert.equal(dueWindow('scan',t,scan('10:03'),'workflow_dispatch').run,true);
  assert.throws(()=>dueWindow('x',t));
});

test('预演按北京时间的六个窗口补到当下，次日和旧日结果相互隔离',()=>{
  assert.equal(dueWindow('reserve',time('08:25')).run,false);
  for(const slot of ['08:26','12:26','16:26','18:26','20:08','23:19']){
    const now=time(slot),result=dueWindow('reserve',now);
    assert.deepEqual(result,{kind:'reserve',target:'2026-12-16',start:new Date(now).toISOString(),run:true});
    assert.equal(dueWindow('reserve',now,reserve(slot),'schedule').run,false);
    assert.equal(dueWindow('reserve',now,{...reserve(slot),day:'2026-12-15'}).run,true);
  }
  assert.equal(dueWindow('reserve',time('12:28'),reserve('12:15')).run,false);
  assert.equal(dueWindow('reserve',time('13:10'),reserve('12:15')).run,true);
  assert.equal(dueWindow('reserve',time('23:45'),reserve('08:26')).run,true);
  assert.equal(dueWindow('reserve',time('23:45')+86400000,reserve('23:22')).target,'2026-12-17');
});

test('被并发任务替代的新版检查可补跑，普通入库不会按仓库提交号重跑',async()=>{
  for(const kind of ['scan','reserve']){
    const v=await evidenceVersion(kind);
    assert.match(v,/^[a-f0-9]{64}$/);
    const last=(kind==='scan'?scan:reserve)('20:56');
    assert.ok(dueWindow(kind,time('21:01'),last,'workflow_run',v).run);
    assert.ok(!dueWindow(kind,time('21:01'),{...last,evidenceVersion:v},'workflow_run',v).run);
  }
});
test('有新稿对应实缺且上次检查满九十分钟才提前重审，失败件和已跳过件不重复',()=>{
  const last={...reserve('20:55'),hashes:{'a-1':'hash'},skipped:[{file:'a-2.json'}],
    counts:{product:{passed:0},intel:{passed:10}},evidenceVersion:'now'};
  const check=(t,file='a-3.json',channel='product',reason='workflow_run')=>
    dueWindow('reserve',time(t),last,reason,'now',[{file,channel,target:10}]).run;
  assert.equal(check('22:24'),false);
  assert.equal(check('22:25'),true);
  assert.equal(check('22:26','a-1.json'),false);
  assert.equal(check('22:26','a-2.json'),false);
  assert.equal(check('22:26','a-3.json','intel'),false);
  assert.equal(check('22:26','../outside.json'),false);
  assert.equal(check('22:26','a-3.json','product','schedule'),false);
});
test('两个既有工作流只信主库成功的自动收稿信号，保留原排期和隔离写入范围',()=>{
  for(const name of ['global-scan','reserve-check']){
    const y=readFileSync(new URL('../../.github/workflows/'+name+'.yml',import.meta.url),'utf8');
    assert.match(y,/workflow_run:\n    workflows: \[merge-inbox\]/);
    for(const guard of ["conclusion == 'success'","head_repository.full_name == github.repository",
      "head_branch == 'main'","run_attempt == 1","event == 'schedule'","event == 'workflow_run'",
      "path == '.github/workflows/merge-inbox.yml'"])assert.ok(y.includes(guard),guard);
    assert.equal((y.match(/- cron:/g)||[]).length,name==='global-scan'?1:3);
    assert.match(y,/ref: main/);
    assert.doesNotMatch(y,/download-artifact|upload-artifact|netlify deploy|gh workflow run|git push --force/i);
    const tasks=y.split('id: cadence')[1].split('\n      - ').slice(1);
    assert.ok(tasks.length>=3&&tasks.every(task=>task.includes("if: steps.cadence.outputs.run == 'true'")));
    assert.ok(y.includes('git add -- data/queue/'+(name==='global-scan'?'global':'rehearsals')));
  }
});
