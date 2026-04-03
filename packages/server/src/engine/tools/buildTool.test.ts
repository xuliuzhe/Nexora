import { describe, test, expect } from "bun:test";
import { z } from "zod";
import { buildTool } from "./buildTool";

describe("buildTool", () => {
  const echoSchema = z.object({
    message: z.string().describe("The message to echo"),
  });

  test("creates a tool with required properties and defaults", () => {
    const tool = buildTool({
      name: "echo",
      description: "Echoes a message",
      inputSchema: echoSchema,
      call: async (input) => ({ success: true, output: input.message }),
    });

    expect(tool.name).toBe("echo");
    expect(tool.description).toBe("Echoes a message");
    expect(tool.isConcurrencySafe).toBe(true);
    expect(tool.isReadOnly).toBe(false);
    expect(tool.dangerLevel).toBe("safe");
  });

  test("call executes and returns ToolResult", async () => {
    const tool = buildTool({
      name: "echo",
      description: "Echoes a message",
      inputSchema: echoSchema,
      call: async (input) => ({ success: true, output: input.message }),
    });

    const result = await tool.call({ message: "hello" });
    expect(result.success).toBe(true);
    expect(result.output).toBe("hello");
  });

  test("respects explicit concurrency and danger options", () => {
    const tool = buildTool({
      name: "dangerous-tool",
      description: "A dangerous tool",
      inputSchema: echoSchema,
      call: async () => ({ success: true, output: "done" }),
      isConcurrencySafe: false,
      isReadOnly: true,
      dangerLevel: "dangerous",
    });

    expect(tool.isConcurrencySafe).toBe(false);
    expect(tool.isReadOnly).toBe(true);
    expect(tool.dangerLevel).toBe("dangerous");
  });

  test("toJSON returns Anthropic-compatible schema", () => {
    const tool = buildTool({
      name: "echo",
      description: "Echoes a message",
      inputSchema: echoSchema,
      call: async (input) => ({ success: true, output: input.message }),
    });

    const json = tool.toJSON();
    expect(json.name).toBe("echo");
    expect(json.description).toBe("Echoes a message");
    expect(json.input_schema).toBeDefined();
    expect(json.input_schema.type).toBe("object");
    expect((json.input_schema as any).properties?.message).toBeDefined();
  });

  test("validates input against schema", () => {
    const tool = buildTool({
      name: "echo",
      description: "Echoes a message",
      inputSchema: echoSchema,
      call: async (input) => ({ success: true, output: input.message }),
    });

    // schema parsing should succeed for valid input
    const parsed = tool.inputSchema.parse({ message: "test" });
    expect(parsed.message).toBe("test");

    // schema parsing should throw for invalid input
    expect(() => tool.inputSchema.parse({ message: 123 })).toThrow();
  });
});
