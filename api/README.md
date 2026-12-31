# @lingshugroup/corekit-api

## 功能说明

基于 Axios 的纯 TypeScript 请求封装，不依赖 UI 框架：

- 默认解析 `{ code, data, msg }` 响应信封，成功时直接返回 `data`（深拷贝）
- 重复请求复用同一 Promise，支持 `AbortController` / `removePending` 主动取消
- 可选并发池限流（`batch` / `maxCount`）
- 业务码、HTTP、网络错误分类回调，统一 `onApiError` 上报；登录失效/无权限默认静默
- 文件下载（原始 Blob 与自动触发浏览器下载两种模式），下载返回 JSON 错误时同样走回调与上报
- 业务码文案全部由调用方通过 `statusMsg` 注入，核心包不内置业务码

可选搭配 `@lingshugroup/corekit-monitor`（独立安装）：提供 Sentry 兼容监控初始化与带敏感数据脱敏的接口错误上报器。

## 安装

环境要求：Node.js >= 18；本包仅提供 ESM（`type: "module"`，目标 `es2020`），不支持 `require()`。TypeScript 建议使用 `moduleResolution: "bundler"` 或 `"nodenext"`。

本包构建时将 `axios` 外部化（依赖 `^1.6.2`）。先检查项目中是否已安装 `axios`：

```bash
pnpm ls axios
# 或 npm ls axios / yarn list --pattern axios
```

- **已安装且版本满足 `^1.6.2`（>= 1.6.2 且 < 2）**：无需重复安装 `axios`，只安装本包即可：

  ```bash
  pnpm add @lingshugroup/corekit-api
  # 或 npm install @lingshugroup/corekit-api / yarn add @lingshugroup/corekit-api
  ```

- **未安装或版本低于 1.6.2**：请补充安装 `axios`，与本包一起执行：

  ```bash
  pnpm add @lingshugroup/corekit-api axios
  # 或 npm install @lingshugroup/corekit-api axios
  # 或 yarn add @lingshugroup/corekit-api axios
  ```

`crypto-js`、`radash` 随包自动安装。如需接口错误上报，再安装 `@lingshugroup/corekit-monitor`。

若使用私有镜像，确保可解析 `@lingshugroup` scope（例如 `pnpm config set @lingshugroup:registry https://registry.npmmirror.com/`）。包名只有一层斜杠，不要写成 `@lingshugroup/corekit/api`。

```ts
import Request, { createHttpClient, resolveBaseUrl } from '@lingshugroup/corekit-api'
import type { HttpClientOptions, ApiErrorInfo, ResponseData } from '@lingshugroup/corekit-api'
```

## 使用方式

### 1. 集中装配客户端

在 `src/utils/http.ts` 中装配一次并导出：

```ts
import { createHttpClient, resolveBaseUrl } from '@lingshugroup/corekit-api'
import { createApiErrorReporter, initMonitor } from '@lingshugroup/corekit-monitor' // 可选

initMonitor({ dsn: '<your-sentry-dsn>', enabled: true, environment: 'production' })

export const http = createHttpClient({
  baseURL: resolveBaseUrl('/api', 'https://api.example.com', '[["/api", "http://127.0.0.1:8080"]]'),
  timeout: 10000,
  getToken: () => localStorage.getItem('token') || undefined,
  extraHeaders: () => ({ 'X-App-Version': '1.0.0' }),
  statusMsg: {
    601: '请先登录',
    5002: '登录失效，请重新登录',
    10001: '参数错误',
  },
  loginExpiredCodes: [401, 601, 5002],
  noPermissionCodes: [403],
  silentCodes: [10001],
  rawResponseUrls: ['/api/import'],
  batch: true,
  maxCount: 5,
  onMessage: (msg, code) => console.warn(`请求错误(${code}): ${msg}`),
  onLoginExpired: () => window.location.assign('/login'),
  onNoPermission: () => console.warn('无权限'),
  onBizCodeError: (msg, code) => console.warn(`业务错误(${code}): ${msg}`),
  onHttpError: (msg, status) => console.warn(`网络错误(${status}): ${msg}`),
  onApiError: createApiErrorReporter(),
})

export const { get, post, put, del, getDown, postDown, getDownFile, postDownFile } = http
export default http.axios
```

