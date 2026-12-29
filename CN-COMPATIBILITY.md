# China profile compatibility

Local fork of @udondan/duolingo 3.1.2 on `feat/cn-full-api`, based on
`3ad6bd1`. The upstream copyright and MIT license remain in [LICENSE](LICENSE).
This work has not been published. Use the compiled checkout for CN.

## Selecting the region

Set `DUOLINGO_REGION=cn` alongside the matching `DUOLINGO_USERNAME` and
`DUOLINGO_JWT`. The CLI and `mcp` accept these three keys in the environment or
in `~/.config/duolingo/config` as one `KEY=VALUE` per line. Use mode `0600`.
With no file, a standalone username and JWT still select global by default.
For an existing file, add an explicit `DUOLINGO_REGION=global` or `cn` and
keep both matching credentials in that file. Remove partial environment
overrides. Only a complete environment tuple with the same explicit region
takes precedence. Incomplete, duplicate, conflicting or unreadable settings
stop startup. On POSIX use an owned regular file (mode `0600`, no symlink).
The client cannot infer the issuer from the token.

Restart the server after changing settings.

| Selection | Destination | Behavior |
| --- | --- | --- |
| Unset (environment only, no file) or `global` | `https://www.duolingo.com` | International client and 21 MCP tools, including the existing course switch |
| `cn` | `https://www.duolingo.cn` | Eleven self-only read tools, no international fallback |
| Any other value, including empty | None | Configuration error |

After a local build, use `node dist/cli.js user` to read the profile and
`node dist/cli.js mcp` for stdio. The MCP client must start this build with the
CN settings. Published upstream binaries and images have no such guarantee.
The SDK constructor accepts `new DuolingoClient(username, jwt, 'cn')`.
Use its `cn` property for `user()`, `courses()`, `streak()`, `dailyXp()`,
`currentCourseSkills()`, `currencies()` and `health()`. These return validated profile fields. CLI and MCP views also
filter courses and summarize daily gains. International SDK methods that need
HTTP reject in CN. The SDK singleton reads the environment only.

## Evidence and field contract

Stage B follows only the [Dot observations](docs/research/CN-API-COMPATIBILITY.md)
for new contracts. See [migration](CN-MIGRATION-REPORT.md) and
[offline acceptance](CN-ACCEPTANCE-REPORT.md). Live acceptance is pending.
The original seven commands remain available.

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
| `xp` | `duolingo_get_daily_xp_progress` | `xpGoal,xpGains` | `xp_goal`, `observed_xp_today`, `gains_today`, `coverage`, `as_of_unix_seconds`. Actual `xp_today` is null |
| `health` | `duolingo_get_health` | `health` | Requires numeric `hearts` and `maxHearts`. JSON preserves reported flags and refill times |
| `current-course-skills` | `duolingo_get_current_course_skills` | 2017 currentCourse mask below | Reported language pair and grouped skill records, including zero counts |
| `learned-skills <abbr>` | `duolingo_get_learned_skills` | Same 2017 mask | Exact current target code only. Keeps groups and rows with finishedLevels > 0 |
| `calendar` | `duolingo_get_calendar` | `xpGoal,xpGains` | Returned sample only, newest observed date first, UTC+08:00. Missing dates unknown |
| `currencies` | `duolingo_get_currencies` | `gems,lingots` | Both nonnegative integer balances required. No purchase or conversion |

The two skills commands use `/2017-06-30/users/{id}` with
`currentCourse{learningLanguage,fromLanguage,skills{id,name,finishedLevels,finishedLessons,levels}}`.
All other reads use `/2023-05-23/users/{id}`. Skill groups preserve server
order without asserting chronology, vocabulary, mastery or path hierarchy.
Calendar shares the daily XP request, excludes future seconds and counts
repeated rows separately. First and last observed dates are null for empty
samples. This is account data with no legacy calendar or course guarantee.

