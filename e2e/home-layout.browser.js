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
    await expect(shortcut).toHaveAttribute('href', '#source-title');
    await expect(shortcut).toHaveCSS('text-decoration-line', 'underline');
    const position = () => shortcut.evaluate((link) => link.getBoundingClientRect().top + scrollY);
    const initialTop = await position();
    const cards = page.locator('.lesson-card');
    for (let index = 1; index <= 24; index++) {
      await page.locator('#source').setInputFiles({
        name: `日本語の長いファイル名を一覧で見分けるためのサンプル-${index}.js`,
        mimeType: 'text/plain',
        buffer: Buffer.from('x'),
      });
      await expect.poll(() => cards.count(), { intervals: [10, 25, 50, 100] }).toBe(index + 1);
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

test('opens details below their trigger and flips above it when there is no room', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?hl=en');
  await page.locator('#source').setInputFiles({
    name: 'a-long-file-name-that-wraps-in-the-panel.js',
    mimeType: 'text/plain',
    buffer: Buffer.from('x'),
  });
  const trigger = page.getByRole('button', {
    name: 'Details: a-long-file-name-that-wraps-in-the-panel.js',
  });
  const card = page.locator('.lesson-card').filter({ has: trigger });
  const panel = card.locator('.lesson-details');
  const before = await card.boundingBox();
  await trigger.press('Enter');
  await expect(panel).toBeVisible();
  const source = await panel.locator('p').boundingBox();
  const remove = await panel.getByRole('button', { name: 'Remove lesson' }).boundingBox();
  expect(remove.y - source.y - source.height).toBeCloseTo(8, 0);
  expect(await card.boundingBox()).toEqual(before);
  const anchor = await trigger.boundingBox();
  const below = await panel.boundingBox();
  expect(below.y - anchor.y - anchor.height).toBeCloseTo(4, 0);
  expect(below.x + below.width).toBeCloseTo(anchor.x + anchor.width, 0);
  await page.setViewportSize({ width: 390, height: 350 });
  await expect
    .poll(async () => {
      const icon = await trigger.boundingBox();
      const above = await panel.boundingBox();
      return Math.round(icon.y - above.y - above.height);
    })
    .toBe(4);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('keeps the settings and theme controls on one row at 200% text size', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?hl=ja&theme=dark');
  await page.locator('html').evaluate((root) => {
    root.style.fontSize = '200%';
  });
  const settings = page.getByRole('button', { name: '練習設定' });
  const theme = page.getByRole('button', { name: 'ライトモードに切り替える' });
  const gear = await settings.boundingBox();
  const toggle = await theme.boundingBox();
  expect(gear.x + gear.width).toBeLessThan(toggle.x);
  expect(gear.y + gear.height / 2).toBeCloseTo(toggle.y + toggle.height / 2, 0);
  await settings.press('Enter');
  const group = page.getByRole('group', { name: '練習設定' });
  await expect(group).toBeVisible();
  const enterGroup = group.getByRole('group', { name: 'Enterが必要な行' });
  const titleWeight = (fieldset) =>
    fieldset
      .locator(':scope > legend')
      .evaluate((legend) => Number(getComputedStyle(legend).fontWeight));
  expect(await titleWeight(enterGroup)).toBeLessThan(await titleWeight(group));
  const panel = await page.locator('#practice-settings').boundingBox();
  expect(panel.x).toBeGreaterThanOrEqual(0);
  expect(panel.x + panel.width).toBeLessThanOrEqual(390);
});
