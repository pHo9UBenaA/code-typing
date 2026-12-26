import { bounds } from './bounds.ts';
import { expect, test } from '@playwright/test';

for (const [width, language] of [
  [320, 'en'],
  [390, 'ja'],
  [1024, 'en'],
] as const) {
  test(`page edges and settings choices align at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/?hl=${language}`);
    const header = await bounds(page.locator('header'));
    const main = await bounds(page.locator('main'));
    expect(header.x).toBe(main.x);
    const brand = await bounds(page.locator('#home-link strong'));
    const actions = await bounds(page.locator('.header-controls'));
    expect(Math.abs(brand.y + brand.height / 2 - actions.y - actions.height / 2)).toBeLessThan(1);
    await page.locator('#settings').press('Enter');
    const panel = await bounds(page.locator('#practice-settings'));
    expect(panel.x).toBeGreaterThanOrEqual(12);
    expect(panel.x + panel.width).toBeLessThanOrEqual(width - 12);
    const radio = page.locator('#enter-code');
    const field = await bounds(radio);
    const text = await bounds(radio.locator('+ span'));
    const lineHeight = await radio
      .locator('..')
      .evaluate((parent) => parseFloat(getComputedStyle(parent).lineHeight));
    expect(Math.abs(field.y + field.height / 2 - text.y - lineHeight / 2)).toBeLessThan(1);
    await page.keyboard.press('Escape');
    await page.locator('.lesson-card a').click();
    await page.locator('#stop').click();
    const label = await bounds(page.locator('#segment-setup label span'));
    const select = await bounds(page.locator('#segment'));
    expect(select.x - (label.x + label.width)).toBeGreaterThanOrEqual(8);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}
