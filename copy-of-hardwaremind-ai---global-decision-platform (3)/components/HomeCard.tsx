import { useId, useState } from 'react';
import { ArrowUpRight, Box, History, Radio, Rocket, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { clsx } from 'clsx';
import { displayPrice, sourceLink, type Figure, type RuntimeArticle, type RuntimeCard } from '../data/editorialRuntime';
import { ArticleBody } from './NewsDetailView';
import { RuntimeArticleSvg } from './RuntimeArticleSvg';
import './HomeCard.css';

export type HomeSection = 'startup' | 'intel' | 'discovery' | 'classic';
export type HomeItem = {
    id: string;
    section: HomeSection;
    badge: string;
    category: string;
    brand: string;
    title: string;
    desc: string;
    image?: string | null;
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

export function HomeCard({ item, variant }: { item: HomeItem; variant: 'hero' | 'compact' }) {
    const [opened, setOpened] = useState(false);
    const [failedImage, setFailedImage] = useState<string>();
    const detailsId = useId();
    const hero = variant === 'hero';
    const { Icon, shade, ink } = sections[item.section];
    const figure = item.figure;
    const hasImage = item.image && item.image !== failedImage;
    const initial = Array.from(item.title.trim())[0]?.toUpperCase() ?? '·';
    const placeholder = (
        <div aria-hidden="true" data-media="placeholder" className="flex h-full w-full items-center justify-center gap-2"
            style={{ backgroundColor: shade, color: ink }}>
            <Icon size={hero ? 48 : 32} strokeWidth={1.45} />
            <span className={clsx('font-bold leading-none', hero ? 'text-3xl' : 'text-xl')}>{initial}</span>
        </div>
    );
    const url = item.card && sourceLink(item.card.sourceUrl);

    return (
        <article data-home-card={variant} data-card-id={item.id} className="aiva-home-card group flex h-full w-full max-w-none flex-col overflow-hidden rounded-xl border border-black/10 bg-white dark:border-white/10 dark:bg-zinc-900">
            <div className="relative flex flex-1 flex-col">
                <div data-home-card-media="" className={hero
                    ? "relative w-full shrink-0 overflow-hidden flex-1 min-h-0"
                    : "relative aspect-[4/3] w-full shrink-0 overflow-hidden"}>
                    {hasImage ? <img src={item.image!} alt="" data-media="image" loading="lazy" decoding="async"
                        className="absolute inset-0 h-full w-full object-cover" onError={() => setFailedImage(item.image!)} />
                        : figure ? <div aria-hidden="true" data-media="figure" className="h-full w-full bg-[#f7f5ef] p-2">
                            <RuntimeArticleSvg svg={figure.svg} thumbnail fallback={placeholder} />
                        </div> : placeholder}
                </div>
                <div className={clsx('flex flex-col', hero ? 'shrink-0 p-4' : 'flex-1 p-2.5 sm:p-3')}>
                    <div className="mb-1.5 flex min-w-0 items-center gap-1.5 text-[10px]">
                        <span className="shrink-0 rounded bg-[#8B5CF6] px-2 py-0.5 font-bold text-white">{item.badge}</span>
                        <span className="truncate rounded bg-zinc-100 px-1.5 py-0.5 text-zinc-700 dark:bg-white/10 dark:text-zinc-200">{item.category}</span>
                    </div>
                    <p className="truncate text-[11px] font-bold tracking-wide text-violet-700 dark:text-violet-300">{item.brand}</p>
                    <h3 className={clsx('mt-1 line-clamp-2 break-words font-bold leading-snug text-zinc-950 dark:text-white', hero ? 'text-lg sm:text-xl' : 'text-xs sm:text-sm')}>
                        {item.title}
                    </h3>
                    <p className={clsx('mb-3 mt-1 line-clamp-2 text-zinc-600 dark:text-zinc-300', hero ? 'text-sm' : 'text-[11px]')}>{item.desc}</p>
                    <div className="mt-auto flex items-center justify-between gap-1 border-t border-dashed border-zinc-200 pt-2 text-[10px] text-zinc-600 dark:border-white/10 dark:text-zinc-300">
                        <span className="flex min-w-0 items-center gap-1.5"><Icon className="shrink-0 text-[#8B5CF6]" size={hero ? 14 : 12} aria-hidden="true" /><span className="truncate">{homeSectionNames[item.section]}</span></span>
                        <span className="flex shrink-0 items-center gap-0.5 text-violet-700 dark:text-violet-300">{opened ? '收起' : '了解更多'}<ArrowUpRight size={12} aria-hidden="true" /></span>
                    </div>
                </div>
                <button type="button" className="absolute inset-0 rounded-xl focus-visible:outline focus-visible:outline-offset-[-3px]"
                    aria-expanded={opened} aria-controls={detailsId} aria-label={`${opened ? '收起' : '了解更多'}：${item.title}`}
                    onClick={() => setOpened(value => !value)} />
            </div>
            <div id={detailsId} hidden={!opened} className="border-t border-zinc-200 p-4 text-sm text-zinc-700 dark:border-white/10 dark:text-zinc-200">
                {opened && (item.article ? (
                    <>
                        <ArticleBody article={item.article} />
                        <Link className="mt-3 inline-block underline underline-offset-4" to={`/news/${item.id}`}>打开全文 <span aria-hidden="true">↗</span></Link>
                    </>
                ) : item.card && (
                    <>
                        <dl className="space-y-2">
                            {item.card.market && <div><dt className="font-semibold">地区</dt><dd>{item.card.market}</dd></div>}
                            {item.section !== 'classic' && <div><dt className="font-semibold">价格</dt><dd>{displayPrice(item.card.price)}</dd></div>}
                            {item.card.category && <div><dt className="font-semibold">类别</dt><dd>{item.card.category}</dd></div>}
                            <div><dt className="font-semibold">状态</dt><dd>{item.card.state ?? '未核实'}</dd></div>
                            <div><dt className="font-semibold">风险</dt><dd>{item.card.risk}</dd></div>
                            <div><dt className="font-semibold">待核缺口</dt><dd>{item.card.gap}</dd></div>
                        </dl>
                        {url && <a href={url} target="_blank" rel="noreferrer" className="mt-3 inline-block underline underline-offset-4">查看原始来源 <span aria-hidden="true">↗</span></a>}
                    </>
                ))}
            </div>
        </article>
    );
}