`createHttpClient` 返回的方法已绑定实例，可直接解构，泛型参数完整保留。

### 2. `HttpClientOptions` 配置项

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `baseURL` | `string` | **必填** | 接口基础地址；命中代理前缀时可传 `''` 走同源代理 |
| `timeout` | `number` | axios 默认（0） | 超时时间（ms） |
| `getToken` | `() => string \| undefined` | 无 | 非空时原样写入 `Authorization` 请求头（不自动加 `Bearer `） |
| `extraHeaders` | `() => Record<string, any> \| undefined` | 无 | 追加自定义请求头 |
| `statusMsg` | `Record<string, string>` | `{}` | 业务码 → 文案映射；key 命中时进入特殊码分发 |
| `successCodes` | `Array<Code> \| ((code: Code) => boolean)` | `[200]` | 业务成功码判定，数组用严格 `includes` 比较 |
| `loginExpiredCodes` | `Array<Code>` | `[401]` | 命中触发 `onLoginExpired`，默认静默 |
| `noPermissionCodes` | `Array<Code>` | `[403]` | 命中触发 `onNoPermission`，默认静默 |
| `silentCodes` | `Array<Code>` | `[]` | 额外不触发 `onMessage` 的业务码（仍上报 `onApiError`） |
| `rawResponseUrls` | `string[]` | `[]` | 命中 URL（忽略 query）时直接 resolve `response.data`，跳过业务码校验 |
| `downloadErrorCodes` | `Array<Code>` | `[...loginExpiredCodes, ...noPermissionCodes]` | 下载 JSON 错误中走 `onLoginExpired` / `onNoPermission` 的码 |
| `handleResponse` | `(response) => boolean \| undefined` | 返回 `false` | 返回 `true` 时直接 resolve `response.data`，与 `rawResponseUrls` 任一命中即生效 |
| `handleError` | `(error) => boolean \| undefined` | 返回 `false` | 返回 `true` 时跳过默认 HTTP/网络错误分发，直接 reject 原 error |
| `batch` | `boolean` | `false` | 开启并发池限流 |
| `maxCount` | `number` | `5` | `batch: true` 时的最大并发数（非正数回退为 1） |
| `onMessage` | `(msg: string, code: Code) => void` | 无 | 非静默错误提示回调 |
| `onLoginExpired` | `(msg: string, code: Code) => void` | 无 | 登录失效回调（含下载 JSON 错误） |
| `onNoPermission` | `(msg: string, code: Code) => void` | 无 | 无权限回调（含下载 JSON 错误） |
| `onBizCodeError` | `(msg: string, code: Code) => void` | 无 | 其他在 `statusMsg` 中声明的业务码回调 |
| `onHttpError` | `(msg: string, status: Code) => void` | 无 | 网络/超时错误回调 |
| `onApiError` | `(errorInfo: ApiErrorInfo) => void` | 无 | 统一错误上报回调 |

### 3. 请求方法与泛型

| 方法 | 签名 | 成功 resolve 值 | 说明 |
| --- | --- | --- | --- |
| `get` | `(url, params?, config?)` | `body.data`（深拷贝） | `params` 优先级高于 `config.params`；参与防重与并发池 |
| `del` | `(url, params?, config?)` | `body.data`（深拷贝） | 底层 HTTP `DELETE`，参数放 `params` |
| `post` / `put` | `(url, data?, config?)` | `body.data`（深拷贝） | 参数放请求体 `data`；参与防重与并发池 |
| `getDown` / `postDown` | `(url, params\|data?, config?)` | 原始 `AxiosResponse` | `responseType: 'blob'`，不解析业务码、不触发错误回调 |
| `getDownFile` / `postDownFile` | `(url, params\|data?, config?)` | `AxiosResponse` | 解析文件名并触发浏览器下载；JSON 错误体走回调并 reject |
| `instance` / `axios` | `Request` / `AxiosInstance` | - | 底层实例，可调用 `removePending` 或扩展拦截器 |

```ts
import { get, post, put, del } from '@/utils/http'

interface UserInfo { id: number, name: string }

await get<UserInfo>('/user/info', { id: 1 })
await get<UserInfo>('/user/info', undefined, { params: { id: 1 }, timeout: 5000 })
await post<{ id: number }>('/user/create', { name: '张三' })
await put<null>('/user/update', { id: 1, name: '李四' })
await del<null>('/user/remove', { id: 1 })
```

