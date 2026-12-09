// Start the real Vite preview first. Run from the repository root with:
// AIVA_VERIFY_CHROMIUM=/usr/bin/chromium "copy-of-hardwaremind-ai---global-decision-platform (3)/node_modules/.bin/playwright" test e2e/legacy-card-routes.spec.ts
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const app = resolve(__dirname, '..', 'copy-of-hardwaremind-ai---global-decision-platform (3)');
const { test, expect } = createRequire(resolve(app, 'package.json'))('@playwright/test') as typeof import('@playwright/test');
const base = process.env.AIVA_REGRESSION_BASE_URL || 'http://localhost:4173';
const executable = process.env.AIVA_VERIFY_CHROMIUM;
if (executable) test.use({ launchOptions: { executablePath: executable } });

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test.describe(`public product routes at ${viewport.width}px`, () => {
    test.use({ viewport, reducedMotion: 'reduce' });

    test('old iFi link opens the actual canonical product detail, not the home page', async ({ page }) => {
      await page.goto(new URL('/cards/ifi-idsd-gr-2/?ref=legacy', base).href);
      await expect(page).toHaveURL(/\/products\/68815059aec5163c\?ref=legacy$/);
      const main = page.locator('#main-content');
      await expect(main.getByRole('heading', { level: 1, name: /iFi.*iDSD GR 2/ })).toBeVisible();
      await expect(main.getByRole('heading', { name: /规格|specifications/i })).toBeVisible();
    });

    test('unknown legacy card shows an explicit not-found, not a silent home fallback', async ({ page }) => {
      await page.goto(new URL('/cards/zz-unrecognized-regression-slug/', base).href);
      await expect(page).toHaveURL(/\/cards\/zz-unrecognized-regression-slug\/$/);
      const main = page.locator('#main-content');
      await expect(main.getByRole('heading', { name: /未找到产品详情|Product Not Found/ })).toBeVisible();
      await expect(main.getByRole('link', { name: /查看发现新品|Browse products/ })).toHaveAttribute('href', '/products');
    });
  });
}
