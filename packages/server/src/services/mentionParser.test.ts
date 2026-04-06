import { describe, test, expect } from "bun:test";
import { parseMentions } from "./mentionParser";

describe("parseMentions", () => {
  const agents = [
    { dirName: "code-assistant", displayName: "代码助手" },
    { dirName: "reviewer", displayName: "审查员老王" },
    { dirName: "planner", displayName: "规划师" },
  ];

  test("matches by dirName", () => {
    const result = parseMentions("@code-assistant please review this", agents);
    expect(result).toEqual(["code-assistant"]);
  });

  test("matches by displayName", () => {
    const result = parseMentions("@代码助手 请帮忙看下", agents);
    expect(result).toEqual(["code-assistant"]);
  });

  test("extracts multiple mentions", () => {
    const result = parseMentions("@code-assistant and @reviewer look at this", agents);
    expect(result).toEqual(["code-assistant", "reviewer"]);
  });

  test("mixes dirName and displayName mentions", () => {
    const result = parseMentions("@代码助手 @reviewer 你们看看", agents);
    expect(result).toEqual(["code-assistant", "reviewer"]);
  });

  test("ignores unknown mentions", () => {
    const result = parseMentions("@unknown-agent do something", agents);
    expect(result).toEqual([]);
  });

  test("returns empty array for no mentions", () => {
    const result = parseMentions("Hello world", agents);
    expect(result).toEqual([]);
  });

  test("handles mentions at different positions", () => {
    const result = parseMentions("Hey @planner, can you plan this?", agents);
    expect(result).toEqual(["planner"]);
  });

  test("deduplicates repeated mentions", () => {
    const result = parseMentions("@code-assistant and @代码助手 again", agents);
    expect(result).toEqual(["code-assistant"]);
  });
});
