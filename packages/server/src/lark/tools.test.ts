import { describe, test, expect } from "bun:test";
import { createLarkTools } from "./tools";

describe("createLarkTools", () => {
  const tools = createLarkTools();

  test("returns 5 lark tools", () => {
    expect(tools).toHaveLength(5);
  });

  test("all tools have correct names", () => {
    const names = tools.map((t) => t.name);
    expect(names).toContain("lark-im-send");
    expect(names).toContain("lark-im-reply");
    expect(names).toContain("lark-calendar-agenda");
    expect(names).toContain("lark-task-create");
    expect(names).toContain("lark-docs-create");
  });

  test("all tools have non-empty descriptions", () => {
    for (const tool of tools) {
      expect(tool.description.length).toBeGreaterThan(0);
    }
  });

  test("all tools have isConcurrencySafe = true", () => {
    for (const tool of tools) {
      expect(tool.isConcurrencySafe).toBe(true);
    }
  });

  test("all tools have dangerLevel = normal", () => {
    for (const tool of tools) {
      expect(tool.dangerLevel).toBe("normal");
    }
  });

  test("toJSON returns correct format for each tool", () => {
    for (const tool of tools) {
      const json = tool.toJSON();
      expect(json.name).toBe(tool.name);
      expect(json.description).toBe(tool.description);
      expect(json.input_schema).toBeDefined();
      expect(json.input_schema.type).toBe("object");
    }
  });

  test("lark-im-send schema requires chatId and text", () => {
    const tool = tools.find((t) => t.name === "lark-im-send")!;
    const json = tool.toJSON();
    const props = (json.input_schema as any).properties;
    expect(props.chatId).toBeDefined();
    expect(props.text).toBeDefined();

    // Valid input parses successfully
    const parsed = tool.inputSchema.parse({ chatId: "oc_123", text: "hello" });
    expect(parsed.chatId).toBe("oc_123");
    expect(parsed.text).toBe("hello");

    // Missing required fields should throw
    expect(() => tool.inputSchema.parse({})).toThrow();
  });

  test("lark-im-reply schema requires messageId and text", () => {
    const tool = tools.find((t) => t.name === "lark-im-reply")!;
    const parsed = tool.inputSchema.parse({
      messageId: "om_123",
      text: "reply",
    });
    expect(parsed.messageId).toBe("om_123");
    expect(parsed.text).toBe("reply");
  });

  test("lark-calendar-agenda schema accepts empty object", () => {
    const tool = tools.find((t) => t.name === "lark-calendar-agenda")!;
    const parsed = tool.inputSchema.parse({});
    expect(parsed).toEqual({});
  });

  test("lark-task-create schema requires title, optional description", () => {
    const tool = tools.find((t) => t.name === "lark-task-create")!;

    // title only
    const p1 = tool.inputSchema.parse({ title: "My Task" });
    expect(p1.title).toBe("My Task");
    expect(p1.description).toBeUndefined();

    // title + description
    const p2 = tool.inputSchema.parse({
      title: "My Task",
      description: "Details",
    });
    expect(p2.description).toBe("Details");
  });

  test("lark-docs-create schema requires title and content", () => {
    const tool = tools.find((t) => t.name === "lark-docs-create")!;
    const parsed = tool.inputSchema.parse({
      title: "Doc Title",
      content: "# Hello",
    });
    expect(parsed.title).toBe("Doc Title");
    expect(parsed.content).toBe("# Hello");

    expect(() => tool.inputSchema.parse({ title: "only title" })).toThrow();
  });
});
