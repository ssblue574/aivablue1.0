// Keep the credit and original URL. For matching Commons files, request a
// standard preview of exactly that file, before any attempt at its large master.
import {createHash} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import {requestPublic} from './fetch-cover.mjs';

export const mediaHost='upload.wikimedia.org';
// Remove only the known copy-from-viewer suffix, after independently verifying
// both the MD5 directory and the exact Commons license filename. Preserve raw JSON.
export function sourceForArticle(raw,license){
  if(typeof raw!=='string'||!/(?:【turn|ImageDisplayed|[\r\n])/.test(raw))return raw;
  const match=raw.match(/^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/[0-9a-f]\/[0-9a-f]{2}\/[^/?#\\\s]+\.(?:jpe?g|png))\)\r?\n【turn\d+view\d+】<<ImageDisplayed>>$/i);
  if(!match||!commonsPreview(match[1],license))throw Error('图片链接混有引用标记且无法与授权页唯一对应');
  return match[1];
}
export function commonsPreview(source,license) {
  const u=new URL(source);
  if(u.hostname!==mediaHost)return;
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash)
    throw Error('媒体原件不是公开的文件直链');
  const m=u.pathname.match(/^\/wikipedia\/commons\/([0-9a-f])\/([0-9a-f]{2})\/([^/]+\.(?:jpe?g|png))$/i);
  if(!m)return;
  const filename=decodeURIComponent(m[3]);
  if(/[\\/?#\x00-\x1f]/.test(filename)||filename.normalize('NFC')!==filename)throw Error('原件文件名异常');
  const md5=createHash('md5').update(filename).digest('hex');
  if(m[1]!==md5.slice(0,1)||m[2]!==md5.slice(0,2))throw Error('原件路径与文件名不符');
  let info;
  try{info=new URL(license)}catch{return}
  if(info.origin!=='https://commons.wikimedia.org'||info.username||info.password||
     !decodeURIComponent(info.pathname).startsWith('/wiki/File:'))return;
  if(decodeURIComponent(info.pathname).slice(11).replaceAll(' ','_')!==filename)
    throw Error('授权页与原件名称不一致');
  if(Buffer.byteLength(filename)>140)return; // special hashed names for long thumbnails
  return u.origin+u.pathname.replace('/commons/','/commons/thumb/')+'/1280px-'+m[3];
}

export function retryTime(header,now) {
  const raw=String(header??'').trim();
  const until=/^\d{1,9}$/.test(raw)?now+Number(raw)*1000:Date.parse(raw);
  return Number.isFinite(until)&&until>now?until:now+15*60000;
}

export function imageDelivery({read=requestPublic,now=Date.now,wait=sleep,blockedUntil=0}={}){
  let next=0;
  const held=()=>Object.assign(Error('图片源 HTTP 429，暂停到 '+new Date(blockedUntil).toISOString()),{temporary:true,blockedUntil});
  const load=async(source,license)=>{
    const same=new URL(source).hostname===mediaHost;
    const preview=commonsPreview(source,license);
    for(const url of preview?[preview,source]:[source]){
      if(same){
        if(blockedUntil>now())throw held();
        if(next>now())await wait(next-now());
        next=now()+5000;
      }
      const r=await read(url,'image');
      if(same&&r.status===429){
        blockedUntil=retryTime(r.headers?.['retry-after'],now());
        throw held();
      }
      // Missing derivative only. Never retry a permissions or rate response.
      if(url===preview&&r.status===404)continue;
      if(r.status!==200)throw Object.assign(Error('图片源 HTTP '+r.status),{temporary:r.status===429||r.status>=500});
      if(same&&(r.url!==url||!/^image\/(?:jpeg|png|webp)(?:;|$)/i.test(r.headers?.['content-type']??'')))
        throw Error('媒体原件响应地址变化或非真实图片');
      return r.bytes;
    }
  };
  return {load,until:()=>blockedUntil};
}