第三个参数支持全部标准 `AxiosRequestConfig`（`headers`、`signal`、`withCredentials` 等）；自定义字段不会作为请求参数发送。

### 4. 防重、取消与并发限流

```ts
import { http } from '@/utils/http'

const p1 = http.get('/dict/list', { type: 'city' })
const p2 = http.get('/dict/list', { type: 'city' })
console.log(p1 === p2) // true（并发相同请求复用）

const controller = new AbortController()
http.get('/report/slow', undefined, { signal: controller.signal })
controller.abort()

if (p1.requestMapKey)
  http.instance.removePending({ key: p1.requestMapKey, isConfig: false })

http.instance.removePending({
  config: { method: 'get', url: '/dict/list', params: { type: 'city' } },
  isConfig: true,
})
```

防重键为 `method + url + params(或 data)` 剔除顶层 `null`/`undefined` 后的 MD5。`FormData`/`Blob`/`ArrayBuffer` 载荷、显式表单 `Content-Type` 及下载方法不参与防重；外部 `signal` 会与内部信号合并。开启 `batch: true` 后请求通过 `AsyncPool` 排队，同时执行数不超过 `maxCount`。

### 5. 下载文件

```ts
import { getDownFile, postDownFile, getDown } from '@/utils/http'

await getDownFile('/export/excel', { month: '2026-01' })
await postDownFile('/export/pdf', { ids: [1, 2] })

const res = await getDown<Blob>('/export/custom', { id: 1 })
const url = URL.createObjectURL(new Blob([res.data], { type: res.headers['content-type'] }))
```

`getDownFile` / `postDownFile` 仅用于浏览器环境，文件名优先取响应头 `content-filename`，其次 `content-disposition`；缺失时 reject `Missing filename in response header: ...`。返回 `application/json` 的 Blob 视为下载失败：取 `res.msg || '文件下载失败，请稍后再试！'`，命中 `downloadErrorCodes` 走 `onLoginExpired`/`onNoPermission`，否则走 `onMessage`，同时上报 `onApiError({ type: 'business', ... })` 并 reject 带 `code` 的 `Error`。

### 6. 响应与错误处理

默认仅当 HTTP `status === 200` 且 `isSuccessCode(code)` 为真时 resolve `clone(body.data)`。自定义成功码与原始返回：

```ts
const http = createHttpClient({
  baseURL: '/api',
  successCodes: [200, 0],
  rawResponseUrls: ['/api/order/import'],
  handleResponse: res => Boolean(res.config.headers['x-raw-response']),
  handleError: err => err?.config?.url === '/health/check',
})
```

| 错误类型 | 判定 | 回调顺序 | reject 对象 | `onApiError.type` |
| --- | --- | --- | --- | --- |
| 业务错误 | HTTP 200 且业务码失败 | `statusMsg` 命中码 → `onLoginExpired`/`onNoPermission`/`onBizCodeError` → 非静默 `onMessage` → `onApiError` | `Error` + `code`（`msg \|\| statusMsg[code] \|\| ''`） | `'business'` |
| HTTP 错误 | 非成功 HTTP 状态 | `statusMsg[status]` 命中则业务回调（500 且 `statusMsg[body.code]` 命中则用 `body.code`）→ `onMessage` → `onApiError` | 原始 `AxiosError` | `'http'` |
| 网络/超时 | 无响应 | `onHttpError` → `onMessage` → `onApiError` | 原始 `AxiosError` | `'network'` |
| 主动取消 | `AbortController` / `removePending` | 无 | `CanceledError` | 不上报 |

业务错误文案优先级为 `body.msg > statusMsg[code]`；HTTP 错误文案为 `body.msg || statusMsg[status] || STATUS_CODE_MAP[status]`；网络错误文案为 `STATUS_CODE_MAP[errCode] || error.message`。`loginExpiredCodes` / `noPermissionCodes` 会自动补入内部 `statusMsg`，未配置文案也能触发对应回调。

```ts
try {
  return await get('/order/detail', { id: 1 })
}
catch (error) {
  const err = error as Error & { code?: string | number }
  console.error(err.code, err.message)
}
```

