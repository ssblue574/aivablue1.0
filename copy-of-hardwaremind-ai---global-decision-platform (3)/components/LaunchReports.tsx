import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { RuntimeArticle, StandaloneVideo } from '../data/editorialRuntime';
import { beijingDate, isWebLink, recordedDate, validStandalone } from '../data/editorialSupplements';
import { launchVideoFor } from '../data/launchMedia';
import { dateLabel, FilmPreview, previewOf, ScreeningDialog, Spotlight, type Screening } from './LaunchLibrary';
import './LaunchReports.css';

type Filter = 'all' | 'videos' | 'reports';

function Stories({ items, isZh }: { items: RuntimeArticle[]; isZh: boolean }) {
    return <ul className="launch-rows">{items.map(item => <li key={item.id}>
        <Link to={'/news/' + encodeURIComponent(item.id)}>
            <div className="story-text">
                <time dateTime={item.displayDate}>{dateLabel(item.displayDate, isZh)}</time>
                <h3>{item.locales.zh.title}</h3>
            </div>
            {item.image?.startsWith('/images/') && <img src={item.image} loading="lazy" alt="" />}
            <ChevronRight size={20} strokeWidth={1.6} aria-hidden="true" />
        </Link>
    </li>)}</ul>;
}

export function LaunchReports({ articles, standaloneVideos, isZh }: {
    articles: RuntimeArticle[]; standaloneVideos: StandaloneVideo[]; isZh: boolean;
}) {
    const [filter, setFilter] = useState<Filter>('all');
    const [playing, setPlaying] = useState<Screening>();
    const header = useRef<HTMLDivElement>(null);
    const today = beijingDate();
    const start = beijingDate(Date.now() - 6 * 86_400_000);
    const reports = articles.filter(item => item.kind === 'flash' &&
        recordedDate(item.occurredAt, today) && recordedDate(item.displayDate, today))
        .sort((a, b) => b.displayDate.localeCompare(a.displayDate));
    const videos = new Map<string, Screening>();
    const launches: RuntimeArticle[] = [];
    const archive: RuntimeArticle[] = [];
    for (const item of reports) {
        const video = launchVideoFor(item);
        if (video && isWebLink(item.sourceUrl) && !videos.has(video.url)) {
            videos.set(video.url, {
                video: { ...video, sourceUrl: item.sourceUrl, summary: item.locales.zh.lead }, article: item,
            });
        } else if (item.launch === true && isWebLink(item.sourceUrl) && item.displayDate >= start) {
            launches.push(item);
        } else {
            archive.push(item);
        }
    }
    for (const video of standaloneVideos) {
        if (validStandalone(video) && !videos.has(video.url)) videos.set(video.url, { video });
    }
    const cards = [...videos.values()].sort((a, b) => b.video.occurredAt.localeCompare(a.video.occurredAt));

    const feature = filter === 'all' ? cards.find(item => previewOf(item, isZh).file === 'astra') : undefined;
    const rest = cards.filter(item => item !== feature);
    const visible = filter === 'all' ? rest.slice(0, 6) : rest;
    const filters: [Filter, string][] = [
        ['all', isZh ? '全部' : 'All'], ['videos', isZh ? '视频' : 'Videos'], ['reports', isZh ? '图文' : 'Stories'],
    ];
    return <div className="launch-library">
        <div className="launch-wrap">
            <div className="launch-header" ref={header}>
                <h1>{isZh ? '发布快讯' : 'Launch news'}</h1>
                <div className="launch-filter" role="group" aria-label={isZh ? '内容类型' : 'Content type'}>
                    {filters.map(([value, text]) => <button type="button" key={value}
                        aria-pressed={filter === value} onClick={() => setFilter(value)}>{text}</button>)}
                </div>
            </div>
            {feature && <Spotlight item={feature} isZh={isZh} onPlay={() => setPlaying(feature)} />}
            {filter !== 'reports' && visible.length > 0 && <section className="launch-section" aria-labelledby="launch-videos">
                <div className="launch-section-heading">
                    <h2 id="launch-videos">{filter === 'all' ? (isZh ? '最新视频' : 'Latest videos') : (isZh ? '全部视频' : 'All videos')}</h2>
                    {visible.length < rest.length && <button type="button" onClick={() => {
                        setFilter('videos');
                        header.current?.querySelectorAll('button')[1].focus({ preventScroll: true });
                        header.current?.scrollIntoView({ block: 'start' });
                    }}>{isZh ? '查看全部视频' : 'All videos'}<ChevronRight size={16} /></button>}
                </div>
                <ul className="launch-grid">
                    {visible.map(item => <FilmPreview key={item.video.url} item={item} isZh={isZh} onPlay={() => setPlaying(item)} />)}
                </ul>
            </section>}
            {filter === 'videos' && !cards.length && <p>{isZh ? '暂无发布会视频' : 'No launch videos available.'}</p>}
            {filter !== 'videos' && <>
                {launches.length > 0 && <section className="launch-section">
                    <div className="launch-section-heading"><h2>{isZh ? '近期图文' : 'Recent briefings'}</h2></div>
                    <Stories items={launches} isZh={isZh} />
                </section>}
                {!launches.length && (!cards.length || filter === 'reports') && <p>{isZh ? '暂无近期图文快讯' : 'No recent stories.'}</p>}
                {archive.length > 0 && <details className="launch-archive">
                    <summary>{isZh ? '历史图文快讯' : 'Briefing archive'}<span>{archive.length}</span><ChevronDown size={22} /></summary>
                    <Stories items={archive} isZh={isZh} />
                </details>}
            </>}
        </div>
        {playing && <ScreeningDialog item={playing} isZh={isZh} onClose={() => setPlaying(undefined)} />}
    </div>;
}
