import { isPinnedGitHubFile } from './github.js';

const uuidV4 = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

function requireResultId(id) {
  if (typeof id !== 'string' || !uuidV4.test(id)) throw new Error('Invalid lesson result ID.');
  return id;
}

function syncableResult({ id, date, elapsed, inputs, mistakes, corrections, permalink }) {
  requireResultId(id);
  if (
    ![date, inputs, mistakes, corrections].every(
      (value) => Number.isSafeInteger(value) && value >= 0
    ) ||
    !Number.isFinite(elapsed) ||
    elapsed < 0
  )
    throw new Error('Invalid lesson result metrics.');
  const result = { id, date, elapsed, inputs, mistakes, corrections };
  if (permalink === undefined) return result;
  if (!isPinnedGitHubFile(permalink)) throw new Error('Invalid lesson result permalink.');
  return { ...result, permalink };
}

function requireAccount(permissionId) {
  if (typeof permissionId !== 'string' || !permissionId.trim())
    throw new Error('Missing Drive account ID.');
}

function destinationFrom(aboutUser) {
  const { permissionId, emailAddress } = aboutUser ?? {};
  requireAccount(permissionId);
  if (typeof emailAddress !== 'string' || !emailAddress.trim())
    throw new Error('Cannot display the destination account.');
  return { permissionId, emailAddress };
}

export async function lookupDriveDestination(accessToken, request) {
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
  const about = await response.json();
  return destinationFrom(about.user);
}

export function emptyDriveHistory(permissionId) {
  requireAccount(permissionId);
  return { permissionId, results: [], deletedIds: [] };
}

export function prepareDriveUpload(aboutUser, localResults) {
  const destination = destinationFrom(aboutUser);
  return {
    destination,
    change: {
      permissionId: destination.permissionId,
      type: 'upload',
      results: localResults.map(syncableResult),
    },
  };
}

export function prepareDriveDeletion(aboutUser, history) {
  const destination = destinationFrom(aboutUser);
  if (destination.permissionId !== history.permissionId) throw new Error('Drive account mismatch.');
  return {
    destination,
    change: {
      permissionId: destination.permissionId,
      type: 'delete',
      ids: history.results.map((row) => requireResultId(row.id)),
    },
  };
}

export function applyDriveChange(verifiedPermissionId, history, change) {
  requireAccount(verifiedPermissionId);
  if (history.permissionId !== verifiedPermissionId || change.permissionId !== verifiedPermissionId)
    throw new Error('Drive account mismatch.');
  const deleted = new Set(history.deletedIds);
  if (change.type === 'delete') {
    for (const id of change.ids) deleted.add(requireResultId(id));
    return {
      ...history,
      deletedIds: [...deleted],
      results: history.results.filter((row) => !deleted.has(row.id)),
    };
  }
  if (change.type !== 'upload') throw new Error('Unknown Drive change.');
  const results = new Map(history.results.map((row) => [row.id, row]));
  for (const row of change.results) {
    const result = syncableResult(row);
    if (deleted.has(result.id)) continue;
    const previous = results.get(result.id);
    if (
      previous &&
      (previous.permalink !== result.permalink ||
        Object.keys(result).some((key) => previous[key] !== result[key]))
    )
      throw new Error('Conflicting lesson results with the same ID.');
    results.set(result.id, result);
  }
  return { ...history, results: [...results.values()] };
}
