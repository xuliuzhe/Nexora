import type { createTraceRepo } from '../database/repositories/traceRepo'
import type { createSpanRepo } from '../database/repositories/spanRepo'
import type { SpanRow } from '../database/repositories/spanRepo'
import type { TraceRow } from '../database/repositories/traceRepo'

type TraceRepo = ReturnType<typeof createTraceRepo>
type SpanRepo = ReturnType<typeof createSpanRepo>

export class TraceLogger {
  private traceRepo: TraceRepo
  private spanRepo: SpanRepo
  private spanListeners: Array<(span: SpanRow) => void> = []
  private traceListeners: Array<(trace: TraceRow) => void> = []
  private traceTokens = new Map<string, { prompt: number; completion: number }>()
  private spanStartTimes = new Map<string, number>()

  constructor(traceRepo: TraceRepo, spanRepo: SpanRepo) {
    this.traceRepo = traceRepo
    this.spanRepo = spanRepo
  }

  startTrace(data: { userId: string; workspaceId?: string; conversationId?: string; roomId?: string; agentName?: string; inputText?: string }): string {
    const trace = this.traceRepo.create(data)
    this.traceTokens.set(trace.id, { prompt: 0, completion: 0 })
    return trace.id
  }

  startSpan(traceId: string, data: { agentName: string; spanType: string; name: string; input?: string; parentSpanId?: string }): string {
    const span = this.spanRepo.create({ traceId, ...data })
    this.spanStartTimes.set(span.id, Date.now())
    for (const l of this.spanListeners) { try { l(span) } catch {} }
    return span.id
  }

  endSpan(spanId: string, data: { status: 'completed' | 'failed' | 'cancelled'; output?: string; durationMs?: number; promptTokens?: number; completionTokens?: number; metadata?: Record<string, unknown> }): void {
    const startTime = this.spanStartTimes.get(spanId)
    const durationMs = data.durationMs ?? (startTime ? Date.now() - startTime : undefined)
    const metadataStr = data.metadata !== undefined ? JSON.stringify(data.metadata) : undefined
    this.spanRepo.complete(spanId, { ...data, durationMs, metadata: metadataStr })
    this.spanStartTimes.delete(spanId)
    const span = this.spanRepo.getById(spanId)
    if (span) {
      const tokens = this.traceTokens.get(span.trace_id)
      if (tokens) { tokens.prompt += data.promptTokens ?? 0; tokens.completion += data.completionTokens ?? 0 }
      for (const l of this.spanListeners) { try { l(span) } catch {} }
    }
  }

  endTrace(traceId: string, data: { status: 'completed' | 'failed' | 'cancelled'; outputText?: string }): void {
    const tokens = this.traceTokens.get(traceId) ?? { prompt: 0, completion: 0 }
    const trace = this.traceRepo.getById(traceId)
    const durationMs = trace ? (Math.floor(Date.now() / 1000) - trace.created_at) * 1000 : undefined
    this.traceRepo.complete(traceId, { ...data, totalDurationMs: durationMs, totalPromptTokens: tokens.prompt, totalCompletionTokens: tokens.completion })
    this.traceTokens.delete(traceId)
    const updated = this.traceRepo.getById(traceId)
    if (updated) { for (const l of this.traceListeners) { try { l(updated) } catch {} } }
  }

  getTrace(traceId: string) { return this.traceRepo.getById(traceId) }
  getSpan(spanId: string) { return this.spanRepo.getById(spanId) }

  onSpanUpdate(listener: (span: SpanRow) => void): () => void {
    this.spanListeners.push(listener)
    return () => { const i = this.spanListeners.indexOf(listener); if (i >= 0) this.spanListeners.splice(i, 1) }
  }

  onTraceUpdate(listener: (trace: TraceRow) => void): () => void {
    this.traceListeners.push(listener)
    return () => { const i = this.traceListeners.indexOf(listener); if (i >= 0) this.traceListeners.splice(i, 1) }
  }
}
