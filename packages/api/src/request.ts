import type { AxiosInstance, AxiosRequestConfig, AxiosResponse } from 'axios'
import axios, { isCancel } from 'axios'
import { clone } from 'radash'
import { STATUS_CODE_MAP } from './constants'
import type {
  ApiErrorInfo,
  AxiosCreate,
  Code,
  PendingCacheMap,
  PendingRequestEntry,
  RequestPromise,
  ResponseData,
  XOR,
} from './types'
import AsyncPool from './utils/asyncPool'
import { exportFile } from './utils/file'
import { generateReqKey, isFormLikeContentType, isNonSerializablePayload } from './utils/object'

type AxiosResponseData<T, D> = AxiosResponse<ResponseData<T>, D>
type SupportedMethod = 'get' | 'post' | 'put' | 'delete'

function createBusinessError(message: string, code: Code): Error {
  return Object.assign(new Error(message), { code })
}

interface RequestContext {
  url: string
  method: string
  params?: unknown
  data?: unknown
}

export default class Request {
  #axiosInstance: AxiosInstance
  #pendingMap: PendingCacheMap = new Map()

  asyncPool: AsyncPool
  batch: boolean
  maxCount: number

  statusMsg: Record<string, string>
  successCodes: Array<Code> | ((code: Code) => boolean)
  handleMessage: (msg: string, code: Code) => void
  handleResponse: (response: any) => boolean | undefined
  handleError: (error: any) => boolean | undefined
  getTokenCallback: () => string | undefined
  setSystemHeaders: () => Record<string, any> | undefined
  CustomCodeErrorCallback: (msg: string, code: Code) => void
  CustomHttpErrorCallback: (msg: string, status: Code) => void
  downloadFileErrorCodes: Array<Code>
  onApiError?: (errorInfo: ApiErrorInfo) => void

  constructor(options: AxiosCreate) {
    this.#axiosInstance = axios.create(options)

    this.statusMsg = { ...options.statusMsg }
    this.successCodes = options.successCodes || [200]
    this.batch = options.batch ?? false
    this.maxCount = options.maxCount ?? 5
    this.asyncPool = new AsyncPool(this.maxCount)

    this.handleResponse = options.handleResponse || (() => false)
    this.handleError = options.handleError || (() => false)
    this.getTokenCallback = options.getTokenCallback || (() => undefined)
    this.setSystemHeaders = options.setSystemHeaders || (() => undefined)
    this.CustomCodeErrorCallback = options.CustomCodeErrorCallback || (() => undefined)
    this.CustomHttpErrorCallback = options.CustomHttpErrorCallback || (() => undefined)
    this.downloadFileErrorCodes = options.downloadFileErrorCodes || []
    this.handleMessage = options.handleMessage || (() => undefined)
    this.onApiError = options.onApiError

    this.initAxiosInterceptors()
  }

  getInstance(): AxiosInstance {
    return this.#axiosInstance
  }

