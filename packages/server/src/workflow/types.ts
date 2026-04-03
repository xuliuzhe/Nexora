export interface WorkflowRunContext {
  workflowId: string;
  runId: string;
  triggerSource: "web" | "feishu" | "cron";
}

export interface StepResult {
  stepName: string;
  status: "success" | "failed" | "skipped";
  output: string;
  error?: string;
  durationMs: number;
  cost: number; // LLM cost if any
}

export interface WorkflowRunResult {
  runId: string;
  workflowId: string;
  status: "success" | "failed";
  steps: StepResult[];
  totalDurationMs: number;
  totalCost: number;
}
