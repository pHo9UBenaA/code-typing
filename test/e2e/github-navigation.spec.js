import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';

const repo = 'https://github.com/octo/demo';
const api = 'https://api.github.com/repos/octo/demo/';
const commit = '1'.repeat(40),
  root = '2'.repeat(40),
  folder = '3'.repeat(40);
const directory = `${repo}/tree/${commit}/src`;
const names = ['first.js', 'second.js'];

async function serveRepository(page) {
  const downloads = [];
  const files = names.map((path) => ({
    path,
    type: 'blob',
    mode: '100644',
    size: path.length,
    sha: createHash('sha1').update(`blob ${path.length}\0${path}`).digest('hex'),
  }));
  const metadata = new Map([
    ['commits?per_page=1', [{ sha: commit, commit: { tree: { sha: root } } }]],
    [`git/commits/${commit}`, { sha: commit, tree: { sha: root } }],
    [
      `git/trees/${root}`,
      {
        sha: root,
        truncated: false,
        tree: [{ type: 'tree', mode: '040000', path: 'src', sha: folder }],
      },
    ],
    [`git/trees/${folder}`, { sha: folder, truncated: false, tree: files }],
    [`git/trees/${folder}?recursive=1`, { sha: folder, truncated: false, tree: files }],
    [
      `git/trees/${root}?recursive=1`,
      {
        sha: root,
        truncated: false,
        tree: [
          ...files.map((file) => ({ ...file, path: `src/${file.path}` })),
          { type: 'tree', mode: '040000', path: 'src', sha: folder },
        ],
      },
    ],
  ]);
  await page.route(`${api}**`, async (route) => {
    const path = route.request().url().slice(api.length);
    if (metadata.has(path)) return route.fulfill({ json: metadata.get(path) });
    const name = names.find((name) => path === `contents/src/${name}?ref=${commit}`);
    if (!name) throw new Error(`Unexpected GitHub API request: ${path}`);
    downloads.push(name);
    await route.fulfill({ body: name });
  });
  return {
    downloads,
    advanceTip(sha) {
      metadata.set('commits?per_page=1', [{ sha, commit: { tree: { sha: root } } }]);
    },
  };
}

test('opening the origin browses again; selecting files preserves the folder', async ({ page }) => {
  const { downloads, advanceTip } = await serveRepository(page);
  await page.goto('/?hl=en');
  const url = page.getByLabel('Repository URL or commit permalink');
  const entries = page.getByLabel('Files and directories');
  const open = page.getByRole('button', { name: 'Open GitHub URL' });
  const select = page.getByRole('button', { name: 'Add lessons' });
  const folder = entries.getByRole('button', { name: 'src' });
  const all = entries.getByRole('checkbox', { name: 'Select all files in src' });
  await url.fill(repo);
  await open.click();
  await expect(folder).toHaveAttribute('aria-expanded', 'false');
  const nextCommit = '4'.repeat(40);
  advanceTip(nextCommit);
  await folder.click();
  await entries.getByLabel(names[0]).check();
  await folder.click();
  await expect(all).toBeChecked({ indeterminate: true });
  await all.check();
  await folder.click();
  for (const name of names) await expect(entries.getByLabel(name)).toBeChecked();
  expect(downloads).toEqual([]);
  await select.press('Enter');
  await expect(page.locator('#notice')).toHaveText('Lessons added: 2. Already saved: 0.');
  await expect(all).not.toBeChecked();
  await expect(folder).toHaveAttribute('aria-expanded', 'true');
  await expect(url).toHaveValue(repo);
  await open.click();
  await expect(page.locator('#github-location')).toContainText(nextCommit.slice(0, 7));
  await expect(folder).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#notice')).toBeEmpty();
  expect(downloads).toEqual(names);
  await expect(page.locator('.lesson-card')).toHaveCount(3);
});

test('a direct pinned file can be reopened explicitly without creating a duplicate', async ({
  page,
}) => {
  await serveRepository(page);
  await page.goto('/?hl=en');
  const url = page.locator('#github-url');
  await url.fill(directory);
  await url.press('Enter');
  await expect(page.locator('#github-directory label')).toHaveText(names);
  const file = `${repo}/blob/${commit}/src/first.js`;
  await url.fill(file);
  await expect(page.locator('#github-directory')).toBeHidden();
  for (const message of ['Lesson saved: first.js', 'Already in your lessons: first.js']) {
    await url.press('Enter');
    await expect(page.locator('#notice')).toHaveText(message);
    await expect(url).toHaveValue(file);
    await expect(page.locator('.lesson-card')).toHaveCount(2);
  }
});
