import { describe, it, expect } from 'vitest'
import { generateToken } from '../../../src/main/auth/tokenAuth'

describe('tokenAuth', () => {
  it('should generate a 48-char hex token', () => {
    const token = generateToken()
    expect(token).toMatch(/^[0-9a-f]{48}$/)
  })

  it('should generate unique tokens', () => {
    const t1 = generateToken()
    const t2 = generateToken()
    expect(t1).not.toBe(t2)
  })
})
