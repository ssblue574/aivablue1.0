import sceneproofFile from '../media/flash/sceneproof-aura.mp4?url';
import sceneproofLicense from '../media/flash/sceneproof-LICENSE.txt?url';
import releaseLensFile from '../media/flash/releaselens-demo-zh.mp4?url';
import releaseLensLicense from '../media/flash/releaselens-LICENSE.txt?url';

type LocalClip = { src: string; notice: string; credit: string };
type Playback = { kind: 'file'; src: string; local?: LocalClip } | { kind: 'embed'; src: string };

// Only exact, reviewed originals are mirrored; general web pages are never framed.
const localClips = new Map<string, LocalClip>([
    ['https://m0-ar.github.io/sceneproof/app/proof.html', {
        src: sceneproofFile, notice: sceneproofLicense, credit: 'SceneProof contributors · MIT',
    }],
    ['https://lance-gan.github.io/ReleaseLens/watch/?film=demo&lang=zh', {
        src: releaseLensFile, notice: releaseLensLicense, credit: 'Lance-Gan · MIT',
    }],
]);

const officialEmbeds = new Map<string, string>([
    // Apple original channel; YouTube oEmbed returned this same watch ID and author.
    ['https://developer.apple.com/cn/videos/play/wwdc2026/101/', 'https://www.youtube.com/watch?v=hF8swzNR1-o'],
]);

export function resolveFlashPlayback(raw: string, allowLegacyDirect = false): Playback | undefined {
    const local = localClips.get(raw);
    if (local) return { kind: 'file', src: local.src, local };
    let url: URL;
    try { url = new URL(officialEmbeds.get(raw) ?? raw); } catch { return; }
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return;
    const host = url.hostname.replace(/^(?:www|m)\./, '');
    const [, kind, id] = url.pathname.split('/');
    if (['youtube.com', 'youtube-nocookie.com', 'youtu.be'].includes(host)) {
        const code = host === 'youtu.be' ? kind : kind === 'watch' ? url.searchParams.get('v')
            : ['live', 'embed', 'shorts'].includes(kind) ? id : undefined;
        if (code && /^[\w-]{11}$/.test(code)) return { kind: 'embed', src: 'https://www.youtube-nocookie.com/embed/' + code + '?autoplay=1&playsinline=1' };
    }
    if (host === 'bilibili.com' && kind === 'video' && /^BV[A-Za-z0-9]{10}$/.test(id)) {
        const part = url.searchParams.get('p');
        return { kind: 'embed', src: 'https://player.bilibili.com/player.html?bvid=' + id + '&high_quality=1&autoplay=1' +
            (part && /^\d+$/.test(part) ? '&page=' + part : '') };
    }
    if (host === 'vimeo.com' && /^\d+$/.test(kind)) return { kind: 'embed', src: 'https://player.vimeo.com/video/' + kind + '?autoplay=1' };
    if (allowLegacyDirect && /\.(mp4|webm|m4v|ogv)$/i.test(url.pathname)) return { kind: 'file', src: url.href };
}
