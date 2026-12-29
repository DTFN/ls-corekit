import type { BrowserOptions, captureException, captureMessage } from '@sentry/browser'

export type MonitorCaptureContext = Parameters<typeof captureException>[1]
export type MonitorMessageContext = Parameters<typeof captureMessage>[1]

export interface MonitorOptions {
  dsn: string
  enabled?: boolean
  environment?: string
  release?: string
  tracesSampleRate?: number
  debug?: boolean
  ignoreErrors?: Array<string | RegExp>
  beforeSend?: BrowserOptions['beforeSend']
  onInitError?: (error: unknown) => void
  sentryOptions?: Partial<Omit<BrowserOptions, 'dsn' | 'enabled' | 'environment' | 'release' | 'tracesSampleRate' | 'debug' | 'ignoreErrors' | 'beforeSend'>>
}

export interface ApiErrorLike {
  type: string
  url: string
  method: string
  code: string | number
  message: string
  rawError?: unknown
  response?: unknown
  params?: unknown
  data?: unknown
}

export interface ApiErrorReporterOptions {
  sensitiveKeys?: string[]
  sanitize?: (value: unknown) => unknown
  /** 返回 false/null 跳过上报，返回对象则替换原始错误信息 */
  beforeReport?: (info: ApiErrorLike) => boolean | ApiErrorLike | null | undefined
  capture?: (error: Error, context: MonitorCaptureContext) => unknown
}

export interface TrackEventOptions {
  category?: string
  data?: Record<string, unknown>
  level?: 'fatal' | 'error' | 'warning' | 'info' | 'debug'
  /** 默认只写面包屑随异常附带；设为 true 时额外发送一条独立 message 事件 */
  sendMessage?: boolean
}
