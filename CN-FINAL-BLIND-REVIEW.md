# CN / Global 独立离线审查
候选提交 `ede05cf0c43a4e5fd1b85985f0853ac633c79d8d`。初始工作区仅有未跟踪的 .serena/。审查限于源码、仓内测试和本地合成输入，不接触真实凭据、账户或网络。未读取既有审查报告。

## 放行意见

**CN 单账户、独立 stdio 进程、按需低频读取可有条件试点。** 在本次离线范围内未确认 P0，也未发现阻断该试点的 P1。没有证据表明正常 CN 调用会跨区、读取他人资料或发出写请求。此判断不覆盖真实服务可用性。

**不要把双区实例统一当作只读服务放行。** Global 保留切课写入。若上线范围包含依赖 Global 今日 XP 或资料有效性的自动判断，先解决 G1、G2。若只做 CN 试点，这两项不会经过 CN 路径。

建议启动时固定独立 HOME 和完整 CN 三元组，核对实际发现的 11 个工具和只读标记，发现切课工具就停止。避免调用方循环重试或定时扫全量，遇 429、挑战或身份异常暂停并人工核对。若部署端无法固定区域或要求服务端强制全局限频，本版本无法单独满足这些条件。

## 已核实的离线基线

对照首次 CN 提交 318fbff 的父提交 `3ad6bd15afe121c4db5df5937a0421aa904c148e`。Node v26.15.1，清空子进程环境，临时 HOME，使用已有依赖直接编译至临时 dist，避免 mise 加载环境或安装依赖。临时副本禁用 Socket.connect，显式选择 tests/{client,cli,tools,views,package,server}，Vitest 11 文件 369 项通过。未运行 integration。

同一临时副本再次运行上述单测并开启 V8 coverage，按仓内配置语句、分支、函数、行均为 100%，排除 src/cli.ts。另跑 tests/server/cn-smoke.py，7 组通过。其预加载脚本拦截 https.request 并禁止套接字连接，覆盖编译后 CLI、stdio、请求头、路径、配置冲突和错误场景。独立探针使用编译后 JS、内存 MCP、合成 Axios adapter 和禁网保护，见附录。所有计数都是模拟传输次数。

## P1 · Global 结果可靠性

两项均为上游已有行为。对照基线，相关视图新增 CN 分流，Global 计算、映射及缓存逻辑保留。这里按可能导致自动化误判的影响定级，不代表已观察到线上发生频率。

**G1　昨日 XP 会被计入今日。** 在 UTC 固定 2026-12-30 01:00，令 streakData.updatedTimestamp 为昨日 23:58:20，传入昨日 23:59:50 的 9 XP 及今日 00:01 的 2 XP。daily_xp_progress 返回 11，今日应为 2。src/views/progress.ts:75–98 采用较早的上报日期零点，且严格大于会漏掉恰好零点的记录。建议明确日界时区，按当日零点至当前时刻筛选，回归跨日、零点及未来行。CN 独立计算，未复用该逻辑。

**G2　Global 的异常资料被当成成功并缓存。** 同一实例连续两次请求 JSON user_info，首次模拟 HTTP 200 HTML，得到两次 `{}`，均未标记错误，总计 1 GET。src/client/duolingo.ts:127–136、src/views/profile.ts:15–36、src/tools/helpers.ts:63–75 在写缓存前缺少资料结构校验。临时异常会影响后续读取。建议校验对象与必要身份字段后再缓存，失败标记 isError，并验证下一次正常响应可恢复。CN 对字符串拒绝并返回 INVALID_BODY。

## P2 · 可复现的边界问题

