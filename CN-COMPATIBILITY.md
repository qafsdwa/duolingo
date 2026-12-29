# China profile compatibility

Local fork of @udondan/duolingo 3.1.2 on `feat/cn-modern-api`, based on
`3ad6bd1`. The upstream copyright and MIT license remain in [LICENSE](LICENSE).
This work has not been published. Use the compiled checkout for CN.

## Selecting the region

Set `DUOLINGO_REGION=cn` alongside the matching `DUOLINGO_USERNAME` and
`DUOLINGO_JWT`. The CLI and `mcp` accept these three keys in the environment or
in `~/.config/duolingo/config` as one `KEY=VALUE` per line. Use mode `0600`.
On POSIX the loader refuses group or other access. Environment values win per
key. Keep the three settings together to avoid mixing accounts or sites.
Restart the server after changing settings.

| Selection | Destination | Behavior |
| --- | --- | --- |
| Unset or `global` | `https://www.duolingo.com` | International client and 21 MCP tools, including the existing course switch |
| `cn` | `https://www.duolingo.cn` | Seven self-only read tools, no international fallback |
| Any other value, including empty | None | Configuration error |

After a local build, use `node dist/cli.js user` to read the profile and
`node dist/cli.js mcp` for stdio. The MCP client must start this build with the
CN settings. Published upstream binaries and images have no such guarantee.
The SDK constructor accepts `new DuolingoClient(username, jwt, 'cn')`.
Use its `cn` property for `user()`, `courses()`, `streak()`, `dailyXp()` and
`health()`. These return validated profile fields. CLI and MCP views also
filter courses and summarize daily gains. International SDK methods that need
HTTP reject in CN. The SDK singleton reads the environment only.

## Evidence and field contract

The supplied observation covers an authenticated GET to
`/2023-05-23/users/<numeric-id>?fields=id,username,health` returning HTTP 200
with matching identity. The unauthenticated request returned 401 and the
legacy username read hung. No live request was made during implementation.
The additional field masks and shapes below are **synthetic test assumptions**
based on the upstream client. Their availability on CN remains unverified.

Each read requests `id,username` followed by the listed fields. A positive,
safe integer JWT `sub` or its canonical decimal string selects the path.
The client does not authenticate the JWT locally or infer validity from its
timestamps. Duolingo authenticates the bearer token. Every response must
contain the same numeric ID and the configured username, compared without
regard to case. Another requested username is refused before HTTP.

| CLI | MCP | Additional fields | CN result |
| --- | --- | --- | --- |
| `user` | `duolingo_get_user_info` | `currentCourseId,learningLanguage,fromLanguage,totalXp` | Verified identity plus the reported summary fields |
| `courses` | `duolingo_get_courses` | `courses,currentCourseId` | Course records and current ID if supplied. No default to the first course |
| `languages` | `duolingo_get_languages` | `courses,currentCourseId` | Language names and codes. Uses the code when the title is absent |
| `progress <abbr>` | `duolingo_get_language_progress` | `courses,currentCourseId` | All matching courses with their individual XP. No inferred levels or fluency |
| `streak` | `duolingo_get_streak_info` | `streak` | Current days as `site_streak`. No inferred extension status |
| `xp` | `duolingo_get_daily_xp_progress` | `xpGoal,xpGains` | `xp_goal`, `xp_today` and `gains_today` from Unix seconds, UTC+08:00 midnight through now |
| `health` | `duolingo_get_health` | `health` | Requires numeric `hearts` and `maxHearts`. JSON preserves reported flags and refill times |

Unknown fields are dropped. Required fields that are missing or malformed
produce errors. Optional fields are omitted when absent. Zero and false are
valid values. The language code comes from `learningLanguage`, or `topic` on
an explicit language course. Daily XP counts only supplied gains. It assumes
a China calendar day and cannot establish whether the server supplied a full
day of activity. A gain does not establish that a lesson was completed.

