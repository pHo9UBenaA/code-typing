import { expect, test } from '@playwright/test';

async function openFile(page, name, text) {
  await page.goto('/?hl=en');
  await page
    .locator('#source')
    .setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
  await page.getByRole('link', { name: new RegExp(name) }).click();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
}

for (const [name, code, expected] of [
  ['code.js', '// note\nfor(;;);\nrun();', 'for(;;);\nrun()'],
  ['code.ts', '/* note */\nconst x: number = 3;', 'const x: number = 3'],
  ['code.py', '# note\nprint("#")', 'print("#")'],
]) {
  test(`optional syntax targets preserve the displayed source and separate progress for ${name}`, async ({
    page,
  }) => {
    await openFile(page, name, code);
    await page.getByLabel('Skip comments').check();
    const endings = page.getByLabel('Skip statement semicolons');
    if (name.endsWith('.py')) await expect(endings).toBeHidden();
    else await endings.check();
    await page.getByRole('button', { name: 'Start segment' }).click();
    await expect(page.locator('#code')).toHaveText(code, { useInnerText: false });
    for (const char of expected) await page.locator('#entry').press(char === '\n' ? 'Enter' : char);
    await expect(page.locator('#saved')).toHaveText('Saved in this browser.');
    await expect(page.locator('#progress')).toHaveText('1 / 1 segments saved');
    await page.reload();
    await expect(page.locator('#progress')).toHaveText('0 / 1 segments saved');
    await expect(page.locator('#skip-comments')).not.toBeChecked();
    await expect(page.locator('#skip-terminators')).not.toBeChecked();
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await page.getByLabel('Skip comments').check();
    if (!name.endsWith('.py')) await endings.check();
    await expect(page.locator('#progress')).toHaveText('1 / 1 segments saved');
    await page.locator('#home-link').click();
    await expect(page.locator('#history')).toContainText(
      name.endsWith('.py') ? 'Skip comments' : 'Skip comments and statement semicolons'
    );
    await expect(page.getByRole('link', { name: new RegExp(name) })).toContainText('0 / 1');
  });
}

test('does not fetch parsing assets for unsupported files or full-text practice', async ({
  page,
  context,
}) => {
  const assets = [];
  context.on('request', (request) => {
    if (/\/(worker-|load-)|\.wasm$/.test(request.url())) assets.push(request.url());
  });
  await openFile(page, 'plain.txt', 'x;');
  await expect(page.locator('#practice-options')).toBeHidden();
  await openFile(page, 'only.js', '// only');
  expect(assets).toEqual([]);
  await page.getByLabel('Skip comments').check();
  await expect(page.locator('#options-notice')).toContainText('Nothing to type');
  await expect(page.locator('#start')).toBeDisabled();
  await page.getByLabel('Skip comments').uncheck();
  await page.locator('#start').click();
  await expect(page.locator('#code .cursor')).toHaveText('/');
});
