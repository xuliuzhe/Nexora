import { zodToJsonSchema } from "zod-to-json-schema";
import type { Tool, ToolDef } from "./types";

export function buildTool<TInput>(def: ToolDef<TInput>): Tool<TInput> {
  return {
    name: def.name,
    description: def.description,
    inputSchema: def.inputSchema,
    call: def.call,
    isConcurrencySafe: def.isConcurrencySafe ?? true,
    isReadOnly: def.isReadOnly ?? false,
    dangerLevel: def.dangerLevel ?? "safe",
    toJSON() {
      return {
        name: def.name,
        description: def.description,
        input_schema: zodToJsonSchema(def.inputSchema, {
          target: "openApi3",
        }) as Record<string, unknown>,
      };
    },
  };
}
