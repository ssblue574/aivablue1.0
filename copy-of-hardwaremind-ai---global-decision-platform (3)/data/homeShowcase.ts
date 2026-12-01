import { Product } from './types';

/** 旧版首页横条的选品映射。正式首页由 editorial-runtime.json 渲染。 */
export const HOME_SHOWCASE_COUNT = 5;

/** 按顺序优先展示；找不到 ID 时自动用目录里最新的产品补齐 */
export const HOME_SHOWCASE_PRODUCT_IDS: readonly string[] = [
    'p_limitless_pendant',
    'p_friend_necklace',
    'p_brilliant_frame',
    'p_rabbit_r1',
    'p_rewind_pendant',
];

/**
 * 从已加载的产品目录中解析首页展示列表（置顶 ID + 时间排序兜底）。
 */
export function resolveHomeShowcaseProducts(
    sortedCatalog: Product[],
    fallbackPool: Product[]
): Product[] {
    const mapById = new Map(
        [...sortedCatalog, ...fallbackPool].map(p => [p.id, p])
    );

    const pinned = HOME_SHOWCASE_PRODUCT_IDS
        .map(id => mapById.get(id))
        .filter((p): p is Product => Boolean(p));

    const pool =
        sortedCatalog.length >= HOME_SHOWCASE_COUNT ? sortedCatalog : fallbackPool;

    const deduped = [...pinned, ...pool].filter(
        (p, idx, arr) => p && arr.findIndex(x => x?.id === p.id) === idx
    );

    return deduped.slice(0, HOME_SHOWCASE_COUNT);
}
