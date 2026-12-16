#!/usr/bin/env node
import { createHash, randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { readFile, writeFile, rename, rm, lstat } from 'node:fs/promises';
import { get as httpGet } from 'node:http';
import { get as httpsGet } from 'node:https';
import { gunzipSync } from 'node:zlib';
import { isIP } from 'node:net';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const MB = 1024 * 1024;
const asArray = v => Array.isArray(v) ? v : [];
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const nameHint = /(?:^|[/._-])(?:default|fallback|placeholder|dummy|generic|logo|favicon|og-default|default-og|og-image|ogimage|og-banner|social-image|social-share|share-image|sharing-image|twitter-card|site-thumbnail|no-image|noimage)(?:$|[/._-])/i;

function urlFor(value, base) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('缺少 URL');
  const url = new URL(value.trim(), base);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) throw new Error('非公开 HTTP(S) URL');
  url.hash = '';
  return url;
}

function publicIp(address) {
  if (isIP(address) === 4) {
    const [a, b, c] = address.split('.').map(Number);
    return a > 0 && a < 224 && ![10,127].includes(a) &&
      !(a === 100 && b >= 64 && b <= 127) && !(a === 169 && b === 254) &&
      !(a === 172 && b >= 16 && b <= 31) &&
      !(a === 192 && (b === 168 || (b === 0 && [0,2].includes(c)) || (b === 88 && c === 99))) &&
      !(a === 198 && ([18,19].includes(b) || (b === 51 && c === 100))) && !(a === 203 && b === 0 && c === 113);
  }
  return isIP(address) === 6 && /^[23][0-9a-f]{3}:/i.test(address) &&
    !/^(?:2001:(?:db8:|0:)|2002:|3fff:)/i.test(address);
}

async function publicAddress(url, signal, hop) {
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if ((!isIP(host) && !host.includes('.')) || /(?:^|\.)(?:localhost|local|internal|home|test|example|invalid|onion)$/i.test(host)) throw new Error('非公网主机');
  const addresses = isIP(host) ? [{ address: host, family: isIP(host) }] : await new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) return abort();
    signal.addEventListener('abort', abort, { once: true });
    lookup(host, { all: true }).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
  if (!addresses.length || addresses.some(({ address }) => !publicIp(address))) {
    // No connection is permitted, including for a mixed answer. Only the first
    // hop can be identified by a caller as its own fixed upstream.
    throw Object.assign(Error('DNS 指向非公网地址'),
      {code:'AIVA_DNS_REFUSED',direct:hop===0,lookupHost:host});
  }
  return addresses.find(a => a.family === 4) ?? addresses[0];
}

// Some public catalogues always gzip HTML even after an identity request.
// Bound both wire and inflated bytes. Do not relax media, code or JSON reads.
function compressedFeed(kind,method,headers){
  const enc=(headers['content-encoding']||'').toLowerCase();
  if(!enc||enc==='identity')return false;
  if(method==='GET'&&kind==='feed'&&enc==='gzip'&&
    /^(?:text\/(?:html|xml)|application\/(?:xml|atom\+xml|rss\+xml|xhtml\+xml))(?:;|$)/i.test(headers['content-type']||''))return true;
  throw Error('响应体不符合大小或编码限制');
}
export function feedBytes(bytes,headers){
  if(!Buffer.isBuffer(bytes)||bytes.length>2*MB)throw Error('响应体过大');
  return compressedFeed('feed','GET',headers)?gunzipSync(bytes,{maxOutputLength:2*MB}):bytes;
}

