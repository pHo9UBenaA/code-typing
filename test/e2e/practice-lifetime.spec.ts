import { bounds } from './bounds.ts';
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

test('edit earlier lines and drag across a warning without counting shifted input', async ({
  page,
}) => {
  await page.goto('/?hl=en');
  await page.locator('#source').setInputFiles({
    name: 'edit.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('  abc\n\n  def'),
  });
  await page.getByRole('link', { name: /edit.txt/ }).click();
  const field = page.locator('#entry');
  await expect(field).toBeFocused();
  await page.keyboard.insertText('axc\ndyf');
  await expect(page.locator('.wrong')).toHaveText('b');
  await expect(page.locator('.warning').last()).toHaveText('def');
  await field.press('ArrowUp');
  await field.press('ArrowLeft');
  await field.press('Shift+ArrowLeft');
  await expect(page.locator('.selected')).toHaveText('b');
  await field.press('b');
  await expect(page.locator('.wrong')).toHaveText('e');
  await field.press('ArrowDown');
  const mac = await page.evaluate(() => navigator.platform.includes('Mac'));
  await field.press(mac ? 'Control+p' : 'ArrowUp');
  await expect(page.locator('.cursor')).toHaveText('c');
  const box = await bounds(page.locator('.wrong'));
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 1, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 1, y);
  await page.mouse.up();
  await expect(page.locator('.selected')).toHaveText('e');
  await field.press('e');
  await expect(page.locator('#metrics')).toContainText('Inputs: 11 · Mistakes: 1 · Corrections: 2');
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
  await page.keyboard.press('ArrowUp');
  const selectionStart = () =>
    page.locator('#entry').evaluate((field) => {
      if (!(field instanceof HTMLTextAreaElement))
        throw new Error('Expected the practice textarea');
      return field.selectionStart;
    });
  expect(await selectionStart()).toBeLessThan(850);
  await page.keyboard.press('ArrowDown');
  expect(await selectionStart()).toBe(850);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.keyboard.press('Backspace');
  await expect(page.locator('.cursor')).toBeInViewport();
});
