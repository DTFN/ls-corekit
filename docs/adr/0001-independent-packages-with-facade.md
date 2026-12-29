# 采用独立版本子包加转发壳包的发布结构

业务方要求代码导入路径为 `@lingshugroup/corekit/api`、`@lingshugroup/corekit/monitor`，同时要求改动某个子包时只发布并只更新该子包。npm 包名只允许 `@scope/name` 一层斜杠（经 `npm-package-arg` 实测，`@lingshugroup/corekit/api` 会被解析为本地目录 `file:@lingshugroup/corekit/api` 而非远程包名），因此将实体能力拆分为独立发布、独立版本号的子包（如 `@lingshugroup/corekit-api`），并由壳包 `@lingshugroup/corekit` 通过 `exports` 与纯转发文件承接子路径导入。

**Considered Options**:
- 纯单包 `@lingshugroup/corekit`：导入路径符合预期，但发布与升级只能整包进行，无法满足「只发布/只更新子包」。
- 只发独立子包不加壳包：子包独立发布最简单，但无法支持 `@lingshugroup/corekit/api` 这种带斜杠的导入路径。
- 使用新 scope（如 `@corekit/api`）：路径短且符合原始结构图，但需另建 npm Organization，且脱离公司既有的 `@lingshugroup` 命名空间。

**Consequences**:
- npm 上会多出一个不含业务实现的薄壳包；壳包与子包之间须用 `workspace:^` 声明依赖，配合 Changesets 配置确保壳包依赖范围仍能覆盖新版本时不连带升版重发。
- 消费方既可 `pnpm add @lingshugroup/corekit` 后使用子路径导入，也可直接安装 `@lingshugroup/corekit-api` 按需使用；前者要单独升级某个子包时执行 `pnpm update @lingshugroup/corekit-api`。
