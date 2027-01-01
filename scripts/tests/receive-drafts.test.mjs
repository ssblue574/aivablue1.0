import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { receive, checkMediaCorrection } from '../receive-drafts.mjs';

const day = '2026-12-13', yesterday = '2026-12-12', tomorrow = '2026-12-14';
const upstream = 'refs/remotes/origin/codex/aiva-drafts';
const runtime = 'copy-of-hardwaremind-ai---global-decision-platform (3)/public/editorial-runtime.json';

function draft(id, extra = {}) {
  const url = extra.sourceUrl ?? 'https://research.example.org/' + id;
  return {
    id, channel: 'intel', line: '资讯', kind: 'headline', title: '光学实验室的仪器测量记录 ' + id,
    lead: '实验室公布测量数据。', content: '正文'.repeat(260), insight: '需要继续验证。',
    occurredAt: day, source: '实验室', sourceUrl: url,
    verifiedSources: [url, 'https://news.example.net/' + id],
    imageStatus: 'real', imageSourceUrl: 'https://research.example.org/images/' + id + '.jpg',
    imageLicenseUrl: 'https://research.example.org/media-terms', imageCredit: '实验室，供新闻报道使用',
    ...extra,
  };
}

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'aiva-receive-'));
  t.after(async () => {
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    assert.match(path.basename(root), /^aiva-receive-[a-zA-Z0-9]+$/);
    await fs.rm(root, { recursive: true, force: true, maxRetries: 3 });
  });
  // Only populate this throwaway repository's object database. There is no remote.
  const git = (...args) => execFileSync('git', [
    '-c', 'core.autocrlf=false', '-c', 'user.name=Test', '-c', 'user.email=test@example.org',
    '-c', 'commit.gpgSign=false', ...args,
  ], { cwd: root, windowsHide: true, encoding: 'utf8' }).trim();
  git('init', '--quiet', '--object-format=sha1');
  const write = async (file, value) => {
    const dest = path.join(root, file);
    const raw = Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value, null, 2) + '\r\n');
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, raw);
    return raw;
  };
  await write('data/config/capacity.json', { limits: { maxAgeDays: { intel: 3 } } });
  await write(runtime, { cards: [], articles: [], classics: [] });
  const submit = (value, date = day, id = value.id) => write('submissions/' + date + '/' + id + '.json', value);
  const commit = () => {
    git('add', '--', 'submissions');
    const ref = git('commit-tree', git('write-tree'), '-m', 'Local submission');
    git('update-ref', upstream, ref);
    return ref;
  };
  const read = (group, id, date) => fs.readFile(path.join(root, 'data/queue', group, date, id + '.json'));
  const receipt = async (id, date = day) => JSON.parse(await read('receipts', id, date));
  const reserve = (id, date = day) => read('reserve', id, date);
  const run = () => receive({ root, day, required: true });
  return { root, write, submit, commit, reserve, receipt, run };
}

const oldImage='https://original.fixture.org/media/old';
const newImage='https://prtimes.jp/main/html/rd/p/000000100.000143567.html';
const instrument={id:'gauge-cn',name:'ACME X 智能潜水电脑',category:'智能潜水电脑',
  smartFeature:'深度传感器自动跟踪水深并保存潜水记录',kind:'product',line:'海外品牌',channel:'product',
  price:{value:2500,currency:'CNY'},imageLicenseUrl:oldImage,imageCredit:'原始图片',
  sourceUrl:'https://official.fixture.org/product/acme-x',imageSourceUrl:'https://original.fixture.org/image.jpg',
  verifiedSources:['https://official.fixture.org/product/acme-x','https://official.fixture.org/news/acme',
    'https://fixture.net/news/acme',oldImage]};
const correction={...instrument,imageSourceUrl:'https://prcdn.freetls.fastly.net/release_image/143567/100/100.jpg',
  imageLicenseUrl:'https://prtimes.jp/main/html/kiyaku',imageCredit:'署名新闻图',
  verifiedSources:[...instrument.verifiedSources.slice(0,-1),newImage]};