Unknown fields are dropped. Required fields that are missing or malformed
produce errors. Optional fields are omitted when absent. Zero and false are
valid values. The language code comes from `learningLanguage`, or `topic` on
an explicit language course. The language list and both selectors use the
same case-sensitive syntax. The first segment has 2–8 ASCII letters, followed
by optional hyphen-separated segments of 1–8 ASCII letters or digits, up to
32 characters total. This is a local syntax limit, not a list of verified
server codes. Unsupported targets fail the language list rather than being
silently omitted. Use the exact returned value. Skill queries still require
the current course. Display text replaces control characters with spaces.
CN JSON preserves the original validated strings.

Daily XP counts only supplied gains. It assumes
a China calendar day and cannot establish whether the server supplied a full
day of activity. A gain does not establish that a lesson was completed.

Other profiles, settings, language details by name, topics, words,
social lists, shop, streak goals, voice discovery, audio
and course switching are unavailable in CN. The shared CLI still lists the
international commands. Unsupported reads return an error. CN registers no
MCP tool for them and has no session, course-switch or XP submission path.

## Phase C consumer migration

Use `observed_xp_today` for the sum of returned rows from UTC+08:00 midnight
through the inclusive cutoff. Repeated rows count individually. An empty
sample sums to zero even when actual activity is unknown. Do not treat
`xp_today: null` as zero, a missed goal or a broken streak. Calendar and daily
progress both use one profile sample. Course Markdown includes the language
pair and course ID, with unknown codes labelled where allowed by the view.

For CN MCP calls check `isError` before parsing successful JSON text. Caught
failures in either format include a plain error message and
`structuredContent.code`. Codes include `INVALID_BODY` (a string where a
profile object was expected), `IDENTITY`, `CHALLENGE`, `INVALID_FIELDS`,
`AUTH`, `RATE_LIMIT`, `TRANSPORT`, `HTTP` and generic `REQUEST`. These classify
local observations only. Protocol validation errors may have no code.
An explicit top-level `blockScript` produces `DuolingoCaptchaError` with
code `CHALLENGE` before identity checks or retries, even on HTTP 403 or 503.
Stop on a challenge. On 429 stop requests and do not automatically retry. On auth failure check
the local region and refresh credentials locally. Never paste tokens in chat.

CN MCP cancellation detaches each waiter. The final cancellation aborts
the active GET or retry delay. Independent SDK calls sharing that GET keep
it alive. Global MCP cancellation stops individual GETs and their retry
waits. Shared current-course fetches may finish for other callers. POST and
PATCH are outside this cancellation mechanism. Compared with the older
international client, a 429 or a server delay over five seconds now ends that
GET instead of automatically retrying or shortening a long delay. Neither
region implements a shared cooldown.

## Source changes

- `src/client/china.ts` validates the subject, identity and per-query Zod
  schemas. Concurrent identical reads share one in-flight request per instance.
- `src/client/duolingo.ts` selects one fixed profile and keeps the international
  transport unavailable in CN. The Node HTTP adapter disables redirects for
  both profiles. CN disables Axios proxy discovery and uses JSON, XHR and
  Firefox-style request headers. GET attempts have a 10-second timeout and
  abort deadline. The existing retry helper permits at most three attempts
  for transient failures, stopping on cancellation, 429 or a requested wait above five seconds.
- `src/client/errors.ts` strips transport details, response bodies and URLs
  from request errors. International network and HTTP diagnostics therefore
  change even though international endpoints and commands remain available.
- `src/cli/config-file.ts` and `src/cli/program.ts` cover selection and help.
  `src/mcp.ts` and `src/tools/china.ts` select and describe the read-only tools.
  `src/views/china.ts` and the account, profile, language and progress views
  share CN results between CLI and MCP.
- README, security notes, Docker Hub text and both server descriptors document
  selection. Package versions, dependency declarations and lockfile are unchanged.

## Historical baseline verification (318fbff)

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

## Historical baseline independent acceptance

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
