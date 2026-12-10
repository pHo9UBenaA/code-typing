import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { clearHistory, loadHistory, saveResult } from '../../src/data/indexeddb-history.js';

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await clearHistory();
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
  const put = IDBObjectStore.prototype.put;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (row) {
    const request = put.call(this, row);
    request.onsuccess = () => this.transaction.abort();
    return request;
  });
  await expect(saveResult({ id: 'aborted' })).rejects.toThrow('aborted');
  expect(await loadHistory()).toEqual([]);
});

it('rejects if browser storage is unavailable', async () => {
  vi.stubGlobal('indexedDB', undefined);
  await expect(saveResult({ id: 'unavailable' })).rejects.toThrow();
});
