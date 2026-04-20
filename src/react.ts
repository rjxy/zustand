/**
 * Zustand React 绑定层
 *
 * 这个模块是 Zustand 与 React 框架的桥梁，将 vanilla store 接入 React 的响应式系统。
 *
 * 核心职责：
 * 1. 将 vanilla store 的 subscribe/getState 适配到 React 的 useSyncExternalStore
 * 2. 提供 selector 机制实现细粒度订阅，优化渲染性能
 * 3. 导出 create 函数作为 React 用户的主要 API
 *
 * 架构关系：
 * ┌─────────────────────────────────────┐
 * │  React 组件                         │
 * │  useStore(store, selector)          │
 * ├─────────────────────────────────────┤
 * │  react.ts (本文件)                   │  ← 适配层
 * │  useSyncExternalStore               │
 * ├─────────────────────────────────────┤
 * │  vanilla.ts                         │  ← 核心层
 * │  subscribe / getState / setState    │
 * └─────────────────────────────────────┘
 */

import React from 'react'
import { createStore } from './vanilla.ts'
import type {
  ExtractState,
  Mutate,
  StateCreator,
  StoreApi,
  StoreMutatorIdentifier,
} from './vanilla.ts'

/**
 * 只读 Store API 类型
 *
 * 从完整的 StoreApi 中挑选出只读方法，不包含 setState。
 * 这用于 useStore 的类型约束，因为 useStore 只需要读取和订阅能力。
 *
 * 包含的方法：
 * - getState: 获取当前状态
 * - getInitialState: 获取初始状态
 * - subscribe: 订阅状态变化
 *
 * @template T - 状态类型
 */
type ReadonlyStoreApi<T> = Pick<
  StoreApi<T>,
  'getState' | 'getInitialState' | 'subscribe'
>

/**
 * 恒等函数
 *
 * 当用户不提供 selector 时，使用此函数作为默认值。
 * 效果是返回整个状态对象。
 *
 * @template T - 输入输出类型
 * @param arg - 输入值
 * @returns 原样返回输入值
 */
const identity = <T>(arg: T): T => arg

/**
 * useStore Hook - 将外部 store 接入 React 组件
 *
 * 这是 Zustand 连接 React 的核心 Hook。它使用 React 18 的 useSyncExternalStore
 * 来订阅外部状态存储，并在状态变化时触发组件重新渲染。
 *
 * @template S - Store 类型
 * @param api - Zustand store 实例
 * @returns 完整的状态对象
 *
 * @example
 * const state = useStore(myStore)
 * console.log(state.count)
 */
export function useStore<S extends ReadonlyStoreApi<unknown>>(
  api: S,
): ExtractState<S>

/**
 * useStore Hook 重载 - 支持 selector
 *
 * 通过 selector 可以只订阅状态的一部分，实现性能优化。
 * 只有当 selector 返回值变化时，组件才会重新渲染。
 *
 * @template S - Store 类型
 * @template U - selector 返回的状态切片类型
 * @param api - Zustand store 实例
 * @param selector - 状态选择器函数，从完整状态中提取需要的部分
 * @returns selector 返回的状态切片
 *
 * @example
 * // 只订阅 count 字段，其他字段变化不会触发重渲染
 * const count = useStore(myStore, (state) => state.count)
 */
export function useStore<S extends ReadonlyStoreApi<unknown>, U>(
  api: S,
  selector: (state: ExtractState<S>) => U,
): U

/**
 * useStore Hook 实现
 *
 * 核心实现使用了 React 18 引入的 useSyncExternalStore，这是 React 官方推荐的
 * 订阅外部数据源的方式，具有以下优势：
 *
 * 1. 并发安全：在 React 18 并发模式下正确处理状态同步
 * 2. SSR 支持：通过 getServerSnapshot 参数支持服务端渲染
 * 3. 避免 tearing：确保 UI 一致性，不会出现同一次渲染中状态不一致的问题
 *
 * @param api - Store API 对象，需要有 subscribe、getState、getInitialState 方法
 * @param selector - 状态选择器，默认为恒等函数（返回完整状态）
 * @returns 经过 selector 处理的状态切片
 *
 * 工作原理：
 * 1. useSyncExternalStore 接收三个参数：
 *    - subscribe: 订阅函数，当状态变化时调用传入的 callback
 *    - getSnapshot: 获取当前状态的函数（客户端）
 *    - getServerSnapshot: 获取服务端状态的函数（SSR 时使用）
 * 2. 当 store 状态变化时，React 会调用 getSnapshot 获取新状态
 * 3. React 内部会比较新旧状态，决定是否需要重新渲染
 */
export function useStore<TState, StateSlice>(
  api: ReadonlyStoreApi<TState>,
  selector: (state: TState) => StateSlice = identity as any,
) {
  /**
   * useSyncExternalStore 参数说明：
   *
   * 参数1 - subscribe (api.subscribe):
   *   订阅函数，签名为 (callback) => unsubscribe
   *   当外部状态变化时，需要调用 callback 通知 React
   *
   * 参数2 - getSnapshot:
   *   获取当前状态快照的函数
   *   使用 useCallback 包装以保持引用稳定，避免不必要的重新订阅
   *   这里通过 selector(api.getState()) 获取状态切片
   *
   * 参数3 - getServerSnapshot:
   *   服务端渲染时获取状态的函数
   *   使用 getInitialState 确保 SSR 时有确定的初始值
   */
  const slice = React.useSyncExternalStore(
    api.subscribe,
    // 客户端获取状态快照
    React.useCallback(() => selector(api.getState()), [api, selector]),
    // 服务端获取状态快照（SSR hydration 时使用）
    React.useCallback(() => selector(api.getInitialState()), [api, selector]),
  )

  // 在 React DevTools 中显示当前状态值，方便调试
  React.useDebugValue(slice)

  return slice
}

