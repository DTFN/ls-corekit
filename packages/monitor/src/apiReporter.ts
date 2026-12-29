import type { CaptureContext } from '@sentry/browser'
import * as Sentry from '@sentry/browser'
import { sanitizeValue } from './sanitize'
import type { ApiErrorLike, ApiErrorReporterOptions } from './types'

/**
 * 创建接口错误上报函数，可直接作为 Request 的 onApiError 回调
 * @param options 脱敏扩展与上报钩子配置
 */
export function createApiErrorReporter(options: ApiErrorReporterOptions = {}): (info: ApiErrorLike) => void {
  const extraKeys = options.sensitiveKeys || []
  const doSanitize = options.sanitize || ((value: unknown) => sanitizeValue(value, extraKeys))
  const doCapture = options.capture || ((error: Error, context: CaptureContext) => Sentry.captureException(error, context))

  return (info: ApiErrorLike) => {
    try {
      const reported = options.beforeReport ? options.beforeReport(info) : undefined

      if (reported === false || reported === null)
        return

      const payload = reported && typeof reported === 'object' ? reported : info
      const error = payload.rawError instanceof Error
        ? payload.rawError
        : new Error(`[API ${String(payload.type).toUpperCase()}] ${payload.message}`)

      const response = payload.response as { data?: unknown } | undefined

      doCapture(error, {
        tags: {
          api_error_type: String(payload.type),
          api_url: String(payload.url),
          api_method: String(payload.method),
          api_code: String(payload.code),
        },
        contexts: {
          api_request: {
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
