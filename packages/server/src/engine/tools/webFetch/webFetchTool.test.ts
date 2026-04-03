import { describe, test, expect } from "bun:test";
import { webFetchTool } from "./webFetchTool";

describe("WebFetchTool", () => {
  test("metadata properties are correct", () => {
    expect(webFetchTool.name).toBe("web_fetch");
    expect(webFetchTool.isConcurrencySafe).toBe(true);
    expect(webFetchTool.isReadOnly).toBe(true);
    expect(webFetchTool.dangerLevel).toBe("safe");
  });

  test("toJSON returns valid schema", () => {
    const json = webFetchTool.toJSON();
    expect(json.name).toBe("web_fetch");
    expect(json.description).toBeDefined();
    expect(json.input_schema).toBeDefined();
    expect((json.input_schema as any).properties?.url).toBeDefined();
    expect((json.input_schema as any).properties?.prompt).toBeDefined();
  });
});
