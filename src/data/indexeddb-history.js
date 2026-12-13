function openHistory() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('code-typing', 2);
    request.onupgradeneeded = ({ oldVersion }) => {
      if (oldVersion < 1) request.result.createObjectStore('lessons', { keyPath: 'id' });
      request.result.createObjectStore('sources', { keyPath: 'id' });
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

export async function transact(mode, operation, storeName = 'lessons') {
  const db = await openHistory();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const request = operation(tx.objectStore(storeName));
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
