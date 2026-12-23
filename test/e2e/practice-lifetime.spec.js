import { expect, test } from '@playwright/test';

test('clear in another tab cancels partial input and allows a fresh attempt', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await page
    .locator('#source')
    .setInputFiles({ name: 'letters.txt', mimeType: 'text/plain', buffer: Buffer.from('abc') });
  await page.getByRole('link', { name: /letters.txt/ }).click();
  await expect(page.locator('#entry')).toBeFocused();
  await page.keyboard.type('abc');
  await expect(page.locator('#saved')).toHaveText('Saved in this browser.');
  await expect(page.locator('#entry')).toHaveValue('');
  await page.locator('#finish').click();
  await page.locator('#start').click();
  await page.keyboard.type('a');
  const home = await context.newPage();
  await home.goto('/');
  home.once('dialog', (dialog) => dialog.accept());
  await home.locator('#clear').click();
  await expect(home.locator('#clear')).toBeHidden();
  await expect(page.locator('#storage-notice')).toContainText('cleared');
  await expect(page.locator('#entry')).toBeHidden();
  await page.bringToFront();
  await page.locator('#start').click();
  await expect(page.locator('#entry')).toHaveValue('');
  await page.keyboard.type('abc');
  await expect(page.locator('#saved')).toHaveText('Saved in this browser.');
  await home.reload();
  await expect(home.locator('#history li')).toHaveCount(1);
});

test('the cursor follows a long wrapped line in both directions', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 480 });
  await page.goto('/?hl=ja&theme=dark');
  await page.locator('#source').setInputFiles({
    name: 'long.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('a'.repeat(1000)),
  });
  await page.getByRole('link', { name: /long.txt/ }).click();
  await expect(page.locator('#entry')).toBeFocused();
  await page.keyboard.insertText('a'.repeat(850));
  await expect(page.locator('.cursor')).toBeInViewport();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.keyboard.press('Backspace');
  await expect(page.locator('.cursor')).toBeInViewport();
});
