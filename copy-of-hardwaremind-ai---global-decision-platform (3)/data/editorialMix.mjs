// Display and assignment order only. Neither admission nor the identity of an
// organisation is inferred from its press service, currency or sales market.
const places = [
    ['中国大陆', 'CN'], ['中国内地', 'CN'], ['中国香港', 'HK'], ['中国台湾', 'TW'], ['中国澳门', 'MO'],
    ['香港', 'HK'], ['台湾', 'TW'], ['中国', 'CN'], ['日本', 'JP'], ['美国', 'US'], ['加拿大', 'CA'],
    ['英国', 'GB'], ['爱尔兰', 'IE'], ['法国', 'FR'], ['德国', 'DE'], ['瑞士', 'CH'], ['荷兰', 'NL'],
    ['比利时', 'BE'], ['意大利', 'IT'], ['葡萄牙', 'PT'], ['西班牙', 'ES'], ['奥地利', 'AT'],
    ['丹麦', 'DK'], ['瑞典', 'SE'], ['挪威', 'NO'], ['芬兰', 'FI'], ['波兰', 'PL'], ['韩国', 'KR'],
    ['新加坡', 'SG'], ['马来西亚', 'MY'], ['越南', 'VN'], ['泰国', 'TH'], ['印度尼西亚', 'ID'],
    ['印尼', 'ID'], ['菲律宾', 'PH'], ['印度', 'IN'], ['阿联酋', 'AE'], ['以色列', 'IL'],
    ['沙特阿拉伯', 'SA'], ['澳大利亚', 'AU'], ['新西兰', 'NZ'], ['巴西', 'BR'], ['墨西哥', 'MX'],
    ['智利', 'CL'], ['阿根廷', 'AR'], ['南非', 'ZA'], ['肯尼亚', 'KE'], ['尼日利亚', 'NG'], ['埃及', 'EG'],
];
const domains = new Set(places.map(([, code]) => code));
const codeOf = v => typeof v === 'string' && /^[A-Z]{2}$/.test(v) && !['ZZ','XX','EU'].includes(v) ? (v === 'UK' ? 'GB' : v) : '';
const countryOf = s => {
    if (typeof s !== 'string') return '';
    const start = s.trim().replace(/^(?:总部位于|总部设在|总部在|总部|位于|注册地)[：:\s]*/, '');
    return places.find(([name]) => start.startsWith(name))?.[1] || codeOf(start);
};
const hostOf = source => {
    try { return new URL(source).hostname.replace(/^www\./, ''); } catch { return ''; }
};

export function brandRegion(card) {
    return typeof card?.brandOriginUrl === 'string' && card.brandOriginUrl.startsWith('https://') && hostOf(card.brandOriginUrl) ? codeOf(card.brandCountry) : '';
}

export function originLabel(code, zh = true) {
    if (!codeOf(code)) return '';
    try {
        const name = new Intl.DisplayNames([zh ? 'zh-CN' : 'en'], { type: 'region', fallback: 'none' }).of(codeOf(code));
        return name ? zh ? name + '品牌' : 'Brand from ' + name : '';
    } catch { return ''; }
}

export function placeLabel(code, market, zh = true) {
    const where = market?.trim();
    return [
        originLabel(code, zh),
        where ? (zh ? where + '市场' : 'Market · ' + where) : '',
    ].filter(Boolean).join(' · ');
}

export function exposure(item, lane) {
    const host = hostOf(item.sourceUrl || item.url);
    const suffix = codeOf(host.split('.').at(-1)?.toUpperCase());
    const press = domains.has(suffix) ? suffix : '';
    const sourceRegion = press || codeOf(item.region);
    const market = lane === 'product' ? countryOf(item.market) : '';
    const subject = lane === 'product' ? brandRegion(item) : lane === 'startup' ? countryOf(item.location) : '';
    // A Japan-based company using a US outlet and a Chinese product sold in
    // Japan both contribute to Japan exposure, once each, on separate axes.
    return { subject, market, sourceRegion, host, regions: [...new Set([subject, market, sourceRegion].filter(Boolean))] };
}

