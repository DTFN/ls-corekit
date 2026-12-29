import { describe, expect, it } from 'vitest'
import { sanitizeValue } from '../src/sanitize'

describe('sanitizeValue', () => {
  it('递归脱敏嵌套对象与数组中的敏感 key（大小写不敏感子串匹配）', () => {
    const input = {
      username: 'tom',
      Password: '123456',
      profile: { accessToken: 'abc', phoneNumber: '13800000000' },
      list: [{ idCardNo: '110101199001011234' }, { ok: true }],
    }

    expect(sanitizeValue(input)).toEqual({
      username: 'tom',
      Password: '***',
      profile: { accessToken: '***', phoneNumber: '***' },
      list: [{ idCardNo: '***' }, { ok: true }],
    })
  })

  it('对 axios 序列化后的 JSON 字符串 body 同样执行脱敏', () => {
    const raw = '{"password":"secret123","nickname":"tom"}'

    expect(sanitizeValue(raw)).toEqual({ password: '***', nickname: 'tom' })
    expect(sanitizeValue('hello world')).toBe('hello world')
    expect(sanitizeValue('{bad json')).toBe('{bad json')
  })

  it('支持自定义追加敏感字段', () => {
    expect(sanitizeValue({ customSecret: 'x', normal: 1 }, ['customSecret'])).toEqual({ customSecret: '***', normal: 1 })
  })

  it('FormData / Blob 不展开内部内容，循环引用安全截断且共享引用不误判', () => {
    const form = new FormData()
    form.append('password', '123')
    expect(sanitizeValue(form)).toBe('[FormData/File/Blob]')
    expect(sanitizeValue(new Blob(['x']))).toBe('[FormData/File/Blob]')

    const selfRef: any = { name: 'a' }
    selfRef.self = selfRef
    expect(sanitizeValue(selfRef)).toEqual({ name: 'a', self: '[Circular]' })

    const shared = { token: 't' }
    expect(sanitizeValue({ a: shared, b: shared })).toEqual({ a: { token: '***' }, b: { token: '***' } })
  })

  it('Error 对象保留可读 name 与 message', () => {
    expect(sanitizeValue(new TypeError('boom'))).toEqual({ name: 'TypeError', message: 'boom' })
  })
})
