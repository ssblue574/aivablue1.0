import { useState } from 'react';
import { globalOrder } from '../data/editorialMix.mjs';
import { useDisclosureActivation } from '../hooks/useDisclosureActivation';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { HomeCard, hasHomeVisual, homeSectionNames, type HomeItem, type HomeSection } from './HomeCard';
import type { EditorialRuntime, RuntimeArticle, RuntimeCard } from '../data/editorialRuntime';
import { articleList, classicCards, productCards } from '../hooks/useEditorialRuntime';
import { isFrontierHeadline, legacyFrontierTopic } from '../data/frontierTopics';
import { IntroAnimation } from './IntroAnimation';
import { LegacyHomeHero } from './LegacyHomeHero';
import { RecommendationRail } from './RecommendationRail';

const desktopPreviewLimit = 7; // One lead card and six compact cards.
const mobilePreviewLimit = 3;  // One lead card and two compact cards.

// The source article format has no topic field. Only override reviewed subjects
// without a usable catalog category; other cards use the category of the same ID.
const reviewedArticleTopics = new Map<string, string>([
    ['llama-cpp-small-test-merge-20261128', 'AI 开发工具'],
    ['skydrive-helikorea-verty-mou', '电动航空'],
    ['nayuta-map-launch', '地理信息'],
    ['robots-last-exam-first-release', '机器人'],
    ['ark-capture-solutions-carbon-capture-industrial-pilot-eu', '工业碳捕集'],
    ['fujiiryoki-kc-230-momina-r26-jp', '按摩设备'],
    ['bionto-ozmo-ionjector-eye-serum-entry-jp', '美容护理'],
]);

function mapArticle(article: RuntimeArticle, card?: RuntimeCard): HomeItem {
    const { title, lead, body } = article.locales.zh;
    return {
        id: article.id, section: article.channel, title, desc: lead,
        badge: article.occurredAt.slice(5, 10), brand: article.source,
        category: homeSectionNames[article.channel],
        topic: legacyFrontierTopic(article.id) ?? reviewedArticleTopics.get(article.id) ?? card?.category,
        market: card?.market, image: article.image, imageStatus: article.imageStatus,
        figure: body.find(block => block.kind === 'figure'), article,
    };
}

function mapClassic(card: RuntimeCard): HomeItem {
    return {
        id: card.id, section: 'classic', title: card.name, desc: card.gist,
        badge: card.occurredAt ?? '日期待核',
        category: card.category ?? homeSectionNames.classic, brand: card.source ?? '来源待核', image: card.image, imageStatus: card.imageStatus, card,
    };
}

