import { describe, test, expect } from "bun:test";
import { LarkListener } from "./listener";

describe("LarkListener", () => {
  test("isRunning() returns false initially", () => {
    const listener = new LarkListener();
    expect(listener.isRunning()).toBe(false);
  });

  test("stop() does not throw when not started", () => {
    const listener = new LarkListener();
    expect(() => listener.stop()).not.toThrow();
  });

  test("stop() sets isRunning to false", () => {
    const listener = new LarkListener();
    // 直接调用 stop，确保不会崩溃且状态一致
    listener.stop();
    expect(listener.isRunning()).toBe(false);
  });

  test("multiple stop() calls are safe", () => {
    const listener = new LarkListener();
    listener.stop();
    listener.stop();
    listener.stop();
    expect(listener.isRunning()).toBe(false);
  });
});
