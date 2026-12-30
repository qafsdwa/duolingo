# Duolingo CN 阶段 B 迁移报告

2026-12-30 · `feat/cn-full-api` · 基线 `318fbff` · 阶段 A `420183e`

**源码及模拟 PASS，真实 MCP 待 Dot 独立验收。** 新增契约仅取自[阶段 A 文末 Dot 脱敏观测](docs/research/CN-API-COMPATIBILITY.md)。原有 CN 7 项保留，新增 4 项，共 11 项本人只读工具。Global 保留 21 项。完整命令矩阵见 [CN-COMPATIBILITY.md](CN-COMPATIBILITY.md)。

## 新增工具

在配置好区域及匹配凭据的本地构建中，CLI 前缀为 `node dist/cli.js`，默认 JSON，可加 `-f markdown`。MCP 默认 Markdown，可传 `response_format=json`。可选 username 只接受本人。表中命令仅供说明。

| CLI | MCP | 字段与解释 |
| --- | --- | --- |
| `current-course-skills` | `duolingo_get_current_course_skills` | 读取当前语言对、二维 skills 和每项 id、name、finishedLevels、finishedLessons、levels。JSON 保留原分组和顺序，文本逐条展示。空组仅表示本次没有记录 |
| `learned-skills en` | `duolingo_get_learned_skills` | MCP 传 language_abbr，示例 en 须换成当前目标语代码。按上游规则筛 finishedLevels > 0，零级但有课次的记录只在完整技能视图出现。不匹配即报错，不切课 |
| `calendar` | `duolingo_get_calendar` | 按 UTC+08:00、日期降序展示 xpGains 样本的 XP 和记录数。仅有实际记录的日期出现，零分记录保留。无课程归属、课次、打卡或完整历史保证 |
| `currencies` | `duolingo_get_currencies` | gems 与 lingots 均须为非负安全整数，缺任一项即失败。不换算、不购买 |

技能只用 2017-06-30 本人 GET，掩码按 Dot 记录。未验证 2023 currentCourse 响应体，不回退。未获得课程 ID、学习时间、技能掌握度、词汇或 Section/Unit 证据，不从标题或计数推算。XP 沿用 2023-05-23 的既有 xpGoal,xpGains 精简读取，不申请额外连胜及时区字段。余额沿用同版本本人路径。所有掩码都带 id,username。

日历输出 coverage、as_of_unix_seconds、first_observed_date、last_observed_date 和 days。首末日期仅为过滤后样本极值，空样本为 null。时间按原今日工具的 Unix 秒约定解释，要求非负安全整数且不超过十位，常见毫秒值拒绝。只计至当前秒，无事件唯一键，重复行逐条累计，合计越界即失败。原 xp 的返回结构及今日闭区间保留。Dot 只观测到整数，时间单位、跨日跨度和保留期仍需独立确认。

## 传输与边界

- 固定选区、禁止重定向，CN 使用同源 Origin、禁代理发现。每次核对 JWT 数字主体对应 ID 与忽略大小写的用户名。拒绝错误或挑战信封，过滤额外响应字段，MCP 拒绝额外参数。
- CN 在同一实例按完整 URL 合并同时进行的 GET，成功失败均清理，无完成后缓存。用户名或令牌变化会替换单例。现用单例拒绝同令牌切区。环境指定区与文件区不符时不加载文件凭据。新进程无法自行识别令牌签发区，三项配置须配套。
- 两区 GET 每次 10 秒超时及中止期限。网络故障和指定 5xx 最多三次，支持 Retry-After 秒数和 GMT 日期。等待超过五秒直接停止。429 和主动取消均不重试。未增加写请求。
- 暂缓语言详情、topics、商店、连胜明细、路径、词汇、语音、社交。相应字段不足以证明等级、复习分类、币种、购买状态或其他业务语义。CN 不提供 learned-lexemes POST、会话或切课入口。

[离线验收记录](CN-ACCEPTANCE-REPORT.md)列出验证方法和未验项。

## Final Sprint candidate (2026-12-30)

19 CN tools: 13 preserved plus settings, streak goal, friends (own following first page), language details, topics and shop catalogue. Global retains 21. Of the upstream 21, 16 have a CN counterpart (some partial); three CN-specific tools supplement these: current course skills, XP summaries and course path. Course switching is intentionally excluded (write); leaderboard, known words, voices and audio are not verified/supported. Active Level and session counts are experimental and excluded after live deadline failures. No real-account write or credential exposure. My English may consume verified bounded course progress and XP records; do not import guessed vocabulary or infer mastery or actual study duration.

### Final release gate

The 19-tool runtime was deployed at 12:45 CST. At 13:14 CST actual ChatGPT tool discovery and every new tool passed; see [acceptance evidence](CN-ACCEPTANCE-REPORT.md#final-chatgpt-end-to-end-gate-2026-12-30-1314-cst). The production runtime is based on source commit 95014a0a267e0b491dd6efbf22b8a0c87da018c3. Stable 13 retained for rollback; no main merge or package release. Remaining functionality is explicitly blocked/deferred rather than represented by synthetic data.
