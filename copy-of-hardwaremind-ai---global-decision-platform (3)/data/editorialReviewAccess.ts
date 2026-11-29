export const editorialReviewPath = '/editorial-review';
export const editorialReviewStorageKey = 'aiva:editorial:preview-key';
const editorialReviewKeyPattern = /^[0-9a-f]{64}$/;

export function readEditorialReviewKey(): string | null {
    try {
        const key = sessionStorage.getItem(editorialReviewStorageKey);
        return key && editorialReviewKeyPattern.test(key) ? key : null;
    } catch {
        return null;
    }
}


export async function articleCommentProof(articleId: string): Promise<string | null> {
    const key = readEditorialReviewKey();
    if (!key) return null;
    const input = new TextEncoder().encode('aiva:article-comments:v1:' + articleId + ':' + key);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', input));
    return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
}
