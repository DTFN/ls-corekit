import * as Sentry from '@sentry/vue'
import { sanitizeValue } from './sanitize'
import type { ApiErrorLike, ApiErrorReporterOptions, MonitorCaptureContext } from './types'

function getApiPath(url: string): string {
  return url.split(/[?#]/)[0]
}

function shouldIgnore(info: ApiErrorLike, ignoreCodes: string[], ignorePaths: Array<string | RegExp>): boolean {
  // 业务错误按业务码过滤，不受 HTTP 200 影响；HTTP 错误始终上报
  if (info.type === 'business' && ignoreCodes.includes(String(info.code)))
    return true

  const path = getApiPath(info.url)
  return ignorePaths.some((item) => {
    if (typeof item === 'string')
      return item === path

    item.lastIndex = 0
    return item.test(info.url)
  })
}

/**
 * 创建接口错误上报函数，可直接作为 Request 的 onApiError 回调
 * @param options 脱敏扩展与上报钩子配置
 */
export function createApiErrorReporter(options: ApiErrorReporterOptions = {}): (info: ApiErrorLike) => void {
  const extraKeys = options.sensitiveKeys || []
  const ignoreCodes = (options.ignoreCodes ?? [200]).map(String)
  const ignorePaths = options.ignorePaths || []
  const doSanitize = options.sanitize || ((value: unknown) => sanitizeValue(value, extraKeys))
  const doCapture = options.capture || ((error: Error, context: MonitorCaptureContext) => Sentry.captureException(error, context))

  return (info: ApiErrorLike) => {
    try {
      if (shouldIgnore(info, ignoreCodes, ignorePaths))
        return

      const reported = options.beforeReport ? options.beforeReport(info) : undefined

      if (reported === false || reported === null)
        return

      const payload = reported && typeof reported === 'object' ? reported : info
      const error = payload.rawError instanceof Error
        ? payload.rawError
        : new Error(`[API ${String(payload.type).toUpperCase()}] ${payload.message}`)

      const response = payload.response as { data?: unknown } | undefined
      const path = getApiPath(String(payload.url))

      doCapture(error, {
        tags: {
          error_type: payload.type === 'network' ? 'network' : 'api',
          api_error_type: String(payload.type),
          api_path: path,
          api_url: String(payload.url),
          api_method: String(payload.method),
          api_code: String(payload.code),
        },
        contexts: {
          api_request: {
            path,
            url: payload.url,
            method: payload.method,
            params: doSanitize(payload.params),
            body: doSanitize(payload.data),
          },
          api_response: {
            code: payload.code,
            message: payload.message,
            data: doSanitize(response?.data),
          },
        },
      })
    }
    catch (err) {
      console.warn('[corekit-monitor] report api error failed:', err)
    }
  }
}