export async function requestPublic(value, kind, { signal: runSignal, method = 'GET' }={}) {
  if (!['GET','HEAD'].includes(method)) throw new Error('只支持 GET 或 HEAD');
  if (kind === 'video' && method !== 'HEAD') throw new Error('视频只允许检查响应头');
  let url = urlFor(value);
  const localSignal = AbortSignal.timeout(kind==='image'&&method==='GET'?30000:8000);
  const signal = runSignal ? AbortSignal.any([runSignal,localSignal]) : localSignal;
  const limit = kind === 'image' ? 12 * MB : 2 * MB;
  for (let hop = 0; hop <= 4; hop++) {
    const { address, family } = await publicAddress(url, signal, hop);
    const response = await new Promise((resolve, reject) => {
      const get = url.protocol === 'https:' ? httpsGet : httpGet;
      const request = get(url, {
        method, signal, agent: false, family, autoSelectFamily: false,
        lookup: (_hostname, _options, cb) => cb(null, address, family),
        headers: {
          'User-Agent': kind === 'feed' ? 'AivaNewsReader/1.0 (+https://aivablue.netlify.app/)' : 'AivaCoverVerifierBot/1.1 (+https://aivablue.netlify.app/; https://github.com/ssblue574/aivablue1.0)',
          Accept: kind === 'json' && url.hostname === 'api.github.com' ? 'application/vnd.github+json' :
            kind === 'text' ? 'text/plain' :
            kind === 'feed' ? 'application/rss+xml,application/atom+xml,application/xml,text/xml,text/html,application/xhtml+xml' :
            kind === 'image' ? 'image/jpeg,image/png,image/webp,image/gif' : kind === 'video' ? 'video/mp4' : 'text/html,application/xhtml+xml',
          'Accept-Encoding': 'identity',
        },
      }, res => {
        const status = res.statusCode;
        if (status !== 200) { res.destroy(); return resolve({ status, headers: res.headers }); }
        if (kind === 'video' && method === 'HEAD') {
          res.destroy();
          return resolve({ status, headers:res.headers, bytes:Buffer.alloc(0) });
        }
        let compressed;
        try { compressed=compressedFeed(kind,method,res.headers); }
        catch(e){ res.destroy();return reject(e); }
        if (Number(res.headers['content-length']) > limit) {
          res.destroy();
          return reject(new Error('响应体不符合大小或编码限制'));
        }
        const chunks = [];
        let length = 0;
        res.on('data', chunk => {
          length += chunk.length;
          if (length > limit) { reject(new Error('响应体过大')); res.destroy(); }
          else chunks.push(chunk);
        });
        res.on('error', reject);
        res.on('end', () => {
          try {
            const bytes=Buffer.concat(chunks);
            if(!compressed)return resolve({status,headers:res.headers,bytes});
            const plain=feedBytes(bytes,res.headers);
            resolve({status,headers:{...res.headers,'content-encoding':'identity','content-length':String(plain.length)},bytes:plain});
          } catch(e) { reject(e); }
        });
      });
      request.on('error', reject);
    });
    if ([301,302,303,307,308].includes(response.status) && response.headers.location && hop < 4) {
      const target = urlFor(response.headers.location, url);
      if (url.protocol === 'https:' && target.protocol !== 'https:') throw new Error('HTTPS 重定向降级');
      url = target;
    } else return { ...response, url: url.href };
  }
  throw new Error('重定向超过上限');
}

function decodeEntities(s) {
  const names = { amp:'&', quot:'"', apos:"'", lt:'<', gt:'>' };
  return s.replace(/&(?:#(x[\da-f]+|\d+)|([a-z]+));/gi, (raw,num,word) => {
    if (word) return names[word.toLowerCase()] ?? raw;
    const code = num[0].toLowerCase() === 'x' ? parseInt(num.slice(1),16) : Number(num);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : raw;
  });
}

