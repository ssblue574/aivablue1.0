// Only public, inert text and HEAD metadata are used. Release notes alone
// are never proof of a demonstration. Never run an example or fetch a binary.
import { requestPublic } from './fetch-cover.mjs';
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
export function releaseDemo(release,markdown) {
  const body=release.body||'';
  if(/\b(?:demo|walkthrough|example)\b.{0,50}(?:coming soon|next week|not yet available|to be announced)/i.test(body))return;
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
  }
}
export async function tagCommit(api,tag,request=requestPublic) {
  let ref=await publicJson(api+'/git/ref/tags/'+encodeURIComponent(tag),request);
  if(ref.object?.type==='tag'&&shaPattern.test(ref.object.sha))
    ref=await publicJson(api+'/git/tags/'+ref.object.sha,request);
  need(ref.object?.type==='commit'&&shaPattern.test(ref.object.sha),'未找到正式版本对应修订号');
  return ref.object.sha;
}
export async function checkOpenDemo(x,page,request=requestPublic) {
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
  need((md.includes(']('+file+')')||md.includes('src="'+file+'"'))&&
     !/(?:screenshots?|images?|artwork|assets).{0,70}(?:not covered|excluded|not licensed|all rights reserved|may not be reproduced)/i.test(md),'原项目未展示该图或图权存在保留');
  const license=await request(x.imageLicenseUrl,'text');
  const terms=license.bytes?.toString('utf8')||'';
  const holder=terms.match(/Copyright\s*(?:\(c\)|©)\s*(20\d\d) (.+)/i);
  need(license.status===200&&license.url===x.imageLicenseUrl&&/^text\/plain\b/i.test(license.headers['content-type']||'')&&
    /^MIT License\s/i.test(terms)&&/Permission is hereby granted, free of charge/i.test(terms)&&
    /copyright notice and this permission notice shall be included/i.test(terms.replace(/\s+/g,' '))&&
    holder&&[holder[1],holder[2].trim(),'MIT'].every(s=>x.imageCredit?.includes(s)), '原项目图权和版权署名未核实');
  const rel=await publicJson(api+'/releases/tags/'+encodeURIComponent(tag),request);
  need(rel.draft===false&&rel.prerelease===false&&rel.tag_name===tag&&exact(rel.html_url,x.sourceUrl)&&
    beijing(rel.published_at)===x.occurredAt,'近两日正式发布记录与发生日不符');
  const example=releaseDemo(rel,md);
  if(example&&x.eventSourceUrl===x.sourceUrl) {
    need(await tagCommit(api,tag,request)===revision,'演示与发布版本不匹配');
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
    const image=await request(folder+media.path,'image',{method:'HEAD'});
    need(image.status===200&&image.url===folder+media.path&&/^image\/gif\b/i.test(image.headers['content-type'])&&
      Number(image.headers['content-length'])>10000,'未读到原版演示动图');
  }
  return media.type;
}
