# 中国区网页接口追加取证 · 2026-12-30

## 取证范围

经授权，仅研究本人正常使用的中国区网页。中国区 `https://www.duolingo.cn/learn` 返回公开 HTML（HTTP 200），该页明确加载官方 CDN `https://d35aaqx5ub95lt.cloudfront.net/js/app-3e13eabf.js`（压缩传输 SHA256 `4aa524226138a99b2aaa694103583a3a35f0b75cf302addb3a2e8e4900829f7a`）。只检查页面引用的公开客户端脚本，未抓取完整私有浏览器会话、未读取其他账号或隐藏资源。当前远程浏览器未暴露本人已登录的本地浏览器，因此**公开客户端静态调用证据与实际授权 GET 响应，不是本人浏览器运行时 HAR 捕获**。

仅向固定 `www.duolingo.cn` 发送已授权本人必要认证；已有 0600 本地凭据仅在内存读取。请求低频、GET、无代理转发、无重定向、无自动重试、仅记录结构。无账号写入；未尝试绕过验证码、访问限制、地区门禁。没有记录真实账户 ID、用户名、词汇、XP 值、课程标识、余额或 JWT。

## 新证据

| 接口（固定 CN） | 方法 | 实际观察 / 安全边界 |
|---|---|---|
| `/2017-06-30/words-list/supported-courses` | GET | 公开网页实现可见、本人授权查询 HTTP 200，JSON 对象含 `wordsListView` 与 `wordsPracticeSession` 对象。尚未实际验证各语言对的支持标记结构与策略。 |
| `/2023-05-23/users/{self}/xp_summaries?startDate=YYYY-MM-DD` | GET | 网页个人资料调用函数使用该接口；实际低频有限日期查询 HTTP 200，非空 `summaries`，每条 userId 均匹配本人；date 为 Unix 秒、样本日期唯一且落在所选范围，gainedXp、dailyGoalXp、numSessions、totalSessionTime 可能为整数或 null。还见 frozen、streakExtended、repaired、shielded、streakProtected 布尔字段。不得将 null 或缺失日期当零；未证明长期保留范围、时区边界和分页全量。 |
| `/2023-05-23/users/{self}?fields=id,username,currentCourse{learningLanguage,fromLanguage,pathSectioned{units{unitIndex}}}` | GET | HTTP 200，ID/用户名与本人匹配，当前语言对存在，真实嵌套 Section → Unit 非空，单元包含整数 unitIndex。 |
| `/2023-05-23/users/{self}?fields=id,username,currentCourse{learningLanguage,fromLanguage,pathSectioned{index,debugName,status,completedUnits,totalUnits,type,units{unitIndex,teachingObjective}}}` | GET | HTTP 200，本人身份匹配、当前课程语言对明确；Section index/debugName/type/completedUnits/totalUnits/units 存在，整数计数与单元数一致，unitIndex 全样本唯一；teachingObjective 为字符串或 null。请求的 status 字段未返回，不能假定启用或锁定状态，更不能从完成计数强推当前 Unit。 |
| `/2017-06-30/users/{self}/courses/{learningLanguage}/{fromLanguage}/learned-lexemes` | POST | 公开中国区页面实际加载的客户端代码构造查询，参数 limit（默认 200）、sortBy（默认 LEARNED_DATE）、startIndex（默认 0），正文 lastTotalLexemeCount、progressedSkills。客户端查询意图证据显著增强，但未观察实际本人网页请求及服务响应，未重放 POST。 |
| `/2017-06-30/users/{self}/courses/{learningLanguage}/{fromLanguage}/learned-lexemes/count` | POST | 同一网页客户端可见以 progressedSkills 查询词汇计数，真实副作用/区域能力/数据契约尚未验证。 |
| `/2017-06-30/users/{self}/courses/{learningLanguage}/{fromLanguage}/practice-lexemes` | POST | 客户端练习相关调用，不执行，不推定只读。 |
| `/practice-hub/words`、`/sections`、`/sections/details/:pathSectionNumber` | Web routes | 公开前端路由存在；不能证明中国区当前账户所有功能均开放。 |

## 建议下一步

1. 先将真正的历史 XP summaries、Section/Unit 目录和课程主题（可空）作为新增只读工具候选，按新类型建立红绿测试，显式说明接口样本覆盖、语言对、计数、时间语义、响应上限及未知状态。实际数据已证，但工具尚未实现、部署或做 MCP 端到端。
2. 词汇查询仍需本人通过正常网页进入词汇列表后观察已发生的 Network 请求及响应字段，避免从静态代码推断服务端无副作用。不要运行练习/答题/领取奖励，不要上传含 Authorization、Cookie、JWT 或响应原始私人内容的 HAR。若功能不可达、限制、验证码、认证失败或限流，记录停止。
3. 课程当前位置、完整历史、已学词、学习顺序、语法和 TTS 仍未全部验证。不要将教学目标当作词汇或掌握程度。
4. 目前已验收 11 个工具运行服务原样不动；新增任何工具须独立分支、离线/实际账号及 MCP 验收后再考虑替换。

