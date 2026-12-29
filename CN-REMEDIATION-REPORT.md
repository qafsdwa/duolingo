# Phase C remediation

Local worktree on `feat/cn-full-api`, base `d231fb5`. Git metadata is read-only
and mise unavailable. No commit or hook bypass. No push or deployment.
Offline synthetic tests only, using installed dependencies and isolated HOME.

## P1 checkpoint

Before the loader change, 10 config tests failed and the built CLI zero-request
test exited 91 (unexpected request count). Afterward the same smoke group and
185 tests selected by the CLI path filter passed. Both regions require complete
same-region tuples when a file exists. See CN-COMPATIBILITY.md for migration.
Standalone environment credentials still default to global. Operators must set
the correct issuer explicitly for CN. No JWT claim determines region.

## Reproducible worktree checkpoint

Base `d231fb556a4311c4aef9a38f3c89f5e4dbfede4e`. SHA-256 of
`git diff --binary` for the tracked changes (excluding this new report and
the pre-existing untracked .serena directory) is
`c752b5f2a63f17c8a6ddcbec76737c5a1f9bffdaca6230a9e6714a984706bcf8`.
A reverse-apply dry run validated the patch. HEAD remains unchanged.

## Routing decision

The CLI pre-action opens the file without following the final symlink on
POSIX and checks the open descriptor for regular-file type, owner and
group/other permission bits before reading it. Only ENOENT means absent.
Both credentials and an explicit valid region must come from the same
source. An existing insecure file blocks even a full environment override.
This deliberately stricter choice avoids trusting any region from a rejected
file. POSIX checks were exercised on Linux. Windows ACLs were not tested.
The SDK reads no CLI file. Separate processes and explicit mislabelling
cannot be detected by local issuer checks.

The built CLI exercises both site directions with synthetic inputs. Its
preload rejects sockets, unexpected hosts and incorrect request counts.
The matrix covers a region-only file at 0600 and 0644, missing file region,
partial environment sources, conflicting full sources, matching full sources,
file-only configurations and the standalone global environment pair.
Unit tests also reject symlinks, simulated foreign ownership, non-files,
duplicate keys and empty values.

## P2 red and green

- Six CN cases failed before error and presentation fixes. The same focused
  suite then passed 16/16. Both output formats now flag caught MCP errors
  with `isError: true` and `structuredContent.code`. Error text stays plain.
  Tests cover rejected users, redacted exceptions, auth, 429, 503, string
  bodies, identity, challenge and invalid fields. Global MCP replies retain
  their existing format.
- Daily XP has an inclusive UTC+08 cutoff, observed sum, returned rows and
  coverage text. Actual `xp_today` is null. Empty, prior-only, repeated,
  partial and future samples are covered. A synthetic continuation field
  provides no evidence of a real pagination contract. Course labels include
  source, target and ID. Empty skill groups and calendar samples explain
  their limits without changing JSON collections.
- Two additional cancellation tests failed before propagation and passed
  afterward. MCP caller signals reach coalesced reads and abortable retry
  waits. Cancelling one waiter preserves another. Cancelling the last aborts
  the active signal, with one attempt observed beyond a one-second backoff.
  Each attempt retains a ten-second deadline and at most two retries.
- Retained the safer shared GET policy already in this branch. Relative to
  the earlier global client, 429 and waits above five seconds surface an
  error immediately. The global transport fixture checks one attempt for
  each. No shared cooldown, global MCP cancellation redesign or expansion
  of supported features. The 429 message tells callers to stop.

The first full run exposed three global error equality failures and two
related rejected assertions from an enumerable code property. A private
field and getter preserve existing comparisons. Initial lint findings were
corrected. A subsequent 99.83% branch result exposed an untested cleanup
branch. Shared identity-checked cleanup now handles cancellation and later
settlement without deleting a replacement read. No thresholds were lowered.

## Final offline verification

Node 26.15.1, local node_modules binaries, empty temporary HOME and clean
environment. No dependency installation or integration execution.

| Check | Result |
| --- | --- |
| vitest run --exclude 'tests/integration/**' --coverage | 368/368 in 11 files, 100% statements, branches, functions and lines |
| tsc --noEmit and tsc | Both passed |
| eslint . and Prettier check of src and tests TypeScript | Both passed |
| python3 tests/server/cn-smoke.py | 7/7 groups, compiled CLI and stdio, original seven CN reads plus four, 21 Global tools discovered |
| TDQS deterministic lint at warning threshold | Zero errors and warnings, 21 Global and 13 CN informational notes |
| git diff --check and server.json parse | Passed |

TDQS stdin initially returned EAGAIN. Both checks succeeded using temporary
tools/list JSON files from the built in-memory servers with sockets blocked.
No Docker, Qlty, live account, browser or production validation.

## Open evidence for Dot

Dot reported eight candidate passes, one unclassified current_course_skills
failure and two dependent checks unrun. Earlier legacy GET 200 and identity
observations cover sampled fields only. They do not validate the full
2017 mask in src/client/china.ts. The unchanged contract requires
currentCourse.learningLanguage, fromLanguage and a nested skills array with
id, name, finishedLevels, finishedLessons and levels. Both skill views depend
on it. The failing stage is unknown. A string instead of a profile object
maps to INVALID_BODY, identity validation to IDENTITY and query schema
rejection to INVALID_FIELDS. None proves the origin of the failure or the
wire encoding. Only Dot should perform real diagnostics and independent
acceptance. No endpoint, mask or schema was relaxed. P3 global pagination
and calendar range features remain out of scope.

## Coordinator follow-up: real CN nullable skill counters

2026-12-30, isolated candidate `71dcaa3` returned a machine-readable `INVALID_FIELDS` for the current-course and learned-skills reads; language listing and progress passed. A single bounded, authenticated, fixed-China-origin GET of the upstream 2017 profile field mask returned HTTP 200 with matching identity and no challenge envelope. Structural checks across returned skill objects established that `finishedLevels` and `finishedLessons` can be integer **or null**, while `levels` is integer. No response values, titles, identities or credentials were retained. This explains why checking only a sample of objects was insufficient. The coordinator reproduced the prior schema failure with a synthetic null-counter fixture, then accepted exactly the observed nullability for the two counters. Unknown stays JSON null and renders as `unknown`; a null finished-level count is never classified as learned. Missing fields, negative counts and other wrong types still fail closed. Live MCP re-verification follows independently.
