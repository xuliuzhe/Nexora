import { describe, it, expect } from 'vitest'
import {
  APP_NAME,
  APP_NAME_CN,
  APP_VERSION,
  DEFAULT_WINDOW_WIDTH,
  DEFAULT_WINDOW_HEIGHT
} from '../src/shared/constants'

describe('shared/constants', () => {
  it('should export APP_NAME as Nexora', () => {
    expect(APP_NAME).toBe('Nexora')
  })

  it('should export APP_NAME_CN as 灵枢', () => {
    expect(APP_NAME_CN).toBe('灵枢')
  })

  it('should export APP_VERSION', () => {
    expect(APP_VERSION).toBe('0.1.0')
  })

  it('should export DEFAULT_WINDOW_WIDTH as 1200', () => {
    expect(DEFAULT_WINDOW_WIDTH).toBe(1200)
  })

  it('should export DEFAULT_WINDOW_HEIGHT as 800', () => {
    expect(DEFAULT_WINDOW_HEIGHT).toBe(800)
  })
})
