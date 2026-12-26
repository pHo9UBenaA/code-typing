import { loadPage } from './load-page.ts';
import { expect, it, vi } from 'vitest';
import { mountPractice } from '../../../src/ui/practice/page.tsx';

import { el as byId, find, required } from './elements.ts';

it('uses the URL language across file validation, practice, history and deletion', async () => {
  try {
    loadPage('index.html');
    window.history.replaceState(null, '', '/?hl=ja-JP');
    await import('../../../src/main.ts');
    expect(document.documentElement.lang).toBe('ja');
    expect(document.title).toContain('ローカル練習');
    expect(byId('theme').getAttribute('aria-label')).toBe('ダークモードに切り替える');
    await vi.waitFor(() => expect(byId('totals').textContent).toBe('まだ履歴はありません。'));
    const select = async (text: string) => {
      Object.defineProperty(byId('source'), 'files', {
        value: [new File([text], 'code.txt')],
        configurable: true,
      });
      byId('source').dispatchEvent(new Event('change'));
      await Promise.resolve();
      await vi.waitFor(() => expect(byId('source').disabled).toBe(false));
    };
    byId('source').dispatchEvent(new Event('change'));
    expect(byId('notice').textContent).toBe('');
    await select('');
    expect(byId('notice').textContent).toBe('ファイルが空です。');
    await select('猫');
    await select('猫');
    expect(byId('notice').textContent).toContain('登録済み');
    expect(byId('library').children).toHaveLength(2);
    const link = find('a', required(byId('library').lastElementChild));
    loadPage('lesson.html');
    window.history.replaceState(null, '', link.href);
    await import('../../../src/lesson-page.ts');
    await vi.waitFor(() => expect(byId('practice').hidden).toBe(false));
    expect(document.title).toContain('レッスン');
    expect(byId('code').textContent).toBe('猫');
    byId('entry').dispatchEvent(
      new InputEvent('beforeinput', { inputType: 'insertText', data: '猫', cancelable: true })
    );
    await vi.waitFor(() => expect(byId('saved').textContent).toBe('このブラウザに保存しました。'));
    loadPage('index.html');
    const { mountHome } = await import('../../../src/ui/home/page.tsx');
    await mountHome(document, '?hl=ja');
    expect(byId('history').textContent).toContain('入力: 1');
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    byId('clear').click();
    expect(confirm).toHaveBeenCalledWith('このブラウザの練習履歴と進捗をすべて削除しますか？');
    expect(byId('history').children.length).toBe(1);

    loadPage('lesson.html');
    await mountPractice(document, '?hl=en', link.hash);
    expect(document.documentElement.lang).toBe('en');
    expect(byId('progress').textContent).toBe('1 / 1 segments saved');
  } finally {
    window.history.replaceState(null, '', '/');
  }
});
