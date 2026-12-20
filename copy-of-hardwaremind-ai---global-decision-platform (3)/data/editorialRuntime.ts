export type Paragraph = { kind: 'paragraph'; text: string };
export type Figure = { kind: 'figure'; svg: string; caption: string };

export type CardImageStatus = 'real' | 'official-render' | 'fallback';
export type ChinaPrice = { value: number; currency: 'CNY'; sourceUrl: string; checkedOn: string; type?: string };
export type PurchaseLink = { name: string; url: string; market: string };
export type LaunchVideo = { url: string; title: string; source: string; occurredAt: string };
export type StandaloneVideo = LaunchVideo & { sourceUrl: string; summary: string };

export function hasPublishedImage(status?: CardImageStatus) {
    return status === 'real' || status === 'official-render';
}

export type RuntimeArticle = {
    id: string;
    channel: 'startup' | 'intel';
    kind?: 'flash' | 'headline';
    launch?: boolean;
    video?: LaunchVideo;
    founded?: string;
    location?: string;
    customerType?: string;
    stage?: string;
    gap?: string;
    occurredAt: string;
    displayDate: string;
    image: string;
    imageStatus: CardImageStatus;
    imageCredit?: string;
    source: string;
    sourceUrl: string | null;
    locales: { zh: { title: string; lead: string; body: (Paragraph | Figure)[]; insight: string } };
};

export const cardStates = ['在售', '可订', '概念', '停产'] as const;
export type RuntimeCardState = (typeof cardStates)[number];

export type MarketDate = {
    field: 'firstSaleDate' | 'announcedDate' | 'scheduledSaleDate' | 'crowdfundingDate';
    value: string;
    sourceUrl: string;
};

export function marketDateLabel(field: MarketDate['field'], isZh = true) {
    return ({
        firstSaleDate: isZh ? '当地上市' : 'Local launch',
        announcedDate: isZh ? '正式发布' : 'Announced',
        scheduledSaleDate: isZh ? '公告开售' : 'Announced sale',
        crowdfundingDate: isZh ? '众筹开启' : 'Campaign opened',
    })[field];
}

export function verifiedMarketLabel(market?: string | null) {
    const text = market?.trim();
    if (!text || /^(未知|未核实|可送达地区未核|unknown|unverified|—|-)$/i.test(text)) return undefined;
    return text;
}

export type CardChannelOffer = {
    name: string;
    kind?: string;
    region?: string;
    price?: string;
    url?: string;
    pros?: string;
    cons?: string;
    note?: string;
};

export type CardSpec = { label: string; value: string };

export type CardStoryFact = { label: string; value: string };

export type CardStoryChapter = {
    kicker: string;
    title: string;
    body: string;
    facts: CardStoryFact[];
};

export type CardStory = {
    brandLine: string;
    opening: string;
    chapters: CardStoryChapter[];
};

export type RuntimeCard = {
    id: string;
    brand?: string;
    brandCountry?: string;
    brandOriginUrl?: string;
    smartFeature?: string;
    model?: string;
    priceSourceUrl?: string;
    chinaPrice?: ChinaPrice;
    purchaseLinks?: PurchaseLink[];
    name: string;
    gist: string;
    specs?: CardSpec[];
    channels?: CardChannelOffer[];
    story?: CardStory;
    source: string | null;
    sourceUrl: string | null;
    occurredAt: string | null;
    channel: RuntimeArticle['channel'];
    kind: 'catalog' | 'product' | 'classic';
    category: string | null;
    image: string;
    imageStatus: CardImageStatus;
    imageCredit?: string;
    imageLicenseUrl?: string;
    market: string | null;
    marketDate?: MarketDate;
    price: { value: number; currency: string | null; type: string | null } | null;
    state: RuntimeCardState | null;
    risk: string;
    gap: string;
};

export type EditorialRuntime = {
    cards: RuntimeCard[];
    articles: RuntimeArticle[];
    classics: RuntimeCard[];
    standaloneVideos?: StandaloneVideo[];
};

