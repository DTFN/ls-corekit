# ls-corekit

零数科技前端基础能力库（TypeScript，纯 ESM），发布在公司 npm 组织 `@lingshugroup` 下。

## 包结构

采用「独立子包 + 转发壳包」结构：子包各自独立版本、独立发布；壳包负责承接带斜杠的子路径导入。

| 包名 | 目录 | 作用 | 业务侧导入示例 |
| --- | --- | --- | --- |
| `@lingshugroup/corekit-api` | `packages/api` | Axios 请求封装（防重、并发池、错误分类回调、文件下载） | `import Request from '@lingshugroup/corekit-api'` |
| `@lingshugroup/corekit-monitor` | `packages/monitor` | 基于 `@sentry/browser` 的监控封装与接口错误上报适配 | `import { initMonitor } from '@lingshugroup/corekit-monitor'` |
| `@lingshugroup/corekit` | `packages/corekit` | 聚合壳包，仅转发子包能力 | `import Request from '@lingshugroup/corekit/api'` |

> **安装名与导入路径的区别**：npm 包名只允许 `@scope/name` 一层斜杠。`pnpm add @lingshugroup/corekit/api` 会被 npm 当作本地磁盘目录而报错。
> - 安装包名写：`@lingshugroup/corekit` 或 `@lingshugroup/corekit-api`。
> - 代码 import 路径可写：`@lingshugroup/corekit/api`、`@lingshugroup/corekit/monitor`。

## 快速使用

### 方式一：安装聚合壳包（子路径导入）

```bash
pnpm add @lingshugroup/corekit
```

```ts
import Request from '@lingshugroup/corekit/api'
import { createApiErrorReporter, initMonitor } from '@lingshugroup/corekit/monitor'
```

### 方式二：按需安装独立子包

```bash
pnpm add @lingshugroup/corekit-api @lingshugroup/corekit-monitor
```

```ts
import Request from '@lingshugroup/corekit-api'
import { createApiErrorReporter, initMonitor } from '@lingshugroup/corekit/monitor'
```

### 推荐：使用 `createHttpClient`（整合 YLHM 三端公共请求模式）

`createHttpClient` 已将 `YLHM/web` 中 admin / school / h5 三端 `src/apis/request.ts` 重复的样板逻辑收进包内：
- 自动提供保留泛型签名的 `get / post / put / del / getDown / postDown / getDownFile / postDownFile`（可直接解构导出，无需手写 8 行 `.bind`）。
- `loginExpiredCodes`（默认 `[401]`）与 `noPermissionCodes`（默认 `[403]`）默认静默，不触发 `onMessage`，分别进入 `onLoginExpired` / `onNoPermission`；其余错误进入 `onMessage`。
- `rawResponseUrls` 替代原 `otherApi` 数组，白名单接口直接返回完整响应信封；自定义登录失效码无需手写进 `statusMsg` 也会触发对应回调。
- `downloadErrorCodes` 默认取「登录失效码 + 无权限码」合集，与原 `downloadFileErrorCodes` 行为一致。
- `resolveBaseUrl(path, baseUrl, proxyConfig)` 为纯函数版的 `getApiBaseUrl`（不依赖 `import.meta.env`）。

库本身不依赖 Vue、Element Plus 或 Vant，所有 UI 提示与跳转由业务回调注入。

#### 示例：原 PC 端（admin / school，Element Plus）改造对照

改造前每个 `request.ts` 约 76~85 行，改造后仅需声明差异项：

