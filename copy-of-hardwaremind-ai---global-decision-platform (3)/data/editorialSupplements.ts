import type { ChinaPrice, EditorialRuntime, LaunchVideo, PurchaseLink, RuntimeCard, StandaloneVideo } from './editorialRuntime';

const object = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && !!value.trim();
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];

export const beijingDate = (now = Date.now()) => new Date(now + 8 * 3_600_000).toISOString().slice(0, 10);

export function recordedDate(value: unknown, today = beijingDate()): value is string {
    if (!text(value) || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value > today) return false;
    const day = Date.parse(value);
    return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === value;
}

export function isWebLink(value: unknown): value is string {
    if (!text(value) || !/^https:\/\//i.test(value) || /[\s\\]/.test(value)) return false;
    try {
        const url = new URL(value);
        return Boolean(url.hostname && !url.username && !url.password);
    } catch { return false; }
}

export function validPrice(price: unknown): price is ChinaPrice {
    return object(price) && price.currency === 'CNY' && typeof price.value === 'number' &&
        Number.isFinite(price.value) && price.value > 0 && isWebLink(price.sourceUrl) && recordedDate(price.checkedOn);
}

export function mainlandPriceLabel(price: ChinaPrice) {
    const type = text(price.type) ? price.type.trim().replace(/^(中国)?大陆/, '') : '';
    return '中国大陆' + (type || '标价');
}

export function preferredPrice(card: RuntimeCard): RuntimeCard['price'] {
    return validPrice(card.chinaPrice) && card.kind !== 'classic'
        ? { value: card.chinaPrice.value, currency: 'CNY', type: mainlandPriceLabel(card.chinaPrice) }
        : card.price;
}

function validLink(link: unknown): link is PurchaseLink {
    return object(link) && text(link.name) && text(link.market) && isWebLink(link.url);
}

export function buyingOptions(card: RuntimeCard) {
    if (card.kind === 'classic') return [];
    const legacy = (card.channels ?? []).flatMap(channel =>
        text(channel.name) && isWebLink(channel.url)
            ? [{ name: channel.name, url: channel.url, market: channel.region ?? '' }] : []);
    return uniqueUrls([...list(card.purchaseLinks).filter(validLink), ...legacy]);
}

export function validVideo(value: unknown): value is LaunchVideo {
    return object(value) && isWebLink(value.url) && text(value.title) && text(value.source) && recordedDate(value.occurredAt);
}

export function validStandalone(value: unknown): value is StandaloneVideo {
    return object(value) && isWebLink(value.sourceUrl) && typeof value.summary === 'string' && validVideo(value);
}

function uniqueUrls<T extends { url: string }>(items: T[]) {
    const seen = new Set<string>();
    return items.filter(({ url }) => {
        const key = new URL(url).href;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

async function fingerprint(value: unknown) {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
}

// Bind each archival addition to the original card, before newer supplements are applied.
export async function withArchive(runtime: EditorialRuntime, input: unknown): Promise<EditorialRuntime> {
    if (!object(input) || input.version !== 1 || !object(input.items) || !object(input.proofs) ||
        !globalThis.crypto?.subtle) return runtime;
    const { items, proofs } = input;
    async function restore(card: RuntimeCard): Promise<RuntimeCard> {
        if (!Object.hasOwn(items, card.id) || !Object.hasOwn(proofs, card.id)) return card;
        const fields = items[card.id], proof = proofs[card.id];
        if (!object(fields) || !object(proof) || card.kind !== proof.channel || card.name !== proof.name ||
            card.sourceUrl !== proof.sourceUrl || !isWebLink(card.sourceUrl) || !text(proof.archiveSha256) ||
            !/^[a-f0-9]{64}$/.test(proof.archiveSha256)) return card;
        try {
            const [target, addition] = await Promise.all([fingerprint(card), fingerprint(fields)]);
            if (target !== proof.targetSha256 || addition !== proof.fieldsSha256) return card;
        } catch { return card; }
        const patch: Partial<RuntimeCard> = {};
        if (card.kind === 'product' && card.market === proof.market && card.price &&
            JSON.stringify(card.price) === JSON.stringify(proof.price)) {
            for (const key of ['brand', 'model'] as const) {
                if (!Object.hasOwn(card, key) && text(fields[key])) patch[key] = fields[key];
            }
            if (!Object.hasOwn(card, 'priceSourceUrl') && isWebLink(fields.priceSourceUrl)) {
                patch.priceSourceUrl = fields.priceSourceUrl;
            }
        } else if (card.kind === 'classic' && card.imageStatus === 'real' && card.image === proof.image &&
            card.image === '/images/cards/' + card.id + '.webp' && isWebLink(proof.filePage) &&
            proof.filePage.startsWith('https://commons.wikimedia.org/wiki/File:') &&
            !Object.hasOwn(card, 'imageCredit') && !Object.hasOwn(card, 'imageLicenseUrl') &&
            text(fields.imageCredit) && isWebLink(fields.imageLicenseUrl)) {
            patch.imageCredit = fields.imageCredit;
            patch.imageLicenseUrl = fields.imageLicenseUrl;
        }
        return Object.keys(patch).length ? { ...card, ...patch } : card;
    }
    const [cards, classics] = await Promise.all([Promise.all(runtime.cards.map(restore)), Promise.all(runtime.classics.map(restore))]);
    return { ...runtime, cards, classics };
}

// Only these reviewed fields can be supplied separately. Never replace editorial text or add cards.
export function withSupplements(runtime: EditorialRuntime, input: unknown): EditorialRuntime {
    const extra = object(input) && input.version === 1 ? input : {};
    const items = object(extra.items) ? extra.items : {};
    const fields = (id: string) => {
        const value = Object.hasOwn(items, id) ? items[id] : undefined;
        return object(value) ? value : {};
    };
    const restoreSource = (card: RuntimeCard): RuntimeCard => {
        if (card.kind !== 'classic' || card.sourceUrl != null) return card;
        const item = fields(card.id).classicSource;
        if (!object(item) || item.name !== card.name || item.source !== card.source ||
            item.year !== card.occurredAt || !isWebLink(item.url)) return card;
        const link = new URL(item.url);
        if (link.port || link.search || link.hash || !['www.computerhistory.org', 'www.apple.com', 'www.nintendo.co.jp',
            'news.microsoft.com', 'home.cern', 'www.sony.com'].includes(link.hostname)) return card;
        return { ...card, sourceUrl: item.url };
    };
    return {
        ...runtime,
        classics: runtime.classics.map(restoreSource),
        cards: runtime.cards.map(card => {
            if (card.kind === 'classic') return restoreSource(card);
            const info = fields(card.id);
            const chinaPrice = [info.chinaPrice, card.chinaPrice].filter(validPrice)
                .sort((a, b) => b.checkedOn.localeCompare(a.checkedOn))[0];
            const purchaseLinks = uniqueUrls([...list(info.purchaseLinks), ...list(card.purchaseLinks)].filter(validLink));
            return { ...card, chinaPrice, purchaseLinks };
        }),
        articles: runtime.articles.map(article => {
            if (article.kind !== 'flash') return article;
            const info = fields(article.id);
            const launch = typeof info.launch === 'boolean' ? info.launch : article.launch;
            const video = launch === false ? undefined : [info.video, article.video].find(validVideo);
            return { ...article, launch, video };
        }),
        standaloneVideos: uniqueUrls([...list(extra.standaloneVideos), ...list(runtime.standaloneVideos)].filter(validStandalone)),
    };
}
