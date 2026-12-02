#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { approvalStatus, alreadyReleased, checkRegistration, evidenceProblems, readCandidateRows, readJson, runtimePath } from './product-approval.mjs';

const root = process.cwd();
const opts = new Set(process.argv.slice(2));
const date = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const clean = value => String(value ?? '未知').replace(/[\n\r]+/g,' ').replace(/\|/g,'\\|');
const rows = await readCandidateRows(root);
const rt = await readJson(runtimePath(root));
const pending = [], approved = [], blocked = [];
for (const {file,entry,issues} of rows) {
  const reasons = [...issues];
  if (entry) reasons.push(...evidenceProblems(entry,date));
  if (!reasons.length && alreadyReleased(rt,entry.id,entry.sourceUrl)) reasons.push('已存在于正式运行库');
  let hash;
  if (!reasons.length) try { hash = await checkRegistration(root,entry); } catch(e) { reasons.push(e.message); }
  let status;
  if (!reasons.length) {
    status = await approvalStatus(root, entry, hash);
    if (status === 'invalid') reasons.push('审批回执异常或与锁定版本不符，先核对，不重复请求审批');
    if (status === 'withdrawn') reasons.push('本版本已撤回批准，不主动再请求审批');
  }
  if (reasons.length) blocked.push({file,name:entry?.name,issues:reasons});
  else {
    const row = {file,id:entry.id,reviewVersion:entry.reviewVersion,candidateSha256:hash,
      name:entry.name, price:entry.price, state:entry.state, market:entry.market, sourceUrl:entry.sourceUrl, evidence:entry.evidence};
    if (status === 'approved') approved.push(row);
    else pending.push(row);
  }
}
if (opts.has('--json')) {
  console.log(JSON.stringify({date,pending,approved,blocked},null,2));
} else {
  const lines = ['# ' + date + ' 新品待审','',
    pending.length ? '只可对下列精确编号及版本审批，例如「同意 产品编号/v1」。未指定或有疑义不处理。' : '没有符合证据与版本条件的送审项。',
    ''];
  if (pending.length) lines.push('| 固定编号/版本 | 产品 | 价格 | 销售状态 | 地区 | 原始来源 |','|---|---|---|---|---|---|',
    ...pending.map(r=>`| \`${r.id}/${r.reviewVersion}\` | ${clean(r.name)} | ${r.price.currency} ${r.price.value} | ${clean(r.state)} | ${clean(r.market)} | ${clean(r.sourceUrl)} |`),'');
  if (approved.length) lines.push('## 已批待执行（未发布，无需重复审批）',
    ...approved.map(r=>'- '+clean(r.id)+'/'+clean(r.reviewVersion)+'：'+clean(r.name)));
  if (blocked.length) lines.push('## 待补证或已处理（不可审批）', ...blocked.map(x=>`- ${clean(x.name || x.file)}：${x.issues.map(clean).join('；')}`));
  const output = lines.join('\n') + '\n';
  if (opts.has('--stdout')) process.stdout.write(output);
  else {
    await fs.mkdir(path.join(root,'data','review'),{recursive:true});
    await fs.writeFile(path.join(root,'data','review',date+'.md'),output);
  }
}
