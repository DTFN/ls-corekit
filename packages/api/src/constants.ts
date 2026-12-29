export const STATUS_CODE_MAP: Record<string, string> = {
  400: '请求错误(400)',
  401: '未授权，请重新登录(401)',
  403: '拒绝访问(403)',
  404: '请求不存在(404)',
  408: '请求超时(408)',
  500: '服务器错误(500)',
  501: '服务未实现(501)',
  502: '网络错误(502)',
  503: '服务不可用(503)',
  504: '网络超时(504)',
  505: 'HTTP版本不受支持(505)',
  ECONNABORTED: '请求超时(Request Timeout)',
  ERR_NETWORK: '网络错误(Network Error)',
  ERR_INTERNET_DISCONNECTED: '请检查网络连接(The Internet Connection Was Lost)',
}

export const CUSTOM_CODE_MAP: Record<string, string> = {
  401: '未授权，请重新登录(401)',
  403: '拒绝访问(403)',
  601: '请先登录（601）',
  5002: '登录失效，请重新登录(5002)',
  5003: '当前用户已在别处登录，请尝试更改密码或重新登录（5003）',
  5005: 'token 解析失败，请尝试重新登录！（5005）',
}
