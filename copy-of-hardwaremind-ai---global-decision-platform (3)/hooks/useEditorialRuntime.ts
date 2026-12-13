import { useEffect, useState } from 'react';
import { withArchive, withSupplements } from '../data/editorialSupplements';
import { newestFirst, recentArticles, uniqueById, type EditorialRuntime, type RuntimeArticle } from '../data/editorialRuntime';

let cached: EditorialRuntime | undefined;
let pending: Promise<EditorialRuntime> | undefined;

async function readSupplements(path: string): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
        const response = await fetch(path, { cache: 'no-store', signal: controller.signal });
        return response.ok && response.headers.get('content-type')?.includes('application/json')
            ? await response.json() : undefined;
    } catch {
        // This file is optional. An older deployment still has the full original catalog.
        return undefined;
    } finally {
        clearTimeout(timer);
    }
}

function readRuntime() {
    if (cached) return Promise.resolve(cached);
    pending ??= Promise.all([
        fetch('/editorial-runtime.json', { cache: 'no-store' }),
        readSupplements('/editorial-supplements.json'),
        readSupplements('/editorial-archive.json'),
    ]).then(async ([response, supplements, archive]) => {
            if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
                throw new Error('Editorial data unavailable');
            }
            const data: EditorialRuntime = await response.json();
            if (!Array.isArray(data?.cards) || !Array.isArray(data.articles) || !Array.isArray(data.classics)) {
                throw new Error('Editorial data is incomplete');
            }
            cached = withSupplements(await withArchive(data, archive), supplements);
            return cached;
        })
        .finally(() => { pending = undefined; });
    return pending;
}

export function useEditorialRuntime(enabled: boolean) {
    const [runtime, setRuntime] = useState(cached);
    const [error, setError] = useState(false);

    useEffect(() => {
        if (!enabled) return;
        let listening = true;
        setError(false);
        readRuntime().then(data => {
            if (listening) setRuntime(data);
        }, () => {
            if (listening) setError(true);
        });
        return () => { listening = false; };
    }, [enabled]);
    return { runtime, error };
}

export function productCards(runtime: EditorialRuntime) {
    return newestFirst(uniqueById(runtime.cards.filter(card => card.kind !== 'classic')));
}

export function classicCards(runtime: EditorialRuntime) {
    return uniqueById(runtime.classics).sort((a, b) =>
        Number(b.occurredAt?.slice(0, 4)) - Number(a.occurredAt?.slice(0, 4)) || a.id.localeCompare(b.id)
    );
}

export function articleList(runtime: EditorialRuntime, channel: RuntimeArticle['channel']) {
    return recentArticles(runtime.articles.filter(article => article.channel === channel && article.kind !== 'flash'));
}
