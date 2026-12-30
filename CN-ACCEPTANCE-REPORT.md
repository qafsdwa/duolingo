# Duolingo CN 阶段 B 验收记录

2026-12-30 · `feat/cn-full-api` · HEAD `420183e` 上的工作区检查点

**源码及离线模拟 PASS。真实 CN MCP 未验，交由 Dot 独立复核。** 未调用真实账户、运行 live 测试、部署、推送、发布或变更运行服务。使用 Node 26.15.1、已有 node_modules、隔离的临时 HOME 和合成夹具。未更改依赖、锁文件和覆盖率配置。

| 检查 | 结果 |
| --- | --- |
| `tsc --noEmit`、`tsc` | PASS，类型检查及编译 |
| `eslint .`、`prettier --check "src/**/*.ts" "tests/**/*.ts"` | PASS |
| `vitest run --coverage --exclude 'tests/integration/**'` | PASS，11 个文件，358/358，语句、分支、函数、行均 100% |
| `python3 tests/server/cn-smoke.py` | PASS，原 7/7 组，含编译版 CLI、CN 11 项调用和 Global 21 项发现 |
| TDQS lint，失败阈值 warning | PASS，Global 与 CN 各 0 错误、0 警告，分别 21、13 条提示。直接 --command 连接关闭，改为离线 stdio 读取 tools/list 后通过 --file - 检查 |
| `git diff --check`、server.json JSON 解析 | PASS |

测试覆盖 2017/2023 精确路径和掩码、GET 方法、固定主机与授权头、无重定向、双重身份、错误脱敏、额外输入、畸形分组和缺失计数、语言不匹配、货币缺失、零值、UTC+08 跨年午夜、乱序、重复、缺日、空样本、未来、毫秒和合计溢出。另验证并发合并和失败清理、配置与账户隔离、429 单次、取消、超预算等待、503 及模拟超时。冒烟预加载器拦截 HTTPS 并禁止套接字连接。

## Dot 待验

1. 独立检查变更、构建来源和选区。已运行服务保持原状。真实 MCP 工具发现与调用均未由本轮确认。
2. 在既有授权内核对本人身份、技能语言对与分组、已完成等级筛选、两项余额、样本时间单位及可见范围。只记录脱敏结论。缺少跨日数据时保留历史跨度未知。
3. 认证、重定向、限流、挑战、超时或契约异常均停止验收。无真实 POST、切课、会话、购买或其他写操作。

本工作树的共享 Git 元数据位于沙箱可写范围外，未安装钩子或创建提交。mise 不在 PATH，直接调用项目本地二进制。未执行 Qlty、Docker 或发布流程。

## Coordinator acceptance after remediation (2026-12-30)

Candidate `71dcaa3` independently passed 368 unit tests, 100% statement/branch/function/line coverage, 7/7 offline CLI/MCP groups, TypeScript, lint, format and build. A subsequent isolated live MCP run returned `INVALID_FIELDS` for both skills calls, while languages and language progress passed. A bounded authenticated legacy profile GET with identity matched and no challenge verified two nullable counters, as recorded in the compatibility matrix. A synthetic test reproduced the old failure and turned green with the narrow nullable-field repair. `d887dfd` independently passed **369/369** unit tests, all four 100% coverage thresholds, 7/7 offline groups, lint, format, typecheck and build. Missing or arbitrary malformed values remain invalid; null means unknown.

Using only the authorized, owner-only local credential config, the coordinator then started a separate candidate MCP stdio process, discovered 11 tools with read-only annotations, and invoked all 11 individually with four seconds between requests. **11/11 live tools passed semantic JSON validation**: current course skills (null handled), learned skills (strictly positive reported levels), calendar (observed dates only), currencies, user info, courses, languages, language progress, streak, daily XP (observed XP and unknown actual total), and health. No raw account data or tokens were retained; no account mutation, cross-region requests, or service replacement. The old stable 7-tool ChatGPT plugin remains running. Final independent candidate re-review and upgraded ChatGPT discovery/call acceptance are pending.

Independent targeted re-review of `d887dfd` (`CN-UX-RECHECK.md`) passed **53/53** groups: 26 MCP checks, 21 configuration rejections with zero API requests, and six positive controls with exactly one correctly routed mock request each. This confirms the P1 mixed-region/configuration regression and targeted UX/null handling, not a substitute for the final fresh Codex blind audit or upgraded ChatGPT end-to-end validation. Production remains unchanged.

Final candidate `f0fc2c7` independent offline recheck (`CN-FINAL-RECHECK.md`): 401/401 tests from 12 files, 100% aggregate four coverage metrics, 7/7 full compiled stdio smoke, typecheck/build/lint/format PASS; 68/68 independent compiled probes across UTC and Asia/Shanghai; 27/27 region checks (21 reject with zero requests, 6 valid exact-host controls). All seven previously observed C/G issues corrected within the documented scope. CN 11 tools still readOnlyHint, synthetic GET-only fixed-domain. Real account and upgraded ChatGPT runtime are separate gates.

