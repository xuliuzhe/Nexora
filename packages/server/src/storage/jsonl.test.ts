import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appendJsonl, readJsonl, readJsonlHead } from "./jsonl";

describe("jsonl", () => {
  let dir: string;
  let file: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "nexora-jsonl-test-"));
    file = join(dir, "test.jsonl");
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test("appendJsonl creates file and appends a single line", async () => {
    await appendJsonl(file, { msg: "hello" });
    const lines = await readJsonl(file);
    expect(lines).toEqual([{ msg: "hello" }]);
  });

  test("appendJsonl appends multiple lines sequentially", async () => {
    await appendJsonl(file, { id: 1 });
    await appendJsonl(file, { id: 2 });
    await appendJsonl(file, { id: 3 });
    const lines = await readJsonl(file);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toEqual({ id: 1 });
    expect(lines[1]).toEqual({ id: 2 });
    expect(lines[2]).toEqual({ id: 3 });
  });

  test("readJsonl returns empty array for non-existent file", async () => {
    const lines = await readJsonl(join(dir, "nonexistent.jsonl"));
    expect(lines).toEqual([]);
  });

  test("readJsonlHead returns first N lines", async () => {
    await appendJsonl(file, { id: 1 });
    await appendJsonl(file, { id: 2 });
    await appendJsonl(file, { id: 3 });
    await appendJsonl(file, { id: 4 });
    const head = await readJsonlHead(file, 2);
    expect(head).toHaveLength(2);
    expect(head[0]).toEqual({ id: 1 });
    expect(head[1]).toEqual({ id: 2 });
  });

  test("readJsonlHead returns all lines when N exceeds file length", async () => {
    await appendJsonl(file, { id: 1 });
    const head = await readJsonlHead(file, 100);
    expect(head).toHaveLength(1);
    expect(head[0]).toEqual({ id: 1 });
  });

  test("readJsonlHead returns empty array for non-existent file", async () => {
    const head = await readJsonlHead(join(dir, "nope.jsonl"), 5);
    expect(head).toEqual([]);
  });

  test("handles objects with special characters", async () => {
    const obj = { text: "line1\nline2", quote: '"hello"' };
    await appendJsonl(file, obj);
    const lines = await readJsonl(file);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toEqual(obj);
  });

  test("concurrent appends are safe", async () => {
    const promises = Array.from({ length: 10 }, (_, i) =>
      appendJsonl(file, { id: i })
    );
    await Promise.all(promises);
    const lines = await readJsonl(file);
    expect(lines).toHaveLength(10);
    // Each line should be a valid object with an id
    const ids = lines.map((l: any) => l.id).sort((a: number, b: number) => a - b);
    expect(ids).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});
