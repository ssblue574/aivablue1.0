import { useState } from 'react';
import { Play } from 'lucide-react';
import type { LaunchVideo as Video } from '../data/editorialRuntime';
import { validVideo } from '../data/editorialSupplements';

// Never frame a supplied URL directly. Only known player URLs built from a validated ID.
function playerUrl(url: URL) {
    const host = url.hostname.replace(/^(?:www|m)\./, '');
    const [, kind, id] = url.pathname.split('/');
    if (['youtube.com', 'youtube-nocookie.com', 'youtu.be'].includes(host)) {
        const code = host === 'youtu.be' ? kind : kind === 'watch' ? url.searchParams.get('v')
            : ['live', 'embed', 'shorts'].includes(kind) ? id : undefined;
        if (code && /^[\w-]{11}$/.test(code)) return 'https://www.youtube-nocookie.com/embed/' + code + '?autoplay=1';
    }
    if (host === 'bilibili.com' && kind === 'video' && /^BV[A-Za-z0-9]{10}$/.test(id)) {
        const part = url.searchParams.get('p');
        return 'https://player.bilibili.com/player.html?bvid=' + id + '&high_quality=1&autoplay=1' +
            (part && /^\d+$/.test(part) ? '&page=' + part : '');
    }
    if (host === 'vimeo.com' && /^\d+$/.test(kind)) return 'https://player.vimeo.com/video/' + kind + '?autoplay=1';
}

export function LaunchVideo({ video, poster, isZh = true }: { video: Video; poster?: string; isZh?: boolean }) {
    const [playing, setPlaying] = useState(false);
    if (!validVideo(video)) return null;
    const url = new URL(video.url);
    const embed = playerUrl(url);
    const file = /\.(mp4|webm|m4v|ogv)$/i.test(url.pathname);
    const cover = poster?.startsWith('/images/') ? poster : undefined;
    return <div className="space-y-2" data-launch-video="">
        {file ? <video controls preload="none" playsInline poster={cover} src={video.url}
            className="aspect-video w-full rounded-xl bg-black object-contain" aria-label={video.title} />
        : embed && playing ? <iframe title={video.title} src={embed} className="aspect-video w-full rounded-xl border-0"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
        : embed && <button type="button" aria-label={(isZh ? '播放 ' : 'Play ') + video.title}
            onClick={() => setPlaying(true)} className="relative isolate grid aspect-video w-full place-items-center overflow-hidden rounded-xl bg-zinc-900 text-white">
            {cover && <img className="absolute inset-0 -z-10 h-full w-full object-cover opacity-60" loading="lazy" src={cover} alt="" />}
            <span className="flex items-center gap-2 rounded-full bg-black/70 px-4 py-2 text-sm font-semibold">
                <Play size={16} aria-hidden="true" />{isZh ? '播放发布会' : 'Play event'}
            </span>
        </button>}
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{video.source} · <time dateTime={video.occurredAt}>{video.occurredAt}</time></span>
            <a className="inline-flex items-center gap-1 font-medium underline underline-offset-4"
                href={video.url} target="_blank" rel="noopener noreferrer">
                <Play size={14} aria-hidden="true" />{isZh ? '前往原站观看' : 'Watch at source'} ↗
            </a>
        </div>
    </div>;
}
