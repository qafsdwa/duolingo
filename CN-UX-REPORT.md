# Duolingo CN · 独立 MCP 用户体验验收报告

**2026-12-30 · 候选 993a15904ddab83d99a866f0c0468705b8a6de35 · 离线模拟**

## 结论

本轮独立体验发现 11 个中国区只读工具，其中当前课程技能、学习进度、XP 样本日历和账户余额可通过模拟 MCP 实际调用；认识到 API 数据边界比填满工具数量更重要。建议先修 3 个 P2 易用性/协议问题，再进行真实账号的低频只读验收。最近词汇、针对账号的词汇复习、具体 Section/Unit/课程路径和发音资源尚缺可信支持；没有将任何模拟数据当作真实学习记录。

### 1. 环境与证据

- 独立第三方体验者，未参与实现或安全审查。以精确 Git SHA 进行独立 git archive，把已有依赖复制到临时目录、重新 TypeScript 编译；不编辑任何正式 worktree/运行服务。
- 使用新的临时 HOME，虚拟账号、虚拟 JWT；stdio JSON-RPC `initialize` → `tools/list` → `tools/call`。项目 `tests/server/offline-http.mjs` 拦截 HTTPS 请求并禁止 socket 连接；请求必须是所声明的固定中国区 GET 路径。全程零真实账号/API 访问。
- 首轮按工具描述独立选择工具；实际发出 16 次模拟调用，12 次正常结果、两项未注册工具、一个非当前课程和一个无效参数。后续针对缺失字段、401、429、空集合、多语言来源课程独立模拟。所有进程正常结束；没有真实用户访谈、真实 ChatGPT 端到端或线上验收，此处不作该项 PASS。
- 以下 `Sample`、`course-a`、120 XP 等全为测试虚拟数据。

## 2. 六个普通用户目标

| 自然语言目标 | 所选路径及实测 | 判定 |
|---|---|---|
| 我今天/现在学得怎么样？ | `get_user_info` → `get_courses` → `get_languages` → `get_language_progress({language_abbr:"en"})`；观察到总 XP 120、当前课程 course-a、当前 English 课程 XP 为 0、学习目标 `7 / 20`、连续天数 0。可以陈述不同统计口径，不能将总 XP 当英语 XP、把 XP 当掌握程度。 | 模拟 PASS；不代表真实进度 |
| 最近学过什么单词？ | `get_current_course_skills` 返回「Sample — finished levels 1, levels 3, finished lessons 2」；`get_learned_skills` 同样返回技能名而非单词。直接调用未注册 `get_known_words` → MCP -32602 Tool not found（负例）。不能依技能标题、课次或 XP 猜词汇及学习顺序。 | 词汇功能 BLOCKED；安全拒绝 PASS |
| 根据我学过的单词做针对性复习计划 | 仅可提出基于课程技能主题和用户主动提供词表的通用复习框架，或让用户提供原文词汇/自选词表，再明确这不是从多邻国账户取到的词。当前服务不能证明近期词汇清单，更不能伪造 FSRS 输入。 | 账户词汇针对性功能 BLOCKED |
| 现在位于哪一课程/单元？ | `get_courses` 有 Current Course: course-a；`get_current_course_skills` 有语言对 zh → en 和技能计数。但没有 Section、Unit、当前 path level 的字段。可以报当前课程与已返回技能记录，不能指出具体单元、章节或下一关。 | 部分支持 |
| 历史学习情况如何？ | `get_calendar` 默认 Markdown 与显式 JSON 都给出 2026-12-30:7 XP、2026-12-29:50 XP，仅两天本次返回样本。明确 UTC+08、missing days unknown、重复记录计数、不含课程归属；JSON含 as-of、首末观测日、days 数组。模拟未来日期 90 XP 未被计入；请求 `start_date` 被严格参数验证拒绝。可对已返回样本比较，不能说其余未返回日期是零或覆盖完整一个月。 | 模拟 PASS，有覆盖边界 |
| 读出这个词/获得发音资源 | 无语音/TTS工具。直接调用未注册 `get_audio_url` → MCP -32602 Tool not found（负例）。可建议用户明确给词后使用可用的其他发音资源，不能称其为多邻国 CN 原音色或原 URL。 | BLOCKED；安全拒绝 PASS |

货币余额额外检查：`get_currencies` 得 Gems 0、Lingots 4；0 真实保留在模拟结构，不换算价格、不购买。生命值模拟 `0 / 5` 正常。

## 3. 需要整改的体验问题

### UX-01 P2 · 业务失败需返回标准 MCP 错误标志

