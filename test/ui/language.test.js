// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { mountPractice } from '../../src/ui/app.js';

const home = readFileSync('index.html', 'utf8');
const lesson = readFileSync('lesson.html', 'utf8');
const byId = (id) => document.getElementById(id);

it('uses the URL language across file validation, practice, history and deletion', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  try {
    document.body.innerHTML = home.split('<body>')[1].split('</body>')[0];
    window.history.replaceState(null, '', '/?hl=ja-JP');
    await import('../../src/main.js');
    expect(document.documentElement.lang).toBe('ja');
    expect(document.title).toContain('ローカル練習');
    expect(byId('theme').getAttribute('aria-label')).toBe('ダークモードに切り替える');
    await vi.waitFor(() => expect(byId('totals').textContent).toBe('まだ履歴はありません。'));
    const select = async (text) => {
      Object.defineProperty(byId('source'), 'files', {
        value: [new File([text], 'code.txt')],
        configurable: true,
      });
      await byId('source').onchange();
    };
    await select('');
    expect(byId('notice').textContent).toBe('ファイルが空です。');
    await select('猫');
    await select('猫');
    expect(byId('notice').textContent).toContain('登録済み');
    expect(byId('library').children).toHaveLength(2);
    const link = byId('library').lastElementChild.querySelector('a');
    document.body.innerHTML = lesson.split('<body>')[1].split('</body>')[0];
    window.history.replaceState(null, '', link.href);
    await import('../../src/lesson-page.js');
    await vi.waitFor(() => expect(byId('practice').hidden).toBe(false));
    expect(document.title).toContain('レッスン');
    expect(byId('code').textContent).toBe('猫');
    byId('entry').dispatchEvent(
      new InputEvent('beforeinput', { inputType: 'insertText', data: '猫', cancelable: true })
    );
    await vi.waitFor(() => expect(byId('saved').textContent).toBe('このブラウザに保存しました。'));
    document.body.innerHTML = home.split('<body>')[1].split('</body>')[0];
    const { mountHome } = await import('../../src/ui/home.js');
    await mountHome(document, '?hl=ja');
    expect(byId('history').textContent).toContain('入力: 1');
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    await byId('clear').onclick();
    expect(confirm).toHaveBeenCalledWith('このブラウザの練習履歴と進捗をすべて削除しますか？');
    expect(byId('history').children.length).toBe(1);

    document.body.innerHTML = lesson.split('<body>')[1].split('</body>')[0];
    await mountPractice(document, '?hl=en', link.hash);
    expect(document.documentElement.lang).toBe('en');
    expect(byId('progress').textContent).toBe('1 / 1 segments saved');
  } finally {
    window.history.replaceState(null, '', '/');
    vi.unstubAllGlobals();
  }
});
