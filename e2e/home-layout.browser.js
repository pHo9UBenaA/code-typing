import { expect, test } from '@playwright/test';

test('slow GitHub failures keep the button size and return keyboard focus', async ({ page }) => {
  const pending = Promise.withResolvers();
  await page.route('https://api.github.com/**', async (route) => {
    await pending.promise;
    await route.fulfill({ status: 503, body: '' });
  });
  await page.goto('/?hl=en');
  await page.locator('#github-url').fill('https://github.com/octo/demo');
  const button = page.locator('#github-open');
  await button.focus();
  const before = await button.boundingBox();
  await button.press('Enter');
  await expect(button).toHaveAccessibleName('Loading…');
  expect((await button.boundingBox()).width).toBe(before.width);
  await expect(page.locator('#notice')).toBeEmpty();
  pending.resolve();
  await expect(page.locator('#notice')).toContainText('unavailable');
  await expect(button).toBeFocused();
});

for (const width of [390, 1024]) {
  test(`library actions and section headings remain aligned at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/?hl=ja');
    const shortcut = page.getByRole('link', { name: 'レッスンを追加' });
    const position = () => shortcut.evaluate((link) => link.getBoundingClientRect().top + scrollY);
    const initialTop = await position();
    for (let index = 1; index <= 24; index++) {
      await page.locator('#source').setInputFiles({
        name: `日本語の長いファイル名を一覧で見分けるためのサンプル-${index}.js`,
        mimeType: 'text/plain',
        buffer: Buffer.from('x'),
      });
      await expect(page.locator('.lesson-card')).toHaveCount(index + 1);
    }
    expect(await position()).toBe(initialTop);
    await shortcut.click();
    await expect(page.locator('#source-title')).toBeFocused();
    for (const heading of await page.locator('.section-heading').all()) {
      const label = await heading.locator('small').boundingBox();
      const title = await heading.locator('h2').boundingBox();
      expect(title.y - label.y - label.height).toBeCloseTo(8, 1);
    }
    await page.locator('html').evaluate((root) => {
      root.style.fontSize = '200%';
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
  });
}
