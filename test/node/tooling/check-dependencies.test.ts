import fc from 'fast-check';
import { expect, it, vi } from 'vitest';
import { auditDependencies } from '../../../scripts/check-dependencies/osv.mts';

const locked = [{ dependencies: { example: { version: '1.0.0' } } }];
const query = { package: { ecosystem: 'npm', name: 'example' }, version: '1.0.0' };
function queryBody(options?: RequestInit) {
  if (typeof options?.body !== 'string') throw new Error('Expected a JSON request body');
  const body: unknown = JSON.parse(options.body);
  if (!body || typeof body !== 'object' || !('queries' in body) || !Array.isArray(body.queries)) {
    throw new Error('Expected an OSV query batch');
  }
  const queries: unknown[] = body.queries;
  return { queries };
}

it('only sends resolved identities, including aliases and transitive, dev and optional packages', async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValue(Response.json({ results: [{}, {}, {}] }));
  const input = [
    {
      path: '/private/project',
      dependencies: {
        alias: {
          from: 'example',
          version: '1.0.0',
          dependencies: { child: { from: '@scope/child', version: '12.34.56' } },
        },
      },
      devDependencies: { example: { version: '1.0.0', path: '/private/project/modules/example' } },
      optionalDependencies: { opt: { version: '3.0.0-beta.1+build.2' } },
    },
  ];
  await expect(auditDependencies(input, fetch)).resolves.toEqual([]);
  const [url, options] = fetch.mock.calls[0] ?? [];
  expect(url).toBe('https://api.osv.dev/v1/querybatch');
  expect(options).toMatchObject({
    method: 'POST',
    redirect: 'error',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
  });
  expect(options?.signal).toBeInstanceOf(AbortSignal);
  expect(queryBody(options).queries).toHaveLength(3);
  expect(queryBody(options).queries).toEqual(
    expect.arrayContaining([
      query,
      { package: { ecosystem: 'npm', name: '@scope/child' }, version: '12.34.56' },
      { package: { ecosystem: 'npm', name: 'opt' }, version: '3.0.0-beta.1+build.2' },
    ])
  );
});

it('continues only queries that have another page and logs unique findings without raw control characters', async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(
      Response.json({ results: [{ vulns: [{ id: 'OSV-1' }], next_page_token: 'next' }, {}] })
    )
    .mockResolvedValueOnce(
      Response.json({
        results: [{ vulns: [{ id: 'OSV-1' }, { id: 'OSV-2\n\u202e\x1b[31m::test' }] }],
      })
    );
  const input = [{ dependencies: { example: { version: '1.0.0' }, other: { version: '2.0.0' } } }];
  expect(await auditDependencies(input, fetch)).toEqual([
    'example@1.0.0: OSV-1',
    'example@1.0.0: OSV-2\\u{a}\\u{202e}\\u{3a}\\u{3a}test',
  ]);
  expect(queryBody(fetch.mock.calls[1]?.[1])).toEqual({
    queries: [{ ...query, page_token: 'next' }],
  });
  expect(fetch).toHaveBeenCalledTimes(2);
});

it.each([
  [{}, 'Expected a JSON array'],
  [[null], 'Expected a JSON object'],
  [[], 'No locked packages found'],
  [
    [{ devDependencies: { private: { from: 'https://registry.invalid/pkg', version: '1.0.0' } } }],
    'Unsupported locked package',
  ],
  [[{ dependencies: { example: { version: 'file:1.2.3' } } }], 'Unsupported locked package'],
  [[{ dependencies: { example: { version: '1.2.3/path' } } }], 'Unsupported locked package'],
  [[{ dependencies: { example: { version: ['1.0.0'] } } }], 'Unsupported locked package'],
  [
    [{ dependencies: { example: { version: `1.0.0-${'x'.repeat(251)}` } } }],
    'Unsupported locked package',
  ],
  [
    [{ dependencies: { example: { from: 'x'.repeat(215), version: '1.0.0' } } }],
    'Unsupported locked package',
  ],
  [
    [{ dependencies: { example: { from: ['example'], version: '1.0.0' } } }],
    'Unsupported locked package',
  ],
])('rejects unusable dependency reports before sending a request', async (input, message) => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  await expect(auditDependencies(input, fetch)).rejects.toThrow(message);
  expect(fetch).not.toHaveBeenCalled();
});

