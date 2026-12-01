export type Paragraph = { kind: 'paragraph'; text: string };
export type Figure = { kind: 'figure'; svg: string; caption: string };

export type CardImageStatus = 'real' | 'fallback';

export type RuntimeArticle = {
    id: string;
    channel: 'startup' | 'intel';
    occurredAt: string;
    displayDate: string;
    image: string;
    imageStatus: CardImageStatus;
    source: string;
    sourceUrl: string | null;
    locales: { zh: { title: string; lead: string; body: (Paragraph | Figure)[]; insight: string } };
};

export const cardStates = ['在售', '可订', '概念', '停产'] as const;
export type RuntimeCardState = (typeof cardStates)[number];

export type MarketDate = {
    field: 'firstSaleDate' | 'scheduledSaleDate' | 'crowdfundingDate';
    value: string;
    sourceUrl: string;
};

export function marketDateLabel(field: MarketDate['field'], isZh = true) {
    return ({
        firstSaleDate: isZh ? '当地上市' : 'Local launch',
        scheduledSaleDate: isZh ? '公告开售' : 'Announced sale',
        crowdfundingDate: isZh ? '众筹开启' : 'Campaign opened',
    })[field];
}

export function verifiedMarketLabel(market?: string | null) {
    const text = market?.trim();
    if (!text || /^(未知|未核实|可送达地区未核|unknown|unverified|—|-)$/i.test(text)) return undefined;
    return text;
}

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
    image: string;
    imageStatus: CardImageStatus;
    market: string | null;
    marketDate?: MarketDate;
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
