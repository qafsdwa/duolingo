# Duolingo CN 阶段 A · API 兼容性与探测边界

## CN 词汇上线状态 · BLOCKED

已移除 CN 词汇 POST 传输和旧技能映射。CLI、MCP、SDK 列表和 SDK 计数校验参数后均在 HTTP 前拒绝。P2 的 offset 0–10000、limit 1–20、排序及单页连续性检查保留为离线候选。网页使用处理后的路径、访问前计数和 50 条批次。现有 GET 缺少必要字段和本地状态，目录命中不能放行。历史 HTTP 200、查询意图和 MCP 提示不能证明只读，也不能保证跨页快照或按词文本去重。

[公开脚本证据、限制及后续只读方案](CN-WEB-API-EVIDENCE-20261230.md#公开脚本静态复核)。下文实验分支描述均为历史记录，当前状态以上述阻断为准。

## Historical experimental vocabulary branch · 2026-12-30

This section describes `cursor/cn-vocab-experimental-e98a`, branched from
`feat/cn-final-sprint` at `7bff6a0ed99322595c08f58ee7b3a350ca9ef382`. It does
not change `main` or the live 19-tool `feat/cn-final-sprint` surface.
Historical conclusions below remain the record of earlier probes.

Earlier authenticated CN checks recorded the following samples. No account identifiers, vocabulary items, progress
values, tokens or raw payloads are retained here.

| Request | Observed result | Implementation bound |
| --- | --- | --- |
| `GET /2017-06-30/words-list/supported-courses` | HTTP 200. `zh-CN` is present in both `wordsListView.supportedCourses.en` and `wordsPracticeSession.supportedCourses.en`. The official CN bundle normalizes `zh` to `zh-CN` before `supportedCourses[learning].includes(from)`. | Catalogue GET is required before any vocabulary POST. Only `zh` is rewritten to `zh-CN` for that check. Request URLs keep the course's own language codes. |
| `GET /2017-06-30/users/{self}?fields=id,currentCourse{learningLanguage,fromLanguage,skills{id,name,finishedLevels,finishedLessons,levels}}` | HTTP 200 with current-course skills. `finishedLevels` and `finishedLessons` are integer or null. | Existing identity-checked skills read. Null counts are sent as zero in `progressedSkills`; idle skills with both counts missing, null or zero are omitted. |
| `POST /2017-06-30/users/{self}/courses/{learning}/{from}/learned-lexemes/count` body `{progressedSkills:[{finishedLevels,finishedSessions,skillId:{id}}]}` | HTTP 200 `{lexemeCount}`. Query-style POST. | Allowlisted SDK candidate `cn.learnedLexemeCount`. Count body has no `lastTotalLexemeCount`. |
| `POST /2017-06-30/users/{self}/courses/{learning}/{from}/learned-lexemes?sortBy=LEARNED_DATE\|ALPHABETICAL&startIndex=&limit=` body `{lastTotalLexemeCount:0, progressedSkills:[...]}` | HTTP 200 with `learnedLexemes[{text,translations,audioURL,isNew}]` and `pagination{totalLexemes,requestedPageSize,pageSize,previousStartIndex,nextStartIndex}`. | Experimental CN `known_words` / `known-words` returns one server page, default 10, maximum 20. Output keeps `text`, `translations`, `isNew`, requested sort and pagination metadata. `audioURL` is dropped. |
| `GET /2023-05-23/users/{self}?fields=id,currentCourse{learningLanguage,fromLanguage,pathSectioned{index,units{unitIndex,guidebook{url}}}}` | HTTP 200 with static guidebook URLs. Replacing `iOS` with `web` and fetching without credentials returned HTTP 200 JSON containing `elements` and `resourcesToPrefetch`. | Documented only. This experimental vocabulary branch does not add a guidebook tool, and CN credentials are never forwarded to a CDN. |

`ChinaProfile` still builds every URL internally. The only newly permitted
POSTs are the bounded `learned-lexemes` page and `learned-lexemes/count`
queries, with strict path, query and body checks. Practice, session,
course-switch and other POSTs remain unavailable. Unsupported language pairs
fail after the catalogue check and before any vocabulary POST. The experimental
CN MCP surface is the previous 19 read-only tools plus
`duolingo_get_known_words`. Global retains 21 tools.

### Evidenced versus still-open live gates

Already evidenced, and not expanded by this branch:

- The official `duolingo.cn` web bundle uses `learned-lexemes` and
  `learned-lexemes/count` with vocabulary query intent. Server-side effects remain unverified.
- A 2026-12-30 authenticated live check returned HTTP 200 for the catalogue
  GET, the current-course skills GET, one `learned-lexemes/count` POST, and
  one single-page `learned-lexemes` POST. Response field types matched the
  contracts in the table above. No personal values are retained here.

Still an explicit pre-merge live verification gate. These items are **not**
closed by the single-page check or by the offline tests:

- Independent live verification of continuous multi-page traversal, confirming
  how successive `startIndex` values and totals behave. A traversal cannot
  establish a stable snapshot or rule out future gaps and repeats.
- A before/after read-only non-mutation check across the two vocabulary POSTs.
- A live skill-progress mapping check that the `progressedSkills` payload
  matches the transformed web path rather than legacy skill counts.

Until those gates are independently verified, this remains an experimental
branch. Do not treat the live 19-tool `feat/cn-final-sprint` or `main`
surfaces as updated.

2026-12-30 · `feat/cn-full-api` · 本地报告检查点 · 无真实请求

**建议先做两件事。** 复用已验证的课程快照，按课程 ID 展示同一目标语的不同来源、XP 和当前状态。由 Dot 优先确认是否已有当前课程技能的 CN 结构证据。它同时决定 topics、learned-skills、进度计数和词汇查询的可行性。历史 XP 先评估已有响应覆盖的日期范围。此轮无需增加 POST、切课或重复测七个基础工具。

## Final Sprint 候选 · 2026-12-30

以下状态优先于后文的历史结论。参见[实测结构](CN-WEB-API-EVIDENCE-20261230.md)与[既有 13 项验收](CN-STUDY-HISTORY-FINAL-SUMMARY.md)。据 Dot 反馈，隔离只读 MCP 实测通过 19/20。商店修正空名称处理后通过，其他标签校验不变。CN 保留原有 13 项和新增 6 项，共 16 个原名和 3 个专用工具。Global 保留 21 项。本次打包仅用合成数据验证。

下表沿用原表编号。除 `duolingo_switch_course` 外，工具名省略 `duolingo_get_`。具体命令、SDK 和分页见[使用说明](../../CN-COMPATIBILITY.md)。

| # | 原工具 | CN 候选范围 |
|---|---|---|
| 01 | `user_info` | 部分，双身份校验的本人摘要 |
| 02 | `settings` | 新增部分，六项布尔偏好，缺失或 null 未知，不含邮箱、设备授权或 notify_comment |
| 03 | `streak_info` | 扩展，保留 site_streak，直接报告当前、最久、上一次的可空长度和日期，不推算连续时长 |
| 04 | `daily_xp_progress` | 部分，北京日内已返回增量之和，明细本地分页，实际总量未知 |
| 05 | `languages` | 支持本人语言名称与代码列表，缺标题时各格式均用语言代码作为名称 |
| 06 | `courses` | 部分，本人课程、可选当前 ID 和已报告字段 |
| 07 | `duolingo_switch_course` | 禁用，账号写入 |
| 08 | `friends` | 新增部分，本人关注首屏至多 5 行，固定本人 viewer，公开名称与累计 XP，未验游标翻页或互关 |
| 09 | `calendar` | 部分，北京日增量样本，按日期倒序本地分页，缺日未知，无课程归因 |
| 10 | `leaderboard` | 禁用，关注首屏无法证明排名、周/月或联赛语义 |
| 11 | `shop_items` | 新增部分，市场目录局部分页，保留币种代码，不含库存、购买或资格 |
| 12 | `health` | 支持本人心数与已报告标记 |
| 13 | `currencies` | 支持本人两项余额 |
| 14 | `streak_goal` | 新增部分，校验目标 owner，报告活动标记、上次达成值和下次选择。样本检查点为空，不解释元素 |
| 15 | `language_details` | 新增部分，精确名称匹配本人课程，保留多来源与 ID，当前 ID 不一致时未知 |
| 16 | `language_progress` | 部分，同目标语分课程 XP，可选分页，无等级、流利度或掌握度 |
| 17 | `topics` | 新增部分，当前技能标题与进度，保留分组与顺序。known 为完成等级正数，unknown 为零，两者均排除空值，拒绝 golden/reviewable |
| 18 | `known_words` | 早期实验分支曾启用，现已阻断。历史行为：目录将 `zh` 规范为 `zh-CN` 后，当前课程可分页读取 learned-lexemes；直播 19 工具面仍禁用 |
| 19 | `learned_skills` | 部分，当前课程正数完成等级，按原组分页 |
| 20 | `language_voices` | 禁用，无独立只读声线目录，不创建会话 |
| 21 | `audio_url` | 禁用，无独立 URL 契约，不拼接 CDN 地址 |

CN 专用的 `current_course_skills`、`course_path`、`xp_summaries` 延续原能力。

通过 `course_path` 可读取当前课程的 Section，指定 `section_index` 后可查看 Unit 和服务端提供的教学目标，空值表示未知。实验性 `course_level_progress` 早先的原始 GET 200 仅证明响应结构。宽字段请求两次在 10 秒超时，另一次诊断在 25 秒超时。冷却后精简字段仍返回 DEADLINE。MCP、CLI 与 SDK 均不提供此功能。精确活动关卡位置和该关卡的会话计数不可用，不从单元完成数或技能进度推算。

**My English** 可分别消费课程、技能主题、章节目标与历史样本。当前没有已学词来源，词汇状态应显示不可用，不返回空词表冒充零词。日历和日进度使用 UTC+08 样本，CLI 和 MCP 默认每页 10 行，上限 20 行，`next_offset` 为 null 时结束。日内合计覆盖全部已观察行，不能逐页累加。历史仅允许最近 31 个 UTC 日期键，保留 totalSessionTime 原值和 null。公开客户端请求起点为 365 天前，无法证明保留期、业务日边界、时长单位或完整 30 天总量。

## 证据边界

- **U** 为本地上游 `3ad6bd15afe121c4db5df5937a0421aa904c148e` 的调用和类型。2026-12-30 核对了[公开上游仓库](https://github.com/udondan/duolingo)的项目身份。网络端[固定版本源码](https://github.com/udondan/duolingo/blob/3ad6bd15afe121c4db5df5937a0421aa904c148e/src/client/duolingo.ts)未能独立打开，远端版本对应关系 UNVERIFIED。下文以本地 Git 对象为准。该项目是非官方客户端，无厂商 CN 契约背书。
- **C** 为本地 `318fbff053e9a5edfb2164074c3386a566c6de80` 的实现及[兼容文档](../../CN-COMPATIBILITY.md)记载的离线验收。该文档只记录本人 health 掩码认证后 200 且身份匹配、未认证 401、旧用户名读取挂起，其余掩码当时仅有合成测试。离线用例不证明线上可用。
- **V** 为任务方截至 2026-12-30 提供的后续 CN 实测结论，七个基础工具通过，现代用户 GET 已验证。仅覆盖下表的 CN 功能范围，不保证每个可选字段、所有账户、CLI/SDK 各入口或历史完整性。本轮未接收新的 Dot 结构样本，未自行复测。**T** 为旧接口超时，原因及是否永久不可用未知。
- **?** 一律表示 CN **UNVERIFIED**。**禁** 表示本阶段禁止真实测试，**暂缓** 表示证据不足，探测清单不含该项。U 的方法、路径和字段不能直接换域当成 CN 事实。没有独立证据的速率上限、保留天数、页容量上限和服务端副作用均为 UNVERIFIED。

### 复核索引

以 `git show 3ad6bd1:<路径>` 查看 U。表中请求依据为 `src/client/duolingo.ts` 第 49–150 行（传输、旧用户和按 ID 查询）、153–299（社交、资料、商店、目标）、305–450（语音）、461–544（技能与词汇）、557–638（切课及请求封装）。响应字段见 `src/client/types.ts`。同版 `src/client/{courses,tts,retry,errors}.ts` 定义辅助行为。工具与 CLI 逐项对照 `src/tools/{account,language,helpers}.ts`、`src/cli/program.ts`、`src/views/*.ts` 和 `src/index.ts`。U 的 README 端点表有省略，以实际请求为准。

C 的关键差异见 [客户端](../../src/client/duolingo.ts)、[CN 校验](../../src/client/china.ts)、[CN 视图](../../src/views/china.ts)、[注册](../../src/tools/china.ts)、[区域分流](../../src/mcp.ts)、[安全说明](../../SECURITY.md)和[项目说明](../../README.md)。[客户端测试](../../tests/client/duolingo.test.ts)中的词汇断言是模拟响应。[离线传输夹具](../../tests/server/offline-http.mjs)及[冒烟用例](../../tests/server/cn-smoke.py)用于说明验证边界。未运行集成测试。

## 21 个工具与命令

每行的请求代号按下节展开为 SDK、域、方法、参数、响应和副作用。箭头表示冷缓存依赖，方括号表示条件分支。U 的 `L` 默认指本人，`I` 表示未传用户名走 L、显式用户名走 N。CN 的 V 行只走最后一列的单次逻辑读取，完全跳过 U 链。阶段 A 时其余 14 个在 CN MCP 未注册，共享 CLI 仍列出，国际 HTTP 在 CN 被拒绝。

阶段 B 更新（B 为离线模拟通过，真实 MCP 待 Dot 验收）。沿用 10 个上游名称，另增 `duolingo_get_current_course_skills` / `current-course-skills`，使用文末 Dot 确认的 2017 身份掩码，保留语言对、技能分组和原始计数。其余阶段 A 分析为历史记录。见[迁移报告](../../CN-MIGRATION-REPORT.md)。

| # | MCP | duolingo 子命令 | U 调用链与输出 | CN 等级、范围 |
| --- | --- | --- | --- | --- |
| 01 | `duolingo_get_user_info` | `user [-u name]` | L → 身份、资料、关注统计、界面语言、创建信息 | V C1 本人摘要 |
| 02 | `duolingo_get_settings` | `settings` | L → notify_comment、deactivated、可选关系标记 | T 旧依赖，替代 ? |
| 03 | `duolingo_get_streak_info` | `streak [-u name]` | L + 显式名时 N → R，目标、连续天数、今日延续、起始和最长 | V C3 仅当前天数 |
| 04 | `duolingo_get_daily_xp_progress` | `xp` | L → D，目标、累计和筛选后的记录 | V C4 当日已返回增量 |
| 05 | `duolingo_get_languages` | `languages [-u name]` | I → R，language 课程名与缩写 | V C2 语言投影 |
| 06 | `duolingo_get_courses` | `courses [-u name]` | I → R，全部已注册课程数组 | V C2 课程和可选当前 ID |
| 07 | `duolingo_switch_course` | `switch-course <abbr> [--from code]` | L → R → W，返回选中课程，改变账户 | ? 禁 |
| 08 | `duolingo_get_friends` | `friends` | L → F，关注列表及累计 XP | ? 涉及他人 |
| 09 | `duolingo_get_calendar` | `calendar [-u name]` | L 顶层 calendar，按 datetime 降序 | B C4 本次 XP 样本按 UTC+08 分日，非旧日历，缺日未知 |
| 10 | `duolingo_get_leaderboard` | `leaderboard [--unit week/month]` | L → F，本地排序，默认 week | ? 周期语义不足 |
| 11 | `duolingo_get_shop_items` | `shop` | B，JSON 数组，文本按 type 分组 | 暂缓，目录未确认币种、购买状态及身份绑定 |
| 12 | `duolingo_get_health` | `health` | L → H，心数、恢复和资格 | V C5 |
| 13 | `duolingo_get_currencies` | `currencies` | L → G，两种余额 | B 2023 本人双整数余额 |
| 14 | `duolingo_get_streak_goal` | `streak-goal` | L → A，目标及里程碑 | ? |
| 15 | `duolingo_get_language_details` | `language <name> [-u name]` | L，languages 按 language_string 精确匹配，等级、分数、连续及学习状态 | T 原语义，C2 可部分派生 |
| 16 | `duolingo_get_language_progress` | `progress <abbr>` | L → [R 或 K]，等级、分数、流利度、技能数 | V C2 分课程 XP，扩展 ? |
| 17 | `duolingo_get_topics` | `topics <abbr> [-u name] [--filter kind]` | L → [R 或 K]，按条件筛标题后排序 | 暂缓，缺掌握及复习依据 |
| 18 | `duolingo_get_known_words` | `known-words <abbr> [-u name]` | L → [R 或 K]，旧已学词为空时本人再尝试 K → Q，文本去重排序 | ? Q 暂缓 |
| 19 | `duolingo_get_learned_skills` | `learned-skills <abbr> [-u name]` | L → [R 或 K]，已学技能对象按依赖序 | B 2017 当前课程，finishedLevels > 0，保留响应顺序 |
| 20 | `duolingo_get_language_voices` | `voices [abbr]` | L → S，提取并缓存声线名 | ? 禁创建会话 |
| 21 | `duolingo_get_audio_url` | `audio-url <word> [abbr] [--voice name] [--no-random]` | L → [S] → URL，本地拼接 | ? 默认分支禁，静态分支缺依据 |

U 的 `-u/--username` 对应可选 `username`。名称为 `language_name`，缩写为 `language_abbr`，来源为 `from_language`，MCP 代码长度 2–5，名称和 word 非空。其余参数为 `unit`、`filter`、`voice`、`random`（默认 true）。除音频 URL 外 MCP 接收 `response_format`，默认 markdown，可选 json。CLI `-f/--format` 默认 json，`mcp` 只启动 stdio。C 七个 MCP 都接受可选本人用户名，CLI 仍按上表。MCP 的 message 可覆盖 JSON，错误也可作为普通文本返回，须检查内容。CLI 缺 data 时退出 1，有数据的空数组可成功。

## HTTP 与 SDK 字典

### 公共约束

U 以下所有 API 都以 `https://www.duolingo.com` 为根。C 的 CN 唯一已实现根为 `https://www.duolingo.cn`。均显式设置 `Authorization: Bearer <token>` 和 `Content-Type: application/json`。U 及 C 国际版的 User-Agent 为 `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/83.0.4103.116 Safari/537.36`。CN 为 `Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0`，另加 `Accept: application/json; charset=UTF-8`、`X-Requested-With: XMLHttpRequest`。这是源码设置，未抓包，未证明每项均为服务端必需。未显式传 Cookie。

C 固定 Node HTTP、禁止重定向、超时 10 秒，CN 关闭代理发现，GET 每次另设 10 秒中止信号。U 无这些显式限制。两版 GET 遇 Axios 无响应或 429/500/502/503/504 最多共 3 次，等待 1 秒、3 秒加小于 500 毫秒抖动，合法 Retry-After 优先且最多等 5 秒。POST/PATCH 无此重试。Dot 单次探测应关闭自动重试。C 传输错误去掉 URL、响应体和请求头，403 携带 blockScript 按 CAPTCHA 处理。

下表以解码后查询值表示。M = `/2023-05-23`，Y = `/2017-06-30`，`{t}` 为 Date.now() 毫秒，`{id}` 为目标数字 ID，`{self}` 为本人数字 ID，`{name}` 经 encodeURIComponent。GET 无 body，均为查询意图，无显式账户写入。除 F、Q 外未实现翻页，不保证全量。响应是 U 消费的结构，TS 类型本身不校验线上 JSON。

| 代号 | DuolingoClient 方法 | 方法与路径、查询 | 预期响应与限制 |
| --- | --- | --- | --- |
| L | `getUserData(username?)` | `GET /users/{name}` | id、username、fullname、bio、location、avatar、ui_language、daily_goal、tracking_properties、可选 languages[]、language_data[code]、calendar[]、tts_base_url 等。本人 ID 的隐式来源，CN T |
| N | `getUserIdByUsername(username)` | `GET M/users?fields=users{id}&username={name}&_={t}` | users[0].id，缺失抛错。未验证返回名称，CN 不开放 |
| R | `getUserDataV2(idOrUsername)` | `GET M/users/{id}?fields={R掩码}&_={t}` | 同掩码对象，courses[] 包含 id、subject、topic、xp、fromLanguage 和可选 learningLanguage、title、authorId。数字或规范整数字符串直用，其他字符串先 N |
| D | `getUserDataById(userId,fields)` | `GET M/users/{id}?fields=xpGoal,xpGains,streakData&_={t}` | 此为 xp 视图传参。SDK 可传字段数组。xpGains[] 含 time、xp、skillId、可选 eventType，streakData.updatedTimestamp |
| H | `getHealth()` | `GET M/users/{self}?fields=health&_={t}` | 解包 health，字段见 C5 |
| G | `getCurrencies()` | `GET M/users/{self}?fields=gems,lingots&_={t}` | gems、lingots 数值，缺项不能补零 |
| F | `getFollowing(userId)`、`getFollowers(userId)` | `GET M/friends/users/{id}/following?pageSize=500&viewerId={self}&_={t}`，后者将 following 换为 followers | 对应同名对象含 users[]、totalUsers、cursor。只返回首批 users，viewerId 另由 L 取。followers 仅 SDK |
| B | `getShopItems()` | `GET M/shop-items?_={t}` | shopItems[] 含 id、type、price、currencyType，可选 name、localizedDescription、lastUsedDate、lastPurchaseDate、isActive、value |
| A | `getStreakGoalCurrent()` | `GET /users/{self}/streak-goal-current?_={t}` | hasActiveGoal、可空 streakGoal，含 userId、lastCompleteGoal、checkpoints[]、可选 nextSelectedGoal |
| A2 | `getStreakGoalNextOptions()` | `GET /users/{self}/streak-goal-next-options?_={t}` | currentStreakOptions[]、previousStreakOptions[]，与 A 检查点均含 length、dayInterval、tier。仅 SDK |
| K | `getCurrentCourse(langAbbr)` | `GET Y/users/{self}?fields={K掩码}&_={t}` | currentCourse 语言对与 skills[][]，详见下节 |
| Q | `getLearnedLexemes(langAbbr)` | `POST Y/users/{self}/courses/{learningLanguage}/{fromLanguage}/learned-lexemes?sortBy=LEARNED_DATE&startIndex={i}&limit=500` | 依赖 K 和本人 ID。查询意图，副作用 ?，请求体及分页见下 |
| S | `getGlobalPracticeSession(langAbbr,fromLanguage)` | `POST Y/sessions` | 创建练习会话，challenges[]、可选 ttsAnnotations，禁 |
| W | `switchCourse(langAbbr,fromLanguage?,signal?)` | `PATCH M/users/{self}?fields=fromLanguage,learningLanguage` | 写当前课程，响应需两种语言均匹配，禁 |

R 掩码为 `courses,creationDate,fromLanguage,hasPlus,id,learningLanguage,location,name,picture,streak,streakData{currentStreak,previousStreak,longestStreak,updatedTimestamp},subscriberLevel,totalXp,username`。各 streak 对象有 length 和可选日期，当前、上次可空。R 没有 currentCourseId。R、D、K、W 的 fields 经 encodeURIComponent，G 的逗号直接拼入。H、G、A、A2、K、Q、W 内部通过 L 取本人 ID。A/A2 与 L 路径不同，不能从 L 超时断定目标接口超时。

### C 的五种实际读取

统一 `GET https://www.duolingo.cn/2023-05-23/users/{self}?fields=id,username,{附加掩码}`，无时间戳、分页或跨域回退。路径仅取合法正安全整数 sub 或规范十进制字符串，解析不等于验签。服务端认证，客户端逐次比对数字 ID 和忽略大小写的用户名，再按固定 schema 过滤未知字段。计数为非负整数，缺失与零、false 分开。每次取新快照。

| 代号 | SDK | 附加掩码 | C 接受及输出 |
| --- | --- | --- | --- |
| C1 | `cn.user(username?)` | `currentCourseId,learningLanguage,fromLanguage,totalXp` | 附加字段均可选，只有身份也可能通过 |
| C2 | `cn.courses(username?)` | `courses,currentCourseId` | courses[] 必需，每项 id 必需，subject、title、learningLanguage、fromLanguage、topic、xp 可选。当前 ID 可缺 |
| C3 | `cn.streak(username?)` | `streak` | streak 必需，视图改名 site_streak |
| C4 | `cn.dailyXp()` | `xpGoal,xpGains` | 目标和数组必需，每项 time 为不超过十位的 Unix 秒数、xp 必需。视图返回 xp_goal、xp_today、gains_today |
| C5 | `cn.health()` | `health` | 必需 hearts、maxHearts。可选 healthEnabled、unlimitedHeartsAvailable、eligibleForFreeRefill、useHealth、secondsPerHeartSegment、可空 secondsUntilNextHeartSegment |

SDK 其余入口无新增域。`new DuolingoClient(username,jwt[,region])` 的第三参由 C 引入，默认 global。`getClient()` 读环境并复用同区域单例，`resetClient()` 清单例。CLI/MCP 另由 CLI 加载配置，环境优先。`isAuthenticatedUser(username?)` 做本地比较。`invalidateCache(username?)` 清对应或全部旧资料，本人时清当前课程 Promise，不清 R 或语音缓存。L 按用户名、R 按 ID 在实例内缓存。CN 不应继承这些缓存或开放任意 fields。语音专用方法见下。

## 决定兼容性的业务差异

### 课程、Path、Section 和 Unit

C2 的 languages/progress 忽略明确的非语言学科。缺 subject 时仍须有 learningLanguage，只有明确 language 才能用 topic 代替代码。标题缺失回退代码。progress 精确匹配缩写，保留所有来源课程，任一匹配项缺 XP 或没有匹配都报错。不能把第一门当当前课程。建议用 currentCourseId 唯一匹配课程，缺失、重复或语言对冲突时标为未知。名称查询如有重名应返回候选，不合并 XP。U 的 language 需要 languages[].level、points、streak、learning、current_learning。C2 不能证明这些旧字段。U 的 progress 还读 language_data 中 level_percent、level_points、level_progress、level_left、next_level、points_rank、fluency_score 等，XP 不足以还原。

K 掩码为 `currentCourse{learningLanguage,fromLanguage,skills{id,name,finishedLevels,finishedLessons,levels}}`。U 的 [Path 转换](../../src/views/path-course.ts) 和[语言视图](../../src/views/language.ts)有以下边界。

1. 旧 language_data 按代码查找并兼容 zh/zs。缺整门语言时本人经 R 判断是否已注册，提示非当前或未发现。存在语言但旧 skills 为空时，只有本人尝试 K。progress 在 num_skills_learned 为假值时另以 K 计数。不能把这条依赖 L 的链原样移植到 CN。
2. K 只取当前课程。U 对目标 zs 转 zh，缺 learningLanguage 或不匹配返回 null，缺来源默认 en，缺技能默认空，二维数组按顺序展平。成功含 null 可缓存，失败清缓存。CN 应保留原始分组与字段存在性，核验本人、当前 ID 对应语言对和来源，不默认 en，不以空数组掩盖缺字段。K 原掩码没有身份字段，单独成功不足以满足 C 的身份约束。
3. U 以 finishedLevels > 0 定义 learned，正 levels 时 strength 为 min(finishedLevels / levels, 1)，否则 0。progress_percent 为该比值乘 100。known 为已学，unknown 为未学，golden 为已学且 strength 等于 1，reviewable 为已学且小于 1，默认 known。Path 的 name 缺失回退 id，words 与 dependencies_name 为空。旧技能按依赖深度排序，Path 同深度保留输入顺序，均无真实学习时间证据。只完成部分课次可进入 Q 却不计入 learned。不得把比例当记忆强度或复习建议。
4. **Path 层级 UNVERIFIED。** U 的“路径顺序”只说明技能排列，未读 Section、Unit、节点状态、当前坐标或分母。数组下标、技能数、皇冠和 XP 均不能推出章节或单元。待有 CN 一级证据同时说明层级标识、父子关系、顺序、状态及覆盖范围后再设计。此处没有可推荐的新路径或字段名。

### Q 的查询意图与副作用

U 第 495–544 行将 Q 描述为 Words 页查询，工具标 READ_ONLY，[安全说明](../../SECURITY.md)把 words 列为读操作。请求按学习日期排序并分页，调用者消费词条，没有提交答案、完成练习或发放 XP 的后续调用。模拟测试验证请求映射与停止逻辑。以上支持**客户端查询意图**，无法证明服务端不记录访问、改变新词状态、同步进度或保证幂等。也没有证据表明这些变化一定发生。CN 支持性及副作用均为 UNVERIFIED。

- JSON body 结构为 `{lastTotalLexemeCount:0, progressedSkills:[{finishedLevels,finishedSessions,skillId:{id}}]}`。U 仅选 finishedLevels 或 finishedLessons 大于零的技能，finishedSessions 来自 finishedLessons，缺计数在 U 中置零。lastTotalLexemeCount 每页固定为 0。不得据此伪造输入、试空进度或跨课程代填。
- 预期 `learnedLexemes[]` 每项含 text，可有 translations[]、audioURL、isNew。可选 `pagination{totalLexemes,nextStartIndex}`。U 从 0 开始，非空页且下一数值索引严格增大才继续，缺失、空页、null、重复或回退即停。无总页数硬限，不核对 totalLexemes，缺数组也会当空。SDK 追加原页，视图仅按 text 去重再排序，丢失时序、译文和同形差异。
- **暂缓真实 POST。** 后续须先取得 CN 同功能请求的授权来源说明及只读性证据、同一次本人当前课程的真实完整进度、明确的单次 POST 授权。即便满足也应先限首批、无重放，审核响应与上下文，再单独决定分页预算。缺数组、截断、总数矛盾、索引异常均不得宣称“没有词”或“完整词库”。技能名、题面及通用词表不能替代已学词。

### 历史 XP、calendar 和连续学习

[进度视图](../../src/views/progress.ts)的 calendar 只读 L 的顶层 calendar，未调用独立日历服务。条目为 datetime（毫秒）、improvement、可空可选 skill_id 和 event_type，文本按 UTC 格式化。缺字段在 U 会变成空列表。上游 README 和工具说明称约两周、当前课程，源码无日期参数、翻页或窗口保证。不能推断 CN 历史天数。

D 以 streakData.updatedTimestamp 秒值所在的运行机本地午夜和系统当天午夜中较早者为界，仅取严格晚于该界的增量，可能包含旧日或未来项。C4 按 UTC+08:00 的闭区间 [今日零点, 当前秒] 求和，过滤未来，移除额外字段。C3 只有当前天数。U 的 streak 还把 lastExtendedDate 与 UTC 日期比较，CN 不能照搬到本地日界。

优先让 Dot 从已有 C4 **过滤前**结构判断是否跨日、时间单位是否一致、有无明确课程归属或截断标志。若只有当日视图，历史仍未知。跨日只足以做“响应内可见 XP 增量”，按本地日分桶，缺日留空，不能自动去重相同秒数和分值，也不能当作课数、连续打卡、完整历史或当前课程日历。没有覆盖证明时不以零填空，不用 totalXp 反推。C4 未请求日期范围，U 无据可用的额外历史接口。

### P3 与禁止项

- **社交。** [社交视图](../../src/views/social.ts)的 friends 是本人关注的人，未要求互关。F 的 users[] 可含 userId、username、displayName、picture、totalXp、关系标记、订阅状态和可选 userScore{courseId,score}。类型注释提及 2017，实际代码用 2023。请求没有 unit 参数。week 使用 userScore.score，缺失置零，month 直接用 totalXp。两者都缺少时间窗口证明，且 cursor 被丢弃。不能宣称完整周榜、月榜或联赛。涉及第三方，排除探测。
- **商店和目标。** B 无购买请求，可能含个人使用记录。U 文本把 XGM 显示为 gems，其他一概显示 lingots，CN 应保留原币种，未知值不换算。G 余额、A/A2 连胜目标、C4 每日 XP 目标互不等价。目录和目标响应不统一回显身份，需单独评估本人约束。旧 settings 未见有依据的现代替代。
- **语音。** `getTtsBaseUrl()` 取 L 的 tts_base_url，规范 HTTPS 和尾斜杠，缺失用 U 的 `https://d7mj4aqfscim2.cloudfront.net/`。`buildAudioUrl(word,langAbbr,voice?)` 仅拼 `{base}tts/{lang}/[voice/]token/{encodedWord}`。无下载或可播放验证，不能把国际 CDN 当 CN 默认。未指定语言时视图取 language_data 首键。显式非空 voice 或 random=false 可避开 S，但仍依赖 L。禁止向 CDN 发送认证头。
- **S 禁测。** `getLanguageVoices(langAbbr)` 在缓存未命中时由 L 选来源（已存在的英语取 de，其余取 en），再创建会话。默认随机 audio-url 也可触发。body 为 `{fromLanguage,learningLanguage,challengeTypes:["definition","translate"],type:"GLOBAL_PRACTICE",juicy:true,smartTipsVersion:2}`。仅 200 才返回数据，401/403 抛认证错误，其他 HTTP 失败可能变 null，空声线也可缓存。解析 challenges[].tts 和 ttsAnnotations 的 URL 键。`getSession(skillId,langAbbr)` 忽略技能，英语取 de，否则 en，转 S。`populateVoiceUrlDictionary(langAbbr)` 每次加载，`getVoiceUrlDictionary(langAbbr)` 缓存未命中加载，均可能 L → S，从 prompt、metadata.non_character_tts.tokens 与嵌套 tokens 建词到 URL 的集合。未完成练习不能消除创建会话的副作用。READ_ONLY 标注不足以放行。
- **W 禁测。** U 仅选已注册且唯一匹配的语言课，可按来源消歧，发送前检查取消信号。body 为 `{signal:null,currentCourseId:<courseId>,fromLanguage:<source>}`，收到成功响应后清本人旧缓存、K 和 R，再核对语言对。HTML 或不匹配不能确认成功，已发出的变更也不能靠取消撤回。禁止自动切换、切回或借切课采集其他课程。

## 给 Dot 的最小候选范围

优先级是本报告的工程建议。下列候选不授予新的访问权限。所有真实操作由 Dot 独立控制，限已有授权、本人、固定 CN 域和明确来源。无新增证据时停在当前级别。

| 顺序 | 建议及依据 | 放行条件与停止点 |
| --- | --- | --- |
| P0 | 先复用 C1/C2/C4 已有结构，评估课程明细和跨日覆盖 | 仅回传是否可唯一关联、字段类型及覆盖类别。能复用就不重发。无需旧 L 或 N |
| P1 | K 是优先级最高的新增 GET 研究对象。U 有精确 Y 路径和嵌套掩码，CN 仅已证实 M 用户读取 | 先找已有脱敏 CN 同路径及身份绑定依据。具备依据且在授权内才考虑单次本人 K。仅有 U 时保留候选，不直接换域、不把 K 掩码移到 M、不试不同版本。无身份校验方案则不能接入 |
| P1 | 若 K 成立，先交付原始技能计数、已完成等级与课次，再决定 topics 和 learned-skills | 必须确认语言对、分组、字段类型、缺失与零的区别。只有空数组时无法验证元素契约。Q 另行审查 |
| P2 | C4 若确实跨日，提供有限增量摘要。另可评估 R 已描述的 streakData 或 G 余额 | 需要对应 CN 掩码的来源及本人校验。每次只评估一个明确问题，无依据不扩字段。Section、Unit、完整 calendar 待新证据 |
| P3 | B、A/A2、设置、社交、TTS 和其他账户 | 本轮不探测。先解决身份、隐私、周期、分页、区域来源及会话写入问题。S/W 始终排除 |

**判定顺序**为传输状态 → JSON 对象且无错误或挑战 → 本人绑定 → 必需字段类型和非空样本结构 → 课程或时间语义 → 分页与覆盖边界 → 工具实际输出。200 HTML、错误信封、字段静默忽略、身份不匹配均不通过。空数组只记录“结构为空”，不可验收元素或全量。遇重定向、认证失败、验证码、限流、超时、5xx 或结构异常即停，不重试、不跟随、不换域、不扫描。

**脱敏回传模板**仅为字段说明，未填入任何观测。按候选代号记录日期、来源级别、方法、状态类别、媒体类型、身份匹配与否、键名和类型、数组维数与空否、语言对一致性、计数完整性、时间单位、是否跨日、游标存在性、语义结论和停止原因。不要返回实际 ID、用户名、课程值、单词、进度数值、时间戳、URL、认证材料、原文、截图或日志。

本地检查点以本文件为准。工作树的共享 Git 元数据目录只读，未创建提交、安装钩子、修改应用、部署或推送。

## 2026-12-30 · Dot live CN read-only compatibility observations

A separate coordinator used the authorized account in its owner-only local credential store (not supplied to the research agent). Requests were sequential, fixed `https://www.duolingo.cn`, no redirects, no retries or cross-region credential forwarding. Headers: Bearer authorization, JSON accept, XMLHttpRequest, same CN origin; response bodies, identifiers and account values were not retained in the report. Each `/users/{id}` result marked identity match only if both authenticated numeric ID and username agreed. Evidence is a structural observation, not end-to-end feature acceptance.

| GET path / fields | Observed status | Structural evidence and current limit |
|---|---|---|
| `/2023-05-23/users/{id}?fields=id,username,currentCourse` | stalled, terminated | No verified response; no claims about path/Section/Unit. |
| `/2017-06-30/users/{id}?fields=id,username,currentCourse{learningLanguage,fromLanguage,skills{id,name,finishedLevels,finishedLessons,levels}}` | 200; identity matched | `currentCourse` has language strings; `skills` nonempty nested arrays, each sampled object `id,name` strings, `finishedLevels,finishedLessons,levels` integers. Only current course confirmed. No linked lexeme text or entire path asserted. |
| `/2023-05-23/users/{id}?fields=id,username,xpGoal,xpGains,streak,streakData{currentStreak,previousStreak,longestStreak,updatedTimestamp},timezoneOffset` | 200; identity matched | `xpGoal,streak` integers, nonempty `xpGains` sample `{time:int,xp:int,skillId:null|string}`;`timezoneOffset` string; streak subobjects present but their member fields were not retained, `updatedTimestamp:int`. No coverage/retention guarantee; do not imply missing historical days had zero XP. |
| `/2023-05-23/users/{id}?fields=id,username,gems,lingots` | 200; identity matched | Both currency counters are integers. Read only. |
| `/2023-05-23/shop-items` | 200 | `shopItems` array sample `id,type` strings, price integer in some records, optional name; other catalogue fields not validated. No purchase, balances or availability inference. |
| `/2023-05-23/users/{id}?fields=id,username,currentCourse{learningLanguage,fromLanguage,skills{id,name,finishedLevels,finishedLessons,levels}}` | 200 headers, body deadline | No verified JSON; do not equate status with support. |

`learned-lexemes` is POST in upstream and appears to be a query, but independent research has not established actual CN business side-effect semantics from a normal browser request. No live POST performed, no sessions created, no account mutation. Do not implement an exposed tool on this evidence alone. Keep path, Section/Unit, learned words and TTS unsupported pending reliable evidence. Stage B may implement only demonstrated data: current-course skills and count/level semantics, bounded supplied XP history with coverage metadata, and currency balances; optional catalogue/streak expansion only with validated fields. Separate mock tests and real MCP acceptance are still required.

### Full-response contract refinement (2026-12-30)

The 2017 current-course skill read initially failed strict live-tool validation despite sample-shape HTTP 200. A bounded second diagnostic confirmed both identity fields and full-response types; actual `finishedLevels` and `finishedLessons` are integer-or-null, not always integer. The null counts mean unknown, not zero, mastery or completion. `levels` remained integer. No raw values retained. This is a contract observation; tool acceptance requires a separate live MCP call.

### Final release status (2026-12-30 13:14 CST)

The Final Sprint candidate matrix near the top describes the released 19-tool surface. Actual isolated MCP read-only acceptance passed 19/20 experimental tools; the shop catalogue optional empty name is normalized to null, and Level was removed after repeated wide and compact request deadline failures. No more Level probes. A separate experiment patch is preserved locally and not exposed to production. All six new tools passed actual ChatGPT connector calls after discovery refreshed to 19. This supersedes earlier historical provisional statements about the now-supported limited settings, streak goal, language details, topics, self-following, shop and course path. Known/recent words and incremental vocabulary sync, voice/audio, leaderboard, exact active Level/session count and true study duration are unverified or unavailable; course switching is a prohibited account write. [Acceptance report](../../CN-ACCEPTANCE-REPORT.md).
