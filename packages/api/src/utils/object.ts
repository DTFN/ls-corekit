import type { AxiosRequestConfig } from 'axios'
import MD5 from 'crypto-js/md5'

export function filterNullUndefined<T extends Record<string, any>>(obj: T): { [K in keyof T]: NonNullable<T[K]> } {
  const result: Record<string, any> = {}

  if (!obj || typeof obj !== 'object') {
    return result as { [K in keyof T]: NonNullable<T[K]> }
  }

  for (const key in obj) {
    if (obj[key] !== null && obj[key] !== undefined) {
      result[key] = obj[key]
    }
  }

  return result as { [K in keyof T]: NonNullable<T[K]> }
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value === undefined ? {} : value) ?? '{}'
  }
  catch {
    return String(value)
  }
}

export function generateReqKey(config: Pick<AxiosRequestConfig, 'method' | 'url' | 'params' | 'data'>): string {
  const method = String(config.method || 'get').toLowerCase()
  const isSimpleRequest = ['get', 'delete', 'head', 'options'].includes(method)
  const payload = isSimpleRequest ? config.params : config.data

  return MD5(`${method}:${config.url || ''}:${safeStringify(filterNullUndefined((payload || {}) as Record<string, any>))}`).toString()
}

export function isFormLikeContentType(config: AxiosRequestConfig): boolean {
  const headers = config.headers as Record<string, any> | undefined
  const contentType = headers?.['Content-Type'] ?? headers?.['content-type']

  return typeof contentType === 'string'
    && (contentType.includes('multipart/form-data') || contentType.includes('application/x-www-form-urlencoded'))
}

export function isNonSerializablePayload(value: unknown): boolean {
  if (!value || typeof value !== 'object')
    return false

  if (typeof FormData !== 'undefined' && value instanceof FormData)
    return true
  if (typeof Blob !== 'undefined' && value instanceof Blob)
    return true
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value))
    return true

  return false
}
