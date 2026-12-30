# Duolingo CN 学习历史候选 · 独立动态复验

候选 `c5571ea4c1be83832b1f872561e7fed08b1172e8`。日期 2026-12-30。此为独立 Dot 动态回归，不是 Gemini 的静态审查本身。读取静态审查与整改报告后从 Git 精确归档到新的临时目录，复制现有依赖，隔离 HOME、清空环境、禁止 Socket.connect。仅使用合成账号、数据及网络替身；不访问真实账户、凭据、API、生产服务、远端仓库。未修改源仓库。

## 结论

两个新增 CN 工具的目标整改均通过独立离线探针；没有发现新的 CN P0/P1 阻断事实。**发现一项既有 Global 日界测试夹具不稳定，建议修复测试时间再做最终放行。** 这不是已确认的产品运行时缺陷；正确的日历日过滤会在 UTC 午夜后第一小时拒绝昨日记录，旧测试反而错误期待昨日数据计入今日。CN 隔离试点仍待真实只读账户验收，不应将合成结果描述为真用户数据。

## 标准验证

| 项目 | 实际结果 |
|---|---|
| tsc / tsc --noEmit | PASS / PASS |
| ESLint / Prettier src/tests | PASS / PASS |
| 初次 UTC 离线选择集（排除 integration），实际 UTC 00:56:14 | 463/466 PASS，3 个 Global XP 测试失败；13 文件中 2 失败 |
| Asia/Shanghai 标准全量 guarded run（无 LIVE opt-in/任何凭据，integration 部分仅提前 return） | 15 文件、524/524 框架报告通过；100% aggregate statements/branches/functions/lines |
| 编译 CLI / stdio 冒烟 | 8/8 groups PASS |
| 独立新工具合成 stdio MCP | 23/23 |
| 独立 CLI 非法入参 | 7/7，零替身运输 |

注意 524 是 test runner 计数，不是 524 个真实集成行为：两个 integration 文件的 58 个用例未启用 live，未请求真实服务；非 integration 集为 466 项。覆盖率按仓内排除 src/cli.ts 的设置；不能替代真实 API 验收。ESLint 首次误扫临时独立探针，移出临时归档根后项目标准命令重新 PASS。未修改候选源码或测试。

## 已确认失败与原因

UTC 00:56 实际运行失败三项：
- tests/server/mcp.test.ts:398, duolingo_get_daily_xp_progress returns XP progress：展示 0 而断言包含 10。
- tests/tools/account.test.ts:364, returns JSON XP progress：xp_today 0，断言 10。
- tests/tools/account.test.ts:394, filters out old lessons from yesterday：lessons_today 为空，断言 1。

夹具以 Date.now()-3600 作为所谓「今日」记录。在 UTC 00:56，此为昨日 23:56；产品按当前本地日界筛选的行为符合 G1 修复。相同精确源码在 TZ=Asia/Shanghai（08:56 当地时间）全量通过。建议用固定时钟或明确当地午夜至现在的确定性夹具，覆盖 00:00、00:01、跨日、未来记录而不是绕过正确过滤。保留初次日志；不要将第二次通过抹掉首次失败。

## 独立实际编译工具探针

使用 Git 归档内编译 CLI，以仓内 offline-http 运输替身的独立变体拦截 HTTPS，所有 Socket.connect 禁止；Python 通过 JSON-RPC initialize、tools/list、tools/call 实际交互。每条预期请求次数由替身进程退出码验证，同时核对 CN 固定 HTTPS 主机、GET、所有者路径与所请求字段。

23 组 MCP 验证：

1. CN discovery 恰好 13 工具，全 readOnlyHint；包括原有 11 和 course_path/xp_summaries。Global 恰好 21，仍只有 switch_course 标记写工具；标准冒烟同时实际调用全部原有 11 CN 工具。
2. section index 7、2 按服务器顺序保留；status_reported=false，说明未请求 status。替身只接受修复后的无 status 字段投影。
3. index 7 中 unitIndex 非顺序（12、99、5、41、7），三个请求 offset 0/2/4 limit 2 恰好返回 [12,99]、[5,41]、[7]，next_offset=2/4/null，无遗漏重复。
4. 独立空 section 返回空 units/next_offset=null。
5. 空字符串、纯空白和 null objective Markdown 均显示 unknown objective（3 条），普通多行 objective 转成可读「one two」。
6. C0 ESC、C1 CSI、Bidi override、意外 status=ACTIVE 各自对 JSON 和 Markdown 返回 isError/INVALID_FIELDS，共 8 组；不输出源值。
7. XP 混入另一 owner ID 的行：IDENTITY；重复 UTC 日期、未来 UTC 日期：INVALID_FIELDS；拒绝整个响应。
8. 空 XP 数组：JSON summaries=[]、row_identity_verified=false、missing days unknown；Markdown 明示 no row ID to verify，不把空记录解释为未学习。
9. 模拟请求始于 2026-12-29 UTC 23:59:59，响应时刻跨到 2026-12-30 UTC 00:00:01，响应当日 UTC 日期接受，end_date 与 row.utc_date 皆 2026-12-30；无 userId 回显。
10. 同日将来的 raw Unix 秒可作为日期键接受，不声称事件时间；gainedXp=0 保留，dailyGoalXp=null 维持未知，row_identity_verified=true，userId 被剥离。

共 7 个 CLI 早拒（逐项确定 EXPECT_REQUESTS=0，错误进程退出 1，stdout 空，无凭据输出）：不安全整数 9007199254740993、科学计数 1e2、无 section 的 offset、limit=21、未来日期、超过31 UTC 日窗、非法日期 2026-02-30。

## 仍未验证及部署门禁

- 远端真实 UTC+8/UTC 日期分界、XP 历史留存范围、时间字段单位及完整日覆盖未证实。
- course_path 的 status 不请求；无法确认当前 unit、技能实际掌握度。真实 vocabulary 能力仍不支持。
- 本轮未实测 CN ChatGPT 新工具、真实端点、不涉及配置迁移或服务替换；不宣称生产成功。
- 建议先将上述 3 个 Global 夹具修成确定时间后全量离线复验，再独立 CN 候选进行低频只读实际验证；遇身份不匹配、挑战、429 停止，保留旧候选可快速恢复。

证据：/tmp/duo-study-qa-vitest.txt（UTC 首次失败）、/tmp/duo-study-qa-vitest-shanghai.txt（全量通过）、/tmp/duo-study-qa-independent.txt（30 组独立动态）、/tmp/duo-study-qa-independent-transport.mjs 与 /tmp/duo-study-qa-independent.py（合成替身及探针，临时归档中运行后移出）。均不包含真实账号或凭据。
