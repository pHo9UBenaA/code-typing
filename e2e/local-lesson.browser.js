import { expect, test } from '@playwright/test';

test('a local lesson can be completed and its history survives reloading', async ({ page }) => {
  await page.goto('/?hl=en');
  await page.locator('#source').setInputFiles({
    name: 'sample.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('ab'),
  });
  await page.getByRole('link', { name: /sample\.txt/ }).click();
  const entry = page.getByRole('textbox', { name: 'Type the highlighted code' });
  await expect(entry).toBeFocused();
  await entry.pressSequentially('a');
  const details = page.getByRole('button', { name: /Details: sample\.txt/ });
  await details.click();
  await expect(page.locator('[popover]:popover-open')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(entry).toBeFocused();
  await page.keyboard.type('b');
  await expect(page.locator('#saved')).toContainText('Saved in');
  await page.locator('#home-link').click();
  await page.reload();
  await expect(page.locator('#history li')).toHaveCount(1);
  await expect(page.locator('#history')).toContainText('Inputs: 2');
  await expect(page.getByRole('link', { name: /sample\.txt/ })).toContainText('1 / 1');
});
