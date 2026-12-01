export type Paragraph = { kind: 'paragraph'; text: string };
export type Figure = { kind: 'figure'; svg: string; caption: string };

export type RuntimeArticle = {
    id: string;
    channel: 'startup' | 'intel';
    occurredAt: string;
    displayDate: string;
    source: string;
    sourceUrl: string | null;
    locales: { zh: { title: string; lead: string; body: (Paragraph | Figure)[]; insight: string } };
};

export const cardStates = ['在售', '可订', '概念', '停产'] as const;
export type RuntimeCardState = (typeof cardStates)[number];

export type RuntimeCard = {
    id: string;
    name: string;
    gist: string;
    source: string | null;
    sourceUrl: string | null;
    occurredAt: string | null;
    channel: RuntimeArticle['channel'];
    kind: 'catalog' | 'product' | 'classic';
    category: string | null;
    image: string | null;
    market: string | null;
    price: { value: number; currency: string | null; type: string | null } | null;
    state: RuntimeCardState | null;
    risk: string;
    gap: string;
};

export type EditorialRuntime = { cards: RuntimeCard[]; articles: RuntimeArticle[]; classics: RuntimeCard[] };

const publicUrl = /^https?:\/\//i;

export function sourceLink(url: string | null) {
    return url && publicUrl.test(url) ? url : undefined;
}

export function displayPrice(price: RuntimeCard['price']) {
    if (!price) return '官方未标价';
    return [price.currency, price.value.toLocaleString('zh-CN'), price.type].filter(Boolean).join(' ');
}

export function uniqueById<T extends { id: string }>(items: readonly T[]): T[] {
    const used = new Set<string>();
    return items.filter(item => {
        if (used.has(item.id)) return false;
        used.add(item.id);
        return true;
    });
}

export function newestFirst<T extends { occurredAt: string | null }>(items: readonly T[]): T[] {
    const timestamp = (date: string | null) => (date && Date.parse(date)) || 0;
    return [...items].sort((a, b) => timestamp(b.occurredAt) - timestamp(a.occurredAt));
}

export function recentArticles(articles: readonly RuntimeArticle[], now = Date.now()) {
    const cutoff = now - 90 * 24 * 60 * 60 * 1000;
    return newestFirst(uniqueById(articles)).filter(article => {
        const date = Date.parse(article.occurredAt);
        return date >= cutoff && date <= now;
    });
}

export function latestProducts(cards: readonly RuntimeCard[]) {
    const ordered = newestFirst(uniqueById(cards).filter(card => card.kind === 'product' && card.occurredAt));
    const latestDay = ordered[0]?.occurredAt?.slice(0, 10);
    return ordered.filter(card => card.occurredAt?.slice(0, 10) === latestDay);
}

export function classicCards(cards: readonly RuntimeCard[]) {
    return uniqueById(cards).filter(card => card.kind === 'classic').sort((a, b) =>
        Number(b.occurredAt) - Number(a.occurredAt) || a.id.localeCompare(b.id)
    );
}
