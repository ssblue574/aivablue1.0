import type { LaunchVideo, RuntimeArticle } from './editorialRuntime';
import { validVideo } from './editorialSupplements';
import downloads from './launchDownloads.json';

export type Clip = {
    file: string;
    zh: string;
    en: string;
    duration: string;
    captions?: 'zh' | 'en';
    portrait?: boolean;
};

const clip = (file: string, duration: string, zh = '', en = '', captions?: Clip['captions']): Clip =>
    ({ file, duration, zh, en, captions });

// Use the exact, reviewed source URL as the key. No user-supplied path is used as a local filename.
const releases = {
    'https://github.com/RWuilin/OneMoreChar/releases/tag/v0.1.0': {
        title: 'OneMoreChar · 字符越界演示',
        clips: [clip('onemorechar-zh', '0:15', '中文版', '中文'), clip('onemorechar-en', '0:15', '英文版', 'English')],
    },
    'https://github.com/nanfengy/Swoop/releases/tag/v1.0.0': {
        title: 'Swoop · 录屏交办的合成输入样例',
        clips: [clip('swoop-turntable', '0:56', '音箱设计评审', 'Speaker review'),
            clip('swoop-mobility', '1:00', '共享单车调度', 'Bike sharing')],
    },
    'https://github.com/DanimanX/ReplicantX0X/releases/tag/0.0.2': {
        title: 'ReplicantX0X · Blood Rave Acid',
        clips: [clip('replicant', '0:34')],
    },
};

export const launchClips = new Map<string, Clip[]>([
    ...Object.entries(downloads).map(([url, items]): [string, Clip[]] => [url, items.map(item => ({
        ...item, captions: item.captions === 'zh' ? 'zh' : 'en',
    }))]),
    ...Object.entries(releases).map(([url, item]): [string, Clip[]] => [url, item.clips]),
    ['https://lance-gan.github.io/ReleaseLens/watch/?film=demo&lang=zh', [
        clip('releaselens-demo-zh', '1:45', '完整演示 · 中文', 'Demo · 中文', 'zh'),
        clip('releaselens-demo-en', '1:45', '完整演示 · 英文', 'Demo · English', 'en'),
        clip('releaselens-trailer-zh', '0:30', '短片 · 中文', 'Trailer · 中文', 'zh'),
        clip('releaselens-trailer-en', '0:30', '短片 · 英文', 'Trailer · English', 'en'),
    ]],
    ['https://yang-yizhe.github.io/OpenDive/', [
        clip('opendive-2048', '0:56', '从桌面到 2048', 'Desktop to 2048'),
        clip('opendive-mail', '0:51', '从收件箱到写邮件', 'Inbox to compose'),
        clip('opendive-confirm', '0:17', '删除前确认', 'Confirm deletion'),
        clip('opendive-weather', '0:43', '从深圳到旧金山', 'Shenzhen to San Francisco'),
    ]],
    ['https://jerryzhang-z.github.io/formloop/?lang=zh-CN', [
        clip('formloop-zh', '1:15', '中文版', '中文'), clip('formloop-en', '1:15', '英文版', 'English'),
    ]],
    ['https://m0-ar.github.io/sceneproof/app/proof.html', [clip('sceneproof', '0:08')]],
    ['https://saadkamal.github.io/opensky/', [
        clip('opensky-shopping', '0:33', '语音购物', 'Shopping by voice', 'en'),
        clip('opensky-desktop', '3:40', '桌面多任务', 'Desktop tasks', 'en'),
    ]],
    ['https://jinbay.co.jp/gendrawer/usecase/steel-plate-drafting-check', [clip('jinbay', '2:22')]],
    ['https://consumer.huawei.com/content/dam/huawei-cbg-site/cn/mkt/launch/261124/normal/event/video.mp4', [clip('mate-x8', '6:22')]],
    ['https://consumer.huawei.com/content/dam/huawei-cbg-site/cn/mkt/launch/261028/eventpage/video.mp4', [clip('huawei-1028', '6:19')]],
    ['https://cdn.openai.com/mdx-assets/53ee3208-92f2-4220-bf6a-045fcc4ed950/77663935-cf17-47c3-b4a0-791a2a43b84c.ceb9a897.mp4', [clip('astra', '0:12')]],
    ['https://oss.sensetime.com/strapi/uploads/external_f704dff421b57afbc0092888_004_wechat_video_wxv_4821160298143399937_00c4d8bddd.mp4', [clip('realita', '0:20')]],
]);

// These events have official streaming players, without a published file download.
export const launchFrames = new Map([
    ['https://www.nvidia.cn/gtc/dc/spotlight-sessions/', 'https://live.nvidia.cn/common/player.html?fallback=true&event=20261202-gtc-dc&streaming-profile=u&autoplay=false'],
    ['https://www.honor.com/cn/activity/honor-700-series-launch/', 'https://vku.youku.com/live/ilproom?id=8221171&custompage=true'],
]);
export const launchStreams = new Map([
    ['https://developer.apple.com/cn/videos/play/wwdc2026/101/', 'https://events-delivery.apple.com/0601eknundukyswuegvjcidvurtztakr/vod_main_vdhwwrygnmzydhppixlrqwduiqffztdw/vod_main_vdhwwrygnmzydhppixlrqwduiqffztdw.m3u8'],
]);

export function launchVideoFor(article: RuntimeArticle): LaunchVideo | undefined {
    if (article.kind !== 'flash' || article.launch === false) return;
    if (validVideo(article.video)) return article.video;
    // Attach recordings bundled with the exact published release, without changing editorial records.
    const url = article.sourceUrl;
    if (!article.launch || !url || !Object.hasOwn(releases, url)) return;
    const { title } = releases[url as keyof typeof releases];
    const video = { title, url, source: article.source, occurredAt: article.occurredAt };
    if (validVideo(video)) return video;
}
