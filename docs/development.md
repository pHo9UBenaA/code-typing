# Development checks

## Setup

Use the Node.js and pnpm versions in [`package.json`](../package.json). Install dependencies from the repository root:

```sh
pnpm install --frozen-lockfile
```

Before running Vitest or using the pre-commit hook, install Chromium's headless shell:

```sh
pnpm exec playwright install --only-shell chromium
```

Vite prepares the Quint grammar when it resolves the syntax loader, including in production builds and browser tests. Node-only tests and benchmarks do not need it. A cold build supports macOS or Linux (arm64 or x86_64). It needs Bash, curl, tar, gzip, `sha256sum` or `shasum`, and access to GitHub for the grammar, Tree-sitter CLI and WASI SDK (over 100 MB in total). Run `pnpm run setup:quint-grammar` to prepare it before working offline. Only the verified WASM is cached, in `.cache/grammars/` and `${XDG_CACHE_HOME:-$HOME/.cache}/code-typing/` for fresh checkouts and pre-commit snapshots.

Run `pnpm dev` for local practice or `pnpm build` to generate the static site in `dist/`. Serve the site over HTTPS or localhost.

## Local checks

To check formatting, lint, and test coverage before pushing, run from the repository root:

```sh
pnpm run ci
pnpm test
```

`pnpm run ci` checks formatting, lint rules, and TypeScript diagnostics without modifying files. Vite builds do not type-check. Use `pnpm check` to apply formatting and lint fixes, or `pnpm format` and `pnpm lint` to run either tool separately. Fix violations at their source; do not use suppression directives, including in tests.

Place Vitest tests in `test/node/` or `test/browser/` according to the runtime they need. `pnpm test` requires 90% V8 coverage per JavaScript or TypeScript file in `src/` and `scripts/` for lines, statements, branches, and functions. Shell scripts have behavior tests but are not part of these percentages. Use `pnpm run test:vitest` to run the same suite without coverage.

To audit locked dependencies for known vulnerabilities, run:

```sh
pnpm run check:dependencies
```

The command runs `pnpm audit` and an OSV audit. The OSV check sends locked package names and versions, including development and optional dependencies, to `api.osv.dev`, not the lockfile or installation paths.

## Where to add code

Put page-specific Preact components in `src/ui/home/` or `src/ui/practice/`, and shared controls in `src/ui/shared/`. In the practice surface, the native input adapter owns the textarea value and character highlighting; do not also render those from JSX.

`oxlint.config.mts` selects per-file checks from the installed React Doctor registry, including opt-in rules for JSX, hooks, accessibility, security and performance. It keeps Preact's native DOM conventions and excludes project scans that require the React Doctor CLI. After an upgrade, compare `pnpm exec oxlint --rules` with `pnpm exec oxlint --print-config`, verify new rules against native Preact, and run `pnpm run ci` and `pnpm run test:hook`. The GitHub picker browser test measures actual updates; linting alone cannot count renders.

Put file, storage, and network access in `src/data/`; these modules must not depend on the UI. Keep typing and scoring rules in `src/practice/`, independent of both. Tests follow the same boundaries under `test/`. See [Practice state and storage](practice-state.md) for ownership, transaction boundaries and the failure cases to exercise.

## Syntax grammars

Optional targets use `web-tree-sitter` and the JavaScript, TypeScript, Python and Quint grammar WASMs. Vite emits the core and grammars as separate same-origin assets; the worker receives only the selected grammar URL. Serve the entire `dist/` directory, including `assets/` and `licenses/`. The first opt-in parses the entire local source off the UI thread, before projection onto existing segment boundaries; changing options reuses the ranges for that lesson. Neither ordinary practice nor GitHub import needs a parser service.

