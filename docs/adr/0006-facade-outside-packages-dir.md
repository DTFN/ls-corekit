---
status: superseded by ADR-0005
---

# 壳包保留但放在仓库根目录 corekit/，packages/ 只放业务子包

> 状态更新：本决策已被 ADR-0005 取代，壳包已移除，只保留 api、monitor 两个独立发布包。

业务方要求代码导入路径保持为 `@lingshugroup/corekit/api`、`@lingshugroup/corekit/monitor`，同时明确指出 `packages/` 下不应多出 `corekit` 目录（`packages/` 只放 api 和 monitor 业务模块）。由于 npm 包名只能有一层斜杠，支持子路径导入的前提是 npm 上存在 `@lingshugroup/corekit` 这个包名。因此保留该壳包，但将其目录放在仓库根目录 `corekit/` 并在 `pnpm-workspace.yaml` 单独声明，使 `packages/` 下干净地只包含 `api/` 与 `monitor/`。

**Consequences**:
- npm 上共发布 3 个包：业务子包 `@lingshugroup/corekit-api`（`packages/api`）、`@lingshugroup/corekit-monitor`（`packages/monitor`），以及纯转发壳包 `@lingshugroup/corekit`（根目录 `corekit/`）。业务方可 `pnpm add @lingshugroup/corekit` 后用子路径导入，也可按需单独安装子包。
- 各包版本独立：壳包 `dependencies` 对两个子包声明 `workspace:>=0.0.0`（本地强制链接源码且兼容初始 `0.0.0` 版本，发布时转为 `>=0.0.0` 永不越界），配合 `linkWorkspacePackages: true`；子包发新版只 bump 并发布子包，壳包版本不动，业务侧可执行 `pnpm update @lingshugroup/corekit-api` 单独更新子包。
- 版本脚本 `scripts/version-from-commits.mjs` 同时扫描 `packages/*` 与根目录 `corekit/`：commit scope 写 `api`/`monitor` 只作用于对应业务子包，写 `corekit` 才作用于壳包；文件归属按 `relDir`（`packages/api` 等或 `corekit`）前缀匹配。
- 根 `package.json` 的 `build` 脚本显式先构建两个实体子包再构建壳包，避免壳包类型声明依赖构建顺序产生不确定性；首次 OIDC 配置需为 3 个包各绑定一次 Trusted Publisher 并触发一次新版本发布完成验证。
