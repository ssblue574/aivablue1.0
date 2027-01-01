#!/usr/bin/env node
// The trusted checkout is always main. Read only inert Git blobs from the draft
// branch. Never merge its tree, checkout its files, load its code or accept flags.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {validateInbox} from './inbox-validation.mjs';
import {checkDraft,key} from './stage-reserve.mjs';
import {heldIds,productPolicyIssue} from './product-release.mjs';
import {schema} from './verify-content.mjs';
import {isDeepStrictEqual} from 'node:util';
import {depthInstrument} from './product-discovery.mjs';
import {releasedInteractiveDemo,storeCandidate} from './editorial-policy.mjs';

const home=fileURLToPath(new URL('../',import.meta.url));
const upstream='refs/remotes/origin/codex/aiva-drafts';
const app='copy-of-hardwaremind-ai---global-decision-platform (3)/public';
const pattern=/^submissions\/(\d{4}-\d\d-\d\d)\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:--media-([a-f0-9]{40}))?\.json$/;
const read=file=>fs.readFile(file,'utf8').then(JSON.parse);
const today=()=>new Date(Date.now()+28800000).toISOString().slice(0,10);
const shift=(date,n)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
const git=async(root,...args)=>(await promisify(execFile)('git',args,
  {cwd:root,encoding:'buffer',windowsHide:true,maxBuffer:2*1024*1024})).stdout;
const check=(expr,why)=>{if(!expr)throw Error(why)};
const digest=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
const fold=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'');
const sku=x=>x.brand&&x.model?fold(x.brand)+'/'+fold(x.model):'';
export async function indexFiles(dir,visit) {
  const list=await fs.readdir(dir,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e});
  for(const f of list) {
    const file=path.join(dir,f.name);
    if(f.isDirectory()&&!['reports'].includes(f.name))await indexFiles(file,visit);
    if(!f.isFile()||!f.name.endsWith('.json')||f.name==='last-run.json')continue;
    const doc=await read(file).catch(e=>{if(e instanceof SyntaxError)return null;throw e});
    for(const x of Array.isArray(doc)?doc:[doc])if(x?.id)visit(x,file);
  }
}

async function ensure(root,rel){
  let dir=root;
  for(const name of rel.split('/')){
    dir=path.join(dir,name);
    await fs.mkdir(dir).catch(e=>{if(e.code!=='EEXIST')throw e});
    check((await fs.lstat(dir)).isDirectory(),'目标目录异常');
  }
  return dir;
}

// A previous name-suffix false positive can also have an unusable media
// license. Preserve that blob and allow a single evidence-only amendment.
// The new bytes go through intake, source, policy, image and release checks.
export function checkMediaCorrection(original, draft) {
  check(original.channel==='product'&&depthInstrument(original),'不属于预检误拦的专用仪表');
  const fixed=({imageSourceUrl,imageCredit,imageLicenseUrl,verifiedSources,...v})=>v;
  check(isDeepStrictEqual(fixed(original),fixed(draft)),'补图不可变更原稿身份、正文或价格');
  const keep=original.verifiedSources.filter(url=>url!==original.imageLicenseUrl);
  check(keep.length>=3 && draft.verifiedSources.length===keep.length+1 &&
    isDeepStrictEqual(draft.verifiedSources.slice(0,-1),keep),'必须保留全部非许可来源并补一条厂商图源');
  const source=draft.verifiedSources.at(-1);
  const pr=source.match(/^https:\/\/prtimes\.jp\/main\/html\/rd\/p\/(\d{9})\.(\d{9})\.html$/);
  const photo=new URL(draft.imageSourceUrl);
  check(pr && photo.origin==='https://prcdn.freetls.fastly.net' &&
    photo.pathname.startsWith('/release_image/'+Number(pr[2])+'/'+Number(pr[1])+'/') &&
    draft.imageLicenseUrl==='https://prtimes.jp/main/html/kiyaku' && !keep.includes(source) &&
    original.imageSourceUrl!==draft.imageSourceUrl,'缺少同一新闻稿照片及独立授权依据');
}

