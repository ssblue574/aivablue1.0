#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { copyFile, lstat, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { flashIntakeIssues } from './inbox-validation.mjs';

const idRe = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const app = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const root = process.cwd();
const staging = path.join(root,'data','review','flash-preflight');
const inbox = path.join(root,'data','inbox');
const publicDir = path.join(root,app,'public');
const resultDir = process.env.AIVA_FLASH_PREFLIGHT_REPORT;
if (process.env.CI !== 'true' || !resultDir || process.env.AIVA_FLASH_PREFLIGHT_COPY !== '1') throw Error('仅可在隔离 CI 副本运行');
const stamp = await lstat(path.join(root,'.git')).catch(e => { if(e.code !== 'ENOENT') throw e; return null; });
if (stamp) throw Error('拒绝修改 Git 工作目录');
const stat = async (file, type) => {
  const info = await lstat(file);
  if (!(type === 'dir' ? info.isDirectory() : info.isFile())) throw Error('不是常规文件或目录: '+file);
  return info;
};
const [step, selected, ...extra] = process.argv.slice(2);
if (extra.length || (selected && !idRe.test(selected))) throw Error('只允许可选快讯 ID');
if (step === 'prepare') {
  await mkdir(resultDir, {recursive:true});
  await stat(staging,'dir');
  const dirs = (await readdir(staging,{withFileTypes:true})).filter(x=>x.isDirectory() && idRe.test(x.name) && (!selected || x.name===selected));
  if (!dirs.length || dirs.length>3) throw Error('必须选择 1–3 个有效快讯包');
  const items=[];
  // Validate all raw assets and their exact IDs before staging anything.
  for(const {name:id} of dirs) {
    const folder=path.join(staging,id);
    const input=path.join(folder,'candidate.json'), cover=path.join(folder,'cover.webp');
    const [si,bi]=await Promise.all([stat(input,'file'),stat(cover,'file')]);
    if(si.size>256000 || bi.size>2000000) throw Error(id+': 稿件或图片太大');
    const [raw, imageBytes]=await Promise.all([readFile(input),readFile(cover)]);
    const x=JSON.parse(raw);
    if(!x || Array.isArray(x) || x.id!==id || x.channel!=='flash' ||
       (x.kind && x.kind!=='flash') || x.image!==`/images/cards/${id}.webp` ||
       x.imageStatus==='fallback' || x.imageStatus==='official-render' || !x.imageCredit?.trim() ||
       !x.imageLicenseUrl?.startsWith('https://')) throw Error(id+': 仅收完整图文快讯包（含原图署名与许可）');
    for(const key of ['video','videoUrl','videoEmbedUrl','embedUrl','replayUrl','youtubeId'])
      if (Object.hasOwn(x,key)) throw Error(id+': 此通道不认证任何视频');
    const issues=flashIntakeIssues(x);
    if(issues.length) throw Error(id+': '+issues.join('；'));
    if(imageBytes.toString('ascii',0,4)!=='RIFF' || imageBytes.toString('ascii',8,12)!=='WEBP')
      throw Error(id+': 不是真实 WebP 文件');
    const imageInfo=execFileSync('identify',['-quiet','-ping','-format','%m %w %h',cover],{encoding:'utf8',timeout:3000,maxBuffer:1024}).trim();
    const m=/^WEBP (\d+) (\d+)$/.exec(imageInfo);
    if(!m || Number(m[1])<320 || Number(m[2])<180 || Number(m[1])*Number(m[2])>24000000) throw Error(id+': 图尺寸或格式不合格');
    items.push({ id,rawSha256:sha(raw),imageSha256:sha(imageBytes),image:x.image,imageLicenseUrl:x.imageLicenseUrl,cover,input });
  }
  // Empty pending inputs only inside the disposable GitHub archive. Never touch real inbox.
  for(const item of await readdir(inbox,{withFileTypes:true})) {
    if(item.isFile() && item.name!=='last-run.json' && /\.json$/i.test(item.name)) await rm(path.join(inbox,item.name));
  }
  for(const item of items) {
    await copyFile(item.cover,path.join(publicDir,item.image.slice(1)),constants.COPYFILE_EXCL);
    await copyFile(item.input,path.join(inbox,`${item.id}.json`),constants.COPYFILE_EXCL);
  }
  await writeFile(path.join(resultDir,'inputs.json'),JSON.stringify(items.map(({cover,input,...item})=>item),null,2)+'\n');
  console.log(`隔离待验：${items.map(x=>x.id).join(', ')}`);
} else if (step === 'assert-merge') {
  const expectedItems=JSON.parse(await readFile(path.join(resultDir,'inputs.json'),'utf8'));
  const received=JSON.parse(await readFile(path.join(inbox,'last-run.json'),'utf8'));
  const live=JSON.parse(await readFile(path.join(publicDir,'editorial-runtime.json'),'utf8'));
  const ids=expectedItems.map(x=>x.id);
  if (received.rejected || (received.acceptedIds??[]).length!==ids.length || !ids.every(id=>received.acceptedIds.includes(id))) throw Error('正式合并器未接收全部待验稿');
  for(const expected of expectedItems) {
    const article=live.articles.find(x=>x.id===expected.id);
    if(article?.kind!=='flash' || article.image!==expected.image || !article.imageSourceUrl || !article.imageCredit || article.imageLicenseUrl !== expected.imageLicenseUrl)
      throw Error(expected.id+': 合并后的快讯封面/出处/署名/许可不完整');
    if(sha(await readFile(path.join(publicDir, expected.image.slice(1))))!==expected.imageSha256)
      throw Error(expected.id+': 合并器改变了待验图片字节');
  }
  await writeFile(path.join(resultDir,'merge-receipt.json'),JSON.stringify(received,null,2)+'\n');
  console.log(ids.join(','));
} else throw Error('用法：node scripts/flash-preflight.mjs prepare [ID] 或 assert-merge');
