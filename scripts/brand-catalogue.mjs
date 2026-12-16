// Feed entries are catalogue notices, not global launches. A public single-SKU
// product page must separately agree on the model, stock status and USD amount.
// Storefronts sometimes use a local CDN path instead of the tenant URL.
// Only the product store itself and its verified Shopify account are eligible.
const tenants=new Map([
  ['shop.m5stack.com','0056/7689/2250'],['us.shelly.com','0887/9941/2565'],
  ['www.switch-science.com','0514/0719/2262']
]);
export function shopImage(raw,url){
  if(typeof raw!=='string'||raw.length>410||/[\s\\@#]|secret|signature|token|password|authorization|session/i.test(raw))return;
  try{
    const store=new URL(url),tenant=tenants.get(store.hostname),u=new URL(raw,store);
    if(!tenant||store.protocol!=='https:'||u.protocol!=='https:'||u.port||u.username||u.password)return;
    const base=u.origin===store.origin?'/cdn/shop/':u.hostname==='cdn.shopify.com'?'/s/files/1/'+tenant+'/':null;
    if(!base||!u.pathname.startsWith(base)||!/^(?:files|products)\/[\w.-]{1,260}\.(?:jpe?g|png|avif|webp)$/i.test(u.pathname.slice(base.length)))return;
    if(/\/(?:logo|default|favicon|placeholder)(?:[._-]|$)/i.test(u.pathname))return;
    for(const [key,value] of u.searchParams)
      if(!/^(v|width|height)$/.test(key)||!/^\d{1,14}$/.test(value))return;
    return u.href;
  }catch{}
}

const stores=[
  {source:'M5Stack 官方商城上架记录',feed:'https://shop.m5stack.com/collections/all-products.atom',
    product:/^https:\/\/shop\.m5stack\.com\/products\/[a-z0-9-]{3,135}$/,vendor:'M5Stack-Store',
    devices:/\b(?:AI (?:chatbot|voice|vision)|IoT dev kit|CoreP4X dev kit|temperature humidity air pressure sensor|gesture recognition|environment sensor|programmable robot)\b/i},
  {source:'Shelly 美国官方商城上架记录',feed:'https://us.shelly.com/collections/new-shelly-products.atom',
    product:/^https:\/\/us\.shelly\.com\/products\/shelly-[a-z0-9-]{3,130}$/,vendor:'Shelly USA',
    devices:/^Shelly .*\b(?:gateway|presence|flood|thermostat|humidity|door\/window|smart plug|motion|air quality|energy meter)\b/i}
];
export const brandStore=url=>stores.find(s=>s.product.test(url));
export const brandFeed=base=>stores.find(s=>s.feed===base);
const eligible=(s,title)=>s.devices.test(title)&&!/\b(?:bundles?|repair|cables?|adapter|accessor\w*|pack|add-on|enclosure|mounting|replacement|camera|cover|kit of|coupon|discount)\b/i.test(title);
export function catalogueLanes(row){
  const s=stores.find(x=>x.source===row.source);
  if(!s)return;
  return row.published&&row.via==='direct'&&s.product.test(row.url)&&eligible(s,row.title)?['product']:[];
}
const money=v=>/^\d{1,7}(?:\.\d{1,2})?$/.test(String(v))&&Number(v)>0;
const one=(s,re)=>{const matches=[...s.matchAll(re)];return matches.length===1?matches[0][1]:null};

export function catalogueEntries(xml,base,decode){
  const s=brandFeed(base),rows=new Map(),duplicates=new Set();
  if(!s)return [];
  for(const item of xml.split(/<entry\b[^>]*>/i).slice(1,51)){
    // Text in a summary can contain vendor markup, variant prices or links.
    const block=item.split(/<\/entry>/i,1)[0].replace(/<summary\b[^>]*>[\s\S]*?<\/summary>/gi,'');
    const header=block.split(/<s:variant>/i,1)[0];
    const url=one(header,/<link\b[^>]*\brel=["']alternate["'][^>]*\bhref=["']([^"']+)["'][^>]*>/ig);
    const stamp=one(header,/<published>([^<]+)<\/published>/ig);
    const title=decode(one(header,/<title\b[^>]*>([^<]{1,170})<\/title>/ig)||'');
    if(!url||!s.product.test(url)||normalized(one(header,/<s:vendor>([^<]+)<\/s:vendor>/ig))!==normalized(s.vendor)||
      !eligible(s,title)||!/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d(?:Z|[+-]\d\d:\d\d)$/.test(stamp)||!Number.isFinite(Date.parse(stamp)))continue;
    const day=stamp.slice(0,10);
    if(!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day)continue;
    if(rows.has(url)){duplicates.add(url);continue}
    const published=new Date(Date.parse(stamp)+28800000).toISOString().slice(0,10);
    const row={url,title,published};
    const variant=one(block,/<s:variant>([\s\S]*?)<\/s:variant>/ig);
    const sku=variant&&one(variant,/<s:sku>([A-Z0-9_-]{2,35})<\/s:sku>/ig);
    const price=variant&&one(variant,/<s:price\s+currency=["']USD["']>([\d.]+)<\/s:price>/g);
    if(sku&&money(price)&&(variant.match(/<s:price\b/gi)||[]).length===1)
      row.catalogueQuote={kind:'brand',url,sourceUrl:base,model:title,sku,currency:'USD',value:Number(price)};
    if(row.catalogueQuote){
      const summary=one(item,/<summary\b[^>]*>([\s\S]*?)<\/summary>/ig);
      // Catalogue thumbnails never replace a verified primary product photo.
      const src=summary?.match(/<img\b[^>]*\ssrc=["']([^"']+)["']/i)?.[1];
      const image=src&&shopImage(src.replaceAll('&amp;','&'),url);
      if(image)row.catalogueQuote.image=image;
    }
    rows.set(url,row);
  }
  return [...rows.values()].filter(row=>!duplicates.has(row.url));
}

const normalized=s=>String(s||'').normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();
const single=a=>Array.isArray(a)&&a.length===1?a[0]:undefined;
export function catalogueDetail(url,title,nodes,html,listing,plain){
  const s=brandStore(url);
  if(!s)return;
  const m5=s.vendor==='M5Stack-Store';
  const group=single(nodes.filter(n=>n['@type']===(m5?'Product':'ProductGroup')));
  if(group?.url!==url||!group.name||!eligible(s,group.name)||!normalized(title).startsWith(normalized(group.name)))return;
  const p=m5?group:single(group.hasVariant);
  if(p?.['@type']!=='Product'||!p.name||normalized(p.name)!==normalized(group.name)||!/^[A-Z0-9_-]{2,35}$/i.test(p.sku||''))return;
  const sku=p.sku,model=p.name,offer=m5?single(p.offers):p.offers;
  const result={model,sku,market:m5?'M5Stack 国际商城':'Shelly 美国商城',articleDate:null};
  let description='',image,parameters;
  if(m5){
    const docs='https://docs.m5stack.com/en/products/sku/'+sku;
    if(normalized(p.brand?.name)!==normalized(s.vendor)||!html.includes('href="'+docs+'"'))return;
    result.documentUrl=docs;
    image=p.image;
    description=String(p.description||'').replace(/\s+/g,' ').trim();
    // A dated changelog only describes a revision bearing the exact SKU.
    const revision=[...description.matchAll(/\b(20\d\d)\.(\d\d?)\.(\d\d?)\s+Released\s+.{1,76}?\(SKU:\s*([A-Z0-9_-]{2,35})\)/ig)]
      .filter(m=>m[4]===sku);
    if(revision.length===1){
      const [,y,m,d]=revision[0],on=y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0');
      if(Number.isFinite(Date.parse(on))&&new Date(on).toISOString().slice(0,10)===on)
        result.eventHint={type:'厂商记录该版本发布',on};
    }
  }else{
    const org=nodes.find(x=>x['@id']===single(group.brand)?.['@id']&&x.name===s.vendor);
    if(!org||!org['@id']||offer?.seller?.['@id']!==org['@id'])return;
    image=nodes.find(x=>x['@id']===single(p.image)?.['@id']&&x['@type']==='ImageObject')?.contentUrl;
    const own=plain.split(model+' Regular price ').at(-1);
    if(!own||own===plain)return;
    description=own.split(/Years Warranty|Customers also|You may also|Related products/i)[0].slice(0,1250);
    const blocks=own.split('Specifications Quantity Value Physical ');
    if(blocks.length===2)parameters=blocks[1].split(/Firmware capabilities|Related products|Shelly Smart Control|Warranty/i)[0].slice(0,1350);
  }
  result.availability=/^https?:\/\/schema\.org\/InStock$/.test(offer?.availability)?'in-stock':
    /^https?:\/\/schema\.org\/(?:OutOfStock|SoldOut|Discontinued)$/.test(offer?.availability)?'out-of-stock':'unverified';
  const quote=m5?offer:single(offer?.priceSpecification);
  const matched=m5?offer?.sku===sku&&String(offer?.url).split('?')[0]===url&&/\?variant=\d+$/.test(offer?.url):
    offer?.url===url&&quote?.['@type']==='UnitPriceSpecification'&&/\bin stock\b/i.test(description);
  const same=offer?.['@type']==='Offer'&&matched&&money(quote?.price)&&quote.priceCurrency==='USD';
  if(listing?.kind==='brand'&&listing.url===url&&listing.sourceUrl===s.feed&&listing.currency==='USD'){
    if(listing.sku!==sku||normalized(listing.model)!==normalized(model)||same&&Number(quote.price)!==listing.value)
      result.conflict=true;
    else if(same&&result.availability==='in-stock')
      result.price={value:listing.value,currency:'USD',basis:result.market+'目录与在售货号一致',observedOn:listing.observedOn};
  }
  const facts=description.split(/Package Size|Product Change|Version History|Customer Reviews|Learn and Documents/i)[0];
  return {result,image,facts,parameters:parameters||facts.split(/Specifications Specification Parameter/i).at(-1)};
}
