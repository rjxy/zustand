# Zustand 与 useSyncExternalStore 深度解析

## 目录

1. [背景：为什么需要 useSyncExternalStore](#背景为什么需要-usesyncexternalstore)
2. [useSyncExternalStore API 详解](#usesyncexternalstore-api-详解)
3. [Zustand 如何使用 useSyncExternalStore](#zustand-如何使用-usesyncexternalstore)
4. [工作流程图解](#工作流程图解)
5. [源码逐行分析](#源码逐行分析)
6. [常见问题与最佳实践](#常见问题与最佳实践)

---

## 背景：为什么需要 useSyncExternalStore

### React 18 之前的问题

在 React 18 之前，订阅外部状态通常使用 `useEffect` + `useState`：

```tsx
// ❌ 旧的方式（有问题）
function useStore(store) {
  const [state, setState] = useState(store.getState())

  useEffect(() => {
    const unsubscribe = store.subscribe(() => {
      setState(store.getState())
    })
    return unsubscribe
  }, [store])

  return state
}
```

这种方式在 React 18 的**并发模式**下会出现 **"tearing"（撕裂）** 问题：

```
时间线：
┌─────────────────────────────────────────────────────────┐
│ React 开始渲染                                          │
│   ├─ 组件 A 读取 state = { count: 1 }                   │
│   │                                                     │
│   │  ← 此时外部状态变化：count 变成 2                    │
│   │                                                     │
│   ├─ 组件 B 读取 state = { count: 2 }  ← 不一致！       │
│   │                                                     │
│ React 完成渲染                                          │
│   → UI 显示不一致的状态（A 显示 1，B 显示 2）            │
└─────────────────────────────────────────────────────────┘
```

### useSyncExternalStore 的解决方案

React 18 引入 `useSyncExternalStore` 来解决这个问题：

1. **同步读取**：在渲染期间同步获取状态快照
2. **一致性保证**：确保整个渲染过程中状态一致
3. **自动重试**：如果检测到状态变化，会重新开始渲染

---

## useSyncExternalStore API 详解

### 函数签名

```typescript
function useSyncExternalStore<T>(
  subscribe: (onStoreChange: () => void) => () => void,
  getSnapshot: () => T,
  getServerSnapshot?: () => T
): T
```

### 参数说明

| 参数 | 类型 | 说明 |
|------|------|------|
| `subscribe` | `(callback) => unsubscribe` | 订阅函数，状态变化时调用 callback |
| `getSnapshot` | `() => T` | 获取当前状态快照的函数 |
| `getServerSnapshot` | `() => T` (可选) | SSR 时获取状态的函数 |

### 基本示例

```tsx
import { useSyncExternalStore } from 'react'

// 一个简单的外部 store
const store = {
  state: { count: 0 },
  listeners: new Set(),

  subscribe(callback) {
    this.listeners.add(callback)
    return () => this.listeners.delete(callback)
  },

  getState() {
    return this.state
  },

  setState(newState) {
    this.state = newState
    this.listeners.forEach(listener => listener())
  }
}

// 使用 useSyncExternalStore 订阅
function Counter() {
  const state = useSyncExternalStore(
    // 订阅函数
    (callback) => store.subscribe(callback),
    // 获取快照
    () => store.getState(),
    // SSR 快照（可选）
    () => store.getState()
  )

  return <div>{state.count}</div>
}
```

---

## Zustand 如何使用 useSyncExternalStore

### 核心源码

来自 `src/react.ts`：

```typescript
export function useStore<TState, StateSlice>(
  api: ReadonlyStoreApi<TState>,
  selector: (state: TState) => StateSlice = identity as any,
) {
  const slice = React.useSyncExternalStore(
    api.subscribe,
    React.useCallback(() => selector(api.getState()), [api, selector]),
    React.useCallback(() => selector(api.getInitialState()), [api, selector]),
  )
  React.useDebugValue(slice)
  return slice
}
```

### 三个参数的对应关系

```
useSyncExternalStore(
  ┌─────────────────────────────────────────────────────────────┐
  │ 参数 1: api.subscribe                                       │
  │                                                             │
  │ 来自 vanilla.ts 的实现：                                     │
  │   const subscribe = (listener) => {                         │
  │     listeners.add(listener)                                 │
  │     return () => listeners.delete(listener)                 │
  │   }                                                         │
  └─────────────────────────────────────────────────────────────┘

  ┌─────────────────────────────────────────────────────────────┐
  │ 参数 2: () => selector(api.getState())                      │
  │                                                             │
  │ 获取客户端状态快照                                           │
  │ selector 用于提取状态切片，实现细粒度订阅                     │
  │ 使用 useCallback 包装保持引用稳定                            │
  └─────────────────────────────────────────────────────────────┘

  ┌─────────────────────────────────────────────────────────────┐
  │ 参数 3: () => selector(api.getInitialState())               │
  │                                                             │
  │ 获取 SSR 状态快照                                            │
  │ 使用 initialState 确保服务端渲染的确定性                      │
  └─────────────────────────────────────────────────────────────┘
)
```

### 为什么使用 useCallback？

```typescript
// ✅ Zustand 的做法
React.useCallback(() => selector(api.getState()), [api, selector])

// ❌ 如果不用 useCallback
() => selector(api.getState())  // 每次渲染都是新函数
```

原因：
1. `useSyncExternalStore` 内部会比较 `getSnapshot` 的引用
2. 如果每次都是新函数，会导致不必要的重新订阅
3. `useCallback` 确保只有 `api` 或 `selector` 变化时才创建新函数

---

## 工作流程图解

### 完整数据流

```
┌─────────────────────────────────────────────────────────────────────┐
│                        Zustand 数据流                               │
└─────────────────────────────────────────────────────────────────────┘

用户操作
    │
    ▼
┌─────────────────────┐
│  store.setState()   │  ← 调用 vanilla store 的 setState
└─────────────────────┘
    │
    │  1. 计算新状态
    │  2. Object.is 比较
    │  3. 更新闭包中的 state
    ▼
┌─────────────────────┐
│  listeners.forEach  │  ← 通知所有订阅者
│  (listener => ...)  │
└─────────────────────┘
    │
    │  其中一个 listener 是 useSyncExternalStore 注册的
    ▼
┌─────────────────────┐
│ useSyncExternalStore│  ← React 收到通知
│   内部 callback     │
└─────────────────────┘
    │
    │  1. 调用 getSnapshot() 获取新状态
    │  2. 与上次快照比较
    │  3. 如果变化，调度更新
    ▼
┌─────────────────────┐
│   React 重新渲染    │  ← 组件获得新状态
│   组件              │
└─────────────────────┘
```

### Selector 优化流程

```typescript
// 假设完整状态
const state = {
  user: { name: 'Alice', age: 25 },
  count: 0,
  theme: 'dark'
}

// 组件只订阅 count
const count = useStore(store, (state) => state.count)
```

```
状态变化场景：

场景 1: state.count 从 0 变成 1
┌─────────────────────────────────────────────┐
│ getSnapshot() 返回: 1                        │
│ 上次快照: 0                                  │
│ 比较结果: 不同                               │
│ → 触发重新渲染 ✅                            │
└─────────────────────────────────────────────┘

场景 2: state.user.name 从 'Alice' 变成 'Bob'
┌─────────────────────────────────────────────┐
│ getSnapshot() 返回: 0 (count 没变)          │
│ 上次快照: 0                                  │
│ 比较结果: 相同                               │
│ → 不触发重新渲染 ❌ (性能优化！)             │
└─────────────────────────────────────────────┘
```

---

## 源码逐行分析

### vanilla.ts 中的订阅机制

```typescript
// 监听器集合
const listeners: Set<Listener> = new Set()

// setState 实现
const setState: StoreApi<TState>['setState'] = (partial, replace) => {
  // 1. 计算下一个状态
  const nextState =
    typeof partial === 'function'
      ? (partial as (state: TState) => TState)(state)
      : partial

  // 2. 浅比较，只有真正变化才更新
  if (!Object.is(nextState, state)) {
    const previousState = state

    // 3. 更新状态（合并或替换）
    state =
      (replace ?? (typeof nextState !== 'object' || nextState === null))
        ? (nextState as TState)
        : Object.assign({}, state, nextState)

    // 4. 🔥 关键：通知所有监听器
    listeners.forEach((listener) => listener(state, previousState))
  }
}

// subscribe 实现
const subscribe: StoreApi<TState>['subscribe'] = (listener) => {
  // 添加到集合
  listeners.add(listener)
  // 返回取消订阅函数
  return () => listeners.delete(listener)
}
```

### react.ts 中的适配

```typescript
export function useStore<TState, StateSlice>(
  api: ReadonlyStoreApi<TState>,
  selector: (state: TState) => StateSlice = identity as any,
) {
  // useSyncExternalStore 会：
  // 1. 首次渲染时调用 subscribe，传入一个内部 callback
  // 2. 当 callback 被调用时，调用 getSnapshot 获取新状态
  // 3. 比较新旧状态，决定是否重新渲染
  const slice = React.useSyncExternalStore(
    api.subscribe,  // 直接传入 vanilla 的 subscribe

    // getSnapshot：获取经过 selector 处理的状态切片
    React.useCallback(
      () => selector(api.getState()),
      [api, selector]
    ),

    // getServerSnapshot：SSR 时使用初始状态
    React.useCallback(
      () => selector(api.getInitialState()),
      [api, selector]
    ),
  )

  // 在 React DevTools 中显示当前值
  React.useDebugValue(slice)

  return slice
}
```

### useSyncExternalStore 内部原理（简化版）

```typescript
// React 内部实现的简化版本
function useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot) {
  // 1. 获取当前快照
  const value = getSnapshot()

  // 2. 存储上一次的快照用于比较
  const [{ inst }, forceUpdate] = useState({
    inst: { value, getSnapshot }
  })

  // 3. 设置订阅
  useEffect(() => {
    const handleStoreChange = () => {
      // 获取新快照
      const nextValue = getSnapshot()

      // 比较是否变化（使用 Object.is）
      if (!Object.is(inst.value, nextValue)) {
        inst.value = nextValue
        // 触发重新渲染
        forceUpdate({ inst })
      }
    }

    // 订阅变化
    const unsubscribe = subscribe(handleStoreChange)

    // 立即检查一次（防止订阅前就变化了）
    handleStoreChange()

    return unsubscribe
  }, [subscribe, getSnapshot])

  // 4. 返回当前值
  return value
}
```

---

## 常见问题与最佳实践

### 1. Selector 应该返回稳定的引用

```tsx
// ❌ 错误：每次都返回新对象，导致无限重渲染
const { count, name } = useStore((state) => ({
  count: state.count,
  name: state.name
}))

// ✅ 正确方式 1：使用 shallow 比较
import { useShallow } from 'zustand/shallow'
const { count, name } = useStore(
  useShallow((state) => ({ count: state.count, name: state.name }))
)

// ✅ 正确方式 2：分开订阅
const count = useStore((state) => state.count)
const name = useStore((state) => state.name)

// ✅ 正确方式 3：订阅原始值
const count = useStore((state) => state.count)
```

### 2. 避免在 Selector 中进行复杂计算

```tsx
// ❌ 不推荐：每次获取快照都要计算
const total = useStore((state) =>
  state.items.reduce((sum, item) => sum + item.price, 0)
)

// ✅ 推荐：使用 useMemo 缓存计算结果
const items = useStore((state) => state.items)
const total = useMemo(
  () => items.reduce((sum, item) => sum + item.price, 0),
  [items]
)
```

### 3. 组件外部访问 Store

```tsx
const useStore = create((set) => ({
  count: 0,
  increment: () => set((s) => ({ count: s.count + 1 }))
}))

// ✅ 组件外部可以直接访问，不触发 React 渲染
useStore.getState().count
useStore.setState({ count: 10 })

// ✅ 组件外部订阅
const unsubscribe = useStore.subscribe((state, prevState) => {
  console.log('State changed:', state.count)
})
```

### 4. SSR 注意事项

```tsx
// getServerSnapshot 确保 SSR 时有确定的初始值
// Zustand 使用 getInitialState() 作为服务端快照

// 如果你的状态依赖客户端 API（如 localStorage），
// 确保 getInitialState 返回的是服务端安全的值
const useStore = create((set) => ({
  // 初始状态不要直接读取 localStorage
  theme: 'light',  // ✅ 安全的默认值

  // 在客户端 hydration 后再读取
  hydrate: () => {
    const saved = localStorage.getItem('theme')
    if (saved) set({ theme: saved })
  }
}))
```

---

## 总结

| 概念 | 说明 |
|------|------|
| **useSyncExternalStore** | React 18 官方 Hook，用于安全订阅外部状态 |
| **subscribe** | Zustand 的发布-订阅机制，状态变化时通知 React |
| **getSnapshot** | 获取状态快照，配合 selector 实现细粒度订阅 |
| **getServerSnapshot** | SSR 支持，使用 initialState 保证服务端确定性 |
| **Tearing** | 并发模式下的状态不一致问题，useSyncExternalStore 解决 |

Zustand 的优雅之处在于：用最少的代码（约 60 行）将简单的发布-订阅模式与 React 最新的并发特性完美结合。
