# CoreKit 前端基础库

零数科技前端公共基础能力库，以独立版本子包与聚合壳包的形式向业务项目提供请求封装、监控上报等基础能力。

## Language

**子包（Sub-package）**:
仓库中承载单一领域能力、拥有独立版本号并单独发布到 npm 的实体包，如 `@lingshugroup/corekit-api`、`@lingshugroup/corekit-monitor`。
_Avoid_: 内部模块包、源码子目录包

**壳包（Facade Package）**:
包名为 `@lingshugroup/corekit` 的聚合入口包，自身不承载业务能力，只负责将子路径导入转发到对应子包。
_Avoid_: 主包、聚合大包

**子路径导入（Subpath Import）**:
业务代码中以 `@lingshugroup/corekit/api`、`@lingshugroup/corekit/monitor` 形式引用模块的导入路径；它是包内导出路径，不是可安装的 npm 包名。
_Avoid_: 三级包名、子包安装名

**接口错误类型（Api Error Type）**:
接口请求失败原因的领域分类：`business` 表示 HTTP 成功但业务状态码失败，`http` 表示服务器返回了非成功 HTTP 状态，`network` 表示超时、断网等未收到响应。

**接口错误上报器（Api Error Reporter）**:
接收接口错误信息、完成敏感数据脱敏并投递到监控平台的处理函数，可直接作为请求封装的接口错误回调。
_Avoid_: 错误拦截器、埋点方法
