// 从仓库根目录运行；应用现有的 Playwright 依赖位于该子目录。
// AIVA_VERIFY_IDS=id1,id2 "copy-of-hardwaremind-ai---global-decision-platform (3)/node_modules/.bin/playwright" test e2e/verify-content.spec.ts
// 先启动应用的 Vite preview (http://localhost:4173)。已知 ID 自动查库，
// 未入库页面可通过 product:id、classic:id、flash:id、intel:id 或 startup:id 指定路由类型。
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const root = resolve(__dirname, '..');
const app = resolve(root, 'copy-of-hardwaremind-ai---global-decision-platform (3)');
const { test, expect } = createRequire(resolve(app, 'package.json'))('@playwright/test') as typeof import('@playwright/test');

type Kind = 'product' | 'classic' | 'flash' | 'intel' | 'startup';
const kinds = new Set<string>(['product', 'classic', 'flash', 'intel', 'startup']);
const viewports = [{ width: 390, height: 844 }, { width: 1440, height: 900 }];
// 正文字数下限按内容类别：与合并器门槛对齐（情报 700 字 markdown ≈ 渲染后 600 字）
const minimums: Record<Kind, number> = { product: 600, classic: 600, flash: 150, intel: 600, startup: 300 };
const paths = { product: 'products', classic: 'products', flash: 'news', intel: 'news', startup: 'news' } as const;
const date = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
const input = [...new Set((process.env.AIVA_VERIFY_IDS ?? '').split(/[,\s]+/).filter(Boolean))];
const origin = 'http://localhost:4173';
const runtime = JSON.parse(readFileSync(resolve(app, 'public/editorial-runtime.json'), 'utf8')) as {
    articles: Array<{ id: string; channel: string; kind?: string; imageStatus?: string }>;
    cards: Array<{ id: string; kind?: string; imageStatus?: string }>;
    classics: Array<{ id: string; imageStatus?: string }>;
};
const hasExecutable = process.env.AIVA_VERIFY_CHROMIUM;
if (hasExecutable) test.use({ launchOptions: { executablePath: hasExecutable } });

function getCandidate(raw: string) {
    const separator = raw.indexOf(':');
    const explicit = separator < 0 ? '' : raw.slice(0, separator);
    const id = separator < 0 ? raw : raw.slice(separator + 1);
    if (!/^[a-z0-9][a-z0-9_-]*$/i.test(id) || (explicit && !kinds.has(explicit))) {
        throw new Error(`不支持的验收输入：${raw}；请用 ID 或 kind:ID`);
    }
    const article = runtime.articles.find(record => record.id === id);
    const classic = runtime.classics.find(record => record.id === id);
    const card = runtime.cards.find(record => record.id === id);
    const kind: Kind | undefined = explicit ? explicit as Kind
        : article?.kind === 'flash' ? 'flash'
        : article?.channel === 'intel' || article?.channel === 'startup' ? article.channel
        : classic || card?.kind === 'classic' ? 'classic' : card ? 'product' : undefined;
    const imageStatus = kind === 'classic' ? (classic ?? card)?.imageStatus
        : kind === 'product' ? card?.imageStatus : article?.imageStatus;
    return { id, kind, imageStatus };
}

if (!input.length) test('需要指定待验收的 ID', () => {
    throw new Error('请设置 AIVA_VERIFY_IDS，例如 AIVA_VERIFY_IDS=product:example,flash:event');
});

for (const item of input) {
    const { id, kind, imageStatus } = getCandidate(item);
    for (const viewport of viewports) {
        test(`${id} @ ${viewport.width}×${viewport.height}`, async ({ page }) => {
            test.setTimeout(55_000);
            const label = `${id} / ${viewport.width}×${viewport.height}`;
            function check(name: string, pass: boolean, actual: unknown) {
                expect.soft(pass, `${label} / ${name} / 实际值: ${JSON.stringify(actual)}`).toBe(true);
            }
            await page.setViewportSize(viewport);
            await page.emulateMedia({ reducedMotion: 'reduce' });
            await page.addInitScript(() => { localStorage.setItem('aiva_onboarding_seen', '1'); });
            const shot = resolve(root, 'artifacts', 'verify', date, `${id}-${viewport.width}.png`);
            try {
                if (!kind) {
                    check('匹配详情类型（可输入 kind:ID）', false, '运行库没有此 ID');
                    return;
                }
                const isArticle = kind === 'flash' || kind === 'intel' || kind === 'startup';
                const expectedPath = `/${paths[kind]}/${encodeURIComponent(id)}`;
                try {
                    const response = await page.goto(origin + expectedPath, { waitUntil: 'domcontentloaded', timeout: 18_000 });
                    check('页面 HTTP 200', response?.status() === 200, response?.status() ?? null);
                    check('详情路径', new URL(page.url()).pathname === expectedPath, page.url());
                } catch (error) {
                    check('打开页面', false, String(error));
                    return;
                }
                const detail = page.locator(isArticle ? 'article[data-news-layout]' : 'article[data-product-layout]');
                try { await detail.waitFor({ state: 'visible', timeout: 8_000 }); } catch { /* legacy or missing page: report assertions below */ }
                const paragraphs = page.locator(isArticle ? 'article[data-news-layout] .detail-story > p' : 'article[data-product-layout] .story-chapters .story-body');
                const body = (await paragraphs.filter({ visible: true }).allTextContents()).join('').replace(/\s/gu, '');
                const chars = Array.from(body).length;
                const minimum = minimums[kind];
                check('正文节点可见且非空', chars > 0, chars);
                check(`正文字数 ≥ ${minimum}`, chars >= minimum, chars);
                const scroll = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, viewport: window.innerWidth }));
                check('无横向溢出', scroll.scrollWidth <= viewport.width + 1 && scroll.viewport === viewport.width, scroll);
                const image = page.locator(isArticle ? 'article[data-news-layout] img.detail-cover' : 'article[data-product-layout] .story-shot > img').first();
                let pic: { width: number; url: string; visible: boolean } | null = null;
                if (await image.count()) {
                    try {
                        await image.scrollIntoViewIfNeeded({ timeout: 2_000 });
                        await image.evaluate(el => Promise.race([
                            (el as HTMLImageElement).decode(), new Promise(resolve => setTimeout(resolve, 2_000)),
                        ]), undefined, { timeout: 2_500 });
                    } catch { /* report the actual zero width instead of a generic timeout */ }
                    if (await image.count()) {
                        try {
                            pic = await image.evaluate(el => {
                                const node = el as HTMLImageElement;
                                return { width: node.naturalWidth, url: node.currentSrc || node.src, visible: !!node.getClientRects().length && getComputedStyle(node).visibility === 'visible' };
                            }, undefined, { timeout: 800 });
                        } catch { /* page replaced an invalid image while decoding */ }
                    }
                }
                const fallback = imageStatus === 'fallback' || !!(await page.locator('article[data-product-layout] .story-shot-label:visible').count())
                    || !!pic && /(?:\/generic\.svg$|\/card-illustrations\/)/i.test(new URL(pic.url, origin).pathname);
                check('主图真实加载且不是示意图或 generic.svg', !!pic && pic.width > 0 && pic.visible && !fallback, { ...pic, imageStatus, fallback });
            } finally {
                mkdirSync(resolve(shot, '..'), { recursive: true });
                try { await page.screenshot({ path: shot, fullPage: true, timeout: 12_000 }); }
                catch (error) { check('保存全页截图', false, String(error)); }
            }
        });
    }
}
