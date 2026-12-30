# 中国区网页接口追加取证 · 2026-12-30

## CN 词汇上线状态 · BLOCKED

已移除 CN 词汇 POST 传输和旧技能映射。CLI、MCP、SDK 列表和 SDK 计数校验参数后均在 HTTP 前拒绝。P2 的 offset 0–10000、limit 1–20、排序及单页连续性检查保留为离线候选。网页使用处理后的路径、访问前计数和 50 条批次。现有 GET 缺少必要字段和本地状态，目录命中不能放行。历史 HTTP 200、查询意图和 MCP 提示不能证明只读，也不能保证跨页快照或按词文本去重。

## 公开脚本静态复核

仅扫描指定的七份公开文件，未执行网页 JS。以下偏移是本地文件从 0 开始的字节位置，区间用于定位上下文。散列针对落盘文件，和下方历史传输散列分开。后文早期结论以本节为准。

| 文件 | SHA-256 | 定位 |
| --- | --- | --- |
| `learn.html` | `b61deb2ddb137cc283ebdf5e56e1a6f89a69da7ca6f056b825e6312544987e64` | 5834 manifest、7669 初始 4779、7764 app |
| `manifest.js` | `dec6e7242a84af158e0c1657b7301852e2e72cf4ae124d55103e9e55e94d5ca0` | 2928、3456、3536 对应 3040、4265、4370 |
| `app.js` | `8eeeb8dcdb4160eef56856541ab0628d13e47581f9e418452f8dda97aa6769a8` | 16559 @424485、84401 @956355 |
| `4370-a0fa7d12.js` | `22f4eed6eeaa3b106f8fa0fca8ae76eaab320e63372936ac2f3c147980573388` | 32456 @3688、18445 @8384 |
| `4265-03a131ad.js` | `2f51af5f0f5918be978409b3ffa59ba38ac04b75ed6b82ecf302422688b17322` | 43385 @69、49915 @317，共加载依赖 |
| `4779-0fb1dea3.js` | `43259e1e06ae14239c8cbe2c8e1f7ba597e3d6e517bce73d78e405a7d84121c1` | 80254 @650297 |
| `3040-e863ad78.js` | `f48c359b90cdcad32edf312619a5abb3134e302cdd78c43362333e8d8fc1e0c0` | 73413 @69 |

### 路由、输入与资格

- app 94395 @376688–376888、391960 和 88868 @998498、999296 将词表路由关联到 cr、Js、Xs。Xs 加载 4265、4370 的 32456。Js 对应 3040 的 73413，包装布局并传递 children。cr @381864 标为 UnavailableInZombieMode，@381001 指向未提供的 8946 / 80993（manifest @5903）。无法证明外层限制、入口曝光、实际挂载或账户资格。
- 4370 的 32456 @3688–4160、5400–6100 通过 42659.Rv/iH 取 user.fromLanguage、user.learningLanguage（app @219047–220751），网址保留原码。16559.pz → U → Hi（app @424992、432304、484121–484571），本人 ID 取 16086.Jb 的认证主体（@432894、1106275、1106832）。列表正文只有 lastTotalLexemeCount、progressedSkills，查询参数为 limit、sortBy、startIndex。包装器默认 200，页面显式 50。Gi 的 count 正文只有 progressedSkills，这批文件未找到 count 调用点，不能套用列表入参来源或资格。
- 32456.S @7230–8383 要求 learningLanguage 已定义且 84401.PH 通过，否则重定向。PH（app @960355–960740）要求没有 NYP 折扣标志，且 wordsListView.supportedCourses[规范化目标语] 包含规范化来源语。目录来自 user.wordsListSupportedCourses（更新动作 @290543），GET 包装器 @484720 附近。67116.vI(code,false) @814543、821945–823450 将 zh 转 zh-CN，保留 live/visible 集合（中文展开为 zh-CN、zh-TW），其余回退 en。离线模型拒绝未知码，避免错误放行。wordsPracticeSession、29 条阈值及订阅判断只影响这里的练习按钮，不据此认定免费或付费账户可访问列表。
- 32456 传入的 hasActiveNYPDiscount 是 9832.ZQ() 返回值是否已定义（app @968896）。80164.I9 读取 user.plusDiscounts，tE 调 32499.X0（@245951、247185、247770、976680–977060、1107130–1107940），依赖用户名、学校限制、premium/gold/schools_pro/immersive 库存、站点变现开关与订阅方案。tE 为真才选折扣。67280.p4 @966961、11811.SP @1098452 在正常配置中筛 NEW_YEARS_2024_FAKE 和 NEW_YEARS_2027，先找已激活且 now < expirationTime 的记录，再找首个未激活记录（此步没有时间过滤）。hook 随输入变化重算，并约每 5 秒清除已过期项。18445.bZ @8956–9150 用 Ay 直接判断，和页面 hook 条件不同。75690 @255496、293576–293950 将 secondsUntilExpiration 转成本地截止时间并合并部分旧折扣。单个 GET 无法还原 hook 时序和本地状态。离线 hasNypOffer 只模拟纯筛选，不能签发访问资格。

