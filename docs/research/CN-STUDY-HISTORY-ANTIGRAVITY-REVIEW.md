# Duolingo CN 学习历史候选实现 · 首次独立静态代码审查报告

> **审查边界声明**：本次审查严格基于请求中提供的 4 份源码/文档与 scoped diff（基线 `4547e24`）进行只读静态分析；未调用任何工具、Shell、文件读写、浏览器、MCP 或网络，亦未执行任何测试（候选报告中的 513/513 单测与 8 组离线冒烟为提交方自述，本审查未独立复跑）。

## 一、总体结论

- **是否发现 P0 缺陷**：**无**（无越权/跨账号数据泄露、无未证明只读的 POST 调用、无账号写操作、无 CN/Global 回归）。
- **已验证问题汇总**：**1 项 P1**、**3 项 P2**、**2 项 P3**。
- **词汇功能结论**：基于 [CN-WEB-API-EVIDENCE-20261230.md](../../docs/research/CN-WEB-API-EVIDENCE-20261230.md) 的 `GET /2017-06-30/words-list/supported-courses` 核验结果，**维持中国区词汇功能不可用完全合理且有充分依据**。

---

## 二、已验证问题与最小修复方案

### [P1] `xp_summaries` 使用请求前客户端时间戳校验上界，在正常网络延迟、重试、微小校时偏差或并发合流下误拒合法响应

