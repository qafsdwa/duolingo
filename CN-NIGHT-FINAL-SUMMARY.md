# Duolingo CN 完整迁移阶段交付 · 2026-12-30

**中国区 11 个真实可用只读工具。独立离线、实际账号隔离 MCP 均通过。已切换专用私有运行实例，旧版可回滚；截至 08:06 CST，ChatGPT 已发现全部 11 个工具，原 7 个及新增 4 个均已实际调用验证通过。**

| 功能 | China CN | 说明 |
|---|---|---|
| 本人资料、课程、语言、分课程 XP、连续记录、今日 XP 样本、心数 | 7/7 真实 MCP、7/7 ChatGPT | 今日真实 XP 总额未知，不以空样本冒充零 |
| 当前课程技能、已完成等级的技能 | 2/2 真实 MCP、2/2 ChatGPT | 计数可为 null，不能解释为语言掌握度 |
| 学习日历、宝石/lingots | 2/2 真实 MCP、2/2 ChatGPT | 历史 XP 只表示返回样本，缺日未知；余额不是购物能力 |
| 已学/近期词汇、路径、Section/Unit、主题/语法、TTS、社交/榜单、商店细节及精确 FSRS 导出 | 未验证/不支持 | 已完成接口研究，未取得足以证明语义和只读副作用的证据；不调用未经确认的 POST，不伪造功能 |
| Global | 原 21 项保留 | 修复日期、异常资料缓存、取消及语音限流等已证上游问题；仍有写操作，不能宣称 GET-only |

- Fork 分支 `feat/cn-full-api`，源码 `f0fc2c7ced27245985c4fa9f5c076841a2645226`，此前稳定 `318fbff`，main 保持 `3ad6bd1`。未合并 main，未发布 npm/Docker。
- API 研究映射：21 个上游工具、SDK/CLI/HTTP；真实 GET 证据与受限项见 `docs/research/CN-API-COMPATIBILITY.md`。用户本人账号授权只读，没有执行做题、切课、消费宝石或真实写操作；遇挑战或限流停止。
- 最终独立测试：401/401，12 文件，四项汇总覆盖率 100%，7/7 MCP/CLI 冒烟，编译/类型/lint/格式 PASS；68/68 独立 C/G 检查（UTC/Asia Shanghai），27/27 区域配置检查，21 拒绝样本 0 网络请求。额外 lint TS16 个既有诊断不变，未宣称通过。
- 实测：候选 11/11 独立低频真实 stdio 语义检查；专用私有运行时 ready，原版/配置/回滚保留；05:28 原 7/7 ChatGPT 真实调用；08:06 新目录 11 项，新增 4/4 低频真实语义校验通过，累计 11/11。
- 安全：CN 固定域 GET only、无跨区重定向、无代理、响应校验、凭据配置原子拒绝混合区域/不安全文件、挑战类型明确，不保存敏感原始响应、不公开端口。
- 本轮没有新增付费资源或改变其他现有服务。ChatGPT 工具发现刷新后已完成新增四项端到端验收；对于词汇/路径/TTS 等，等待正常使用网页期间获得可信、只读接口证据。

## 报告导航

- API 矩阵 `docs/research/CN-API-COMPATIBILITY.md`
- 迁移 `CN-MIGRATION-REPORT.md`
- 安全独审 `CN-SECURITY-REVIEW.md`、`CN-FINAL-BLIND-REVIEW.md`
- 验收 `CN-ACCEPTANCE-REPORT.md`、`CN-FINAL-RECHECK.md`
- 使用体验 `CN-UX-REPORT.md`、`CN-UX-RECHECK.md`
- 最终整改 `CN-FINAL-REMEDIATION.md`
