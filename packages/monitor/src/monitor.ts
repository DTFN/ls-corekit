import type { Breadcrumb, User } from '@sentry/browser'
import * as Sentry from '@sentry/browser'
import type { MonitorCaptureContext, MonitorMessageContext, MonitorOptions, TrackEventOptions } from './types'

export const DEFAULT_IGNORE_ERRORS: Array<string | RegExp> = [
  /weixinPostMessageHandlers\.weixinDispatchMessage/,
]

let initialized = false

export function isMonitorInitialized(): boolean {
  return initialized
}

export function initMonitor(options: MonitorOptions): void {
  if (options.enabled === false)
    return

  try {
    Sentry.init({
      ...options.sentryOptions,
      dsn: options.dsn,
      enabled: options.enabled ?? true,
      environment: options.environment,
      release: options.release,
      tracesSampleRate: options.tracesSampleRate ?? 0.1,
      debug: options.debug ?? false,
      ignoreErrors: [...DEFAULT_IGNORE_ERRORS, ...(options.ignoreErrors || [])],
      beforeSend: options.beforeSend,
    })
    Sentry.setTags({
      rTime: new Date().toLocaleString(),
    })
    initialized = true
  }
  catch (error) {
    if (options.onInitError) {
      options.onInitError(error)
    }
    else {
      console.error('[corekit-monitor] init failed:', error)
    }
  }
}

export function captureError(error: unknown, context?: MonitorCaptureContext): string {
  const err = error instanceof Error ? error : new Error(typeof error === 'string' ? error : JSON.stringify(error))

  return Sentry.captureException(err, context)
}

export function captureMessage(message: string, context?: MonitorMessageContext): string {
  return Sentry.captureMessage(message, context)
}

export function trackEvent(name: string, options: TrackEventOptions = {}): void {
  const level = options.level || 'info'

  Sentry.addBreadcrumb({
    category: options.category || 'track',
    message: name,
    level,
    data: options.data,
  })

  if (options.sendMessage) {
    Sentry.captureMessage(name, { level, extra: options.data })
  }
}

export function addBreadcrumb(breadcrumb: Breadcrumb): void {
  Sentry.addBreadcrumb(breadcrumb)
}

export function setUser(user: User | null): void {
  Sentry.setUser(user)
}

export function setTags(tags: Record<string, string>): void {
  Sentry.setTags(tags)
}

export function flush(timeout?: number): Promise<boolean> {
  return Sentry.flush(timeout)
}