## Isolated real candidate and private runtime verification (05:28 CST)

The exact `f0fc2c7ced27245985c4fa9f5c076841a2645226` code was independently built from a Git archive, installed with pinned Bun 1.5.0 `--production --frozen-lockfile --ignore-scripts`, then started as a separate CN stdio process with the existing secure local account file and a clean environment. Discovery matched exactly 11 read-only tools. All 11 passed genuine low-frequency semantic JSON checks (four seconds between calls); no raw account data, usernames, identifiers or credentials were recorded. No account mutation or cross-region transfer. The new production-dependency stage was prepared separately; old candidate and protected profile rollback retained.

After the real and offline gates, only the dedicated private Duolingo runtime alias was switched to the exact new build; status `ready`, exact command verified. AppFlowy runtime state unchanged. No new public endpoint or release. ChatGPT's current cached tool catalog still advertises 7 tools, and all seven passed actual post-switch read-only semantic calls through the connector, including daily XP with explicit `xp_today: null` for unknown actual total. **The four added tool calls are verified through isolated real local MCP, not yet through ChatGPT's refreshed catalog.** Refresh/reconnect of custom MCP discovery is still required. The user should not be told all 11 ChatGPT tools have passed. Roll back the dedicated runtime to the protected previously verified build if connector behavior regresses; never republish keys.

## ChatGPT refreshed catalog and end-to-end verification (08:06 CST)

ChatGPT now discovers all 11 CN MCP tools. The four previously pending tools were individually invoked at low frequency with the already-authorized account, using JSON results. The current-course response contained grouped skill structures; all returned learned-skill records had integer finishedLevels > 0. The calendar returned observed date/XP/gain samples with explicit unknown missing dates, and currencies returned numeric balances. All four responses passed semantic validation. Together with the previously verified seven actual post-switch calls, the ChatGPT connector has now passed 11/11 end-to-end checks. No raw account values, identifiers, learning contents, or credentials were retained in the report. This does not validate unsupported vocabulary, path, TTS, or write operations. No service or source code changed in this step.

## 2026-12-30 Final Sprint: release gate

Runtime source: 95014a0a267e0b491dd6efbf22b8a0c87da018c3. Candidate patch SHA-256: be7a34460d7e22ecaebccb0837118c8eb60ac6f47004584294a2a7fd0ccc7775.

- Developer regression: 588 checks in each of UTC and Asia/Shanghai, original four coverage thresholds 100%, TypeScript/lint/format/build and 10 synthetic CLI/stdio checks PASS. Coverage includes guarded live tests; these are not real-network results.
- Independent review: corrected rate-limit/authentication header gate (including slow, cancelled, oversized and compressed responses), partial-response handling, SDK type compatibility, bounded paging and misleading UX. Independent recheck passed those regressions; UX exercised 48 synthetic MCP and 14 CLI calls.
- Actual isolated read-only MCP: 19 of 20 experimental tools passed. Shop passed after normalizing optional empty names to null. Level calls repeatedly hit deadlines, including the smaller final request; its public entry points were excluded. No further Level probes. The 19 retained tool implementations are unchanged except shared pagination extraction and removal of Level-specific code.
- Production release is separately gated on tunnel and ChatGPT verification. Current stable 13 runtime and profile remain available for rollback.

### Deployment checkpoint (2026-12-30 12:45 CST)

The final patch was rebuilt independently from an exact Git archive, and all 10 synthetic CLI/stdio tests passed again with the production-only dependency set (unchanged package and lockfile from stable 13). The dedicated tunnel was switched to the new release and confirmed ready/healthy. One ChatGPT health tool request during reconnect returned an error; the next call succeeded. ChatGPT catalogue discovery still showed the cached 13 tools at this checkpoint; expanded discovery and new-tool ChatGPT E2E remain pending. No change to main or the stable branch. Rollback profile and stable runtime preserved.

### Final ChatGPT end-to-end gate (2026-12-30 13:14 CST)

PASS. Fresh ChatGPT discovery exposed exactly 19 CN tools. All six new tools were called on the authorized account through the actual ChatGPT connector with read-only requests, spaced approximately 6 seconds or more apart. The checks retained only tool name, successful result and expected response-shape indicator.

| New tool | ChatGPT actual invocation |
| --- | --- |
| settings | PASS |
| streak_goal | PASS |
| shop_items (limit 2) | PASS |
| topics (current English course, limit 2) | PASS |
| friends (own following only) | PASS |
| language_details (exact name from languages) | PASS |

Existing health and languages also passed actual ChatGPT calls. The other retained tools passed the earlier actual isolated MCP acceptance, not a second full ChatGPT replay. Tunnel ready/healthy and selected runtime confirmed. All nineteen are therefore accepted for this release; experimental Level and unverified vocabulary, voice/audio and leaderboard remain unavailable. No account write, no raw personal data or credentials in Git, no changes to the stable branch or main. The prior 13-tool runtime/profile and validated rollback procedure remain available: stop the dedicated alias, reconnect it with the saved previous runtime and existing safe credential reference, verify health/discovery. No public package/image release.
