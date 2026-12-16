import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { makeProof, recordProduct, reviewProducts, isolateOwnerHolds } from '../product-release.mjs';
import { plan, summarize } from '../daily-release.mjs';

const day = '2026-12-13';
const imageBlob = card => createHash('sha1').update('webp-' + card.id).digest('hex');

// A complete synthetic product in the same shape as the archived runner drafts.
// Keep test evidence local. None of these URLs should be probed at release time.
function product(n = 1) {
  const id = 'kenko-kz-dl' + (134 + n) + '-jp';
  const model = 'KZ-DL' + (134 + n);
  const sourceUrl = 'https://www.kenko-tokina.co.jp/imaging/camera/digitaltool/' + id + '.html';
  const press = 'https://prtimes.jp/main/html/rd/p/' + (1593 + n).toString().padStart(9, '0') + '.000008859.html';
  const card = {
    id, kind: 'product', channel: 'intel', line: '海外品牌', admittedOn: day,
    brand: 'Kenko', brandCountry: 'JP', brandOriginUrl: 'https://www.kenko-tokina.co.jp/about/corporate-overview.html',
    market: '日本', state: '在售', name: '肯高 ' + model + ' 便携数码放大镜', model,
    category: '便携检查工具', source: 'Kenko Tokina 日本官网', sourceUrl,
    occurredAt: '2026-12-07', marketDate: { field: 'announcedDate', value: '2026-12-07', sourceUrl: press },
    price: { value: 10340, currency: 'JPY', type: '日本官网含税价' }, priceSourceUrl: sourceUrl,
    image: '/images/cards/' + id + '.webp', imageStatus: 'real',
    imageSourceUrl: 'https://prcdn.freetls.fastly.net/release_image/8859/' + (1593 + n) + '/' + model + '.jpg',
    imageCredit: 'Kenko Tokina，产品新闻图片，仅供编辑报道。', imageLicenseUrl: 'https://prtimes.jp/main/html/kiyaku',
    gist: '两人可以通过屏幕观察同一枚邮票。', risk: '拍摄仅支持十倍。', gap: '未实测续航。',
    features: ['屏幕取景', '拍照记录', '显示刻度'],
    specs: ['倍率', '屏幕', '照明', '记录'].map((label, i) => ({ label, value: ['10 倍', '液晶', 'LED', '照片'][i] })),
    story: {
      brandLine: '肯高 · 桌边观察', opening: '纸张边缘有一条细线。',
      chapters: ['观察', '拍摄', '照明', '收纳'].map((title, i) => ({
        kicker: '0' + (i + 1), title,
        body: ('测试' + title + '。把邮票放到镜头下，调整屏幕的角度，让两位观察者一起核对纸边的纹理。').repeat(5),
        facts: [{ label: '项目', value: title }, { label: '型号', value: model }],
      })),
    },
  };
  const { image, admittedOn, ...shared } = card;
  const draft = {
    ...shared, channel: 'product', title: '观察邮票的细节', coverMode: 'runner', imageAssetPageUrl: press,
    verifiedSources: [sourceUrl, press, 'https://www.itmedia.co.jp/pcuser/' + id + '.html'],
  };
  const raw = Buffer.from(JSON.stringify(draft, null, 2) + '\r\n');
  const archive = 'data/inbox/done/2026-12/' + day + '-' + id + '.json';
  return { card, archive, raw };
}

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'aiva-product-release-'));
  t.after(async () => {
    assert.equal(path.dirname(root), path.resolve(tmpdir()));
    assert.match(path.basename(root), /^aiva-product-release-[A-Za-z0-9]+$/);
    await rm(root, { recursive: true, force: true });
  });
  const write = async (file, value) => {
    const dest = path.join(root, file);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, Buffer.isBuffer(value) ? value : JSON.stringify(value));
  };
  const record = async ({ card, archive, raw }) => {
    await write(archive, raw);
    const proof = makeProof(card, archive, raw, imageBlob(card), { runId: '12345' });
    await write('data/review/product-gates/' + card.id + '.json', proof);
    return card;
  };
  const review = (cards, live = [], readImageBlob = async card => imageBlob(card)) =>
    reviewProducts(cards, live, { root, readImageBlob });
  return { root, record, review, write };
}

