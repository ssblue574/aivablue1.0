// Only public, inert text and HEAD metadata are used. Release notes alone
// are never proof of a demonstration. Never run an example or fetch a binary.
import { requestPublic } from './fetch-cover.mjs';
import {releasedFiles,packagedDemo,verifyPackage,textAsset,captionedPair,verifyPair,directFilms,verifyDirectFilm,exerciseText,releasedSubtitles} from './demo-package.mjs';
export const releaseUrl=/^https:\/\/github\.com\/([a-z0-9-]+\/[\w.-]+)\/releases\/tag\/([\w.+-]{1,96})$/i;
const shaPattern=/^[a-f0-9]{40}$/;
const exact=(a,b)=>typeof a==='string'&&a.toLowerCase()===b.toLowerCase();
const need=(value,message)=>{if(!value)throw Error(message)};
export function beijing(utc) {
  if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(utc)||!Number.isFinite(Date.parse(utc)))return;
  return new Date(Date.parse(utc)+28800000).toISOString().slice(0,10);
}
export async function publicJson(url,request=requestPublic) {
  const r=await request(url,'json');
  if(r.status!==200||r.url!==url||!/^application\/json\b/i.test(r.headers['content-type']||''))
    throw Object.assign(Error('公开发布记录不可核实 HTTP '+r.status),{status:r.status});
  return JSON.parse(r.bytes.toString('utf8'));
}
const unsafePath=p=>!p||p.split('/').some(d=>!d||d==='..'||d==='.');
// The release API is also a publisher manifest. In the absence of a
// Markdown download link, require the exact attachment, a digest, a
// same-day upload and an independently described worked example at the tag.
function listedDemo(release,md){
  const date=beijing(release.published_at),body=release.body||'';
  if(!date||!releaseUrl.test(release.html_url)||release.draft!==false||
     release.prerelease!==false||!Array.isArray(release.assets))return;
  const prefix=release.html_url.replace('/releases/tag/','/releases/download/')+'/';
  const assets=release.assets.filter(a=>a.state==='uploaded'&&Number.isSafeInteger(a.size)&&a.size>10000&&
    /^[a-z0-9][\w.-]{0,99}\.(?:html|mp4)$/i.test(a.name)&&a.browser_download_url===prefix+a.name&&
    beijing(a.created_at)===date&&beijing(a.updated_at)===date&&/^sha256:[\da-f]{64}$/.test(a.digest)&&
    release.assets.filter(b=>b.name===a.name).length===1);
  const hasName=name=>body.split(/[^a-z0-9._-]+/i).some(t=>t===name||t===name+'.');
  const html=assets.find(a=>/^text\/html(?:;|$)/i.test(a.content_type)&&a.name.endsWith('.html')&&hasName(a.name));
  if(html&&/\b(?:demo|example|walkthrough)\b/i.test(body)&&/\b(?:open|choose|try|play)\b/i.test(body)&&
      /\b(?:offline|interactive|self-contained)\b/i.test(body)&&/\b(?:demo|example)\b/i.test(md)){
    const listening=/\b(?:compare|play|listen)\b/i.test(body)&&/\b(?:generated|synthesized) (?:tones|sounds|samples)/i.test(body)&&
      /\b(?:pitch|harmonic|frequency)\b/i.test(body)&&/\b(?:pitch|harmonic|frequency)\b/i.test(md)&&
      /\b(?:hear|listen|playback)\b/i.test(md)&&/\b(?:generated|synthetic|synthesized)\b/i.test(md);
    const shown=/\brecorded demo\b/i.test(body)&&/\b(?:fix|test|compare|measure|render|export)\b/i.test(body)&&
      /\b(?:press|select|play|click)\b/i.test(md)&&
      [...body.matchAll(/\b(\d{1,5} (?:characters?|pixels?|frames?|samples?|steps?))\b/gi)].some(m=>md.includes(m[1]))&&
      assets.some(a=>a.name.endsWith('.mp4')&&a.content_type==='video/mp4'&&hasName(a.name));
    if(listening||shown)return {type:'interactive',path:html.name};
  }
  for(const a of assets.filter(x=>x.content_type==='video/mp4'&&x.name.endsWith('.mp4')&&hasName(x.name))){
    const seconds=body.match(/\b([1-9]\d{0,3})[- ]second (?:product |technical )?(?:demo|walkthrough)\b/i)?.[1];
    if(!seconds||+seconds<5||!md.includes(seconds+'-second demo')||!/\b(?:watch|view)\b/i.test(md)||
       !/\b(?:select|convert|turn|render|export|download)\b/i.test(body)||
       !/\b(?:interactive|animated|recorded)\b/i.test(body))continue;
    const path=[...md.matchAll(/\]\(([\w./-]+\.mp4)\)/gi)].map(m=>m[1])
      .find(p=>!unsafePath(p)&&p.split('/').at(-1)===a.name);
    if(path&&/\b(?:presets?|click|export|download|render|preview)\b/i.test(md))
      return {type:'attachment',path,size:a.size};
  }
}
export function releaseDemo(release,markdown) {
  const body=release.body||'';
  if(/\b(?:demo|walkthrough|example)\b.{0,50}(?:coming soon|next week|not yet available|to be announced)/i.test(body))return;
  const listed=listedDemo(release,markdown);
  if(listed)return listed;
  const example=release.assets?.find(a=>a.state==='uploaded'&&a.size>0&&/^[\w.-]+\.html$/i.test(a.name)&&
    exact(a.browser_download_url,release.html_url.replace('/releases/tag/','/releases/download/')+'/'+a.name)&&
    body.toLowerCase().includes(a.browser_download_url.toLowerCase()));
  if(example&&/\b(?:example|demo|sample)s?\b/i.test(body)&&/\b(?:open|try|explore)\b/i.test(body)&&
      /\b(?:compare|select|drag|rotate|adjust|choose)\b/i.test(body)&&
      /\b(?:rotate|slider|drag|select|choose|interact)\b/i.test(markdown))return {type:'interactive',path:example.name};
  if(/\[(?:watch (?:the |our )?)?(?:walkthrough|demo|demonstration)\]\(https:\/\/(?:www\.youtube\.com\/watch\?v=|youtu\.be\/)[\w-]{11}\)/i.test(body)&&
      /\b(?:render|compile|run|export)\b/i.test(body)&&/[\w-]+\.(?:mp4|webm)\b/i.test(body)&&
      /\b(?:scene|example|demo|loop)s?\b/i.test(body)&&(/\b(?:run|try|watch) (?:the |a )?demo\b/i.test(markdown)||
        (/\brun your first scene\b/i.test(markdown)&&/\bplay the result\b/i.test(markdown)&&
        [...body.matchAll(/\b[\w-]+\.(?:mp4|webm)\b/gi)].some(([video])=>markdown.includes(video))))&&
      /\b(?:render|preview|output)\b/i.test(markdown))return {type:'worked'};
}
// Static instructions must describe what is being done in the recording.
// Files from another project or an undated README animation are insufficient.
export function recording(markdown,project) {
  const root='https://'+project.replace('/','.github.io/')+'/';
  for(const [url] of markdown.matchAll(/https:\/\/[\w-]+\.github\.io\/[\w.-]+\/[\w./-]+\.mp4\b/g)){
    const path=url.slice(root.length);
    if(url.startsWith(root)&&!unsafePath(path)&&markdown.includes(root+'#demo')&&
      /(?:watch|see).{1,80}\bdemo\b.{1,100}(?:using|with|by| on )/i.test(markdown))
      return {type:'player',path:'docs/'+path,url,root};
  }
  for(const [,tag,path] of markdown.matchAll(/(<img\b[^>]{0,1024}\bsrc="([\w./-]+\.gif)"[^>]{0,1024}>)/gi)){
    const alt=tag.match(/\balt="([^"]+)"/i)?.[1]||'';
    if(!unsafePath(path)&&/\b(?:clicking|dragging|selecting|typing|recording|drawing)\b/i.test(alt)&&
      /\b(?:to|and|into)\b.{1,24}\b(?:compress|convert|render|build|generate|export|transform|create|edit)\b/i.test(alt))
      return {type:'animation',path};
    // A captioned end-to-end recording with explicit sample data and
    // a separate result gallery. A logo, teaser or lone GIF is insufficient.
    if(!unsafePath(path)&&/\b(?:creating|loading|opening|importing)\b.{1,80}\b(?:demo|sample|mock) data\b.{1,60}\b(?:browsing|editing|reviewing)\b.{1,60}\bexporting\b.{0,30}\b(?:PDF|CSV|XLSX|PNG)\b/i.test(alt)&&
      /\ball screenshots\b.{1,80}\b(?:demo|sample|mock) data\b/i.test(markdown)&&
      new Set([...markdown.matchAll(/!\[[^\]\n]{10,160}\]\(([\w./-]+\.(?:png|jpe?g|webp))\)/gi)]
        .map(m=>m[1]).filter(p=>!unsafePath(p))).size>=2)
      return {type:'recorded-export',path,format:alt.match(/\bexporting\b.{0,30}\b(PDF|CSV|XLSX|PNG)\b/i)[1].toUpperCase()};
  }
}
export async function tagCommit(api,tag,request=requestPublic) {
  let ref=await publicJson(api+'/git/ref/tags/'+encodeURIComponent(tag),request);
  if(ref.object?.type==='tag'&&shaPattern.test(ref.object.sha))
    ref=await publicJson(api+'/git/tags/'+ref.object.sha,request);
  need(ref.object?.type==='commit'&&shaPattern.test(ref.object.sha),'未找到正式版本对应修订号');
  return ref.object.sha;
}
// These recordings are evidence of a presentation, not availability of a
// finished product. Validate its file history and media type independently.
export function publishedMovie(rel,project,md,localized=''){
  const {body='',tag_name:tag}=rel;
  const normal=body.replace(/[\u00a0\u202f]/g,' ');
  const preview=normal.match(/\[Watch the (\d{1,4})-second (?:product |technical )?demo\]\((https:\/\/github\.com\/[^)\s]+\.mp4)\)/i)||
    normal.match(/\[Full demo\s*·\s*(\d{1,4})s\]\((https:\/\/github\.com\/[^)\s]+\.mp4)\)/i);
  const root='https://github.com/'+project+'/blob/'+tag+'/';
  if(preview&&Number(preview[1])>=5&&preview[2].startsWith(root)&&
      /\b(?:hold|drag|type|select|press)\b/i.test(body)&&/\b(?:enter|type|generat|display|open|return)\w*\b/i.test(body)&&
      /\b(?:in the clip|recorded example|demonstration clips)\b/i.test(md)&&
      /\b(?:adjusting|selecting|choosing|dragging|tapping)\b/i.test(md)){
    const file=preview[2].slice(root.length);
    if(!unsafePath(file)&&/^[\w./-]+\.mp4$/.test(file)&&md.includes('href="'+file+'"'))
      return {type:'release-film',path:file};
  }
  const link=localized.match(/\[直接打开 MP4\]\(([\w./-]+\.mp4)\)/);
  const id=localized.match(/https:\/\/github\.com\/user-attachments\/assets\/([a-f\d-]{36})\b/i)?.[1];
  if(link&&id&&!unsafePath(link[1])&&md.includes('(README.zh-CN.md)')&&
    /\bVideo Walkthrough\b/i.test(md)&&/generated live (?:via|with|using) (?:our|the)/i.test(md)&&
    /现场生成|演示生成|现场制作/.test(localized)&&/配音|字幕|音频/.test(localized)&&/导出|跳播|高亮/.test(localized))
    return {type:'localized-film',path:link[1],id};
}

