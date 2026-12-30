# @udondan/duolingo

[![npm](https://img.shields.io/npm/v/@udondan/duolingo)](https://www.npmjs.com/package/@udondan/duolingo)
[![Docker](https://img.shields.io/docker/v/udondan/duolingo?sort=semver&label=docker)](https://hub.docker.com/r/udondan/duolingo)
[![Node.js](https://img.shields.io/node/v/@udondan/duolingo)](https://www.npmjs.com/package/@udondan/duolingo)
[![udondan/duolingo MCP server](https://glama.ai/mcp/servers/udondan/duolingo/badges/score.svg)](https://glama.ai/mcp/servers/udondan/duolingo)
[![Test](https://github.com/udondan/duolingo/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/udondan/duolingo/actions/workflows/test.yml)
[![codecov](https://codecov.io/gh/udondan/duolingo/graph/badge.svg)](https://codecov.io/gh/udondan/duolingo)
[![Maintainability](https://qlty.sh/gh/udondan/projects/duolingo/maintainability.svg)](https://qlty.sh/gh/udondan/projects/duolingo)
[![License](https://img.shields.io/github/license/udondan/duolingo)](https://github.com/udondan/duolingo/blob/main/LICENSE)

> [!NOTE]
> Unofficial community project. Not affiliated with, endorsed or authorized by Duolingo.

A TypeScript package that provides a **client library** for the Duolingo API, a
**command line interface** (`duolingo`) and an
**[MCP](https://modelcontextprotocol.io) server** for LLM agents (e.g. Claude).

Built natively in TypeScript against the unofficial Duolingo REST API — no third-party
Duolingo library dependency.

## Table of Contents

- [Getting Your JWT Token](#getting-your-jwt-token)
- [CLI](#cli)
  - [Installation](#cli-installation)
  - [Credentials](#credentials)
  - [Commands](#commands)
  - [With Docker](#with-docker)
- [MCP Server](#mcp-server)
  - [Installation](#mcp-installation)
  - [Claude Desktop](#claude-desktop)
  - [Claude Code](#claude-code)
  - [Docker MCP Toolkit](#docker-mcp-toolkit)
  - [Available Tools](#available-tools)
- [Library](#library)
  - [Installation](#library-installation)
  - [Quick Start](#quick-start)
  - [API Reference](#api-reference)
- [Development](#development)
- [Security and contributing](#security-and-contributing)
- [Disclaimer](#disclaimer)

---

## China region in this fork

Use a **local build of this branch** for China. The upstream npm package and
Docker tags below describe the international release. Set `DUOLINGO_REGION=cn`
together with the matching CN username and JWT in the environment or the
owner-only config file. Keep the token out of command arguments. After building,
run one of these commands from the repository root.

```sh
node dist/cli.js user
node dist/cli.js courses
node dist/cli.js mcp
```

The default is `global` (`https://www.duolingo.com`). Only `cn` selects
`https://www.duolingo.cn`. Other values fail. Use credentials for the selected
site. There is no automatic region detection or fallback.

The live CN candidate on `feat/cn-final-sprint` exposes **19 read-only tools**.
This experimental branch lists a blocked `known-words <abbr>` as a 20th CN
tool. The 13 previously accepted commands are `user`, `courses`, `languages`,
`progress <abbr>`, `streak`, `xp`, `health`, `currencies`,
`current-course-skills`, `learned-skills <abbr>`, `calendar`,
`xp-summaries <YYYY-MM-DD>` and `course-path`. The six additions are
`settings`, `streak-goal`, `language <name>`, `topics <abbr>`, `friends`
and `shop`. Dot verified 19 of 20 candidate reads through isolated,
read-only MCP, including shop after the empty-name fix.

Use `duolingo_get_course_path` (CLI `course-path`) to list the current course's
sections. Pass a reported `section_index` (CLI `--section-index`) to see units
and their teaching objectives where supplied. The experimental Level request
repeatedly timed out, even with fewer fields. The precise active Level and its
session counts are unavailable. Completed units do not identify the next lesson.

Local pages use `--offset` and `--limit` (1–20) for selected units,
skills, topics, shop, calendar days, daily gains and optional language XP pages.

CN `known-words` and `duolingo_get_known_words` are **BLOCKED**. They validate
arguments and return an error before HTTP. The SDK count is blocked too.
The offline candidate accepts server `startIndex` via `--offset` (`offset`,
0–10000), `--limit` (`limit`, 1–20) and `--sort-by` (`sort_by`,
`LEARNED_DATE` or `ALPHABETICAL`). The web page requests 50 rows at a time.
Eligibility, path and visit state, pagination and POST effects remain unverified.
Pages have no stable snapshot. Keep equal spellings with distinct senses.

Skill filters use reported finished levels only. Friends shows at most five following entries
with cumulative XP. Shop reports catalogue prices. Missing, null and exactly empty names map to null. CN has no
leaderboard, review history, TTS, direct export or course switch. No third-party profile queries.

XP summaries use recent UTC date keys. Gaps, retention and duration units
are unknown. Calendar groups the returned gains sample by UTC+08:00 date.
CN daily XP reports `observed_xp_today` from returned rows, counting repeats.
Actual `xp_today` is null even when the sample sum is zero.
In CLI and MCP, `days` and `gains_today` now default to 10 rows.
Follow `next_offset` until null. The observed XP sum and calendar bounds
cover all matching rows, even off the page. The SDK `cn.dailyXp()` still
returns the full validated sample. Check MCP `isError` before parsing JSON.
Protocol errors may lack `structuredContent.code`. Both regions
stop the current GET on 429 or a requested wait above five seconds.
CN blocks further dispatch at 401, 403 or 429 headers.
Stop on an explicit `blockScript` challenge (`CHALLENGE`). Pass language
codes from `languages` unchanged to the CN selectors. The local syntax
limit is 32 characters. Learned skills require the current course.
The MCP server advertises only their matching tools. CN fields differ from
the international results. See [CN compatibility](CN-COMPATIBILITY.md) for
the field requirements, unsupported features and offline verification status.
The instructions and tool tables below describe the international default.

## Getting Your JWT Token

The CLI, the MCP server and the library all require a Duolingo JWT token for authentication.

1. Log in to [duolingo.com](https://www.duolingo.com) in your browser.
2. Open the browser developer console (F12 → Console tab).
3. Run:

   ```js
   document.cookie.match(new RegExp('(^| )jwt_token=([^;]+)'))[0].slice(11);
   ```

4. Copy the output — that is your JWT token.

> **Note**: JWT tokens expire. If you get authentication errors, repeat the
> steps above.

---

## CLI

### CLI Installation

```bash
npm install -g @udondan/duolingo
duolingo --help
```

Or run it without installing: `npx -y @udondan/duolingo --help`.

The CLI and the MCP server are also available as the Docker image
[`udondan/duolingo`](https://hub.docker.com/r/udondan/duolingo) (amd64 and
arm64), no Node.js needed. See [With Docker](#with-docker).

### Credentials

The CLI reads `DUOLINGO_USERNAME`, `DUOLINGO_JWT` and optional
`DUOLINGO_REGION` from the environment. You can also put them in `~/.config/duolingo/config`:

```bash
umask 077
mkdir -p ~/.config/duolingo
cat > ~/.config/duolingo/config <<'EOF'
DUOLINGO_REGION=global
DUOLINGO_USERNAME=your_username
DUOLINGO_JWT=your_jwt_token
EOF
chmod 0600 ~/.config/duolingo/config
```

With no file, a standalone username and JWT still select global by default.
For an existing file, add an explicit `DUOLINGO_REGION=global` or `cn` and
keep both matching credentials in that file. Remove partial environment
overrides. Only a complete environment tuple with the same explicit region
takes precedence. Incomplete, duplicate, conflicting or unreadable settings
stop startup. On POSIX use an owned regular file (mode `0600`, no symlink).
The client cannot infer the issuer from the token.

### Commands

Output is JSON by default. Use `--format markdown` (or `-f markdown`) for the
same readable text the MCP tools return.

```bash
duolingo streak
duolingo --format markdown progress es
duolingo known-words fr --username someone
duolingo leaderboard --unit month
```

| Command                                             | Description                                            |
| --------------------------------------------------- | ------------------------------------------------------ |
| `user [-u name]`                                    | Profile: name, bio, location, followers, languages     |
| `settings`                                          | Account settings                                       |
| `streak [-u name]`                                  | Current streak, daily goal and longest streak          |
| `xp`                                                | XP earned and lessons completed today                  |
| `languages [-u name]`                               | Languages being learned, with abbreviations            |
| `courses [-u name]`                                 | All courses, including Math, Chess and Music           |
| `switch-course <abbr> [--from abbr]`                | Make another language course the active one            |
| `friends`                                           | Users the authenticated user follows                   |
| `calendar [-u name]`                                | Recent activity of the current course                  |
| `leaderboard [--unit week\|month]`                  | Friends ranked by XP                                   |
| `shop`                                              | Shop items and prices                                  |
| `health`                                            | Hearts and refill status                               |
| `currencies`                                        | Gem and lingot balances                                |
| `streak-goal`                                       | Current streak goal and checkpoints                    |
| `language <name> [-u name]`                         | Level, points and streak of a language (e.g. `French`) |
| `progress <abbr>`                                   | Detailed progress in a language (e.g. `fr`)            |
| `topics <abbr> [--filter f] [-u name]`              | Topic names, see below for the filters                 |
| `known-words <abbr> [-u name]`                      | Words learned                                          |
| `learned-skills <abbr> [-u name]`                   | Learned skills in learning order                       |
| `voices [abbr]`                                     | Text-to-speech voices                                  |
| `audio-url <word> [abbr] [--voice v] [--no-random]` | Pronunciation audio URL                                |
| `mcp`                                               | Start the MCP server (stdio)                           |

`topics --filter` takes `known` (learned, the default), `unknown` (not learned
yet), `golden` (learned and fully mastered) or `reviewable` (learned, but not
fully mastered).

Errors go to stderr and the CLI exits with code 1.

### With Docker

Arguments after the image name are passed to the CLI. `-e NAME` without a
value takes the variable from your shell:

```bash
docker run --rm -e DUOLINGO_USERNAME -e DUOLINGO_JWT udondan/duolingo streak
```

As an alias, the image behaves like an installed `duolingo`:

```bash
alias duolingo='docker run --rm -e DUOLINGO_USERNAME -e DUOLINGO_JWT udondan/duolingo'

duolingo --format markdown progress es
```

The config file `~/.config/duolingo/config` is not visible inside the
container, so pass the credentials as environment variables.

---

## MCP Server

### MCP Installation

The server is listed in the
[MCP Registry](https://registry.modelcontextprotocol.io/v0/servers?search=io.github.udondan/duolingo)
as `io.github.udondan/duolingo`.

**Option A — run directly with npx (no install needed):**

```bash
DUOLINGO_USERNAME=your_username DUOLINGO_JWT=your_jwt npx -y @udondan/duolingo mcp
```

**Option B — install globally:**

```bash
npm install -g @udondan/duolingo
DUOLINGO_USERNAME=your_username DUOLINGO_JWT=your_jwt duolingo mcp
```

**Option C — run the Docker image:**

```bash
docker run --rm -i -e DUOLINGO_USERNAME -e DUOLINGO_JWT udondan/duolingo
```

Without arguments, the image starts the MCP server. `-i` keeps stdin open,
which the server uses to talk to the client.

**Option D — clone and build from source:**

```bash
git clone https://github.com/udondan/duolingo.git
cd duolingo
bun install && bun run build
node dist/cli.js mcp
```

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "duolingo": {
      "command": "npx",
      "args": ["-y", "@udondan/duolingo", "mcp"],
      "env": {
        "DUOLINGO_USERNAME": "your_username",
        "DUOLINGO_JWT": "your_jwt_token"
      }
    }
  }
}
```

With Docker instead of `npx`, the entry looks like this. `-e NAME` without a
value passes the variable from `env` to the container:

```json
{
  "mcpServers": {
    "duolingo": {
      "command": "docker",
      "args": [
        "run",
        "--rm",
        "-i",
        "-e",
        "DUOLINGO_USERNAME",
        "-e",
        "DUOLINGO_JWT",
        "udondan/duolingo"
      ],
      "env": {
        "DUOLINGO_USERNAME": "your_username",
        "DUOLINGO_JWT": "your_jwt_token"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add duolingo -- npx -y @udondan/duolingo mcp
```

Then set the environment variables before starting Claude Code:

```bash
export DUOLINGO_USERNAME="your_username"
export DUOLINGO_JWT="your_jwt_token"
```

### Docker MCP Toolkit

With the [Docker MCP Toolkit](https://docs.docker.com/ai/mcp-catalog-and-toolkit/toolkit/)
of Docker Desktop, the server runs as a container behind the MCP Gateway. The
gateway starts the container on demand and passes its tools on to the connected
clients. The credentials are stored as secrets in Docker Desktop instead of in
plain text in the client configuration.

Requires Docker Desktop with the MCP Toolkit enabled.

1. Download the server definition
   [`docker-mcp.yml`](https://github.com/udondan/duolingo/blob/main/docker-mcp.yml)
   and add it to a Toolkit profile. The Toolkit only reads such files from its catalogs
   directory:

   ```bash
   mkdir -p ~/.docker/mcp/catalogs
   curl -fsSL https://raw.githubusercontent.com/udondan/duolingo/main/docker-mcp.yml -o ~/.docker/mcp/catalogs/duolingo.yml

   # new profile "duolingo" ...
   docker mcp profile create --name duolingo --id duolingo --server "file://$HOME/.docker/mcp/catalogs/duolingo.yml"
   # ... or add it to an existing profile
   docker mcp profile server add default --server "file://$HOME/.docker/mcp/catalogs/duolingo.yml"
   ```

   The profile keeps the image at the version it had when it was added. Run
   `profile server add` again to update.

2. Store the credentials as secrets (see [Getting Your JWT Token](#getting-your-jwt-token)):

   ```bash
   docker mcp secret set duolingo.username=your_username
   docker mcp secret set duolingo.jwt=your_jwt_token
   ```

3. Connect a client to the profile:

   ```bash
   docker mcp client connect claude-desktop --profile duolingo
   ```

   `docker mcp client connect --help` lists more clients such as `claude-code`,
   `cursor` or `vscode`. This also works in Docker Desktop under _MCP Toolkit_.

`docker mcp gateway run --profile duolingo --dry-run --verbose` checks the setup
without starting a client. The output should end with `duolingo: (N tools)`.

### Available Tools

All Global tools are **read-only** except `duolingo_switch_course`, which changes the
active course of your account.

#### Account

| Tool                             | Description                                                                  |
| -------------------------------- | ---------------------------------------------------------------------------- |
| `duolingo_get_user_info`         | Profile: username, name, bio, location, avatar, followers, learning language |
| `duolingo_get_settings`          | Notification and account settings                                            |
| `duolingo_get_streak_info`       | Current streak, longest streak, daily goal, extended today                   |
| `duolingo_get_daily_xp_progress` | XP goal, XP earned today, lessons completed today                            |
| `duolingo_get_languages`         | Languages being learned, each with full name and abbreviation                |
| `duolingo_get_courses`           | All courses including Math, Chess, and Music with XP per course              |
| `duolingo_switch_course`         | Make another of your language courses the active one (changes the account)   |
| `duolingo_get_friends`           | Users the authenticated user follows, with total XP                          |
| `duolingo_get_calendar`          | Recent activity calendar for the current course (~last 2 weeks)              |
| `duolingo_get_leaderboard`       | Authenticated user's friends sorted by XP for week or month                  |
| `duolingo_get_shop_items`        | Full shop catalogue with prices and item types                               |
| `duolingo_get_health`            | Current hearts count, max hearts, refill timing                              |
| `duolingo_get_currencies`        | Gem and lingot balances                                                      |
| `duolingo_get_streak_goal`       | Current streak goal with upcoming checkpoints                                |

#### Language

| Tool                             | Description                                               |
| -------------------------------- | --------------------------------------------------------- |
| `duolingo_get_language_details`  | Level, points, streak for a specific language             |
| `duolingo_get_language_progress` | Detailed progress: level %, points to next level, fluency |
| `duolingo_get_topics`            | Topic names: known, unknown, golden or reviewable         |
| `duolingo_get_known_words`       | Set of known words for a language                         |
| `duolingo_get_learned_skills`    | Full skill objects sorted by learning order               |
| `duolingo_get_language_voices`   | Available TTS voice names for a language                  |
| `duolingo_get_audio_url`         | Pronunciation audio URL for a word                        |

Courses on the learning path no longer fill the legacy skill tree. For the
authenticated user's current course, the topic, skill and word tools read it
from the current API instead: there, a topic is mastered once all its levels
(crowns) are finished, and words come from the Words page. Duolingo only
returns this for the active course; for your other courses the tools say so,
and `duolingo_switch_course` makes one of them active. Switching changes the
active course in the Duolingo apps too, so the tool is only meant to be used
when you ask for it.

---

## Library

### Library Installation

```bash
npm install @udondan/duolingo
```

### Quick Start

```typescript
import { DuolingoClient } from '@udondan/duolingo';

const client = new DuolingoClient('your_username', 'your_jwt_token');

// Get all courses including Math, Chess, and Music
const userData = await client.getUserData();
const userId = userData.id;
const v2 = await client.getUserDataV2(userId);
for (const course of v2.courses) {
  console.log(`${course.subject}: ${course.xp} XP`);
}

// Get streak info
const streak = v2.streak;
const longestStreak = v2.streakData.longestStreak?.length;

// Get friends
const friends = await client.getFollowing(userId);
for (const friend of friends) {
  console.log(`${friend.username}: ${friend.totalXp} XP`);
}

// Get shop items
const items = await client.getShopItems();
const streakFreeze = items.find((i) => i.id === 'streak_freeze');

// Get hearts
const health = await client.getHealth();
console.log(`Hearts: ${health.hearts}/${health.maxHearts}`);
```

### API Reference

#### `new DuolingoClient(username, jwt, region?)`

The constructor defaults to `'global'` and caches international profile data
per instance. For CN, pass `'cn'` and read through `client.cn` as described
in [CN compatibility](CN-COMPATIBILITY.md). The environment-based `getClient()`
reads `DUOLINGO_REGION`. The SDK does not load the CLI config file.

```typescript
const client = new DuolingoClient('your_username', 'your_jwt_token');
```

#### User Data

```typescript
// Legacy API — returns language_data with skills, calendar, etc.
// Required for: language details, topics, known words, learned skills
const userData = await client.getUserData(username?);

// 2023-05-23 API — returns all courses (language + math/chess/music),
// richer streak data, subscriber level, gems, health
const userId = userData.id;
const v2 = await client.getUserDataV2(userId);

// Resolve a username to a numeric user ID
const id = await client.getUserIdByUsername('someuser');
```

#### Courses (all subjects)

```typescript
const v2 = await client.getUserDataV2(userId);

// All courses
v2.courses; // DuolingoCourse[]

// Filter by subject
const langCourses = v2.courses.filter((c) => c.subject === 'language');
const mathCourses = v2.courses.filter((c) => c.subject === 'math');
const chessCourses = v2.courses.filter((c) => c.subject === 'chess');
const musicCourses = v2.courses.filter((c) => c.subject === 'music');
```

Each course has: `id`, `subject`, `topic`, `xp`, `fromLanguage`.
Language courses also have: `learningLanguage`, `title`, `authorId`.

```typescript
// Make another language course the active one. This changes the account:
// the Duolingo apps continue with that course. Pass the source language
// when you learn the language from more than one.
const course = await client.switchCourse('es'); // DuolingoCourse
await client.switchCourse('fr', 'de');
```

#### Daily XP Progress

```typescript
const progress = await client.getUserDataById(userId, [
  'xpGoal',
  'xpGains',
  'streakData',
]);
// progress.xpGoal    — daily XP goal
// progress.xpGains   — array of { xp, skillId, time } for recent lessons
// progress.streakData.updatedTimestamp — last streak update
```

#### Friends & Social

```typescript
// People this user follows (= friends)
const following = await client.getFollowing(userId);
// following[0].username, .totalXp, .userScore?.score (weekly XP), .isFollowedBy

// People who follow this user
const followers = await client.getFollowers(userId);
```

#### Shop, Health & Currencies

```typescript
// Full shop catalogue (read-only)
const items = await client.getShopItems();
// items[0].id, .name, .type, .price, .currencyType, .lastUsedDate

// Hearts / health (authenticated user only)
const health = await client.getHealth();
// health.hearts, .maxHearts, .eligibleForFreeRefill, .secondsUntilNextHeartSegment

// Gem and lingot balances (authenticated user only)
const { gems, lingots } = await client.getCurrencies();
```

#### Streak Goals

```typescript
// Current streak goal with checkpoints
const goal = await client.getStreakGoalCurrent();
// goal.hasActiveGoal, goal.streakGoal.lastCompleteGoal, .checkpoints, .nextSelectedGoal

// Available next goal options
const options = await client.getStreakGoalNextOptions();
```

#### TTS Audio

```typescript
// Discover available voices for a language
const voices = await client.getLanguageVoices('es'); // ['beaes', 'juniores', ...]

// Build an audio URL
const url = await client.buildAudioUrl('hola', 'es');
const urlWithVoice = await client.buildAudioUrl('hola', 'es', 'beaes');
```

Global daily XP uses the host’s local midnight through the current instant,
including both endpoints. A streak update does not set the day boundary.
Legacy profile reads require a positive safe integer ID and a username
matching the request without regard to case. Invalid profiles are not cached.
Global MCP marks invalid profile, challenge and rate-limit failures with
`isError`. Voice discovery surfaces HTTP 429 without caching an empty list.
Direct practice-session calls retain their existing nullable result.

#### Error Handling

Read requests that fail for a transient reason (HTTP 500, 502, 503, 504
or a connection reset) are retried twice, after about 1 and 3 seconds or as
long as `Retry-After` asks for. A delay over five seconds, cancellation or
HTTP 429 stops the call immediately. Other errors, and writes
such as switching the course, are not retried.

```typescript
import {
  DuolingoClient,
  DuolingoAuthError,
  DuolingoNotFoundError,
  DuolingoCaptchaError,
  DuolingoClientError,
} from '@udondan/duolingo';

try {
  const data = await client.getUserData('someuser');
} catch (err) {
  if (err instanceof DuolingoAuthError) {
    // JWT expired — extract a new one from the browser
  } else if (err instanceof DuolingoNotFoundError) {
    // User does not exist
  } else if (err instanceof DuolingoCaptchaError) {
    // Duolingo blocked the request — try again later
  } else if (err instanceof DuolingoClientError) {
    // Other API error
  }
}
```

---

## Development

Setup, tests, the rules for MCP tools and commits are described in
[CONTRIBUTING.md](https://github.com/udondan/duolingo/blob/main/CONTRIBUTING.md).

### Project Structure

```text
src/
├── index.ts           # Library entry point — exports client, types, errors
├── cli.ts             # `duolingo` binary
├── mcp.ts             # MCP server (stdio transport), started by `duolingo mcp`
├── version.ts         # Package version
├── cli/
│   ├── program.ts     # CLI commands (commander)
│   └── config-file.ts # ~/.config/duolingo/config loader
├── client/
│   ├── duolingo.ts    # DuolingoClient — all API methods
│   ├── courses.ts     # Picking the course to switch to
│   ├── tts.ts         # TTS voices and audio URLs
│   ├── types.ts       # TypeScript interfaces for all API responses
│   ├── retry.ts       # Retrying of transient errors
│   └── errors.ts      # Custom error classes
├── views/
│   ├── account.ts     # Languages, courses, shop, health, currencies
│   ├── language.ts    # Language details, progress, topics, words, audio
│   ├── path-course.ts # Courses on the learning path
│   ├── profile.ts     # User info and settings
│   ├── progress.ts    # Streak, daily XP, streak goal, calendar
│   ├── social.ts      # Friends and leaderboard
│   └── view.ts        # View type and rendering
└── tools/
    ├── account.ts     # Account tools
    ├── language.ts    # Language tools
    └── helpers.ts     # Shared utilities (error handling, Zod schemas)
```

### API Versions Used

| Endpoint                                   | API Version | Used For                                      |
| ------------------------------------------ | ----------- | --------------------------------------------- |
| `/users/<username>`                        | Legacy      | User profile, language data, skills, calendar |
| `/2023-05-23/users/{id}`                   | Current     | Courses (all subjects), streak, health, gems  |
| `PATCH /2023-05-23/users/{id}`             | Current     | Switching the active course                   |
| `/2023-05-23/friends/users/{id}/following` | Current     | Friends, leaderboard                          |
| `/2023-05-23/shop-items`                   | Current     | Shop catalogue                                |
| `/users/{id}/streak-goal-current`          | Current     | Streak goals                                  |
| `/2017-06-30/sessions`                     | Current     | TTS voice discovery                           |

---

## Security and contributing

Please report vulnerabilities privately as described in
[SECURITY.md](https://github.com/udondan/duolingo/blob/main/SECURITY.md), not in
a public issue. To contribute, see
[CONTRIBUTING.md](https://github.com/udondan/duolingo/blob/main/CONTRIBUTING.md).

## License

MIT — see [LICENSE](https://github.com/udondan/duolingo/blob/main/LICENSE)

## Disclaimer

This is an unofficial, independent open-source project and is not affiliated
with Duolingo, Inc. Duolingo is a trademark of Duolingo, Inc. The name is used
only to describe compatibility. The API used is not public and may change at any
time. Use at your own risk and in accordance with the Duolingo Terms and
Conditions.
