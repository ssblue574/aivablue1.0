import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '../ThemeContext';
import type { RuntimeArticle, RuntimeCard } from '../data/editorialRuntime';
import { toDiscoveryProduct } from '../data/discoveryCatalog';
import { brandRegion, exposure, globalOrder, placeLabel } from '../data/editorialMix.mjs';
import { ProductsView } from './ProductsView';
import { HomeView } from './HomeView';

vi.mock('./LegacyHomeHero', () => ({ LegacyHomeHero: () => null }));
vi.mock('./IntroAnimation', () => ({ IntroAnimation: () => null }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const recent = (days: number) => new Date(Date.now() - (days + 1) * 86400000).toISOString().slice(0, 10);
function card(id: string, market: string, brandCountry: string, days = 0): RuntimeCard {
    return {
        id, name: '设备 ' + id, brand: '厂商 ' + id, source: '官方', category: '智能家居',
        smartFeature: '传感器', kind: 'product', channel: 'intel', state: '在售', gist: '示例说明',
        sourceUrl: 'https://brand.example.org/item/' + id, market, brandCountry, brandOriginUrl: 'https://brand.example.org/about',
        occurredAt: recent(days), marketDate: { field: 'announcedDate', sourceUrl: 'https://brand.example.org/launch', value: recent(days) },
        image: '/images/cards/' + id + '.webp', imageStatus: 'real', price: { value: 500, type: '售价', currency: 'JPY' },
        risk: '', gap: ''
    };
}
function story(id: string, location: string, domain: string, channel: 'intel' | 'startup'): RuntimeArticle {
    return {
        id, channel, kind: channel === 'intel' ? 'headline' : undefined, source: domain, sourceUrl: 'https://' + domain + '/press/' + id,
        occurredAt: recent(0), displayDate: recent(0), image: '/images/cards/' + id + '.webp', imageStatus: 'real', location,
        locales: { zh: { title: '稿件 ' + id, lead: '导语', body: [], insight: '' } },
    };
}
describe('默认推荐与显式排序', () => {
    it('中国品牌的日本销售页同时标清两地，缺归属证据不猜品牌国', () => {
        const chinese = card('one', '日本', 'CN');
        expect(toDiscoveryProduct(chinese).country).toBe('CN');
        expect(placeLabel(brandRegion(chinese), chinese.market)).toBe('中国品牌 · 日本市场');
        const unknown = { ...chinese, brandOriginUrl: undefined };
        expect(toDiscoveryProduct(unknown).country).toBeUndefined();
        expect(placeLabel(brandRegion(unknown), unknown.market)).toBe('日本市场');
        expect(exposure(story('two', '德国柏林，落地日本', 'prtimes.jp', 'startup'), 'startup'))
            .toMatchObject({ subject: 'DE', sourceRegion: 'JP' });
    });
    it('实际产品列表按综合顺序选焦点，可切回按真实发布时间排序', () => {
        const cards = [card('cn', '中国大陆', 'CN', 1), card('jp', '日本', 'CN', 0), card('us', '美国', 'US', 2)];
        render(<MemoryRouter><ThemeProvider><ProductsView products={cards.map(toDiscoveryProduct)}
            categories={['全部']} activeCategory="全部" t={k => k} selectedProducts={[]} isSearching={false} lang="zh"
            setActiveCategory={vi.fn()} handleSearch={vi.fn()} setSearchQuery={vi.fn()} searchQuery=""
            toggleSelection={vi.fn()} onViewProduct={vi.fn()} /></ThemeProvider></MemoryRouter>);
        expect(screen.getByRole('heading', { level: 2, name: '设备 cn' })).toBeTruthy();
        expect(screen.getAllByText('中国品牌 · 日本市场').length).toBeGreaterThan(0);
        fireEvent.click(screen.getByText('全球推荐'));
        fireEvent.click(screen.getByText('最新发布'));
        expect(screen.getByRole('heading', { level: 2, name: '设备 jp' })).toBeTruthy();
    });
    it('两栏独立切换时间顺序，手机前三张和桌面推荐均分散，展开保留所有条目', () => {
        const topics = [['日本东京','prtimes.jp'],['日本东京','news.co.jp'],['日本大阪','example.jp'],
            ['日本东京','prtimes.jp'],['德国柏林','brand.de'],['巴西圣保罗','brand.com.br'],
            ['韩国首尔','example.kr'],['中国上海','brand.cn'],['澳大利亚','brand.com.au']];
        const rows = (channel: 'startup' | 'intel') => topics.map(([where, host], i) => story(channel+i,where,host,channel));
        const articles = [...rows('startup'), ...rows('intel')];
        const { container } = render(<MemoryRouter><HomeView error={false} t={k => k} runtime={{ cards: [], classics: [], articles }} /></MemoryRouter>);
        const view = (lane: string) => container.querySelector<HTMLElement>('[data-home-section="'+lane+'"]')!;
        const ids = (lane: string) => [...view(lane).querySelectorAll('[data-card-id]')].map(el => el.getAttribute('data-card-id'));
        for (const lane of ['startup','intel']) {
            expect(ids(lane)).toHaveLength(7);
            expect(ids(lane).slice(0,3).filter(x => /[0-3]$/.test(x || ''))).toHaveLength(1);
            expect(ids(lane).filter(x => /[0-3]$/.test(x || '')).length).toBeLessThanOrEqual(2);
        }
        const headlines = ids('intel');
        fireEvent.click(within(view('startup')).getByText('按时间'));
        expect(ids('startup').slice(0,3)).toEqual(['startup0','startup1','startup2']);
        expect(ids('intel')).toEqual(headlines);
        fireEvent.click(view('startup').querySelector('button[aria-expanded]')!);
        expect(new Set(ids('startup'))).toEqual(new Set(rows('startup').map(x => x.id)));
    });
    it('旧库存不顶掉新稿，重复来源只调整顺序，合格海外产品一个不减', () => {
        const data = Object.freeze(Array.from({length: 70}, (_, i) => card('x'+i, i < 12 ? '日本' : '美国', i < 12 ? 'JP' : 'US', i < 12 ? 0 : 60)));
        const ranked = globalOrder(data, 'product');
        expect(ranked.slice(0,12)).toEqual(data.slice(0,12));
        expect(ranked).toEqual(globalOrder(data, 'product'));
        expect(ranked).toHaveLength(data.length);
        expect(new Set(ranked)).toEqual(new Set(data));
    });
});
