#!/usr/bin/env node
/**
 * 撤下产品卡与经典卡上的民间实拍图（维基共享、店内展台、手持照等），改回分类示意图。
 * 只有官方渲染图/官方新闻稿图才允许出现；没有官方图就显示示意图。
 * 幂等：没有命中就什么都不改。
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const APP = 'copy-of-hardwaremind-ai---global-decision-platform (3)';
const RUNTIME = path.join(APP, 'public', 'editorial-runtime.json');
const CARDS = path.join(APP, 'public', 'images', 'cards');

const ILLUSTRATION = {
  家用智能: 'home.svg',
  游戏: 'game.svg',
  音频设备: 'audio.svg',
  智能穿戴: 'wearable.svg',
  数码与计算: 'computing.svg',
  电脑: 'computing.svg',
  影像器材: 'camera.svg',
  手机: 'phone.svg',
  机器人: 'robot.svg',
  软件: 'software.svg',
  互联网: 'software.svg',
  出行: 'mobility.svg',
  交通: 'mobility.svg',
  工业: 'industrial.svg',
  农业: 'agriculture.svg',
  航空: 'aircraft.svg',
  耳机: 'headset.svg',
};

/** 民间来源：维基共享（用户自拍/展台照）、以及明确标注 User 上传的图床 */
const INFORMAL = /(?:^|\.)(?:wikimedia\.org|wikipedia\.org)|commons\.wikimedia|\/wikipedia\/commons|upload\.wikimedia/i;

const illustrationFor = (category) =>
  `/images/card-illustrations/${ILLUSTRATION[category] ?? 'generic.svg'}`;

const source = await fs.readFile(RUNTIME, 'utf8');
const rt = JSON.parse(source);
const hits = [];

for (const card of [...(rt.cards ?? []), ...(rt.classics ?? [])]) {
  if (!card) continue;
  const informal = INFORMAL.test(String(card.imageSourceUrl ?? '')) ||
    /Wikimedia Commons|维基共享/i.test(String(card.imageCredit ?? ''));
  if (!informal) continue;
  hits.push(card.id);
  card.image = illustrationFor(card.category);
  card.imageStatus = 'fallback';
  delete card.imageSourceUrl;
  delete card.imageCredit;
  delete card.imageLicenseUrl;
  delete card.imageRights;
  delete card.imageCaption;
  delete card.imageProofUrl;
}

if (!hits.length) {
  console.log('没有需要撤下的非官方图');
} else {
  await fs.writeFile(RUNTIME, `${JSON.stringify(rt, null, 2)}\n`, 'utf8');
  for (const id of hits) {
    await fs.rm(path.join(CARDS, `${id}.webp`), { force: true });
  }
  console.log(`已撤下 ${new Set(hits).size} 张非官方图：${[...new Set(hits)].join('、')}`);
}
