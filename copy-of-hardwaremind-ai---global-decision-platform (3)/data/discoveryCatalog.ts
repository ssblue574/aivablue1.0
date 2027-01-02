import { verifiedMarketLabel, type MarketDate, type RuntimeCard } from './editorialRuntime';
import { preferredPrice } from './editorialSupplements';
import type { Product } from './types';
import { brandRegion } from './editorialMix.mjs';
import { productVisualFor } from './productVisual';

export function toDiscoveryProduct(card: RuntimeCard): Product {
    const price = preferredPrice(card);
    return {
        id: card.id,
        name: card.name,
        country: brandRegion(card) || undefined,
        brand: card.brand?.trim() || card.source || '',
        category: card.category ?? '',
        imageUrl: card.image,
        imageStatus: card.imageStatus,
        visual: productVisualFor(card),
        description: card.gist,
        priceEstimate: price
            ? [price.currency, String(price.value), price.type].filter(Boolean).join(' ')
            : '—',
        // The editorial occurrence is not evidence of the product's first sale.
        launchDate: '',
        editorialFacts: {
            sourceUrl: card.sourceUrl ?? undefined,
            market: verifiedMarketLabel(card.market),
            marketDate: card.marketDate,
            state: card.state ?? undefined,
            price,
        },
        buyingChannel: '',
        isClassic: false,
        tags: card.market ? [card.market] : [],
        releaseStatus: card.state === '可订' ? 'preorder' : undefined,
    };
}

export function matchesDiscoverySearch(card: RuntimeCard, query: string): boolean {
    const normalized = query.trim().toLocaleLowerCase();
    return !normalized || [card.name, card.brand, card.source, card.gist, card.category, card.market]
        .some(value => value?.toLocaleLowerCase().includes(normalized));
}

function verifiedHttpUrl(value?: string): boolean {
    if (!value?.trim()) return false;
    try {
        const url = new URL(value);
        return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
    } catch {
        return false;
    }
}

export function discoveryEventDate(product: Product): MarketDate | undefined {
    const date = product.editorialFacts?.marketDate;
    if (!date || (date.field !== 'firstSaleDate' && date.field !== 'announcedDate')
        || !verifiedHttpUrl(date.sourceUrl) || !/^\d{4}-\d{2}-\d{2}$/.test(date.value)) return;
    const timestamp = Date.parse(date.value);
    if (Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === date.value) {
        return date;
    }
}

export function compareDiscoveryDates(a: Product, b: Product): number {
    const aDate = discoveryEventDate(a)?.value;
    const bDate = discoveryEventDate(b)?.value;
    if (!aDate) return bDate ? 1 : 0;
    if (!bDate) return -1;
    return bDate.localeCompare(aDate) || a.id.localeCompare(b.id);
}

const isSubstantive = (value?: string) =>
    !!value?.trim() && !/^(?:待核(?:实)?|未核(?:实)?|未知|未公开|未披露|未分类|暂无|unknown|unverified|n\/a|—|-)$/i.test(value.trim());

export function canSpotlightDiscovery(product: Product): boolean {
    const facts = product.editorialFacts;
    const market = facts?.market;
    return !!discoveryEventDate(product)
        && isSubstantive(market)
        && !/未核|未确认|待核|待确认|未知|unknown|unverified/i.test(market ?? '')
        && isSubstantive(product.name)
        && isSubstantive(product.description)
        && isSubstantive(product.category)
        && verifiedHttpUrl(facts?.sourceUrl)
        && ['在售', '可订', '概念'].includes(facts?.state ?? '');
}
