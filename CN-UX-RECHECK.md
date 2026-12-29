# Duolingo CN · 独立定点复核（UX + P1 配置隔离）

**候选：`d887dfda2be17207bc33fe3e1472d91d4975c3e5` · 2026-12-30**

## 结论：针对本次范围 PASS

独立从指定提交新建 Git archive，复制已安装依赖，在新临时目录重新 TypeScript 编译；仅使用虚拟凭据、虚拟响应与隔离 HOME 的 MCP stdio。候选代码与运行服务原样保留。HTTPS 测试 transport 拦截固定域/path、校验 bearer 一致性、禁止真实 socket，并在退出时验证请求计数。扩展合成场景只改临时测试 fixture。没有读取真实凭据、真实账户数据，也未连接真实 API；没有部署、Git提交或推送。

**实测 53/53 断言组通过**：26 个 MCP组（工具发现 1、实际合成 JSON-RPC tools/call 25）；21 个配置拒绝负例均 **0 请求**；6 个有效配置正向对照各 **1 请求**，正确站点由 preload 核对。退出状态及输出泄露标志检查均通过。报告仅为 Dot 独立定点复核，不是全新 Codex 盲审，不代替真实服务、全套回归和真实 ChatGPT 验收。

## UX P2 修复复测

| 检查项 | 已观察的模拟结果 | 判定 |
|---|---|---|
| 业务错误协议（UX-01） | Markdown 与 JSON 两种响应格式分别测试 401、429、响应字段缺失和其他用户名；全部返回 `isError: true`、结构化 `code` 分别为 AUTH、RATE_LIMIT、INVALID_FIELDS、REQUEST，并保留明确错误文字。429 文案要求停止请求、不要自动重试；同场景两次主动工具调用合计恰好两次 transport，不在单次调用内自动重试。其他用户名两个调用合计零请求。 | PASS |
| 多源语言区分（UX-02） | 临时构造两门同目标语 en 的虚拟课程，zh→en/course-a 与 ja→en/course-c；courses、languages、language_progress 的 Markdown 均含基础语、目标语及课程 ID，progress JSON 同时含 zh、ja 的 fromLanguage。 | PASS |
| 空集合（UX-03） | 空 XP 日历 Markdown 明示无观测、活动未知；JSON days=[]、首末观测日期 null。空 current_course_skills 与 learned_skills 分别有「No skills returned」「No returned skills」明确提示；不推断实际学习情况。 | PASS |
| 受限历史 XP / daily XP | 常规虚拟样本实际 observed_xp_today=7，xp_today=null，goal=20，coverage 明示真实总量未知、as-of 秒数存在；Markdown 亦只声明 observed。测试空样本、仅前一天样本，观测和为 0、actual null；重复行计数样本为14，coverage 明确计入重复。未来时间在常规样本被排除。 | PASS |
| nullable 技能进度 | 同组虚拟样本 finishedLevels=[null,0,1]；JSON 原样保留 null，finishedLessons null；Markdown 对 null 显示 unknown；learned_skills JSON 仅返回 finishedLevels=1 项，排除 null/0。 | PASS |
| 工具发现与写权限 | CN 11 工具全部 readOnlyHint=true。 | PASS |

P3 日期范围筛选未复测为已实现，也不作为本轮通过项。仍不可从技能数据推断最近词汇、学习掌握程度、当前 Section/Unit、发音，除非取得可信 API 实测证据。

## 独立配置隔离 P1（21 个拒绝组 + 6 个正向对照）

在每个用例中构造全新临时 HOME 与合成凭据，调用编译后的 CLI `user`（另含一次 `mcp`），preload EXPECT_REQUESTS=0 时任何出网调用会使进程返回异常码。拒绝必须退出 1、stdout 为空，stderr 仅包含配置提示，未输出测试 token。所有拒绝组均满足。

CN 与 Global **分别执行**以下 8 项（16 个负例）：

1. 0600 region-only 文件 + ENV username/JWT 无区域；
2. 同输入改 0644（原独立安全审查 P1 的核心复现）；
3. 完整安全文件 + ENV 凭据对无 region；
4. 完整安全文件与完整 ENV 区域相反；
5. 部分 ENV（region+username）；
6. 部分 ENV（region+JWT）；
7. 完整 0644 不安全文件，即使都有完整 ENV；
8. 文件有 username/JWT 但没有 region。

另 5 个拒绝：最终 config symlink、目录代替常规文件、非法 region、重复 region key、不安全文件下启动 MCP 发现流程。全部 **0 个 HTTPS 请求**，没有可用 MCP 结果。

正向 6 个对照：CN/Global 两区完整文件-only、CN/Global 同区域完整 ENV 覆盖、无文件的传统 Global ENV 凭据对、无文件的完整 CN ENV。每项 1 个合法 HTTPS mock；host、请求方法和 bearer 检查通过，均返回虚拟用户。

这是独立进程级合成复现，支持修复 P1「混合配置/拒绝文件而静默切域」的结论。**不能**验证 JWT 实际签发域、跨独立进程故意错误标注 region、Windows ACL，也不是线上安全审计。须保持显式区域设置，不要把错误来源或真实凭据写入工具输入和报告。

## 后续

- 本次要求的 P2 UX 与 P1 配置隔离整改都通过。建议将本报告纳入候选归档，并在完整门禁与低频真实只读验证通过后再升级现有服务。
- 不声称本轮覆盖取消时 coalesced reads 的所有时序或全量安全审查；独立全套单测、盲审需另记录。
- 维护双区域、真实远端、ChatGPT 工具发现、所有工具功能验收各自明确证据边界。

本轮执行证据为独立 temp archive 里的 `independent-recheck.py` 与脱敏通过项输出，53 个检查组的退出值为 0，stdout 最后一行：`TOTAL {"mcp": 26, "config_zero_request": 21, "controls": 6} 53`。
