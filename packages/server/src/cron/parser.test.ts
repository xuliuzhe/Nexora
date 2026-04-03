import { describe, test, expect } from "bun:test";
import { parseCron, shouldRunNow } from "./parser.js";

describe("parseCron", () => {
  test("解析完整的 cron 表达式", () => {
    const result = parseCron("0 9 * * *");
    expect(result).toEqual({
      minute: 0,
      hour: 9,
      dayOfMonth: "*",
      month: "*",
      dayOfWeek: "*",
    });
  });

  test("解析全通配符", () => {
    const result = parseCron("* * * * *");
    expect(result).toEqual({
      minute: "*",
      hour: "*",
      dayOfMonth: "*",
      month: "*",
      dayOfWeek: "*",
    });
  });

  test("解析所有字段为数字", () => {
    const result = parseCron("30 14 1 6 3");
    expect(result).toEqual({
      minute: 30,
      hour: 14,
      dayOfMonth: 1,
      month: 6,
      dayOfWeek: 3,
    });
  });

  test("字段数量不对抛异常", () => {
    expect(() => parseCron("0 9 *")).toThrow("expected 5 fields");
    expect(() => parseCron("0 9 * * * *")).toThrow("expected 5 fields");
  });

  test("非法字段值抛异常", () => {
    expect(() => parseCron("abc 9 * * *")).toThrow('Invalid cron field');
    expect(() => parseCron("0 -1 * * *")).toThrow('Invalid cron field');
  });

  test("多余空格正常解析", () => {
    const result = parseCron("  5   12  *   *  1  ");
    expect(result).toEqual({
      minute: 5,
      hour: 12,
      dayOfMonth: "*",
      month: "*",
      dayOfWeek: 1,
    });
  });
});

describe("shouldRunNow", () => {
  test("全通配符总是匹配", () => {
    const parsed = parseCron("* * * * *");
    expect(shouldRunNow(parsed, new Date())).toBe(true);
  });

  test("精确匹配分钟和小时", () => {
    const parsed = parseCron("30 9 * * *");
    // 2026-04-03 09:30
    const date = new Date(2026, 3, 3, 9, 30, 0);
    expect(shouldRunNow(parsed, date)).toBe(true);
  });

  test("分钟不匹配返回 false", () => {
    const parsed = parseCron("30 9 * * *");
    // 2026-04-03 09:31
    const date = new Date(2026, 3, 3, 9, 31, 0);
    expect(shouldRunNow(parsed, date)).toBe(false);
  });

  test("小时不匹配返回 false", () => {
    const parsed = parseCron("30 9 * * *");
    const date = new Date(2026, 3, 3, 10, 30, 0);
    expect(shouldRunNow(parsed, date)).toBe(false);
  });

  test("月份匹配（cron 月份 1-12）", () => {
    const parsed = parseCron("0 0 1 4 *");
    // April = month index 3, getMonth()+1 = 4
    const date = new Date(2026, 3, 1, 0, 0, 0);
    expect(shouldRunNow(parsed, date)).toBe(true);
  });

  test("月份不匹配", () => {
    const parsed = parseCron("0 0 1 4 *");
    const date = new Date(2026, 4, 1, 0, 0, 0); // May = 5
    expect(shouldRunNow(parsed, date)).toBe(false);
  });

  test("星期几匹配（0=Sunday）", () => {
    const parsed = parseCron("0 0 * * 0");
    // Find a Sunday
    const date = new Date(2026, 3, 5, 0, 0, 0); // 2026-04-05 is a Sunday
    expect(date.getDay()).toBe(0);
    expect(shouldRunNow(parsed, date)).toBe(true);
  });

  test("星期几不匹配", () => {
    const parsed = parseCron("0 0 * * 0");
    const date = new Date(2026, 3, 6, 0, 0, 0); // Monday
    expect(shouldRunNow(parsed, date)).toBe(false);
  });

  test("dayOfMonth 匹配", () => {
    const parsed = parseCron("0 0 15 * *");
    const date = new Date(2026, 3, 15, 0, 0, 0);
    expect(shouldRunNow(parsed, date)).toBe(true);
  });

  test("dayOfMonth 不匹配", () => {
    const parsed = parseCron("0 0 15 * *");
    const date = new Date(2026, 3, 16, 0, 0, 0);
    expect(shouldRunNow(parsed, date)).toBe(false);
  });
});
