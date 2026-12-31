# @lingshugroup/corekit-monitor

## 功能说明

纯 TypeScript 前端监控封装，基于 `@sentry/vue`（兼容 Sentry 协议自建服务），配置方式与 Sentry Vue 官方 SDK 一致：

- 传入 Vue `app` 后自动接管 `app.config.errorHandler`，捕获组件渲染/生命周期错误；同时捕获未处理的 JS 运行时错误与 Promise rejection，不启用性能追踪与录屏
- 支持手动上报异常、消息与面包屑埋点（`trackEvent` 默认仅记录面包屑，避免刷爆监控平台）
- 内置接口错误上报适配器，可直接作为 `@lingshugroup/corekit-api` 的 `onApiError` 回调，携带请求/响应上下文
- 上报前自动对敏感字段脱敏，支持嵌套对象、数组及 JSON 字符串，防循环引用
- 提供初始化状态查询、用户与标签设置、队列刷新等辅助能力

## 安装

```bash
pnpm add @lingshugroup/corekit-monitor
# 或 npm install @lingshugroup/corekit-monitor
# 或 yarn add @lingshugroup/corekit-monitor
```

```ts
import { createApiErrorReporter, initMonitor } from '@lingshugroup/corekit-monitor'
```

`@sentry/vue`、`@sentry/browser`、`@sentry/core` 随包自动安装，无需再单独执行 `npm install --save @sentry/vue`；`vue` 由业务项目提供。仅提供 ESM。接口错误上报需搭配 `@lingshugroup/corekit-api`（独立安装，两包互不依赖）。

## 使用方式

### 1. 初始化监控

与 Sentry Vue 官方配置一致，在 `app.mount('#app')` 之前调用 `initMonitor`：

```ts
import { createApp } from 'vue'
import { createRouter } from 'vue-router'
import router from './router'
import { initMonitor } from '@lingshugroup/corekit-monitor'

const app = createApp({
  // ...
})

initMonitor({
  app,
  dsn: '<your-sentry-dsn>',
  environment: 'production',
})

app.use(router)
app.mount('#app')
```

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `app` | `VueOptions['app']` | 无 | Vue 3 App 实例（或 Vue 2 构造函数 / 数组），传入后自动捕获 Vue 组件错误；不传时仅按 browser SDK 工作 |
| `dsn` | `string` | **必填** | Sentry / 自建监控服务的 DSN |
| `enabled` | `boolean` | `true` | 为 `false` 时直接跳过 `Sentry.init` |
| `environment` | `string` | 无 | 环境标识，如 `development` / `staging` / `production` |
| `release` | `string` | 无 | 版本标识，用于 sourcemap 关联 |
| `tracesSampleRate` | `number` | `0.1` | 性能追踪采样率；需自行在 `sentryOptions` 中注册 tracing 集成 |
| `debug` | `boolean` | `false` | 输出 SDK 调试日志 |
| `ignoreErrors` | `Array<string \| RegExp>` | `[]` | 追加忽略的异常；会与内置 `DEFAULT_IGNORE_ERRORS` 合并 |
| `beforeSend` | `VueOptions['beforeSend']` | 无 | Sentry 原生发送前钩子 |
| `onInitError` | `(error: unknown) => void` | `console.error` | 初始化抛错时的回调 |
| `sentryOptions` | `Partial<VueOptions>` | `{}` | 其余 Sentry Vue 配置（`app`/`dsn`/`enabled`/`environment`/`release`/`tracesSampleRate`/`debug`/`ignoreErrors`/`beforeSend` 由上方字段覆盖） |

除表格列出的字段外，其余 `@sentry/vue` 原生配置（如 `attachProps`、`attachErrorHandler`、`integrations` 等）既可放在 `sentryOptions` 中，也可直接写在 `initMonitor` 顶层；同名时上方字段优先，其次 `sentryOptions`，最后顶层其余字段。

