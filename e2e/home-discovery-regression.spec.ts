// Start Vite preview, then use AIVA_REGRESSION_BASE_URL and AIVA_VERIFY_CHROMIUM as needed.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const app = resolve(__dirname, '..', 'copy-of-hardwaremind-ai---global-decision-platform (3)');
const { test, expect } = createRequire(resolve(app, 'package.json'))('@playwright/test') as typeof import('@playwright/test');
const base = process.env.AIVA_REGRESSION_BASE_URL || 'http://localhost:4173';
const executable = process.env.AIVA_VERIFY_CHROMIUM;
if (executable) test.use({ launchOptions: { executablePath: executable } });

for (const width of [1440, 1180, 900, 768, 390]) {
    test.describe('home and discovery at ' + width + 'px', () => {
        test.use({ viewport: { width, height: 900 }, reducedMotion: 'reduce', locale: 'zh-CN', hasTouch: width < 500 });
        test.beforeEach(async ({ page }) => {
            const tailwind = process.env.AIVA_TEST_TAILWIND_SCRIPT;
            if (tailwind) {
                await page.route('https://cdn.tailwindcss.com/', route => route.fulfill({ path: tailwind, contentType: 'text/javascript' }));
                await page.route(/^https:\/\/(fonts\.(googleapis|gstatic)\.com|unpkg\.com)\//, route => route.abort());
            }
            await page.addInitScript(() => {
                localStorage.setItem('aiva_first_visit_completed', 'true');
                localStorage.setItem('aiva_intro_scan_v2', '1');
                localStorage.setItem('aiva_onboarding_seen', '1');
            });
        });

        test('recommendations are not clipped and section rows expand without gaps', async ({ page }) => {
            await page.route('**/editorial-runtime.json', async route => {
                const reply = await route.fetch();
                const full = await reply.json();
                const articles = full.articles.filter((a: { channel: string; kind?: string }) => a.kind !== 'flash');
                const subset = ['intel', 'startup'].flatMap(channel => articles.filter((a: { channel: string }) => a.channel === channel).slice(0, 15));
                await route.fulfill({ response: reply, json: { ...full, articles: subset, classics: full.classics.slice(0, 14) } });
            });
            await page.goto(new URL('/', base).href, { waitUntil: 'domcontentloaded' });
            const rail = page.locator('[data-home-rail]').first();
            const slots = rail.locator('ul:not([aria-hidden]) .aiva-rail-slot');
            await expect(slots.first()).toBeVisible();
            const sizes = await slots.evaluateAll(nodes => nodes.map(n => {
                const card = n.querySelector('[data-rail-card]')!;
                const { width, height, bottom, top } = card.getBoundingClientRect();
                return { width, height, bottom, top, contentEnd: (card.children[1] || card.children[0]).getBoundingClientRect().bottom };
            }));
            const end = (await rail.boundingBox())!;
            expect(new Set(sizes.map(s => Math.round(s.width) + 'x' + Math.round(s.height))).size).toBe(1);
            expect(sizes.every(s => s.height > 0 && s.bottom <= end.y + end.height + 1 && s.contentEnd <= s.bottom + 1)).toBeTruthy();

            for (const section of ['intel', 'startup', 'classic']) {
                const block = page.locator('[data-home-section=' + section + ']');
                const grid = block.locator('[data-home-grid]');
                await expect(grid.locator('[data-home-card]:visible')).toHaveCount(width < 640 ? 2 : 6);
                const expand = block.getByRole('button', { name: '展开更多' });
                await expect(expand.locator('[data-chevron=down]')).toBeVisible();
                await expand.press('Enter');
                const fold = block.getByRole('button', { name: '收起' });
                await expect(fold.locator('[data-chevron=up]')).toBeVisible();
                const rowsFill = await block.locator('.aiva-fill-row').evaluateAll(groups => groups.every(group => {
                    const bounds = group.getBoundingClientRect();
                    const ends = new Map<number, number>();
                    for (const child of Array.from(group.children)) {
                        const r = child.getBoundingClientRect();
                        if (!r.width) continue;
                        ends.set(Math.round(r.y), Math.max(ends.get(Math.round(r.y)) ?? 0, r.right));
                    }
                    return ends.size > 0 && Array.from(ends.values()).every(right => Math.abs(right - bounds.right) <= 2);
                }));
                expect(rowsFill).toBeTruthy();
                await fold.press('Enter');
                await expect(expand.locator('[data-chevron=down]')).toBeVisible();
            }
            await expect(rail.locator('[data-product-price] [translate=no]').filter({ hasText: /^2,550 元$/ }).first()).toBeAttached();
            const first = slots.first().getByRole('link');
            const url = (await first.getAttribute('href'))!;
            await first.press('Enter');
            await expect(page).toHaveURL(new URL(url, base).href);
            await expect(page.locator('#main-content h1')).toBeVisible();
        });

        test('category chips do not overlap; type filter is clickable', async ({ page }) => {
            await page.goto(new URL('/products', base).href, { waitUntil: 'domcontentloaded' });
            const rail = page.locator('[data-product-type-rail]');
            const chips = rail.getByRole('button');
            await expect(chips.first()).toBeVisible();
            expect(await chips.count()).toBeGreaterThan(10);
            const geometry = await chips.evaluateAll(xs => xs.map(x => {
                const r = x.getBoundingClientRect();
                return { x: r.x, right: r.right, overflow: x.scrollWidth - x.clientWidth };
            }));
            expect(geometry.every((v, i) => v.overflow <= 1 && (!i || v.x >= geometry[i - 1].right))).toBeTruthy();
            await expect(page.getByText('42,155 元', { exact: true }).first()).toBeVisible();
            await expect(page.getByText('38,280 日元', { exact: true }).first()).toBeVisible();
            const category = rail.getByRole('button', { name: '机器人' });
            await category.click();
            await expect(category).toHaveAttribute('aria-pressed', 'true');
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
            await page.goto(new URL('/products/arduino-ventuno-q-abx00181-eu', base).href, { waitUntil: 'domcontentloaded' });
            await expect(page.getByText('2,550 元', { exact: true }).first()).toBeVisible();
            await expect(page.getByText(/^EUR 419.55 /).first()).toBeVisible();
        });
    });
}

