# ls-corekit

前端基础能力库（TypeScript，纯 ESM，pnpm monorepo）。npm 上发布**两个**独立包：`@lingshugroup/corekit-api` 与 `@lingshugroup/corekit-monitor`，可按需分别安装、独立升版。

## 目录与包结构

```text
ls-corekit/
├── packages/
│   ├── api/            # @lingshugroup/corekit-api（Axios 请求封装）
│   └── monitor/        # @lingshugroup/corekit-monitor（监控封装）
├── scripts/
└── docs/
```

| 目录 | 发布包名 | 能力 |
| --- | --- | --- |
| `packages/api` | `@lingshugroup/corekit-api` | 请求封装（防重、并发池、错误回调、下载、`createHttpClient`） |
| `packages/monitor` | `@lingshugroup/corekit-monitor` | 监控封装与接口错误脱敏上报（基于 `@sentry/vue`，兼容 Sentry 协议服务） |

> **为什么不是 `@lingshugroup/corekit/api`？**
> npm 包名只允许 `@scope/name` 一层斜杠，`@lingshugroup/corekit/api` 不是合法包名，`pnpm add @lingshugroup/corekit/api` 会被解析为本地目录 `file:@lingshugroup/corekit/api`。因此需要「两个包、可单独安装」时，包名为 `@lingshugroup/corekit-api` 和 `@lingshugroup/corekit-monitor`。

## 业务侧安装与导入

按需单独安装：

```bash
pnpm add @lingshugroup/corekit-api
pnpm add @lingshugroup/corekit-monitor
```

```ts
import Request, { createHttpClient } from '@lingshugroup/corekit-api'
import { initMonitor, createApiErrorReporter } from '@lingshugroup/corekit-monitor'
```

两个包互不依赖，第三方依赖各自声明在对应包的 `dependencies` 中，随包自动安装。完整配置参数表与 API 说明见 `packages/api/README.md` 与 `packages/monitor/README.md`。

业务错误与下载 JSON 错误统一 reject 为带 `code`、`message` 的 `Error` 对象；HTTP/网络错误 reject 原始 AxiosError。业务码文案通过 `statusMsg` 注入，核心包不内置任何业务码。

### 组合接入示例

库不依赖任何 UI 框架，所有提示与跳转由调用方通过回调注入：

```ts
import { createHttpClient, resolveBaseUrl } from '@lingshugroup/corekit-api'
import { createApiErrorReporter, initMonitor } from '@lingshugroup/corekit-monitor'

initMonitor({
  dsn: '<your-sentry-dsn>',
  enabled: true,
  environment: 'production',
  tracesSampleRate: 0.1,
})

const http = createHttpClient({
  baseURL: resolveBaseUrl('/api', 'https://api.example.com', '[["/api", "http://127.0.0.1:8080"]]'),
  getToken: () => localStorage.getItem('token') || undefined,
  statusMsg: {
    601: '请先登录',
    5002: '登录失效，请重新登录',
  },
  loginExpiredCodes: [401, 601, 5002],
  onMessage: (msg, code) => console.warn(`请求错误(${code}): ${msg}`),
  onLoginExpired: () => window.location.assign('/login'),
  onNoPermission: () => console.warn('无权限'),
  onApiError: createApiErrorReporter(),
})

export const { get, post, put, del, getDown, postDown, getDownFile, postDownFile } = http
export default http.axios
```

## 本地开发

> 环境与源说明：
> - 项目 `.npmrc` 的 `registry` 设为 `https://registry.npmmirror.com/`，让本机安装依赖走国内镜像（避免直连官方源出现 `UND_ERR_DESTROYED` 断连）；CI 安装与发布已通过环境变量 / `publishConfig.registry` 统一指定官方源 `https://registry.npmjs.org`。
> - pnpm 11 不再读取 `package.json` 中的 `pnpm.onlyBuiltDependencies`；`esbuild` 安装脚本的执行权限在 `pnpm-workspace.yaml` 的 `allowBuilds: { esbuild: true }` 中配置。

```bash
pnpm install
pnpm build       # 构建 packages/api、packages/monitor 各自的 dist
pnpm typecheck   # 类型检查
pnpm test        # 运行 Vitest 单元测试
pnpm lint        # ESLint 检查
pnpm pack:test   # 构建并打包测试 tarball 到根目录 dist/（已被 .gitignore 忽略）
```

## 分支与发布流程（dev 开发，合并 main 自动升版发布）

