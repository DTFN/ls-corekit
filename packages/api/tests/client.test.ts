import type { AxiosRequestConfig } from 'axios'
import { describe, expect, it, vi } from 'vitest'
import { createHttpClient } from '../src/client'
import { resolveBaseUrl } from '../src/utils/url'

function createMockAdapter(handler: (config: AxiosRequestConfig) => any) {
  return vi.fn(async (config: AxiosRequestConfig) => ({
    data: handler(config),
    status: 200,
    statusText: 'OK',
    headers: { 'content-type': 'application/json' },
    config,
  }))
}

describe('createHttpClient（整合三端公共封装模式）', () => {
  it('401 / 403 默认静默不触发 onMessage，分别进入 onLoginExpired / onNoPermission', async () => {
    const onMessage = vi.fn()
    const onLoginExpired = vi.fn()
    const onNoPermission = vi.fn()
    const onBizCodeError = vi.fn()

    const http = createHttpClient({
      baseURL: '/api',
      onMessage,
      onLoginExpired,
      onNoPermission,
      onBizCodeError,
    })
    let currentCode = 401
    http.axios.defaults.adapter = createMockAdapter(() => ({ code: currentCode, data: null, msg: '业务提示' }))

    await expect(http.get('/a')).rejects.toThrow('业务提示')
    expect(onLoginExpired).toHaveBeenCalledWith('业务提示', 401)
    expect(onMessage).not.toHaveBeenCalled()

    currentCode = 403
    await expect(http.get('/b')).rejects.toThrow('业务提示')
    expect(onNoPermission).toHaveBeenCalledWith('业务提示', 403)
    expect(onMessage).not.toHaveBeenCalled()

    currentCode = 20001
    http.instance.statusMsg['20001'] = '自定义错误'
    await expect(http.get('/c')).rejects.toThrow('业务提示')
    expect(onBizCodeError).toHaveBeenCalledWith('业务提示', 20001)
    expect(onMessage).toHaveBeenCalledWith('业务提示', 20001)
  })

  it('自定义登录失效码即使未写进 statusMsg 也会触发 onLoginExpired', async () => {
    const onLoginExpired = vi.fn()
    const http = createHttpClient({
      baseURL: '/api',
      loginExpiredCodes: [50010],
      onLoginExpired,
    })
    http.axios.defaults.adapter = createMockAdapter(() => ({ code: 50010, data: null, msg: 'App 登录过期' }))

    await expect(http.get('/a')).rejects.toThrow('App 登录过期')
    expect(onLoginExpired).toHaveBeenCalledWith('App 登录过期', 50010)
  })

  it('rawResponseUrls 白名单接口直接返回完整响应体，不抛业务码错误也不弹提示', async () => {
    const onMessage = vi.fn()
    const http = createHttpClient({
      baseURL: '',
      rawResponseUrls: ['/api/order/excel-import'],
      onMessage,
    })
    const envelope = { code: 0, data: { successCount: 3, failCount: 1 }, msg: '部分失败' }
    http.axios.defaults.adapter = createMockAdapter(() => envelope)

    const result = await http.post('/api/order/excel-import', {})
    expect(result).toEqual(envelope)
    expect(onMessage).not.toHaveBeenCalled()
  })

  it('导出方法保留泛型参数且已绑定实例上下文（无需手动 bind）', async () => {
    interface Detail { id: number, name: string }
    const { get } = createHttpClient({ baseURL: '/api' })

    const client = createHttpClient({ baseURL: '/api' })
    client.axios.defaults.adapter = createMockAdapter(() => ({ code: 200, data: { id: 1, name: '面条' }, msg: 'ok' }))

    const { get: boundGet } = client
    const res = await boundGet<Detail>('/dish/1')
    expect(res.id).toBe(1)
    expect(res.name).toBe('面条')
    expect(typeof get).toBe('function')
  })

  it('resolveBaseUrl 按代理前缀决定是否走本地代理相对路径', () => {
    expect(resolveBaseUrl('/api', 'https://api.example.com', '[["/api", "http://127.0.0.1:8080"]]')).toBe('')
    expect(resolveBaseUrl('/api', 'https://api.example.com', '[["/other", "http://127.0.0.1:8080"]]')).toBe('https://api.example.com')
    expect(resolveBaseUrl('/api', 'https://api.example.com', '{invalid json')).toBe('https://api.example.com')
    expect(resolveBaseUrl('/api', 'https://api.example.com')).toBe('https://api.example.com')
  })
})
