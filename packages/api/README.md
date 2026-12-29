# @lingshugroup/corekit-api

纯 TypeScript Axios 请求封装（不依赖 Element Plus / Vue），内置重复请求复用、并发池、业务码/HTTP/网络错误分类回调与文件下载。

## 安装

```bash
pnpm add @lingshugroup/corekit-api
# 或通过聚合壳包安装：pnpm add @lingshugroup/corekit（导入写 '@lingshugroup/corekit/api'）
```

## 使用

```ts
import Request from '@lingshugroup/corekit-api'

const fetcher = new Request({
  baseURL: '/api',
  timeout: 15000,
  successCodes: [200],
  getTokenCallback: () => localStorage.getItem('token') || undefined,
  handleMessage: (msg) => console.warn(msg),
  CustomCodeErrorCallback: (msg, code) => {
    if (Number(code) === 401) {
      // 登录失效处理
    }
  },
  onApiError: (info) => {
    // info.type: 'business' | 'http' | 'network'
  },
})

const data = await fetcher.get('/user/info', { id: 1 })
await fetcher.post('/user/update', { name: 'tom' })
await fetcher.getDownFile('/report/export', { id: 1 }) // 直接触发浏览器下载，错误走 handleMessage
```
