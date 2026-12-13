import { classicHasDetail, type EditorialRuntime, type RuntimeCard } from './editorialRuntime';

const normalize = (text?: string | null) => (text ?? '').normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
const compact = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, '');
const wholeTerm = (token: string, field: string) => /^[a-z0-9]$/.test(token)
    ? field.split(/[^a-z0-9]+/).includes(token)
    : (field.includes(token) || (!!compact(token) && compact(field).includes(compact(token))));
type SearchFields = { title: string; id: string; metadata?: (string | null | undefined)[]; lead?: string };

export function scoreSiteSearch(query: string, item: SearchFields): number {
    const term = normalize(query);
    if (!compact(term)) return 0;
    const title = normalize(item.title), id = normalize(item.id);
    const metadata = (item.metadata ?? []).map(normalize);
    const lead = normalize(item.lead);
    if (title === term || id === term) return 1200;
    if (compact(title) === compact(term) || compact(id) === compact(term)) return 1150;
    if (wholeTerm(term, title)) return 950;
    if (wholeTerm(term, id)) return 890;
    const tokens = term.split(/\s+/).filter(token => compact(token));
    const fields = [title, id, ...metadata, lead];
    if (!tokens.every(token => fields.some(field => wholeTerm(token, field)))) return 0;
    return 200 + tokens.reduce((n, token) =>
        n + (wholeTerm(token, title) ? 26 : wholeTerm(token, id) ? 20 : metadata.some(field => wholeTerm(token, field)) ? 12 : 2), 0);
}

export const scoreProductSearch = (card: RuntimeCard, query: string) => scoreSiteSearch(query, {
    title: card.name, id: card.id, lead: card.gist,
    metadata: [card.brand, card.model, card.source, card.category, card.market, ...((card.specs ?? []).filter(spec => /型号|model|sku/i.test(spec.label)).map(spec => spec.value))],
});

export function searchPublishedSite(runtime: EditorialRuntime, query: string, legacyMilestoneIds = new Set<string>()) {
    type Result = { id: string; title: string; lead: string; href: string; group: 'product' | 'classic' | 'intel' | 'startup' | 'flash'; score: number };
    const hits: Result[] = [];
    for (const card of [...runtime.cards, ...runtime.classics]) {
        const classic = card.kind === 'classic';
        if (classic && !classicHasDetail(card) && !legacyMilestoneIds.has(card.id)) continue;
        const score = scoreProductSearch(card, query);
        if (score) hits.push({id:card.id,title:card.name,lead:card.gist,href:'/products/'+encodeURIComponent(card.id),group:classic?'classic':'product',score});
    }
    for (const article of runtime.articles) {
        const {title, lead} = article.locales.zh;
        const score = scoreSiteSearch(query,{id:article.id,title,lead,metadata:[article.source]});
        if (score) hits.push({id:article.id,title,lead,href:'/news/'+encodeURIComponent(article.id),group:article.kind==='flash'?'flash':article.channel,score});
    }
    hits.sort((a,b)=>b.score-a.score || a.title.localeCompare(b.title) || a.href.localeCompare(b.href));
    const seen = new Set<string>();
    return hits.filter(hit=>{if(seen.has(hit.href)) return false; seen.add(hit.href); return true;});
}