初始化成功后会设置 `rTime` 与默认 `error_type=page_load` 全局 tag（本地时间字符串与页面加载/运行时错误分类）并将内部初始化状态置为 `true`。Vue 组件错误由 `@sentry/vue` 自动捕获，无需手动设置 `app.config.errorHandler`。

### 2. 接口错误上报

```ts
import { createHttpClient } from '@lingshugroup/corekit-api'
import { createApiErrorReporter, initMonitor } from '@lingshugroup/corekit-monitor'

initMonitor({ dsn: '<your-sentry-dsn>' })

const http = createHttpClient({
  baseURL: '/api',
  onApiError: createApiErrorReporter(),
})
```

`createApiErrorReporter(options)` 返回 `(info: ApiErrorLike) => void`：

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `sensitiveKeys` | `string[]` | `[]` | 额外敏感字段名（不区分大小写），与内置 `DEFAULT_SENSITIVE_KEYS` 合并脱敏 |
| `sanitize` | `(value: unknown) => unknown` | 内置 `sanitizeValue` | 完全自定义脱敏函数（设置后不叠加 `sensitiveKeys`） |
| `ignoreCodes` | `Array<string \| number>` | `[200]` | 不上报的业务码，仅对 `business` 类型生效 |
| `ignorePaths` | `Array<string \| RegExp>` | `[]` | 不上报的接口路径；字符串精确匹配路径（忽略 query），正则匹配完整 `url`；默认监听所有路径 |
| `beforeReport` | `(info: ApiErrorLike) => boolean \| ApiErrorLike \| null \| undefined` | 无 | 返回 `false`/`null` 跳过本次上报；返回对象则替换原始错误信息 |
| `capture` | `(error: Error, context) => unknown` | `Sentry.captureException` | 自定义投递函数 |

业务错误（`type: 'business'`）不受 HTTP 状态码影响：只要业务码不是成功码且不在 `ignoreCodes` 中（默认忽略 `200`）就上报；HTTP 状态非 200 的错误（`type: 'http'`）与网络错误（`type: 'network'`）始终上报，`ignoreCodes` 不会过滤它们，`ignorePaths` 仍生效。HTTP 错误带 `api_error_type=http` 标签，可在 Sentry 平台配置 Issue Alert 筛选该标签并发送邮件通知。默认监听所有 path，可按 code / path 追加忽略规则：

```ts
onApiError: createApiErrorReporter({
  ignoreCodes: [200, 401],
  ignorePaths: ['/api/health', /^\/internal\//],
})
```

上报内容：tag 含 `error_type`（`api` / `network`）、`api_error_type`、`api_path`、`api_url`、`api_method`、`api_code`；`contexts.api_request` 含 `path`/`url`/`method` 与脱敏后的 `params`/`body`，`contexts.api_response` 含 `code`/`message` 与脱敏后的 `data`。若 `rawError` 是 `Error` 则直接用原错误，否则包装为 `new Error('[API TYPE] message')`。内置脱敏键见 `DEFAULT_SENSITIVE_KEYS`（`password`、`token`、`authorization`、`secret`、`idCard`、`phone`、`mobile`、`email`、`captcha`）。

### 3. 事件与辅助方法

- `trackEvent(name, options)`：默认仅记录面包屑（Breadcrumb，category 默认 `'track'`，level 默认 `'info'`）随异常附带，不直接创建独立 issue。`options`：`{ category?, data?, level?, sendMessage? }`，`sendMessage: true` 时额外发送独立 message 事件。
- `captureError(error, context?)`：上报异常，非 `Error` 值会自动包装。
- `captureMessage(message, context?)`：上报普通消息。
- `addBreadcrumb(breadcrumb)`、`setUser(user | null)`、`setTags(tags)`、`flush(timeout?)`、`isMonitorInitialized()`：对应 Sentry 能力与初始化状态查询。
- `sanitizeValue(value, extraSensitiveKeys?)`、`DEFAULT_SENSITIVE_KEYS`、`DEFAULT_IGNORE_ERRORS`：脱敏工具与常量。
