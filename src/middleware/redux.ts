/**
 * redux 中间件 - Redux 风格的状态管理
 *
 * 功能说明：
 * redux 中间件为 zustand 提供 Redux 风格的 API，包括 reducer 和 dispatch。
 * 它允许你使用熟悉的 Redux 模式来管理状态，同时享受 zustand 的简洁性和灵活性。
 *
 * 主要特性：
 * 1. Reducer 模式 - 使用纯函数处理状态变更
 * 2. Dispatch 方法 - 通过分发 action 来触发状态更新
 * 3. Action 对象 - 标准的 { type, payload } 格式
 * 4. DevTools 集成 - 自动与 devtools 中间件配合，支持时间旅行调试
 *
 * 使用示例：
 * ```typescript
 * import { create } from 'zustand'
 * import { redux } from 'zustand/middleware'
 *
 * // 定义 Action 类型
 * type Action =
 *   | { type: 'INCREMENT' }
 *   | { type: 'DECREMENT' }
 *   | { type: 'SET_COUNT'; payload: number }
 *
 * // 定义 Reducer
 * const reducer = (state: { count: number }, action: Action) => {
 *   switch (action.type) {
 *     case 'INCREMENT':
 *       return { count: state.count + 1 }
 *     case 'DECREMENT':
 *       return { count: state.count - 1 }
 *     case 'SET_COUNT':
 *       return { count: action.payload }
 *     default:
 *       return state
 *   }
 * }
 *
 * // 创建 Store
 * const useStore = create(
 *   redux(reducer, { count: 0 })
 * )
 *
 * // 使用
 * const { count, dispatch } = useStore()
 * dispatch({ type: 'INCREMENT' })
 * dispatch({ type: 'SET_COUNT', payload: 10 })
 * ```
 *
 * 与 devtools 配合使用：
 * ```typescript
 * import { devtools, redux } from 'zustand/middleware'
 *
 * const useStore = create(
 *   devtools(
 *     redux(reducer, initialState),
 *     { name: 'MyReduxStore' }
 *   )
 * )
 *
 * // 现在可以在 Redux DevTools 中查看所有 action 和状态变更
 * ```
 *
 * 注意事项：
 * - dispatch 返回传入的 action，便于链式调用或日志记录
 * - 自动设置 dispatchFromDevtools 标志，允许从 DevTools 分发 action
 */

import type { StateCreator, StoreMutatorIdentifier } from '../vanilla.ts'
import type { NamedSet } from './devtools.ts'

/**
 * Write 类型工具
 * 将 T 中与 U 重叠的属性移除，然后与 U 合并
 */
type Write<T, U> = Omit<T, keyof U> & U

/**
 * Action 类型
 * 标准的 Redux action 接口
 * 必须包含 type 字段来标识 action 类型
 */
type Action = { type: string }

/**
 * StoreRedux 类型
 * 添加到 store API 的 Redux 相关属性
 *
 * @property dispatch - 分发 action 的方法
 * @property dispatchFromDevtools - 标记 store 支持从 DevTools 分发 action
 */
type StoreRedux<A> = {
  dispatch: (a: A) => A
  dispatchFromDevtools: true
}

/**
 * ReduxState 类型
 * 添加到状态中的 dispatch 方法
 * 这使得组件可以直接从状态中解构 dispatch
 */
type ReduxState<A> = {
  dispatch: StoreRedux<A>['dispatch']
}

/**
 * WithRedux 类型
 * 表示添加了 redux 功能后的 store 类型
 */
type WithRedux<S, A> = Write<S, StoreRedux<A>>

/**
 * Redux 类型
 * redux 中间件的公开类型签名
 *
 * @template T - 状态类型
 * @template A - Action 类型（必须扩展 Action 接口）
 * @template Cms - 中间件类型参数
 *
 * @param reducer - Redux 风格的 reducer 函数
 * @param initialState - 初始状态
 * @returns StateCreator - 返回可以传递给 create() 的状态创建器
 */
type Redux = <
  T,
  A extends Action,
  Cms extends [StoreMutatorIdentifier, unknown][] = [],
>(
  reducer: (state: T, action: A) => T,
  initialState: T,
) => StateCreator<Write<T, ReduxState<A>>, Cms, [['zustand/redux', A]]>

/**
 * 声明模块扩展
 * 向 vanilla store 的 StoreMutators 接口添加 redux 中间件的类型定义
 */
declare module '../vanilla' {
  interface StoreMutators<S, A> {
    'zustand/redux': WithRedux<S, A>
  }
}

/**
 * ReduxImpl 类型
 * redux 中间件的内部实现类型
 */
type ReduxImpl = <T, A extends Action>(
  reducer: (state: T, action: A) => T,
  initialState: T,
) => StateCreator<T & ReduxState<A>, [], []>

/**
 * redux 中间件的核心实现
 *
 * 工作原理：
 * 1. 接收 reducer 函数和初始状态
 * 2. 在 store API 上添加 dispatch 方法
 * 3. dispatch 调用时：
 *    a. 使用 reducer 计算新状态
 *    b. 调用 set 更新状态（如果有 devtools，action 会被记录）
 *    c. 返回原始 action
 * 4. 设置 dispatchFromDevtools 标志，允许 DevTools 分发 action
 *
 * @param reducer - 纯函数，接收当前状态和 action，返回新状态
 * @param initial - 初始状态
 * @returns StateCreator
 */
const reduxImpl: ReduxImpl = (reducer, initial) => (set, _get, api) => {
  type S = typeof initial
  type A = Parameters<typeof reducer>[1]

  // 在 store API 上添加 dispatch 方法
  ;(api as any).dispatch = (action: A) => {
    // 使用 NamedSet 类型的 set，将 action 作为第三个参数传递
    // 这样 devtools 中间件可以记录这个 action
    ;(set as NamedSet<S>)((state: S) => reducer(state, action), false, action)
    // 返回 action，便于链式调用或日志记录
    return action
  }

  // 标记此 store 支持从 DevTools 分发 action
  // devtools 中间件会检查这个标志，以启用从 DevTools 分发 action 的功能
  ;(api as any).dispatchFromDevtools = true

  // 返回包含 dispatch 方法的初始状态
  // 将 dispatch 包含在状态中，使得组件可以方便地解构它
  return { dispatch: (...args) => (api as any).dispatch(...args), ...initial }
}

/**
 * redux 中间件导出
 * 通过类型断言将内部实现转换为公开的类型签名
 */
export const redux = reduxImpl as unknown as Redux
