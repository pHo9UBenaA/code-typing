import { bounds } from './bounds.ts';
import { expect, test } from '@playwright/test';

test('saving new boundaries restarts only progress, even when reverting to a previous size', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto('/?hl=en');
  const settings = page.getByRole('button', { name: 'Practice settings', exact: true });
  const characters = page.getByLabel('Maximum characters');
  const save = page.getByRole('button', { name: 'Save segment size' });
  await settings.click();
  const title = await bounds(page.locator('#practice-settings legend').first());
  const checkbox = await bounds(page.locator('#skip-comments'));
  expect(checkbox.x).toBe(title.x);
  expect(checkbox.y - (title.y + title.height)).toBeGreaterThanOrEqual(8);
  await characters.fill('2');
  await save.click();
  await expect(save).toBeDisabled();
  await page.keyboard.press('Escape');
  await page
    .locator('#source')
    .setInputFiles({ name: 'sample.txt', mimeType: 'text/plain', buffer: Buffer.from('abcd') });
  const lesson = page.locator('#library').getByRole('link', { name: /sample\.txt/ });
  await expect(lesson).toContainText('0 / 2');
  await lesson.click();
  const entry = page.getByRole('textbox', { name: 'Type the highlighted code' });
  await expect(entry).toBeFocused();
  await entry.pressSequentially('ab');
  await expect(page.locator('#saved')).toContainText('Saved in');
  await settings.click();
  await characters.fill('1');
  await expect(page.getByText('Segments in lesson: 4')).toBeVisible();
  await expect(page.getByText(/Previous scores are kept/)).toBeVisible();
  page.once('dialog', (dialog) => dialog.dismiss());
  await save.click();
  await expect(page.locator('#progress')).toContainText('1 / 2');
  page.once('dialog', (dialog) => dialog.accept());
  await save.click();
  await expect(page.locator('#progress')).toContainText('0 / 4');
  await characters.fill('2');
  await save.click();
  await expect(page.locator('#progress')).toContainText('0 / 2');
  await page.reload();
  await expect(page.locator('#progress')).toContainText('0 / 2');
  await entry.pressSequentially('ab');
  await expect(page.locator('#progress')).toContainText('1 / 2');
  await settings.click();
  const reset = page.getByRole('button', { name: 'Reset lesson progress' });
  page.once('dialog', (dialog) => dialog.dismiss());
  await reset.click();
  await expect(page.locator('#progress')).toContainText('1 / 2');
  page.once('dialog', (dialog) => dialog.accept());
  await reset.click();
  await expect(page.locator('#progress')).toContainText('0 / 2');
  await page.reload();
  await expect(page.locator('#progress')).toContainText('0 / 2');
  await page.locator('#home-link').click();
  await expect(lesson).toContainText('0 / 2');
  await expect(page.locator('#history li')).toHaveCount(2);
});