/**
 * UseBoundStore 类型 - 绑定了 store 的 Hook 类型
 *
 * 这是 create() 函数返回值的类型。它既是一个 Hook 函数，又包含 store 的所有方法。
 *
 * 作为 Hook 时：
 * - useBoundStore() - 返回完整状态
 * - useBoundStore(selector) - 返回状态切片
 *
 * 作为对象时：
 * - 包含 store 的所有方法：setState, getState, subscribe 等
 *
 * @template S - 只读 Store API 类型
 *
 * @example
 * const useStore = create((set) => ({ count: 0 }))
 *
 * // 作为 Hook 使用
 * const count = useStore((state) => state.count)
 *
 * // 作为对象使用（在组件外部）
 * useStore.setState({ count: 1 })
 * useStore.getState().count
 */
export type UseBoundStore<S extends ReadonlyStoreApi<unknown>> = {
  // 无参调用：返回完整状态
  (): ExtractState<S>
  // 带 selector 调用：返回状态切片
  <U>(selector: (state: ExtractState<S>) => U): U
} & S // 同时继承 store 的所有属性和方法

/**
 * Create 类型 - create 函数的类型定义
 *
 * 支持两种调用方式：
 * 1. 直接调用：create((set, get) => initialState)
 * 2. 柯里化调用：create<MyState>()((set, get) => initialState)
 *
 * 柯里化形式允许在复杂类型场景下更好地进行类型推断。
 */
type Create = {
  // 直接调用形式：传入初始化函数，返回绑定的 Hook
  <T, Mos extends [StoreMutatorIdentifier, unknown][] = []>(
    initializer: StateCreator<T, [], Mos>,
  ): UseBoundStore<Mutate<StoreApi<T>, Mos>>

  // 柯里化调用形式：先指定类型，再传入初始化函数
  <T>(): <Mos extends [StoreMutatorIdentifier, unknown][] = []>(
    initializer: StateCreator<T, [], Mos>,
  ) => UseBoundStore<Mutate<StoreApi<T>, Mos>>
}

/**
 * createImpl - create 函数的内部实现
 *
 * 这个函数完成了从 vanilla store 到 React Hook 的转换：
 * 1. 调用 vanilla 的 createStore 创建底层 store
 * 2. 创建一个封装了 useStore 调用的 Hook 函数
 * 3. 将 store 的方法复制到 Hook 函数上，使其既是函数又是对象
 *
 * @template T - 状态类型
 * @param createState - 状态创建函数
 * @returns 绑定了 store 的 Hook 函数
 */
const createImpl = <T>(createState: StateCreator<T, [], []>) => {
  // 1. 创建 vanilla store（核心状态管理）
  const api = createStore(createState)

  // 2. 创建绑定的 Hook 函数
  // 这个函数内部调用 useStore，自动传入 api
  // 用户只需要传 selector（可选）
  const useBoundStore: any = (selector?: any) => useStore(api, selector)

  // 3. 将 store 的所有方法复制到 Hook 函数上
  // 这样 useBoundStore.setState / useBoundStore.getState 等都可以使用
  // 实现了"既是 Hook 又是 Store"的设计
  Object.assign(useBoundStore, api)

  return useBoundStore
}

/**
 * create - Zustand 的主要 API（React 版本）
 *
 * 创建一个 Zustand store 并返回一个 React Hook。
 * 这是大多数 React 用户使用 Zustand 的入口。
 *
 * @param createState - 状态创建函数，接收 set、get、api 三个参数
 * @returns 一个可以在 React 组件中使用的 Hook，同时也包含 store 的所有方法
 *
 * @example
 * // 创建 store
 * const useStore = create((set, get) => ({
 *   // 状态
 *   count: 0,
 *   name: 'zustand',
 *
 *   // 操作方法
 *   increment: () => set((state) => ({ count: state.count + 1 })),
 *   decrement: () => set((state) => ({ count: state.count - 1 })),
 *
 *   // 使用 get 访问当前状态
 *   getDoubleCount: () => get().count * 2,
 * }))
 *
 * @example
 * // 在组件中使用
 * function Counter() {
 *   // 订阅整个状态
 *   const { count, increment } = useStore()
 *
 *   // 或者使用 selector 只订阅部分状态（性能优化）
 *   const count = useStore((state) => state.count)
 *
 *   return <button onClick={increment}>{count}</button>
 * }
 *
 * @example
 * // 在组件外部使用（不触发 React 重渲染）
 * useStore.setState({ count: 10 })
 * const currentCount = useStore.getState().count
 *
 * @example
 * // 柯里化形式（用于复杂类型场景）
 * interface MyState {
 *   count: number
 *   increment: () => void
 * }
 * const useStore = create<MyState>()((set) => ({
 *   count: 0,
 *   increment: () => set((state) => ({ count: state.count + 1 })),
 * }))
 *
 * 实现说明：
 * - 如果传入了 createState，直接调用 createImpl 创建 store
 * - 如果没有传入（柯里化调用），返回 createImpl 本身等待后续调用
 */
export const create = (<T>(createState: StateCreator<T, [], []> | undefined) =>
  createState ? createImpl(createState) : createImpl) as Create
