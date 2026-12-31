---
status: superseded by ADR-0005
---

# 单包多子路径入口（已回退）

> 状态更新：本决策已被 ADR-0005 取代。曾改为只发布一个 `@lingshugroup/corekit` 并通过 `./api`、`./monitor` 导入；业务方确认实际诉求是「两个包、可以单独安装」，故回退为两个独立包 `@lingshugroup/corekit-api` 与 `@lingshugroup/corekit-monitor`。

npm 包名只允许 `@scope/name` 一层斜杠，`pnpm add @lingshugroup/corekit/api` 会被解析为本地目录 `file:@lingshugroup/corekit/api`，无法安装远程包；单包多入口虽能保留 `@lingshugroup/corekit/api` 导入路径，但只能一次安装一个包，不满足单独安装与独立升版要求。
