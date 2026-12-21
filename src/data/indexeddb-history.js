function openHistory() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('code-typing', 4);
    request.onupgradeneeded = () => {
      // Pre-release results used option-dependent segment numbers, not source positions.
      const previousStores = Array.from(request.result.objectStoreNames);
      for (const name of previousStores) request.result.deleteObjectStore(name);
      request.result.createObjectStore('lessons', { keyPath: 'id' });
      request.result.createObjectStore('sources', { keyPath: 'id' });
      request.result.createObjectStore('sourceBodies');
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      // Rejecting cannot cancel an open request; nobody will own its eventual connection.
      request.onsuccess = () => request.result.close();
      reject(new Error('Close other practice tabs and retry.'));
    };
    request.onsuccess = () => resolve(request.result);
  });
}

export async function transactStores(mode, storeNames, operation) {
  const db = await openHistory();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeNames, mode);
      try {
        const stores = storeNames.map((name) => tx.objectStore(name));
        const requests = operation(...stores);
        tx.oncomplete = () => resolve(requests.map((request) => request.result));
      } catch (error) {
        // A synchronous exception does not cancel requests already queued on the transaction.
        tx.abort();
        reject(error);
      }
      tx.onabort = () => reject(tx.error ?? new Error('History transaction aborted.'));
    });
  } finally {
    db.close();
  }
}

export async function transact(mode, operation, storeName = 'lessons') {
  const [result] = await transactStores(mode, [storeName], (store) => [operation(store)]);
  return result;
}

export const loadHistory = () => transact('readonly', (store) => store.getAll());
export const saveResult = (result) => transact('readwrite', (store) => store.put(result));
export const clearHistory = () => transact('readwrite', (store) => store.clear());
