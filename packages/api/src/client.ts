import type { AxiosInstance, AxiosRequestConfig, AxiosResponse } from 'axios'
import type { AxiosCreate, Code, RequestPromise } from './types'
import Request from './request'

export interface HttpMethods {
  get: <T = any, D = any>(url: string, params?: any, config?: AxiosRequestConfig) => RequestPromise<T>
  post: <T = any, D = any>(url: string, data?: D, config?: AxiosRequestConfig) => RequestPromise<T>
  put: <T = any, D = any>(url: string, data?: D, config?: AxiosRequestConfig) => RequestPromise<T>
  del: <T = any, D = any>(url: string, params?: any, config?: AxiosRequestConfig) => RequestPromise<T>
  getDown: <T = any, D = any>(url: string, params?: any, config?: AxiosRequestConfig) => Promise<AxiosResponse<T, D>>
  postDown: <T = any, D = any>(url: string, data?: D, config?: AxiosRequestConfig) => Promise<AxiosResponse<T, D>>
  getDownFile: <T = any, D = any>(url: string, params?: any, config?: AxiosRequestConfig) => Promise<AxiosResponse<T, D>>
  postDownFile: <T = any, D = any>(url: string, data?: D, config?: AxiosRequestConfig) => Promise<AxiosResponse<T, D>>
}

export interface HttpClientOptions extends Pick<AxiosCreate,
  'timeout' | 'statusMsg' | 'successCodes' | 'batch' | 'maxCount' | 'handleError' | 'onApiError'
> {
  baseURL: string
  /** 获取 Token 回调（写入 Authorization 请求头） */
  getToken?: () => string | undefined
  /** 额外请求头回调 */
  extraHeaders?: () => Record<string, any> | undefined
  /** 登录态失效业务码，默认 [401] */
  loginExpiredCodes?: Array<Code>
  /** 无权限业务码，默认 [403] */
  noPermissionCodes?: Array<Code>
  /** 额外不触发 onMessage 提示的业务码（登录失效与无权限码默认已静默） */
  silentCodes?: Array<Code>
  /** 需要直接返回完整响应信封（跳过默认 code 校验）的接口 URL 列表 */
  rawResponseUrls?: string[]
  /** 下载文件返回 JSON 错误时需走 onLoginExpired / onNoPermission 的 code，默认取登录失效码与无权限码合集 */
  downloadErrorCodes?: Array<Code>
  /** 非静默错误的消息提示回调（业务注入 ElMessage / Toast） */
  onMessage?: (msg: string, code: Code) => void
  /** 登录失效回调 */
  onLoginExpired?: (msg: string, code: Code) => void
  /** 无权限回调 */
  onNoPermission?: (msg: string, code: Code) => void
  /** 其他业务错误码回调（在 statusMsg 中配置的 code 触发） */
  onBizCodeError?: (msg: string, code: Code) => void
  /** HTTP 状态错误回调 */
  onHttpError?: (msg: string, status: Code) => void
  /** 额外自定义响应处理，与 rawResponseUrls 任一命中即返回 true 时直接 resolve 完整响应体 */
  handleResponse?: (response: any) => boolean | undefined
}

export interface HttpClient extends HttpMethods {
  /** Request 类实例（可调用 removePending 等） */
  instance: Request
  /** 原生 Axios 实例 */
  axios: AxiosInstance
}

function includesCode(list: Array<Code>, code: Code): boolean {
  return list.some(item => Number(item) === Number(code))
}

/**
 * 创建整合后的公共请求客户端，内置错误码静默过滤、特殊 URL 原始返回与全套已绑定泛型方法
 * @param options 客户端配置与业务回调
 */
export function createHttpClient(options: HttpClientOptions): HttpClient {
  const loginExpiredCodes = options.loginExpiredCodes ?? [401]
  const noPermissionCodes = options.noPermissionCodes ?? [403]
  const downloadErrorCodes = options.downloadErrorCodes ?? [...loginExpiredCodes, ...noPermissionCodes]
  const rawUrlSet = new Set(options.rawResponseUrls || [])

  const statusMsg: Record<string, string> = { ...(options.statusMsg || {}) }

  // 确保自定义的登录失效 / 无权限码即使未在 statusMsg 声明也能进入 CustomCodeErrorCallback 分支
  for (const code of [...loginExpiredCodes, ...noPermissionCodes]) {
    if (!Object.prototype.hasOwnProperty.call(statusMsg, String(code))) {
      statusMsg[String(code)] = ''
    }
  }

  const handleCustomCodeError = (msg: string, code: Code) => {
    if (includesCode(loginExpiredCodes, code)) {
      options.onLoginExpired?.(msg, code)
    }
    else if (includesCode(noPermissionCodes, code)) {
      options.onNoPermission?.(msg, code)
    }
    else {
      options.onBizCodeError?.(msg, code)
    }
  }

  const instance = new Request({
    baseURL: options.baseURL,
    timeout: options.timeout,
    statusMsg,
    successCodes: options.successCodes,
    batch: options.batch,
    maxCount: options.maxCount,
    handleError: options.handleError,
    onApiError: options.onApiError,
    getTokenCallback: options.getToken,
    setSystemHeaders: options.extraHeaders,
    downloadFileErrorCodes: downloadErrorCodes,
    handleResponse: (res: any) => {
      const rawUrl = String(res?.config?.url || '')
      const cleanUrl = rawUrl.split('?')[0]

      if (rawUrlSet.has(rawUrl) || rawUrlSet.has(cleanUrl)) {
        return true
      }

      return options.handleResponse ? options.handleResponse(res) : false
    },
    handleMessage: (msg: string, code: Code) => {
      const isSilent = includesCode(loginExpiredCodes, code)
        || includesCode(noPermissionCodes, code)
        || (options.silentCodes ? includesCode(options.silentCodes, code) : false)

      if (!isSilent) {
        options.onMessage?.(msg, code)
      }
    },
    CustomCodeErrorCallback: handleCustomCodeError,
    CustomHttpErrorCallback: options.onHttpError,
  })

  return {
    instance,
    axios: instance.getInstance(),
    get: <T = any, D = any>(url: string, params?: any, config?: AxiosRequestConfig) =>
      instance.get<T, D>(url, params, config),
    post: <T = any, D = any>(url: string, data?: D, config?: AxiosRequestConfig) =>
      instance.post<T, D>(url, data, config),
    put: <T = any, D = any>(url: string, data?: D, config?: AxiosRequestConfig) =>
      instance.put<T, D>(url, data, config),
    del: <T = any, D = any>(url: string, params?: any, config?: AxiosRequestConfig) =>
      instance.del<T, D>(url, params, config),
    getDown: <T = any, D = any>(url: string, params?: any, config?: AxiosRequestConfig) =>
      instance.getDown<T, D>(url, params, config),
    postDown: <T = any, D = any>(url: string, data?: D, config?: AxiosRequestConfig) =>
      instance.postDown<T, D>(url, data, config),
    getDownFile: <T = any, D = any>(url: string, params?: any, config?: AxiosRequestConfig) =>
      instance.getDownFile<T, D>(url, params, config),
    postDownFile: <T = any, D = any>(url: string, data?: D, config?: AxiosRequestConfig) =>
      instance.postDownFile<T, D>(url, data, config),
  }
}
