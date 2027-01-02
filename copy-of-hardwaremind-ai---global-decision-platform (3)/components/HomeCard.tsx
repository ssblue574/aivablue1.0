import { brandRegion, placeLabel } from '../data/editorialMix.mjs';
import { useId, useState, type MouseEventHandler } from 'react';
import { useDisclosureActivation } from '../hooks/useDisclosureActivation';
import { ArrowUpRight, ChevronDown, ChevronUp, Box, Camera, Gamepad2, Headphones, History, Radio, Rocket, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { clsx } from 'clsx';
import { classicHasDetail, displayPrice, hasPublishedImage, sourceLink, type CardImageStatus, type Figure, type RuntimeArticle, type RuntimeCard } from '../data/editorialRuntime';
import { OfficialRenderBadge } from './OfficialRenderImage';
import { ProductPlate, ViewHint } from './ProductVisual';
import { productVisualFor } from '../data/productVisual';
import { preferredPrice } from '../data/editorialSupplements';
import { RuntimeArticleSvg } from './RuntimeArticleSvg';
import './HomeCard.css';

export type HomeSection = 'startup' | 'intel' | 'discovery' | 'classic';
export type HomeItem = {
    id: string;
    section: HomeSection;
    badge: string;
    category: string;
    topic?: string | null;
    market?: string | null;
    brand: string;
    title: string;
    desc: string;
    image?: string | null;
    imageStatus?: CardImageStatus;
    figure?: Figure;
    article?: RuntimeArticle;
    card?: RuntimeCard;
};

export const homeSectionNames: Record<HomeSection, string> = {
    startup: '初创雷达', intel: '前沿情报', discovery: '发现新品', classic: '经典回顾',
};

const sections: Record<HomeSection, { Icon: LucideIcon; shade: string; ink: string }> = {
    startup: { Icon: Rocket, shade: '#f6ecde', ink: '#83552e' },
    intel: { Icon: Radio, shade: '#e8eef5', ink: '#305778' },
    discovery: { Icon: Box, shade: '#e8efeb', ink: '#386354' },
    classic: { Icon: History, shade: '#eee9f5', ink: '#645185' },
};

const categoryStyles = [
    { match: /音频|耳机|audio/i, Icon: Headphones, shade: '#eee9f5', ink: '#645185' },
    { match: /相机|摄影|光学/i, Icon: Camera, shade: '#f6ecde', ink: '#83552e' },
    { match: /游戏|主机/i, Icon: Gamepad2, shade: '#e8eef5', ink: '#305778' },
];

export function mapProductCard(card: RuntimeCard) {
    return {
        id: card.id, section: 'discovery' as const, title: card.name, desc: card.gist, card,
        badge: card.occurredAt ?? '日期待核', category: card.category ?? '硬件产品',
        brand: card.brand?.trim() || card.source || '来源待核', image: card.image, imageStatus: card.imageStatus,
    };
}

function localImage(value: HomeItem['image']) {
    return value?.startsWith('/images/') ? value : undefined;
}

export function hasHomeVisual(item: HomeItem) {
    return item.imageStatus ? hasPublishedImage(item.imageStatus) && Boolean(localImage(item.image))
        : Boolean(localImage(item.image) || item.figure?.svg);
}

function realMetadata(value: string | null | undefined) {
    const text = value?.trim();
    const placeholder = /^(其他|未知|未核|待核|未分类|未核实|未标注|暂无|来源待核|日期待核|硬件产品|前沿情报|初创雷达|经典回顾|发现新品|—|-|\d+\s*条\s*来源)$/;
    return text && !placeholder.test(text) ? text : undefined;
}

function cardAction(item: HomeItem) {
    if (item.article) {
        const body = item.article.locales.zh.body;
        const hasFigure = body.some(block => block.kind === 'figure' && block.svg.trim());
        const shortRead = body.length > 0 && body.length <= 2 && body.every(block => block.kind === 'paragraph');
        return hasFigure ? '看图文' : shortRead ? '读速览' : '读全文';
    }

    return item.section === 'classic' ? '看档案' : '看产品信息';
}

type HomeCardProps = { item: HomeItem; variant: 'hero' | 'compact'; rail?: boolean; railDuplicate?: boolean; loadImage?: boolean }
    | { item: HomeItem & { card: RuntimeCard }; variant: 'row'; listKey?: string; onOpen?: MouseEventHandler<HTMLAnchorElement> };

export function HomeCard(props: HomeCardProps) {
    const { item, variant } = props;
    const [opened, setOpened] = useState(false);
    const disclose = useDisclosureActivation(() => setOpened(value => !value));
    const [failedImage, setFailedImage] = useState<string>();
    const detailsId = useId();
    const hero = variant === 'hero';
    const rail = variant !== 'row' && props.rail;
    const section = sections[item.section];
    const { Icon, shade, ink } = categoryStyles.find(style => style.match.test(item.category)) ?? section;
    const image = localImage(item.image);
    const imageAvailable = Boolean(image && image !== failedImage);
    const figure = item.figure?.svg ? item.figure : undefined;
    const illustration = item.imageStatus === 'fallback' || (item.imageStatus === 'real' && !imageAvailable);
    const noMedia = !imageAvailable && !figure && !item.imageStatus;
    const initial = Array.from(item.title.trim())[0]?.toUpperCase() ?? '·';
    const placeholder = variant === 'row' ? (
        <div aria-hidden="true" data-media="placeholder" className="aiva-card-strip flex w-full items-center justify-center gap-2 px-2"
            style={{ backgroundColor: shade, color: ink }}>
            <Icon className="shrink-0" size={hero ? 20 : 16} strokeWidth={1.6} />
            <span className="shrink-0 text-sm font-bold">{initial}</span>
            <span className="truncate text-xs">{item.category}</span>
        </div>
    ) : null;
    const visual = productVisualFor(item.card);
    const media = illustration && visual ? (
        <ProductPlate visual={visual} />
    ) : imageAvailable ? (
        (!rail || props.loadImage) && <>
            <img src={image} alt="" data-media="image" loading="lazy" decoding="async"
            className={clsx('absolute inset-0 h-full w-full', item.imageStatus ? 'object-contain bg-[#f1f2f5] dark:bg-[#202126]' : 'object-cover')} onError={() => setFailedImage(image)} />
            {item.imageStatus === 'official-render' && <OfficialRenderBadge />}
        </>
    ) : item.imageStatus === 'official-render' ? (
        <div data-media="unavailable" className="absolute inset-0 grid place-items-center bg-zinc-100 text-xs text-zinc-500 dark:bg-[#202126] dark:text-zinc-400">图片暂不可用</div>
    ) : item.imageStatus ? (
        <div aria-hidden="true" data-media="illustration" className="absolute inset-0 grid place-items-center bg-zinc-100 text-zinc-500 dark:bg-[#202126] dark:text-zinc-400">
            <Icon size={48} strokeWidth={1.25} />
        </div>
    ) : figure ? (
        <div aria-hidden="true" data-media="figure" className="absolute inset-0 bg-[#f7f5ef] p-2">
            <RuntimeArticleSvg svg={figure.svg} thumbnail fallback={placeholder} />
        </div>
    ) : placeholder;

    const date = realMetadata(item.badge);
    const market = realMetadata(item.market ?? item.card?.market);
    const credit = realMetadata(item.brand);

    if (rail) {
        const location = placeLabel(brandRegion(item.card), market);
        const railMetadata = Array.from(new Set([location || credit, realMetadata(item.card?.category), date].filter(Boolean)));
        const railPrice = item.card && item.card.kind !== 'classic' ? preferredPrice(item.card) : null;
        const symbol: Record<string, string> = { CNY: '¥', USD: '$', EUR: '€', JPY: 'JP¥', SEK: 'kr ', GBP: '£' };
        const priceLine = railPrice && (
            <p data-product-price="" className="flex min-w-0 items-baseline gap-1.5">
                <span className="shrink-0 whitespace-nowrap text-[13px] font-bold leading-tight tabular-nums text-violet-700 dark:text-violet-300">
                    {symbol[railPrice.currency ?? ''] ?? (railPrice.currency ? railPrice.currency + ' ' : '')}{railPrice.value.toLocaleString('zh-CN')}
                </span>
                <span className="truncate text-[10px] font-normal text-zinc-500 dark:text-zinc-400">{railPrice.type ?? '参考价'}</span>
            </p>
        );
        return (
            <article data-rail-card="" data-card-id={item.id} data-image-status={illustration ? 'fallback' : item.imageStatus} className="relative h-full min-w-0 overflow-hidden rounded-xl border border-black/10 bg-white dark:border-white/10 dark:bg-zinc-900">
                {!noMedia && <div data-home-card-media="" className="relative aspect-[4/3] w-full overflow-hidden">
                    {media}
                    {visual?.model && <ViewHint />}
                </div>}
                <div className="min-w-0 space-y-1 px-3 py-2">
                    <h3 className="truncate text-sm font-bold">{item.title}</h3>
                    {priceLine}
                    <p className="truncate text-xs text-zinc-700 dark:text-zinc-300">{item.desc}</p>
                    <div className="flex items-center gap-1">
                        {railMetadata.length > 0 && <p title={railMetadata.join(' · ')} className="min-w-0 truncate text-[11px] text-zinc-600 dark:text-zinc-300">{railMetadata.join(' · ')}</p>}
                        {illustration && <IllustrationNote />}
                    </div>
                </div>
                <Link to={`/products/${encodeURIComponent(item.id)}`} aria-label={`查看产品详情：${item.title}`}
                    tabIndex={props.railDuplicate ? -1 : undefined} draggable={false}
                    className="absolute inset-0 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px]" />
            </article>
        );
    }

    if (variant === 'row') {
        const card = item.card;
        return (
            <Link data-home-card="row" data-card-id={card.id} data-image-status={illustration ? 'fallback' : item.imageStatus} to={`/products/${encodeURIComponent(card.id)}`}
                aria-label={item.title} onClick={props.onOpen} state={props.listKey ? { productListKey: props.listKey } : undefined}
                className="group flex min-w-0 items-center gap-2.5 rounded-xl border border-black/10 bg-white p-2 text-zinc-900 hover:border-violet-400 focus-visible:outline focus-visible:outline-2 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-100 sm:gap-4 sm:p-3">
                <div data-home-card-media="" className="relative flex h-[120px] w-[160px] shrink-0 items-center overflow-hidden rounded-lg bg-zinc-100 dark:bg-white/5" aria-hidden="true">
                    {media}
                    {visual?.model && <ViewHint />}
                    {illustration && <IllustrationNote overlay />}
                </div>
                <div className="min-w-0 flex-1">
                    <h2 className="line-clamp-2 break-words text-sm font-bold leading-snug group-hover:text-violet-700 dark:group-hover:text-violet-300 sm:text-lg">{item.title}</h2>
                    <p className="mt-1 truncate text-xs text-zinc-700 dark:text-zinc-300 sm:text-sm">{item.desc}</p>
                    <p className="mt-1 flex min-w-0 items-baseline gap-1 text-[11px] text-zinc-600 dark:text-zinc-300 sm:text-xs">
                        <span className="min-w-0 truncate">{item.brand}</span>
                        <span aria-hidden="true">·</span>
                        {card.occurredAt
                            ? <time className="shrink-0 tabular-nums" dateTime={card.occurredAt}>{card.occurredAt}</time>
                            : <span className="shrink-0">日期待核</span>}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] sm:text-sm">
                    {preferredPrice(card) && <span data-product-price="" className="font-semibold tabular-nums">{displayPrice(preferredPrice(card))}</span>}
                        <span data-product-state="" className="rounded bg-violet-50 px-1.5 py-0.5 text-violet-800 dark:bg-violet-950 dark:text-violet-200">
                            {card.state ?? '未核实'}
                        </span>
                    </div>
                </div>
            </Link>
        );
    }

    const topic = realMetadata(item.topic ?? item.card?.category);
    // 已经补上正文或规格的经典回顾：点「看档案」进详情页，不再原地展开旧信息
    const detailReady = item.section === 'classic' && classicHasDetail(item.card);
    const action = opened && !detailReady ? '收起' : cardAction(item);

    return (
        <article data-home-card={variant} data-card-id={item.id} data-image-status={illustration ? 'fallback' : item.imageStatus} className="aiva-home-card group flex h-full w-full max-w-none flex-col overflow-hidden rounded-xl border border-black/10 bg-white dark:border-white/10 dark:bg-zinc-900">
            <div className="relative flex flex-1 flex-col">
                {!noMedia && <div data-home-card-media=""
                    className={clsx('relative w-full shrink-0 overflow-hidden', hero ? 'flex-1 min-h-0' : 'aspect-[4/3]')}>
                    {media}
                    {visual?.model && <ViewHint />}
                    {illustration && <IllustrationNote overlay />}
                </div>}
                <div className={hero ? 'shrink-0 p-4' : 'p-2.5 sm:p-3'}>
                    <span className="float-right ml-1.5 mt-0.5 text-violet-700 dark:text-violet-300">
                        {item.article || detailReady ? <ArrowUpRight size={15} aria-hidden="true" />
                            : opened ? <ChevronUp data-chevron="up" size={15} aria-hidden="true" />
                            : <ChevronDown data-chevron="down" size={15} aria-hidden="true" />}
                    </span>
                    {(date || market || topic) && <div className="mb-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[10px]">
                        {date && <span className="rounded bg-[#8B5CF6] px-1.5 py-0.5 font-bold text-white sm:px-2">{date}</span>}
                        {market && market !== topic && <span className="truncate rounded bg-zinc-100 px-1.5 py-0.5 text-zinc-700 dark:bg-white/10 dark:text-zinc-200">{market}</span>}
                        {topic && <span className="truncate text-zinc-600 dark:text-zinc-300" title={topic}>{topic}</span>}
                    </div>}
                    {credit && credit !== market && credit !== topic && <p className="truncate text-[11px] font-bold tracking-wide text-violet-700 dark:text-violet-300">{credit}</p>}
                    <h3 className={clsx('mt-1 line-clamp-2 break-words font-bold leading-snug text-zinc-950 dark:text-white', hero ? 'text-lg sm:text-xl' : 'text-xs sm:text-sm')}>
                        {item.title}
                    </h3>
                    <p className={clsx('mt-1 line-clamp-2 text-zinc-600 dark:text-zinc-300', hero ? 'text-sm' : 'text-[11px]')}>{item.desc}</p>
                </div>
                {item.article ? <Link to={`/news/${encodeURIComponent(item.id)}`}
                    aria-label={`${action}：${item.title}`} className="absolute inset-0 rounded-xl focus-visible:outline focus-visible:outline-offset-[-3px]" /> :
                detailReady ? <Link to={`/products/${encodeURIComponent(item.id)}`}
                    aria-label={`${action}：${item.title}`} className="absolute inset-0 rounded-xl focus-visible:outline focus-visible:outline-offset-[-3px]" /> :
                <button type="button" className="absolute inset-0 rounded-xl focus-visible:outline focus-visible:outline-offset-[-3px]"
                    aria-expanded={opened} aria-controls={detailsId} aria-label={`${action}：${item.title}`}
                    style={{ touchAction: 'manipulation' }} {...disclose} />}
            </div>
            <div id={detailsId} hidden={!opened} className="border-t border-zinc-200 p-4 text-sm text-zinc-700 dark:border-white/10 dark:text-zinc-200">
                {opened && item.card && <RuntimeCardFacts card={item.card} />}
            </div>
        </article>
    );
}

