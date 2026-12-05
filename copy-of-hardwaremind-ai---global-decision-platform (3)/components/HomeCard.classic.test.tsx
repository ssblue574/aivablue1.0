import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HomeCard, type HomeItem } from './HomeCard';
import type { RuntimeCard } from '../data/editorialRuntime';

const base: RuntimeCard = {
    id: 'milestone_1972_0',
    name: 'HP-35',
    gist: '首款科学口袋计算器',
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
    gap: '首年产量未核',
};

const item = (card: RuntimeCard): HomeItem => ({
    id: card.id, section: 'classic', title: card.name, desc: card.gist,
    badge: card.occurredAt ?? '日期待核', category: card.category ?? '经典回顾',
    brand: card.source ?? '来源待核', image: card.image, imageStatus: card.imageStatus, card,
});

const renderCard = (card: RuntimeCard) => render(
    <MemoryRouter>
        <HomeCard item={item(card)} variant="compact" />
    </MemoryRouter>,
);

const detailLink = (container: HTMLElement) => container.querySelector('a[href^="/products/"]');

describe('首页经典回顾入口', () => {
    it('已有正文的经典回顾，看档案直接进详情页', () => {
        const ready: RuntimeCard = {
            ...base,
            story: {
                brandLine: 'HP 掌上计算器产品线',
                opening: '开场',
                chapters: [1, 2, 3, 4].map(n => ({
                    kicker: `0${n}`, title: `第 ${n} 章`, body: '正文',
                    facts: [{ label: '事实', value: '值' }, { label: '来源', value: '源' }],
                })),
            },
        };
        const { container } = renderCard(ready);
        const link = detailLink(container);
        expect(link).toBeTruthy();
        expect(link?.getAttribute('href')).toBe('/products/milestone_1972_0');
        expect(screen.getByLabelText('看档案：HP-35').tagName).toBe('A');
    });

    it('只补了规格的经典回顾同样进详情页', () => {
        const specsOnly: RuntimeCard = { ...base, specs: [{ label: '年份', value: '1972' }] };
        const { container } = renderCard(specsOnly);
        expect(detailLink(container)?.getAttribute('href')).toBe('/products/milestone_1972_0');
    });

    it('还没补内容的经典回顾保持原样，原地展开旧信息、不跳转', () => {
        const { container } = renderCard(base);
        expect(detailLink(container)).toBeNull();
        const trigger = screen.getByLabelText('看档案：HP-35');
        expect(trigger.tagName).toBe('BUTTON');
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
    });
});
