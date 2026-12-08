import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { main } from '../stage-draft.mjs';
import { probeCover } from '../fetch-cover.mjs';
import { validateInbox } from '../inbox-validation.mjs';

const APP = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
const id = 'milestone_1977_4';
const sourceUrl = 'https://museum.example.org/history/atari';
const coverArchiveUrl = 'https://commons.wikimedia.org/wiki/File:Atari-Console.jpg';
const originalPhoto = 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Atari-Console.jpg';
const thumb = 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Atari-Console.jpg/960px-Atari-Console.jpg';
const fixedDate = new Date('2026-12-08T16:00:00Z');
const valid = {id, channel:'classic', reviewVersion:'v1', name:'Atari 2600', gist:'历史候选',
  source:'Museum history', sourceUrl, occurredAt:'1977', coverArchiveUrl, imageSourceUrl:originalPhoto,
  verifiedSources:[sourceUrl,coverArchiveUrl], specs:[
    {label:'条目',value:'测试版'}, {label:'控制',value:'测试控制'},
    {label:'发售',value:'1977'}, {label:'媒介',value:'卡带'},
  ]};
const good = {status:'found', imageSourceUrl:thumb, width:960, height:540, format:'jpeg'};
const pending = 'data/inbox/pending-review/' + id + '-v1.json';
const sha = x => createHash('sha256').update(x).digest('hex');
const fail = {status:'needs-image', imageSourceUrl:null, attempts:[{reason:'HTTP 403'}]};

async function project(t, initial) {
  const root = await mkdtemp(path.join(tmpdir(), 'aiva-stage-draft-test-'));
  t.after(() => rm(root, {recursive:true, force:true}));
  const publicDir = path.join(root, APP, 'public');
  const runtime = JSON.stringify({cards:[{id,kind:'classic'}, {id:'milestone_1985_12',kind:'classic'}],classics:[],articles:[]});
  const approvals = '[{"sentinel":"do-not-mutate"}]\n';
  await Promise.all([mkdir(publicDir,{recursive:true}),mkdir(path.join(root,'data/inbox'),{recursive:true}),
    mkdir(path.join(root,'data/review'),{recursive:true})]);
  await Promise.all([writeFile(path.join(publicDir,'editorial-runtime.json'),runtime),
    writeFile(path.join(root,'data/review/approvals.json'),approvals),
    writeFile(path.join(root,'draft.json'),JSON.stringify(initial))]);
  return { root, publicDir, runtime, approvals, at:f=>path.join(root,f) };
}

test('stages into human-pending inbox with exact hash and no automatic approval or runtime change', async t => {
  const p = await project(t, valid);
  const report = await main(['draft.json'],{cwd:p.root,now:fixedDate,probe:async item=>{
    assert.equal(item.sourceUrl,coverArchiveUrl);
    assert.deepEqual(item.verifiedSources,[]);
    return good;
  }});
  assert.equal(report.status,'staged');
  assert.deepEqual(await readdir(p.at('data/inbox')),['pending-review']);
  const raw = await readFile(p.at(pending),'utf8');
  const entry = JSON.parse(raw);
  assert.equal(sha(raw),report.entries[0].sha256);
  assert.equal(entry.imageSourceUrl,thumb);
  assert.equal(entry.sourceUrl,sourceUrl);
  assert.equal(await readFile(p.at('data/review/approvals.json'),'utf8'),p.approvals);
  assert.equal(await readFile(path.join(p.publicDir,'editorial-runtime.json'),'utf8'),p.runtime);
  await assert.rejects(validateInbox(entry,{raw,publicDir:p.publicDir,approvals:[],seenIds:new Set(),
    seenUrls:new Set(),target:{id,kind:'classic'}}),/明确人工批准/);
  const repeated = await main(['draft.json'],{cwd:p.root,now:new Date('2026-12-10'),probe:async()=>good});
  assert.equal(repeated.entries[0].status,'already-staged');
  assert.equal(repeated.entries[0].file,pending);
});

test('missing cover in a mixed batch exits 2, keeps every field of failed item and stages none', async t=>{
  const second={...valid,id:'milestone_1985_12',name:'NES',customEvidence:{a:7}};
  const p=await project(t,[valid,second]);
  const r=await main(['draft.json'],{cwd:p.root,probe:async item=>item.id===id?good:fail});
  assert.equal(r.exitCode,2);
  const saved=JSON.parse(await readFile(p.at('draft.json'),'utf8'));
  assert.deepEqual(saved[1],{...second,imageStatus:'needs-image'});
  assert.deepEqual(await readdir(p.at('data/inbox')),[]);
});

