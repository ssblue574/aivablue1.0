export type VerifiedReplay = {
    id: string;
    title: string;
    description: string;
    occurredAt: string;
    organizer: string;
    officialPage: string;
    image?: string;
    articleId?: string;
    player: { kind: 'mp4' | 'embed'; url: string };
    verified: { fullReplay: true; desktop: true; mobile: true; checkedAt: string };
};

// Keep this list free of drafts, artwork-only stories, trailers and legacy examples.
// Only register a replay after both site previews played the full official event URL inline.
export const verifiedVideoBriefings: readonly VerifiedReplay[] = [];

export function safeReplayUrl(player: VerifiedReplay['player']): string | null {
    try {
        const url = new URL(player.url);
        if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
        if (player.kind === 'mp4') return /\.mp4$/i.test(url.pathname) ? url.toString() : null;
        if (url.hostname === 'www.youtube-nocookie.com' && /^\/embed\/[a-zA-Z0-9_-]{11}$/.test(url.pathname)) {
            return `https://www.youtube-nocookie.com${url.pathname}`;
        }
        if (url.hostname === 'player.bilibili.com' && url.pathname === '/player.html') {
            const bv = url.searchParams.get('bvid');
            return bv && /^BV[A-Za-z0-9]{10}$/.test(bv) ? `https://player.bilibili.com/player.html?bvid=${bv}&autoplay=0` : null;
        }
    } catch { /* an incomplete or invalid URL is never shown as playable */ }
    return null;
}

export function eligibleReplays(items: readonly VerifiedReplay[], earliest: string, latest: string, now: number) {
    const seen = new Set<string>();
    return [...items].sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt)).filter(item => {
        const eventDate = item.occurredAt.slice(0, 10);
        const check = Date.parse(item.verified?.checkedAt);
        const eventInstant = Date.parse(item.occurredAt);
        if (!item.id || seen.has(item.id) || !item.title || !item.organizer
            || !/^https:\/\/[^\s]+$/i.test(item.officialPage) || !Number.isFinite(eventInstant)
            || eventDate < earliest || eventDate > latest || eventInstant > now
            || !item.verified?.fullReplay || !item.verified.desktop || !item.verified.mobile
            || !Number.isFinite(check) || check > now || check < eventInstant
            || !safeReplayUrl(item.player)) return false;
        seen.add(item.id);
        return true;
    });
}
