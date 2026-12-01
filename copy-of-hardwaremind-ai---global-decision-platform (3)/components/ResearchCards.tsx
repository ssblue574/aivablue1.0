import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useTheme } from '../ThemeContext';

const states = ['概念', '可见', '可订', '可购'] as const;
type CardState = typeof states[number];
export type Card = {
    id: string;
    name: string;
    model: string | null;
    state: CardState;
    gist: string | null;
    market: string | null;
    china: string | null;
    price: { value: number; currency: string | null; type: string | null } | null;
    sources: number | null;
    primaryUrl: string | null;
    checkedAt: string | null;
    image?: string;
    featured?: { title: string; badge: '海外可购' | '中国未上市' } | null;
};

export type RuntimeArticle = {
    id: string;
    channel: 'startup' | 'intel';
    occurredAt: string;
    displayDate?: string;
    image?: string | null;
    brand?: string | null;
    source: string;
    sourceUrl: string;
    locales: {
        zh: {
            title: string;
            category: string;
            body: string[];
            insight: string;
        };
    };
};

export const RESEARCH_CARD_STORY_PATHS: Readonly<Partial<Record<string, string>>> = {
    '68815059aec5163c': '/cards/ifi-idsd-gr-2/',
};

export function useEditorialRuntime(enabled = true) {
    const [runtime, setRuntime] = useState<{ cards: Card[]; articles: RuntimeArticle[] }>();
    const [error, setError] = useState(false);
    useEffect(() => {
        if (!enabled) return;
        const controller = new AbortController();
        setError(false);
        fetch('/editorial-runtime.json', { signal: controller.signal, cache: 'no-store' })
            .then(async response => {
                if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
                    throw new Error('Invalid card response');
                }
                const data = await response.json();
                if (!Array.isArray(data.cards)) throw new Error('Missing cards');
                if (!controller.signal.aborted) {
                    setRuntime({ cards: data.cards, articles: Array.isArray(data.articles) ? data.articles : [] });
                }
            })
            .catch(() => { if (!controller.signal.aborted) setError(true); });
        return () => controller.abort();
    }, [enabled]);
    return { cards: runtime?.cards, articles: runtime?.articles, error };
}

function priceLabel(card: Card) {
    if (!card.price) return '未提供';
    const { currency, value, type } = card.price;
    return [currency === 'CNY' ? '¥' + value.toLocaleString('zh-CN') : [currency, value.toLocaleString('zh-CN')].filter(Boolean).join(' '), type]
        .filter(Boolean).join(' · ');
}

const panel = 'rounded-2xl border border-current/15 p-4 sm:p-6';
const link = 'underline underline-offset-4 focus-visible:outline focus-visible:outline-2';

function ResearchCardTile({ card, state = '全部', compact = false }: { card: Card; state?: string; compact?: boolean }) {
    const query = state === '全部' ? '' : `?state=${encodeURIComponent(state)}`;
    const storyPath = RESEARCH_CARD_STORY_PATHS[card.id];
    const [failedImage, setFailedImage] = useState<string>();
    const image = card.image !== failedImage ? card.image : undefined;
    const model = card.model?.trim() || card.name.trim();
    const initial = (model.match(/\p{L}/u)?.[0] ?? Array.from(model)[0] ?? '·').toUpperCase();
    return (
        <li>
            <Link to={(storyPath ?? `/cards/${card.id}`) + query} reloadDocument={!!storyPath}
                className="block h-full overflow-hidden rounded-2xl border border-current/15" style={{ padding: 0 }}>
                <div className="relative aspect-square">
                    {image ? (
                        <img src={image} alt="" loading={compact ? 'eager' : 'lazy'}
                            className={`absolute inset-0 h-full w-full object-contain px-2 pb-2 ${card.featured ? 'pt-7' : 'pt-2'}`}
                            onError={() => setFailedImage(image)} />
                    ) : (
                        <div aria-hidden="true" className="absolute inset-0 grid place-items-center border border-zinc-300 bg-zinc-100 text-2xl font-semibold text-zinc-700">
                            {initial}
                        </div>
                    )}
                    {card.featured && (
                        <span className="absolute right-1.5 top-1.5 whitespace-nowrap rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-950">
                            {card.featured.badge}
                        </span>
                    )}
                </div>
                <div className={compact ? 'p-2' : 'p-3 sm:p-4'}>
                    <h2 className={`break-words font-semibold ${compact ? 'text-xs sm:text-sm' : 'text-base sm:text-lg'}`}>
                        {card.featured?.title || card.name}
                    </h2>
                    {!compact && <p className="mt-2 text-sm">{card.state} · {priceLabel(card)}</p>}
                    {!compact && card.gist && <p className="mt-2 line-clamp-2 text-sm">{card.gist}</p>}
                </div>
            </Link>
        </li>
    );
}

