import * as Sentry from '@sentry/browser'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApiErrorReporter } from '../src/apiReporter'
import {
  captureError,
  captureMessage,
  DEFAULT_IGNORE_ERRORS,
  initMonitor,
  isMonitorInitialized,
  trackEvent,
} from '../src/monitor'

vi.mock('@sentry/browser', () => ({
  init: vi.fn(),
  captureException: vi.fn(() => 'event-id'),
  captureMessage: vi.fn(() => 'msg-id'),
  addBreadcrumb: vi.fn(),
  setUser: vi.fn(),
  setTags: vi.fn(),
  flush: vi.fn(async () => true),
}))

beforeEach(() => {
  vi.clearAllMocks()
})

describe('initMonitor', () => {
  it('enabled 为 false 时不初始化 Sentry', () => {
    initMonitor({ dsn: 'https://key@example.com/1', enabled: false })
    expect(Sentry.init).not.toHaveBeenCalled()
  })

  it('合并默认忽略规则与自定义配置并调用 Sentry.init', () => {
    const customRegex = /custom-ignore/
    initMonitor({
      dsn: 'https://key@glitchtip.lingshu.net/1',
      enabled: true,
      environment: 'prod',
      ignoreErrors: [customRegex],
    })

    expect(Sentry.init).toHaveBeenCalledTimes(1)
    const config = vi.mocked(Sentry.init).mock.calls[0][0]
    expect(config?.dsn).toBe('https://key@glitchtip.lingshu.net/1')
    expect(config?.environment).toBe('prod')
    expect(config?.tracesSampleRate).toBe(0.1)
    expect(config?.ignoreErrors).toContain(customRegex)
    expect(config?.ignoreErrors).toEqual(expect.arrayContaining(DEFAULT_IGNORE_ERRORS))
    expect(isMonitorInitialized()).toBe(true)
  })
})

describe('createApiErrorReporter', () => {
  it('与 onApiError 入参结构兼容，携带脱敏后的 params/data 与 tags/contexts 上报', () => {
    const reporter = createApiErrorReporter()
    const rawError = new Error('Network Error')

    reporter({
      type: 'http',
      url: '/api/login',
      method: 'post',
      code: 500,
      message: '服务器错误(500)',
      rawError,
      params: { page: 1 },
      data: { username: 'tom', password: '123456' },
      response: { data: { msg: 'fail', token: 'secret-token' } },
    })

    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
    const [err, ctx] = vi.mocked(Sentry.captureException).mock.calls[0]
    expect(err).toBe(rawError)
    expect(ctx?.tags).toEqual({
      api_error_type: 'http',
      api_url: '/api/login',
      api_method: 'post',
      api_code: '500',
    })
    const contexts = ctx?.contexts as any
    expect(contexts.api_request.params).toEqual({ page: 1 })
    expect(contexts.api_request.body).toEqual({ username: 'tom', password: '***' })
    expect(contexts.api_response.data).toEqual({ msg: 'fail', token: '***' })
  })

  it('data 为 JSON 字符串时也能脱敏，rawError 缺失时构造带分类前缀的 Error', () => {
    const reporter = createApiErrorReporter()
    reporter({
      type: 'business',
      url: '/api/save',
      method: 'post',
      code: 10001,
      message: '保存失败',
      data: '{"password":"abc","keep":"yes"}',
    })

    const [err, ctx] = vi.mocked(Sentry.captureException).mock.calls[0]
    expect(err).toBeInstanceOf(Error)
    expect((err as Error).message).toBe('[API BUSINESS] 保存失败')
    expect((ctx?.contexts as any).api_request.body).toEqual({ password: '***', keep: 'yes' })
  })

  it('beforeReport 返回 false 时不发送上报，返回对象时替换内容上报', () => {
    const reporter = createApiErrorReporter({
      beforeReport: info => (info.code === 401 ? false : { ...info, url: '/rewritten' }),
    })

    reporter({ type: 'business', url: '/a', method: 'get', code: 401, message: 'no' })
    expect(Sentry.captureException).not.toHaveBeenCalled()

    reporter({ type: 'business', url: '/b', method: 'get', code: 5001, message: 'err' })
    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
    expect(vi.mocked(Sentry.captureException).mock.calls[0][1]?.tags?.api_url).toBe('/rewritten')
  })
})

describe('通用监控方法', () => {
  it('trackEvent 默认只记录面包屑不发独立事件，captureMessage / captureError 正常转发', () => {
    trackEvent('click-pay', { data: { amount: 10 } })
    expect(Sentry.addBreadcrumb).toHaveBeenCalledWith(expect.objectContaining({ message: 'click-pay' }))
    expect(Sentry.captureMessage).not.toHaveBeenCalled()

    trackEvent('important-event', { sendMessage: true })
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1)

    captureMessage('hello')
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(2)

    captureError('plain string error')
    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
    expect(vi.mocked(Sentry.captureException).mock.calls[0][0]).toBeInstanceOf(Error)
  })
})