## 08:20 词汇功能目录进一步核验

实际 `GET /2017-06-30/words-list/supported-courses` HTTP 200 返回 `wordsListView.supportedCourses` 与 `wordsPracticeSession.supportedCourses`，均为语言代码到字符串数组的映射。两张目录均存在英语项，但英语项中不含 zh 或 zs，且目录无 zh 或 zs 键。对获准的本人课程通过已发布 MCP 确认是中文来源、英语目标（仅核验语言代码，不记录具体账户学习数据）。无论该目录映射方向如何，该语言对均未在返回的词汇列表或练习支持目录中出现。这是更强的功能可用性反证，并非证明接口在所有地区/课程均不存在。不能据此强制调用该课程的词汇 POST 或绕过目录限制；当前中国区中文→英语词汇功能标为**目录未列支持，真实词汇响应未验证**。后续只有正常产品界面明确支持才重新评估。

已尝试通过远程 Computer Use 获取本地已登录浏览器，但仅界面内浏览器可见，本地 Firefox 未暴露；打开正常词汇页面的尝试超时，未观察到实际浏览器词汇 POST。这份结论来自官方公开客户端和授权低频 GET 的真实目录数据，非 HAR。没有执行账号写操作或更改服务。

## 09:19–09:25 Final Sprint · 追加取证

基线：`3968f062d0070f343f03cb36f34e6a27f2918e1f`（13 工具 ChatGPT 目录及新增两项真实验收）；运行时保持已部署版本。隔离工作树 `feat/cn-final-sprint`。实际 Antigravity Gemini Neon High 使用 plan/sandbox 仅分析脱敏文本及静态公开接口，退出 0；另有独立源码契约审查。未将 Agent 静态分析等同实际接口验证。UTC 空 HOME 基线：15 文件 524/524，其中 live 守卫不计为真实网络, 未使用凭据。

已复用公开 Web 客户端脚本，词汇 gate 方向已确认是 supportedCourses[normalize(learningLanguage)].includes(normalize(fromLanguage))；此前中文→英语未列目录。保持 learned-lexemes/count/practice POST 阻塞，不重复测试或绕过。真实本人 API 使用正常固定 `www.duolingo.cn` GET、禁止重定向/代理转发，间隔 ≥5 秒，严格响应上限与超时，仅记录结构/检验通过；原始账户字段值、标识、JWT 不记录。首次 Python 路径大投影未在 50 秒墙钟内返回，停止；随后标准项目 Axios 紧凑投影成功，不视为前者通过。

| 接口与固定字段 | 实际证据 | 可实现边界 |
|---|---|---|
| GET `/2023-05-23/users/{self}?fields=id,username,currentCourse{learningLanguage,fromLanguage,pathSectioned{index,status,units{unitIndex,levels{id,state,type,subtype,finishedSessions,totalSessions,hasLevelReview,isInProgressSequence}}}}` | HTTP 200，双身份匹配，Section index 数字、units 数组；Unit unitIndex 数字、levels 数组；level id/state/type/subtype 字符串、finishedSessions/totalSessions 数字且样本一致、hasLevelReview/isInProgressSequence 布尔，id 唯一；返回存在唯一显式 active level。section.status **未返回**。 | 独立有界 Level 状态与当前坐标语义；返回全部显式 active 候选或歧义/未知（有界）；不能推断真实掌握、当前下一课的保证或锁定状态。Session 完成次数不能等同独立 Lesson 标识。单 Unit 局部分页，禁止整树输出。 |
| GET `/2023-05-23/users/{self}?fields=id,username,animationEnabled,enableMicrophone,enableSoundEffects,enableSpeaker,emailWeeklyProgressReport,emailWeeklyReport` | HTTP 200，双身份验证，六字段均布尔。 | 仅本人部分设置；不等同旧 notify_comment，不返回邮箱/原始隐私配置；缺失/null 未知，不冒充设备权限。 |
| GET `/users/{self}/streak-goal-current` | HTTP 200，hasActiveGoal 布尔，streakGoal 对象中 userId 字符串匹配本人，lastCompleteGoal 数字，checkpoints 数组（本次无元素结构证据），nextSelectedGoal 对象且 length/dayInterval/tier 数字。 | 本人目标报告，owner 必须匹配；不推测 checkpoints 元素、单位或奖励，不执行 separate PUT。inactive/null 无 owner 绑定须明确未证而拒绝/未知。 |
| GET `/2023-05-23/users/{self}?fields=id,username,streak,streakData{currentStreak,longestStreak,previousStreak}` | HTTP 200，双身份验证；streak 数字，streakData 三对象中 length 数字，startDate/endDate 字符串。 | 直接报告可空/可缺失的字段；验证日期格式及范围，不以日期相减推断实际连续学习。 |
| GET `/2023-05-23/shop-items` | HTTP 200，shopItems 非空；id/type/currencyType 字符串，price 数字且样本均非负安全整数，name/localizedDescription 可缺失或字符串，id 唯一。 | 目录元数据非个人库存或购买；仅白名单 id/type/name/price/currencyType，可选安全 description；不输出个人使用/购物字段、不推断可购买/库存/币种转换。目录分页仅本地快照、严格边界。 |

