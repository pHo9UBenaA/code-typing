import { expect, it, vi } from 'vitest';
import fc from 'fast-check';
import {
  lookupDriveDestination,
  prepareDriveUpload,
  prepareDriveDeletion,
  emptyDriveHistory,
  applyDriveChange,
} from '../../../src/data/drive-sync.ts';

const first = '00000000-0000-4000-8000-000000000001';
const second = '00000000-0000-4000-8000-000000000002';
const metrics = (id: string) => ({
  id,
  date: 1_000,
  elapsed: 12.5,
  inputs: 6,
  mistakes: 1,
  corrections: 1,
});
const accountA = { permissionId: 'A', emailAddress: 'a@example.test' };
const accountB = { permissionId: 'B', emailAddress: 'b@example.test' };
const permalink = `https://github.com/example/demo/blob/${'1'.repeat(40)}/hello.js`;

it('resolves each token separately and only returns the account fields needed for confirmation', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ user: { ...accountA, displayName: 'ignored' } }))
    .mockResolvedValueOnce(Response.json({ user: accountB }));
  const a = await lookupDriveDestination('synthetic-a', request);
  const b = await lookupDriveDestination('synthetic-b', request);
  expect([a, b]).toEqual([accountA, accountB]);
  for (const [i, token] of ['synthetic-a', 'synthetic-b'].entries()) {
    expect(request).toHaveBeenNthCalledWith(
      i + 1,
      'https://www.googleapis.com/drive/v3/about?fields=user(permissionId,emailAddress)',
      {
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
      }
    );
  }
  const pending = prepareDriveUpload(a, [metrics(first)]).change;
  expect(() =>
    applyDriveChange(b.permissionId, emptyDriveHistory(b.permissionId), pending)
  ).toThrow('account');
});

it('accepts zero metrics and a complete case-insensitive UUID, not a string containing one', () => {
  const id = 'ABCDEFAB-CDEF-4ABC-ABCD-ABCDEFABCDEF';
  const row = { id, date: 0, inputs: 0, mistakes: 0, corrections: 0, elapsed: 0 };
  const upload = (values: { id?: unknown; elapsed?: unknown }) =>
    prepareDriveUpload(accountA, [{ ...row, ...values }]);
  expect(upload({}).change.results).toEqual([row]);
  for (const invalid of [`prefix${id}`, `${id}suffix`, [id]]) {
    expect(() => upload({ id: invalid })).toThrow('Invalid lesson result ID');
  }
  expect(() => upload({ elapsed: -1 })).toThrow('Invalid lesson result metrics');
});

it('rejects blank accounts even when the stored and queued identities match', () => {
  expect(() => emptyDriveHistory(' ')).toThrow('Missing Drive account ID');
  expect(() => prepareDriveUpload({ ...accountA, emailAddress: ' ' }, [])).toThrow(
    'destination account'
  );
  expect(() =>
    applyDriveChange(
      ' ',
      { ...emptyDriveHistory('A'), permissionId: ' ' },
      { permissionId: ' ', type: 'delete', ids: [] }
    )
  ).toThrow('Missing Drive account ID');
  expect(() =>
    applyDriveChange('A', emptyDriveHistory('B'), prepareDriveUpload(accountA, []).change)
  ).toThrow('Drive account mismatch');
});

it('does not strip a pinned reference by replaying a result without its permalink', () => {
  const pinned = prepareDriveUpload(accountA, [{ ...metrics(first), permalink }]).change;
  const history = applyDriveChange('A', emptyDriveHistory('A'), pinned);
  const local = prepareDriveUpload(accountA, [metrics(first)]).change;
  expect(() => applyDriveChange('A', history, local)).toThrow('Conflicting lesson results');
});

it('cannot prepare a destination after a missing token, denied lookup or incomplete response', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response('private error', { status: 401 }))
    .mockResolvedValueOnce(Response.json({ user: { emailAddress: 'a@example.test' } }));
  await expect(lookupDriveDestination('', request)).rejects.toThrow('token');
  expect(request).not.toHaveBeenCalled();
  await expect(lookupDriveDestination('expired', request)).rejects.toThrow(
    'Could not verify the Drive account.'
  );
  await expect(lookupDriveDestination('synthetic', request)).rejects.toThrow('account ID');
});

it('previews the actual account and batch without persisting anything or including local-only fields', () => {
  const local = Object.freeze({
    ...metrics(first),
    fileKey: 'private hash',
    segment: 2,
    filename: 'private name',
    typed: 'private input',
    permalink,
  });
  const preview = prepareDriveUpload(accountA, [local]);
  expect(preview.destination).toEqual(accountA);
  expect(preview.change).toEqual({
    permissionId: 'A',
    type: 'upload',
    results: [{ ...metrics(first), permalink }],
  });
  expect(local.fileKey).toBe('private hash');
  expect(emptyDriveHistory('A').results).toEqual([]);
});

