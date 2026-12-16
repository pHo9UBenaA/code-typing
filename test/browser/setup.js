import { beforeEach } from 'vitest';

beforeEach(async () => {
  localStorage.clear();
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase('code-typing');
    request.onsuccess = resolve;
    request.onerror = () => reject(request.error);
  });
});
