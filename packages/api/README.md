# @lingshugroup/corekit-api

纯 TypeScript Axios 请求封装（不依赖任何 UI 框架），内置重复请求复用、并发池、业务码/HTTP/网络错误分类回调与文件下载。业务码文案通过 `statusMsg` 注入，核心包不内置任何业务码。

## 安装与导入

```bash
pnpm add @lingshugroup/corekit-api
```

```ts
import Request, { createHttpClient, resolveBaseUrl } from '@lingshugroup/corekit-api'
```

## 方式一：createHttpClient（推荐，多项目装配）

一次注入 token、提示、登录失效、无权限、错误上报等回调，返回已绑定上下文的全套请求方法：

```ts
import { createHttpClient, resolveBaseUrl } from '@lingshugroup/corekit-api'
import { createApiErrorReporter } from '@lingshugroup/corekit-monitor' // 可选，需单独安装

const http = createHttpClient({
  baseURL: resolveBaseUrl('/api', 'https://api.example.com', '[["/api", "http://127.0.0.1:8080"]]'),
  getToken: () => localStorage.getItem('token') || undefined,
  statusMsg: {
    601: '请先登录',
    5002: '登录失效，请重新登录',
  },
  loginExpiredCodes: [401, 601, 5002],
  rawResponseUrls: ['/api/import'],
  onMessage: (msg, code) => console.warn(`请求错误(${code}): ${msg}`),
  onLoginExpired: () => window.location.assign('/login'),
  onNoPermission: () => console.warn('无权限'),
  onApiError: createApiErrorReporter(),
})

export const { get, post, put, del, getDown, postDown, getDownFile, postDownFile } = http
export default http.axios
```

### `HttpClientOptions` 配置项

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `baseURL` | `string` | **必填** | 接口基础地址 |
| `timeout` | `number` | axios 默认（0） | 请求超时时间（ms） |
| `getToken` | `() => string \| undefined` | 无 | 返回非空字符串时写入 `Authorization` 请求头 |
| `extraHeaders` | `() => Record<string, any> \| undefined` | 无 | 追加自定义请求头 |
| `statusMsg` | `Record<string, string>` | `{}` | 业务码 → 文案映射；key 命中时进入 `CustomCodeErrorCallback` 分发 |
| `loginExpiredCodes` | `Array<Code>` | `[401]` | 命中则触发 `onLoginExpired` 且默认不触发 `onMessage` |
| `noPermissionCodes` | `Array<Code>` | `[403]` | 命中则触发 `onNoPermission` 且默认不触发 `onMessage` |
| `silentCodes` | `Array<Code>` | `[]` | 额外不触发 `onMessage` 的业务码（仍上报 `onApiError`） |
| `rawResponseUrls` | `string[]` | `[]` | 命中 URL（自动忽略 query）时直接 resolve 响应体 `response.data`，跳过业务码校验 |
| `downloadErrorCodes` | `Array<Code>` | `[...loginExpiredCodes, ...noPermissionCodes]` | 下载返回 JSON 错误且 code 命中时走 `onCustomCodeError` 分发，否则走 `onMessage` |
| `onMessage` | `(msg: string, code: Code) => void` | 无 | 非静默错误提示回调 |
| `onLoginExpired` | `(msg: string, code: Code) => void` | 无 | 登录失效回调（含下载 JSON 错误） |
| `onNoPermission` | `(msg: string, code: Code) => void` | 无 | 无权限回调（含下载 JSON 错误） |
| `onBizCodeError` | `(msg: string, code: Code) => void` | 无 | 其他在 `statusMsg` 中声明的业务码回调 |
| `onHttpError` | `(msg: string, status: Code) => void` | 无 | 非业务失败的网络/超时层错误回调（对应 `CustomHttpErrorCallback`） |
| `handleResponse` | `(response) => boolean \| undefined` | 返回 `false` | 返回 `true` 时直接 resolve `response.data`，与 `rawResponseUrls` 任一命中即生效 |
| `handleError` | `(error) => boolean \| undefined` | 返回 `false` | 返回 `true` 时跳过默认 HTTP/网络错误分发，直接 reject 原 error |
| `successCodes` | `Array<Code> \| ((code: Code) => boolean)` | `[200]` | 业务成功码判定，数组使用严格 `includes` 比较 |
| `batch` | `boolean` | `false` | 开启请求并发池限流 |
| `maxCount` | `number` | `5` | `batch: true` 时最大并发数（非正数回退为 1） |
| `onApiError` | `(errorInfo: ApiErrorInfo) => void` | 无 | 统一错误上报回调（业务/HTTP/网络及下载 JSON 错误） |