export async function receive({root=home,day=today(),required=false}={}){
  check(/^\d{4}-\d\d-\d\d$/.test(day)&&shift(day,0)===day,'日期无效');
  const days=[shift(day,-1),day,shift(day,1)];
  const out={day,queued:[],blocked:[],unchanged:0};
  const ref=(await git(root,'for-each-ref','--format=%(objectname) %(refname)',upstream))
    .toString().trim().split('\n').find(x=>x.endsWith(' '+upstream))?.split(' ')[0];
  if(!ref&&!required)return out;
  check(/^[0-9a-f]{40}$/.test(ref),'没有可读取的投稿分支');
  const tree=(await git(root,'ls-tree','-rlz',ref,'--',...days.map(d=>'submissions/'+d+'/')))
    .toString().split('\0').filter(Boolean);
  if(!tree.length)return out;
  const data=path.join(root,'data');
  const cfg=await read(path.join(data,'config/capacity.json'));
  const publicDir=path.join(root,app);
  const runtime=await read(path.join(publicDir,'editorial-runtime.json'));
  const seenIds=await heldIds(root),seenUrls=new Set(),images=new Set(),models=new Set(),titles=new Set();
  function note(x){
    if(x?.id)seenIds.add(x.id);
    try{seenUrls.add(key(x.sourceUrl||x.primaryUrl))}catch{}
    try{images.add(key(x.imageSourceUrl,true))}catch{}
    if(sku(x))models.add(sku(x));
    if(fold(x.title).length>=10)titles.add(fold(x.title));
  }
  [...runtime.cards,...runtime.articles,...(runtime.classics??[])].forEach(note);
  for(const dir of ['inbox','library','queue/reserve'])await indexFiles(path.join(data,dir),note);
  // A receipt is not an admission. Track it separately so an unchanged original
  // stopped by a previous headline parser can go through the entire pipeline once.
  // A hold, formal rejection, previous staging or any other ID claim still wins.
  const claims=new Map();
  await indexFiles(path.join(data,'queue/receipts'),(x,file)=>{
    if(!claims.has(x.id))claims.set(x.id,new Set());
    claims.get(x.id).add(file);
  });
  const originals=new Map();
  for(const line of tree){
    const [header,file]=line.split('\t');
    const [mode,type,blob,size]=header.trim().split(/\s+/);
    if(type==='blob'&&mode==='100644'&&Number(size)>1&&Number(size)<=98304)originals.set(file,blob);
  }
  for(const line of tree){
    const cut=line.indexOf('\t'),file=line.slice(cut+1),match=pattern.exec(file);
    if(!match||match[2].length>155){out.blocked.push({reason:'投稿路径不符合规范'});continue}
    const [,requested,id,parentBlob]=match;
    const [mode,type,blob,bytes]=line.slice(0,cut).trim().split(/\s+/);
    const date=requested<day?day:requested;
    const dir=await ensure(root,'data/queue/receipts/'+requested);
    let receipt=path.join(dir,id+'.json');
    const old=await read(receipt).catch(e=>{if(e.code!=='ENOENT')throw e});
    const prior=old?.status==='blocked' && old.id===id && old.requested===requested &&
      !seenIds.has(id) && claims.get(id)?.size===1 && claims.get(id).has(receipt);
    const media=!!parentBlob&&prior&&old.preflightVersion===2&&old.reason==='常见消费品不自动发布，请复核选题' &&
      old.blob===parentBlob && originals.get('submissions/'+requested+'/'+id+'.json')===parentBlob;
    if(parentBlob&&!media){
      const done=await read(path.join(dir,'rechecks',id+'.json')).catch(e=>{if(e.code!=='ENOENT')throw e});
      if(done?.blob===blob&&done.previous?.blob===parentBlob)out.unchanged++;
      else out.blocked.push({id,reason:'补图原件、预检状态或资格不符'});
      continue;
    }
    let store=false;
    if(!parentBlob&&prior&&old.preflightVersion===2&&old.blob===blob&&
       old.reason==='priceSourceUrl：需与厂商主来源同站的 HTTPS 官方价页'&&originals.get(file)===blob){
      // An eligibility check only. The unchanged original still needs both
      // live pages, a matching checkout alias, three sources and full review.
      const before=await git(root,'cat-file','blob',blob);
      const x=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(before));
      store=digest(before)===blob&&x?.id===id&&!!storeCandidate(x);
    }
    const headlineOnly=!parentBlob&&prior&&old.blob===blob&&originals.get(file)===blob&&
      old.reason==='快讯仅限已发生的技术发布会或演示';
    let interactive=false;
    if(headlineOnly&&[2,3].includes(old.preflightVersion)){
      const bytes=await git(root,'cat-file','blob',blob);
      try {
        const x=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
        interactive=digest(bytes)===blob&&x?.id===id&&releasedInteractiveDemo(x,old.preflightVersion);
      } catch { /* Invalid originals are never eligible for another intake. */ }
    }
    const retry=media||store||(headlineOnly&&(!old.preflightVersion||interactive));
    if(old?.blob===blob&&!retry){out.unchanged++;continue}
    if(old&&!retry){out.blocked.push({id,reason:'已登记的原件不能覆盖'});continue}
    if(retry)receipt=path.join(await ensure(root,'data/queue/receipts/'+requested+'/rechecks'),id+'.json');
    const row={id,requested,date,blob,ref,preflightVersion:2};
    if(retry)row.previous={ref:old.ref,reason:old.reason,...(media||store||interactive?{blob:old.blob}:{})};
    let raw,draft;
    try{
      check(type==='blob'&&mode==='100644'&&Number(bytes)>1&&Number(bytes)<=98304,'只接收普通 JSON 文件，最大 96 KiB');
      raw=await git(root,'cat-file','blob',blob);
      check(digest(raw)===blob,'原件读取不一致');
      const str=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw);
      draft=JSON.parse(str,(k,v)=>{
        check(!['__proto__','prototype','constructor'].includes(k),'非法字段');
        return v;
      });
      if(draft?.channel==='flash')row.preflightVersion=4;
      check(draft?.id===id&&!Array.isArray(draft),'文件名与 ID 不一致');
      check(!seenIds.has(id)&&(!claims.has(id)||retry),'ID 已登记、已退件或暂缓');
      if(media){
        const priorRaw=await git(root,'cat-file','blob',parentBlob);
        check(digest(priorRaw)===parentBlob,'原稿摘要有变动');
        checkMediaCorrection(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(priorRaw)),draft);
      }else if(store)check(!!storeCandidate(draft),'缺官网授权的同款销售渠道');
      else if(retry)check(draft.channel==='flash','仅复核发布演示预检误拦');
      check(!Object.keys(draft).some(k=>/^(_|grade$|tier$|policy$|locales$|review|bypass|override|force)/i.test(k)),'禁止携带评级、豁免或补丁');
      check(draft.channel==='classic'||draft.occurredAt<=day,'事件尚未发生');
      checkDraft(draft,date,cfg);
      check(!seenUrls.has(key(draft.sourceUrl))&&!images.has(key(draft.imageSourceUrl,true)),'主来源或图片已使用');
      check(!sku(draft)||!models.has(sku(draft)),'同品牌型号重复');
      check(!titles.has(fold(draft.title)),'标题完全重复');
      if(draft.channel==='product'){
        const issue=productPolicyIssue(draft);check(!issue,issue);
      }
      await validateInbox(draft,{raw:str,publicDir,seenIds,seenUrls,approvals:[]});
      const form=draft.channel==='classic'?{...draft,image:'/images/cards/'+id+'.webp'}:draft;
      const result=schema(form,['intel','startup'].includes(draft.channel)?'article':draft.channel);
      check(result.pass,result.issues.join('，'));
    }catch(e){
      if(e.code && !['ERR_ENCODING_INVALID_ENCODED_DATA','ERR_INVALID_URL'].includes(e.code))throw e;
      row.reason=e instanceof SyntaxError?'JSON 格式错误':String(e.message||'稿件无效').replace(/[\r\n]/g,' ').slice(0,200);
      row.status='blocked';out.blocked.push({id,reason:row.reason});
    }
    if(row.status!=='blocked'){
      const reserve=await ensure(root,'data/queue/reserve/'+date);
      await fs.writeFile(path.join(reserve,id+'.json'),raw,{flag:'wx'});
      note(draft);
      row.channel=draft.channel;row.status='queued';out.queued.push(id);
    }
    seenIds.add(id);
    await fs.writeFile(receipt,JSON.stringify(row,null,2)+'\n',{flag:'wx'});
  }
  return out;
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  const report=await receive({required:process.env.GITHUB_EVENT_NAME==='workflow_run'});
  console.log('intake-result',JSON.stringify(report));
  if(report.blocked.length)console.log('::warning::投稿未通过预检，请查看 data/queue/receipts 和投稿日志');
}
