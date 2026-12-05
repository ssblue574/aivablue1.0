import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { RuntimeProductDetail } from './ProductsView';
import { findDetailCard, type EditorialRuntime, type RuntimeCard } from '../data/editorialRuntime';

// 经典回顾的卡片没有价格、没有市场、图是站内示意图；点「看档案」必须能读到四章正文与规格
const classic: RuntimeCard = {
    id: 'milestone_1972_0',
    name: 'HP-35',
    gist: '首款科学口袋计算器，把计算尺从工程师桌上请了下来',
    channel: 'intel',
    kind: 'classic',
    category: '计算器',
    source: 'HP 官方历史资料',
    sourceUrl: 'https://example.com/hp-35',
    occurredAt: '1972',
    image: '/images/card-illustrations/computing.svg',
    imageStatus: 'fallback',
    market: null,
    price: null,
    state: null,
    risk: '未核实',
    gap: '首年产量与地区价差未核',
    specs: [
        { label: '发布年份', value: '1972' },
        { label: '键数', value: '35 键' },
        { label: '显示', value: 'LED' },
        { label: '逻辑', value: 'RPN' },
    ],
    story: {
        brandLine: 'HP 掌上计算器第一条产品线',
        opening: '1972 年之前，工程师算一个超越函数要翻表、拉尺、再手算校验。',
        chapters: [1, 2, 3, 4].map(n => ({
            kicker: `0${n}｜小节`,
            title: `第 ${n} 章标题`,
            body: `第 ${n} 章正文，交代这件事的因果与边界。`,
            facts: [
                { label: '事实', value: `值 ${n}A` },
                { label: '来源', value: `来源 ${n}B` },
            ],
        })),
    },
};

const renderDetail = (card: RuntimeCard) => render(
    <MemoryRouter initialEntries={[`/products/${card.id}`]}>
        <RuntimeProductDetail card={card} catalog={[card]} />
    </MemoryRouter>,
);

describe('经典回顾详情', () => {
    it('点开能读到四章正文、规格与来源，不出现价格类产品字段', () => {
        renderDetail(classic);

        expect(screen.getByRole('heading', { level: 1, name: 'HP-35' })).toBeTruthy();
        for (const n of [1, 2, 3, 4]) {
            expect(screen.getByRole('heading', { level: 2, name: `第 ${n} 章标题` })).toBeTruthy();
            expect(screen.getByText(`第 ${n} 章正文，交代这件事的因果与边界。`)).toBeTruthy();
        }
        expect(screen.getByRole('heading', { level: 2, name: '规格' })).toBeTruthy();
        expect(screen.getByText('35 键')).toBeTruthy();
        expect(screen.getByText(/记录日期 1972/)).toBeTruthy();
        expect(screen.getByText('示意图')).toBeTruthy();
        expect(screen.getByText(/规格出处/)).toBeTruthy();

        expect(screen.queryByText('价格')).toBeNull();
        expect(screen.queryByText('状态')).toBeNull();
        expect(screen.queryByText('市场')).toBeNull();
        expect(screen.queryByText('同类可对比')).toBeNull();
        expect(screen.queryByText('购买渠道')).toBeNull();
    });

    it('返回入口指向经典回顾而不是发现新品', () => {
        renderDetail(classic);
        const back = screen.getByText('返回经典回顾').closest('a');
        expect(back?.getAttribute('href')).toBe('/');
        expect(screen.queryByText('返回发现新品')).toBeNull();
    });

    it('普通产品卡仍然走原来的产品详情', () => {
        const product: RuntimeCard = {
            ...classic, id: 'some-product', name: '普通产品', kind: 'product', channel: 'intel',
            price: { value: 1999, currency: 'CNY', type: '参考价' }, state: '在售',
        };
        renderDetail(product);
        expect(screen.getByText('价格')).toBeTruthy();
        expect(screen.queryByText('返回经典回顾')).toBeNull();
    });
});

describe('详情页取卡', () => {
    const runtime = { cards: [{ ...classic, id: 'classic-in-cards' }], articles: [], classics: [{ ...classic, id: 'classic-only-in-classics' }] } as unknown as EditorialRuntime;

    it('经典回顾在 cards 里也能打开', () => {
        expect(findDetailCard(runtime, 'classic-in-cards')?.id).toBe('classic-in-cards');
    });

    it('只在 classics 数组里的经典回顾也能打开', () => {
        expect(findDetailCard(runtime, 'classic-only-in-classics')?.id).toBe('classic-only-in-classics');
    });

    it('还没补正文也没补规格的经典回顾不开新页，维持旧版', () => {
        const bare = { cards: [{ ...classic, id: 'bare-classic', story: undefined, specs: undefined }], articles: [], classics: [] } as unknown as EditorialRuntime;
        expect(findDetailCard(bare, 'bare-classic')).toBeUndefined();
    });

    it('只补了规格的经典回顾也能打开', () => {
        const specsOnly = { cards: [{ ...classic, id: 'specs-only', story: undefined }], articles: [], classics: [] } as unknown as EditorialRuntime;
        expect(findDetailCard(specsOnly, 'specs-only')?.id).toBe('specs-only');
    });

    it('查不到的 id 与未加载时安全返回 undefined', () => {
        expect(findDetailCard(runtime, 'missing')).toBeUndefined();
        expect(findDetailCard(undefined, 'classic-in-cards')).toBeUndefined();
        expect(findDetailCard(runtime, undefined)).toBeUndefined();
    });
});
