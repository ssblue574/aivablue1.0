import { useState } from 'react';
import { Play } from 'lucide-react';
import type { LaunchVideo as Video } from '../data/editorialRuntime';
import { validVideo } from '../data/editorialSupplements';
import { resolveFlashPlayback } from '../data/flashPlayback';

export function LaunchVideo({ video, poster, isZh = true, strictFlash = false }: { video: Video; poster?: string; isZh?: boolean; strictFlash?: boolean }) {
    const [playing, setPlaying] = useState(false);
    if (!validVideo(video)) return null;
    const playback = resolveFlashPlayback(video.url, !strictFlash);
    if (!playback) return null;
    const cover = poster?.startsWith('/images/') ? poster : undefined;
    return <div className="space-y-2" data-launch-video="">
        {playback.kind === 'file' ? <video controls preload="none" playsInline poster={cover} src={playback.src}
            className="aspect-video w-full rounded-xl bg-black object-contain" aria-label={video.title} />
        : playing ? <iframe title={video.title} src={playback.src} className="aspect-video w-full rounded-xl border-0"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
        : <button type="button" aria-label={(isZh ? '播放 ' : 'Play ') + video.title}
            onClick={() => setPlaying(true)} className="relative isolate grid aspect-video w-full place-items-center overflow-hidden rounded-xl bg-zinc-900 text-white">
            {cover && <img className="absolute inset-0 -z-10 h-full w-full object-cover opacity-60" loading="lazy" src={cover} alt="" />}
            <span className="flex items-center gap-2 rounded-full bg-black/70 px-4 py-2 text-sm font-semibold">
                <Play size={16} aria-hidden="true" />{isZh ? '播放发布会' : 'Play event'}
            </span>
        </button>}
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{video.source} · <time dateTime={video.occurredAt}>{video.occurredAt}</time></span>
            {playback.kind === 'file' && playback.local && <a className="underline underline-offset-4" href={playback.local.notice} target="_blank" rel="noopener noreferrer">
                {playback.local.credit}
            </a>}
        </div>
    </div>;
}
