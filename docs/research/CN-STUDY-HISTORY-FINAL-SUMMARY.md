# China CN 学习历史与课程路径候选 · 2026-12-30

**13 个只读工具候选通过有界独立验收，稳定 11 工具服务未替换。**

- 原始证据：CN-WEB-API-EVIDENCE-20261230.md；官方正常公开网页客户端与本人授权、固定区域 GET 验证。
- Codex 初步实现并本地检查点 `6bc51bb`。实际 Antigravity Gemini Neon High 静态独立审查发现 1 P1 / 3 P2 / 2 P3；无头文件和命令权限受限，使用脱敏源码包，不声称执行过代码。Dot 复现修复，13 个红灯转绿，候选代码 `c5571ea4c1be83832b1f872561e7fed08b1172e8`。独立动态 QA 30/30（23 MCP、7 CLI 零请求非法参数），报告 CN-STUDY-HISTORY-FINAL-QA.md。
- 独立 UTC 00:56 确认三个既有 Global 时间夹具失败，源于测试用当前时刻减一小时冒充今日；实际产品本地日过滤正确。仅测试修正固定本地中午，提交 `82ba736246c469174d94173c5277c52e4654d896`；UTC 与 Asia/Shanghai 各 75/75 定点、全量各 524/524 框架计数，15 文件，四项 aggregate 100%，类型/Lint/格式/build通过，8/8 离线协议组通过。524 包含 58 条未开启 live 的集成守卫，并非真实端点测试。
- 实际隔离 stdio MCP：目录 13，全 readOnlyHint；仅新增工具三次低频本人 GET：历史 XP（身份匹配、nullable/零、日期键），章节概览（状态未请求、计数），指定 Section 的有界 Unit 分页（索引及可空标题），三项真实语义 JSON 校验通过。不保留原始实际账户值或凭据。这不是 ChatGPT 新工具验收；稳定私有运行时仍为原 11 工具。
- 新工具：`duolingo_get_xp_summaries`（近期 UTC 日期范围、未知空日、仅报告服务器返回片段）和 `duolingo_get_course_path`（章节概览及指定 Section 的 limit/offset 单元分页）。不得将不可用教学目标、状态、词汇或掌握程度编造出来。UTC/北京时间业务日切换、长期留存、完整日覆盖、学习时长单位未证，均显式保留限制。
- 词汇：真实支持目录未列中文→英语；服务端词汇 POST 未验证只读性及数据契约。保持不开放，不绕过。原 11 个 CN 及 Global 21 保持兼容。独立 feature branch，不合并 main，不发布包，不替换现有私有实例；后续发布须另行确认。

详细报告：CN-STUDY-HISTORY-CANDIDATE.md、CN-STUDY-HISTORY-ANTIGRAVITY-REVIEW.md、CN-STUDY-HISTORY-ANTIGRAVITY-REMEDIATION.md、CN-STUDY-HISTORY-FINAL-QA.md。

## 09:05 CST · 负责人批准升级后的实际部署

负责人明确批准切换。使用精确验收归档 e04dc95（运行时源代码同 c5571ea），独立编译、8/8 离线协议组通过，Bun 1.5.0 frozen production install with scripts disabled。独立构建 MCP 目录恰为13个并均为 readOnlyHint。仅切换现有私有 Duolingo 专用隧道；原候选、保护配置、回滚命令保留，未公开端口或变更其他服务。新运行时状态 ready / healthy，实际命令校验一致。切换初次 ChatGPT 调用发生连接错误；独立生产依赖实例的 health 读取通过，随后 ChatGPT health、courses、current_course_skills 三项语义验证通过。

**13 工具服务已上线，ChatGPT 工具发现仍显示 11。** 新增两项已经隔离实号通过，但尚未在刷新后的 ChatGPT 目录实际调用，不能宣称13/13 ChatGPT E2E。定时一次检查后如仍未发现，等待目录更新。未发布 npm 或合并 main。

## 09:20 CST · 上线后最终验收

- ChatGPT 工具目录已发现全部 13 个工具（含新增两项）。
- 新增 `duolingo_get_xp_summaries`：本人近期 UTC 日期窗口真实只读调用成功；返回结构、日期键、XP 类型及账户归属标记符合契约，无原始用户 ID。缺失日期不推断为零。
- 新增 `duolingo_get_course_path`：真实只读章节概览调用成功；语言字段、章节索引与概览结构符合契约，未虚构当前单元状态。
- 两项调用间隔至少五秒，均通过语义验证。既有 11 项已通过上版 ChatGPT 验收，本次升级后抽验其中三项通过；不宣称本轮逐一复测全部 13 项。
- 验收结束：生产私有隧道保持新版，旧版本及回滚路径保留。停止本次部署监督。无凭据或原始账户数据写入报告，无 main 合并或软件包发布。
