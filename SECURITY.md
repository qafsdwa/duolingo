# Security

## Reporting a vulnerability

Please report vulnerabilities privately through
[GitHub security advisories](https://github.com/udondan/duolingo/security/advisories/new),
not in a public issue.

## Scope

duolingo is an unofficial SDK, CLI and MCP server for the non-public Duolingo
API.

Credentials:

- The CLI and the MCP server read `DUOLINGO_USERNAME`, `DUOLINGO_JWT` and
  optional `DUOLINGO_REGION`. For the CLI and stdio server the file is
  `~/.config/duolingo/config`. With no file, a standalone username and JWT still select global by default.
  For an existing file, add an explicit `DUOLINGO_REGION=global` or `cn` and
  keep both matching credentials in that file. Remove partial environment
  overrides. Only a complete environment tuple with the same explicit region
  takes precedence. Incomplete, duplicate, conflicting or unreadable settings
  stop startup. On POSIX use an owned regular file (mode `0600`, no symlink).
- The JWT is the session token of your Duolingo account. Whoever has it can
  use your account until the session ends. Keep it out of shell history,
  version control and shared configuration.
- The only API origins are `https://www.duolingo.com` (default `global`) and
  `https://www.duolingo.cn` (explicit `cn`). The client sends the bearer token
  only to the selected site, never follows redirects and never saves the token.
  Set the region and credentials together. The
  active singleton refuses a region change with the same JWT. A restart or
  independent client cannot detect such reuse.
  The client cannot tell which site issued a token before contacting it.
- CN uses the numeric JWT subject to select fixed self paths. Duolingo
  authenticates the token. Profile masks require the returned ID and username.
  XP summaries check each row owner. Empty responses have no verified owner.
  Streak goals require the exact string owner ID. Following fixes both path
  and viewer to self, without an echoed owner guarantee. It exposes up to
  five public names and cumulative XP, omitting IDs, cursor and score objects.
  The marketplace catalogue carries no profile identity or inventory claim.
  Experimental CN vocabulary reads may POST only to the authenticated user's
  `learned-lexemes` page or `learned-lexemes/count` path, with a fixed
  `progressedSkills` body and, for the list, `sortBy`, `startIndex` and
  `limit` 1–20. Other POSTs remain refused. The words-list catalogue check
  rewrites only `zh` to `zh-CN`.
  No third-party lookup, cookie, proxy discovery, session creation or writes.
- CN caps decoded bodies at 2 MiB by default, 256 KiB for
  following, the words-list catalogue and learned-lexeme pages, and 64 KiB
  for streak goals, XP summaries or learned-lexeme counts. Oversize fails closed.
  CN refuses partial HTTP results (206 or Content-Range) before using them.
  Display labels reject terminal and direction controls. Treat returned names,
  titles and objectives as untrusted data in every format.
- An instance shares identical pending GETs, allows two distinct reads and
  16 subscribers per read, and rejects excess work immediately. No completed
  response cache. A cancelled MCP caller detaches. The last cancellation
  aborts HTTP or backoff. The shared deadline is ten seconds across at most
  three transient attempts. Neither region automatically retries 429,
  authentication failures, explicit challenges or waits above five seconds.
- On 429 the CN instance blocks further dispatch for at least 60 seconds
  and honors longer Retry-After values. A 401 or 403 halts the instance.
  The direct HTTPS transport sets these gates synchronously on receipt of
  headers, before Axios decodes the body. Cancellation, overflow and stream
  errors cannot clear the gate. Requests already sent may finish. On those
  three statuses, the client allows up to 100 ms for a complete body within
  the route's byte cap to identify an explicit top-level `blockScript`.
  A detected challenge halts the instance. Stop and review manually.
  This gate does not span processes, restarts or independent clients.
  Generic error envelopes produce `API_ERROR`, distinct from `CHALLENGE`.
  Request failures omit URLs, headers and bodies. CN tool input validation
  rejects unknown argument keys without echoing their contents.
- Global legacy profile reads check ID shape and username before caching.
  Individual Global MCP GETs honor cancellation, including retry waits.
  Shared current-course reads may continue. Cancellation cannot undo writes.
- The requests carry the User-Agent of a desktop browser.
- In the Docker MCP Toolkit, the credentials are secrets of Docker Desktop that
  the gateway passes to the container as environment variables.

What the international profile reads and changes:

- Most tools and commands only read: profile, streak, XP, courses, topics,
  words, friends, leaderboard, shop, health and currencies.
- `duolingo_switch_course` (and the matching CLI command) changes the active
  course of the account. It is the only tool not marked read-only, and its
  description asks the client to call it only when the user asks for it.
- Tools that take a `username` read the public profile of any Duolingo user,
  not only your own. Friends and leaderboard results contain names and stats
  of other users.

Untrusted text: names, bios and other text in the results come from Duolingo
and its users. The CLI prints them, and the MCP server returns them as tool
results without marking them as untrusted. An MCP client should treat them as
data, not as instructions.

The MCP server talks to its client over stdio only and opens no port. The
Docker image runs as the non-root user `node`.

## Verifying releases

The npm package is published with npm provenance:

```sh
npm audit signatures
```

The Docker image `udondan/duolingo` is signed with cosign, keyless through
GitHub OIDC, by the publish workflow of this repository: on the release tag, or
on main when a failed release run is finished by hand:

```sh
cosign verify udondan/duolingo:latest \
  --certificate-identity-regexp '^https://github\.com/udondan/duolingo/\.github/workflows/publish\.yml@refs/(tags/v[0-9.]+|heads/main)$' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```
