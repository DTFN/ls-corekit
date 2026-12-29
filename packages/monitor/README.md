# @lingshugroup/corekit-monitor

纯 TypeScript 前端监控封装，基于 `@sentry/browser`（兼容公司自建 GlitchTip），不依赖 Vue。内置接口错误上报适配器与敏感数据脱敏。

## 安装

```bash
pnpm add @lingshugroup/corekit-monitor
# 或通过聚合壳包安装：pnpm add @lingshugroup/corekit（导入写 '@lingshugroup/corekit/monitor'）
```

## 使用

```ts
import { createApiErrorReporter, initMonitor } from '@lingshugroup/corekit-monitor'

initMonitor({
  dsn: 'https://<key>@glitchtip.lingshu.net/1',
  enabled: ['pre', 'prod'].includes(import.meta.env.VITE_USER_NODE_ENV),
  environment: import.meta.env.VITE_USER_NODE_ENV,
  tracesSampleRate: 0.1,
})

// 直接作为 @lingshugroup/corekit-api 中 Request 的 onApiError 回调
const onApiError = createApiErrorReporter()
```

- `trackEvent(name, { data })` 默认仅记录面包屑（Breadcrumb）随异常附带，不直接创建独立 issue，避免埋点刷爆 GlitchTip；需要独立消息事件时传 `sendMessage: true` 或使用 `captureMessage`。
- Vue 项目的组件渲染错误可在入口处桥接一行：`app.config.errorHandler = (err) => captureError(err)`。