独立研究：上游及公开客户端均无实际已验证的中文→英语词汇记录、语音目录/独立音频 URL、当前 Lesson ID、完整长期历史或语法契约；社会接口涉及第三方、真实访问和时间窗口未验证。公开客户端构造 XP summaries 的起点为当前 minus 365 days、以 UTC ISO 日期格式化；仅证明客户端请求意图，不证明保留期或全量覆盖。缓存 6 个公开 JS 中未发现 totalSessionTime 的直接使用/单位转换；保留原值及单位未知，不换算秒/分钟。TTS 证据来自会话挑战提供 URL，不能构造任意 CDN URL或创建练习会话。

新增接口仍为**真实响应结构已验证、工具尚未实现**。后续要先实现最小严格投影与分页，独立测试和真实工具验证通过后才能升级系统。保持原 13 及 Global 21，拒绝不支持的语义及真实写操作。

### 09:27 追加：本人关注列表（非他人账号查询）

公开客户端明确使用 GET `/2017-06-30/friends/users/{self}/following?pageSize=5&viewerId={self}`（不是上游 SDK 的 2023 版本）。在用户明确授权研究本人账号可用功能的边界内，仅一次本人关注列表小页读取；HTTP 200，following 对象；users 数组、totalUsers 数字、cursor 字符串；样本非空且未超过 5 条，行中 userId/totalXp 数字、username/displayName 字符串、userScore 对象。没有记录任何第三方标识、用户名、姓名、XP 值或游标，也未查询任何第三方账号接口。

可考虑原名 get_friends 的**本人关注列表有限首屏、非互关**替代：固定本人请求与 viewerId，不允许任意用户，严格白名单与长度、安全文本、分页上限；仅必要公开名称和服务器累计 XP（不是周/月 XP），不返回原始 ID、画像、关系隐私、userScore 未验证细节、原始游标，不推断好友关系。游标分页未实际验证，首屏必须显式标注覆盖范围与是否可继续，不能冒充完整列表；可在独立测试中验证客户端行为并在经授权的正常同一账号小页流程确认后扩展。排行榜周/月/联赛语义仍不成立；不进行其他人的账户查询或写入。此前“未探测”仅适用于早前阶段。

## 2026-12-30 认证复核 · 实验词汇分支

后续在固定 `https://www.duolingo.cn` 上完成已授权本人认证复核。只记录方法、路径类别、HTTP 状态和字段类型，不保留账户标识、词条、进度数值、指南 URL 或凭据。

- `GET /2017-06-30/words-list/supported-courses` 返回 HTTP 200，且 `wordsListView.supportedCourses.en` 与 `wordsPracticeSession.supportedCourses.en` 均含 `zh-CN`。官方网页包在目录检查前将 `zh` 规范为 `zh-CN`。此前仅查找 `zh`/`zs` 的结论不再作为该语言对不受支持的依据。
- 既有 2017 当前课程技能 GET 仍为 HTTP 200；`finishedLevels` 与 `finishedLessons` 为整数或 null。
- `POST .../courses/{learning}/{from}/learned-lexemes/count` 与带 `sortBy=LEARNED_DATE` 或 `ALPHABETICAL` 的 `learned-lexemes` 查询均返回 HTTP 200。列表响应含 `learnedLexemes` 的 `text`、`translations`、`audioURL`、`isNew`，以及 `pagination` 的总数、页大小和前后索引。
- 2023 `pathSectioned` 单元 `guidebook.url` GET 为 HTTP 200。将静态地址中的 `iOS` 换成 `web` 后，无认证读取返回含 `elements` 与 `resourcesToPrefetch` 的 JSON。本实验分支只记录该只读证据，不新增指南工具，也不向 CDN 转发 CN 凭据。

这些结果只支持独立实验分支上的有界词汇读取。`feat/cn-final-sprint` 与 `main` 上的直播 19 工具服务保持不变。练习 POST、会话创建和切课仍不在范围内。

已证实与仍待合并前复核的边界：官方 `duolingo.cn` 网页包将
`learned-lexemes` 与 `learned-lexemes/count` 用作只读词汇查询。
2026-12-30 的认证复核只覆盖目录 GET、当前课程技能 GET、一次计数 POST
和一次单页列表 POST。连续多页遍历无缺口或重复、两次 POST 前后只读未突变、
以及技能进度映射与官方页面一致，仍是明确的合并前现场核验门槛。
本文不宣称这些门槛已经关闭。
