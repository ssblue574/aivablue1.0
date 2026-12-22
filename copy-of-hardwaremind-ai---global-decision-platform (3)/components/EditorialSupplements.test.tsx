import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHash, webcrypto } from 'node:crypto';
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '../ThemeContext';
import { useEditorialRuntime } from '../hooks/useEditorialRuntime';
import { type EditorialRuntime, type RuntimeArticle, type RuntimeCard } from '../data/editorialRuntime';
import { beijingDate, withArchive, withSupplements } from '../data/editorialSupplements';
import { toDiscoveryProduct } from '../data/discoveryCatalog';
import { RuntimeProductDetail } from './ProductsView';
import { NewsDetailView } from './NewsDetailView';
import { KeynoteView } from './KeynoteView';
import { LaunchVideo } from './LaunchVideo';

const today = beijingDate();
const card: RuntimeCard = {
    id: 'sample', kind: 'product', name: '示例打印机', channel: 'intel', brand: 'Maker', category: '工具',
    price: { currency: 'JPY', value: 8100, type: '日本售价' }, market: '日本', source: '日本代理商',
    sourceUrl: 'https://example.org/release', state: '在售', occurredAt: today, image: '', imageStatus: 'fallback',
    risk: '', gap: '', gist: '示例', channels: [{ name: '原商店', url: 'https://example.org/japan' }],
};
const chinaPrice = { currency: 'CNY' as const, value: 510, sourceUrl: 'https://example.org/price', checkedOn: today };
const purchase = { name: '品牌店', url: 'https://example.org/shop', market: '中国大陆' };
const video = { title: '示例发布会', url: 'https://example.org/event.mp4', source: '品牌方', occurredAt: today };
const news: RuntimeArticle = {
    id: 'news', kind: 'flash', channel: 'intel', source: '媒体', sourceUrl: 'https://example.org/news', image: '',
    imageStatus: 'fallback', occurredAt: today, displayDate: today,
    locales: { zh: { title: '图文报道', lead: '导语', body: [{ kind: 'paragraph', text: '原稿仍可查阅' }], insight: '' } },
};
const runtime: EditorialRuntime = { cards: [card], classics: [], articles: [news] };

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function archiveFor(item: RuntimeCard, fields: Record<string, string>) {
    const digest = (x: unknown) => createHash('sha256').update(JSON.stringify(x)).digest('hex');
    const proof = { channel: item.kind, name: item.name, sourceUrl: item.sourceUrl, market: item.market,
        price: item.price, image: item.image, filePage: 'https://commons.wikimedia.org/wiki/File:Example.jpg',
        archiveSha256: 'a'.repeat(64), targetSha256: digest(item), fieldsSha256: digest(fields) };
    return { version: 1, items: { [item.id]: fields }, proofs: { [item.id]: proof } };
}

describe('历史卡片原稿补缺', () => {
    it('原有品牌与价格保留，型号和原标价出处与大陆价格分开显示', async () => {
        vi.stubGlobal('crypto', webcrypto);
        const priceSourceUrl = 'https://example.org/old';
        const archive = archiveFor(card, { brand: 'Override', model: 'MK-21', priceSourceUrl, gist: '改写' });
        const restored = await withArchive(runtime, archive);
        const result = withSupplements(restored, { version: 1, items: { [card.id]: { chinaPrice } } }).cards[0];
        expect(result).toMatchObject({ ...card, model: 'MK-21', priceSourceUrl, chinaPrice });
        expect(card.model).toBeUndefined();
        render(<MemoryRouter><RuntimeProductDetail card={result} catalog={[result]} /></MemoryRouter>);
        expect(screen.getByText('MK-21')).toBeTruthy();
        expect(screen.getByText(/原稿标价出处/).closest('a')?.href).toBe(priceSourceUrl);
        expect(screen.getByText(/大陆价格出处/).closest('a')?.href).toBe(chinaPrice.sourceUrl);
    });

    it('同一 ID 的原文变动、补缺值被改写或浏览器无法验证摘要时不补录', async () => {
        vi.stubGlobal('crypto', webcrypto);
        const archive = archiveFor(card, { model: 'M1' });
        const changed = { ...runtime, cards: [{ ...card, gist: '新原文' }] };
        expect(await withArchive(changed, archive)).toEqual(changed);
        archive.items[card.id].model = 'M2';
        expect(await withArchive(runtime, archive)).toEqual(runtime);
        vi.stubGlobal('crypto', undefined);
        expect(await withArchive(runtime, archiveFor(card, { model: 'M1' }))).toBe(runtime);
    });

    it('精选的两份副本同时补入图权，不复用到其他图片或资讯', async () => {
        vi.stubGlobal('crypto', webcrypto);
        const classic: RuntimeCard = { ...card, kind: 'classic', imageStatus: 'real', image: '/images/cards/sample.webp' };
        const fields = { imageCredit: 'J. Example', imageLicenseUrl: 'https://creativecommons.org/licenses/by/4.0/' };
        const archive = archiveFor(classic, fields);
        const data = { ...runtime, cards: [classic], classics: [{ ...classic }] };
        const restored = await withArchive(data, archive);
        expect(restored.cards[0]).toMatchObject(fields);
        expect(restored.classics).toEqual(restored.cards);
        expect(restored.articles).toBe(data.articles);
        archive.proofs[classic.id].image = '/images/another.webp';
        expect(await withArchive(data, archive)).toEqual(data);
    });
});

