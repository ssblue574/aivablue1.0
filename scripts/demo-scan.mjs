// Discovery only. Remote material is untrusted, never executed or merged.
// Pair the recording search with offline demos under one shared API budget.
import {createHash} from 'node:crypto';
import {requestPublic} from './fetch-cover.mjs';
import {beijing,releaseDemo,recording,releaseUrl,publicJson,tagCommit,publishedMovie,sourceFilmSize,reportedFilm,guidedDemo,walkthroughSet,linkedManual,manualPictures} from './open-demo.mjs';
import {packagedDemo,captionedPair,directFilms} from './demo-package.mjs';
const previewDemo=/(?:^|[^a-z0-9])(?:demo|example|walkthrough)(?:[^a-z0-9]|$)|\.(?:gif|mp4)\b|(?:交互式?|图解|实机|一键|离线|操作|虚构|分步)演示|演示视频|デモ動画|操作デモ/i;
const guideOf=(rel,md)=>images(md).map(file=>({file,guide:guidedDemo(rel,md,file)||packagedDemo(rel,md,file,beijing)})).find(row=>row.guide);
const series=(rel,project,md)=>!images(md).length?walkthroughSet(rel,project,md):undefined;
const distinct=x=>[...new Map(x.map(row=>[row.url,row])).values()];
const danger=/\b(?:pentest\w*|malware|exploit\w*|vulnerability|bypass|phishing|red.team|jailbreak|scraper|unblock|hack\w*|credentials?|payload|reconnaissance|offensive|weapon\w*|rifle|firearm|adult|casino|trading|cryptocurrency|cheat\w*)\b|武器|破解|免登录|绕过|漏洞|色情/i;
const repoName=/^[a-z0-9-]+\/[a-z0-9][\w.-]{0,95}$/i;
const raw='https://raw.githubusercontent.com/',api='https://api.github.com/repos/';
const cutoff=(day,d)=>d&&day>=d&&Date.parse(day)-Date.parse(d)<=172800000;
const simplePath=s=>/^[\w.-]+(?:\/[\w.-]+)*$/.test(s)&&!s.split('/').some(t=>t==='.'||t==='..');
export function images(md){
  if(/(?:screenshots?|images?|artwork|assets).{0,70}(?:not covered|excluded|not licensed|all rights reserved|may not be reproduced)/i.test(md))return [];
  const entries=[...md.matchAll(/(?:\]\(|\bsrc=")([\w./-]+\.(?:webp|png|jpe?g))(?:"|\))/gi)];
  return [...new Set(entries.map(x=>x[1]).filter(p=>simplePath(p)&&!/(?:^|[\/_.-])(?:logo|badge|favicon|icon|sponsor|star|avatar|partner|mascot|donate)(?:[\/_.-]|$)/i.test(p)))].slice(0,6);
}
export function testProject(item) {
  return repoName.test(item?.full_name)&&!item.fork&&!item.archived&&!item.private&&!item.disabled&&
    item.license?.spdx_id==='MIT'&&simplePath(item.default_branch||'')&&
    !danger.test([item.full_name,item.description,...(item.topics||[])].join(' ').replace(/[-_]/g,' '));
}
// Index the submitted version, never a brand or a whole project. This is
// discovery-only, not approval. Never execute submitted content or use it as
// a fetch target. Keep the actual queues and original manuscripts untouched.
export function coveredSources(drafts){
  const flash=new Set(),product=new Set(),players=new Set();
  for(const x of drafts){
    if(!x||typeof x!=='object')continue;
    const add=(set,url)=>{if(typeof url==='string'&&url.startsWith('https://')&&url.length<=2048)set.add(url)};
    if(x.channel==='flash'){
      add(flash,x.sourceUrl);add(flash,x.eventSourceUrl);
      const match=/^https:\/\/raw\.githubusercontent\.com\/([\w.-]+\/[\w.-]+\/[a-f0-9]{40}\/)/.exec(x.imageSourceUrl||'');
      if(match)for(const url of [x.eventSourceUrl,x.video?.url]){
        if(typeof url==='string'&&url.startsWith('https://')&&url.length<=2048)players.add(match[1]+'\n'+url);
      }
    }else if(x.channel==='product'){
      add(product,x.sourceUrl);
      if(Array.isArray(x.purchaseLinks))for(const link of x.purchaseLinks)add(product,link?.url);
    }
  }
  return {flash,product,players};
}

export function coveredDemo(row,covered){
  if(covered.flash.has(row.url))return true;
  const src=/^https:\/\/raw\.githubusercontent\.com\/([\w.-]+\/[\w.-]+\/[a-f0-9]{40}\/)README\.md$/.exec(row.readme||'');
  return !!(src&&row.player&&covered.players.has(src[1]+'\n'+row.player));
}

