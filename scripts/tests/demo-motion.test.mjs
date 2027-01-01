import test from 'node:test';
import assert from 'node:assert/strict';
import {packagedDemo,verifyPackage} from '../demo-package.mjs';
import {beijing} from '../open-demo.mjs';

const now='2027-01-01T10:00:00Z',root='https://github.com/team/project/releases/';
function asset(name,c='a',type='application/octet-stream'){
  return {name,size:130000,digest:'sha256:'+c.repeat(64),content_type:type,state:'uploaded',
    browser_download_url:root+'download/v1.1.0/'+name,created_at:now,updated_at:now};
}
const rel={tag_name:'v1.1.0',html_url:root+'tag/v1.1.0',published_at:now,draft:false,prerelease:false};
const x={sourceUrl:rel.html_url,eventSourceUrl:rel.html_url};
const file='public/result.png';

test('a timed workbench demo must identify its example, report, version and exact result',async()=>{
  const film=asset('Review-v1.1.0-quick-demo.mp4'),archive=asset('Review-v1.1.0-app.zip','b');
  const body='Click **See sample**. A 30-second workbench walkthrough with simulated data. Audit 2 of 3 files. '+archive.name;
  const md='![Simulated results]('+file+') [Sample report](sample.html) [Watch 30-second walkthrough](quick-demo.webp) **See sample** Simulated data, 3 expected files, 2 present.';
  const check=(assets=[film,archive],text=md,note=body)=>packagedDemo({...rel,body:note,assets},text,file,beijing);
  const proof=check();
  assert.equal(proof.type,'recorded-report');
  for(const invalid of [check([archive]),check([film,film,archive]),check([{...film,digest:''},archive]),
    check([film,{...archive,updated_at:'2026-12-30T10:00:00Z'}]),check([asset('Review-v1.0.0-quick-demo.mp4'),archive]),
    check(undefined,md.replace('30-second','13-second')),check(undefined,md.replace('quick-demo.webp','../quick-demo.webp')),
    check(undefined,md.replace('3 expected','8 expected')),check(undefined,md,body+' Coming soon')])assert.equal(invalid,undefined);
  const content='30 秒的模拟数据演示。See sample 后实收 2/3，「AX001」和「未通过」。';
  const html='<table><tr><td>Simulated data 2/3</td><td>AX001</td><td>未通过</td></tr></table>';
  const run=(change,old,report=html,head=true)=>verifyPackage({...x,content,...change},proof,file,
    async()=>report,async path=>path!==old,undefined,undefined,async path=>head&&path==='quick-demo.webp');
  assert.equal(await run(),'recorded-report');
  for(const old of [file,proof.path,proof.report])await assert.rejects(run({},old));
  await assert.rejects(run({video:{url:'https://example.org/clip'}}));
  await assert.rejects(run({content:content.replace('2/3','3/3')}));
  await assert.rejects(run({},null,html.replace('AX001','<script>AX001</script>')));
  await assert.rejects(run({},null,html,false));
});

test('a before-and-after demonstration binds the new diagram, animation and film to a checksummed release',async()=>{
  const app=asset('editor.apk','e','application/vnd.android.package-archive');
  const body='Initial release. Live presets. '+app.name+' '+app.digest.slice(7);
  const md='Non-destructive before-and-after comparison: *Muted*, *Lemon*, *Sand*. \n'+
    '<img src="filter-demo.gif" alt="Color Demo — Original vs Muted, Lemon, and Sand"> '+
    'Full-resolution MP4 <a href="filter-demo.mp4">video</a> <img src="'+file+'" alt="Color pipeline diagram">';
  const check=(text=md,note=body)=>packagedDemo({...rel,body:note,assets:[app]},text,file,beijing);
  const proof=check();
  assert.equal(proof.type,'motion-comparison');
  for(const bad of [check(md.replace('filter-demo.mp4','elsewhere.mp4')),check(md.replace('*Lemon*','*Teal*')),
    check(md.replace('pipeline diagram','photo')),check(md,body.slice(0,-2)),check(md,body.replace('Initial','Second'))])assert.equal(bad,undefined);
  const content='用原图分别对比 Muted、Lemon 和 Sand。';
  const run=(old,size=42000,copy=content)=>verifyPackage({...x,content:copy},proof,file,null,
    async path=>path!==old,async()=>size,null,async path=>path==='filter-demo.gif');
  assert.equal(await run(),'motion-comparison');
  for(const old of [file,proof.path,proof.movie])await assert.rejects(run(old));
  await assert.rejects(run(null,0));
  await assert.rejects(run(null,42000,content.replace('Muted','Other')));
});