### 路径、去重与页序

1. app 42659.Oz @221035 按 currentCourseId 选课程。93540.HF @233457–235121 优先按返回顺序展平非空 pathSectioned[].units，否则使用 path。隐藏字母关卡、隐藏奖励、已跳过的 gate 和 uiPersisted.skippedLevelInfo 都可能过滤或推进路径。原始 GET 不等同于这个选择器的输出。
2. 23275 @909462、911165–911739 按数组顺序找首个 active（不限类型）。S @909683 取到该单元末尾，无 active 时使用 slice(0,-1)，排除最后单元。只选 skill 且状态为 passed 或 legendary（G @916183）。yK(true) @910083–910700 再追加首个 active（仅当它是 skill）。不按关卡索引、时间或熟练程度排序。
3. 4779 的 80254 @650297–650700 导出 Cb=Ge（@659405）与 jj=Rn（@668966）。jj(rows,false,Cb("skillId")) 遍历未排序数组，按键保留第一条。yK 和 84401.FG（app @960741–961045）各反转一次，最终保持首次出现顺序，后续 active 不覆盖已完成行。FG 对 undefined 路径返回空数组，过滤假值 ID，active 的 finishedLevels 为 0，其余为 1，finishedSessions 原样保留（含 0），skillId.id 取 pathLevelClientData.skillId。离线模型在路径或所需 ID 缺失时拒绝，绝不以旧技能 finishedLessons 代替。
4. 4370 @3970–4160、5400–6195、6470–7130 初始索引 1 对应 LEARNED_DATE，0 对应 ALPHABETICAL。已加载行数等于 currentCount 时直接返回，连排序重置也先经过此判断。首次或换序从 0 替换，加载更多从现有数组长度追加，并非固定加 50 或跟随 pagination.nextStartIndex。页面未据此证明服务端游标连续性，等值判断也不保证越界时停止。P2 的边界检查独立保留，不自动翻页。

### 访问计数与持久化

18445.uZ（4370 @8384、9200–9650）经 84401.W7（app @963147）读 user.practiceHubInfo[currentCourseId ?? ""].wordsList。currentCount 来自 currentLexemeCount，lastCountOnWordsList 来自 lastVisitLexemeCountOnWordsList，各自空缺时页面取 0。32456 用 useRef 固定挂载时的后者，作为本次各页 lastTotalLexemeCount。不能用 practiceHub 的访问数、实时总数或固定 0 替代。离线模型要求提供已解析的计数。

挂载 effect（4370 @6195）在有课程 ID 时派发 WORDS_LIST_VISITED，location 为 wordsList，另有展示与离开埋点。它不等待请求成功。75690（app @289679–289998）仅在 wordsList 已存在时把当前数写入相应访问槽。18804 @1049164、1049927 将 user 纳入 Redux 持久化，75690 @298748–299003 绑定 redux，97755 @933435–933776 调度保存，2064 @934315 连接 30839 的 State（@1045346、1046633、1047390–1048315）。可见 duo.state 的本地存储路径、可选 gzip 与内存回退。能证明客户端有本地更新和保存逻辑，不能证明某次落盘成功、跨设备同步、服务端写入或 POST 无副作用。未读取任何浏览器存储。

### 最小后续观察方案（未执行）

- 先看本人已有的正常网页观察或脱敏记录，仅核对当前课程是否自然显示入口、是否重定向、请求形状、首行去重规则、访问前计数是否匹配和翻页起点。不要强开路由、改标志、读本地存储、导出 HAR 或重放请求。打开列表本身可能触发 POST、埋点与访问状态更新，不属于纯 GET 验证，本轮不可触发。
- 仅在另行获准且解除既往 Level 超时停测条件后，最小候选为同一固定本人 2023 GET 的 fields 投影 `id,username,currentCourse{id,learningLanguage,fromLanguage,pathSectioned{index,units{unitIndex,levels{id,type,state,finishedSessions,pathLevelClientData{skillId}}}}}`。新增嵌套字段可投影性未证。只比对本人、课程、结构与顺序，不保存值。目录另用已验证的 supported-courses GET。无重试、限时限量，超时、挑战、限流、身份不符、字段不全或资格不明就停止。
- 没有证据表明 practiceHubInfo、跳关状态或 hook 结果是可单独取得的 API 字段，不猜测投影，不以更多账号数据替代。需独立确认 count 调用者、网页资格、请求等价、连续分页和服务端无副作用。当前不得进入真实词汇 MCP 只读验收、POST、上线或部署。

