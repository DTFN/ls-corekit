# dev 分支开发、合并 main 后按 Conventional Commits 自动升版发布

团队约定日常开发在 `dev` 分支进行（只跑 CI 检查，不发 npm），合并到 `main` 时才触发发布，并且希望版本号像 `semantic-release` 一样根据 `feat`、`fix` 等提交类型自动更新，不需要开发者手写 changeset 或二次合并版本 PR。由于官方 `semantic-release` 不支持多包 monorepo 只给改动子包发版，因此保留 Changesets 作为版本计算、各包 CHANGELOG 生成与子集发布的引擎，由脚本 `scripts/version-from-commits.mjs` 在 CI 中根据上次 `chore(release)` 以来的 commit 自动生成 changeset、执行版本 bump、回写 `main` 并只发布变动的子包。

**Considered Options**:
- 继续使用 Changesets 默认机器人 Version PR：版本可控，但多一步手动合并 Version PR，且仍要求手写 changeset，不符合「合并 main 即自动按 commit 升版」的要求。
- 每个子包独立跑 `semantic-release`：单包模式成熟，但 tag、GitHub Release 与 CHANGELOG 会在同一仓库多包间互相冲突，官方不支持 monorepo。

**Consequences**:
- commit message 遵循 Conventional Commits（`feat` → minor，`fix`/`perf`/`revert` → patch，`!` 或 `BREAKING CHANGE` → major，其余类型不发版）；带包 scope（如 `feat(api): xxx`）优先定位对应子包，否则按 commit 改动文件所在 `packages/<模块>` 归属。
- CI 使用 `secrets.G_TOKEN`（PAT）执行 checkout 与 git push，以将版本号与 CHANGELOG 提交（`chore(release): ... [skip ci]`）推回 `main` 并推送 tags；该 Token 对应账号需具备向 `main` 直推的权限。
- 各子包版本完全独立管理（无壳包层）：每次只给被 commit 命中的子包升版并单独发布，其余子包版本号保持不变。
- 状态更新（ADR-0005）：现只发布 `@lingshugroup/corekit-api` 与 `@lingshugroup/corekit-monitor` 两个包。scope 写 `api` / `monitor` 优先定位对应包，写 `all` / `corekit` 或不写 scope 时按改动文件所在 `packages/api/`、`packages/monitor/` 分别归属，各包版本独立。
