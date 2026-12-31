import type { AxiosResponse } from 'axios'
import type { ApiErrorInfo, Code, FileSuffix } from '../types'

const FILE_MIME_MAP: Record<FileSuffix, string> = {
  csv: 'application/vnd.ms-excel',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  txt: 'text/plain',
}

export interface ExportFileOptions {
  errorCodes?: Array<Code>
  onCustomCodeError?: (msg: string, code: Code) => void
  onMessage?: (msg: string, code: Code) => void
  onApiError?: (errorInfo: ApiErrorInfo) => void
  context?: Pick<ApiErrorInfo, 'url' | 'method' | 'params' | 'data'>
}

function getHeader(headers: any, name: string): string {
  if (!headers)
    return ''
  if (typeof headers.get === 'function')
    return String(headers.get(name) || '')

  const lower = name.toLowerCase()
  const key = Object.keys(headers).find(k => k.toLowerCase() === lower)
  return key ? String(headers[key] ?? '') : ''
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  }
  catch {
    return value
  }
}

function resolveFileName(response: AxiosResponse): string {
  let fileName = getHeader(response.headers, 'content-filename')

  if (!fileName) {
    const disposition = getHeader(response.headers, 'content-disposition')
    const utf8Match = disposition.match(/filename\*=(?:UTF-8'')?([^;]+)/i)
    const plainMatch = disposition.match(/filename=([^;]+)/i)
    const raw = (utf8Match?.[1] || plainMatch?.[1] || '').trim()

    fileName = safeDecode(raw.replace(/^['"]|['"]$/g, ''))
  }

  return fileName ? safeDecode(fileName) : ''
}

/**
 * 解析文件流响应并触发浏览器下载；若返回 JSON 错误体则走回调分发
 * @param request 请求 Promise（responseType 为 blob）
 * @param options 错误码与回调配置
 */
export function exportFile(request: Promise<AxiosResponse>, options: ExportFileOptions = {}): Promise<AxiosResponse> {
  const { errorCodes = [], onCustomCodeError, onMessage, onApiError, context } = options

  return request.then(async (response) => {
    const contentTypeHeader = getHeader(response.headers, 'content-type')
    const isJsonBlob = response.data instanceof Blob
      ? response.data.type.includes('application/json') || contentTypeHeader.includes('application/json')
      : contentTypeHeader.includes('application/json')

    if (isJsonBlob) {
      const res = typeof response.data?.text === 'function'
        ? JSON.parse(await response.data.text())
        : response.data
      const code = res?.code ?? ''
      const msg = res?.msg || '文件下载失败，请稍后再试！'
      const error = Object.assign(new Error(msg), { code })

      if (errorCodes.map(String).includes(String(code))) {
        onCustomCodeError?.(msg, code)
      }
      else {
        onMessage?.(msg, code)
      }

      onApiError?.({
        type: 'business',
        url: context?.url || response.config?.url || '',
        method: context?.method || response.config?.method || '',
        code,
        message: msg,
        rawError: error,
        response,
        params: context?.params ?? response.config?.params,
        data: context?.data ?? response.config?.data,
      })

      return Promise.reject(error)
    }

    const contentType = getHeader(response.headers, 'content-type')
    const fileName = resolveFileName(response)

    if (!fileName) {
      return Promise.reject(new Error('Missing filename in response header: "content-filename" or "content-disposition"'))
    }

    const fileExt = fileName.split('.').pop()?.toLowerCase() as FileSuffix | undefined
    DownloadFileByStream(response.data, {
      contentType: fileExt && FILE_MIME_MAP[fileExt] ? FILE_MIME_MAP[fileExt] : contentType,
      fileName,
    })

    return response
  })
}

export function DownloadFileByStream(
  data: Blob | Blob[],
  { contentType, fileName }: { contentType: string, fileName: string },
): void {
  const blob = data instanceof Blob && !contentType
    ? data
    : new Blob(Array.isArray(data) ? data : [data], { type: contentType })

  const link = document.createElement('a')
  const url = window.URL.createObjectURL(blob)

  try {
    link.href = url
    link.download = fileName
    document.body?.appendChild(link)
    link.click()
  }
  finally {
    document.body?.removeChild(link)
    setTimeout(() => window.URL.revokeObjectURL(url), 0)
  }
}