### 分支职责
- **`dev`**：日常开发集成分支。提交到 `dev`（或向 `dev`/`main` 提 PR）只跑 `CI` 检查（构建、类型检查、单测），**不发 npm**。
- **`main`**：发布分支。push / 合并到 `main` 触发 `Release` 工作流，按提交类型自动升版并**只发布版本有变化的包**。

### 自动升版规则（Conventional Commits）

脚本 `scripts/version-from-commits.mjs` 自动分析上一次 `chore(release)` 之后的非 merge 提交，**无需手写 changeset、无需合并版本 PR**：

| Commit 类型示例 | 版本变化 |
| --- | --- |
| `feat(api): ...` / `feat(monitor): ...` / `feat: ...` | 对应包 `minor` |
| `fix(api): ...` / `fix(monitor): ...` / `perf:` / `revert:` | 对应包 `patch` |
| `feat(api)!: ...` 或 body 含 `BREAKING CHANGE:` | 对应包 `major` |
| `docs:` / `chore:` / `style:` / `refactor:` / `test:` / `ci:` | 不变，不发版 |

- scope 写 `api` / `corekit-api` 只作用于 `@lingshugroup/corekit-api`，写 `monitor` / `corekit-monitor` 只作用于 `@lingshugroup/corekit-monitor`；scope 写 `all` / `corekit` 或不写 scope 时，按改动文件所在 `packages/api/`、`packages/monitor/` 分别归属，只改根 README / CI / `scripts/` 不发版。
- 两个包版本完全独立，改动哪个包就只升哪个包的版本并只发布该包；Changesets 负责版本计算、CHANGELOG 生成与 tag。

### CI 自动执行顺序（合并到 `main` 后）
1. 生成 changeset → `changeset version` 更新变动包的版本与 `CHANGELOG.md` → 以 `chore(release): ... [skip ci]` 自动 push 回 `main`。
2. 构建与运行单测。
3. 通过 **OIDC Trusted Publishing** 免 Token 执行 `pnpm -r publish --access public --tag latest --provenance --no-git-checks` → `pnpm changeset tag` 并推送标签。

### GitHub Secrets
只需在 `DTFN/ls-corekit` → **Settings → Secrets and variables → Actions** 配置 **`G_TOKEN`**（有本仓库写权限的 GitHub PAT，用于回写版本号 commit 与 tags；若 `main` 有分支保护需允许该账号直推）。**不需要 `NPM_TOKEN`**（如已添加请删除）。

## 首次启用 OIDC 可信发布（一次性准备，之后永久自动）

**日常发版不需要任何人登录 npm，也不需要 `NPM_TOKEN`。** 只有绑定 Trusted Publisher 时需要一次人工准备（npm 规定包必须先在 registry 上存在）。

若此前已为两个包绑定过 Trusted Publisher 则无需重复操作；否则运行一键脚本（`scripts/bootstrap-oidc.mjs`）：

```bash
npm login --registry=https://registry.npmjs.org/
pnpm bootstrap:oidc
```

脚本会：检查并升级本机 `npm` CLI（≥ 11.21）；构建两个包；若 npm 上没有同版本则用 `pnpm publish` 分别首发；用 `npm trust github <包名> --repo=DTFN/ls-corekit --file=release.yml --allow-publish --yes` 为两个包分别绑定 OIDC（途中按提示完成 2FA）；最后确保 `.changeset/activate-oidc.md` 存在。

也可在网页核对：每个包的 npm **Settings → Trusted Publisher** 应为 GitHub Actions：`DTFN` / `ls-corekit` / `release.yml` / Environment 留空 / 勾选 `npm publish`。

之后把改动提交并合并到 `main`（当前仓库已备好 `.changeset/activate-oidc.md`，会把两个包升到 `0.1.0`）：

```bash
git add -A
git commit -m "chore(release): 只发布 api 与 monitor 两个独立包并启用 OIDC 自动发版"
git push origin HEAD:main
```

跑通这一次后，以后只需在 `dev` 开发并合并到 `main` 即可全自动发版。

## 后续扩展新模块

在 `packages/` 下新建包目录（独立 `package.json`、`tsup.config.ts` 与依赖），并在 `.github/workflows/release.yml` 对应的 OIDC Trusted Publisher 中为新包绑定一次 `DTFN/ls-corekit` / `release.yml`。`pnpm -r build` / `pnpm -r publish` 会自动覆盖新包。
