import * as Sentry from '@sentry/vue'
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

vi.mock('@sentry/vue', () => ({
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
      dsn: 'https://key@sentry.example.com/1',
      enabled: true,
      environment: 'prod',
      ignoreErrors: [customRegex],
    })

    expect(Sentry.init).toHaveBeenCalledTimes(1)
    const config = vi.mocked(Sentry.init).mock.calls[0][0]
    expect(config?.dsn).toBe('https://key@sentry.example.com/1')
    expect(config?.environment).toBe('prod')
    expect(config?.tracesSampleRate).toBe(0.1)
    expect(config?.ignoreErrors).toContain(customRegex)
    expect(config?.ignoreErrors).toEqual(expect.arrayContaining(DEFAULT_IGNORE_ERRORS))
    expect(Sentry.setTags).toHaveBeenCalledWith(expect.objectContaining({ error_type: 'page_load' }))
    expect(isMonitorInitialized()).toBe(true)
  })

  it('传入 app 时透传给 Sentry.init 以自动捕获 Vue 错误', () => {
    const app = { config: { errorHandler: undefined } }
    initMonitor({ dsn: 'https://key@sentry.example.com/1', app: app as any })
    const config = vi.mocked(Sentry.init).mock.calls[0][0]
    expect(config?.app).toBe(app)
  })

  it('透传顶层与 sentryOptions 中的原生配置，顶层显式字段优先', () => {
    initMonitor({
      dsn: 'https://key@sentry.example.com/1',
      environment: 'production',
      attachProps: false,
      attachErrorHandler: false,
      sentryOptions: { environment: 'staging', maxBreadcrumbs: 20 },
    })
    const config = vi.mocked(Sentry.init).mock.calls[0][0]
    expect(config).toMatchObject({
      environment: 'production',
      attachProps: false,
      attachErrorHandler: false,
      maxBreadcrumbs: 20,
    })
    expect(config).not.toHaveProperty('sentryOptions')
    expect(config).not.toHaveProperty('onInitError')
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
      error_type: 'http',
      api_error_type: 'http',
      api_path: '/api/login',
      api_url: '/api/login',
      api_method: 'post',
      api_code: '500',
    })
    const contexts = ctx?.contexts as any
    expect(contexts.api_request.path).toBe('/api/login')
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
    expect(ctx?.tags?.error_type).toBe('api')
    expect((ctx?.contexts as any).api_request.body).toEqual({ password: '***', keep: 'yes' })
  })

  it('网络错误使用 error_type=network 标签', () => {
    const reporter = createApiErrorReporter()
    reporter({
      type: 'network',
      url: '/api/save',
      method: 'post',
      code: 'ERR_NETWORK',
      message: '网络异常',
    })

    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
    const [, ctx] = vi.mocked(Sentry.captureException).mock.calls[0]
    expect(ctx?.tags?.error_type).toBe('network')
  })

  it('业务错误不受 HTTP 200 影响，默认业务码 200 不上报，HTTP 错误始终上报', () => {
    const reporter = createApiErrorReporter()
    reporter({
      type: 'business',
      url: '/api/save',
      method: 'post',
      code: 10001,
      message: '保存失败',
      response: { status: 200, data: { code: 10001, msg: '保存失败' } },
    })
    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
    expect(vi.mocked(Sentry.captureException).mock.calls[0][1]?.tags?.api_code).toBe('10001')

    reporter({
      type: 'business',
      url: '/api/save',
      method: 'post',
      code: 200,
      message: 'ok',
      response: { status: 200, data: { code: 200 } },
    })
    expect(Sentry.captureException).toHaveBeenCalledTimes(1)

    reporter({
      type: 'http',
      url: '/api/order',
      method: 'get',
      code: 200,
      message: 'err',
      response: { status: 500 },
    })
    expect(Sentry.captureException).toHaveBeenCalledTimes(2)
    expect(vi.mocked(Sentry.captureException).mock.calls[1][1]?.tags?.api_error_type).toBe('http')
  })

  it('支持按 ignoreCodes 与 ignorePaths 忽略上报，其余路径与 code 正常上报', () => {
    const reporter = createApiErrorReporter({
      ignoreCodes: [200, 401],
      ignorePaths: ['/api/health', /^\/internal\//],
    })
    const biz = { type: 'business', method: 'post', message: 'err', response: { status: 200 } }

    reporter({ ...biz, url: '/api/order', code: 401 })
    reporter({ ...biz, url: '/api/health?x=1', code: 500 })
    reporter({ ...biz, url: '/internal/cache', code: 500 })
    expect(Sentry.captureException).not.toHaveBeenCalled()

    reporter({ ...biz, url: '/api/order', code: 500 })
    expect(Sentry.captureException).toHaveBeenCalledTimes(1)

    reporter({ type: 'http', url: '/api/order', method: 'get', code: 401, message: 'err', response: { status: 500 } })
    expect(Sentry.captureException).toHaveBeenCalledTimes(2)

    reporter({ type: 'http', url: '/api/health', method: 'get', code: 500, message: 'err', response: { status: 500 } })
    expect(Sentry.captureException).toHaveBeenCalledTimes(2)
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
