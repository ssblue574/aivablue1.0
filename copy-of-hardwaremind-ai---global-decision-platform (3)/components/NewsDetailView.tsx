import type { CSSProperties, ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { hasPublishedImage, newestFirst, sourceLink, type EditorialRuntime, type RuntimeArticle } from '../data/editorialRuntime';
import { ImageCreditLine, OfficialRenderBadge } from './OfficialRenderImage';
import { RuntimeArticleSvg } from './RuntimeArticleSvg';
import { LaunchVideo } from './LaunchVideo';
import { resolveFlashPlayback } from '../data/flashPlayback';
import { recordedDate, validVideo } from '../data/editorialSupplements';
import './DetailLayout.css';

function usable(value?: string | null) {
    const text = value?.trim();
    return text && !/^(未核实|待核|来源待核|未知|暂无|—|-|\d+\s*条\s*来源)$/.test(text) ? text : undefined;
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
    return <section className="detail-panel"><h2>{title}</h2>{children}</section>;
}

function articleLinks(text: string): ReactNode[] {
    // Only inline Markdown links are supported; all other input remains React text.
    const links = /\[([^\[\]\r\n]+)\]\(((?:[^()\s<>]|\([^()\s<>]*\))+)\)/g;
    const parts: ReactNode[] = [];
    let cursor = 0;
    for (const match of text.matchAll(links)) {
        const [literal, label, href] = match;
        const index = match.index;
        // Disallow relative URLs, non-web schemes, and disguised destinations.
        if (index === undefined || (text[index - 1] === '!' || text[index - 1] === '\\') || !/^https?:\/\//i.test(href) || /[\\\u0000-\u0020\u007f]/.test(href)) continue;
        try {
            const url = new URL(href);
            if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !url.hostname || url.username || url.password) continue;
        } catch {
            continue;
        }
        parts.push(text.slice(cursor, index), <a key={index} href={href} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--detail-accent)', textDecoration: 'underline' }}>{label}</a>);
        cursor = index + literal.length;
    }
    parts.push(text.slice(cursor));
    return parts;
}

function ArticleBody({ article, conclusion }: { article: RuntimeArticle; conclusion: string }) {
    const { body } = article.locales.zh;
    return (
        <div className="detail-story">
            {body.map((block, index) => {
                if (block.kind === 'figure') {
                    return <figure key={index}><RuntimeArticleSvg svg={block.svg} />{block.caption.trim() && <figcaption>{block.caption}</figcaption>}</figure>;
                }
                const text = block.text.trim();
                if (!text || (index === 0 && text === conclusion.trim())) return null;
                const heading = /^(\d{2})｜\s*(.+)$/.exec(text);
                return heading ? <h2 key={index}><span>{heading[1]}</span><span>{articleLinks(heading[2])}</span></h2> : <p key={index}>{articleLinks(block.text)}</p>;
            })}
        </div>
    );
}

export function NewsDetailView({ runtime, error }: { runtime?: EditorialRuntime; error: boolean }) {
    const { id } = useParams();
    const article = runtime?.articles.find(item => item.id === id);
    const card = runtime?.cards.find(item => item.id === id);
    const title = article?.locales.zh.title ?? (error ? '内容加载失败，请刷新' : runtime ? '未找到稿件' : '正在加载稿件…');
    const back = <Link to="/" className="detail-back"><ArrowLeft size={16} aria-hidden="true" />返回首页</Link>;
    if (!article) return <article className="aiva-detail" lang="zh">{back}<h1 role={error ? 'alert' : undefined}>{title}</h1></article>;

    const { lead, body, insight } = article.locales.zh;
    const startup = article.channel === 'startup';
    const paragraphs = body.flatMap(block => block.kind === 'paragraph' ? [block.text] : []);
    const first = body[0]?.kind === 'paragraph' ? body[0].text.trim() : '';
    const conclusion = lead.trim() && first.startsWith(lead.trim()) && first.length <= 360 ? first : lead;
    const publisher = usable(article.source) ?? usable(card?.source);
    const source = sourceLink(article.sourceUrl) ?? sourceLink(card?.sourceUrl ?? null);
    const date = usable(article.displayDate);
    const cover = hasPublishedImage(article.imageStatus) && article.image?.startsWith('/images/') ? article.image : undefined;
    const foundingLine = startup ? paragraphs.find(text => /公司于.*(?:设立|成立)于/.test(text)) : undefined;
    const founding = foundingLine?.match(/公司于\s*(\d{4}\s*年\s*\d{1,2}\s*月(?:\s*\d{1,2}\s*日)?)\s*(?:设立|成立)于([^，。；]+)/);
    const founded = usable(article.founded) ?? founding?.[1];
    const location = usable(article.location) ?? founding?.[2];
    const customers = usable(article.customerType) ?? foundingLine?.match(/主要为([^。；]+?)做营销/)?.[1];
    const stage = usable(article.stage) ?? foundingLine?.match(/公开版免费浏览[^。]*/)?.[0];
    const video = article.kind === 'flash' && article.launch !== false && recordedDate(article.occurredAt)
        && recordedDate(article.displayDate) && validVideo(article.video) && resolveFlashPlayback(article.video.url) ? article.video : undefined;
    const audience = !startup ? insight?.match(/^(?:这件事)?影响谁[？?][\r\n]+([^。\n]+)/)?.[1] : undefined;
    const category = usable(card?.category) ?? (!startup && /机器人/.test(lead) && /评测/.test(conclusion) ? '机器人评测' : undefined);
    const facts = (startup && (founded || location || customers || stage)
        ? [['成立时间', founded], ['所在地', location], ['客户类型', customers], ['阶段', stage]]
        : [['发布方', publisher], ['时间', date], ['领域', category], [startup ? '市场' : '影响面', startup ? usable(card?.market) : audience]])
        .filter(([, value]) => Boolean(value));
    const risk = usable(card?.risk);
    const gap = usable(article.gap) ?? usable(card?.gap);
    const related = !startup ? newestFirst((runtime?.articles ?? []).filter(other => other.id !== article.id && other.channel === article.channel))
        .filter(other => !category || runtime?.cards.some(c => c.id === other.id && c.category === (category === '机器人评测' ? '机器人' : category)))
        .slice(0, 3) : [];
    const timeline = startup ? [
        ...(founded ? [{ date: founded.split(/[，,；;]/)[0], label: '公司设立' }] : []),
        ...(date ? [{ date, label: article.locales.zh.title, iso: article.occurredAt }] : []),
    ] : [];
    const panels = [
        usable(insight) && <Panel key="judgment" title="判断"><p>{insight}</p></Panel>,
        (publisher || source) && <Panel key="source" title="来源与核对">
            {source ? <a href={source} target="_blank" rel="noreferrer">{publisher ?? '查看原始来源'} ↗</a> : <p>{publisher}</p>}
        </Panel>,
        risk && <Panel key="risk" title="风险"><p>{risk}</p></Panel>,
        gap && <Panel key="gap" title="待核缺口"><p>{gap}</p></Panel>,
        startup ? (timeline.length > 0 && <Panel key="timeline" title="时间线"><ul className="detail-timeline">
            {timeline.map(entry => <li key={entry.date}><time dateTime={'iso' in entry ? entry.iso : undefined}>{entry.date}</time>{entry.label}</li>)}
        </ul></Panel>) : (related.length > 0 && <Panel key="related" title="相关内容"><ul>
            {related.map(other => <li key={other.id}><Link to={`/news/${encodeURIComponent(other.id)}`}>{other.locales.zh.title}</Link></li>)}
        </ul></Panel>),
    ].filter(Boolean);

    return (
        <article className="aiva-detail" lang="zh" data-news-layout={article.channel}>
            {back}
            <header className="detail-heading">
                {cover && (article.imageStatus === 'official-render' || article.imageCredit?.trim()
                    ? <figure className="credited-image detail-cover-figure">
                        <div className="detail-cover-figure-media">
                            <img src={cover} alt="" className="detail-cover" />
                            {article.imageStatus === 'official-render' && <OfficialRenderBadge />}
                        </div>
                        <ImageCreditLine status={article.imageStatus} credit={article.imageCredit} />
                    </figure>
                    : <img src={cover} alt="" className="detail-cover" />)}
                {(publisher || date) && <div className="detail-kicker">{publisher && <span>{publisher}</span>}{date && <time dateTime={article.occurredAt}>{date}</time>}</div>}
                <h1>{title}</h1>
                {conclusion.trim() && <p className="detail-lead">{articleLinks(conclusion)}</p>}
            </header>
            {video && <section className="my-6 space-y-3" aria-label="发布会视频">
                <h2 className="text-xl font-semibold">{video.title}</h2>
                <LaunchVideo key={video.url} video={video} poster={cover} strictFlash />
            </section>}
            {facts.length > 0 && <dl className="detail-facts" style={{ '--detail-fact-count': facts.length } as CSSProperties}>
                {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>}
            <div className={`detail-news-grid${panels.length ? '' : ' no-aside'}`}>
                <ArticleBody article={article} conclusion={conclusion} />
                {panels.length > 0 && <aside className="detail-aside" aria-label="文章判断与证据">{panels}</aside>}
            </div>
        </article>
    );
}
