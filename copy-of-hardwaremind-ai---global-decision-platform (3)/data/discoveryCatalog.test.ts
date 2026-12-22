import { cardPriceLabel, legacyPriceText, priceAmount } from './editorialRuntime';
import { describe, it, expect } from 'vitest';
import type { Product } from './types';
import { canSpotlightDiscovery, compareDiscoveryDates, discoveryEventDate } from './discoveryCatalog';

const product = (id: string, extras: Partial<Product> = {}): Product => ({
    id, name: 'Example', brand: 'Example', description: 'Plays music through wired headphones',
    category: 'Audio', launchDate: '2026-12-03',
    editorialFacts: { market: '中国大陆', sourceUrl: 'https://example.com/product', state: '在售' },
    ...extras,
} as Product);
const date = (field: 'firstSaleDate' | 'announcedDate' | 'scheduledSaleDate' | 'crowdfundingDate', value: string) =>
    ({ field, value, sourceUrl: 'https://example.com/release' });
const facts = (marketDate?: ReturnType<typeof date>) => ({ market: '中国大陆', sourceUrl: 'https://example.com/product', state: '在售', marketDate });

describe('Discovery launch order and spotlight', () => {
    it('uses sourced event dates, sinks missing dates and ignores legacy dates', () => {
        const undated = product('undated');
        const sale = product('sale', { editorialFacts: facts(date('firstSaleDate', '2026-11-27')) });
        const announced = product('announced', { editorialFacts: facts(date('announcedDate', '2026-11-29')) });
        expect([undated, sale, announced].sort(compareDiscoveryDates).map(x => x.id)).toEqual(['announced', 'sale', 'undated']);
        expect(canSpotlightDiscovery(undated)).toBe(false);
    });
    it('does not treat a scheduled sale or a crowdfunding date as a launch', () => {
        for (const state of ['scheduledSaleDate', 'crowdfundingDate'] as const) {
            expect(discoveryEventDate(product(state, { editorialFacts: facts(date(state, '2026-12-02')) }))).toBeUndefined();
        }
    });
    it('rejects invalid dates and missing original evidence', () => {
        expect(discoveryEventDate(product('bad', { editorialFacts: facts(date('firstSaleDate', '2026-02-30')) }))).toBeUndefined();
        expect(discoveryEventDate(product('bad-url', { editorialFacts: facts({ ...date('firstSaleDate', '2026-02-28'), sourceUrl: '' }) }))).toBeUndefined();
    });
    it('keeps incomplete or unknown-market cards out of the spotlight', () => {
        const known = facts(date('firstSaleDate', '2026-11-27'));
        expect(canSpotlightDiscovery(product('ok', { editorialFacts: known }))).toBe(true);
        for (const editorialFacts of [
            { ...known, market: '地区未核实' }, { ...known, market: undefined }, { ...known, state: undefined },
            { ...known, sourceUrl: undefined }, { ...known, state: '停产' },
        ]) expect(canSpotlightDiscovery(product('not-eligible', { editorialFacts }))).toBe(false);
        expect(canSpotlightDiscovery(product('bad-copy', { editorialFacts: known, description: '待核实' }))).toBe(false);
    });
});

describe('market currency display', () => {
    it.each([
        ['CNY', 42155, '42,155 元'],
        ['CNY', 98.98, '98.98 元'],
        ['JPY', 38280, '38,280 日元'],
        ['USD', 5499, 'USD 5,499'],
        ['EUR', 419.55, 'EUR 419.55'],
        ['SEK', 899, 'SEK 899'],
    ])('renders %s without converting the amount or guessing by brand', (currency, value, amount) => {
        expect(cardPriceLabel({ currency, value, type: null })?.amount).toBe(amount);
    });

    it('does not assign a currency to an unlabeled amount or invalid code', () => {
        expect(legacyPriceText('¥67')).toBe('67（币种未注明）');
        expect(legacyPriceText('CN¥67')).toBe('CNY 67');
        expect(legacyPriceText('JP¥67')).toBe('JPY 67');
        expect(priceAmount({ currency: null, value: 67 })).toBeUndefined();
        expect(priceAmount({ currency: 'XXX', value: 67 })).toBeUndefined();
        expect(priceAmount({ currency: 'USD', value: Number.NaN })).toBeUndefined();
    });
});
