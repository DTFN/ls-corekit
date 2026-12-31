import type { Breadcrumb, User } from '@sentry/vue'
import * as Sentry from '@sentry/vue'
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

  const {
    dsn,
    app,
    enabled = true,
    environment,
    release,
    tracesSampleRate = 0.1,
    debug = false,
    ignoreErrors = [],
    beforeSend,
    onInitError,
    sentryOptions,
    ...restOptions
  } = options

  try {
    Sentry.init({
      ...restOptions,
      ...sentryOptions,
      ...(app !== undefined ? { app } : {}),
      dsn,
      enabled,
      environment,
      release,
      tracesSampleRate,
      debug,
      ignoreErrors: [...DEFAULT_IGNORE_ERRORS, ...ignoreErrors],
      beforeSend,
    })
    Sentry.setTags({
      rTime: new Date().toLocaleString(),
      error_type: 'page_load',
    })
    initialized = true
  }
  catch (error) {
    if (onInitError) {
      onInitError(error)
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
