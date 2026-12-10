function openHistory() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('code-typing', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('lessons', { keyPath: 'id' });
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Close other practice tabs and retry.'));
    request.onsuccess = () => resolve(request.result);
  });
}

async function transact(mode, operation) {
  const db = await openHistory();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('lessons', mode);
      const request = operation(tx.objectStore('lessons'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? new Error('History transaction aborted.'));
    });
  } finally {
    db.close();
  }
}

export const loadHistory = () => transact('readonly', (store) => store.getAll());
export const saveResult = (result) => transact('readwrite', (store) => store.put(result));
export const clearHistory = () => transact('readwrite', (store) => store.clear());
