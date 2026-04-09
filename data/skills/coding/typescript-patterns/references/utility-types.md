# Utility Types 参考

## 内置 Utility Types

```typescript
// Partial - 所有属性可选
type Partial<T> = { [P in keyof T]?: T[P] };

// Required - 所有属性必填
type Required<T> = { [P in keyof T]-?: T[P] };

// Pick - 选择部分属性
type Pick<T, K extends keyof T> = { [P in K]: T[P] };

// Omit - 排除部分属性
type Omit<T, K extends keyof any> = Pick<T, Exclude<keyof T, K>>;

// Record - 构造对象类型
type Record<K extends keyof any, T> = { [P in K]: T };
```

## 自定义 Utility Types

```typescript
// DeepPartial - 递归可选
type DeepPartial<T> = {
  [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P];
};

// NonNullableProps - 移除 null/undefined
type NonNullableProps<T> = {
  [P in keyof T]: NonNullable<T[P]>;
};

// Mutable - 移除 readonly
type Mutable<T> = {
  -readonly [P in keyof T]: T[P];
};
```
