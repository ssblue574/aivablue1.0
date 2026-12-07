import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChevronDown, ChevronUp, Play, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { recentArticles, sourceLink, type RuntimeArticle } from '../data/editorialRuntime';
import { eligibleReplays, safeReplayUrl, verifiedVideoBriefings, type VerifiedReplay } from '../data/videoBriefings';
import { useDisclosureActivation } from '../hooks/useDisclosureActivation';
import { ImageWithFallback } from './ImageWithFallback';
import './HomeCard.css';

interface KeynoteViewProps {
    t: (key: any) => string;
    articles?: RuntimeArticle[];
    replays?: readonly VerifiedReplay[];
}

const panel = 'overflow-hidden rounded-xl border border-zinc-200 bg-white text-zinc-900 dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100';
const faint = 'text-zinc-600 dark:text-zinc-300';
const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500';

function ReplayPlayer({ replay, zh, close }: { replay: VerifiedReplay; zh: boolean; close: () => void }) {
    const dialog = useRef<HTMLDialogElement>(null);
    const [failed, setFailed] = useState(false);
    const safeUrl = safeReplayUrl(replay.player);
    useEffect(() => {
        const modal = dialog.current;
        const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        modal?.showModal();
        return () => { modal?.close(); previous?.focus(); };
    }, []);
    return (
        <dialog ref={dialog} onCancel={event => { event.preventDefault(); close(); }}
            aria-labelledby="video-briefing-player-title"
            className="w-[calc(100%-2rem)] max-w-4xl max-h-[90dvh] overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-0 text-zinc-900 backdrop:bg-black/70 dark:border-white/20 dark:bg-zinc-900 dark:text-zinc-100">
            <div className="flex items-start justify-between gap-4 p-4 sm:p-5">
                <div>
                    <p className={`text-xs ${faint}`}>{replay.organizer} · {replay.occurredAt.slice(0, 10)}</p>
                    <h3 id="video-briefing-player-title" className="mt-1 text-lg font-semibold">{replay.title}</h3>
                </div>
                <button type="button" onClick={close} autoFocus className={`rounded-full p-2 ${focus}`} aria-label={zh ? '关闭视频' : 'Close video'}><X size={20} /></button>
            </div>
            <div className="aspect-video bg-black">
                {!safeUrl || failed ? <p role="status" className="p-5 text-white">{zh ? '视频暂时无法播放，请稍后再试。' : 'This replay is temporarily unavailable.'}</p>
                    : replay.player.kind === 'mp4' ? (
                        <video src={safeUrl} className="h-full w-full" controls playsInline autoPlay preload="metadata" onError={() => setFailed(true)} aria-label={replay.title} />
                    ) : (
                        <iframe className="h-full w-full border-0" src={safeUrl} title={replay.title}
                            allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen
                            referrerPolicy="strict-origin-when-cross-origin" />
                    )}
            </div>
            {replay.articleId && <Link className={`block p-4 text-sm ${focus}`} to={`/news/${encodeURIComponent(replay.articleId)}`}>{zh ? '查看同场图文快讯' : 'Read the event briefing'} <ArrowUpRight size={14} className="inline" /></Link>}
        </dialog>
    );
}

