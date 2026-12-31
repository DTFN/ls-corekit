import type { AxiosRequestConfig, AxiosResponse } from 'axios'
import { CanceledError } from 'axios'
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

  it('HTTP 2xx（如 201）带成功业务码时正常返回 data.data', async () => {
    const client = new Request({ baseURL: '/api' })
    client.getInstance().defaults.adapter = vi.fn(async (config: AxiosRequestConfig) => ({
      data: { code: 200, data: { id: 1 }, msg: 'ok' },
      status: 201,
      statusText: 'Created',
      headers: {},
      config,
    }))

    await expect(client.post('/create', { name: 'a' })).resolves.toEqual({ id: 1 })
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

    await new Promise(r => setTimeout(r, 0))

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
      statusMsg: { 401: '未授权，请重新登录(401)' },
      handleMessage,
      CustomCodeErrorCallback,
      onApiError,
    })
    client.getInstance().defaults.adapter = mockAdapter(() => ({ code: 401, data: null, msg: '登录失效' }))

    await expect(client.get('/me')).rejects.toMatchObject({ message: '登录失效', code: 401 })
    expect(CustomCodeErrorCallback).toHaveBeenCalledWith('登录失效', 401)
    expect(handleMessage).toHaveBeenCalledWith('登录失效', 401)
    expect(onApiError).toHaveBeenCalledTimes(1)
    expect(onApiError.mock.calls[0][0]).toMatchObject({ type: 'business', code: 401, message: '登录失效', url: '/me' })
    expect(onApiError.mock.calls[0][0].rawError).toBeInstanceOf(Error)
    expect(onApiError.mock.calls[0][0].rawError).toMatchObject({ message: '登录失效', code: 401 })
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

  it('下载接口 HTTP/网络错误也会触发错误分发与 onApiError', async () => {
    const handleMessage = vi.fn()
    const onApiError = vi.fn()
    const client = new Request({ baseURL: '/api', handleMessage, onApiError })
    const adapter = vi.fn()
    client.getInstance().defaults.adapter = adapter

    adapter.mockRejectedValueOnce({
      config: { url: '/export', method: 'get' },
      response: { status: 500, data: { code: 50001, msg: '导出服务异常' }, headers: {}, config: {} },
      message: 'Request failed with status code 500',
    })
    await expect(client.getDownFile('/export')).rejects.toBeDefined()
    expect(handleMessage).toHaveBeenCalledWith('导出服务异常', 50001)
    expect(onApiError.mock.calls[0][0]).toMatchObject({ type: 'http', url: '/export', method: 'get', code: 50001 })

    adapter.mockRejectedValueOnce({
      config: { url: '/export', method: 'post' },
      code: 'ERR_NETWORK',
      message: 'Network Error',
    })
    await expect(client.postDownFile('/export', { id: 1 })).rejects.toBeDefined()
    expect(onApiError.mock.calls[1][0]).toMatchObject({ type: 'network', url: '/export', method: 'post', code: 'ERR_NETWORK' })
  })

  it('带外部 signal 的请求不参与防重复用，取消互不影响', async () => {
    const client = new Request({ baseURL: '/api' })
    const resolvers: Array<(value: any) => void> = []
    const configs: AxiosRequestConfig[] = []
    const adapter = vi.fn((config: AxiosRequestConfig) => new Promise((resolve, reject) => {
      resolvers.push(resolve)
      configs.push(config)
      config.signal?.addEventListener('abort', () => reject(new CanceledError('canceled', undefined, config as any)))
    }))
    client.getInstance().defaults.adapter = adapter

    const first = client.get('/same')
    const controller = new AbortController()
    const second = client.get('/same', undefined, { signal: controller.signal })
    await new Promise(r => setTimeout(r, 0))

    expect(second).not.toBe(first)
    expect(adapter).toHaveBeenCalledTimes(2)

    controller.abort()
    await expect(second).rejects.toBeDefined()
    resolvers[0]({ data: { code: 200, data: 'ok', msg: '' }, status: 200, statusText: 'OK', headers: {}, config: configs[0] })
    await expect(first).resolves.toBe('ok')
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

    await expect(client.getDownFile('/export')).rejects.toMatchObject({ message: '导出失败', code: 40001 })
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

    await expect(client.getDownFile('/export')).rejects.toMatchObject({ message: '无权限', code: 401 })
    expect(CustomCodeErrorCallback).toHaveBeenCalledWith('无权限', 401)
    expect(handleMessage).not.toHaveBeenCalled()
  })

  it('getDownFile JSON 错误触发 onApiError(business)', async () => {
    const onApiError = vi.fn()
    const client = new Request({ baseURL: '/api', onApiError })
    client.getInstance().defaults.adapter = vi.fn(async (config: AxiosRequestConfig) => ({
      data: new Blob([JSON.stringify({ code: 40001, msg: '导出失败' })], { type: 'application/json' }),
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json' },
      config,
    }))

    await expect(client.getDownFile('/export')).rejects.toThrow('导出失败')
    expect(onApiError).toHaveBeenCalledWith(expect.objectContaining({
      type: 'business',
      code: 40001,
      message: '导出失败',
      url: '/export',
      method: 'get',
    }))
    expect(onApiError.mock.calls[0][0].rawError).toBeInstanceOf(Error)
    expect(onApiError.mock.calls[0][0].rawError).toMatchObject({ message: '导出失败', code: 40001 })
  })

  it('保留调用方 signal，取消时不触发错误提示与上报', async () => {
    const handleMessage = vi.fn()
    const onApiError = vi.fn()
    const client = new Request({ baseURL: '/api', handleMessage, onApiError })
    const external = new AbortController()
    const adapter = vi.fn((config: AxiosRequestConfig) => new Promise((_resolve, reject) => {
      config.signal?.addEventListener('abort', () => reject(new CanceledError('canceled', undefined, config as any)))
    }))
    client.getInstance().defaults.adapter = adapter

    const promise = client.get('/abort', undefined, { signal: external.signal })
    await new Promise(r => setTimeout(r, 0))

    external.abort()
    await expect(promise).rejects.toBeDefined()
    expect(adapter.mock.calls[0][0].signal?.aborted).toBe(true)
    expect(handleMessage).not.toHaveBeenCalled()
    expect(onApiError).not.toHaveBeenCalled()
  })

  it('removePending 后新请求不会被旧请求结算误删防重缓存', async () => {
    const client = new Request({ baseURL: '/api' })
    const resolvers: Array<(value: any) => void> = []
    const adapter = vi.fn((config: AxiosRequestConfig) => new Promise((resolve, reject) => {
      resolvers.push(resolve)
      config.signal?.addEventListener('abort', () => reject(new CanceledError('canceled', undefined, config as any)))
    }))
    client.getInstance().defaults.adapter = adapter

    const first = client.get('/race')
    await new Promise(r => setTimeout(r, 0))
    client.removePending({ key: first.requestMapKey!, isConfig: false })
    const second = client.get('/race')
    await new Promise(r => setTimeout(r, 0))

    expect(second).not.toBe(first)
    expect(adapter).toHaveBeenCalledTimes(2)
    expect(client.get('/race')).toBe(second)

    resolvers[1]({ code: 200, data: 'B', msg: '' })
    await expect(second).resolves.toBe('B')
    await expect(first).rejects.toBeDefined()
  })

  it('FormData 载荷不参与防重缓存', async () => {
    const client = new Request({ baseURL: '/api' })
    const adapter = vi.fn(async (config: AxiosRequestConfig) => ({
      data: { code: 200, data: (config.data as FormData).get('name'), msg: '' },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }))
    client.getInstance().defaults.adapter = adapter

    const fd1 = new FormData()
    fd1.append('name', 'a')
    const fd2 = new FormData()
    fd2.append('name', 'b')

    await expect(Promise.all([client.post('/upload', fd1), client.post('/upload', fd2)])).resolves.toEqual(['a', 'b'])
    expect(adapter).toHaveBeenCalledTimes(2)
  })
})
