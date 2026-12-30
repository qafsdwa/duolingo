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
