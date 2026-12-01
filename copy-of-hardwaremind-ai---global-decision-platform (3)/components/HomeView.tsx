import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { HomeCard, homeSectionNames, type HomeItem, type HomeSection } from './HomeCard';
import {
    cardStates, classicCards, latestProducts, newestFirst, recentArticles, uniqueById,
    type EditorialRuntime, type RuntimeArticle, type RuntimeCard, type RuntimeCardState,
} from '../data/editorialRuntime';

const previewLimit = 7;

function mapArticle(article: RuntimeArticle): HomeItem {
    const { title, lead, body } = article.locales.zh;
    return {
        id: article.id, section: article.channel, title, desc: lead,
        badge: article.displayDate.slice(5, 10), brand: article.source,
        category: homeSectionNames[article.channel],
        figure: body.find(block => block.kind === 'figure'), article,
    };
}

function mapCard(card: RuntimeCard, section: 'discovery' | 'classic'): HomeItem {
    return {
        id: card.id, section, title: card.name, desc: card.gist,
        badge: (section === 'classic' ? card.occurredAt : card.occurredAt?.slice(5, 10)) ?? '日期待核',
        category: card.category ?? card.state ?? homeSectionNames[section], brand: card.source ?? '来源待核', image: card.image, card,
    };
}

function HomeCollection({ section, items }: { section: HomeSection; items: HomeItem[] }) {
    const [expanded, setExpanded] = useState(false);
    const heading = `home-${section}`;
    const extra = `${heading}-extra`;
    const initial = items.slice(0, previewLimit);
    const visibleCount = expanded ? items.length : initial.length;

    return (
        <section data-home-section={section} aria-labelledby={heading} className="border-t border-zinc-200 py-8 dark:border-white/10 sm:py-10">
            <header className="mb-5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 id={heading} className="text-2xl font-bold tracking-tight sm:text-3xl">{homeSectionNames[section]}</h2>
                <span className="text-xs text-zinc-600 dark:text-zinc-300" aria-live="polite">{visibleCount} / {items.length} 条</span>
            </header>
            {initial.length === 0 ? <p className="text-sm text-zinc-600 dark:text-zinc-300">暂无条目</p> : (
                <div data-home-columns="" className="flex flex-col items-stretch gap-3 lg:flex-row">
                    <div data-home-hero="" className="w-full shrink-0 lg:w-[40%]"><HomeCard item={initial[0]} variant="hero" /></div>
                    <div data-home-grid="" className="grid min-w-0 flex-1 auto-rows-fr grid-cols-2 gap-3 sm:grid-cols-3">
                        {initial.slice(1).map(item => <HomeCard key={item.id} item={item} variant="compact" />)}
                    </div>
                </div>
            )}
            <div id={extra} hidden={!expanded}>
                {expanded && <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                    {items.slice(previewLimit).map(item => <HomeCard key={item.id} item={item} variant="compact" />)}
                </div>}
            </div>
            {items.length > previewLimit && <button type="button"
                className="mx-auto mt-5 flex min-h-11 items-center gap-2 rounded-full border border-zinc-300 px-5 text-sm hover:bg-zinc-100 dark:border-white/20 dark:hover:bg-white/10"
                aria-expanded={expanded} aria-controls={extra} onClick={() => setExpanded(value => !value)}>
                {expanded ? '收起' : '展开更多'} <ChevronDown className={expanded ? 'rotate-180' : undefined} size={16} aria-hidden="true" />
            </button>}
        </section>
    );
}

export function HomeView({ runtime, error, catalog = false }: { runtime?: EditorialRuntime; error: boolean; catalog?: boolean }) {
    const [filter, setFilter] = useState<RuntimeCardState | '全部' | '未核实'>('全部');
    const status = ['全部', ...cardStates, '未核实'] as const;
    const cards = runtime?.cards ?? [];
    const articles = recentArticles(runtime?.articles ?? []);
    const catalogCards = catalog ? newestFirst(uniqueById(cards).filter(card =>
        card.kind !== 'classic' && (filter === '全部' || (card.state ?? '未核实') === filter)
    )) : [];

    return (
        <div className="mx-auto max-w-[1440px] px-4 text-zinc-900 dark:text-zinc-100 sm:px-6 lg:px-8">
            <header className="flex flex-wrap items-end justify-between gap-4 py-8 sm:py-12">
                <div>
                    {!catalog && <p className="mb-2 text-xs font-semibold tracking-widest text-violet-700 dark:text-violet-300">AIVA · 2026</p>}
                    <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{catalog ? '产品卡片' : '全球智能硬件前瞻哨站'}</h1>
                </div>
                {!catalog && <Link to="/cards" className="rounded-full border border-current/25 px-4 py-2 text-sm hover:bg-zinc-100 dark:hover:bg-white/10">产品卡片 ↗</Link>}
            </header>
            {error && <p role="alert" className="pb-8">公开目录加载失败，请刷新重试。</p>}
            {!runtime && !error && <p role="status" className="pb-8">正在加载公开目录…</p>}
            {runtime && (catalog ? (
                <div>
                    <div role="group" aria-label="按状态筛选" className="mb-3 flex flex-wrap gap-2">
                        {status.map(state => <button type="button" key={state} aria-pressed={filter === state}
                            className="min-h-11 rounded-full border border-current/25 px-4 text-sm aria-pressed:bg-violet-100 dark:aria-pressed:bg-violet-950"
                            onClick={() => setFilter(state)}>{state}</button>)}
                    </div>
                    <HomeCollection section="discovery" items={catalogCards.map(card => mapCard(card, 'discovery'))} />
                </div>
            ) : (
                <>
                    <HomeCollection section="startup" items={articles.filter(article => article.channel === 'startup').map(mapArticle)} />
                    <HomeCollection section="intel" items={articles.filter(article => article.channel === 'intel').map(mapArticle)} />
                    <HomeCollection section="discovery" items={latestProducts(cards).map(card => mapCard(card, 'discovery'))} />
                    <HomeCollection section="classic" items={classicCards(runtime.classics).map(card => mapCard(card, 'classic'))} />
                </>
            ))}
        </div>
    );
}
