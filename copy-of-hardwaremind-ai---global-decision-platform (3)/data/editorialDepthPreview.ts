import { parseEditorialDocument, type EditorialDocument } from './editorialFeed';
import { editorialReviewStorageKey, readEditorialReviewKey } from './editorialReviewAccess';

export type EditorialText = (string | { href: string; text: string })[];
export type EditorialFigure = {
    kind: 'figure';
    svg: string;
    title: string;
    width: number;
    height: number;
    caption: EditorialText;
};
export interface EditorialDepthArticle {
    title: string;
    lead: string;
    source: string;
    channel: 'frontier' | 'startup';
    occurredAt: string;
    datePrecision: 'day' | 'time';
    dateLabel: string;
    sections: {
        heading: string;
        blocks: (EditorialFigure | { kind: 'paragraph'; content: EditorialText })[];
    }[];
    analysis: { heading: string; paragraph: string }[];
    sources: EditorialText[];
}
export type EditorialQuickNote = {
    id: string;
    title: string;
    date: string;
    summary: string;
    officialUrl: string;
};

export async function openEditorialDepthPreview(): Promise<{
    articles: Record<string, EditorialDepthArticle>;
    feed: EditorialDocument;
    quickNote: EditorialQuickNote;
} | null> {
    const url = new URL(window.location.href);
    const keyFromLink = /^#review=([0-9a-f]{64})$/.exec(url.hash)?.[1];
    const keyText = keyFromLink ?? readEditorialReviewKey();
    if (!keyText) return null;

    const response = await fetch('/editorial-review.json', { credentials: 'omit', redirect: 'error' });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('application/json')) return null;
    const envelope = await response.json();
    const rawKey = Uint8Array.from(keyText.match(/../g) ?? [], byte => Number.parseInt(byte, 16));
    const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['decrypt']);
    const toBytes = (value: string) => Uint8Array.from(atob(value), letter => letter.charCodeAt(0));
    const data = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: toBytes(envelope.iv) }, key, toBytes(envelope.ciphertext)
    );
    const payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data));
    const feed = parseEditorialDocument(payload.feed);
    if (!feed?.articles.length || feed.articles.some(article => !payload.articles?.[article.id])) return null;

    if (keyFromLink) {
        sessionStorage.setItem(editorialReviewStorageKey, keyFromLink);
        url.hash = '';
        history.replaceState(history.state, '', url);
    }
    return { articles: payload.articles, feed, quickNote: payload.quickNote };
}