```ts
import { createHttpClient, resolveBaseUrl } from '@lingshugroup/corekit/api'
import { createApiErrorReporter, initMonitor } from '@lingshugroup/corekit/monitor'
import { ElMessage } from 'element-plus'
import { userInfoStore } from '@/stores'
import { eventBus } from '@libs/plugins'

initMonitor({
  dsn: 'https://c062c21136cb4233bf4839f97c14e3ce@glitchtip.lingshu.net/1',
  enabled: ['pre', 'prod'].includes(import.meta.env.VITE_USER_NODE_ENV),
  tracesSampleRate: 0.1,
})

const loginUrl = import.meta.env.VITE_LOGIN_URL

const http = createHttpClient({
  baseURL: resolveBaseUrl('/api', import.meta.env.VITE_API_URL, import.meta.env.VITE_PROXY),
  getToken: () => (userInfoStore() as any)?.userInfoGetters?.token,
  // 业务特有的特殊返回接口（此处以 school 为例，按需替换列表）
  rawResponseUrls: [
    '/api/v1/student-management/excel-import',
    '/api/v1/student-management/batch-assign-class',
  ],
  onMessage: (msg, code) => {
    ElMessage({ message: msg || `请求错误(${code})`, type: 'error', grouping: true })
  },
  onLoginExpired: (msg) => {
    userInfoStore().clearUserInfoAction()
    if (msg) ElMessage.error(msg)
    setTimeout(() => window.location.replace(loginUrl), 1000)
  },
  onNoPermission: () => {
    eventBus.emit('noPermission', true)
  },
  onApiError: createApiErrorReporter(), // 统一接口错误脱敏并上报 GlitchTip
})

export const { get, post, put, del, getDown, postDown, getDownFile, postDownFile } = http
export default http.axios
```

业务 `apis/interface/*.ts` 中的 `import { get, post } from '@/apis/request'` 以及 `get<Detail>(...)` 泛型调用**无需任何改动**。

## 本地开发

```bash
pnpm install
pnpm build       # 按拓扑顺序构建所有子包与壳包
pnpm typecheck   # 类型检查（壳包类型解析依赖子包先完成 build）
pnpm test        # 运行各子包 Vitest 单元测试
pnpm lint        # ESLint 检查
```

## 发布流程（Changesets + GitHub Actions）

1. 修改某个子包代码后，在仓库根目录执行 `pnpm changeset`，选择改动的包与版本级别（patch / minor / major），填写变更说明并随代码提交 PR。
2. PR 合并到 `main` 后，`Release` 工作流会通过 `changesets/action` 自动创建（或更新）一个 **Version Packages PR**，集中展示各包新版本号和 CHANGELOG。
3. 审核并合并该 Version Packages PR 后，CI 会自动执行构建，并且**只 publish 版本发生变化的包**到 `https://registry.npmjs.org`。

### 为什么改子包不会连累壳包重发？

壳包对子包的依赖写作 `workspace:^`（发布时转换为 `^1.0.0` 范围），Changesets 配置了 `bumpVersionsWithWorkspaceProtocolOnly: true`。只要子包新版本仍在壳包的 semver 范围内（如 `1.0.0` → `1.0.1`），Changesets 就只发布该子包，不修改也不重发壳包。

业务方更新方式：
- 只装了子包的项目：`pnpm update @lingshugroup/corekit-api`。
- 装了壳包 `@lingshugroup/corekit` 的项目：同样执行 `pnpm update @lingshugroup/corekit-api`，即可只把 `node_modules` 里的 `api` 子包升级到 `^1.0.0` 范围内的最新版。

### CI 前置条件

在 GitHub 仓库 `DTFN/ls-corekit` 的 **Settings → Secrets and variables → Actions** 中配置：
- `NPM_TOKEN`：对 `@lingshugroup` 组织拥有 publish 权限的 npm Token（用于认证 `https://registry.npmjs.org` 发布）。

`GITHUB_TOKEN` 由 Actions 自动提供，工作流已声明 `contents: write` 与 `pull-requests: write` 权限。

## 后续扩展新模块

在 `packages/` 下按 `api` / `monitor` 的相同结构新增子包（包名采用 `@lingshugroup/corekit-<模块>`），并在壳包 `package.json` 的 `dependencies` 与 `exports`、以及 `src/<模块>/index.ts` 中补充转发即可。
