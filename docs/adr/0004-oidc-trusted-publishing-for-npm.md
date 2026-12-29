# npm 发布改用 OIDC Trusted Publishing 而非长期 NPM_TOKEN

npm 官方安全政策分阶段淘汰绕过 2FA 的 Granular Access Token：2027 年初将吊销这类 Token（包括读取与暂存权限），因此基于 `secrets.NPM_TOKEN` 的无人值守直接 `npm publish` 不再具备长期可行性。本仓库改用 npm **Trusted Publishing（OIDC）**：CI 通过 GitHub Actions 的 OIDC 身份直接与 npm 交换短期发布凭证，仓库内不存任何 npm 长期 Token，发布无需人工审批且自带 provenance（当前仓库 `DTFN/ls-corekit` 为公开仓库，满足 provenance 条件）。

**Considered Options**:
- 继续生成 `publish and stage` + bypass 2FA 的 Token：只能短期使用，2027 年 1 月起随时可能被强制吊销，需反复维护。
- `Read and write (stage only)` Token + `npm stage publish`：Token 长期有效，但每次发版必须由维护者手动执行 2FA 批准才上架，破坏「合并 main 即全自动发布」的约定。

**Consequences**:
- 包首次必须存在于 npm registry 上才能配置 Trusted Publisher，因此 2 个初始子包（corekit-api、corekit-monitor）需在本机 `npm login` 后以交互式 2FA 首发一次；之后在 npmjs.com 每个包的设置页绑定 `DTFN/ls-corekit` 与 `release.yml`，并勾选允许 `npm publish`（新建配置默认只允许 `npm stage publish`，且必须在 2 天内完成一次真实 OIDC 发布，否则配置过期）。
- CI 发布命令不使用 `changeset publish`（其内置 `npm whoami` 预检在无 token 纯 OIDC 下会失败），改用 `pnpm -r publish --access public --tag latest --provenance --no-git-checks`（只发布 registry 上不存在的版本、跳过 private 根包、重写 `workspace:` 依赖），随后用 `changeset tag` 创建并推送标签。
- 为避免空 `_authToken` 抢占 OIDC，移除 `actions/setup-node` 的 `registry-url` 配置与所有 `NODE_AUTH_TOKEN` / `NPM_TOKEN` 环境变量，并将 job `permissions` 声明 `id-token: write`、npm CLI 固定升级到 `11.21.0`。
- git 提交与 tag 回写仍使用 `secrets.G_TOKEN`（PAT）。
- 状态更新（ADR-0005）：只需为 `@lingshugroup/corekit-api`、`@lingshugroup/corekit-monitor` 两个包绑定 Trusted Publisher，发布命令为 `pnpm -r publish --access public --tag latest --provenance --no-git-checks`。
