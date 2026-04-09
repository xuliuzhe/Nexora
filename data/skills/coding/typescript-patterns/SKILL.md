---
name: typescript-patterns
description: TypeScript 最佳实践和常见设计模式，包括类型体操、错误处理、依赖注入等
version: 1.0.0
tags: [typescript, patterns, best-practices]
---

# TypeScript 设计模式

## When to Use
当用户需要：
- 设计 TypeScript 类型系统
- 实现设计模式（工厂、策略、观察者等）
- 处理复杂类型推断
- 优化代码结构

## Quick Reference

| 模式 | 用途 | 示例 |
|------|------|------|
| Result 类型 | 错误处理 | `type Result<T, E> = { ok: true; value: T } \| { ok: false; error: E }` |
| Branded Types | 类型安全 | `type UserId = string & { readonly __brand: 'UserId' }` |
| Builder Pattern | 复杂对象构建 | 链式调用 `.setX().setY().build()` |

## Procedure

### 1. Result 类型（替代 throw）

```typescript
type Result<T, E = Error> =
  | { ok: true; value: T }
  | { ok: false; error: E };

function divide(a: number, b: number): Result<number, string> {
  if (b === 0) return { ok: false, error: "Division by zero" };
  return { ok: true, value: a / b };
}

// 使用
const result = divide(10, 2);
if (result.ok) {
  console.log(result.value); // 类型安全
}
```

### 2. Branded Types（防止类型混淆）

```typescript
type Brand<T, B> = T & { readonly __brand: B };

type UserId = Brand<string, 'UserId'>;
type OrderId = Brand<string, 'OrderId'>;

function getUser(id: UserId) { /* ... */ }

const userId = "123" as UserId;
const orderId = "456" as OrderId;

getUser(userId);  // OK
getUser(orderId); // Error: 类型不兼容
```

### 3. 依赖注入容器

```typescript
class Container {
  private services = new Map<string, unknown>();

  register<T>(key: string, factory: () => T): void {
    this.services.set(key, factory);
  }

  resolve<T>(key: string): T {
    const factory = this.services.get(key) as (() => T) | undefined;
    if (!factory) throw new Error(`Service ${key} not found`);
    return factory();
  }
}
```

## Pitfalls

- **过度使用泛型**: 不是所有地方都需要泛型，简单 `string` 比 `T extends string` 更清晰
- **类型体操过深**: 超过 3 层嵌套的条件类型通常意味着设计有问题
- **any 泄漏**: 一个 `any` 会污染整个调用链，用 `unknown` + 类型守卫替代

## Verification

- TypeScript 严格模式无错误
- 所有公共 API 有明确类型签名
- 避免使用 `as` 断言（除了 Branded Types）
