import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, link, lstat, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { dimensions, requestPublic, metadata } from './fetch-cover.mjs';
import { duplicateProductImage, imagePolicyIssue, publishedRender } from './product-image-policy.mjs';

const exec = promisify(execFile);
const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const privatePort = u => u.port || u.username || u.password;
const generic = /(?:^|[/._-])(?:logo|favicon|placeholder|generic|fallback|banner|default|share-image|social-share)(?:$|[/._-])/i;
// Drupal uses "default" as a site directory, independent of the file's contents.
// Still inspect every asset directory and the filename on both HTTP hops.
function genericAsset(url) {
  let path;
  try { path=decodeURIComponent(url.pathname); } catch { return true; }
  const file=path.replace(/^\/sites\/default\/files\//,'/');
  return !file.split('/').pop() || generic.test(file);
}
const min = 3 * 1024, max = 300 * 1024;

export function usesRunnerProductCover(entry) {
  return (entry?.channel === 'product' || (entry?.channel === 'flash' && entry.coverMode === 'runner')) && (entry.image == null ||
    (typeof entry.image === 'string' && !entry.image.trim()));
}

const https = value => {
  try { const u = new URL(value); return u.protocol === 'https:' && !privatePort(u) && u.hostname.includes('.') ? u : null; }
  catch { return null; }
};

export function runnerProductCoverIssue(entry) {
  if (!usesRunnerProductCover(entry)) return null;
  const source = https(entry.imageSourceUrl);
  if (!source || genericAsset(source)) return '合并器抓图要求具体产品的 HTTPS imageSourceUrl，禁止默认图或 logo';
  if (entry.imageStatus === 'official-render' && entry.channel === 'product' && entry.coverMode === 'runner') {
    // The source gate also checks that the verified manufacturer page actually links this asset.
    const issue = imagePolicyIssue(entry,{product:true});
    if (issue) return issue;
  } else if (entry.imageStatus != null && entry.imageStatus !== 'real') return '合并器抓图不接收示意图或未验证的官方渲染图';
  if (!https(entry.imageLicenseUrl)) return '合并器抓图要求 HTTPS imageLicenseUrl 和可核实使用依据';
  if (typeof entry.imageCredit !== 'string' || !entry.imageCredit.trim()) return '合并器抓图要求可显示的 imageCredit';
  return null;
}

const usableDimensions = d => d && ['png', 'jpeg', 'webp'].includes(d.format) &&
  d.width >= 240 && d.height >= 180 && d.width <= 10000 && d.height <= 10000 &&
  d.width * d.height <= 40_000_000 && d.width / d.height >= 0.45 && d.width / d.height <= 4.5;

// Re-encode the original, never pad a small output or relax a byte limit.
export async function boundedWebp(encode) {
  let bytes = await encode(1200,82);
  const retries = bytes.length < min ? [[1200,94],[1200,98]] : [[1200,74],[960,74],[800,70]];
  for (const [edge, quality] of retries) {
    if (bytes.length >= min && bytes.length <= max) break;
    bytes = await encode(edge,quality);
  }
  if (bytes.length < min || bytes.length > max) throw Error('转码后 WebP 超出 3–300 KiB：'+bytes.length+'B');
  return bytes;
}

async function encodeWebp(input, output, edge, quality) {
  const args = ['-limit','memory','96MiB','-limit','map','128MiB','-limit','disk','64MiB',
    input + '[0]', '-auto-orient', '-strip', '-resize', edge+'x'+edge+'>', '-quality', String(quality), output];
  try { await exec('magick', args, { timeout: 16000 }); }
  catch (e) {
    if (e.code !== 'ENOENT') throw new Error('WebP 转码失败或超过时间上限');
    try { await exec('convert', args, { timeout: 16000 }); }
    catch { throw new Error('WebP 转码失败或超过时间上限'); }
  }
}

// ImageMagick may decode the entire animation even with source.webp[0].
// An official demo cover needs only the original first frame. Never crop,
// synthesize a background, or increase decoder resource limits.
export function fullFirstFrame(source,d){
  if(d?.format!=='webp'||source.length<30||source.toString('ascii',12,16)!=='VP8X'||!(source[20]&2))return false;
  for(let p=12;p+8<=source.length;){
    const n=source.readUInt32LE(p+4),o=p+8,end=o+n+(n%2);
    if(end>source.length)break;
    if(source.toString('ascii',p,p+4)==='ANMF'){
      if(n<=16||source.readUIntLE(o,3)||source.readUIntLE(o+3,3)||
        source.readUIntLE(o+6,3)+1!==d.width||source.readUIntLE(o+9,3)+1!==d.height)
        throw Error('发布演示首帧未覆盖完整画布');
      return true;
    }
    p=end;
  }
  throw Error('发布演示的动画封装不完整');
}

// Some board manuals store a JPEG under a .png or .webp filename. Only reinterpret
// an immutable manufacturer asset, never a redirect, renamed upload or an
// arbitrary MIME mismatch. These are Git object IDs, not admission approvals.
const checkedBoardFiles = new Map([
  ['https://raw.githubusercontent.com/waveshareteam/ESP32-S3-Touch-LCD-5/77252e5ebd2f1ff9b06e22d8693903c960652669/assets/Product-1.webp', { size:112139, sha:'c221210123eae2d5aabceeb162046d79ca16478d' }],
  ['https://raw.githubusercontent.com/arduino/docs-content/35a348a5c24b00d6e41bd9d2e762e6a8b9302f38/content/hardware/mega/boards/mega-2560/datasheet/assets/ArduinoFeatureImage.png', { size:118345, sha:'84ae5b1816a80c90ba047be3c255db5a9e19b8e9' }],
]);

function mime(response) {
  return String(response.headers?.['content-type'] ?? '').split(';', 1)[0].trim().toLowerCase();
}

async function verifiedBoardJpeg(entry, head, response, request, signal) {
  const asset = entry.imageSourceUrl;
  if (entry.channel !== 'product' || entry.imageStatus !== 'real' || entry.coverMode !== 'runner' ||
      head.url !== asset || response.url !== asset || mime(head) !== mime(response) ||
      !Array.isArray(entry.verifiedSources)) return false;
  const arduino = /^https:\/\/raw\.githubusercontent\.com\/(arduino\/docs-content)\/([a-f0-9]{40})\/(content\/hardware\/[a-z0-9_-]+\/boards\/([a-z0-9_-]+)\/datasheet\/assets)\/(ArduinoFeatureImage\.png)$/.exec(asset);
  const waveshare = /^https:\/\/raw\.githubusercontent\.com\/(waveshareteam\/([A-Za-z0-9.-]+))\/([a-f0-9]{40})\/(assets)\/(Product-1\.webp)$/.exec(asset);
  let repo, ref, dir, board, name;
  if (arduino) {
    [,repo,ref,dir,board,name] = arduino;
    const root = 'https://raw.githubusercontent.com/' + repo + '/' + ref;
    if (entry.brand !== 'Arduino' || mime(response) !== 'image/png' ||
        !/Arduino/.test(entry.imageCredit) || !/CC BY-SA 4\.0\b/.test(entry.imageCredit) ||
        entry.imageLicenseUrl !== root + '/LICENSE.md' ||
        String(entry.model).toLowerCase().replace(/[-_ ]/g,'') !== board.replace(/[-_]/g,'') ||
        !entry.verifiedSources.includes(root + '/' + dir.slice(0,-7) + '/en-datasheet.md') ||
        !entry.verifiedSources.includes('https://docs.arduino.cc/hardware/' + board + '/')) return false;
  } else if (waveshare) {
    [,repo,board,ref,dir,name] = waveshare;
    const root = 'https://raw.githubusercontent.com/' + repo + '/' + ref;
    if (entry.brand !== 'Waveshare' || board !== entry.model || !/^[A-Za-z0-9]/.test(board) ||
        mime(response) !== 'image/webp' || !/Waveshare/.test(entry.imageCredit) ||
        !/Apache (?:License )?2\.0\b/.test(entry.imageCredit) || entry.imageLicenseUrl !== root + '/LICENSE' ||
        entry.sourceUrl !== 'https://www.waveshare.net/shop/' + board + '.htm' ||
        !entry.verifiedSources.includes('https://docs.waveshare.net/' + board + '/') ||
        !entry.verifiedSources.includes(root + '/README_ZH.md')) return false;
    const doc = await request(root + '/README_ZH.md', 'text', { signal });
    if (doc.status !== 200 || doc.url !== root + '/README_ZH.md' || mime(doc) !== 'text/plain') return false;
    const description = doc.bytes.toString('utf8');
    if (!description.includes('Waveshare ' + board + ' ') ||
        !/!\[主图\]\(\.\/assets\/Product-1\.webp\)/.test(description) ||
        !/本仓库遵循 Apache License 许可/.test(description) ||
        /图片.{0,28}(?:另行|保留|禁止|除外)/.test(description)) return false;
  } else return false;
  let file = checkedBoardFiles.get(asset);
  if (!file) {
    // Use directory metadata only. Never accept a manifest URL from a draft.
    const url = 'https://api.github.com/repos/' + repo + '/contents/' + dir + '?ref=' + ref;
    const result = await request(url, 'json', { signal });
    if (result.status !== 200 || result.url !== url || mime(result) !== 'application/json') return false;
    const files = JSON.parse(result.bytes.toString('utf8'));
    const rows = Array.isArray(files) && files.filter(f => f?.type === 'file' &&
      f.path === dir + '/' + name && f.download_url === asset);
    if (!rows || rows.length !== 1) return false;
    file = rows[0];
  }
  const bytes = response.bytes;
  if (file.size !== bytes.length || !/^[a-f0-9]{40}$/.test(file.sha)) return false;
  const blob = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
  return blob === file.sha;
}

export async function prepareRunnerProductCover(entry, index, { request = requestPublic } = {}) {
  const issue = runnerProductCoverIssue(entry);
  if (!usesRunnerProductCover(entry) || issue || !idPattern.test(entry.id)) throw new Error(issue ?? '无效产品抓图任务');
  let asset=entry.imageSourceUrl;
  if (entry.imageStatus==='official-render') {
    const page=await request(entry.sourceUrl,'page');
    if (page.status!==200 || new URL(page.url).href!==new URL(entry.sourceUrl).href)
      throw Error('合并时未能确认原厂新闻稿地址');
    const declared=metadata(page.bytes.toString('utf8'),page.url);
    asset=entry.coverVersion==='publisher-timestamp' ? publishedRender(entry,declared) :
      declared.find(u=>u===entry.imageSourceUrl);
    if (!asset) throw Error('原厂页面没有声明同一张分享图');
  }
  const signal = AbortSignal.timeout(12000);
  let head = await request(asset, 'image', { method:'HEAD', signal });
  // Only for a verified Apple OG asset. Different edges can serve stale cache keys.
  if (head.status === 404 && publishedRender(entry,[asset]) === asset) {
    const variants = new Set([entry.imageSourceUrl,asset.split('?')[0]]);
    variants.delete(asset);
    for (const variant of variants) {
      if (head.status !== 404 || publishedRender(entry,[variant]) !== variant) break;
      asset = variant;
      head = await request(asset, 'image', { method:'HEAD', signal });
    }
  }
  if (head.status !== 200) throw new Error('图片源 HEAD HTTP ' + head.status);
  const headDestination = https(head.url);
  if (!headDestination || genericAsset(headDestination)) throw new Error('图片重定向到非 HTTPS 或通用素材');
  const response = await request(asset, 'image', { signal });
  if (response.status !== 200) throw new Error('图片源 GET HTTP ' + response.status);
  const destination = https(response.url);
  if (!destination || headDestination.href !== destination.href) throw new Error('图片 HEAD 与 GET 的最终地址不一致');
  const source = response.bytes;
  const media = mime(response);
  const d = dimensions(source);
  if (!usableDimensions(d) || source.length < min || source.length > 12 * 1024 * 1024) {
    throw new Error('图源实际响应不是合规静态照片（' +
      (d ? d.format+' '+d.width+'×'+d.height : '无法识别完整文件') + '，'+source.length+'B）');
  }
  if (!['image/'+d.format,'application/octet-stream'].includes(media) &&
      !(d.format === 'jpeg' && ['image/png','image/webp'].includes(media) && await verifiedBoardJpeg(entry, head, response, request, signal))) {
    throw new Error('图源实际响应不是合规静态照片（MIME 与 '+d.format+' 不符，未能确认同版原图）');
  }
  const work = await mkdtemp(path.join(os.tmpdir(), 'aiva-product-cover-'));
  try {
    const input = path.join(work,'source.' + d.format), output = path.join(work,'result.webp');
    await writeFile(input, source, { flag:'wx' });
    let still=input;
    if(entry.channel==='flash'&&fullFirstFrame(source,d)){
      still=path.join(work,'frame.webp');
      await exec('webpmux',['-get','frame','1',input,'-o',still],{timeout:5000});
      const bytes=await readFile(still),frame=dimensions(bytes);
      if(!usableDimensions(frame)||frame.format!=='webp'||frame.width!==d.width||frame.height!==d.height||
        fullFirstFrame(bytes,frame))throw Error('原片首帧无法独立解码');
    }
    const bytes = await boundedWebp(async (edge,quality)=>{
      await encodeWebp(still,output,edge,quality);
      return readFile(output);
    });
    const result = dimensions(bytes);
    if (!usableDimensions(result) || result.format !== 'webp' || bytes.length < min || bytes.length > max)
      throw new Error('转码后 WebP 格式或尺寸不合规：'+JSON.stringify(result)+' '+bytes.length+'B');
    const digest = createHash('sha256').update(bytes).digest('hex');
    const duplicate = duplicateProductImage(digest,entry,index);
    if (duplicate) throw new Error(duplicate);
    return { bytes, digest, imageSourceUrl:asset, image: '/images/cards/' + entry.id + '.webp' };
  } finally { await rm(work,{recursive:true,force:true}); }
}

export async function storeRunnerProductCover(publicDir, image, bytes) {
  if (!/^\/images\/cards\/[a-z0-9]+(?:-[a-z0-9]+)*\.webp$/.test(image)) throw new Error('站内图文件名非法');
  const root = await realpath(publicDir);
  const images = path.join(root, 'images');
  await mkdir(images,{recursive:true});
  if (await realpath(images) !== images) throw new Error('站内图片目录不安全');
  const dir = path.join(images,'cards');
  await mkdir(dir,{recursive:true});
  if (await realpath(dir) !== dir || !(await lstat(dir)).isDirectory()) throw new Error('站内图片目录不安全');
  const dest = path.join(root,image.slice(1));
  const work = await mkdtemp(path.join(dir,'.aiva-cover-'));
  try {
    const tmp = path.join(work,'image.webp');
    await writeFile(tmp,bytes,{flag:'wx'});
    await link(tmp,dest); // no replacement; previous or untracked images remain intact
    return dest;
  } finally { await rm(work,{recursive:true,force:true}); }
}