// A download in a pinned public repository is not a player. GitHub serves
// .mp4 files as octet-stream. In that case corroborate the same regular
// file and exact byte count in the immutable, non-truncated Git tree.
// Player responses (including embeds) still require actual video/mp4.
export async function sourceFilmSize(project,revision,path,request=requestPublic){
  if(!/^[a-z0-9-]+\/[a-z0-9][\w.-]*$/i.test(project)||!shaPattern.test(revision)||
      unsafePath(path)||!/^[\w./-]+\.mp4$/.test(path))return;
  const target='https://raw.githubusercontent.com/'+project+'/'+revision+'/'+path;
  const film=await request(target,'video',{method:'HEAD'});
  const size=Number(film.headers?.['content-length']);
  if(film.status!==200||film.url!==target||!Number.isSafeInteger(size)||size<=10000)return;
  const type=film.headers?.['content-type']||'';
  if(/^video\/mp4(?:;|$)/i.test(type))return size;
  if(!/^application\/octet-stream(?:;|$)/i.test(type))return;
  const tree=await publicJson('https://api.github.com/repos/'+project+'/git/trees/'+revision+'?recursive=1',request);
  if(tree?.truncated!==false||tree.sha!==revision||!Array.isArray(tree.tree))return;
  const found=tree.tree.filter(row=>row.path===path);
  if(found.length===1&&found[0].type==='blob'&&found[0].mode==='100644'&&
    shaPattern.test(found[0].sha)&&found[0].size===size)return size;
}
async function verifyMovie(x,movie,api,revision,tag,project,page,request){
  const history=await publicJson(api+'/commits?path='+encodeURIComponent(movie.path)+'&sha='+revision+'&per_page=6',request);
  need(Array.isArray(history)&&history.length>0&&history.length<6&&
    history.every(c=>beijing(c.commit?.committer?.date)===x.occurredAt),'演示材料没有可核验的同日首次公开记录');
  const size=await sourceFilmSize(project,revision,movie.path,request);
  need(size,'演示节目文件与发布者的原始版本或字节数未能吻合');
  if(movie.type==='release-film'){
    need(!x.video&&x.eventSourceUrl===x.sourceUrl&&await tagCommit(api,tag,request)===revision,'演示发布页与版本不符，视频须有实测播放器');
  }else{
    const event='https://github.com/'+project+'/blob/'+revision+'/README.zh-CN.md';
    need(x.video?.url===event&&x.eventSourceUrl===event,'需要官方同版中文视频演示页');
    const player=await page(event);
    const src=player.links?.find(link=>{
      try{
        const u=new URL(link);
        return u.origin==='https://private-user-images.githubusercontent.com'&&!u.username&&!u.password&&
          u.pathname.endsWith('-'+movie.id+'.mp4');
      }catch{return false}
    });
    need(player.player&&src,'演示页未加载原作者同一条视频');
    const response=await request(src,'video',{method:'HEAD'});
    need(response.url===src&&response.status===200&&/^video\/mp4\b/i.test(response.headers['content-type'])&&
      Number(response.headers['content-length'])===size,'播放器和源文件不一致');
  }
  return movie.type;
}


