export const DEFAULT_SENSITIVE_KEYS: string[] = [
  'password',
  'token',
  'authorization',
  'secret',
  'idCard',
  'phone',
  'mobile',
  'email',
  'captcha',
]

const MAX_DEPTH = 10

function tryParseJsonString(value: string): unknown {
  const trimmed = value.trim()

  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      return JSON.parse(trimmed)
    }
    catch {
      return value
    }
  }

  return value
}

function walk(value: unknown, sensitiveLower: string[], ancestors: WeakSet<object>, depth: number): unknown {
  if (value === null || value === undefined)
    return value

  if (typeof value !== 'object') {
    if (typeof value === 'string') {
      const parsed = tryParseJsonString(value)
      return parsed === value ? value : walk(parsed, sensitiveLower, ancestors, depth + 1)
    }
    return value
  }

  if (depth > MAX_DEPTH)
    return '[MaxDepth]'
  if (ancestors.has(value))
    return '[Circular]'

  if (typeof FormData !== 'undefined' && value instanceof FormData)
    return '[FormData/File/Blob]'
  if (typeof File !== 'undefined' && value instanceof File)
    return '[FormData/File/Blob]'
  if (typeof Blob !== 'undefined' && value instanceof Blob)
    return '[FormData/File/Blob]'

  if (value instanceof Error) {
    return { name: value.name, message: value.message }
  }

  if (value instanceof Date) {
    return value.toISOString()
  }

  ancestors.add(value)
  try {
    if (Array.isArray(value)) {
      return value.map(item => walk(item, sensitiveLower, ancestors, depth + 1))
    }

    const result: Record<string, unknown> = {}

    for (const [key, val] of Object.entries(value)) {
      const keyLower = key.toLowerCase()

      if (sensitiveLower.some(sk => keyLower.includes(sk))) {
        result[key] = '***'
      }
      else {
        result[key] = walk(val, sensitiveLower, ancestors, depth + 1)
      }
    }

    return result
  }
  finally {
    ancestors.delete(value)
  }
}

/**
 * 对上报数据进行敏感字段脱敏（支持嵌套对象、数组及已序列化的 JSON 字符串），防循环引用与 File/Blob 展开
 * @param value 原始数据
 * @param extraSensitiveKeys 追加的敏感关键字（大小写不敏感、子串匹配）
 */
export function sanitizeValue(value: unknown, extraSensitiveKeys: string[] = []): unknown {
  const sensitiveLower = [...DEFAULT_SENSITIVE_KEYS, ...extraSensitiveKeys].map(k => k.toLowerCase())

  return walk(value, sensitiveLower, new WeakSet(), 0)
}