it('rejects A’s queued upload and deletion with B’s identity, but permits a newly confirmed copy', () => {
  const profile = [metrics(first)];
  const uploadA = prepareDriveUpload(accountA, profile).change;
  const savedA = applyDriveChange('A', emptyDriveHistory('A'), uploadA);
  const deleteA = prepareDriveDeletion(accountA, savedA).change;
  for (const queued of [uploadA, deleteA]) {
    expect(() => applyDriveChange('B', emptyDriveHistory('B'), queued)).toThrow('account');
    expect(() => applyDriveChange('B', savedA, queued)).toThrow('account');
  }
  expect(() => prepareDriveDeletion(accountB, savedA)).toThrow('account');
  const copyB = applyDriveChange(
    'B',
    emptyDriveHistory('B'),
    prepareDriveUpload(accountB, profile).change
  );
  expect(copyB).toMatchObject({ permissionId: 'B', results: profile });
  expect(savedA.results).toEqual(profile);
  expect(applyDriveChange('A', savedA, deleteA).results).toEqual([]);
  expect(copyB.results).toEqual(profile);
});

it('does not resurrect deleted results on stale replay or delete later lessons on a deletion retry', () => {
  const old = prepareDriveUpload(accountA, [metrics(first)]).change;
  const history = applyDriveChange('A', emptyDriveHistory('A'), old);
  const removal = prepareDriveDeletion(accountA, history).change;
  const cleared = applyDriveChange('A', history, removal);
  expect(cleared).toEqual({ permissionId: 'A', results: [], deletedIds: [first] });
  const offline = prepareDriveUpload(accountA, [metrics(first), metrics(second)]).change;
  const merged = applyDriveChange('A', cleared, offline);
  expect(merged.results).toEqual([metrics(second)]);
  expect(applyDriveChange('A', merged, removal)).toEqual(merged);
  expect(applyDriveChange('A', merged, old)).toEqual(merged);
});

it('merges offline batches in either order and deduplicates a lost acknowledgement', () => {
  const batches = fc
    .uniqueArray(fc.uuid({ version: 4 }), { maxLength: 12 })
    .chain((pool) => fc.tuple(fc.subarray(pool), fc.subarray(pool)));
  fc.assert(
    fc.property(batches, ([left, right]) => {
      const a = prepareDriveUpload(accountA, left.map(metrics)).change;
      const b = prepareDriveUpload(accountA, right.map(metrics)).change;
      const submit = (changes: readonly (typeof a)[]) => {
        let history = emptyDriveHistory('A');
        for (const change of changes) history = applyDriveChange('A', history, change);
        return history.results.map((row) => row.id).toSorted((a, b) => a.localeCompare(b, 'en'));
      };
      const expected = [...new Set([...left, ...right])].toSorted();
      expect(submit([a, b, b])).toEqual(expected);
      expect(submit([b, a, a])).toEqual(expected);
    })
  );
});

it('fails closed on a missing destination or conflicting immutable results', () => {
  for (const account of [
    null,
    {},
    { permissionId: '', emailAddress: 'a' },
    { permissionId: 'A' },
  ]) {
    expect(() => prepareDriveUpload(account, [metrics(first)])).toThrow('account');
  }
  const uploaded = applyDriveChange(
    'A',
    emptyDriveHistory('A'),
    prepareDriveUpload(accountA, [metrics(first)]).change
  );
  const clash = prepareDriveUpload(accountA, [{ ...metrics(first), elapsed: 10 }]).change;
  expect(() => applyDriveChange('A', uploaded, clash)).toThrow('Conflicting');
  expect(() => applyDriveChange('', uploaded, clash)).toThrow('account');
  expect(uploaded.results).toEqual([metrics(first)]);
});

it.each(['date', 'inputs', 'mistakes', 'corrections'] as const)(
  'rejects replay with a different %s',
  (field) => {
    const row = metrics(first);
    const history = applyDriveChange(
      'A',
      emptyDriveHistory('A'),
      prepareDriveUpload(accountA, [row]).change
    );
    const replay = prepareDriveUpload(accountA, [{ ...row, [field]: row[field] + 1 }]);
    expect(() => applyDriveChange('A', history, replay.change)).toThrow('Conflicting');
  }
);

it('refuses unrecognized operations and non-result deletion IDs', () => {
  const history = emptyDriveHistory('A');
  for (const type of ['delete', 'upload']) {
    expect(() => applyDriveChange('A', history, { permissionId: 'A', type })).toThrow(
      'Unknown Drive change'
    );
  }
  const unknownOperation = {
    permissionId: 'A',
    type: 'overwrite',
    ids: [first],
    results: [metrics(second)],
  };
  expect(() => applyDriveChange('A', history, unknownOperation)).toThrow('Unknown Drive change');
  expect(() =>
    prepareDriveDeletion(accountA, { ...history, results: [metrics('local filename')] })
  ).toThrow('result ID');
});

it('never serializes arbitrary extra fields, even when keys are added to the local schema', () => {
  fc.assert(
    fc.property(fc.dictionary(fc.string(), fc.jsonValue()), (extra) => {
      const record = { ...extra, ...metrics(first), permalink: undefined };
      expect(prepareDriveUpload(accountA, [record]).change.results).toEqual([metrics(first)]);
    })
  );
});

it.each([
  { id: 'typed text' },
  { mistakes: {} },
  { date: -1 },
  { elapsed: Infinity },
  { inputs: 1.5 },
  { corrections: 'clipboard' },
  { permalink: 'https://example.org/private' },
  { permalink: permalink + '?access_token=secret' },
  { permalink: permalink.replace('/blob/', '/tree/') },
])('rejects invalid values in whitelisted fields', (bad) => {
  expect(() => prepareDriveUpload(accountA, [{ ...metrics(first), ...bad }])).toThrow('result');
});