test('认证渠道修复仅允许未变原始文件通过一次预检，保留退件和暂缓，不可伪造通过',async t=>{
  const {submit,commit,write,run,receipt}=await fixture(t);
  const url='https://coros.com/cn/vertix4',shop='https://detail.youzan.com/show/goods?alias=abcdefgh123456';
  const ids=['store-cn','held-cn','old-cn','edited-cn','blocked-cn','wrong-cn'];
  for(const id of ids){
    const x={id,channel:'product',brand:'COROS',brandCountry:'CN',model:'VERTIX 4',market:'中国大陆',
      priceSourceUrl:shop,sourceUrl:url,smartSourceUrl:url,chinaPrice:{sourceUrl:shop,value:1,currency:'CNY'},
      purchaseLinks:[{url:shop,market:'中国大陆'}],price:{currency:'CNY',value:1}};
    if(id==='wrong-cn')x.brand='other';
    const raw=await submit(x);
    const blob=createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex');
    await write('data/queue/receipts/'+day+'/'+id+'.json',{id,requested:day,status:'blocked',preflightVersion:2,blob,
      reason:id==='blocked-cn'?'无图权':'priceSourceUrl：需与厂商主来源同站的 HTTPS 官方价页'});
    if(id==='edited-cn')await submit({...x,title:'变化'});
  }
  await write('data/inbox/rejected/old-cn.json',{id:'old-cn'});
  await write('data/review/holds/example.json',{items:[{id:'held-cn'}]});
  commit();
  assert.deepEqual((await run()).queued,[]);
  const checked=await receipt('rechecks/store-cn');
  assert.equal(checked.previous.blob,(await receipt('store-cn')).blob);
  assert.equal(checked.status,'blocked');
  for(const id of ids.slice(1))await assert.rejects(receipt('rechecks/'+id),{code:'ENOENT'});
  await run();assert.deepEqual(await receipt('rechecks/store-cn'),checked);
});

test('同 ID 媒体更正只允许更换图证，不允许变更正文、价格、身份或混用其他稿件图片',()=>{
  checkMediaCorrection(instrument,correction);
  for(const f of [{channel:'classic'},{name:'其它'},{id:'other'},{approved:true},{story:{}},
    {price:{value:2000,currency:'CNY'}},{verifiedSources:correction.verifiedSources.slice(1)},
    {imageSourceUrl:correction.imageSourceUrl.replace('/100/','/101/')},{imageLicenseUrl:newImage}])
    assert.throws(()=>checkMediaCorrection(instrument,{...correction,...f}));
});
test('补图也要完整预检，保留原始 SHA；暂缓、已退件、归档和改动原稿一律不得重进',async t=>{
  const {submit,commit,write,run,receipt}=await fixture(t);
  const ids=['test-cn','held-cn','old-cn','changed-cn','done-cn'];
  for(const id of ids){
    const raw=await submit({...instrument,id});
    const blob=createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex');
    await write('data/queue/receipts/'+day+'/'+id+'.json',{id,requested:day,status:'blocked',preflightVersion:2,blob,
      reason:'常见消费品不自动发布，请复核选题'});
    await submit({...correction,id},day,id+'--media-'+blob);
    if(id==='changed-cn')await submit({...instrument,id,name:'原件变了'});
  }
  await write('data/inbox/rejected/old-cn.json',{id:'old-cn'});
  await write('data/inbox/done/done-cn.json',{id:'done-cn'});
  await write('data/review/holds/example.json',{items:[{id:'held-cn'}]});
  commit();
  const result=await run();
  assert.deepEqual(result.queued,[]);
  const checked=await receipt('rechecks/test-cn');
  assert.equal(checked.previous.blob,(await receipt('test-cn')).blob);
  assert.equal(checked.status,'blocked'); // No article or price proof in this sample.
  for(const id of ids.slice(1))await assert.rejects(receipt('rechecks/'+id),{code:'ENOENT'});
  await run();assert.deepEqual(await receipt('rechecks/test-cn'),checked);
});

