import {
  checkpointKey,
  defaultLimits,
  segmentCount,
  SourceError,
  type Limits,
  type LayoutOptions,
} from '../practice/source.ts';
import { parseGitHubLink } from './github.ts';
import {
  transact,
  transaction,
  storedSource,
  storedSources,
  type Metadata,
} from './indexeddb-history.ts';
export type { Metadata };

export type SourceInput = Readonly<{ name: string; text: string; permalink?: string }>;
export type SavedSource = Metadata & { text: string };
type ImportOptions = Pick<LayoutOptions, 'enterLines'> & { limits?: Limits };
type ImportResult = { source: SavedSource; created: boolean };

export const example = {
  id: 'example-filter',
  name: 'Filter an array',
  text: 'const scores = [12, 8, 15];\n\nconst passing = scores.filter(score => score >= 10);',
  total: 1,
};

const sourceStores = ['sources', 'sourceBodies'] as const;

export async function getSource(id: string) {
  const snapshot = await transaction<{ metadata: Metadata | undefined; body: unknown }>(
    'readonly',
    sourceStores,
    (tx, read, done) => {
      const metadata: IDBRequest<unknown> = tx.objectStore('sources').get(id);
      read<unknown>(tx.objectStore('sourceBodies').get(id), (body) =>
        done({ metadata: storedSource(metadata.result), body })
      );
    }
  );
  if (!snapshot.metadata) return undefined;
  if (!(snapshot.body instanceof ArrayBuffer)) throw new Error('Invalid lesson body');
  const stream = new Blob([snapshot.body]).stream().pipeThrough(new DecompressionStream('gzip'));
  const bytes = await new Response(stream).arrayBuffer();
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  return { ...snapshot.metadata, text };
}

export const listSources = async () =>
  storedSources(
    await transact<unknown[]>('readonly', (store) => store.index('order').getAll(), 'sources')
  );

function requireCurrent(current: Metadata | undefined, source: Metadata) {
  if (current?.revision !== source.revision)
    throw new SourceError('This lesson changed in another tab. Reload to continue.');
}

export function forgetSource(source: Metadata) {
  return transaction('readwrite', sourceStores, (tx, read) => {
    const sources = tx.objectStore('sources');
    const sourceBodies = tx.objectStore('sourceBodies');
    read<unknown>(sources.get(source.id), (current) => {
      requireCurrent(storedSource(current), source);
      sources.delete(source.id);
      sourceBodies.delete(source.id);
    });
  });
}

export class ConfirmationRequired extends Error {}

export async function resizeSource(source: SavedSource, limits: Limits, confirmed = false) {
  const current = source.limits;
  if (current.maxLines === limits.maxLines && current.maxPoints === limits.maxPoints) return source;
  return replaceRevision(
    { ...source, limits, total: segmentCount(source.text, limits) },
    confirmed
  );
}

export const resetProgress = (source: SavedSource) => replaceRevision(source, true);

function replaceRevision({ text, ...metadata }: SavedSource, confirmed: boolean) {
  return transaction<SavedSource>('readwrite', ['sources', 'lessons'], (tx, read, done) => {
    const sources = tx.objectStore('sources');
    const progress =
      !confirmed &&
      tx.objectStore('lessons').index('progress').getKey([metadata.id, metadata.revision]);
    read<unknown>(sources.get(metadata.id), (current) => {
      requireCurrent(storedSource(current), metadata);
      if (progress && progress.result !== undefined)
        throw new ConfirmationRequired('Reset requires confirmation');
      const updated = { ...metadata, revision: crypto.randomUUID() };
      sources.put(updated);
      done({ ...updated, text });
    });
  });
}

function sourceIdentity({ name, text, permalink }: SourceInput) {
  if (!permalink) return ['local', name, text];
  const { owner, repo, sha, encodedPath } = parseGitHubLink(permalink);
  return ['github', owner.toLowerCase(), repo.toLowerCase(), sha, ...encodedPath];
}

export async function importSource(
  input: SourceInput,
  { enterLines, limits = defaultLimits }: ImportOptions = {}
) {
  const { name, text, permalink } = input;
  const id = await checkpointKey(JSON.stringify(sourceIdentity(input)));
  const existing = storedSource(
    await transact<unknown>('readonly', (store) => store.get(id), 'sources')
  );
  if (existing) return { source: { ...existing, text }, created: false };
  if (!/[^ \t\n]/.test(text) && !(enterLines === 'all' && text.includes('\n')))
    throw new SourceError('This file has nothing to type.');

  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  // WebKit can fail to persist Blob values in IndexedDB.
  const body = await new Response(stream).arrayBuffer();
  const total = segmentCount(text, limits);
  return transaction<ImportResult>('readwrite', sourceStores, (tx, read, done) => {
    const sources = tx.objectStore('sources');
    const sourceBodies = tx.objectStore('sourceBodies');
    // Another tab may have registered the same source while compression was running.
    const duplicate: IDBRequest<unknown> = sources.get(id);
    read(sources.index('order').openCursor(null, 'prev'), (last) => {
      const saved = storedSource(duplicate.result);
      if (saved) return done({ source: { ...saved, text }, created: false });
      const order = Number(last?.key ?? 0) + 1;
      const metadata = { id, order, name, total, permalink, limits, revision: crypto.randomUUID() };
      sources.add(metadata);
      sourceBodies.put(body, id);
      done({ source: { ...metadata, text }, created: true });
    });
  });
}

export async function registerSource(input: SourceInput, options?: ImportOptions) {
  return (await importSource(input, options)).source;
}
