import { decryptEditorialEnvelope, loadEditorialDepthPreview } from './editorialDepthPreview';
import { editorialReviewStorageKey } from './editorialReviewAccess';

const sessionKey = 'aiva:editorial:review-entry';
const entryRoute = /^\/editorial-review(?:\/access\/([a-f0-9]{64}))?(?:\/read\/([a-z0-9-]{1,80}))?\/?$/;

export function parseEditorialReviewPath(pathname: string) {
    const match = entryRoute.exec(pathname);
    return match ? { linkToken: match[1], articleId: match[2] } : null;
}

export function readEditorialEntryToken() {
    try {
        const token = sessionStorage.getItem(sessionKey);
        return token && /^[a-f0-9]{64}$/.test(token) ? token : null;
    } catch {
        return null;
    }
}

type Unavailable = { kind: 'invalid' | 'expired' | 'unavailable' };
type Authorized = {
    kind: 'ready';
    preview: NonNullable<Awaited<ReturnType<typeof loadEditorialDepthPreview>>>;
    expiresAt: number;
    reviewKey: string;
};

export async function loadEditorialReviewEntry(token: string, signal: AbortSignal): Promise<Authorized | Unavailable> {
    let ticket;
    try {
        ticket = await decryptEditorialEnvelope('/editorial-review-access.json', token, signal);
    } catch (error) {
        if (error instanceof DOMException && error.name === 'OperationError') return { kind: 'invalid' };
        return { kind: 'unavailable' };
    }

    const expiresAt = Date.parse(ticket?.expiresAt);
    if (!Number.isFinite(expiresAt) || typeof ticket?.key !== 'string' || !/^[a-f0-9]{64}$/.test(ticket.key)) {
        return { kind: 'unavailable' };
    }
    if (Date.now() >= expiresAt) return { kind: 'expired' };

    try {
        const preview = await loadEditorialDepthPreview(ticket.key, signal);
        return preview ? { kind: 'ready', preview, expiresAt, reviewKey: ticket.key } : { kind: 'unavailable' };
    } catch {
        return { kind: 'unavailable' };
    }
}

export function rememberEditorialReviewEntry(token: string, reviewKey: string) {
    try {
        sessionStorage.setItem(sessionKey, token);
        sessionStorage.setItem(editorialReviewStorageKey, reviewKey);
        return readEditorialEntryToken() === token;
    } catch {
        return false;
    }
}