const familiar = /智能手机|手机壳|笔记本电脑|台式电脑|平板电脑|微单|数码相机|定焦镜头|变焦镜头|滤镜|摄影配件|纪实摄影|黑白成像|影像器材|iPhone|MacBook|iPad/i;
const day = 86400000;
function profile(row, lane, lead) {
    const item = row.article ?? row;
    const signals = exposure(item, lane);
    const product = lane === 'product' && !lead;
    const name = String(item.name || item.title || '');
    const full = product && item.smartFeature && item.chinaPrice?.currency === 'CNY' &&
        item.chinaPrice.value > 0 && Array.isArray(item.purchaseLinks) && item.purchaseLinks.some(x => x.market === '中国大陆');
    const picture = ['real', 'official-render'].includes(item.imageStatus);
    const date = Date.parse(item.occurredAt || item.published || item.firstSeen);
    const penalty = (lead && item.via === 'index' ? 11 : 0) +
        (!lead && !picture ? 32 : 0) + (product && familiar.test(name + ' ' + item.category) ? 28 : 0) +
        (product && item.kind === 'catalog' ? 39 : 0) + (product && !signals.market ? 7 : 0) -
        (full ? 35 : 0) - (product && /智能|AI\b|机器人|辅助/.test(name + ' ' + item.category) ? 6 : 0);
    return { item: row, ...signals, date, penalty, brand: product ? String(item.brand || '').trim().toLowerCase() : undefined };
}

// Stable, bounded look-ahead. A recent, complete item can move forward,
// but older inventory cannot replace current stories to satisfy a quota.
// Exclusion, publication and explicit user sorts remain separate.
/**
 * @template T
 * @param {readonly T[]} sorted
 * @param {string} lane
 * @param {boolean} [lead]
 * @param {string[]} [concentrated] Crowded regions in recent admissions (leads only).
 * @returns {T[]}
 */
export function globalOrder(sorted, lane, lead = false, concentrated = []) {
    if (sorted.length < 2 || !['product', 'intel', 'startup'].includes(lane)) return [...sorted];
    const result = [], recent = [], pending = [];
    let cursor = 0;
    const shelf = lane === 'product' && !lead;
    const horizon = lane === 'product' ? 32 : lane === 'intel' ? 3 : 14;
    const max = lead ? 100 : 64;
    while (result.length < Math.min(max, sorted.length)) {
        while (cursor < sorted.length && pending.length < (shelf ? 240 : 48)) pending.push(profile(sorted[cursor++], lane, lead));
        const first = pending[0].date;
        const opening = recent.length === 0 && pending.length >= 7 ? pending.slice(0, 10) : null;
        let chosen = 0, lowest = Infinity;
        for (const [index, row] of pending.entries()) {
            const age = (first - row.date) / day;
            if (index && (!Number.isFinite(age) || age > horizon)) continue;
            const delay = Number.isFinite(age) ? Math.max(0, age) : 0;
            let cost = index * (shelf ? 0.04 : 0.42) + row.penalty + delay * (lane === 'product' ? 0.45 : 1.4);
            const previous = recent.at(-1);
            if (row.host && previous?.host === row.host) cost += 22;
            if (row.brand && recent.slice(-4).some(p => p.brand === row.brand)) cost += 27;
            if (row.host && recent.filter(p => p.host === row.host).length >= 2) cost += 26;
            if (lead && row.regions.some(area => concentrated.includes(area))) cost += 12;
            let crowding = 0;
            for (const area of row.regions) {
                const seen = recent.filter(p => p.regions.includes(area));
                const limit = area === 'CN' && lane === 'product' ? 4 : 2;
                const saturated = opening && opening.filter(p => p.regions.includes(area)).length >= 4;
                const repeat = saturated ? 9 : previous?.regions.includes(area) ? 21 :
                    recent.slice(-3).some(p => p.regions.includes(area)) ? 11 : 0;
                crowding = Math.max(crowding, repeat + (seen.length >= limit ? 35 : seen.length * 2));
            }
            cost += crowding;
            if (cost < lowest) { lowest = cost; chosen = index; }
        }
        const [entry] = pending.splice(chosen, 1);
        result.push(entry.item);
        recent.push(entry);
        if (recent.length > 9) recent.shift();
    }
    return result.concat(pending.map(p => p.item), sorted.slice(cursor));
}
