// After the Vite build, run node e2e/product-visual.spec.mjs from the repository.
// This test uses the real runtime and routes. No supplier page or photo is fetched.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { mkdir,readFile,writeFile } from 'node:fs/promises';
const app=fileURLToPath(new URL('../copy-of-hardwaremind-ai---global-decision-platform (3)/',import.meta.url));
const require=createRequire(path.join(app,'package.json'));
const {chromium}=require('playwright');
const dist=path.join(app,'dist');
const artifacts=path.resolve(app,'../artifacts/web');
await mkdir(artifacts,{recursive:true});
const cards=JSON.parse(await readFile(path.join(dist,'editorial-runtime.json'),'utf8')).cards;
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
try{
  const origin='https://aiva.localhost';
  const page=await browser.newPage({viewport:{width:1440,height:960},serviceWorkers:'block'});
  const failures=[],knownIssues=new Set();
  // The legacy offline sync service queries its IndexedDB index with a boolean.
  // Record this pre-existing browser error separately from product rendering.
  page.on('pageerror',e=>{
    if(e.name==='DataError' && e.message.includes("'getAll' on 'IDBIndex'") && e.message.includes('valid key'))knownIssues.add(e.message);
    else failures.push(e.message);
  });
  const css=process.env.AIVA_TEST_CSS ? await readFile(process.env.AIVA_TEST_CSS,'utf8') : '';
  // Fulfill only site-local resources from the built output.
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.hostname==='cdn.tailwindcss.com' && route.request().resourceType()==='script'){
      return route.fulfill({contentType:'application/javascript',body:
        'window.tailwind={};const sheet=document.createElement("style");sheet.textContent='+JSON.stringify(css)+';document.head.append(sheet);'});
    }
    if(url.origin!==origin){
      if(route.request().resourceType()==='image')failures.push('external image '+url.hostname);
      return route.abort();
    }
    const file=route.request().isNavigationRequest()?'index.html':decodeURIComponent(url.pathname).slice(1);
    const local=path.resolve(dist,file);
    if(!local.startsWith(dist+path.sep))return route.abort();
    try {
      await route.fulfill({path:local});
    }catch{await route.fulfill({status:404,body:''})}
  });
  const shot=async name=>page.screenshot({path:path.join(artifacts,name+'.png'),animations:'disabled'});
  const layout=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'horizontal overflow');
  const open=async id=>{
    await page.goto(origin+'/products/'+id);
    await page.locator('[data-product-layout]').waitFor({timeout:10000});
    await layout();
  };
  const btn=name=>page.getByRole('button',{name,exact:true});
  await page.addLocatorHandler(page.locator('[role="dialog"][aria-labelledby="guide-title"]'),
    async()=>btn('跳过引导').click());
  try{
    for(const [id,shape] of Object.entries({
      'balmuda-the-clock-dsc01-jp':'clock','huawei-watch-gt6-46mm-cn':'watch','panic-playdate-us':'handheld'
    })){
      if(!cards.some(c=>c.id===id && c.imageStatus==='fallback'))continue;
      await open(id);
      assert.equal(await page.locator('.av-figure').getAttribute('data-visual-kind'),shape);
      assert.equal(await page.locator('.av-figure img').count(),0);
      assert.equal(await page.locator('.av-control').count(),0);
      await btn('查看 3D 尺寸示意').click({timeout:3500});
      const target=page.locator('.av-control');
      await target.waitFor({timeout:5000});
      await shot(shape);
      const start=await target.innerHTML();
      const r=await target.boundingBox();
      const x=r.x+r.width/2,y=r.y+r.height/2;
      await page.mouse.move(x,y);await page.mouse.down();
      await page.mouse.move(x+100,y-16,{steps:6});await page.mouse.up();
      assert.notEqual(await target.innerHTML(),start);
      await btn('复位').click();
      assert.equal(await target.innerHTML(),start);
      await target.press('ArrowRight');assert.notEqual(await target.innerHTML(),start);
      await btn('正视').click();
      assert.equal(await page.locator('.av-dimensions text').count(),2);
      await btn('侧视').click();
      assert.match(await page.locator('.av-dimensions text').first().textContent(),/mm/);
      await shot(shape+'-side');
      await btn('返回静态图').click();
      assert.equal(await page.locator('.av-control').count(),0);
    }
    await open('garmin-edge-1060-cn');
    await btn('查看 3D 尺寸示意').click();
    await btn('视角 A').click();await shot('size');
    await btn('返回产品图').click();
    assert.equal(await page.locator('.av-control').count(),0);
    await open('apple-pencil-pro-mx2d3-us');
    assert.ok(await page.locator('.av-figure .av-fact').isVisible());
    assert.equal(await page.locator('.av-switch').count(),0);
    await shot('fact');
    await page.setViewportSize({width:390,height:844});
    await open('huawei-watch-gt6-46mm-cn');
    await btn('查看 3D 尺寸示意').click();await layout();await shot('mobile');
    const plus=btn('放大');
    assert.ok((await plus.locator('svg').boundingBox()).width>=14);
    const original=await page.locator('.av-control').innerHTML();
    await plus.click();
    assert.notEqual(await page.locator('.av-control').innerHTML(),original);
    await btn('缩小').click();
    assert.equal(await page.locator('.av-control').innerHTML(),original);
    await btn('正视').click();await layout();await shot('mobile-measure');
    await page.goto(origin+'/products');
    await page.locator('#discovery-product-cards').waitFor({timeout:7000});
    await layout();
    await shot('discovery');
    assert.equal(await page.locator('.av-control').count(),0);
    const grow=page.locator('[aria-controls="discovery-product-cards"]');
    async function unroll() {
      if(await grow.isVisible() && await grow.getAttribute('aria-expanded')==='false') await grow.click();
      for(let i=0; i<10 && await btn('再看更多').isVisible();i++) await btn('再看更多').click();
    }
    await unroll();
    const clock=page.locator('#discovery-product-cards [data-visual="clock"]').first();
    await clock.waitFor({timeout:7000});
    await clock.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await layout();await shot('cards');
    await page.setViewportSize({width:1440,height:960});
    await unroll();
    await clock.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await layout();await shot('cards-desktop');
    assert.ok(await page.locator('#discovery-product-cards [data-dimension-hint]').count()>=3);
    const filter=page.getByRole('button',{name:/只看可旋转/});
    await filter.click();
    await page.waitForURL('**/products?view=3d');
    await page.locator('[aria-pressed="true"].av-filter').waitFor();
    const scope=page.locator('#discovery-product-cards');
    const count=await scope.locator(':scope > div').count();
    assert.ok(count>=3);
    assert.equal(await scope.locator('[data-dimension-hint]').count(),count);
    await page.goto(origin+'/products?q=BALMUDA&view=3d');
    await clock.waitFor();
    await layout();
    await filter.click();
    await page.waitForURL('**/products?q=BALMUDA');
    await page.getByRole('button',{name:/BALMUDA The Clock/}).first().click();
    await page.locator('.av-figure[data-visual-kind="clock"]').waitFor({timeout:5000});
    console.log('Visual routes, rotation, measurements, fallback and mobile layouts OK.');
    await writeFile(path.join(artifacts,'errors.json'),JSON.stringify({failures,knownIssues:[...knownIssues]},null,2));
    for(const message of knownIssues)console.warn('Existing offline-service issue:',message);
    assert.deepEqual(failures,[]);
  }catch(e){
    await shot('error');
    console.error(failures.slice(0,6), (await page.locator('body').innerText()).slice(0,450));
    throw e;
  }
}finally{await browser.close()}