export function metadata(html, page) {
  const text = html.split(/<\/head\s*>/i,1)[0]
    .replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
  const items = [];
  for (const [tag] of text.matchAll(/<meta\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi)) {
    const attrs = new Map();
    for (const [,key,dq,sq,uq] of tag.slice(5,-1).matchAll(/([^\s"'=<>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+))/g)) {
      if (!attrs.has(key.toLowerCase())) attrs.set(key.toLowerCase(), decodeEntities(dq ?? sq ?? uq));
    }
    const key = (attrs.get('property') ?? attrs.get('name') ?? '').trim().toLowerCase();
    const rank = ['og:image','og:image:url','og:image:secure_url','twitter:image','twitter:image:src'].indexOf(key);
    if (rank < 0) continue;
    try { items.push({ rank, url: urlFor(attrs.get('content'),page).href }); } catch { /* rejected URL */ }
  }
  return [...new Set(items.sort((a,b) => a.rank-b.rank).map(({url})=>url))].slice(0,8);
}

export function dimensions(b) {
  if (!Buffer.isBuffer(b) || b.length < 24) return null;
  const ascii = (start,end) => b.toString('ascii',start,end);
  if (b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) &&
    b.length >= 57 && b.readUInt32BE(8) === 13 && ascii(12,16) === 'IHDR' && ascii(b.length - 8,b.length - 4) === 'IEND') {
    let idat = false;
    for (let p=8; p+12<=b.length;) {
      const n=b.readUInt32BE(p), chunk=ascii(p+4,p+8);
      if (p+12+n>b.length) return null;
      if (chunk==='IDAT' && n) idat=true;
      if (chunk==='IEND') {
        return idat && n===0 && p+12===b.length ?
          { format:'png', width:b.readUInt32BE(16), height:b.readUInt32BE(20) } : null;
      }
      p+=12+n;
    }
    return null;
  }
  if (b[0]===255 && b[1]===216 && b[b.length-2]===255 && b[b.length-1]===217) {
    let frame=null;
    for (let p=2; p+4<b.length;) {
      if (b[p++]!==255) break;
      while (b[p]===255) p++;
      const m=b[p++];
      const n=b.readUInt16BE(p);
      if (n<2 || p+n>b.length) return null;
      if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(m) && n>=8) {
        frame={ format:'jpeg', width:b.readUInt16BE(p+5), height:b.readUInt16BE(p+3) };
      }
      if (m===0xda) return frame;
      p+=n;
    }
    return null;
  }
  if (ascii(0,4)==='RIFF' && ascii(8,12)==='WEBP' && b.readUInt32LE(4)+8===b.length) {
    let frame=null, extended=null, payload=false;
    for (let p=12; p+8<=b.length;) {
      const type=ascii(p,p+4), n=b.readUInt32LE(p+4), o=p+8;
      if (o+n+(n%2)>b.length) return null;
      if (type==='VP8X' && n>=10) extended={ format:'webp', width:1+b.readUIntLE(o+4,3), height:1+b.readUIntLE(o+7,3) };
      if (type==='VP8 ' && n>10 && b[o+3]===0x9d && b[o+4]===1 && b[o+5]===0x2a) {
        frame={ format:'webp', width:b.readUInt16LE(o+6)&16383, height:b.readUInt16LE(o+8)&16383 }; payload=true;
      }
      if (type==='VP8L' && n>5 && b[o]===0x2f) {
        const bits=b.readUInt32LE(o+1);
        frame={ format:'webp', width:1+(bits&16383), height:1+((bits>>>14)&16383) }; payload=true;
      }
      if (type==='ANMF' && n>16) payload=true;
      p=o+n+(n%2);
    }
    return payload ? extended ?? frame : null;
  }
  if (/^GIF8[79]a$/.test(ascii(0,6)) && b[b.length-1]===0x3b) {
    // Skip color tables and extension blocks, and require a complete image block.
    let p=13+(b[10]&128 ? 3*(2<<(b[10]&7)) : 0), sawImage=false;
    while (p < b.length) {
      const block=b[p++];
      if (block===0x3b) return p===b.length && sawImage ? {format:'gif',width:b.readUInt16LE(6),height:b.readUInt16LE(8)} : null;
      if (block===0x21) p++;
      else if (block===0x2c) {
        if (p+9>=b.length) return null;
        const flags=b[p+8];
        p+=9+(flags&128 ? 3*(2<<(flags&7)) : 0)+1;
        sawImage=true;
      } else return null;
      while (b[p] && p<b.length) p+=1+b[p];
      if (p>=b.length) return null;
      p++;
    }
  }
  return null;
}

const hash = b => createHash('sha256').update(b).digest('hex');
const mime = (response, regex) => regex.test(String(response.headers?.['content-type'] ?? '').split(';')[0].trim());
const possibleGeneric = u => {
  try { return nameHint.test(decodeURIComponent(new URL(u).pathname)); }
  catch { return true; }
};

// The label is supplied by the editorial source for an exact page/image pair.
 // Dimensions verify that it is a usable image; they do not prove it is a photograph.
function productEvidence(entry) {
  if (entry.channel !== 'product' && entry.kind !== 'product') return null;
  const out=new Map();
  const primary=(()=>{ try { return urlFor(entry.sourceUrl).href; } catch { return ''; } })();
  const direct = {sourceUrl:entry.sourceUrl,imageSourceUrl:entry.imageSourceUrl,
    imageStatus:entry.imageStatus,imageCredit:entry.imageCredit};
  for (const ev of [direct,...asArray(entry.coverEvidence)]) {
    if (!isObject(ev) || !['real','official-render'].includes(ev.imageStatus) ||
        typeof ev.imageCredit !== 'string' || !ev.imageCredit.trim()) continue;
    try {
      const source=urlFor(ev.sourceUrl).href, image=urlFor(ev.imageSourceUrl).href;
      // The sourceUrl on a rendered product must remain the exact manufacturer page.
      if (ev.imageStatus === 'official-render' && source!==primary) continue;
      const key=source+'\n'+image;
      const current=out.get(key);
      if (out.has(key) && (!current || current.imageStatus!==ev.imageStatus ||
          current.imageCredit!==ev.imageCredit.trim())) out.set(key,null);
      else out.set(key,{imageStatus:ev.imageStatus,imageCredit:ev.imageCredit.trim()});
    } catch { /* no evidence for an invalid URL */ }
  }
  return out;
}

export async function probeCover(entry, { request=requestPublic, acceptCandidate=()=>true }={}) {
  const attempts=[], handled=new Set(), homes=new Map();
  const signal=AbortSignal.timeout(60_000);
  const product=productEvidence(entry);
  let eligibleRender=null;
  const sourceUrls=[entry.sourceUrl,...asArray(entry.verifiedSources).map(v => typeof v==='string'?v:v?.url)];
  const get = async (url, kind) => {
    signal.throwIfAborted();
    const r = await request(url,kind,{signal});
    if (r.status!==200 || !r.bytes?.length) throw new Error('HTTP '+r.status);
    return r;
  };
  const homepage = async site => {
    if (!homes.has(site)) {
      homes.set(site,(async () => {
        try {
          const page=await get(site,'html');
          if (!mime(page,/^(text\/html|application\/xhtml\+xml)$/i)) return null;
          const urls=metadata(page.bytes.toString('utf8'),page.url), fingerprints=new Set();
          for (const imageUrl of urls.slice(0,4)) {
            try { fingerprints.add(hash((await get(imageUrl,'image')).bytes)); } catch { /* URL comparison still applies */ }
          }
          return {urls, fingerprints};
        } catch { return null; }
      })());
    }
    return homes.get(site);
  };
  for (const value of sourceUrls.slice(0,10)) {
    let source;
    try { source=urlFor(value).href; } catch { continue; }
    if (handled.has(source)) continue;
    handled.add(source);
    try {
      const page=await get(source,'html');
      if (!mime(page,/^(text\/html|application\/xhtml\+xml)$/i)) throw new Error('来源不是 HTML');
      const url=urlFor(page.url);
      if (url.pathname==='/' && !url.search) throw new Error('站点首页不能证明稿件配图');
      const candidates=metadata(page.bytes.toString('utf8'),page.url);
      if (!candidates.length) attempts.push({source,reason:'未找到 OG/Twitter 图片'});
      for (const candidate of candidates) {
        try {
          if (!acceptCandidate(candidate)) throw new Error('候选图不是指定的档案实物');
          const provenance=product?.get(source+'\n'+candidate);
          if (product && !provenance) throw new Error('产品图缺少这张图的实拍/渲染出处及署名');
          if (provenance?.imageStatus==='official-render' && url.href!==source) {
            throw new Error('官方渲染出处与稿件 sourceUrl 不一致');
          }
          if (possibleGeneric(candidate)) throw new Error('疑似默认分享图或占位图');
          const image=await get(candidate,'image');
          if (!acceptCandidate(image.url)) throw new Error('重定向后的图片不是指定的档案实物');
          if (possibleGeneric(image.url)) throw new Error('最终链接疑似默认分享图');
          if (!mime(image,/^(image\/(?:jpeg|jpg|png|webp|gif)|application\/octet-stream)$/i)) throw new Error('响应不是支持的图片格式');
          const size=dimensions(image.bytes);
          const declared=String(image.headers['content-type']).split(';')[0].toLowerCase();
          if (size && declared !== 'application/octet-stream' && declared.replace(/jpg$/, 'jpeg') !== 'image/'+size.format) {
            throw new Error('图片响应类型与文件头不符');
          }
          if (!size || size.width<320 || size.height<180 || size.width*size.height>40_000_000 ||
            size.width>10000 || size.height>10000 || size.width/size.height<0.45 || size.width/size.height>4.5) {
            throw new Error('图片文件头或尺寸不合格');
          }
          const home=await homepage(url.origin+'/');
          if (!home) throw new Error('未能排除站点通用分享图：首页基准不可读');
          if (home.urls.includes(candidate) || home.urls.includes(image.url) || home.fingerprints.has(hash(image.bytes))) {
            throw new Error('与站点首页通用分享图相同');
          }
          const result={ status:'found', imageSourceUrl:image.url, source, ...size,
            ...(provenance || {}), siteDefaultCheck:'compared', attempts };
          if (provenance?.imageStatus==='official-render') {
            eligibleRender ||= result;
            continue; // A verified real photo on any eligible source wins.
          }
          return result;
        } catch (error) { attempts.push({source, candidate, reason:error.message}); }
      }
    } catch (error) { attempts.push({source,reason:error.message}); }
  }
  return eligibleRender || { status:'needs-image', imageSourceUrl:null, attempts };
}

export async function main(args, lab={}) {
  const positionals=args.filter(arg=>arg!=='--dry-run' && arg!=='--file');
  if (positionals.length!==1 || args.filter(arg=>arg==='--file').length>1 || positionals[0].startsWith('--')) {
    throw new Error('用法：node scripts/fetch-cover.mjs [--file] <稿件.json> [--dry-run]');
  }
  const file=path.resolve(positionals[0]);
  const stat=await lstat(file);
  if (!stat.isFile() || stat.size>2*MB) throw new Error('稿件须为不超过 2 MiB 的常规 JSON 文件');
  const original=JSON.parse(await readFile(file,'utf8'));
  const entry=Array.isArray(original) && original.length===1 ? original[0] : original;
  if (!isObject(entry)) throw new Error('需要一份稿件对象或只有一份稿件的数组');
  const result=await probeCover(entry,lab);
  const updated={...entry, imageSourceUrl:result.imageSourceUrl};
  if (result.status==='needs-image') updated.imageStatus='needs-image';
  else if (result.imageStatus) {
    updated.imageStatus=result.imageStatus;
    updated.imageCredit=result.imageCredit;
  } else if (updated.imageStatus==='needs-image' || updated.imageStatus==='fallback') delete updated.imageStatus;
  if (!args.includes('--dry-run')) {
    const temp=file+'.'+randomUUID()+'.tmp';
    try {
      await writeFile(temp,JSON.stringify(Array.isArray(original)?[updated]:updated,null,2)+'\n',{flag:'wx',mode:stat.mode&0o777});
      await rename(temp,file);
    } finally { await rm(temp,{force:true}); }
  }
  return result;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    const result=await main(process.argv.slice(2));
    console.log(JSON.stringify(result,null,2));
    if (result.status==='needs-image') process.exitCode=2;
  } catch (error) { console.error(error.message); process.exitCode=1; }
}
