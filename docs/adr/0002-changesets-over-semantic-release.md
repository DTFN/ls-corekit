---
status: superseded by ADR-0003
---

# 多包独立发版采用 Changesets 而非 semantic-release

> 状态更新：版本触发方式已由「Changesets Release PR 审核」调整为 ADR-0003 的「合并 main 后按 Conventional Commits 自动升版直发」，但版本计算与只发布变更子包的引擎仍使用 Changesets。

本仓库包含多个独立版本号的 npm 子包，要求每次只给有改动的子包计算版本、生成 CHANGELOG 并发布。公司既有组件库（如 `@lingshugroup/web-plus`）使用 `semantic-release`，它面向单包自动语义化发版，在多包 monorepo 的变更子集发布与内部依赖联动上支持薄弱；因此改用 Changesets 配合 GitHub Actions，通过 Release PR 预览并审核版本变更，合并后按依赖拓扑只发布发生变化的包。

**Considered Options**:
- `semantic-release` + CI 目录过滤：保留 push main 直发习惯，但缺少版本 PR 预览，跨包内部依赖联动升级需要额外脚本维护。
- 本地手动发版脚本：不依赖 CI Token，但依赖操作者本机 npm 登录权限与人工筛选，易漏发或顺序出错。

**Consequences**:
- 原方案要求贡献者运行 `pnpm changeset` 提交变更说明并合并机器人 Version PR（已被 ADR-0003 替代）。
- CI 发布到 `registry.npmjs.org` 依赖 GitHub 仓库 Secrets 中配置具备 `@lingshugroup` 组织发布权限的 `NPM_TOKEN`。
