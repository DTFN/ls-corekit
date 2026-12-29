export type Method = 'get' | 'post' | 'put' | 'delete'

export type Code = string | number

export interface BatchRequest {
  batch?: boolean
  maxCount?: number
}

export interface Cache {
  cache?: boolean
  maxCacheCount?: number
  expireTime?: number
}

export type ApiErrorType = 'business' | 'http' | 'network'

export interface ApiErrorInfo {
  type: ApiErrorType
  url: string
  method: string
  code: Code
  message: string
  rawError?: unknown
  response?: unknown
  params?: unknown
  data?: unknown
}

export interface ResponseData<D = any, C extends Code = number> {
  code: C
  data: D
  msg: string
}

export type RequestPromise<T = any> = Promise<T> & { requestMapKey?: string }

export interface PendingRequestEntry {
  request: RequestPromise
  abort: () => void
  cleanup?: () => void
}

export type PendingCacheMap = Map<string, PendingRequestEntry>

export type Without<T, U> = { [P in Exclude<keyof T, keyof U>]?: never }

export type XOR<T, U> = (Without<T, U> & U) | (Without<U, T> & T)

export interface AxiosCreate extends BatchRequest {
  baseURL?: string
  timeout?: number
  /** 业务状态码提示映射，key 命中时同时触发 CustomCodeErrorCallback */
  statusMsg?: Record<string, string>
  /** 自定义成功业务码，默认 [200] */
  successCodes?: Array<Code> | ((code: Code) => boolean)
  /** 消息提示回调，由调用方注入 */
  handleMessage?: (msg: string, code: Code) => void
  /** 自定义处理成功响应，返回 true 时直接 resolve response.data */
  handleResponse?: (response: any) => boolean | undefined
  /** 自定义处理请求异常，返回 true 时跳过默认错误分发 */
  handleError?: (error: any) => boolean | undefined
  /** 获取 Token 回调，非空时写入 Authorization 请求头 */
  getTokenCallback?: () => string | undefined
  /** 设置额外请求头回调 */
  setSystemHeaders?: () => Record<string, any> | undefined
  /** 业务错误码回调 */
  CustomCodeErrorCallback?: (msg: string, code: Code) => void
  /** HTTP / 网络层错误回调 */
  CustomHttpErrorCallback?: (msg: string, status: Code) => void
  /** 文件下载返回 JSON 错误时，需走 CustomCodeErrorCallback 的业务码 */
  downloadFileErrorCodes?: Array<Code>
  /** 接口错误统一上报回调 */
  onApiError?: (errorInfo: ApiErrorInfo) => void
}

export type FileSuffix = 'csv' | 'pdf' | 'doc' | 'docx' | 'xls' | 'xlsx' | 'txt'