it.each([
  [() => Response.json({}, { status: 503 }), 'Unexpected OSV response (HTTP 503)'],
  [() => new Response('{}'), 'Unexpected OSV response (HTTP 200)'],
  [() => new Response(new TextEncoder().encode('{}')), 'Unexpected OSV response (HTTP 200)'],
  [
    () => new Response(null, { headers: { 'content-type': 'application/json' } }),
    'Empty OSV response',
  ],
  [
    () => new Response('not json', { headers: { 'content-type': 'application/json' } }),
    'Invalid JSON from OSV',
  ],
  [() => Response.json({ results: [{}], error: 'rejected' }), 'OSV returned an error'],
  [() => Response.json({ results: [] }), 'OSV result count does not match queries'],
  [() => Response.json({ results: [{ error: 'failed' }] }), 'Unexpected OSV query result'],
  [() => Response.json({ results: [{ vulns: [{ id: ' ' }] }] }), 'Missing OSV vulnerability ID'],
  [() => Response.json({ results: [{ next_page_token: 13 }] }), 'Invalid OSV pagination token'],
  [
    () => Response.json({ results: [{}], extra: 'x'.repeat(4 * 1024 * 1024) }),
    'OSV response exceeds 4 MiB',
  ],
])('fails closed on invalid or unavailable OSV responses', async (response, message) => {
  await expect(auditDependencies(locked, async () => response())).rejects.toThrow(message);
});

it('rejects an oversized pagination token before another request', async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json({ results: [{ next_page_token: 'x'.repeat(4097) }] }));
  await expect(auditDependencies(locked, fetch)).rejects.toThrow('Invalid OSV pagination');
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('bounds repeated and endlessly changing pagination tokens', async () => {
  const repeat = vi
    .fn<typeof globalThis.fetch>()
    .mockImplementation(async () => Response.json({ results: [{ next_page_token: 'again' }] }));
  await expect(auditDependencies(locked, repeat)).rejects.toThrow('Invalid OSV pagination');
  expect(repeat).toHaveBeenCalledTimes(2);
  const endless = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => {
    const calls = endless.mock.calls.length;
    if (calls > 101) throw new Error('Mock ran beyond the pagination limit');
    return Response.json({ results: [{ next_page_token: String(calls) }] });
  });
  await expect(auditDependencies(locked, endless)).rejects.toThrow('Too many OSV pages');
  expect(endless).toHaveBeenCalledTimes(100);
});

it('queries every unique package once in bounded batches for generated dependency lists', async () => {
  const versions = fc.uniqueArray(fc.nat({ max: 1000 }), { minLength: 1, maxLength: 200 });
  await fc.assert(
    fc.asyncProperty(versions, async (numbers) => {
      const dependencies = Object.fromEntries(
        numbers.map((number) => [`pkg-${number}`, { version: '1.0.0' }])
      );
      const fetch = vi
        .fn<typeof globalThis.fetch>()
        .mockImplementation(async (_url, options) =>
          Response.json({ results: queryBody(options).queries.map(() => ({})) })
        );
      await expect(auditDependencies([{ dependencies }], fetch)).resolves.toEqual([]);
      const batches = fetch.mock.calls.map(([, options]) => queryBody(options).queries);
      expect(batches.map((batch) => batch.length)).toEqual(
        numbers.length <= 100 ? [numbers.length] : [100, numbers.length - 100]
      );
      expect(
        batches
          .flat()
          .map((item) => {
            if (!item || typeof item !== 'object' || !('package' in item))
              throw new Error('Missing package');
            const pkg = item.package;
            if (!pkg || typeof pkg !== 'object' || !('name' in pkg) || typeof pkg.name !== 'string')
              throw new Error('Missing package name');
            return pkg.name;
          })
          .toSorted()
      ).toEqual(Object.keys(dependencies).toSorted());
    }),
    {
      examples: [1, 99, 100, 101, 200].map((length): [number[]] => [
        Array.from({ length }, (_, index) => index),
      ]),
      numRuns: 20,
    }
  );
});

it('does not send generated malformed JSON dependency entries to OSV', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.oneof(
        fc.integer(),
        fc.boolean(),
        fc.array(fc.jsonValue()),
        fc.dictionary(fc.string(), fc.jsonValue())
      ),
      async (value) => {
        const request = vi.fn<typeof globalThis.fetch>();
        for (const entry of [
          { from: value, version: '1.0.0' },
          { from: 'example', version: value },
        ]) {
          await expect(
            auditDependencies([{ dependencies: { example: entry } }], request)
          ).rejects.toThrow('Unsupported locked package');
        }
        expect(request).not.toHaveBeenCalled();
      }
    )
  );
});

it('does not treat malformed OSV result entries as an empty finding list', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.jsonValue().filter((value) => typeof value !== 'string'),
      async (id) => {
        const request = async () => Response.json({ results: [{ vulns: [{ id }] }] });
        await expect(auditDependencies(locked, request)).rejects.toThrow(
          'Missing OSV vulnerability ID'
        );
      }
    )
  );
});