test('演示预检修复仅复核原字节一次，保留原回执，正式退件和变更原稿均不重投', async t=>{
  const {submit,commit,write,run,reserve,receipt}=await fixture(t);
  const raw={};
  const demo=id=>({...draft(id),channel:'flash',kind:'flash',coverMode:'runner',title:'设备控制软件演示',lead:'开发者公开了四段软件操作演示。',launch:true,eventName:'软件演示',eventSourceUrl:draft(id).sourceUrl});
  const ids=['demo-safe','demo-rejected','demo-changed','demo-future','demo-other'];
  for(const id of ids)raw[id]=await submit({...demo(id),...(id==='demo-future'?{occurredAt:tomorrow}:{})});
  const ref=commit();
  const reason='快讯仅限已发生的技术发布会或演示';
  for(const id of ids)await write('data/queue/receipts/'+day+'/'+id+'.json',{
    id,status:'blocked',requested:day,date:day,ref,reason:id==='demo-other'?'其它退回':reason,
    blob:createHash('sha1').update('blob '+raw[id].length+'\0').update(raw[id]).digest('hex')});
  await write('data/inbox/rejected/demo-rejected.json',demo('demo-rejected'));
  await submit({...demo('demo-changed'),title:'新软件公开演示'});
  commit();
  const got=await run();
  assert.deepEqual(got.queued,['demo-safe'],JSON.stringify(got));
  assert.deepEqual(await reserve('demo-safe'),raw['demo-safe']);
  assert.equal((await receipt('demo-safe')).status,'blocked');
  assert.equal((await receipt('rechecks/demo-safe')).status,'queued');
  assert.equal((await receipt('rechecks/demo-future')).status,'blocked');
  assert.equal((await run()).queued.length,0);
  for(const id of ids.slice(1))await assert.rejects(reserve(id),{code:'ENOENT'});
});
test('带版本的实例演示只重检一次，不能以不同版本或重复申请代替',async t=>{
  const {submit,commit,write,run,reserve,receipt}=await fixture(t);
  await write('data/config/capacity.json',{editorialPolicy:{activeFrom:day},limits:{maxAgeDays:{flash:2}}});
  const original=new Map();
  for(const id of ['proof-v2','proof-v3','proof-v4','proof-mismatch']){
    const url='https://github.com/example/'+id+'/releases/tag/v0.4.0';
    const doc='https://raw.githubusercontent.com/example/'+id+'/'+'b'.repeat(40)+'/README.md';
    original.set(id,await submit(draft(id,{channel:'flash',kind:'flash',launch:true,coverMode:'runner',
      title:'开发者演示跨会话用量核对 '+id,sourceUrl:url,eventSourceUrl:url,verifiedSources:[url,doc],
      lead:'开发者发布 Example v0.4.0，用两段模拟的会话演示如何继续统计用量。',
      eventName:'Example '+(id==='proof-mismatch'?'v0.4.1':'v0.4.0')+' 核对软件公开演示'})));
  }
  const ref=commit();
  for(const [id,raw] of original)await write('data/queue/receipts/'+day+'/'+id+'.json',
    {id,status:'blocked',requested:day,date:day,ref,reason:'快讯仅限已发生的技术发布会或演示',
     preflightVersion:Number(id.at(-1))||2,blob:createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex')});
  const result=await run();
  assert.deepEqual(result.queued,['proof-v2','proof-v3'],JSON.stringify(result));
  for(const id of result.queued){
    assert.deepEqual(await reserve(id),original.get(id));
    assert.equal((await receipt('rechecks/'+id)).preflightVersion,4);
  }
  assert.deepEqual((await run()).queued,[]);
});
test('只复核旧标题规则误拦的同字节交互演示，原退件、暂缓及已改动的稿件不动', async t=>{
  const {submit,commit,write,run,reserve,receipt}=await fixture(t);
  const ids=['proof-ready','proof-rejected','proof-edited','proof-preview','proof-current','proof-other'];
  await write('data/config/capacity.json',{editorialPolicy:{activeFrom:day},limits:{maxAgeDays:{flash:2}}});
  const input=id=>draft(id,{channel:'flash',kind:'flash',coverMode:'runner',launch:true,
    title:'核对一批表格时如何保留原值 '+id,
    lead:id==='proof-preview'?'开发者将发布离线交互演示。':'开发者公开了表格软件的离线交互演示。',
    eventName:'表格软件公开演示',eventSourceUrl:draft(id).sourceUrl});
  const original=new Map();
  for(const id of ids)original.set(id,await submit(input(id),yesterday));
  const ref=commit();
  for(const id of ids){
    const raw=original.get(id);
    await write('data/queue/receipts/'+yesterday+'/'+id+'.json',{id,status:'blocked',requested:yesterday,
      date:yesterday,ref,reason:id==='proof-other'?'其它退回':'快讯仅限已发生的技术发布会或演示',
      preflightVersion:id==='proof-current'?3:2,blob:createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex')});
  }
  await write('data/inbox/rejected/proof-rejected.json',input('proof-rejected'));
  await submit({...input('proof-edited'),title:'改过的标题'},yesterday);
  commit();
  const result=await run();
  assert.deepEqual(result.queued,['proof-ready'],JSON.stringify(result));
  assert.deepEqual(await reserve('proof-ready'),original.get('proof-ready'));
  const old=await receipt('proof-ready',yesterday),fresh=await receipt('rechecks/proof-ready',yesterday);
  assert.equal(old.status,'blocked');
  assert.equal(fresh.blob,old.blob);
  assert.equal(fresh.preflightVersion,4);
  assert.equal(fresh.date,day);
  for(const id of ids.slice(1))await assert.rejects(receipt('rechecks/'+id,yesterday),{code:'ENOENT'});
  assert.deepEqual((await run()).queued,[]);
});
test('没有投稿分支时，例行轮询空跑，指定收稿则报告缺失', async t => {
  const { root, run } = await fixture(t);
  assert.deepEqual(await receive({ root, day }), { day, queued: [], blocked: [], unchanged: 0 });
  await assert.rejects(run, /投稿分支/);
});

test('读取提交中的原始字节，重复收稿幂等，修改已登记的原稿不能覆盖', async t => {
  const { submit, commit, reserve, receipt, run } = await fixture(t);
  const raw = await submit(draft('first'));
  const ref = commit();
  // The working copy already differs. Only the committed blob may enter the reserve.
  await submit(draft('first', { insight: '尚未提交的改动' }));
  assert.deepEqual(await run(), { day, queued: ['first'], blocked: [], unchanged: 0 });
  assert.deepEqual(await reserve('first'), raw);
  const record = await receipt('first');
  assert.equal(record.status, 'queued');
  assert.equal(record.ref, ref);
  assert.equal(record.blob, createHash('sha1').update('blob ' + raw.length + '\0').update(raw).digest('hex'));
  assert.deepEqual(await run(), { day, queued: [], blocked: [], unchanged: 1 });
  commit();
  const next = await run();
  assert.deepEqual(next.queued, []);
  assert.equal(next.blocked[0].id, 'first');
  assert.match(next.blocked[0].reason, /覆盖/);
  assert.deepEqual(await reserve('first'), raw);
  assert.deepEqual(await receipt('first'), record);
});

test('昨日补收按今天重新判断时效，明日可预存，窗外文件忽略，未来事件拒收', async t => {
  const { submit, commit, reserve, receipt, run } = await fixture(t);
  const late = await submit(draft('late', { occurredAt: '2026-12-10' }), yesterday);
  const early = await submit(draft('early'), tomorrow);
  await submit(draft('expired', { occurredAt: '2026-12-09' }), yesterday);
  await submit(draft('will-expire', { occurredAt: '2026-12-10' }), tomorrow);
  await submit(draft('future', { occurredAt: tomorrow }), tomorrow);
  await submit(draft('past'), '2026-12-11');
  await submit(draft('later'), '2026-12-15');
  commit();
  const result = await run();
  assert.deepEqual(result.queued, ['late', 'early']);
  assert.deepEqual(result.blocked.map(x => x.id).sort(), ['expired', 'future', 'will-expire']);
  assert.deepEqual(await reserve('late'), late);
  assert.equal((await receipt('late', yesterday)).date, day);
  assert.deepEqual(await reserve('early', tomorrow), early);
  assert.match((await receipt('expired', yesterday)).reason, /时间窗/);
  assert.match((await receipt('future', tomorrow)).reason, /尚未发生/);
  await assert.rejects(receipt('later', '2026-12-15'), { code: 'ENOENT' });
});

test('坏 JSON、错名、超限、审批和豁免字段独立拒收，不影响后续好稿', async t => {
  const { submit, commit, reserve, receipt, run } = await fixture(t);
  await submit(Buffer.from('{bad'), day, 'broken');
  await submit(draft('another'), day, 'mismatch');
  await submit(Buffer.alloc(98305, 32), day, 'oversize');
  await submit(draft('approved', { approvedBy: 'forbidden' }));
  await submit(draft('exempt', { singleSourceOk: true }));
  await submit(draft('graded', { grade: 'A' }));
  const raw = await submit(draft('valid'));
  commit();
  const result = await run();
  assert.deepEqual(result.queued, ['valid']);
  assert.deepEqual(await reserve('valid'), raw);
  assert.deepEqual(result.blocked.map(x => x.id).sort(), ['approved', 'broken', 'exempt', 'graded', 'mismatch', 'oversize']);
  for (const { id, reason } of result.blocked) {
    assert.ok(reason);
    assert.equal((await receipt(id)).status, 'blocked');
    await assert.rejects(reserve(id), { code: 'ENOENT' });
  }
  assert.deepEqual(await run(), { day, queued: [], blocked: [], unchanged: 7 });
});

test('对运行库、退件、暂缓、库存及本批按 ID、规范化来源和图源去重', async t => {
  const { write, submit, commit, run } = await fixture(t);
  const old = draft('published'), saved = draft('saved'), first = draft('alpha');
  await write(runtime, { cards: [], articles: [old], classics: [] });
  await write('data/inbox/rejected/rejected.json', draft('rejected'));
  await write('data/review/holds/hold.json', { items: [{ id: 'held' }] });
  await write('data/queue/reserve/' + tomorrow + '/saved.json', saved);
  for (const id of ['published', 'rejected', 'held']) await submit(draft(id));
  await submit(draft('same-source', { sourceUrl: old.sourceUrl + '?utm_source=test#summary' }));
  await submit(draft('same-image', { imageSourceUrl: saved.imageSourceUrl + '?width=600&quality=70' }));
  await submit(first);
  await submit(draft('batch-source', { sourceUrl: first.sourceUrl + '/' }));
  await submit(draft('batch-image', { imageSourceUrl: first.imageSourceUrl + '?v=2' }));
  commit();
  const result = await run();
  assert.deepEqual(result.queued, ['alpha']);
  assert.deepEqual(result.blocked.map(x => x.id).sort(),
    ['batch-image', 'batch-source', 'held', 'published', 'rejected', 'same-image', 'same-source']);
});
