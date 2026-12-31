---
status: superseded by ADR-0005
---

# 采用独立版本子包加转发壳包的发布结构

> 状态更新：本决策已被 ADR-0005 取代，最终只发布 `@lingshugroup/corekit-api`、`@lingshugroup/corekit-monitor` 两个独立包，不设壳包。

业务方曾要求代码导入路径为 `@lingshugroup/corekit/api`、`@lingshugroup/corekit/monitor`，同时要求改动某个子包时只发布并只更新该子包。npm 包名只允许 `@scope/name` 一层斜杠（经 `npm-package-arg` 实测，`@lingshugroup/corekit/api` 会被解析为本地目录 `file:@lingshugroup/corekit/api` 而非远程包名），因此当时将实体能力拆分为独立发布的子包，并由壳包 `@lingshugroup/corekit` 通过 `exports` 与纯转发文件承接子路径导入。
