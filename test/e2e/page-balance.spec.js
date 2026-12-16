import { expect, test } from '@playwright/test';

for (const [width, language] of [
  [320, 'en'],
  [390, 'ja'],
  [1024, 'en'],
]) {
  test(`page edges and settings choices align at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/?hl=${language}`);
    const header = await page.locator('header').boundingBox();
    const main = await page.locator('main').boundingBox();
    expect(header.x).toBe(main.x);
    const brand = await page.locator('#home-link strong').boundingBox();
    const actions = await page.locator('.header-controls').boundingBox();
    expect(Math.abs(brand.y + brand.height / 2 - actions.y - actions.height / 2)).toBeLessThan(1);
    await page.locator('#settings').press('Enter');
    const panel = await page.locator('#practice-settings').boundingBox();
    expect(panel.x).toBeGreaterThanOrEqual(12);
    expect(panel.x + panel.width).toBeLessThanOrEqual(width - 12);
    const radio = page.locator('#enter-code');
    const field = await radio.boundingBox();
    const text = await radio.locator('+ span').boundingBox();
    const lineHeight = await radio.evaluate((e) =>
      parseFloat(getComputedStyle(e.parentNode).lineHeight)
    );
    expect(Math.abs(field.y + field.height / 2 - text.y - lineHeight / 2)).toBeLessThan(1);
    await page.keyboard.press('Escape');
    await page.locator('.lesson-card a').click();
    await page.locator('#stop').click();
    const label = await page.locator('#segment-setup label span').boundingBox();
    const select = await page.locator('#segment').boundingBox();
    expect(select.x - (label.x + label.width)).toBeGreaterThanOrEqual(8);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}