async function holdFixture(t) {
  const f=await fixture(t);
  const p=product(), a=await f.record(p), b=await f.record(product(2));
  const old={id:'already-live',kind:'product'};
  const rt={cards:[old,a,b],articles:[{id:'news'}],classics:[{id:'old-story'}]};
  const holdPath='data/review/holds/'+day+'-owner-approval-late.json';
  const hold={day,sourceCommit:'f'.repeat(40),items:[{id:a.id,archive:p.archive}]};
  const dump=async(file='runtime.json')=>JSON.parse(await readFile(path.join(f.root,file),'utf8'));
  const live=(cards=[old])=>summarize({cards,articles:[],classics:[]});
  const run=(data=live())=>isolateOwnerHolds('runtime.json',async()=>data,{root:f.root,readImageBlob:imageBlob});
  await f.write('runtime.json',rt);
  await f.write('data/review/approvals.json',[]);
  await f.write(holdPath,hold);
  return {...f,p,a,b,rt,old,holdPath,hold,dump,live,run};
}

test('精确暂缓只隔离尚未上线的新卡，保持原稿、凭据、清单及其他栏目，复核仍拒绝原卡',async t=>{
  const {p,a,b,rt,old,dump,run,review,holdPath,hold,write,root}=await holdFixture(t);
  assert.deepEqual(await run(),[a.id]);
  assert.deepEqual(await dump(),{...rt,cards:[old,b]});
  const doc=await dump('data/review/pending-products/'+a.id+'.json');
  assert.deepEqual(doc.card,a);
  assert.deepEqual(doc.proof,await dump('data/review/product-gates/'+a.id+'.json'));
  assert.deepEqual(await readFile(path.join(root,p.archive)),p.raw);
  assert.deepEqual(await dump(holdPath),hold);
  assert.deepEqual(await review((await dump()).cards,[old]),{blocked:[],checked:[b.id]});
  expectBlocked(await review(rt.cards,[old]),a.id);
  assert.deepEqual(await run(null),[]);
  await write(holdPath,{...hold,items:[]});
  assert.deepEqual(await run(null),[]);
  assert.deepEqual((await dump()).cards,[old,b]);
});

test('站长暂缓不覆盖已有暂存件，不能作用于线上、跨栏重复、来源不明或有审批冲突的卡',async t=>{
  const {old,a,rt,write,live,run,hold,holdPath,dump}=await holdFixture(t);
  await assert.rejects(run(null),/线上版本/);
  await assert.rejects(run(live([old,a])),/已上线/);
  await write(holdPath,{...hold,items:[{id:a.id,archive:'../x.json'}]});
  await assert.rejects(run(),/精确版本/);
  await write(holdPath,hold);
  await write('runtime.json',{...rt,articles:[{id:a.id}]});
  await assert.rejects(run(),/不唯一/);
  await write('runtime.json',rt);
  await write('data/review/approvals.d/conflict.json',{id:a.id});
  await assert.rejects(run(),/审批记录/);
  await write('data/review/approvals.d/conflict.json',[]);
  const dest='data/review/pending-products/'+a.id+'.json';
  await write(dest,{old:true});
  await assert.rejects(run(),{code:'EEXIST'});
  assert.deepEqual(await dump(dest),{old:true});
  assert.deepEqual(await dump(),rt);
});

test('混合清单、证据异常、其他产品异常仍整批阻断，常规暂缓不自动移出',async t=>{
  const {a,b,old,rt,hold,holdPath,write,run,review,dump}=await holdFixture(t);
  await write('data/review/holds/manual.json',hold);
  await assert.rejects(run(),/不唯一/);
  await write(holdPath,{...hold,items:[]});
  assert.deepEqual(await run(null),[]);
  expectBlocked(await review(rt.cards,[old]),a.id);
  await write('data/review/holds/manual.json',{items:[]});
  await write(holdPath,hold);
  await write('runtime.json',{...rt,cards:[old,a,{...b,model:'changed'}]});
  await assert.rejects(run(),/其余产品/);
  await write('runtime.json',rt);
  const proof='data/review/product-gates/'+a.id+'.json';
  await write(proof,{...await dump(proof),imageBlob:'1'.repeat(40)});
  await assert.rejects(run(),/审核凭据/);
  assert.deepEqual(await dump(),rt);
});

test('启用逐项新证据后仍可复核旧凭据，新价、智能依据和购买链接全部绑定原件', () => {
  const {card,raw,archive}=product(), draft=JSON.parse(raw), provenance={runId:'12345'};
  const sign=()=>makeProof(card,archive,Buffer.from(JSON.stringify(draft)),imageBlob(card),provenance);
  assert.doesNotThrow(sign);
  card.admittedOn='2026-12-14';
  assert.throws(sign,/智能能力/);
  const url='https://shop.fixture.cn/items/kz-dl135';
  const fields={
    smartFeature:'本地识别纸张边缘并自动执行图像分析', smartSourceUrl:draft.sourceUrl,
    chinaPrice:{value:1280,currency:'CNY',checkedOn:day,sourceUrl:url},
    verifiedSources:[...draft.verifiedSources,url],
    purchaseLinks:[{name:'大陆商店',url,market:'中国大陆'}],
  };
  Object.assign(card,structuredClone(fields)); Object.assign(draft,fields);
  assert.doesNotThrow(sign);
  for(const k of Object.keys(fields)){
    delete card[k]; assert.throws(sign,/新稿证据与运行库不一致/); card[k]=structuredClone(fields[k]);
  }
  card.chinaPrice.value+=1;
  assert.throws(sign,/chinaPrice/);
});