`ApiErrorInfo` 结构：`{ type, url, method, code, message, rawError?, response?, params?, data? }`。

### 7. 直接使用 `new Request(options)`

需要直接操作类实例时使用 `new Request(options)` 或 `createRequest(options)`。`options` 原样传给 `axios.create(options)`，标准 Axios 配置同样生效：

| `AxiosCreate` 字段 | 默认值 | 说明 | 对应 `HttpClientOptions` |
| --- | --- | --- | --- |
| `baseURL` | `''` | 接口基础地址 | `baseURL`（必填） |
| `timeout` | axios 默认 | 超时时间（ms） | `timeout` |
| `statusMsg` | `{}` | 业务码文案，key 命中触发 `CustomCodeErrorCallback` | `statusMsg` |
| `successCodes` | `[200]` | 业务成功码判定 | `successCodes` |
| `handleMessage` | 空函数 | 错误消息提示（不做静默过滤） | 静默过滤后的 `onMessage` |
| `handleResponse` | 返回 `false` | 返回 `true` 时直接 resolve `response.data` | `handleResponse` |
| `handleError` | 返回 `false` | 返回 `true` 时跳过默认错误分发（取消仍直接 reject） | `handleError` |
| `getTokenCallback` | 空函数 | 写入 `Authorization` 请求头 | `getToken` |
| `setSystemHeaders` | 空函数 | 写入额外请求头 | `extraHeaders` |
| `CustomCodeErrorCallback` | 空函数 | `statusMsg` key 命中时触发 | `onLoginExpired` / `onNoPermission` / `onBizCodeError` |
| `CustomHttpErrorCallback` | 空函数 | 网络/超时错误触发 | `onHttpError` |
| `downloadFileErrorCodes` | `[]` | 下载 JSON 错误中走 `CustomCodeErrorCallback` 的码 | `downloadErrorCodes` |
| `onApiError` | 无 | 统一错误上报 | `onApiError` |
| `batch` / `maxCount` | `false` / `5` | 并发池开关与上限 | `batch` / `maxCount` |

```ts
import Request from '@lingshugroup/corekit-api'

const request = new Request({
  baseURL: '/api',
  statusMsg: { 401: '请先登录', 10001: '参数错误' },
  handleMessage: (msg, code) => console.warn(`错误(${code}): ${msg}`),
  CustomCodeErrorCallback: (msg, code) => {
    if (code === 401) window.location.assign('/login')
  },
  getTokenCallback: () => localStorage.getItem('token') || undefined,
  downloadFileErrorCodes: [401],
  onApiError: info => console.error(info),
})

request.getInstance().interceptors.response.use(res => res)
request.statusMsg['20001'] = '自定义错误'
await request.get('/user/info', { id: 1 })
await request.getDownFile('/export')
```

### 8. 工具函数

| 导出 | 说明 |
| --- | --- |
| `Request`、`createRequest` | 类与工厂函数 |
| `createHttpClient` | 公共请求客户端工厂 |
| `STATUS_CODE_MAP` | 通用 HTTP 状态码与网络错误码文案表 |
| `resolveBaseUrl(path, baseUrl, proxyConfig?)` | 命中代理前缀（数组或 JSON 字符串）返回 `''` 走同源代理，否则返回 `baseUrl` |
| `AsyncPool` | 通用并发池（默认并发 5） |
| `exportFile`、`DownloadFileByStream` | 下载文件工具，文件名优先取 `content-filename` 或 `content-disposition` |
| `filterNullUndefined` | 剔除对象顶层 `null` / `undefined` 字段 |

```ts
import { AsyncPool, filterNullUndefined, resolveBaseUrl, STATUS_CODE_MAP } from '@lingshugroup/corekit-api'

const baseURL = resolveBaseUrl('/api', 'https://api.example.com', '[["/api", "http://127.0.0.1:8080"]]')
const clean = filterNullUndefined({ a: 1, b: null }) // { a: 1 }
console.log(STATUS_CODE_MAP['ERR_NETWORK'])

const pool = new AsyncPool(2)
await Promise.all([1, 2, 3].map(n => pool.addAndExecute(() => Promise.resolve(n))))
```
