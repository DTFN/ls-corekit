# @lingshugroup/corekit-monitor

纯 TypeScript 前端监控封装，基于 `@sentry/browser`（兼容 Sentry 协议自建服务），不依赖任何 UI 框架。内置接口错误上报适配器与敏感数据脱敏。

## 安装与导入

```bash
pnpm add @lingshugroup/corekit-monitor
```

```ts
import { createApiErrorReporter, initMonitor } from '@lingshugroup/corekit-monitor'

initMonitor({
  dsn: '<your-sentry-dsn>',
  enabled: true,
  environment: 'production',
  tracesSampleRate: 0.1,
})

const onApiError = createApiErrorReporter()
```

## `initMonitor(options)` 配置项

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `dsn` | `string` | **必填** | Sentry / 自建监控服务的 DSN |
| `enabled` | `boolean` | `true` | 为 `false` 时直接跳过 `Sentry.init` |
| `environment` | `string` | 无 | 环境标识，如 `development` / `staging` / `production` |
| `release` | `string` | 无 | 版本标识，用于 sourcemap 关联 |
| `tracesSampleRate` | `number` | `0.1` | 性能追踪采样率 |
| `debug` | `boolean` | `false` | 输出 SDK 调试日志 |
| `ignoreErrors` | `Array<string \| RegExp>` | `[]` | 追加忽略的异常；会与内置 `DEFAULT_IGNORE_ERRORS` 合并 |
| `beforeSend` | `BrowserOptions['beforeSend']` | 无 | Sentry 原生发送前钩子 |
| `onInitError` | `(error: unknown) => void` | `console.error` | 初始化抛错时的回调 |
| `sentryOptions` | `Partial<BrowserOptions>` | `{}` | 其余 Sentry 配置（`dsn`/`enabled`/`environment`/`release`/`tracesSampleRate`/`debug`/`ignoreErrors`/`beforeSend` 由上方字段覆盖） |

初始化成功后会设置一个 `rTime` 全局 tag（本地时间字符串）并将内部初始化状态置为 `true`。

## `createApiErrorReporter(options)` 配置项

返回 `(info: ApiErrorLike) => void`，可直接传给 `@lingshugroup/corekit-api` 的 `onApiError`（两个包按需各自安装，互不依赖）。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `sensitiveKeys` | `string[]` | `[]` | 额外敏感字段名（不区分大小写），与内置 `DEFAULT_SENSITIVE_KEYS` 合并脱敏 |
| `sanitize` | `(value: unknown) => unknown` | 内置 `sanitizeValue` | 完全自定义脱敏函数（设置后不叠加 `sensitiveKeys`） |
| `beforeReport` | `(info: ApiErrorLike) => boolean \| ApiErrorLike \| null \| undefined` | 无 | 返回 `false`/`null` 跳过本次上报；返回对象则替换原始错误信息 |
| `capture` | `(error: Error, context) => unknown` | `Sentry.captureException` | 自定义投递函数 |

上报内容：tag 含 `api_error_type`、`api_url`、`api_method`、`api_code`；`contexts.api_request` 含脱敏后的 `params`/`body`（及 url/method），`contexts.api_response` 含 `code`/`message` 与脱敏后的 `data`。若 `rawError` 是 `Error` 则直接用原错误，否则包装为 `new Error('[API TYPE] message')`。内置脱敏键见 `DEFAULT_SENSITIVE_KEYS`（`password`、`token`、`authorization`、`secret`、`idCard`、`phone`、`mobile`、`email`、`captcha`）。

## 事件与辅助方法

- `trackEvent(name, options)`：默认仅记录面包屑（Breadcrumb，category 默认 `'track'`，level 默认 `'info'`）随异常附带，不直接创建独立 issue，避免埋点刷爆监控平台。`options`：`{ category?, data?, level?, sendMessage? }`，`sendMessage: true` 时额外发送独立 message 事件。
- `captureError(error, context?)`：上报异常，非 `Error` 值会自动包装。
- `captureMessage(message, context?)`：上报普通消息。
- `addBreadcrumb(breadcrumb)`、`setUser(user | null)`、`setTags(tags)`、`flush(timeout?)`、`isMonitorInitialized()`：对应 Sentry 能力与初始化状态查询。
- `sanitizeValue(value, extraSensitiveKeys?)`、`DEFAULT_SENSITIVE_KEYS`、`DEFAULT_IGNORE_ERRORS`：脱敏工具与常量。
- 视图框架可桥接渲染错误（以 Vue 为例）：`app.config.errorHandler = (err) => captureError(err)`。
