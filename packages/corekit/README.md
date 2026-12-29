# @lingshugroup/corekit

`@lingshugroup` 前端基础能力聚合壳包，通过 `exports` 子路径转发到各独立版本子包（自身不包含业务实现代码）。

## 安装与导入

```bash
pnpm add @lingshugroup/corekit
```

```ts
import Request, { createHttpClient } from '@lingshugroup/corekit/api'
import { initMonitor, createApiErrorReporter } from '@lingshugroup/corekit/monitor'
```

也可以按需直接安装具体子包（导入路径写作 `@lingshugroup/corekit-api`、`@lingshugroup/corekit-monitor`）。

## 单独升级某个子包

壳包对子包的依赖范围为 `^x.y.z`，子包在兼容范围内发新版时壳包不重新发布。业务侧执行：

```bash
pnpm update @lingshugroup/corekit-api
```

即可只升级 `api` 子包。
