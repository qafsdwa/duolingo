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
- CN uses the numeric JWT subject only to construct a profile path. The
  provider authenticates the token. The client also checks the returned ID
  and username on every read. CN cannot query other accounts, create practice
  sessions or switch courses. Transport errors omit bodies and request details.
- CN shares identical in-flight GETs only within one profile instance.
  The current-course read uses the 2017 user endpoint. XP samples and
  balances use the 2023 user endpoint. No completed CN responses are cached.
  CN MCP cancellation detaches one caller. The last cancellation stops the
  shared request or backoff. Both regions stop a GET on transport cancellation,
  429 or Retry-After above five seconds. There is no shared cooldown.
- A top-level `blockScript` stops GET retries. CN reports `CHALLENGE`
  without echoing the response. Stop requests and review manually.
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