- **源码证据**：
  - [china.ts](../../src/client/china.ts#L269-L278)：`xpSummaries(startDate)` 在调用 `this.#fetch(...)` **之前** 调用 `historyWindow(startDate)` 生成 `window.as_of_unix_seconds`。
  - [china-study.ts](../../src/client/china-study.ts#L141-L153)：`now = Math.floor(Date.now() / 1000)` 在请求发出前固定。
  - [china-study.ts](../../src/client/china-study.ts#L168-L173)：`parseHistory` 使用精确秒级比较 `row.date > window.as_of_unix_seconds` 判定越界并抛出 `INVALID_FIELDS`，而下界用的是 UTC 日期键 `day < window.start_date`（上下界语义不对称）。
  - [china.ts](../../src/client/china.ts#L188-L194)：`#fetch` 按 `url` 对并发请求做 in-flight 合流（`this.#pending.get(url)`）。
- **具体复现**：
  1. **延迟/重试/校时偏差**：调用方于 `T = 1798588799`（UTC `23:59:59`）或本机比服务端慢 2 秒时调用 `xpSummaries('2026-12-29')`，请求经 1–10s（含 `withRetries`）到达服务端并返回 `row.date = 1798588800` → `row.date > window.as_of_unix_seconds` 成立 → 抛出 `DuolingoClientError('Duplicate or out-of-range CN XP date.', 'INVALID_FIELDS')`。
  2. **并发合流结果不一致**：调用方 A 于 `T = 1000` 发起 `xpSummaries('2026-12-01')`，调用方 B 于 `T = 1005` 发起同参数调用并复用 A 的 in-flight 请求；服务端于 `T = 1003` 返回 `row.date = 1002`。B 通过校验，A 在**同一份 HTTP 响应**上抛出 `INVALID_FIELDS`。
  3. **附带跨日时区风险（需实号在 `00:00–07:59 UTC+08:00` 验证）**：证据文档明确注明“时区边界未证明”；若 Duolingo CN 对北京时间 `00:00–07:59`（UTC 前一日 `16:00–23:59`）的当日记录返回当日 UTC 零点时间戳（超前 `as_of_unix_seconds` 0–8 小时），或返回北京时间零点（落在 `start_date` 前一个 UTC 日），当前硬校验会直接整包拒收。
- **最小修复方案**：
  - 保留请求前的 `startDate` 合法性校验（防止非法入参触发网络请求），但在 `#fetch` 返回后再采样响应时刻 `responseNow = Math.floor(Date.now() / 1000)` 并计算 `end_date = utcDay(responseNow)`；在 `parseHistory` 中将上界校验改为与下界对称的 UTC 日期键比较 `day > window.end_date`（既拒绝未来 UTC 日期，又容忍同日内的 RTT、重试、小幅校时偏差与请求期间跨越 UTC 零点）：

```ts
// src/client/china-study.ts
export function finishHistoryWindow(
  window: ReturnType<typeof historyWindow>,
) {
  const now = Math.floor(Date.now() / 1000);
  const asOf = Math.max(window.as_of_unix_seconds, now);
  return {
    start_date: window.start_date,
    end_date: utcDay(asOf),
    as_of_unix_seconds: asOf,
  };
}

// parseHistory 内将：
//   row.date > window.as_of_unix_seconds ||
// 改为：
//   day > window.end_date ||
```

```ts
// src/client/china.ts -> xpSummaries
const window = historyWindow(startDate);
const data = await this.#fetch(
  `https://www.duolingo.cn/2023-05-23/users/${this.#id}/xp_summaries?startDate=${window.start_date}`,
  64 * 1024,
);
checkBody(data);
checkEnvelope(data);
return parseHistory(data, this.#id, finishHistoryWindow(window));
```

---

### [P2] `label` 与 `teachingObjective` 未拦截终端控制字符，JSON/SDK 输出存在控制序列注入风险（且空 `teachingObjective` 在 Markdown 回退存在隐忧）

- **源码证据**：
  - [china-study.ts](../../src/client/china-study.ts#L5-L8)：`label` 仅校验 `.max(128).regex(/^\S(?:.*\S)?$/)`。在 JS 正则中，`\S` 仅排除空白字符，**完全放行** C0 控制字符（如 `\x1b` ESC、`\x07` BEL、`\x08` BS、`\x00` NUL）、DEL（`\x7f`）、C1 控制字符（`\u0080–\u009f`，含 8-bit CSI `\u009b` 与 8-bit OSC `\u009d`）以及 Unicode Bidi 双向覆写字符（`\u202a–\u202e`、`\u2066–\u2069`）。
  - [china-study.ts](../../src/client/china-study.ts#L34)：`teachingObjective` 为 `z.string().max(512).nullable()`，除上述全部控制字符外，还放行 `\r`/`\n` 及空字符串 `""` / 纯空白串 `"   "`。
  - [china-study.ts](../../src/client/china-study.ts#L75-L116) 与 [views/china-study.ts](../../src/views/china-study.ts#L31-L55)：Markdown 渲染调用了 `plainText(...)`（其实现未在审查包中，不作假设），但 `--json`、MCP `response_format: "json"` 与 SDK `client.cn.coursePath()` 直接返回原始 `data`；而 **`JSON.stringify` 仅转义 `U+0000–U+001F`，会原样输出 `U+007F`、`U+0080–U+009F`（如 `\u009b` 8-bit CSI）与 Bidi 字符到终端**。
  - 此外，[views/china-study.ts](../../src/views/china-study.ts#L49) 使用 `${plainText(u.teachingObjective) ?? 'unknown objective'}`：若 `u.teachingObjective` 为 `""` 或纯空白串且 `plainText` 返回 `""` 而非 `undefined`，`??` 不会回退，导致输出悬空的 `- Unit 0 — `。
- **具体复现**：
  - 构造 `pathSectioned[0].debugName = "Section\u009b31m1"`、`units[0].teachingObjective = "Topic\x1b[31m\u009b2J"` → `pathSchema.safeParse(...)` 返回 `success: true` → 执行 `duolingo course-path --section-index 0 --json` 时，原始 `\u009b31m` / `\u009b2J` 字节直接写入终端 stdout。
  - 构造 `units[0].teachingObjective = ""` → `pathSchema.safeParse(...)` 返回 `success: true`。
- **最小修复方案**：
  - 在 [china-study.ts](../../src/client/china-study.ts) 为 `label` 和 `teachingObjective` 增加控制字符与 Bidi 字符拒绝正则；在 [views/china-study.ts](../../src/views/china-study.ts#L49) 将 `??` 改为 `||`：

```ts
// src/client/china-study.ts
const printableText = /^[^\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]*$/;
const label = z
  .string()
  .max(128)
  .regex(/^\S(?:.*\S)?$/)
  .regex(printableText);

// units 内：
teachingObjective: z.string().max(512).regex(printableText).nullable(),
```

```ts
// src/views/china-study.ts:49
`- Unit ${u.unitIndex} — ${plainText(u.teachingObjective) || 'unknown objective'}`,
```

---

### [P2] `pathMask` 显式请求了 `status` 字段，但 `pathSchema` 用 `status: z.never().optional()` 禁止其出现，导致字段一旦返回即整接口崩溃

- **源码证据**：
  - [china-study.ts](../../src/client/china-study.ts#L18-L19)：`pathMask` 显式包含 `status`：`'currentCourse{learningLanguage,fromLanguage,pathSectioned{index,debugName,status,completedUnits,totalUnits,type,units{unitIndex,teachingObjective}}}'`。
  - [china-study.ts](../../src/client/china-study.ts#L28)：`status: z.never().optional()`。
  - [china-study.ts](../../src/client/china-study.ts#L98-L100)：固定输出 `status_reported: false` 与 `'Server order and counts only. Status absent. Current unit and mastery unknown.'`。
- **具体复现**：
  - 当其他 CN 账号、其他课程或 Duolingo CN 后端更新实际响应客户端显式请求的 `status` 字段（哪怕返回 `status: null` 或 `status: "ACTIVE"`）时，`pathSchema.safeParse(data)` 立即失败，`duolingo_get_course_path` 与 `duolingo course-path` 全部报错 `Missing or invalid CN fields: ...`（`INVALID_FIELDS`）。
- **最小修复方案**：
  - 从 `pathMask` 中移除 `status,`（仍是已取证 `fields` 投影的严格子集），保留 `status: z.never().optional()` 以确保 `status_reported: false` 诚实不变量不被破坏，并将 `coverage` 中 `"Status absent."` 明确为 `"Status not requested."`（调整后在实号冒烟中一并确认）：

```ts
// src/client/china-study.ts:18-19
export const pathMask =
  'currentCourse{learningLanguage,fromLanguage,pathSectioned{index,debugName,completedUnits,totalUnits,type,units{unitIndex,teachingObjective}}}';
```

---

### [P2] `xpResponse` 强制 `summaries` 至少包含 1 条记录，合法空窗口会误报 `INVALID_FIELDS`

- **源码证据**：
  - [china-study.ts](../../src/client/china-study.ts#L131)：`const xpResponse = z.object({ summaries: boundedRows(xpRow, 1, 31) });`
  - [china-study.ts](../../src/client/china-study.ts#L160-L161)：空数组触发 `invalid('Missing, empty or invalid CN XP summaries.')`。
  - 对比 [tools/china.ts](../../src/tools/china.ts#L102) 与 [china-study.ts](../../src/client/china-study.ts#L181)：文档与 `coverage` 均声明 `"Missing days and null values are unknown."`。
- **影响与具体复现**：
  - 用户在当天尚未完成任何学习前查询 `duolingo xp-summaries <today>`（或静默超过 31 天查询窗口），若服务端合法返回 HTTP 200 `{ "summaries": [] }`，当前实现不会返回空列表，而是抛出 `INVALID_FIELDS` 错误。
  - **身份校验考量**：空数组 `[]` 不携带任何第三方数据，不存在跨账号数据泄露风险；只需在空结果时诚实说明未返回行记录（因此无行级 `userId` 可复核），无需以报错拒绝合法空窗。
- **最小修复方案**：
  - 将 `boundedRows(xpRow, 1, 31)` 改为 `boundedRows(xpRow, 0, 31)`；在 `xpSummariesView` 当 `data.summaries.length === 0` 时输出明确提示行（如 `- No summaries returned for this window (missing days unknown; empty response contains no row userId to cross-check).`）。

---

### [P3] `xpSummaries` 将非对象 JSON 响应误归类为 `CHALLENGE` 而非 `INVALID_BODY`

- **源码证据**：
  - [china.ts](../../src/client/china.ts#L84-L99) 与 [china.ts](../../src/client/china.ts#L275-L276)：`checkBody` 仅拦截 `typeof data === 'string'`；对于 JSON `null`、`[]`、数字或布尔值，`checkBody` 直接放行，随后 `checkEnvelope` 中 `envelope.safeParse(data)` 失败，抛出 `DuolingoClientError('CN returned an error or challenge.', 'CHALLENGE')`。
- **具体复现**：
  - `/2023-05-23/users/{id}/xp_summaries` 返回 HTTP 200 且响应体为 `null` 或 `[]` → 抛出错误码 `CHALLENGE` 而非 `INVALID_BODY`（虽仍安全 fail-closed，但误导排障）。
- **最小修复方案**：
  - 在 `xpSummaries`（或在 `checkBody` 确认非 `hasBlockScript` 后）补充纯对象检查：`if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new DuolingoClientError('Invalid CN response body.', 'INVALID_BODY');`（注意不要改变 `#read` 对既有 `IDENTITY` 契约测试的期望；若只在 `xpSummaries` 检查，对原有 11 个工具零影响）。

---

### [P3] CLI `course-path` 整数解析未限制 `Number.isSafeInteger`，超安全整数会静默舍入

- **源码证据**：
  - [program.ts](../../src/cli/program.ts#L186-L187)：`const index = (value: string) => /^(0|[1-9][0-9]*)$/.test(value) ? Number(value) : NaN;`
- **具体复现**：
  - 执行 `duolingo course-path --section-index 9007199254740993` → `Number("9007199254740993")` 静默舍入为 `9007199254740992`（`2^53`）。虽然正常课程 `section_index` 远小于该值，但静默精度丢失不符合严格索引匹配语义。
- **最小修复方案**：
  - `const index = (value: string) => { if (!/^(0|[1-9][0-9]*)$/.test(value)) return NaN; const n = Number(value); return Number.isSafeInteger(n) ? n : NaN; };`

---

## 三、按审查维度的核验结论

| 审查维度 | 核验结论 |
|---|---|
| **日期 / 身份 / null 语义** | `coursePath` 复用 `ChinaProfile.#read` 做 `id` + `username` 强校验；`xpSummaries` 逐行强校验 `row.userId === this.#id` 并剥离 `userId`；`gainedXp` / `dailyGoalXp` / `numSessions` / `totalSessionTime` 保留 `null` 且 Markdown 使用 `?? 'unknown'`，不会将 `0`/`false` 误判为未知，也不会将 `null` 当 0。**存在 P1 日期上界预采样缺陷与 P2 空 `summaries` 拒绝缺陷**（见上）。 |
| **阈值与覆盖诚实性** | `xpSummaries` 与 `coursePath` 的 `coverage` 与工具描述诚实克制：未捏造长期保留期、时区日界、`totalSessionTime` 单位、当前所在 Unit、掌握度或词汇量。**存在 P2 `pathMask` 请求 `status` 却在 schema 强拒的自相矛盾**（见上）。 |
| **有界路径分页** | `boundedRows` 先检数组长度（sections `1..64`，每节 units `0..1024`）再校验元素，避免大数组解析放大；`limit` 限 `1..20`（默认 10），`offset`/`limit` 必须配合 `section_index`，空 section 在 `offset=0` 时正常返回 `units: []` 与 `next_offset: null`，越界 `offset` 报错，无越界分页漏洞。仅 CLI 解析存在 P3 超安全整数舍入。 |
| **响应大小 / 区域 / 重定向 / 重试安全** | `xpSummaries`（64 KiB）与 `coursePath`（2 MiB）均设置 `maxContentLength`，且 `#start` 正确识别 Axios Node 适配器超限错误（`!error.response && error.code === 'ERR_BAD_RESPONSE'`）并转为 `DuolingoClientError('INVALID_BODY')` 避免被 `withRetries` 重试；URL 固定 `https://www.duolingo.cn`，Global 模式在 `views/china-study.ts` 的 `profile()` 中直接阻断。`#http` 层的重定向/代理配置不在本次 diff 范围内，未变更。 |
| **终端控制 / 非法数据** | **存在 P2 缺陷**：`label` 与 `teachingObjective` 未拒绝 C0/DEL/C1（`\u009b` 等）与 Bidi 控制字符，JSON/SDK 输出会向终端透传未转义的 DEL/C1/Bidi 字符（见上）。`xpSummaries` 字段值仅限整数/布尔/`null`，且 Zod `z.object` 默认剥离未知键，无字符串注入面。 |
| **CN / Global 回归** | **未发现回归**。`chinaLanguageCode` 已在 `china.ts` 原位 re-export；`#read` 的 `checkBody` → `identity` → `checkEnvelope` → `schema` 顺序未变；既有 11 个 CN MCP 工具与既有 CLI 命令无破坏性改动；Global MCP 不注册这两个 CN 工具，Global CLI 调用新命令在发起网络请求前即报错退出。 |

---

## 四、词汇支持目录是否足以支撑“维持不可用”

**结论：完全充分，应当继续保持中国区词汇能力不可用，不得实现或重放词汇 POST。**

1. **服务端目录直接反证**：[CN-WEB-API-EVIDENCE-20261230.md](../../docs/research/CN-WEB-API-EVIDENCE-20261230.md) 08:20 追加取证显示，授权 `GET /2017-06-30/words-list/supported-courses`（HTTP 200）返回 `wordsListView.supportedCourses` 与 `wordsPracticeSession.supportedCourses` 两张 `string -> string[]` 映射表；无论映射方向如何，已确认的中文↔英语课程组合（`zh`/`zs` 与 `en`）均不在两张目录中。
2. **POST 端点缺乏只读与契约实证**：`learned-lexemes`、`learned-lexemes/count`、`practice-lexemes` 均为 `POST` 接口，目前仅有公开静态脚本证据，未观察到真实登录网页运行时请求与响应。绕过目录限制强行调用未证实只读的 `POST` 违反只读与合规边界。
3. **文档措辞严谨**：证据文档已准确将结论限定为“目录未列支持，真实词汇响应未验证”（而非断言所有地区/课程均不存在），且明确仅在正常产品界面显式支持后重新评估。（微小提示：文档顶部汇总表中 `/2017-06-30/words-list/supported-courses` 一行仍留有早期“尚未实际验证各语言对的支持标记结构与策略”，与文末 08:20 增补节按时间顺序并存，后续整理时可加注“见文末 08:20 更新”。）

---

## 五、供协调器合并与实号验收前确认的检查项

1. 应用上述 P1 及 3 项 P2 修复（以及视需要合并 2 项 P3），并补充对应单测：
   - `xpSummaries` 请求期间时钟推进 / 并发合流不误报；
   - `xpSummaries` 返回 `{ "summaries": [] }` 正常返回空结果；
   - `coursePath` 拒绝含 `\x1b`、`\x07`、`\x7f`、`\u009b`、`\u202e` 的 `debugName` / `type` / `teachingObjective`；
   - `coursePath` 的 `pathMask` 不再请求 `status`。
2. 在实号验收阶段（仅按既定低频只读方案）：
   - 确认移除 `status` 后的 `pathMask` 实际返回 HTTP 200 且通过 `coursePath` 解析；
   - 如条件允许，关注 **北京时间 `00:00–07:59`**（UTC 前一日 `16:00–23:59`）期间 `xp_summaries` 返回的 `date` 时间戳对齐基准（UTC 零点 vs 北京时间零点），以确认是否会触发 UTC 日期边界拒收。
3. 本次仅审查源码 diff，合并发布前请按仓库 `AGENTS.md` 核对 `README.md`、`SECURITY.md`、`DOCKERHUB.md`、`docker-mcp.yml` 与 `server.json` 是否已与新增的 2 个工具/命令同步更新。
