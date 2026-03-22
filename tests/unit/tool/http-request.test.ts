import { describe, it, expect, vi, beforeEach } from 'vitest'
import { HttpRequestTool } from '../../../src/main/tool/builtin/HttpRequestTool'

// Mock global fetch
const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)

describe('HttpRequestTool', () => {
  const tool = new HttpRequestTool()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('should have correct definition', () => {
    expect(tool.definition.function.name).toBe('http_request')
  })

  it('should make a GET request', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      text: async () => '{"result": "ok"}'
    })

    const result = await tool.execute(
      { url: 'https://example.com/api' },
      { workingDir: process.cwd(), timeout: 5000 }
    )

    expect(result.success).toBe(true)
    expect(result.output).toContain('200')
    expect(result.output).toContain('"result": "ok"')
    expect(mockFetch).toHaveBeenCalledWith('https://example.com/api', expect.objectContaining({ method: 'GET' }))
  })

  it('should make a POST request with body', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 201,
      headers: new Headers({ 'content-type': 'application/json' }),
      text: async () => '{"id": 1}'
    })

    const result = await tool.execute(
      { url: 'https://example.com/api', method: 'POST', body: '{"name":"test"}', headers: { 'Content-Type': 'application/json' } },
      { workingDir: process.cwd(), timeout: 5000 }
    )

    expect(result.success).toBe(true)
    expect(result.output).toContain('201')
  })

  it('should report HTTP errors', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 404,
      headers: new Headers(),
      text: async () => 'Not Found'
    })

    const result = await tool.execute(
      { url: 'https://example.com/missing' },
      { workingDir: process.cwd(), timeout: 5000 }
    )

    expect(result.success).toBe(false)
    expect(result.output).toContain('404')
  })

  it('should handle fetch errors', async () => {
    mockFetch.mockRejectedValueOnce(new Error('Network error'))

    const result = await tool.execute(
      { url: 'https://unreachable.test' },
      { workingDir: process.cwd(), timeout: 5000 }
    )

    expect(result.success).toBe(false)
    expect(result.output).toContain('Network error')
  })

  it('should truncate long response body', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers(),
      text: async () => 'x'.repeat(10000)
    })

    const result = await tool.execute(
      { url: 'https://example.com/big' },
      { workingDir: process.cwd(), timeout: 5000 }
    )

    expect(result.success).toBe(true)
    expect(result.output.length).toBeLessThanOrEqual(8500)
    expect(result.truncated).toBe(true)
  })
})
