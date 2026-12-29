import type { AxiosRequestConfig, AxiosResponse } from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Request from '../src/request'

function mockAdapter(handler: (config: AxiosRequestConfig) => Promise<any> | any) {
  return vi.fn(async (config: AxiosRequestConfig): Promise<AxiosResponse> => {
    const data = await handler(config)
    return {
      data,
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json' },
      config: config as any,
    }
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('Request', () => {
  it('成功请求返回 data.data 并在请求完成后清理防重缓存', async () => {
    const client = new Request({ baseURL: '/api' })
    const adapter = mockAdapter(config => ({ code: 200, data: { url: config.url }, msg: 'ok' }))
    client.getInstance().defaults.adapter = adapter

    const res1 = await client.get('/user', { id: 1 })
    const res2 = await client.get('/user', { id: 1 })

    expect(res1).toEqual({ url: '/user' })
    expect(res2).toEqual({ url: '/user' })
    expect(adapter).toHaveBeenCalledTimes(2)
  })

  it('并发相同请求复用同一 Promise，且单个请求完成不会误清其他进行中请求的缓存', async () => {
    const client = new Request({ baseURL: '/api' })
    const resolvers: Record<string, (value: any) => void> = {}
    const adapter = mockAdapter(config => new Promise((resolve) => {
      resolvers[config.url || ''] = resolve
    }))
    client.getInstance().defaults.adapter = adapter

    const slow1 = client.get('/slow-b')
    const slow2 = client.get('/slow-b')
    const fast1 = client.get('/fast-a')

    expect(slow1).toBe(slow2)
    expect(adapter).toHaveBeenCalledTimes(2)

    resolvers['/fast-a']({ code: 200, data: 'A', msg: '' })
    await fast1

    const slow3 = client.get('/slow-b')
    expect(slow3).toBe(slow1)
    expect(adapter).toHaveBeenCalledTimes(2)

    resolvers['/slow-b']({ code: 200, data: 'B', msg: '' })
    await expect(slow1).resolves.toBe('B')
  })

  it('业务错误码触发 CustomCodeErrorCallback、handleMessage、onApiError(business)', async () => {
    const handleMessage = vi.fn()
    const CustomCodeErrorCallback = vi.fn()
    const onApiError = vi.fn()
    const client = new Request({
      baseURL: '/api',
      handleMessage,
      CustomCodeErrorCallback,
      onApiError,
    })
    client.getInstance().defaults.adapter = mockAdapter(() => ({ code: 401, data: null, msg: '登录失效' }))

    await expect(client.get('/me')).rejects.toBe('登录失效')
    expect(CustomCodeErrorCallback).toHaveBeenCalledWith('登录失效', 401)
    expect(handleMessage).toHaveBeenCalledWith('登录失效', 401)
    expect(onApiError).toHaveBeenCalledTimes(1)
    expect(onApiError.mock.calls[0][0]).toMatchObject({ type: 'business', code: 401, message: '登录失效', url: '/me' })
  })

  it('HTTP 错误与网络错误分别上报 http / network 类型', async () => {
    const onApiError = vi.fn()
    const CustomHttpErrorCallback = vi.fn()
    const client = new Request({ baseURL: '/api', onApiError, CustomHttpErrorCallback })
    const adapter = vi.fn()
    client.getInstance().defaults.adapter = adapter

    adapter.mockRejectedValueOnce({
      config: { url: '/fail', method: 'get' },
      response: { status: 500, data: { code: 50001, msg: '服务异常' }, headers: {}, config: {} },
      message: 'Request failed with status code 500',
    })
    await expect(client.get('/fail')).rejects.toBeDefined()
    expect(onApiError.mock.calls[0][0]).toMatchObject({ type: 'http', code: 50001, message: '服务异常' })

    adapter.mockRejectedValueOnce({
      config: { url: '/timeout', method: 'get' },
      code: 'ECONNABORTED',
      message: 'timeout of 1000ms exceeded',
    })
    await expect(client.get('/timeout')).rejects.toBeDefined()
    expect(onApiError.mock.calls[1][0]).toMatchObject({ type: 'network', code: 'ECONNABORTED' })
    expect(CustomHttpErrorCallback).toHaveBeenCalled()
  })

  it('batch + maxCount 并发池限制同时执行的请求数量', async () => {
    const client = new Request({ baseURL: '/api', batch: true, maxCount: 2 })
    let running = 0
    let peak = 0
    const adapter = vi.fn(async (config: AxiosRequestConfig) => {
      running += 1
      peak = Math.max(peak, running)
      await new Promise(r => setTimeout(r, 15))
      running -= 1
      return { data: { code: 200, data: config.url, msg: '' }, status: 200, statusText: 'OK', headers: {}, config }
    })
    client.getInstance().defaults.adapter = adapter

    const result = await Promise.all([
      client.get('/p/1'),
      client.get('/p/2'),
      client.get('/p/3'),
      client.get('/p/4'),
      client.get('/p/5'),
    ])

    expect(result).toEqual(['/p/1', '/p/2', '/p/3', '/p/4', '/p/5'])
    expect(peak).toBe(2)
  })

  it('getDownFile 收到 JSON 错误时不依赖 UI 库，普通错误走 handleMessage 并 reject', async () => {
    const handleMessage = vi.fn()
    const client = new Request({ baseURL: '/api', handleMessage, downloadFileErrorCodes: [401] })
    client.getInstance().defaults.adapter = vi.fn(async (config: AxiosRequestConfig) => ({
      data: new Blob([JSON.stringify({ code: 40001, msg: '导出失败' })], { type: 'application/json' }),
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json' },
      config,
    }))

    await expect(client.getDownFile('/export')).rejects.toBe('导出失败')
    expect(handleMessage).toHaveBeenCalledWith('导出失败', 40001)
  })

  it('getDownFile 命中 downloadFileErrorCodes 时触发 CustomCodeErrorCallback 且不悬挂 Promise', async () => {
    const CustomCodeErrorCallback = vi.fn()
    const handleMessage = vi.fn()
    const client = new Request({ baseURL: '/api', CustomCodeErrorCallback, handleMessage, downloadFileErrorCodes: [401] })
    client.getInstance().defaults.adapter = vi.fn(async (config: AxiosRequestConfig) => ({
      data: new Blob([JSON.stringify({ code: 401, msg: '无权限' })], { type: 'application/json;charset=UTF-8' }),
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json' },
      config,
    }))

    await expect(client.getDownFile('/export')).rejects.toBe('无权限')
    expect(CustomCodeErrorCallback).toHaveBeenCalledWith('无权限', 401)
    expect(handleMessage).not.toHaveBeenCalled()
  })
})
