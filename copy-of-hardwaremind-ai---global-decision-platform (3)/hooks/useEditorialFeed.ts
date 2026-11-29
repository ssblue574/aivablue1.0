import { useEffect, useMemo, useState } from 'react';
import type { Language } from '../data';
import { BUNDLED_EDITORIAL, editorialStories, fetchEditorialFeed, nextEditorialBoundary } from '../data/editorialFeed';

type DepthPreview = Awaited<ReturnType<typeof import('../data/editorialDepthPreview').openEditorialDepthPreview>>;

export function useEditorialFeed(lang: Language) {
    const [document, setDocument] = useState(BUNDLED_EDITORIAL);
    const [now, setNow] = useState(Date.now);
    const [depth, setDepth] = useState<DepthPreview>(null);
    useEffect(() => {
        if (!import.meta.env.VITE_EDITORIAL_DEPTH_PREVIEW) return;
        let active = true;
        void import('../data/editorialDepthPreview')
            .then(module => module.openEditorialDepthPreview())
            .then(preview => { if (active) setDepth(preview); })
            .catch(() => { /* Keep the public feed when the review link cannot be opened. */ });
        return () => { active = false; };
    }, []);
    const visibleDocument = useMemo(() => {
        if (!depth) return document;
        return {
            ...document,
            articles: [...document.articles.filter(item => !Object.hasOwn(depth.articles, item.id)), ...depth.feed.articles],
        };
    }, [document, depth]);
    useEffect(() => {
        let pending: AbortController | undefined;
        const refresh = () => {
            setNow(Date.now());
            pending?.abort();
            const request = new AbortController();
            pending = request;
            const timeout = window.setTimeout(() => request.abort(), 5000);
            void fetchEditorialFeed(request.signal)
                .then(feed => { if (feed && !request.signal.aborted) setDocument(feed); })
                .catch(() => { /* Keep only verified, still-fresh data. No legacy fallback. */ })
                .finally(() => window.clearTimeout(timeout));
        };
        refresh();
        const timer = window.setInterval(refresh, 5 * 60_000);
        window.addEventListener('focus', refresh);
        return () => { pending?.abort(); window.clearInterval(timer); window.removeEventListener('focus', refresh); };
    }, []);
    useEffect(() => {
        const boundary = nextEditorialBoundary(visibleDocument, now);
        if (boundary === null) return;
        const timer = window.setTimeout(() => setNow(Date.now()), Math.min(2_147_483_647, Math.max(1, boundary - Date.now())));
        return () => window.clearTimeout(timer);
    }, [visibleDocument, now]);
    const newsFeed = useMemo(() => {
        const stories = editorialStories(visibleDocument, lang, now);
        if (!depth) return stories;
        return stories.map(story => Object.hasOwn(depth.articles, story.id)
            ? { ...story, editorialDepth: depth.articles[story.id] }
            : story);
    }, [visibleDocument, lang, now, depth]);
    return { newsFeed, previewQuickNote: depth?.quickNote };
}