/**
 * 详情页取卡：产品和高亮卡优先，经典回顾（kind=classic）单独兜底。
 * 经典回顾在 cards 与 classics 里各存一份，两处任一有就能打开。
 */
export function classicHasDetail(card: RuntimeCard | undefined | null) {
    return Boolean(card && (card.story || (card.specs?.length ?? 0) > 0));
}

export function findDetailCard(runtime: EditorialRuntime | undefined | null, id: string | undefined) {
    if (!runtime || !id) return undefined;
    const product = runtime.cards.find(item => item.id === id && item.kind !== 'classic');
    if (product) return product;
    const classic = runtime.cards.find(item => item.id === id && item.kind === 'classic')
        ?? runtime.classics?.find(item => item?.id === id);
    // 经典回顾只有补上正文或规格后才走新详情页；否则维持旧版展示，不开一张空页
    return classicHasDetail(classic) ? classic : undefined;
}

const publicUrl = /^https?:\/\//i;

export function sourceLink(url: string | null) {
    return url && publicUrl.test(url) ? url : undefined;
}

// Never emit a bare yen/yuan glyph: both currencies share it, and browser
// translation can turn an otherwise correct Mainland quote into Japanese yen.
export function priceAmount(price: Pick<NonNullable<RuntimeCard['price']>, 'value' | 'currency'> | null, isZh = true) {
    if (!price || !Number.isFinite(price.value) || price.value <= 0
        || !price.currency || !/^[A-Z]{3}$/.test(price.currency)
        || price.currency === 'XXX' || price.currency === 'XTS') return undefined;
    const amount = price.value.toLocaleString(isZh ? 'zh-CN' : 'en-US', {
        minimumFractionDigits: 0, maximumFractionDigits: 6,
    });
    if (isZh && price.currency === 'CNY') return amount + ' 元';
    if (isZh && price.currency === 'JPY') return amount + ' 日元';
    return price.currency + ' ' + amount;
}

// Legacy strings sometimes contain the ambiguous ¥/￥ without any stated
// currency. Preserve the amount, never guess from language or brand country.
export function legacyPriceText(value: string | null | undefined, isZh = true) {
    if (!value) return value ?? '';
    const explicit = value.replace(/\b(CNY|RMB|JPY|CN|JP)\s*[¥￥]\s*/gi, (_, prefix: string) =>
        (/^(?:JP|JPY)$/i.test(prefix) ? 'JPY' : 'CNY') + ' ');
    if (!/[¥￥]/.test(explicit)) return explicit;
    const amountWithLabel = explicit.replace(/[¥￥]\s*/g, '');
    if (/人民币|日元|円|(?:[\d,]+(?:\.\d+)?)\s*元(?:\b|$|[\s/／，。])|\b(?:RMB|CNY|JPY)\b/i.test(amountWithLabel)) {
        return amountWithLabel.trim();
    }
    return amountWithLabel.trim() + (isZh ? '（币种未注明）' : ' (currency unspecified)');
}

export function cardPriceLabel(price: RuntimeCard['price'], isZh = true) {
    const amount = priceAmount(price, isZh);
    if (!amount || !price) return undefined;
    const type = price.type?.trim();
    const labels: Record<string, string> = isZh ? {
        '当期': '当期价', '参考': '参考价', '首发': '首发价',
    } : {
        '当期': 'Current price', '当期价': 'Current price', '参考': 'Reference price',
        '参考价': 'Reference price', '首发': 'Launch price', '首发价': 'Launch price',
        '官方售价': 'Official price', '商城价': 'Store price', '起售价': 'Starting price',
        '建议零售': 'List price', '国补后价': 'After subsidy', '预售定金': 'Preorder deposit',
        '历史官网标价': 'Previous listed price',
    };
    return { amount, label: type && type !== '未标'
        ? (labels[type] ?? type) : (isZh ? '公开标价' : 'Listed price') };
}

export function displayPrice(price: RuntimeCard['price']) {
    const amount = priceAmount(price);
    return amount ? [amount, price?.type].filter(Boolean).join(' ') : '官方未标价';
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
