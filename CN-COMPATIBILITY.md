# China profile compatibility

Local fork of @udondan/duolingo 3.1.2 on `feat/cn-final-sprint`, candidate patch against
`ebe29f5`. The upstream copyright and MIT license remain in [LICENSE](LICENSE).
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
| `cn` | `https://www.duolingo.cn` | Experimental branch: 20 read-only tools for self and catalogue, including bounded known words. Live `feat/cn-final-sprint` remains 19 tools. No international fallback |
| Any other value, including empty | None | Configuration error |

After a local build, use `node dist/cli.js user` to read the profile and
`node dist/cli.js mcp` for stdio. The MCP client must start this build with the
CN settings. Published upstream binaries and images have no such guarantee.
The SDK constructor accepts `new DuolingoClient(username, jwt, 'cn')`.
Use its `cn` property for `user()`, `courses()`, `streak()`, `dailyXp()`,
`currentCourseSkills()`, `currencies()`, `health()`, `learnedLexemes()`
and `learnedLexemeCount()`. These return validated profile fields. CLI and MCP views also
filter courses and summarize daily gains. International SDK methods that need
HTTP reject in CN. The SDK singleton reads the environment only.

## Final sprint candidate

The [evidence log](docs/research/CN-WEB-API-EVIDENCE-20261230.md) records
authorized observations. Dot verified 19 of 20 candidate reads through isolated
read-only MCP, including shop after the empty-name fix. This build retains the
[previous 13](docs/research/CN-STUDY-HISTORY-FINAL-SUMMARY.md) and six verified additions.
Deployment and ChatGPT acceptance remain open. See the [21-tool mapping](docs/research/CN-API-COMPATIBILITY.md).

| CLI | MCP suffix after `duolingo_get_` | SDK on `client.cn` and scope |
| --- | --- | --- |
| `xp-summaries <start-date>` | `xp_summaries` | `xpSummaries(startDate)` accepts the last 31 UTC date keys. Row owners must match. Empty rows verify no identity. Duration unit and retention unknown. |
| `course-path` | `course_path` | `coursePath(query)` returns sections or units with nullable objectives when given `section_index`. |
| `settings` | `settings` | `settings()` projects animation, microphone, sound effects, speaker and two weekly report flags. No device permissions, contact data or legacy comment flag. |
| `streak-goal` | `streak_goal` | `streakGoal()` requires exact string owner. Reports active flag, last goal and selected next goal values. Checkpoint elements and rewards unknown. |
| `language <name>` | `language_details` | `languageDetails(name, username?)` uses exact displayed names, retains source pairs and IDs, and reports current only for a coherent current course ID. |
| `topics <abbr>` | `topics` | `topics({language_abbr, filter, offset, limit})` pages grouped current skill titles and counts. Default known means positive finished levels, unknown means zero. Null excluded from both. Golden and reviewable fail locally. |
| `shop` | `shop_items` | `shopItems(page)` returns catalogue ID, type, optional name, reported price and currency code. No account inventory or eligibility. |
| `friends` | `friends` | `friends()` uses only the authenticated user's first following page, fixed size five and self viewer. No other profile requests, raw IDs, cursor or score object. Cumulative XP only. |

For shop items, an absent, null or exactly empty name becomes JSON null
(unknown). Other names and all IDs, types and currency codes must pass the
existing label checks, including rows outside the requested page.

Use `course_path` to list the current course's sections. Select a reported
`section_index` (CLI `--section-index`) for units and their teaching objectives.
A null objective means unknown. The experimental `course_level_progress` read
timed out repeatedly, including the compact request after cooldown. It is
absent from MCP, CLI and SDK. Precise active Level position and its session
counts are unavailable. No fallback infers them from unit totals or skill counts.

Local pages use `offset` and `limit` (CLI `--offset`, `--limit`, defaults 0
and 10, maximum 20). Each call may observe a new snapshot. Use `next_offset`
until null, which means end of results. Skill pages count matching rows
across groups in server order,
preserving empty groups in JSON. Topic Markdown skips empty groups and
keeps the original group indices. `skillsPage(page, username?, learnedLanguage?)`
backs the two skills commands. The raw SDK `currentCourseSkills()` retains
validated groups. `languageProgress(abbr, page?)` retains the default array
and returns a page with `courses` when paging is requested. Local limits
include 128 courses, 4096 skills, 2048 gains, 1024 catalogue items, 64
sections and 1024 units per section. Labels are limited
to 128 UTF-16 units and objectives to 512. See [security](SECURITY.md) for
body caps and the per-instance request gate.

