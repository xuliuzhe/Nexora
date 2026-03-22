import { describe, it, expect } from 'vitest'
import { logger, createChildLogger } from '../src/main/logger'

describe('main/logger', () => {
  it('should create a logger instance', () => {
    expect(logger).toBeDefined()
    expect(typeof logger.info).toBe('function')
    expect(typeof logger.error).toBe('function')
    expect(typeof logger.warn).toBe('function')
    expect(typeof logger.debug).toBe('function')
  })

  it('should create a child logger with module context', () => {
    const childLogger = createChildLogger('test-module')
    expect(childLogger).toBeDefined()
    expect(typeof childLogger.info).toBe('function')
  })

  it('child logger should have module binding', () => {
    const childLogger = createChildLogger('database')
    // pino child loggers have a bindings() method
    expect((childLogger as any).bindings?.()?.module).toBe('database')
  })
})