可复现：同一模拟工具请求在 401、429、缺失响应字段、目标语 `fr` 非当前课程时，实际 RPC 标准结果中只有：

```json
{"content":[{"type":"text","text":"Error: Duolingo API error 429."}]}
```

未出现 `isError:true`；而非法参数和未注册工具确实有 `isError:true`。请求JSON输出时仍可能仅收到错误自然语言，不是正常数据 JSON。定位 `src/tools/helpers.ts` 的 reply() catch 分支将异常转换文本后返回统一正常 content。

影响：新 MCP 宿主/自动流程不能可靠区分业务错误与调用成功；可能把错误串交给 JSON 消费者或在 429 限流后继续反复请求。绝非真实服务调用失败的证据，仅为模拟业务错误协议问题。

改善：CN（或共享 helper，充分运行 Global 回归）catch 返回 `isError:true` 并保持错误文本；对 429 明确「暂时停止请求，不要自动重试」，对认证失效提示更新本地认证而不是让用户粘贴 token。非当前课程错误提示先查当前课程/语言代码，无须擅自切课。断言协议层错误标志与 JSON 消费策略。

### UX-02 P2 · 同目标语言多课程 Markdown 难以区分

独立修改临时 mock 加入另一门 `ja→en` 课程，已有 `zh→en`。实际 `get_languages` Markdown 为两行完全相同的 English (en)；`get_language_progress(en)` 表示 `course-a: 0 XP` 与 `course-c: 33 XP`，不带基础语言，`get_courses` 只区别 ID。显式 JSON 返回两条课程完整的 fromLanguage/learningLanguage，证明可按真实字段区分，不需要推测。

建议：默认 Markdown 输出 title、learningLanguage、fromLanguage（缺字段显示未知）和当前标记/ID；语言列表保留真实课程关联，或说明按目标语查询可能对应多课程。如工具 schema 不更改就能改善呈现，优先不破坏现有 SDK/JSON 结构。注意 `learned_skills` 仅当前课程、其 language_abbr 不是课程 ID。

### UX-03 P2 · 空集合没有显式空态

模拟 skills=[[],[]] 且 xpGains=[]：

- current_course_skills 只显示 `# Current course · reported skill progress (zh → en)`
- learned_skills 只显示 `# Current course · reported finishedLevels > 0 (zh → en)`
- calendar Markdown 仅显示覆盖声明，没有空结果提示；JSON days=[] 且首末观测日均 null。

建议分别写「本次接口未返回技能记录」「本次样本中无 finishedLevels>0 的技能」「这次接口未返回有效 XP 样本；不代表没有学习」，保留空数组、空首末时间和覆盖声明；防止模型把空列表推断为未学/断更。不要伪造历史日为零。

### UX-04 P3 · 日期范围与课程定位交互可再改善

`calendar({start_date:"2026-12-01"})` 实际返回参数拒绝。当前工具可以客户端过滤本次返回样本，却不能请求确定完整历史。可以后续增可选 ISO 日期区间，仅过滤已取得本次样本，明示缺失天未知、不要承诺完整留存。无需阻塞候选。工具描述可加入「不能查询 Section/Unit、词汇和发音」的能力边界，减少自然语言误选。

## 4. 验收执行建议

保留 `feat/cn-modern-api` 的运行版不动。修复 UX-01~03 后，对单测及整个 MCP stdio 重跑，复核两个课程同语言、无样本、401、429、非当前课程，并在真实授权账户低频查询时区、实际技能组和日历可解释性。真实数据及原始响应不得进报告或 Git。只有独立真实候选验收完成再考虑更新生产插件（重新发现 11 工具）。未验证项不要硬补，避免账户写操作。

## Final Sprint UX recheck (2026-12-30)

Independent synthetic UX recheck: 48 MCP calls and 14 CLI calls. Bounded summaries reduced sample calendar output from 65,663 to 523 bytes, daily gains from 95,683 to 909 bytes, sparse topics from 6,499 to 484 bytes, and an error from 2,158 to 123 bytes. Explicit coverage and limited pagination improve interpretation; topic completion is not mastery. The separate Level read was ultimately excluded after a real deadline failure despite synthetic success. Current course path reports sections/units and nullable objectives without claiming an exact active Level. Vocabulary list/recency, actual time studied and voice resources are not verified. The six new tool calls succeeded through ChatGPT after connector discovery refreshed to 19; these are actual service calls, not real-user interviews or a guarantee of natural-language responses. See [acceptance evidence](CN-ACCEPTANCE-REPORT.md).