function VideoCollection({ items, zh }: { items: VerifiedReplay[]; zh: boolean }) {
    const [expanded, setExpanded] = useState(false);
    const [selected, setSelected] = useState<VerifiedReplay | null>(null);
    const toggle = useDisclosureActivation(() => setExpanded(value => !value));
    const preview = items.slice(0, 7);
    const render = (item: VerifiedReplay, hero = false) => (
        <button key={item.id} data-video-card={item.id} type="button" aria-haspopup="dialog" onClick={() => setSelected(item)}
            aria-label={`${zh ? '播放官方回放' : 'Play official replay'}：${item.title}`}
            className={`group flex h-full w-full flex-col text-left ${panel} ${focus}`}>
            <div className={`relative w-full shrink-0 overflow-hidden bg-zinc-100 dark:bg-zinc-800 ${hero ? (preview.length > 1 ? 'aspect-video lg:aspect-auto lg:min-h-[260px] lg:flex-1' : 'aspect-video') : 'aspect-[16/10]'}`}>
                {item.image?.startsWith('/images/') && <ImageWithFallback src={item.image} imageStatus="real" alt="" className="absolute inset-0 h-full w-full" />}
                <span className="absolute left-1/2 top-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/75 text-white group-hover:bg-black sm:h-12 sm:w-12">
                    <Play size={hero ? 22 : 17} className="ml-0.5" aria-hidden="true" />
                </span>
            </div>
            <div className={`p-3 sm:p-4 ${hero ? 'lg:p-5' : 'flex-1'}`}>
                <p className={`truncate text-xs ${faint}`}><time dateTime={item.occurredAt}>{item.occurredAt.slice(0, 10)}</time> · {item.organizer}</p>
                <h3 className={`mt-1 line-clamp-2 font-semibold ${hero ? 'text-lg sm:text-xl' : 'text-sm sm:text-base'}`}>{item.title}</h3>
                <p className={`mt-1 line-clamp-2 text-sm ${faint}`}>{item.description}</p>
            </div>
        </button>
    );
    return (
        <section data-briefing-section="video" aria-labelledby="video-briefings-title" className="border-t border-zinc-200 py-8 dark:border-white/10 sm:py-10">
            <header className="mb-5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 id="video-briefings-title" className="text-2xl font-bold tracking-tight sm:text-3xl">{zh ? '视频快讯' : 'Video briefings'}</h2>
                {items.length > 0 && <span className={`text-xs ${faint}`} aria-live="polite">
                    <span className="sm:hidden">{expanded ? items.length : Math.min(3, items.length)}</span>
                    <span className="hidden sm:inline">{expanded ? items.length : preview.length}</span> / {items.length}
                </span>}
            </header>
            <div id="video-briefing-cards">
                {preview.length === 0 ? (
                    <div className={`rounded-xl border border-zinc-200 px-5 py-7 dark:border-white/15 ${faint}`}>
                        <p className="text-sm font-medium">{zh ? '暂时没有通过站内播放验证的官方回放' : 'No official replays have passed the in-site playback check yet.'}</p>
                        <p className="mt-1 text-sm">{zh ? '通过手机和电脑端实测后，会在这里显示。' : 'Replays appear here after testing on mobile and desktop.'}</p>
                    </div>
                ) : (
                    <div className="flex flex-col items-stretch gap-3 lg:flex-row">
                        <div data-video-lead="" className={preview.length === 1 ? 'w-full' : 'w-full shrink-0 lg:w-[40%]'}>{render(preview[0], true)}</div>
                        {preview.length > 1 && <div data-video-grid="" className="aiva-fill-row min-w-0 flex-1">
                            {preview.slice(1).map((item, index) => <div key={item.id} className={!expanded && index >= 2 ? 'hidden sm:block' : undefined}>{render(item)}</div>)}
                        </div>}
                    </div>
                )}
                {expanded && items.length > 7 && <div className="aiva-fill-row aiva-fill-row-home-extra mt-3">{items.slice(7).map(item => render(item))}</div>}
            </div>
            {items.length > 3 && <button type="button" aria-expanded={expanded} aria-controls="video-briefing-cards"
                className={`mx-auto mt-5 flex min-h-11 items-center gap-2 rounded-full border border-zinc-300 px-5 text-sm hover:bg-zinc-100 dark:border-white/20 dark:hover:bg-white/10 ${focus}${items.length <= 7 ? ' sm:hidden' : ''}`} {...toggle}>
                {expanded ? (zh ? '收起' : 'Collapse') : (zh ? '展开更多' : 'Show more')}
                {expanded ? <ChevronUp data-chevron="up" size={16} aria-hidden="true" /> : <ChevronDown data-chevron="down" size={16} aria-hidden="true" />}
            </button>}
            {selected && <ReplayPlayer key={selected.id} replay={selected} zh={zh} close={() => setSelected(null)} />}
        </section>
    );
}

export function KeynoteView({ t, articles, replays = verifiedVideoBriefings }: KeynoteViewProps) {
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const inBeijing = (stamp: number) => new Date(stamp + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const start = inBeijing(now - 6 * day);
    const end = inBeijing(now);
    const zh = t('home_date_format') === 'zh-CN';
    const reports = recentArticles((articles ?? []).filter(item =>
        item.kind === 'flash' && sourceLink(item.sourceUrl) && item.displayDate >= start && item.displayDate <= end), now + 8 * 60 * 60 * 1000);
    return (
        <div className="min-h-screen bg-[#f5f5f7] text-zinc-900 dark:bg-black dark:text-zinc-100">
            <div className="mx-auto max-w-7xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
                <h1 className="text-3xl font-bold tracking-tight">{t('section_keynote_title')}</h1>
                <section data-briefing-section="text" aria-labelledby="text-briefings-title" className="py-8">
                    <h2 id="text-briefings-title" className="mb-5 text-2xl font-bold tracking-tight sm:text-3xl">{zh ? '图文快讯' : 'Event briefings'}</h2>
                    {reports.length ? <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        {reports.map(item => <li key={item.id}>
                            <Link className={`block h-full ${panel} ${focus}`} to={`/news/${encodeURIComponent(item.id)}`}>
                                {item.image?.startsWith('/images/') && <ImageWithFallback src={item.image} imageStatus={item.imageStatus}
                                    alt="" className="relative aspect-video w-full overflow-hidden" />}
                                <div className="p-4 sm:p-5">
                                    <time className={`mb-1 block text-sm ${faint}`} dateTime={item.occurredAt}>{item.displayDate}</time>
                                    <h3 className="font-semibold">{item.locales.zh.title}</h3>
                                    <p className={`mt-2 ${faint}`}>{item.locales.zh.lead}</p>
                                </div>
                            </Link>
                        </li>)}
                    </ul> : <p className={`text-sm ${faint}`}>{zh ? '最近 7 天暂无图文快讯。' : 'No event briefings in the last seven days.'}</p>}
                </section>
                <VideoCollection items={eligibleReplays(replays, start, end, now)} zh={zh} />
            </div>
        </div>
    );
}
