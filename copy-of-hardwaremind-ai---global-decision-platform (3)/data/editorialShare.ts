const publicOrigin = 'https://aivablue.netlify.app';

// Preview builds may opt in to IDs whose production detail pages have been verified.
const publishedIds = new Set(
    (import.meta.env.VITE_EDITORIAL_PUBLIC_ARTICLE_IDS ?? '').split(',').map(id => id.trim())
);

export function publicEditorialShareUrl(articleId: string): string | null {
    if (!/^[a-z0-9_-]{1,80}$/i.test(articleId)) return null;
    if (window.location.origin !== publicOrigin && !publishedIds.has(articleId)) return null;
    return new URL('/news/' + articleId, publicOrigin).href;
}