function IllustrationNote({ overlay = false }: { overlay?: boolean }) {
    return <span data-illustration-note="" className={clsx('text-[10px]', overlay
        ? 'absolute bottom-2 right-2 rounded bg-white/90 px-1.5 py-0.5 text-zinc-600 dark:bg-zinc-900/90 dark:text-zinc-300'
        : 'ml-auto shrink-0 text-gray-500')}>示意图</span>;
}

export function RuntimeCardFacts({ card }: { card: RuntimeCard }) {
    const url = sourceLink(card.sourceUrl);
    return (
        <>
            <dl className="space-y-2">
                {card.market && <div><dt className="font-semibold">地区</dt><dd>{card.market}</dd></div>}
                {card.kind !== 'classic' && <div><dt className="font-semibold">价格</dt><dd>{displayPrice(preferredPrice(card))}</dd></div>}
                {card.category && <div><dt className="font-semibold">类别</dt><dd>{card.category}</dd></div>}
                <div><dt className="font-semibold">状态</dt><dd>{card.state ?? '未核实'}</dd></div>
                <div><dt className="font-semibold">风险</dt><dd>{card.risk}</dd></div>
                <div><dt className="font-semibold">待核缺口</dt><dd>{card.gap}</dd></div>
            </dl>
            {url && <a href={url} target="_blank" rel="noreferrer" className="mt-3 inline-block underline underline-offset-4">查看原始来源 <span aria-hidden="true">↗</span></a>}
        </>
    );
}
