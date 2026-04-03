export interface ParsedCron {
  minute: number | "*";
  hour: number | "*";
  dayOfMonth: number | "*";
  month: number | "*";
  dayOfWeek: number | "*";
}

/**
 * 解析简单 cron 表达式。
 * 格式: "minute hour dayOfMonth month dayOfWeek"
 * 每个字段为 "*" 或者整数。
 */
export function parseCron(expr: string): ParsedCron {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) {
    throw new Error(
      `Invalid cron expression: expected 5 fields, got ${parts.length}`,
    );
  }

  function parseField(field: string, name: string): number | "*" {
    if (field === "*") return "*";
    const n = Number(field);
    if (!Number.isInteger(n) || n < 0) {
      throw new Error(`Invalid cron field "${name}": ${field}`);
    }
    return n;
  }

  return {
    minute: parseField(parts[0], "minute"),
    hour: parseField(parts[1], "hour"),
    dayOfMonth: parseField(parts[2], "dayOfMonth"),
    month: parseField(parts[3], "month"),
    dayOfWeek: parseField(parts[4], "dayOfWeek"),
  };
}

/**
 * 判断给定时间是否匹配解析后的 cron 表达式。
 */
export function shouldRunNow(parsed: ParsedCron, date: Date): boolean {
  if (parsed.minute !== "*" && date.getMinutes() !== parsed.minute) return false;
  if (parsed.hour !== "*" && date.getHours() !== parsed.hour) return false;
  if (parsed.dayOfMonth !== "*" && date.getDate() !== parsed.dayOfMonth)
    return false;
  // cron 月份是 1-12，JS Date.getMonth() 是 0-11
  if (parsed.month !== "*" && date.getMonth() + 1 !== parsed.month) return false;
  if (parsed.dayOfWeek !== "*" && date.getDay() !== parsed.dayOfWeek)
    return false;
  return true;
}
