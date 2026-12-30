# Duolingo CN independent security review

**FAIL — hold acceptance.** 2026-12-30, baseline `318fbff` → `993a15904ddab83d99a866f0c0468705b8a6de35`. No P0 identified. P1 blocks release. P2 affects correctness or reliability. P3 is hardening. Evidence is source and synthetic offline execution only. No private stores, accounts, live traffic or service changes.

## Findings

**P1 · FAIL · The same environment credentials can silently change sites.** In `src/cli/config-file.ts:43–65,84–92`, an unset environment region inherits the file region, even when both credentials came from the environment. Refusing an insecure file merely warns and returns. The default then becomes global (`src/client/duolingo.ts:53–56,697–723`). Probe A observed one authenticated GET to .cn with mode 0600 and one to .com with 0644, using identical inputs otherwise. The mock checks bearer equality. This can disclose a CN bearer to the international service, or a global bearer to CN when a CN file is present. It also changes MCP discovery from 11 reads to the global set including switch-course. No write was attempted. The new explicit region mismatch guard and active singleton check cannot protect the first request. This residual behavior predates the diff and `tests/server/cn-smoke.py:test_global_and_config` even expects region-only inheritance.

Resolve credentials and region as a unit. Keep legacy standalone environment credentials global when no file is involved. Reject ambiguous mixed sources and unreadable/insecure region-bearing configurations before client creation unless a complete explicit environment selection is present. Test both directions, partial overrides and failed loads with **zero requests**. Document migration for split configurations. No local check here proves token issuance.

**P2 · FAIL · Daily XP reports unknown activity as zero.** Probe B returned `xp_today: 0` for an empty sample while calendar explicitly says missing days are unknown. `src/views/china.ts:108–118,168–206` sums supplied rows only. `src/client/china.ts:66–69,175–177` strips extra metadata and performs one profile read. Neither MCP's daily description nor its result conveys incompleteness. A partial day can also undercount, and repeated rows count repeatedly. The synthetic continuation marker tests handling of unknown fields only. There is no evidence that CN offers this cursor or a complete XP history. Return an observed sum, coverage, cutoff and duplicate policy in both formats, with unknown actual total unless completeness is established. Test empty, prior-only, repeated and truncated samples. Keep calendar sample-only. This daily issue is inherited and newly visible beside calendar.

**P2 · FAIL · MCP cancellation leaves retries running.** Probe B saw two calls by 1.2 s after cancelling during a 503 backoff. `src/tools/china.ts:65–110` ignores handler context, `src/client/china.ts:107–119` installs only a per-attempt deadline and `src/client/retry.ts:56–74` sleeps unconditionally. The new Axios ERR_CANCELED check works only when that error reaches the helper. SECURITY.md:40 overstates cancellation. Pass caller cancellation through waits and requests, detach each cancelled waiter and abort shared work only when no waiters remain. Assert no next attempt after the last cancellation and continued success for one remaining waiter. Identical simultaneous reads share work per instance, distinct masks and later calls do not. There is no shared 429 cooldown or cross-instance ceiling. Do not promise one.

**P2 · FAIL · International retry behavior changed.** The shared helper removed 429 from the transient set and now throws for waits above 5 s instead of retrying after a capped wait (`git diff 318fbff -- src/client/retry.ts`, global caller `src/client/duolingo.ts:664–670`). This is documented and safer for throttling, but callers that recovered automatically now see an error. Retain the safer stop policy with explicit compatibility sign-off and a global adapter regression test, or scope policy by region if strict parity is required. Do not retry earlier than instructed. The 429 stop applies per GET, not to all subsequent calls.

**P2 · FAIL · Tool errors look successful to MCP consumers.** Probe B's rejected username produced an Error string with `isError` absent. `src/tools/helpers.ts:reply` catches runtime failures as ordinary text, including auth and 429 failures, even in JSON mode. Strict schema rejection instead sets the flag (`tests/server/mcp.test.ts:509ff`). Return `isError: true` with sanitized text on caught errors and test both formats. Shared pre-existing behavior, including the four added CN tools.

**P3 · FAIL · Global lexeme pagination lacks a total bound.** Source only, unchanged `src/client/duolingo.ts:556–576`. Empty pages and nonadvancing cursors stop, but nonempty repeated data with ever-increasing indices keeps appending and POSTing. Add a page/item budget, safe integer cursor check and explicit incomplete-result error. Mock consecutive identical pages with increasing cursors through the budget. This path is unavailable in CN and provides no evidence of CN history support.

## Checks and limits

- **PASS offline** — 11 CN read tools, 21 global tools, CLI and stdio smoke, fixed HTTPS GET masks, redirect rejection, identity mismatch and other-user rejection, sanitized transport failures. CN has no international transport (`src/client/duolingo.ts:89–117,408,641–670`). Session POST and course PATCH require it. No CN mutation path found. Direct SDK construction selects its own region. Singleton reuse protection covers only the current token, not independent clients, reset or token A→B→A.
- **PASS offline** — grouped current-course counts, learned filter above zero, balances, UTC+08 boundaries, future exclusion, observed date order, overflow rejection, same-instance coalescing and failure eviction. See `tests/client/china.test.ts`. These tests cannot establish server field semantics, mastery, lesson counts from gains, or complete history.
- **PASS offline** — smoke counted one 429 attempt and three simulated timeout/503 attempts. The timeout mock invokes a callback, not a real elapsed deadline. Retry unit tests cover cancellation errors and excessive waits. Coverage does not establish end-to-end cancellation.
- **BLOCKED / out of scope** — live auth, endpoint availability, actual retention/pagination, rate limits and real account effects. No live acceptance inferred. **BLOCKED checkpoint** — `mise run hooks` exited 127 (mise unavailable) and Git metadata is read-only. Report preserved without bypassing hooks.