// Some renderers publish a checksummed release manifest, a working
// player and a machine-readable render report, without a Markdown MP4 link.
// A report or downloadable attachment alone is never a video entry.
export function reportedFilm(rel,md){
  const match=releaseUrl.exec(rel.html_url);
  if(!match||rel.prerelease!==false||rel.draft!==false||!Array.isArray(rel.assets))return;
  const day=beijing(rel.published_at),project=match[1];
  const root='https://'+project.split('/')[0].toLowerCase()+'.github.io/'+project.split('/')[1]+'/';
  const body=rel.body||'';
  if(!day||!body.includes(root)||!md.includes(root)||!/\blive demo\b/i.test(body)||
      !/\b(?:render|export|encode|generate)\b/i.test(body)||!/\b(?:example|walkthrough)\b/i.test(md)||
      !/\b(?:render|preview|export)\b/i.test(md)||/\b(?:coming soon|not yet available|unreleased)\b/i.test(body))return;
  const prefix=rel.html_url.replace('/releases/tag/','/releases/download/')+'/';
  const clips=rel.assets.filter(a=>a.state==='uploaded'&&a.content_type==='video/mp4'&&
    /^[a-z0-9][\w.-]{0,95}\.mp4$/i.test(a.name)&&Number.isSafeInteger(a.size)&&a.size>10000&&
    beijing(a.created_at)===day&&beijing(a.updated_at)===day&&a.browser_download_url===prefix+a.name&&
    /^sha256:[\da-f]{64}$/.test(a.digest)&&body.split('\n').some(line=>line.includes(a.name)&&
      line.includes(a.digest.slice(7))&&/\b(?:example|render|demonstration|demo|sample)\b/i.test(line)));
  if(clips.length!==1)return;
  const file=clips[0];
  return {type:'reported-film',root,file:file.name,size:file.size,digest:file.digest.slice(7)};
}
async function verifyReported(x,film,rel,md,revision,page,request){
  const {root,file,size,digest}=film,watch=x.video?.url;
  const [,project,tag]=releaseUrl.exec(x.sourceUrl),api='https://api.github.com/repos/'+project;
  const sub=watch?.startsWith(root)&&watch.slice(root.length);
  need(sub&&!unsafePath(sub)&&/^[\w./-]+\.html$/.test(sub)&&x.eventSourceUrl===watch&&
    (md.includes('\x60'+sub+'\x60')||md.includes(']('+watch+')')),'须使用发布方同版说明所列的具体演示页');
  need(await tagCommit(api,tag,request)===revision,'演示与发布版本不匹配');
  const player=await page(watch);
  const videos=(player.clips||[]).filter(url=>url.startsWith(root)&&url.endsWith('/'+file));
  need(player.player&&videos.length===1,'未见唯一的原版演示播放器');
  const src=videos[0],local=src.slice(root.length);
  const report=src.replace(/\.mp4$/,'.report.json');
  need(!unsafePath(local)&&/^[\w./-]+\.mp4$/.test(local)&&player.links?.includes(report),'缺同源视频报告链接');
  const proof=await publicJson(report,request),video=proof?.output?.video;
  need(proof.tool?.version===tag.replace(/^v/,'')&&beijing(proof.generatedAt)===x.occurredAt&&
    video?.file===file&&video.bytes===size&&video.sha256===digest&&Number.isInteger(video.frames)&&
    Number.isFinite(video.duration)&&video.duration>0&&Number.isFinite(video.fps)&&video.fps>0&&
    video.frames===Math.round(video.duration*video.fps),'视频报告与发布附件的版本、日期、帧或摘要不一致');
  const path='docs/'+local;
  const history=await publicJson(api+'/commits?path='+encodeURIComponent(path)+'&sha='+revision+'&per_page=2',request);
  need(Array.isArray(history)&&history.length===1&&beijing(history[0].commit?.committer?.date)===x.occurredAt&&
    await sourceFilmSize(project,revision,path,request)===size,'原版演示记录、日期或大小不符');
  const actual=await request(src,'video',{method:'HEAD'});
  need(actual.status===200&&actual.url===src&&/^video\/mp4(?:;|$)/i.test(actual.headers['content-type'])&&
    Number(actual.headers['content-length'])===size,'视频播放器与已核演示文件不一致');
  return film.type;
}