## Existing profile projections

Each profile read requests `id,username` followed by the listed fields. A positive,
safe integer JWT `sub` or its canonical decimal string selects the path.
The client does not authenticate the JWT locally or infer validity from its
timestamps. Duolingo authenticates the bearer token. Every profile response must
contain the same numeric ID and the configured username, compared without
regard to case. Another requested username is refused before HTTP.

| CLI | MCP | Additional fields | CN result |
| --- | --- | --- | --- |
| `user` | `duolingo_get_user_info` | `currentCourseId,learningLanguage,fromLanguage,totalXp` | Verified identity plus the reported summary fields |
| `courses` | `duolingo_get_courses` | `courses,currentCourseId` | Course records and current ID if supplied. No default to the first course |
| `languages` | `duolingo_get_languages` | `courses,currentCourseId` | Language names and codes. Uses the code when the title is absent |
| `progress <abbr>` | `duolingo_get_language_progress` | `courses,currentCourseId` | All matching courses with their individual XP. No inferred levels or fluency |
| `streak` | `duolingo_get_streak_info` | `streak,streakData{currentStreak,longestStreak,previousStreak}` | Retains `site_streak` plus nullable reported length/startDate/endDate. No inferred duration or extension status |
| `xp` | `duolingo_get_daily_xp_progress` | `xpGoal,xpGains` | `xp_goal`, `observed_xp_today`, `gains_today`, `coverage`, `as_of_unix_seconds`. Actual `xp_today` is null |
| `health` | `duolingo_get_health` | `health` | Requires numeric `hearts` and `maxHearts`. JSON preserves reported flags and refill times |
| `current-course-skills` | `duolingo_get_current_course_skills` | 2017 currentCourse mask below | Reported language pair and grouped skill records, including zero counts |
| `learned-skills <abbr>` | `duolingo_get_learned_skills` | Same 2017 mask | Exact current target code only. Keeps groups and rows with finishedLevels > 0 |
| `calendar` | `duolingo_get_calendar` | `xpGoal,xpGains` | Returned sample only, newest observed date first, UTC+08:00. Missing dates unknown |
| `currencies` | `duolingo_get_currencies` | `gems,lingots` | Both nonnegative integer balances required. No purchase or conversion |

The two skills commands use `/2017-06-30/users/{id}` with
`currentCourse{learningLanguage,fromLanguage,skills{id,name,finishedLevels,finishedLessons,levels}}`.
Other rows in this profile table use `/2023-05-23/users/{id}`. Skill groups preserve server
order without asserting chronology, vocabulary, mastery or path hierarchy.
Calendar and daily XP use the same field mask in separate reads. Both
exclude future seconds and count repeated rows separately. Neither establishes
a complete calendar or course attribution.

**Paging change for existing CLI and MCP consumers.** Both `calendar` and
`xp` now return local pages, default 10, maximum 20. Calendar pages `days`
newest first. The first and last observed dates describe the whole sample
and are null for empty samples. Daily XP pages `gains_today` in supplied
order. `observed_xp_today` always sums the full observed day, including
off-page rows. Do not add these sums across pages. For either result,
`total` counts matching rows before paging. Use `next_offset` as the next
`offset`, for example `calendar --offset 10 --limit 10` or
`xp --offset 10 --limit 10`. Each call can see updated data. The SDK
`cn.dailyXp()` still returns the validated sample of up to 2,048 rows.

Unknown fields are dropped. Required fields that are missing or malformed
produce errors. The SDK `cn.courses()` omits unknown `currentCourseId`,
`title` and `xp` to preserve their optional types. The CLI and MCP
`courses` JSON explicitly uses null for those unknowns. An untitled language
uses its code in both formats and for exact name lookup. Zero and false are
valid values. The language code comes from `learningLanguage`, or `topic` on
an explicit language course. The language list and both selectors use the
same case-sensitive syntax. The first segment has 2–8 ASCII letters, followed
by optional hyphen-separated segments of 1–8 ASCII letters or digits, up to
32 characters total. This is a local syntax limit, not a list of verified
server codes. Unsupported targets fail the language list rather than being
silently omitted. Use the exact returned value. Skill queries still require
the current course. Labels reject controls and bidi overrides. Markdown escapes formatting and flattens objective line breaks.
CN JSON preserves the original validated strings.

