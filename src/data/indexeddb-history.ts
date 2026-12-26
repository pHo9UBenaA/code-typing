import type { Metrics } from '../practice/progress.ts';
import { validLimits, type Limits } from '../practice/source.ts';

export type Metadata = Readonly<{
  id: string;
  name: string;
  order: number;
  total: number;
  permalink: string | undefined;
  limits: Limits;
  revision: string;
}>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMetadata(value: unknown): value is Metadata {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.order === 'number' &&
    typeof value.total === 'number' &&
    (value.permalink === undefined || typeof value.permalink === 'string') &&
    validLimits(value.limits) &&
    typeof value.revision === 'string'
  );
}

export function storedSource(value: unknown) {
  if (value === undefined || isMetadata(value)) return value;
  throw new Error('Invalid stored lesson');
}

export function storedSources(values: unknown) {
  if (Array.isArray(values) && values.every(isMetadata)) return values;
  throw new Error('Invalid lesson library');
}

export type Score = Metrics &
  Readonly<{
    id: string;
    fileKey: string;
    date: number;
    segment: number;
    revision?: string;
    mode?: string;
    permalink?: string;
  }>;
export type Generation = string | 0;
export type HistoryRow = Pick<Score, 'id'> & Partial<Score>;
export type TimedRow = HistoryRow & Metrics & { date: number };

export function hasMetrics(row: HistoryRow): row is TimedRow {
  return (
    row.date !== undefined &&
    row.inputs !== undefined &&
    row.mistakes !== undefined &&
    row.corrections !== undefined &&
    row.elapsed !== undefined
  );
}

function isHistoryRow(value: unknown): value is HistoryRow {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    ['fileKey', 'revision', 'mode', 'permalink'].every(
      (key) => value[key] === undefined || typeof value[key] === 'string'
    ) &&
    ['segment', 'date', 'inputs', 'mistakes', 'corrections', 'elapsed'].every(
      (key) => value[key] === undefined || typeof value[key] === 'number'
    )
  );
}

function storedRows(values: unknown) {
  if (Array.isArray(values) && values.every(isHistoryRow)) return values;
  throw new Error('Invalid lesson history');
}

function storedGeneration(value: unknown): Generation {
  if (value === undefined) return 0;
  if (typeof value === 'string') return value;
  throw new Error('Invalid history generation');
}

type StoreName = 'lessons' | 'sources' | 'sourceBodies' | 'state';
type Read = <T>(request: IDBRequest<T>, next: (value: T) => void) => void;

function openHistory() {
  return new Promise<IDBDatabase>((resolve, reject) => {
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
export async function transaction<T = void>(
  mode: IDBTransactionMode,
  names: readonly StoreName[],
  operation: (tx: IDBTransaction, read: Read, done: (value: T) => void) => void
) {
  const db = await openHistory();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction([...names], mode);
      let result: T;
      let failure: unknown;
      function run(action: () => void) {
        try {
          action();
        } catch (error) {
          failure = error;
          tx.abort();
        }
      }
      function read<Value>(request: IDBRequest<Value>, next: (value: Value) => void) {
        request.addEventListener('success', () => run(() => next(request.result)));
      }
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('History transaction aborted.'));
      tx.oncomplete = () => resolve(result);
      run(() =>
        operation(tx, read, (value) => {
          result = value;
        })
      );
    });
  } finally {
    db.close();
  }
}

export function transact<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
  storeName: StoreName = 'lessons'
) {
  return transaction<T>(mode, [storeName], (tx, read, done) =>
    read(operation(tx.objectStore(storeName)), done)
  );
}

export const loadHistory = async () =>
  storedRows(await transact<unknown[]>('readonly', (store) => store.getAll()));
export const saveResult = (result: HistoryRow) =>
  transact('readwrite', (store) => store.put(result));

export function practiceSnapshot(fileKey: string) {
  return transaction<{
    generation: Generation;
    records: HistoryRow[];
    source: Metadata | undefined;
  }>('readonly', ['state', 'lessons', 'sources'], (tx, read, done) => {
    const rows: IDBRequest<unknown[]> = tx.objectStore('lessons').index('file').getAll(fileKey);
    const source: IDBRequest<unknown> = tx.objectStore('sources').get(fileKey);
    read<unknown>(tx.objectStore('state').get('generation'), (generation) => {
      done({
        generation: storedGeneration(generation),
        records: storedRows(rows.result),
        source: storedSource(source.result),
      });
    });
  });
}

export function commitScores(scores: readonly Score[], generation: Generation) {
  return transaction<boolean>('readwrite', ['state', 'lessons'], (tx, read, done) => {
    const lessons = tx.objectStore('lessons');
    read<unknown>(tx.objectStore('state').get('generation'), (current) => {
      if (generation !== storedGeneration(current)) return done(false);
      for (const score of scores) lessons.put(score);
      done(true);
    });
  });
}

export function clearHistory() {
  return transaction('readwrite', ['state', 'lessons'], (tx) => {
    tx.objectStore('lessons').clear();
    tx.objectStore('state').put(crypto.randomUUID(), 'generation');
  });
}