## 原取证范围（历史记录）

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

已证实与仍待合并前复核的边界：官方 `duolingo.cn` 网页包定义了
`learned-lexemes` 与 `learned-lexemes/count` 查询包装器，服务端只读性未证。
2026-12-30 的认证复核只覆盖目录 GET、当前课程技能 GET、一次计数 POST
和一次单页列表 POST。连续多页遍历无缺口或重复、两次 POST 前后只读未突变、
以及技能进度映射与官方页面一致，仍是明确的合并前现场核验门槛。
本文不宣称这些门槛已经关闭。

## 23:14 终检：标准本人 GET 与替代数据源

### 正式用户投影

公开客户端 `app.js` 中 159445、431741、466170、467271–468700、470183–470680 的调用链确认正式本人 GET 及字段选择。经授权，仅执行一次固定中国区域名本人 GET，使用有限投影 `id,username,currentCourseId,learningLanguage,fromLanguage,plusDiscounts,shouldPreventMonetizationForSchoolsUser`，严格超时、64 KiB 上限、无代理/重定向/重试。HTTP 200、双身份匹配；id 为整数，username/currentCourseId/learningLanguage/fromLanguage 为字符串，plusDiscounts 为数组，shouldPreventMonetizationForSchoolsUser 为布尔值。不保存任何个人字段值。

公开客户端的 practiceHubInfo 部分状态由本地 REFRESH_PRACTICE_HUB 生成，skippedLevelInfo 属于本地 UI 状态，均不在已确认的正式用户 GET 投影内。标准 GET 成功并不能证明官方词表实际展示资格、访问计数或完整路径派生状态。

### 补充公开资源

仅获取正常练习中心与设置、隐私页面明确引用的公开静态资源。无认证、未执行脚本。复查真实 count 触发链及合法替代来源。

| 文件 | SHA-256 |
| --- | --- |
| 2820-86e7fc64.js | acf403b6746c8f119a54d9ccaced3f40cff982887ee7881c055327f4494210ae |
| settingsPage-e84d8568.js | bf61b485a4872229421f209a443ea4fd333516af3eb65b650c9aa08910345bce |
| 6593-84d4f39a.js | 9fb135591d869c48afd941c28441de52e97b317bc6ba7c0609a948e298e38f3f |
| 2837-0a97c589.js | 03f3a2f15b33c4c8aa4a1015da24f478cdc2499438770821423221e1fb734287 |
| 8106-2450d00b.js | 23b2da0697c1dc18f6a18b71ff95e02c47d382692090aac64bf80586ef160254 |
| 12-e3b3a191.js | 1b78323ee0130dcb844046b5f9be19bae5c65b3e4640aa74bee757cea5da32d0 |
| 4769-5ca3b089.js | 8732c723bce4edfad5567ea84cb65e9488ab5ae2d3ad4a69b7868e8119b74db6 |
| 7501-92fb0288.js | 1cbef9ec84d4b61de22bb1b29eafc7d81ecaf59179ad76905f61917157c69a5d |
| 7668-f150ac20.js | fbaa9478f5e59524c6639169e5e5e197a08720c27f3ab81299e2dbd6da827317 |

独立静态终检仅确认既有 count POST 封装，未找到上述页面资源中的实际发送调用点；首页读取已有计数，词表按已有计数决定分页。未发现能够绕开这些未获得状态而合规取得真实个人已学词的独立 GET。dictionaryHost 或课程指南不等同个人已学词。官方隐私页确认 [Data Vault](https://drive-thru.duolingo.com/) 是个人数据申请入口，[帮助文档](https://www.duolingo.com/help/9/delete-my-account-and-data)说明导出可能需最长30天，但这些公开资料不保证包含已学词明细。未提交数据申请。

结论：继续 BLOCKED，不开放真实词汇 POST，不将课程词汇或合成数据冒充个人记录。仅当本人在正常网页中自然访问词表、能明确确认资格、参数和可观测业务状态，或官方导出确实提供合法个人词汇明细时，才重新评估。稳定19工具版本不受本项影响。
