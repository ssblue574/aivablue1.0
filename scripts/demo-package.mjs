// Check publisher examples as inert text. Never fetch a ZIP, run HTML,
// evaluate scripts, or accept a cover from a different tag as its output.
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const validPath=p=>typeof p==='string'&&p.length<200&&/^[\w.-]+(?:\/[\w.-]+)*$/.test(p)&&!p.split('/').some(x=>x==='.'||x==='..');
const need=(cond,msg)=>{if(!cond)throw Error(msg)};
const escapeRe=s=>s.replace(/[.*+?^$()|[\]\\]/g,'\\$&');
const labelLinks=(str,ext)=>[...str.matchAll(/\[([^\]\n]{1,64})\]\(([\w./-]{1,196})\)/g)]
  .filter(m=>validPath(m[2])&&m[2].endsWith(ext));
const clearHTML=s=>s.replace(/<!--[\s\S]*?-->|<(?:script|style|template)\b[^>]*>[\s\S]*?<\/(?:script|style|template)>/gi,'');
const pairs=t=>[...t.matchAll(/\b([A-Z]{1,5}\d{1,6})\s*(?:→|变为|改到|变更为|改为|到|to)\s*([A-Z]{1,5}\d{1,6})\b/g)].filter(m=>m[1]!==m[2]);
export function releasedFiles(rel,day,beijing){
  const prefix=rel.html_url.replace('/releases/tag/','/releases/download/')+'/';
  return (Array.isArray(rel.assets)?rel.assets:[]).filter(a=>a?.state==='uploaded'&&
    /^[\w-][\w.-]{1,115}$/.test(a.name)&&a.browser_download_url===prefix+a.name&&
    /^sha256:[a-f0-9]{64}$/.test(a.digest)&&Number.isSafeInteger(a.size)&&a.size>0&&
    day===beijing(a.created_at)&&day===beijing(a.updated_at));
}

// A signed-off local copy and time-coded companion are required in both
// cases. A download-only release additionally needs a chapter list and the
// exact versioned URLs in its documentation, never a "latest" alias.
export function directFilms(rel,project,md,beijing){
  const day=beijing(rel.published_at),body=rel.body||'';
  if(!day||rel.draft!==false||rel.prerelease!==false||
    !/^[a-z0-9-]+\/[a-z0-9][\w.-]*$/i.test(project)||
    rel.html_url!=='https://github.com/'+project+'/releases/tag/'+rel.tag_name||
    !/\b(?:drag|click|edit|toggle|switch|select|compare|replay|undo)\b|拖动|切换|对比|回放|点选|撤销/i.test(body)||
    /coming soon|not yet available|预告|待发布|即将发布/i.test(body))return [];
  const root='https://'+project.split('/')[0].toLowerCase()+'.github.io/'+project.split('/')[1]+'/';
  const assets=releasedFiles(rel,day,beijing).filter(a=>rel.assets.filter(b=>b.name===a.name).length===1);
  const clips=[];
  for(const film of assets){
    if(!film.name.endsWith('.mp4')||film.content_type!=='video/mp4'||film.size<=10000||film.size>50000000)continue;
    const url=root+film.name;
    const sub=assets.find(a=>a.name===film.name.slice(0,-4)+'.srt'&&a.size>=100&&a.size<128*1024);
    if(sub&&body.includes(']('+url+')')&&md.includes(']('+url+')')){
      clips.push({type:'direct-film',url,film,sub,path:'assets/'+film.name});
      continue;
    }
    const listed=a=>body.includes('\x60'+a.name+'\x60')&&
      new RegExp('(?:^|[\\s(:：])'+escapeRe(a.browser_download_url)+'(?=$|[\\s)）])','m').test(md);
    if(!listed(film)||!/(?:演示视频|真机演示|demo video|screen recording)/i.test(body))continue;
    const subs=assets.filter(a=>new RegExp('^'+escapeRe(film.name.slice(0,-4))+'(?:\\.[a-z]{2}(?:-[A-Z]{2})?)?\\.srt$').test(a.name)&&
      a.size>=100&&a.size<128*1024&&listed(a));
    const posters=assets.filter(a=>a.size>3000&&/^image\/(?:jpeg|png|webp)$/.test(a.content_type)&&
      /(?:^|[_.-])(?:poster|cover)(?:[_.-]|$)/i.test(a.name)&&body.includes('\x60'+a.name+'\x60'));
    const chapters=[...body.matchAll(/^\|\s*(\d{2}):([0-5]\d)\s*\|\s*[^|\n]{3,180}\|/gm)].map(m=>Number(m[1])*60+Number(m[2]));
    if(subs.length===1&&posters.length===1&&chapters.length>=3&&chapters[0]===0&&
       chapters.every((n,i)=>!i||n>chapters[i-1]))
      clips.push({type:'direct-film',url:film.browser_download_url,film,sub:subs[0],poster:posters[0],chapters});
  }
  return clips;
}