## 方式二：`new Request(options)`

需要直接操作类实例、调整回调或使用 `getInstance()` 时使用。`AxiosCreate` 与 `HttpClientOptions` 的对应关系：

| `AxiosCreate` 字段 | 类型 | 默认值 | 说明 | 对应 `HttpClientOptions` |
| --- | --- | --- | --- | --- |
| `baseURL` | `string` | `''` | 接口基础地址 | `baseURL`（HttpClient 必填） |
| `timeout` | `number` | axios 默认 | 超时时间（ms） | `timeout` |
| `statusMsg` | `Record<string, string>` | `{}` | 业务码文案，key 命中触发 `CustomCodeErrorCallback` | `statusMsg` |
| `successCodes` | `Array<Code> \| ((code: Code) => boolean)` | `[200]` | 业务成功码判定 | `successCodes` |
| `handleMessage` | `(msg, code) => void` | 空函数 | 错误消息提示回调（不做静默过滤） | 内部封装为静默过滤后的 `onMessage` |
| `handleResponse` | `(response) => boolean \| undefined` | 返回 `false` | 返回 `true` 时直接 resolve `response.data` | `handleResponse` |
| `handleError` | `(error) => boolean \| undefined` | 返回 `false` | 返回 `true` 时跳过默认错误分发（取消仍直接 reject） | `handleError` |
| `getTokenCallback` | `() => string \| undefined` | 空函数 | 写入 `Authorization` 请求头 | `getToken` |
| `setSystemHeaders` | `() => Record<string, any> \| undefined` | 空函数 | 写入额外请求头 | `extraHeaders` |
| `CustomCodeErrorCallback` | `(msg, code) => void` | 空函数 | `statusMsg` key 命中时触发 | 内部拆分为 `onLoginExpired`/`onNoPermission`/`onBizCodeError` |
| `CustomHttpErrorCallback` | `(msg, status) => void` | 空函数 | 网络/超时错误触发 | `onHttpError` |
| `downloadFileErrorCodes` | `Array<Code>` | `[]` | 下载 JSON 错误中走 `CustomCodeErrorCallback` 的码 | `downloadErrorCodes` |
| `onApiError` | `(errorInfo: ApiErrorInfo) => void` | 无 | 统一错误上报 | `onApiError` |
| `batch` / `maxCount` | `boolean` / `number` | `false` / `5` | 并发池开关与上限 | `batch` / `maxCount` |

`options` 会原样传给 `axios.create(options)`，因此 `headers`、`withCredentials` 等标准 Axios 配置也会生效；`statusMsg` 等自定义字段只由本包读取，不会作为请求头或参数发送。

## 方法与返回值

`createHttpClient` 返回的 `get/post/put/del` 已绑定实例，可安全解构；返回值带 `requestMapKey`（命中防重时有值）。

| 方法 | 签名 | 成功 resolve 值 | 说明 |
| --- | --- | --- | --- |
| `get` | `(url, params?, config?)` | `body.data`（深拷贝） | `params` 优先级高于 `config.params`；参与防重复用 |
| `del` | `(url, params?, config?)` | `body.data`（深拷贝） | 底层走 HTTP `DELETE`，参数放在 `params` |
| `post` / `put` | `(url, data?, config?)` | `body.data`（深拷贝） | 参数放在请求体 `data`；参与防重复用 |
| `getDown` | `(url, params?, config?)` | 原始 `AxiosResponse` | `responseType: 'blob'`，不解析业务码；HTTP/网络错误走错误分发与 `onApiError` |
| `postDown` | `(url, data?, config?)` | 原始 `AxiosResponse` | 同上，POST 下载 |
| `getDownFile` | `(url, params?, config?)` | `AxiosResponse` | 解析文件名并触发浏览器下载；JSON 业务错误、HTTP/网络错误均走回调并 reject |
| `postDownFile` | `(url, data?, config?)` | `AxiosResponse` | 同上，POST 下载并触发浏览器下载 |
| `instance` | `Request` | - | 底层实例，可调用 `removePending` |
| `axios` | `AxiosInstance` | - | 底层 Axios 实例，可通过 `http.axios.interceptors` 扩展 |

