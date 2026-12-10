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

Install Go and the [workflow lint tools](#workflow-lint) before enabling the hooks. The setup command installs Betterleaks in the repository's ignored `.tools/bin/` directory; no `PATH` change is needed.

```sh
pnpm run setup:betterleaks
git config --local core.hooksPath .githooks
```

Both hooks run secret scanning, formatting and lint checks, tests, dependency audits, workflow lint, and mutation tests. They require network access and GitHub authentication and can take time on the first run.

- **Pre-commit:** scans the staged diff for secrets and runs the remaining checks in a temporary copy of the Git index with a frozen install.
- **Pre-push:** checks the working tree, including tracked files for secrets. It does not check out the refs being pushed.

Run `pnpm run check:secrets` for a standalone tracked-files scan. Disable the hooks with `git config --local --unset core.hooksPath`.

## Workflow lint

After changing a workflow, run the local audit from the repository root. Install `ghalint`, `zizmor`, `actionlint`, and `shellcheck` on `PATH`. Online checks use `GH_TOKEN`, `GITHUB_TOKEN`, `ZIZMOR_GITHUB_TOKEN`, or an authenticated `gh` CLI.

```sh
pnpm run check:actions
```

Pin workflow actions to full commit SHAs and include the corresponding release tag in a comment.
