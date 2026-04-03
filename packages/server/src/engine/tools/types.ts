import type { z } from "zod";

export interface ToolResult {
  success: boolean;
  output: string;
  error?: string;
}

export interface ToolDef<TInput = any> {
  name: string;
  description: string;
  inputSchema: z.ZodType<TInput>;
  call: (input: TInput) => Promise<ToolResult>;
  isConcurrencySafe?: boolean;
  isReadOnly?: boolean;
  dangerLevel?: "safe" | "normal" | "dangerous";
}

export interface Tool<TInput = any>
  extends Required<
    Pick<
      ToolDef<TInput>,
      | "name"
      | "description"
      | "inputSchema"
      | "call"
      | "isConcurrencySafe"
      | "isReadOnly"
      | "dangerLevel"
    >
  > {
  toJSON(): {
    name: string;
    description: string;
    input_schema: Record<string, unknown>;
  };
}
