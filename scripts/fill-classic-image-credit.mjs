#!/usr/bin/env node
/**
 * 一次性补齐：给已入库的经典卡写回图权四件套，并把 imageSourceUrl 下载成本站图。
 * 只动下面三个 id，不动别的卡；--apply 才写文件和运行库，否则只打印计划。
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const APP = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
const RT = path.join(APP, 'public', 'editorial-runtime.json');
const CARDS = path.join(APP, 'public', 'images', 'cards');

const UA = 'AivaBot/1.0 (Aiva editorial archive; +https://aivablue.netlify.app)';

const TARGETS = [
  {
    id: 'milestone_1981_7',
    source: 'https://upload.wikimedia.org/wikipedia/commons/6/69/IBM_PC_5150.jpg',
    fields: {
      imageCredit: 'Boffy b（原摄）／Dpbsmith（修改）· Wikimedia Commons',
      imageRights: 'CC BY-SA 3.0',
      imageLicenseUrl: 'https://commons.wikimedia.org/wiki/File:IBM_PC_5150.jpg',
      imageCaption: 'IBM 5150 主机、IBM 5151 单色显示器和键盘，后摄档案照；画面所用 MS-DOS 5.0 不代表 1981 年首发配置。',
    },
  },
  {
    id: 'milestone_1985_12',
    source: 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/b2/NES-Console-Set.png/1280px-NES-Console-Set.png',
    fields: {
      imageCredit: 'Evan-Amos / Wikimedia Commons',
      imageRights: 'Public domain',
      imageLicenseUrl: 'https://commons.wikimedia.org/wiki/File:NES-Console-Set.png',
      imageCaption: '北美版 NES 前置卡带主机与有线手柄实物，Evan-Amos 档案照；不是日本 Famicom。',
    },
  },
  {
    id: 'milestone_1977_4',
    source: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a6/Atari-2600-Six-Switch-Console-01.jpg/1280px-Atari-2600-Six-Switch-Console-01.jpg',
    fields: {
      imageCredit: 'Evan-Amos / Wikimedia Commons',
      imageRights: 'Public domain',
      imageLicenseUrl: 'https://commons.wikimedia.org/wiki/File:Atari-2600-Six-Switch-Console-01.jpg',
      imageCaption: '六拨键版 Atari 2600 主机与手柄实物，Evan-Amos 档案照；不代表 1977 年首售当天批次。',
    },
  },
];

async function download(url) {
  const res = await fetch(url, { headers: { 'user-agent': UA, 'accept': 'image/*' } });
  if (!res.ok) throw new Error(`图片 HTTP ${res.status}：${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 20000) throw new Error(`图片过小 ${buf.length}B：${url}`);
  return buf;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const rt = JSON.parse(await fsp.readFile(RT, 'utf8'));
  const log = [];

  for (const t of TARGETS) {
    const classic = (rt.classics || []).find((c) => c && c.id === t.id);
    const card = (rt.cards || []).find((c) => c && c.id === t.id && c.kind === 'classic');
    if (!classic && !card) {
      log.push(`SKIP ${t.id}：库中无此卡`);
      continue;
    }

    let image = classic?.image || card?.image;
    if (apply) {
      const buf = await download(t.source);
      await fsp.mkdir(CARDS, { recursive: true });
      const tmp = path.join('/tmp', `${t.id}-src`);
      await fsp.writeFile(tmp, buf);
      const out = path.join(CARDS, `${t.id}.webp`);
      execFileSync('convert', [tmp, '-resize', '960x960>', '-quality', '82', out]);
      const size = (await fsp.stat(out)).size;
      image = `/images/cards/${t.id}.webp`;
      log.push(`IMG  ${t.id} -> ${image} (${Math.round(size / 1024)}KB, 源 ${Math.round(buf.length / 1024)}KB)`);
    } else {
      log.push(`PLAN ${t.id} 下载 ${t.source} 并转 webp`);
    }

    const patch = { ...t.fields, imageSourceUrl: t.source, image, imageStatus: 'real' };
    if (card) Object.assign(card, patch);
    if (classic) Object.assign(classic, patch);
    log.push(`OK   ${t.id} 写入 ${Object.keys(patch).join('/')}`);
  }

  if (apply) {
    await fsp.writeFile(RT, JSON.stringify(rt, null, 2) + '\n');
    log.push(`WROTE ${RT}`);
  }
  console.log(log.join('\n'));
}

await main();
