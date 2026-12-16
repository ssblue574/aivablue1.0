// Check publisher examples as inert text. Never fetch a ZIP, run HTML,
// evaluate scripts, or accept a cover from a different tag as its output.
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
export function packagedDemo(rel,md,file,beijing){
  const day=beijing(rel.published_at),body=rel.body||'';
  if(!day||rel.draft!==false||rel.prerelease!==false||!validPath(file)||
     !md.includes(']('+file+')')||!rel.html_url.endsWith('/releases/tag/'+rel.tag_name)||
     /coming soon|not yet available|planned demo|预告|即将发布|稍后上传|尚未开放/i.test(body))return;
  const assets=releasedFiles(rel,day,beijing);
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
    url.endsWith('.svg')&&/^image\/svg\+xml\b/i.test(r.headers['content-type']||''))&&
    r.bytes?.length>0&&r.bytes.length<=1024*1024,'未读到同版本原始演示材料');
  return new TextDecoder('utf-8',{fatal:true}).decode(r.bytes);
}
export async function verifyPackage(x,proof,file,read,history){
  need(x.eventSourceUrl===x.sourceUrl&&!x.video,'操作示例或图解不能充当视频或外部播放器');
  need(await history(file),'配图并非本次演示首次发布');
  const body=await read(proof.path),plain=clearHTML(body),copy=x.content||'';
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