export function ResearchCardsHomeLink({ cards }: { cards?: Card[] }) {
    const { theme } = useTheme();
    const featured = cards?.filter(card => card.featured);
    return (
        <section aria-label="首屏产品卡片" className={`mx-auto max-w-6xl px-5 pb-2 pt-4 ${theme === 'dark' ? 'text-zinc-100' : 'text-zinc-900'}`}>
            <div className="mb-3 flex justify-end">
                <Link className="rounded-full border border-current/30 px-4 py-2 text-sm font-semibold" to="/cards">产品卡片 →</Link>
            </div>
            {!!featured?.length && (
                <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {featured.map(card => <ResearchCardTile key={card.id} card={card} compact />)}
                </ul>
            )}
        </section>
    );
}

export function ResearchCardsList() {
    const { cards, error } = useEditorialRuntime();
    const { theme } = useTheme();
    const [query, setQuery] = useSearchParams();
    const available = ['全部', ...states];
    const requested = query.get('state') ?? '';
    const active = available.includes(requested) ? requested : '全部';
    const selected = cards?.filter(card => active === '全部' || card.state === active);
    return (
        <section className={`mx-auto max-w-6xl px-5 py-10 ${theme === 'dark' ? 'text-zinc-100' : 'text-zinc-900'}`}>
            <h1 className="text-3xl font-bold">产品卡片</h1>
            <div className="my-6 flex flex-wrap gap-2" role="group" aria-label="按状态筛选">
                {available.map(state => (
                    <button type="button" key={state} aria-pressed={state === active}
                        onClick={() => setQuery(state === '全部' ? {} : { state })}
                        className={`min-h-11 rounded-full border px-4 text-sm ${state === active ? 'border-blue-700 bg-blue-700 text-white' : 'border-current/25'}`}>
                        {state}
                    </button>
                ))}
            </div>
            {error && <p role="alert">卡片加载失败，请刷新重试。</p>}
            {!cards && !error && <p role="status">正在加载卡片…</p>}
            {selected?.length === 0 && <p role="status">此状态暂无卡片。</p>}
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {selected?.map(card => <ResearchCardTile key={card.id} card={card} state={active} />)}
            </ul>
        </section>
    );
}

export function ResearchCardDetail() {
    const { id } = useParams();
    const [query] = useSearchParams();
    const { cards, error } = useEditorialRuntime();
    const { theme } = useTheme();
    const card = cards?.find(item => item.id === id);
    const state = query.toString();
    const rows = card && [
        ['型号', card.model || '未提供'],
        ['一句话价值', card.gist || '未提供'],
        ['状态', card.state],
        ['价格', priceLabel(card)],
        ['地区', card.market || '未提供'],
        ['大陆状态', card.china || '未核实'],
    ];
    return (
        <section className={`mx-auto max-w-3xl px-5 py-10 ${theme === 'dark' ? 'text-zinc-100' : 'text-zinc-900'}`}>
            <Link className={link} to={state ? `/cards?${state}` : '/cards'}>返回产品卡片</Link>
            {error && <p role="alert" className="mt-5">卡片加载失败，请刷新重试。</p>}
            {!cards && !error && <p role="status" className="mt-5">正在加载卡片…</p>}
            {cards && !card && <h1 className="mt-5 text-2xl font-bold">未找到卡片</h1>}
            {card && (
                <article className={`mt-5 ${panel}`}>
                    <h1 className="break-words text-2xl font-bold">{card.name}</h1>
                    <dl className="mt-6 space-y-4">
                        {rows?.map(([label, value]) => (
                            <div key={label}><dt className="text-sm font-semibold">{label}</dt><dd className="mt-1 break-words">{value}</dd></div>
                        ))}
                    </dl>
                    <h2 className="mt-8 text-lg font-semibold">来源</h2>
                    <dl className="mt-3 space-y-2">
                        <div><dt className="inline font-semibold">原始来源</dt>{' · '}<dd className="inline break-words">{card.primaryUrl
                            ? <a className={link} href={card.primaryUrl}>打开原始来源</a> : '未提供链接'}</dd></div>
                        <div><dt className="inline font-semibold">证据条数</dt>{' · '}<dd className="inline">{card.sources ?? '未提供'}</dd></div>
                        <div><dt className="inline font-semibold">核验日期</dt>{' · '}<dd className="inline">{card.checkedAt || '未提供'}</dd></div>
                    </dl>
                </article>
            )}
        </section>
    );
}