const sha256=value=>'sha256:'+createHash('sha256').update(value).digest('hex');
function releaseResponse(r,target){
  const u=new URL(r.url);
  return r.status===200&&(r.url===target||u.origin==='https://release-assets.githubusercontent.com'&&
    u.pathname.startsWith('/github-production-release-asset/'));
}
export async function releasedSubtitles(sub,request){
  const r=await request(sub.browser_download_url,'text');
  need(releaseResponse(r,sub.browser_download_url)&&/^(?:text\/plain|application\/(?:octet-stream|x-subrip))(?:;|$)/i.test(r.headers['content-type'])&&
    r.bytes?.length===sub.size&&sha256(r.bytes)===sub.digest,'演示字幕不是本版附件');
  // Preserve a UTF-8 BOM for the byte digest, strip it only in WebVTT.
  return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(r.bytes);
}
export async function verifyDirectFilm(x,proof,subtitles,request,local=readFile){
  const {film,sub,url}=proof;
  need(x.video?.url===url&&x.eventSourceUrl===x.sourceUrl&&x.verifiedSources.includes(url)&&
    Buffer.byteLength(subtitles)===sub.size&&sha256(subtitles)===sub.digest,'片名、字幕摘要或发布页不匹配');
  const cues=[...subtitles.matchAll(/^\d\d:\d\d:\d\d,\d{3} --> \d\d:\d\d:\d\d,\d{3}\r?\n([^\n\r]+)/gm)];
  const labels=[...new Set([...(x.content||'').matchAll(/「([^」\n]{3,40})」/g)].map(m=>m[1]))];
  need(cues.length>=3&&labels.length>=2&&labels.every(s=>subtitles.includes(s))&&
    cues.filter(c=>labels.some(s=>c[1].includes(s))).length>=2,'正文须准确标出至少两段字幕中可复核的操作或结果');
  const head=await request(url,'video',{method:'HEAD'});
  const mp4=/^video\/mp4(?:;|$)/i.test(head.headers['content-type']);
  if(proof.chapters){
    const last=cues.at(-1)[0].match(/--> (\d{2}):(\d{2}):(\d{2}),/);
    const end=+last[1]*3600 + +last[2]*60 + +last[3];
    need(url===film.browser_download_url&&proof.chapters.at(-1)<end&&x.verifiedSources.includes(sub.browser_download_url)&&
      releaseResponse(head,url)&&(mp4||/^application\/octet-stream(?:;|$)/i.test(head.headers['content-type'])&&
        head.headers['content-disposition']==='attachment; filename='+film.name),'录像下载链接、章节或字幕来源不符');
  }else need(head.status===200&&head.url===url&&mp4,'发布方直链不可播放');
  need(Number(head.headers['content-length'])===film.size,'发布方录像长度不符');
  // Only approved paths tracked alongside the player. No remote path is used
  // as a filename and the reviewer never downloads media.
  const root=new URL('../copy-of-hardwaremind-ai---global-decision-platform (3)/',import.meta.url);
  const registry=JSON.parse(await local(new URL('data/launchDownloads.json',root),'utf8'));
  const clip=registry[url]?.[0];
  need(clip?.source===url&&/^[a-z0-9-]{2,80}$/.test(clip.file),'视频尚无核实的站内副本');
  const base='public/videos/launch/'+clip.file;
  const bytes=await local(new URL(base+'.mp4',root));
  const captions=await local(new URL(base+'.vtt',root),'utf8');
  const vtt='WEBVTT\n\n'+subtitles.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').replace(/(\d\d:\d\d:\d\d),(\d{3})/g,'$1.$2');
  const cleanVtt=s=>s.replace(/[ \t]+$/gm,'').trimEnd();
  need(bytes.length===film.size&&sha256(bytes)===film.digest&&cleanVtt(captions)===cleanVtt(vtt)&&
    (!proof.chapters||bytes.toString('ascii',4,8)==='ftyp'),'站内原片或字幕与发布版不一致');
  return {type:'direct-film',url};
}
// Accept an offline demonstration only if the versioned source text
// is byte-for-byte the public release attachment. Inspect it as data:
// do not follow its links, render its markup or execute any JavaScript.
function offlineReplay(rel,md,file,assets){
  const notices=rel.body||'';
  if(!/\b(?:offline|standalone)\b|离线/i.test(md)||!/\b(?:sample|fictional|simulated|synthetic)\b|模拟|虚构|样稿/i.test(md)||
    !/\b(?:replay|click|select|choose|preview|step by step)\b|点击|回放|逐步|选择/i.test(md)||
    !md.split('\n').some(l=>(l.includes(']('+file+')')||l.includes('src="'+file+'"'))&&
      /replay|jump|sample|fictional|steps?|simulated|示例|模拟|演示|回放/i.test(l)))return;
  const demos=assets.filter(a=>/^(?:[\w-]+[-_])?(?:demo|replay|example)(?:[-_][\w-]+)?\.html$/i.test(a.name)&&
    /^text\/html(?:;|$)/i.test(a.content_type)&&a.size>10000&&a.size<=1024*1024);
  if(demos.length!==1)return;
  const demo=demos[0];
  if(rel.assets.filter(a=>a.name===demo.name).length!==1)return;
  const local=labelLinks(md,'.html').filter(m=>/demo|example|replay|演示|回放/i.test(m[1]));
  const companion=notices.includes(demo.name)&&md.includes(demo.name)&&local.length===1&&
    /(?:offline|离线)/i.test(notices)&&/simulat|example|模拟|演示/i.test(notices);
  const direct=md.includes(']('+demo.browser_download_url+')')&&/\bREADME(?:\.md)?\b/i.test(notices)&&
    /\bfictional (?:data|records|examples)\b.{0,48}\b(?:disabled?|disables|read.only)\b/i.test(md);
  if(!companion&&!direct)return;
  const path=companion?local[0][2]:demo.name;
  if(validPath(path))return {type:'offline-replay',path,asset:demo.name,size:demo.size,digest:demo.digest,version:rel.tag_name};
}
function verifyReplay(x,proof,body,plain){
  const hash='sha256:'+createHash('sha256').update(body).digest('hex');
  need(hash===proof.digest&&Buffer.byteLength(body)===proof.size,'公开演示包与原始文本的长度或校验值不一致');
  const copy=x.content||'';
  const labels=[...new Set([...copy.matchAll(/「([^」\n]{3,48})」/g)].map(m=>m[1]))];
  need(!/<(?:iframe|embed|object|base)\b|<script\b[^>]{0,700}\bsrc\s*=/i.test(body)&&
    /<script\b/i.test(body)&&/<!doctype html\b/i.test(body)&&new RegExp('(?:^|[^a-zA-Z0-9.])'+escapeRe(proof.version)+'(?![a-zA-Z0-9.])').test(body)&&
    (plain.match(/<button\b/gi)||[]).length>=2&&/(?:\.onclick\s*=|addEventListener\(\s*['"]click['"])/.test(body)&&
    /(?:interactive demo|offline demo|离线演示|交互演示)/i.test(body)&&
    /(?:fictional|simulated|synthetic|模拟|自编)/i.test(body)&&
    /(?:[\w$]+|[\w$]+\})\s*=\s*\{\s*"[\w-]+"\s*:\s*\[/.test(body)&&
    /离线/.test(copy)&&/虚构|模拟|自编/.test(copy)&&labels.length>=2&&labels.every(l=>body.includes(l))&&
    labels.some(l=>body.includes(JSON.stringify(l)))&&labels.some(l=>l.length>=4),
    '演示需有可核实的交互控件、模拟记录和两处与稿件相符的内容');
  return proof.type;
}
// A tagged source example can be checked independently of the installer.
// Require a named distribution, a first-day example and its own caption.
// We inspect the source at the tag and never imply that the ZIP was tested.
function interactiveSnapshot(rel,md,file,assets){
  const body=rel.body||'';
  const archives=assets.filter(a=>/^application\/(?:zip|x-zip-compressed)\b/i.test(a.content_type)&&
    a.size>10000&&/\.zip$/i.test(a.name)&&body.includes(a.name)&&a.name.includes(rel.tag_name));
  const example=labelLinks(md,'.html').filter(m=>/demo|sample|example/i.test(m[2])&&body.includes(m[2]));
  if(archives.length!==1||example.length!==1||!/(?:虚构|模拟|fictional|simulated)/i.test(body)||
     !/无需登录|不用登录|no (?:sign.in|login)/i.test(body)||
     !md.split('\n').some(s=>s.includes(']('+file+')')&&/虚构|模拟|fictional|simulated/i.test(s)))return;
  const path=example[0][2];
  if(md.split('\n').some(s=>s.includes(']('+path+')')&&/改|编辑|edit/i.test(s)&&
    /跳过|skip/i.test(s)&&/导出|export/i.test(s)&&/虚构|模拟|fictional|simulated/i.test(s)))
    return {type:'interactive-snapshot',path,asset:archives[0].name};
}
function verifySnapshot(x,body,plain){
  const copy=x.content||'';
  const scripts=[...body.matchAll(/<script\b[^>]{0,180}type="application\/json"[^>]{0,180}>([\s\S]*?)<\/script>/gi)];
  need(scripts.length===1&&!/<(?:script|iframe)\b[^>]*\bsrc=|\b(?:fetch|XMLHttpRequest|WebSocket|sendBeacon)\s*\(/i.test(body),
    '样例须内嵌模拟数据并可离线检查');
  let payload;
  try {payload=JSON.parse(scripts[0][1])}catch{}
  const rows=payload?.items;
  need(payload?.demo===true&&Array.isArray(rows)&&rows.length>=2&&rows.length<=500&&
    rows.some(row=>typeof row?.draft==='string'&&row.draft.length>4&&
      typeof row?.author==='string'&&row.author.length>=4&&copy.includes(row.author)&&
      [...copy.matchAll(/「([^」\n]{4,28})」/g)].some(m=>row.draft.includes(m[1]))),
    '演示稿缺同一条样例的账号与草稿依据');
  const live=plain.replace(/<[^>]+>/g,' ');
  need(/<textarea\b/i.test(plain)&&/<button\b/i.test(plain)&&/跳过|skip/i.test(live)&&/导出|export/i.test(live)&&
    /addEventListener\(\s*['"]input['"]/.test(body)&&/addEventListener\(\s*['"]click['"]/.test(body)&&
    /createObjectURL\(\s*new Blob\(/.test(body)&&/\.download\s*=.{1,180}\.json/i.test(body)&&
    /虚构|模拟/.test(copy)&&/跳过/.test(copy)&&/导出/.test(copy)&&/\bJSON\b/i.test(copy)&&/不会发布|不会发出|不会发帖|不发送|不发帖/.test(copy),
    '需核实编辑、跳过与本地导出，不能宣称演示实际发送了消息');
}
// A same-tag offline HTML may be assembled from separate text files.
// It must be reproducible byte for byte without running any project code.
function sampleViewer(rel,md,file,assets){
  const notes=rel.body||'';
  const [app,...rest]=assets.filter(a=>a.name.endsWith('.html')&&/^text\/html(?:;|$)/i.test(a.content_type));
  if(!app||rest.length||app.size<10000||app.size>512000||rel.assets.filter(a=>a.name===app.name).length!==1||
    !notes.split(/\s+/).includes(app.name)||!/\boffline\b/i.test(notes)||!/\bdemo\b/i.test(notes)||
    !/\b(?:select|click|choose|switch)\b.{1,80}\b(?:see|inspect|compare|show)\b/i.test(notes)||
    !/\bCSV\b/.test(notes)||!/\b(?:offline|standalone)\b/i.test(md))return;
  const latest=rel.html_url.split('/releases/tag/')[0]+'/releases/latest/download/'+app.name;
  if(!md.includes(']('+app.browser_download_url+')')&&!md.includes(']('+latest+')'))return;
  const guide=md.match(/^1\. [^\n]{1,250}\n2\. [^\n]{1,360}\n3\. [^\n]{1,320}/m)?.[0];
  if(!guide||!/\b(?:open|load)\b.{0,35}\bdemo\b/i.test(guide)||!/\bexport\b.{0,65}\bCSV\b/i.test(guide)||
    !/^3\. [^\n]{0,45}\b(?:switch|change|compare)\b/im.test(guide)||!md.split('\n').some(s=>s.includes(']('+file+')')&&/\bdemo\b/i.test(s)))return;
  const control=guide.match(/\b(?:click|select|choose) \*\*([a-z0-9][a-z0-9 -]{1,35})\*\*/i)?.[1];
  const values=[...guide.replace(/,/g,'').matchAll(/\b\d{2,7}\b/g)].map(m=>m[0]);
  if(control&&new Set(values).size>=2)
    return {type:'sample-viewer',path:'index.html',asset:app.name,digest:app.digest,size:app.size,control,values};
}
async function verifyViewer(x,proof,body,plain,read,history){
  const copy=x.content||'';
  const links=[...body.matchAll(/href="([\w./-]+\.csv)"\s+download/g)];
  const scripts=[...body.matchAll(/<script src="([a-z]+\.js)"><\/script>/g)].map(m=>m[1]);
  const sample=links[0]?.[1];
  need(links.length===1&&validPath(sample)&&plain.includes('href="'+sample+'"')&&
    scripts.length>=1&&scripts.length<=5&&new Set(scripts).size===scripts.length&&
    scripts.every(f=>f.length<=60)&&!/<base\b|<(?:script|link|iframe|img)\b[^>]*\b(?:href|src)=["'](?:https?:)?\/\//i.test(body)&&
    /<button\b[^>]{0,300}>\s*(?:Load|Open) demo\s*<\/button\s*>/i.test(plain)&&
    /<button\b[^>]{0,300}>\s*Export CSV/i.test(plain)&&/<select\b/i.test(plain)&&
    await history(proof.path)&&await history(sample),'本版缺少原始示例、日期或操作控件');
  const css=body.match(/<link rel="stylesheet" href="style.css"\s*\/?>/)?.[0];
  const csv=await read(sample);
  const lines=csv.trim().split(/\r?\n/),columns=lines[0].split(',').length;
  need(columns>=2&&columns<=40&&csv.length<=96000&&lines.length>=10&&lines[0].includes(',')&&lines.slice(1).every(row=>
    row.split(',').length===columns&&/^[\d.,+-]+$/.test(row)),'缺少可核对的同版 CSV 数值样本');
  const parts=new Map();
  for(const name of [...scripts,...(css?['style.css']:[]),'LICENSE']){
    const value=await read(name);
    need(value.length<=proof.size,'源文件与离线版大小不符');
    parts.set(name,value);
  }
  const source=scripts.map(f=>parts.get(f)).join('\n');
  need(source.includes(csv.trim())&&/demo/i.test(source)&&/\.csv\b/i.test(source),'未在本版脚本中核对到相同样本');
  const combined=(css?body.replace(css,()=>'<style>'+parts.get('style.css')+'</style>'):body)
    .replace(/<script src="([a-z]+\.js)"><\/script>/g,(_,name)=>'<script>'+parts.get(name)+'\n</script>')
    .replace(sample,()=> 'data:text/csv;charset=utf-8,'+encodeURIComponent(csv))+'\n<!--\n'+parts.get('LICENSE')+'-->\n';
  need(Buffer.byteLength(combined)===proof.size&&'sha256:'+createHash('sha256').update(combined).digest('hex')===proof.digest,
    '静态拼合的演示与发行附件摘要不符');
  const numbers=copy.replace(/[,，]/g,'').match(/\d+/g)||[];
  need(/离线/.test(copy)&&/示例|模拟|样本/.test(copy)&&/导出/.test(copy)&&copy.includes('CSV')&&
    copy.includes('「'+proof.control+'」')&&proof.values.every(n=>numbers.includes(n)),'正文须交代离线样本的可复核操作和读数');
  return proof.type;
}
// Some multilingual release notes link to a versioned case directory
// instead of a standalone player. Follow only literal repository paths.
// Bind the sample to the actual release, not the moving default branch.
function recordedCase(rel,md,file,assets){
  const body=rel.body||'',version=rel.tag_name.replace(/^v/,'');
  if(!/^\d+\.\d+\.\d+$/.test(version)||
    !/(?:合成|模拟|示例)(?:输入|素材|数据)|(?:synthetic|simulated|sample) (?:data|input)/i.test(body)||
    !/(?:离线|offline)/i.test(body)||!/(?:首发|首次发布|initial release|first (?:public )?release)/i.test(body))return;
  const linked=assets.filter(a=>body.includes(']('+a.browser_download_url+')')&&assets.filter(b=>b.name===a.name).length===1);
  const archives=linked.filter(a=>a.size>10000&&/^application\/(?:zip|x-zip-compressed)\b/i.test(a.content_type)&&
    /\.zip$/i.test(a.name)&&a.name.split(/[-_]/).includes(version));
  const samples=archives.filter(a=>/(?:^|[-_])(?:examples?|demos?|samples?)[-_.]/i.test(a.name));
  const described=a=>md.includes(']('+a.browser_download_url+')')||
    [...md.matchAll(/<a\b[^>]{0,400}\shref=["'](https:\/\/github\.com\/[^"'\s]{1,320})["'][^>]{0,150}>/gi)]
      .some(m=>m[1]===a.browser_download_url);
  const app=archives.find(a=>!samples.includes(a)&&described(a));
  if(!app||samples.length!==1||!described(samples[0])||
    samples[0].digest===app.digest||!linked.some(a=>/^sha256sums?(?:\.txt)?$/i.test(a.name)))return;
  const still=labelLinks(md,file).find(m=>m[2]===file&&/录屏|回看|回放|playback|replay/i.test(m[1])&&
    /时间|定位|时间线|时间戳|timestamp|timeline/i.test(m[1]));
  if(!still)return;
  for(const [,title,dir] of labelLinks(md,'')){
    if(!/^(?:examples|demos|samples)\/[\w-]{1,64}$/.test(dir))continue;
    const seconds=title.match(/(?:^|\D)([1-9]\d{0,3})\s*(?:秒|[- ]?seconds?\b)/i)?.[1];
    if(!seconds||+seconds<5)continue;
    const report=labelLinks(md,'.md').find(m=>m[2].startsWith(dir+'/')&&/记录|报告|report|transcript|log\b/i.test(m[1]));
    if(!report||report[2]===dir+'/README.md')continue;
    return {type:'recorded-case',path:dir+'/README.md',dir,seconds:+seconds,report:report[2],asset:samples[0].name};
  }
}

async function verifyCase(x,proof,guide,read,history,filmSize){
  const {dir,seconds,report}=proof;
  const one=(end,re)=>labelLinks(guide,end).filter(m=>re.test(m[1]));
  const inputs=one('.mp4',/输入|原始|input|original/i),results=one('.html',/\.html$|交互|结果|result|offline/i);
  const duration=new RegExp('(?:^|\\D)'+seconds+'\\s*(?:秒|[- ]?seconds?\\b)','i');
  const copy=x.content||'';
  need(inputs.length===1&&results.length===1&&guide.includes(']('+report.slice(dir.length+1)+')')&&
    duration.test(guide)&&duration.test(copy)&&/合成|模拟输入|模拟数据/.test(copy)&&/离线/.test(copy),
    '需注明演示时长、模拟输入与离线结果，且演示指南应列出唯一输入和输出');
  const film=dir+'/'+inputs[0][2],output=dir+'/'+results[0][2];
  need([film,output].every(validPath)&&typeof filmSize==='function'&&await filmSize(film)>10000,
    '同版本的原始输入录屏不可核实');
  for(const path of [proof.path,film,output,report])need(await history(path),'输入、评审记录和交互结果须为同日首次公开');
  const log=await read(report);
  const times=[...log.matchAll(/(?:^|[|\s])(\d{1,2}):([0-5]\d)(?:\.\d{1,3})?/gm)].map(m=>60*Number(m[1])+Number(m[2]));
  const html=clearHTML(await read(output));
  const controls=new Set([...html.matchAll(/<button\b[^>]{0,800}>\s*([^<]{1,55})\s*<\/button>/gi)]
    .map(m=>m[1].trim()).filter(s=>s.length>=2&&guide.includes(s)&&copy.includes(s)));
  need(times.length>=3&&times.every((t,i)=>t<=seconds&&(!i||t>times[i-1]))&&
    times.some(t=>t>0&&new RegExp('(?:^|\\D)'+t+'\\s*秒').test(copy))&&
    /(?:拖动|选择|切换|调整|drag|select|switch)/i.test(guide)&&controls.size>=2&&
    /<(?:canvas|svg|input|output)\b/i.test(html)&&/<input\b[^>]{0,600}\btype=["'](?:range|number)["']/i.test(html),
    '时间线、交互控件和正文中的操作无法相互印证');
  return proof.type;
}

// A published offline exercise needs a concrete control in both documents,
// two example files at the released tag and exact output visible in the demo.
function offlineExercise(rel,md,file,assets){
  const body=rel.body||'';
  if(!/离线/.test(body)||!/离线/.test(md)||!/示例|虚构/.test(body)||!/示例|虚构/.test(md)||
    !/点击|选择|点\s*\*\*/.test(body)||!/演示/.test(md)||!/演示/.test(body)||
    !md.split('\n').some(line=>line.includes(']('+file+')')&&/演示|操作|对照/.test(line)))return;
  const control=[...body.matchAll(/「([^」\n]{3,18})」|\*\*([^*\n]{3,18})\*\*/g)].map(m=>m[1]||m[2])
    .find(label=>/^[\u4e00-\u9fff]+$/.test(label)&&md.includes('**'+label+'**'));
  if(!control)return;
  const apps=assets.filter(a=>/^[\w.-]+\.html$/.test(a.name)&&a.size>10000&&a.size<=1024*1024&&
    /^text\/html(?:;|$)/i.test(a.content_type)&&body.includes(']('+a.browser_download_url+')')&&
    rel.assets.filter(b=>b.name===a.name).length===1);
  if(apps.length!==1)return;
  const app=apps[0],pinned=md.includes(']('+app.browser_download_url+')');
  const distributed=!pinned&&md.includes(']('+app.browser_download_url.replace('/download/'+rel.tag_name+'/','/latest/download/')+')')&&
    /虚构/.test(body)&&/虚构/.test(md)&&/刷新/.test(body)&&/刷新/.test(md);
  if(!pinned&&!distributed)return;
  return {type:'offline-exercise',path:app.name,asset:app.name,digest:app.digest,size:app.size,control,
    version:rel.tag_name,download:app.browser_download_url,distributed};
}

// A release-only HTML is accepted as inert UTF-8 data, only via the URL derived
// from that release. Do not follow any links inside, write or evaluate the file.
export async function exerciseText(proof,request){
  const r=await request(proof.download,'text');
  need(releaseResponse(r,proof.download)&&
    /^(?:text\/html|application\/octet-stream)(?:;|$)/i.test(r.headers['content-type'])&&
    r.bytes?.length===proof.size&&sha256(r.bytes)===proof.digest,'离线体验页与原发布附件不一致');
  return new TextDecoder('utf-8',{fatal:true}).decode(r.bytes);
}

async function verifyExercise(x,proof,body,plain,read){
  const labels=[...new Set([...(x.content||'').matchAll(/「([^」\n]{3,42})」/g)].map(m=>m[1]))];
  need(Buffer.byteLength(body)===proof.size&&sha256(body)===proof.digest&&
    /^\s*<!doctype html\b/i.test(body)&&!/<(?:iframe|embed|object|base)\b|<script\b[^>]{0,700}\bsrc\s*=/i.test(body)&&
    (plain.match(/<button\b/gi)||[]).length>=2&&/(?:\.onclick\s*=|addEventListener\(\s*['"]click['"])/.test(body)&&
    labels.includes(proof.control)&&labels.every(s=>body.includes(s))&&/离线/.test(x.content)&&
    (proof.distributed?/虚构/.test(body)&&/虚构/.test(x.content)&&/刷新/.test(x.content):
      plain.includes(proof.control)&&plain.includes(proof.version)&&/示例/.test(x.content)),'未核实同版离线示例、控件或附件摘要');
  const root=x.imageSourceUrl.match(/^https:\/\/raw\.githubusercontent\.com\/[a-z0-9-]+\/[\w.-]+\/[0-9a-f]{40}\//i)?.[0];
  const files=x.verifiedSources.filter(u=>root&&u.startsWith(root+'examples/')).map(u=>u.slice(root.length));
  need(files.length===2&&new Set(files).size===2&&files.every(f=>validPath(f)&&/\.(?:json|html|md|txt)$/.test(f)),
    '需列出恰好两份同版本示例原始文件');
  const matched=new Set();
  for(const f of files){
    const text=await read(f);
    const label=labels.find(l=>l!==proof.control&&!matched.has(l)&&text.includes(l));
    need(label&&(!proof.distributed||body.includes(f.split('/').at(-1))),'演示和原始示例未能逐一印证具体内容');
    matched.add(label);
  }
  return proof.type;
}

// A same-day motion example may be distributed separately from the
// public still. A download, logo animation or gallery alone is insufficient.
function motionExample(rel,md,file,assets){
  const body=rel.body,tag=rel.tag_name;
  if(typeof body!=='string'||/\b(?:planned|forthcoming|upcoming|not yet|unavailable|coming soon)\b/i.test(body)||!/^[vV]?\d+(?:\.\d+){0,3}$/.test(tag))return;
  const one=(re)=>assets.filter(a=>re.test(a.name)&&a.size>10000&&
    rel.assets.filter(b=>b.name===a.name).length===1);
  const seconds=body.match(/\b([1-9]\d{0,2})[- ]second (?:[\w-]{1,18} ){0,3}walkthrough\b/i)?.[1];
  if(seconds&&+seconds>=5&&/\b(?:fictional|synthetic|simulated) data\b/i.test(body)){
    const action=body.match(/\bclick\s+\*\*([a-z][a-z ]{2,28})\*\*/i)?.[1];
    const counts=body.match(/\b([1-9]\d{0,4}) of ([1-9]\d{0,4}) (tracks|files|items|rows|records)\b/i);
    const reel=labelLinks(md,'.webp').filter(m=>m[1].includes(seconds+'-second ')&&/\bwalkthrough\b/i.test(m[1]));
    const report=labelLinks(md,'.html').filter(m=>/sample (?:audit )?report/i.test(m[1]));
    const film=one(/[-_]demo\.mp4$/i),bundle=one(/\.zip$/i).filter(a=>body.includes(a.name));
    const still=labelLinks(md,file).some(m=>m[2]===file&&/synthetic|fictional|simulated/i.test(m[1]));
    if(action&&md.includes('**'+action+'**')&&counts&&+counts[1]<+counts[2]&&still&&reel.length===1&&
      report.length===1&&reel[0][2]!==file&&film.length===1&&bundle.length===1&&
      /^(?:application\/octet-stream|video\/mp4)$/i.test(film[0].content_type)&&
      [film[0],bundle[0]].every(a=>a.name.split(/[-_]/).includes(tag))&&bundle[0].digest!==film[0].digest&&
      film[0].name.endsWith('-'+reel[0][2].split('/').at(-1).replace(/\.webp$/,'.mp4'))&&
      md.includes(counts[2]+' expected '+counts[3])&&md.includes(counts[1]+' present')&&
      /\b(?:fictional|synthetic|simulated) data\b/i.test(md))
      return {type:'recorded-report',path:reel[0][2],report:report[0][2],seconds,action,
        ratio:counts[1]+'/'+counts[2],asset:film[0].name};
  }
  // Side-by-side processing demonstration. Use the project's own process
  // diagram, not a photograph embedded in the before/after example.
  if(!/\b(?:initial|first) (?:open-source |public )?release\b/i.test(body)||
    !/\b(?:presets|filters)\b/i.test(body)||!/\b(?:live|real-time)\b/i.test(body)||
    !/\bbefore-and-after comparison\b/i.test(md)||!/\bnon-destructive\b/i.test(md)||
    !one(/\.(?:apk|dmg|msi|deb|AppImage)$/i).some(a=>a.size>100000&&body.includes(a.name)&&body.includes(a.digest.slice(7))&&
      /^application\/(?:vnd\.android\.package-archive|x-apple-diskimage|x-msi|vnd\.debian\.binary-package|x-executable)$/i.test(a.content_type)))return;
  const pics=[...md.matchAll(/<img\b[^>]{0,400}\bsrc="([\w./-]{1,196})"[^>]{0,240}\balt="([^"]{1,170})"[^>]{0,100}>/gi)];
  if(!pics.some(m=>m[1]===file&&/pipeline diagram/i.test(m[2])))return;
  for(const [,path,alt] of pics){
    if(!validPath(path)||!/-demo\.gif$/i.test(path)||!/\bdemo\b/i.test(alt))continue;
    const movie=path.replace(/\.gif$/,'.mp4');
    const effects=alt.match(/\boriginal vs (.+)$/i)?.[1].split(/,\s*(?:and )?| and /i).map(v=>v.trim());
    if(effects?.length>=2&&effects.length<=6&&new Set(effects).size===effects.length&&
        effects.every(v=>/^[\w -]{3,36}$/.test(v)&&md.includes('*'+v+'*'))&&md.includes('href="'+movie+'"')&&
        /\b(?:full-resolution|original) MP4\b/i.test(md))return {type:'motion-comparison',path,movie,effects};
  }
}

async function verifyMotion(x,proof,file,read,history,filmSize,motionHead){
  const copy=x.content||'';
  need(await history(file)&&await history(proof.path),'演示动图及配图必须同版本、同日首次公开');
  need(typeof motionHead==='function'&&await motionHead(proof.path),'官方演示动图不可读或类型不符');
  if(proof.type==='recorded-report'){
    need(await history(proof.report),'同版本报告未在演示当日首次公开');
    const html=clearHTML(await read(proof.report));
    const plain=html.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ');
    const details=new Set([...copy.matchAll(/「([^\n「」]{2,40})」/g)].map(m=>m[1]).filter(v=>
      v!==proof.action&&v!==proof.ratio&&plain.includes(v)));
    need(/<table\b/i.test(html)&&/\b(?:synthetic|fictional|simulated) (?:demo|data|example)\b/i.test(plain)&&
      new RegExp('\\b'+proof.ratio+'\\b').test(plain)&&new RegExp('\\b'+proof.ratio+'\\b').test(copy)&&
      /虚构|合成数据|模拟数据/.test(copy)&&copy.includes(proof.action)&&
      new RegExp('(?:^|\\D)'+proof.seconds+'\\s*秒').test(copy)&&details.size>=2&&
      [...details].some(s=>/[a-z]{2}\d{2,}/i.test(s)),'需核对真实操作、模拟样例的数量和至少两处具体报告结果');
  }else{
    need(await history(proof.movie)&&await filmSize(proof.movie)>10000,'缺同版本原始对比短片');
    need(/原图|原片|原始画面/.test(copy)&&/对比|比较|对照/.test(copy)&&proof.effects.every(v=>copy.includes(v)),
      '原始输入与各组演示效果未在正文中对应');
  }
  return proof.type;
}

export function packagedDemo(rel,md,file,beijing){
  const day=beijing(rel.published_at),body=rel.body||'';
  if(!day||typeof rel.tag_name!=='string'||!rel.tag_name||rel.draft!==false||rel.prerelease!==false||!validPath(file)||
     !(md.includes(']('+file+')')||md.includes('src="'+file+'"'))||!rel.html_url.endsWith('/releases/tag/'+rel.tag_name)||
     /coming soon|not yet available|planned demo|预告|即将发布|稍后上传|尚未开放/i.test(body))return;
  const assets=releasedFiles(rel,day,beijing);
  const motion=motionExample(rel,md,file,assets);
  if(motion)return motion;
  const replay=offlineReplay(rel,md,file,assets);
  if(replay)return replay;
  const exercise=offlineExercise(rel,md,file,assets);
  if(exercise)return exercise;
  if(!md.includes(']('+file+')'))return;
  const recorded=recordedCase(rel,md,file,assets);
  if(recorded)return recorded;
  const viewer=sampleViewer(rel,md,file,assets);
  if(viewer)return viewer;
  const snapshot=interactiveSnapshot(rel,md,file,assets);
  if(snapshot)return snapshot;
  // Walk-through: original input + actual exported result, linked
  // from the public distribution and the same version of its documentation.
  const walk=labelLinks(md,'.html').find(m=>/walkthrough|图解演示|操作演示|分步演示/i.test(m[1])&&body.includes(m[2]));
  const input=labelLinks(md,'.svg').find(m=>/原始|sample|input/i.test(m[1]));
  const result=labelLinks(md,'.png').some(m=>/真实导出|actual export|exported result/i.test(m[1])&&m[2]===file);
  const pkg=assets.find(a=>a.size>10000&&/^application\/(?:zip|x-zip-compressed)\b/i.test(a.content_type)&&
    /\.zip$/i.test(a.name)&&body.includes(a.name)&&/browser|web[-_]|portable/i.test(a.name));
  if(walk&&input&&result&&pkg&&/first public release|首次公开发布/i.test(body)&&
     /\bwalkthrough\b|分步演示|图解演示/i.test(body)&&/\bimport\b.{1,220}\b(?:export|exported)\b.{0,32}\bverified\b/i.test(body)&&
     assets.some(a=>/^sha256sums?(?:\.txt)?$/i.test(a.name)&&body.includes(a.name)))
    return {type:'worked-export',path:walk[2],input:input[2],asset:pkg.name};
  // An offline interactive demo must explain a specific, reproducible
  // change of state. A binary installer or a screenshot gallery is not one.
  const app=assets.find(a=>/^text\/html(?:;|$)/i.test(a.content_type)&&a.size>10000&&/\.html$/i.test(a.name)&&
    md.includes(']('+a.browser_download_url+')')&&body.includes(a.name));
  const sample=labelLinks(md,'.js').find(m=>/demo-data|example-data|sample-data/i.test(m[2]));
  const view=labelLinks(md,'.html').find(m=>/画布|预览|交互|preview|canvas|interactive/i.test(md.split('\n').find(l=>l.includes(']('+m[2]+')'))||''));
  const action=[...body.matchAll(/「([^」\n]{2,22})」/g)].map(m=>m[1]).find(s=>md.includes('「'+s+'」'));
  const state=pairs(body).find(p=>pairs(md).some(q=>p[1]===q[1]&&p[2]===q[2])&&
    md.split('\n').some(line=>line.includes(']('+file+')')&&line.includes(p[2])));
  if(app&&sample&&view&&action&&state&&/交互演示|interactive demo/i.test(body)&&
    /模拟|simulated/i.test(body)&&/模拟|示例数据|simulated/i.test(md))
    return {type:'offline-sample',path:view[2],sample:sample[2],action,before:state[1],after:state[2],asset:app.name};
}
export async function textAsset(url,request){
  const r=await request(url,'text');
  need(r.status===200&&r.url===url&&(/^(?:text\/plain|(?:application|text)\/javascript)\b/i.test(r.headers['content-type']||'')||
    url.endsWith('.csv')&&/^text\/csv\b/i.test(r.headers['content-type']||'')||
    url.endsWith('.svg')&&/^image\/svg\+xml\b/i.test(r.headers['content-type']||''))&&
    r.bytes?.length>0&&r.bytes.length<=1024*1024,'未读到同版本原始演示材料');
  return new TextDecoder('utf-8',{fatal:true}).decode(r.bytes);
}
export async function verifyPackage(x,proof,file,read,history,filmSize,readExercise,motionHead){
  need(x.eventSourceUrl===x.sourceUrl&&!x.video,'操作示例或图解不能充当视频或外部播放器');
  if(['recorded-report','motion-comparison'].includes(proof.type))
    return verifyMotion(x,proof,file,read,history,filmSize,motionHead);
  if(proof.type==='offline-exercise'){
    need(await history(file,true),'配图并非本次演示首次发布');
    if(!proof.distributed)need(await history(proof.path,true),'离线演示与本次发布不同日');
    const html=proof.distributed?await readExercise(proof):await read(proof.path);
    return verifyExercise(x,proof,html,clearHTML(html),read);
  }
  need(await history(file),'配图并非本次演示首次发布');
  const body=await read(proof.path),plain=clearHTML(body),copy=x.content||'';
  if(proof.type==='recorded-case')return verifyCase(x,proof,body,read,history,filmSize);
  if(proof.type==='sample-viewer')return verifyViewer(x,proof,body,plain,read,history);
  if(proof.type==='offline-replay'){
    need(await history(proof.path,true),'离线演示历史与公开发布日不一致');
    return verifyReplay(x,proof,body,plain);
  }
  if(proof.type==='interactive-snapshot'){
    need(await history(proof.path),'互动样例并非本次首次公开');
    verifySnapshot(x,body,plain);
    return proof.type;
  }
  if(proof.type==='offline-sample'){
    const sample=await read(proof.sample);
    const buttons=[...plain.matchAll(/<button\b[^>]{0,900}>\s*([^<]{1,80})\s*<\/button>/gi)].map(m=>m[1].trim());
    need(buttons.includes(proof.action)&&[proof.before,proof.after].every(s=>sample.includes(s)&&copy.includes(s))&&
      sample.includes(proof.action)&&copy.includes(proof.action)&&/模拟|示例数据/.test(copy),'同版按钮、示例数据和稿件的操作结果不符');
  }else{
    need(await history(proof.path),'图解与原始发布不同日');
    const steps=[...plain.matchAll(/<button\b[^>]{0,360}\bdata-step="(\d{1,2})"[^>]{0,110}>\s*([^<]{1,50})<\/button>/gi)];
    const input=proof.input.split('/').at(-1),output=file.split('/').at(-1);
    need(steps.length>=3&&steps.length<=16&&steps.every((m,i)=>Number(m[1])===i)&&
      /导入|import/i.test(steps[0][2])&&/导出|export/i.test(steps.at(-1)[2])&&
      new RegExp("['\\x22]"+escapeRe(input)+"['\\x22]").test(body)&&
      new RegExp("['\\x22]"+escapeRe(output)+"['\\x22]").test(body)&&
      /真实导出|actual export/i.test(body)&&/导入/.test(copy)&&/导出/.test(copy)&&/图解|分步示例/.test(copy),
      '图解缺连续步骤、原始输入或真实导出结果');
    const original=await read(proof.input);
    need(/<svg\b/i.test(original)&&!/<(?:image|script|foreignObject|iframe)\b|(?:xlink:)?href\s*=/i.test(original),'示例输入不是独立原图');
  }
  return proof.type;
}

// Language selectors can render a real film on an otherwise nearly empty
// page. Keep the 200-character rule for every article and primary source.
// Only a versioned, hash-checked dual-language screencast can use this path.
export function captionedPair(rel,project,md,beijing){
  if(!rel||rel.draft!==false||rel.prerelease!==false||!project||!rel.tag_name||
    rel.html_url!=='https://github.com/'+project+'/releases/tag/'+rel.tag_name)return;
  const day=beijing(rel.published_at),body=rel.body||'';
  const root='https://'+project.split('/')[0].toLowerCase()+'.github.io/'+project.split('/')[1]+'/';
  const en=root+'?lang=en',zh=root+'?lang=zh-CN';
  if(!day||!body.includes(']('+en+')')||!body.includes(']('+zh+')')||!md.includes(en)||
    !/\bwatch the [1-9]\d{0,3}-second demo\b/i.test(body)||!/\bcaptions\b/i.test(body)||
    !/\bfictional account\b/i.test(body)||!/\bsimulated AI responses\b/i.test(md)||
    /coming soon|not yet available|will publish|unreleased/i.test(body))return;
  const assets=releasedFiles(rel,day,beijing).filter(a=>a.size>10000&&a.content_type==='video/mp4'&&
    /^[\w-]+-(?:en|zh-CN)\.mp4$/.test(a.name));
  const english=assets.find(a=>a.name.endsWith('-en.mp4'));
  const chinese=assets.find(a=>a.name.endsWith('-zh-CN.mp4'));
  if(assets.length!==2||!english||!chinese||english.name.replace(/-en\.mp4$/,'-zh-CN.mp4')!==chinese.name||
    english.digest===chinese.digest||!md.includes(']('+english.browser_download_url+')'))return;
  return {type:'captioned-player',root,zh,en,english,chinese};
}
export async function verifyPair(x,pair,zhText,manifest,script,player,request){
  const {root,zh,english,chinese}=pair;
  need(x.video?.url===zh&&x.eventSourceUrl===x.sourceUrl&&player?.player===true&&
    player.clips?.length===1&&player.clips[0]===root+english.name&&player.links?.includes(zh)&&
    player.links?.includes(english.browser_download_url),'发布演示必须为本版本的中英双语播放器');
  need(zhText.includes(zh)&&zhText.includes(']('+chinese.browser_download_url+')')&&
    /虚构(?:账号|账户|帐户)/.test(x.content||'')&&/模拟.{0,5}AI|AI.{0,6}模拟/.test(x.content||''),'须注明演示账号与 AI 输出为模拟');
  const lines=manifest.trim().split(/\r?\n/).map(l=>l.trim().split(/\s+/));
  const prefix=english.name.replace(/en\.mp4$/,'');
  const control=js=>js.includes("new URLSearchParams(location.search).get('lang') === 'zh-CN'")&&
    js.includes("? 'zh-CN' : 'en'")&&js.includes("const base = '"+prefix+"' + lang;")&&
    js.includes("player.src = base + '.mp4';")&&/\bselectVideo\(\);/.test(js);
  need(control(script)&&lines.length===2&&[english,chinese].every(f=>lines.some(([hash,name])=>name===f.name&&
    'sha256:'+hash===f.digest)),'播放器选项、影片或版本摘要不符');
  const page=await request(zh,'page'),html=clearHTML(page.bytes?.toString('utf8')||'');
  const scripts=[...(page.bytes?.toString('utf8')||'').replace(/<!--[\s\S]*?-->/g,'')
    .matchAll(/<script\b[^>]{0,320}\bsrc="(player\.js(?:\?v=\d{1,6})?)"[^>]*>/gi)];
  need(page.status===200&&page.url===zh&&/^text\/html\b/i.test(page.headers['content-type']||'')&&
    /<video\b[^>]*\bcontrols\b/i.test(html)&&scripts.length===1,'发布方页面未加载指定播放器');
  const jsURL=root+scripts[0][1],live=await request(jsURL,'page');
  need(live.status===200&&live.url===jsURL&&/^(?:text|application)\/javascript\b/i.test(live.headers['content-type']||'')&&
    live.bytes?.length<65536&&control(live.bytes.toString('utf8')),'在线播放器不能切换到已核实的中文版本');
  const url=root+chinese.name;
  const film=await request(url,'video',{method:'HEAD'});
  need(film.status===200&&film.url===url&&/^video\/mp4\b/i.test(film.headers['content-type']||'')&&
    Number(film.headers['content-length'])===chinese.size,'中文影片已失效或与原版附件字节数不符');
  return {type:'captioned-player',url:zh};
}
