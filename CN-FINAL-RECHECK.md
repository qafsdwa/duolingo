# Duolingo CN / Global · 最终候选独立离线复验

候选：`f0fc2c7ced27245985c4fa9f5c076841a2645226`
验证日期：2026-12-30
性质：Dot 侧独立针对性回归，已读取盲审和整改报告，不是新一轮盲审；未访问真实账户或网络。

## 结论

**建议允许隔离的 CN 只读候选进入低频试点；并非已完成生产验收。** 在本轮离线复验范围内，C1–C3、G1–G4 的原问题均未复现，先前区域隔离问题仍保持 fail-closed。未发现新的阻断独立 CN 候选的问题。不要将此结论扩展为 Global 全工具只读，也不要直接替换当前服务或自动上线。

## 独立环境与验证规模

从指定 SHA 执行 git archive 到新临时目录，复用本地现有依赖的副本；Node v26.15.1。清空环境，临时 HOME，预加载禁用 Socket.connect；离线 Axios 替身和仓内 stdio 传输替身仅返回合成资料。没有加载真实凭据、浏览器、登录状态、线上操作或真实 POST；没有改原工作树、部署、推送。

| 验证 | 结果 |
|---|---|
| TypeScript 编译产物（tsc）与标准类型检查（tsc --noEmit） | PASS / PASS |
| ESLint 全量、Prettier src/tests 全量 | PASS / PASS |
| Vitest 离线 client/cli/tools/views/package/server | 12/12 文件，401/401 测试 |
| V8 aggregate coverage（按仓内排除 src/cli.ts 的配置） | Statements / Branches / Functions / Lines = 100% / 100% / 100% / 100% |
| 编译 CLI/stdio 运输冒烟 | 7/7 组 |
| 独立编译 JS + 实际内存 MCP 调用探针 | 34/34 UTC，34/34 Asia/Shanghai；68/68 组执行（同一选择重复两时区，非 68 个不同用例） |
| 历史区域隔离独立 CLI/stdio 回归 | 27/27：21 个拒绝且 0 次模拟运输、6 个正控制且各 1 次预期站点运输 |

所有次数均为合成运输，无真实请求；coverage 与真实 API 兼容性无等价关系。未运行 integration；未独立重复非标准 lint tsconfig（整改报告已注明既有 16 项诊断）。

## C1–C3 / G1–G4 具体证据

- **C1 挑战分类**：200/302/401/403/429/503 × 三类身份（缺失、匹配、不匹配且空标记），共 18 个合成响应；每次工具返回 isError=true、structuredContent.code=CHALLENGE，不泄漏响应哨兵字符串，恰好 1 次 GET，无重试。普通无标记 403 对照为 AUTH。
- **C2 语言标签**：独立选择 es-419（非原测试 zh-Hans），在 languages 实际返回后原样传给 language_progress 和 learned_skills，均成功。仓内 zh-Hans 及非法标签回归也通过。语法接受不证明线上课程存在。
- **C3 控制字符**：合成课程信息含中文、emoji、ESC、C1 符号，user_info/courses Markdown 无原控制序列，中文保留；JSON 原值保留且 JSON 表达可转义。另一次试验含 U+2028，资料 schema 返回 INVALID_FIELDS；该失败属于拒绝非法字符串，不是控制序列执行。调用方仍不能把任意 JSON 字段未经处理嵌入终端或 HTML；未验证所有 Markdown 注入形式。
- **G1 Global 日界**：对两个真实进程 TZ 值 UTC、Asia/Shanghai 各固定当地 01:00，乱序样本含昨日 9 XP、当日零点 3、当日 00:01 2、当前 01:00 4、未来 99。得到 xp_today=9，包含两端、不计昨日/未来，不受昨日 streak 更新时间影响。进程本地日界不是账号时区证明，无法证明 XP 样本完整。
- **G2 Global 缓存**：同一实例顺序返回 HTML、其他用户名、匹配身份但 blockScript、有效资料。前三次 MCP 均标记错误且分别 1 GET，不回显哨兵；第四次成功，第五次缓存命中，总计 4 GET。
- **G3 Global 取消**：在内存 MCP 的第一个 user_info GET 已进入 adapter 后主动取消，分别模拟迟到 200 与 503。取消信号均到达 adapter，等待确认恰好 1 GET，无重试；下一次独立读取必须重新请求、成功后共 2 GET。仓内 retry-wait 中取消用例亦在 401 项全量通过。共享课程请求及已经发送的写入不在此独立探针范围。
- **G4 Global 语音限流**：连续两次语言语音工具调用，各一次模拟 POST 429；均 isError=true，含 429 提示、不回显响应哨兵，不缓存为空；未触发自动重试。Global 直接 session 的既有降级语义、音频及课程写操作不属于 CN 放行范围。

## 区域与只读边界

CN tools/list 返回 11 个工具且全部 readOnlyHint=true。串行调用全部 11 个工具，每项都返回合成成功，恰好 11 次 GET，固定 www.duolingo.cn、proxy=false、maxRedirects=0；附加未知哨兵字段未出现在结果里。并发复用行为由仓内单测覆盖，本次独立探针不额外重复并发。

21 项拒绝复验：两区 region-only 文件及不安全权限、缺地域 ENV、部分 ENV、跨区完整 ENV、文件缺 region、不安全完整文件、符号链接、目录、重复/非法区域、MCP 发现阶段不安全文件。进程以 code 1 配置错误终止；替身强制 EXPECT_REQUESTS=0，无真实运输、没有依赖真实 JWT 的签发区推断。6 个合法对照均恰好 1 次预期域名模拟调用。

## 试点建议及仍需验收的条件

1. 保留当前已验收运行时及回滚路径；候选只使用 CN 专用独立进程、独立配置目录与完整 CN 配置三元组，不允许未指定地域的旧默认 Global 路径进入 CN 进程。
2. 启动后先核对真实 MCP discovery 恰好 11 个工具，确认没有切课/其他写工具；任何不符立即停止。保持 JWT 不跨地区，不将凭据放报告或日志。
3. 真实账户验证须由独立试点流程低频只读执行；检查返回身份、字段语义以及契约。遇挑战、401、429 即停止操作，交用户核对，不尝试绕过或自动循环重试。
4. 尚未验证真实服务字段、设备地区、真实时延/网络中断、账户时区/样本完整性、真实 ChatGPT 工具调用及新候选端到端。Global 仍不是 GET-only；不应共享 CN 的只读放行。
5. 未支持词汇清单、词汇复习计划（真实词汇数据缺失）、课程 Section/Unit、发音等功能不能宣称已经迁移成功，也不应生成假数据。

证据：临时目录内独立 check.mjs；/tmp/duo-final-vitest.txt、/tmp/duo-final-independent-UTC.txt、/tmp/duo-final-independent-Shanghai.txt、/tmp/duo-final-config.txt 均无真实凭据或账户资料。所有结论是本次独立离线复验，不是正式发布或网络验收。