To update [the Quint grammar](https://github.com/gruhn/tree-sitter-quint/tree/release):

1. Pin the new `release` commit and its source archive SHA-256 in `scripts/setup-quint-grammar.sh`. Review any upstream `LICENSE` changes and update `public/licenses/tree-sitter-quint.txt` if needed.
2. Run `pnpm run setup:quint-grammar --rebuild` to bypass both caches. If the output changes, review the reported SHA-256, update `wasm_sha` and rerun the command. A checksum mismatch leaves existing caches untouched.
3. Run `pnpm exec playwright test test/e2e/syntax-options.spec.ts -g code.qnt` before committing. Do not commit the WASM.

When updating grammars, run the real-WASM tests in `test/browser/practice/syntax.test.ts` and the end-to-end suite, and update their distributed licenses. The native Node bindings in the grammar packages are not used or built. If a grammar update changes practice targets, version filtered checkpoints rather than reinterpreting old progress.

## Git hooks

Install Go before enabling the pre-commit hook. The setup command installs Betterleaks in the repository's ignored `.tools/bin/` directory; no `PATH` change is needed.

```sh
pnpm run setup:betterleaks
git config --local core.hooksPath .githooks
```

Pre-commit scans the staged diff for secrets, then checks formatting, lint, and the Vitest suite in a temporary copy of the index with a frozen install. Unstaged fixes do not mask failures. A cold install needs network access; no GitHub login is required.

Run `pnpm run check:secrets` for a standalone tracked-files scan. Disable the hook with `git config --local --unset core.hooksPath`.

## Additional CI tests

Every push to `main` starts an independent run. To run the CI suites and mutation tests locally, install [Betterleaks](#git-hooks), the [browsers](#end-to-end) and the [workflow lint tools](#workflow-lint), then run `pnpm run verify` from the repository root. CI also scans the pushed commit range for secrets.

### Generated cases and progress checks

The hook uses short input sequences, pairwise typing options and a fixed IndexedDB trace. `pnpm run test:extended` runs Vitest once with coverage, larger generated samples, three-way typing options and Quint traces. To reproduce a fast-check failure, pass the reported `seed` and `path` to the failing `fc.assert` and rerun the same suite.

- `pnpm run test:conformance` replays the fixed save, abort, retry and reset sequence without Quint.
- `pnpm run test:formal` checks the [Quint model](../test/formal/progress.qnt), checks the fixed trace against it and replays generated traces in Chromium. To reproduce a CI run, set `QUINT_SEED` to the run ID printed in the log.

The formal and extended commands download a checksum-pinned Quint binary on first use (Linux or macOS, x64 or arm64). The model checks every reachable transition for one segment and one pending save, including a reset before a delayed write. It does not model arbitrary browser scheduling or Drive sync.

### Input performance

Run `pnpm run bench` twice to compare insertions against the preceding local run. Remove `.cache/bench/` to reset the baseline. CI compares against the latest compatible cached results when available. Timing differences are reported, not gated.

### Git integration

To test the pre-commit hook against commits in a disposable repository, install Betterleaks as described in [Git hooks](#git-hooks), then run:

```sh
pnpm run test:hook
```

### End-to-end

To test the production build across all three browser engines, install Chromium as described in [Setup](#setup), then run:

```sh
pnpm exec playwright install firefox webkit
pnpm run test:e2e
```

GitHub navigation uses local API fixtures, not a live repository. When updating Playwright, also update the pinned Playwright image in both [CI](../.github/workflows/ci.yml) and [Mutation tests](../.github/workflows/mutation.yml) to the matching version.

### Mutation

On GitHub, select **Actions → Mutation tests → Run workflow**. This workflow runs only on request and does not block Pages deployments.

To run mutation tests locally:

```sh
pnpm run test:mutation
```

Local and manual workflow runs reuse compatible Mutator snapshots and verify the full suite; a cache miss runs it from scratch. A full-suite score below 90% fails the run; 90% to below 95% passes with a low rating, and 95% or more rates high. Critical sources have a separate gate: undetected mutations in lesson input, progress calculation, Drive sync, local file reading, or saved lesson identity fail regardless of the overall score. Do not lower a gate or mark a survivor accepted just to make the tests pass.

## Workflow lint

After changing a workflow, run the local audit from the repository root. Install `ghalint`, `zizmor`, `actionlint`, and `shellcheck` on `PATH`. Online checks use `GH_TOKEN`, `GITHUB_TOKEN`, `ZIZMOR_GITHUB_TOKEN`, or an authenticated `gh` CLI.

```sh
pnpm run check:actions
```

Pin workflow actions to full commit SHAs and include the corresponding release tag in a comment.
