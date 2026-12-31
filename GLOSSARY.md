# CoreKit 前端基础库

前端公共基础能力库，以两个独立 npm 包向业务项目提供请求封装、监控上报等基础能力。

## Language

**发布包（Published Package）**:
npm 上对外发布的两个包 `@lingshugroup/corekit-api`（`packages/api`）与 `@lingshugroup/corekit-monitor`（`packages/monitor`），各自拥有独立版本号与 `CHANGELOG.md`，可单独安装、独立升版。
_Avoid_: 壳包、聚合包

**业务状态码提示映射（statusMsg）**:
调用方通过 `Request.statusMsg` 或 `createHttpClient({ statusMsg })` 注入的业务码与文案映射；key 命中时触发 `CustomCodeErrorCallback` / `onBizCodeError`。通用核心只内置 HTTP 状态码文案 `STATUS_CODE_MAP`，不内置业务码。
_Avoid_: 全局内置业务码表

**统一请求错误（Request Error）**:
请求失败时统一 reject 的 `Error` 对象：业务错误与下载 JSON 错误附带 `code`、`message`，HTTP/网络错误保留原始 AxiosError；主动取消不触发错误提示与上报。
_Avoid_: reject 纯字符串

**接口错误类型（Api Error Type）**:
接口请求失败原因的领域分类：`business` 表示 HTTP 成功但业务状态码失败，`http` 表示服务器返回了非成功 HTTP 状态，`network` 表示超时、断网等未收到响应。

**接口错误上报器（Api Error Reporter）**:
接收接口错误信息、完成敏感数据脱敏并投递到监控平台的处理函数，可直接作为请求封装的 `onApiError` 回调。
_Avoid_: 错误拦截器、埋点方法