Other profiles, settings, language details by name, topics, words, skills,
social lists, calendar, shop, currencies, streak goals, voice discovery, audio
and course switching are unavailable in CN. The shared CLI still lists the
international commands. Unsupported reads return an error. CN registers no
MCP tool for them and has no session, course-switch or XP submission path.

## Source changes

- `src/client/china.ts` validates the subject, identity and per-query Zod
  schemas. Each read fetches a fresh snapshot.
- `src/client/duolingo.ts` selects one fixed profile and keeps the international
  transport unavailable in CN. The Node HTTP adapter disables redirects for
  both profiles. CN disables Axios proxy discovery and uses JSON, XHR and
  Firefox-style request headers. GET attempts have a 10-second timeout and
  abort deadline. The existing retry helper permits at most three attempts
  for transient failures, with waits capped at five seconds each.
- `src/client/errors.ts` strips transport details, response bodies and URLs
  from request errors. International network and HTTP diagnostics therefore
  change even though international endpoints and commands remain available.
- `src/cli/config-file.ts` and `src/cli/program.ts` cover selection and help.
  `src/mcp.ts` and `src/tools/china.ts` select and describe the read-only tools.
  `src/views/china.ts` and the account, profile, language and progress views
  share CN results between CLI and MCP.
- README, security notes, Docker Hub text and both server descriptors document
  selection. Package versions, dependency declarations and lockfile are unchanged.

## Offline verification and checkpoint

Node 26.15.1 ran the following from the repository root. Runtime dependencies,
TypeScript and Node types were installed offline with npm using
`--ignore-scripts`, official registry package URLs and integrity values from
`bun.lock` in an ignored staging directory. The registry connection was denied.
No credentials, live tests, browser sessions or cloud services were used.

```sh
npm run typecheck
npm run build
python3 tests/server/cn-smoke.py
git diff --check
```

All four checks passed. The Python standard-library runner uses POSIX pipes,
an isolated temporary home and generated credentials. It launches the built
`dist/cli.js` and `dist/cli.js mcp`. The Node preload
`tests/server/offline-http.mjs` intercepts HTTPS below Axios and blocks sockets.
It checks method, host, path, query, authorization equality, headers and
request count without printing credentials. All seven groups passed.

| Test | Checked |
| --- | --- |
| `test_cli` | Numeric subject, current course, total XP, zero hearts, false flags and Markdown progress |
| `test_cn_stdio` | JSON-RPC initialize, discovery, all seven read-only calls, midnight boundary and rejection of another username |
| `test_failures` | Missing or mismatched identity, HTML, 401, one request per redirect, three attempts for 503 and simulated timeout, redaction of echoed credentials |
| `test_field_errors` | Missing or malformed hearts, streak, courses, language, course XP, no language match and millisecond timestamps |
| `test_global_and_config` | Default legacy URL, owner-only CN config, environment precedence and rejection of mode 0644 |
| `test_global_stdio` | All 21 international tools and the existing write annotation, without invoking the write tool |
| `test_zero_requests` | Invalid region, malformed token, unsafe subjects, other user, topics, known words and friends |

## Independent acceptance

On the same checkout, a separate acceptance pass recovered the upstream pinned
Bun 1.5.0 toolchain and installed the lockfile with lifecycle scripts disabled.
It fixed lint formatting, included the standalone JavaScript transport fixture
in lint without applying TypeScript type-aware rules, and added a UTC+08:00
boundary regression to cover XP gains before, during and after the current day.

- `npm run test:coverage -- --exclude 'tests/integration/**'`: 343/343 tests;
  100% statement, branch, function and line coverage under the upstream thresholds.
- `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run build`:
  passed.
- `python3 tests/server/cn-smoke.py`: 7/7 offline groups passed again.
- `git diff --check`: passed; candidate changed-file scan found no real credentials
  or account identifiers. The synthetic transport tests do not contact Duolingo.
- Production-only dependencies installed from the unchanged lockfile and the
  compiled local CLI reported version 3.1.2. Real CN account/tool verification
  requires a fresh local credential. Docker, Qlty and live integration were not run.

This is a local candidate, not an upstream release. No push, merge, publication
or account mutation was performed.