`Request` 类实例额外提供：

- `getInstance()`：获取底层 `AxiosInstance`（可直接改 `defaults.adapter` 或加拦截器）。
- `removePending({ config, isConfig: true })` 或 `removePending({ key, isConfig: false })`：主动取消指定请求并从防重表移除；取消产生的 rejection 不触发 `handleMessage` 与 `onApiError`。

## 响应、错误与防重规则

- **默认响应信封**：期望形如 `{ code: number, data: T, msg: string }`；仅当 HTTP 状态为 2xx 且 `isSuccessCode(code)` 为真时 resolve `clone(body.data)`。
- **业务错误分发**（HTTP 200 但业务码失败）：`errorMessage` 取 `body.msg || statusMsg[code] || ''`；若 `code` 是 `statusMsg` 的 key，触发 `CustomCodeErrorCallback`；随后调用 `handleMessage` 与 `onApiError({ type: 'business', ... })`，其中 `rawError` 为随后 reject 的同一个 `Error` 实例。
- **HTTP 错误分发**：`body.msg || statusMsg[status] || STATUS_CODE_MAP[status]`；`status` 在 `statusMsg` 中则回调 `CustomCodeErrorCallback(status)`，否则当 `status === 500` 且 `body.code` 在 `statusMsg` 中时回调 `body.code`；调用 `handleMessage` 与 `onApiError({ type: 'http' })`。
- **网络/超时错误分发**：文案取 `STATUS_CODE_MAP[errCode] || error.message`，触发 `CustomHttpErrorCallback`（`onHttpError`）、`handleMessage` 与 `onApiError({ type: 'network' })`。
- **reject 形态**：业务错误与下载 JSON 错误为带 `code`、`message` 的 `Error` 对象（`onApiError` 的 `rawError` 即同一个实例）；HTTP/网络错误为原始 AxiosError；主动取消为 Axios `CanceledError`。请求 Promise 内部已标记 rejection 已处理，调用方未 `catch` 时不会额外触发全局 `unhandledrejection`。
- **防重与 FormData**：非 `Form` 类请求的 `method + url + params(或 data)`（剔除 null/undefined 后 MD5）相同则复用同一 Promise；显式表单 Content-Type 或 `FormData`/`Blob`/`ArrayBuffer` 载荷不参与防重；带 `config.signal` 的请求不参与防重也不写入防重表，避免不同调用方的取消信号互相影响。下载接口 `getDown`/`postDown`/`getDownFile`/`postDownFile` 不参与防重。

## 工具函数与命名导出

| 导出 | 说明 |
| --- | --- |
| `Request`（默认导出同名类）、`createRequest(options)` | 类与工厂函数 |
| `createHttpClient(options)` | 公共请求客户端工厂 |
| `STATUS_CODE_MAP` | 通用 HTTP 状态码文案表 |
| `resolveBaseUrl(path, baseUrl, proxyConfig?)` | 命中代理前缀（`[前缀, 目标][]` 或 JSON 字符串）时返回 `''` 走同源代理，否则返回 `baseUrl` |
| `AsyncPool` | 通用并发池类（默认并发 5） |
| `exportFile`、`DownloadFileByStream` | 下载文件工具（文件名优先取 `content-filename` 或 `content-disposition`） |
| `filterNullUndefined(obj)` | 剔除对象顶层 `null`/`undefined` 字段 |

监控上报可单独安装 `@lingshugroup/corekit-monitor`，把 `createApiErrorReporter()` 作为 `onApiError` 传入。