function expectBlocked(result, id) {
  assert.deepEqual(result.blocked.map(x => x.id), [id]);
  assert.equal(typeof result.blocked[0].reason, 'string');
  assert.ok(result.blocked[0].reason.trim());
}

test('自动签发要求真实 PASS、相同原稿和本地 WebP，禁止覆盖或换图', async t => {
  const { root, write } = await fixture(t);
  const { card, archive, raw } = product();
  const image = 'copy-of-hardwaremind-ai---global-decision-platform (3)/public' + card.image;
  const file = path.basename(archive);
  await write(archive, raw);
  await write(image, Buffer.from('RIFF....WEBPfixture'));
  const row = { file, PASS: true, candidateSha256: createHash('sha256').update(raw).digest('hex') };
  const issue = (change = {}, dry = false) => recordProduct(card, archive, { dry, items: [{ ...row, ...change }] }, file, '123', root);
  await assert.rejects(issue({}, true), /审核通过/);
  await assert.rejects(issue({ PASS: false }), /审核通过/);
  await assert.rejects(issue({ candidateSha256: '0'.repeat(64) }), /审核通过/);
  await issue();
  await assert.rejects(issue(), { code: 'EEXIST' });
  assert.deepEqual(await reviewProducts([card], [], { root }), { checked: [card.id], blocked: [] });
  await write(image, Buffer.from('RIFF....WEBPchanged'));
  expectBlocked(await reviewProducts([card], [], { root }), card.id);
  await unlink(path.join(root, image));
  expectBlocked(await reviewProducts([card], [], { root }), card.id);
});

test('新增产品的归档、卡片和图片均匹配，允许带修订后缀的原件', async t => {
  const { record, review } = await fixture(t);
  const data = product();
  data.archive = data.archive.replace('.json', '-sources-r2.json');
  const card = await record(data);
  const result = await review([card]);
  assert.deepEqual(result.checked, [card.id]);
  assert.deepEqual(result.blocked, []);
});

test('新增产品只有原稿没有校验凭证，不能随整库上线', async t => {
  const { review, write } = await fixture(t);
  const { card, archive, raw } = product();
  await write(archive, raw);
  expectBlocked(await review([card]), card.id);
});

test('未变的历史产品不追溯凭证，新经典条目不占用产品审核', async t => {
  const { review } = await fixture(t);
  const old = { id: 'legacy-jp', kind: 'product', channel: 'intel', name: '历史卡片' };
  const result = await review([{ ...old }, { id: 'museum', kind: 'classic' }], [old]);
  assert.deepEqual(result.checked, []);
  assert.deepEqual(result.blocked, []);
});

test('同 ID 修改为另一个有效价格，原凭证不能沿用', async t => {
  const { review, record } = await fixture(t);
  const card = await record(product());
  const changed = { ...card, price: { ...card.price, value: card.price.value + 100 } };
  expectBlocked(await review([changed], [card]), card.id);
});

test('站内图路径不变但 Git 图片对象已被替换，必须阻止发布', async t => {
  const { review, record } = await fixture(t);
  const card = await record(product());
  expectBlocked(await review([card], [], async () => 'b'.repeat(40)), card.id);
});

test('原稿语义不变但原始字节改变，凭证失效', async t => {
  const { review, record, write } = await fixture(t);
  const data = product();
  await record(data);
  const edited = Buffer.from(data.raw.toString('utf8').trimEnd() + '\n');
  assert.deepEqual(JSON.parse(edited), JSON.parse(data.raw));
  await write(data.archive, edited);
  expectBlocked(await review([data.card]), data.card.id);
});

test('凭证存在但归档缺失，返回该卡的阻止原因', async t => {
  const { root, review, record } = await fixture(t);
  const data = product();
  await record(data);
  await unlink(path.join(root, data.archive));
  expectBlocked(await review([data.card]), data.card.id);
});

test('即使凭证完全匹配，暂缓清单中的产品仍须拦截，其他产品不受牵连', async t => {
  const { review, record, write } = await fixture(t);
  const good = await record(product(1));
  const held = await record(product(2));
  await write('data/review/holds/2026-12-12.json', { items: [{ id: held.id }] });
  expectBlocked(await review([good, held]), held.id);
});