## Reproduction

Node 26.15.1, installed worktree dependencies. Run from candidate root in Bash. The temporary archive omits local config and integration execution. Source typecheck, build, 358/358 unit tests (11 files, all four aggregate coverage measures 100%), 7/7 smoke groups and diff whitespace check passed. Additional `tsconfig.lint.json` compilation failed with 16 diagnostics in integration and package export tests, identical on both revisions. This extra check is separate from the package typecheck.

```bash
git diff --check 318fbff
d=$(mktemp -d)
mkdir "$d/base" "$d/home"
for pair in HEAD:. 318fbff:base; do
  git archive "${pair%:*}" src tests package.json tsconfig.json tsconfig.lint.json \
    vitest.config.ts eslint.config.js prettier.config.js | tar -xC "$d/${pair#*:}"
done
ln -s "$PWD/node_modules" "$d/node_modules"
cd "$d"
clean() { env -i PATH=/usr/bin HOME="$PWD/home" "$@"; }
clean node_modules/.bin/tsc --noEmit
clean node_modules/.bin/vitest run --exclude 'tests/integration/**' --coverage
clean node_modules/.bin/tsc && clean python3 tests/server/cn-smoke.py
clean node_modules/.bin/tsc -p tsconfig.lint.json >head.txt
(cd base && env -i PATH=/usr/bin HOME="$d/home" ../node_modules/.bin/tsc -p tsconfig.lint.json >../base.txt)
diff -u base.txt head.txt
```

### A — same token, different transport destinations

Continue in the temporary directory. Both runs exited 0. The preload rejects sockets, wrong hosts, methods, counts and bearer mismatch (`tests/server/offline-http.mjs:66–105`).

```bash
f=home/.config/duolingo/config
mkdir -p "$(dirname "$f")"
printf 'DUOLINGO_REGION=cn\n' >"$f"
for mode in 600 644; do
  chmod "$mode" "$f"
  clean DUOLINGO_USERNAME=fixture DUOLINGO_JWT=a.eyJzdWIiOjQyfQ.b EXPECT_REQUESTS=1 \
    SCENARIO=$([ "$mode" = 600 ] && echo cn || echo global) \
    node --import ./tests/server/offline-http.mjs dist/cli.js user >/dev/null
  echo "$mode exit=$?"
done
```

### B — in-memory MCP with synthetic Axios responses

Save as `probe.mjs` in the temporary directory and run `clean node probe.mjs`. The replacement transport never opens a socket.

```js
import axios from 'axios';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {createServer} from './dist/mcp.js';
import {loadConfigFile} from './dist/cli/config-file.js';
import {writeFileSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
Object.assign(process.env,{DUOLINGO_USERNAME:'fixture',DUOLINGO_JWT:'a.eyJzdWIiOjQyfQ.b'});
writeFileSync('region','DUOLINGO_REGION=cn\n',{mode:0o600});
loadConfigFile('region');
const id={id:42,username:'fixture'};
let calls=0, signal, retry=false, ready;
const started=new Promise(r=>ready=r);
axios.create=opts=>({get:async(url,o)=>{
  calls++; signal=o.signal;
  if(retry){ready();throw {isAxiosError:true,response:{status:503,headers:{'retry-after':'1'}}}}
  console.log(new URL(url).hostname,opts.headers.Authorization==='Bearer '+process.env.DUOLINGO_JWT);
  return {data:{...id,xpGoal:20,xpGains:[],pagination:{nextStartIndex:1}}};
}});
const s=createServer(), c=new Client({name:'fixture',version:'1'});
const [a,b]=InMemoryTransport.createLinkedPair();
await s.connect(a); await c.connect(b);
const call=(name,args={},signal)=>c.callTool({name:'duolingo_get_'+name,arguments:args},undefined,{signal});
for(const [n,args] of [['daily_xp_progress',{response_format:'json'}],['calendar'],['calendar',{username:'other'}]]){
 const r=await call(n,args); console.log(r.isError,r.content[0].text);
}
retry=true; calls=0;
const ac=new AbortController();
const p=call('currencies',{},ac.signal).catch(()=>{});
await started; ac.abort(); await p; await wait(1200);
console.log('after abort',calls,signal.aborted);
await c.close(); await s.close();
```

## Final Sprint independent review and recheck (2026-12-30)

A fresh independent Codex review and subsequent targeted recheck reproduced and verified fixes for response-header rate-limit/authentication gates that could previously be delayed by slow, compressed, oversized or cancelled response bodies; partial-response acceptance; CN SDK optional-field type regression; bounded output and error sanitization. The recheck exercised response-header gates under those conditions and rejected 206/Content-Range. No unresolved high/medium finding was carried into release. A separate final packaging removed the Level endpoint that timed out in real acceptance, preserving the remaining nineteen read-only tools and Global's 21-tool surface. No permission bypass, account mutations, cross-region credential forwarding, or personal learning data in repository evidence. Final deployment and E2E results: [acceptance report](CN-ACCEPTANCE-REPORT.md).