| 编号 | 合成输入与实际结果 | 影响和最小改动 |
|---|---|---|
| C1 | CN health 收到 200 仅有 blockScript 时返回 IDENTITY，补齐正确 id、username 后为 CHALLENGE，403 同字段返回 REQUEST 和 CAPTCHA 文本。三个分支均拒绝数据。 | src/client/china.ts:172–193 先查身份，src/client/errors.ts 的 CAPTCHA 类沿用默认码。按码处理的客户端容易误判账号。建议显式挑战统一分类，继续拒绝、不回显、不重试。 |
| C2 | CN languages 接受并列出合成代码 zh-Hans，原样传给 language_progress 时 SDK 报 -32602，未新增 GET。 | src/views/china.ts:55–76 与 src/tools/china.ts:133 的 2–5 字符约束不一致，learned_skills 也共用此限制。统一可列出和可输入的代码范围。未证实线上返回此代码。 |
| C3 | CN user_info 的 currentCourseId 含内嵌 ESC 颜色控制序列，Markdown 保留原始 ESC。 | src/views/china.ts:15–17、45 直接调用 bullet，src/views/view.ts 的 bullet 不清理控制符。终端显示可能受影响，未证明第三方可以控制该字段。建议同课程标题一样应用 plainText。 |
| G3 | Global user_info 首次 GET 已开始时取消 MCP，模拟 503 且 Retry-After 为 0，仍计 3 GET。另测延迟成功，取消后信号未中止，第二次读取命中缓存。CN health 同条件仅 1 GET 且信号中止。 | Global 普通读取未传 MCP signal，src/client/duolingo.ts:665–675 只设超时。需取消后停止重试时，应贯通调用信号和退避。切课另有 PATCH 前检查，未发现取消后写入证据。 |
| G4 | Global language_voices 的会话 POST 返回 429，连续两次都显示 No voices found，只有一次 POST。 | src/client/duolingo.ts:351–364、411–425 把限流折成 null 再缓存为空。建议保留限流错误且不缓存失败。此处没有自动重试 POST。 |

G3、G4 的主要行为也见于上游。C1–C3 属于新增 CN 路径。SDK 参数校验错误发生在 handler 之前，C2 中没有 structuredContent.code。调用方应先看 isError，错误码按可选字段处理。

## 隔离、频率与使用边界

- **选区和凭据。** src/cli/config-file.ts 以文件描述符检查普通文件、POSIX 所有者和组／其他权限，拒绝末端符号链接。已有有效配置只接受同区完整环境覆盖。无文件且未指定区域时仍默认 Global，SDK 构造器省略区域也默认 Global。仅靠 JWT 无法识别签发区。src/client/duolingo.ts:698–725 只防当前单例相同 JWT 直接跨区复用，重启、reset 或独立实例没有历史绑定。工具注册在建服时选区，客户端从环境取值，不应在共享进程中动态切换账户。
- **传输与隐私。** 两区固定 HTTPS 主机、禁止跟随跳转。CN 明确关闭 Axios 代理，Global 未显式禁用代理，部署需核对受信代理环境。CN 从合成 JWT 的正安全整数 sub 选路径，不做本地签名认证，每次核对返回 ID 和大小写不敏感的用户名。Zod 输出剔除额外字段，11 工具合成回复均未带出额外 PRIVATE 字段。合法 JSON 仍可含数字 ID、用户名、学习时间与余额，避免记录完整结果。错误脱敏不能代替日志访问控制。
- **只读范围。** src/mcp.ts 与 src/tools/china.ts 只注册 11 个 CN 读工具，严格参数对象，拒绝其他账号。另用编译 CLI 和离线预加载脚本验证 switch-course、voices、audio-url、friends、settings、shop、streak-goal、leaderboard、language、topics、known-words，均退出 1、提示 unsupported、0 请求。Global 保留 21 个工具，只有 switch_course 标记可写。语音发现及路径词汇查询还会 POST，不能把 Global 读标记理解为仅 GET，无法离线断言服务端会话副作用。
- **频率和取消。** CN 同一实例并发调用全部 11 工具，延迟响应使请求重叠，实测 7 GET，串行 11 GET。课程三项、技能两项、XP 两项分别共享在途读取。无完成缓存、跨调用冷却或全局限速。两次独立 429 调用共 2 GET。src/client/retry.ts 对指定 5xx 和部分无响应错误最多尝试 3 次，合法 Retry-After 超过 5 秒即停止，ERR_CANCELED 不重试。10 秒是单次尝试限制。仓内单测覆盖取消一个订阅者、最后一人取消以及退避中取消。
- **使用场景。** CN 可查本人课程、分课程 XP、当前课程技能及连续天数。技能保留分组和 null，已学仅取 finishedLevels 大于零。按 UTC+8 展示 XP 样本，重复行计入，未来行排除，缺日未知，xp_today 为 null。适合回答“样本里看到多少”，无法判断完整达标、漏学、掌握度或词汇量。非当前课程技能、他人资料、社交、切课与语音缺失均属支持边界。
- **兼容和测试。** 旧 Global 两键配置文件须补 region，纯环境两键仍可用。与基线相比禁止跳转、停止 429 重试、拒绝过长等待均为有意变化。仓内测试对 CN 异常、并发和 CLI 覆盖较好，但分支覆盖率没有揭示上表的跨调用及跨工具问题。Python 冒烟独立于 Vitest，未在所查 test.yml 中发现直接调用。建议优先补 G1/G2 回归和 C1 错误码矩阵。

