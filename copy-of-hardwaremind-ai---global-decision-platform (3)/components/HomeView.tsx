import { useState, type CSSProperties } from 'react';
import { ChevronDown } from 'lucide-react';
import { HomeCard, hasHomeVisual, homeSectionNames, type HomeItem, type HomeSection } from './HomeCard';
import type { EditorialRuntime, RuntimeArticle, RuntimeCard } from '../data/editorialRuntime';
import { articleList, classicCards, productCards } from '../hooks/useEditorialRuntime';
import { EarthBackground } from './EarthBackground';
import { IntroAnimation } from './IntroAnimation';
import { RecommendationRail } from './RecommendationRail';

const previewLimit = 6;

function mapArticle(article: RuntimeArticle): HomeItem {
    const { title, lead, body } = article.locales.zh;
    return {
        id: article.id, section: article.channel, title, desc: lead,
        badge: article.occurredAt.slice(5, 10), brand: article.source,
        category: homeSectionNames[article.channel],
        figure: body.find(block => block.kind === 'figure'), article,
    };
}

function mapClassic(card: RuntimeCard): HomeItem {
    return {
        id: card.id, section: 'classic', title: card.name, desc: card.gist,
        badge: card.occurredAt ?? '日期待核',
        category: card.category ?? homeSectionNames.classic, brand: card.source ?? '来源待核', image: card.image, card,
    };
}

function HomeCollection({ section, items }: { section: HomeSection; items: HomeItem[] }) {
    const [expanded, setExpanded] = useState(false);
    const heading = `home-${section}`;
    const extra = `${heading}-extra`;
    const heroIndex = items.findIndex(hasHomeVisual);
    const ordered = heroIndex > 0 ? [items[heroIndex], ...items.filter((_, index) => index !== heroIndex)] : items;
    const initial = ordered.slice(0, previewLimit);
    const visibleCount = expanded ? items.length : initial.length;

    return (
        <section data-home-section={section} aria-labelledby={heading} className="border-t border-zinc-200 py-8 dark:border-white/10 sm:py-10">
            <header className="mb-5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 id={heading} className="scroll-mt-24 text-2xl font-bold tracking-tight sm:text-3xl">{homeSectionNames[section]}</h2>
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
                    {ordered.slice(previewLimit).map(item => <HomeCard key={item.id} item={item} variant="compact" />)}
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

type HeroKey = 'hero_badge' | 'hero_title' | 'hero_subtitle' | 'hero_cta';

export function HomeView({ runtime, error, t }: { runtime?: EditorialRuntime; error: boolean; t: (key: HeroKey) => string }) {
    const [revealTitle, setRevealTitle] = useState(false);
    const title = t('hero_title');
    let letter = 0;
    return (
        <div className="text-zinc-900 dark:text-zinc-100">
            <header data-home-masthead="" className="relative flex h-[60vh] items-center justify-center overflow-hidden px-5 text-center text-white md:h-[78vh]">
                <EarthBackground />
                <div className="relative z-10 mx-auto max-w-4xl">
                    <p className="mb-4 text-xs font-semibold tracking-widest text-[#c9a87c] sm:text-sm">{t('hero_badge')}</p>
                    <h1 data-aiva-hero-title="" aria-label={title} className={'break-words text-4xl font-bold leading-tight sm:text-6xl lg:text-7xl' + (revealTitle ? ' aiva-hero-reveal' : '')}>
                        {title.split(' ').map((word, i) => <span key={i} aria-hidden="true">
                            {i > 0 && ' '}{Array.from(word, char => {
                                const index = letter++;
                                return <span key={index} className="aiva-hero-letter" style={{ '--letter': index } as CSSProperties}>{char}</span>;
                            })}
                        </span>)}
                    </h1>
                    <p className="mx-auto mt-5 max-w-2xl text-sm leading-7 text-zinc-200 sm:text-lg">{t('hero_subtitle')}</p>
                    <a href="#home-intel" className="mt-6 inline-flex items-center gap-2 rounded-full border border-[#c9a87c] px-5 py-2.5 text-sm font-semibold text-[#f3f2ee] hover:bg-white/10">
                        {t('hero_cta')}<ChevronDown size={16} aria-hidden="true" />
                    </a>
                </div>
            </header>
            <IntroAnimation onReveal={setRevealTitle} />
            {runtime && <RecommendationRail cards={productCards(runtime).slice(0, 24)} />}
            <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
                {error && <p role="alert" className="py-8">内容加载失败，请刷新</p>}
                {!runtime && !error && <p role="status" className="py-8">正在加载公开目录…</p>}
                {runtime && (
                    <>
                        <HomeCollection section="intel" items={articleList(runtime, 'intel').map(mapArticle)} />
                        <HomeCollection section="startup" items={articleList(runtime, 'startup').map(mapArticle)} />
                        <HomeCollection section="classic" items={classicCards(runtime).map(mapClassic)} />
                    </>
                )}
            </div>
        </div>
    );
}