Daily XP counts only supplied gains. It assumes
a China calendar day and cannot establish whether the server supplied a full
day of activity. A gain does not establish that a lesson was completed.

This experimental branch adds bounded CN `known-words` /
`duolingo_get_known_words`. It first reads the current-course skills and
`GET /2017-06-30/words-list/supported-courses`, rewriting only `zh` to
`zh-CN` for the catalogue check. If the pair is listed, it POSTs one
allowlisted `learned-lexemes` page for the current course. `sort_by` is
`LEARNED_DATE` (default) or `ALPHABETICAL`. `--offset` / `offset` is the
server `startIndex`. `--limit` / `limit` is 1–20, default 10. JSON keeps
`text`, `translations`, `isNew`, `sort_by` and pagination metadata.
Audio URLs are omitted. Null skill counts are sent as zero. Unsupported
pairs fail before the vocabulary POST. Page metadata must be contiguous:
`nextStartIndex` is either null at the reported end or exactly
`offset + pageSize`, and it cannot exceed 10,000. SDK callers can also use
`cn.learnedLexemeCount({language_abbr})` and `cn.learnedLexemes(query)`.
The count call accepts only `language_abbr` and optional `username`.
The live 19-tool `feat/cn-final-sprint` build does not include this tool.
A 2026-12-30 live check covered one catalogue read, one skills read, one
count POST and one single list page. Continuous multi-page traversal,
before/after non-mutation of the two POSTs, and live skill-progress mapping
remain pre-merge verification gates.

Other profiles, leaderboards, voice discovery, audio,
direct export, review history and course switching are unavailable in CN.
The shared CLI marks international-only commands as Global only. Unsupported reads return an error. CN registers no
MCP tool for them and has no session, course-switch or XP submission path.

## Phase C consumer migration

Use `observed_xp_today` for the sum of returned rows from UTC+08:00 midnight
through the inclusive cutoff. Repeated rows count individually. An empty
sample sums to zero even when actual activity is unknown. Do not treat
`xp_today: null` as zero, a missed goal or a broken streak. Each calendar or daily
progress read uses one profile sample. Course Markdown includes the language
pair and course ID, with unknown codes labelled where allowed by the view.

For CN MCP calls check `isError` before parsing successful JSON text. Caught
failures in either format include a plain error message and
`structuredContent.code`. Codes include `INVALID_BODY` (a string where a
profile object was expected), `IDENTITY`, `CHALLENGE`, `INVALID_FIELDS`,
`AUTH`, `RATE_LIMIT`, `TRANSPORT`, `HTTP` and generic `REQUEST`. These classify
local observations only. Protocol validation errors may have no code.
CN rejects HTTP 206 and successful responses with `Content-Range` as
`INVALID_BODY` before interpreting the data. An explicit top-level `blockScript`
in a complete bounded response produces `DuolingoCaptchaError` with
code `CHALLENGE` before identity checks or retries, even on HTTP 403 or 503.
For 401, 403 and 429 the instance gate takes effect immediately at headers.
A body that exceeds the size limit or stalls past the 100 ms cutoff leaves
the original HTTP stop in place. An aborted waiter can still receive
`CANCELLED`. Stop on a challenge. On 429 stop requests and do not automatically retry. On auth failure check
the local region and refresh credentials locally. Never paste tokens in chat.

CN MCP cancellation detaches each waiter. The final cancellation aborts
the active GET or retry delay. Independent SDK calls sharing that GET keep
it alive. Global MCP cancellation stops individual GETs and their retry
waits. Shared current-course fetches may finish for other callers. POST and
PATCH are outside this cancellation mechanism. Compared with the older
international client, a 429 or a server delay over five seconds now ends that
GET instead of automatically retrying or shortening a long delay. CN also blocks further dispatch across masks on the same instance.
See [security](SECURITY.md) for the cooldown and restart boundaries.
Additional CN codes include `BUSY`, `CANCELLED`, `DEADLINE` and `API_ERROR`.

## Source changes

- `src/client/china.ts` validates the subject, identity and per-query Zod
  schemas. Concurrent identical reads share one in-flight request per instance.
- `src/client/duolingo.ts` selects one fixed profile and keeps the international
  transport unavailable in CN. The Node HTTP adapter disables redirects for
  both profiles. CN disables Axios proxy discovery and uses JSON, XHR and
  Firefox-style request headers. CN has a 10-second shared deadline including backoff. The existing retry helper permits at most three attempts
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
