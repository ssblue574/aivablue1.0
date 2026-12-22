import { Link } from 'react-router-dom';
import type { RuntimeArticle, StandaloneVideo } from '../data/editorialRuntime';
import { beijingDate, isWebLink, recordedDate, validStandalone, validVideo } from '../data/editorialSupplements';
import { LaunchVideo } from './LaunchVideo';
import { resolveFlashPlayback } from '../data/flashPlayback';

export function LaunchReports({ articles, standaloneVideos, isZh }: {
    articles: RuntimeArticle[]; standaloneVideos: StandaloneVideo[]; isZh: boolean;
}) {
    const today = beijingDate();
    const start = beijingDate(Date.now() - 6 * 86_400_000);
    const reports = articles.filter(item => item.kind === 'flash' &&
        recordedDate(item.occurredAt, today) && recordedDate(item.displayDate, today))
        .sort((a, b) => b.displayDate.localeCompare(a.displayDate));
    const videos = new Map<string, { video: StandaloneVideo; article?: RuntimeArticle }>();
    const launches: RuntimeArticle[] = [];
    const archive: RuntimeArticle[] = [];
    for (const item of reports) {
        if (item.launch !== false && validVideo(item.video) && resolveFlashPlayback(item.video.url) && isWebLink(item.sourceUrl) && !videos.has(item.video.url)) {
            videos.set(item.video.url, {
                video: { ...item.video, sourceUrl: item.sourceUrl, summary: item.locales.zh.lead }, article: item,
            });
        } else if (item.launch === true && isWebLink(item.sourceUrl) && item.displayDate >= start) {
            launches.push(item);
        } else {
            archive.push(item);
        }
    }
    for (const video of standaloneVideos) {
        if (validStandalone(video) && resolveFlashPlayback(video.url) && !videos.has(video.url)) videos.set(video.url, { video });
    }
    const cards = [...videos.values()].sort((a, b) => b.video.occurredAt.localeCompare(a.video.occurredAt));
    const reportRows = (items: RuntimeArticle[]) => <ul className="divide-y divide-current/10">
        {items.map(item => <li key={item.id}>
            <Link to={'/news/' + encodeURIComponent(item.id)} className="flex items-center gap-4 py-4 hover:underline">
                {item.image?.startsWith('/images/') && <img className="h-16 w-24 shrink-0 rounded-lg object-cover" loading="lazy" src={item.image} alt="" />}
                <div><time className="text-xs opacity-75" dateTime={item.displayDate}>{item.displayDate}</time>
                    <h3 className="mt-1 font-semibold">{item.locales.zh.title}</h3></div>
            </Link>
        </li>)}
    </ul>;
    return <div className="mx-auto max-w-7xl space-y-8 px-4 py-6 sm:px-6">
        {launches.length > 0 && <section>
            <h2 className="text-xl font-bold">{isZh ? '近期发布会图文' : 'Recent launch briefings'}</h2>
            {reportRows(launches)}
        </section>}
        {cards.length > 0 && <section aria-label={isZh ? '发布会视频' : 'Launch videos'}>
            <h2 className="mb-4 text-xl font-bold">{isZh ? '发布会视频' : 'Launch videos'}</h2>
            <ul className="grid items-start gap-5 md:grid-cols-2">
                {cards.map(({ video, article }) => <li key={video.url} className="space-y-3 rounded-2xl border border-current/15 p-4">
                    <h3 className="text-lg font-semibold">{video.title}</h3>
                    <LaunchVideo video={video} isZh={isZh} poster={article?.image} strictFlash />
                    {video.summary && <p className="text-sm leading-relaxed">{video.summary}</p>}
                    <div className="flex flex-wrap gap-4 text-sm font-medium underline-offset-4">
                        {article && <Link className="underline" to={'/news/' + encodeURIComponent(article.id)}>{isZh ? '阅读快讯' : 'Read briefing'}</Link>}
                        {video.sourceUrl !== video.url && <a className="underline" href={video.sourceUrl} target="_blank" rel="noopener noreferrer">
                            {isZh ? '官方资料' : 'Official source'} ↗
                        </a>}
                    </div>
                </li>)}
            </ul>
        </section>}
        {!cards.length && !launches.length && <p>{isZh ? '暂无已核实的发布会视频或近期图文。' : 'No verified event videos or recent launch reports yet.'}</p>}
        {archive.length > 0 && <details className="border-t border-current/15 pt-4">
            <summary className="cursor-pointer font-semibold">{isZh ? '历史图文快讯' : 'Briefing archive'} · {archive.length}</summary>
            {reportRows(archive)}
        </details>}
    </div>;
}
