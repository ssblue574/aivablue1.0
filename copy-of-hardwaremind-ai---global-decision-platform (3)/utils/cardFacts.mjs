/** @typedef {{ value: number, currency: string | null, type: string | null }} CardPrice */

/** @param {CardPrice | null | undefined} price */
export function formatCardPrice(price) {
    if (!price || !Number.isFinite(price.value)) return null;
    const amount = price.value.toLocaleString('zh-CN', { maximumFractionDigits: 20 });
    const value = price.currency === 'CNY' ? '¥' + amount : [price.currency, amount].filter(Boolean).join(' ');
    return [value, price.type].filter(Boolean).join(' · ');
}

/** @param {string | null | undefined} value */
function hasText(value) {
    return typeof value === 'string' && value.trim().length > 0;
}

/** @param {string | null | undefined} value */
function sourceLink(value) {
    if (!value) return undefined;
    try {
        return ['https:', 'http:'].includes(new URL(value).protocol) ? value : undefined;
    } catch {
        return undefined;
    }
}

/** @typedef {{ label: string, lines: string[], sourceUrl?: string, checkedAt?: string | null }} CardFact */

/**
 * @param {{ gist?: string | null, market?: string | null, primaryUrl?: string | null, price?: CardPrice | null, checkedAt?: string | null, china?: string | null, risk?: string | null, gap?: string | null }} card
 * @returns {CardFact[]}
 */
export function getCardFacts(card) {
    const notes = [card.risk, card.gap].filter(hasText);
    /** @type {CardFact[]} */
    const rows = [
        { label: '一句话', lines: [card.gist].filter(hasText) },
        { label: '在哪买', lines: [card.market].filter(hasText), sourceUrl: sourceLink(card.primaryUrl) },
        { label: '多少钱', lines: [formatCardPrice(card.price) ?? '官方未标价'], checkedAt: card.checkedAt },
        { label: '大陆情况', lines: [card.china].filter(hasText) },
    ];
    if (notes.length) rows.push({ label: '需要注意', lines: notes });
    return rows;
}
