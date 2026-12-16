// Independent release evidence. These receipts never authorize a human-only operation.
import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual as equal } from 'node:util';
import { discoveryOf } from './product-discovery.mjs';
import { runtimeState } from './inbox-validation.mjs';
import { schema } from './verify-content.mjs';
import { assertEditorial, assertReceipt, editorialFields } from './editorial-policy.mjs';

const publicDir = 'copy-of-hardwaremind-ai---global-decision-platform (3)/public';
const directory = 'data/review/product-gates';
const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const archivePattern = /^data\/inbox\/done\/\d{4}-\d\d\/[a-z0-9][a-z0-9._-]*\.json$/i;
const objectId = /^[a-f0-9]{40}$/;
// A later hold can be appended to the same file. Earlier cards retain
// the exact commit at which their isolated copy was sealed. No commit
// reference here ever grants publication or overrides an active hold.
export function holdSource(hold,item) {
  const commit=Object.hasOwn(item,'sourceCommit')?item.sourceCommit:hold.sourceCommit;
  if(typeof hold.sourceCommit!=='string'||!objectId.test(hold.sourceCommit)||
     typeof commit!=='string'||!objectId.test(commit)) return null;
  return commit;
}
const sha = raw => createHash('sha256').update(raw).digest('hex');
function canonical(x) {
  if (Array.isArray(x)) return x.map(canonical);
  if (!x || typeof x !== 'object') return x;
  return Object.fromEntries(Object.keys(x).sort().map(k => [k,canonical(x[k])]));
}
const fingerprint = x => sha(JSON.stringify(canonical(x)));
const readJSON = async file => JSON.parse(await readFile(file,'utf8'));
const assert = (ok,reason) => { if (!ok) throw Error(reason); };

