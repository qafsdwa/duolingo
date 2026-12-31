# CN offline vocabulary recovery

Archive only. Do not deploy or merge this branch. Keep the 19-tool runtime at
`7bff6a0ed99322595c08f58ee7b3a350ca9ef382`. The patch applies to the
release-gates branch, not to the archive branch.

## Restore into a clean worktree

Run from the archive root with the release-gates history available.

```sh
set -eu
patch="$PWD/docs/recovery/cn-offline-count.patch"
base=2cebe7a3d7bb2aad7e3b610bb04b11eebbeb2c19
echo "e390bd0bf8d0d9f2a1de00dc0581c92f8e6491311c3224a105cb9b0e0fb9d69d  $patch" | sha256sum -c -
git worktree add --detach ../cn-offline-check "$base"
cd ../cn-offline-check
git apply --check "$patch"
git apply "$patch"
export HOME="$(mktemp -d)"
unset DUOLINGO_LIVE_TESTS DUOLINGO_USERNAME DUOLINGO_JWT DUOLINGO_REGION
bun install --frozen-lockfile --ignore-scripts
npm run build
npm run typecheck
npm run lint
npm run format:check
npm run test:coverage
python3 tests/server/cn-smoke.py
node tests/server/count-audited-stdio.mjs
```

## Evidence and limitations

Linux, Node 26.15.1. Build, type checks, ESLint and formatting passed.
All 660 offline tests passed with 100% statement, branch, function and line
coverage. All 11 CLI and MCP smoke tests and the separate synthetic stdio
fixture passed. Reapplying this patch reproduced the tested files.

Independent review confirmed the candidate has 20 CN registrations. The
vocabulary placeholder rejects valid calls without extra HTTP. The synthetic
count tool is absent from production registration.
After simplifying the count parser, the nine
remaining Qlty structural findings match the unmodified release-gates baseline
by rule, message and location. The independent reviewer checked the revised
parser and blocked-call assertion. This archive does not authorize release.

No real count or list calls, credential files, account exports, original
observations or one-off research transport are included. Independent Level
order, original course identity, eligibility, visit state, service read-only
semantics and live end-to-end verification remain open.
