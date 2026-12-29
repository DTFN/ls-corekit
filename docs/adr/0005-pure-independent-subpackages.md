---
status: accepted
---

# 移除转发壳包，只发布 api 与 monitor 两个独立子包

最终决策：npm 上只发布 `@lingshugroup/corekit-api` 与 `@lingshugroup/corekit-monitor` 两个包，均可单独安装、各自独立升版，不设 `@lingshugroup/corekit` 聚合包。

npm 包名只允许 `@scope/name` 一层斜杠，业务方要求「两个包、可以单独安装」时无法使用 `@lingshugroup/corekit/api` 这类三段式包名，因此放弃子路径导入写法，改用 `@lingshugroup/corekit-api`、`@lingshugroup/corekit-monitor` 作为包名与导入路径。

**Consequences**:
- `packages/api`、`packages/monitor` 各自配置 `exports`、`files: ["dist"]`、`tsup.config.ts` 与 `publishConfig`，版本和 CHANGELOG 独立维护，互不依赖。
- `scripts/version-from-commits.mjs` 按 commit scope（`api`/`monitor`/`all`）与改动文件所在目录分别计算两个包的 bump，只升版并发布命中的包。
- 首次 OIDC 配置需为两个包各绑定一次 Trusted Publisher；CI 用 `pnpm -r publish` 发布。
- 通用化边界：仅收请求核心与工具，业务 API 定义与各端装配逻辑留在业务项目；核心包不内置业务码，业务码文案由 `statusMsg` 注入，`createHttpClient` 自动把登录失效/无权限码纳入回调分发；对外文档与包描述保持框架与平台中性。
- 错误契约：业务错误与下载 JSON 错误统一 reject 为带 `code`/`message` 的 `Error`，HTTP/网络错误保留原始 AxiosError；主动取消跳过错误提示与上报；FormData/Blob 等不可序列化载荷不参与防重缓存。
