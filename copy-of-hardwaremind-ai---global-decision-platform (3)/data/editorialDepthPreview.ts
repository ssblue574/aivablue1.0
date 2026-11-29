import { parseEditorialDocument, type EditorialDocument } from './editorialFeed';
import sealedPayload from './editorialDepthPreview.enc.json';

export interface EditorialDepthArticle {
    title: string;
    lead: string;
    sections: {
        heading: string;
        paragraphs: string[];
        figure: {
            svg: string;
            title: string;
            description: string;
            before: string;
            after: string;
            source: [string, string];
        };
    }[];
    analysis: { heading: string; paragraph: string }[];
    sources: { link: [string, string]; note: string }[];
}

const reviewKeyStorage = 'aiva:editorial:preview-key';
const keyPattern = /^[0-9a-f]{64}$/;

export async function openEditorialDepthPreview(): Promise<{
    article: EditorialDepthArticle;
    feed: EditorialDocument;
} | null> {
    const url = new URL(window.location.href);
    const keyFromLink = /^#review=([0-9a-f]{64})$/.exec(url.hash)?.[1];
    const keyText = keyFromLink ?? sessionStorage.getItem(reviewKeyStorage);
    if (!keyText || !keyPattern.test(keyText)) return null;

    const rawKey = Uint8Array.from(keyText.match(/../g) ?? [], byte => Number.parseInt(byte, 16));
    const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['decrypt']);
    const toBytes = (value: string) => Uint8Array.from(atob(value), letter => letter.charCodeAt(0));
    const data = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: toBytes(sealedPayload.iv) }, key, toBytes(sealedPayload.ciphertext)
    );
    const payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data));
    const feed = parseEditorialDocument(payload.feed);
    if (feed?.articles.length !== 1) return null;

    if (keyFromLink) {
        sessionStorage.setItem(reviewKeyStorage, keyFromLink);
        url.hash = '';
        history.replaceState(history.state, '', url);
    }
    return { article: payload.article, feed };
}

