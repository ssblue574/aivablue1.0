import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { HomeCard, mapProductCard, RuntimeCardFacts } from './HomeCard';
import type { EditorialRuntime, RuntimeCard } from '../data/editorialRuntime';
import { productCards } from '../hooks/useEditorialRuntime';

const pageSize = 20;

const listPositions = new Map<string, { limit: number; top: number }>();

function ProductRows({ cards }: { cards: readonly RuntimeCard[] }) {
    const { key } = useLocation();
    const restore = useRef(listPositions.get(key));
    const [limit, setLimit] = useState(restore.current?.limit ?? pageSize);

    useLayoutEffect(() => {
        const position = restore.current;
        if (!position) return;
        let next: number;
        const first = requestAnimationFrame(() => {
            next = requestAnimationFrame(() => {
                window.scrollTo({ top: position.top, behavior: 'instant' });
                restore.current = undefined;
            });
        });
        return () => { cancelAnimationFrame(first); cancelAnimationFrame(next); };
    }, []);

    function remember(event: MouseEvent<HTMLAnchorElement>) {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
        listPositions.delete(key);
        listPositions.set(key, { limit, top: window.scrollY });
        if (listPositions.size > 32) listPositions.delete(listPositions.keys().next().value!);
    }
    return (
        <>
            <ol className="m-0 grid grid-cols-1 gap-2.5 p-0" data-product-list="">
                {cards.slice(0, limit).map(card => (
                    <li className="min-w-0 list-none" key={card.id}>
                        <HomeCard variant="row" item={mapProductCard(card)} listKey={key} onOpen={remember} />
                    </li>
                ))}
            </ol>
            {cards.length > limit ? (
                <button type="button" onClick={() => setLimit(shown => shown + pageSize)}
                    className="mx-auto mt-6 block min-h-11 rounded-full border border-zinc-300 px-5 text-sm hover:bg-zinc-100 dark:border-white/20 dark:hover:bg-white/10">
                    加载更多
                </button>
            ) : <p className="mt-6 text-center text-sm text-zinc-500">已经到底</p>}
        </>
    );
}

export function ProductsView({ runtime, error }: { runtime?: EditorialRuntime; error: boolean }) {
    const [params] = useSearchParams();
    const query = params.get('q')?.trim().toLocaleLowerCase() ?? '';
    const cards = runtime ? productCards(runtime) : [];
    const visible = query ? cards.filter(card =>
        [card.name, card.source, card.gist].some(field => field?.toLocaleLowerCase().includes(query))
    ) : cards;
    const latest = cards[0]?.occurredAt;
    return (
        <section className="mx-auto max-w-5xl px-4 pb-12 pt-8 text-zinc-900 dark:text-zinc-100 sm:px-6 sm:pt-12">
            <header className="mb-5">
                <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">发现新品</h1>
                {runtime && <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">
                    <span data-product-total="">共 {cards.length} 件</span>
                    {latest && <> · 最新 <time data-product-latest="" dateTime={latest}>{latest}</time></>}
                </p>}
                {query && runtime && <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
                    搜索结果 {visible.length} 张 <Link to="/products" className="ml-2 underline underline-offset-4">清除搜索</Link>
                </p>}
            </header>
            {error && <p role="alert">内容加载失败，请刷新</p>}
            {!runtime && !error && <p role="status">正在加载产品目录…</p>}
            {runtime && (visible.length > 0
                ? <ProductRows key={query} cards={visible} />
                : <p role="status">{query ? '没有符合的产品。' : '暂无产品。'}</p>)}
        </section>
    );
}

export function RuntimeProductDetail({ card }: { card: RuntimeCard }) {
    const navigate = useNavigate();
    const { state } = useLocation();
    const hasList = typeof state?.productListKey === 'string' && listPositions.has(state.productListKey);
    const returnLabel = <><ArrowLeft size={16} aria-hidden="true" />返回发现新品</>;
    const returnClass = 'mb-5 inline-flex items-center gap-2 text-sm underline underline-offset-4';
    return (
        <article className="mx-auto max-w-3xl px-4 py-8 text-zinc-900 dark:text-zinc-100 sm:px-6 sm:py-12">
            {hasList
                ? <button type="button" className={returnClass} onClick={() => navigate(-1)}>{returnLabel}</button>
                : <Link to="/products" className={returnClass}>{returnLabel}</Link>}
            <header className="mb-6">
                <p className="mb-2 text-sm text-zinc-600 dark:text-zinc-300">
                    {card.source ?? '来源待核'}
                    {card.occurredAt && <> · <time dateTime={card.occurredAt}>{card.occurredAt}</time></>}
                </p>
                <h1 className="break-words text-3xl font-bold leading-snug sm:text-4xl">{card.name}</h1>
                <p className="mt-2 text-zinc-700 dark:text-zinc-200">{card.gist}</p>
            </header>
            {card.image && <img src={card.image} alt={card.name} className="mb-5 max-h-72 rounded-xl object-contain" />}
            <RuntimeCardFacts card={card} />
        </article>
    );
}
