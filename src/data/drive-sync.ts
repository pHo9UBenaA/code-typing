import { isPinnedGitHubFile } from './github.ts';
import type { Metrics } from '../practice/progress.ts';

type Account = Readonly<{ permissionId: string; emailAddress: string }>;
type Result = Metrics & Readonly<{ id: string; date: number; permalink?: string }>;
type History = Readonly<{
  permissionId: string;
  results: readonly Result[];
  deletedIds: readonly string[];
}>;
type LocalResult = { readonly [Field in keyof Result]: unknown };
type QueuedChange = Readonly<{
  permissionId: string;
  type: string;
  results?: readonly LocalResult[];
  ids?: readonly unknown[];
}>;

const uuidV4 = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

function requireResultId(id: unknown) {
  if (typeof id !== 'string' || !uuidV4.test(id)) throw new Error('Invalid lesson result ID.');
  return id;
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function syncableResult({
  id,
  date,
  elapsed,
  inputs,
  mistakes,
  corrections,
  permalink,
}: LocalResult): Result {
  const resultId = requireResultId(id);
  if (
    !isCount(date) ||
    !isCount(inputs) ||
    !isCount(mistakes) ||
    !isCount(corrections) ||
    typeof elapsed !== 'number' ||
    !Number.isFinite(elapsed) ||
    elapsed < 0
  )
    throw new Error('Invalid lesson result metrics.');
  const result = { id: resultId, date, elapsed, inputs, mistakes, corrections };
  if (permalink === undefined) return result;
  if (!isPinnedGitHubFile(permalink)) throw new Error('Invalid lesson result permalink.');
  return { ...result, permalink };
}

function requireAccount(permissionId: unknown): asserts permissionId is string {
  if (typeof permissionId !== 'string' || !permissionId.trim())
    throw new Error('Missing Drive account ID.');
}

function destinationFrom(aboutUser: unknown): Account {
  const user = aboutUser && typeof aboutUser === 'object' ? aboutUser : {};
  const permissionId = 'permissionId' in user && user.permissionId;
  const emailAddress = 'emailAddress' in user && user.emailAddress;
  requireAccount(permissionId);
  if (typeof emailAddress !== 'string' || !emailAddress.trim())
    throw new Error('Cannot display the destination account.');
  return { permissionId, emailAddress };
}

export async function lookupDriveDestination(accessToken: string, request: typeof fetch) {
  if (!accessToken) throw new Error('Missing Drive access token.');
  const response = await request(
    'https://www.googleapis.com/drive/v3/about?fields=user(permissionId,emailAddress)',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    }
  );
  if (!response.ok) throw new Error('Could not verify the Drive account.');
  const about: unknown = await response.json();
  return destinationFrom(about && typeof about === 'object' && 'user' in about && about.user);
}

export function emptyDriveHistory(permissionId: string): History {
  requireAccount(permissionId);
  return { permissionId, results: [], deletedIds: [] };
}

export function prepareDriveUpload(aboutUser: unknown, localResults: readonly LocalResult[]) {
  const destination = destinationFrom(aboutUser);
  return {
    destination,
    change: {
      permissionId: destination.permissionId,
      type: 'upload' as const,
      results: localResults.map(syncableResult),
    },
  };
}

export function prepareDriveDeletion(aboutUser: Account, history: History) {
  const destination = destinationFrom(aboutUser);
  if (destination.permissionId !== history.permissionId) throw new Error('Drive account mismatch.');
  return {
    destination,
    change: {
      permissionId: destination.permissionId,
      type: 'delete' as const,
      ids: history.results.map((row) => requireResultId(row.id)),
    },
  };
}

export function applyDriveChange(
  verifiedPermissionId: string,
  history: History,
  change: QueuedChange
): History {
  requireAccount(verifiedPermissionId);
  if (history.permissionId !== verifiedPermissionId || change.permissionId !== verifiedPermissionId)
    throw new Error('Drive account mismatch.');
  const deleted = new Set(history.deletedIds);
  if (change.type === 'delete' && change.ids) {
    for (const id of change.ids) deleted.add(requireResultId(id));
    return {
      ...history,
      deletedIds: [...deleted],
      results: history.results.filter((row) => !deleted.has(row.id)),
    };
  }
  if (change.type !== 'upload' || !change.results) throw new Error('Unknown Drive change.');
  const results = new Map(history.results.map((row) => [row.id, row]));
  for (const row of change.results) {
    const result = syncableResult(row);
    if (deleted.has(result.id)) continue;
    const previous = results.get(result.id);
    if (
      previous &&
      (previous.permalink !== result.permalink ||
        previous.date !== result.date ||
        previous.elapsed !== result.elapsed ||
        previous.inputs !== result.inputs ||
        previous.mistakes !== result.mistakes ||
        previous.corrections !== result.corrections)
    )
      throw new Error('Conflicting lesson results with the same ID.');
    results.set(result.id, result);
  }
  return { ...history, results: [...results.values()] };
}