## 限制与复现

未使用真实账户、凭据存储、环境密钥、网络端点、登录、插件或已部署运行时。未验证实际服务响应分布、线上限流阈值、JWT 有效性、真实网络中断、Windows 权限或宿主插件配置。基线只作 Git 源码对照，未另跑旧版。未改源码、提交或推送。

<details>
<summary>独立探针与离线复现步骤（断言记录本次观察到的行为，修复后应更新）</summary>

从有现成依赖的候选工作树根目录执行。将下方 JS 保存为临时目录内的 check.mjs。脚本以本地替身接管 Axios，所有用户名和令牌均为虚构。取消探针依赖短定时器，繁忙机器可加长观察窗口。

```sh
D=$(mktemp -d)
mkdir "$D/home"
cp -a package.json tsconfig.json vitest.config.ts node_modules src tests "$D/"
cd "$D" || exit 1
echo "require('node:net').Socket.prototype.connect=function(){throw Error('offline only')};" > guard.cjs
offline_node() { env -i PATH=/usr/bin:/bin HOME="$D/home" TZ=UTC NODE_OPTIONS="--require=$D/guard.cjs" node "$@"; }
offline_node node_modules/typescript/bin/tsc --outDir dist
offline_node node_modules/vitest/vitest.mjs run tests/client tests/cli tests/tools tests/views tests/package tests/server --coverage
env -i PATH=/usr/bin:/bin HOME="$D/home" python3 tests/server/cn-smoke.py
offline_node check.mjs
```

