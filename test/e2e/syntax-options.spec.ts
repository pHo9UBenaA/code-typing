import { expect, type Page, test } from '@playwright/test';

async function addFile(page: Page, name: string, text: string) {
  await page
    .locator('#source')
    .setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
  const file = page.locator('#library').getByRole('link', { name: new RegExp(name) });
  await expect(file).toBeVisible();
  return file;
}

async function openSettings(page: Page) {
  await page.getByRole('button', { name: 'Practice settings' }).press('Enter');
  await expect(page.getByRole('group', { name: 'Practice settings' })).toBeVisible();
}

for (const [name, code, expected, mode] of [
  [
    'code.js',
    '// note\nfor(;;);\nrun();',
    'for(;;);\nrun()',
    'Skip comments and statement semicolons',
  ],
  [
    'code.ts',
    '/* note */\nconst x: number = 3;',
    'const x: number = 3',
    'Skip comments and statement semicolons',
  ],
  [
    'code.qnt',
    '// note\nmodule M { val s = "//;" /* end */ }',
    'module M { val s = "//;"  }',
    'Skip comments',
  ],
  ['code.py', '# note\nprint("#")', 'print("#")', 'Skip comments'],
] as const) {
  test(`uses browser-wide practice preferences for ${name} and keeps its mode history`, async ({
    page,
  }) => {
    await page.goto('/?hl=en');
    const file = await addFile(page, name, code);
    await openSettings(page);
    const skipComments = page.getByLabel('Skip comments', { exact: true });
    const skipSemicolons = page.getByLabel('Skip statement semicolons', { exact: true });
    await expect(skipComments).toBeChecked();
    await expect(skipSemicolons).toBeChecked();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Practice settings' })).toBeFocused();
    await file.click();
    await expect(page.locator('#active-segment')).toHaveText(new RegExp(` · ${mode}$`));
    await expect(page.locator('#code')).toHaveText(code, { useInnerText: false });
    const entry = page.locator('#entry');
    for (const input of expected.split(/(\n)/)) {
      if (input === '\n') await entry.press('Enter');
      else await entry.pressSequentially(input);
    }
    await expect(page.locator('#saved')).toHaveText('Saved in this browser.');
    await page.reload();
    await expect(page.locator('#progress')).toHaveText('1 / 1 segments saved');
    await openSettings(page);
    await expect(page.getByLabel('Skip comments', { exact: true })).toBeChecked();
    await expect(page.getByLabel('Skip statement semicolons', { exact: true })).toBeChecked();
    await page.locator('#home-link').click();
    await expect(page.locator('#history')).toContainText(mode);
    await expect(file).toContainText('1 / 1');
  });
}

async function disableSyntaxSkipping(page: Page) {
  await openSettings(page);
  await page.getByLabel('Skip comments', { exact: true }).press('Space');
  const semicolons = page.getByLabel('Skip statement semicolons', { exact: true });
  await semicolons.press('Space');
  await expect(semicolons).toBeFocused();
  await page.keyboard.press('Escape');
}

test('settings changes leave current input and history alone until the next practice', async ({
  page,
}) => {
  await page.goto('/?hl=en');
  await disableSyntaxSkipping(page);
  await (await addFile(page, 'lesson.js', 'ab;')).click();
  await expect(page.locator('#entry')).toBeFocused();
  await page.keyboard.press('a');
  await expect(page.locator('#entry')).toHaveValue('a');
  await openSettings(page);
  await page.getByLabel('Skip statement semicolons', { exact: true }).check();
  await page.keyboard.press('Escape');
  await expect(page.locator('#entry')).toHaveValue('a');
  await expect(page.locator('#active-segment')).toHaveText('1/1 · lines 1–1');
  await page.locator('#entry').press('b');
  await page.locator('#entry').press(';');
  await expect(page.locator('#saved')).toHaveText('Saved in this browser.');
  await page.getByRole('button', { name: 'Choose a segment' }).click();
  await page.getByRole('button', { name: 'Start segment' }).click();
  await expect(page.locator('#active-segment')).toContainText('Skip statement semicolons');
  await expect(page.locator('#progress')).toHaveText('1 / 1 segments saved');
  await page.locator('#home-link').click();
  await expect(page.locator('#history li')).toHaveCount(1);
  await expect(page.locator('#history')).not.toContainText('Skip statement semicolons');
});

test('next segment uses the new settings without returning to an earlier segment', async ({
  page,
}) => {
  await page.goto('/?hl=en');
  await disableSyntaxSkipping(page);
  const code = ['a;', ...Array<string>(19).fill(''), 'b;'].join('\n');
  await (await addFile(page, 'segments.js', code)).click();
  await expect(page.locator('#entry')).toBeFocused();
  await openSettings(page);
  await page.getByLabel('Skip statement semicolons', { exact: true }).press('Space');
  await page.keyboard.press('Escape');
  for (const key of ['a', ';', 'Enter']) await page.locator('#entry').press(key);
  await expect(page.locator('#saved')).toHaveText('Saved in this browser.');
  await page.getByRole('button', { name: 'Next segment' }).click();
  await expect(page.locator('#active-segment')).toHaveText(
    '2/2 · lines 21–21 · Skip statement semicolons'
  );
  await expect(page.locator('#code .cursor')).toHaveText('b');
});

test('skips parser requests for unsupported and full-text practice and recovers from empty targets', async ({
  page,
  context,
}) => {
  const assets: string[] = [];
  context.on('request', (request) => {
    if (/\/(worker-|load-)|\.wasm$/.test(request.url())) assets.push(request.url());
  });
  await page.goto('/?hl=en');
  const plain = await addFile(page, 'plain.txt', 'x;');
  const comments = await addFile(page, 'only.js', '// only');
  await plain.click();
  await openSettings(page);
  await page.getByLabel('Skip comments', { exact: true }).check();
  await page.reload();
  await expect(page.locator('#code .cursor')).toHaveText('x');
  expect(assets).toEqual([]);
  await page.locator('#home-link').click();
  await comments.click();
  await expect(page.locator('#options-notice')).toContainText('Nothing to type');
  await expect(page.locator('#start')).toBeDisabled();
  await openSettings(page);
  await page.getByLabel('Skip comments', { exact: true }).uncheck();
  await page.keyboard.press('Escape');
  await page.locator('#start').click();
  await expect(page.locator('#code .cursor')).toHaveText('/');
});
