import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const app = resolve(__dirname, '..', 'copy-of-hardwaremind-ai---global-decision-platform (3)');
const { test, expect } = createRequire(resolve(app, 'package.json'))('@playwright/test') as typeof import('@playwright/test');
const ids = (process.env.AIVA_VERIFY_IDS ?? '').split(',').filter(Boolean);
if (!ids.length) throw new Error('AIVA_VERIFY_IDS is required for flash preflight');
for (const id of ids) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error('Invalid flash ID');
    for (const width of [390, 1440]) {
        test(`actual flash list → ${id} @ ${width}px`, async ({page}) => {
            await page.setViewportSize({width, height: 900});
            await page.emulateMedia({reducedMotion: 'reduce'});
            await page.addInitScript(() => localStorage.setItem('aiva_onboarding_seen','1'));
            await page.goto('http://localhost:4173/keynote');
            const links = page.locator(`a[href="/news/${id}"]`).filter({visible:true});
            await expect(links.first()).toBeVisible();
            await links.first().click();
            await expect(page).toHaveURL(`http://localhost:4173/news/${id}`);
            const detail=page.locator('article[data-news-layout]');
            await expect(detail).toBeVisible();
            await expect(detail.locator('iframe,video')).toHaveCount(0);
            await expect(detail.getByRole('button',{name:/播放|play/i})).toHaveCount(0);
        });
    }
}