test('rejects unrelated valid OG and does not silently substitute it',async t=>{
  const p=await project(t,valid);
  const wrong={...good,imageSourceUrl:'https://upload.wikimedia.org/wikipedia/commons/a/ab/Other-Console.jpg'};
  const r=await main(['draft.json'],{cwd:p.root,probe:async()=>wrong});
  assert.equal(r.exitCode,2);
  assert.match(r.entries[0].cover.attempts[0].reason,/不同图片/);
  assert.deepEqual(await readdir(p.at('data/inbox')),[]);
});

test('dry-run writes neither the draft nor the pending inbox directory',async t=>{
  const p=await project(t,valid);
  const r=await main(['draft.json','--dry-run'],{cwd:p.root,probe:async()=>good});
  assert.equal(r.status,'validated');
  assert.deepEqual(await readdir(p.at('data/inbox')),[]);
  assert.equal(await readFile(p.at('draft.json'),'utf8'),JSON.stringify(valid));
});

test('rejects missing classic story/specs and never overwrites another same-version draft',async t=>{
  const bad={...valid}; delete bad.specs;
  const p=await project(t,bad);
  await assert.rejects(main(['draft.json'],{cwd:p.root,probe:async()=>good}),/四章 story/);
  await writeFile(p.at('draft.json'),JSON.stringify(valid));
  await main(['draft.json'],{cwd:p.root,probe:async()=>good});
  const before=await readFile(p.at(pending),'utf8');
  await writeFile(p.at('draft.json'),JSON.stringify({...valid,gist:'新版本未编号'}));
  await assert.rejects(main(['draft.json'],{cwd:p.root,probe:async()=>good}),/不覆盖/);
  assert.equal(await readFile(p.at(pending),'utf8'),before);
});

test('CLI returns 2 for a blocked network candidate with no pending writes', async t=>{
  const draft={...valid,coverArchiveUrl:'https://archive.invalid/file/console',imageSourceUrl:'https://archive.invalid/media/console.jpg'};
  const p=await project(t,draft);
  const child=spawnSync(process.execPath,[fileURLToPath(new URL('../stage-draft.mjs',import.meta.url)),'draft.json'],{cwd:p.root,encoding:'utf8'});
  assert.equal(child.status,2,child.stderr);
  assert.equal(JSON.parse(child.stdout).status,'needs-image');
  assert.deepEqual(JSON.parse(await readFile(p.at('draft.json'),'utf8')),{...draft,imageStatus:'needs-image'});
  assert.deepEqual(await readdir(p.at('data/inbox')),[]);
});

test('exact archive filter considers a matching Twitter image after an unrelated OG',async t=>{
  const p=await project(t,valid);
  const other='https://upload.wikimedia.org/wikipedia/commons/b/ab/Atari-Console.jpg';
  const home='https://commons.wikimedia.org/';
  const downloaded=[];
  function response(url, bytes, type) { return {url,bytes,status:200,headers:{'content-type':type}}; }
  // Valid deterministic PNG used as transport fixture, not an editorial image.
  const n=Buffer.alloc(13); n.writeUInt32BE(640); n.writeUInt32BE(360,4); n[8]=8;n[9]=2;
  const chunk=(type, b)=>{
    const out=Buffer.alloc(12+b.length);out.writeUInt32BE(b.length);out.write(type,4);b.copy(out,8);
    let crc=0xffffffff;
    for (const byte of out.subarray(4,out.length-4)) {
      crc^=byte;
      for (let i=0;i<8;i++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    out.writeUInt32BE((crc^0xffffffff)>>>0,out.length-4);
    return out;
  };
  const bytes=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',n),chunk('IDAT',deflateSync(Buffer.alloc((640*3+1)*360,0))),chunk('IEND',Buffer.alloc(0))]);
  const request=async (url,kind)=>{
    if (url===coverArchiveUrl) return response(url,Buffer.from(
      '<head><meta property="og:image" content="'+other+'"><meta name="twitter:image" content="'+thumb+'"></head>'),'text/html');
    if (url===home) return response(url,Buffer.from('<head></head>'),'text/html');
    downloaded.push(url);
    if (url===thumb) return response(url,bytes,'image/png');
    throw new Error('unrelated image must not be downloaded');
  };
  const result=await main(['draft.json'],{cwd:p.root,probe:(entry,opts)=>probeCover(entry,{...opts,request})});
  assert.equal(result.status,'staged');
  assert.deepEqual(downloaded,[thumb]);
  assert.equal(JSON.parse(await readFile(p.at(pending),'utf8')).imageSourceUrl,thumb);
});