```js
import assert from 'node:assert/strict';
import axios from 'axios';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from './dist/mcp.js';
import { resetClient } from './dist/index.js';
const create = axios.create.bind(axios),
  log = [];
let answer;
axios.create = (opts) =>
  create({
    ...opts,
    adapter: async (c) => {
      log.push(c);
      await new Promise((r) => setTimeout(r, 12));
      const data = answer(c);
      return { config: c, data, status: 200, statusText: 'OK', headers: {} };
    },
  });
function setup(region) {
  resetClient();
  Object.assign(process.env, {
    DUOLINGO_REGION: region,
    DUOLINGO_USERNAME: 'demo',
    DUOLINGO_JWT: region === 'cn' ? 'a.eyJzdWIiOjQyfQ.b' : 'synthetic-global',
  });
  log.length = 0;
}
async function connect() {
  const s = createServer(),
    client = new Client({ name: 'offline', version: '1' }),
    [a, b] = InMemoryTransport.createLinkedPair();
  await s.connect(a);
  await client.connect(b);
  return client;
}
let client;
const call = (key, args = {}, signal) =>
  client.callTool(
    { name: 'duolingo_get_' + key, arguments: { response_format: 'json', ...args } },
    undefined,
    { signal },
  );
const body = (r) => r.content[0].text;
const id = { id: 42, username: 'demo' },
  row = { id: 'en', learningLanguage: 'en', xp: 1 };
const fixture = {
  ...id,
  totalXp: 5,
  secret: 'PRIVATE',
  courses: [row],
  streak: 1,
  xpGoal: 1,
  xpGains: [],
  health: { hearts: 3, maxHearts: 5 },
  gems: 1,
  lingots: 1,
  currentCourse: { learningLanguage: 'en', fromLanguage: 'zh', skills: [] },
};
setup('cn');
client = await connect();
answer = () => fixture;
const batch = (await client.listTools()).tools.map(
  (t) => () =>
    call(t.name.slice(13), t.inputSchema.properties.language_abbr ? { language_abbr: 'en' } : {}),
);
assert.equal(batch.length, 11);
let all = await Promise.all(batch.map((f) => f()));
assert(all.every((r) => !r.isError && !JSON.stringify(r).includes('PRIVATE')));
assert.equal(log.length, 7);
assert(
  log.every(
    (c) =>
      c.method === 'get' &&
      c.proxy === false &&
      c.maxRedirects === 0 &&
      new URL(c.url).hostname === 'www.duolingo.cn',
  ),
);
log.length = 0;
for (const f of batch) await f();
assert.equal(log.length, 11);
console.log('batch parallel 7 serial 11');
for (const [data, code] of [
  [{ blockScript: 'PRIVATE' }, 'IDENTITY'],
  [{ ...id, blockScript: 'PRIVATE' }, 'CHALLENGE'],
]) {
  answer = () => data;
  const r = await call('health');
  assert.equal(r.structuredContent.code, code);
  assert(!JSON.stringify(r).includes('PRIVATE'));
  console.log(code, body(r));
}
function fail(status, data) {
  throw Object.assign(Error('PRIVATE'), {
    isAxiosError: true,
    response: { status, data, headers: { 'retry-after': '0' } },
  });
}
answer = () => fail(403, { blockScript: 'PRIVATE' });
const cap = await call('health');
console.log(cap.structuredContent, body(cap));
assert.equal(cap.structuredContent.code, 'REQUEST');
answer = () => ({ ...id, courses: [{ ...row, learningLanguage: 'zh-Hans' }] });
const code = JSON.parse(body(await call('languages')))[0].abbreviation;
const before = log.length;
const r = await call('language_progress', { language_abbr: code });
assert(r.isError);
assert.equal(log.length, before);
console.log(code, r.structuredContent, body(r).slice(0, 160));
answer = () => ({ ...id, currentCourseId: 'a\u001b[31mb' });
assert(body(await call('user_info', { response_format: 'markdown' })).includes('\x1b'));
console.log('raw ESC in markdown');
log.length = 0;
answer = () => fail(429, {});
for (let i = 0; i < 2; i++)
  assert.equal((await call('health')).structuredContent.code, 'RATE_LIMIT');
assert.equal(log.length, 2);
await client.close();
setup('global');
client = await connect();
answer = () => '<html>PRIVATE</html>';
for (let i = 0; i < 2; i++) {
  const x = await call('user_info');
  assert(!x.isError);
  assert.equal(body(x), '{}');
}
assert.equal(log.length, 1);
console.log('global HTML twice: {} {} requests', log.length);
setup('global');
const today = Date.UTC(2026, 11, 30) / 1000;
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...a) {
    super(...(a.length ? a : [today * 1000 + 3600000]));
  }
  static now() {
    return today * 1000 + 3600000;
  }
};
answer = (c) =>
  c.url.includes('xpGoal')
    ? {
        xpGoal: 5,
        streakData: { updatedTimestamp: today - 100 },
        xpGains: [
          { time: today - 10, xp: 9 },
          { time: today + 60, xp: 2 },
        ],
      }
    : id;
let xp = JSON.parse(body(await call('daily_xp_progress')));
console.log('global xp', xp);
assert.equal(xp.xp_today, 11);
setup('global');
answer = (c) => (c.method === 'post' ? fail(429, {}) : id);
for (let i = 0; i < 2; i++)
  assert.match(body(await call('language_voices', { language_abbr: 'en' })), /No voices found/);
assert.equal(log.filter((c) => c.method === 'post').length, 1);
setup('global');
answer = () => id;
const ctl = new AbortController();
const p = call('user_info', {}, ctl.signal).catch(() => {});
await new Promise((r) => setImmediate(r));
assert.equal(log.length, 1);
ctl.abort();
await p;
await new Promise((r) => setTimeout(r, 30));
assert(!log[0].signal.aborted);
await call('user_info');
assert.equal(log.length, 1);
console.log('global cancelled GET still cached');
await client.close();
setup('global');
client = await connect();
answer = () => fail(503, {});
const c = new AbortController();
const pending = call('user_info', {}, c.signal).catch(() => {});
await new Promise((r) => setImmediate(r));
assert.equal(log.length, 1);
c.abort();
await pending;
await new Promise((r) => setTimeout(r, 150));
console.log('global cancelled calls incl retries', log.length);
assert.equal(log.length, 3);
await client.close();
setup('cn');
client = await connect();
answer = () => fail(503, {});
const x = new AbortController();
const q = call('health', {}, x.signal).catch(() => {});
await new Promise((r) => setImmediate(r));
assert.equal(log.length, 1);
x.abort();
await q;
await new Promise((r) => setTimeout(r, 150));
assert.equal(log.length, 1);
assert(log[0].signal.aborted);
console.log('CN cancelled calls', log.length);
await client.close();

```

</details>
