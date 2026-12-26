import { expect, it, vi } from 'vitest';
import {
  clearHistory,
  loadHistory,
  saveResult,
  practiceSnapshot,
  transact,
} from '../../../src/data/indexeddb-history.ts';
import { getSource, listSources } from '../../../src/data/library.ts';

it('rejects corrupt records before exposing them to the practice view', async () => {
  await transact(
    'readwrite',
    (store) =>
      store.put({
        id: 'a',
        order: 1,
        name: 'sample',
        total: 1,
        limits: { maxLines: 1, maxPoints: 0 },
      }),
    'sources'
  );
  await expect(getSource('a')).rejects.toThrow('Invalid stored lesson');
  await expect(listSources()).rejects.toThrow('Invalid lesson library');
  await transact('readwrite', (store) => store.put({ id: 'b', inputs: '1' }));
  await expect(loadHistory()).rejects.toThrow('Invalid lesson history');
  await transact('readwrite', (store) => store.put(42, 'generation'), 'state');
  await expect(practiceSnapshot('c')).rejects.toThrow('Invalid history generation');
});

it('retries idempotently and clears results with their checkpoints', async () => {
  const row = { id: 'one', fileKey: 'v1:key', segment: 1 };
  await saveResult(row);
  await saveResult(row);
  expect(await loadHistory()).toEqual([row]);
  await clearHistory();
  expect(await loadHistory()).toEqual([]);
});

it('does not report a write as saved when its transaction later aborts', async () => {
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(function (
    this: IDBObjectStore,
    row: unknown
  ) {
    const request = this.put(row);
    request.onsuccess = () => this.transaction.abort();
    return request;
  });
  await expect(saveResult({ id: 'aborted' })).rejects.toThrow('aborted');
  expect(await loadHistory()).toEqual([]);
});

const opened = (request: IDBOpenDBRequest) =>
  new Promise<IDBDatabase>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Unexpected open connection'));
  });

it('closes read connections so another tab can upgrade the database', async () => {
  expect(await loadHistory()).toEqual([]);
  const upgraded = await opened(indexedDB.open('code-typing-local', 2));
  upgraded.close();
});

it('propagates a database version error instead of reporting empty history', async () => {
  const newer = await opened(indexedDB.open('code-typing-local', 2));
  newer.close();
  await expect(loadHistory()).rejects.toMatchObject({ name: 'VersionError' });
});

it('rejects if browser storage is unavailable', async () => {
  vi.stubGlobal('indexedDB', undefined);
  await expect(saveResult({ id: 'unavailable' })).rejects.toThrow();
});