export async function scanDemos(day,previous={},fetcher=requestPublic,now=Date.now(),covered=coveredSources([])) {
  const skipped=new Set();
  const fresh=r=>{
    if(!coveredDemo(r,covered))return true;
    skipped.add(r.url);return false;
  };
  const retained=(previous.candidates||[]).filter(r=>cutoff(day,r.published)&&releaseUrl.test(r.url)&&fresh(r));
  const log={day,searched:0,examined:0,apiCalls:0,readme:0,refused:0,status:'ok',candidates:retained};
  const request=async(u,kind,opt)=>{
    if(kind==='json'){
      if(log.apiCalls>=24)throw Object.assign(Error('budget'),{stop:'budget'});
      log.apiCalls++;
    }
    const res=await fetcher(u,kind,opt);
    if([429,403].includes(res.status))throw Object.assign(Error('restricted'),{stop:'http-'+res.status});
    if(kind==='json'&&res.headers?.['x-ratelimit-remaining']==='0')throw Object.assign(Error('limited'),{stop:'rate-limit'});
    return res;
  };
  // A timeout on raw.githubusercontent.com is not a negative release
  // check. Only the publisher's public Contents endpoint may substitute
  // for this exact ref and file. Never retry a denial or a rate limit.
  log.transportErrors=0;log.apiTexts=0;
  let interrupted=0;
  const read=async u=>{
    const src=/^https:\/\/raw\.githubusercontent\.com\/([a-z0-9-]+\/[\w.-]+)\/([\w.-]+)\/([\w./-]+)$/i.exec(u);
    const alternate=src&&repoName.test(src[1])&&simplePath(src[2])&&simplePath(src[3])&&
      /^(?:README(?:\.zh-CN)?\.md|LICENSE(?:-MIT|\.md)?)$/.test(src[3]);
    if(!alternate||interrupted<2){
      try{
        const v=await request(u,'text');
        interrupted=0;
        return v.status===200&&v.url===u&&/^text\/plain\b/i.test(v.headers['content-type'])?v.bytes.toString('utf8'):'';
      }catch(e){
        if(e.stop||!(['AbortError','TimeoutError'].includes(e.name)||
            ['ABORT_ERR','ECONNRESET','ETIMEDOUT','EAI_AGAIN','UND_ERR_CONNECT_TIMEOUT'].includes(e.code)))throw e;
        log.transportErrors++;
        if(!alternate)throw e;
        interrupted++;
      }
    }
    const [,project,ref,file]=src;
    const item=await publicJson(api+project+'/contents/'+file+'?ref='+encodeURIComponent(ref),request);
    if(item?.type!=='file'||item.encoding!=='base64'||item.path!==file||item.download_url!==u||
      !Number.isSafeInteger(item.size)||item.size<1||item.size>1024*1024||typeof item.content!=='string'||
      !/^[a-f0-9]{40}$/.test(item.sha))return '';
    const bytes=Buffer.from(item.content,'base64');
    if(bytes.length!==item.size||createHash('sha1').update('blob '+item.size+'\0').update(bytes).digest('hex')!==item.sha)return '';
    const value=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    log.apiTexts++;return value;
  };
  // Do not scan the same unchanged project every two hours. Hold only
  // publisher identifiers, timestamps and public evidence pointers.
  const past=(previous.inspected||[]).filter(x=>cutoff(day,x.day)&&repoName.test(x.name));
  log.inspected=[...past];
  const deferred=new Set(past.filter(x=>!Number.isFinite(x.retryAt)||x.retryAt>now).map(x=>x.name+'@'+x.updated));
  log.searches=[];
  log.releases=0;log.withDemo=0;
  const slice=Math.floor(now/7200000);
  const start=new Date(Date.parse(day)-2*86400000-28800000).toISOString().replace('.000Z','Z');
  // Rotate between new projects and new releases of existing projects.
  // A dated release is mandatory in both cases. A star count does not
  // establish authenticity or rule out a first public demonstration.
  const keyword=['demo in:readme stars:>=5','"demo.mp4" in:readme','"interactive demo" in:readme',
    'walkthrough in:readme','"演示视频" in:readme','"recorded demo" in:readme',
    '"watch the demo" in:readme','"真机演示" "字幕" in:readme','"try the demo" in:readme',
    '"live demo" in:readme','"scripted" "tour" in:readme','"デモ動画" in:readme'][slice%12];
  // A captioned recording often arrives well after the project was created.
  const dateKey=slice%3===2||slice%12===7?'pushed':'created';
  const companion=['"offline demo"','"demo.html"','"交互演示"','"sample report"','"离线" "样例"',
    '"demo data" "releases"','"一键演示"','"offline example"','"离线演示"','"interactive example"',
    '"self-contained demo"','"デモ" "ダウンロード"'][slice%12]+' in:readme';
  const candidates=[];
  try {
    const lanes=[];
    for(const [date,term] of [[dateKey,keyword],['created',companion]]){
      const query=new URLSearchParams({q:[date+':>='+start,'license:mit','archived:false','fork:false','is:public',term].join(' '),
        sort:date==='pushed'?'updated':'stars',order:'desc',per_page:'60'});
      try{
        const result=await publicJson('https://api.github.com/search/repositories?'+query,request);
        const batch=Array.isArray(result.items)?result.items:[];
        const projects=batch.filter(testProject).filter(p=>!deferred.has(p.full_name+'@'+p.pushed_at));
        log.searched+=batch.length;
        log.searches.push({date,term,returned:batch.length,eligible:projects.length});
        lanes.push(projects);
      }catch(e){
        if(e.stop)throw e;
        log.searches.push({date,term,unavailable:true});
        log.status=lanes.length?'partial':'unavailable';
      }
    }
    if(lanes.length===1)log.status='partial';
    // Interleave, so a busy first lane cannot starve the other one.
    const projects=new Map();
    for(let i=0;i<60&&projects.size<21;i++)for(const lane of lanes){
      const p=lane[i];
      if(p&&!projects.has(p.full_name))projects.set(p.full_name,p);
    }
    for(const p of [...projects.values()].slice(0,21)) {
      if(log.apiCalls>19)break;
      const project=p.full_name,base=api+project;
      log.examined++;
      try {
        const preview=await read(raw+project+'/'+p.default_branch+'/README.md');
        if(!preview)continue;
        log.readme++;
        // A release can be published hours after its last push. Revisit
        // plausible demos even when GitHub's pushed_at stays unchanged.
        const record={name:project,updated:p.pushed_at,day};
        log.inspected=log.inspected.filter(x=>x.name!==project);
        log.inspected.push(record);
        if((!images(preview).length&&!linkedManual(preview))||!previewDemo.test(preview))continue;
        record.retryAt=now+6*3600000;
        let rel;
        try {rel=await publicJson(base+'/releases/latest',request)}
        catch(e){
          if(e.status!==404||!/\bhref="[\w./-]+\.mp4"/i.test(preview))throw e;
          const results=await publicJson(base+'/releases?per_page=3',request);
          rel=results.find(r=>r.draft===false&&r.prerelease===true&&/source preview/i.test(r.name)&&
            /(?:replayed|simulated) (?:touches|input)/i.test(r.body)&&publishedMovie(r,project,preview)?.type==='release-film');
          if(!rel)continue;
        }
        const published=beijing(rel.published_at),parts=releaseUrl.exec(rel.html_url);
        if(!parts||parts[1]!==project||parts[2]!==rel.tag_name||!cutoff(day,published)||rel.draft!==false)continue;
        log.releases++;
        if(covered.flash.has(rel.html_url)){skipped.add(rel.html_url);continue}
        const localized=preview.includes('(README.zh-CN.md)')&&/video walkthrough/i.test(preview)?
          await read(raw+project+'/'+p.default_branch+'/README.zh-CN.md'):'';
        const movie=publishedMovie(rel,project,preview,localized);
        if(rel.prerelease&&!(movie?.type==='release-film'&&/source preview/i.test(rel.name)&&
          /(?:replayed|simulated) (?:touches|input)/i.test(rel.body)))continue;
        const rec=recording(preview,project),worked=series(rel,project,preview)||captionedPair(rel,project,preview,beijing)||
          directFilms(rel,project,preview,beijing)[0]||reportedFilm(rel,preview)||guideOf(rel,preview)?.guide||releaseDemo(rel,preview);
        if(!movie&&!rec&&!worked)continue;
        log.withDemo++;
        let revision;
        if(worked?.type==='attachment'&&!movie){
          revision=await tagCommit(base,rel.tag_name,request);
          const history=await publicJson(base+'/commits?path='+encodeURIComponent(worked.path)+'&sha='+revision+'&per_page=2',request);
          if(!Array.isArray(history)||history.length!==1||beijing(history[0].commit?.committer?.date)!==published)continue;
          if(await sourceFilmSize(project,revision,worked.path,request)!==worked.size)continue;
        }else if(movie){
          if(movie.type==='localized-film'){
            const branch=await publicJson(base+'/git/ref/heads/'+encodeURIComponent(p.default_branch),request);
            if(branch.object?.type!=='commit'||!/^[\da-f]{40}$/.test(branch.object.sha))continue;
            revision=branch.object.sha;
          }else revision=await tagCommit(base,rel.tag_name,request);
          const hist=await publicJson(base+'/commits?path='+encodeURIComponent(movie.path)+'&sha='+revision+'&per_page=6',request);
          if(!Array.isArray(hist)||!hist.length||hist.length>=6||hist.some(c=>beijing(c.commit?.committer?.date)!==published))continue;
          if(!await sourceFilmSize(project,revision,movie.path,request))continue;
        }else if(rec&&!worked){
          const hist=await publicJson(base+'/commits?path='+encodeURIComponent(rec.path)+'&per_page=2',request);
          if(!Array.isArray(hist)||hist.length!==1||beijing(hist[0].commit?.committer?.date)!==published)continue;
          if(rec.type==='player')revision=hist[0].sha;
        }
        revision??=await tagCommit(base,rel.tag_name,request);
        if(!/^[a-f0-9]{40}$/.test(revision))continue;
        const folder=raw+project+'/'+revision+'/',readme=folder+'README.md';
        const md=await read(readme);
        const zh=movie?.type==='localized-film'||worked?.type==='direct-film'&&md.includes('(README.zh-CN.md)')?
          await read(folder+'README.zh-CN.md'):'';
        const films=worked?.type==='direct-film'?directFilms(rel,project,md+'\n'+zh,beijing):[];
        const guided=guideOf(rel,md);
        const demo=series(rel,project,md)||captionedPair(rel,project,md,beijing)||films[0]||publishedMovie(rel,project,md,zh)||reportedFilm(rel,md)||guided?.guide||releaseDemo(rel,md)||recording(md,project);
        const pictures=demo?.type==='walkthrough-set'?
          manualPictures(await read(folder+demo.guide)).filter(path=>/panel|dashboard|overview|workspace|window/i.test(path)):images(md);
        if(!demo||demo.type!==(movie||worked||rec).type||!pictures.length||
           movie&&(movie.path!==demo.path||demo.id!==movie.id)||
           demo.type==='attachment'&&(demo.path!==worked.path||demo.size!==worked.size))continue;
        let license;
        for(const f of ['LICENSE','LICENSE-MIT','LICENSE.md']){
          const text=await read(folder+f);
          if(/^MIT License\s/i.test(text)&&/Copyright/i.test(text)&&/Permission is hereby granted/i.test(text)){license=folder+f;break}
        }
        if(!license)continue;
        const art=[];
        const covers=films[0]?.chapters?pictures.filter(p=>md.includes(']('+p+')]('+rel.html_url+')')):pictures;
        for(const path of (guided?.guide===demo?[guided.file]:covers.slice(0,4))){
          const target=folder+path;
          const r=await request(target,'image',{method:'HEAD'});
          if(r.status===200&&r.url===target&&/^image\/(?:png|webp|jpeg)\b/i.test(r.headers['content-type'])&&Number(r.headers['content-length'])>3000)
            art.push({url:target,mime:r.headers['content-type'],size:Number(r.headers['content-length'])});
          if(art.length>=2)break;
        }
        if(!art.length)continue;
        delete record.retryAt;
        candidates.push({project,published,url:rel.html_url,readme,license,art,type:demo.type,
          ...(demo.type==='recorded-report'?{motion:folder+demo.path,report:folder+demo.report,attachment:demo.asset}:{}),
          ...(demo.type==='motion-comparison'?{motion:folder+demo.path,companion:folder+demo.movie}:{}),
          ...(demo.type==='recorded-case'?{manual:folder+demo.path,report:folder+demo.report,attachment:demo.asset}:{}),
          ...(demo.type==='walkthrough-set'?{manual:folder+demo.guide,demonstrations:demo.total}:{}),
          ...(demo.type==='captioned-player'?{playerToCheck:demo.zh,localized:folder+'README.zh-CN.md',attachment:demo.chinese.name}:
            demo.type==='reported-film'?{playerToCheck:demo.root,attachment:demo.file}:demo.root?{player:demo.root}:{}),
          ...(rel.prerelease?{sourcePreview:true,replayedInput:true}:{}),
          ...(demo.type==='offline-exercise'?{control:demo.control,attachment:demo.asset,download:demo.download}:{}),
          ...(films.length?{recordingsToCheck:films.map(f=>({url:f.url,subtitles:f.chapters?f.sub.browser_download_url:folder+'assets/'+f.sub.name,digest:f.film.digest})),
            ...(zh?{localized:folder+'README.zh-CN.md'}:{})}:
            zh?{localized:folder+'README.zh-CN.md',playerToCheck:'https://github.com/'+project+'/blob/'+revision+'/README.zh-CN.md'}:{}),
          seenOn:day});
      } catch(e) {if(e.stop)throw e;if(e.status!==404)log.refused++}
    }
  }catch(e){log.status=e.stop||'unavailable'}
  if(log.status==='ok'&&log.examined>0&&!log.readme)log.status='no-readable-docs';
  if(log.status==='ok'&&log.transportErrors)log.status='partial';
  log.candidates=distinct([...retained,...candidates.filter(fresh)]).sort((a,b)=>b.published.localeCompare(a.published));
  log.alreadySubmitted=skipped.size;
  return log;
}
