// ---------------------------------------------------------------------------
// Minimal ToolRegistry for workflow execution (v3.1)
// ---------------------------------------------------------------------------

export interface ToolCallResult {
  success: boolean;
  output: string;
  error?: string;
}

export interface WorkflowTool {
  name: string;
  description: string;
  call(args: Record<string, unknown>): Promise<ToolCallResult>;
}

export class ToolRegistry {
  private tools = new Map<string, WorkflowTool>();

  register(tool: WorkflowTool): void {
    this.tools.set(tool.name, tool);
  }

  get(name: string): WorkflowTool | undefined {
    return this.tools.get(name);
  }

  getAll(): WorkflowTool[] {
    return Array.from(this.tools.values());
  }
}