export function productPolicyIssue(entry) {
  if (entry.channel !== 'product' || (entry.kind != null && entry.kind !== 'product'))
    return '产品稿 kind 与 channel 不一致';
  const d = discoveryOf(entry);
  if (d.regular) return '常见消费品不自动发布，请复核选题';
  if (typeof entry.brand !== 'string' || !entry.brand.trim() || typeof entry.model !== 'string' || !entry.model.trim() || !d.brandCountry ||
      entry.brandCountry !== d.brandCountry || !/^https:\/\/[^\s/@]+\.[^\s/@]+\//i.test(entry.brandOriginUrl))
    return '缺可核对的品牌、型号及品牌归属证据';
  if (!Array.isArray(entry.verifiedSources) || !entry.verifiedSources.includes(entry.priceSourceUrl))
    return '官方价格页未列入已核来源';
  if (/\/affiliates\/affiliate-banners-guide\.pdf/i.test(entry.imageLicenseUrl))
    return '联盟推广指南不足以证明新闻报道用图权限';
  return null;
}

export async function heldIds(root) {
  const dir = path.join(root,'data/review/holds');
  const names = await readdir(dir).catch(e => { if (e.code === 'ENOENT') return []; throw e; });
  const ids = new Set();
  for (const file of names.filter(n=>n.endsWith('.json'))) {
    const hold = await readJSON(path.join(dir,file));
    assert(Array.isArray(hold.items), '暂缓清单格式错误：'+file);
    for (const item of hold.items) if (item.id) ids.add(item.id);
  }
  return ids;
}

async function imageBlobId(root,card) {
  const file = path.join(root,publicDir,card.image);
  assert((await lstat(file)).isFile(),'缺少当前产品实图');
  const bytes = await readFile(file);
  assert(bytes.length > 12 && bytes.toString('ascii',0,4)==='RIFF' &&
    bytes.toString('ascii',8,12)==='WEBP','产品图不是 WebP');
  return createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
}

// Exact archive bytes, rendered JSON and the Git blob of the local image are independent.
export function makeProof(card, archive, raw, imageBlob, provenance) {
  assert(idPattern.test(card.id) && archivePattern.test(archive) && objectId.test(imageBlob),'无效的产品凭据路径或图片指纹');
  assert(/^\d+$/.test(provenance?.runId) || objectId.test(provenance?.commit),'缺自动审核流水号或原合并提交');
  const entry = JSON.parse(raw);
  assert(entry.id === card.id && card.kind === 'product','原稿与产品 ID 或类别不一致');
  const problem = productPolicyIssue(entry);
  assert(!problem, problem);
  assertEditorial(entry,card.admittedOn);
  for (const [key, value] of Object.entries(editorialFields(entry,card.admittedOn)))
    assert(equal(card[key],value), '新稿证据与运行库不一致：'+key);
  const result = schema(entry,'product',{newProduct:true});
  assert(result.pass,result.issues.join('；'));
  for (const field of ['name','source','sourceUrl','price','priceSourceUrl','market','imageLicenseUrl','imageCredit',
    'brand','brandCountry','brandOriginUrl','model','features','story','specs','category','risk','gap','gist','marketDate']) {
    assert(equal(card[field],entry[field]), '原稿与运行库不一致：'+field);
  }
  assert(card.image === '/images/cards/'+card.id+'.webp' && card.imageStatus === (entry.imageStatus ?? 'real') &&
    card.imageSourceUrl === entry.imageSourceUrl, '产品图片或图源不一致');
  assert(card.state === runtimeState.get(entry.state) && card.occurredAt === entry.occurredAt,'日期或状态不一致');
  return {id:card.id, mode:'automatic-inbox-v1', archive, candidateSha256:sha(raw),
    cardSha256:fingerprint(card), imageBlob, provenance};
}

// Called only after gate-inbox and merge-inbox have both accepted the same bytes.
export async function recordProduct(card, archive, gate, file, runId, root=process.cwd()) {
  const raw = await readFile(path.join(root,archive));
  const row = gate?.items?.find(x=>x.file === file);
  assertReceipt(JSON.parse(raw),card.admittedOn,gate,file,raw);
  assert(gate?.dry === false && row?.PASS === true && row.candidateSha256 === sha(raw),
    '缺少本次原稿完全一致的自动审核通过记录：'+card.id);
  assert(!(await heldIds(root)).has(card.id), '暂缓产品尚未解除：'+card.id);
  const proof = makeProof(card,archive,raw,await imageBlobId(root,card),{runId});
  const dir = path.join(root,directory);
  await mkdir(dir,{recursive:true});
  await writeFile(path.join(dir,card.id+'.json'),JSON.stringify(proof,null,2)+'\n',{flag:'wx'});
}

export async function reviewProducts(cards,liveCards,{root=process.cwd(),readImageBlob=card=>imageBlobId(root,card)}={}) {
  const held = await heldIds(root);
  const live = new Map(liveCards.map(c=>[c.id,c]));
  const seen = new Set(), checked = [], blocked = [];
  for (const card of cards) {
    const {id} = card, old = live.get(id);
    try {
      assert(!seen.has(id),'运行库卡片 ID 重复');
      seen.add(id);
      assert(!held.has(id),'在暂缓清单中');
      if (card.kind==='classic' && (!old || old.kind==='classic')) continue;
      if (old && equal(old,card)) {
        // Old, unchanged live records predate the gate. For sealed products, also
        // detect silent replacement of the webp at an otherwise unchanged URL.
        if (card.kind !== 'product' || !idPattern.test(id)) continue;
        const sealed = await readJSON(path.join(root,directory,id+'.json')).catch(e=>{
          if(e.code==='ENOENT')return null; throw e;
        });
        if (sealed) assert(sealed.imageBlob===await readImageBlob(card),'已上线产品的图片发生替换');
        continue;
      }
      assert(idPattern.test(id) && card.kind==='product','产品类别或 ID 不合规');
      const proof = await readJSON(path.join(root,directory,id+'.json'));
      assert(archivePattern.test(proof.archive),'原稿路径不合规');
      assert(proof.cardSha256===fingerprint(card),'运行库产品已变更，需复审');
      const raw = await readFile(path.join(root,proof.archive));
      const expected = makeProof(card,proof.archive,raw,await readImageBlob(card),proof.provenance);
      assert(equal(proof,expected),'审核凭据与原稿、图片或运行库不一致');
      checked.push(id);
    } catch (e) {
      blocked.push({id,reason:e.code==='ENOENT'?'缺少逐件审核凭据、原稿或图片':e.message});
    }
  }
  return {checked,blocked};
}

// A site's explicit hold must never be treated as approval. Archive only new,
// sealed, never-live cards covered by an unambiguous owner hold. Do this at
// intake, never in the deploy planner. Removing the hold does not restore a card.
export async function isolateOwnerHolds(runtimeFile,getLive,{
  root=process.cwd(),readImageBlob=card=>imageBlobId(root,card),
}={}) {
  const list = async dir => (await readdir(path.join(root,dir)).catch(e=>{
    if(e.code==='ENOENT')return []; throw e;
  })).filter(file=>file.endsWith('.json')).sort();
  const file = path.join(root,runtimeFile);
  const raw = await readFile(file,'utf8');
  const rt = JSON.parse(raw);
  const all = [...rt.cards,...rt.articles,...rt.classics];
  const ids = new Set(rt.cards.map(x=>x.id));
  const pending = new Map(), counts = new Map();
  for (const name of await list('data/review/holds')) {
    const holdPath = 'data/review/holds/'+name;
    const hold = await readJSON(path.join(root,holdPath));
    assert(Array.isArray(hold.items),'暂缓清单格式错误：'+name);
    for (const item of hold.items) {
      if (!ids.has(item.id)) continue;
      counts.set(item.id,(counts.get(item.id)||0)+1);
      if (!/^\d{4}-\d\d-\d\d-owner-approval(?:-late)?\.json$/.test(name)) continue;
      const sourceCommit=holdSource(hold,item);
      assert(hold.day===name.slice(0,10) && sourceCommit &&
        idPattern.test(item.id) && item.archive==='data/inbox/done/'+hold.day.slice(0,7)+'/'+hold.day+'-'+item.id+'.json',
        '暂缓清单缺少精确版本：'+item.id);
      pending.set(item.id,{holdPath,sourceCommit,archive:item.archive,day:hold.day});
    }
  }
  if (!pending.size) return [];
  const live = await getLive();
  assert(live?.items instanceof Map && live.cards?.length && live.fp,'无法确认线上版本');
  const approvals = await readJSON(path.join(root,'data/review/approvals.json'));
  assert(Array.isArray(approvals),'审批记录格式错误');
  for(const name of await list('data/review/approvals.d')) {
    const batch = await readJSON(path.join(root,'data/review/approvals.d',name));
    approvals.push(...(Array.isArray(batch)?batch:[batch]));
  }
  const documents = [];
  for (const [id,info] of pending) {
    const card = rt.cards.find(c=>c.id===id);
    assert(counts.get(id)===1 && all.filter(c=>c.id===id).length===1 &&
      card.kind==='product' && card.admittedOn===info.day,'暂缓卡片不唯一或日期不符：'+id);
    assert(!live.items.has(id) && !live.cards.some(c=>c.id===id),'不得移动已上线版本：'+id);
    assert(!approvals.some(r=>r.id===id),'暂缓与审批记录同时存在，需人工复核：'+id);
    const proof = await readJSON(path.join(root,directory,id+'.json'));
    const archive = await readFile(path.join(root,info.archive));
    const expected = makeProof(card,info.archive,archive,await readImageBlob(card),proof.provenance);
    assert(equal(proof,expected),'暂缓卡片与自动审核凭据不一致：'+id);
    documents.push({id,...info,liveFp:live.fp,runtimeSha256:sha(raw),
      index:rt.cards.indexOf(card),proof,card});
  }
  const remaining = rt.cards.filter(c=>!pending.has(c.id));
  const review = await reviewProducts(remaining,live.cards,{root,readImageBlob});
  assert(!review.blocked.length,'其余产品仍有异常，暂停整批：'+JSON.stringify(review.blocked));
  const dest = path.join(root,'data/review/pending-products');
  await mkdir(dest,{recursive:true});
  assert((await lstat(dest)).isDirectory(),'暂存路径必须是独立目录');
  for (const doc of documents) {
    await writeFile(path.join(dest,doc.id+'.json'),JSON.stringify(doc,null,2)+'\n',{flag:'wx'});
  }
  // The workflow commits the originals and the revised runtime atomically.
  await writeFile(file,JSON.stringify({...rt,cards:remaining},null,2)+(raw.endsWith('\n')?'\n':''));
  return [...pending.keys()];
}
