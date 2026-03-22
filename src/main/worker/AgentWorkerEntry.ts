import { parentPort } from 'worker_threads'
import { randomUUID } from 'crypto'
import type { WorkerExecuteRequest, WorkerToolResponse } from './WorkerProtocol'
import type { ToolProgressEvent } from '../agent/types'

interface ToolResult {
  success: boolean
  output: string
  truncated?: boolean
}

const pendingToolCalls = new Map<string, (result: ToolResult) => void>()
const TOOL_EXECUTOR_TIMEOUT = 60_000

parentPort?.on('message', async (msg: any) => {
  if (msg.type === 'tool_response') {
    const resolve = pendingToolCalls.get(msg.callId)
    if (resolve) {
      pendingToolCalls.delete(msg.callId)
      resolve(msg.result)
    }
    return
  }

  if (msg.type === 'execute') {
    await handleExecute(msg as WorkerExecuteRequest)
  }
})

async function toolExecutor(
  taskId: string, toolName: string, args: Record<string, unknown>
): Promise<ToolResult> {
  const callId = randomUUID()
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingToolCalls.delete(callId)
      resolve({ success: false, output: `工具 ${toolName} 执行超时 (${TOOL_EXECUTOR_TIMEOUT / 1000}s)` })
    }, TOOL_EXECUTOR_TIMEOUT)

    pendingToolCalls.set(callId, (result) => {
      clearTimeout(timer)
      resolve(result)
    })
    parentPort!.postMessage({
      type: 'tool_request', taskId, callId, toolName, toolArgs: args
    })
  })
}

async function handleExecute(request: WorkerExecuteRequest) {
  const startTime = Date.now()
  const taskId = request.taskId

  try {
    const llmClient = await createWorkerLLMClient(request.llmConfig)
    const messages: any[] = [
      { role: 'system', content: request.agentConfig.systemPrompt }
    ]
    if (request.context.memories.length > 0) {
      messages.push({
        role: 'system',
        content: `相关历史记忆:\n${request.context.memories.join('\n---\n')}`
      })
    }
    messages.push({ role: 'user', content: request.task.description })

    const toolDefs = request.context.toolDefinitions ?? []
    const maxRounds = request.agentConfig.maxToolRounds ?? 20
    let totalUsage = { promptTokens: 0, completionTokens: 0 }

    for (let round = 0; round < maxRounds; round++) {
      const response = await llmClient.chat({
        messages,
        tools: toolDefs.length > 0 ? toolDefs : undefined,
        temperature: 0.3
      })
      totalUsage.promptTokens += response.usage.promptTokens
      totalUsage.completionTokens += response.usage.completionTokens

      if (!response.toolCalls?.length) {
        parentPort!.postMessage({
          type: 'result', taskId,
          data: {
            taskId, agentName: request.agentName,
            status: 'completed',
            output: response.content,
            summary: `${request.agentName} 完成: ${request.task.description.slice(0, 50)}...`,
            usage: totalUsage,
            durationMs: Date.now() - startTime
          }
        })
        return
      }

      messages.push({
        role: 'assistant', content: response.content, toolCalls: response.toolCalls
      })

      for (const tc of response.toolCalls) {
        const args = JSON.parse(tc.function.arguments)
        parentPort!.postMessage({
          type: 'progress', taskId,
          data: {
            taskId, agentName: request.agentName,
            round, totalRounds: maxRounds,
            toolName: tc.function.name, toolArgs: args,
            status: 'calling'
          } satisfies ToolProgressEvent
        })

        const result = await toolExecutor(taskId, tc.function.name, args)

        parentPort!.postMessage({
          type: 'progress', taskId,
          data: {
            taskId, agentName: request.agentName,
            round, totalRounds: maxRounds,
            toolName: tc.function.name, toolArgs: args,
            status: result.success ? 'executed' : 'error',
            result: result.output,
            error: result.success ? undefined : result.output
          } satisfies ToolProgressEvent
        })

        messages.push({ role: 'tool', toolCallId: tc.id, content: result.output })
      }
    }

    parentPort!.postMessage({
      type: 'result', taskId,
      data: {
        taskId, agentName: request.agentName,
        status: 'completed',
        output: '已达到最大工具调用轮次。',
        summary: `${request.agentName} 达到最大轮次`,
        usage: totalUsage,
        durationMs: Date.now() - startTime
      }
    })
  } catch (err: any) {
    parentPort!.postMessage({
      type: 'error', taskId,
      data: { message: err.message, stack: err.stack }
    })
  }
}

async function createWorkerLLMClient(config: WorkerExecuteRequest['llmConfig']) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  const client = new Anthropic({
    apiKey: config.apiKeys[0],
    baseURL: config.baseUrl
  })

  return {
    async chat(params: { messages: any[]; temperature?: number; maxTokens?: number; tools?: any[] }) {
      const { system, messages } = convertMessages(params.messages)
      const anthropicTools = params.tools?.map((t: any) => ({
        name: t.function.name,
        description: t.function.description,
        input_schema: t.function.parameters
      }))

      const response = await client.messages.create({
        model: config.model,
        max_tokens: params.maxTokens ?? 4096,
        system,
        messages,
        tools: anthropicTools?.length ? anthropicTools : undefined,
        temperature: params.temperature
      } as any)

      const textContent = response.content
        .filter((c: any) => c.type === 'text')
        .map((c: any) => c.text)
        .join('')
      const toolCalls = response.content
        .filter((c: any) => c.type === 'tool_use')
        .map((c: any) => ({
          id: c.id, type: 'function' as const,
          function: { name: c.name, arguments: JSON.stringify(c.input) }
        }))

      return {
        content: textContent || '',
        usage: {
          promptTokens: response.usage.input_tokens,
          completionTokens: response.usage.output_tokens
        },
        finishReason: response.stop_reason === 'tool_use' ? 'tool_calls' : 'stop',
        toolCalls: toolCalls.length > 0 ? toolCalls : undefined
      }
    }
  }
}

function convertMessages(messages: any[]) {
  const systemParts: string[] = []
  const converted: any[] = []

  for (const m of messages) {
    if (m.role === 'system') {
      systemParts.push(m.content)
    } else if (m.role === 'tool') {
      converted.push({
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: m.toolCallId, content: m.content }]
      })
    } else if (m.role === 'assistant' && m.toolCalls?.length) {
      const content: any[] = []
      if (m.content) content.push({ type: 'text', text: m.content })
      for (const tc of m.toolCalls) {
        content.push({
          type: 'tool_use', id: tc.id,
          name: tc.function.name, input: JSON.parse(tc.function.arguments)
        })
      }
      converted.push({ role: 'assistant', content })
    } else {
      converted.push({ role: m.role, content: m.content })
    }
  }

  return { system: systemParts.join('\n\n'), messages: converted }
}
