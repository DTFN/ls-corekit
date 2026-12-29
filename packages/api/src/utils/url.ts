/**
 * 根据代理前缀配置解析 baseURL（替代业务侧依赖 import.meta.env 的 getApiBaseUrl）
 * @param path 接口前缀路径，如 '/api'
 * @param baseUrl 默认后端基础地址
 * @param proxyConfig 代理配置（VITE_PROXY JSON 字符串或 [前缀, 目标][] 数组）
 */
export function resolveBaseUrl(
  path: string,
  baseUrl: string,
  proxyConfig?: string | Array<[string, string]>,
): string {
  if (!proxyConfig || !path) {
    return baseUrl
  }

  try {
    const proxyList: unknown = typeof proxyConfig === 'string' ? JSON.parse(proxyConfig) : proxyConfig

    if (!Array.isArray(proxyList)) {
      return baseUrl
    }

    const matched = proxyList.some((item) => {
      if (!Array.isArray(item))
        return false
      const prefix = item[0]
      return typeof prefix === 'string' && Boolean(prefix) && (path === prefix || path.startsWith(`${prefix}/`))
    })

    return matched ? '' : baseUrl
  }
  catch {
    return baseUrl
  }
}
