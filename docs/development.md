# Development checks

Use the Node.js and pnpm versions in [`package.json`](../package.json). After installing dependencies, run `pnpm dev` for local practice or `pnpm build` to generate the static site in `dist/`. Serve the site over HTTPS or localhost.

From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm run ci
pnpm test
pnpm run check:dependencies
```

`pnpm test` measures V8 coverage for JavaScript and TypeScript in `src/` and `scripts/`. Each file must reach 85% for lines, statements, branches, and functions. Shell scripts have behavior tests but are not part of these percentages.

`pnpm run ci` checks formatting and lint without modifying files. Use `pnpm check` to apply formatting and lint fixes, or `pnpm format` and `pnpm lint` to run either tool separately.

`pnpm run check:dependencies` runs both the pnpm registry audit and the OSV API audit. The OSV check sends locked package names and versions, including development and optional dependencies, to `api.osv.dev`, not the lockfile or installation paths.

## Where to add code

Keep DOM rendering and event handling in `src/ui/`. Put file, storage, and network access in `src/data/`; these modules must not depend on the UI. Keep typing and scoring rules in `src/practice/`, independent of both. Tests follow the same boundaries under `test/`.

## Git hooks

Install Go before enabling the pre-commit hook. The setup command installs Betterleaks in the repository's ignored `.tools/bin/` directory; no `PATH` change is needed.

```sh
pnpm run setup:betterleaks
git config --local core.hooksPath .githooks
```

Pre-commit scans the staged diff for secrets, then checks formatting, lint, and the Vitest suite in a temporary copy of the index with a frozen install. Unstaged fixes do not mask failures. A cold install needs network access; no GitHub login is required.

Run `pnpm run check:secrets` for a standalone tracked-files scan. Disable the hook with `git config --local --unset core.hooksPath`.

## Reproduce CI tests

- **Git integration:** after installing Betterleaks, run `pnpm run test:hook`. It attempts commits in a disposable repository.
- **Browser:** run `pnpm exec playwright install --only-shell chromium firefox webkit`, then `pnpm run test:browser`. The suite builds and serves the production site and runs against all three engines. GitHub navigation uses local API fixtures, not a live repository.
- **Mutation:** run `pnpm run test:mutation` in the repository root to reuse previous results. CI runs without a mutation cache. A full-suite score below 90% fails CI; 90% to below 95% passes with a low rating, and 95% or more rates high. Critical sources have a separate gate: undetected mutations in lesson input, progress calculation, Drive sync, local file reading, or saved lesson identity fail regardless of the overall score. Do not lower a gate or mark a survivor accepted just to make CI pass.

## Workflow lint

After changing a workflow, run the local audit from the repository root. Install `ghalint`, `zizmor`, `actionlint`, and `shellcheck` on `PATH`. Online checks use `GH_TOKEN`, `GITHUB_TOKEN`, `ZIZMOR_GITHUB_TOKEN`, or an authenticated `gh` CLI.

```sh
pnpm run check:actions
```

Pin workflow actions to full commit SHAs and include the corresponding release tag in a comment.
