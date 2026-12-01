import { verifiedMarketLabel, type RuntimeCard } from './editorialRuntime';
import type { Product } from './types';

export function toDiscoveryProduct(card: RuntimeCard): Product {
    return {
        id: card.id,
        name: card.name,
        brand: card.source ?? '',
        category: card.category ?? '',
        imageUrl: card.image,
        imageStatus: card.imageStatus,
        description: card.gist,
        priceEstimate: card.price
            ? [card.price.currency, String(card.price.value), card.price.type].filter(Boolean).join(' ')
            : '—',
        // The editorial occurrence is not evidence of the product's first sale.
        launchDate: '',
        editorialFacts: {
            market: verifiedMarketLabel(card.market),
            marketDate: card.marketDate,
            state: card.state ?? undefined,
            price: card.price,
        },
        buyingChannel: '',
        isClassic: false,
        tags: card.market ? [card.market] : [],
        releaseStatus: card.state === '可订' ? 'preorder' : undefined,
    };
}

export function matchesDiscoverySearch(card: RuntimeCard, query: string): boolean {
    const normalized = query.trim().toLocaleLowerCase();
    return !normalized || [card.name, card.source, card.gist, card.category, card.market]
        .some(value => value?.toLocaleLowerCase().includes(normalized));
}