// Some projects illustrate a newly delivered workflow with labelled controls.
// Match a real three-step sequence in both documents. The new screenshot,
// program/demo and release tag must all belong to the same commit.
export function guidedDemo(rel,md,file) {
  const match=releaseUrl.exec(rel.html_url),day=beijing(rel.published_at);
  if(!day||!match||rel.draft!==false||rel.prerelease!==false||rel.tag_name!==match[2]||
     !file||unsafePath(file)||!/^[\w./-]+\.(?:png|jpe?g|webp)$/i.test(file))return;
  const body=rel.body||'',project=match[1];
  if(/\b(?:coming soon|planned demo|not yet available|unreleased|will demonstrate)\b/i.test(body))return;
  const plain=t=>t.replace(/\*+/g,'').replace(/\s+/g,' ');
  const a=plain(body),b=plain(md);
  const root='https://'+project.split('/')[0].toLowerCase()+'.github.io/'+project.split('/')[1]+'/';
  const destination=[...body.matchAll(/\[Try [^\]\n]{2,60}\]\((https:\/\/[^\s)]+)\)/g)]
    .map(m=>m[1]).find(url=>url.startsWith(root)&&/^#[\w-]{2,55}$/.test(url.slice(root.length))&&md.includes(']('+file+')]('+url+')'));
  if(destination&&/\b(?:demo|fictional|sample|example)\b/i.test(a)&&
    /\b(?:choose|click|select|press)\b.{1,180}\b(?:see|view|show|watch|result)\b/i.test(a)){
    const steps=[...body.matchAll(/\*\*([a-z][a-z\d -]{1,36} → [a-z][a-z\d -]{1,36} → [a-z][a-z\d -]{1,36})\*\*/gi)]
      .map(m=>m[1]).find(s=>b.includes(s)&&new Set(s.split(' → ')).size===3);
    const assets=rel.assets?.filter(x=>x.state==='uploaded'&&/^text\/html(?:;|$)/.test(x.content_type)&&
      /^[a-z][\w.-]{1,80}\.html$/i.test(x.name)&&Number.isSafeInteger(x.size)&&x.size>10000&&
      beijing(x.created_at)===day&&beijing(x.updated_at)===day&&/^sha256:[\da-f]{64}$/.test(x.digest)&&
      x.browser_download_url===rel.html_url.replace('/releases/tag/','/releases/download/')+'/'+x.name&&
      (md.includes(']('+x.browser_download_url+')')||md.includes('](https://github.com/'+project+'/releases/latest/download/'+x.name+')')));
    if(steps&&assets?.length===1)
      return {type:'guided-example',path:assets[0].name,steps:steps.split(' → '),anchor:destination.slice(root.length)};
  }
  // Updated footage at an old filename is evidence only for a first shown
  // control with a brand-new, matching still. Never count it as a video player.
  const sequence=a.match(/\bdemonstrates? (?:the )?(?:live )?([a-z0-9-]{2,18} → [a-z0-9-]{2,18} → [a-z0-9-]{2,18})\b/i)?.[1];
  if(!sequence||new Set(sequence.split(' → ')).size!==3||!b.includes(sequence)||
     !/\bregenerated\b.{0,120}\bdemo video\b/i.test(a)||!/\b(?:adds|introduces)\b/i.test(a)||
     !/scripted (?:UI )?tour/i.test(b)||!/\btour\b.{0,32}\binjects events/i.test(a))return;
  const change=sequence.split(' → ')[1];
  const still=md.split('\n').some(line=>line.includes(change+']('+file+')'));
  const paths=[...md.matchAll(/\[.{0,24}Watch the ([1-9]\d{0,3})-second demo[^\n]{0,200}?\]\(([\w./-]+\.mp4)\)/ig)];
  if(still&&paths.length===1&&Number(paths[0][1])>=5&&!unsafePath(paths[0][2])&&md.includes('href="'+paths[0][2]+'"'))
    return {type:'recorded-tour',path:paths[0][2],change};
}
async function verifyGuide(x,guide,api,tag,revision,folder,file,request){
  need(!x.video&&x.eventSourceUrl===x.sourceUrl&&await tagCommit(api,tag,request)===revision,
    '交互样例或操作录制不能充当视频播放器，须核对原版');
  const history=async p=>publicJson(api+'/commits?path='+encodeURIComponent(p)+'&sha='+revision+'&per_page=2',request);
  const art=await history(file);
  need(Array.isArray(art)&&art.length===1&&art[0].sha===revision&&beijing(art[0].commit?.committer?.date)===x.occurredAt,
    '未取得本次发布首次新增的演示界面图');
  const doc=await publicJson(api+'/commits/'+revision,request);
  const touched=(name,modes)=>doc.files?.some(r=>r.filename===name&&modes.includes(r.status)&&shaPattern.test(r.sha));
  need(doc.sha===revision&&touched(file,['added'])&&touched(guide.path,['added','modified']),
    '配图和演示材料未随本版同时发布');
  if(guide.type==='guided-example'){
    const resp=await request(folder+guide.path,'text');
    const body=resp.bytes?.toString('utf8')||'';
    const ui=body.replace(/<!--[\s\S]*?-->|<(script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
    const buttons=[...ui.matchAll(/<button\b[^>]{0,1000}>\s*([^<]{1,80})\s*<\/button>/gi)].map(m=>m[1].trim());
    need(resp.status===200&&resp.url===folder+guide.path&&/^text\/plain\b/i.test(resp.headers['content-type']||'')&&
      body.includes(guide.anchor)&&guide.steps.every(s=>buttons.includes(s)),'同版操作样例未见对应的控件和入口');
  } else {
    need(/模拟(?:输入|操作|按键)|脚本(?:输入|驱动|操作|模拟)/.test(x.content||'')&&x.content.includes(guide.change),
      '脚本演示必须披露模拟操作和本版新增功能');
    const historyRows=await history(guide.path);
    need(historyRows[0]?.sha===revision&&beijing(historyRows[0]?.commit?.committer?.date)===x.occurredAt&&
      await sourceFilmSize(releaseUrl.exec(x.sourceUrl)[1],revision,guide.path,request),'录制材料没有在本版实际更新');
  }
  return guide.type;
}

// Secondary license, release API and media probes run *after* HTML checking.
// Propagate only genuine transport outages to the existing gate retry queue.
// A bad tag, stale recording, forbidden URL or malformed response still fails.
// Some first releases publish a set of screen recordings on the author's
// Pages site. The README links the illustrated manual, not a still directly.
// The gallery, release and manual must be from the same publisher and tag.
const reservedArt=s=>/(?:screenshots?|images?|artwork|assets).{0,80}(?:not covered|excluded|not licensed|all rights reserved|may not be reproduced)|图片.{0,40}(?:禁止转载|保留所有权利|不在许可范围内)/i.test(s);
export function linkedManual(md){
  const manuals=[...md.matchAll(/\]\((docs\/(?:USER[_-]GUIDE|MANUAL|user-guide|manual)(?:\.zh-CN)?\.md)\)/g)].map(m=>m[1]);
  return manuals.find(p=>p.endsWith('.zh-CN.md'))||manuals[0];
}
export function manualPictures(md){
  if(!md||reservedArt(md))return [];
  const entries=[...md.replace(/<!--[\s\S]*?-->/g,'').matchAll(/!\[([^\]\n]{3,120})\]\((assets\/(?:manual|screenshots)\/[\w-]{2,80}\.(?:png|jpe?g|webp))\)/gi)];
  return [...new Set(entries.filter(m=>!/(?:icon|badge|logo|mascot|avatar|sponsor|partner|donate|stock photo|第三方供图)/i.test(m[1]+' '+m[2]))
    .map(m=>'docs/'+m[2]))].slice(0,20);
}
export function walkthroughSet(rel,project,md){
  const [owner,name]=project.split('/');
  const root='https://'+owner.toLowerCase()+'.github.io/'+name+'/';
  const guide=linkedManual(md),body=rel.body||'';
  if(!guide||rel.draft!==false||rel.prerelease!==false||!beijing(rel.published_at)||!releaseUrl.test(rel.html_url)||
    !exact(rel.html_url,'https://github.com/'+project+'/releases/tag/'+rel.tag_name)||
    !/\b(?:first public|initial public|first stable) (?:open[- ]source )?release\b/i.test(body)||
    !body.includes(']('+root+')')||!md.includes(']('+root+')')||reservedArt(md)||reservedArt(body)||
    !/\b(?:real-screen|screen-recorded|actual screen|live screen) (?:clips|videos|recordings)\b/i.test(md))return;
  const actions=[...body.matchAll(/^[-*]\s+\*\*([^\n*]{4,90})\*\*\s+[—–-]\s+([^\r\n]{24,260})/gm)]
    .filter(m=>md.includes(m[0])&&/\b(?:open|select|drag|click|press|choose|search|switch|draw|type|write|export|confirm)\b/i.test(m[2]));
  const numbers=['zero','one','two','three','four','five','six'];
  if(actions.length<2||actions.length>6||new Set(actions.map(m=>m[1])).size!==actions.length||
    !new RegExp('\\b(?:'+actions.length+'|'+numbers[actions.length]+') (?:demo )?(?:videos|clips|recordings)\\b','i').test(body))return;
  return {type:'walkthrough-set',root,guide,total:actions.length};
}
async function verifyWalkthroughs(x,set,api,tag,revision,folder,file,request,readPlayer){
  need(x.eventSourceUrl===x.sourceUrl&&x.video?.url===set.root&&x.verifiedSources.includes(set.root)&&
    x.verifiedSources.includes(folder+set.guide)&&await tagCommit(api,tag,request)===revision,
    '教程、演示页和首发版本必须对应');
  const html=await textAsset(folder+'docs/index.html',request);
  const source=html.replace(/<!--[\s\S]*?-->|<(script|template|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
  const videos=[...source.matchAll(/<video\b([^>]{0,4096})>([\s\S]{1,12000}?)<\/video\s*>/gi)];
  need(videos.length===set.total,'演示播放器数量与首发说明不符');
  const paths=videos.map(([,attrs,inside])=>{
    const tags=[...inside.matchAll(/<source\b([^>]{1,2048})>/gi)];
    const src=tags[0]?.[1].match(/\ssrc=["'](assets\/videos\/[\w-]{2,96}\.mp4)["']/i)?.[1];
    need(/\scontrols(?:\s|=|$)/i.test(attrs)&&!/\s(?:hidden|src|disabled)\b/i.test(attrs)&&
      tags.length===1&&src&&/\stype=["']video\/mp4["']/i.test(tags[0][1]),'原版页面缺可操控的 MP4 样片');
    return src;
  });
  const live=await readPlayer(set.root);
  need(new Set(paths).size===set.total&&live.player===true&&live.clips?.length===set.total&&
    paths.every((path,i)=>live.clips[i]===set.root+path),'实际播放器的录屏与原版发布页不符');
  const tree=await publicJson(api+'/git/trees/'+revision+'?recursive=1',request);
  const entry=path=>{
    const hit=tree?.tree?.filter(r=>r.path===path);
    need(tree?.truncated===false&&tree.sha===revision&&hit?.length===1&&hit[0].type==='blob'&&hit[0].mode==='100644'&&
      shaPattern.test(hit[0].sha)&&Number.isSafeInteger(hit[0].size)&&hit[0].size>3000,'同版本材料不完整');
    return hit[0];
  };
  entry(file);entry(set.guide);
  const films=paths.map(path=>entry('docs/'+path));
  need(new Set(films.map(f=>f.sha)).size===set.total,'重复录屏不能算不同演示');
  for(const path of [file,'docs/assets/videos']){
    const history=await publicJson(api+'/commits?path='+encodeURIComponent(path)+'&sha='+revision+'&per_page=2',request);
    need(Array.isArray(history)&&history.length===1&&shaPattern.test(history[0].sha)&&
      beijing(history[0].commit?.committer?.date)===x.occurredAt,'不能将历史封面或旧演示按新版本计数');
  }
  for(const [i,url] of live.clips.entries()){
    const r=await request(url,'video',{method:'HEAD'});
    need(r.status===200&&r.url===url&&/^video\/mp4(?:;|$)/i.test(r.headers?.['content-type']||'')&&
      films[i].size>10000&&Number(r.headers['content-length'])===films[i].size,'实际演示视频与同版本文件类型或长度不符');
  }
  return {type:set.type,url:set.root};
}

export async function checkOpenDemo(x,page,fetcher=requestPublic,readPlayer=page) {
  const request=async (...args)=>{
    let response;
    try { response=await fetcher(...args); }
    catch(e){
      // A denied answer for the fixed GitHub evidence hosts can invalidate a
      // whole batch on one runner. Keep the denial final for this run. Only
      // an independent, later gate may try the original proof again.
      if(e?.code==='AIVA_DNS_REFUSED' && e.direct===true &&
         ['api.github.com','raw.githubusercontent.com'].includes(e.lookupHost) &&
         new URL(args[0]).origin==='https://'+e.lookupHost){
        throw Object.assign(Error(e.lookupHost+' DNS 指向非公网地址，已停止访问，待后续完整复核'),
          {demoProbe:{result:'dns-refused',provider:e.lookupHost}});
      }
      const temporary=['TimeoutError','AbortError'].includes(e?.name)||
        ['ABORT_ERR','ECONNRESET','EAI_AGAIN','ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT'].includes(e?.code);
      if(!temporary)throw e;
      throw Object.assign(Error('演示证据请求暂时中断，待完整复核'),{demoProbe:{result:'timeout'}});
    }
    // GitHub also reports exhausted API quota as 403. Only a first-party
    // response with an explicit reset is temporary. Never retry on this run.
    if(response.status===403 && response.url===args[0] && args[1]==='json' &&
       new URL(args[0]).origin==='https://api.github.com' &&
       response.headers?.['x-ratelimit-remaining']==='0'){
      const reset=response.headers['x-ratelimit-reset'];
      const retryAt=Number(reset)*1000;
      if(/^\d{10}$/.test(reset)&&retryAt>Date.now()&&retryAt<=Date.now()+86400000){
        throw Object.assign(Error('发布记录接口额度已用尽，等待恢复后完整复核'),
          {demoProbe:{result:'rate-limited',provider:'api.github.com',status:403,retryAt}});
      }
    }
    if([429,502,503,504].includes(response.status)){
      const status=response.status,delay=response.headers?.['retry-after'];
      const retryAt=typeof delay==='string'&&/^\d+$/.test(delay)?Date.now()+Number(delay)*1000:Date.parse(delay);
      const demoProbe={result:status===429?'blocked':'http-error',status};
      if(Number.isSafeInteger(retryAt)&&retryAt>Date.now())demoProbe.retryAt=retryAt;
      throw Object.assign(Error('演示证据服务暂不可用 HTTP '+status),{demoProbe});
    }
    return response;
  };
  const match=releaseUrl.exec(x.sourceUrl);
  need(match,'缺发布方正式版本页');
  const [,project,tag]=match;
  const api='https://api.github.com/repos/'+project;
  const raw='https://raw.githubusercontent.com/'+project+'/';
  const prefix=x.imageSourceUrl?.startsWith(raw)&&x.imageSourceUrl.slice(raw.length);
  const revision=prefix&&prefix.split('/')[0];
  const folder=raw+revision+'/';
  const file=x.imageSourceUrl?.slice(folder.length);
  need(shaPattern.test(revision)&&!unsafePath(file)&&/^[\w./-]+\.(?:png|jpe?g|webp)$/i.test(file)&&
    x.imageLicenseUrl?.startsWith(folder)&&/^LICEN[CS]E(?:-MIT)?(?:\.md|\.txt)?$/i.test(x.imageLicenseUrl.slice(folder.length)),
    '封面和许可需固定在原发布项目同一修订版');
  const readme=folder+'README.md';
  need(x.verifiedSources.includes(readme),'缺同版本演示说明');
  const md=(await page(readme)).text;
  const direct=md.includes(']('+file+')')||md.includes('src="'+file+'"');
  const manual=linkedManual(md);
  need(!reservedArt(md)&&(direct||manual&&x.verifiedSources.includes(folder+manual)&&
    manualPictures((await page(folder+manual)).text).includes(file)),'原项目未展示该图或图权存在保留');
  const license=await request(x.imageLicenseUrl,'text');
  const terms=license.bytes?.toString('utf8')||'';
  const holders=[...terms.matchAll(/^Copyright[ \t]*(?:\(c\)|©)[ \t]*(20\d\d)[ \t]+([^\r\n]+)/gim)];
  need(license.status===200&&license.url===x.imageLicenseUrl&&/^text\/plain\b/i.test(license.headers['content-type']||'')&&
    /^MIT License\s/i.test(terms)&&/Permission is hereby granted, free of charge/i.test(terms)&&
    /copyright notice and this permission notice shall be included/i.test(terms.replace(/\s+/g,' '))&&
    holders.length>0&&holders.length===(terms.match(/^\s*Copyright\b/gim)||[]).length&&
    holders.every(([,year,name])=>x.imageCredit?.includes(year+' '+name.trim()))&&x.imageCredit?.includes('MIT'), '原项目图权和版权署名未核实');
  const rel=await publicJson(api+'/releases/tags/'+encodeURIComponent(tag),request);
  need(rel.draft===false&&rel.tag_name===tag&&exact(rel.html_url,x.sourceUrl)&&
    beijing(rel.published_at)===x.occurredAt,'近两日公开发布记录与发生日不符');
  const localized=folder+'README.zh-CN.md';
  if(!direct){
    const set=walkthroughSet(rel,project,md);
    need(set,'仅有手册配图不能证明已发布演示');
    return verifyWalkthroughs(x,set,api,tag,revision,folder,file,request,readPlayer);
  }
  if(x.video?.url?.endsWith('.mp4')){
    const localizedText=x.verifiedSources.includes(localized)&&md.includes('(README.zh-CN.md)')?(await page(localized)).text:'';
    const film=directFilms(rel,project,md+'\n'+localizedText,beijing).find(f=>f.url===x.video.url);
    if(film){
      need(!reservedArt(localizedText)&&await tagCommit(api,tag,request)===revision,'演示视频与正式版本不符');
      for(const path of film.chapters?[file]:[file,film.path]){
        const rows=await publicJson(api+'/commits?path='+encodeURIComponent(path)+'&sha='+revision+'&per_page=6',request);
        need(Array.isArray(rows)&&rows.length>0&&rows.length<6&&
          rows.every(r=>shaPattern.test(r.sha)&&beijing(r.commit?.committer?.date)===x.occurredAt),'演示视频或封面并非本次首次公开');
      }
      if(film.chapters){
        const cover=await request(x.imageSourceUrl,'image',{method:'HEAD'});
        need(md.includes(']('+file+')]('+rel.html_url+')')&&cover.status===200&&cover.url===x.imageSourceUrl&&
          cover.headers['content-type']===film.poster.content_type&&Number(cover.headers['content-length'])===film.poster.size,
          '封面未指向同版录像或尺寸与发行清单不符');
        return verifyDirectFilm(x,film,await releasedSubtitles(film.sub,request),request);
      }
      need(await sourceFilmSize(project,revision,film.path,request)===film.film.size,'本版未收录相同演示视频');
      return verifyDirectFilm(x,film,await textAsset(folder+'assets/'+film.sub.name,request),request);
    }
  }
  const pair=captionedPair(rel,project,md,beijing);
  if(pair){
    need(x.verifiedSources.includes(localized)&&x.verifiedSources.includes(pair.zh)&&x.video?.url===pair.zh&&
      await tagCommit(api,tag,request)===revision,'需核实同版本中文说明与演示播放器');
    const zh=(await page(localized)).text;
    const manifest=await textAsset(folder+'demo/videos.sha256',request);
    const script=await textAsset(folder+'demo/player.js',request);
    const art=await publicJson(api+'/commits?path='+encodeURIComponent(file)+'&sha='+revision+'&per_page=2',request);
    need(Array.isArray(art)&&art.length===1&&beijing(art[0].commit?.committer?.date)===x.occurredAt,'封面与演示首发日期不符');
    return verifyPair(x,pair,zh,manifest,script,await readPlayer(pair.zh),request);
  }
  const movie=publishedMovie(rel,project,md,x.verifiedSources.includes(localized)?(await page(localized)).text:'');
  if(rel.prerelease!==false){
    need(rel.prerelease===true&&movie?.type==='release-film'&&/source preview/i.test(rel.name)&&
      /源码预览/.test(x.title+' '+x.lead)&&!/正式版|正式发售|商用上线/.test(x.title+' '+x.lead)&&
      /(?:replayed|simulated) (?:touches|input)/i.test(rel.body)&&/回放|模拟触控/.test(x.content),
      '预告或测试版本不能当正式发布，公开演示须说明实际限制');
  }
  if(movie)return verifyMovie(x,movie,api,revision,tag,project,page,request);
  const reported=reportedFilm(rel,md);
  if(reported)return verifyReported(x,reported,rel,md,revision,page,request);
  const guide=guidedDemo(rel,md,file);
  if(guide)return verifyGuide(x,guide,api,tag,revision,folder,file,request);
  const bundle=packagedDemo(rel,md,file,beijing);
  if(bundle){
    need(await tagCommit(api,tag,request)===revision,'演示包与版本标签不匹配');
    const history=async (p,iterations=false)=>{
      const limit=iterations?12:2;
      const rows=await publicJson(api+'/commits?path='+encodeURIComponent(p)+'&sha='+revision+'&per_page='+limit,request);
      return Array.isArray(rows)&&rows.length>0&&rows.length<limit&&
        rows.every(c=>shaPattern.test(c?.sha)&&beijing(c?.commit?.committer?.date)===x.occurredAt);
    };
    if(bundle.type==='recorded-report')need(x.verifiedSources.includes(folder+bundle.report),'缺同版本原始样例报告');
    const motionHead=async path=>{
      const target=folder+path;
      const r=await request(target,'image',{method:'HEAD'});
      const bytes=Number(r.headers?.['content-length']);
      return r.status===200&&r.url===target&&r.headers?.['content-type']==='image/'+path.split('.').at(-1)&&
        Number.isSafeInteger(bytes)&&bytes>10000;
    };
    return verifyPackage(x,bundle,file,p=>textAsset(folder+p,request),history,
      path=>sourceFilmSize(project,revision,path,request),proof=>exerciseText(proof,request),motionHead);
  }
  const example=releaseDemo(rel,md);
  if(example&&x.eventSourceUrl===x.sourceUrl) {
    need(!x.video,'附件或交互样例不能充当已验证的视频播放器');
    need(await tagCommit(api,tag,request)===revision,'演示与发布版本不匹配');
    if(example.type==='attachment'){
      const history=await publicJson(api+'/commits?path='+encodeURIComponent(example.path)+'&sha='+revision+'&per_page=2',request);
      need(Array.isArray(history)&&history.length===1&&beijing(history[0].commit?.committer?.date)===x.occurredAt,
        '录屏与新发布的附件不同日');
      need(await sourceFilmSize(project,revision,example.path,request)===example.size,'录屏原件与版本附件不匹配');
    }
    return example.type;
  }
  const media=recording(md,project);
  need(media,'没有新发布的可复核演示，普通版本说明不收');
  const history=await publicJson(api+'/commits?path='+encodeURIComponent(media.path)+'&sha='+revision+'&per_page=2',request);
  need(Array.isArray(history)&&history.length===1&&beijing(history[0].commit?.committer?.date)===x.occurredAt,
    '缺同场新发布演示，旧录屏不得按新版重计');
  if(media.type==='player'){
    need(x.video?.url===media.root&&x.eventSourceUrl===media.root,'演示播放器与原版说明不符');
    const player=await page(media.root);
    need(player.player&&player.links?.includes(media.url),'发布方页面未呈现同一演示');
    const movie=await request(media.url,'video',{method:'HEAD'});
    need(movie.status===200&&movie.url===media.url&&/^video\/mp4\b/i.test(movie.headers['content-type'])&&
      Number(movie.headers['content-length'])>10000,'未读到原始演示视频');
  }else{
    need(!x.video&&x.eventSourceUrl===x.sourceUrl,'动图不能标成视频');
    need(await tagCommit(api,tag,request)===revision,'动图与发布版本不匹配');
    if(media.type==='recorded-export'){
      const shipped=releasedFiles(rel,x.occurredAt,beijing).some(a=>a.size>10000&&
        /\.(?:dmg|msi|zip|exe|deb|AppImage)$/i.test(a.name)&&a.name.includes(tag.replace(/^v/,''))&&
        rel.body.includes(a.name)&&rel.body.includes(a.digest.slice(7)));
      need(/\bfirst (?:public |stable )?release\b/i.test(rel.body)&&shipped&&
        md.split('\n').some(l=>l.split('|').some(c=>c.includes(']('+file+')')&&/\bexport\b/i.test(c)&&c.toUpperCase().includes(media.format)))&&
        /演示数据|示例数据|模拟数据/.test(x.content)&&/导出/.test(x.content)&&x.content.includes(media.format),
        '需核实首发包、示例操作和对应格式的导出画面');
      const art=await publicJson(api+'/commits?path='+encodeURIComponent(file)+'&sha='+revision+'&per_page=2',request);
      need(art?.length===1&&shaPattern.test(history[0].sha)&&art[0].sha===history[0].sha&&
        beijing(art[0].commit?.committer?.date)===x.occurredAt,'同一演示的动图和导出画面须同时首次公开');
    }
    const image=await request(folder+media.path,'image',{method:'HEAD'});
    need(image.status===200&&image.url===folder+media.path&&/^image\/gif\b/i.test(image.headers['content-type'])&&
      Number(image.headers['content-length'])>10000,'未读到原版演示动图');
  }
  return media.type;
}
