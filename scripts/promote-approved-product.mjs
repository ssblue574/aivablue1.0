#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { alreadyReleased, approvedProduct, candidateDigest, readCandidateRows, readJson, runtimePath } from './product-approval.mjs';

const root = process.cwd();
const [id, version, ...extra] = process.argv.slice(2);
if (!id || !version || extra.length) throw new Error('用法：node scripts/promote-approved-product.mjs 产品编号 vN');
const matches = (await readCandidateRows(root)).filter(r => r.entry?.id === id);
const entry = matches[0]?.entry;
if (matches.length !== 1 || entry.reviewVersion !== version) throw new Error('候选编号、当前版本不一致或重复');
await approvedProduct(root,entry);
if (alreadyReleased(await readJson(runtimePath(root)),id,entry.sourceUrl)) {
  console.log('该编号已在正式库，不重复写入');
} else {
  const dest = path.join(root,'data','inbox','product-'+id+'.json');
  const temporary = dest + '.' + randomUUID() + '.tmp';
  try {
    await fs.writeFile(temporary, JSON.stringify(entry,null,2)+'\n', {flag:'wx'});
    await fs.link(temporary, dest); // atomic no-replace, concurrent readers never see a partial JSON
    console.log('仅写入已批准的发布队列：'+dest);
  } catch(e) {
    if (e.code !== 'EEXIST' || candidateDigest(await readJson(dest)) !== candidateDigest(entry)) throw e;
    console.log('同一编号和版本已经在发布队列，不重复写入');
  } finally {
    await fs.unlink(temporary).catch(e => { if (e.code !== 'ENOENT') throw e; });
  }
}
