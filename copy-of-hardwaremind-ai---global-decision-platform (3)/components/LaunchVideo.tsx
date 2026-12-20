import { useCallback, useRef, useState } from 'react';
import { Download, Play, RotateCcw } from 'lucide-react';
import type { LaunchVideo as Video } from '../data/editorialRuntime';
import { validVideo } from '../data/editorialSupplements';
import { launchClips, launchFrames, launchStreams } from '../data/launchMedia';
import { LaunchStream } from './LaunchStream';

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

type Props = { video: Video; poster?: string; isZh?: boolean };
const media = '/videos/launch/';

export function LaunchVideo(props: Props) {
    return validVideo(props.video) ? <Player key={props.video.url} {...props} /> : null;
}

function Player({ video, poster, isZh = true }: Props) {
    const native = useRef<HTMLVideoElement>(null);
    const [selected, setSelected] = useState(0);
    const [requested, setRequested] = useState(false);
    const [failed, setFailed] = useState(false);
    const onFailure = useCallback(() => setFailed(true), []);
    const clips = launchClips.get(video.url);
    const clip = clips?.[selected];
    const base = clip && media + clip.file;
    const url = new URL(video.url);
    const file = base ? base + '.mp4' : /\.(mp4|webm|m4v|ogv)$/i.test(url.pathname) ? video.url : undefined;
    const embed = launchFrames.get(video.url) ?? playerUrl(url);
    const stream = launchStreams.get(video.url);
    const cover = base ? base + '.jpg' : poster?.startsWith('/images/') ? poster : undefined;
    const label = clip && (isZh ? clip.zh : clip.en);
    const name = label ? video.title + ' · ' + label : video.title;

    function playCurrent() {
        void native.current?.play().catch(() => { /* Native controls can retry. */ });
        setRequested(true);
    }

    return <div className="space-y-3" data-launch-video="">
        {failed ? <div className="grid aspect-video place-content-center justify-items-center gap-3 rounded-xl bg-zinc-900 text-white">
            <p role="alert" className="text-sm">{isZh ? '视频暂时无法加载' : 'Video could not load'}</p>
            <button type="button" onClick={() => { setRequested(true); setFailed(false); }}
                className="inline-flex items-center gap-2 rounded-full border border-white/40 px-4 py-2">
                <RotateCcw size={16} aria-hidden="true" />{isZh ? '重新播放' : 'Retry'}
            </button>
        </div> : file ? <div className="relative">
            <video ref={native} key={file} controls={!clip || requested} preload="none" playsInline poster={cover} src={file}
                autoPlay={requested} onError={onFailure} onPlay={() => setRequested(true)}
                className="block aspect-video w-full rounded-xl bg-black object-contain" aria-label={name}>
                {clip?.captions && <track kind="captions" label={clip.captions === 'zh' ? '中文' : 'English'}
                    srcLang={clip.captions} src={base + '.vtt'} />}
            </video>
            {clip && !requested && <>
                <button type="button" aria-label={(isZh ? '播放 ' : 'Play ') + name}
                    onClick={playCurrent}
                    className="group absolute inset-0 grid h-full w-full place-items-center rounded-xl bg-transparent text-white">
                    <span className="grid size-14 place-items-center rounded-full border border-white/50 bg-black/70 shadow-lg group-hover:bg-black/90">
                        <Play size={22} fill="currentColor" aria-hidden="true" />
                    </span>
                </button>
                <span className="pointer-events-none absolute right-3 top-3 rounded-md bg-black/75 px-2 py-1 text-xs tabular-nums text-white">{clip.duration}</span>
            </>}
        </div> : requested && stream ? <LaunchStream src={stream} title={video.title} onFailure={onFailure} />
        : requested && embed ? <iframe title={video.title} src={embed} className="aspect-video w-full rounded-xl border-0"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
        : (embed || stream) ? <button type="button" aria-label={(isZh ? '播放 ' : 'Play ') + video.title}
            onClick={() => setRequested(true)} className="relative isolate grid aspect-video w-full place-items-center overflow-hidden rounded-xl bg-zinc-900 text-white">
            {cover && <img className="absolute inset-0 -z-10 h-full w-full object-cover opacity-60" loading="lazy" src={cover} alt="" />}
            <span className="flex items-center gap-2 rounded-full border border-white/40 bg-black/70 px-4 py-2 text-sm font-semibold">
                <Play size={16} aria-hidden="true" />{isZh ? '播放发布会' : 'Play event'}
            </span>
        </button> : <p className="text-sm">{isZh ? '暂无站内视频' : 'Video not available here yet'}</p>}
        {clips && clips.length > 1 && <div role="group" aria-label={isZh ? '选择片段' : 'Select clip'}
            className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {clips.map((item, index) => <button key={item.file} type="button" aria-pressed={index === selected}
                onClick={() => {
                    setFailed(false);
                    if (selected === index) playCurrent();
                    setSelected(index);
                    setRequested(true);
                }}
                className={'ml-0 flex min-w-0 items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left text-sm ' +
                    (index === selected ? 'border-orange-500 bg-orange-500/10 font-semibold' : 'border-current/15 hover:border-orange-500/60')}>
                <span>{isZh ? item.zh : item.en}</span>
                <span className="text-xs tabular-nums opacity-75">{item.duration}</span>
            </button>)}
        </div>}
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{video.source} · <time dateTime={video.occurredAt}>{video.occurredAt}</time></span>
            {clip && <a className="inline-flex items-center gap-1 px-0 font-medium underline underline-offset-4"
                href={file} download={clip.file + '.mp4'}>
                <Download size={14} aria-hidden="true" />{isZh ? '下载视频' : 'Download video'}
            </a>}
        </div>
    </div>;
}