  private initAxiosInterceptors(): void {
    this.#axiosInstance.interceptors.request.use(
      (config) => {
        const token = this.getTokenCallback()

        if (token) {
          config.headers.Authorization = token
        }

        const extraHeaders = this.setSystemHeaders()

        if (extraHeaders) {
          for (const key in extraHeaders) {
            config.headers[key] = extraHeaders[key]
          }
        }

        return config
      },
      error => Promise.reject(error),
    )
  }

  private isSuccessCode(code: Code): boolean {
    if (typeof this.successCodes === 'function') {
      return Boolean(this.successCodes(code))
    }

    return this.successCodes.includes(code)
  }

  private send<T, D>(
    method: SupportedMethod,
    url: string,
    data: D | undefined,
    config: AxiosRequestConfig,
  ): Promise<AxiosResponseData<T, D>> {
    switch (method) {
      case 'get': return this.#axiosInstance.get(url, config)
      case 'delete': return this.#axiosInstance.delete(url, config)
      case 'put': return this.#axiosInstance.put(url, data, config)
      case 'post': return this.#axiosInstance.post(url, data, config)
    }
  }

  private disposeRequest<T = any, D = any>(
    fetchFun: Promise<AxiosResponseData<T, D>>,
    mapKey: string,
    reqCtx: RequestContext,
    entry?: PendingRequestEntry,
  ): RequestPromise<T> {
    const cleanup = () => {
      if (entry && this.#pendingMap.get(mapKey) === entry)
        this.#pendingMap.delete(mapKey)
      entry?.cleanup?.()
    }

    const FetchAPI: RequestPromise<T> = new Promise<T>((resolve, reject) => {
      const task = fetchFun.then(
        res => this.handleSuccessResponse<T, D>(res, reqCtx),
        err => this.handleFailedRequest<T>(err, reqCtx),
      )

      task.then(
        (value) => {
          cleanup()
          resolve(value)
        },
        (reason) => {
          cleanup()
          reject(reason)
        },
      )
    })

    return FetchAPI
  }

  private async handleSuccessResponse<T, D>(res: AxiosResponseData<T, D>, reqCtx: RequestContext): Promise<T> {
    if (this.handleResponse && this.handleResponse(res)) {
      return res.data as any
    }

    const { status, data } = res
    const body: Partial<ResponseData<T>> = data || {}
    const { code, msg } = body

    if (status === 200 && this.isSuccessCode(code as Code)) {
      return clone(body.data as T)
    }

    const errorMessage: string = msg || (code !== undefined ? this.statusMsg[String(code)] : '') || ''

    if (code !== undefined && Object.prototype.hasOwnProperty.call(this.statusMsg, String(code))) {
      this.CustomCodeErrorCallback(errorMessage, code as Code)
    }

    this.handleMessage(errorMessage, code as Code)

    this.onApiError?.({
      type: 'business',
      url: reqCtx.url || res.config?.url || '',
      method: reqCtx.method || res.config?.method || '',
      code: code as Code,
      message: errorMessage,
      response: res,
      params: reqCtx.params ?? res.config?.params,
      data: reqCtx.data ?? res.config?.data,
    })

    throw createBusinessError(errorMessage, code as Code)
  }

  private handleFailedRequest<T>(error: any, reqCtx: RequestContext): Promise<T> {
    if (isCancel(error))
      return Promise.reject(error)

    if (this.handleError && this.handleError(error)) {
      return Promise.reject(error)
    }

    const cfg: AxiosRequestConfig = error?.config || {}
    const url = reqCtx.url || cfg.url || ''
    const method = reqCtx.method || cfg.method || ''
    const params = reqCtx.params ?? cfg.params
    const data = reqCtx.data ?? cfg.data

    if (error?.response) {
      const { status, data: resData } = error.response
      const bodyMsg = resData && typeof resData === 'object' ? resData.msg : ''
      const bodyCode = resData && typeof resData === 'object' ? resData.code : undefined
      const codeErrorMessage: string = bodyMsg || this.statusMsg[String(status)] || STATUS_CODE_MAP[String(status)] || ''
      const msgCode = bodyCode ?? status

      if (Object.prototype.hasOwnProperty.call(this.statusMsg, String(status))) {
        this.CustomCodeErrorCallback(codeErrorMessage, status)
      }
      else if (status === 500 && bodyCode !== undefined && Object.prototype.hasOwnProperty.call(this.statusMsg, String(bodyCode))) {
        this.CustomCodeErrorCallback(codeErrorMessage, bodyCode)
      }

      this.handleMessage(codeErrorMessage, msgCode)

      this.onApiError?.({
        type: 'http',
        url,
        method,
        code: msgCode,
        message: codeErrorMessage,
        rawError: error,
        response: error.response,
        params,
        data,
      })
    }
    else {
      const errCode = error?.code ?? ''
      const httpErrorMessage: string = STATUS_CODE_MAP[String(errCode)] || error?.message || ''

      this.CustomHttpErrorCallback(httpErrorMessage, errCode)
      this.handleMessage(httpErrorMessage, errCode)

      this.onApiError?.({
        type: 'network',
        url,
        method,
        code: errCode,
        message: httpErrorMessage,
        rawError: error,
        response: undefined,
        params,
        data,
      })
    }

    return Promise.reject(error)
  }

  private requestCache<T = any, D = any>(
    method: SupportedMethod,
    url: string,
    data: D | undefined,
    requestConfig: AxiosRequestConfig,
  ): RequestPromise<T> {
    const config: AxiosRequestConfig = { ...requestConfig }

    if (isFormLikeContentType(config) || isNonSerializablePayload(config.data) || isNonSerializablePayload(config.params)) {
      return this.disposeRequest<T, D>(this.send<T, D>(method, url, data, config), '', { url, method, params: config.params, data })
    }

    const mapKey = generateReqKey({ method, url, params: config.params, data })
    const pendingRequest = this.#pendingMap.get(mapKey)

    if (pendingRequest) {
      return pendingRequest.request
    }

    const abortController = new AbortController()
    const externalSignal = config.signal
    const onExternalAbort = () => abortController.abort()

    if (externalSignal) {
      if (externalSignal.aborted)
        abortController.abort()
      else
        externalSignal.addEventListener?.('abort', onExternalAbort, { once: true })
    }

    config.signal = abortController.signal

    const reqCtx: RequestContext = {
      url,
      method,
      params: config.params,
      data,
    }

    const entry: PendingRequestEntry = {
      request: undefined as unknown as RequestPromise<T>,
      abort: () => abortController.abort(),
      cleanup: () => externalSignal?.removeEventListener?.('abort', onExternalAbort),
    }

    const fetchAPI = () => this.disposeRequest<T, D>(this.send<T, D>(method, url, data, config), mapKey, reqCtx, entry)

    const asyncFetch: RequestPromise<T> = this.batch
      ? this.asyncPool.addAndExecute(fetchAPI)
      : fetchAPI()

    asyncFetch.requestMapKey = mapKey
    entry.request = asyncFetch

    this.#pendingMap.set(mapKey, entry)

    return asyncFetch
  }

  removePending(
    options: XOR<{ config: AxiosRequestConfig, isConfig: true }, { key: string, isConfig: false }>,
  ): void {
    const mapKey = options.isConfig ? generateReqKey(options.config) : options.key
    const pending = this.#pendingMap.get(mapKey)

    if (pending) {
      pending.abort()
      pending.cleanup?.()
      this.#pendingMap.delete(mapKey)
    }
  }

  get<T = any, D = any>(url: string, params?: any, config?: AxiosRequestConfig): RequestPromise<T> {
    const requestConfig: AxiosRequestConfig = { ...config, params: params !== undefined ? params : config?.params }

    return this.requestCache<T, D>('get', url, undefined, requestConfig)
  }

  post<T = any, D = any>(url: string, data?: D, config?: AxiosRequestConfig): RequestPromise<T> {
    return this.requestCache<T, D>('post', url, data, { ...config })
  }

  put<T = any, D = any>(url: string, data?: D, config?: AxiosRequestConfig): RequestPromise<T> {
    return this.requestCache<T, D>('put', url, data, { ...config })
  }

  del<T = any, D = any>(url: string, params?: any, config?: AxiosRequestConfig): RequestPromise<T> {
    const requestConfig: AxiosRequestConfig = { ...config, params: params !== undefined ? params : config?.params }

    return this.requestCache<T, D>('delete', url, undefined, requestConfig)
  }

  getDown<T = any, D = any>(url: string, params?: any, config?: AxiosRequestConfig): Promise<AxiosResponse<T, D>> {
    return this.#axiosInstance.get(url, { ...config, params: params !== undefined ? params : config?.params, responseType: 'blob' })
  }

  postDown<T = any, D = any>(url: string, data?: D, config?: AxiosRequestConfig): Promise<AxiosResponse<T, D>> {
    return this.#axiosInstance.post(url, data, { ...config, responseType: 'blob' })
  }

  getDownFile<T = any, D = any>(url: string, params?: any, config?: AxiosRequestConfig): Promise<AxiosResponse<T, D>> {
    return exportFile(this.#axiosInstance.get(url, { ...config, params: params !== undefined ? params : config?.params, responseType: 'blob' }), {
      errorCodes: this.downloadFileErrorCodes,
      onCustomCodeError: this.CustomCodeErrorCallback,
      onMessage: this.handleMessage,
      onApiError: this.onApiError,
      context: { url, method: 'get', params: params !== undefined ? params : config?.params },
    }) as Promise<AxiosResponse<T, D>>
  }

  postDownFile<T = any, D = any>(url: string, data?: D, config?: AxiosRequestConfig): Promise<AxiosResponse<T, D>> {
    return exportFile(this.#axiosInstance.post(url, data, { ...config, responseType: 'blob' }), {
      errorCodes: this.downloadFileErrorCodes,
      onCustomCodeError: this.CustomCodeErrorCallback,
      onMessage: this.handleMessage,
      onApiError: this.onApiError,
      context: { url, method: 'post', data },
    }) as Promise<AxiosResponse<T, D>>
  }
}

export function createRequest(options: AxiosCreate): Request {
  return new Request(options)
}

export { Request }
