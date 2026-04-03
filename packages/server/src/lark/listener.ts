import type { Subprocess } from "bun";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface LarkMessage {
  messageId: string;
  chatId: string;
  sender: string;
  content: string;
  timestamp: string;
}

export interface LarkListenerOptions {
  onMessage: (msg: LarkMessage) => void;
  onError?: (err: Error) => void;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MAX_RESTART_ATTEMPTS = 3;
const INITIAL_RESTART_DELAY_MS = 1_000;

// ---------------------------------------------------------------------------
// LarkListener
// ---------------------------------------------------------------------------

/**
 * 监听飞书消息事件。
 *
 * 通过启动 `lark-cli event subscribe --format json` 子进程，持续从 stdout
 * 读取 JSON 事件（每行一个 JSON 对象），解析出消息后回调 onMessage。
 *
 * 子进程异常退出时自动重启（最多 MAX_RESTART_ATTEMPTS 次，间隔递增）。
 * 如果 lark-cli 未安装，会 warn 但不会导致崩溃。
 */
export class LarkListener {
  private process: Subprocess | null = null;
  private running = false;
  private restartCount = 0;
  private options: LarkListenerOptions | null = null;
  private abortController: AbortController | null = null;

  /**
   * 启动事件订阅子进程。
   */
  async start(options: LarkListenerOptions): Promise<void> {
    if (this.running) return;

    this.options = options;
    this.restartCount = 0;
    await this.spawn();
  }

  /**
   * 停止监听并杀掉子进程。
   */
  stop(): void {
    this.running = false;
    this.abortController?.abort();
    this.abortController = null;

    if (this.process) {
      try {
        this.process.kill();
      } catch {
        // 进程可能已退出，忽略
      }
      this.process = null;
    }
  }

  /**
   * 是否正在运行。
   */
  isRunning(): boolean {
    return this.running;
  }

  // -------------------------------------------------------------------------
  // Internal
  // -------------------------------------------------------------------------

  private async spawn(): Promise<void> {
    try {
      this.process = Bun.spawn(
        ["lark-cli", "event", "subscribe", "--format", "json"],
        { stdout: "pipe", stderr: "pipe" },
      );
      this.running = true;
    } catch (err) {
      console.warn(
        "[LarkListener] 无法启动 lark-cli，请确认已安装:",
        err instanceof Error ? err.message : err,
      );
      this.running = false;
      return;
    }

    // 异步读取 stdout
    this.abortController = new AbortController();
    this.readStdout(this.process, this.abortController.signal);

    // 监控进程退出
    this.monitorProcess(this.process);
  }

  private async readStdout(
    proc: Subprocess,
    signal: AbortSignal,
  ): Promise<void> {
    if (!proc.stdout) return;

    try {
      const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (!signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        // 按换行符切分，每行尝试解析为 JSON
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          this.parseLine(trimmed);
        }
      }
    } catch {
      // reader 被 abort 或进程结束，正常退出
    }
  }

  private parseLine(line: string): void {
    try {
      const event = JSON.parse(line);

      // 仅处理消息类事件
      if (event?.type === "im.message.receive_v1" || event?.message) {
        const msg = event.message ?? event;
        const larkMsg: LarkMessage = {
          messageId: msg.message_id ?? msg.messageId ?? "",
          chatId: msg.chat_id ?? msg.chatId ?? "",
          sender: msg.sender?.sender_id?.open_id ?? msg.sender ?? "",
          content: this.extractContent(msg.content),
          timestamp: msg.create_time ?? msg.timestamp ?? new Date().toISOString(),
        };
        this.options?.onMessage(larkMsg);
      }
    } catch {
      // 非 JSON 或未知格式，静默跳过
    }
  }

  private extractContent(raw: unknown): string {
    if (typeof raw === "string") {
      try {
        const parsed = JSON.parse(raw);
        return parsed.text ?? raw;
      } catch {
        return raw;
      }
    }
    if (raw && typeof raw === "object" && "text" in raw) {
      return (raw as any).text;
    }
    return String(raw ?? "");
  }

  private async monitorProcess(proc: Subprocess): Promise<void> {
    try {
      const exitCode = await proc.exited;

      // 如果是主动 stop，不重启
      if (!this.running) return;

      console.warn(
        `[LarkListener] lark-cli 进程退出 (code=${exitCode})，尝试重启...`,
      );
      this.options?.onError?.(
        new Error(`lark-cli exited with code ${exitCode}`),
      );

      await this.tryRestart();
    } catch {
      // 忽略
    }
  }

  private async tryRestart(): Promise<void> {
    if (!this.running) return;
    if (this.restartCount >= MAX_RESTART_ATTEMPTS) {
      console.error(
        `[LarkListener] 已达最大重启次数 (${MAX_RESTART_ATTEMPTS})，停止监听`,
      );
      this.running = false;
      return;
    }

    this.restartCount++;
    const delay = INITIAL_RESTART_DELAY_MS * this.restartCount;
    console.warn(
      `[LarkListener] 第 ${this.restartCount} 次重启，等待 ${delay}ms...`,
    );

    await new Promise((resolve) => setTimeout(resolve, delay));

    if (!this.running) return;
    await this.spawn();
  }
}
