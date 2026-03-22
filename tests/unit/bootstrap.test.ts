import { describe, it, expect } from 'vitest'
import type { AppConfig } from '../../src/main/bootstrap'

describe('AppConfig', () => {
  it('should define correct config shape', () => {
    const config: AppConfig = {
      dbPath: ':memory:',
      llm: {
        router: { provider: 'codeplan', apiKeys: ['key1'], baseUrl: 'http://localhost', defaultModel: 'test' },
        executor: { provider: 'claude', apiKeys: ['key2'], baseUrl: 'http://localhost', defaultModel: 'test' }
      },
      channels: [{ name: 'feishu', enabled: true, config: {} }],
      workerPoolSize: 2
    }
    expect(config.dbPath).toBe(':memory:')
    expect(config.llm.router.provider).toBe('codeplan')
    expect(config.channels).toHaveLength(1)
  })
})
