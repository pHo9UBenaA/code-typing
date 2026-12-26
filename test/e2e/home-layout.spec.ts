import { expect, test } from '@playwright/test';

test('incomplete rows keep the same card width and empty history has no delete action', async ({
  page,
}) => {
  await page.goto('/?hl=ja');
  const library = await page.locator('#library').boundingBox();
  const example = await page.locator('.lesson-card').boundingBox();
  expect(example.width).toBeLessThan(library.width / 3);
  for (const name of ['two.txt', 'three.txt', 'four.txt']) {
    await page
      .locator('#source')
      .setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(name) });
    await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  }
  const cards = page.locator('.lesson-card');
  expect((await cards.nth(2).boundingBox()).y).toBe(example.y);
  const last = await cards.last().boundingBox();
  expect(last.width).toBe(example.width);
  expect(last.x).toBe(example.x);
  expect(last.y).toBeGreaterThan(example.y);
  await page.setViewportSize({ width: 960, height: 844 });
  const first = await cards.first().boundingBox();
  expect((await cards.nth(1).boundingBox()).y).toBe(first.y);
  expect((await cards.nth(2).boundingBox()).y).toBeGreaterThan(first.y);
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await cards.last().boundingBox()).width).toBe(
    (await page.locator('#library').boundingBox()).width
  );
  await expect(page.locator('#clear')).toBeHidden();
});

for (const language of ['ja', 'en']) {
  test(`source methods share an edge and lesson progress stays readable in ${language}`, async ({
    page,
  }) => {
    await page.goto(`/?hl=${language}`);
    await page.locator('#source').setInputFiles({
      name: 'a-long-file-name-that-wraps-across-several-lines-in-the-library.js',
      mimeType: 'text/plain',
      buffer: Buffer.from('x'),
    });
    const cards = page.locator('.lesson-card');
    await expect(cards).toHaveCount(2);
    for (const width of [1280, 1024, 760, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const methods = page.locator('#create legend');
      await expect(methods).toHaveCount(2);
      const edge = (await page.locator('#source-title').boundingBox()).x;
      for (const method of await methods.all()) expect((await method.boundingBox()).x).toBe(edge);
      const titles = page.locator('.lesson-card a strong');
      if (width >= 760) {
        expect((await titles.first().boundingBox()).y).toBe((await titles.last().boundingBox()).y);
        const progress = cards.locator('small');
        const first = await progress.first().boundingBox();
        const last = await progress.last().boundingBox();
        expect(first.y + first.height).toBe(last.y + last.height);
      }
      for (const progress of await cards.locator('small').all()) {
        expect(await progress.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      }
    }
  });
}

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

test('the brand stays readable above the controls on narrow screens with enlarged text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/?hl=en');
  await page.locator('html').evaluate((root) => {
    root.style.fontSize = '200%';
  });
  const brand = await page.locator('#home-link strong').boundingBox();
  const controls = await page.locator('.header-controls').boundingBox();
  expect(brand.y + brand.height).toBeLessThanOrEqual(controls.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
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
