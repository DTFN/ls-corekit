import type { captureException, captureMessage, init as initSentry } from '@sentry/vue'

type VueInitOptions = NonNullable<Parameters<typeof initSentry>[0]>
type VueBaseOptions = Omit<VueInitOptions, 'dsn' | 'enabled' | 'environment' | 'release' | 'tracesSampleRate' | 'debug' | 'ignoreErrors' | 'beforeSend' | 'app'>

export type MonitorCaptureContext = Parameters<typeof captureException>[1]
export type MonitorMessageContext = Parameters<typeof captureMessage>[1]

export interface MonitorOptions extends VueBaseOptions {
  dsn: string
  app?: VueInitOptions['app']
  enabled?: boolean
  environment?: string
  release?: string
  tracesSampleRate?: number
  debug?: boolean
  ignoreErrors?: Array<string | RegExp>
  beforeSend?: VueInitOptions['beforeSend']
  onInitError?: (error: unknown) => void
  sentryOptions?: Partial<VueBaseOptions>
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
  /** 不上报的业务码，默认 [200]，仅对 business 类型生效 */
  ignoreCodes?: Array<string | number>
  /** 不上报的接口路径，字符串精确匹配路径（忽略 query），正则匹配完整 url；默认 [] 即监听所有路径 */
  ignorePaths?: Array<string | RegExp>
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
