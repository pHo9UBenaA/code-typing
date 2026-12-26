import { expect, it, vi } from 'vitest';
import { clearHistory } from '../../../src/data/indexeddb-history.ts';
import { example } from '../../../src/data/library.ts';
import { loadPage } from './load-page.ts';

it('stops an active attempt when another tab broadcasts a history clear', async () => {
  loadPage('lesson.html');
  const original = window.location.href;
  const changes = new BroadcastChannel('code-typing:history-cleared');
  try {
    window.history.replaceState(null, '', `/lesson.html#${example.id}`);
    await import('../../../src/lesson-page.ts');
    expect(document.getElementById('practice')?.hidden).toBe(false);
    await clearHistory();
    changes.postMessage(null);
    await vi.waitFor(() => expect(document.getElementById('practice')?.hidden).toBe(true));
    expect(document.getElementById('storage-notice')?.textContent).toContain('History was cleared');
  } finally {
    changes.close();
    window.history.replaceState(null, '', original);
  }
});