test('达到发布件数仍须整批通过，十张合格产品不能夹带一张无证据产品', async t => {
  const { review, record } = await fixture(t);
  const cards = await Promise.all(Array.from({ length: 10 }, (_, i) => record(product(i + 1))));
  const bad = product(11).card;
  const snapshot = values => summarize({ cards: values, articles: [], classics: [] });
  async function decide(values) {
    const receipt = { date: day, runs: [] };
    const decision = await plan({
      ctx: { date: day, slot: 'BJ-21', runId: '12345', attempt: '1' },
      now: () => Date.parse(day + 'T21:03:00+08:00'),
      getLocal: async () => snapshot(values), getLive: async () => snapshot([]),
      getReceipt: async () => receipt, save: async () => {}, output: async () => {},
      hookConfigured: true, review,
    });
    return { decision, receipt };
  }
  assert.equal((await decide(cards)).decision.action, 'trigger');
  const { decision, receipt } = await decide([...cards, bad]);
  assert.equal(decision.action, 'hold-products');
  assert.equal(decision.method, 'none');
  assert.ok(!receipt.runs.some(r => r.action === 'trigger'));
});
test('同一天追加暂缓只影响新稿来源，保留旧快照和逐项对照，全部仍暂缓',async t=>{
  const {ownerQueue}=await import('../supply-report.mjs');
  const {a,b,root,run,write,hold,holdPath,dump,review}=await holdFixture(t);
  assert.deepEqual(await run(),[a.id]);
  const original=await dump('data/review/pending-products/'+a.id+'.json');
  const next='e'.repeat(40);
  const two={...hold,sourceCommit:next,items:[{...hold.items[0],sourceCommit:hold.sourceCommit},
    {id:b.id,archive:product(2).archive,sourceCommit:next}]};
  await write(holdPath,two);
  assert.deepEqual(await run(),[b.id]);
  assert.deepEqual(await dump('data/review/pending-products/'+a.id+'.json'),original);
  const board=()=>ownerQueue(root,day,new Set(),new Set());
  assert.deepEqual((await board()).waiting.map(x=>[x.id,x.sourceCommit]),[[a.id,hold.sourceCommit],[b.id,next]]);
  assert.equal((await review([a,b])).blocked.length,2);
  for(const bad of [null,'',123,[hold.sourceCommit],next]){
    await write(holdPath,{...two,items:[{...two.items[0],sourceCommit:bad},two.items[1]]});
    const state=await board();
    assert.deepEqual(state.check,[a.id]);
    assert.deepEqual(state.waiting.map(x=>x.id),[b.id]);
  }
  await write(holdPath,{...two,sourceCommit:null});
  assert.equal((await board()).waiting.length,0);
});
test('逐版待确认独立列出，原始字节变更、审批冲突和已上线均不得显示为可确认',async t=>{
  const {ownerQueue,dashboard}=await import('../supply-report.mjs');
  const {p,a,root,run,write,hold,holdPath}=await holdFixture(t);
  await run();
  const read=(when=day,live=new Set())=>ownerQueue(root,when,new Set(),live);
  const board=await read();
  assert.equal(board.today,1);
  assert.deepEqual(board.check,[]);
  assert.equal(board.waiting[0].id,a.id);
  assert.match(board.waiting[0].version,/^[a-f0-9]{64}$/);
  assert.equal((await read('2027-01-01',null)).today,0);
  assert.equal((await read(day,null)).waiting[0].live,null);
  assert.deepEqual((await read(day,new Set([a.id]))).check,[a.id]);
  const md=dashboard({day,ownerReview:board,productDiscovery:{},inventory:{day,skipped:[]},
    priority:['product'],uniqueAdmitted:0,liveIds:[],awaitingReleaseIds:[],
    repairSummary:{applied:1,review:4,blocked:0,deferred:0,withGaps:10,core:7},
    channels:{product:{label:'产品',target:10,admitted:0,visible:0,waiting:0,stalled:0,writeNow:10,gap:10}}});
  assert.ok(md.includes('/blob/'+hold.sourceCommit+'/'+p.archive));
  assert.ok(md.includes('已入库 **0**')&&md.includes('累计已应用 1 项，待复核 4 项'));
  await write('data/review/approvals.d/version.json',{id:a.id});
  assert.deepEqual((await read()).check,[a.id]);
  await write('data/review/approvals.d/version.json',[]);
  await write(p.archive,Buffer.concat([p.raw,Buffer.from(' ')]));
  assert.deepEqual((await read()).check,[a.id]);
  await write(holdPath,{...hold,items:[]});
  assert.equal((await read()).waiting.length,0);
});
