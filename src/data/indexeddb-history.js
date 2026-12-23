function openHistory() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('code-typing-local', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      const lessons = db.createObjectStore('lessons', { keyPath: 'id' });
      lessons.createIndex('file', 'fileKey');
      lessons.createIndex('progress', ['fileKey', 'revision']);
      db.createObjectStore('sources', { keyPath: 'id' }).createIndex('order', 'order', {
        unique: true,
      });
      db.createObjectStore('sourceBodies');
      db.createObjectStore('state');
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

// The operation must enqueue its first requests synchronously. A later request
// may depend on an earlier read, but only the transaction can confirm the write.
export async function transaction(mode, names, operation) {
  const db = await openHistory();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(names, mode);
      const stores = Object.fromEntries(names.map((name) => [name, tx.objectStore(name)]));
      let result;
      let failure;
      function run(action) {
        try {
          action();
        } catch (error) {
          failure = error;
          tx.abort();
        }
      }
      function read(request, next) {
        request.addEventListener('success', () => run(() => next(request.result)));
      }
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('History transaction aborted.'));
      tx.oncomplete = () => resolve(result);
      run(() =>
        operation(stores, read, (value) => {
          result = value;
        })
      );
    });
  } finally {
    db.close();
  }
}

export function transact(mode, operation, storeName = 'lessons') {
  return transaction(mode, [storeName], (stores, read, done) =>
    read(operation(stores[storeName]), done)
  );
}

export const loadHistory = () => transact('readonly', (store) => store.getAll());
export const saveResult = (result) => transact('readwrite', (store) => store.put(result));

export function practiceSnapshot(fileKey) {
  return transaction(
    'readonly',
    ['state', 'lessons', 'sources'],
    ({ state, lessons, sources }, read, done) => {
      const rows = lessons.index('file').getAll(fileKey);
      const source = sources.get(fileKey);
      read(state.get('generation'), (generation) => {
        done({ generation: generation ?? 0, records: rows.result, source: source.result });
      });
    }
  );
}

export function commitScores(scores, generation) {
  return transaction('readwrite', ['state', 'lessons'], ({ state, lessons }, read, done) => {
    read(state.get('generation'), (current) => {
      if (generation !== (current ?? 0)) return done(false);
      for (const score of scores) lessons.put(score);
      done(true);
    });
  });
}

export function clearHistory() {
  return transaction('readwrite', ['state', 'lessons'], ({ state, lessons }) => {
    lessons.clear();
    state.put(crypto.randomUUID(), 'generation');
  });
}
