import type { NewsItem } from './types';
import { editorialArtFor } from './editorialArt';
import manuscripts from './publicEditorialArticles.json';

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

const EDITORIAL_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

export function isWithinEditorialWindow(startsAt: number, now: number) {
    return startsAt <= now && now <= startsAt + EDITORIAL_WINDOW_MS;
}

const loadEdition = () => Object.entries(manuscripts as Record<string, EditorialDepthArticle>).map(([id, article]) => {
    const startsAt = Date.parse(article.occurredAt);
    const news: NewsItem = {
        id,
        title: article.title,
        description: article.lead,
        date: article.dateLabel,
        category: article.channel === 'frontier' ? '机器人评测' : '地产工具',
        stage: article.channel === 'frontier' ? 'enterprise' : 'startup',
        source: article.source,
        imageUrl: editorialArtFor(id).cover.src,
    };
    return { news, article, startsAt, endsAt: startsAt + EDITORIAL_WINDOW_MS };
});

let edition: ReturnType<typeof loadEdition> | undefined;
function getEdition() {
    return edition ??= loadEdition();
}

export type PublicEditorialEntry = ReturnType<typeof loadEdition>[number];

export function isPublicEditorialId(id: string | undefined) {
    return getEdition().some(item => item.news.id === id);
}

export function visiblePublicEditorial(now: number) {
    return getEdition().filter(item => isWithinEditorialWindow(item.startsAt, now));
}

export function nextPublicEditorialChange(now: number) {
    const changes = getEdition().flatMap(item => [item.startsAt, item.endsAt + 1]).filter(time => time > now);
    return changes.length ? Math.min(...changes) : null;
}