describe('补充资料与原稿隔离', () => {
    it('补充文件 404 时正常加载原稿，保留未覆盖的原始售价和渠道', async () => {
        const fetch = vi.fn(async (path: string) => path === '/editorial-runtime.json'
            ? Response.json(runtime) : new Response('Not Found', { status: 404 }));
        vi.stubGlobal('fetch', fetch);
        const { result } = renderHook(() => useEditorialRuntime(true));
        await waitFor(() => expect(result.current.runtime?.cards[0].id).toBe(card.id));
        expect(fetch).toHaveBeenCalledWith('/editorial-supplements.json', expect.anything());
        expect(fetch).toHaveBeenCalledWith('/editorial-archive.json', expect.anything());
        expect(result.current.error).toBe(false);
        expect(result.current.runtime?.cards[0].price).toEqual(card.price);
        expect(result.current.runtime?.cards[0].channels).toEqual(card.channels);
    });

    it.each(['首发价', '建议零售价', '在售价'])('保留中国大陆%s口径和价格日期', type => {
        const priced = { ...card, chinaPrice: { ...chinaPrice, type } };
        expect(toDiscoveryProduct(priced).editorialFacts?.price?.type).toBe('中国大陆' + type);
        render(<MemoryRouter><RuntimeProductDetail card={priced} catalog={[priced]} /></MemoryRouter>);
        expect(screen.getByText('中国大陆' + type)).toBeTruthy();
        expect(screen.getByText(/大陆价格出处/).textContent).toContain(today);
        expect(screen.getByText(/实际成交价以商家结算页为准/)).toBeTruthy();
    });

    it('保留国外标价和原渠道，大陆实价优先，去重后的购买渠道放在最下方', () => {
        const merged = withSupplements(runtime, { version: 1, items: {
            sample: { chinaPrice, purchaseLinks: [purchase, purchase, { ...purchase, url: 'javascript:alert(1)' }], name: '改名' },
        } });
        const result = merged.cards[0];
        expect(toDiscoveryProduct(result)).toMatchObject({ brand: 'Maker', name: card.name, editorialFacts: { price: { value: 510 } } });
        expect(result.price).toEqual(card.price);
        expect(card.chinaPrice).toBeUndefined();
        render(<MemoryRouter><RuntimeProductDetail card={result} catalog={[result]} /></MemoryRouter>);
        expect(screen.getByText('510 元').getAttribute('translate')).toBe('no');
        expect(screen.getByText(/8,100 日元/).getAttribute('translate')).toBe('no');
        expect(screen.getByText(/大陆价格出处/).closest('a')?.href).toBe(chinaPrice.sourceUrl);
        const last = document.querySelector('article')?.lastElementChild;
        expect(Array.from(last!.querySelectorAll('a')).map(a => a.href)).toEqual([purchase.url, 'https://example.org/japan']);
    });

    it('缺证、错币种、无效日期、未来价格和不安全链接不覆盖原价', () => {
        for (const wrong of [{ sourceUrl: '' }, { value: 0 }, { currency: 'JPY' }, { checkedOn: '2022-02-31' },
            { sourceUrl: 'https://name@host.com' }, { checkedOn: '2999-01-01' }]) {
            const merged = withSupplements(runtime, { version: 1, items: { sample: { chinaPrice: { ...chinaPrice, ...wrong } } } });
            expect(toDiscoveryProduct(merged.cards[0]).editorialFacts?.price).toEqual(card.price);
        }
        const direct = { ...runtime, cards: [{ ...card, chinaPrice, purchaseLinks: [purchase] }] };
        expect(withSupplements(direct, null).cards[0].purchaseLinks).toEqual([purchase]);
        expect(withSupplements(runtime, { version: 2, items: { sample: { chinaPrice } } }).cards[0].chinaPrice).toBeUndefined();
    });

    it('视频区显示官方独立发布会和已核快讯，过往普通图文仅保留在历史内', () => {
        const external = { ...video, title: '独立发布', url: 'https://example.org/watch', summary: '新品揭幕', sourceUrl: 'https://example.org/info' };
        const merged = withSupplements({ ...runtime, articles: [news, { ...news, id: 'old' }] }, {
            version: 1, items: { news: { video } }, standaloneVideos: [
                external, { ...external, occurredAt: '2999-01-01', url: 'https://example.org/future' },
                { ...external, sourceUrl: '', url: 'https://example.org/unsourced' },
            ],
        });
        expect(merged.standaloneVideos).toHaveLength(1);
        render(<MemoryRouter><ThemeProvider><KeynoteView keynotes={[]} t={() => 'zh-CN'}
            articles={merged.articles} standaloneVideos={merged.standaloneVideos} /></ThemeProvider></MemoryRouter>);
        expect(screen.getByText('独立发布')).toBeTruthy();
        expect(document.querySelector('video,iframe')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: '播放 独立发布' }));
        expect(screen.getByText('暂无站内视频')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: '关闭播放器' }));
        fireEvent.click(screen.getByRole('button', { name: '播放 示例发布会' }));
        expect(screen.getByText('阅读快讯').getAttribute('href')).toBe('/news/news');
        expect(screen.queryByText(/前往原站观看/)).toBeNull();
        expect(document.querySelector('video')?.src).toBe(video.url);
        fireEvent.click(screen.getByRole('button', { name: '关闭播放器' }));
        expect(document.querySelector('video,iframe,dialog')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: '视频' }));
        expect(document.querySelector('details')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: '图文' }));
        expect(screen.queryByText('独立发布')).toBeNull();
        expect(document.querySelector('details a')?.getAttribute('href')).toBe('/news/old');
        expect(document.querySelector('details')?.open).toBe(false);
    });

    it('站内详情可播放，普通网页不会作为 MP4 或任意 iframe 嵌入', () => {
        const articles = [{ ...news, video }];
        render(<MemoryRouter initialEntries={['/news/news']}><Routes><Route path="/news/:id"
            element={<NewsDetailView runtime={{ ...runtime, articles }} error={false} />} /></Routes></MemoryRouter>);
        expect(document.querySelector('video')?.src).toBe(video.url);
        expect(screen.getByText('原稿仍可查阅')).toBeTruthy();
        cleanup();
        const { rerender } = render(<LaunchVideo video={{ ...video, url: 'https://example.org/watch' }} />);
        expect(document.querySelector('video,iframe')).toBeNull();
        rerender(<LaunchVideo video={{ ...video, url: 'https://youtu.be/abcdefghijk' }} />);
        fireEvent.click(screen.getByRole('button'));
        expect(document.querySelector('iframe')?.src).toContain('https://www.youtube-nocookie.com/embed/abcdefghijk');
    });

    it('同一场发布会可以在站内切换片段，下载链接跟随选中片段，失败后可重试', () => {
        const demo = { ...video, url: 'https://yang-yizhe.github.io/OpenDive/' };
        const { rerender } = render(<LaunchVideo video={demo} />);
        const player = () => document.querySelector('video')!;
        expect(player().getAttribute('src')).toBe('/videos/launch/opendive-2048.mp4');
        expect(player().preload).toBe('none');
        expect(player().autoplay).toBe(false);
        expect(screen.getAllByRole('button', { pressed: false })).toHaveLength(3);
        fireEvent.click(screen.getByRole('button', { name: /删除前确认/ }));
        expect(player().getAttribute('src')).toBe('/videos/launch/opendive-confirm.mp4');
        expect(player().autoplay).toBe(true);
        expect(document.querySelector<HTMLAnchorElement>('a[download]')?.href).toBe(player().src);
        expect(document.querySelector('a[target="_blank"],iframe')).toBeNull();
        fireEvent.error(player());
        fireEvent.click(screen.getByRole('button', { name: '重新播放' }));
        expect(player().getAttribute('src')).toBe('/videos/launch/opendive-confirm.mp4');
        rerender(<LaunchVideo video={{ ...video, url: 'https://saadkamal.github.io/opensky/' }} />);
        expect(player().getAttribute('src')).toBe('/videos/launch/opensky-shopping.mp4');
        expect(player().querySelector('track')?.getAttribute('src')).toBe('/videos/launch/opensky-shopping.vtt');
    });

    it('仅已核实的官方回放页在点击后加载对应播放器', () => {
        const url = 'https://www.nvidia.cn/gtc/dc/spotlight-sessions/';
        const { rerender } = render(<LaunchVideo video={{ ...video, url }} />);
        expect(document.querySelector('iframe')).toBeNull();
        fireEvent.click(screen.getByRole('button'));
        expect(document.querySelector('iframe')?.src).toContain('https://live.nvidia.cn/common/player.html?');
        rerender(<LaunchVideo video={{ ...video, url: url + '?redirect=other' }} />);
        expect(document.querySelector('iframe, video, button')).toBeNull();
    });

    it('初创详情直接显示结构化事实和待核缺口', () => {
        const startup: RuntimeArticle = { ...news, kind: undefined, channel: 'startup', founded: '2019 年',
            location: '杭州', customerType: '小型制造商', stage: '试点', gap: '尚无销量资料' };
        render(<MemoryRouter initialEntries={['/news/news']}><Routes><Route path="/news/:id"
            element={<NewsDetailView runtime={{ ...runtime, articles: [startup] }} error={false} />} /></Routes></MemoryRouter>);
        for (const fact of ['杭州', '小型制造商', '试点', '尚无销量资料']) expect(screen.getByText(fact)).toBeTruthy();
        expect(screen.getAllByText('2019 年').length).toBeGreaterThan(0);
    });
});