function HomeCollection({ section, items }: { section: HomeSection; items: HomeItem[] }) {
    const [expanded, setExpanded] = useState(false);
    const disclose = useDisclosureActivation(() => setExpanded(value => !value));
    const heading = `home-${section}`;
    const extra = `${heading}-extra`;
    const [byDate, setByDate] = useState(false);
    const canChoose = section === 'startup' || section === 'intel';
    const ranked = canChoose && !byDate ? globalOrder(items, section) : items;
    const heroIndex = byDate ? 0 : ranked.findIndex(hasHomeVisual);
    const ordered = heroIndex > 0 ? [ranked[heroIndex], ...ranked.filter((_, index) => index !== heroIndex)] : ranked;
    const initial = ordered.slice(0, desktopPreviewLimit);
    const desktopVisible = expanded ? items.length : initial.length;
    const mobileVisible = expanded ? items.length : Math.min(items.length, mobilePreviewLimit);

    return (
        <section data-home-section={section} aria-labelledby={heading} className="border-t border-zinc-200 py-8 dark:border-white/10 sm:py-10">
            <header className="mb-5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 id={heading} className="scroll-mt-24 text-2xl font-bold tracking-tight sm:text-3xl">{homeSectionNames[section]}</h2>
                <span className="text-xs text-zinc-600 dark:text-zinc-300" aria-live="polite">
                    <span className="sm:hidden">{mobileVisible}</span><span className="hidden sm:inline">{desktopVisible}</span> / {items.length} 条
                </span>
                {canChoose && items.length > 1 && (
                    <div role="group" aria-label={homeSectionNames[section] + '排序'} className="ml-auto flex shrink-0 gap-2">
                        {[false, true].map(byTime => (
                            <button key={String(byTime)} type="button" aria-controls={extra} aria-pressed={byDate === byTime}
                                onClick={() => setByDate(byTime)}
                                className={`min-h-9 px-1 text-xs transition-colors focus-visible:outline-offset-2 ${byDate === byTime
                                    ? 'font-semibold text-violet-700 dark:text-violet-300'
                                    : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'}`}>
                                {byTime ? '按时间' : '全球推荐'}
                            </button>
                        ))}
                    </div>
                )}
            </header>
            <div id={extra}>
                {initial.length === 0 ? <p className="text-sm text-zinc-600 dark:text-zinc-300">{section === 'intel' ? '暂无已核验的全球科技头条' : '暂无条目'}</p> : (
                    <div data-home-columns="" className="flex flex-col items-stretch gap-3 lg:flex-row">
                        <div data-home-hero="" className={initial.length === 1 ? "w-full" : "w-full shrink-0 lg:w-[40%]"}><HomeCard item={initial[0]} variant="hero" /></div>
                        {initial.length > 1 && <div data-home-grid="" className="aiva-fill-row aiva-fill-row-home min-w-0 flex-1">
                            {initial.slice(1).map((item, index) => (
                                <div key={item.id} className={!expanded && index >= mobilePreviewLimit - 1 ? 'hidden sm:block' : undefined}>
                                    <HomeCard item={item} variant="compact" />
                                </div>
                            ))}
                        </div>}
                    </div>
                )}
                {expanded && items.length > desktopPreviewLimit && <div className="aiva-fill-row aiva-fill-row-home-extra mt-3">
                    {ordered.slice(desktopPreviewLimit).map(item => <HomeCard key={item.id} item={item} variant="compact" />)}
                </div>}
            </div>
            {items.length > mobilePreviewLimit && <button type="button"
                className={`mx-auto mt-5 flex min-h-11 items-center gap-2 rounded-full border border-zinc-300 px-5 text-sm hover:bg-zinc-100 dark:border-white/20 dark:hover:bg-white/10${items.length <= desktopPreviewLimit ? ' sm:hidden' : ''}`}
                aria-expanded={expanded} aria-controls={extra} style={{ touchAction: 'manipulation' }} {...disclose}>
                {expanded ? '收起' : '展开更多'} {expanded ? <ChevronUp data-chevron="up" size={16} aria-hidden="true" /> : <ChevronDown data-chevron="down" size={16} aria-hidden="true" />}
            </button>}
        </section>
    );
}

type HeroKey = keyof typeof import('../locales/zh').zh;

export function HomeView({ runtime, error, t }: { runtime?: EditorialRuntime; error: boolean; t: (key: HeroKey) => string }) {
    const cardsById = new Map((runtime?.cards ?? []).map(card => [card.id, card] as const));
    return (
        <div className="bg-[#f5f5f7] text-zinc-900 dark:bg-black dark:text-zinc-100">
            <LegacyHomeHero t={t} cardCount={runtime?.cards.length} />
            <IntroAnimation />
            {runtime && <RecommendationRail cards={globalOrder(productCards(runtime), 'product').slice(0, 24)} />}
            <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
                {error && <p role="alert" className="py-8">内容加载失败，请刷新</p>}
                {!runtime && !error && <p role="status" className="py-8">正在加载公开目录…</p>}
                {runtime && (
                    <>
                        <HomeCollection section="intel" items={articleList(runtime, 'intel').filter(isFrontierHeadline).map(article => mapArticle(article, cardsById.get(article.id)))} />
                        <HomeCollection section="startup" items={articleList(runtime, 'startup').map(article => mapArticle(article, cardsById.get(article.id)))} />
                        <HomeCollection section="classic" items={classicCards(runtime).map(mapClassic)} />
                    </>
                )}
            </div>
        </div>
    );
}
